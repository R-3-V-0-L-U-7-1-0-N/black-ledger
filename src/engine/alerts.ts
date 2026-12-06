import { ASSET_BLUEPRINT_MAP } from '../data/assets';
import { SPONSORSHIP_CONFIG } from '../data/syndicates';
import { getCouncilLegitimacy } from './councilDecrees';
import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { getAssetMaxStorage, isAssetStorageStandby } from './assets';
import { getAssetPhysicsKind, getPrecursorsPerBatch } from './economy';
import { GameState } from './types';

export type AlertSeverity = 'danger' | 'warn' | 'info';

export type AlertTargetRoute =
  | 'assets'
  | 'bank'
  | 'heat_modal'
  | 'gang'
  | 'council'
  | 'market';

export interface OperationalAlert {
  id: string;
  severity: AlertSeverity;
  route: AlertTargetRoute;
  titleAr: string;
  titleEn: string;
  detailAr: string;
  detailEn: string;
}

/**
 * Computes live, free operational alerts for critical empire states:
 * - Election pending
 * - FBI / Police Raid Heat thresholds
 * - Severe / High Audit Suspicion (65%+ / 85%+)
 * - Full-storage Standby facilities & Site Raid danger (Asset Heat >= 58)
 * - Low Precursors for active chemical labs
 * - Low Gang Loyalty (< 35%) mutiny risk
 */
export function computeOperationalAlerts(
  state: GameState,
  actorId: string = 'player'
): OperationalAlert[] {
  if (state.gameOver) return [];
  const alerts: OperationalAlert[] = [];
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];

  if (state.council?.electionPending) {
    alerts.push({
      id: 'election_pending',
      severity: 'info',
      route: 'council',
      titleAr: 'انتخابات العرّاب مفتوحة الآن',
      titleEn: 'Godfather Election Open',
      detailAr: 'أدلِ بصوتك في مجلس المافيا لحسم قيادة النقابة.',
      detailEn: 'Cast your ballot in the Mafia Council to decide the next Godfather.',
    });
  }

  if (state.council?.godfatherId === actorId && !state.council.electionPending) {
    const leg = getCouncilLegitimacy(state.council);
    if (leg <= 35) {
      alerts.push({
        id: 'council_coup_risk',
        severity: 'danger',
        route: 'council',
        titleAr: `تحذير انقلاب في المجلس! (شرعية ${leg}%)`,
        titleEn: `Council Coup Warning! (${leg}% Legitimacy)`,
        detailAr: 'انخفاض الشرعية إلى 20% مع عداء 4 دونات يعزلك فورًا بانتخابات طارئة — أصدر مراسيم بنّاءة أو حسّن العلاقات.',
        detailEn: 'Dropping to 20% Legitimacy with 4 hostile Dons triggers a snap Coup — issue constructive decrees or mend relations.',
      });
    }
  }

  const ult = state.warfare?.pendingUltimatum;
  if (ult) {
    alerts.push({
      id: `ultimatum_${ult.id}`,
      severity: 'danger',
      route: 'council',
      titleAr: `إنذار حرب من ${ult.fromNameAr}!`,
      titleEn: `War Ultimatum from ${ult.fromNameEn}!`,
      detailAr: `يطالب بـ $${ult.demandCash.toLocaleString()} قبل اليوم ${ult.deadlineDay} — ادفع أو تحدّاه في قسم المافيا.`,
      detailEn: `Demands $${ult.demandCash.toLocaleString()} by Day ${ult.deadlineDay} — Pay or Defy in the Mafia Hub.`,
    });
  }

  const activePlayerWars = (state.warfare?.activeWars || []).filter(
    (w) => w.expiresDay >= state.day && (w.actorA === actorId || w.actorB === actorId)
  );
  if (activePlayerWars.length > 0) {
    alerts.push({
      id: 'active_blood_feud',
      severity: 'danger',
      route: 'council',
      titleAr: `حرب كارتيلات نشطة (${activePlayerWars.length})`,
      titleEn: `Active Blood Feud (${activePlayerWars.length})`,
      detailAr: 'عائلات معادية تستهدف منشآتك — عزّز حامياتك أو فاوض على هدنة في قسم المافيا.',
      detailEn: 'Hostile Dons may strike vulnerable sites — reinforce garrisons or negotiate a Truce.',
    });
  }

  const pet = state.syndicateWorld?.pendingPetition;
  if (pet) {
    alerts.push({
      id: `petition_${pet.id}`,
      severity: 'info',
      route: 'council',
      titleAr: `تصويت انضمام للمجلس: ${pet.crewNameAr}`,
      titleEn: `Commission Admission Vote: ${pet.crewNameEn}`,
      detailAr: `مطلوب أغلبية صارمة (${pet.requiredVotes}/${pet.totalVoters}) — صوّت بالموافقة أو الرفض في قسم المافيا.`,
      detailEn: `Strict majority (${pet.requiredVotes}/${pet.totalVoters}) required — cast Approve or Reject in the Mafia Hub.`,
    });
  }

  const allVassals = [
    ...Object.values(state.syndicateWorld?.dons || {}),
    ...Object.values(state.syndicateWorld?.risingCrews || {}),
  ].filter((a) => a.sponsorId === actorId);
  for (const v of allVassals) {
    if (
      (v.ambition ?? 0) >= SPONSORSHIP_CONFIG.betrayalWarningAmbition &&
      (v.sponsorLoyalty ?? 100) <= SPONSORSHIP_CONFIG.betrayalWarningLoyalty
    ) {
      alerts.push({
        id: `vassal_rebel_${v.id}`,
        severity: 'danger',
        route: 'council',
        titleAr: `تحذير انقلاب وشيك: ${v.nameAr}`,
        titleEn: `Imminent Vassal Betrayal: ${v.nameEn}`,
        detailAr: `الطموح (${v.ambition}%) مرتفع والولاء (${v.sponsorLoyalty}%) منخفض — خفّض الإتاوة فورًا لتفادي الانشقاق!`,
        detailEn: `Ambition (${v.ambition}%) is surging while Loyalty (${v.sponsorLoyalty}%) is failing — lower tribute to prevent betrayal!`,
      });
    }
  }

  if (state.heat >= 76) {
    alerts.push({
      id: 'heat_fbi',
      severity: 'danger',
      route: 'heat_modal',
      titleAr: `مطاردة FBI نشطة (${Math.round(state.heat)}% Heat)`,
      titleEn: `FBI Manhunt Zone (${Math.round(state.heat)}% Heat)`,
      detailAr: 'خطر مداهمة فيدرالية مرتفع — استخدم غرفة التمويه أو برّد الحرارة فورًا.',
      detailEn: 'High federal raid risk — open Counter-Surveillance or cool down immediately.',
    });
  } else if (state.heat >= diff.raidHeatThreshold) {
    alerts.push({
      id: 'heat_police',
      severity: 'warn',
      route: 'heat_modal',
      titleAr: `منطقة مداهمات الشرطة (${Math.round(state.heat)}% / عتبة ${diff.raidHeatThreshold}%)`,
      titleEn: `Police Raid Zone (${Math.round(state.heat)}% / ≥${diff.raidHeatThreshold}%)`,
      detailAr: 'الشرطة تراقب تحركاتك الليلية؛ تجنّب إغراق السوق.',
      detailEn: 'Local police raid checks are active tonight; avoid loud bulk dumps.',
    });
  }

  const auditMin = diff.auditThreshold;
  const severeAudit = Math.min(95, auditMin + 20);
  if (state.suspicion >= severeAudit) {
    alerts.push({
      id: 'suspicion_severe',
      severity: 'danger',
      route: 'bank',
      titleAr: `تفتيش فيدرالي وشيك (${Math.round(state.suspicion)}% شك — عتبة ${severeAudit}%)`,
      titleEn: `Severe Tax Audit Risk (${Math.round(state.suspicion)}% / ≥${severeAudit}%)`,
      detailAr: 'احتمال 45% يوميًا لمصادرة جزء من الكاش النظيف والحساب الجاري (+100 WP).',
      detailEn: '45% daily audit risk seizing Clean Cash & Domestic Checking (+100 WP).',
    });
  } else if (state.suspicion >= auditMin) {
    alerts.push({
      id: 'suspicion_warn',
      severity: 'warn',
      route: 'bank',
      titleAr: `خطر تفتيش ضريبي (${Math.round(state.suspicion)}% شك — عتبة ${auditMin}%)`,
      titleEn: `Tax Audit Risk (${Math.round(state.suspicion)}% / ≥${auditMin}%)`,
      detailAr: 'احتمال 25% يوميًا لغرامة من الكاش النظيف والجاري — التزم بالسقف الآمن أو سافر لزيورخ.',
      detailEn: '25% daily audit risk on Clean/Checking — cool down or travel to Zurich (2× cool).',
    });
  }

  const assets = state.assets || [];
  let totalChemicalPrecursorsNeeded = 0;

  for (const a of assets) {
    const bp = ASSET_BLUEPRINT_MAP[a.typeId];
    const city = CITY_MAP[a.cityId];
    if (!bp) continue;
    const siteLabelAr = `${bp.nameAr} (${city?.nameAr || a.cityId})`;
    const siteLabelEn = `${bp.nameEn} (${city?.nameEn || a.cityId})`;

    if (a.assetHeat >= 58 && a.sealedDaysLeft <= 0 && !a.mothballed) {
      alerts.push({
        id: `asset_hot_${a.id}`,
        severity: 'danger',
        route: 'assets',
        titleAr: `خطر مداهمة موقع: ${siteLabelAr}`,
        titleEn: `Site Raid Danger: ${siteLabelEn}`,
        detailAr: `حرارة الموقع وصلت ${Math.round(a.assetHeat)}/100 (عتبة المداهمة 65) — جمّده أو عزّز الحامية.`,
        detailEn: `Site Heat at ${Math.round(a.assetHeat)}/100 (raid threshold 65) — Mothball or reinforce garrison.`,
      });
    }

    if (isAssetStorageStandby(a)) {
      const maxSt = getAssetMaxStorage(a);
      alerts.push({
        id: `asset_full_${a.id}`,
        severity: 'warn',
        route: 'assets',
        titleAr: `مخزن المصنع ممتلئ: ${siteLabelAr}`,
        titleEn: `Facility Storage Full: ${siteLabelEn}`,
        detailAr: `المخزون ${a.storedQty}/${maxSt} (وضع استعداد 30% مصاريف) — استلمه أو صدّره بحاوية Bulk.`,
        detailEn: `Storage ${a.storedQty}/${maxSt} (30% Standby OpEx) — collect output or ship via Bulk Tender.`,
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
      route: 'assets',
      titleAr: `نقص السلائف الكيميائية (${state.precursors ?? 0}/${totalChemicalPrecursorsNeeded})`,
      titleEn: `Low Chemical Precursors (${state.precursors ?? 0}/${totalChemicalPrecursorsNeeded})`,
      detailAr: 'اشترِ براميل سلائف من الموانئ لتجنّب عقوبة +35% تكلفة و+6 حرارة موقع.',
      detailEn: 'Buy Precursor drums at port hubs to avoid +35% batch penalty & +6 Site Heat.',
    });
  }

  if (
    state.gang.loyalty < 35 &&
    (assets.some((a) => a.storedQty > 0) || state.gang.enforcers > 0)
  ) {
    alerts.push({
      id: 'loyalty_low',
      severity: 'danger',
      route: 'gang',
      titleAr: `ولاء العصابة منخفض (${Math.round(state.gang.loyalty)}%)`,
      titleEn: `Low Gang Loyalty (${Math.round(state.gang.loyalty)}%)`,
      detailAr: 'خطر تمرد وسرقة 30% من مخزون المصانع — ارفع الولاء أو شغّل مزرعة قنب.',
      detailEn: 'Risk of crew mutiny stealing 30% of site stock — boost loyalty or run a Cannabis Estate.',
    });
  }

  const order: Record<AlertSeverity, number> = { danger: 0, warn: 1, info: 2 };
  alerts.sort((a, b) => order[a.severity] - order[b.severity]);
  return alerts;
}
