import { CITY_MAP } from '../data/cities';
import { DifficultyConfig } from '../data/difficulty';
import { REPUTATION_CONSTANTS } from '../data/reputation';
import {
  CARGO_UPGRADES,
  DURATION_CONFIGS,
  FRONT_UPGRADES,
  FrontUpgrade,
  getActiveRaidDeterrence,
  getGangDailyWages,
  normalizeGangState,
} from '../data/upgrades';
import { clampAssetGarrisons, processDailyAssetsTick } from './assets';
import { deductCombatUnitsByRank } from './localForce';
import { processDailyBankTick } from './bank';
import {
  getFrontModeModifiers,
  processDailyBankCreditTick,
  processDailyPlayerLendingTick,
} from './bankingOverhaul';
import { processDailyGlobalBulkTick, refreshBulkTenders } from './bulkMarket';
import { createRaidEncounter, getActiveFirepower } from './combat';
import {
  createInitialCouncil,
  createInitialRivals,
  processRivalsAndCouncilTurn,
} from './council';
import { processLivingEconomyTick } from './economy';
import {
  HEAT_OPS_CONFIG,
  getEffectiveGoDarkDailyCool,
  getPlayerHeatFloor,
  isLayingLow,
  normalizeHeatOpsState,
} from './heatOps';
import { recordDailySnapshot, recordLedger } from './ledger';
import {
  buildDailyCashFactors,
  buildDailyHeatFactors,
  getBankTotal,
  getTotalLiquidAndBank,
} from './ledgerAnalytics';
import { processDebtCollectorTick } from './loanShark';
import {
  calculateCustomsRisk,
  decayAllSaturation,
  decayRouteHeat,
  doesCustomsBribeApply,
  generateCityPrices,
  getCargoUsed,
  getCustomsBribeCost,
  getHeatEffects,
  getRouteKey,
  isCrossBorderRoute,
} from './market';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  isActionCrisisLocked,
  roundTo,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import { buildWorldMarketContext, processDailyMonopolyTick } from './monopoly';
import { nextRand } from './prng';
import { awardReputation, penalizeReputation, reconcileReputationRank } from './reputation';
import { processDailySyndicateWorldTick } from './syndicates';
import { appendLog, calculateNetWorth, checkBankruptcy, spendCash } from './turnCore';
import { GameState } from './types';
import { getPlayerUnderworldAlignment, shiftUnderworldRep } from './underworld';
import { evaluateVictoryGoalStatus } from './victory';
import {
  addWantedPoints,
  getAgencySuppression,
  getPlayerWantedStars,
  isMoleCustomsCorridorActive,
  isWantedNoFlyActive,
  processDailyWantedTick,
  recordMoleIntercept,
} from './wanted';
import { processDailyWarfareTick } from './warfare';
import { normalizeMapEvents, processGlobalMapEventsTick } from './worldEvents';

/** Named constants for daily turn progression, customs transit, audits, extortion & nightly raids. */
export const DAY_ADVANCER_CONSTANTS = {
  travelRouteHeatBaseGain: 20,
  customsFbiRiskThreshold: 0.38,
  customsFbiHeatThreshold: 70,
  smuggleMinCargoWeight: 25,
  smuggleBaseRp: 15,
  smuggleWeightDivisor: 28,
  smuggleMaxRp: 45,
  smuggleBribedRpMult: 0.7,
  firstSmuggleMilestoneRp: 45,
  openingGraceMaxDay: 4,
  openingGraceInterestMult: 0.5,
  unpaidCoreLoyaltyPenalty: 8,
  unpaidEcoLoyaltyPenalty: 4,
  repelledSiteRaidRp: 40,
  repelledSiteRaidWp: 55,
  repelledSiteRaidInfamy: -40,
  lostSiteWp: 95,
  baseSuspicionDailyDecay: 3,
  powerVacuumMinNetWorth: 2_000_000,
  powerVacuumMinFirepower: 120,
  powerVacuumChance: 0.12,
  powerVacuumTributeMin: 5_000,
  powerVacuumTributeMax: 75_000,
  powerVacuumTributeRate: 0.015,
  auditSevereOffset: 20,
  auditSevereCap: 95,
  auditSevereProb: 0.45,
  auditNormalProb: 0.25,
  auditCleanFineRate: 0.25,
  auditSevereCheckingRate: 0.22,
  auditNormalCheckingRate: 0.15,
  auditFlatBaseFine: 2_500,
  auditResetSuspicion: 20,
  auditSevereHeatBump: 18,
  auditNormalHeatBump: 15,
  auditSevereWp: 100,
  auditNormalWp: 75,
  preCoolManhuntHeatCutoff: 85,
} as const;

interface PendingArrival {
  cityId: string;
  nameAr: string;
  nameEn: string;
  bribed: boolean;
  crossBorder: boolean;
  cargoWeight: number;
}

interface PendingCustomsIntercept {
  agency: 'police' | 'fbi';
  targetNameAr: string;
  targetNameEn: string;
}

/** Stage 0: Validates departure, pays ticket/bribe, records route heat & rolls customs intercept. */
function prepareTravelDeparture(
  currentIn: GameState,
  origState: GameState,
  targetCityId: string,
  withCustomsBribe: boolean,
  actorId: string,
  skipTravelCost: boolean
): {
  aborted: boolean;
  state: GameState;
  pendingArrival: PendingArrival | null;
  pendingCustomsIntercept: PendingCustomsIntercept | null;
} {
  let current = currentIn;
  if (isLayingLow(current)) {
    return {
      aborted: true,
      state: appendLog(
        current,
        'warn',
        'لا يمكنك السفر أثناء الاختفاء في المخبأ السري (Go Dark). اخرج من الاختفاء أولاً.',
        'Cannot travel while Laying Low (Go Dark). Break cover first.'
      ),
      pendingArrival: null,
      pendingCustomsIntercept: null,
    };
  }
  const target = CITY_MAP[targetCityId];
  if (!target) {
    return { aborted: true, state: origState, pendingArrival: null, pendingCustomsIntercept: null };
  }
  if (
    !skipTravelCost &&
    target.unlockMinNetWorth > 0 &&
    calculateNetWorth(current, actorId) < target.unlockMinNetWorth
  ) {
    return {
      aborted: true,
      state: appendLog(
        current,
        'warn',
        `وجهة ${target.nameAr} مغلقة — تتطلب صافي ثروة $${formatUsd(target.unlockMinNetWorth)} على الأقل.`,
        `${target.nameEn} is locked — requires at least $${formatUsd(target.unlockMinNetWorth)} Net Worth.`
      ),
      pendingArrival: null,
      pendingCustomsIntercept: null,
    };
  }

  const heatFx = getHeatEffects(current.heat);
  const crossBorder = isCrossBorderRoute(current.cityId, targetCityId);
  const bribeApplicable = withCustomsBribe && doesCustomsBribeApply(current, targetCityId);

  if (
    !skipTravelCost &&
    crossBorder &&
    (heatFx.internationalBlocked || isWantedNoFlyActive(current)) &&
    !current.gang.hasFakePassport &&
    !bribeApplicable
  ) {
    return {
      aborted: true,
      state: appendLog(
        current,
        'danger',
        'أنت على قائمة الترقب الدولية (Heat 80%+)! تحتاج لجواز سفر مزور أو رشوة الجمارك للسفر دوليًا.',
        'International No-Fly Alert (Heat 80%+)! You need a Fake Passport or Customs Bribe to travel abroad.'
      ),
      pendingArrival: null,
      pendingCustomsIntercept: null,
    };
  }

  const bribe = bribeApplicable ? getCustomsBribeCost(current, targetCityId) : 0;
  const totalTravelCost = skipTravelCost ? 0 : target.travelCost + bribe;
  if (totalTravelCost > 0) {
    const paid = spendCash(current, totalTravelCost, true);
    if (!paid) {
      return { aborted: true, state: origState, pendingArrival: null, pendingCustomsIntercept: null };
    }
    current = recordLedger(
      paid,
      {
        category: 'empire',
        kind: 'travel',
        cityId: targetCityId,
        cashDelta: -totalTravelCost,
        titleAr: `سفر إلى ${target.nameAr}${bribe > 0 ? ' (برشوة جمارك)' : ''}`,
        titleEn: `Traveled to ${target.nameEn}${bribe > 0 ? ' (Customs Bribed)' : ''}`,
        detailAr: `تذكرة $${formatUsd(target.travelCost)}${bribe > 0 ? ` • رشوة جمارك $${formatUsd(bribe)}` : ''}`,
        detailEn: `Ticket $${formatUsd(target.travelCost)}${bribe > 0 ? ` • Customs bribe $${formatUsd(bribe)}` : ''}`,
        severity: 'neutral',
      },
      target.travelCost > 0 || bribe > 0
        ? {
            ...(target.travelCost > 0 ? { totalTravelFares: target.travelCost } : {}),
            ...(bribe > 0 ? { totalFinesAndBribes: bribe } : {}),
          }
        : undefined
    );
  }

  const cargoUsed = getCargoUsed(current.inventory);
  const customsRisk = calculateCustomsRisk(current, targetCityId, bribeApplicable);
  if (cargoUsed > 0) {
    const rKey = getRouteKey(current.cityId, targetCityId);
    const prevRouteHeat = safeNonNeg(current.routeHeat?.[rKey]);
    const routeMult = Math.max(
      CITY_MAP[current.cityId]?.traits?.routeHeatGainMult ?? 1.0,
      target.traits?.routeHeatGainMult ?? 1.0
    );
    const routeGain = Math.round(DAY_ADVANCER_CONSTANTS.travelRouteHeatBaseGain * routeMult);
    current = {
      ...current,
      routeHeat: { ...(current.routeHeat || {}), [rKey]: Math.min(100, prevRouteHeat + routeGain) },
    };
  }

  let pendingCustomsIntercept: PendingCustomsIntercept | null = null;
  if (customsRisk > 0) {
    const r = nextRand(current.prngState);
    current = { ...current, prngState: r.nextState };
    if (r.value < customsRisk) {
      pendingCustomsIntercept = {
        agency:
          customsRisk > DAY_ADVANCER_CONSTANTS.customsFbiRiskThreshold ||
          safeNonNeg(current.heat) >= DAY_ADVANCER_CONSTANTS.customsFbiHeatThreshold
            ? 'fbi'
            : 'police',
        targetNameAr: target.nameAr,
        targetNameEn: target.nameEn,
      };
    } else {
      // Mole Network 2.0: Mathematically verify if Customs/DEA or Interpol mole saved this cargo!
      const rawNoMoleRisk = calculateCustomsRisk(current, targetCityId, bribeApplicable, true);
      if (r.value < rawNoMoleRisk) {
        const hasDeaCover =
          getAgencySuppression(current, 'customs_dea') > 0 || isMoleCustomsCorridorActive(current);
        const savingAgency = hasDeaCover
          ? 'customs_dea'
          : getAgencySuppression(current, 'interpol') > 0
          ? 'interpol'
          : null;
        if (savingAgency) {
          current = recordMoleIntercept(
            current,
            savingAgency,
            'customs',
            `مرّر شحنتك (${cargoUsed}w) إلى ${target.nameAr} من البوابة الخلفية وتفاديت تفتيشًا محققًا!`,
            `Waved your ${cargoUsed}w cargo into ${target.nameEn} through the back gate, dodging a confirmed customs bust!`
          );
        }
      }
    }
  }

  return {
    aborted: false,
    state: current,
    pendingArrival: {
      cityId: targetCityId,
      nameAr: target.nameAr,
      nameEn: target.nameEn,
      bribed: bribeApplicable,
      crossBorder,
      cargoWeight: cargoUsed,
    },
    pendingCustomsIntercept,
  };
}

/** Stage 1: Logs destination arrival & awards cross-border smuggling reputation. */
function applyCityArrival(
  currentIn: GameState,
  arr: PendingArrival,
  actorId: string
): GameState {
  const dc = DAY_ADVANCER_CONSTANTS;
  let current = appendLog(
    currentIn,
    'info',
    `وصلت إلى ${arr.nameAr}${arr.bribed ? ' (بعد رشوة الجمارك)' : ''}.`,
    `Arrived in ${arr.nameEn}${arr.bribed ? ' (customs bribed)' : ''}.`
  );
  if (arr.crossBorder && arr.cargoWeight >= dc.smuggleMinCargoWeight) {
    const smuggleRp = Math.min(
      dc.smuggleMaxRp,
      Math.round(
        (dc.smuggleBaseRp + arr.cargoWeight / dc.smuggleWeightDivisor) *
          (arr.bribed ? dc.smuggleBribedRpMult : 1.0)
      )
    );
    current = awardReputation(
      current,
      smuggleRp,
      `تهريب دولي ناجح إلى ${arr.nameAr}`,
      `Successful international smuggle to ${arr.nameEn}`,
      { actorId }
    );
    current = awardReputation(
      current,
      dc.firstSmuggleMilestoneRp,
      'إنجاز: أول عملية تهريب دولية ناجحة',
      'Milestone: First successful international smuggling run',
      { milestoneKey: 'first_intl_smuggle', actorId }
    );
  }
  return current;
}

/** Stage 2: Compounds daily debt interest, credits front passive income & deducts core upkeep. */
function applyDebtAndCoreUpkeep(
  currentIn: GameState,
  front: FrontUpgrade,
  cargoUpkeep: number,
  diff: DifficultyConfig,
  hideoutUpkeep: number
): {
  state: GameState;
  dayDebtInterest: number;
  scaledFrontCargoUpkeep: number;
  scaledGangWages: number;
  totalUpkeep: number;
  actualCoreUpkeepPaid: number;
  unpaidCoreUpkeep: number;
} {
  const dc = DAY_ADVANCER_CONSTANTS;
  let debt = safeNonNeg(currentIn.debt);
  let dayDebtInterest = 0;
  if (debt > 0) {
    const prevDebt = debt;
    const isOpeningGrace =
      (currentIn.difficulty === 'legendary' || currentIn.difficulty === 'hard') &&
      (currentIn.durationMode === '30d' || currentIn.durationMode === '90d') &&
      currentIn.day <= dc.openingGraceMaxDay;
    const effectiveRate = isOpeningGrace
      ? safeNonNeg(currentIn.debtInterestRate) * dc.openingGraceInterestMult
      : safeNonNeg(currentIn.debtInterestRate);
    debt = Math.round(debt * (1 + effectiveRate));
    dayDebtInterest = Math.max(0, debt - prevDebt);
  }

  const gangWages = getGangDailyWages(currentIn.gang);
  const scaledFrontUpkeep = Math.round(front.dailyUpkeep * diff.upkeepMult);
  const scaledCargoUpkeep = Math.round(cargoUpkeep * diff.upkeepMult);
  const scaledGangWages = Math.round(gangWages * diff.upkeepMult);
  const scaledFrontCargoUpkeep = scaledFrontUpkeep + scaledCargoUpkeep;
  const totalUpkeep = scaledFrontCargoUpkeep + scaledGangWages + hideoutUpkeep;

  let dirtyCash = safeNonNeg(currentIn.dirtyCash);
  const effectiveFrontPassive = Math.round(front.passiveIncome * getFrontModeModifiers(currentIn).passiveIncomeMult);
  let cleanCash = safeNonNeg(currentIn.cleanCash) + effectiveFrontPassive;
  let gang = currentIn.gang;
  let actualCoreUpkeepPaid = 0;
  let unpaidCoreUpkeep = 0;

  if (totalUpkeep > 0) {
    if (dirtyCash >= totalUpkeep) {
      dirtyCash -= totalUpkeep;
      actualCoreUpkeepPaid = totalUpkeep;
    } else {
      const paidDirty = dirtyCash;
      const rem = totalUpkeep - paidDirty;
      dirtyCash = 0;
      if (cleanCash >= rem) {
        cleanCash -= rem;
        actualCoreUpkeepPaid = totalUpkeep;
      } else {
        const paidClean = cleanCash;
        actualCoreUpkeepPaid = paidDirty + paidClean;
        unpaidCoreUpkeep = Math.max(0, totalUpkeep - actualCoreUpkeepPaid);
        cleanCash = 0;
        gang = normalizeGangState({
          ...gang,
          loyalty: Math.max(0, gang.loyalty - dc.unpaidCoreLoyaltyPenalty),
        });
      }
    }
  }

  return {
    state: { ...currentIn, debt, dirtyCash, cleanCash, gang },
    dayDebtInterest,
    scaledFrontCargoUpkeep,
    scaledGangWages,
    totalUpkeep,
    actualCoreUpkeepPaid,
    unpaidCoreUpkeep,
  };
}

/** Stage 3: Processes daily Production Assets tick and integrates site raid RP/WP/Underworld outcomes. */
function applyAssetsTickStage(
  currentIn: GameState,
  layingLowToday: boolean,
  actorId: string
): {
  state: GameState;
  dayAssetOpEx: number;
  dayAssetInputs: number;
  dayAssetHeat: number;
  dayAssetMutinyOrRaid: boolean;
} {
  if (currentIn.assets.length === 0 || layingLowToday) {
    return {
      state: currentIn,
      dayAssetOpEx: 0,
      dayAssetInputs: 0,
      dayAssetHeat: 0,
      dayAssetMutinyOrRaid: false,
    };
  }

  const dc = DAY_ADVANCER_CONSTANTS;
  const assetRes = processDailyAssetsTick(currentIn);
  let nextGang = currentIn.gang;
  if (assetRes.enforcersLost > 0 || assetRes.loyaltyDelta !== 0) {
    const afterLoss =
      assetRes.enforcersLost > 0
        ? deductCombatUnitsByRank(currentIn.gang, assetRes.enforcersLostByRank)
        : normalizeGangState(currentIn.gang);
    nextGang = normalizeGangState({
      ...afterLoss,
      loyalty: clamp(afterLoss.loyalty + assetRes.loyaltyDelta, 0, 100),
    });
  }
  const finalAssets =
    assetRes.enforcersLost > 0
      ? clampAssetGarrisons(assetRes.nextAssets, nextGang.enforcers, nextGang.combatUnits)
      : assetRes.nextAssets;

  let current: GameState = {
    ...currentIn,
    assets: finalAssets,
    dirtyCash: assetRes.dirtyCash,
    cleanCash: assetRes.cleanCash,
    bank: { ...currentIn.bank, checking: assetRes.checking },
    precursors: assetRes.precursors,
    prngState: assetRes.nextPrng,
    heat: clamp(safeNonNeg(currentIn.heat) + assetRes.heatDelta, 0, 100),
    suspicion: clamp(roundTo(safeNonNeg(currentIn.suspicion) + assetRes.suspicionDelta, 1), 0, 100),
    gang: nextGang,
  };

  for (const l of assetRes.logs) {
    current = appendLog(current, l.type, l.ar, l.en);
  }
  for (const le of assetRes.ledgerEntries) {
    current = recordLedger(
      current,
      le,
      le.kind === 'asset_raid_repelled' && assetRes.enforcersLost > 0
        ? { totalFightersLost: assetRes.enforcersLost }
        : undefined
    );
  }
  if (assetRes.repelledSiteRaids > 0) {
    current = awardReputation(
      current,
      dc.repelledSiteRaidRp * assetRes.repelledSiteRaids,
      'صدّ مداهمة أمنية على منشأتك',
      'Garrison repelled a facility Site Raid',
      { actorId }
    );
    current = addWantedPoints(current, dc.repelledSiteRaidWp * assetRes.repelledSiteRaids, {
      identifyOnAdd: false,
      frontCoverApplies: true,
      godfatherApplies: true,
      actorId,
      agency: 'local_pd',
    });
    current = shiftUnderworldRep(
      current,
      dc.repelledSiteRaidInfamy * assetRes.repelledSiteRaids,
      'اشتباك حامية المصنع وصدّ مداهمة أمنية',
      'Facility garrison repelled an armed Site Raid'
    );
  }
  const lostSites = assetRes.dismantledSites + assetRes.sealedSites;
  if (lostSites > 0) {
    current = addWantedPoints(current, dc.lostSiteWp * lostSites, {
      identifyOnAdd: false,
      frontCoverApplies: true,
      godfatherApplies: true,
      actorId,
      agency: 'fbi',
    });
  }
  if (assetRes.dismantledSites > 0) {
    current = penalizeReputation(current, {
      flatPenalty: REPUTATION_CONSTANTS.siteDismantledRpPenalty * assetRes.dismantledSites,
      reasonAr: 'تفكيك منشأة إنتاجية في مداهمة',
      reasonEn: 'Production facility dismantled in raid',
      actorId,
    });
  }

  return {
    state: current,
    dayAssetOpEx: assetRes.opExSpent,
    dayAssetInputs: assetRes.inputCostSpent,
    dayAssetHeat: assetRes.heatDelta,
    dayAssetMutinyOrRaid: assetRes.ledgerEntries.length > 0,
  };
}

/** Stage 4: Integrates Living Economy daily tick (Stash, Drip, Wholesale, Magnet & Thirst). */
function applyLivingEconomyStage(
  currentIn: GameState,
  actorId: string,
  generateMarketMakers: boolean,
  layingLowToday: boolean
) {
  const dc = DAY_ADVANCER_CONSTANTS;
  const ecoRes = processLivingEconomyTick(currentIn, actorId, generateMarketMakers, layingLowToday);
  let current: GameState = {
    ...currentIn,
    stashHouses: ecoRes.stashHouses,
    wholesaleListings: ecoRes.wholesaleListings,
    thirst: ecoRes.thirst,
    saturation: ecoRes.saturation,
    marketControl: ecoRes.marketControl,
    prngState: ecoRes.nextPrng,
    heat: clamp(roundTo(safeNonNeg(currentIn.heat) + ecoRes.heatDelta, 1), 0, 100),
  };

  let unpaidEcoUpkeep = 0;
  if (ecoRes.dirtyCashDelta >= 0) {
    current = { ...current, dirtyCash: safeNonNeg(current.dirtyCash) + ecoRes.dirtyCashDelta };
  } else {
    const cost = -ecoRes.dirtyCashDelta;
    const paid = spendCash(current, cost, true);
    if (paid) {
      current = paid;
    } else {
      const paidPartial = safeNonNeg(current.dirtyCash);
      unpaidEcoUpkeep = Math.max(0, cost - paidPartial);
      current = {
        ...current,
        dirtyCash: 0,
        gang: normalizeGangState({
          ...current.gang,
          loyalty: Math.max(0, current.gang.loyalty - dc.unpaidEcoLoyaltyPenalty),
        }),
      };
    }
  }

  if (ecoRes.loyaltyDelta !== 0) {
    current = {
      ...current,
      gang: normalizeGangState({
        ...current.gang,
        loyalty: clamp(current.gang.loyalty + ecoRes.loyaltyDelta, 0, 100),
      }),
    };
  }
  for (const l of ecoRes.logs) {
    current = appendLog(current, l.type, l.ar, l.en);
  }
  if (ecoRes.tradeRpEarned > 0) {
    current = awardReputation(
      current,
      ecoRes.tradeRpEarned,
      'أرباح التقطير وبورصة الجملة',
      'Drip & Wholesale trade profits',
      { isTradeProfit: true, actorId }
    );
  }

  return { state: current, ecoRes, unpaidEcoUpkeep };
}

/** Stage 5: Anti-passive retirement Power Vacuum extortion check. */
function applyPowerVacuumExtortionStage(
  currentIn: GameState,
  netWorth: number,
  layingLowToday: boolean,
  isInTransitToday: boolean
): { state: GameState; powerVacuumExtorted: number } {
  const dc = DAY_ADVANCER_CONSTANTS;
  if (
    netWorth < dc.powerVacuumMinNetWorth ||
    layingLowToday ||
    isInTransitToday ||
    currentIn.activeRaid ||
    currentIn.activeTrial ||
    getPlayerUnderworldAlignment(currentIn).detersRivalExtortion
  ) {
    return { state: currentIn, powerVacuumExtorted: 0 };
  }

  const fp = getActiveFirepower(currentIn);
  if (fp >= dc.powerVacuumMinFirepower) {
    return { state: currentIn, powerVacuumExtorted: 0 };
  }

  const extRoll = nextRand(currentIn.prngState);
  let current: GameState = { ...currentIn, prngState: extRoll.nextState };
  if (extRoll.value >= dc.powerVacuumChance) {
    return { state: current, powerVacuumExtorted: 0 };
  }

  const liquidPool =
    safeNonNeg(current.dirtyCash) +
    safeNonNeg(current.cleanCash) +
    safeNonNeg(current.bank?.checking);
  const tribute = clamp(
    Math.round(liquidPool * dc.powerVacuumTributeRate),
    dc.powerVacuumTributeMin,
    dc.powerVacuumTributeMax
  );
  const paid = spendCash(current, tribute, true);
  if (!paid) {
    return { state: current, powerVacuumExtorted: 0 };
  }

  current = appendLog(
    paid,
    'warn',
    `فراغ أمني: عصابة منافسة فرضت إتاوة حماية (-$${formatUsd(tribute)}) لضعف ردع عصابتك (${fp} FP)!`,
    `Power Vacuum: Rival syndicate extorted $${formatUsd(tribute)} due to weak gang deterrence (${fp} FP)!`
  );
  current = recordLedger(
    current,
    {
      category: 'gang',
      kind: 'power_vacuum_extort',
      cityId: current.cityId,
      cashDelta: -tribute,
      titleAr: `فراغ أمني: إتاوة عصابة منافسة (-$${formatUsd(tribute)})`,
      titleEn: `Power Vacuum Extortion (-$${formatUsd(tribute)})`,
      detailAr: `ضعف الردع (${fp} FP) سمح لعصابة منافسة بفرض إتاوة حماية`,
      detailEn: `Weak gang deterrence (${fp} FP) let a rival syndicate extort protection tribute`,
      severity: 'danger',
    },
    { totalFinesAndBribes: tribute }
  );
  return { state: current, powerVacuumExtorted: tribute };
}

/** Stage 6: Runs Rivals/Council, Syndicate World, Monopoly & Cartel Warfare world ticks. */
function applyWorldPoliticsStage(
  currentIn: GameState,
  actorId: string,
  generateMarketMakers: boolean
): {
  state: GameState;
  councilDirtyCashDelta: number;
  godfatherTributeDelta: number;
  vassalTributeDelta: number;
  monopolySkimDelta: number;
  councilHeatDelta: number;
} {
  if (!generateMarketMakers) {
    return {
      state: currentIn,
      councilDirtyCashDelta: 0,
      godfatherTributeDelta: 0,
      vassalTributeDelta: 0,
      monopolySkimDelta: 0,
      councilHeatDelta: 0,
    };
  }

  let current: GameState = {
    ...currentIn,
    saturation: decayAllSaturation(currentIn.saturation, 1),
  };
  const councilRes = processRivalsAndCouncilTurn(current, actorId);
  const godfatherTributeDelta = Math.max(0, councilRes.dirtyCashDelta);
  let councilDirtyCashDelta = godfatherTributeDelta;
  let councilHeatDelta = councilRes.heatDelta;

  const marco = councilRes.nextRivals[0];
  current = {
    ...current,
    rivals: councilRes.nextRivals,
    council: councilRes.nextCouncil,
    saturation: councilRes.nextSaturation,
    thirst: councilRes.nextThirst,
    prngState: councilRes.nextPrng,
    dirtyCash: safeNonNeg(current.dirtyCash) + councilRes.dirtyCashDelta,
    heat: clamp(safeNonNeg(current.heat) + councilRes.heatDelta, 0, 100),
    ...(marco
      ? {
          rival: {
            ...current.rival,
            cityId: marco.cityId,
            netWorth: marco.netWorth,
            lastActionAr: marco.lastActionAr,
            lastActionEn: marco.lastActionEn,
          },
        }
      : {}),
  };
  for (const l of councilRes.logs) {
    current = appendLog(current, l.type, l.ar, l.en);
  }

  const synTick = processDailySyndicateWorldTick(current, actorId);
  let vassalTributeDelta = 0;
  current = { ...current, syndicateWorld: synTick.nextWorld, rivals: synTick.nextRivals };
  if (synTick.tributeDirtyCashDelta > 0) {
    vassalTributeDelta = synTick.tributeDirtyCashDelta;
    councilDirtyCashDelta += vassalTributeDelta;
    current = { ...current, dirtyCash: safeNonNeg(current.dirtyCash) + vassalTributeDelta };
  }
  for (const l of synTick.logs) {
    current = appendLog(current, l.type, l.ar, l.en);
  }

  const monTick = processDailyMonopolyTick(current, actorId);
  let monopolySkimDelta = 0;
  current = { ...current, marketControl: monTick.nextMarketControl };
  if (monTick.streetSkimDirtyCash > 0) {
    monopolySkimDelta = monTick.streetSkimDirtyCash;
    councilDirtyCashDelta += monopolySkimDelta;
    current = { ...current, dirtyCash: safeNonNeg(current.dirtyCash) + monopolySkimDelta };
  }
  if (monTick.scrutinyHeatDelta > 0) {
    councilHeatDelta = roundTo(councilHeatDelta + monTick.scrutinyHeatDelta, 1);
    current = {
      ...current,
      heat: clamp(roundTo(safeNonNeg(current.heat) + monTick.scrutinyHeatDelta, 1), 0, 100),
    };
  }
  if (monTick.scrutinyWpDelta > 0) {
    current = addWantedPoints(current, monTick.scrutinyWpDelta, {
      identifyOnAdd: false,
      frontCoverApplies: true,
      godfatherApplies: true,
      actorId,
      agency: 'fbi',
    });
  }
  for (const l of monTick.logs) {
    current = appendLog(current, l.type, l.ar, l.en);
  }

  current = processDailyWarfareTick(current, actorId);

  return {
    state: current,
    councilDirtyCashDelta,
    godfatherTributeDelta,
    vassalTributeDelta,
    monopolySkimDelta,
    councilHeatDelta,
  };
}

/** Stage 7: Emits the reconciled single daily P&L ledger record when any financial activity occurred. */
function emitDailyPnlLedger(
  currentIn: GameState,
  p: {
    frontPassiveIncome: number;
    godfatherTributeDelta: number;
    vassalTributeDelta: number;
    monopolySkimDelta: number;
    councilDirtyCashDelta: number;
    dripRevenueTotal: number;
    peakDumpRevenueTotal: number;
    dripProfitTotal: number;
    wholesaleRevenueTotal: number;
    wholesaleExpiryLiquidationTotal: number;
    stashUpkeepTotal: number;
    wholesaleCarryFeesTotal: number;
    dayBankYield: number;
    dayDebtInterest: number;
    scaledFrontCargoUpkeep: number;
    scaledGangWages: number;
    hideoutUpkeep: number;
    totalUpkeep: number;
    actualCoreUpkeepPaid: number;
    unpaidCoreUpkeep: number;
    unpaidEcoUpkeep: number;
    dayAssetOpEx: number;
    dayAssetInputs: number;
  }
): GameState {
  const dc = DAY_ADVANCER_CONSTANTS;
  const dayUpkeepPlanned =
    p.totalUpkeep +
    p.dayAssetOpEx +
    p.dayAssetInputs +
    p.stashUpkeepTotal +
    p.wholesaleCarryFeesTotal;
  const totalUnpaidUpkeep = p.unpaidCoreUpkeep + p.unpaidEcoUpkeep;
  const actualDayUpkeepPaid = Math.max(0, dayUpkeepPlanned - totalUnpaidUpkeep);
  const dayPassive = p.frontPassiveIncome + Math.max(0, p.councilDirtyCashDelta);
  const dayAutoSales =
    p.dripRevenueTotal +
    p.peakDumpRevenueTotal +
    p.wholesaleRevenueTotal +
    p.wholesaleExpiryLiquidationTotal;
  const dayNetCash = dayPassive + dayAutoSales + p.dayBankYield - actualDayUpkeepPaid;

  if (
    dayUpkeepPlanned <= 0 &&
    dayPassive <= 0 &&
    dayAutoSales <= 0 &&
    p.dayBankYield <= 0 &&
    p.dayDebtInterest <= 0
  ) {
    return currentIn;
  }

  const detAr: string[] = [];
  const detEn: string[] = [];
  if (p.frontPassiveIncome > 0) {
    detAr.push(`دخل واجهة +$${formatUsd(p.frontPassiveIncome)}`);
    detEn.push(`Front +$${formatUsd(p.frontPassiveIncome)}`);
  }
  if (p.godfatherTributeDelta > 0) {
    detAr.push(`إتاوة عرّاب +$${formatUsd(p.godfatherTributeDelta)}`);
    detEn.push(`Godfather Tribute +$${formatUsd(p.godfatherTributeDelta)}`);
  }
  if (p.vassalTributeDelta > 0) {
    detAr.push(`إتاوة تابعين +$${formatUsd(p.vassalTributeDelta)}`);
    detEn.push(`Vassal Tribute +$${formatUsd(p.vassalTributeDelta)}`);
  }
  if (p.monopolySkimDelta > 0) {
    detAr.push(`كشط احتكار +$${formatUsd(p.monopolySkimDelta)}`);
    detEn.push(`Monopoly Skim +$${formatUsd(p.monopolySkimDelta)}`);
  }
  if (p.peakDumpRevenueTotal > 0) {
    detAr.push(`تفريغ ذروة +$${formatUsd(p.peakDumpRevenueTotal)}`);
    detEn.push(`Peak Dump +$${formatUsd(p.peakDumpRevenueTotal)}`);
  }
  const autoRev = p.dripRevenueTotal + p.wholesaleRevenueTotal;
  if (autoRev > 0) {
    detAr.push(`تقطير/جملة +$${formatUsd(autoRev)}`);
    detEn.push(`Drip/WL +$${formatUsd(autoRev)}`);
  }
  if (p.wholesaleExpiryLiquidationTotal > 0) {
    detAr.push(`تصفية جملة (65%) +$${formatUsd(p.wholesaleExpiryLiquidationTotal)}`);
    detEn.push(`WL Expiry Liq (65%) +$${formatUsd(p.wholesaleExpiryLiquidationTotal)}`);
  }
  if (p.dayBankYield > 0) {
    detAr.push(`عوائد بنك +$${formatUsd(p.dayBankYield)}`);
    detEn.push(`Bank Yield +$${formatUsd(p.dayBankYield)}`);
  }
  if (p.actualCoreUpkeepPaid > 0) {
    if (p.scaledFrontCargoUpkeep > 0) {
      detAr.push(`واجهة/شحن -$${formatUsd(p.scaledFrontCargoUpkeep)}`);
      detEn.push(`Front/Cargo -$${formatUsd(p.scaledFrontCargoUpkeep)}`);
    }
    if (p.scaledGangWages > 0) {
      detAr.push(`رواتب عصابة -$${formatUsd(p.scaledGangWages)}`);
      detEn.push(`Crew Wages -$${formatUsd(p.scaledGangWages)}`);
    }
    if (p.hideoutUpkeep > 0) {
      detAr.push(`اختفاء بالمخبأ -$${formatUsd(p.hideoutUpkeep)}`);
      detEn.push(`Safe House Hideout -$${formatUsd(p.hideoutUpkeep)}`);
    }
  }
  if (p.dayAssetOpEx + p.dayAssetInputs > 0) {
    const assetSpend = p.dayAssetOpEx + p.dayAssetInputs;
    detAr.push(`مصانع -$${formatUsd(assetSpend)}`);
    detEn.push(`Assets -$${formatUsd(assetSpend)}`);
  }
  if (p.stashUpkeepTotal > 0) {
    detAr.push(`مخازن -$${formatUsd(p.stashUpkeepTotal)}`);
    detEn.push(`Stash -$${formatUsd(p.stashUpkeepTotal)}`);
  }
  if (p.wholesaleCarryFeesTotal > 0) {
    detAr.push(`رسوم جملة -$${formatUsd(p.wholesaleCarryFeesTotal)}`);
    detEn.push(`WL Carry -$${formatUsd(p.wholesaleCarryFeesTotal)}`);
  }
  const loyaltyHit =
    (p.unpaidCoreUpkeep > 0 ? dc.unpaidCoreLoyaltyPenalty : 0) +
    (p.unpaidEcoUpkeep > 0 ? dc.unpaidEcoLoyaltyPenalty : 0);
  if (totalUnpaidUpkeep > 0) {
    detAr.push(`عجز مصاريف $${formatUsd(totalUnpaidUpkeep)} (ولاء -${loyaltyHit})`);
    detEn.push(`Unpaid upkeep $${formatUsd(totalUnpaidUpkeep)} (-${loyaltyHit} Loyalty)`);
  }
  if (p.dayDebtInterest > 0) {
    detAr.push(`فائدة دين +$${formatUsd(p.dayDebtInterest)}`);
    detEn.push(`Debt Int +$${formatUsd(p.dayDebtInterest)}`);
  }

  const dailyPnlFactors = buildDailyCashFactors({
    frontPassive: p.frontPassiveIncome,
    councilTribute: p.godfatherTributeDelta,
    vassalTribute: p.vassalTributeDelta,
    monopolySkim: p.monopolySkimDelta,
    dripRevenue: p.dripRevenueTotal,
    peakDumpRevenue: p.peakDumpRevenueTotal,
    wholesaleRevenue: p.wholesaleRevenueTotal,
    wholesaleExpiryLiq: p.wholesaleExpiryLiquidationTotal,
    bankYield: p.dayBankYield,
    bondDefaultLoss: 0,
    frontCargoUpkeep: p.scaledFrontCargoUpkeep,
    gangWages: p.scaledGangWages,
    hideoutUpkeep: p.hideoutUpkeep,
    actualCoreUpkeepPaid: p.actualCoreUpkeepPaid,
    assetOpExAndInputs: p.dayAssetOpEx + p.dayAssetInputs,
    stashUpkeep: p.stashUpkeepTotal,
    wholesaleCarryFees: p.wholesaleCarryFeesTotal,
    actualEcoUpkeepPaid: Math.max(
      0,
      p.stashUpkeepTotal + p.wholesaleCarryFeesTotal - p.unpaidEcoUpkeep
    ),
    unpaidUpkeepShortfall: totalUnpaidUpkeep,
    collectorCashSeized: 0,
    taxAuditActualFine: 0,
  });

  return recordLedger(
    currentIn,
    {
      category: 'finance',
      kind: 'daily_pnl',
      cityId: currentIn.cityId,
      cashDelta: dayNetCash !== 0 ? dayNetCash : undefined,
      debtDelta: p.dayDebtInterest > 0 ? p.dayDebtInterest : undefined,
      titleAr: `ملخص اليوم ${currentIn.day} (Daily P&L)`,
      titleEn: `Day ${currentIn.day} Financial Summary (P&L)`,
      detailAr: detAr.join(' • '),
      detailEn: detEn.join(' • '),
      severity: totalUnpaidUpkeep > 0 ? 'warn' : dayNetCash >= 0 ? 'positive' : 'neutral',
      loyaltyDelta: totalUnpaidUpkeep > 0 ? -loyaltyHit : undefined,
      factors: dailyPnlFactors,
    },
    {
      totalUpkeepPaid: actualDayUpkeepPaid,
      totalPassiveIncome: dayPassive,
      totalInterestAccrued: p.dayDebtInterest,
      totalBankYield: p.dayBankYield,
      totalTradeRevenue: dayAutoSales,
      totalRealizedProfit: p.dripProfitTotal,
    }
  );
}

/** Stage 8: Tax Audit risk evaluation & seizure (Clean Cash + Domestic Checking; Offshore untouched). */
function resolveTaxAuditStage(
  currentIn: GameState,
  diff: DifficultyConfig,
  actorId: string
): {
  state: GameState;
  triggered: boolean;
  taxAuditActualFine: number;
  taxAuditHeatGain: number;
} {
  const dc = DAY_ADVANCER_CONSTANTS;
  const curSusp = safeNonNeg(currentIn.suspicion);
  const auditMinSusp = diff.auditThreshold;
  if (curSusp < auditMinSusp) {
    return { state: currentIn, triggered: false, taxAuditActualFine: 0, taxAuditHeatGain: 0 };
  }

  const severeAuditSusp = Math.min(dc.auditSevereCap, auditMinSusp + dc.auditSevereOffset);
  const rAud = nextRand(currentIn.prngState);
  let current: GameState = { ...currentIn, prngState: rAud.nextState };
  const isSevereAudit = curSusp >= severeAuditSusp;
  const auditProb = isSevereAudit ? dc.auditSevereProb : dc.auditNormalProb;
  if (rAud.value >= auditProb) {
    return { state: current, triggered: false, taxAuditActualFine: 0, taxAuditHeatGain: 0 };
  }

  const prevClean = safeNonNeg(current.cleanCash);
  const prevChecking = safeNonNeg(current.bank?.checking);
  const auditMult = CITY_MAP[current.cityId]?.traits?.auditFineMult ?? 1.0;
  const checkingRate = isSevereAudit ? dc.auditSevereCheckingRate : dc.auditNormalCheckingRate;
  const fine = Math.round(
    (prevClean * dc.auditCleanFineRate + prevChecking * checkingRate + dc.auditFlatBaseFine) * auditMult
  );

  let cleanCash = prevClean;
  let checking = prevChecking;
  let remFine = fine;
  if (cleanCash >= remFine) {
    cleanCash -= remFine;
    remFine = 0;
  } else {
    remFine -= cleanCash;
    cleanCash = 0;
  }
  if (remFine > 0 && checking > 0) {
    const fromChecking = Math.min(checking, remFine);
    checking -= fromChecking;
  }

  const taxAuditActualFine = Math.max(0, prevClean - cleanCash) + Math.max(0, prevChecking - checking);
  const prevHeatAud = safeNonNeg(current.heat);
  const auditHeatBump = isSevereAudit ? dc.auditSevereHeatBump : dc.auditNormalHeatBump;
  const nextHeat = clamp(prevHeatAud + auditHeatBump, 0, 100);
  const taxAuditHeatGain = roundTo(nextHeat - prevHeatAud, 1);

  current = {
    ...current,
    cleanCash,
    bank: { ...current.bank, checking },
    suspicion: dc.auditResetSuspicion,
    heat: nextHeat,
  };
  current = addWantedPoints(
    current,
    Math.round((isSevereAudit ? dc.auditSevereWp : dc.auditNormalWp) * diff.wantedGainMult),
    {
      identifyOnAdd: isSevereAudit,
      frontCoverApplies: true,
      godfatherApplies: true,
      actorId,
      agency: 'fbi',
    }
  );
  current = appendLog(
    current,
    'danger',
    isSevereAudit
      ? `تفتيش ضريبي فيدرالي شديد (شك ${Math.round(curSusp)}%)! خُصمت غرامة $${formatUsd(taxAuditActualFine)} من النظيف والجاري وارتفع الـ Heat +${auditHeatBump}%.`
      : `تفتيش ضريبي مفاجئ! غرامة $${formatUsd(taxAuditActualFine)} من الكاش النظيف والجاري وارتفاع الـ Heat.`,
    isSevereAudit
      ? `Severe Federal Tax Audit (${Math.round(curSusp)}% Suspicion)! Seized $${formatUsd(taxAuditActualFine)} from Clean Cash & Checking (+${auditHeatBump}% Heat).`
      : `Surprise financial audit! Fined $${formatUsd(taxAuditActualFine)} from Clean Cash & Checking and Heat spiked.`
  );
  current = recordLedger(
    current,
    {
      category: 'finance',
      kind: 'tax_audit',
      cityId: current.cityId,
      cashDelta: taxAuditActualFine > 0 ? -taxAuditActualFine : undefined,
      heatDelta: taxAuditHeatGain,
      suspicionDelta: roundTo(dc.auditResetSuspicion - curSusp, 1),
      titleAr: `غرامة تفتيش ضريبي (-$${formatUsd(taxAuditActualFine)})`,
      titleEn: `Tax Audit Fine (-$${formatUsd(taxAuditActualFine)})`,
      detailAr: `خصم من النظيف/الجاري (دون الأوفشور) • +${auditHeatBump}% Heat`,
      detailEn: `Deducted from Clean/Checking (Offshore safe) • +${auditHeatBump}% Heat`,
      severity: 'danger',
      factors: [
        { code: 'suspicion_trigger', val: Math.round(curSusp), unit: '%', tone: 'warn' },
        { code: 'audit_fine_assessed', val: -fine, unit: '$', tone: 'neg' },
        ...(taxAuditActualFine > 0
          ? [{ code: 'tax_audit_fine', val: -taxAuditActualFine, unit: '$' as const, tone: 'neg' as const }]
          : []),
        { code: 'heat_audit', val: taxAuditHeatGain, unit: '%', tone: 'neg' },
      ],
    },
    taxAuditActualFine > 0 ? { totalFinesAndBribes: taxAuditActualFine } : undefined
  );

  return { state: current, triggered: true, taxAuditActualFine, taxAuditHeatGain };
}

/** Stage 9: Nightly Police / FBI Raid check sharing single-source `HEAT_OPS_CONFIG` thresholds. */
function resolveNightlyRaidStage(
  currentIn: GameState,
  preCoolHeat: number,
  isInTransitToday: boolean,
  layingLowToday: boolean,
  diff: DifficultyConfig,
  actorId: string
): { state: GameState; triggered: boolean } {
  const dc = DAY_ADVANCER_CONSTANTS;
  const hc = HEAT_OPS_CONFIG;
  const raidHeatRef =
    preCoolHeat >= dc.preCoolManhuntHeatCutoff ? preCoolHeat : safeNonNeg(currentIn.heat);
  const isFbiThreat =
    raidHeatRef >= hc.fbiHeatThreshold || getPlayerWantedStars(currentIn) >= hc.fbiWantedStarMin;
  const hasRaidImmunity =
    currentIn.day < safeNonNeg(currentIn.raidImmunityUntilDay) ||
    (!isFbiThreat && currentIn.day < safeNonNeg(currentIn.policeRaidImmunityUntilDay));

  if (isInTransitToday || hasRaidImmunity || raidHeatRef < diff.raidHeatThreshold) {
    return { state: currentIn, triggered: false };
  }

  const rRaid = nextRand(currentIn.prngState);
  let current: GameState = { ...currentIn, prngState: rRaid.nextState };
  const baseRaidProb =
    raidHeatRef >= 85
      ? hc.raidProbHeat85
      : raidHeatRef >= 70
      ? hc.raidProbHeat70
      : raidHeatRef >= 55
      ? hc.raidProbHeat55
      : hc.raidProbBase;
  const deterrenceMult = isFbiThreat
    ? 1
    : 1 - getActiveRaidDeterrence(getActiveFirepower(current));
  const raidAgency = isFbiThreat ? 'fbi' : 'local_pd';
  const moleSupp = getAgencySuppression(current, raidAgency);
  const noMoleRawProb = Math.min(hc.raidProbMax, baseRaidProb * diff.raidProbMult * deterrenceMult);
  const rawRaidProb = Math.min(
    hc.raidProbMax,
    baseRaidProb * diff.raidProbMult * deterrenceMult * (1 - moleSupp)
  );
  const hideMult =
    raidHeatRef >= hc.manhuntHeatThreshold ? hc.goDarkManhuntRaidMult : hc.goDarkRaidMult;
  const raidProb = layingLowToday ? rawRaidProb * hideMult : rawRaidProb;
  const noMoleRaidProb = layingLowToday ? noMoleRawProb * hideMult : noMoleRawProb;

  if (rRaid.value >= raidProb) {
    // Mole Network 2.0: Mathematically verified raid cancellation (roll fell strictly in mole shield band)
    if (moleSupp > 0 && rRaid.value < noMoleRaidProb) {
      current = recordMoleIntercept(
        current,
        raidAgency,
        'raid',
        isFbiThreat
          ? 'أخفى مذكرة المداهمة الفيدرالية الليلة وحوّل الفرقة لمسار خاطئ!'
          : 'أوقف مذكرة كبسة الشرطة المحلية الليلة قبل خروج الدوريات!',
        isFbiThreat
          ? 'Buried tonight’s Federal FBI raid warrant and misdirected the task force!'
          : 'Killed tonight’s Local PD raid warrant before patrol cars rolled out!'
      );
    }
    return { state: current, triggered: false };
  }

  const activeRaid = createRaidEncounter(
    current,
    isFbiThreat ? 'fbi' : 'police',
    isFbiThreat ? 'الـ FBI حاصر موقعك بسبب نشاطك المرتفع!' : 'فرقة مكافحة المخدرات داهمت الحي!',
    isFbiThreat
      ? 'The FBI surrounded your location due to extreme Heat!'
      : 'Local narcotics squad raided your district!',
    actorId
  );
  current = appendLog(
    { ...current, activeRaid },
    'danger',
    isFbiThreat ? 'مداهمة FBI فورية! اختر خطة النجاة.' : 'كبسة شرطة! اختر خطتك.',
    isFbiThreat ? 'IMMEDIATE FBI RAID! Choose your survival plan.' : 'Police raid! Choose your move.'
  );
  return { state: current, triggered: true };
}

export function advanceDays(
  state: GameState,
  days: number,
  targetCityId?: string,
  withCustomsBribe: boolean = false,
  actorId: string = 'player',
  generateMarketMakers: boolean = true,
  skipTravelCost: boolean = false,
  isExternalTransitOrCustody: boolean = false
): GameState {
  const safeDays = Number.isFinite(days) ? Math.floor(days) : 0;
  if (safeDays <= 0 || isActionCrisisLocked(state)) {
    return state;
  }

  let current: GameState = {
    ...state,
    routeHeat: state.routeHeat || {},
    thirst: state.thirst || {},
    stashHouses: state.stashHouses || {},
    wholesaleListings: state.wholesaleListings || [],
    cartelPolicy: state.cartelPolicy || 'balanced',
    precursors: safeNonNegInt(state.precursors),
    assets: state.assets || [],
    activeTrial: state.activeTrial ?? null,
    gang: normalizeGangState(state.gang),
    rivals:
      Array.isArray(state.rivals) &&
      (state.rivals.length > 0 ||
        (state.warfare?.eliminatedCount ?? 0) > 0 ||
        (state.syndicateWorld?.fallenSyndicates?.length ?? 0) > 0)
        ? state.rivals
        : createInitialRivals(state.difficulty || 'medium'),
    council: state.council || createInitialCouncil(),
  };

  let pendingArrival: PendingArrival | null = null;
  let pendingCustomsIntercept: PendingCustomsIntercept | null = null;

  if (targetCityId && targetCityId !== current.cityId) {
    const dep = prepareTravelDeparture(
      current,
      state,
      targetCityId,
      withCustomsBribe,
      actorId,
      skipTravelCost
    );
    if (dep.aborted) return dep.state;
    current = dep.state;
    pendingArrival = dep.pendingArrival;
    pendingCustomsIntercept = dep.pendingCustomsIntercept;
  }

  for (let i = 0; i < safeDays; i++) {
    const dayCashStart = getTotalLiquidAndBank(current);
    const dayNetWorthStart = Math.round(calculateNetWorth(current, actorId));
    const dayDebtStart = Math.round(safeNonNeg(current.debt));
    const dayHeatStart = roundTo(safeNonNeg(current.heat), 1);
    const daySuspStart = roundTo(safeNonNeg(current.suspicion), 1);
    const dayLoyaltyStart = Math.round(current.gang.loyalty);
    const dayRpStart = Math.round(current.reputation?.rp ?? 0);

    const prevUltId = current.warfare?.pendingUltimatum?.id ?? null;
    const prevPetId = current.syndicateWorld?.pendingPetition?.id ?? null;

    current = {
      ...current,
      day: current.day + 1,
      launderedToday: 0,
      bankDepositedToday: 0,
      bankWithdrawnToday: 0,
      offshoreWithdrawnToday: 0,
      streetBoughtToday: {},
      hustledToday: false,
    };

    const diff = getDifficultyConfig(current.difficulty);
    const isInTransitToday = (pendingArrival !== null && i < safeDays - 1) || isExternalTransitOrCustody;
    if (pendingArrival && i === safeDays - 1) {
      current = { ...current, cityId: pendingArrival.cityId };
    }
    if (pendingArrival && i === safeDays - 1 && !pendingCustomsIntercept) {
      current = applyCityArrival(current, pendingArrival, actorId);
      pendingArrival = null;
    }

    const heatOpsNorm = normalizeHeatOpsState(current.heatOps);
    const layingLowToday = heatOpsNorm.layingLowDaysLeft > 0;
    const hideoutUpkeep = layingLowToday ? HEAT_OPS_CONFIG.goDarkDailyUpkeep : 0;

    const frontIdx = clamp(safeNonNegInt(current.frontLevel), 0, FRONT_UPGRADES.length - 1);
    const cargoIdx = clamp(safeNonNegInt(current.cargoLevel), 0, CARGO_UPGRADES.length - 1);
    const front = FRONT_UPGRADES[frontIdx];
    const cargo = CARGO_UPGRADES[cargoIdx];

    const coreUpkeep = applyDebtAndCoreUpkeep(current, front, cargo.dailyUpkeep, diff, hideoutUpkeep);
    current = coreUpkeep.state;

    const assetsStage = applyAssetsTickStage(current, layingLowToday, actorId);
    current = assetsStage.state;

    const ecoStage = applyLivingEconomyStage(current, actorId, generateMarketMakers, layingLowToday);
    current = ecoStage.state;
    const { ecoRes, unpaidEcoUpkeep } = ecoStage;

    const bankTick = processDailyBankTick(current);
    current = { ...current, bank: bankTick.nextBank, prngState: bankTick.nextPrng };
    for (const l of bankTick.logs) {
      current = appendLog(current, l.type, l.ar, l.en);
    }
    for (const ble of bankTick.ledgerEntries) {
      current = recordLedger(current, ble);
    }

    const bankCreditTick = processDailyBankCreditTick(current, actorId);
    current = bankCreditTick.nextState;

    const playerLendingTick = processDailyPlayerLendingTick(current, actorId);
    current = playerLendingTick.nextState;

    let collectorCashSeized = 0;
    let collectorHeatGain = 0;
    const collRes = processDebtCollectorTick(current);
    if (collRes.triggered) {
      collectorCashSeized = Math.max(
        0,
        getTotalLiquidAndBank(current) - getTotalLiquidAndBank(collRes.nextState)
      );
      collectorHeatGain = Math.max(
        0,
        roundTo(safeNonNeg(collRes.nextState.heat) - safeNonNeg(current.heat), 1)
      );
      current = appendLog(collRes.nextState, 'danger', collRes.logAr, collRes.logEn);
    }

    if (generateMarketMakers) {
      const evSeed = (current.prngState ^ Math.imul(current.day, 0x9e3779b9)) >>> 0;
      const evTick = processGlobalMapEventsTick(current.mapEvents, current.day, evSeed);
      current = { ...current, mapEvents: evTick.nextEvents };
      for (const l of evTick.logs) {
        current = appendLog(current, l.type, l.ar, l.en);
      }
    } else {
      current = { ...current, mapEvents: normalizeMapEvents(current.mapEvents) };
    }

    const netWorth = calculateNetWorth(current, actorId);
    const heatFloor = getPlayerHeatFloor(current, actorId);
    const preCoolHeat = safeNonNeg(current.heat);

    const activeCityTraits = isInTransitToday ? undefined : CITY_MAP[current.cityId]?.traits;
    const cityCoolBonus = activeCityTraits?.heatDecayBonus ?? 0;
    const suspDecayMult = activeCityTraits?.suspicionDecayMult ?? 1.0;
    const lawyerCool = current.gang.hasLawyer ? HEAT_OPS_CONFIG.lawyerCoolBonus : 0;
    const godfatherCool =
      current.council.godfatherId === actorId ? HEAT_OPS_CONFIG.godfatherCoolBonus : 0;
    const goDarkCool = layingLowToday ? getEffectiveGoDarkDailyCool(current) : 0;
    const bonusCool = front.heatDecayBonus + lawyerCool + godfatherCool + cityCoolBonus + goDarkCool;
    const heatDecay = roundTo(HEAT_OPS_CONFIG.baseDailyCool + bonusCool * diff.heatCoolMult, 1);
    const rawCooledHeat = roundTo(preCoolHeat - heatDecay, 1);
    const clampedByHeatFloor = heatFloor > 0 && rawCooledHeat < heatFloor;
    const frontModeMod = getFrontModeModifiers(current);
    const suspDecayTotal =
      (DAY_ADVANCER_CONSTANTS.baseSuspicionDailyDecay + (front.suspicionDecayBonus ?? 0)) *
      suspDecayMult *
      frontModeMod.suspicionDecayMult;
    const nextSuspAfterMode = clamp(
      roundTo(safeNonNeg(current.suspicion) + frontModeMod.dailySuspicionAdd - suspDecayTotal, 1),
      0,
      100
    );

    current = {
      ...current,
      heat: Math.max(heatFloor, rawCooledHeat),
      suspicion: nextSuspAfterMode,
      routeHeat: decayRouteHeat(current.routeHeat, 1, current.gang.hasDriver ? 1 : 0),
    };

    const durCfg = DURATION_CONFIGS[current.durationMode || '90d'];
    current = processDailyWantedTick(current, {
      layingLow: layingLowToday,
      pacingMult: durCfg?.pacingMult ?? 1.0,
    });
    const preBulkSeq = current.ledger?.seq ?? 0;
    current = processDailyGlobalBulkTick(current, actorId, layingLowToday);
    let bulkAutoSalesTotal = 0;
    let bulkAutoRefundsTotal = 0;
    for (const le of current.ledger?.entries || []) {
      const seqNum = Number(le.id.split('-').pop()) || 0;
      if (seqNum <= preBulkSeq) break;
      if (typeof le.cashDelta === 'number' && le.cashDelta > 0) {
        if (le.kind === 'bulk_buy_order_refund') {
          bulkAutoRefundsTotal += le.cashDelta;
        } else if (le.kind === 'bulk_contract_sell' || le.kind === 'bulk_cancel_salvage') {
          bulkAutoSalesTotal += le.cashDelta;
        }
      }
    }
    current = refreshBulkTenders(current, false);

    const pvRes = applyPowerVacuumExtortionStage(current, netWorth, layingLowToday, isInTransitToday);
    current = pvRes.state;
    const powerVacuumExtorted = pvRes.powerVacuumExtorted;

    const polRes = applyWorldPoliticsStage(current, actorId, generateMarketMakers);
    current = polRes.state;
    if (current.gameOver) {
      break;
    }

    const totalUnpaidUpkeep = coreUpkeep.unpaidCoreUpkeep + unpaidEcoUpkeep;
    const dayBankYield = bankTick.bankYieldEarned;
    current = emitDailyPnlLedger(current, {
      frontPassiveIncome: Math.round(front.passiveIncome * getFrontModeModifiers(current).passiveIncomeMult),
      godfatherTributeDelta: polRes.godfatherTributeDelta,
      vassalTributeDelta: polRes.vassalTributeDelta,
      monopolySkimDelta: polRes.monopolySkimDelta,
      councilDirtyCashDelta: polRes.councilDirtyCashDelta,
      dripRevenueTotal: ecoRes.dripRevenueTotal,
      peakDumpRevenueTotal: ecoRes.peakDumpRevenueTotal,
      dripProfitTotal: ecoRes.dripProfitTotal,
      wholesaleRevenueTotal: ecoRes.wholesaleRevenueTotal,
      wholesaleExpiryLiquidationTotal: ecoRes.wholesaleExpiryLiquidationTotal,
      stashUpkeepTotal: ecoRes.stashUpkeepTotal,
      wholesaleCarryFeesTotal: ecoRes.wholesaleCarryFeesTotal,
      dayBankYield,
      dayDebtInterest: coreUpkeep.dayDebtInterest,
      scaledFrontCargoUpkeep: coreUpkeep.scaledFrontCargoUpkeep,
      scaledGangWages: coreUpkeep.scaledGangWages,
      hideoutUpkeep,
      totalUpkeep: coreUpkeep.totalUpkeep,
      actualCoreUpkeepPaid: coreUpkeep.actualCoreUpkeepPaid,
      unpaidCoreUpkeep: coreUpkeep.unpaidCoreUpkeep,
      unpaidEcoUpkeep,
      dayAssetOpEx: assetsStage.dayAssetOpEx,
      dayAssetInputs: assetsStage.dayAssetInputs,
    });

    let taxAuditActualFine = 0;
    let taxAuditHeatGain = 0;
    let daySnapshotCommitted = false;
    const commitDaySnapshot = (extraFlags: string[] = []) => {
      if (daySnapshotCommitted) return;
      daySnapshotCommitted = true;
      const dayCashEnd = getTotalLiquidAndBank(current);
      const dayNetWorthEnd = Math.round(calculateNetWorth(current, actorId));
      const dayHeatEnd = roundTo(safeNonNeg(current.heat), 1);
      const daySuspEnd = roundTo(safeNonNeg(current.suspicion), 1);
      const dayLoyaltyEnd = Math.round(current.gang.loyalty);
      const dayRpEnd = Math.round(current.reputation?.rp ?? 0);
      const dayDebtEnd = Math.round(safeNonNeg(current.debt));

      const flags: string[] = [...extraFlags];
      if (totalUnpaidUpkeep > 0) flags.push('unpaid_upkeep');
      if (bankTick.bondDefaultLoss > 0) flags.push('bond_default');
      if (collectorCashSeized > 0 || collRes.triggered) flags.push('debt_collector');
      if (assetsStage.dayAssetMutinyOrRaid) flags.push('site_incident');
      if (taxAuditActualFine > 0 || taxAuditHeatGain > 0) flags.push('tax_audit');
      if (powerVacuumExtorted > 0) flags.push('power_vacuum');
      if (current.activeRaid) flags.push('raid');

      const cashFactors = buildDailyCashFactors({
        frontPassive: Math.round(front.passiveIncome * getFrontModeModifiers(current).passiveIncomeMult),
        councilTribute: polRes.godfatherTributeDelta,
        vassalTribute: polRes.vassalTributeDelta,
        monopolySkim: polRes.monopolySkimDelta,
        dripRevenue: ecoRes.dripRevenueTotal,
        peakDumpRevenue: ecoRes.peakDumpRevenueTotal,
        wholesaleRevenue: ecoRes.wholesaleRevenueTotal,
        wholesaleExpiryLiq: ecoRes.wholesaleExpiryLiquidationTotal,
        bulkAutoSales: bulkAutoSalesTotal,
        bulkAutoRefunds: bulkAutoRefundsTotal,
        bankYield: dayBankYield,
        playerLoanRepaid: playerLendingTick.repaidCashTotal,
        bankCreditAutoDebit: bankCreditTick.autoDebitedCash,
        bondDefaultLoss: bankTick.bondDefaultLoss,
        frontCargoUpkeep: coreUpkeep.scaledFrontCargoUpkeep,
        gangWages: coreUpkeep.scaledGangWages,
        hideoutUpkeep,
        actualCoreUpkeepPaid: coreUpkeep.actualCoreUpkeepPaid,
        assetOpExAndInputs: assetsStage.dayAssetOpEx + assetsStage.dayAssetInputs,
        stashUpkeep: ecoRes.stashUpkeepTotal,
        wholesaleCarryFees: ecoRes.wholesaleCarryFeesTotal,
        actualEcoUpkeepPaid: Math.max(
          0,
          ecoRes.stashUpkeepTotal + ecoRes.wholesaleCarryFeesTotal - unpaidEcoUpkeep
        ),
        unpaidUpkeepShortfall: totalUnpaidUpkeep,
        collectorCashSeized,
        taxAuditActualFine,
        powerVacuumExtorted,
      });

      const heatFactors = buildDailyHeatFactors({
        assetHeat: assetsStage.dayAssetHeat,
        ecoHeat: ecoRes.heatDelta,
        collectorHeat: collectorHeatGain,
        councilHeat: polRes.councilHeatDelta,
        auditHeat: taxAuditHeatGain,
        baseCool: HEAT_OPS_CONFIG.baseDailyCool,
        frontCool: front.heatDecayBonus,
        lawyerCool,
        godfatherCool,
        goDarkCool,
        cityCool: cityCoolBonus,
        heatFloor,
        clampedByFloor: clampedByHeatFloor,
      });

      current = recordDailySnapshot(current, {
        day: current.day,
        cityId: current.cityId,
        ...(layingLowToday ? { layingLow: true } : {}),
        ...(isInTransitToday ? { inTransit: true } : {}),
        dirtyCash: Math.round(safeNonNeg(current.dirtyCash)),
        cleanCash: Math.round(safeNonNeg(current.cleanCash)),
        bankTotal: getBankTotal(current),
        debt: dayDebtEnd,
        netWorth: dayNetWorthEnd,
        heat: dayHeatEnd,
        suspicion: daySuspEnd,
        loyalty: dayLoyaltyEnd,
        rp: dayRpEnd,
        cashStart: dayCashStart,
        cashEnd: dayCashEnd,
        cashDelta: dayCashEnd - dayCashStart,
        netWorthStart: dayNetWorthStart,
        netWorthDelta: dayNetWorthEnd - dayNetWorthStart,
        debtDelta: dayDebtEnd - dayDebtStart,
        heatStart: dayHeatStart,
        heatDelta: roundTo(dayHeatEnd - dayHeatStart, 1),
        suspicionDelta: roundTo(daySuspEnd - daySuspStart, 1),
        loyaltyDelta: dayLoyaltyEnd - dayLoyaltyStart,
        rpDelta: dayRpEnd - dayRpStart,
        cashFactors,
        heatFactors,
        ...(flags.length > 0 ? { riskFlags: Array.from(new Set(flags)) } : {}),
      });
    };

    const worldMarketCtx = buildWorldMarketContext(current, current.cityId);
    const pRes = generateCityPrices(
      current.cityId,
      current.saturation,
      current.prices,
      current.prngState,
      current.difficulty,
      false,
      current.thirst,
      current.mapEvents,
      current.gang,
      current.reputation?.rank ?? 1,
      worldMarketCtx
    );
    current = { ...current, prices: pRes.prices, prngState: pRes.nextPrng };

    if (
      current.gameMode !== 'domination' &&
      current.victoryGoal &&
      current.victoryGoal !== 'open'
    ) {
      const goalStatus = evaluateVictoryGoalStatus(current, actorId);
      if (goalStatus.won || goalStatus.lost) {
        current = {
          ...current,
          gameOver: true,
          victory: goalStatus.won,
          endReasonAr: goalStatus.reasonAr,
          endReasonEn: goalStatus.reasonEn,
        };
        commitDaySnapshot();
        break;
      }
    }

    if (current.maxDays !== null && current.day >= current.maxDays) {
      if (pendingArrival) {
        current = appendLog(
          current,
          'info',
          `وصلت إلى ${pendingArrival.nameAr}${pendingArrival.bribed ? ' (بعد رشوة الجمارك)' : ''}.`,
          `Arrived in ${pendingArrival.nameEn}${pendingArrival.bribed ? ' (customs bribed)' : ''}.`
        );
        pendingArrival = null;
      }
      const chosenGoal = current.victoryGoal || 'open';
      if (chosenGoal !== 'open' && current.gameMode !== 'domination') {
        const finalEval = evaluateVictoryGoalStatus(current, actorId);
        current = {
          ...current,
          gameOver: true,
          victory: finalEval.won,
          endReasonAr: finalEval.won
            ? finalEval.reasonAr
            : `انتهت مدة الجولة (${current.maxDays} يوم) قبل إتمام هدف الفوز المختار (${finalEval.labelAr}).`,
          endReasonEn: finalEval.won
            ? finalEval.reasonEn
            : `Time expired (${current.maxDays}d) before completing your chosen Victory Goal (${finalEval.labelEn}).`,
        };
      } else {
        current = {
          ...current,
          gameOver: true,
          victory: true,
          endReasonAr: `أنهيت مدة الجولة (${current.maxDays} يوم) بنجاح!`,
          endReasonEn: `You completed the ${current.maxDays}-day run!`,
        };
      }
      commitDaySnapshot();
      break;
    }

    if (pendingCustomsIntercept && i === safeDays - 1) {
      const ci = pendingCustomsIntercept;
      pendingCustomsIntercept = null;
      pendingArrival = null;
      const interceptRaid = createRaidEncounter(
        current,
        ci.agency,
        `كمين جمارك مشدد أثناء العبور إلى ${ci.targetNameAr}!`,
        `Heavy customs interception while crossing into ${ci.targetNameEn}!`,
        actorId
      );
      current = appendLog(
        { ...current, activeRaid: interceptRaid },
        'danger',
        `إنذار أحمر! تم إيقافك في جمارك ${ci.targetNameAr}.`,
        `RED ALERT! Intercepted at ${ci.targetNameEn} customs.`
      );
      commitDaySnapshot(['raid']);
      break;
    }

    if (layingLowToday) {
      const remLayLow = Math.max(0, heatOpsNorm.layingLowDaysLeft - 1);
      current = {
        ...current,
        heatOps: {
          ...heatOpsNorm,
          layingLowDaysLeft: remLayLow,
          goDarkImmediateDropped: remLayLow === 0 ? 0 : heatOpsNorm.goDarkImmediateDropped,
        },
      };
      if (remLayLow === 0) {
        current = appendLog(
          current,
          'success',
          `انتهت فترة الاختفاء في المخبأ السري! عدت للشارع بحرارة ${Math.round(current.heat)}%.`,
          `Safe House Lay-Low completed! Back on the streets at ${Math.round(current.heat)}% Heat.`
        );
      }
    }

    if (pendingArrival !== null) {
      commitDaySnapshot();
      continue;
    }

    if (current.council.electionPending) {
      commitDaySnapshot();
      break;
    }

    const auditRes = resolveTaxAuditStage(current, diff, actorId);
    current = auditRes.state;
    taxAuditActualFine = auditRes.taxAuditActualFine;
    taxAuditHeatGain = auditRes.taxAuditHeatGain;
    if (auditRes.triggered) {
      commitDaySnapshot(['tax_audit']);
      break;
    }

    const raidRes = resolveNightlyRaidStage(
      current,
      preCoolHeat,
      isInTransitToday,
      layingLowToday,
      diff,
      actorId
    );
    current = raidRes.state;
    if (raidRes.triggered) {
      commitDaySnapshot(['raid']);
      break;
    }

    current = reconcileReputationRank(current, actorId);
    current = checkBankruptcy(current, actorId);
    commitDaySnapshot();
    if (current.gameOver) {
      break;
    }
    const newUltId = current.warfare?.pendingUltimatum?.id ?? null;
    const newPetId = current.syndicateWorld?.pendingPetition?.id ?? null;
    if ((newUltId && newUltId !== prevUltId) || (newPetId && newPetId !== prevPetId)) {
      break;
    }
  }

  if (!current.gameOver) {
    current = reconcileReputationRank(current, actorId);
    current = checkBankruptcy(current, actorId);
  }

  return current;
}
