import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { BANK_CONSTANTS, CD_OPTIONS } from '../data/upgrades';
import { GameState } from './types';
import { nextRand } from './prng';
import { LedgerEntryInput, recordLedger } from './ledger';
import { reconcileReputationRank } from './reputation';
import { isLayingLow } from './heatOps';
import {
  getEffectiveCityOffshoreFeeRate,
  getEffectiveOffshoreRepatriationRate,
} from './worldEvents';

/**
 * Realistic Offshore wire structuring fee:
 * Scales down as your Legal Front shell corporate network matures:
 * Front Lv.1-2 (idx 0-1): 8% | Lv.3-4 (idx 2-3): 6% | Lv.5-6 (idx 4-5): 4%
 */
export function getOffshoreWireFeeRate(frontLevel: number): number {
  if (frontLevel >= 4) return 0.04;
  if (frontLevel >= 2) return 0.06;
  return BANK_CONSTANTS.offshoreDepositFee;
}

export function getOffshoreRepatriationFeeRate(): number {
  return BANK_CONSTANTS.offshoreWithdrawFee;
}

/**
 * Helper: spends Clean Cash first, then falls back to Bank Checking.
 * Prevents UX friction now that matured CDs/Bonds deposit safely into Checking.
 */
function spendCleanOrChecking(
  state: GameState,
  amount: number
): { cleanCash: number; checking: number } | null {
  const available = state.cleanCash + state.bank.checking;
  if (available < amount) return null;
  let cleanCash = state.cleanCash;
  let checking = state.bank.checking;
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
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  if (!Number.isFinite(amount) || amount <= 0) return state;
  const amt = Math.floor(Math.min(amount, state.cleanCash));
  if (amt <= 0) return state;
  const prevDeposited = Math.max(0, state.bankDepositedToday ?? 0);
  const nextDeposited = prevDeposited + amt;
  const prevBrackets = Math.floor(prevDeposited / BANK_CONSTANTS.ctrDepositThreshold);
  const nextBrackets = Math.floor(nextDeposited / BANK_CONSTANTS.ctrDepositThreshold);
  const crossedBrackets = Math.max(0, nextBrackets - prevBrackets);
  const diffSuspMult = DIFFICULTY_CONFIGS[state.difficulty || 'medium'].suspicionMult;
  const ctrBump = crossedBrackets > 0 ? Math.max(1, Math.round(crossedBrackets * BANK_CONSTANTS.ctrSuspicionBump * diffSuspMult)) : 0;

  return recordLedger(
    {
      ...state,
      cleanCash: state.cleanCash - amt,
      bankDepositedToday: nextDeposited,
      suspicion: Math.min(100, state.suspicion + ctrBump),
      bank: { ...state.bank, checking: state.bank.checking + amt },
    },
    {
      category: 'finance',
      kind: 'bank_deposit',
      cityId: state.cityId,
      titleAr: `إيداع في الحساب الجاري ($${amt.toLocaleString()})`,
      titleEn: `Deposited $${amt.toLocaleString()} into Checking`,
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
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  if (!Number.isFinite(amount) || amount <= 0) return state;
  const amt = Math.floor(Math.min(amount, state.bank.checking));
  if (amt <= 0) return state;
  // Anti-Smurfing (Sector C Fix #1): Track cumulative daily withdrawals under high Heat (>=80%)
  const prevWithdrawn = Math.max(0, state.bankWithdrawnToday ?? 0);
  const nextWithdrawn = prevWithdrawn + amt;
  const prevBr = Math.floor(prevWithdrawn / 10_000);
  const nextBr = Math.floor(nextWithdrawn / 10_000);
  const crossed = Math.max(0, nextBr - prevBr);
  const diffSuspMult = DIFFICULTY_CONFIGS[state.difficulty || 'medium'].suspicionMult;
  const suspicionBump = state.heat >= 80 && crossed > 0 ? Math.min(25, Math.max(1, Math.round(crossed * 4 * diffSuspMult))) : 0;
  return recordLedger(
    {
      ...state,
      cleanCash: state.cleanCash + amt,
      bankWithdrawnToday: nextWithdrawn,
      suspicion: Math.min(100, state.suspicion + suspicionBump),
      bank: { ...state.bank, checking: state.bank.checking - amt },
    },
    {
      category: 'finance',
      kind: 'bank_withdraw',
      cityId: state.cityId,
      titleAr: `سحب من الحساب الجاري ($${amt.toLocaleString()})`,
      titleEn: `Withdrew $${amt.toLocaleString()} from Checking`,
      detailAr: suspicionBump > 0 ? `سحب كبير أثناء حرارة عالية (+${suspicionBump}% شك)` : 'سحب إلى الكاش النظيف',
      detailEn: suspicionBump > 0 ? `Large high-Heat withdrawal (+${suspicionBump}% Suspicion)` : 'Withdrawn to Clean Cash',
      cashDelta: 0,
      severity: suspicionBump > 0 ? 'warn' : 'neutral',
    }
  );
}

export function openCD(
  state: GameState,
  amount: number,
  termDays: number
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  if (!Number.isFinite(amount) || amount <= 0) return state;
  const opt = CD_OPTIONS.find((o) => o.termDays === termDays);
  const available = state.cleanCash + state.bank.checking;
  const amt = Math.floor(Math.min(amount, available));
  if (!opt || amt < 1000) return state;

  const paid = spendCleanOrChecking(state, amt);
  if (!paid) return state;

  const id = `cd-${state.day}-${state.logSeq + 1}`;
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
          {
            id,
            principal: amt,
            rate: opt.rate,
            termDays: opt.termDays,
            startDay: state.day,
            maturityDay: state.day + opt.termDays,
          },
        ],
      },
    },
    {
      category: 'finance',
      kind: 'open_cd',
      cityId: state.cityId,
      titleAr: `ربط شهادة بنكية (${opt.termDays} يوم) — $${amt.toLocaleString()}`,
      titleEn: `Opened ${opt.termDays}d Term CD — $${amt.toLocaleString()}`,
      detailAr: `العائد المتوقع: +${Math.round(opt.rate * 100)}% (الاستحقاق يوم ${state.day + opt.termDays})`,
      detailEn: `Return: +${Math.round(opt.rate * 100)}% (Matures Day ${state.day + opt.termDays})`,
      cashDelta: -amt,
      severity: 'neutral',
    }
  );
}

export function breakCD(state: GameState, cdId: string): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  const cd = state.bank.cds.find((c) => c.id === cdId);
  if (!cd) return state;

  const returned = Math.round(cd.principal * (1 - BANK_CONSTANTS.cdEarlyPenalty));
  const penalty = cd.principal - returned;
  return recordLedger(
    {
      ...state,
      bank: {
        ...state.bank,
        checking: state.bank.checking + returned,
        cds: state.bank.cds.filter((c) => c.id !== cdId),
      },
    },
    {
      category: 'finance',
      kind: 'break_cd',
      cityId: state.cityId,
      titleAr: `كسر شهادة مبكرًا (+$${returned.toLocaleString()})`,
      titleEn: `Broke CD Early (+$${returned.toLocaleString()})`,
      detailAr: `غرامة كسر مبكر: -$${penalty.toLocaleString()}`,
      detailEn: `Early break penalty: -$${penalty.toLocaleString()}`,
      cashDelta: returned,
      severity: 'warn',
    }
  );
}

export function buyBond(
  state: GameState,
  kind: 'gov' | 'corp',
  amount: number
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  if (!Number.isFinite(amount) || amount <= 0) return state;
  const available = state.cleanCash + state.bank.checking;
  const amt = Math.floor(Math.min(amount, available));
  if (amt < 2500) return state;

  const paid = spendCleanOrChecking(state, amt);
  if (!paid) return state;

  const id = `bond-${kind}-${state.day}-${state.logSeq + 1}`;
  const rate =
    kind === 'gov'
      ? BANK_CONSTANTS.govBondMonthlyCoupon
      : BANK_CONSTANTS.corpBondMonthlyCoupon;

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
            maturityDay: state.day + 180,
            lastCouponDay: state.day,
          },
        ],
      },
    },
    {
      category: 'finance',
      kind: 'buy_bond',
      cityId: state.cityId,
      titleAr: `شراء سندات ${kind === 'gov' ? 'حكومية' : 'شركات'} — $${amt.toLocaleString()}`,
      titleEn: `Bought ${kind === 'gov' ? 'Gov' : 'Corp'} Bond — $${amt.toLocaleString()}`,
      detailAr: `كوبون شهري ${(rate * 100).toFixed(1)}% لمدة 180 يومًا`,
      detailEn: `${(rate * 100).toFixed(1)}% monthly coupon for 180 days`,
      cashDelta: -amt,
      severity: 'neutral',
    }
  );
}

export function sellBondEarly(state: GameState, bondId: string): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  const bond = state.bank.bonds.find((b) => b.id === bondId);
  if (!bond) return state;

  const returned = Math.round(
    bond.principal * (1 - BANK_CONSTANTS.bondEarlyPenalty)
  );
  const penalty = bond.principal - returned;
  return recordLedger(
    {
      ...state,
      bank: {
        ...state.bank,
        checking: state.bank.checking + returned,
        bonds: state.bank.bonds.filter((b) => b.id !== bondId),
      },
    },
    {
      category: 'finance',
      kind: 'sell_bond',
      cityId: state.cityId,
      titleAr: `بيع سندات مبكرًا (+$${returned.toLocaleString()})`,
      titleEn: `Sold Bond Early (+$${returned.toLocaleString()})`,
      detailAr: `غرامة بيع مبكر: -$${penalty.toLocaleString()}`,
      detailEn: `Early sale penalty: -$${penalty.toLocaleString()}`,
      cashDelta: returned,
      severity: 'warn',
    }
  );
}

export function unlockOffshore(state: GameState): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  if (state.bank.offshoreUnlocked) return state;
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
      titleAr: `فتح حساب الأوفشور السري ($${BANK_CONSTANTS.offshoreUnlockCost.toLocaleString()})`,
      titleEn: `Unlocked Offshore Account ($${BANK_CONSTANTS.offshoreUnlockCost.toLocaleString()})`,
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
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  if (!state.bank.offshoreUnlocked || !Number.isFinite(amount) || amount <= 0) return state;
  const amt = Math.floor(Math.min(amount, state.bank.checking));
  if (amt < 1000) return state;

  const feeRate = getEffectiveCityOffshoreFeeRate(state);
  const fee = Math.round(amt * feeRate);
  const net = amt - fee;
  const feePct = Math.round(feeRate * 100);

  const logged = recordLedger(
    {
      ...state,
      bank: {
        ...state.bank,
        checking: state.bank.checking - amt,
        offshore: state.bank.offshore + net,
        // E1-03 [P1] Anti-Exploit: Weighted-average interest clock blocks $1K seed-deposit Day 29->30 sniping AND Day 20-29 fresh snipes!
        lastOffshoreInterestDay: (() => {
          const prevBal = Math.max(0, state.bank.offshore);
          if (prevBal <= 0) {
            return state.day % 30 >= 20 ? state.day : Math.floor(state.day / 30) * 30;
          }
          const prevClock = state.bank.lastOffshoreInterestDay ?? Math.floor(state.day / 30) * 30;
          return Math.round((prevBal * prevClock + net * state.day) / Math.max(1, prevBal + net));
        })(),
      },
    },
    {
      category: 'finance',
      kind: 'offshore_deposit',
      cityId: state.cityId,
      titleAr: `حوالة للأوفشور (+$${net.toLocaleString()})`,
      titleEn: `Offshore Wire (+$${net.toLocaleString()})`,
      detailAr: `من الحساب الجاري ($${amt.toLocaleString()}) • رسوم هيكلة ${feePct}%: -$${fee.toLocaleString()}`,
      detailEn: `From Checking ($${amt.toLocaleString()}) • ${feePct}% shell wire fee: -$${fee.toLocaleString()}`,
      cashDelta: -fee,
      severity: 'neutral',
    },
    { totalLaunderFees: fee }
  );
  return reconcileReputationRank(logged, actorId);
}

export function withdrawOffshore(state: GameState, amount: number): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  if (!state.bank.offshoreUnlocked || !Number.isFinite(amount) || amount <= 0) return state;
  const amt = Math.floor(Math.min(amount, state.bank.offshore));
  if (amt <= 0) return state;

  const feeRate = getEffectiveOffshoreRepatriationRate(state);
  const fee = Math.round(amt * feeRate);
  const net = amt - fee;
  const feePct = Math.round(feeRate * 100);

  // Anti-Smurfing (Sector C Fix #1): Enforce daily cumulative Offshore repatriation safe wire cap
  const safeWireCap = 250_000 + Math.max(0, state.frontLevel || 0) * 150_000;
  const prevOffOut = Math.max(0, state.offshoreWithdrawnToday ?? 0);
  const nextOffOut = prevOffOut + amt;
  const prevExcess = Math.max(0, prevOffOut - safeWireCap);
  const nextExcess = Math.max(0, nextOffOut - safeWireCap);
  const newExcess = Math.max(0, nextExcess - prevExcess);
  const diffSuspMult = DIFFICULTY_CONFIGS[state.difficulty || 'medium'].suspicionMult;
  const wireSuspGain =
    newExcess > 0
      ? Math.min(22, Math.max(2, Math.round((newExcess / safeWireCap) * 6 * diffSuspMult * 10) / 10))
      : 0;

  return recordLedger(
    {
      ...state,
      offshoreWithdrawnToday: nextOffOut,
      suspicion:
        wireSuspGain > 0
          ? Math.min(100, Math.round((state.suspicion + wireSuspGain) * 10) / 10)
          : state.suspicion,
      bank: {
        ...state.bank,
        checking: state.bank.checking + net,
        offshore: state.bank.offshore - amt,
      },
    },
    {
      category: 'finance',
      kind: 'offshore_withdraw',
      cityId: state.cityId,
      titleAr: `إعادة توطين من الأوفشور (+$${net.toLocaleString()} للجاري)`,
      titleEn: `Offshore Repatriation (+$${net.toLocaleString()} to Checking)`,
      detailAr:
        fee > 0
          ? `إجمالي مسحوب $${amt.toLocaleString()} • رسوم إعادة توطين ${feePct}%: -$${fee.toLocaleString()}`
          : `إجمالي مسحوب $${amt.toLocaleString()} • رسوم إعادة توطين 0% ($0)`,
      detailEn:
        fee > 0
          ? `Gross $${amt.toLocaleString()} • ${feePct}% repatriation fee: -$${fee.toLocaleString()}`
          : `Gross $${amt.toLocaleString()} • 0% repatriation fee ($0)`,
      cashDelta: fee > 0 ? -fee : undefined,
      severity: 'neutral',
    },
    fee > 0 ? { totalLaunderFees: fee } : undefined
  );
}

export function processDailyBankTick(
  state: GameState
): {
  nextBank: GameState['bank'];
  cleanCashAdded: number;
  bankYieldEarned: number;
  bondDefaultLoss: number;
  nextPrng: number;
  logs: { type: 'success' | 'warn'; ar: string; en: string }[];
  ledgerEntries: LedgerEntryInput[];
} {
  let checkingAdded = 0;
  let bankYieldEarned = 0;
  let bondDefaultLoss = 0;
  let rng = state.prngState;
  const logs: { type: 'success' | 'warn'; ar: string; en: string }[] = [];
  const ledgerEntries: LedgerEntryInput[] = [];

  // 1. Matured CDs -> deposited safely into Bank Checking
  const remainingCDs = [];
  for (const cd of state.bank.cds) {
    if (state.day >= cd.maturityDay) {
      const payout = Math.round(cd.principal * (1 + cd.rate));
      const profit = Math.max(0, payout - cd.principal);
      checkingAdded += payout;
      bankYieldEarned += profit;
      logs.push({
        type: 'success',
        ar: `استحقت وديعة بنكية! تم إيداع $${payout.toLocaleString()} في حسابك الجاري بالبنك.`,
        en: `CD matured! $${payout.toLocaleString()} deposited safely into your Checking account.`,
      });
      ledgerEntries.push({
        category: 'finance',
        kind: 'cd_mature',
        cityId: state.cityId,
        cashDelta: profit > 0 ? profit : undefined,
        profit: profit > 0 ? profit : undefined,
        titleAr: `استحقاق وديعة بنكية ($${payout.toLocaleString()})`,
        titleEn: `Term CD Matured ($${payout.toLocaleString()})`,
        detailAr: `أصل $${cd.principal.toLocaleString()} + عائد $${profit.toLocaleString()} → الحساب الجاري`,
        detailEn: `Principal $${cd.principal.toLocaleString()} + yield $${profit.toLocaleString()} → Checking`,
        severity: 'positive',
      });
    } else {
      remainingCDs.push(cd);
    }
  }

  // 2. Bonds -> coupons & maturities deposited into Bank Checking
  const remainingBonds = [];
  for (const bond of state.bank.bonds) {
    let updated = { ...bond };
    let defaulted = false;

    if (state.day - updated.lastCouponDay >= 30) {
      if (updated.kind === 'corp') {
        const r = nextRand(rng);
        rng = r.nextState;
        if (r.value < BANK_CONSTANTS.corpBondDefaultChance) {
          defaulted = true;
          const recovery = Math.round(updated.principal * 0.55);
          const loss = Math.max(0, updated.principal - recovery);
          checkingAdded += recovery;
          bondDefaultLoss += loss;
          logs.push({
            type: 'warn',
            ar: `تعثرت شركة سندات! تم استرداد $${recovery.toLocaleString()} وإيداعها في حسابك الجاري (من أصل $${updated.principal.toLocaleString()}).`,
            en: `Corporate bond defaulted! Recovered $${recovery.toLocaleString()} into Checking (of $${updated.principal.toLocaleString()}).`,
          });
          ledgerEntries.push({
            category: 'finance',
            kind: 'bond_default',
            cityId: state.cityId,
            profit: -loss,
            titleAr: `تعثر سند شركات (-$${loss.toLocaleString()})`,
            titleEn: `Corporate Bond Default (-$${loss.toLocaleString()})`,
            detailAr: `تم استرداد $${recovery.toLocaleString()} (55%) إلى الجاري من أصل $${updated.principal.toLocaleString()}`,
            detailEn: `Recovered $${recovery.toLocaleString()} (55%) to Checking of $${updated.principal.toLocaleString()} principal`,
            severity: 'danger',
          });
        }
      }

      if (!defaulted) {
        const coupon = Math.round(updated.principal * updated.monthlyCouponRate);
        checkingAdded += coupon;
        bankYieldEarned += coupon;
        updated.lastCouponDay = state.day;
        logs.push({
          type: 'success',
          ar: `صُرف عائد سندات شهري ($${coupon.toLocaleString()}) في حسابك الجاري بالبنك.`,
          en: `Monthly bond coupon ($${coupon.toLocaleString()}) deposited into Checking.`,
        });
        ledgerEntries.push({
          category: 'finance',
          kind: 'bond_coupon',
          cityId: state.cityId,
          cashDelta: coupon,
          profit: coupon,
          titleAr: `كوبون سندات شهري (+$${coupon.toLocaleString()})`,
          titleEn: `Monthly Bond Coupon (+$${coupon.toLocaleString()})`,
          detailAr: `${updated.kind === 'gov' ? 'سندات حكومية' : 'سندات شركات'} (أصل $${updated.principal.toLocaleString()}) → الحساب الجاري`,
          detailEn: `${updated.kind === 'gov' ? 'Gov Bond' : 'Corp Bond'} ($${updated.principal.toLocaleString()} principal) → Checking`,
          severity: 'positive',
        });
      }
    }

    if (!defaulted) {
      if (state.day >= updated.maturityDay) {
        checkingAdded += updated.principal;
        logs.push({
          type: 'success',
          ar: `استحق أصل سند بقيمة $${updated.principal.toLocaleString()} وتم إيداعه في حسابك الجاري.`,
          en: `Bond matured: $${updated.principal.toLocaleString()} principal deposited into Checking.`,
        });
        ledgerEntries.push({
          category: 'finance',
          kind: 'bond_mature',
          cityId: state.cityId,
          titleAr: `استحقاق أصل سند ($${updated.principal.toLocaleString()})`,
          titleEn: `Bond Principal Matured ($${updated.principal.toLocaleString()})`,
          detailAr: 'تمت إعادة أصل السند بالكامل إلى الحساب الجاري',
          detailEn: 'Full bond principal returned to Checking',
          severity: 'positive',
        });
      } else {
        remainingBonds.push(updated);
      }
    }
  }

  // 3. ENG-10: Offshore monthly interest (catches up missed 30-day cycles if prison jumped past day % 30 === 0)
  let offshore = state.bank.offshore;
  let lastOffshoreInterestDay =
    offshore <= 0
      ? Math.floor(state.day / 30) * 30
      : state.bank.lastOffshoreInterestDay ??
        Math.floor(Math.max(0, state.day - 1) / 30) * 30;
  if (offshore > 0 && state.day - lastOffshoreInterestDay >= 30) {
    const monthsDue = Math.floor((state.day - lastOffshoreInterestDay) / 30);
    let totalInterest = 0;
    for (let m = 0; m < monthsDue; m++) {
      const interest = Math.round(offshore * BANK_CONSTANTS.offshoreMonthlyRate);
      if (interest > 0) {
        offshore += interest;
        totalInterest += interest;
      }
    }
    lastOffshoreInterestDay += monthsDue * 30;
    if (totalInterest > 0) {
      bankYieldEarned += totalInterest;
      logs.push({
        type: 'success',
        ar: `أرباح حساب الأوفشور الشهرية: +$${totalInterest.toLocaleString()}.`,
        en: `Monthly Offshore account interest: +$${totalInterest.toLocaleString()}.`,
      });
      ledgerEntries.push({
        category: 'finance',
        kind: 'offshore_interest',
        cityId: state.cityId,
        cashDelta: totalInterest,
        profit: totalInterest,
        titleAr: `فائدة الأوفشور الشهرية (+$${totalInterest.toLocaleString()})`,
        titleEn: `Offshore Monthly Interest (+$${totalInterest.toLocaleString()})`,
        detailAr:
          monthsDue > 1
            ? `تسوية ${monthsDue} أشهر • الرصيد الجديد $${offshore.toLocaleString()}`
            : `الرصيد الجديد في الأوفشور $${offshore.toLocaleString()}`,
        detailEn:
          monthsDue > 1
            ? `${monthsDue} cycles settled • New Offshore balance $${offshore.toLocaleString()}`
            : `New Offshore balance $${offshore.toLocaleString()}`,
        severity: 'positive',
      });
    }
  }

  return {
    nextBank: {
      ...state.bank,
      checking: state.bank.checking + checkingAdded,
      offshore,
      lastOffshoreInterestDay,
      cds: remainingCDs,
      bonds: remainingBonds,
    },
    cleanCashAdded: 0,
    bankYieldEarned,
    bondDefaultLoss,
    nextPrng: rng,
    logs,
    ledgerEntries,
  };
}