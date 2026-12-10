import { ASSET_BLUEPRINT_MAP } from '../data/assets';
import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { SPONSORSHIP_CONFIG } from '../data/syndicates';
import {
  CARGO_UPGRADES,
  FRONT_UPGRADES,
  WEAPON_CATALOG,
  getGangDailyWages,
  normalizeGangState,
} from '../data/upgrades';
import { getAssetDailyOpEx, getAssetMaxStorage, isAssetStorageStandby } from './assets';
import { getCouncilLegitimacy } from './councilDecrees';
import { getAssetPhysicsKind, getPrecursorsPerBatch } from './economy';
import { HEAT_OPS_CONFIG, isLayingLow } from './heatOps';
import { normalizeLoanSharkState } from './loanShark';
import { getCargoCapacity, getCargoUsed } from './market';
import { DifficultyLevel, GameState } from './types';
import { evaluateVictoryGoalStatus } from './victory';
import { MOLE_NETWORK_CONFIG, isWantedNoFlyActive, normalizeWantedState } from './wanted';
import { getActiveCityEvent } from './worldEvents';

export type AlertSeverity = 'danger' | 'warn' | 'info';

/**
 * 4-Tier Operational Priority System:
 * - critical (P0): Extreme imminent threats (Heat >= 90%, War Ultimatum, Coup, 0d Cash Runway, Collectors Today, Imminent Betrayal)
 * - high     (P1): Severe active danger (Heat >= 75% FBI Zone, Severe Audit, No-Fly, Site Raid Danger, Low Loyalty, Jammed Guns)
 * - medium   (P2): Actionable warning (Heat >= Difficulty Police Threshold, Tax Audit Warn, Facility Full, Low Precursors, Expiring Lots)
 * - low      (P3): Informational milestone/opportunity (Maturing CD/Bond, Facility 85%, Go Dark final night, City Events)
 */
export type AlertPriority = 'critical' | 'high' | 'medium' | 'low';

/** Canonical 4-level visual priority ladder: normal (عادي) -> yellow (أصفر) -> orange (برتقالي) -> red (أحمر + Popup) */
export type AlertVisualTier = 'red' | 'orange' | 'yellow' | 'normal';

export function getAlertVisualTier(al: Pick<OperationalAlert, 'priority' | 'severity' | 'toneHint'>): AlertVisualTier {
  if (al.priority === 'critical' || al.priority === 'high' || al.toneHint === 'red' || al.severity === 'danger') {
    return 'red';
  }
  if (al.toneHint === 'orange' || al.priority === 'medium') {
    return 'orange';
  }
  if (al.toneHint === 'yellow' || al.severity === 'warn') {
    return 'yellow';
  }
  return 'normal';
}

/**
 * 3-Channel Intelligence Delivery:
 * - popup: High-impact live popup banner on appearance/escalation (AND pinned to Syndicate Wire + Bell)
 * - wire:  Ambient on-screen Public News / Syndicate Wire ticker + Bell (ZERO popup spam!)
 */
export type AlertDeliveryChannel = 'popup' | 'wire';

/**
 * 4-Stage Semantic Heat Color Ladder (Single Source of Truth for TopBar, HeatModal, Vignette & Alerts):
 * - calm     (Neutral / No color):  heat < cautionThreshold (no danger)
 * - caution  (Yellow / أصفر):       cautionThreshold <= heat < diff.raidHeatThreshold (watchful concern — Wire only)
 * - danger   (Orange / برتقالي):    diff.raidHeatThreshold <= heat < 75 (active Police Raids — Popup + Wire)
 * - critical (Red / أحمر):          heat >= 75 (FBI Federal Manhunt — Red Popup + Wire; >=90% adds pulsing P0 Apex!)
 */
export type HeatAlertTier = 'calm' | 'caution' | 'danger' | 'critical';

export const ALERT_PRIORITY_RANK: Record<AlertPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export function getHeatCautionThreshold(difficulty: DifficultyLevel = 'medium'): number {
  const diff = DIFFICULTY_CONFIGS[difficulty] || DIFFICULTY_CONFIGS.medium;
  return Math.min(35, Math.max(20, diff.raidHeatThreshold - 15));
}

export function getHeatAlertTier(
  heat: number,
  difficulty: DifficultyLevel = 'medium'
): HeatAlertTier {
  const diff = DIFFICULTY_CONFIGS[difficulty] || DIFFICULTY_CONFIGS.medium;
  if (heat >= 75) return 'critical';
  if (heat >= diff.raidHeatThreshold) return 'danger';
  if (heat >= getHeatCautionThreshold(difficulty)) return 'caution';
  return 'calm';
}

export function isHeatApex(heat: number): boolean {
  return heat >= 90;
}

export function getAlertToastDurationMs(priority: AlertPriority): number {
  if (priority === 'critical') return 10_000;
  if (priority === 'high') return 7_200;
  if (priority === 'medium') return 5_500;
  return 4_000;
}

export type AlertCategory =
  | 'security'
  | 'finance'
  | 'assets'
  | 'gang'
  | 'mafia'
  | 'market';

export type AlertTargetRoute =
  | 'assets'
  | 'bank'
  | 'heat_modal'
  | 'gang'
  | 'council'
  | 'market'
  | 'law'
  | 'travel'
  | 'ledger'
  | 'cargo'
  | 'victory_modal';

export interface OperationalAlert {
  id: string;
  severity: AlertSeverity;
  priority?: AlertPriority;
  /** Delivery channel: 'popup' triggers an interruptive toast + wire; 'wire' stays ambient on-screen */
  channel?: AlertDeliveryChannel;
  /** Optional semantic color hint for 4-stage visual rendering (yellow/orange/red) */
  toneHint?: 'yellow' | 'orange' | 'red' | 'steel' | 'emerald';
  category: AlertCategory;
  route: AlertTargetRoute;
  /** Optional internal sub-tab inside the target tab */
  subView?: string;
  /** Optional entity ID to scroll & highlight inside the destination view */
  focusEntityId?: string;
  titleAr: string;
  titleEn: string;
  detailAr: string;
  detailEn: string;
  actionAr?: string;
  actionEn?: string;
  /** True when this alert merits an immediate live popup toast on first appearance */
  notifyToast?: boolean;
}

const LAW_AGENCY_NAMES: Record<string, { ar: string; en: string }> = {
  local_pd: { ar: 'الشرطة المحلية', en: 'Local PD' },
  customs_dea: { ar: 'الجمارك والـ DEA', en: 'Customs & DEA' },
  fbi: { ar: 'الـ FBI', en: 'FBI' },
  interpol: { ar: 'الإنتربول', en: 'Interpol' },
};

/**
 * Computes comprehensive, zero-noise live operational alerts across ALL empire pillars:
 * Security (Heat, No-Fly, Moles, Go Dark), Finance (Audits, Runway, Debt Collectors, CD/Bond Maturities),
 * Assets (Full/Almost Full Storage, Site Heat, Unseal, Precursors, Cargo), Gang (Loyalty, Jammed/Unloaded Guns),
 * Mafia Council & Warfare (Elections, Coup, Ultimatums, Wars, Petitions, Vassal Betrayal),
 * and Market Opportunities (Expiring Wholesale Lots, Active City Events, Near Victory).
 */
export function computeOperationalAlerts(
  state: GameState,
  actorId: string = 'player'
): OperationalAlert[] {
  if (state.gameOver) return [];
  const alerts: OperationalAlert[] = [];
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const normGang = normalizeGangState(state.gang);
  const wanted = normalizeWantedState(state.wanted);

  // ================= 1. SECURITY, HEAT & LAW ENFORCEMENT =================
  const heatTier = getHeatAlertTier(state.heat, state.difficulty || 'medium');
  const cautionMin = getHeatCautionThreshold(state.difficulty || 'medium');
  if (heatTier === 'critical' && isHeatApex(state.heat)) {
    alerts.push({
      id: 'heat_critical',
      severity: 'danger',
      priority: 'critical',
      channel: 'popup',
      toneHint: 'red',
      category: 'security',
      route: 'heat_modal',
      titleAr: `خطر حرج أقصى! مطاردة FBI (${Math.round(state.heat)}%)`,
      titleEn: `CRITICAL APEX! Extreme FBI Manhunt (${Math.round(state.heat)}%)`,
      detailAr: 'مداهمة فيدرالية وشيكة جدًا الليلة — ادخل المخبأ السري (Go Dark) أو اطمس الملفات فورًا!',
      detailEn: 'Imminent federal raid risk tonight — Go Dark or Burn Dossier immediately!',
      actionAr: 'غرفة التمويه فورًا',
      actionEn: 'Heat Ops Now',
      notifyToast: true,
    });
  } else if (heatTier === 'critical') {
    alerts.push({
      id: 'heat_fbi',
      severity: 'danger',
      priority: 'high',
      channel: 'popup',
      toneHint: 'red',
      category: 'security',
      route: 'heat_modal',
      titleAr: `خطر حرج أحمر — مطاردة FBI (${Math.round(state.heat)}%)`,
      titleEn: `Critical Red Zone — FBI Manhunt (${Math.round(state.heat)}%)`,
      detailAr: 'تجاوزت 75% حرارة! خطر مداهمة فيدرالية مرتفع — استخدم غرفة التمويه أو برّد الحرارة الآن.',
      detailEn: 'Crossed 75% Heat! High federal raid risk — open Counter-Surveillance or cool down now.',
      actionAr: 'فتح غرفة التمويه',
      actionEn: 'Open Heat Ops',
      notifyToast: true,
    });
  } else if (heatTier === 'danger') {
    alerts.push({
      id: 'heat_police',
      severity: 'warn',
      priority: 'medium',
      channel: 'popup',
      toneHint: 'orange',
      category: 'security',
      route: 'heat_modal',
      titleAr: `خطر برتقالي — منطقة مداهمات الشرطة (${Math.round(state.heat)}% / عتبة ${diff.raidHeatThreshold}%)`,
      titleEn: `Orange Danger — Police Raid Zone (${Math.round(state.heat)}% / ≥${diff.raidHeatThreshold}%)`,
      detailAr: 'دخلت نطاق مداهمات الشرطة الليلية؛ خفّف صفقاتك أو برّد الحرارة قبل الوصول لـ 75%.',
      detailEn: 'Local police raid checks are active tonight; cool down before crossing 75%.',
      actionAr: 'إدارة الحرارة',
      actionEn: 'Manage Heat',
      notifyToast: true,
    });
  } else if (heatTier === 'caution') {
    alerts.push({
      id: 'heat_caution',
      severity: 'warn',
      priority: 'low',
      channel: 'wire',
      toneHint: 'yellow',
      category: 'security',
      route: 'heat_modal',
      titleAr: `مراقبة صفراء — الحرارة ترتفع (${Math.round(state.heat)}% / عتبة القلق ${cautionMin}%)`,
      titleEn: `Yellow Caution — Heat Rising (${Math.round(state.heat)}% / Watch ≥${cautionMin}%)`,
      detailAr: `اقتربت من عتبة مداهمات الشرطة (${diff.raidHeatThreshold}%) — تشديد جمركي خفيف نشط.`,
      detailEn: `Approaching Police Raid threshold (${diff.raidHeatThreshold}%) — elevated customs scrutiny active.`,
      actionAr: 'تفاصيل الحرارة',
      actionEn: 'Inspect Heat',
      notifyToast: false,
    });
  }

  if (isWantedNoFlyActive(state)) {
    alerts.push({
      id: 'wanted_nofly',
      severity: 'danger',
      priority: 'high',
      channel: 'popup',
      toneHint: 'red',
      category: 'security',
      route: 'law',
      subView: 'agencies',
      focusEntityId: 'law-dossier',
      titleAr: 'حظر سفر دولي نشط (No-Fly 3★+)',
      titleEn: 'International No-Fly Watchlist (3★+)',
      detailAr: 'لا يمكنك السفر دوليًا بدون جواز مزوّر أو رشوة جمارك — اخترق الجهات أو اشترِ جوازًا.',
      detailEn: 'International flights blocked without Fake Passport or border bribe — leverage Law Enforcement or buy a Passport.',
      actionAr: 'قسم القانون',
      actionEn: 'Open Law Tab',
      notifyToast: true,
    });
  }

  for (const mole of wanted.compromisedOfficials) {
    const daysLeft = mole.untilDay - state.day;
    const exp = mole.exposure ?? 0;
    if (daysLeft > 0 && exp >= MOLE_NETWORK_CONFIG.exposureAlertThreshold) {
      const ag = LAW_AGENCY_NAMES[mole.agency] || { ar: mole.agency, en: mole.agency };
      alerts.push({
        id: `mole_exposure_high_${mole.agency}`,
        severity: 'danger',
        priority: 'critical',
        category: 'security',
        route: 'law',
        subView: 'agencies',
        focusEntityId: `mole-${mole.agency}`,
        titleAr: `خطر انكشاف جاسوس ${ag.ar} (${exp}%)!`,
        titleEn: `${ag.en} Mole Exposure Critical (${exp}%)!`,
        detailAr: `الشؤون الداخلية تقترب من ${mole.codenameAr || ag.ar} — غطِّ الأثر أو احرق القناة قبل الارتداد الأمني!`,
        detailEn: `Internal Affairs is closing in on ${mole.codenameEn || ag.en} — Cover Tracks or Cut Loose before backlash!`,
        actionAr: 'انتقل لبطاقة الجاسوس',
        actionEn: 'Jump to Mole Card',
        channel: 'popup',
        toneHint: 'red',
        notifyToast: true,
      });
    }
    if (daysLeft > 0 && daysLeft <= 2) {
      const ag = LAW_AGENCY_NAMES[mole.agency] || { ar: mole.agency, en: mole.agency };
      alerts.push({
        id: `mole_expiring_${mole.agency}`,
        severity: 'warn',
        priority: 'low',
        category: 'security',
        route: 'law',
        subView: 'agencies',
        focusEntityId: `mole-${mole.agency}`,
        titleAr: `ينتهي غطاء جاسوس ${ag.ar} خلال ${daysLeft} يوم`,
        titleEn: `${ag.en} Compromised Mole expires in ${daysLeft}d`,
        detailAr: `ستفقد حماية -${Math.round(mole.strength * 100)}% ضد ${ag.ar} قريبًا — جهّز ملف ابتزاز جديد.`,
        detailEn: `Your -${Math.round(mole.strength * 100)}% suppression inside ${ag.en} ends soon — prep fresh Kompromat.`,
        actionAr: 'عرض الجاسوس',
        actionEn: 'Inspect Mole',
        channel: 'wire',
        toneHint: 'yellow',
        notifyToast: false,
      });
    }
  }

  if ((state.heatOps?.layingLowDaysLeft ?? 0) === 1) {
    alerts.push({
      id: 'godark_ending',
      severity: 'info',
      category: 'security',
      route: 'heat_modal',
      titleAr: 'آخر ليلة في المخبأ السري (Go Dark)',
      titleEn: 'Final Night of Safe House Lay-Low',
      detailAr: 'ستعود للشارع والمصانع والسوق تلقائيًا بعد إنهاء هذا اليوم.',
      detailEn: 'You will return to active streets, Market & Assets automatically tomorrow.',
      actionAr: 'مراجعة التمويه',
      actionEn: 'Check Heat Ops',
    });
  }

  // ================= 2. FINANCE, AUDITS, RUNWAY, DEBT & BANK =================
  const auditMin = diff.auditThreshold;
  const severeAudit = Math.min(95, auditMin + 20);
  if (state.suspicion >= severeAudit) {
    alerts.push({
      id: 'suspicion_severe',
      severity: 'danger',
      priority: 'high',
      channel: 'popup',
      toneHint: 'red',
      category: 'finance',
      route: 'bank',
      focusEntityId: 'bank-front-launder',
      titleAr: `تفتيش فيدرالي وشيك (${Math.round(state.suspicion)}% شك — عتبة ${severeAudit}%)`,
      titleEn: `Severe Tax Audit Risk (${Math.round(state.suspicion)}% / ≥${severeAudit}%)`,
      detailAr: 'احتمال 45% يوميًا لمصادرة جزء من الكاش النظيف والحساب الجاري (+100 WP).',
      detailEn: '45% daily audit risk seizing Clean Cash & Domestic Checking (+100 WP).',
      actionAr: 'حماية البنك',
      actionEn: 'Open Bank',
      notifyToast: true,
    });
  } else if (state.suspicion >= auditMin) {
    alerts.push({
      id: 'suspicion_warn',
      severity: 'warn',
      priority: 'low',
      category: 'finance',
      route: 'bank',
      focusEntityId: 'bank-front-launder',
      titleAr: `خطر تفتيش ضريبي (${Math.round(state.suspicion)}% شك — عتبة ${auditMin}%)`,
      titleEn: `Tax Audit Risk (${Math.round(state.suspicion)}% / ≥${auditMin}%)`,
      detailAr: 'احتمال 25% يوميًا لغرامة من الكاش النظيف والجاري — التزم بالسقف الآمن أو سافر لزيورخ.',
      detailEn: '25% daily audit risk on Clean/Checking — cool down or travel to Zurich (2× cool).',
      actionAr: 'مراجعة البنك',
      actionEn: 'Inspect Bank',
      channel: 'wire',
      toneHint: 'yellow',
      notifyToast: false,
    });
  }

  // Pocket Cash Runway Check (after Day 1 to avoid noisy starter alert)
  const front = FRONT_UPGRADES[state.frontLevel] || FRONT_UPGRADES[0];
  const cargo = CARGO_UPGRADES[state.cargoLevel] || CARGO_UPGRADES[0];
  const layingLow = isLayingLow(state);
  const assets = state.assets || [];
  const assetOpEx = layingLow
    ? 0
    : assets.reduce(
        (sum, a) => sum + (a.sealedDaysLeft > 0 ? 0 : getAssetDailyOpEx(a, assets)),
        0
      );
  const stashUpkeep = Object.values(state.stashHouses || {}).reduce(
    (sum, sh) => sum + Math.round((sh?.dailyUpkeep || 0) * diff.upkeepMult),
    0
  );
  const dailyFixedUpkeep =
    Math.round(front.dailyUpkeep * diff.upkeepMult) +
    Math.round(cargo.dailyUpkeep * diff.upkeepMult) +
    Math.round(getGangDailyWages(state.gang) * diff.upkeepMult) +
    stashUpkeep +
    assetOpEx +
    (layingLow ? HEAT_OPS_CONFIG.goDarkDailyUpkeep : 0);
  const netDailyBurn = Math.max(0, dailyFixedUpkeep - front.passiveIncome);
  const pocketLiquidity = Math.round((state.dirtyCash || 0) + (state.cleanCash || 0));
  if (state.day >= 2 && netDailyBurn > 0) {
    const runwayDays = Math.floor(pocketLiquidity / netDailyBurn);
    if (runwayDays <= 3) {
      alerts.push({
        id: 'cash_runway_critical',
        severity: 'danger',
        priority: runwayDays === 0 ? 'critical' : 'high',
        category: 'finance',
        route: 'ledger',
        titleAr:
          runwayDays === 0
            ? 'تحذير سيولة حرج! الكاش لا يغطي مصاريف اليوم'
            : `نزيف سيولة حرج — الجيب يكفي ${runwayDays} أيام فقط`,
        titleEn:
          runwayDays === 0
            ? 'Critical Cash Alert! Cannot cover today’s upkeep'
            : `Critical Pocket Runway — Only ${runwayDays}d left`,
        detailAr: `صافي المصاريف اليومية -$${netDailyBurn.toLocaleString('en-US')}/يوم مقابل $${pocketLiquidity.toLocaleString('en-US')} في الجيب — بِع بضاعة أو اسحب من البنك لتفادي هبوط الولاء.`,
        detailEn: `Net burn is -$${netDailyBurn.toLocaleString('en-US')}/d vs $${pocketLiquidity.toLocaleString('en-US')} pocket cash — sell stock or withdraw from Bank to avoid Loyalty hits.`,
        actionAr: 'فحص السجل',
        actionEn: 'Audit Ledger',
        notifyToast: true,
      });
    }
  }

  // Loan Shark Debt Collector imminent strike
  const ls = normalizeLoanSharkState(state.loanShark);
  if (state.debt > 0 && ls.collectorDueDay > 0) {
    const dueIn = ls.collectorDueDay - state.day;
    if (dueIn <= 2) {
      alerts.push({
        id: 'collector_due_soon',
        severity: 'danger',
        priority: dueIn <= 0 ? 'critical' : 'high',
        channel: 'popup',
        toneHint: 'red',
        category: 'finance',
        route: 'bank',
        focusEntityId: 'bank-emergency-loan',
        titleAr:
          dueIn <= 0
            ? 'محصّلو المرابي يداهمونك اليوم!'
            : `مهلة المرابي تنتهي خلال ${dueIn} يوم`,
        titleEn:
          dueIn <= 0
            ? 'Loan Shark Collectors Strike Today!'
            : `Loan Shark Grace Expires in ${dueIn}d`,
        detailAr: `سدد $1,000+ على الأقل من الدين ($${state.debt.toLocaleString('en-US')}) لتمديد المهلة وتفادي مصادرة أموالك.`,
        detailEn: `Pay at least $1,000 toward your $${state.debt.toLocaleString('en-US')} debt to reset grace and prevent forced seizure.`,
        actionAr: 'سداد الدين',
        actionEn: 'Repay Debt',
        notifyToast: true,
      });
    }
  }

  // Empire Loan Shark Desk 2.0: Defaulted Borrower Contracts (RED POPUP!) & Soon-Due Loans (YELLOW)
  const lendingContracts = state.bank?.lendingContracts || [];
  for (const lc of lendingContracts) {
    if (lc.status === 'defaulted') {
      alerts.push({
        id: `loan_defaulted_${lc.id}`,
        severity: 'danger',
        priority: 'critical',
        channel: 'popup',
        toneHint: 'red',
        category: 'finance',
        route: 'bank',
        focusEntityId: 'bank-lending-desk',
        titleAr: `تعثّر مقترض: ${lc.borrowerNameAr} ($${lc.totalDue.toLocaleString('en-US')})!`,
        titleEn: `Borrower Defaulted: ${lc.borrowerNameEn} ($${lc.totalDue.toLocaleString('en-US')})!`,
        detailAr: `تأخّر السداد منذ اليوم ${lc.dueDay} — افتح مكتب الإقراض الآن للتحصيل بالقوة أو التمديد (+20%) أو مصادرة الضمان.`,
        detailEn: `Past due since Day ${lc.dueDay} — open your Loan Shark Desk now to Enforce, Roll Over (+20%), or Seize Collateral.`,
        actionAr: 'انتقل لمكتب الإقراض',
        actionEn: 'Jump to Loan Desk',
        notifyToast: true,
      });
    } else if (lc.status === 'active' && lc.dueDay - state.day <= 1 && lc.dueDay >= state.day) {
      alerts.push({
        id: `loan_due_soon_${lc.id}`,
        severity: 'warn',
        priority: 'low',
        channel: 'wire',
        toneHint: 'yellow',
        category: 'finance',
        route: 'bank',
        focusEntityId: 'bank-lending-desk',
        titleAr: `استحقاق قرض إقراض غدًا: ${lc.borrowerNameAr}`,
        titleEn: `Borrower Repayment Due Soon: ${lc.borrowerNameEn}`,
        detailAr: `مستحق $${lc.totalDue.toLocaleString('en-US')} في اليوم ${lc.dueDay} (خطر تعثّر ${lc.defaultRiskPct}%).`,
        detailEn: `$${lc.totalDue.toLocaleString('en-US')} due on Day ${lc.dueDay} (${lc.defaultRiskPct}% default risk).`,
        actionAr: 'عرض دفتر الإقراض',
        actionEn: 'View Loan Desk',
        notifyToast: false,
      });
    }
  }

  // Formal Bank Lien (RED POPUP!) & Bank Credit Line Due Soon (ORANGE)
  const bankLien = state.bank?.bankLienAmount ?? 0;
  if (bankLien > 0) {
    alerts.push({
      id: 'bank_lien_active',
      severity: 'danger',
      priority: 'high',
      channel: 'popup',
      toneHint: 'red',
      category: 'finance',
      route: 'bank',
      focusEntityId: 'bank-credit-card',
      titleAr: `حجز بنكي نشط ($${bankLien.toLocaleString('en-US')})!`,
      titleEn: `Active Bank Lien ($${bankLien.toLocaleString('en-US')})!`,
      detailAr: 'الحجز يقتطع من حسابك الجاري ويمنع الائتمان الجديد والتحويل للأوفشور حتى تسويته.',
      detailEn: 'Bank Lien garnishes Checking and blocks new Credit & Offshore wires until cleared.',
      actionAr: 'سداد الحجز البنكي',
      actionEn: 'Clear Bank Lien',
      notifyToast: true,
    });
  }

  const dueCreditLoans = (state.bank?.creditLoans || []).filter(
    (cl) => !cl.defaulted && cl.dueDay >= state.day && cl.dueDay - state.day <= 2
  );
  if (dueCreditLoans.length > 0) {
    const soonestCredit = Math.min(...dueCreditLoans.map((c) => c.dueDay - state.day));
    const owedTotal = dueCreditLoans.reduce((s, c) => s + Math.round(Math.max(0, c.remainingBalance)), 0);
    alerts.push({
      id: 'bank_credit_due_soon',
      severity: 'warn',
      priority: 'medium',
      channel: 'wire',
      toneHint: 'orange',
      category: 'finance',
      route: 'bank',
      focusEntityId: 'bank-credit-card',
      titleAr: `استحقاق ائتمان بنكي خلال ${soonestCredit <= 0 ? 'اليوم' : `${soonestCredit}ي`} ($${owedTotal.toLocaleString('en-US')})`,
      titleEn: `Bank Credit Due ${soonestCredit <= 0 ? 'Today' : `in ${soonestCredit}d`} ($${owedTotal.toLocaleString('en-US')})`,
      detailAr: 'سدّده من الحساب الجاري لتفادي الحجز البنكي (+28% شك مالي وبلاغ FBI).',
      detailEn: 'Repay from Checking before maturity to avoid a Bank Lien (+28% Suspicion & FBI report).',
      actionAr: 'سداد الائتمان',
      actionEn: 'Repay Credit',
      notifyToast: false,
    });
  }

  // Maturing Bank CDs & Bonds (within 2 days)
  const maturingCds = (state.bank?.cds || []).filter(
    (cd) => cd.maturityDay >= state.day && cd.maturityDay - state.day <= 2
  );
  if (maturingCds.length > 0) {
    const totalCdVal = maturingCds.reduce((s, c) => s + Math.round(c.principal * (1 + c.rate)), 0);
    const soonest = Math.min(...maturingCds.map((c) => c.maturityDay - state.day));
    alerts.push({
      id: 'cd_maturing_soon',
      severity: 'info',
      category: 'finance',
      route: 'bank',
      titleAr: `استحقاق ${maturingCds.length} وديعة بنكية خلال ${soonest <= 0 ? 'اليوم' : `${soonest} يوم`}`,
      titleEn: `${maturingCds.length} Term CD(s) Maturing ${soonest <= 0 ? 'Today' : `in ${soonest}d`}`,
      detailAr: `سيُضاف ~$${totalCdVal.toLocaleString('en-US')} تلقائيًا إلى حسابك الجاري بالبنك عند الاستحقاق.`,
      detailEn: `~$${totalCdVal.toLocaleString('en-US')} settles automatically into your Checking account on maturity.`,
      actionAr: 'عرض البنك',
      actionEn: 'View Bank',
      channel: 'wire',
      toneHint: 'steel',
      notifyToast: false,
    });
  }

  const maturingBonds = (state.bank?.bonds || []).filter(
    (b) => b.maturityDay >= state.day && b.maturityDay - state.day <= 2
  );
  if (maturingBonds.length > 0) {
    const totalBondVal = maturingBonds.reduce((s, b) => s + b.principal, 0);
    alerts.push({
      id: 'bond_maturing_soon',
      severity: 'info',
      category: 'finance',
      route: 'bank',
      titleAr: `استحقاق أصل سندات ($${totalBondVal.toLocaleString('en-US')}) قريبًا`,
      titleEn: `Bond Principal ($${totalBondVal.toLocaleString('en-US')}) Maturing Soon`,
      detailAr: 'سيعود كامل أصل السند إلى حسابك الجاري خلال يومين.',
      detailEn: 'Full bond principal will return to your Checking account within 2 days.',
      actionAr: 'عرض السندات',
      actionEn: 'View Bonds',
    });
  }

  // ================= 3. PRODUCTION ASSETS, PRECURSORS & CARGO =================
  let totalChemicalPrecursorsNeeded = 0;

  for (const a of assets) {
    const bp = ASSET_BLUEPRINT_MAP[a.typeId];
    const city = CITY_MAP[a.cityId];
    if (!bp) continue;
    const siteLabelAr = `${bp.nameAr} (${city?.nameAr || a.cityId})`;
    const siteLabelEn = `${bp.nameEn} (${city?.nameEn || a.cityId})`;
    const maxSt = getAssetMaxStorage(a);

    if (a.assetHeat >= 58 && a.sealedDaysLeft <= 0 && !a.mothballed) {
      alerts.push({
        id: `asset_hot_${a.id}`,
        severity: 'danger',
        category: 'assets',
        route: 'assets',
        titleAr: `خطر مداهمة موقع: ${siteLabelAr}`,
        titleEn: `Site Raid Danger: ${siteLabelEn}`,
        detailAr: `حرارة الموقع وصلت ${Math.round(a.assetHeat)}/100 (عتبة المداهمة 65) — جمّده أو عزّز الحامية.`,
        detailEn: `Site Heat at ${Math.round(a.assetHeat)}/100 (raid threshold 65) — Mothball or reinforce garrison.`,
        actionAr: 'إدارة المصنع',
        actionEn: 'Manage Site',
        notifyToast: true,
      });
    }

    if (isAssetStorageStandby(a)) {
      alerts.push({
        id: `asset_full_${a.id}`,
        severity: 'warn',
        category: 'assets',
        route: 'assets',
        titleAr: `مخزن المصنع ممتلئ: ${siteLabelAr}`,
        titleEn: `Facility Storage Full: ${siteLabelEn}`,
        detailAr: `المخزون ${a.storedQty}/${maxSt} (توقف الإنتاج بوضع استعداد 30% مصاريف) — استلمه أو صدّره بحاوية Bulk.`,
        detailEn: `Storage ${a.storedQty}/${maxSt} (halted in 30% Standby OpEx) — collect output or ship via Bulk Tender.`,
        actionAr: 'استلام الإنتاج',
        actionEn: 'Collect Output',
        channel: 'wire',
        toneHint: 'orange',
        notifyToast: false,
      });
    } else if (
      !a.mothballed &&
      a.sealedDaysLeft <= 0 &&
      maxSt > 0 &&
      a.storedQty / maxSt >= 0.85
    ) {
      const fillPct = Math.round((a.storedQty / maxSt) * 100);
      alerts.push({
        id: `asset_nearly_full_${a.id}`,
        severity: 'info',
        category: 'assets',
        route: 'assets',
        titleAr: `مصنع يوشك على الامتلاء (${fillPct}%): ${siteLabelAr}`,
        titleEn: `Facility Almost Full (${fillPct}%): ${siteLabelEn}`,
        detailAr: `المخزون وصل ${a.storedQty}/${maxSt} — فرّغه قريبًا قبل توقف خط الإنتاج.`,
        detailEn: `Storage at ${a.storedQty}/${maxSt} — collect soon before production pauses.`,
        actionAr: 'عرض المصانع',
        actionEn: 'Open Assets',
      });
    }

    if (a.sealedDaysLeft === 1) {
      alerts.push({
        id: `asset_unseal_soon_${a.id}`,
        severity: 'info',
        category: 'assets',
        route: 'assets',
        titleAr: `فك تشميع المصنع غدًا: ${siteLabelAr}`,
        titleEn: `Facility Unseals Tomorrow: ${siteLabelEn}`,
        detailAr: 'سينتهي التشميع الأمني غدًا ويمكنك استئناف التشغيل فورًا.',
        detailEn: 'Police seal lifts tomorrow and production can resume immediately.',
        actionAr: 'عرض المصانع',
        actionEn: 'View Assets',
      });
    }

    if (
      !a.mothballed &&
      a.sealedDaysLeft <= 0 &&
      !isAssetStorageStandby(a) &&
      getAssetPhysicsKind(a.typeId) === 'chemical'
    ) {
      totalChemicalPrecursorsNeeded += getPrecursorsPerBatch(a.typeId, a.tier);
    }
  }

  if (totalChemicalPrecursorsNeeded > 0 && (state.precursors ?? 0) < totalChemicalPrecursorsNeeded) {
    alerts.push({
      id: 'precursors_low',
      severity: 'warn',
      priority: 'low',
      category: 'assets',
      route: 'market',
      subView: 'street',
      focusEntityId: 'market-precursors',
      titleAr: `نقص السلائف الكيميائية (${state.precursors ?? 0}/${totalChemicalPrecursorsNeeded})`,
      titleEn: `Low Chemical Precursors (${state.precursors ?? 0}/${totalChemicalPrecursorsNeeded})`,
      detailAr: 'اشترِ براميل سلائف من الموانئ لتجنّب عقوبة +35% تكلفة و+6 حرارة موقع.',
      detailEn: 'Buy Precursor drums at port hubs to avoid +35% batch penalty & +6 Site Heat.',
      actionAr: 'توريد سلائف',
      actionEn: 'Buy Precursors',
      channel: 'wire',
      toneHint: 'yellow',
      notifyToast: false,
    });
  }

  const cargoCap = getCargoCapacity(state);
  const cargoUsed = getCargoUsed(state.inventory);
  if (cargoCap > 0 && cargoUsed / cargoCap >= 0.92) {
    alerts.push({
      id: 'cargo_near_full',
      severity: 'info',
      category: 'assets',
      route: 'cargo',
      titleAr: `شنطة الشحن ممتلئة تقريبًا (${cargoUsed}/${cargoCap}w)`,
      titleEn: `Pocket Cargo Nearly Full (${cargoUsed}/${cargoCap}w)`,
      detailAr: 'أفرغ جزءًا في المخزن السري أو بع الشحنة أو رقِّ أسطول الشحن لتوسيع السعة.',
      detailEn: 'Unload into a Stash House, sell cargo, or upgrade Cargo Fleet for more room.',
      actionAr: 'بيان الشحنة',
      actionEn: 'Cargo Manifest',
    });
  }

  // ================= 4. GANG, LOYALTY & ARSENAL READINESS =================
  if (
    normGang.loyalty < 35 &&
    (assets.some((a) => a.storedQty > 0) || normGang.enforcers > 0)
  ) {
    alerts.push({
      id: 'loyalty_low',
      severity: 'danger',
      category: 'gang',
      route: 'gang',
      titleAr: `ولاء العصابة منخفض (${Math.round(normGang.loyalty)}%)`,
      titleEn: `Low Gang Loyalty (${Math.round(normGang.loyalty)}%)`,
      detailAr: 'خطر تمرد وسرقة 30% من مخزون المصانع — وزّع مكافآت ولاء أو شغّل مزرعة قنب.',
      detailEn: 'Risk of crew mutiny stealing 30% of site stock — pay loyalty bonus or run a Cannabis Estate.',
      actionAr: 'رفع الولاء',
      actionEn: 'Boost Loyalty',
      notifyToast: true,
    });
  }

  let jammedCount = 0;
  let unloadedCount = 0;
  for (const w of WEAPON_CATALOG) {
    const st = normGang.arsenal?.[w.id];
    if (!st || st.qty <= 0) continue;
    if ((st.condition ?? 100) <= 10) {
      jammedCount += st.qty;
    } else if (st.ammo < w.ammoPerFight) {
      unloadedCount += st.qty;
    }
  }
  if (jammedCount > 0) {
    alerts.push({
      id: 'weapons_jammed',
      severity: 'danger',
      category: 'gang',
      route: 'gang',
      subView: 'arsenal',
      titleAr: `أسلحة معطّلة خارج الخدمة (${jammedCount} قطعة)`,
      titleEn: `Jammed Weapons Out of Action (${jammedCount} guns)`,
      detailAr: 'الأسلحة بحالة ≤10% لا تدخل القوة النارية أو الغارات — أجرِ صيانة للترسانة فورًا!',
      detailEn: 'Weapons at ≤10% condition contribute 0 Firepower in raids & wars — maintain your Armory!',
      actionAr: 'صيانة الترسانة',
      actionEn: 'Maintain Armory',
      notifyToast: true,
    });
  }
  if (unloadedCount > 0) {
    alerts.push({
      id: 'weapons_unloaded',
      severity: 'warn',
      category: 'gang',
      route: 'gang',
      subView: 'arsenal',
      titleAr: `أسلحة بدون ذخيرة جاهزة (${unloadedCount} قطعة)`,
      titleEn: `Unloaded Weapons Missing Ammo (${unloadedCount} guns)`,
      detailAr: 'الأسلحة الفارغة لا تُحتسب في الاشتباكات المسلحة — قم بتعبئة الذخيرة من قسم العصابة.',
      detailEn: 'Unloaded weapons are excluded from firefight deployment — restock ammo in Gang tab.',
      actionAr: 'تعبئة الذخيرة',
      actionEn: 'Restock Ammo',
      channel: 'wire',
      toneHint: 'yellow',
      notifyToast: false,
    });
  }

  // ================= 5. MAFIA COUNCIL, WARFARE & MARKET WINDOWS =================
  if (state.council?.electionPending) {
    alerts.push({
      id: 'election_pending',
      severity: 'info',
      priority: 'medium',
      category: 'mafia',
      route: 'council',
      subView: 'council',
      focusEntityId: 'council-header',
      titleAr: 'انتخابات العرّاب مفتوحة الآن',
      titleEn: 'Godfather Election Open Now',
      detailAr: 'أدلِ بصوتك في مجلس المافيا لحسم قيادة النقابة.',
      detailEn: 'Cast your ballot in the Mafia Council to decide the next Godfather.',
      actionAr: 'التصويت الآن',
      actionEn: 'Vote Now',
      channel: 'wire',
      toneHint: 'steel',
      notifyToast: false,
    });
  } else if (
    state.council &&
    (state.rivals?.length ?? 0) > 0 &&
    state.council.nextElectionDay - state.day === 1
  ) {
    alerts.push({
      id: 'election_tomorrow',
      severity: 'warn',
      priority: 'low',
      channel: 'wire',
      toneHint: 'yellow',
      category: 'mafia',
      route: 'council',
      subView: 'council',
      focusEntityId: 'council-header',
      titleAr: 'انتخابات مجلس العرّاب غدًا!',
      titleEn: 'Godfather Council Election Tomorrow!',
      detailAr: 'آخر فرصة لشراء أصوات الدونات (Lobby) قبل فتح صناديق الاقتراع غدًا.',
      detailEn: 'Final chance to lobby Commission Dons before polls open tomorrow.',
      actionAr: 'حشد الأصوات',
      actionEn: 'Open Council',
    });
  }

  if (state.council?.godfatherId === actorId && !state.council.electionPending) {
    const leg = getCouncilLegitimacy(state.council);
    if (leg <= 35) {
      alerts.push({
        id: 'council_coup_risk',
        severity: 'danger',
        priority: 'critical',
        channel: 'popup',
        toneHint: 'red',
        category: 'mafia',
        route: 'council',
        subView: 'council',
        focusEntityId: 'council-header',
        titleAr: `تحذير انقلاب في المجلس! (شرعية ${leg}%)`,
        titleEn: `Council Coup Warning! (${leg}% Legitimacy)`,
        detailAr: 'انخفاض الشرعية إلى 20% مع عداء 4 دونات يعزلك فورًا بانتخابات طارئة — أصدر مراسيم بنّاءة أو حسّن العلاقات.',
        detailEn: 'Dropping to 20% Legitimacy with 4 hostile Dons triggers a snap Coup — issue constructive decrees or mend relations.',
        actionAr: 'إنقاذ الشرعية',
        actionEn: 'Stabilize Council',
        notifyToast: true,
      });
    }
  }

  const ult = state.warfare?.pendingUltimatum;
  if (ult) {
    alerts.push({
      id: `ultimatum_${ult.id}`,
      severity: 'danger',
      priority: 'critical',
      channel: 'popup',
      toneHint: 'red',
      category: 'mafia',
      route: 'council',
      subView: 'families',
      focusEntityId: 'council-ultimatum',
      titleAr: `إنذار حرب من ${ult.fromNameAr}!`,
      titleEn: `War Ultimatum from ${ult.fromNameEn}!`,
      detailAr: `يطالب بـ $${ult.demandCash.toLocaleString('en-US')} قبل اليوم ${ult.deadlineDay} — ادفع أو تحدّاه في قسم المافيا.`,
      detailEn: `Demands $${ult.demandCash.toLocaleString('en-US')} by Day ${ult.deadlineDay} — Pay or Defy in the Mafia Hub.`,
      actionAr: 'الرد على الإنذار',
      actionEn: 'Respond Now',
      notifyToast: true,
    });
  }

  const activePlayerWars = (state.warfare?.activeWars || []).filter(
    (w) => w.expiresDay >= state.day && (w.actorA === actorId || w.actorB === actorId)
  );
  if (activePlayerWars.length > 0) {
    alerts.push({
      id: 'active_blood_feud',
      severity: 'danger',
      priority: 'high',
      channel: 'popup',
      toneHint: 'red',
      category: 'mafia',
      route: 'council',
      subView: 'families',
      focusEntityId: 'council-families',
      titleAr: `حرب كارتيلات نشطة (${activePlayerWars.length})`,
      titleEn: `Active Blood Feud (${activePlayerWars.length})`,
      detailAr: 'عائلات معادية تستهدف منشآتك — عزّز حامياتك أو فاوض على هدنة في قسم المافيا.',
      detailEn: 'Hostile Dons may strike vulnerable sites — reinforce garrisons or negotiate a Truce.',
      actionAr: 'غرفة الحرب',
      actionEn: 'War Room',
      notifyToast: true,
    });
  }

  const pet = state.syndicateWorld?.pendingPetition;
  if (pet) {
    alerts.push({
      id: `petition_${pet.id}`,
      severity: 'warn',
      priority: 'medium',
      category: 'mafia',
      route: 'council',
      subView: 'rising',
      focusEntityId: 'council-petition',
      titleAr: `تصويت انضمام للمجلس: ${pet.crewNameAr}`,
      titleEn: `Commission Admission Vote: ${pet.crewNameEn}`,
      detailAr: `مطلوب أغلبية صارمة (${pet.requiredVotes}/${pet.totalVoters}) — اضغط للانتقال مباشرةً لأزرار الموافقة أو الرفض.`,
      detailEn: `Strict majority (${pet.requiredVotes}/${pet.totalVoters}) required — click to jump straight to Approve / Reject.`,
      actionAr: 'انتقل للتصويت الآن',
      actionEn: 'Jump to Vote',
      channel: 'wire',
      toneHint: 'orange',
      notifyToast: false,
    });
  }

  const donVassals = Object.values(state.syndicateWorld?.dons || {})
    .filter((a) => a.sponsorId === actorId)
    .map((v) => ({ v, subView: 'families' as const }));
  const risingVassals = Object.values(state.syndicateWorld?.risingCrews || {})
    .filter((a) => a.sponsorId === actorId)
    .map((v) => ({ v, subView: 'rising' as const }));
  for (const { v, subView: vassalSubView } of [...donVassals, ...risingVassals]) {
    if (
      (v.ambition ?? 0) >= SPONSORSHIP_CONFIG.betrayalWarningAmbition &&
      (v.sponsorLoyalty ?? 100) <= SPONSORSHIP_CONFIG.betrayalWarningLoyalty
    ) {
      alerts.push({
        id: `vassal_rebel_${v.id}`,
        severity: 'danger',
        priority: 'critical',
        category: 'mafia',
        route: 'council',
        subView: vassalSubView,
        focusEntityId: v.id,
        titleAr: `تحذير انقلاب وشيك: ${v.nameAr}`,
        titleEn: `Imminent Vassal Betrayal: ${v.nameEn}`,
        detailAr: `الطموح (${v.ambition}%) مرتفع والولاء (${v.sponsorLoyalty}%) منخفض — خفّض الإتاوة فورًا لتفادي الانشقاق!`,
        detailEn: `Ambition (${v.ambition}%) is surging while Loyalty (${v.sponsorLoyalty}%) is failing — lower tribute to prevent betrayal!`,
        actionAr: 'تعديل الإتاوة',
        actionEn: 'Adjust Tribute',
        notifyToast: true,
      });
    }
  }

  // Cartel Bulk 2.0: Expiring player Sell/Buy Orders (<= 1 day left -> ORANGE!)
  const expiringBulk = (state.bulkMarket?.globalListings || []).filter(
    (gl) =>
      gl.isHuman &&
      (gl.sellerId === actorId || (actorId === 'player' && gl.sellerId === 'player')) &&
      gl.qty > 0 &&
      gl.expiresDay - state.day <= 1
  );
  for (const gl of expiringBulk) {
    const isBuy = gl.side === 'buy';
    const originNameAr = CITY_MAP[gl.originCityId]?.nameAr || gl.originCityId;
    const originNameEn = CITY_MAP[gl.originCityId]?.nameEn || gl.originCityId;
    alerts.push({
      id: `bulk_order_expiring_${gl.id}`,
      severity: 'warn',
      priority: 'medium',
      category: 'market',
      route: 'market',
      subView: 'bulk',
      focusEntityId: `bulk-order-${gl.id}`,
      titleAr: isBuy
        ? `عرض شراء كارتيل ينتهي غدًا (${gl.qty}×)`
        : `عرض بيع كارتيل ينتهي غدًا (${gl.qty}× — ${originNameAr})`,
      titleEn: isBuy
        ? `Cartel Buy Order Expiring Tomorrow (${gl.qty}u)`
        : `Cartel Sell Order Expiring Tomorrow (${gl.qty}u — ${originNameEn})`,
      detailAr: isBuy
        ? 'إذا لم يُنفّذ يُعاد 100% من الضمان المحجوز لرصيدك.'
        : `إذا لم يُبع تعود البضاعة تلقائيًا لمخزن ${originNameAr} (أو عدّل السعر/ألغِ الآن).`,
      detailEn: isBuy
        ? 'Unfilled Buy Orders refund 100% of locked Escrow automatically.'
        : `Unsold cargo returns to ${originNameEn} Stash automatically (or cancel/reprice now).`,
      actionAr: 'انتقل للصفقة',
      actionEn: 'Jump to Order',
      channel: 'wire',
      toneHint: 'orange',
      notifyToast: false,
    });
  }

  // Stash Heat Breaker Paused Notice (checks BOTH local city & remote stashes with active drip!)
  const pausedStashCities = Object.entries(state.stashHouses || {})
    .filter(
      ([, sh]) =>
        sh &&
        sh.maxHeatPause !== undefined &&
        sh.maxHeatPause > 0 &&
        state.heat >= sh.maxHeatPause &&
        Object.values(sh.items || {}).some((it) => it && it.qty > 0 && it.dripEnabled)
    )
    .map(([cid, sh]) => ({
      cid,
      cap: sh.maxHeatPause!,
      nameAr: CITY_MAP[cid]?.nameAr || cid,
      nameEn: CITY_MAP[cid]?.nameEn || cid,
    }));
  if (pausedStashCities.length > 0) {
    const firstPaused = pausedStashCities[0];
    alerts.push({
      id: 'stash_heat_paused',
      severity: 'warn',
      priority: 'medium',
      category: 'market',
      route: 'market',
      subView: 'stash',
      focusEntityId: 'market-stash-panel',
      titleAr:
        pausedStashCities.length === 1
          ? `توقف التقطير الذكي في ${firstPaused.nameAr} (قاطع الحرارة ${firstPaused.cap}%)`
          : `توقف التقطير الذكي في ${pausedStashCities.length} مخازن (قاطع الحرارة)`,
      titleEn:
        pausedStashCities.length === 1
          ? `Stash Auto-Drip Paused in ${firstPaused.nameEn} (Heat Stop ${firstPaused.cap}%)`
          : `Stash Auto-Drip Paused in ${pausedStashCities.length} Cities (Heat Stop)`,
      detailAr: 'مبيعات المخزن مجمّدة لحماية حرارتك — هدّئ الحرارة أو عدّل قاطع الحرارة في تبويب المخزن.',
      detailEn: 'Stash auto-sales are paused by your Heat Stop ceiling — cool Heat or adjust the breaker.',
      actionAr: 'فتح المخزن',
      actionEn: 'Open Stash',
      channel: 'wire',
      toneHint: 'orange',
      notifyToast: false,
    });
  }

  // Expiring legacy wholesale listings (if any remain in older saves)
  const expiringLots = (state.wholesaleListings || []).filter(
    (l) =>
      l.isHuman &&
      (l.sellerId === actorId || (actorId === 'player' && l.sellerId === 'self')) &&
      l.qty > 0 &&
      l.expiresDay - state.day <= 1
  );
  if (expiringLots.length > 0) {
    alerts.push({
      id: 'wholesale_expiring',
      severity: 'warn',
      priority: 'low',
      category: 'market',
      route: 'market',
      subView: 'bulk',
      focusEntityId: 'market-bulk-board',
      titleAr: `${expiringLots.length} عرض جملة ينتهي قريبًا`,
      titleEn: `${expiringLots.length} Wholesale Lot(s) Expiring Soon`,
      detailAr: 'العروض المنتهية تُعاد للمخزن أو تُصفّى بنسبة 65% فقط — راجع عروضك في البورصة.',
      detailEn: 'Expired listings return to Stash or liquidate at 65% — review your Exchange Board.',
      actionAr: 'فتح البورصة',
      actionEn: 'Open Exchange',
      channel: 'wire',
      toneHint: 'yellow',
      notifyToast: false,
    });
  }

  // Recent High-Impact Ledger Events (within last 2 days — prevents missing settlements during +7d skips!)
  const recentLedgerEntries = (state.ledger?.entries || [])
    .filter((e) => state.day - e.day <= 2 && state.day - e.day >= 0)
    .slice(0, 30);
  let recentBridgeCount = 0;
  for (const e of recentLedgerEntries) {
    if (recentBridgeCount >= 3) break;
    if (e.kind === 'bulk_order_returned' || e.kind === 'bulk_cancel_salvage') {
      recentBridgeCount++;
      const isSalvage = e.kind === 'bulk_cancel_salvage';
      alerts.push({
        id: `recent_${e.id}`,
        severity: isSalvage ? 'danger' : 'warn',
        priority: isSalvage ? 'high' : 'medium',
        channel: isSalvage ? 'popup' : 'wire',
        toneHint: isSalvage ? 'red' : 'orange',
        category: 'market',
        route: 'market',
        subView: 'stash',
        focusEntityId: 'market-stash-panel',
        titleAr: e.titleAr,
        titleEn: e.titleEn,
        detailAr: `اليوم ${e.day} • ${e.detailAr}`,
        detailEn: `Day ${e.day} • ${e.detailEn}`,
        actionAr: 'مراجعة المخزن',
        actionEn: 'Inspect Stash',
        notifyToast: isSalvage,
      });
    } else if (e.kind === 'bulk_contract_sell') {
      recentBridgeCount++;
      const ambushed = e.severity === 'warn';
      alerts.push({
        id: `recent_${e.id}`,
        severity: ambushed ? 'warn' : 'info',
        priority: ambushed ? 'medium' : 'low',
        channel: ambushed ? 'popup' : 'wire',
        toneHint: ambushed ? 'orange' : 'emerald',
        category: 'market',
        route: 'ledger',
        titleAr: e.titleAr,
        titleEn: e.titleEn,
        detailAr: `اليوم ${e.day} • ${e.detailAr}`,
        detailEn: `Day ${e.day} • ${e.detailEn}`,
        actionAr: 'عرض في السجل',
        actionEn: 'View Ledger',
        notifyToast: ambushed,
      });
    } else if (e.kind === 'law_mole_intercept') {
      recentBridgeCount++;
      alerts.push({
        id: `recent_${e.id}`,
        severity: 'warn',
        priority: 'medium',
        channel: 'wire',
        toneHint: 'yellow',
        category: 'security',
        route: 'law',
        subView: 'agencies',
        focusEntityId: 'law-moles',
        titleAr: e.titleAr,
        titleEn: e.titleEn,
        detailAr: `اليوم ${e.day} • ${e.detailAr}`,
        detailEn: `Day ${e.day} • ${e.detailEn}`,
        actionAr: 'لوحة الجواسيس',
        actionEn: 'Mole Command',
        notifyToast: false,
      });
    }
  }

  // Public News: Active local city world event (both market booms & police/customs crackdowns on the Syndicate Wire!)
  const localEv = getActiveCityEvent(state.mapEvents, state.cityId);
  if (localEv && localEv.expiresDay > state.day) {
    const isPositive =
      localEv.kind === 'festival_boom' ||
      localEv.kind === 'port_surplus' ||
      localEv.kind === 'shadow_amnesty';
    alerts.push({
      id: `city_event_${localEv.id}`,
      severity: isPositive ? 'info' : 'warn',
      priority: isPositive ? 'low' : 'medium',
      channel: 'wire',
      toneHint: isPositive ? 'emerald' : 'yellow',
      category: 'market',
      route: localEv.kind === 'shadow_amnesty' ? 'bank' : 'market',
      subView: localEv.kind === 'shadow_amnesty' ? undefined : 'street',
      focusEntityId: localEv.kind === 'shadow_amnesty' ? 'bank-front-launder' : 'market-street-board',
      titleAr: `${isPositive ? 'خبر عاجل' : 'تحذير محلي'}: ${localEv.titleAr}`,
      titleEn: `${isPositive ? 'Breaking Wire' : 'City Alert'}: ${localEv.titleEn}`,
      detailAr: `${localEv.effectAr} (متبقي ${localEv.expiresDay - state.day} يوم).`,
      detailEn: `${localEv.effectEn} (${localEv.expiresDay - state.day}d remaining).`,
      actionAr: localEv.kind === 'shadow_amnesty' ? 'فتح البنك' : 'فتح السوق',
      actionEn: localEv.kind === 'shadow_amnesty' ? 'Open Bank' : 'Open Market',
      notifyToast: false,
    });
  }

  // Victory Goal >= 85% milestone
  const goalStatus = evaluateVictoryGoalStatus(state, actorId);
  if (goalStatus.active && !goalStatus.won && goalStatus.progressPct >= 85) {
    alerts.push({
      id: 'victory_goal_close',
      severity: 'info',
      category: 'market',
      route: 'victory_modal',
      titleAr: `اقتربت من هدف الفوز (${goalStatus.progressPct}%)!`,
      titleEn: `Victory Goal Almost Complete (${goalStatus.progressPct}%)!`,
      detailAr: `${goalStatus.labelAr} — ${goalStatus.detailAr}`,
      detailEn: `${goalStatus.labelEn} — ${goalStatus.detailEn}`,
      actionAr: 'عرض التقدم',
      actionEn: 'Inspect Progress',
      channel: 'wire',
      toneHint: 'emerald',
      notifyToast: false,
    });
  }

  // Normalize default priority, delivery channel & semantic tone for every alert
  const normalized = alerts.map((al) => {
    const priority: AlertPriority =
      al.priority ??
      (al.severity === 'danger'
        ? 'high'
        : al.severity === 'warn'
        ? 'medium'
        : 'low');
    const toneHint =
      al.toneHint ??
      (priority === 'critical' || priority === 'high'
        ? 'red'
        : priority === 'medium'
        ? 'orange'
        : al.severity === 'warn'
        ? 'yellow'
        : 'steel');
    const isRedTier = priority === 'critical' || priority === 'high' || toneHint === 'red';
    const channel: AlertDeliveryChannel = isRedTier
      ? 'popup'
      : al.channel ?? (al.notifyToast ? 'popup' : 'wire');
    return {
      ...al,
      priority,
      channel,
      toneHint,
      notifyToast: channel === 'popup',
    };
  });

  normalized.sort(
    (a, b) => ALERT_PRIORITY_RANK[a.priority] - ALERT_PRIORITY_RANK[b.priority]
  );
  return normalized;
}

/**
 * Pure diff helper: returns newly appeared popup-channel alerts sorted by priority (P0 -> P1 -> P2).
 * Optional anti-spam cooldown suppresses repeated flicker popups of the exact same non-critical alert within 2 game days.
 */
export function diffNewToastAlerts(
  prevIds: Set<string>,
  currentAlerts: OperationalAlert[],
  opts?: { currentDay?: number; lastShownDayById?: Record<string, number>; cooldownDays?: number }
): OperationalAlert[] {
  const curDay = opts?.currentDay;
  const lastMap = opts?.lastShownDayById;
  const cdDays = opts?.cooldownDays ?? 2;

  return currentAlerts
    .filter((al) => {
      if (!al.notifyToast || al.channel === 'wire') return false;
      if (prevIds.has(al.id)) return false;
      if (
        curDay !== undefined &&
        lastMap &&
        al.priority !== 'critical' &&
        lastMap[al.id] !== undefined &&
        curDay - lastMap[al.id] < cdDays
      ) {
        return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        ALERT_PRIORITY_RANK[a.priority ?? 'medium'] -
        ALERT_PRIORITY_RANK[b.priority ?? 'medium']
    );
}
