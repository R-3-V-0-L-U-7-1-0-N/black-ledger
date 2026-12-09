import { COMMODITY_MAP, getEffectiveItemMarketCap } from '../data/commodities';
import { CITY_MAP } from '../data/cities';
import {
  CARGO_UPGRADES,
  FRONT_UPGRADES,
  RUNNER_RANKS,
  RUNNER_TIERS,
  STASH_HOUSE_TIERS,
  getSyndicateCustomsCover,
  normalizeGangState,
} from '../data/upgrades';
import { getTotalBankCreditOwed } from './bankingOverhaul';
import { getCouncilCustomsModifiers } from './councilDecrees';
import {
  clamp,
  getDifficultyConfig,
  roundTo,
  safeDivide,
  safeFinite,
  safeNonNeg,
} from './mathGuards';
import { GameState } from './types';
import { getPlayerUnderworldAlignment } from './underworld';
import {
  MOLE_NETWORK_CONFIG,
  getAgencySuppression,
  getPlayerWantedStars,
  getWantedCustomsBonus,
  isMoleCustomsCorridorActive,
  isWantedNoFlyActive,
} from './wanted';
import { getCityCustomsEventModifiers } from './worldEvents';

export {
  MARKET_PRICING_CONSTANTS,
  generateCityPrices,
  getSupplyDemandPressure,
  getSyndicateMarketAccessMult,
  getThirstPriceMultiplier,
} from './marketPricing';
export type { SupplyDemandPressure } from './marketPricing';

/** Named market, valuation, saturation, masking, and customs constants (zero magic numbers). */
export const MARKET_CONSTANTS = {
  brokerTaxMax: 0.28,
  calmInfamyTaxScale: 0.5,
  defaultCargoCapacity: 100,
  liquidationEquityRatio: 0.55,
  precursorConservativeValue: 200,
  saturationCapMultiplier: 2.2,
  saturationMaxAbs: 0.65,
  saturationDailyRetention: 0.86,
  saturationPruneEpsilon: 0.005,
  routeHeatBaseDailyDecay: 3,
  masking: {
    hotCustomsFactorMin: 1.0,
    minDecoyWeight: 40,
    minDecoyRatio: 2.5,
    baseReduction: 0.12,
    maxReduction: 0.2,
    ratioRampSpan: 1.5,
    bribeReductionShare: 0.5,
  },
  customs: {
    valueWeight: 0.6,
    peakWeight: 0.25,
    cargoWeight: 0.15,
    originRiskScale: 0.72,
    weightPenaltyDivisor: 350,
    weightPenaltyScale: 0.16,
    weightPenaltyCap: 0.32,
    heatPenaltyScale: 0.25,
    routeHeatScale: 0.006,
    routePenaltyCap: 0.4,
    airportWeightThreshold: 120,
    airportPenalty: 0.16,
    minCoverFloor: 0.2,
    bribeRiskMult: 0.45,
    minRisk: 0.03,
    maxRisk: 0.95,
    bribeRouteHeatScale: 0.015,
    bribeValueCutRate: 0.042,
    bribeTravelCostScale: 0.85,
    bribeWeightRate: 16,
    bribeMinCost: 1000,
    bribeRoundStep: 100,
  },
} as const;

const MASKING_DECOY_IDS = new Set<string>([
  'weed',
  'hashish',
  'spice',
  'xanax',
  'codeine',
  'shrooms',
]);

const HEAVY_AIRPORT_CITY_IDS = new Set<string>(['schiphol', 'hongkong']);

export function getRouteKey(cityA: string, cityB: string): string {
  return [cityA, cityB].sort().join('__');
}

export interface HeatTierEffects {
  tier: 'calm' | 'watched' | 'hunted' | 'most_wanted';
  customsBonus: number;
  bribeMult: number;
  brokerTax: number;
  internationalBlocked: boolean;
}

const HEAT_EFFECT_TIERS: readonly { minHeat: number; fx: HeatTierEffects }[] = [
  {
    minHeat: 80,
    fx: { tier: 'most_wanted', customsBonus: 0.28, bribeMult: 1.75, brokerTax: 0.16, internationalBlocked: true },
  },
  {
    minHeat: 60,
    fx: { tier: 'hunted', customsBonus: 0.18, bribeMult: 1.4, brokerTax: 0.1, internationalBlocked: false },
  },
  {
    minHeat: 35,
    fx: { tier: 'watched', customsBonus: 0.08, bribeMult: 1.2, brokerTax: 0, internationalBlocked: false },
  },
];

const CALM_HEAT_EFFECTS: HeatTierEffects = {
  tier: 'calm',
  customsBonus: 0,
  bribeMult: 1.0,
  brokerTax: 0,
  internationalBlocked: false,
};

export function getHeatEffects(heat: number): HeatTierEffects {
  const h = safeNonNeg(heat);
  for (const entry of HEAT_EFFECT_TIERS) {
    if (h >= entry.minHeat) return { ...entry.fx };
  }
  return { ...CALM_HEAT_EFFECTS };
}

export function isCrossBorderRoute(fromCityId: string, toCityId: string): boolean {
  const current = CITY_MAP[fromCityId];
  const target = CITY_MAP[toCityId];
  if (!current || !target) return false;
  return Boolean(current.isInternational || target.isInternational);
}

export function getEffectiveBrokerTax(state: GameState): number {
  const heatTax = getHeatEffects(state.heat).brokerTax;
  const rawUwDelta = safeFinite(getPlayerUnderworldAlignment(state).brokerTaxDelta, 0);
  const uwDelta =
    heatTax === 0 && rawUwDelta > 0 ? rawUwDelta * MARKET_CONSTANTS.calmInfamyTaxScale : rawUwDelta;
  return clamp(Number((heatTax + uwDelta).toFixed(3)), 0, MARKET_CONSTANTS.brokerTaxMax);
}

export function doesCustomsBribeApply(state: GameState, targetCityId: string): boolean {
  if (!isCrossBorderRoute(state.cityId, targetCityId)) return false;
  if (getCargoUsed(state.inventory) > 0) return true;
  const heatFx = getHeatEffects(state.heat);
  return (heatFx.internationalBlocked || isWantedNoFlyActive(state)) && !state.gang.hasFakePassport;
}

export function getCargoUsed(inventory: GameState['inventory']): number {
  let used = 0;
  for (const [id, item] of Object.entries(inventory || {})) {
    const qty = safeNonNeg(item?.qty);
    const com = COMMODITY_MAP[id];
    if (qty > 0 && com) {
      used += qty * com.weight;
    }
  }
  return roundTo(used, 2);
}

export function getCargoCapacity(state: GameState): number {
  const baseCap = CARGO_UPGRADES[state.cargoLevel]?.capacity ?? MARKET_CONSTANTS.defaultCargoCapacity;
  const norm = normalizeGangState(state.gang);
  const tierMult = RUNNER_TIERS[norm.runnerTier - 1]?.multiplier ?? 1.0;

  let rankCargo = 0;
  for (const r of RUNNER_RANKS) {
    rankCargo += safeNonNeg(norm.runnerUnits[r.id]) * r.cargoBonus;
  }

  return baseCap + Math.round(rankCargo * tierMult);
}

function computeInventoryEquity(state: GameState): number {
  let total = 0;
  for (const [id, item] of Object.entries(state.inventory || {})) {
    const qty = safeNonNeg(item?.qty);
    if (qty <= 0) continue;
    const price = safeNonNeg(state.prices?.[id]?.price ?? COMMODITY_MAP[id]?.basePrice);
    const purity = safeNonNeg(item.purity, 1) || 1;
    total += qty * price * purity;
  }
  return total;
}

function computeAssetsEquity(state: GameState): number {
  let total = 0;
  for (const a of state.assets || []) {
    total += Math.round(safeNonNeg(a.investedCapEx) * MARKET_CONSTANTS.liquidationEquityRatio);
    const storedQty = safeNonNeg(a.storedQty);
    if (storedQty > 0) {
      const bp = safeNonNeg(COMMODITY_MAP[a.commodityId]?.basePrice ?? a.storedAvgCost);
      const purity = safeNonNeg(a.storedPurity, 1) || 1;
      total += Math.round(storedQty * bp * purity);
    }
  }
  return total;
}

function computeStashEquity(state: GameState): number {
  let total = 0;
  for (const house of Object.values(state.stashHouses || {})) {
    const isIntl = Boolean(CITY_MAP[house.cityId]?.isInternational);
    const lvl = Math.floor(clamp(house.level || 0, 0, STASH_HOUSE_TIERS.length));
    let investedCapEx = 0;
    for (let t = 0; t < lvl; t++) {
      investedCapEx += isIntl ? STASH_HOUSE_TIERS[t].intlCost : STASH_HOUSE_TIERS[t].localCost;
    }
    total += Math.round(investedCapEx * MARKET_CONSTANTS.liquidationEquityRatio);

    for (const [cid, item] of Object.entries(house.items || {})) {
      const qty = safeNonNeg(item?.qty);
      if (qty <= 0) continue;
      const refPrice =
        house.cityId === state.cityId
          ? safeNonNeg(state.prices?.[cid]?.price ?? COMMODITY_MAP[cid]?.basePrice)
          : safeNonNeg(COMMODITY_MAP[cid]?.basePrice);
      const purity = safeNonNeg(item.purity, 1) || 1;
      total += Math.round(qty * refPrice * purity);
    }
  }
  return total;
}

function computeListingsEquity(state: GameState, actorId: string): number {
  let total = 0;
  for (const l of state.wholesaleListings || []) {
    if (
      l.isHuman &&
      (l.sellerId === actorId || (actorId === 'player' && l.sellerId === 'self')) &&
      safeNonNeg(l.qty) > 0
    ) {
      total += Math.round(safeNonNeg(l.qty) * safeNonNeg(l.unitPrice));
    }
  }
  for (const gl of state.bulkMarket?.globalListings || []) {
    if (
      gl.isHuman &&
      (gl.sellerId === actorId || (actorId === 'player' && gl.sellerId === 'self')) &&
      safeNonNeg(gl.qty) > 0
    ) {
      if (gl.side === 'buy') {
        total += Math.round(safeNonNeg(gl.escrowCash, gl.qty * gl.unitPrice));
      } else {
        const refP =
          gl.originCityId === state.cityId
            ? safeNonNeg(state.prices?.[gl.commodityId]?.price ?? COMMODITY_MAP[gl.commodityId]?.basePrice)
            : safeNonNeg(COMMODITY_MAP[gl.commodityId]?.basePrice);
        const pur = safeNonNeg(gl.purity, 1) || 1;
        total += Math.round(safeNonNeg(gl.qty) * refP * pur);
      }
    }
  }
  return total;
}

export function getNetWorth(state: GameState, actorId: string = 'player'): number {
  const precursorValue = safeNonNeg(state.precursors) * MARKET_CONSTANTS.precursorConservativeValue;
  const cdTotal = (state.bank?.cds || []).reduce((sum, cd) => sum + safeNonNeg(cd.principal), 0);
  const bondTotal = (state.bank?.bonds || []).reduce((sum, b) => sum + safeNonNeg(b.principal), 0);
  const lendingEquity = Math.round(
    (state.bank?.lendingContracts || []).reduce((sum, l) => sum + safeNonNeg(l.principal) * 0.65, 0)
  );
  const bankCreditOwed = getTotalBankCreditOwed(state);

  return Math.round(
    safeFinite(state.dirtyCash) +
      safeFinite(state.cleanCash) +
      safeFinite(state.bank?.checking) +
      safeFinite(state.bank?.offshore) +
      cdTotal +
      bondTotal +
      lendingEquity +
      computeInventoryEquity(state) +
      computeAssetsEquity(state) +
      computeStashEquity(state) +
      computeListingsEquity(state, actorId) +
      precursorValue -
      safeNonNeg(state.debt) -
      bankCreditOwed
  );
}

export function applyTradeSaturation(
  saturationMap: GameState['saturation'],
  cityId: string,
  commodityId: string,
  deltaQty: number
): GameState['saturation'] {
  const city = CITY_MAP[cityId];
  if (!city || !Number.isFinite(deltaQty) || deltaQty === 0) return saturationMap;
  const citySat = { ...(saturationMap?.[cityId] || {}) };
  const current = safeFinite(citySat[commodityId], 0);

  const itemCap = getEffectiveItemMarketCap(city, commodityId, 'demand');
  const impact = safeDivide(deltaQty, itemCap * MARKET_CONSTANTS.saturationCapMultiplier, 0);
  const next = clamp(
    current + impact,
    -MARKET_CONSTANTS.saturationMaxAbs,
    MARKET_CONSTANTS.saturationMaxAbs
  );
  citySat[commodityId] = roundTo(next, 3);

  return {
    ...saturationMap,
    [cityId]: citySat,
  };
}

export function decayAllSaturation(
  saturationMap: GameState['saturation'],
  daysPassed: number
): GameState['saturation'] {
  const safeDays = safeNonNeg(daysPassed);
  if (safeDays === 0) return saturationMap || {};
  const factor = Math.pow(MARKET_CONSTANTS.saturationDailyRetention, safeDays);
  const next: GameState['saturation'] = {};

  for (const [cityId, items] of Object.entries(saturationMap || {})) {
    const nextCity: Record<string, number> = {};
    for (const [cid, val] of Object.entries(items || {})) {
      const decayed = safeFinite(val, 0) * factor;
      if (Math.abs(decayed) > MARKET_CONSTANTS.saturationPruneEpsilon) {
        nextCity[cid] = roundTo(decayed, 3);
      }
    }
    next[cityId] = nextCity;
  }

  return next;
}

export function decayRouteHeat(
  routeHeat: Record<string, number> | undefined,
  daysPassed: number,
  bonusDecayPerDay: number = 0
): Record<string, number> {
  if (!routeHeat) return {};
  const safeDays = safeNonNeg(daysPassed);
  const perDay = MARKET_CONSTANTS.routeHeatBaseDailyDecay + safeNonNeg(bonusDecayPerDay);
  const next: Record<string, number> = {};
  for (const [key, val] of Object.entries(routeHeat)) {
    const decayed = Math.max(0, safeNonNeg(val) - perDay * safeDays);
    if (decayed > 0) next[key] = decayed;
  }
  return next;
}

export interface CargoMaskingAssessment {
  active: boolean;
  reductionFrac: number;
  reductionPct: number;
  hotWeight: number;
  decoyWeight: number;
  requiredDecoyWeight: number;
}

export function getCargoMaskingAssessment(
  inventory: GameState['inventory']
): CargoMaskingAssessment {
  const mk = MARKET_CONSTANTS.masking;
  let hotWeight = 0;
  let decoyWeight = 0;

  for (const [id, slot] of Object.entries(inventory || {})) {
    const qty = safeNonNeg(slot?.qty);
    const com = COMMODITY_MAP[id];
    if (qty <= 0 || !com) continue;
    const w = qty * com.weight;
    if (com.customsFactor >= mk.hotCustomsFactorMin) hotWeight += w;
    else if (MASKING_DECOY_IDS.has(id)) decoyWeight += w;
  }

  hotWeight = roundTo(hotWeight, 1);
  decoyWeight = roundTo(decoyWeight, 1);
  const requiredDecoyWeight =
    hotWeight > 0 ? Math.max(mk.minDecoyWeight, Math.round(hotWeight * mk.minDecoyRatio)) : 0;

  if (hotWeight <= 0 || decoyWeight < requiredDecoyWeight) {
    return {
      active: false,
      reductionFrac: 0,
      reductionPct: 0,
      hotWeight,
      decoyWeight,
      requiredDecoyWeight,
    };
  }

  const ratio = safeDivide(decoyWeight, Math.max(1, hotWeight), 0);
  const rawFrac = Math.min(
    mk.maxReduction,
    mk.baseReduction +
      Math.max(0, ratio - mk.minDecoyRatio) * ((mk.maxReduction - mk.baseReduction) / mk.ratioRampSpan)
  );
  const reductionFrac = roundTo(rawFrac, 3);
  return {
    active: true,
    reductionFrac,
    reductionPct: Math.round(reductionFrac * 100),
    hotWeight,
    decoyWeight,
    requiredDecoyWeight,
  };
}

function computeWeightedCustomsFactor(
  inventory: GameState['inventory'],
  cargoUsed: number
): number {
  const cu = MARKET_CONSTANTS.customs;
  let weightWeightedSum = 0;
  let valueWeightedSum = 0;
  let totalValue = 0;
  let peakFactor = 0;

  for (const [id, item] of Object.entries(inventory || {})) {
    const qty = safeNonNeg(item?.qty);
    const com = COMMODITY_MAP[id];
    if (qty <= 0 || !com) continue;
    const w = qty * com.weight;
    const purity = safeNonNeg(item.purity, 1) || 1;
    const v = qty * com.basePrice * purity;
    weightWeightedSum += w * com.customsFactor;
    valueWeightedSum += v * com.customsFactor;
    totalValue += v;
    if (com.customsFactor > peakFactor) peakFactor = com.customsFactor;
  }

  const weightAvg = safeDivide(weightWeightedSum, cargoUsed, 0);
  const valueAvg = totalValue > 0 ? safeDivide(valueWeightedSum, totalValue, weightAvg) : weightAvg;
  return valueAvg * cu.valueWeight + peakFactor * cu.peakWeight + weightAvg * cu.cargoWeight;
}

function computeCargoBaseValue(inventory: GameState['inventory']): number {
  let total = 0;
  for (const [id, item] of Object.entries(inventory || {})) {
    const qty = safeNonNeg(item?.qty);
    const com = COMMODITY_MAP[id];
    if (qty <= 0 || !com) continue;
    const purity = safeNonNeg(item.purity, 1) || 1;
    total += qty * com.basePrice * purity;
  }
  return total;
}

export function calculateCustomsRisk(
  state: GameState,
  targetCityId: string,
  withBribe: boolean,
  ignoreMoles: boolean = false
): number {
  if (!isCrossBorderRoute(state.cityId, targetCityId)) return 0;
  const cargoUsed = getCargoUsed(state.inventory);
  if (cargoUsed <= 0) return 0;

  const cu = MARKET_CONSTANTS.customs;
  const target = CITY_MAP[targetCityId];
  const current = CITY_MAP[state.cityId];
  if (!target || !current) return 0;

  const diff = getDifficultyConfig(state.difficulty);
  const heatFx = getHeatEffects(state.heat);
  const avgCustomsFactor = computeWeightedCustomsFactor(state.inventory, cargoUsed);

  const baseRisk = Math.max(target.customsBaseRisk, current.customsBaseRisk * cu.originRiskScale);
  const weightPenalty = Math.min(
    cu.weightPenaltyCap,
    (cargoUsed / cu.weightPenaltyDivisor) * cu.weightPenaltyScale
  );
  const wantedBonus = getWantedCustomsBonus(getPlayerWantedStars(state));
  const heatPenalty =
    (safeNonNeg(state.heat) / 100) * cu.heatPenaltyScale + heatFx.customsBonus + wantedBonus;
  const rHeat = safeNonNeg(state.routeHeat?.[getRouteKey(state.cityId, targetCityId)]);
  const routePenalty = Math.min(cu.routePenaltyCap, rHeat * cu.routeHeatScale);

  const isAirport = Boolean(target.traits?.heavyAirportPenalty || HEAVY_AIRPORT_CITY_IDS.has(targetCityId));
  const airportPenalty = isAirport && cargoUsed > cu.airportWeightThreshold ? cu.airportPenalty : 0;
  const evCustoms = getCityCustomsEventModifiers(state.mapEvents, targetCityId);
  const deaMoleSupp = ignoreMoles ? 0 : getAgencySuppression(state, 'customs_dea');
  const interpolMoleSupp = ignoreMoles ? 0 : getAgencySuppression(state, 'interpol');
  const moleCorridorMult =
    !ignoreMoles && isMoleCustomsCorridorActive(state)
      ? 1 - MOLE_NETWORK_CONFIG.customsCorridorRiskReduction
      : 1;

  let risk =
    (baseRisk + weightPenalty + heatPenalty + routePenalty + airportPenalty) *
    avgCustomsFactor *
    diff.customsRiskMult *
    evCustoms.riskMult *
    (1 - deaMoleSupp) *
    (1 - interpolMoleSupp * 0.45) *
    moleCorridorMult;

  const frontRed = FRONT_UPGRADES[state.frontLevel]?.customsReduction ?? 0;
  const cargoRed = CARGO_UPGRADES[state.cargoLevel]?.customsReduction ?? 0;
  const syndicateCover = getSyndicateCustomsCover(state.gang);
  risk *= Math.max(cu.minCoverFloor, 1 - frontRed - cargoRed - syndicateCover);

  const masking = getCargoMaskingAssessment(state.inventory);
  if (masking.active) risk *= 1 - masking.reductionFrac;

  const councilCustoms = getCouncilCustomsModifiers(state.council, state.cityId, targetCityId, state.day);
  if (councilCustoms.corridorActive) risk *= councilCustoms.riskMult;
  if (withBribe) risk *= cu.bribeRiskMult;

  return clamp(roundTo(risk, 2), cu.minRisk, cu.maxRisk);
}

export function getCustomsBribeCost(state: GameState, targetCityId: string): number {
  if (!doesCustomsBribeApply(state, targetCityId)) return 0;
  const target = CITY_MAP[targetCityId];
  if (!target) return 0;

  const cu = MARKET_CONSTANTS.customs;
  const cargoUsed = getCargoUsed(state.inventory);
  const cargoBaseValue = computeCargoBaseValue(state.inventory);
  const heatFx = getHeatEffects(state.heat);
  const rHeat = safeNonNeg(state.routeHeat?.[getRouteKey(state.cityId, targetCityId)]);
  const routeMult = 1 + rHeat * cu.bribeRouteHeatScale;

  const cityBribeMult = target.traits?.bribeCostMult ?? 1.0;
  const evCustoms = getCityCustomsEventModifiers(state.mapEvents, targetCityId);
  const syndicateBribeMult = 1 - getSyndicateCustomsCover(state.gang);
  const masking = getCargoMaskingAssessment(state.inventory);
  const maskingBribeMult = masking.active
    ? 1 - masking.reductionFrac * MARKET_CONSTANTS.masking.bribeReductionShare
    : 1.0;
  const councilCustoms = getCouncilCustomsModifiers(state.council, state.cityId, targetCityId, state.day);
  const interpolBribeMult = 1 - getAgencySuppression(state, 'interpol') * 0.45;
  const diff = getDifficultyConfig(state.difficulty);

  const valueCut = cargoBaseValue * cu.bribeValueCutRate;
  const base =
    (target.travelCost * cu.bribeTravelCostScale + cargoUsed * cu.bribeWeightRate + valueCut) *
    heatFx.bribeMult *
    routeMult *
    cityBribeMult *
    evCustoms.bribeMult *
    syndicateBribeMult *
    maskingBribeMult *
    councilCustoms.bribeMult *
    interpolBribeMult *
    diff.bribeCostMult;

  return Math.max(cu.bribeMinCost, Math.round(base / cu.bribeRoundStep) * cu.bribeRoundStep);
}
