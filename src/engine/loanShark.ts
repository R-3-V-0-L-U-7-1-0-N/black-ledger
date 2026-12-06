import { COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { deductCombatUnits, normalizeGangState } from '../data/upgrades';
import { clampAssetGarrisons } from './assets';
import { DifficultyLevel, GameState, LoanSharkState } from './types';
import { recordLedger } from './ledger';
import { shiftUnderworldRep } from './underworld';

export interface LoanSharkDifficultyRules {
  enabled: boolean;
  loanAmount: number;
  maxDebt: number;            // Hard credit cap
  maxLiquid: number;          // Liquidity gate (Dirty + Clean + Checking must be < maxLiquid)
  cooldownDays: number;       // Minimum days between loans
  graceDays: number;          // Days before Debt Collectors strike if unpaid
  cashSeizeRatio: number;     // Dirty cash share seized by collectors
  cargoSeizeRatio: number;    // Fallback pocket cargo share seized if cash is low
  loyaltyPenalty: number;
  heatPenalty: number;
  canHurtEnforcer: boolean;   // Hard difficulty penalty if player has neither cash nor cargo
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

export function createInitialLoanShark(): LoanSharkState {
  return {
    loansTaken: 0,
    lastLoanDay: 0,
    collectorDueDay: 0,
    timesCollected: 0,
  };
}

export function normalizeLoanSharkState(
  ls?: LoanSharkState | null
): LoanSharkState {
  if (!ls || typeof ls !== 'object') return createInitialLoanShark();
  return {
    loansTaken: Math.max(0, Math.floor(Number(ls.loansTaken) || 0)),
    lastLoanDay: Math.max(0, Math.floor(Number(ls.lastLoanDay) || 0)),
    collectorDueDay: Math.max(0, Math.floor(Number(ls.collectorDueDay) || 0)),
    timesCollected: Math.max(0, Math.floor(Number(ls.timesCollected) || 0)),
  };
}

export function getEscalatedFeeRate(loansTaken: number): number {
  if (loansTaken <= 0) return 0.15;
  if (loansTaken === 1) return 0.22;
  return 0.3;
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
  const diffId = state.difficulty || 'medium';
  const diff = DIFFICULTY_CONFIGS[diffId] || DIFFICULTY_CONFIGS.medium;
  const rules = LOAN_SHARK_RULES[diffId] || LOAN_SHARK_RULES.medium;
  const ls = normalizeLoanSharkState(state.loanShark);

  const allowed = Boolean(diff.allowLoanShark && rules.enabled);
  const feeRate = getEscalatedFeeRate(ls.loansTaken);
  const debtAdded = Math.round(rules.loanAmount * (1 + feeRate));
  const currentLiquid = state.dirtyCash + state.cleanCash + state.bank.checking;
  const cooldownLeft =
    ls.lastLoanDay > 0
      ? Math.max(0, ls.lastLoanDay + rules.cooldownDays - state.day)
      : 0;
  const collectorActive = state.debt > 0 && ls.collectorDueDay > 0;
  const collectorDaysLeft = collectorActive
    ? Math.max(0, ls.collectorDueDay - state.day)
    : 0;

  let lockReasonAr = '';
  let lockReasonEn = '';

  if (!allowed) {
    lockReasonAr = 'المرابي ممنوع تمامًا في مستوى Legendary.';
    lockReasonEn = 'Loan Shark is disabled on Legendary difficulty.';
  } else if (
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending
  ) {
    lockReasonAr = 'غير متاح أثناء المداهمات أو المحاكمات أو الانتخابات.';
    lockReasonEn = 'Unavailable during active raids, trials, or elections.';
  } else if (state.debt >= rules.maxDebt) {
    lockReasonAr = `وصلت للسقف الائتماني للمرابي ($${rules.maxDebt.toLocaleString()}). سدد جزءًا من دينك أولاً.`;
    lockReasonEn = `Reached Loan Shark credit cap ($${rules.maxDebt.toLocaleString()}). Repay some debt first.`;
  } else if (currentLiquid >= rules.maxLiquid) {
    lockReasonAr = `المرابي للطوارئ فقط: يجب أن تقل سيولتك (كاش + جاري) عن $${rules.maxLiquid.toLocaleString()}.`;
    lockReasonEn = `Emergency only: liquid funds (Cash + Checking) must be below $${rules.maxLiquid.toLocaleString()}.`;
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
 * - Full payoff (debt === 0) clears escalation tier and collector clock completely.
 * - Partial payment >= $1,000 resets the collector grace window.
 */
export function onDebtRepaidLoanShark(
  state: GameState,
  amountPaid: number,
  remainingDebt: number
): LoanSharkState {
  const ls = normalizeLoanSharkState(state.loanShark);
  const rules = LOAN_SHARK_RULES[state.difficulty || 'medium'];

  if (remainingDebt <= 0) {
    return {
      ...ls,
      loansTaken: 0,
      collectorDueDay: 0,
    };
  }

  if (ls.collectorDueDay > 0 && amountPaid >= LOAN_SHARK_MIN_RELIEF_PAYMENT) {
    return {
      ...ls,
      collectorDueDay: state.day + rules.graceDays,
    };
  }

  return ls;
}

/**
 * Daily Debt Collector enforcement tick (called inside advanceDays).
 * Only triggers when the player actually borrowed from the Loan Shark and
 * missed the difficulty-scaled grace period without repaying.
 */
export function processDebtCollectorTick(state: GameState): {
  nextState: GameState;
  triggered: boolean;
  logAr: string;
  logEn: string;
} {
  const rules = LOAN_SHARK_RULES[state.difficulty || 'medium'];
  const ls = normalizeLoanSharkState(state.loanShark);

  if (!rules.enabled || state.debt <= 0 || ls.collectorDueDay <= 0) {
    return { nextState: state, triggered: false, logAr: '', logEn: '' };
  }

  if (state.day < ls.collectorDueDay) {
    return { nextState: state, triggered: false, logAr: '', logEn: '' };
  }

  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  let checking = state.bank.checking;
  let inventory = { ...state.inventory };
  let gang = normalizeGangState(state.gang);

  let seizedCash = 0;
  let seizedUnits = 0;
  let seizedCargoVal = 0;
  let enforcerLost = 0;

  // ENG-02: Collectors track liquid cash across Dirty, Clean, and Checking so laundering cannot dodge collection
  const accessibleLiquid = dirtyCash + cleanCash + checking;
  if (accessibleLiquid >= 200) {
    const targetSeize = Math.min(
      accessibleLiquid,
      Math.max(200, Math.round(accessibleLiquid * rules.cashSeizeRatio))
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
    rem -= takeChecking;
    seizedCash = takeDirty + takeClean + takeChecking;
  } else {
    // Seize share of pocket cargo if player has no liquid funds
    const entries = Object.entries(inventory).filter(([, it]) => it.qty > 0);
    for (const [cid, item] of entries) {
      const take = Math.max(1, Math.floor(item.qty * rules.cargoSeizeRatio));
      seizedUnits += take;
      seizedCargoVal += Math.round(take * (COMMODITY_MAP[cid]?.basePrice ?? item.avgCost));
      const rem = item.qty - take;
      if (rem <= 0) delete inventory[cid];
      else inventory[cid] = { ...item, qty: rem };
    }
    if (seizedUnits === 0 && rules.canHurtEnforcer && gang.enforcers > 0) {
      gang = deductCombatUnits(gang, 1);
      enforcerLost = 1;
    }
  }

  // ENG-03: Apply 50% of seized cash OR seized cargo value toward reducing debt principal
  const debtReduction = Math.min(
    state.debt,
    Math.round((seizedCash + seizedCargoVal) * 0.5)
  );
  const nextDebt = Math.max(0, state.debt - debtReduction);
  const nextHeat = Math.min(100, Math.round((state.heat + rules.heatPenalty) * 10) / 10);
  const nextLoyalty = Math.max(5, gang.loyalty - rules.loyaltyPenalty);

  gang = normalizeGangState({ ...gang, loyalty: nextLoyalty });

  const nextLs: LoanSharkState = {
    ...ls,
    timesCollected: ls.timesCollected + 1,
    collectorDueDay: nextDebt > 0 ? state.day + rules.graceDays : 0,
    loansTaken: nextDebt > 0 ? ls.loansTaken : 0,
  };

  const partsAr: string[] = [];
  const partsEn: string[] = [];
  if (seizedCash > 0) {
    partsAr.push(`صادروا $${seizedCash.toLocaleString()} (خُصم $${debtReduction.toLocaleString()} من الدين)`);
    partsEn.push(`seized $${seizedCash.toLocaleString()} ($${debtReduction.toLocaleString()} applied to debt)`);
  }
  if (seizedUnits > 0) {
    partsAr.push(
      `صادروا ${seizedUnits} وحدة بضاعة (~$${seizedCargoVal.toLocaleString()} • خُصم $${debtReduction.toLocaleString()} من الدين)`
    );
    partsEn.push(
      `confiscated ${seizedUnits} cargo unit(s) (~$${seizedCargoVal.toLocaleString()} • $${debtReduction.toLocaleString()} applied to debt)`
    );
  }
  if (enforcerLost > 0) {
    partsAr.push(`أصابوا وأخرجوا مقاتلاً واحدًا من عصابتك`);
    partsEn.push(`took out 1 of your fighters`);
  }
  if (partsAr.length === 0) {
    partsAr.push(`هددوا شبكتك في الشارع`);
    partsEn.push(`intimidated your street crew`);
  }

  const logAr = `محصّلو المرابي داهموك لتأخرك عن السداد! ${partsAr.join(' و')} (-${rules.loyaltyPenalty} ولاء، +${rules.heatPenalty}% Heat).`;
  const logEn = `Loan Shark Debt Collectors hit you for overdue debt! They ${partsEn.join(' and ')} (-${rules.loyaltyPenalty} Loyalty, +${rules.heatPenalty}% Heat).`;

  let nextState: GameState = {
    ...state,
    dirtyCash,
    cleanCash,
    bank: { ...state.bank, checking },
    debt: nextDebt,
    inventory,
    gang,
    assets: enforcerLost > 0 ? clampAssetGarrisons(state.assets, gang.enforcers) : state.assets,
    heat: nextHeat,
    loanShark: nextLs,
  };

  nextState = shiftUnderworldRep(
    nextState,
    -35,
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
      cashDelta: seizedCash > 0 ? -seizedCash : undefined,
      debtDelta: debtReduction > 0 ? -debtReduction : undefined,
      severity: 'danger',
    },
    {
      totalFinesAndBribes: Math.max(0, seizedCash - debtReduction),
      totalDebtPaid: debtReduction,
      totalFightersLost: enforcerLost,
    }
  );

  return { nextState, triggered: true, logAr, logEn };
}
