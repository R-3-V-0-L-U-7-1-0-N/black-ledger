import { COMMODITIES, COMMODITY_MAP } from '../data/commodities';
import { CITY_MAP } from '../data/cities';
import { CARGO_UPGRADES, FRONT_UPGRADES, GANG_PRICES } from '../data/upgrades';
import { GameState, MarketPriceEntry } from './types';
import { nextRand } from './prng';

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
  const runnerBonus = state.gang.runners * GANG_PRICES.runnerCargoBonus;
  return baseCap + runnerBonus;
}

export function getNetWorth(state: GameState): number {
  let invValue = 0;
  for (const [id, item] of Object.entries(state.inventory)) {
    if (item.qty > 0) {
      const price = state.prices[id]?.price ?? COMMODITY_MAP[id]?.basePrice ?? 0;
      invValue += item.qty * price;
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
      invValue -
      state.debt
  );
}

export function generateCityPrices(
  cityId: string,
  saturationMap: GameState['saturation'],
  prevPrices: Record<string, MarketPriceEntry> | null,
  prngState: number
): { prices: Record<string, MarketPriceEntry>; nextPrng: number } {
  const city = CITY_MAP[cityId];
  const citySat = saturationMap[cityId] || {};
  const prices: Record<string, MarketPriceEntry> = {};
  let rng = prngState;

  for (const c of COMMODITIES) {
    const r = nextRand(rng);
    rng = r.nextState;

    // Specialty overrides basePriceMult if defined
    const cityMult = city.specialties[c.id] ?? city.basePriceMult;
    const sat = citySat[c.id] ?? 0; // -0.45 to +0.45
    const swing = (r.value * 2 - 1) * c.volatility;

    // Positive saturation = oversupplied (price drops); negative = scarce (price rises)
    const satFactor = 1 - sat;
    const rawPrice = c.basePrice * cityMult * satFactor * (1 + swing);
    const price = Math.max(5, Math.round(rawPrice));
    const prevPrice = prevPrices?.[c.id]?.price ?? price;

    let trend: 'up' | 'down' | 'flat' = 'flat';
    if (price > prevPrice * 1.02) trend = 'up';
    else if (price < prevPrice * 0.98) trend = 'down';

    prices[c.id] = { price, prevPrice, saturation: sat, trend };
  }

  return { prices, nextPrng: rng };
}

export function applyTradeSaturation(
  saturationMap: GameState['saturation'],
  cityId: string,
  commodityId: string,
  deltaQty: number // positive = sold to market (oversupply), negative = bought from market (scarcity)
): GameState['saturation'] {
  const city = CITY_MAP[cityId];
  const citySat = { ...(saturationMap[cityId] || {}) };
  const current = citySat[commodityId] ?? 0;
  const impact = deltaQty / (city.marketCapacity * 2.2);
  const next = Math.max(-0.45, Math.min(0.45, current + impact));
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
  const factor = Math.pow(0.84, daysPassed);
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

export function calculateCustomsRisk(
  state: GameState,
  targetCityId: string,
  withBribe: boolean
): number {
  const target = CITY_MAP[targetCityId];
  const current = CITY_MAP[state.cityId];
  if (!target.isInternational && !current.isInternational) return 0;

  const cargoUsed = getCargoUsed(state.inventory);
  if (cargoUsed <= 0) return 0;

  // Weighted average customs factor of carried goods
  let weightedFactor = 0;
  for (const [id, item] of Object.entries(state.inventory)) {
    if (item.qty > 0 && COMMODITY_MAP[id]) {
      const w = item.qty * COMMODITY_MAP[id].weight;
      weightedFactor += w * COMMODITY_MAP[id].customsFactor;
    }
  }
  const avgCustomsFactor = weightedFactor / cargoUsed;

  const baseRisk = Math.max(target.customsBaseRisk, current.customsBaseRisk * 0.7);
  const weightPenalty = Math.min(0.28, (cargoUsed / 400) * 0.15);
  const heatPenalty = (state.heat / 100) * 0.25;

  // Airport heavy cargo penalty (Schiphol / Hong Kong)
  const isAirport = targetCityId === 'schiphol' || targetCityId === 'hongkong';
  const airportPenalty = isAirport && cargoUsed > 120 ? 0.15 : 0;

  let risk = (baseRisk + weightPenalty + heatPenalty + airportPenalty) * avgCustomsFactor;

  const frontRed = FRONT_UPGRADES[state.frontLevel]?.customsReduction ?? 0;
  const cargoRed = CARGO_UPGRADES[state.cargoLevel]?.customsReduction ?? 0;
  risk *= Math.max(0.25, 1 - frontRed - cargoRed);

  if (withBribe) {
    risk *= 0.4; // -60% risk
  }

  return Math.max(0.02, Math.min(0.92, Math.round(risk * 100) / 100));
}

export function getCustomsBribeCost(state: GameState, targetCityId: string): number {
  const target = CITY_MAP[targetCityId];
  const cargoUsed = getCargoUsed(state.inventory);
  const base = target.travelCost * 0.8 + cargoUsed * 14;
  return Math.max(1000, Math.round(base / 100) * 100);
}