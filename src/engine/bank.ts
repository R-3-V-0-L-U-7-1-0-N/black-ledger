import { BANK_CONSTANTS, CD_OPTIONS } from '../data/upgrades';
import { GameState } from './types';
import { nextRand } from './prng';

export function depositChecking(state: GameState, amount: number): GameState {
  const amt = Math.floor(Math.min(amount, state.cleanCash));
  if (amt <= 0) return state;
  return {
    ...state,
    cleanCash: state.cleanCash - amt,
    bank: { ...state.bank, checking: state.bank.checking + amt },
  };
}

export function withdrawChecking(state: GameState, amount: number): GameState {
  const amt = Math.floor(Math.min(amount, state.bank.checking));
  if (amt <= 0) return state;
  return {
    ...state,
    cleanCash: state.cleanCash + amt,
    bank: { ...state.bank, checking: state.bank.checking - amt },
  };
}

export function openCD(
  state: GameState,
  amount: number,
  termDays: number
): GameState {
  const opt = CD_OPTIONS.find((o) => o.termDays === termDays);
  const amt = Math.floor(Math.min(amount, state.cleanCash));
  if (!opt || amt < 1000) return state;

  const id = `cd-${state.day}-${state.logSeq + 1}`;
  return {
    ...state,
    cleanCash: state.cleanCash - amt,
    logSeq: state.logSeq + 1,
    bank: {
      ...state.bank,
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
  const cd = state.bank.cds.find((c) => c.id === cdId);
  if (!cd) return state;

  const returned = Math.round(cd.principal * (1 - BANK_CONSTANTS.cdEarlyPenalty));
  return {
    ...state,
    cleanCash: state.cleanCash + returned,
    bank: {
      ...state.bank,
      cds: state.bank.cds.filter((c) => c.id !== cdId),
    },
  };
}

export function buyBond(
  state: GameState,
  kind: 'gov' | 'corp',
  amount: number
): GameState {
  const amt = Math.floor(Math.min(amount, state.cleanCash));
  if (amt < 2500) return state;

  const id = `bond-${kind}-${state.day}-${state.logSeq + 1}`;
  const rate =
    kind === 'gov'
      ? BANK_CONSTANTS.govBondMonthlyCoupon
      : BANK_CONSTANTS.corpBondMonthlyCoupon;

  return {
    ...state,
    cleanCash: state.cleanCash - amt,
    logSeq: state.logSeq + 1,
    bank: {
      ...state.bank,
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
  const bond = state.bank.bonds.find((b) => b.id === bondId);
  if (!bond) return state;

  const returned = Math.round(
    bond.principal * (1 - BANK_CONSTANTS.bondEarlyPenalty)
  );
  return {
    ...state,
    cleanCash: state.cleanCash + returned,
    bank: {
      ...state.bank,
      bonds: state.bank.bonds.filter((b) => b.id !== bondId),
    },
  };
}

export function unlockOffshore(state: GameState): GameState {
  if (state.bank.offshoreUnlocked || state.cleanCash < BANK_CONSTANTS.offshoreUnlockCost) {
    return state;
  }
  return {
    ...state,
    cleanCash: state.cleanCash - BANK_CONSTANTS.offshoreUnlockCost,
    bank: { ...state.bank, offshoreUnlocked: true },
  };
}

export function depositOffshore(state: GameState, amount: number): GameState {
  if (!state.bank.offshoreUnlocked) return state;
  const amt = Math.floor(Math.min(amount, state.cleanCash));
  if (amt < 1000) return state;

  const net = Math.round(amt * (1 - BANK_CONSTANTS.offshoreDepositFee));
  return {
    ...state,
    cleanCash: state.cleanCash - amt,
    bank: { ...state.bank, offshore: state.bank.offshore + net },
  };
}

export function withdrawOffshore(state: GameState, amount: number): GameState {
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
  let cleanCashAdded = 0;
  let rng = state.prngState;
  const logs: { type: 'success' | 'warn'; ar: string; en: string }[] = [];

  // 1. Matured CDs
  const remainingCDs = [];
  for (const cd of state.bank.cds) {
    if (state.day >= cd.maturityDay) {
      const payout = Math.round(cd.principal * (1 + cd.rate));
      cleanCashAdded += payout;
      logs.push({
        type: 'success',
        ar: `استحقت وديعة بنكية! تم إضافة $${payout.toLocaleString()} للكاش النضيف.`,
        en: `CD matured! $${payout.toLocaleString()} added to Clean Cash.`,
      });
    } else {
      remainingCDs.push(cd);
    }
  }

  // 2. Bonds (monthly coupons & maturity & corporate default check)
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
          cleanCashAdded += recovery;
          logs.push({
            type: 'warn',
            ar: `تعثرت شركة سندات! استرجعت $${recovery.toLocaleString()} فقط من أصل $${updated.principal.toLocaleString()}.`,
            en: `Corporate bond defaulted! Recovered only $${recovery.toLocaleString()} of $${updated.principal.toLocaleString()}.`,
          });
        }
      }

      if (!defaulted) {
        const coupon = Math.round(updated.principal * updated.monthlyCouponRate);
        cleanCashAdded += coupon;
        updated.lastCouponDay = state.day;
        logs.push({
          type: 'success',
          ar: `صُرف عائد سندات شهري بقيمة $${coupon.toLocaleString()}.`,
          en: `Monthly bond coupon paid: $${coupon.toLocaleString()}.`,
        });
      }
    }

    if (!defaulted) {
      if (state.day >= updated.maturityDay) {
        cleanCashAdded += updated.principal;
        logs.push({
          type: 'success',
          ar: `استحق أصل سند بقيمة $${updated.principal.toLocaleString()}.`,
          en: `Bond matured: $${updated.principal.toLocaleString()} principal returned.`,
        });
      } else {
        remainingBonds.push(updated);
      }
    }
  }

  // 3. Offshore monthly interest (every 30 days)
  let offshore = state.bank.offshore;
  if (offshore > 0 && state.day % 30 === 0) {
    offshore = Math.round(offshore * (1 + BANK_CONSTANTS.offshoreMonthlyRate));
  }

  return {
    nextBank: {
      ...state.bank,
      offshore,
      cds: remainingCDs,
      bonds: remainingBonds,
    },
    cleanCashAdded,
    nextPrng: rng,
    logs,
  };
}