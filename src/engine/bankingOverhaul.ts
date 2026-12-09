import { FRONT_UPGRADES } from '../data/upgrades';
import { getAvailableEnforcers } from './assets';
import { isLayingLow } from './heatOps';
import { LedgerEntryInput, recordLedger } from './ledger';
import { computeLocalCombatUnits } from './localForce';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  isActionCrisisLocked,
  roundTo,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import { nextRand } from './prng';
import { awardReputation, normalizeReputationState } from './reputation';
import {
  BankCreditLoan,
  BorrowerTierId,
  DefaultLoanAction,
  FrontOperatingMode,
  GameState,
  PagerMessage,
  PlayerLoanContract,
} from './types';
import { getPlayerUnderworldAlignment, shiftUnderworldRep } from './underworld';
import { addWantedPoints, normalizeWantedState } from './wanted';

export interface FrontModeSpec {
  id: FrontOperatingMode;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  launderCapMult: number;
  passiveIncomeMult: number;
  suspicionDecayMult: number;
  dailySuspicionAdd: number;
}

export const FRONT_MODE_SPECS: Record<FrontOperatingMode, FrontModeSpec> = {
  legit: {
    id: 'legit',
    nameAr: 'تغطية شرعية',
    nameEn: 'Legit Cover',
    descAr: 'سقف غسيل -25% • دخل -45% • تبريد الشك 1.75×',
    descEn: '-25% launder cap • -45% passive • 1.75× Suspicion cooling',
    launderCapMult: 0.75,
    passiveIncomeMult: 0.55,
    suspicionDecayMult: 1.75,
    dailySuspicionAdd: 0,
  },
  balanced: {
    id: 'balanced',
    nameAr: 'دفاتر متوازنة',
    nameEn: 'Balanced Books',
    descAr: 'الأداء القياسي المتوازن للواجهة بدون مخاطرة إضافية',
    descEn: 'Standard Legal Front cap, passive income & cooling',
    launderCapMult: 1.0,
    passiveIncomeMult: 1.0,
    suspicionDecayMult: 1.0,
    dailySuspicionAdd: 0,
  },
  skim: {
    id: 'skim',
    nameAr: 'تضخيم عدواني',
    nameEn: 'Aggressive Skim',
    descAr: 'سقف غسيل +35% • دخل نظيف +60% • +2.5% شك مالي/يوم',
    descEn: '+35% launder cap • +60% passive income • +2.5% Suspicion/d',
    launderCapMult: 1.35,
    passiveIncomeMult: 1.6,
    suspicionDecayMult: 0.65,
    dailySuspicionAdd: 2.5,
  },
};

export const VALID_FRONT_MODES = new Set<string>(['legit', 'balanced', 'skim']);

export function getFrontModeModifiers(state: GameState): FrontModeSpec {
  const mode: FrontOperatingMode =
    state.frontMode && VALID_FRONT_MODES.has(state.frontMode) ? state.frontMode : 'balanced';
  return FRONT_MODE_SPECS[mode];
}

export function setFrontOperatingMode(state: GameState, mode: FrontOperatingMode): GameState {
  if (isActionCrisisLocked(state) || !VALID_FRONT_MODES.has(mode)) return state;
  if ((state.frontMode || 'balanced') === mode) return state;
  const spec = FRONT_MODE_SPECS[mode];
  const nextSeq = safeNonNegInt(state.logSeq) + 1;
  const entry: PagerMessage = {
    id: `log-${state.day}-${nextSeq}`,
    day: state.day,
    type: mode === 'skim' ? 'warn' : 'info',
    textAr: `تم تحويل سياسة الواجهة الشرعية إلى: ${spec.nameAr} (${spec.descAr}).`,
    textEn: `Switched Legal Front operating mode to: ${spec.nameEn} (${spec.descEn}).`,
  };
  return {
    ...state,
    frontMode: mode,
    logSeq: nextSeq,
    pagerLog: [entry, ...(state.pagerLog || [])].slice(0, 80),
  };
}

// ============================================================================
// CUSTOM FORMAL BANK CREDIT LINE (Clean Checking Financing backed by Legal Front)
// ============================================================================

export const BANK_CREDIT_CONFIG = {
  minLoanAmount: 2_000,
  minTermDays: 5,
  maxTermDays: 60,
  maxActiveCreditLoans: 3,
  maxSuspicionStandard: 45,
  maxSuspicionLegendary: 25,
  minFrontStandard: 1, // Lv.2 (Car Wash+)
  minFrontLegendary: 2, // Lv.3 (Nightclub+)
  frontLimitByLevel: [0, 30_000, 80_000, 180_000, 320_000, 500_000] as readonly number[],
  rankBonusPerLevel: 8_000,
  legendaryLimitMult: 0.5,
  baseDailyRate: 0.0045,
  termRateSlope: 0.002,
  suspRateSlope: 0.004,
  frontRateDiscount: 0.0004,
  minDailyRate: 0.0025,
  maxDailyRate: 0.011,
  defaultSuspicionJump: 28,
  defaultFbiWpBase: 85,
} as const;

export function getTotalBankCreditOwed(state: GameState): number {
  const loans = state.bank?.creditLoans || [];
  const activeSum = loans.reduce((s, l) => s + safeNonNeg(l.remainingBalance), 0);
  const lien = safeNonNeg(state.bank?.bankLienAmount);
  return Math.round(activeSum + lien);
}

export function getBankCreditLimit(state: GameState): number {
  const cfg = BANK_CREDIT_CONFIG;
  const frontIdx = clamp(safeNonNegInt(state.frontLevel), 0, FRONT_UPGRADES.length - 1);
  const minFront =
    state.difficulty === 'legendary' ? cfg.minFrontLegendary : cfg.minFrontStandard;
  if (frontIdx < minFront) return 0;
  const base = cfg.frontLimitByLevel[frontIdx] ?? 0;
  const rank = normalizeReputationState(state.reputation).rank;
  const raw = base + Math.max(0, rank - 1) * cfg.rankBonusPerLevel;
  const mult = state.difficulty === 'legendary' ? cfg.legendaryLimitMult : 1.0;
  return Math.round(raw * mult);
}

export interface BankCreditPreview {
  eligible: boolean;
  lockReasonAr: string;
  lockReasonEn: string;
  creditLimit: number;
  availableCredit: number;
  amount: number;
  termDays: number;
  maxAllowedTerm: number;
  dailyRate: number;
  estTotalInterest: number;
  estTotalRepay: number;
}

export function getBankCreditPreview(
  state: GameState,
  requestedAmount: number,
  requestedTermDays: number
): BankCreditPreview {
  const cfg = BANK_CREDIT_CONFIG;
  const creditLimit = getBankCreditLimit(state);
  const activeLoans = state.bank?.creditLoans || [];
  const activePrincipal = activeLoans.reduce((s, l) => s + safeNonNeg(l.remainingBalance), 0);
  const lien = safeNonNeg(state.bank?.bankLienAmount);
  const availableCredit = Math.max(0, creditLimit - activePrincipal - lien);

  const runRemainingDays =
    state.maxDays !== null ? Math.max(1, state.maxDays - state.day) : cfg.maxTermDays;
  const maxAllowedTerm = Math.min(cfg.maxTermDays, runRemainingDays);

  const amount = Math.max(0, Math.floor(Number.isFinite(requestedAmount) ? requestedAmount : 0));
  const termDays = Math.max(0, Math.floor(Number.isFinite(requestedTermDays) ? requestedTermDays : 0));

  const frontIdx = clamp(safeNonNegInt(state.frontLevel), 0, FRONT_UPGRADES.length - 1);
  const dailyRate = clamp(
    roundTo(
      cfg.baseDailyRate +
        (Math.min(cfg.maxTermDays, Math.max(cfg.minTermDays, termDays)) / cfg.maxTermDays) *
          cfg.termRateSlope +
        (safeNonNeg(state.suspicion) / 100) * cfg.suspRateSlope -
        frontIdx * cfg.frontRateDiscount,
      5
    ),
    cfg.minDailyRate,
    cfg.maxDailyRate
  );
  const estTotalInterest = Math.round(amount * dailyRate * Math.max(1, termDays));
  const estTotalRepay = amount + estTotalInterest;

  const minFront =
    state.difficulty === 'legendary' ? cfg.minFrontLegendary : cfg.minFrontStandard;
  const maxSusp =
    state.difficulty === 'legendary' ? cfg.maxSuspicionLegendary : cfg.maxSuspicionStandard;

  let lockReasonAr = '';
  let lockReasonEn = '';
  if (isActionCrisisLocked(state) || isLayingLow(state)) {
    lockReasonAr = 'الائتمان البنكي متوقف أثناء الأزمات أو الاختفاء.';
    lockReasonEn = 'Bank credit unavailable during crises or Go Dark.';
  } else if (lien > 0) {
    lockReasonAr = `لديك حجز بنكي متعثّر ($${formatUsd(lien)}) — سدّده أولاً.`;
    lockReasonEn = `Active Bank Lien ($${formatUsd(lien)}) — clear lien before borrowing.`;
  } else if (frontIdx < minFront) {
    lockReasonAr = `يتطلب واجهة شرعية Lv.${minFront + 1}+ لفتح خط ائتمان بنكي.`;
    lockReasonEn = `Requires Legal Front Lv.${minFront + 1}+ to unlock Bank Credit.`;
  } else if (safeNonNeg(state.suspicion) >= maxSusp) {
    lockReasonAr = `الشك المالي (${Math.round(state.suspicion)}%) مرتفع — يجب أن يقل عن ${maxSusp}%.`;
    lockReasonEn = `Audit Suspicion (${Math.round(state.suspicion)}%) too high — must be under ${maxSusp}%.`;
  } else if (activeLoans.length >= cfg.maxActiveCreditLoans) {
    lockReasonAr = `بلغت الحد الأقصى للقروض البنكية النشطة (${cfg.maxActiveCreditLoans}).`;
    lockReasonEn = `Max active bank credit lines reached (${cfg.maxActiveCreditLoans}).`;
  } else if (maxAllowedTerm < cfg.minTermDays) {
    lockReasonAr = `الأيام المتبقية في الجولة (${runRemainingDays}) أقل من الحد الأدنى لمدة القرض (${cfg.minTermDays} أيام).`;
    lockReasonEn = `Remaining run days (${runRemainingDays}) below minimum credit term (${cfg.minTermDays}d).`;
  } else if (amount < cfg.minLoanAmount) {
    lockReasonAr = `الحد الأدنى للقرض البنكي $${formatUsd(cfg.minLoanAmount)}.`;
    lockReasonEn = `Minimum Bank Credit loan is $${formatUsd(cfg.minLoanAmount)}.`;
  } else if (amount > availableCredit) {
    lockReasonAr = `المبلغ يتجاوز رصيدك الائتماني المتاح ($${formatUsd(availableCredit)}).`;
    lockReasonEn = `Amount exceeds available credit line ($${formatUsd(availableCredit)}).`;
  } else if (termDays < cfg.minTermDays || termDays > maxAllowedTerm) {
    lockReasonAr = `المدة يجب أن تكون بين ${cfg.minTermDays} و${maxAllowedTerm} يومًا.`;
    lockReasonEn = `Term must be between ${cfg.minTermDays} and ${maxAllowedTerm} days.`;
  }

  return {
    eligible: lockReasonEn === '',
    lockReasonAr,
    lockReasonEn,
    creditLimit,
    availableCredit,
    amount,
    termDays,
    maxAllowedTerm,
    dailyRate,
    estTotalInterest,
    estTotalRepay,
  };
}

export function takeBankCreditLoan(
  state: GameState,
  requestedAmount: number,
  requestedTermDays: number
): GameState {
  const prev = getBankCreditPreview(state, requestedAmount, requestedTermDays);
  if (!prev.eligible) return state;

  const r = nextRand(state.prngState);
  const loan: BankCreditLoan = {
    id: `bcred_${state.day}_${(r.nextState >>> 0) % 100_000}`,
    principal: prev.amount,
    remainingBalance: prev.amount,
    dailyRate: prev.dailyRate,
    termDays: prev.termDays,
    startDay: state.day,
    dueDay: state.day + prev.termDays,
    defaulted: false,
  };

  const nextSeq = safeNonNegInt(state.logSeq) + 1;
  const logMsg: PagerMessage = {
    id: `log-${state.day}-${nextSeq}`,
    day: state.day,
    type: 'info',
    textAr: `حصلت على قرض بنكي رسمي بقيمة $${formatUsd(loan.principal)} (مدة ${loan.termDays}ي • فائدة ${(loan.dailyRate * 100).toFixed(2)}%/يوم) — أُودع في الجاري.`,
    textEn: `Drew Bank Credit Line of $${formatUsd(loan.principal)} (${loan.termDays}d @ ${(loan.dailyRate * 100).toFixed(2)}%/d) — credited to Checking.`,
  };

  const next: GameState = {
    ...state,
    prngState: r.nextState,
    logSeq: nextSeq,
    pagerLog: [logMsg, ...(state.pagerLog || [])].slice(0, 80),
    bank: {
      ...state.bank,
      checking: safeNonNeg(state.bank.checking) + loan.principal,
      creditLoans: [...(state.bank.creditLoans || []), loan],
    },
  };

  return recordLedger(
    next,
    {
      category: 'finance',
      kind: 'bank_credit_borrow',
      cityId: state.cityId,
      cashDelta: loan.principal,
      titleAr: `قرض بنكي مخصّص (+$${formatUsd(loan.principal)} للجاري)`,
      titleEn: `Bank Credit Line (+$${formatUsd(loan.principal)} to Checking)`,
      detailAr: `مدة ${loan.termDays} يومًا • فائدة يومية ${(loan.dailyRate * 100).toFixed(2)}% • استحقاق ي${loan.dueDay}`,
      detailEn: `${loan.termDays}d term • ${(loan.dailyRate * 100).toFixed(2)}%/d rate • Due D${loan.dueDay}`,
      severity: 'neutral',
    },
    { totalLoansBorrowed: loan.principal }
  );
}

export function repayBankCreditLoan(
  state: GameState,
  loanId: string,
  requestedAmount: number
): GameState {
  if (isActionCrisisLocked(state)) return state;
  const loans = state.bank?.creditLoans || [];
  const target = loans.find((l) => l.id === loanId);
  if (!target) return state;

  const checking = safeNonNeg(state.bank.checking);
  const clean = safeNonNeg(state.cleanCash);
  const maxPayable = Math.min(safeNonNeg(target.remainingBalance), checking + clean);
  const pay = Math.floor(
    Math.min(maxPayable, Math.max(0, Number.isFinite(requestedAmount) ? requestedAmount : maxPayable))
  );
  if (pay <= 0) return state;

  const fromChecking = Math.min(checking, pay);
  const fromClean = pay - fromChecking;
  const newBal = Math.max(0, safeNonNeg(target.remainingBalance) - pay);
  const nextLoans =
    newBal <= 0
      ? loans.filter((l) => l.id !== loanId)
      : loans.map((l) => (l.id === loanId ? { ...l, remainingBalance: newBal } : l));

  const next: GameState = {
    ...state,
    cleanCash: clean - fromClean,
    bank: {
      ...state.bank,
      checking: checking - fromChecking,
      creditLoans: nextLoans,
    },
  };

  return recordLedger(
    next,
    {
      category: 'finance',
      kind: 'bank_credit_repay',
      cityId: state.cityId,
      cashDelta: -pay,
      titleAr:
        newBal <= 0
          ? `سداد كامل قرض بنكي (-$${formatUsd(pay)})`
          : `سداد جزئي لقرض بنكي (-$${formatUsd(pay)})`,
      titleEn:
        newBal <= 0
          ? `Bank Credit Paid Off (-$${formatUsd(pay)})`
          : `Bank Credit Payment (-$${formatUsd(pay)})`,
      detailAr: newBal <= 0 ? 'تم إغلاق خط الائتمان بالكامل' : `المتبقي على القرض: $${formatUsd(newBal)}`,
      detailEn: newBal <= 0 ? 'Credit line closed cleanly' : `Remaining credit balance: $${formatUsd(newBal)}`,
      severity: 'positive',
    },
    { totalDebtPaid: pay }
  );
}

export function repayBankLien(state: GameState, requestedAmount: number): GameState {
  if (isActionCrisisLocked(state)) return state;
  const lien = safeNonNeg(state.bank?.bankLienAmount);
  if (lien <= 0) return state;
  const checking = safeNonNeg(state.bank.checking);
  const clean = safeNonNeg(state.cleanCash);
  const pay = Math.floor(
    Math.min(lien, checking + clean, Math.max(0, Number.isFinite(requestedAmount) ? requestedAmount : lien))
  );
  if (pay <= 0) return state;

  const fromChecking = Math.min(checking, pay);
  const fromClean = pay - fromChecking;
  const nextLien = Math.max(0, lien - pay);

  return recordLedger(
    {
      ...state,
      cleanCash: clean - fromClean,
      bank: {
        ...state.bank,
        checking: checking - fromChecking,
        bankLienAmount: nextLien,
      },
    },
    {
      category: 'finance',
      kind: 'bank_credit_repay',
      cityId: state.cityId,
      cashDelta: -pay,
      titleAr: nextLien <= 0 ? `رفع الحجز البنكي بالكامل (-$${formatUsd(pay)})` : `سداد جزء من الحجز البنكي (-$${formatUsd(pay)})`,
      titleEn: nextLien <= 0 ? `Bank Lien Cleared (-$${formatUsd(pay)})` : `Bank Lien Payment (-$${formatUsd(pay)})`,
      detailAr: nextLien <= 0 ? 'عادت صلاحية الاقتراض البنكي' : `حجز متبقٍ: $${formatUsd(nextLien)}`,
      detailEn: nextLien <= 0 ? 'Bank Credit Line restored' : `Remaining lien: $${formatUsd(nextLien)}`,
      severity: 'positive',
    },
    { totalDebtPaid: pay }
  );
}

export function processDailyBankCreditTick(
  state: GameState,
  actorId: string = 'player'
): {
  nextState: GameState;
  autoDebitedCash: number;
  bankDefaulted: boolean;
} {
  const loans = state.bank?.creditLoans || [];
  let checking = safeNonNeg(state.bank.checking);
  let lien = safeNonNeg(state.bank?.bankLienAmount);
  let autoDebitedCash = 0;
  let bankDefaulted = false;

  // Auto-garnish Checking if a Bank Lien exists
  if (lien > 0 && checking > 0) {
    const garnish = Math.min(lien, checking);
    checking -= garnish;
    lien -= garnish;
    autoDebitedCash += garnish;
  }

  if (loans.length === 0 && autoDebitedCash === 0) {
    return { nextState: state, autoDebitedCash: 0, bankDefaulted: false };
  }

  const remainingLoans: BankCreditLoan[] = [];
  const logs: Array<{ type: PagerMessage['type']; ar: string; en: string }> = [];
  const ledgerEntries: LedgerEntryInput[] = [];
  let nextSusp = safeNonNeg(state.suspicion);
  let wpAdd = 0;
  const diff = getDifficultyConfig(state.difficulty);

  for (const raw of loans) {
    const interest = Math.max(1, Math.round(safeNonNeg(raw.remainingBalance) * raw.dailyRate));
    const accrued = safeNonNeg(raw.remainingBalance) + interest;

    if (state.day >= raw.dueDay) {
      const debit = Math.min(checking, accrued);
      checking -= debit;
      autoDebitedCash += debit;
      const shortfall = accrued - debit;

      if (shortfall <= 0) {
        logs.push({
          type: 'success',
          ar: `تم سداد قرضك البنكي تلقائيًا عند الاستحقاق ($${formatUsd(debit)} من الجاري).`,
          en: `Bank Credit Line settled automatically at maturity ($${formatUsd(debit)} from Checking).`,
        });
        ledgerEntries.push({
          category: 'finance',
          kind: 'bank_credit_repay',
          cityId: state.cityId,
          cashDelta: -debit,
          titleAr: `تسوية قرض بنكي عند الاستحقاق (-$${formatUsd(debit)})`,
          titleEn: `Bank Credit Settled at Maturity (-$${formatUsd(debit)})`,
          detailAr: 'تم الخصم التلقائي من الحساب الجاري بدون تعثّر',
          detailEn: 'Auto-debited cleanly from Checking',
          severity: 'positive',
        });
      } else {
        bankDefaulted = true;
        lien += shortfall;
        nextSusp = clamp(roundTo(nextSusp + BANK_CREDIT_CONFIG.defaultSuspicionJump, 1), 0, 100);
        wpAdd += Math.round(BANK_CREDIT_CONFIG.defaultFbiWpBase * diff.wantedGainMult);
        logs.push({
          type: 'danger',
          ar: `تعثّر قرض بنكي! فُرض حجز بنكي بمبلغ $${formatUsd(shortfall)} وقفز الشك المالي +${BANK_CREDIT_CONFIG.defaultSuspicionJump}% مع بلاغ فيدرالي للـ FBI.`,
          en: `BANK CREDIT DEFAULT! A $${formatUsd(shortfall)} Bank Lien was placed, Suspicion jumped +${BANK_CREDIT_CONFIG.defaultSuspicionJump}%, and the bank filed an FBI report.`,
        });
        ledgerEntries.push({
          category: 'finance',
          kind: 'bank_credit_default',
          cityId: state.cityId,
          cashDelta: debit > 0 ? -debit : undefined,
          suspicionDelta: BANK_CREDIT_CONFIG.defaultSuspicionJump,
          titleAr: `تعثّر قرض بنكي وحجز ($${formatUsd(shortfall)})`,
          titleEn: `Bank Credit Default & Lien ($${formatUsd(shortfall)})`,
          detailAr: `سُحب $${formatUsd(debit)} من الجاري • حجز متبقٍ $${formatUsd(shortfall)} • +${BANK_CREDIT_CONFIG.defaultSuspicionJump}% شك`,
          detailEn: `Debited $${formatUsd(debit)} from Checking • Lien $${formatUsd(shortfall)} • +${BANK_CREDIT_CONFIG.defaultSuspicionJump}% Suspicion`,
          severity: 'danger',
        });
      }
    } else {
      remainingLoans.push({ ...raw, remainingBalance: accrued });
    }
  }

  let next: GameState = {
    ...state,
    suspicion: nextSusp,
    bank: {
      ...state.bank,
      checking,
      creditLoans: remainingLoans,
      bankLienAmount: lien,
    },
  };

  if (wpAdd > 0) {
    next = addWantedPoints(next, wpAdd, {
      identifyOnAdd: true,
      frontCoverApplies: false,
      actorId,
      agency: 'fbi',
    });
  }

  let seq = safeNonNegInt(next.logSeq);
  const nextLog = [...(next.pagerLog || [])];
  for (const lg of logs) {
    seq += 1;
    nextLog.unshift({
      id: `log-${next.day}-${seq}`,
      day: next.day,
      type: lg.type,
      textAr: lg.ar,
      textEn: lg.en,
    });
  }
  next = { ...next, logSeq: seq, pagerLog: nextLog.slice(0, 80) };

  for (const le of ledgerEntries) {
    next = recordLedger(next, le);
  }

  return { nextState: next, autoDebitedCash, bankDefaulted };
}

// ============================================================================
// YOUR LOAN SHARK DESK (Custom Underworld Lending: Amount, Term & Interest Rate)
// ============================================================================

export interface BorrowerTierSpec {
  id: BorrowerTierId;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  minAmount: number;
  maxAmount: number;
  maxDailyRate: number;
  baseDefaultPct: number;
  sampleNamesAr: readonly string[];
  sampleNamesEn: readonly string[];
}

export const BORROWER_TIERS: Record<BorrowerTierId, BorrowerTierSpec> = {
  merchant: {
    id: 'merchant',
    nameAr: 'تاجر محلي',
    nameEn: 'Local Merchant',
    descAr: 'مخاطرة منخفضة • يقبل فائدة معتدلة',
    descEn: 'Low risk • Accepts moderate interest',
    minAmount: 2_000,
    maxAmount: 40_000,
    maxDailyRate: 0.022,
    baseDefaultPct: 10,
    sampleNamesAr: ['أبو طارق للاستيراد', 'محل مجوهرات البرونكس', 'مخازن روسو الغذائية', 'ورشة سالفاتوري'],
    sampleNamesEn: ['Bronx Pawn & Gold', 'Russo Wholesale Foods', 'Salvatore Auto Shop', 'Eastside Electronics'],
  },
  broker: {
    id: 'broker',
    nameAr: 'سمسار ملهى ومقامر',
    nameEn: 'Nightlife Broker',
    descAr: 'مخاطرة متوسطة • عوائد عالية',
    descEn: 'Medium risk • Strong high-margin returns',
    minAmount: 5_000,
    maxAmount: 120_000,
    maxDailyRate: 0.03,
    baseDefaultPct: 20,
    sampleNamesAr: ['نادي المخمل الليلي', 'سمسار رهانات مانهاتن', 'مُنظّم طاولات فيغاس', 'وسيط يخت ميامي'],
    sampleNamesEn: ['Velvet Room Promoter', 'Manhattan Sportsbook', 'High-Roller Fixer', 'Miami Marina Broker'],
  },
  crew: {
    id: 'crew',
    nameAr: 'عصابة صاعدة',
    nameEn: 'Syndicate Crew',
    descAr: 'مخاطرة عالية • فائدة مفترسة + مصادرة ملفات ضغط',
    descEn: 'High risk • Predatory rates + Kompromat collateral',
    minAmount: 15_000,
    maxAmount: 300_000,
    maxDailyRate: 0.038,
    baseDefaultPct: 30,
    sampleNamesAr: ['خلية أرصفة أنتويرب', 'عصابة أنفاق الحدود', 'ذئاب الشارع الشرقي', 'مجموعة الصقر الأسود'],
    sampleNamesEn: ['Dockside Runners Crew', 'Border Tunnel Syndicate', 'Eastside Wolves', 'Black Hawk Crew'],
  },
};

export const PLAYER_LENDING_CONFIG = {
  minTermDays: 3,
  maxTermDays: 30,
  minInterestPct: 10,
  maxInterestPct: 60,
  maxExtensionsPerLoan: 1,
  extensionFeeRatio: 0.2,
  extensionExtraDays: 7,
  extensionExtraRiskPct: 12,
  enforceHeatMin: 6,
  enforceHeatMax: 12,
  enforceInfamyDelta: -18,
  seizeCashRatio: 0.45,
} as const;

export function getMaxActivePlayerLoans(state: GameState): number {
  const rank = normalizeReputationState(state.reputation).rank;
  return Math.min(4, 2 + Math.floor(rank / 4));
}

export interface PlayerLendingPreview {
  canIssue: boolean;
  lockReasonAr: string;
  lockReasonEn: string;
  tier: BorrowerTierSpec;
  amount: number;
  termDays: number;
  interestPct: number;
  maxAcceptablePct: number;
  totalDue: number;
  expectedProfit: number;
  defaultRiskPct: number;
  activeCount: number;
  maxActive: number;
}

export function getPlayerLendingPreview(
  state: GameState,
  tierId: BorrowerTierId,
  requestedAmount: number,
  requestedTermDays: number,
  requestedInterestPct: number
): PlayerLendingPreview {
  const tier = BORROWER_TIERS[tierId] || BORROWER_TIERS.merchant;
  const cfg = PLAYER_LENDING_CONFIG;
  const activeContracts = state.bank?.lendingContracts || [];
  const maxActive = getMaxActivePlayerLoans(state);

  const amount = Math.max(0, Math.floor(Number.isFinite(requestedAmount) ? requestedAmount : 0));
  const termDays = Math.max(0, Math.floor(Number.isFinite(requestedTermDays) ? requestedTermDays : 0));
  const interestPct = Math.max(
    0,
    Math.round(Number.isFinite(requestedInterestPct) ? requestedInterestPct : 0)
  );

  const clampedTermForRate = clamp(termDays || cfg.minTermDays, cfg.minTermDays, cfg.maxTermDays);
  const maxAcceptablePct = clamp(
    Math.round(clampedTermForRate * tier.maxDailyRate * 100 + 6),
    cfg.minInterestPct,
    cfg.maxInterestPct
  );

  const freeEnf = safeNonNegInt(getAvailableEnforcers(state));
  const uw = getPlayerUnderworldAlignment(state);
  const greedExcess = Math.max(0, interestPct - Math.round(maxAcceptablePct * 0.65));
  const sizeRisk = Math.round((amount / Math.max(1, tier.maxAmount)) * 10);
  const termRisk = Math.round((clampedTermForRate / cfg.maxTermDays) * 8);
  const enfDeterrence = Math.min(18, Math.round(freeEnf * 2.5));
  const infamyDeterrence = uw.isApexInfamy ? 6 : 0;
  const defaultRiskPct = clamp(
    Math.round(
      tier.baseDefaultPct + greedExcess * 0.85 + sizeRisk + termRisk - enfDeterrence - infamyDeterrence
    ),
    6,
    72
  );

  const totalDue = Math.round(amount * (1 + interestPct / 100));
  const expectedProfit = Math.max(0, totalDue - amount);

  let lockReasonAr = '';
  let lockReasonEn = '';
  if (isActionCrisisLocked(state) || isLayingLow(state)) {
    lockReasonAr = 'الإقراض متوقف أثناء الأزمات أو الاختفاء.';
    lockReasonEn = 'Lending unavailable during crises or Go Dark.';
  } else if (activeContracts.length >= maxActive) {
    lockReasonAr = `بلغت الحد الأقصى لعقود الإقراض النشطة (${maxActive}).`;
    lockReasonEn = `Active lending cap reached (${maxActive}).`;
  } else if (amount < tier.minAmount || amount > tier.maxAmount) {
    lockReasonAr = `نطاق القرض لهذه الفئة: $${formatUsd(tier.minAmount)} – $${formatUsd(tier.maxAmount)}.`;
    lockReasonEn = `Loan range for this tier: $${formatUsd(tier.minAmount)} – $${formatUsd(tier.maxAmount)}.`;
  } else if (amount > safeNonNeg(state.dirtyCash)) {
    lockReasonAr = `تحتاج $${formatUsd(amount)} كاش قذر لإصدار القرض.`;
    lockReasonEn = `Need $${formatUsd(amount)} Dirty Cash to fund this loan.`;
  } else if (termDays < cfg.minTermDays || termDays > cfg.maxTermDays) {
    lockReasonAr = `المدة يجب أن تكون بين ${cfg.minTermDays} و${cfg.maxTermDays} يومًا.`;
    lockReasonEn = `Term must be between ${cfg.minTermDays} and ${cfg.maxTermDays} days.`;
  } else if (interestPct < cfg.minInterestPct || interestPct > maxAcceptablePct) {
    lockReasonAr = `الفائدة المقبولة لهذه المدة (${termDays}ي): ${cfg.minInterestPct}% – ${maxAcceptablePct}%.`;
    lockReasonEn = `Acceptable rate for ${termDays}d term: ${cfg.minInterestPct}% – ${maxAcceptablePct}%.`;
  }

  return {
    canIssue: lockReasonEn === '',
    lockReasonAr,
    lockReasonEn,
    tier,
    amount,
    termDays,
    interestPct,
    maxAcceptablePct,
    totalDue,
    expectedProfit,
    defaultRiskPct,
    activeCount: activeContracts.length,
    maxActive,
  };
}

export function issuePlayerLoan(
  state: GameState,
  tierId: BorrowerTierId,
  requestedAmount: number,
  requestedTermDays: number,
  requestedInterestPct: number
): GameState {
  const prev = getPlayerLendingPreview(
    state,
    tierId,
    requestedAmount,
    requestedTermDays,
    requestedInterestPct
  );
  if (!prev.canIssue) return state;

  const r = nextRand(state.prngState);
  const nameIdx = Math.floor(r.value * prev.tier.sampleNamesEn.length) % prev.tier.sampleNamesEn.length;
  const contract: PlayerLoanContract = {
    id: `plloan_${state.day}_${(r.nextState >>> 0) % 100_000}`,
    borrowerTier: prev.tier.id,
    borrowerNameAr: prev.tier.sampleNamesAr[nameIdx],
    borrowerNameEn: prev.tier.sampleNamesEn[nameIdx],
    principal: prev.amount,
    interestRate: prev.interestPct / 100,
    totalDue: prev.totalDue,
    termDays: prev.termDays,
    startDay: state.day,
    dueDay: state.day + prev.termDays,
    defaultRiskPct: prev.defaultRiskPct,
    status: 'active',
    extensionsUsed: 0,
  };

  let next: GameState = {
    ...state,
    prngState: r.nextState,
    dirtyCash: safeNonNeg(state.dirtyCash) - contract.principal,
    bank: {
      ...state.bank,
      lendingContracts: [...(state.bank.lendingContracts || []), contract],
    },
  };

  if (prev.interestPct <= 20) {
    next = shiftUnderworldRep(
      next,
      8,
      `إقراض رحيم لـ ${contract.borrowerNameAr} (${prev.interestPct}%)`,
      `Fair-rate syndicate loan to ${contract.borrowerNameEn} (${prev.interestPct}%)`
    );
  } else if (prev.interestPct >= 35) {
    next = shiftUnderworldRep(
      next,
      -12,
      `إقراض بفائدة قاسية لـ ${contract.borrowerNameAr} (${prev.interestPct}%)`,
      `Predatory street loan to ${contract.borrowerNameEn} (${prev.interestPct}%)`
    );
  }

  const nextSeq = safeNonNegInt(next.logSeq) + 1;
  next = {
    ...next,
    logSeq: nextSeq,
    pagerLog: [
      {
        id: `log-${next.day}-${nextSeq}`,
        day: next.day,
        type: 'info' as const,
        textAr: `أقرضت ${contract.borrowerNameAr} مبلغ $${formatUsd(contract.principal)} لمدة ${contract.termDays}ي (المستحق $${formatUsd(contract.totalDue)} • خطر تعثّر ${contract.defaultRiskPct}%).`,
        textEn: `Issued $${formatUsd(contract.principal)} loan to ${contract.borrowerNameEn} for ${contract.termDays}d (Due $${formatUsd(contract.totalDue)} • ${contract.defaultRiskPct}% default risk).`,
      },
      ...(next.pagerLog || []),
    ].slice(0, 80),
  };

  return recordLedger(next, {
    category: 'finance',
    kind: 'player_loan_issue',
    cityId: state.cityId,
    cashDelta: -contract.principal,
    titleAr: `إصدار قرض مرابي: ${contract.borrowerNameAr}`,
    titleEn: `Issued Street Loan: ${contract.borrowerNameEn}`,
    detailAr: `أصل $${formatUsd(contract.principal)} • فائدة ${prev.interestPct}% • استحقاق ي${contract.dueDay} ($${formatUsd(contract.totalDue)})`,
    detailEn: `Principal $${formatUsd(contract.principal)} • ${prev.interestPct}% rate • Due D${contract.dueDay} ($${formatUsd(contract.totalDue)})`,
    severity: 'neutral',
  });
}

export function processDailyPlayerLendingTick(
  state: GameState,
  actorId: string = 'player'
): {
  nextState: GameState;
  repaidCashTotal: number;
} {
  const contracts = state.bank?.lendingContracts || [];
  if (contracts.length === 0) return { nextState: state, repaidCashTotal: 0 };

  let rng = state.prngState;
  let dirtyCash = safeNonNeg(state.dirtyCash);
  let repaidCashTotal = 0;
  let rpGain = 0;
  const remaining: PlayerLoanContract[] = [];
  const logs: Array<{ type: PagerMessage['type']; ar: string; en: string }> = [];
  const ledgerEntries: LedgerEntryInput[] = [];

  for (const c of contracts) {
    if (c.status === 'active' && state.day >= c.dueDay) {
      const roll = nextRand(rng);
      rng = roll.nextState;
      const defaulted = roll.value * 100 < c.defaultRiskPct;
      if (!defaulted) {
        dirtyCash += c.totalDue;
        repaidCashTotal += c.totalDue;
        const profit = Math.max(0, c.totalDue - c.principal);
        rpGain += Math.min(20, Math.max(4, Math.round(profit / 2_500)));
        logs.push({
          type: 'success',
          ar: `سدد ${c.borrowerNameAr} قرضه بالكامل! استلمت $${formatUsd(c.totalDue)} (ربح +$${formatUsd(profit)}).`,
          en: `${c.borrowerNameEn} repaid your loan in full! Collected $${formatUsd(c.totalDue)} (+$${formatUsd(profit)} profit).`,
        });
        ledgerEntries.push({
          category: 'finance',
          kind: 'player_loan_repaid',
          cityId: state.cityId,
          cashDelta: c.totalDue,
          profit,
          titleAr: `تحصيل قرض: ${c.borrowerNameAr} (+$${formatUsd(c.totalDue)})`,
          titleEn: `Loan Repaid: ${c.borrowerNameEn} (+$${formatUsd(c.totalDue)})`,
          detailAr: `أصل $${formatUsd(c.principal)} + فائدة $${formatUsd(profit)}`,
          detailEn: `Principal $${formatUsd(c.principal)} + interest $${formatUsd(profit)}`,
          severity: 'positive',
        });
      } else {
        remaining.push({ ...c, status: 'defaulted' });
        logs.push({
          type: 'warn',
          ar: `تعثّر ${c.borrowerNameAr} عن سداد $${formatUsd(c.totalDue)}! افتح تبويب البنك لتحصيله بالقوة أو التمديد أو مصادرة الضمان.`,
          en: `${c.borrowerNameEn} DEFAULTED on $${formatUsd(c.totalDue)}! Open Bank → Loan Shark Desk to Enforce, Roll Over, or Seize Collateral.`,
        });
      }
    } else {
      remaining.push(c);
    }
  }

  let next: GameState = {
    ...state,
    prngState: rng,
    dirtyCash,
    bank: {
      ...state.bank,
      lendingContracts: remaining,
    },
  };

  if (rpGain > 0) {
    next = awardReputation(
      next,
      rpGain,
      'تحصيل أرباح مكتب الإقراض السري',
      'Collected underworld lending returns',
      { actorId }
    );
  }

  let seq = safeNonNegInt(next.logSeq);
  const nextLog = [...(next.pagerLog || [])];
  for (const lg of logs) {
    seq += 1;
    nextLog.unshift({
      id: `log-${next.day}-${seq}`,
      day: next.day,
      type: lg.type,
      textAr: lg.ar,
      textEn: lg.en,
    });
  }
  next = { ...next, logSeq: seq, pagerLog: nextLog.slice(0, 80) };

  for (const le of ledgerEntries) {
    next = recordLedger(next, le);
  }

  return { nextState: next, repaidCashTotal };
}

export function resolveDefaultedLoan(
  state: GameState,
  loanId: string,
  action: DefaultLoanAction,
  actorId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state) || isLayingLow(state)) return state;
  const contracts = state.bank?.lendingContracts || [];
  const loan = contracts.find((c) => c.id === loanId && c.status === 'defaulted');
  if (!loan) return state;

  const cfg = PLAYER_LENDING_CONFIG;

  if (action === 'extend') {
    if (loan.extensionsUsed >= cfg.maxExtensionsPerLoan) return state;
    const nextDue = Math.round(loan.totalDue * (1 + cfg.extensionFeeRatio));
    const updated: PlayerLoanContract = {
      ...loan,
      totalDue: nextDue,
      dueDay: state.day + cfg.extensionExtraDays,
      defaultRiskPct: clamp(loan.defaultRiskPct + cfg.extensionExtraRiskPct, 10, 85),
      status: 'active',
      extensionsUsed: loan.extensionsUsed + 1,
    };
    const nextSeq = safeNonNegInt(state.logSeq) + 1;
    return {
      ...state,
      logSeq: nextSeq,
      pagerLog: [
        {
          id: `log-${state.day}-${nextSeq}`,
          day: state.day,
          type: 'info' as const,
          textAr: `أعدت جدولة دين ${loan.borrowerNameAr} (+20% ← $${formatUsd(nextDue)}) لمدة ${cfg.extensionExtraDays} أيام إضافية.`,
          textEn: `Rolled over ${loan.borrowerNameEn}'s debt (+20% → $${formatUsd(nextDue)}) for ${cfg.extensionExtraDays} more days.`,
        },
        ...(state.pagerLog || []),
      ].slice(0, 80),
      bank: {
        ...state.bank,
        lendingContracts: contracts.map((c) => (c.id === loanId ? updated : c)),
      },
    };
  }

  if (action === 'enforce') {
    const { localFighters } = computeLocalCombatUnits(state);
    const freeEnf = safeNonNegInt(getAvailableEnforcers(state));
    if (Math.max(localFighters, freeEnf) < 1) return state;

    const r = nextRand(state.prngState);
    const diff = getDifficultyConfig(state.difficulty);
    const enfPowerBonus = Math.min(0.25, Math.max(localFighters, freeEnf) * 0.04);
    const skippedTown = r.value < Math.max(0.12, (loan.defaultRiskPct / 100) * 0.45 - enfPowerBonus * 0.5);
    const recoveryRatio = skippedTown
      ? 0.35 + r.value * 0.25
      : clamp(0.75 + enfPowerBonus + (r.value - 0.3) * 0.35, 0.7, 1.15);
    const recovered = Math.round(loan.totalDue * recoveryRatio);
    const heatGain = clamp(
      roundTo((cfg.enforceHeatMin + (skippedTown ? 4 : 0) + (loan.borrowerTier === 'crew' ? 3 : 0)) * diff.heatGainMult, 1),
      cfg.enforceHeatMin,
      cfg.enforceHeatMax
    );
    const profit = recovered - loan.principal;

    let next: GameState = {
      ...state,
      prngState: r.nextState,
      dirtyCash: safeNonNeg(state.dirtyCash) + recovered,
      heat: clamp(roundTo(safeNonNeg(state.heat) + heatGain, 1), 0, 100),
      bank: {
        ...state.bank,
        lendingContracts: contracts.filter((c) => c.id !== loanId),
      },
    };

    next = shiftUnderworldRep(
      next,
      cfg.enforceInfamyDelta,
      `تحصيل دين بالقوة من ${loan.borrowerNameAr}`,
      `Enforced defaulted debt on ${loan.borrowerNameEn}`
    );

    if (skippedTown) {
      next = addWantedPoints(next, Math.round(35 * diff.wantedGainMult), {
        frontCoverApplies: true,
        actorId,
        agency: 'local_pd',
      });
    }

    const nextSeq = safeNonNegInt(next.logSeq) + 1;
    next = {
      ...next,
      logSeq: nextSeq,
      pagerLog: [
        {
          id: `log-${next.day}-${nextSeq}`,
          day: next.day,
          type: skippedTown ? ('warn' as const) : ('success' as const),
          textAr: skippedTown
            ? `هرب ${loan.borrowerNameAr} قبل وصول رجالك! استرددت $${formatUsd(recovered)} فقط (+${heatGain}% Heat).`
            : `نجح مقاتلوك في تحصيل $${formatUsd(recovered)} بالقوة من ${loan.borrowerNameAr} (+${heatGain}% Heat).`,
          textEn: skippedTown
            ? `${loan.borrowerNameEn} skipped town! Recovered only $${formatUsd(recovered)} (+${heatGain}% Heat).`
            : `Enforcers collected $${formatUsd(recovered)} by force from ${loan.borrowerNameEn} (+${heatGain}% Heat).`,
        },
        ...(next.pagerLog || []),
      ].slice(0, 80),
    };

    return recordLedger(next, {
      category: 'finance',
      kind: 'player_loan_enforce',
      cityId: state.cityId,
      cashDelta: recovered,
      profit,
      heatDelta: heatGain,
      titleAr: `تحصيل قسري: ${loan.borrowerNameAr} (+$${formatUsd(recovered)})`,
      titleEn: `Enforced Collection: ${loan.borrowerNameEn} (+$${formatUsd(recovered)})`,
      detailAr: skippedTown ? 'هروب جزئي للمقترض • استرداد محدود' : 'تحصيل ميداني مباشر بالمقاتلين',
      detailEn: skippedTown ? 'Partial skip-town recovery' : 'Direct enforcer collection',
      severity: skippedTown ? 'warn' : 'positive',
    });
  }

  const salvage = Math.round(loan.principal * cfg.seizeCashRatio);
  let next: GameState = {
    ...state,
    dirtyCash: safeNonNeg(state.dirtyCash) + salvage,
    bank: {
      ...state.bank,
      lendingContracts: contracts.filter((c) => c.id !== loanId),
    },
  };

  let gotKompromat = false;
  if (loan.borrowerTier === 'crew' || loan.borrowerTier === 'broker') {
    const w = normalizeWantedState(next.wanted);
    if (w.leverageFiles.length < 12) {
      gotKompromat = true;
      const agency = loan.borrowerTier === 'crew' ? 'customs_dea' : 'local_pd';
      next = {
        ...next,
        wanted: {
          ...w,
          leverageFiles: [
            {
              id: `lev_seize_${state.day}_${loan.id.slice(-4)}`,
              agency,
              tier: loan.borrowerTier === 'crew' ? 2 : 1,
              acquiredDay: state.day,
              labelAr: `ملف ضغط مصادَر من ${loan.borrowerNameAr}`,
              labelEn: `Seized Kompromat from ${loan.borrowerNameEn}`,
            },
            ...w.leverageFiles,
          ],
        },
      };
    }
  }

  next = awardReputation(
    next,
    18,
    `مصادرة ضمانات ${loan.borrowerNameAr}`,
    `Seized collateral from ${loan.borrowerNameEn}`,
    { actorId }
  );

  const nextSeq = safeNonNegInt(next.logSeq) + 1;
  next = {
    ...next,
    logSeq: nextSeq,
    pagerLog: [
      {
        id: `log-${next.day}-${nextSeq}`,
        day: next.day,
        type: 'info' as const,
        textAr: `صادرت ضمانات ${loan.borrowerNameAr}: +$${formatUsd(salvage)}${gotKompromat ? ' + ملف ضغط (Kompromat) في خزنة القانون!' : '.'}`,
        textEn: `Seized ${loan.borrowerNameEn}'s collateral: +$${formatUsd(salvage)}${gotKompromat ? ' + Kompromat file added to Law Vault!' : '.'}`,
      },
      ...(next.pagerLog || []),
    ].slice(0, 80),
  };

  return recordLedger(next, {
    category: 'finance',
    kind: 'player_loan_seize',
    cityId: state.cityId,
    cashDelta: salvage,
    profit: salvage - loan.principal,
    titleAr: `مصادرة ضمان: ${loan.borrowerNameAr} (+$${formatUsd(salvage)})`,
    titleEn: `Collateral Seized: ${loan.borrowerNameEn} (+$${formatUsd(salvage)})`,
    detailAr: gotKompromat ? 'تصفية ضمان + ملف Kompromat لخزنة القانون' : 'تصفية ضمان الدين المتعثّر (45%)',
    detailEn: gotKompromat ? '45% salvage + Kompromat added to Law Vault' : '45% collateral salvage',
    severity: 'neutral',
  });
}
