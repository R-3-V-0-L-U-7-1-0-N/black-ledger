import {
  COMMODITIES,
  getCommodityCityPriceMult,
  getCommodityCityVolumeScale,
} from '../data/commodities';
import { CITY_MAP } from '../data/cities';
import { getDistributionDemandBoost } from '../data/upgrades';
import { getCouncilMarketModifiers } from './councilDecrees';
import { clamp, getDifficultyConfig, roundTo, safeFinite, safeNonNeg } from './mathGuards';
import { MONOPOLY_CONFIG, WorldMarketContext } from './monopoly';
import { nextRand } from './prng';
import {
  City,
  Commodity,
  DifficultyLevel,
  GameState,
  GlobalMapEvent,
  MarketItemStatus,
  MarketPriceEntry,
} from './types';
import { getCityMarketEventModifiers } from './worldEvents';

/** Named pricing, thirst, and equilibrium policy constants (zero magic numbers). */
export const MARKET_PRICING_CONSTANTS = {
  thirstBands: { low: 25, mid: 50, high: 75, lowBonus: 0.35, midBonus: 0.5, highBonus: 0.75 },
  accessRankMin: 1,
  accessRankMax: 10,
  accessPerRankStep: 0.08,
  equilibrium: {
    dryRatio: 2.5,
    dryPriceMult: 1.18,
    minRatio: 0.25,
    maxRatio: 4.0,
    minPriceMult: 0.84,
    maxPriceMult: 1.24,
    elasticityExponent: 0.16,
    deficitRatio: 1.25,
    oversupplyRatio: 0.78,
  },
  status: {
    sourceSpecialtyMult: 0.72,
    surplusMaxCityMult: 1.25,
    surplusMaxThirst: 35,
    highRiskHeatFactor: 1.3,
    highRiskBasePrice: 900,
    starterMaxPrice: 120,
    forcedShortageThirst: 55,
    crackdownProbSpecialty: 0.06,
    crackdownProbHighRisk: 0.2,
    crackdownProbNormal: 0.11,
    shortageProb: 0.15,
    surplusProbSpecialty: 0.2,
    surplusProbNormal: 0.14,
    physicalShortageIndex: 0.55,
  },
  volume: {
    highAffinitySupplyMult: 1.55,
    lowAffinitySupplyMult: 0.55,
    highAffinityDemandMult: 1.45,
    lowAffinityDemandMult: 0.5,
    supplyLowMultThreshold: 1.4,
    demandHighMultThreshold: 1.35,
    dominantStockMult: 0.8,
    thirstStockFloor: 0.18,
    thirstStockSlope: 0.82,
    stockNoiseBase: 0.75,
    stockNoiseSpan: 0.5,
    shortageStockMult: 0.35,
    surplusStockMult: 1.85,
    minNonCrackdownStock: 2,
    demandNoiseBase: 0.78,
    demandNoiseSpan: 0.48,
    surplusDemandMult: 0.62,
    shortageDemandMult: 1.38,
    satDemandThreshold: 0.15,
    satDemandFloor: 0.35,
    substitutionThirst: 65,
    substitutionEscapeSpan: 35,
    substitutionMaxDrop: 0.35,
    substitutionFloor: 0.6,
    substitutionAltBoost: 1.25,
    minDemand: 4,
    surplusMacroRatioCap: 0.72,
    shortageMacroRatioFloor: 1.4,
    surplusPlayerRatioCap: 0.88,
  },
  price: {
    noiseDampening: 0.72,
    satPriceFloor: 0.32,
    crackdownMult: 1.12,
    shortageThirstyMult: 1.05,
    shortageNormalMult: 1.14,
    shortageRefFloor: 1.15,
    surplusMult: 0.86,
    surplusRefCap: 0.84,
    minPrice: 5,
    coherenceDeficitFloor: 0.99,
    coherenceOversupplyCap: 1.01,
    trendSurplusDownThreshold: 0.995,
    trendHotUpThreshold: 0.99,
    trendHotThirst: 45,
    trendNormalUpThreshold: 1.015,
    trendNormalDownThreshold: 0.985,
  },
} as const;

export function getThirstPriceMultiplier(thirst: number): number {
  const b = MARKET_PRICING_CONSTANTS.thirstBands;
  const t = clamp(thirst, 0, 100);
  if (t < b.low) return 1.0;
  if (t < b.mid) return 1.0 + ((t - b.low) / b.low) * b.lowBonus;
  if (t < b.high) return 1.0 + b.lowBonus + ((t - b.mid) / b.low) * b.midBonus;
  return 1.0 + b.lowBonus + b.midBonus + ((t - b.high) / b.low) * b.highBonus;
}

export function getSyndicateMarketAccessMult(rank: number = 1): number {
  const clamped = Math.floor(
    clamp(
      safeFinite(rank, MARKET_PRICING_CONSTANTS.accessRankMin),
      MARKET_PRICING_CONSTANTS.accessRankMin,
      MARKET_PRICING_CONSTANTS.accessRankMax
    )
  );
  return Number((1 + (clamped - 1) * MARKET_PRICING_CONSTANTS.accessPerRankStep).toFixed(2));
}

export interface SupplyDemandPressure {
  ratio: number;
  priceMult: number;
  state: 'deficit' | 'balanced' | 'oversupply';
}

export function getSupplyDemandPressure(
  stock: number,
  demand: number
): SupplyDemandPressure {
  const eq = MARKET_PRICING_CONSTANTS.equilibrium;
  const safeStock = safeNonNeg(stock);
  if (safeStock <= 0) {
    return { ratio: eq.dryRatio, priceMult: eq.dryPriceMult, state: 'deficit' };
  }
  const safeDemand = Math.max(1, safeNonNeg(demand, 1));
  const ratio = Number((safeDemand / safeStock).toFixed(2));
  const clampedRatio = clamp(ratio, eq.minRatio, eq.maxRatio);
  const rawMult = Math.exp(Math.log(clampedRatio) * eq.elasticityExponent);
  const priceMult = Number(clamp(rawMult, eq.minPriceMult, eq.maxPriceMult).toFixed(3));
  const state: SupplyDemandPressure['state'] =
    ratio >= eq.deficitRatio
      ? 'deficit'
      : ratio <= eq.oversupplyRatio
      ? 'oversupply'
      : 'balanced';
  return { ratio, priceMult, state };
}

function rollCommodityMarketStatus(
  c: Commodity,
  cityMult: number,
  thirst: number,
  rStatusValue: number,
  protectStarter: boolean,
  physicalSupplyIndex?: number
): MarketItemStatus {
  const st = MARKET_PRICING_CONSTANTS.status;
  let status: MarketItemStatus = 'normal';

  if (!protectStarter) {
    if (thirst >= st.forcedShortageThirst) {
      status = 'shortage';
    } else {
      const isSourceSpecialty = cityMult <= st.sourceSpecialtyMult;
      const canHaveSurplus = cityMult <= st.surplusMaxCityMult && thirst < st.surplusMaxThirst;
      const isHighRiskItem = c.heatFactor >= st.highRiskHeatFactor || c.basePrice >= st.highRiskBasePrice;
      const crackdownProb = isSourceSpecialty
        ? st.crackdownProbSpecialty
        : isHighRiskItem
        ? st.crackdownProbHighRisk
        : st.crackdownProbNormal;
      const surplusProb = canHaveSurplus
        ? isSourceSpecialty
          ? st.surplusProbSpecialty
          : st.surplusProbNormal
        : 0;

      if (rStatusValue < crackdownProb) {
        status = 'crackdown';
      } else if (rStatusValue < crackdownProb + st.shortageProb) {
        status = 'shortage';
      } else if (rStatusValue < crackdownProb + st.shortageProb + surplusProb) {
        status = 'surplus';
      }
    }
  }

  if (
    physicalSupplyIndex !== undefined &&
    physicalSupplyIndex <= st.physicalShortageIndex &&
    status === 'normal' &&
    !protectStarter
  ) {
    status = 'shortage';
  }
  return status;
}

function computeCommodityVolume(params: {
  c: Commodity;
  city: City;
  cityMult: number;
  sat: number;
  thirst: number;
  status: MarketItemStatus;
  rQtyValue: number;
  accessMult: number;
  runnerDemandMult: number;
  diffStockMult: number;
  diffDemandMult: number;
  evStockMult: number;
  evDemandMult: number;
  physStockMult: number;
  dominantStockMult: number;
  councilStockMult: number;
  categoryLocked: boolean;
  thirstyCategories: Set<string>;
}): { maxStock: number; macroDemand: number; maxDemand: number } {
  const v = MARKET_PRICING_CONSTANTS.volume;
  const st = MARKET_PRICING_CONSTANTS.status;
  const { c, city, cityMult, sat, thirst, status, rQtyValue } = params;

  const stockVolScale = getCommodityCityVolumeScale(c.id, city.id, city.type, 'stock');
  const demandVolScale = getCommodityCityVolumeScale(c.id, city.id, city.type, 'demand');
  const supplyAffinity =
    cityMult <= st.sourceSpecialtyMult
      ? v.highAffinitySupplyMult
      : cityMult >= v.supplyLowMultThreshold
      ? v.lowAffinitySupplyMult
      : 1.0;
  const demandAffinity =
    cityMult >= v.demandHighMultThreshold
      ? v.highAffinityDemandMult
      : cityMult <= st.sourceSpecialtyMult
      ? v.lowAffinityDemandMult
      : 1.0;

  const thirstStockFactor = Math.max(v.thirstStockFloor, 1 - (thirst / 100) * v.thirstStockSlope);
  let rawStock =
    city.marketCapacity *
    stockVolScale *
    params.accessMult *
    supplyAffinity *
    params.diffStockMult *
    thirstStockFactor *
    params.evStockMult *
    params.physStockMult *
    params.dominantStockMult *
    params.councilStockMult *
    (v.stockNoiseBase + rQtyValue * v.stockNoiseSpan);

  if (status === 'crackdown') rawStock = 0;
  else if (status === 'shortage') rawStock *= v.shortageStockMult;
  else if (status === 'surplus') rawStock *= v.surplusStockMult;

  const maxStock = status === 'crackdown' ? 0 : Math.max(v.minNonCrackdownStock, Math.round(rawStock));

  let macroRawDemand =
    city.marketCapacity *
    demandVolScale *
    params.accessMult *
    demandAffinity *
    params.diffDemandMult *
    params.evDemandMult *
    (v.demandNoiseBase + (1 - rQtyValue) * v.demandNoiseSpan);

  if (status === 'surplus') macroRawDemand *= v.surplusDemandMult;
  if (status === 'shortage') macroRawDemand *= v.shortageDemandMult;
  if (sat > v.satDemandThreshold) macroRawDemand *= Math.max(v.satDemandFloor, 1 - sat);

  if (thirst >= v.substitutionThirst && !params.categoryLocked) {
    const escapeFactor =
      1 - ((thirst - v.substitutionThirst) / v.substitutionEscapeSpan) * v.substitutionMaxDrop;
    macroRawDemand *= Math.max(v.substitutionFloor, escapeFactor);
  } else if (
    params.thirstyCategories.has(c.category) &&
    thirst < st.surplusMaxThirst &&
    !params.categoryLocked
  ) {
    macroRawDemand *= v.substitutionAltBoost;
  }

  let macroDemand = Math.max(v.minDemand, Math.round(macroRawDemand));
  if (status === 'surplus' && maxStock > 0) {
    macroDemand = Math.max(v.minDemand, Math.min(macroDemand, Math.round(maxStock * v.surplusMacroRatioCap)));
  } else if (status === 'shortage' && maxStock > 0) {
    macroDemand = Math.max(macroDemand, Math.round(maxStock * v.shortageMacroRatioFloor));
  }

  let maxDemand = Math.max(v.minDemand, Math.round(macroDemand * params.runnerDemandMult));
  if (status === 'surplus' && maxStock > 0) {
    const surplusCap = Math.max(macroDemand, Math.round(maxStock * v.surplusPlayerRatioCap));
    maxDemand = Math.min(maxDemand, surplusCap);
  }

  return { maxStock, macroDemand, maxDemand };
}

function computeCommodityPriceAndTrend(params: {
  c: Commodity;
  city: City;
  cityMult: number;
  sat: number;
  thirst: number;
  status: MarketItemStatus;
  pressure: SupplyDemandPressure;
  rPriceValue: number;
  evPriceMult: number;
  physPriceMult: number;
  bottleneckMult: number;
  councilPriceMult: number;
  prevEntry?: MarketPriceEntry;
}): { price: number; prevPrice: number; trend: 'up' | 'down' | 'flat' } {
  const pr = MARKET_PRICING_CONSTANTS.price;
  const st = MARKET_PRICING_CONSTANTS.status;
  const v = MARKET_PRICING_CONSTANTS.volume;
  const { c, city, cityMult, sat, thirst, status, pressure, prevEntry } = params;

  const volMult = city.traits?.volatilityMult ?? 1.0;
  const swing = (params.rPriceValue * 2 - 1) * c.volatility * volMult * pr.noiseDampening;
  const satFactor = Math.max(pr.satPriceFloor, 1 - sat);
  const thirstMult = getThirstPriceMultiplier(thirst);

  let rawPrice =
    c.basePrice *
    cityMult *
    satFactor *
    thirstMult *
    params.evPriceMult *
    pressure.priceMult *
    params.physPriceMult *
    params.bottleneckMult *
    params.councilPriceMult *
    (1 + swing);

  const localRefPrice = c.basePrice * cityMult;
  if (status === 'crackdown') {
    rawPrice *= pr.crackdownMult;
  } else if (status === 'shortage') {
    rawPrice = Math.max(
      rawPrice * (thirst >= st.forcedShortageThirst ? pr.shortageThirstyMult : pr.shortageNormalMult),
      localRefPrice * pr.shortageRefFloor
    );
  } else if (status === 'surplus') {
    rawPrice = Math.min(rawPrice * pr.surplusMult, localRefPrice * pr.surplusRefCap);
  }

  const prevPrice = prevEntry?.price ?? Math.max(pr.minPrice, Math.round(rawPrice));
  if (prevEntry) {
    if (pressure.state === 'deficit' && status !== 'surplus' && sat <= v.satDemandThreshold && rawPrice < prevPrice) {
      rawPrice = Math.max(rawPrice, prevPrice * pr.coherenceDeficitFloor);
    } else if (
      pressure.state === 'oversupply' &&
      status !== 'shortage' &&
      status !== 'crackdown' &&
      thirst < MARKET_PRICING_CONSTANTS.thirstBands.low &&
      rawPrice > prevPrice
    ) {
      rawPrice = Math.min(rawPrice, prevPrice * pr.coherenceOversupplyCap);
    }
  }

  const price = Math.max(pr.minPrice, Math.round(rawPrice));
  let trend: 'up' | 'down' | 'flat' = 'flat';
  if (status === 'surplus') {
    trend = price < prevPrice * pr.trendSurplusDownThreshold ? 'down' : 'flat';
  } else if (status === 'shortage' || status === 'crackdown' || thirst >= pr.trendHotThirst) {
    trend = price >= prevPrice * pr.trendHotUpThreshold ? 'up' : 'flat';
  } else if (price > prevPrice * pr.trendNormalUpThreshold) {
    trend = 'up';
  } else if (price < prevPrice * pr.trendNormalDownThreshold) {
    trend = pressure.state === 'deficit' && sat <= v.satDemandThreshold ? 'flat' : 'down';
  }

  return { price, prevPrice, trend };
}

export function generateCityPrices(
  cityId: string,
  saturationMap: GameState['saturation'],
  prevPrices: Record<string, MarketPriceEntry> | null,
  prngState: number,
  difficulty: DifficultyLevel = 'medium',
  isDayOne: boolean = false,
  thirstMap?: Record<string, Record<string, number>>,
  mapEvents?: GlobalMapEvent[],
  gang?: GameState['gang'],
  syndicateRank: number = 1,
  worldMarketCtx?: WorldMarketContext
): { prices: Record<string, MarketPriceEntry>; nextPrng: number } {
  const city = CITY_MAP[cityId] || CITY_MAP.bronx;
  const diff = getDifficultyConfig(difficulty);
  const citySat = saturationMap?.[cityId] || {};
  const cityThirst = thirstMap?.[cityId] || {};
  const prices: Record<string, MarketPriceEntry> = {};
  let rng = prngState;

  const accessMult = getSyndicateMarketAccessMult(syndicateRank);
  const runnerDemandMult = 1 + getDistributionDemandBoost(gang);
  const thirstyCategories = new Set<string>();
  for (const c of COMMODITIES) {
    if (safeNonNeg(cityThirst[c.id]) >= MARKET_PRICING_CONSTANTS.volume.substitutionThirst) {
      thirstyCategories.add(c.category);
    }
  }

  for (const c of COMMODITIES) {
    // Preserve exact deterministic PRNG draw order: rPrice -> rStatus -> rQty
    const rPrice = nextRand(rng);
    rng = rPrice.nextState;
    const rStatus = nextRand(rng);
    rng = rStatus.nextState;
    const rQty = nextRand(rng);
    rng = rQty.nextState;

    const cityMult = getCommodityCityPriceMult(city, c.id);
    const sat = safeFinite(citySat[c.id], 0);
    const thirst = Math.round(clamp(cityThirst[c.id] ?? 0, 0, 100));
    const evMod = getCityMarketEventModifiers(mapEvents, cityId, c.id);
    const phys = worldMarketCtx?.physicalSupply?.[c.id];
    const councilMod = getCouncilMarketModifiers(
      worldMarketCtx?.council,
      cityId,
      c.id,
      c.category,
      worldMarketCtx?.currentDay ?? 1
    );
    const protectStarter =
      isDayOne && cityId === 'bronx' && c.basePrice <= MARKET_PRICING_CONSTANTS.status.starterMaxPrice;

    const status = rollCommodityMarketStatus(
      c,
      cityMult,
      thirst,
      rStatus.value,
      protectStarter,
      phys?.supplyIndex
    );

    const { maxStock, macroDemand, maxDemand } = computeCommodityVolume({
      c,
      city,
      cityMult,
      sat,
      thirst,
      status,
      rQtyValue: rQty.value,
      accessMult,
      runnerDemandMult,
      diffStockMult: diff.stockMult,
      diffDemandMult: diff.demandMult,
      evStockMult: evMod.stockMult,
      evDemandMult: evMod.demandMult,
      physStockMult: phys ? phys.stockMult : 1.0,
      dominantStockMult: worldMarketCtx?.dominantCommodities?.has(c.id)
        ? MARKET_PRICING_CONSTANTS.volume.dominantStockMult
        : 1.0,
      councilStockMult: councilMod.stockMult,
      categoryLocked: Boolean(worldMarketCtx?.lockedCategories?.has(c.category)),
      thirstyCategories,
    });

    const pressure = getSupplyDemandPressure(maxStock, macroDemand);
    const hasSourceBottleneck = Boolean(
      worldMarketCtx?.sourceBottlenecks?.[c.id] &&
        (city.type === 'luxury' || city.type === 'hub')
    );
    const bottleneckMult = hasSourceBottleneck
      ? 1 + MONOPOLY_CONFIG.sourceBottleneckPriceBonus
      : 1.0;

    const { price, prevPrice, trend } = computeCommodityPriceAndTrend({
      c,
      city,
      cityMult,
      sat,
      thirst,
      status,
      pressure,
      rPriceValue: rPrice.value,
      evPriceMult: evMod.priceMult,
      physPriceMult: phys ? phys.priceMult : 1.0,
      bottleneckMult,
      councilPriceMult: councilMod.priceMult,
      prevEntry: prevPrices?.[c.id],
    });

    prices[c.id] = {
      price,
      prevPrice,
      saturation: roundTo(sat, 3),
      thirst,
      trend,
      stock: maxStock,
      maxStock,
      demand: maxDemand,
      maxDemand,
      status,
    };
  }

  return { prices, nextPrng: rng };
}
