import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { getModeConfig } from '../data/modes';
import {
  COUNCIL_V2_CONFIG,
  clampLegitimacy,
  getActiveCouncilDecrees,
  getCouncilLegitimacy,
} from './councilDecrees';
import { COUNCIL_CONSTANTS, appendCouncilLog, spendCouncilCash } from './councilRivals';
import { adjustCityThirst } from './economy';
import { getPlayerHeatFloor } from './heatOps';
import { recordLedger } from './ledger';
import { clamp, isActionCrisisLocked, roundTo, safeNonNeg } from './mathGuards';
import { awardReputation } from './reputation';
import {
  ActiveCouncilDecree,
  CommodityCategory,
  ExpandedCouncilDecreeKind,
  ExpandedDecreePayload,
  GameState,
  GodfatherDecree,
} from './types';
import { shiftUnderworldRep } from './underworld';

const CATEGORY_LABELS: Record<CommodityCategory, { ar: string; en: string }> = {
  cannabis: { ar: 'القنب', en: 'Cannabis' },
  pharma: { ar: 'الأدوية', en: 'Pharma' },
  hallucinogens: { ar: 'المهلوسات', en: 'Hallucinogens' },
  stimulants: { ar: 'المنشطات', en: 'Stimulants' },
  depressants: { ar: 'المهدئات والأفيونيات', en: 'Depressants & Opiates' },
};

// === Classic Godfather Decrees (1..4) ===

function applyMarketTaxDecree(state: GameState, myActorId: string, nextCooldown: number): GameState {
  const c = COUNCIL_CONSTANTS;
  const nextRivals = state.rivals.map((r) => ({
    ...r,
    relation: Math.max(-100, r.relation - c.marketTaxRelPenalty),
  }));
  const taxedState = appendCouncilLog(
    {
      ...state,
      rivals: nextRivals,
      council: {
        ...state.council,
        decreeCooldownUntil: nextCooldown,
        marketTaxActiveUntil: state.day + c.marketTaxDurationDays,
        legitimacy: clampLegitimacy(getCouncilLegitimacy(state.council) - c.marketTaxLegitPenalty),
      },
    },
    'success',
    'قرار العرّاب: فرضت إتاوة على السوق لمدة 5 أيام (دخل يومي من المنافسين، لكن غضبهم زاد).',
    'Godfather Decree: Imposed Market Tax for 5 days (daily tribute from rivals, lowered relations).'
  );
  return awardReputation(
    taxedState,
    c.marketTaxRpReward,
    'إصدار مرسوم إتاوة السوق كعرّاب',
    'Issued Market Tax Godfather Decree',
    { actorId: myActorId, milestoneKey: `market_tax_term_${state.council.nextElectionDay}` }
  );
}

function applyBribePrecinctDecree(state: GameState, myActorId: string, nextCooldown: number): GameState {
  const c = COUNCIL_CONSTANTS;
  const paid = spendCouncilCash(state, c.bribePrecinctCost, true);
  if (!paid) return state;

  const heatFloor = getPlayerHeatFloor(paid, myActorId);
  const nextHeat = Math.max(heatFloor, roundTo(safeNonNeg(paid.heat) - c.bribePrecinctHeatDrop, 1));
  const nextState = appendCouncilLog(
    {
      ...paid,
      heat: nextHeat,
      council: { ...paid.council, decreeCooldownUntil: nextCooldown },
    },
    'success',
    'قرار العرّاب: رشوة قسم الشرطة خفّضت الـ Heat بنسبة 25% فورًا.',
    'Godfather Decree: Bribed the precinct — Heat dropped by 25%.'
  );
  return recordLedger(
    nextState,
    {
      category: 'empire',
      kind: 'decree_bribe',
      cityId: state.cityId,
      cashDelta: -c.bribePrecinctCost,
      titleAr: 'مرسوم العرّاب: رشوة قسم الشرطة',
      titleEn: 'Godfather Decree: Bribe Precinct',
      detailAr: 'خفض الـ Heat فورًا بنسبة -25%',
      detailEn: 'Instantly cooled Heat by -25%',
      severity: 'positive',
    },
    { totalFinesAndBribes: c.bribePrecinctCost }
  );
}

function applyMartialLawDecree(state: GameState): GameState {
  const c = COUNCIL_CONSTANTS;
  const nextRivals = state.rivals.map((r) => ({
    ...r,
    relation: Math.max(-100, r.relation - c.martialLawRelPenalty),
  }));
  const prevHeat = safeNonNeg(state.heat);
  const nextHeat = clamp(roundTo(prevHeat + c.martialLawHeatGain, 1), 0, 100);
  const heatDelta = roundTo(nextHeat - prevHeat, 1);

  const martialLogged = appendCouncilLog(
    {
      ...state,
      heat: nextHeat,
      rivals: nextRivals,
      council: {
        ...state.council,
        decreeCooldownUntil: state.day + c.martialLawCooldownDays,
        nextElectionDay: state.council.nextElectionDay + c.martialLawDelayDays,
        legitimacy: clampLegitimacy(getCouncilLegitimacy(state.council) - c.martialLawLegitPenalty),
      },
    },
    'warn',
    'قرار العرّاب: أعلنت الأحكام العرفية وأجّلت الانتخابات 5 أيام (+20% Heat وغضب في المجلس).',
    'Godfather Decree: Declared Martial Law — delayed elections by 5 days (+20% Heat).'
  );
  const martialWithRep = shiftUnderworldRep(
    martialLogged,
    c.martialLawInfamyShift,
    'مرسوم الأحكام العرفية وتعطيل انتخابات المافيا',
    'Declared Martial Law to suspend Mafia elections'
  );
  return recordLedger(martialWithRep, {
    category: 'empire',
    kind: 'decree_martial_law',
    cityId: state.cityId,
    heatDelta,
    titleAr: 'مرسوم العرّاب: إعلان الأحكام العرفية',
    titleEn: 'Godfather Decree: Martial Law',
    detailAr: 'تأجيل الانتخابات +5 أيام • +20% Heat • -25 علاقة بالمجلس',
    detailEn: 'Delayed elections +5d • +20% Heat • -25 Council relations',
    severity: 'warn',
  });
}

function applyFbiTipoffDecree(
  state: GameState,
  targetRivalId: string | undefined,
  myActorId: string,
  nextCooldown: number
): GameState {
  if (!targetRivalId) return state;
  const target = state.rivals.find((r) => r.id === targetRivalId);
  if (!target) return state;

  const c = COUNCIL_CONSTANTS;
  const paid = spendCouncilCash(state, c.fbiTipoffCost, true);
  if (!paid) return state;

  let nextThirst = paid.thirst || {};
  for (const cid of target.specialtyCommodities || []) {
    nextThirst = adjustCityThirst(nextThirst, target.cityId, cid, c.fbiTipoffThirstSpike);
  }
  const nextListings = (paid.wholesaleListings || []).filter((l) => l.sellerId !== targetRivalId);
  const nextRivals = paid.rivals.map((r) =>
    r.id === targetRivalId
      ? {
          ...r,
          netWorth: Math.max(c.fbiTipoffMinNetWorth, Math.round(safeNonNeg(r.netWorth) * c.fbiTipoffWealthRetention)),
          relation: -100,
          bribedForElection: false,
          disruptedDaysLeft: c.fbiTipoffDisruptDays,
          lastActionAr: 'تعرّض لمداهمة FBI وتوقفت قوافله 5 أيام!',
          lastActionEn: 'Hit by an FBI raid — supply convoys halted for 5 days!',
        }
      : r
  );

  const donTarget = paid.syndicateWorld?.dons?.[targetRivalId];
  const nextSynWorld = paid.syndicateWorld
    ? {
        ...paid.syndicateWorld,
        dons: donTarget
          ? {
              ...paid.syndicateWorld.dons,
              [targetRivalId]: {
                ...donTarget,
                netWorth: Math.max(c.fbiTipoffMinNetWorth, Math.round(safeNonNeg(donTarget.netWorth) * c.fbiTipoffWealthRetention)),
                cash: Math.max(c.fbiTipoffMinCash, Math.round(safeNonNeg(donTarget.cash) * c.fbiTipoffWealthRetention)),
                relation: -100,
                bribedForElection: false,
                disruptedDaysLeft: c.fbiTipoffDisruptDays,
              },
            }
          : paid.syndicateWorld.dons,
      }
    : paid.syndicateWorld;

  const struck = awardReputation(
    appendCouncilLog(
      {
        ...paid,
        rivals: nextRivals,
        syndicateWorld: nextSynWorld,
        thirst: nextThirst,
        wholesaleListings: nextListings,
        council: {
          ...paid.council,
          decreeCooldownUntil: nextCooldown,
          legitimacy: clampLegitimacy(getCouncilLegitimacy(paid.council) - c.fbiTipoffLegitPenalty),
        },
      },
      'warn',
      `قرار العرّاب: وجّهت مداهمة FBI ضد ${target.nameAr} (-18% ثروة + تعطيل إمداده 5 أيام وإشعال العطش في سوقه)!`,
      `Godfather Decree: Ordered FBI raid on ${target.nameEn} (-18% net worth, 5d supply halt & local drought)!`
    ),
    c.fbiTipoffRpReward,
    `مرسوم العرّاب: ضربة FBI ضد ${target.nameAr}`,
    `Godfather Decree: FBI Strike on ${target.nameEn}`,
    { actorId: myActorId }
  );
  const struckWithRep = shiftUnderworldRep(
    struck,
    c.fbiTipoffInfamyShift,
    `تسليم بلاغ FBI ضد ${target.nameAr}`,
    `Fed FBI tip-off against ${target.nameEn}`
  );
  return recordLedger(
    struckWithRep,
    {
      category: 'empire',
      kind: 'decree_fbi',
      cityId: target.cityId,
      cashDelta: -c.fbiTipoffCost,
      titleAr: `مرسوم العرّاب: ضربة FBI ضد ${target.nameAr}`,
      titleEn: `Godfather Decree: FBI Strike on ${target.nameEn}`,
      detailAr: '-18% من ثروته وتعطيل قوافله 5 أيام',
      detailEn: '-18% net worth & 5d supply halt',
      severity: 'warn',
    },
    { totalFinesAndBribes: c.fbiTipoffCost }
  );
}

export function issueGodfatherDecree(
  state: GameState,
  decree: GodfatherDecree,
  targetRivalId?: string,
  myActorId: string = 'player'
): GameState {
  if (
    state.council.godfatherId !== myActorId ||
    state.day < state.council.decreeCooldownUntil ||
    isActionCrisisLocked(state)
  ) {
    return state;
  }

  const nextCooldown = state.day + COUNCIL_CONSTANTS.decreeBaseCooldownDays;
  if (decree === 'market_tax') return applyMarketTaxDecree(state, myActorId, nextCooldown);
  if (decree === 'bribe_precinct') return applyBribePrecinctDecree(state, myActorId, nextCooldown);
  if (decree === 'martial_law') return applyMartialLawDecree(state);
  if (decree === 'fbi_tipoff') return applyFbiTipoffDecree(state, targetRivalId, myActorId, nextCooldown);
  return state;
}

// === Phase 5: Godfather Council 2.0 Strategic Decrees (5..10) ===

interface ExpandedDecreeCtx {
  origState: GameState;
  paid: GameState;
  myActorId: string;
  curLegit: number;
  nextCooldown: number;
  expiresDay: number;
  liveDecrees: ActiveCouncilDecree[];
}

function applyMarketEmbargoDecree(ctx: ExpandedDecreeCtx, payload: ExpandedDecreePayload): GameState {
  const c = COUNCIL_CONSTANTS;
  const cfg = COUNCIL_V2_CONFIG.decrees.market_embargo;
  const { origState, paid, myActorId, curLegit, nextCooldown, expiresDay, liveDecrees } = ctx;
  const cityId = payload.cityId && CITY_MAP[payload.cityId] ? payload.cityId : origState.cityId;
  const commodityId =
    payload.commodityId && COMMODITY_MAP[payload.commodityId] ? payload.commodityId : 'cocaine';
  const city = CITY_MAP[cityId];
  const com = COMMODITY_MAP[commodityId];
  if (!city || !com) return origState;

  const decree: ActiveCouncilDecree = {
    id: `dec-embargo-${origState.day}-${cityId}-${commodityId}`,
    kind: 'market_embargo',
    issuedBy: myActorId,
    issuedDay: origState.day,
    expiresDay,
    cityId,
    commodityId,
    titleAr: `حظر سوق: ${com.nameAr} في ${city.nameAr}`,
    titleEn: `Market Embargo: ${com.nameEn} in ${city.nameEn}`,
  };
  const nextThirst = adjustCityThirst(paid.thirst, cityId, commodityId, c.embargoThirstSpike);
  const nextRivals = paid.rivals.map((r) =>
    r.homeCityId === cityId || (r.specialtyCommodities || []).includes(commodityId)
      ? { ...r, relation: Math.max(-100, r.relation - c.embargoHostileRelDrop) }
      : r
  );
  const next = appendCouncilLog(
    {
      ...paid,
      thirst: nextThirst,
      rivals: nextRivals,
      council: {
        ...paid.council,
        decreeCooldownUntil: nextCooldown,
        legitimacy: clampLegitimacy(curLegit + cfg.legitimacyDelta),
        activeDecrees: [...liveDecrees, decree],
      },
    },
    'warn',
    `مرسوم العرّاب: فرضت حظر سوق على ${com.nameAr} في ${city.nameAr} لمدة ${cfg.durationDays} أيام (-55% معروض منافس و+22% سعر و+20 عطش)!`,
    `Godfather Decree: Imposed a ${cfg.durationDays}d Market Embargo on ${com.nameEn} in ${city.nameEn} (-55% stock, +22% price, +20 Thirst)!`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'decree_embargo',
    cityId,
    itemId: commodityId,
    cashDelta: -cfg.cost,
    titleAr: decree.titleAr,
    titleEn: decree.titleEn,
    detailAr: `${cfg.durationDays} أيام • شرعية ${cfg.legitimacyDelta}`,
    detailEn: `${cfg.durationDays}d • Legitimacy ${cfg.legitimacyDelta}`,
    severity: 'warn',
  });
}

function applyPriceFloorDecree(ctx: ExpandedDecreeCtx, payload: ExpandedDecreePayload): GameState {
  const c = COUNCIL_CONSTANTS;
  const cfg = COUNCIL_V2_CONFIG.decrees.price_floor;
  const { origState, paid, myActorId, curLegit, nextCooldown, expiresDay, liveDecrees } = ctx;
  const category: CommodityCategory =
    payload.category && CATEGORY_LABELS[payload.category] ? payload.category : 'stimulants';
  const catLbl = CATEGORY_LABELS[category];
  const decree: ActiveCouncilDecree = {
    id: `dec-floor-${origState.day}-${category}`,
    kind: 'price_floor',
    issuedBy: myActorId,
    issuedDay: origState.day,
    expiresDay,
    category,
    titleAr: `تثبيت سعر الكارتيل: ${catLbl.ar} (+15%)`,
    titleEn: `Cartel Price Floor: ${catLbl.en} (+15%)`,
  };
  const nextRivals = paid.rivals.map((r) => ({
    ...r,
    relation: Math.min(100, r.relation + c.priceFloorRelBoost),
  }));
  const next = appendCouncilLog(
    {
      ...paid,
      rivals: nextRivals,
      council: {
        ...paid.council,
        decreeCooldownUntil: nextCooldown,
        legitimacy: clampLegitimacy(curLegit + cfg.legitimacyDelta),
        activeDecrees: [...liveDecrees, decree],
      },
    },
    'success',
    `مرسوم العرّاب: تثبيت سعر فئة ${catLbl.ar} (+15% في الأسواق الفاخرة والمواني لمدة ${cfg.durationDays} أيام • +${cfg.legitimacyDelta} شرعية).`,
    `Godfather Decree: Set a +15% Cartel Price Floor for ${catLbl.en} in Luxury & Hub markets for ${cfg.durationDays}d (+${cfg.legitimacyDelta} Legitimacy).`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'decree_price_floor',
    cityId: origState.cityId,
    cashDelta: -cfg.cost,
    titleAr: decree.titleAr,
    titleEn: decree.titleEn,
    detailAr: `${cfg.durationDays} أيام • +${cfg.legitimacyDelta} شرعية و+${c.priceFloorRelBoost} علاقات`,
    detailEn: `${cfg.durationDays}d • +${cfg.legitimacyDelta} Legitimacy & +${c.priceFloorRelBoost} relations`,
    severity: 'positive',
  });
}

function applyPrecursorQuotaDecree(ctx: ExpandedDecreeCtx): GameState {
  const c = COUNCIL_CONSTANTS;
  const cfg = COUNCIL_V2_CONFIG.decrees.precursor_quota;
  const { origState, paid, myActorId, curLegit, nextCooldown, expiresDay, liveDecrees } = ctx;
  const decree: ActiveCouncilDecree = {
    id: `dec-precursor-${origState.day}`,
    kind: 'precursor_quota',
    issuedBy: myActorId,
    issuedDay: origState.day,
    expiresDay,
    titleAr: 'توجيه حصص السلائف (-25% براميل / -15% معامل)',
    titleEn: 'Precursor Quota Redirect (-25% Drums / -15% Lab Inputs)',
  };
  const nextRivals = paid.rivals.map((r) => ({
    ...r,
    relation: Math.max(-100, r.relation - c.precursorQuotaRelDrop),
  }));
  const next = appendCouncilLog(
    {
      ...paid,
      rivals: nextRivals,
      council: {
        ...paid.council,
        decreeCooldownUntil: nextCooldown,
        legitimacy: clampLegitimacy(curLegit + cfg.legitimacyDelta),
        activeDecrees: [...liveDecrees, decree],
      },
    },
    'success',
    `مرسوم العرّاب: توجيه حصص السلائف الكيميائية لصالحك لمدة ${cfg.durationDays} أيام (-25% سعر البراميل و-15% تكلفة خامات المعامل)!`,
    `Godfather Decree: Redirected Precursor Quotas for ${cfg.durationDays}d (-25% drum prices & -15% chemical lab inputs)!`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'decree_precursor_quota',
    cityId: origState.cityId,
    cashDelta: -cfg.cost,
    titleAr: decree.titleAr,
    titleEn: decree.titleEn,
    detailAr: `${cfg.durationDays} أيام • شرعية ${cfg.legitimacyDelta}`,
    detailEn: `${cfg.durationDays}d • Legitimacy ${cfg.legitimacyDelta}`,
    severity: 'positive',
  });
}

function applyCustomsCorridorDecree(ctx: ExpandedDecreeCtx, payload: ExpandedDecreePayload): GameState {
  const c = COUNCIL_CONSTANTS;
  const cfg = COUNCIL_V2_CONFIG.decrees.customs_corridor;
  const { origState, paid, myActorId, curLegit, nextCooldown, expiresDay, liveDecrees } = ctx;
  const cityId = payload.cityId && CITY_MAP[payload.cityId] ? payload.cityId : origState.cityId;
  const city = CITY_MAP[cityId];
  if (!city) return origState;

  const decree: ActiveCouncilDecree = {
    id: `dec-corridor-${origState.day}-${cityId}`,
    kind: 'customs_corridor',
    issuedBy: myActorId,
    issuedDay: origState.day,
    expiresDay,
    cityId,
    titleAr: `ممر جمركي آمن: ${city.nameAr} (-30% خطر)`,
    titleEn: `Customs Corridor: ${city.nameEn} (-30% Risk)`,
  };
  const nextRivals = paid.rivals.map((r) => ({
    ...r,
    relation: Math.min(100, r.relation + c.corridorRelBoost),
  }));
  const next = appendCouncilLog(
    {
      ...paid,
      rivals: nextRivals,
      council: {
        ...paid.council,
        decreeCooldownUntil: nextCooldown,
        legitimacy: clampLegitimacy(curLegit + cfg.legitimacyDelta),
        activeDecrees: [...liveDecrees, decree],
      },
    },
    'success',
    `مرسوم العرّاب: فتح ممر جمركي منسّق في ${city.nameAr} لمدة ${cfg.durationDays} أيام (-30% خطر جمارك و-20% تكلفة رشوة • +${cfg.legitimacyDelta} شرعية)!`,
    `Godfather Decree: Opened a Syndicate Customs Corridor in ${city.nameEn} for ${cfg.durationDays}d (-30% risk, -20% bribe • +${cfg.legitimacyDelta} Legitimacy)!`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'decree_corridor',
    cityId,
    cashDelta: -cfg.cost,
    titleAr: decree.titleAr,
    titleEn: decree.titleEn,
    detailAr: `${cfg.durationDays} أيام • +${cfg.legitimacyDelta} شرعية`,
    detailEn: `${cfg.durationDays}d • +${cfg.legitimacyDelta} Legitimacy`,
    severity: 'positive',
  });
}

function applyPaxMafiosaDecree(ctx: ExpandedDecreeCtx): GameState {
  const c = COUNCIL_CONSTANTS;
  const cfg = COUNCIL_V2_CONFIG.decrees.pax_mafiosa;
  const { origState, paid, myActorId, curLegit, nextCooldown, expiresDay, liveDecrees } = ctx;
  const decree: ActiveCouncilDecree = {
    id: `dec-pax-${origState.day}`,
    kind: 'pax_mafiosa',
    issuedBy: myActorId,
    issuedDay: origState.day,
    expiresDay,
    titleAr: 'هدنة المجلس العليا (Pax Mafiosa — 10 أيام)',
    titleEn: 'Pax Mafiosa Commission Ceasefire (10d)',
  };
  const nextRivals = paid.rivals.map((r) => ({
    ...r,
    relation: Math.min(100, r.relation + c.paxMafiosaRelBoost),
  }));
  const nextWarfare = paid.warfare
    ? { ...paid.warfare, activeWars: [], pendingUltimatum: null }
    : paid.warfare;
  let next = appendCouncilLog(
    {
      ...paid,
      rivals: nextRivals,
      warfare: nextWarfare,
      council: {
        ...paid.council,
        decreeCooldownUntil: nextCooldown,
        legitimacy: clampLegitimacy(curLegit + cfg.legitimacyDelta),
        activeDecrees: [...liveDecrees, decree],
      },
    },
    'success',
    `مرسوم العرّاب: فرضت «هدنة المجلس العليا (Pax Mafiosa)» لمدة ${cfg.durationDays} أيام! أُوقفت جميع الحروب النشطة، وخرقها يفرض عقوبة −300 رهبة!`,
    `Godfather Decree: Declared Pax Mafiosa for ${cfg.durationDays}d! All active Blood Feuds halted; breaking the ceasefire costs −300 Infamy!`
  );
  next = shiftUnderworldRep(
    next,
    c.paxMafiosaHonorShift,
    'فرض هدنة المجلس العليا (Pax Mafiosa)',
    'Enforced Pax Mafiosa Commission Ceasefire'
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'decree_pax_mafiosa',
    cityId: origState.cityId,
    cashDelta: -cfg.cost,
    titleAr: decree.titleAr,
    titleEn: decree.titleEn,
    detailAr: `وقف شامل للحروب 10 أيام • +${cfg.legitimacyDelta} شرعية`,
    detailEn: `10d global ceasefire • +${cfg.legitimacyDelta} Legitimacy`,
    severity: 'positive',
  });
}

function applyCouncilSanctionDecree(ctx: ExpandedDecreeCtx, payload: ExpandedDecreePayload): GameState {
  const c = COUNCIL_CONSTANTS;
  const cfg = COUNCIL_V2_CONFIG.decrees.council_sanction;
  const { origState, paid, myActorId, curLegit, nextCooldown, expiresDay, liveDecrees } = ctx;
  const target = payload.targetRivalId
    ? paid.rivals.find((r) => r.id === payload.targetRivalId)
    : undefined;
  if (!target) return origState;

  const decree: ActiveCouncilDecree = {
    id: `dec-sanction-${origState.day}-${target.id}`,
    kind: 'council_sanction',
    issuedBy: myActorId,
    issuedDay: origState.day,
    expiresDay,
    targetRivalId: target.id,
    titleAr: `عقوبة مجلس: ${target.nameAr} (10 أيام)`,
    titleEn: `Commission Sanction: ${target.nameEn} (10d)`,
  };
  const nextListings = (paid.wholesaleListings || []).filter((l) => l.sellerId !== target.id);
  const nextRivals = paid.rivals.map((r) =>
    r.id === target.id
      ? {
          ...r,
          relation: -100,
          bribedForElection: false,
          disruptedDaysLeft: Math.max(safeNonNeg(r.disruptedDaysLeft), c.sanctionDisruptDays),
          lastActionAr: 'تحت عقوبة المجلس! رُفعت عنه الحماية وجُمّدت عروضه.',
          lastActionEn: 'Under Commission Sanction! Protection stripped & listings wiped.',
        }
      : r
  );

  const donTarget = paid.syndicateWorld?.dons?.[target.id];
  const nextWorld = paid.syndicateWorld
    ? {
        ...paid.syndicateWorld,
        dons: donTarget
          ? {
              ...paid.syndicateWorld.dons,
              [target.id]: {
                ...donTarget,
                commissionGraceUntilDay: origState.day,
                disruptedDaysLeft: Math.max(safeNonNeg(donTarget.disruptedDaysLeft), c.sanctionDisruptDays),
              },
            }
          : paid.syndicateWorld.dons,
      }
    : paid.syndicateWorld;

  const hasPriorCb = Boolean(
    paid.warfare?.grievances?.some(
      (g) => !g.consumed && g.expiresDay >= origState.day && g.victimId === myActorId && g.againstId === target.id
    )
  );
  const legitDelta = hasPriorCb ? c.sanctionPriorCbLegitDelta : cfg.legitimacyDelta;
  const nextWarfare = paid.warfare
    ? {
        ...paid.warfare,
        grievances: [
          ...paid.warfare.grievances,
          {
            id: `cb-sanction-${myActorId}-${target.id}-${origState.day}`,
            victimId: myActorId,
            againstId: target.id,
            reasonAr: `عقد عقوبة مجلس رسمي ضد ${target.nameAr}`,
            reasonEn: `Official Commission Sanction against ${target.nameEn}`,
            createdDay: origState.day,
            expiresDay,
            consumed: false,
          },
        ].slice(-c.sanctionGrievanceCap),
      }
    : paid.warfare;

  const next = appendCouncilLog(
    {
      ...paid,
      rivals: nextRivals,
      wholesaleListings: nextListings,
      syndicateWorld: nextWorld,
      warfare: nextWarfare,
      council: {
        ...paid.council,
        decreeCooldownUntil: nextCooldown,
        legitimacy: clampLegitimacy(curLegit + legitDelta),
        activeDecrees: [...liveDecrees, decree],
      },
    },
    'warn',
    `مرسوم العرّاب: أصدرت «عقوبة المجلس» ضد ${target.nameAr}! رُفعت عنه الحماية، مُسحت عروضه، ومُنحت حق ضربه بشرف (Casus Belli) لمدة 10 أيام!`,
    `Godfather Decree: Issued Commission Sanction on ${target.nameEn}! Protection stripped, wholesale wiped, and valid Casus Belli granted for 10 days!`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'decree_sanction',
    cityId: target.cityId,
    cashDelta: -cfg.cost,
    titleAr: decree.titleAr,
    titleEn: decree.titleEn,
    detailAr: `رفع الحماية + Casus Belli 10 أيام • شرعية ${legitDelta}`,
    detailEn: `Protection stripped + 10d Casus Belli • Legitimacy ${legitDelta}`,
    severity: 'warn',
  });
}

export function issueExpandedCouncilDecree(
  state: GameState,
  kind: ExpandedCouncilDecreeKind,
  payload: ExpandedDecreePayload = {},
  myActorId: string = 'player'
): GameState {
  if (
    state.council.godfatherId !== myActorId ||
    state.day < state.council.decreeCooldownUntil ||
    isActionCrisisLocked(state)
  ) {
    return state;
  }

  const cfg = COUNCIL_V2_CONFIG.decrees[kind];
  if (!cfg) return state;
  if (cfg.warOnly && !getModeConfig(state.gameMode).councilWarDecrees) return state;

  const liveDecrees = getActiveCouncilDecrees(state.council, state.day);
  if (liveDecrees.length >= COUNCIL_V2_CONFIG.maxActiveDecrees) return state;

  // Validate target payload BEFORE spending funds!
  if (kind === 'council_sanction') {
    if (!payload.targetRivalId || !state.rivals.some((r) => r.id === payload.targetRivalId)) {
      return state;
    }
  }

  const paid = spendCouncilCash(state, cfg.cost, true);
  if (!paid) return state;

  const ctx: ExpandedDecreeCtx = {
    origState: state,
    paid,
    myActorId,
    curLegit: getCouncilLegitimacy(paid.council),
    nextCooldown: state.day + cfg.cooldownDays,
    expiresDay: state.day + cfg.durationDays,
    liveDecrees,
  };

  switch (kind) {
    case 'market_embargo':
      return applyMarketEmbargoDecree(ctx, payload);
    case 'price_floor':
      return applyPriceFloorDecree(ctx, payload);
    case 'precursor_quota':
      return applyPrecursorQuotaDecree(ctx);
    case 'customs_corridor':
      return applyCustomsCorridorDecree(ctx, payload);
    case 'pax_mafiosa':
      return applyPaxMafiosaDecree(ctx);
    case 'council_sanction':
      return applyCouncilSanctionDecree(ctx, payload);
    default:
      return state;
  }
}
