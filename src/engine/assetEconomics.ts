import {
  ASSET_BLUEPRINT_MAP,
  ASSET_TIERS,
  AssetTierConfig,
  DUPLICATE_ASSET_CAPEX_MULTS,
  DUPLICATE_HEAT_SUSP_DRAG_PER_COPY,
  DUPLICATE_OPEX_DRAG_PER_COPY,
  INPUT_CONTRACTS,
  PRODUCTION_METHODS,
} from '../data/assets';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import {
  COMBAT_RANKS,
  ENFORCER_TIERS,
  WEAPON_CATALOG,
  normalizeGangState,
} from '../data/upgrades';
import {
  COMBAT_RANK_ORDER,
  LOCAL_FORCE_CONSTANTS,
  clampGarrisonAllocations,
  createEmptyGarrisonUnits,
  getWeaponConditionMultiplier,
  hasSyncedGarrisonUnits,
  resolveAssetGarrisonUnits,
  sumGarrisonUnits,
} from './localForce';
import {
  clamp,
  getDifficultyConfig,
  roundTo,
  safeDivide,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import {
  AssetTypeId,
  CombatRankId,
  GameState,
  InputContractType,
  ProductionAsset,
  ProductionMethod,
} from './types';

/** Named constants for asset economics, normalization, liquidation & garrison defense. */
export const ASSET_ENGINE_CONSTANTS = {
  maxRetoolDays: 10,
  maxSealedDays: 30,
  minPurity: 0.5,
  maxPurity: 2.0,
  initialAssetHeat: 5,
  commodityVolRefMinPrice: 10,
  commodityVolExponent: 0.85,
  commodityVolMinScale: 0.45,
  commodityVolMaxScale: 3.5,
  storageVolMinScale: 0.75,
  storageVolMaxScale: 3.0,
  minAssetStorage: 20,
  mothballOpExRatio: 0.25,
  retoolOpExRatio: 0.5,
  standbyOpExRatio: 0.3,
  nonIdealInputMult: 1.45,
  mothballOrSealedCoolRate: -3.0,
  standbyCoolRate: -1.0,
  defaultCityPoliceMult: 1.2,
  nonIdealPoliceFloor: 1.15,
  nonIdealPoliceExponent: 1.35,
  baseNaturalCool: 1.5,
  highFrontCoolBonus: 0.6,
  highFrontCoolMinLevel: 3,
  nonIdealResidualPoliceMin: 1.4,
  nonIdealResidualHighPoliceMin: 1.8,
  nonIdealResidualHeatMin: 2.5,
  nonIdealResidualRate: 0.35,
  nonIdealResidualHighMult: 1.35,
  fallbackAvgBaseFp: 12,
  garrisonWeaponFactor: 0.55,
  minPerGuardPower: 14,
  requiredDefenseBase: 24,
  requiredDefensePerTier: 20,
  defendOddsScale: 0.78,
  defendOddsCap: 0.92,
  capExLiquidationRatio: 0.55,
  stockSalvageRatio: 0.5,
  retoolDurationDays: 2,
  methodCooldownDays: 3,
  minItemWeight: 0.05,
  buildRpReward: 25,
  firstAssetMilestoneRp: 80,
  upgradeRpReward: 30,
  tier4MilestoneRp: 120,
  pagerLogCap: 80,
} as const;

export interface LiquidWallet {
  dirtyCash: number;
  cleanCash: number;
  checking: number;
}

/**
 * Single Source of Truth for NaN-safe Dirty -> Clean -> Checking wallet deduction.
 * Closes NaN free-spend bypasses across buildAsset, upgradeAsset, daily OpEx & batch inputs.
 */
export function deductWalletFunds(
  wallet: LiquidWallet,
  cost: number,
  allowChecking: boolean = true
): LiquidWallet | null {
  if (!Number.isFinite(cost) || cost < 0) return null;
  let dirtyCash = safeNonNeg(wallet.dirtyCash);
  let cleanCash = safeNonNeg(wallet.cleanCash);
  let checking = safeNonNeg(wallet.checking);
  const available = dirtyCash + cleanCash + (allowChecking ? checking : 0);
  if (available < cost) return null;

  let rem = cost;
  if (dirtyCash >= rem) {
    dirtyCash -= rem;
    rem = 0;
  } else {
    rem -= dirtyCash;
    dirtyCash = 0;
  }
  if (rem > 0) {
    if (cleanCash >= rem) {
      cleanCash -= rem;
      rem = 0;
    } else {
      rem -= cleanCash;
      cleanCash = 0;
    }
  }
  if (rem > 0 && allowChecking) {
    checking = Math.max(0, checking - rem);
  }
  return { dirtyCash, cleanCash, checking };
}

export function getAssetTierConfig(tier: number): AssetTierConfig {
  const idx = clamp(safeNonNegInt(tier, 1) - 1, 0, ASSET_TIERS.length - 1);
  return ASSET_TIERS[idx];
}

function getCommodityVolumeScale(typeId: AssetTypeId, commodityId: string): number {
  const c = ASSET_ENGINE_CONSTANTS;
  const bp = ASSET_BLUEPRINT_MAP[typeId];
  if (!bp) return 1;
  const defItem = COMMODITY_MAP[bp.defaultCommodityId];
  const curItem = COMMODITY_MAP[commodityId];
  if (!defItem || !curItem || defItem.id === curItem.id) return 1;
  const ratio = defItem.basePrice / Math.max(c.commodityVolRefMinPrice, curItem.basePrice);
  return clamp(Math.pow(ratio, c.commodityVolExponent), c.commodityVolMinScale, c.commodityVolMaxScale);
}

export function getAssetMaxStorage(asset: ProductionAsset): number {
  const c = ASSET_ENGINE_CONSTANTS;
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  if (!bp) return c.minAssetStorage;
  const tierCfg = getAssetTierConfig(asset.tier);
  const volScale = clamp(
    getCommodityVolumeScale(asset.typeId, asset.commodityId),
    c.storageVolMinScale,
    c.storageVolMaxScale
  );
  return Math.max(c.minAssetStorage, Math.round(bp.baseStorage * tierCfg.storageMult * volScale));
}

/**
 * Deep-sanitizes ProductionAsset arrays from .blsave imports or Sandbox snapshots
 * so malformed typeId, commodityId, method, contract, or NaN fields can never crash UI/engine.
 */
export function normalizeProductionAssets(raw: unknown): ProductionAsset[] {
  if (!Array.isArray(raw)) return [];
  const c = ASSET_ENGINE_CONSTANTS;
  const out: ProductionAsset[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const a = item as Partial<ProductionAsset>;
    if (typeof a.id !== 'string' || !a.id.trim()) continue;
    if (typeof a.typeId !== 'string' || !(a.typeId in ASSET_BLUEPRINT_MAP)) continue;
    if (typeof a.cityId !== 'string' || !CITY_MAP[a.cityId]) continue;

    const typeId = a.typeId as AssetTypeId;
    const bp = ASSET_BLUEPRINT_MAP[typeId];
    const commodityId =
      typeof a.commodityId === 'string' && bp.allowedCommodities.includes(a.commodityId)
        ? a.commodityId
        : bp.defaultCommodityId;
    const method: ProductionMethod =
      typeof a.method === 'string' && a.method in PRODUCTION_METHODS
        ? (a.method as ProductionMethod)
        : 'standard';
    const inputContract: InputContractType =
      typeof a.inputContract === 'string' && a.inputContract in INPUT_CONTRACTS
        ? (a.inputContract as InputContractType)
        : 'standard';

    const num = (v: unknown, fb: number): number =>
      typeof v === 'number' && Number.isFinite(v) ? v : fb;

    const tier = clamp(Math.floor(num(a.tier, 1)), 1, ASSET_TIERS.length);
    const baseAsset: ProductionAsset = {
      id: a.id.slice(0, 80),
      typeId,
      cityId: a.cityId,
      commodityId,
      tier,
      method,
      methodCooldownUntil: Math.max(1, Math.floor(num(a.methodCooldownUntil, 1))),
      inputContract,
      cycleProgress: clamp(Math.floor(num(a.cycleProgress, 0)), 0, bp.cycleDays),
      retoolDaysLeft: clamp(Math.floor(num(a.retoolDaysLeft, 0)), 0, c.maxRetoolDays),
      storedQty: 0,
      storedAvgCost: Math.max(0, Math.round(num(a.storedAvgCost, 0))),
      storedPurity: Number(clamp(num(a.storedPurity, 1), c.minPurity, c.maxPurity).toFixed(3)),
      assetHeat: clamp(roundTo(num(a.assetHeat, c.initialAssetHeat), 1), 0, 100),
      garrison: Math.max(0, Math.floor(num(a.garrison, 0))),
      ...(a.garrisonUnits && typeof a.garrisonUnits === 'object' && !Array.isArray(a.garrisonUnits)
        ? (() => {
            const gu = a.garrisonUnits as Record<string, unknown>;
            const cleanUnits: Record<CombatRankId, number> = {
              soldiers: Math.max(0, Math.floor(num(gu.soldiers, 0))),
              sicarios: Math.max(0, Math.floor(num(gu.sicarios, 0))),
              militia: Math.max(0, Math.floor(num(gu.militia, 0))),
              specops: Math.max(0, Math.floor(num(gu.specops, 0))),
            };
            return {
              garrison: sumGarrisonUnits(cleanUnits),
              garrisonUnits: cleanUnits,
            };
          })()
        : {}),
      mothballed: Boolean(a.mothballed),
      sealedDaysLeft: clamp(Math.floor(num(a.sealedDaysLeft, 0)), 0, c.maxSealedDays),
      investedCapEx: Math.max(0, Math.round(num(a.investedCapEx, bp.baseCapEx))),
      ownerId: typeof a.ownerId === 'string' && a.ownerId.trim() ? a.ownerId.slice(0, 80) : 'player',
    };
    const maxSt = getAssetMaxStorage(baseAsset);
    baseAsset.storedQty = clamp(Math.floor(num(a.storedQty, 0)), 0, maxSt);
    out.push(baseAsset);
  }
  return out;
}

export function isAssetStorageStandby(asset: ProductionAsset): boolean {
  if (asset.mothballed || safeNonNeg(asset.sealedDaysLeft) > 0) return false;
  return safeNonNeg(asset.storedQty) >= getAssetMaxStorage(asset);
}

export function getDuplicateAssetCount(
  assets: ProductionAsset[] = [],
  typeId: AssetTypeId,
  excludeAssetId?: string
): number {
  let count = 0;
  for (const a of assets || []) {
    if (a.typeId === typeId && a.id !== excludeAssetId) count += 1;
  }
  return count;
}

export function getAssetBuildCapEx(
  typeId: AssetTypeId,
  existingAssets: ProductionAsset[] = []
): { cost: number; existingCopies: number; mult: number } {
  const bp = ASSET_BLUEPRINT_MAP[typeId];
  if (!bp) return { cost: 0, existingCopies: 0, mult: 1 };
  const existingCopies = getDuplicateAssetCount(existingAssets, typeId);
  const idx = Math.min(existingCopies, DUPLICATE_ASSET_CAPEX_MULTS.length - 1);
  const mult = DUPLICATE_ASSET_CAPEX_MULTS[idx];
  return {
    cost: Math.round(bp.baseCapEx * mult),
    existingCopies,
    mult,
  };
}

export function getAssetDuplicateDrag(
  asset: ProductionAsset,
  allAssets?: ProductionAsset[]
): { extraCopies: number; opExMult: number; heatSuspMult: number } {
  if (!allAssets || allAssets.length <= 1) {
    return { extraCopies: 0, opExMult: 1, heatSuspMult: 1 };
  }
  const extraCopies = getDuplicateAssetCount(allAssets, asset.typeId, asset.id);
  return {
    extraCopies,
    opExMult: Number((1 + extraCopies * DUPLICATE_OPEX_DRAG_PER_COPY).toFixed(2)),
    heatSuspMult: Number((1 + extraCopies * DUPLICATE_HEAT_SUSP_DRAG_PER_COPY).toFixed(2)),
  };
}

export function getAssetDailyOpEx(
  asset: ProductionAsset,
  allAssets?: ProductionAsset[]
): number {
  const c = ASSET_ENGINE_CONSTANTS;
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  if (!bp) return 0;
  const tierCfg = getAssetTierConfig(asset.tier);
  const methodCfg = PRODUCTION_METHODS[asset.method] || PRODUCTION_METHODS.standard;
  const drag = getAssetDuplicateDrag(asset, allAssets);
  const base = bp.baseDailyOpEx * tierCfg.opExMult * methodCfg.costMult * drag.opExMult;
  if (asset.mothballed) return Math.round(base * c.mothballOpExRatio);
  if (safeNonNeg(asset.retoolDaysLeft) > 0) return Math.round(base * c.retoolOpExRatio);
  if (safeNonNeg(asset.storedQty) >= getAssetMaxStorage(asset)) return Math.round(base * c.standbyOpExRatio);
  return Math.round(base);
}

export function getAssetBatchInputCost(asset: ProductionAsset): number {
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  if (!bp) return 0;
  const tierCfg = getAssetTierConfig(asset.tier);
  const methodCfg = PRODUCTION_METHODS[asset.method] || PRODUCTION_METHODS.standard;
  const contractCfg = INPUT_CONTRACTS[asset.inputContract] || INPUT_CONTRACTS.standard;
  const nonIdealMult = bp.idealCities.includes(asset.cityId)
    ? 1.0
    : ASSET_ENGINE_CONSTANTS.nonIdealInputMult;
  return Math.round(
    bp.baseInputPerBatch *
      tierCfg.outputMult *
      methodCfg.costMult *
      contractCfg.costMult *
      nonIdealMult
  );
}

export function getAssetBatchOutput(asset: ProductionAsset): number {
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  if (!bp) return 1;
  const tierCfg = getAssetTierConfig(asset.tier);
  const methodCfg = PRODUCTION_METHODS[asset.method] || PRODUCTION_METHODS.standard;
  const volScale = getCommodityVolumeScale(asset.typeId, asset.commodityId);
  return Math.max(
    1,
    Math.round(bp.baseBatchOutput * tierCfg.outputMult * methodCfg.outputMult * volScale)
  );
}

export function getAssetUnitCostEstimate(
  asset: ProductionAsset,
  allAssets?: ProductionAsset[]
): number {
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  if (!bp) return 1;
  const batchOut = getAssetBatchOutput(asset);
  const cycleOpEx =
    getAssetDailyOpEx({ ...asset, mothballed: false, storedQty: 0 }, allAssets) * bp.cycleDays;
  const inputCost = getAssetBatchInputCost(asset);
  return Math.max(1, Math.round((cycleOpEx + inputCost) / Math.max(1, batchOut)));
}

export function getAssetUpgradeCost(asset: ProductionAsset): number | null {
  const tier = safeNonNegInt(asset.tier, 1);
  if (tier >= ASSET_TIERS.length) return null;
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  if (!bp) return null;
  const nextTierCfg = ASSET_TIERS[tier];
  return Math.round(bp.baseCapEx * nextTierCfg.upgradeCapExMult);
}

export function getAssetDailyHeatRate(asset: ProductionAsset, state: GameState): number {
  const c = ASSET_ENGINE_CONSTANTS;
  if (asset.mothballed || safeNonNeg(asset.sealedDaysLeft) > 0) return c.mothballOrSealedCoolRate;
  if (safeNonNeg(asset.storedQty) >= getAssetMaxStorage(asset)) return c.standbyCoolRate;

  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  if (!bp) return 0;
  const tierCfg = getAssetTierConfig(asset.tier);
  const methodCfg = PRODUCTION_METHODS[asset.method] || PRODUCTION_METHODS.standard;
  const contractCfg = INPUT_CONTRACTS[asset.inputContract] || INPUT_CONTRACTS.standard;
  const city = CITY_MAP[asset.cityId];
  const diff = getDifficultyConfig(state.difficulty);

  const isIdeal = bp.idealCities.includes(asset.cityId);
  const rawCityPolice = city?.policeMult ?? c.defaultCityPoliceMult;
  const policeFactor = isIdeal
    ? 1.0
    : Math.pow(Math.max(c.nonIdealPoliceFloor, rawCityPolice), c.nonIdealPoliceExponent);

  const drag = getAssetDuplicateDrag(asset, state.assets);
  const grossHeat =
    bp.baseHeatPerDay *
    tierCfg.heatMult *
    methodCfg.heatMult *
    contractCfg.heatMult *
    policeFactor *
    drag.heatSuspMult *
    diff.heatGainMult;

  const naturalCool =
    c.baseNaturalCool +
    (safeNonNegInt(state.frontLevel) >= c.highFrontCoolMinLevel ? c.highFrontCoolBonus : 0);
  const baseNet = grossHeat - naturalCool;
  const nonIdealResidualFloor =
    !isIdeal &&
    rawCityPolice >= c.nonIdealResidualPoliceMin &&
    bp.baseHeatPerDay >= c.nonIdealResidualHeatMin
      ? bp.baseHeatPerDay *
        c.nonIdealResidualRate *
        (rawCityPolice >= c.nonIdealResidualHighPoliceMin ? c.nonIdealResidualHighMult : 1.0)
      : -99;

  return roundTo(Math.max(nonIdealResidualFloor, baseNet), 1);
}

export function getTotalGarrisonedEnforcers(assets: ProductionAsset[] = []): number {
  return (assets || []).reduce(
    (sum, a) => sum + (hasSyncedGarrisonUnits(a) ? sumGarrisonUnits(a.garrisonUnits) : safeNonNegInt(a.garrison)),
    0
  );
}

/** Returns total garrisoned units broken down by combat rank across all assets. */
export function getTotalGarrisonedByRank(
  assets: ProductionAsset[] = [],
  fallbackCombatUnits?: Record<CombatRankId, number>
): Record<CombatRankId, number> {
  const totals = createEmptyGarrisonUnits();
  const remPool = fallbackCombatUnits ? { ...fallbackCombatUnits } : undefined;
  for (const a of assets || []) {
    const resolved = resolveAssetGarrisonUnits(a, remPool);
    for (const id of COMBAT_RANK_ORDER) {
      totals[id] += resolved[id];
      if (remPool) {
        remPool[id] = Math.max(0, safeNonNegInt(remPool[id]) - resolved[id]);
      }
    }
  }
  return totals;
}

/** Returns exact free (unassigned) fighters per rank available for garrisons or dismissal. */
export function getAvailableCombatUnitsByRank(state: GameState): Record<CombatRankId, number> {
  const norm = normalizeGangState(state.gang);
  const used = getTotalGarrisonedByRank(state.assets, norm.combatUnits);
  const avail = createEmptyGarrisonUnits();
  for (const id of COMBAT_RANK_ORDER) {
    avail[id] = Math.max(0, safeNonNegInt(norm.combatUnits[id]) - used[id]);
  }
  return avail;
}

export function getAvailableEnforcers(state: GameState): number {
  return Math.max(0, safeNonNegInt(state.gang.enforcers) - getTotalGarrisonedEnforcers(state.assets));
}

/** Delegates to single-source `clampGarrisonAllocations` in `localForce.ts`. */
export function clampAssetGarrisons(
  assets: ProductionAsset[] = [],
  maxEnforcers: number,
  combatUnits?: Record<CombatRankId, number>
): ProductionAsset[] {
  return clampGarrisonAllocations(assets, maxEnforcers, combatUnits);
}

export interface GarrisonDefenseAssessment {
  defenseScore: number;
  requiredDefense: number;
  defendOddsPct: number;
  perGuardPower: number;
  avgSurvivability: number;
  units: Record<CombatRankId, number>;
}

/**
 * Exact Per-Rank Garrison Defense using the actual fighter ranks stationed inside `asset`
 * and the single-source weapon condition curve from `localForce.ts` (eliminates cross-city SpecOps exploit!).
 */
export function computeGarrisonDefenseScore(
  asset: ProductionAsset,
  state: GameState
): GarrisonDefenseAssessment {
  const c = ASSET_ENGINE_CONSTANTS;
  const diff = getDifficultyConfig(state.difficulty);
  const norm = normalizeGangState(state.gang);
  const enforcerTierIdx = clamp(safeNonNegInt(norm.enforcerTier, 1) - 1, 0, ENFORCER_TIERS.length - 1);
  const enforcerTierMult = ENFORCER_TIERS[enforcerTierIdx].multiplier;

  const totalGangFighters = COMBAT_RANK_ORDER.reduce(
    (sum, id) => sum + safeNonNegInt(norm.combatUnits[id]),
    0
  );

  let assignedWeaponFp = 0;
  let slotsLeft = totalGangFighters;
  const weaponsDesc = [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower);
  for (const w of weaponsDesc) {
    if (slotsLeft <= 0) break;
    const stock = norm.arsenal[w.id];
    const cond = stock?.condition ?? 100;
    if (!stock || stock.qty <= 0 || cond <= LOCAL_FORCE_CONSTANTS.jammedConditionMax) continue;
    const ammoSupported = Math.floor(safeNonNeg(stock.ammo) / Math.max(1, w.ammoPerFight));
    const readyCount = Math.min(safeNonNegInt(stock.qty), ammoSupported, slotsLeft);
    if (readyCount <= 0) continue;
    assignedWeaponFp += readyCount * w.firepower * getWeaponConditionMultiplier(cond);
    slotsLeft -= readyCount;
  }
  const avgWeaponPerFighter =
    totalGangFighters > 0 ? safeDivide(assignedWeaponFp, totalGangFighters, 0) : 0;

  const units = resolveAssetGarrisonUnits(asset, norm.combatUnits);
  const garrison = sumGarrisonUnits(units);

  let rawDefenseScore = 0;
  let totalSurv = 0;
  for (const r of COMBAT_RANKS) {
    const cnt = units[r.id];
    if (cnt <= 0) continue;
    const unitPower = Math.max(
      c.minPerGuardPower,
      (r.baseFirepower + avgWeaponPerFighter * r.weaponSynergy * c.garrisonWeaponFactor) * enforcerTierMult
    );
    rawDefenseScore += cnt * unitPower;
    totalSurv += cnt * r.survivability;
  }

  const defenseScore = Math.round(rawDefenseScore);
  const perGuardPower = garrison > 0 ? Math.round(rawDefenseScore / garrison) : c.minPerGuardPower;
  const avgSurvivability = garrison > 0 ? roundTo(totalSurv / garrison, 2) : 1.0;

  const requiredDefense = Math.round(
    c.requiredDefenseBase + safeNonNegInt(asset.tier, 1) * c.requiredDefensePerTier * diff.raidPowerMult
  );
  const defendOdds =
    garrison > 0
      ? Math.min(c.defendOddsCap, safeDivide(defenseScore, Math.max(1, requiredDefense), 0) * c.defendOddsScale)
      : 0;

  return {
    defenseScore,
    requiredDefense,
    defendOddsPct: Math.round(defendOdds * 100),
    perGuardPower,
    avgSurvivability,
    units,
  };
}

export function getTotalAssetEquity(state: GameState): number {
  const c = ASSET_ENGINE_CONSTANTS;
  if (!state.assets || state.assets.length === 0) return 0;
  let total = 0;
  for (const a of state.assets) {
    total += Math.round(safeNonNeg(a.investedCapEx) * c.capExLiquidationRatio);
    const stored = safeNonNeg(a.storedQty);
    if (stored > 0) {
      const basePrice = safeNonNeg(COMMODITY_MAP[a.commodityId]?.basePrice ?? a.storedAvgCost);
      const purity = safeNonNeg(a.storedPurity, 1) || 1;
      total += Math.round(stored * basePrice * purity);
    }
  }
  return total;
}

export function getAssetLiquidationBreakdown(asset: ProductionAsset): {
  capExRefund: number;
  stockSalvage: number;
  totalRefund: number;
} {
  const c = ASSET_ENGINE_CONSTANTS;
  const capExRefund = Math.round(safeNonNeg(asset.investedCapEx) * c.capExLiquidationRatio);
  const stored = safeNonNeg(asset.storedQty);
  const stockSalvage =
    stored > 0
      ? Math.round(
          stored *
            safeNonNeg(COMMODITY_MAP[asset.commodityId]?.basePrice ?? asset.storedAvgCost) *
            (safeNonNeg(asset.storedPurity, 1) || 1) *
            c.stockSalvageRatio
        )
      : 0;
  return {
    capExRefund,
    stockSalvage,
    totalRefund: capExRefund + stockSalvage,
  };
}
