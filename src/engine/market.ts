import { COMMODITIES, COMMODITY_MAP } from '../data/commodities';
import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  CARGO_UPGRADES,
  FRONT_UPGRADES,
  RUNNER_RANKS,
  RUNNER_TIERS,
  getDistributionDemandBoost,
  getSyndicateCustomsCover,
  normalizeGangState,
} from '../data/upgrades';
import {
  DifficultyLevel,
  GameState,
  GlobalMapEvent,
  MarketItemStatus,
  MarketPriceEntry,
} from './types';
import { nextRand } from './prng';
import {
  getCityCustomsEventModifiers,
  getCityMarketEventModifiers,
} from './worldEvents';
import {
  getAgencySuppression,
  getPlayerWantedStars,
  getWantedCustomsBonus,
  isWantedNoFlyActive,
} from './wanted';
import { getPlayerUnderworldAlignment } from './underworld';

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

/**
 * Converts a city commodity Thirst meter (0..100) into a drought price multiplier.
 * 0-24: 1.00x | 25-49: up to 1.35x | 50-74: up to 1.85x | 75-100: up to 2.60x
 */
export function getThirstPriceMultiplier(thirst: number): number {
  const t = Math.max(0, Math.min(100, thirst || 0));
  if (t < 25) return 1.0;
  if (t < 50) return 1.0 + ((t - 25) / 25) * 0.35;
  if (t < 75) return 1.35 + ((t - 50) / 25) * 0.5;
  return 1.85 + ((t - 75) / 25) * 0.75;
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

export function getEffectiveBrokerTax(state: GameState): number {
  const heatTax = getHeatEffects(state.heat).brokerTax;
  const uwDelta = getPlayerUnderworldAlignment(state).brokerTaxDelta;
  return Math.max(0, Math.min(0.28, Number((heatTax + uwDelta).toFixed(3))));
}

export function doesCustomsBribeApply(
  state: GameState,
  targetCityId: string
): boolean {
  if (!isCrossBorderRoute(state.cityId, targetCityId)) return false;
  const cargoUsed = getCargoUsed(state.inventory);
  if (cargoUsed > 0) return true;
  const heatFx = getHeatEffects(state.heat);
  return (heatFx.internationalBlocked || isWantedNoFlyActive(state)) && !state.gang.hasFakePassport;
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
  const norm = normalizeGangState(state.gang);
  const tierMult = RUNNER_TIERS[norm.runnerTier - 1]?.multiplier ?? 1.0;

  let rankCargo = 0;
  for (const r of RUNNER_RANKS) {
    rankCargo += (norm.runnerUnits[r.id] || 0) * r.cargoBonus;
  }

  return baseCap + Math.round(rankCargo * tierMult);
}

export function getNetWorth(state: GameState, actorId: string = 'player'): number {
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

  // ENG-07: Include Stash House CapEx (55% liquidation equity, matching Assets) + stored goods
  const STASH_CAPEX_TIERS = [
    { localCost: 8000, intlCost: 16000 },
    { localCost: 24000, intlCost: 42000 },
    { localCost: 65000, intlCost: 95000 },
  ];
  let stashEquity = 0;
  for (const house of Object.values(state.stashHouses || {})) {
    const isIntl = Boolean(CITY_MAP[house.cityId]?.isInternational);
    const lvl = Math.max(
      0,
      Math.min(STASH_CAPEX_TIERS.length, Math.floor(house.level || 0))
    );
    let investedCapEx = 0;
    for (let t = 0; t < lvl; t++) {
      investedCapEx += isIntl
        ? STASH_CAPEX_TIERS[t].intlCost
        : STASH_CAPEX_TIERS[t].localCost;
    }
    stashEquity += Math.round(investedCapEx * 0.55);

    for (const [cid, item] of Object.entries(house.items || {})) {
      if (item.qty > 0) {
        const refPrice =
          house.cityId === state.cityId
            ? state.prices[cid]?.price ?? COMMODITY_MAP[cid]?.basePrice ?? 0
            : COMMODITY_MAP[cid]?.basePrice ?? 0;
        stashEquity += Math.round(item.qty * refPrice * (item.purity || 1));
      }
    }
  }

  let listingEquity = 0;
  for (const l of state.wholesaleListings || []) {
    if (
      l.isHuman &&
      (l.sellerId === actorId || (actorId === 'player' && l.sellerId === 'self')) &&
      l.qty > 0
    ) {
      listingEquity += Math.round(l.qty * l.unitPrice);
    }
  }

  // ENG-05: Conservative liquidation valuation ($260 < $310 Mumbai min buy) prevents phantom Net Worth inflation
  const precursorValue = (state.precursors || 0) * 260;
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
      assetEquity +
      stashEquity +
      listingEquity +
      precursorValue -
      state.debt
  );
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
  gang?: GameState['gang']
): { prices: Record<string, MarketPriceEntry>; nextPrng: number } {
  const city = CITY_MAP[cityId] || CITY_MAP.bronx;
  const diff = DIFFICULTY_CONFIGS[difficulty] || DIFFICULTY_CONFIGS.medium;
  const citySat = saturationMap[cityId] || {};
  const cityThirst = thirstMap?.[cityId] || {};
  const prices: Record<string, MarketPriceEntry> = {};
  let rng = prngState;

  // Pre-compute category-level high-thirst flags for Substitution Effect
  const thirstyCategories = new Set<string>();
  for (const c of COMMODITIES) {
    if ((cityThirst[c.id] ?? 0) >= 65) {
      thirstyCategories.add(c.category);
    }
  }

  for (const c of COMMODITIES) {
    const rPrice = nextRand(rng);
    rng = rPrice.nextState;
    const rStatus = nextRand(rng);
    rng = rStatus.nextState;
    const rQty = nextRand(rng);
    rng = rQty.nextState;

    const cityMult = city.specialties[c.id] ?? city.basePriceMult;
    const sat = citySat[c.id] ?? 0;
    const thirst = Math.max(0, Math.min(100, Math.round(cityThirst[c.id] ?? 0)));
    const thirstMult = getThirstPriceMultiplier(thirst);
    const volMult = city.traits?.volatilityMult ?? 1.0;
    const swing = (rPrice.value * 2 - 1) * c.volatility * volMult;
    const evMod = getCityMarketEventModifiers(mapEvents, cityId, c.id);

    const isSourceSpecialty = cityMult <= 0.72;
    const canHaveSurplus = cityMult <= 1.25 && thirst < 35;
    const isHighRiskItem = c.heatFactor >= 1.3 || c.basePrice >= 900;
    const protectStarter = isDayOne && cityId === 'bronx' && c.basePrice <= 120;

    let status: MarketItemStatus = 'normal';
    if (!protectStarter) {
      if (thirst >= 55) {
        status = 'shortage';
      } else {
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
    }

    const satFactor = Math.max(0.32, 1 - sat);
    let rawPrice = c.basePrice * cityMult * satFactor * thirstMult * evMod.priceMult * (1 + swing);

    if (status === 'crackdown') {
      rawPrice *= 1.18;
    } else if (status === 'shortage') {
      rawPrice = Math.max(rawPrice * (thirst >= 55 ? 1.08 : 1.22), c.basePrice * 1.15);
    } else if (status === 'surplus') {
      rawPrice = Math.min(rawPrice * 0.78, c.basePrice * 0.82);
    }

    const price = Math.max(5, Math.round(rawPrice));
    const prevPrice = prevPrices?.[c.id]?.price ?? price;

    let trend: 'up' | 'down' | 'flat' = 'flat';
    if (status === 'surplus') {
      trend = price < prevPrice ? 'down' : 'flat';
    } else if (status === 'shortage' || status === 'crackdown' || thirst >= 45) {
      trend = price >= prevPrice * 0.99 ? 'up' : 'flat';
    } else if (price > prevPrice * 1.02) {
      trend = 'up';
    } else if (price < prevPrice * 0.98) {
      trend = 'down';
    }

    const valueDivisor = Math.pow(Math.max(1, c.basePrice / 45), 0.62);
    const supplyAffinity = cityMult <= 0.72 ? 1.55 : cityMult >= 1.4 ? 0.55 : 1.0;
    const demandAffinity = cityMult >= 1.35 ? 1.45 : cityMult <= 0.72 ? 0.5 : 1.0;

    // Street micro-artisan supply shrinks when Thirst is high
    const thirstStockFactor = Math.max(0.18, 1 - (thirst / 100) * 0.82);
    let rawStock =
      (city.marketCapacity / valueDivisor) *
      supplyAffinity *
      diff.stockMult *
      thirstStockFactor *
      evMod.stockMult *
      (0.72 + rQty.value * 0.55);

    if (status === 'crackdown') rawStock = 0;
    else if (status === 'shortage') rawStock *= 0.35;
    else if (status === 'surplus') rawStock *= 1.85;

    const maxStock = status === 'crackdown' ? 0 : Math.max(2, Math.round(rawStock));

    const runnerDemandMult = 1 + getDistributionDemandBoost(gang);
    let rawDemand =
      (city.marketCapacity / valueDivisor) *
      demandAffinity *
      evMod.demandMult *
      runnerDemandMult *
      (0.78 + (1 - rQty.value) * 0.5);

    if (status === 'surplus') rawDemand *= 0.65;
    if (status === 'shortage') rawDemand *= 1.35;
    if (sat > 0.15) rawDemand *= Math.max(0.35, 1 - sat);

    // Substitution Effect: extreme Thirst (>=65) drives street users to cheaper alternatives
    if (thirst >= 65) {
      const escapeFactor = 1 - ((thirst - 65) / 35) * 0.35;
      rawDemand *= Math.max(0.6, escapeFactor);
    } else if (thirstyCategories.has(c.category) && thirst < 35) {
      rawDemand *= 1.25;
    }

    const maxDemand = Math.max(4, Math.round(rawDemand));

    prices[c.id] = {
      price,
      prevPrice,
      saturation: sat,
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

export function applyTradeSaturation(
  saturationMap: GameState['saturation'],
  cityId: string,
  commodityId: string,
  deltaQty: number
): GameState['saturation'] {
  const city = CITY_MAP[cityId];
  if (!city) return saturationMap;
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
  daysPassed: number,
  bonusDecayPerDay: number = 0
): Record<string, number> {
  if (!routeHeat) return {};
  const perDay = 3 + Math.max(0, bonusDecayPerDay);
  const next: Record<string, number> = {};
  for (const [key, val] of Object.entries(routeHeat)) {
    const decayed = Math.max(0, val - perDay * daysPassed);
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
  const wantedBonus = getWantedCustomsBonus(getPlayerWantedStars(state));
  const heatPenalty = (state.heat / 100) * 0.25 + heatFx.customsBonus + wantedBonus;

  const routeKey = getRouteKey(state.cityId, targetCityId);
  const rHeat = state.routeHeat?.[routeKey] ?? 0;
  const routePenalty = Math.min(0.4, rHeat * 0.006);

  const isAirport = Boolean(
    target.traits?.heavyAirportPenalty ||
      targetCityId === 'schiphol' ||
      targetCityId === 'hongkong'
  );
  const airportPenalty = isAirport && cargoUsed > 120 ? 0.16 : 0;
  const evCustoms = getCityCustomsEventModifiers(state.mapEvents, targetCityId);

  const deaMoleSupp = getAgencySuppression(state, 'customs_dea');
  let risk =
    (baseRisk + weightPenalty + heatPenalty + routePenalty + airportPenalty) *
    avgCustomsFactor *
    diff.customsRiskMult *
    evCustoms.riskMult *
    (1 - deaMoleSupp);

  const frontRed = FRONT_UPGRADES[state.frontLevel]?.customsReduction ?? 0;
  const cargoRed = CARGO_UPGRADES[state.cargoLevel]?.customsReduction ?? 0;
  const syndicateCover = getSyndicateCustomsCover(state.gang);
  risk *= Math.max(0.2, 1 - frontRed - cargoRed - syndicateCover);

  if (withBribe) {
    risk *= 0.45;
  }

  return Math.max(0.03, Math.min(0.95, Math.round(risk * 100) / 100));
}

export function getCustomsBribeCost(state: GameState, targetCityId: string): number {
  if (!doesCustomsBribeApply(state, targetCityId)) return 0;
  const target = CITY_MAP[targetCityId];
  const cargoUsed = getCargoUsed(state.inventory);
  let cargoBaseValue = 0;
  for (const [id, item] of Object.entries(state.inventory || {})) {
    if (item && item.qty > 0 && COMMODITY_MAP[id]) {
      cargoBaseValue += item.qty * COMMODITY_MAP[id].basePrice * (item.purity ?? 1);
    }
  }
  const heatFx = getHeatEffects(state.heat);
  const routeKey = getRouteKey(state.cityId, targetCityId);
  const rHeat = state.routeHeat?.[routeKey] ?? 0;
  const routeMult = 1 + rHeat * 0.015;

  const cityBribeMult = target.traits?.bribeCostMult ?? 1.0;
  const evCustoms = getCityCustomsEventModifiers(state.mapEvents, targetCityId);
  const syndicateBribeMult = 1 - getSyndicateCustomsCover(state.gang);
  const valueCut = cargoBaseValue * 0.042;
  const base =
    (target.travelCost * 0.85 + cargoUsed * 16 + valueCut) *
    heatFx.bribeMult *
    routeMult *
    cityBribeMult *
    evCustoms.bribeMult *
    syndicateBribeMult;
  return Math.max(1000, Math.round(base / 100) * 100);
}