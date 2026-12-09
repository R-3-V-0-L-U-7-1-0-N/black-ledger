import { BANK_CONSTANTS, CD_OPTIONS } from '../data/upgrades';
import { getTotalBankCreditOwed } from './bankingOverhaul';
import { isLayingLow } from './heatOps';
import { LedgerEntryInput, recordLedger } from './ledger';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  isActionCrisisLocked,
  roundTo,
  safeCappedFloor,
  safeNonNeg,
} from './mathGuards';
import { nextRand } from './prng';
import { reconcileReputationRank } from './reputation';
import { BondHolding, CDAccount, GameState } from './types';
import {
  getEffectiveCityOffshoreFeeRate,
  getEffectiveOffshoreRepatriationRate,
} from './worldEvents';

/** Named banking policy constants — zero inline magic numbers across bank.ts. */
export const BANK_ENGINE_RULES = {
  offshoreTier2FrontLevel: 2,
  offshoreTier2FeeRate: 0.06,
  offshoreTier3FrontLevel: 4,
  offshoreTier3FeeRate: 0.04,
  highHeatWithdrawMinHeat: 80,
  highHeatWithdrawMaxSuspicion: 25,
  minCdAmount: 1_000,
  minBondAmount: 2_500,
  bondMaturityDays: 180,
  minOffshoreDeposit: 1_000,
  monthlyCycleDays: 30,
  offshoreSnipeDayOfCycle: 20,
  offshoreSafeWireBaseCap: 250_000,
  offshoreSafeWirePerFront: 150_000,
  offshoreWireMinSuspicion: 2,
  offshoreWireMaxSuspicion: 22,
  offshoreWireSuspicionScale: 6,
  corpBondRecoveryRatio: 0.55,
} as const;

export function getOffshoreWireFeeRate(frontLevel: number): number {
  const lvl = safeNonNeg(frontLevel);
  if (lvl >= BANK_ENGINE_RULES.offshoreTier3FrontLevel) return BANK_ENGINE_RULES.offshoreTier3FeeRate;
  if (lvl >= BANK_ENGINE_RULES.offshoreTier2FrontLevel) return BANK_ENGINE_RULES.offshoreTier2FeeRate;
  return BANK_CONSTANTS.offshoreDepositFee;
}

export function getOffshoreRepatriationFeeRate(): number {
  return BANK_CONSTANTS.offshoreWithdrawFee;
}

/**
 * Pure Anti-Exploit helper (E1-03): computes weighted-average Offshore interest clock
 * so $1K seed-deposit Day 29->30 sniping and Day 20-29 fresh snipes cannot harvest unearned yield.
 */
export function computeWeightedOffshoreInterestClock(
  prevOffshore: number,
  prevClock: number | undefined,
  netAdded: number,
  currentDay: number
): number {
  const cycle = BANK_ENGINE_RULES.monthlyCycleDays;
  const day = Math.max(0, Math.floor(safeNonNeg(currentDay)));
  const prevBal = safeNonNeg(prevOffshore);
  const added = safeNonNeg(netAdded);

  if (prevBal <= 0) {
    return day % cycle >= BANK_ENGINE_RULES.offshoreSnipeDayOfCycle
      ? day
      : Math.floor(day / cycle) * cycle;
  }
  const baseClock =
    typeof prevClock === 'number' && Number.isFinite(prevClock)
      ? prevClock
      : Math.floor(day / cycle) * cycle;
  return Math.round((prevBal * baseClock + added * day) / Math.max(1, prevBal + added));
}

function spendCleanOrChecking(
  state: GameState,
  amount: number
): { cleanCash: number; checking: number } | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  let cleanCash = safeNonNeg(state.cleanCash);
  let checking = safeNonNeg(state.bank.checking);
  if (cleanCash + checking < amount) return null;
  if (cleanCash >= amount) {
    cleanCash -= amount;
  } else {
    const rem = amount - cleanCash;
    cleanCash = 0;
    checking = Math.max(0, checking - rem);
  }
  return { cleanCash, checking };
}

export function depositChecking(state: GameState, amount: number): GameState {
  if (isActionCrisisLocked(state) || isLayingLow(state)) return state;
  const amt = safeCappedFloor(amount, state.cleanCash);
  if (amt <= 0) return state;

  const prevDeposited = safeNonNeg(state.bankDepositedToday);
  const nextDeposited = prevDeposited + amt;
  const threshold = BANK_CONSTANTS.ctrDepositThreshold;
  const crossedBrackets = Math.max(
    0,
    Math.floor(nextDeposited / threshold) - Math.floor(prevDeposited / threshold)
  );
  const diffSuspMult = getDifficultyConfig(state.difficulty).suspicionMult;
  const ctrBump =
    crossedBrackets > 0
      ? Math.max(1, Math.round(crossedBrackets * BANK_CONSTANTS.ctrSuspicionBump * diffSuspMult))
      : 0;

  return recordLedger(
    {
      ...state,
      cleanCash: safeNonNeg(state.cleanCash) - amt,
      bankDepositedToday: nextDeposited,
      suspicion: clamp(safeNonNeg(state.suspicion) + ctrBump, 0, 100),
      bank: { ...state.bank, checking: safeNonNeg(state.bank.checking) + amt },
    },
    {
      category: 'finance',
      kind: 'bank_deposit',
      cityId: state.cityId,
      titleAr: `إيداع في الحساب الجاري ($${formatUsd(amt)})`,
      titleEn: `Deposited $${formatUsd(amt)} into Checking`,
      detailAr:
        ctrBump > 0
          ? `إيداع نقدي ضخم ($25K+) أثار تقرير CTR (+${ctrBump}% شك مالي)`
          : 'تحويل داخلي 0% عمولة من الكاش النظيف إلى الجاري',
      detailEn:
        ctrBump > 0
          ? `Large cash deposit ($25K+) triggered CTR report (+${ctrBump}% Suspicion)`
          : '0% fee transfer from Clean Cash to Checking',
      cashDelta: 0,
      severity: ctrBump > 0 ? 'warn' : 'neutral',
    }
  );
}

export function withdrawChecking(state: GameState, amount: number): GameState {
  if (isActionCrisisLocked(state) || isLayingLow(state)) return state;
  const amt = safeCappedFloor(amount, state.bank.checking);
  if (amt <= 0) return state;

  const prevWithdrawn = safeNonNeg(state.bankWithdrawnToday);
  const nextWithdrawn = prevWithdrawn + amt;
  const bracket = BANK_CONSTANTS.highHeatWithdrawThreshold;
  const crossed = Math.max(
    0,
    Math.floor(nextWithdrawn / bracket) - Math.floor(prevWithdrawn / bracket)
  );
  const diffSuspMult = getDifficultyConfig(state.difficulty).suspicionMult;
  const suspicionBump =
    safeNonNeg(state.heat) >= BANK_ENGINE_RULES.highHeatWithdrawMinHeat && crossed > 0
      ? clamp(
          Math.max(1, Math.round(crossed * BANK_CONSTANTS.highHeatWithdrawSuspicion * diffSuspMult)),
          1,
          BANK_ENGINE_RULES.highHeatWithdrawMaxSuspicion
        )
      : 0;

  return recordLedger(
    {
      ...state,
      cleanCash: safeNonNeg(state.cleanCash) + amt,
      bankWithdrawnToday: nextWithdrawn,
      suspicion: clamp(safeNonNeg(state.suspicion) + suspicionBump, 0, 100),
      bank: { ...state.bank, checking: safeNonNeg(state.bank.checking) - amt },
    },
    {
      category: 'finance',
      kind: 'bank_withdraw',
      cityId: state.cityId,
      titleAr: `سحب من الحساب الجاري ($${formatUsd(amt)})`,
      titleEn: `Withdrew $${formatUsd(amt)} from Checking`,
      detailAr: suspicionBump > 0 ? `سحب كبير أثناء حرارة عالية (+${suspicionBump}% شك)` : 'سحب إلى الكاش النظيف',
      detailEn: suspicionBump > 0 ? `Large high-Heat withdrawal (+${suspicionBump}% Suspicion)` : 'Withdrawn to Clean Cash',
      cashDelta: 0,
      severity: suspicionBump > 0 ? 'warn' : 'neutral',
    }
  );
}

export function openCD(state: GameState, amount: number, termDays: number): GameState {
  if (isActionCrisisLocked(state)) return state;
  const opt = CD_OPTIONS.find((o) => o.termDays === termDays);
  const available = safeNonNeg(state.cleanCash) + safeNonNeg(state.bank.checking);
  const amt = safeCappedFloor(amount, available);
  if (!opt || amt < BANK_ENGINE_RULES.minCdAmount) return state;

  const paid = spendCleanOrChecking(state, amt);
  if (!paid) return state;

  const id = `cd-${state.day}-${state.logSeq + 1}`;
  const maturityDay = state.day + opt.termDays;
  return recordLedger(
    {
      ...state,
      cleanCash: paid.cleanCash,
      logSeq: state.logSeq + 1,
      bank: {
        ...state.bank,
        checking: paid.checking,
        cds: [
          ...state.bank.cds,
          { id, principal: amt, rate: opt.rate, termDays: opt.termDays, startDay: state.day, maturityDay },
        ],
      },
    },
    {
      category: 'finance',
      kind: 'open_cd',
      cityId: state.cityId,
      titleAr: `ربط شهادة بنكية (${opt.termDays} يوم) — $${formatUsd(amt)}`,
      titleEn: `Opened ${opt.termDays}d Term CD — $${formatUsd(amt)}`,
      detailAr: `العائد المتوقع: +${Math.round(opt.rate * 100)}% (الاستحقاق يوم ${maturityDay})`,
      detailEn: `Return: +${Math.round(opt.rate * 100)}% (Matures Day ${maturityDay})`,
      cashDelta: -amt,
      severity: 'neutral',
    }
  );
}

export function breakCD(state: GameState, cdId: string): GameState {
  if (isActionCrisisLocked(state)) return state;
  const cd = state.bank.cds.find((c) => c.id === cdId);
  if (!cd) return state;

  const principal = safeNonNeg(cd.principal);
  const returned = Math.round(principal * (1 - BANK_CONSTANTS.cdEarlyPenalty));
  const penalty = Math.max(0, principal - returned);
  return recordLedger(
    {
      ...state,
      bank: {
        ...state.bank,
        checking: safeNonNeg(state.bank.checking) + returned,
        cds: state.bank.cds.filter((c) => c.id !== cdId),
      },
    },
    {
      category: 'finance',
      kind: 'break_cd',
      cityId: state.cityId,
      titleAr: `كسر شهادة مبكرًا (+$${formatUsd(returned)})`,
      titleEn: `Broke CD Early (+$${formatUsd(returned)})`,
      detailAr: `غرامة كسر مبكر: -$${formatUsd(penalty)}`,
      detailEn: `Early break penalty: -$${formatUsd(penalty)}`,
      cashDelta: returned,
      severity: 'warn',
    }
  );
}

export function buyBond(state: GameState, kind: 'gov' | 'corp', amount: number): GameState {
  if (isActionCrisisLocked(state)) return state;
  const available = safeNonNeg(state.cleanCash) + safeNonNeg(state.bank.checking);
  const amt = safeCappedFloor(amount, available);
  if (amt < BANK_ENGINE_RULES.minBondAmount) return state;

  const paid = spendCleanOrChecking(state, amt);
  if (!paid) return state;

  const id = `bond-${kind}-${state.day}-${state.logSeq + 1}`;
  const rate =
    kind === 'gov'
      ? BANK_CONSTANTS.govBondMonthlyCoupon
      : BANK_CONSTANTS.corpBondMonthlyCoupon;
  const maturityDays = BANK_ENGINE_RULES.bondMaturityDays;

  return recordLedger(
    {
      ...state,
      cleanCash: paid.cleanCash,
      logSeq: state.logSeq + 1,
      bank: {
        ...state.bank,
        checking: paid.checking,
        bonds: [
          ...state.bank.bonds,
          {
            id,
            kind,
            principal: amt,
            monthlyCouponRate: rate,
            startDay: state.day,
            maturityDay: state.day + maturityDays,
            lastCouponDay: state.day,
          },
        ],
      },
    },
    {
      category: 'finance',
      kind: 'buy_bond',
      cityId: state.cityId,
      titleAr: `شراء سندات ${kind === 'gov' ? 'حكومية' : 'شركات'} — $${formatUsd(amt)}`,
      titleEn: `Bought ${kind === 'gov' ? 'Gov' : 'Corp'} Bond — $${formatUsd(amt)}`,
      detailAr: `كوبون شهري ${(rate * 100).toFixed(1)}% لمدة ${maturityDays} يومًا`,
      detailEn: `${(rate * 100).toFixed(1)}% monthly coupon for ${maturityDays} days`,
      cashDelta: -amt,
      severity: 'neutral',
    }
  );
}

export function sellBondEarly(state: GameState, bondId: string): GameState {
  if (isActionCrisisLocked(state)) return state;
  const bond = state.bank.bonds.find((b) => b.id === bondId);
  if (!bond) return state;

  const principal = safeNonNeg(bond.principal);
  const returned = Math.round(principal * (1 - BANK_CONSTANTS.bondEarlyPenalty));
  const penalty = Math.max(0, principal - returned);
  return recordLedger(
    {
      ...state,
      bank: {
        ...state.bank,
        checking: safeNonNeg(state.bank.checking) + returned,
        bonds: state.bank.bonds.filter((b) => b.id !== bondId),
      },
    },
    {
      category: 'finance',
      kind: 'sell_bond',
      cityId: state.cityId,
      titleAr: `بيع سندات مبكرًا (+$${formatUsd(returned)})`,
      titleEn: `Sold Bond Early (+$${formatUsd(returned)})`,
      detailAr: `غرامة بيع مبكر: -$${formatUsd(penalty)}`,
      detailEn: `Early sale penalty: -$${formatUsd(penalty)}`,
      cashDelta: returned,
      severity: 'warn',
    }
  );
}

export function unlockOffshore(state: GameState): GameState {
  if (isActionCrisisLocked(state) || state.bank.offshoreUnlocked) return state;
  const paid = spendCleanOrChecking(state, BANK_CONSTANTS.offshoreUnlockCost);
  if (!paid) return state;

  return recordLedger(
    {
      ...state,
      cleanCash: paid.cleanCash,
      bank: { ...state.bank, checking: paid.checking, offshoreUnlocked: true },
    },
    {
      category: 'finance',
      kind: 'unlock_offshore',
      cityId: state.cityId,
      titleAr: `فتح حساب الأوفشور السري ($${formatUsd(BANK_CONSTANTS.offshoreUnlockCost)})`,
      titleEn: `Unlocked Offshore Account ($${formatUsd(BANK_CONSTANTS.offshoreUnlockCost)})`,
      detailAr: 'درع محصّن 100% ضد تجميد الـ FBI',
      detailEn: '100% FBI-proof survival shield unlocked',
      cashDelta: -BANK_CONSTANTS.offshoreUnlockCost,
      severity: 'positive',
    }
  );
}

export function depositOffshore(
  state: GameState,
  amount: number,
  actorId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state) || !state.bank.offshoreUnlocked) return state;
  // Anti-exploit guard: Cannot wire borrowed Bank Credit funds into Offshore sanctuary
  const bankOwed = getTotalBankCreditOwed(state);
  const transferableChecking = Math.max(0, safeNonNeg(state.bank.checking) - bankOwed);
  const amt = safeCappedFloor(amount, transferableChecking);
  if (amt < BANK_ENGINE_RULES.minOffshoreDeposit) return state;

  const feeRate = getEffectiveCityOffshoreFeeRate(state);
  const fee = Math.round(amt * feeRate);
  const net = amt - fee;
  const feePct = Math.round(feeRate * 100);
  const nextInterestClock = computeWeightedOffshoreInterestClock(
    state.bank.offshore,
    state.bank.lastOffshoreInterestDay,
    net,
    state.day
  );

  const logged = recordLedger(
    {
      ...state,
      bank: {
        ...state.bank,
        checking: safeNonNeg(state.bank.checking) - amt,
        offshore: safeNonNeg(state.bank.offshore) + net,
        lastOffshoreInterestDay: nextInterestClock,
      },
    },
    {
      category: 'finance',
      kind: 'offshore_deposit',
      cityId: state.cityId,
      titleAr: `حوالة للأوفشور (+$${formatUsd(net)})`,
      titleEn: `Offshore Wire (+$${formatUsd(net)})`,
      detailAr: `من الحساب الجاري ($${formatUsd(amt)}) • رسوم هيكلة ${feePct}%: -$${formatUsd(fee)}`,
      detailEn: `From Checking ($${formatUsd(amt)}) • ${feePct}% shell wire fee: -$${formatUsd(fee)}`,
      cashDelta: -fee,
      severity: 'neutral',
    },
    { totalLaunderFees: fee }
  );
  return reconcileReputationRank(logged, actorId);
}

export function withdrawOffshore(state: GameState, amount: number): GameState {
  if (isActionCrisisLocked(state) || !state.bank.offshoreUnlocked) return state;
  const amt = safeCappedFloor(amount, state.bank.offshore);
  if (amt <= 0) return state;

  const feeRate = getEffectiveOffshoreRepatriationRate(state);
  const fee = Math.round(amt * feeRate);
  const net = amt - fee;
  const feePct = Math.round(feeRate * 100);

  const safeWireCap =
    BANK_ENGINE_RULES.offshoreSafeWireBaseCap +
    safeNonNeg(state.frontLevel) * BANK_ENGINE_RULES.offshoreSafeWirePerFront;
  const prevOffOut = safeNonNeg(state.offshoreWithdrawnToday);
  const nextOffOut = prevOffOut + amt;
  const newExcess = Math.max(
    0,
    Math.max(0, nextOffOut - safeWireCap) - Math.max(0, prevOffOut - safeWireCap)
  );
  const diffSuspMult = getDifficultyConfig(state.difficulty).suspicionMult;
  const wireSuspGain =
    newExcess > 0
      ? clamp(
          roundTo(
            (newExcess / safeWireCap) * BANK_ENGINE_RULES.offshoreWireSuspicionScale * diffSuspMult,
            1
          ),
          BANK_ENGINE_RULES.offshoreWireMinSuspicion,
          BANK_ENGINE_RULES.offshoreWireMaxSuspicion
        )
      : 0;

  return recordLedger(
    {
      ...state,
      offshoreWithdrawnToday: nextOffOut,
      suspicion:
        wireSuspGain > 0
          ? clamp(roundTo(safeNonNeg(state.suspicion) + wireSuspGain, 1), 0, 100)
          : state.suspicion,
      bank: {
        ...state.bank,
        checking: safeNonNeg(state.bank.checking) + net,
        offshore: safeNonNeg(state.bank.offshore) - amt,
      },
    },
    {
      category: 'finance',
      kind: 'offshore_withdraw',
      cityId: state.cityId,
      titleAr: `إعادة توطين من الأوفشور (+$${formatUsd(net)} للجاري)`,
      titleEn: `Offshore Repatriation (+$${formatUsd(net)} to Checking)`,
      detailAr:
        fee > 0
          ? `إجمالي مسحوب $${formatUsd(amt)} • رسوم إعادة توطين ${feePct}%: -$${formatUsd(fee)}`
          : `إجمالي مسحوب $${formatUsd(amt)} • رسوم إعادة توطين 0% ($0)`,
      detailEn:
        fee > 0
          ? `Gross $${formatUsd(amt)} • ${feePct}% repatriation fee: -$${formatUsd(fee)}`
          : `Gross $${formatUsd(amt)} • 0% repatriation fee ($0)`,
      cashDelta: fee > 0 ? -fee : undefined,
      severity: 'neutral',
    },
    fee > 0 ? { totalLaunderFees: fee } : undefined
  );
}

type BankLog = { type: 'success' | 'warn'; ar: string; en: string };

/** Pure settlement helper #1: Matured Term CDs -> Bank Checking. */
function settleMaturedCDs(
  cds: CDAccount[],
  day: number,
  cityId: string
): {
  remainingCDs: CDAccount[];
  checkingAdded: number;
  yieldEarned: number;
  logs: BankLog[];
  ledgerEntries: LedgerEntryInput[];
} {
  const remainingCDs: CDAccount[] = [];
  const logs: BankLog[] = [];
  const ledgerEntries: LedgerEntryInput[] = [];
  let checkingAdded = 0;
  let yieldEarned = 0;

  for (const cd of cds) {
    if (day >= cd.maturityDay) {
      const principal = safeNonNeg(cd.principal);
      const payout = Math.round(principal * (1 + safeNonNeg(cd.rate)));
      const profit = Math.max(0, payout - principal);
      checkingAdded += payout;
      yieldEarned += profit;
      logs.push({
        type: 'success',
        ar: `استحقت وديعة بنكية! تم إيداع $${formatUsd(payout)} في حسابك الجاري بالبنك.`,
        en: `CD matured! $${formatUsd(payout)} deposited safely into your Checking account.`,
      });
      ledgerEntries.push({
        category: 'finance',
        kind: 'cd_mature',
        cityId,
        cashDelta: profit > 0 ? profit : undefined,
        profit: profit > 0 ? profit : undefined,
        titleAr: `استحقاق وديعة بنكية ($${formatUsd(payout)})`,
        titleEn: `Term CD Matured ($${formatUsd(payout)})`,
        detailAr: `أصل $${formatUsd(principal)} + عائد $${formatUsd(profit)} → الحساب الجاري`,
        detailEn: `Principal $${formatUsd(principal)} + yield $${formatUsd(profit)} → Checking`,
        severity: 'positive',
      });
    } else {
      remainingCDs.push(cd);
    }
  }

  return { remainingCDs, checkingAdded, yieldEarned, logs, ledgerEntries };
}

/** Pure settlement helper #2: Monthly bond coupons, corporate defaults & principal maturities. */
function settleBondsDaily(
  bonds: BondHolding[],
  day: number,
  cityId: string,
  prngState: number
): {
  remainingBonds: BondHolding[];
  checkingAdded: number;
  yieldEarned: number;
  defaultLoss: number;
  nextPrng: number;
  logs: BankLog[];
  ledgerEntries: LedgerEntryInput[];
} {
  const remainingBonds: BondHolding[] = [];
  const logs: BankLog[] = [];
  const ledgerEntries: LedgerEntryInput[] = [];
  let checkingAdded = 0;
  let yieldEarned = 0;
  let defaultLoss = 0;
  let rng = prngState;

  for (const bond of bonds) {
    const updated = { ...bond };
    const principal = safeNonNeg(updated.principal);
    let defaulted = false;

    if (day - updated.lastCouponDay >= BANK_ENGINE_RULES.monthlyCycleDays) {
      if (updated.kind === 'corp') {
        const r = nextRand(rng);
        rng = r.nextState;
        if (r.value < BANK_CONSTANTS.corpBondDefaultChance) {
          defaulted = true;
          const recovery = Math.round(principal * BANK_ENGINE_RULES.corpBondRecoveryRatio);
          const loss = Math.max(0, principal - recovery);
          checkingAdded += recovery;
          defaultLoss += loss;
          logs.push({
            type: 'warn',
            ar: `تعثرت شركة سندات! تم استرداد $${formatUsd(recovery)} وإيداعها في حسابك الجاري (من أصل $${formatUsd(principal)}).`,
            en: `Corporate bond defaulted! Recovered $${formatUsd(recovery)} into Checking (of $${formatUsd(principal)}).`,
          });
          ledgerEntries.push({
            category: 'finance',
            kind: 'bond_default',
            cityId,
            profit: -loss,
            titleAr: `تعثر سند شركات (-$${formatUsd(loss)})`,
            titleEn: `Corporate Bond Default (-$${formatUsd(loss)})`,
            detailAr: `تم استرداد $${formatUsd(recovery)} (55%) إلى الجاري من أصل $${formatUsd(principal)}`,
            detailEn: `Recovered $${formatUsd(recovery)} (55%) to Checking of $${formatUsd(principal)} principal`,
            severity: 'danger',
          });
        }
      }

      if (!defaulted) {
        const coupon = Math.round(principal * safeNonNeg(updated.monthlyCouponRate));
        checkingAdded += coupon;
        yieldEarned += coupon;
        updated.lastCouponDay = day;
        logs.push({
          type: 'success',
          ar: `صُرف عائد سندات شهري ($${formatUsd(coupon)}) في حسابك الجاري بالبنك.`,
          en: `Monthly bond coupon ($${formatUsd(coupon)}) deposited into Checking.`,
        });
        ledgerEntries.push({
          category: 'finance',
          kind: 'bond_coupon',
          cityId,
          cashDelta: coupon,
          profit: coupon,
          titleAr: `كوبون سندات شهري (+$${formatUsd(coupon)})`,
          titleEn: `Monthly Bond Coupon (+$${formatUsd(coupon)})`,
          detailAr: `${updated.kind === 'gov' ? 'سندات حكومية' : 'سندات شركات'} (أصل $${formatUsd(principal)}) → الحساب الجاري`,
          detailEn: `${updated.kind === 'gov' ? 'Gov Bond' : 'Corp Bond'} ($${formatUsd(principal)} principal) → Checking`,
          severity: 'positive',
        });
      }
    }

    if (!defaulted) {
      if (day >= updated.maturityDay) {
        checkingAdded += principal;
        logs.push({
          type: 'success',
          ar: `استحق أصل سند بقيمة $${formatUsd(principal)} وتم إيداعه في حسابك الجاري.`,
          en: `Bond matured: $${formatUsd(principal)} principal deposited into Checking.`,
        });
        ledgerEntries.push({
          category: 'finance',
          kind: 'bond_mature',
          cityId,
          titleAr: `استحقاق أصل سند ($${formatUsd(principal)})`,
          titleEn: `Bond Principal Matured ($${formatUsd(principal)})`,
          detailAr: 'تمت إعادة أصل السند بالكامل إلى الحساب الجاري',
          detailEn: 'Full bond principal returned to Checking',
          severity: 'positive',
        });
      } else {
        remainingBonds.push(updated);
      }
    }
  }

  return { remainingBonds, checkingAdded, yieldEarned, defaultLoss, nextPrng: rng, logs, ledgerEntries };
}

/** Pure settlement helper #3: Monthly Offshore compounding catch-up (ENG-10). */
function settleOffshoreMonthlyInterest(
  bank: GameState['bank'],
  day: number,
  cityId: string
): {
  offshore: number;
  lastOffshoreInterestDay: number;
  yieldEarned: number;
  logs: BankLog[];
  ledgerEntries: LedgerEntryInput[];
} {
  const cycle = BANK_ENGINE_RULES.monthlyCycleDays;
  let offshore = safeNonNeg(bank.offshore);
  let lastOffshoreInterestDay =
    offshore <= 0
      ? Math.floor(day / cycle) * cycle
      : typeof bank.lastOffshoreInterestDay === 'number' && Number.isFinite(bank.lastOffshoreInterestDay)
      ? bank.lastOffshoreInterestDay
      : Math.floor(Math.max(0, day - 1) / cycle) * cycle;

  const logs: BankLog[] = [];
  const ledgerEntries: LedgerEntryInput[] = [];
  let yieldEarned = 0;

  if (offshore > 0 && day - lastOffshoreInterestDay >= cycle) {
    const monthsDue = Math.floor((day - lastOffshoreInterestDay) / cycle);
    for (let m = 0; m < monthsDue; m++) {
      const interest = Math.round(offshore * BANK_CONSTANTS.offshoreMonthlyRate);
      if (interest > 0) {
        offshore += interest;
        yieldEarned += interest;
      }
    }
    lastOffshoreInterestDay += monthsDue * cycle;

    if (yieldEarned > 0) {
      logs.push({
        type: 'success',
        ar: `أرباح حساب الأوفشور الشهرية: +$${formatUsd(yieldEarned)}.`,
        en: `Monthly Offshore account interest: +$${formatUsd(yieldEarned)}.`,
      });
      ledgerEntries.push({
        category: 'finance',
        kind: 'offshore_interest',
        cityId,
        cashDelta: yieldEarned,
        profit: yieldEarned,
        titleAr: `فائدة الأوفشور الشهرية (+$${formatUsd(yieldEarned)})`,
        titleEn: `Offshore Monthly Interest (+$${formatUsd(yieldEarned)})`,
        detailAr:
          monthsDue > 1
            ? `تسوية ${monthsDue} أشهر • الرصيد الجديد $${formatUsd(offshore)}`
            : `الرصيد الجديد في الأوفشور $${formatUsd(offshore)}`,
        detailEn:
          monthsDue > 1
            ? `${monthsDue} cycles settled • New Offshore balance $${formatUsd(offshore)}`
            : `New Offshore balance $${formatUsd(offshore)}`,
        severity: 'positive',
      });
    }
  }

  return { offshore, lastOffshoreInterestDay, yieldEarned, logs, ledgerEntries };
}

export function processDailyBankTick(state: GameState): {
  nextBank: GameState['bank'];
  cleanCashAdded: number;
  bankYieldEarned: number;
  bondDefaultLoss: number;
  nextPrng: number;
  logs: BankLog[];
  ledgerEntries: LedgerEntryInput[];
} {
  const cdRes = settleMaturedCDs(state.bank.cds, state.day, state.cityId);
  const bondRes = settleBondsDaily(state.bank.bonds, state.day, state.cityId, state.prngState);
  const offRes = settleOffshoreMonthlyInterest(state.bank, state.day, state.cityId);

  return {
    nextBank: {
      ...state.bank,
      checking: safeNonNeg(state.bank.checking) + cdRes.checkingAdded + bondRes.checkingAdded,
      offshore: offRes.offshore,
      lastOffshoreInterestDay: offRes.lastOffshoreInterestDay,
      cds: cdRes.remainingCDs,
      bonds: bondRes.remainingBonds,
    },
    cleanCashAdded: 0,
    bankYieldEarned: cdRes.yieldEarned + bondRes.yieldEarned + offRes.yieldEarned,
    bondDefaultLoss: bondRes.defaultLoss,
    nextPrng: bondRes.nextPrng,
    logs: [...cdRes.logs, ...bondRes.logs, ...offRes.logs],
    ledgerEntries: [...cdRes.ledgerEntries, ...bondRes.ledgerEntries, ...offRes.ledgerEntries],
  };
}
