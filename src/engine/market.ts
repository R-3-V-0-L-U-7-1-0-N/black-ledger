import { COMMODITIES, COMMODITY_MAP } from '../data/commodities';
import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  CARGO_UPGRADES,
  FRONT_UPGRADES,
  GANG_PRICES,
  RUNNER_TIERS,
} from '../data/upgrades';
import {
  DifficultyLevel,
  GameState,
  MarketItemStatus,
  MarketPriceEntry,
} from './types';
import { nextRand } from './prng';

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

export function getHeatEffects(heat: number): HeatTierEffects {
  if (heat >= 80) {
    return {
      tier: 'most_wanted',
      customsBonus: 0.28,
      bribeMult: 1.75,
      brokerTax: 0.16,
      internationalBlocked: true,
    };
  }
  if (heat >= 60) {
    return {
      tier: 'hunted',
      customsBonus: 0.18,
      bribeMult: 1.4,
      brokerTax: 0.1,
      internationalBlocked: false,
    };
  }
  if (heat >= 35) {
    return {
      tier: 'watched',
      customsBonus: 0.08,
      bribeMult: 1.2,
      brokerTax: 0,
      internationalBlocked: false,
    };
  }
  return {
    tier: 'calm',
    customsBonus: 0,
    bribeMult: 1.0,
    brokerTax: 0,
    internationalBlocked: false,
  };
}

export function isCrossBorderRoute(
  fromCityId: string,
  toCityId: string
): boolean {
  const current = CITY_MAP[fromCityId];
  const target = CITY_MAP[toCityId];
  if (!current || !target) return false;
  return Boolean(current.isInternational || target.isInternational);
}

export function doesCustomsBribeApply(
  state: GameState,
  targetCityId: string
): boolean {
  if (!isCrossBorderRoute(state.cityId, targetCityId)) return false;
  const cargoUsed = getCargoUsed(state.inventory);
  if (cargoUsed > 0) return true;
  // When empty-handed, only allow bribing if needed to bypass Heat 80%+ no-fly alert
  const heatFx = getHeatEffects(state.heat);
  return heatFx.internationalBlocked && !state.gang.hasFakePassport;
}

export function getCargoUsed(inventory: GameState['inventory']): number {
  let used = 0;
  for (const [id, item] of Object.entries(inventory)) {
    if (item.qty > 0 && COMMODITY_MAP[id]) {
      used += item.qty * COMMODITY_MAP[id].weight;
    }
  }
  return Math.round(used * 100) / 100;
}

export function getCargoCapacity(state: GameState): number {
  const baseCap = CARGO_UPGRADES[state.cargoLevel]?.capacity ?? 100;
  const tierIdx = Math.max(
    0,
    Math.min(RUNNER_TIERS.length - 1, (state.gang.runnerTier || 1) - 1)
  );
  const tierMult = RUNNER_TIERS[tierIdx].multiplier;
  const runnerBonus = Math.round(
    state.gang.runners * GANG_PRICES.runnerCargoBonus * tierMult
  );
  return baseCap + runnerBonus;
}

export function getNetWorth(state: GameState): number {
  let invValue = 0;
  for (const [id, item] of Object.entries(state.inventory)) {
    if (item.qty > 0) {
      const price = state.prices[id]?.price ?? COMMODITY_MAP[id]?.basePrice ?? 0;
      invValue += item.qty * price * (item.purity ?? 1);
    }
  }
  let assetEquity = 0;
  for (const a of state.assets || []) {
    assetEquity += Math.round(a.investedCapEx * 0.55);
    if (a.storedQty > 0) {
      const bp = COMMODITY_MAP[a.commodityId]?.basePrice ?? a.storedAvgCost;
      assetEquity += Math.round(a.storedQty * bp * (a.storedPurity || 1));
    }
  }
  const cdTotal = state.bank.cds.reduce((sum, cd) => sum + cd.principal, 0);
  const bondTotal = state.bank.bonds.reduce((sum, b) => sum + b.principal, 0);
  return Math.round(
    state.dirtyCash +
      state.cleanCash +
      state.bank.checking +
      state.bank.offshore +
      cdTotal +
      bondTotal +
      invValue +
      assetEquity -
      state.debt
  );
}

export function generateCityPrices(
  cityId: string,
  saturationMap: GameState['saturation'],
  prevPrices: Record<string, MarketPriceEntry> | null,
  prngState: number,
  difficulty: DifficultyLevel = 'medium',
  isDayOne: boolean = false
): { prices: Record<string, MarketPriceEntry>; nextPrng: number } {
  const city = CITY_MAP[cityId];
  const diff = DIFFICULTY_CONFIGS[difficulty] || DIFFICULTY_CONFIGS.medium;
  const citySat = saturationMap[cityId] || {};
  const prices: Record<string, MarketPriceEntry> = {};
  let rng = prngState;

  for (const c of COMMODITIES) {
    const rPrice = nextRand(rng);
    rng = rPrice.nextState;
    const rStatus = nextRand(rng);
    rng = rStatus.nextState;
    const rQty = nextRand(rng);
    rng = rQty.nextState;

    const cityMult = city.specialties[c.id] ?? city.basePriceMult;
    const sat = citySat[c.id] ?? 0;
    const swing = (rPrice.value * 2 - 1) * c.volatility;

    const isSourceSpecialty = cityMult <= 0.72;
    const canHaveSurplus = cityMult <= 1.25;
    const isHighRiskItem = c.heatFactor >= 1.3 || c.basePrice >= 900;
    const protectStarter = isDayOne && cityId === 'bronx' && c.basePrice <= 120;

    let status: MarketItemStatus = 'normal';
    if (!protectStarter) {
      const crackdownProb = isSourceSpecialty
        ? 0.06
        : isHighRiskItem
        ? 0.2
        : 0.11;
      const shortageProb = 0.15;
      const surplusProb = canHaveSurplus ? (isSourceSpecialty ? 0.2 : 0.14) : 0;

      if (rStatus.value < crackdownProb) {
        status = 'crackdown';
      } else if (rStatus.value < crackdownProb + shortageProb) {
        status = 'shortage';
      } else if (rStatus.value < crackdownProb + shortageProb + surplusProb) {
        status = 'surplus';
      }
    }

    const satFactor = Math.max(0.32, 1 - sat);
    let rawPrice = c.basePrice * cityMult * satFactor * (1 + swing);

    if (status === 'crackdown') {
      rawPrice *= 1.18;
    } else if (status === 'shortage') {
      rawPrice = Math.max(rawPrice * 1.22, c.basePrice * 1.15);
    } else if (status === 'surplus') {
      rawPrice = Math.min(rawPrice * 0.78, c.basePrice * 0.82);
    }

    const price = Math.max(5, Math.round(rawPrice));
    const prevPrice = prevPrices?.[c.id]?.price ?? price;

    let trend: 'up' | 'down' | 'flat' = 'flat';
    if (status === 'surplus') {
      trend = price < prevPrice ? 'down' : 'flat';
    } else if (status === 'shortage' || status === 'crackdown') {
      trend = price >= prevPrice * 0.99 ? 'up' : 'flat';
    } else if (price > prevPrice * 1.02) {
      trend = 'up';
    } else if (price < prevPrice * 0.98) {
      trend = 'down';
    }

    const valueDivisor = Math.pow(Math.max(1, c.basePrice / 45), 0.62);
    const supplyAffinity = cityMult <= 0.72 ? 1.55 : cityMult >= 1.4 ? 0.55 : 1.0;
    const demandAffinity = cityMult >= 1.35 ? 1.45 : cityMult <= 0.72 ? 0.5 : 1.0;

    let rawStock =
      (city.marketCapacity / valueDivisor) *
      supplyAffinity *
      diff.stockMult *
      (0.72 + rQty.value * 0.55);

    if (status === 'crackdown') rawStock = 0;
    else if (status === 'shortage') rawStock *= 0.35;
    else if (status === 'surplus') rawStock *= 1.85;

    const maxStock = status === 'crackdown' ? 0 : Math.max(3, Math.round(rawStock));

    let rawDemand =
      (city.marketCapacity / valueDivisor) *
      demandAffinity *
      (0.78 + (1 - rQty.value) * 0.5);

    if (status === 'surplus') rawDemand *= 0.65;
    if (status === 'shortage') rawDemand *= 1.45;
    if (sat > 0.15) rawDemand *= Math.max(0.35, 1 - sat);

    const maxDemand = Math.max(4, Math.round(rawDemand));

    prices[c.id] = {
      price,
      prevPrice,
      saturation: sat,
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

export function applyTradeSaturation(
  saturationMap: GameState['saturation'],
  cityId: string,
  commodityId: string,
  deltaQty: number
): GameState['saturation'] {
  const city = CITY_MAP[cityId];
  const item = COMMODITY_MAP[commodityId];
  const citySat = { ...(saturationMap[cityId] || {}) };
  const current = citySat[commodityId] ?? 0;

  const valueWeight = item ? Math.pow(Math.max(1, item.basePrice / 90), 0.35) : 1;
  const impact = (deltaQty * valueWeight) / (city.marketCapacity * 1.45);
  const next = Math.max(-0.65, Math.min(0.65, current + impact));
  citySat[commodityId] = Math.round(next * 1000) / 1000;

  return {
    ...saturationMap,
    [cityId]: citySat,
  };
}

export function decayAllSaturation(
  saturationMap: GameState['saturation'],
  daysPassed: number
): GameState['saturation'] {
  const factor = Math.pow(0.86, daysPassed);
  const next: GameState['saturation'] = {};

  for (const [cityId, items] of Object.entries(saturationMap)) {
    const nextCity: Record<string, number> = {};
    for (const [cid, val] of Object.entries(items)) {
      const decayed = val * factor;
      if (Math.abs(decayed) > 0.005) {
        nextCity[cid] = Math.round(decayed * 1000) / 1000;
      }
    }
    next[cityId] = nextCity;
  }

  return next;
}

export function decayRouteHeat(
  routeHeat: Record<string, number> | undefined,
  daysPassed: number
): Record<string, number> {
  if (!routeHeat) return {};
  const next: Record<string, number> = {};
  for (const [key, val] of Object.entries(routeHeat)) {
    const decayed = Math.max(0, val - 3 * daysPassed);
    if (decayed > 0) next[key] = decayed;
  }
  return next;
}

export function calculateCustomsRisk(
  state: GameState,
  targetCityId: string,
  withBribe: boolean
): number {
  if (!isCrossBorderRoute(state.cityId, targetCityId)) return 0;

  const cargoUsed = getCargoUsed(state.inventory);
  if (cargoUsed <= 0) return 0;

  const target = CITY_MAP[targetCityId];
  const current = CITY_MAP[state.cityId];
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const heatFx = getHeatEffects(state.heat);

  let weightedFactor = 0;
  for (const [id, item] of Object.entries(state.inventory)) {
    if (item.qty > 0 && COMMODITY_MAP[id]) {
      const w = item.qty * COMMODITY_MAP[id].weight;
      weightedFactor += w * COMMODITY_MAP[id].customsFactor;
    }
  }
  const avgCustomsFactor = weightedFactor / cargoUsed;

  const baseRisk = Math.max(target.customsBaseRisk, current.customsBaseRisk * 0.72);
  const weightPenalty = Math.min(0.32, (cargoUsed / 350) * 0.16);
  const heatPenalty = (state.heat / 100) * 0.25 + heatFx.customsBonus;

  const routeKey = getRouteKey(state.cityId, targetCityId);
  const rHeat = state.routeHeat?.[routeKey] ?? 0;
  const routePenalty = Math.min(0.4, rHeat * 0.006);

  const isAirport = targetCityId === 'schiphol' || targetCityId === 'hongkong';
  const airportPenalty = isAirport && cargoUsed > 120 ? 0.16 : 0;

  let risk =
    (baseRisk + weightPenalty + heatPenalty + routePenalty + airportPenalty) *
    avgCustomsFactor *
    diff.customsRiskMult;

  const frontRed = FRONT_UPGRADES[state.frontLevel]?.customsReduction ?? 0;
  const cargoRed = CARGO_UPGRADES[state.cargoLevel]?.customsReduction ?? 0;
  risk *= Math.max(0.28, 1 - frontRed - cargoRed);

  if (withBribe) {
    risk *= 0.45;
  }

  return Math.max(0.03, Math.min(0.95, Math.round(risk * 100) / 100));
}

export function getCustomsBribeCost(state: GameState, targetCityId: string): number {
  if (!doesCustomsBribeApply(state, targetCityId)) return 0;
  const target = CITY_MAP[targetCityId];
  const cargoUsed = getCargoUsed(state.inventory);
  const heatFx = getHeatEffects(state.heat);
  const routeKey = getRouteKey(state.cityId, targetCityId);
  const rHeat = state.routeHeat?.[routeKey] ?? 0;
  const routeMult = 1 + rHeat * 0.015;

  const base = (target.travelCost * 0.85 + cargoUsed * 16) * heatFx.bribeMult * routeMult;
  return Math.max(1200, Math.round(base / 100) * 100);
}