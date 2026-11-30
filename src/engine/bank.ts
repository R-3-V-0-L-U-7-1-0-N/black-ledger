import { BANK_CONSTANTS, CD_OPTIONS } from '../data/upgrades';
import { GameState } from './types';
import { nextRand } from './prng';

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
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  const amt = Math.floor(Math.min(amount, state.cleanCash));
  if (amt <= 0) return state;
  return {
    ...state,
    cleanCash: state.cleanCash - amt,
    bank: { ...state.bank, checking: state.bank.checking + amt },
  };
}

export function withdrawChecking(state: GameState, amount: number): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  const amt = Math.floor(Math.min(amount, state.bank.checking));
  if (amt <= 0) return state;
  // High Heat large bank withdrawals raise minor suspicion
  const suspicionBump = state.heat >= 80 && amt >= 10000 ? 4 : 0;
  return {
    ...state,
    cleanCash: state.cleanCash + amt,
    suspicion: Math.min(100, state.suspicion + suspicionBump),
    bank: { ...state.bank, checking: state.bank.checking - amt },
  };
}

export function openCD(
  state: GameState,
  amount: number,
  termDays: number
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  const opt = CD_OPTIONS.find((o) => o.termDays === termDays);
  const available = state.cleanCash + state.bank.checking;
  const amt = Math.floor(Math.min(amount, available));
  if (!opt || amt < 1000) return state;

  const paid = spendCleanOrChecking(state, amt);
  if (!paid) return state;

  const id = `cd-${state.day}-${state.logSeq + 1}`;
  return {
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
  };
}

export function breakCD(state: GameState, cdId: string): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  const cd = state.bank.cds.find((c) => c.id === cdId);
  if (!cd) return state;

  const returned = Math.round(cd.principal * (1 - BANK_CONSTANTS.cdEarlyPenalty));
  return {
    ...state,
    bank: {
      ...state.bank,
      checking: state.bank.checking + returned,
      cds: state.bank.cds.filter((c) => c.id !== cdId),
    },
  };
}

export function buyBond(
  state: GameState,
  kind: 'gov' | 'corp',
  amount: number
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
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

  return {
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
  };
}

export function sellBondEarly(state: GameState, bondId: string): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  const bond = state.bank.bonds.find((b) => b.id === bondId);
  if (!bond) return state;

  const returned = Math.round(
    bond.principal * (1 - BANK_CONSTANTS.bondEarlyPenalty)
  );
  return {
    ...state,
    bank: {
      ...state.bank,
      checking: state.bank.checking + returned,
      bonds: state.bank.bonds.filter((b) => b.id !== bondId),
    },
  };
}

export function unlockOffshore(state: GameState): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  if (state.bank.offshoreUnlocked) return state;
  const paid = spendCleanOrChecking(state, BANK_CONSTANTS.offshoreUnlockCost);
  if (!paid) return state;
  return {
    ...state,
    cleanCash: paid.cleanCash,
    bank: { ...state.bank, checking: paid.checking, offshoreUnlocked: true },
  };
}

export function depositOffshore(state: GameState, amount: number): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  if (!state.bank.offshoreUnlocked) return state;
  const available = state.cleanCash + state.bank.checking;
  const amt = Math.floor(Math.min(amount, available));
  if (amt < 1000) return state;

  const paid = spendCleanOrChecking(state, amt);
  if (!paid) return state;

  const net = Math.round(amt * (1 - BANK_CONSTANTS.offshoreDepositFee));
  return {
    ...state,
    cleanCash: paid.cleanCash,
    bank: {
      ...state.bank,
      checking: paid.checking,
      offshore: state.bank.offshore + net,
    },
  };
}

export function withdrawOffshore(state: GameState, amount: number): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  const amt = Math.floor(Math.min(amount, state.bank.offshore));
  if (amt <= 0) return state;
  return {
    ...state,
    cleanCash: state.cleanCash + amt,
    bank: { ...state.bank, offshore: state.bank.offshore - amt },
  };
}

export function processDailyBankTick(
  state: GameState
): {
  nextBank: GameState['bank'];
  cleanCashAdded: number;
  nextPrng: number;
  logs: { type: 'success' | 'warn'; ar: string; en: string }[];
} {
  let checkingAdded = 0;
  let rng = state.prngState;
  const logs: { type: 'success' | 'warn'; ar: string; en: string }[] = [];

  // 1. Matured CDs -> deposited safely into Bank Checking
  const remainingCDs = [];
  for (const cd of state.bank.cds) {
    if (state.day >= cd.maturityDay) {
      const payout = Math.round(cd.principal * (1 + cd.rate));
      checkingAdded += payout;
      logs.push({
        type: 'success',
        ar: `استحقت وديعة بنكية! تم إيداع $${payout.toLocaleString()} في حسابك الجاري بالبنك.`,
        en: `CD matured! $${payout.toLocaleString()} deposited safely into your Checking account.`,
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
          const recovery = Math.round(updated.principal * 0.35);
          checkingAdded += recovery;
          logs.push({
            type: 'warn',
            ar: `تعثرت شركة سندات! تم استرداد $${recovery.toLocaleString()} وإيداعها في حسابك الجاري (من أصل $${updated.principal.toLocaleString()}).`,
            en: `Corporate bond defaulted! Recovered $${recovery.toLocaleString()} into Checking (of $${updated.principal.toLocaleString()}).`,
          });
        }
      }

      if (!defaulted) {
        const coupon = Math.round(updated.principal * updated.monthlyCouponRate);
        checkingAdded += coupon;
        updated.lastCouponDay = state.day;
        logs.push({
          type: 'success',
          ar: `صُرف عائد سندات شهري ($${coupon.toLocaleString()}) في حسابك الجاري بالبنك.`,
          en: `Monthly bond coupon ($${coupon.toLocaleString()}) deposited into Checking.`,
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
      } else {
        remainingBonds.push(updated);
      }
    }
  }

  // 3. Offshore monthly interest
  let offshore = state.bank.offshore;
  if (offshore > 0 && state.day % 30 === 0) {
    const interest = Math.round(offshore * BANK_CONSTANTS.offshoreMonthlyRate);
    if (interest > 0) {
      offshore += interest;
      logs.push({
        type: 'success',
        ar: `أرباح حساب الأوفشور الشهرية: +$${interest.toLocaleString()}.`,
        en: `Monthly Offshore account interest: +$${interest.toLocaleString()}.`,
      });
    }
  }

  return {
    nextBank: {
      ...state.bank,
      checking: state.bank.checking + checkingAdded,
      offshore,
      cds: remainingCDs,
      bonds: remainingBonds,
    },
    cleanCashAdded: 0,
    nextPrng: rng,
    logs,
  };
}