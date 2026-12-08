import { COMMODITY_MAP } from '../data/commodities';
import { deductCombatUnits, normalizeGangState } from '../data/upgrades';
import { clampAssetGarrisons } from './assets';
import { recordLedger } from './ledger';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  isActionCrisisLocked,
  roundTo,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import { DifficultyLevel, GameState, LoanSharkState } from './types';
import { shiftUnderworldRep } from './underworld';

export interface LoanSharkDifficultyRules {
  enabled: boolean;
  loanAmount: number;
  maxDebt: number;
  maxLiquid: number;
  cooldownDays: number;
  graceDays: number;
  cashSeizeRatio: number;
  cargoSeizeRatio: number;
  loyaltyPenalty: number;
  heatPenalty: number;
  canHurtEnforcer: boolean;
}

export const LOAN_SHARK_RULES: Record<DifficultyLevel, LoanSharkDifficultyRules> = {
  easy: {
    enabled: true,
    loanAmount: 3000,
    maxDebt: 18000,
    maxLiquid: 6000,
    cooldownDays: 4,
    graceDays: 18,
    cashSeizeRatio: 0.2,
    cargoSeizeRatio: 0.15,
    loyaltyPenalty: 8,
    heatPenalty: 6,
    canHurtEnforcer: false,
  },
  medium: {
    enabled: true,
    loanAmount: 3000,
    maxDebt: 14000,
    maxLiquid: 4500,
    cooldownDays: 5,
    graceDays: 12,
    cashSeizeRatio: 0.3,
    cargoSeizeRatio: 0.25,
    loyaltyPenalty: 12,
    heatPenalty: 10,
    canHurtEnforcer: false,
  },
  hard: {
    enabled: true,
    loanAmount: 3000,
    maxDebt: 11000,
    maxLiquid: 3000,
    cooldownDays: 7,
    graceDays: 8,
    cashSeizeRatio: 0.4,
    cargoSeizeRatio: 0.35,
    loyaltyPenalty: 18,
    heatPenalty: 14,
    canHurtEnforcer: true,
  },
  legendary: {
    enabled: false,
    loanAmount: 0,
    maxDebt: 0,
    maxLiquid: 0,
    cooldownDays: 999,
    graceDays: 0,
    cashSeizeRatio: 0,
    cargoSeizeRatio: 0,
    loyaltyPenalty: 0,
    heatPenalty: 0,
    canHurtEnforcer: false,
  },
};

export const LOAN_SHARK_MIN_RELIEF_PAYMENT = 1000;

export const LOAN_SHARK_CONSTANTS = {
  feeTier0: 0.15,
  feeTier1: 0.22,
  feeTier2Plus: 0.3,
  minCashSeizeFloor: 200,
  seizureDebtCreditRatio: 0.5,
  minLoyaltyFloor: 5,
  defaultUnderworldPenalty: -35,
} as const;

export function getLoanSharkRules(difficulty?: DifficultyLevel | null): LoanSharkDifficultyRules {
  return LOAN_SHARK_RULES[difficulty || 'medium'] || LOAN_SHARK_RULES.medium;
}

export function createInitialLoanShark(): LoanSharkState {
  return {
    loansTaken: 0,
    lastLoanDay: 0,
    collectorDueDay: 0,
    timesCollected: 0,
  };
}

export function normalizeLoanSharkState(ls?: LoanSharkState | null): LoanSharkState {
  if (!ls || typeof ls !== 'object') return createInitialLoanShark();
  return {
    loansTaken: safeNonNegInt(ls.loansTaken),
    lastLoanDay: safeNonNegInt(ls.lastLoanDay),
    collectorDueDay: safeNonNegInt(ls.collectorDueDay),
    timesCollected: safeNonNegInt(ls.timesCollected),
  };
}

export function getEscalatedFeeRate(loansTaken: number): number {
  const count = safeNonNegInt(loansTaken);
  if (count <= 0) return LOAN_SHARK_CONSTANTS.feeTier0;
  if (count === 1) return LOAN_SHARK_CONSTANTS.feeTier1;
  return LOAN_SHARK_CONSTANTS.feeTier2Plus;
}

export interface LoanSharkStatus {
  allowed: boolean;
  eligible: boolean;
  loanAmount: number;
  feeRate: number;
  debtAdded: number;
  maxDebt: number;
  maxLiquid: number;
  currentLiquid: number;
  cooldownLeft: number;
  graceDays: number;
  collectorActive: boolean;
  collectorDaysLeft: number;
  loansTaken: number;
  lockReasonAr: string;
  lockReasonEn: string;
}

export function getLoanSharkStatus(state: GameState): LoanSharkStatus {
  const diff = getDifficultyConfig(state.difficulty);
  const rules = getLoanSharkRules(state.difficulty);
  const ls = normalizeLoanSharkState(state.loanShark);

  const allowed = Boolean(diff.allowLoanShark && rules.enabled);
  const feeRate = getEscalatedFeeRate(ls.loansTaken);
  const debtAdded = Math.round(rules.loanAmount * (1 + feeRate));
  const currentLiquid =
    safeNonNeg(state.dirtyCash) +
    safeNonNeg(state.cleanCash) +
    safeNonNeg(state.bank?.checking);
  const currentDebt = safeNonNeg(state.debt);
  const cooldownLeft =
    ls.lastLoanDay > 0
      ? Math.max(0, ls.lastLoanDay + rules.cooldownDays - state.day)
      : 0;
  const collectorActive = currentDebt > 0 && ls.collectorDueDay > 0;
  const collectorDaysLeft = collectorActive
    ? Math.max(0, ls.collectorDueDay - state.day)
    : 0;

  let lockReasonAr = '';
  let lockReasonEn = '';

  if (!allowed) {
    lockReasonAr = 'المرابي ممنوع تمامًا في مستوى Legendary.';
    lockReasonEn = 'Loan Shark is disabled on Legendary difficulty.';
  } else if (isActionCrisisLocked(state)) {
    lockReasonAr = 'غير متاح أثناء المداهمات أو المحاكمات أو الانتخابات.';
    lockReasonEn = 'Unavailable during active raids, trials, or elections.';
  } else if (currentDebt >= rules.maxDebt) {
    lockReasonAr = `وصلت للسقف الائتماني للمرابي ($${formatUsd(rules.maxDebt)}). سدد جزءًا من دينك أولاً.`;
    lockReasonEn = `Reached Loan Shark credit cap ($${formatUsd(rules.maxDebt)}). Repay some debt first.`;
  } else if (currentLiquid >= rules.maxLiquid) {
    lockReasonAr = `المرابي للطوارئ فقط: يجب أن تقل سيولتك (كاش + جاري) عن $${formatUsd(rules.maxLiquid)}.`;
    lockReasonEn = `Emergency only: liquid funds (Cash + Checking) must be below $${formatUsd(rules.maxLiquid)}.`;
  } else if (cooldownLeft > 0) {
    lockReasonAr = `مهلة الانتظار بين القروض: متاح بعد ${cooldownLeft} يوم.`;
    lockReasonEn = `Loan cooldown active: available in ${cooldownLeft}d.`;
  }

  return {
    allowed,
    eligible: allowed && !lockReasonEn,
    loanAmount: rules.loanAmount,
    feeRate,
    debtAdded,
    maxDebt: rules.maxDebt,
    maxLiquid: rules.maxLiquid,
    currentLiquid,
    cooldownLeft,
    graceDays: rules.graceDays,
    collectorActive,
    collectorDaysLeft,
    loansTaken: ls.loansTaken,
    lockReasonAr,
    lockReasonEn,
  };
}

/**
 * Updates Loan Shark governance clocks whenever the player repays debt.
 * - Full payoff (`remainingDebt <= 0`) clears escalation tier and collector clock completely.
 * - Partial payment >= `$1,000` resets the collector grace window.
 */
export function onDebtRepaidLoanShark(
  state: GameState,
  amountPaid: number,
  remainingDebt: number
): LoanSharkState {
  const ls = normalizeLoanSharkState(state.loanShark);
  const rules = getLoanSharkRules(state.difficulty);
  const safePaid = safeNonNeg(amountPaid);
  const safeRemaining = safeNonNeg(remainingDebt);

  if (safeRemaining <= 0) {
    return { ...ls, loansTaken: 0, collectorDueDay: 0 };
  }
  if (ls.collectorDueDay > 0 && safePaid >= LOAN_SHARK_MIN_RELIEF_PAYMENT) {
    return { ...ls, collectorDueDay: state.day + rules.graceDays };
  }
  return ls;
}

/** Pure helper: waterfall seizure across Dirty -> Clean -> Bank Checking. */
function seizeLiquidFunds(
  dirtyCashIn: number,
  cleanCashIn: number,
  checkingIn: number,
  seizeRatio: number
): { dirtyCash: number; cleanCash: number; checking: number; seizedCash: number } {
  let dirtyCash = safeNonNeg(dirtyCashIn);
  let cleanCash = safeNonNeg(cleanCashIn);
  let checking = safeNonNeg(checkingIn);
  const accessibleLiquid = dirtyCash + cleanCash + checking;

  if (accessibleLiquid < LOAN_SHARK_CONSTANTS.minCashSeizeFloor) {
    return { dirtyCash, cleanCash, checking, seizedCash: 0 };
  }

  const targetSeize = Math.min(
    accessibleLiquid,
    Math.max(
      LOAN_SHARK_CONSTANTS.minCashSeizeFloor,
      Math.round(accessibleLiquid * clamp(seizeRatio, 0, 1))
    )
  );
  let rem = targetSeize;
  const takeDirty = Math.min(dirtyCash, rem);
  dirtyCash -= takeDirty;
  rem -= takeDirty;
  const takeClean = Math.min(cleanCash, rem);
  cleanCash -= takeClean;
  rem -= takeClean;
  const takeChecking = Math.min(checking, rem);
  checking -= takeChecking;

  return { dirtyCash, cleanCash, checking, seizedCash: takeDirty + takeClean + takeChecking };
}

/** Pure helper: confiscates a difficulty-scaled share of pocket cargo when liquid cash is below floor. */
function seizePocketCargo(
  inventoryIn: GameState['inventory'],
  cargoSeizeRatio: number
): { inventory: GameState['inventory']; seizedUnits: number; seizedCargoVal: number } {
  const inventory = { ...inventoryIn };
  const ratio = clamp(cargoSeizeRatio, 0, 1);
  let seizedUnits = 0;
  let seizedCargoVal = 0;

  const entries = Object.entries(inventory).filter(([, it]) => it && safeNonNeg(it.qty) > 0);
  for (const [cid, item] of entries) {
    const qty = safeNonNegInt(item.qty);
    if (qty <= 0) continue;
    const take = Math.max(1, Math.floor(qty * ratio));
    const unitRef = safeNonNeg(COMMODITY_MAP[cid]?.basePrice ?? item.avgCost);
    seizedUnits += take;
    seizedCargoVal += Math.round(take * unitRef);
    const rem = qty - take;
    if (rem <= 0) delete inventory[cid];
    else inventory[cid] = { ...item, qty: rem };
  }

  return { inventory, seizedUnits, seizedCargoVal };
}

function buildCollectorSummaryParts(
  seizedCash: number,
  seizedUnits: number,
  seizedCargoVal: number,
  debtReduction: number,
  enforcerLost: number
): { partsAr: string[]; partsEn: string[] } {
  const partsAr: string[] = [];
  const partsEn: string[] = [];

  if (seizedCash > 0) {
    partsAr.push(`صادروا $${formatUsd(seizedCash)} (خُصم $${formatUsd(debtReduction)} من الدين)`);
    partsEn.push(`seized $${formatUsd(seizedCash)} ($${formatUsd(debtReduction)} applied to debt)`);
  }
  if (seizedUnits > 0) {
    partsAr.push(
      `صادروا ${seizedUnits} وحدة بضاعة (~$${formatUsd(seizedCargoVal)} • خُصم $${formatUsd(debtReduction)} من الدين)`
    );
    partsEn.push(
      `confiscated ${seizedUnits} cargo unit(s) (~$${formatUsd(seizedCargoVal)} • $${formatUsd(debtReduction)} applied to debt)`
    );
  }
  if (enforcerLost > 0) {
    partsAr.push('أصابوا وأخرجوا مقاتلاً واحدًا من عصابتك');
    partsEn.push('took out 1 of your fighters');
  }
  if (partsAr.length === 0) {
    partsAr.push('هددوا شبكتك في الشارع');
    partsEn.push('intimidated your street crew');
  }

  return { partsAr, partsEn };
}

/**
 * Daily Debt Collector enforcement tick (called inside advanceDays).
 */
export function processDebtCollectorTick(state: GameState): {
  nextState: GameState;
  triggered: boolean;
  logAr: string;
  logEn: string;
} {
  const rules = getLoanSharkRules(state.difficulty);
  const ls = normalizeLoanSharkState(state.loanShark);
  const currentDebt = safeNonNeg(state.debt);

  if (!rules.enabled || currentDebt <= 0 || ls.collectorDueDay <= 0 || state.day < ls.collectorDueDay) {
    return { nextState: state, triggered: false, logAr: '', logEn: '' };
  }

  const cashRes = seizeLiquidFunds(
    state.dirtyCash,
    state.cleanCash,
    state.bank?.checking ?? 0,
    rules.cashSeizeRatio
  );
  let inventory = { ...state.inventory };
  let gang = normalizeGangState(state.gang);
  let seizedUnits = 0;
  let seizedCargoVal = 0;
  let enforcerLost = 0;

  if (cashRes.seizedCash === 0) {
    const cargoRes = seizePocketCargo(state.inventory, rules.cargoSeizeRatio);
    inventory = cargoRes.inventory;
    seizedUnits = cargoRes.seizedUnits;
    seizedCargoVal = cargoRes.seizedCargoVal;
    if (seizedUnits === 0 && rules.canHurtEnforcer && gang.enforcers > 0) {
      gang = deductCombatUnits(gang, 1);
      enforcerLost = 1;
    }
  }

  const debtReduction = Math.min(
    currentDebt,
    Math.round((cashRes.seizedCash + seizedCargoVal) * LOAN_SHARK_CONSTANTS.seizureDebtCreditRatio)
  );
  const nextDebt = Math.max(0, currentDebt - debtReduction);
  const nextHeat = clamp(roundTo(safeNonNeg(state.heat) + rules.heatPenalty, 1), 0, 100);
  const nextLoyalty = Math.max(LOAN_SHARK_CONSTANTS.minLoyaltyFloor, gang.loyalty - rules.loyaltyPenalty);
  gang = normalizeGangState({ ...gang, loyalty: nextLoyalty });

  const nextLs: LoanSharkState = {
    ...ls,
    timesCollected: ls.timesCollected + 1,
    collectorDueDay: nextDebt > 0 ? state.day + rules.graceDays : 0,
    loansTaken: nextDebt > 0 ? ls.loansTaken : 0,
  };

  const { partsAr, partsEn } = buildCollectorSummaryParts(
    cashRes.seizedCash,
    seizedUnits,
    seizedCargoVal,
    debtReduction,
    enforcerLost
  );
  const logAr = `محصّلو المرابي داهموك لتأخرك عن السداد! ${partsAr.join(' و')} (-${rules.loyaltyPenalty} ولاء، +${rules.heatPenalty}% Heat).`;
  const logEn = `Loan Shark Debt Collectors hit you for overdue debt! They ${partsEn.join(' and ')} (-${rules.loyaltyPenalty} Loyalty, +${rules.heatPenalty}% Heat).`;

  let nextState: GameState = {
    ...state,
    dirtyCash: cashRes.dirtyCash,
    cleanCash: cashRes.cleanCash,
    bank: { ...state.bank, checking: cashRes.checking },
    debt: nextDebt,
    inventory,
    gang,
    assets: enforcerLost > 0 ? clampAssetGarrisons(state.assets, gang.enforcers, gang.combatUnits) : state.assets,
    heat: nextHeat,
    loanShark: nextLs,
  };

  nextState = shiftUnderworldRep(
    nextState,
    LOAN_SHARK_CONSTANTS.defaultUnderworldPenalty,
    'تعثّر عن سداد دين المرابي ومداهمة المحصّلين',
    'Defaulted on Loan Shark debt (Collector strike)'
  );
  nextState = recordLedger(
    nextState,
    {
      category: 'finance',
      kind: 'debt_collector',
      cityId: state.cityId,
      titleAr: 'مداهمة محصّلي المرابي (تأخر السداد)',
      titleEn: 'Loan Shark Debt Collector Strike',
      detailAr: `${partsAr.join(' • ')} • -${rules.loyaltyPenalty} ولاء • +${rules.heatPenalty}% Heat`,
      detailEn: `${partsEn.join(' • ')} • -${rules.loyaltyPenalty} Loyalty • +${rules.heatPenalty}% Heat`,
      cashDelta: cashRes.seizedCash > 0 ? -cashRes.seizedCash : undefined,
      debtDelta: debtReduction > 0 ? -debtReduction : undefined,
      severity: 'danger',
    },
    {
      totalFinesAndBribes: Math.max(0, cashRes.seizedCash - debtReduction),
      totalDebtPaid: debtReduction,
      totalFightersLost: enforcerLost,
    }
  );

  return { nextState, triggered: true, logAr, logEn };
}
