import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { STASH_HOUSE_TIERS } from '../data/upgrades';
import { LiquidWallet, deductWalletFunds } from './assetEconomics';
import { clamp, roundTo, safeFinite, safeNonNeg, safeNonNegInt } from './mathGuards';
import {
  AssetTypeId,
  CartelPricingPolicy,
  CityStashHouse,
  DifficultyLevel,
  GameState,
  PagerMessage,
  ProductionPhysicsKind,
  StashItem,
  StashItemRules,
  WholesaleListing,
  WholesalePriceTier,
} from './types';

export { STASH_HOUSE_TIERS };

/** Organic agricultural produce that gradually loses freshness in long storage (refined powders/vials are stable). */
export const AGRICULTURAL_COMMODITIES = new Set<string>([
  'weed',
  'hashish',
  'shrooms',
]);

export const PRECURSOR_HUB_PRICES: Record<string, number> = {
  mumbai: 310,
  rotterdam: 360,
  antwerp: 390,
  prague: 410,
  tijuana: 420,
  marseille: 420,
  juarez: 425,
  istanbul: 430,
  hongkong: 440,
  local_docks: 460,
  schiphol: 480,
};

export const DIFFICULTY_MARKET_MAKER_MULT: Record<DifficultyLevel, number> = {
  easy: 0.65,
  medium: 1.0,
  hard: 1.45,
  legendary: 2.0,
};

export const CARTEL_POLICY_CONFIG: Record<
  CartelPricingPolicy,
  {
    priceMult: number;
    magnetMult: number;
    dripDemandShare: number;
    nameAr: string;
    nameEn: string;
  }
> = {
  undercut: {
    priceMult: 0.9,
    magnetMult: 0.55,
    dripDemandShare: 0.45,
    nameAr: 'حرب أسعار (-10%)',
    nameEn: 'Undercut (-10%)',
  },
  balanced: {
    priceMult: 1.0,
    magnetMult: 1.0,
    dripDemandShare: 0.3,
    nameAr: 'توازن السوق (0%)',
    nameEn: 'Balanced (0%)',
  },
  squeeze: {
    priceMult: 1.18,
    magnetMult: 1.65,
    dripDemandShare: 0.22,
    nameAr: 'عصر السوق (+18%)',
    nameEn: 'Squeeze (+18%)',
  },
};

export const WHOLESALE_TIER_MULT: Record<WholesalePriceTier, number> = {
  undercut: 0.9,
  market: 1.0,
  premium: 1.1,
};

export const VALID_CARTEL_POLICIES = new Set<string>(['undercut', 'balanced', 'squeeze']);

/** Stash 2.0 Smart Order Desk bounds & Spoilage Guard thresholds (single source of truth). */
export const STASH_ORDER_CONSTANTS = {
  maxTargetPrice: 10_000_000,
  maxReserveQty: 50_000,
  minHeatCircuitBreaker: 30,
  maxHeatCircuitBreaker: 95,
  spoilageGuardPurityThreshold: 0.88,
  autoDumpHeatMin: 1.0,
  autoDumpHeatMax: 22.0,
} as const;

/** Preserves configured Stash 2.0 rules whenever new stock merges into an existing stash slot. */
export function preserveStashItemRules(prev?: StashItem): StashItemRules {
  if (!prev) return {};
  return {
    ...(prev.dripMinPrice && prev.dripMinPrice > 0 ? { dripMinPrice: prev.dripMinPrice } : {}),
    ...(prev.autoPeakDumpPrice && prev.autoPeakDumpPrice > 0
      ? { autoPeakDumpPrice: prev.autoPeakDumpPrice }
      : {}),
    ...(prev.reserveQty && prev.reserveQty > 0 ? { reserveQty: prev.reserveQty } : {}),
    ...(prev.spoilageGuard ? { spoilageGuard: true } : {}),
  };
}

/** Named constants for stash houses, precursors, wholesale board, sabotage & living economy tick. */
export const ECONOMY_CONSTANTS = {
  pagerLogCap: 80,
  minItemWeight: 0.05,
  weightEpsilon: 1e-9,
  capacityFitEpsilon: 0.001,
  stashLiquidationRatio: 0.55,
  hoardMinItemCap: 8,
  hoardThirstScale: 30,
  hoardThirstMaxGain: 35,
  hoardVolumeHeatRate: 0.065,
  hoardValueHeatDivisor: 14_000,
  hoardValueHeatExp: 0.78,
  hoardValueHeatScale: 2.8,
  peakDumpThirstDrop: -45,
  peakDumpSatMult: 1.15,
  peakDumpVolumeHeatRate: 0.12,
  peakDumpValueHeatDivisor: 10_000,
  peakDumpValueHeatExp: 0.8,
  peakDumpValueHeatScale: 4.0,
  peakDumpCrashFloor: 0.45,
  peakDumpSatFloor: 0.32,
  peakDumpThirstCrashRate: 0.006,
  peakDumpMinCrashedPrice: 5,
  peakDumpShareCap: 14,
  peakDumpShareScale: 11,
  peakDumpDroughtRpThirst: 45,
  peakDumpDroughtRpReward: 35,
  precursorMinBuyPrice: 50,
  precursorMaxStorage: 500,
  precursorSellRatio: 0.55,
  precursorSellUnitCap: 210,
  wholesaleMinUnitPrice: 5,
  wholesaleDurationDays: 5,
  wholesalePostMaxListings: 50,
  wholesaleTickMaxListings: 48,
  wholesaleAiBuyTaxMult: 0.5,
  wholesaleRivalRevenueShare: 0.25,
  wholesaleBuyThirstScale: 18,
  wholesaleBuyThirstCap: 20,
  wholesaleBuyHeatLogDiv: 22_000,
  wholesaleBuyHeatLogScale: 1.6,
  wholesaleBuyHeatWeightRate: 0.025,
  wholesaleBuyHeatMin: 0.5,
  wholesaleBuyHeatMax: 10,
  wholesaleCancelSalvageRatio: 0.45,
  wholesaleCancelHeatLogDiv: 18_000,
  wholesaleCancelHeatLogScale: 1.8,
  wholesaleCancelHeatWeightRate: 0.03,
  wholesaleCancelHeatMin: 1,
  wholesaleCancelHeatMax: 14,
  wholesaleCancelSatMult: 0.85,
  sabotageMinCost: 6_000,
  sabotageMaxCost: 25_000,
  sabotageWealthRate: 0.08,
  sabotageThirstSpike: 32,
  sabotageDisruptDays: 4,
  sabotageRelationDrop: 35,
  sabotageHeatGain: 7,
  sabotageRpReward: 30,
  sabotageRpWindowDays: 30,
  sabotageUnderworldPenalty: -35,
  initMmMinQty: 8,
  initMmBaseQty: 16,
  initMmQtySpan: 24,
  initMmChemistPurityBonus: 0.16,
  initMmStdPurityBonus: 0.08,
  initMmPurityMultCap: 1.4,
  initMmPriceMult: 0.96,
  initMmMinUnitPrice: 10,
  initMmExpiresDay: 6,
  tick: {
    stashAgriMinPurity: 0.85,
    stashAgriDecayPerDay: 0.01,
    dripMinDemand: 4,
    dripMinUnitPrice: 5,
    dripSatFloor: 0.35,
    dripSatImpactMult: 0.55,
    dripThirstDrop: -3,
    dripShareCap: 8,
    dripShareScale: 4,
    dripNoiseLogDiv: 20_000,
    dripNoiseLogScale: 1.45,
    dripPoliceScale: 0.65,
    dripPoliceFloor: 0.75,
    dripSpotlightThirst: 55,
    dripSpotlightSqueeze: 3.0,
    dripSpotlightStd: 1.5,
    dripHeatMin: 0.4,
    dripHeatMax: 10,
    dripLogMinRev: 5_000,
    wlUndercutChance: 0.85,
    wlMarketChance: 0.58,
    wlPremiumChance: 0.34,
    wlHighPurityMin: 1.05,
    wlPurityBonus: 0.14,
    wlThirstBoostMin: 40,
    wlThirstBonus: 0.15,
    wlEventBonus: 0.1,
    wlHighSatThreshold: 0.45,
    wlHighSatPenalty: 0.28,
    wlMidSatThreshold: 0.25,
    wlMidSatPenalty: 0.18,
    wlOverpricedMult: 1.35,
    wlOverpricedPenalty: 0.18,
    wlMinBuyChance: 0.15,
    wlMaxBuyChance: 0.95,
    wlFallbackCityCap: 40,
    wlDailyAbsorptionMult: 2.5,
    wlMinDailyAbsorption: 12,
    wlSellShareBase: 0.35,
    wlSellShareSpan: 0.5,
    wlSatMult: 0.35,
    wlReliefScale: 8,
    wlReliefCap: 12,
    wlShareScale: 5,
    wlShareCap: 8,
    wlHeatLogDiv: 22_000,
    wlHeatLogScale: 1.9,
    wlHeatWeightRate: 0.025,
    wlHeatMin: 0.5,
    wlHeatMax: 15,
    wlExpirySalvageRatio: 0.65,
    wlCarryBaseFee: 20,
    wlCarryValueRate: 0.005,
    mmPostRollMax: 0.38,
    mmMinQty: 6,
    mmBaseQty: 12,
    mmQtySpan: 40,
    mmChemistPurityBonus: 0.18,
    mmStdPurityBonus: 0.06,
    mmHotThirstMin: 45,
    mmHotPriceMult: 1.12,
    mmCalmPriceMult: 0.94,
    mmMinUnitPrice: 8,
    mmDurationDays: 4,
    magnetMinThirst: 55,
    magnetBaseChance: 0.24,
    magnetThirstRef: 70,
    magnetMaxChance: 0.65,
    magnetThirstDrop: -24,
    naturalThirstDecay: 4,
    substitutionBleedMinThirst: 68,
    substitutionBleedAdd: 6,
  },
} as const;

export function getAssetPhysicsKind(typeId: AssetTypeId): ProductionPhysicsKind {
  if (typeId === 'cannabis_estate' || typeId === 'poppy_complex') {
    return 'agricultural';
  }
  if (typeId === 'pharma_diversion') {
    return 'diversion';
  }
  return 'chemical';
}

export function getPrecursorsPerBatch(typeId: AssetTypeId, tier: number): number {
  if (getAssetPhysicsKind(typeId) !== 'chemical') return 0;
  const base = typeId === 'fentanyl_microlab' ? 5 : typeId === 'cocaine_refinery' ? 4 : 3;
  return base + Math.max(0, safeNonNegInt(tier, 1) - 1) * 2;
}

export function getPrecursorCityPrice(cityId: string): number | null {
  return PRECURSOR_HUB_PRICES[cityId] ?? null;
}

export function getStashUsedWeight(house?: CityStashHouse): number {
  if (!house) return 0;
  let w = 0;
  for (const [cid, item] of Object.entries(house.items || {})) {
    const qty = safeNonNeg(item?.qty);
    const com = COMMODITY_MAP[cid];
    if (qty > 0 && com) {
      w += qty * com.weight;
    }
  }
  return roundTo(w, 2);
}

export function getStashOpenOrUpgradeCost(
  cityId: string,
  currentLevel: number
): number | null {
  const lvl = safeNonNegInt(currentLevel);
  const nextTier = STASH_HOUSE_TIERS[lvl];
  if (!nextTier) return null;
  const city = CITY_MAP[cityId];
  return city?.isInternational ? nextTier.intlCost : nextTier.localCost;
}

/** NaN-safe City Thirst adjustment clamped to `[0, 100]` (never stores NaN or <= 0 entries). */
export function adjustCityThirst(
  thirstMap: Record<string, Record<string, number>> | undefined,
  cityId: string,
  commodityId: string,
  delta: number
): Record<string, Record<string, number>> {
  const base = thirstMap || {};
  if (!Number.isFinite(delta) || delta === 0) return base;
  const cityMap = { ...(base[cityId] || {}) };
  const curVal = safeNonNeg(cityMap[commodityId]);
  const nextVal = clamp(roundTo(curVal + delta, 1), 0, 100);
  if (nextVal <= 0) delete cityMap[commodityId];
  else cityMap[commodityId] = nextVal;
  return { ...base, [cityId]: cityMap };
}

export function safePosInt(val: number): number {
  return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
}

export function pushEcoLog(
  state: GameState,
  type: PagerMessage['type'],
  textAr: string,
  textEn: string
): GameState {
  const nextSeq = state.logSeq + 1;
  return {
    ...state,
    logSeq: nextSeq,
    pagerLog: [
      { id: `log-${state.day}-${nextSeq}`, day: state.day, type, textAr, textEn },
      ...state.pagerLog,
    ].slice(0, ECONOMY_CONSTANTS.pagerLogCap),
  };
}

/** Delegates to single-source NaN-safe `deductWalletFunds` from `assetEconomics.ts`. */
export function spendEcoCash(
  state: GameState,
  cost: number,
  allowChecking: boolean = true
): LiquidWallet | null {
  return deductWalletFunds(
    {
      dirtyCash: state.dirtyCash,
      cleanCash: state.cleanCash,
      checking: state.bank?.checking ?? 0,
    },
    cost,
    allowChecking
  );
}

/** Single Source of Truth for weighted-average lot merging across Stash, Inventory & Wholesale returns. */
export function mergeWeightedLot(
  prev: { qty: number; avgCost: number; purity?: number } | undefined,
  addQty: number,
  addUnitCost: number,
  addPurity: number
): { qty: number; avgCost: number; purity: number } {
  const pQty = safeNonNegInt(prev?.qty);
  const pCost = safeNonNeg(prev?.avgCost);
  const pPur = safeNonNeg(prev?.purity, 1) || 1;
  const aQty = safeNonNegInt(addQty);
  const aCost = safeNonNeg(addUnitCost);
  const aPur = safeNonNeg(addPurity, 1) || 1;
  const nextQty = pQty + aQty;
  if (nextQty <= 0) {
    return { qty: 0, avgCost: 0, purity: 1 };
  }
  const avgCost = Math.round((pQty * pCost + aQty * aCost) / nextQty);
  const purity = Number(((pQty * pPur + aQty * aPur) / nextQty).toFixed(3));
  return { qty: nextQty, avgCost, purity };
}

export function capWholesaleListings(
  listings: WholesaleListing[],
  maxTotal: number
): WholesaleListing[] {
  if (listings.length <= maxTotal) return listings;
  const humans = listings.filter((l) => l.isHuman);
  const bots = listings.filter((l) => !l.isHuman);
  const botSlots = Math.max(0, maxTotal - humans.length);
  return [...humans, ...bots.slice(0, botSlots)];
}

export function getSafeItemWeight(weight: number | undefined): number {
  return Math.max(ECONOMY_CONSTANTS.minItemWeight, safeFinite(weight, 1));
}
