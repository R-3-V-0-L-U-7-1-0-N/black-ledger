import {
  ASSET_BLUEPRINT_MAP,
  ASSET_TIERS,
  DUPLICATE_ASSET_CAPEX_MULTS,
  DUPLICATE_HEAT_SUSP_DRAG_PER_COPY,
  DUPLICATE_OPEX_DRAG_PER_COPY,
  INPUT_CONTRACTS,
  PRODUCTION_METHODS,
  getIndustrialSynergies,
  getMaxAssets,
} from '../data/assets';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  COMBAT_RANKS,
  ENFORCER_TIERS,
  WEAPON_CATALOG,
  normalizeGangState,
} from '../data/upgrades';
import {
  AssetTypeId,
  GameState,
  InputContractType,
  PagerMessage,
  ProductionAsset,
  ProductionMethod,
} from './types';
import { getCargoCapacity, getCargoUsed, getNetWorth } from './market';
import { AGRICULTURAL_COMMODITIES, getAssetPhysicsKind, getPrecursorCityPrice, getPrecursorsPerBatch } from './economy';
import { nextRand } from './prng';
import { awardReputation } from './reputation';
import { LedgerEntryInput, recordLedger } from './ledger';
import { getCouncilPrecursorModifiers } from './councilDecrees';
import { isLayingLow } from './heatOps';

function pushLog(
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
      {
        id: `log-${state.day}-${nextSeq}`,
        day: state.day,
        type,
        textAr,
        textEn,
      },
      ...state.pagerLog,
    ].slice(0, 80),
  };
}

function spendFunds(
  state: GameState,
  cost: number,
  allowChecking: boolean = true
): { dirtyCash: number; cleanCash: number; checking: number } | null {
  const available =
    state.dirtyCash + state.cleanCash + (allowChecking ? state.bank.checking : 0);
  if (available < cost) return null;

  let rem = cost;
  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  let checking = state.bank.checking;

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

export function getAssetTierConfig(tier: number) {
  const idx = Math.max(0, Math.min(ASSET_TIERS.length - 1, tier - 1));
  return ASSET_TIERS[idx];
}

/**
 * Deep-sanitizes ProductionAsset arrays from .blsave imports or Sandbox snapshots
 * so malformed typeId, commodityId, method, contract, or NaN fields can never crash UI/engine.
 */
export function normalizeProductionAssets(raw: unknown): ProductionAsset[] {
  if (!Array.isArray(raw)) return [];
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

    const num = (v: unknown, fb: number) =>
      typeof v === 'number' && Number.isFinite(v) ? v : fb;

    const tier = Math.max(1, Math.min(ASSET_TIERS.length, Math.floor(num(a.tier, 1))));
    const baseAsset: ProductionAsset = {
      id: a.id.slice(0, 80),
      typeId,
      cityId: a.cityId,
      commodityId,
      tier,
      method,
      methodCooldownUntil: Math.max(1, Math.floor(num(a.methodCooldownUntil, 1))),
      inputContract,
      cycleProgress: Math.max(0, Math.min(bp.cycleDays, Math.floor(num(a.cycleProgress, 0)))),
      retoolDaysLeft: Math.max(0, Math.min(10, Math.floor(num(a.retoolDaysLeft, 0)))),
      storedQty: 0,
      storedAvgCost: Math.max(0, Math.round(num(a.storedAvgCost, 0))),
      storedPurity: Math.max(0.5, Math.min(2.0, Number(num(a.storedPurity, 1).toFixed(3)))),
      assetHeat: Math.max(0, Math.min(100, Math.round(num(a.assetHeat, 5) * 10) / 10)),
      garrison: Math.max(0, Math.floor(num(a.garrison, 0))),
      mothballed: Boolean(a.mothballed),
      sealedDaysLeft: Math.max(0, Math.min(30, Math.floor(num(a.sealedDaysLeft, 0)))),
      investedCapEx: Math.max(0, Math.round(num(a.investedCapEx, bp.baseCapEx))),
      ownerId: typeof a.ownerId === 'string' && a.ownerId.trim() ? a.ownerId.slice(0, 80) : 'player',
    };
    const maxSt = getAssetMaxStorage(baseAsset);
    baseAsset.storedQty = Math.max(0, Math.min(maxSt, Math.floor(num(a.storedQty, 0))));
    out.push(baseAsset);
  }
  return out;
}

function getCommodityVolumeScale(
  typeId: AssetTypeId,
  commodityId: string
): number {
  const bp = ASSET_BLUEPRINT_MAP[typeId];
  const defItem = COMMODITY_MAP[bp.defaultCommodityId];
  const curItem = COMMODITY_MAP[commodityId];
  if (!defItem || !curItem || defItem.id === curItem.id) return 1;
  const ratio = defItem.basePrice / Math.max(10, curItem.basePrice);
  return Math.max(0.45, Math.min(3.5, Math.pow(ratio, 0.85)));
}

export function isAssetStorageStandby(asset: ProductionAsset): boolean {
  if (asset.mothballed || asset.sealedDaysLeft > 0) return false;
  return asset.storedQty >= getAssetMaxStorage(asset);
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
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  const tierCfg = getAssetTierConfig(asset.tier);
  const methodCfg = PRODUCTION_METHODS[asset.method];
  const drag = getAssetDuplicateDrag(asset, allAssets);
  const base = bp.baseDailyOpEx * tierCfg.opExMult * methodCfg.costMult * drag.opExMult;
  if (asset.mothballed) return Math.round(base * 0.25);
  // Retooling facilities pay 50% technician setup upkeep instead of 100% full production bleed
  if (asset.retoolDaysLeft > 0) return Math.round(base * 0.5);
  // Phase 3 Endgame Relief: Full-storage idle facilities throttle to 30% Standby OpEx instead of full bleed
  if (asset.storedQty >= getAssetMaxStorage(asset)) return Math.round(base * 0.3);
  return Math.round(base);
}

export function getAssetBatchInputCost(asset: ProductionAsset): number {
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  const tierCfg = getAssetTierConfig(asset.tier);
  const methodCfg = PRODUCTION_METHODS[asset.method];
  const contractCfg = INPUT_CONTRACTS[asset.inputContract];
  const nonIdealMult = bp.idealCities.includes(asset.cityId) ? 1.0 : 1.45;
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
  const tierCfg = getAssetTierConfig(asset.tier);
  const methodCfg = PRODUCTION_METHODS[asset.method];
  const volScale = getCommodityVolumeScale(asset.typeId, asset.commodityId);
  return Math.max(
    1,
    Math.round(bp.baseBatchOutput * tierCfg.outputMult * methodCfg.outputMult * volScale)
  );
}

export function getAssetMaxStorage(asset: ProductionAsset): number {
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  const tierCfg = getAssetTierConfig(asset.tier);
  const volScale = Math.max(
    0.75,
    Math.min(3.0, getCommodityVolumeScale(asset.typeId, asset.commodityId))
  );
  return Math.max(20, Math.round(bp.baseStorage * tierCfg.storageMult * volScale));
}

export function getAssetUnitCostEstimate(
  asset: ProductionAsset,
  allAssets?: ProductionAsset[]
): number {
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  const batchOut = getAssetBatchOutput(asset);
  const cycleOpEx =
    getAssetDailyOpEx({ ...asset, mothballed: false, storedQty: 0 }, allAssets) * bp.cycleDays;
  const inputCost = getAssetBatchInputCost(asset);
  return Math.max(1, Math.round((cycleOpEx + inputCost) / Math.max(1, batchOut)));
}

export function getAssetUpgradeCost(asset: ProductionAsset): number | null {
  if (asset.tier >= ASSET_TIERS.length) return null;
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  const nextTierCfg = ASSET_TIERS[asset.tier];
  return Math.round(bp.baseCapEx * nextTierCfg.upgradeCapExMult);
}

export function getAssetDailyHeatRate(
  asset: ProductionAsset,
  state: GameState
): number {
  if (asset.mothballed || asset.sealedDaysLeft > 0) return -3.0;
  if (asset.storedQty >= getAssetMaxStorage(asset)) return -1.0;
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  const tierCfg = getAssetTierConfig(asset.tier);
  const methodCfg = PRODUCTION_METHODS[asset.method];
  const contractCfg = INPUT_CONTRACTS[asset.inputContract];
  const city = CITY_MAP[asset.cityId];
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];

  const isIdeal = bp.idealCities.includes(asset.cityId);
  const rawCityPolice = city?.policeMult ?? 1.2;
  const policeFactor = isIdeal ? 1.0 : Math.pow(Math.max(1.15, rawCityPolice), 1.35);

  const drag = getAssetDuplicateDrag(asset, state.assets);
  const grossHeat =
    bp.baseHeatPerDay *
    tierCfg.heatMult *
    methodCfg.heatMult *
    contractCfg.heatMult *
    policeFactor *
    drag.heatSuspMult *
    diff.heatGainMult;

  const naturalCool = 1.5 + (state.frontLevel >= 3 ? 0.6 : 0);
  const baseNet = grossHeat - naturalCool;
  // Anti-Exploit: Running a heavy non-ideal lab inside a high-police luxury hub (e.g. Tokyo Refinery)
  // always leaves an unshieldable residual heat signature even under Shell Cover + Shell Import.
  const nonIdealResidualFloor =
    !isIdeal && rawCityPolice >= 1.4 && bp.baseHeatPerDay >= 2.5
      ? bp.baseHeatPerDay * 0.35 * (rawCityPolice >= 1.8 ? 1.35 : 1.0)
      : -99;
  return Math.round(Math.max(nonIdealResidualFloor, baseNet) * 10) / 10;
}

export function getTotalGarrisonedEnforcers(assets: ProductionAsset[] = []): number {
  return assets.reduce((sum, a) => sum + (a.garrison || 0), 0);
}

export function getAvailableEnforcers(state: GameState): number {
  return Math.max(0, state.gang.enforcers - getTotalGarrisonedEnforcers(state.assets));
}

/** Ensures total garrisoned guards across all sites never exceeds surviving gang enforcers */
export function clampAssetGarrisons(
  assets: ProductionAsset[] = [],
  maxEnforcers: number
): ProductionAsset[] {
  let pool = Math.max(0, Math.floor(maxEnforcers || 0));
  return (assets || []).map((a) => {
    const keep = Math.min(Math.max(0, a.garrison || 0), pool);
    pool = Math.max(0, pool - keep);
    return keep === a.garrison ? a : { ...a, garrison: keep };
  });
}

export interface GarrisonDefenseAssessment {
  defenseScore: number;
  requiredDefense: number;
  defendOddsPct: number;
  perGuardPower: number;
}

/**
 * Phase 3 Weighted Garrison Defense:
 * Evaluates garrison strength using actual Combat Rank quality (baseFirepower, weaponSynergy)
 * and armed arsenal firepower (WEAPON_MAP.firepower) rather than raw headcount alone.
 */
export function computeGarrisonDefenseScore(
  asset: ProductionAsset,
  state: GameState
): GarrisonDefenseAssessment {
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const norm = normalizeGangState(state.gang);
  const enforcerTierIdx = Math.max(
    0,
    Math.min(ENFORCER_TIERS.length - 1, (norm.enforcerTier || 1) - 1)
  );
  const enforcerTierMult = ENFORCER_TIERS[enforcerTierIdx].multiplier;

  let totalBaseFp = 0;
  let totalSynergy = 0;
  let totalFighters = 0;
  for (const r of COMBAT_RANKS) {
    const cnt = norm.combatUnits[r.id] || 0;
    if (cnt > 0) {
      totalBaseFp += cnt * r.baseFirepower;
      totalSynergy += cnt * r.weaponSynergy;
      totalFighters += cnt;
    }
  }

  let assignedWeaponFp = 0;
  let slotsLeft = totalFighters;
  const weaponsDesc = [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower);
  for (const w of weaponsDesc) {
    if (slotsLeft <= 0) break;
    const stock = norm.arsenal?.[w.id];
    if (!stock || stock.qty <= 0 || (stock.condition ?? 100) <= 10) continue;
    const ammoSupported = Math.floor(stock.ammo / Math.max(1, w.ammoPerFight));
    const readyCount = Math.min(stock.qty, ammoSupported, slotsLeft);
    if (readyCount <= 0) continue;
    const condMult =
      stock.condition >= 75
        ? 1.0
        : stock.condition >= 40
        ? 0.65 + ((stock.condition - 40) / 35) * 0.35
        : 0.42;
    assignedWeaponFp += readyCount * w.firepower * condMult;
    slotsLeft -= readyCount;
  }

  const avgBaseFp = totalFighters > 0 ? totalBaseFp / totalFighters : 12;
  const avgSynergy = totalFighters > 0 ? totalSynergy / totalFighters : 1.0;
  const avgWeaponPerFighter = totalFighters > 0 ? assignedWeaponFp / totalFighters : 0;

  const perGuardPower = Math.max(
    14,
    Math.round((avgBaseFp + avgWeaponPerFighter * avgSynergy * 0.55) * enforcerTierMult)
  );
  const defenseScore = Math.round((asset.garrison || 0) * perGuardPower);
  const requiredDefense = Math.round(24 + asset.tier * 20 * diff.raidPowerMult);
  const defendOdds =
    asset.garrison > 0
      ? Math.min(0.92, (defenseScore / Math.max(1, requiredDefense)) * 0.78)
      : 0;

  return {
    defenseScore,
    requiredDefense,
    defendOddsPct: Math.round(defendOdds * 100),
    perGuardPower,
  };
}

export function getTotalAssetEquity(state: GameState): number {
  if (!state.assets || state.assets.length === 0) return 0;
  let total = 0;
  for (const a of state.assets) {
    total += Math.round(a.investedCapEx * 0.55);
    if (a.storedQty > 0) {
      const basePrice = COMMODITY_MAP[a.commodityId]?.basePrice ?? a.storedAvgCost;
      total += Math.round(a.storedQty * basePrice * (a.storedPurity || 1));
    }
  }
  return total;
}

export function buildAsset(
  state: GameState,
  typeId: AssetTypeId,
  cityId: string,
  actorId: string = 'player'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  const bp = ASSET_BLUEPRINT_MAP[typeId];
  const city = CITY_MAP[cityId];
  if (!bp || !city) return state;

  const assets = state.assets || [];
  const maxAssets = getMaxAssets(state.frontLevel);
  if (assets.length >= maxAssets) return state;
  if (state.frontLevel < bp.unlockFrontLevel) return state;

  const netWorth = getNetWorth(state, actorId);
  if (netWorth < bp.unlockNetWorth) return state;
  if (city.unlockMinNetWorth > 0 && netWorth < city.unlockMinNetWorth) return state;
  if (bp.agricultural && !bp.idealCities.includes(cityId)) return state;

  const capExInfo = getAssetBuildCapEx(typeId, assets);
  const buildCost = capExInfo.cost;
  const paid = spendFunds(state, buildCost, true);
  if (!paid) return state;

  const newAsset: ProductionAsset = {
    id: `asset-${typeId}-${state.day}-${state.logSeq + 1}`,
    typeId,
    cityId,
    commodityId: bp.defaultCommodityId,
    tier: 1,
    method: 'standard',
    methodCooldownUntil: state.day,
    inputContract: 'standard',
    cycleProgress: 0,
    retoolDaysLeft: 0,
    storedQty: 0,
    storedAvgCost: 0,
    storedPurity: 1.0,
    assetHeat: 5,
    garrison: 0,
    mothballed: false,
    sealedDaysLeft: 0,
    investedCapEx: buildCost,
    ownerId: actorId,
  };

  let next = pushLog(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      bank: { ...state.bank, checking: paid.checking },
      assets: [...assets, newAsset],
    },
    'success',
    `تم تأسيس ${bp.nameAr} في ${city.nameAr} مقابل $${buildCost.toLocaleString()}${
      capExInfo.existingCopies > 0 ? ` (نسخة #${capExInfo.existingCopies + 1} ×${capExInfo.mult})` : ''
    }!`,
    `Established ${bp.nameEn} in ${city.nameEn} for $${buildCost.toLocaleString()}${
      capExInfo.existingCopies > 0 ? ` (Copy #${capExInfo.existingCopies + 1} ×${capExInfo.mult})` : ''
    }!`
  );
  // One-time milestone per blueprint type prevents infinite same-day Build -> Liquidate RP farming (S1.7)
  next = awardReputation(
    next,
    25,
    `تأسيس منشأة ${bp.nameAr}`,
    `Established ${bp.nameEn}`,
    { milestoneKey: `asset_build_${typeId}`, actorId }
  );
  next = awardReputation(
    next,
    80,
    'إنجاز: تأسيس أول أصل إنتاجي',
    'Milestone: Established your first production facility',
    { milestoneKey: 'first_asset', actorId }
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'asset_build',
    cityId,
    titleAr: `تأسيس منشأة: ${bp.nameAr}`,
    titleEn: `Built Facility: ${bp.nameEn}`,
    detailAr: `المدينة: ${city.nameAr} • رأس المال: $${buildCost.toLocaleString()}`,
    detailEn: `City: ${city.nameEn} • CapEx: $${buildCost.toLocaleString()}`,
    cashDelta: -buildCost,
    severity: 'positive',
  });
}

export function upgradeAsset(
  state: GameState,
  assetId: string,
  actorId: string = 'player'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  const asset = (state.assets || []).find((a) => a.id === assetId);
  if (!asset || asset.sealedDaysLeft > 0) return state;

  const cost = getAssetUpgradeCost(asset);
  if (cost === null) return state;

  const paid = spendFunds(state, cost, true);
  if (!paid) return state;

  const nextTier = asset.tier + 1;
  const tierCfg = getAssetTierConfig(nextTier);
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];

  let next = pushLog(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      bank: { ...state.bank, checking: paid.checking },
      assets: state.assets.map((a) =>
        a.id === assetId
          ? {
              ...a,
              tier: nextTier,
              investedCapEx: a.investedCapEx + cost,
            }
          : a
      ),
    },
    'success',
    `تمت ترقية ${bp.nameAr} إلى المستوى ${nextTier} (${tierCfg.nameAr} • نقاء ${tierCfg.purity}x)!`,
    `Upgraded ${bp.nameEn} to Tier ${nextTier} (${tierCfg.nameEn} • ${tierCfg.purity}x Purity)!`
  );
  next = awardReputation(
    next,
    30,
    `ترقية ${bp.nameAr} إلى Tier ${nextTier}`,
    `Upgraded ${bp.nameEn} to Tier ${nextTier}`,
    { milestoneKey: `asset_tier_${asset.typeId}_${nextTier}`, actorId }
  );
  if (nextTier >= 4) {
    next = awardReputation(
      next,
      120,
      'إنجاز: تشغيل مصنع بمستوى Tier 4 الفائق',
      'Milestone: Reached Tier 4 Industrial Production',
      { milestoneKey: 'tier4_asset', actorId }
    );
  }
  return recordLedger(next, {
    category: 'empire',
    kind: 'asset_upgrade',
    cityId: asset.cityId,
    titleAr: `ترقية ${bp.nameAr} إلى Tier ${nextTier}`,
    titleEn: `Upgraded ${bp.nameEn} to Tier ${nextTier}`,
    detailAr: `نقاء ${tierCfg.purity}x • التكلفة: $${cost.toLocaleString()}`,
    detailEn: `${tierCfg.purity}x Purity • Cost: $${cost.toLocaleString()}`,
    cashDelta: -cost,
    severity: 'positive',
  });
}

export function switchAssetCommodity(
  state: GameState,
  assetId: string,
  commodityId: string
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  const asset = (state.assets || []).find((a) => a.id === assetId);
  if (!asset || asset.sealedDaysLeft > 0 || asset.commodityId === commodityId) return state;

  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  if (!bp.allowedCommodities.includes(commodityId)) return state;
  if (asset.storedQty > 0) {
    return pushLog(
      state,
      'warn',
      'فرّغ مخزون الموقع أولاً قبل تبديل خط الإنتاج.',
      'Empty site storage before switching production line.'
    );
  }

  const item = COMMODITY_MAP[commodityId];
  return pushLog(
    {
      ...state,
      assets: state.assets.map((a) =>
        a.id === assetId
          ? {
              ...a,
              commodityId,
              cycleProgress: 0,
              retoolDaysLeft: 2,
            }
          : a
      ),
    },
    'info',
    `تم تحويل خط إنتاج ${bp.nameAr} إلى ${item.nameAr} (فترة تجهيز يومان).`,
    `Retooling ${bp.nameEn} line to produce ${item.nameEn} (2-day setup).`
  );
}

export function setAssetMethod(
  state: GameState,
  assetId: string,
  method: ProductionMethod
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  const asset = (state.assets || []).find((a) => a.id === assetId);
  const methodCfg = PRODUCTION_METHODS[method];
  if (!asset || asset.sealedDaysLeft > 0 || !methodCfg || asset.method === method) return state;
  if (state.day < asset.methodCooldownUntil) return state;
  if (state.frontLevel < methodCfg.minFrontLevel) return state;

  return pushLog(
    {
      ...state,
      assets: state.assets.map((a) =>
        a.id === assetId
          ? { ...a, method, methodCooldownUntil: state.day + 3 }
          : a
      ),
    },
    'info',
    `تم تغيير أسلوب التشغيل إلى: ${methodCfg.nameAr}.`,
    `Switched production method to: ${methodCfg.nameEn}.`
  );
}

export function setAssetContract(
  state: GameState,
  assetId: string,
  contract: InputContractType
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  const asset = (state.assets || []).find((a) => a.id === assetId);
  const cfg = INPUT_CONTRACTS[contract];
  if (!asset || asset.sealedDaysLeft > 0 || !cfg || asset.inputContract === contract) return state;
  if (state.frontLevel < cfg.minFrontLevel) return state;

  return pushLog(
    {
      ...state,
      assets: state.assets.map((a) =>
        a.id === assetId ? { ...a, inputContract: contract } : a
      ),
    },
    'info',
    `تم تحديث عقد الإمداد إلى: ${cfg.nameAr}.`,
    `Updated input supply contract to: ${cfg.nameEn}.`
  );
}

export function toggleMothballAsset(state: GameState, assetId: string): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  const asset = (state.assets || []).find((a) => a.id === assetId);
  if (!asset || asset.sealedDaysLeft > 0) return state;
  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  const nextVal = !asset.mothballed;

  return pushLog(
    {
      ...state,
      assets: state.assets.map((a) =>
        a.id === assetId ? { ...a, mothballed: nextVal } : a
      ),
    },
    'info',
    nextVal
      ? `تم تجميد ${bp.nameAr} مؤقتًا (مصاريف 25% وتبريد مضاعف للحرارة).`
      : `تم إعادة تشغيل ${bp.nameAr}.`,
    nextVal
      ? `Mothballed ${bp.nameEn} (25% upkeep, 2x Heat cooling).`
      : `Resumed operations at ${bp.nameEn}.`
  );
}

export function assignAssetGarrison(
  state: GameState,
  assetId: string,
  delta: number
): GameState {
  const safeDelta = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state) || safeDelta === 0) {
    return state;
  }
  const asset = (state.assets || []).find((a) => a.id === assetId);
  if (!asset) return state;

  // Block reinforcing a sealed site with new guards, while allowing withdrawal of existing guards
  if (safeDelta > 0 && asset.sealedDaysLeft > 0) return state;
  if (safeDelta > 0 && getAvailableEnforcers(state) < safeDelta) return state;
  const nextGarrison = Math.max(0, asset.garrison + safeDelta);

  return {
    ...state,
    assets: state.assets.map((a) =>
      a.id === assetId ? { ...a, garrison: nextGarrison } : a
    ),
  };
}

export function collectAssetOutput(
  state: GameState,
  assetId: string,
  requestedQty?: number
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  const asset = (state.assets || []).find((a) => a.id === assetId);
  if (!asset || asset.sealedDaysLeft > 0 || asset.storedQty <= 0) return state;
  if (asset.cityId !== state.cityId) return state;

  const item = COMMODITY_MAP[asset.commodityId];
  if (!item) return state;

  const freeCargo = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));
  const maxFit = Math.floor(freeCargo / item.weight);
  const safeReq =
    typeof requestedQty === 'number' && Number.isFinite(requestedQty) && requestedQty > 0
      ? Math.floor(requestedQty)
      : asset.storedQty;
  const takeQty = Math.min(asset.storedQty, maxFit, safeReq);
  if (takeQty <= 0) return state;

  const prev = state.inventory[asset.commodityId] || { qty: 0, avgCost: 0, purity: 1 };
  const prevPurity = prev.purity ?? 1;
  const nextQty = prev.qty + takeQty;
  const nextAvgCost = Math.round(
    (prev.qty * prev.avgCost + takeQty * asset.storedAvgCost) / nextQty
  );
  const nextPurity = Number(
    ((prev.qty * prevPurity + takeQty * (asset.storedPurity || 1)) / nextQty).toFixed(3)
  );

  const nextState = pushLog(
    {
      ...state,
      inventory: {
        ...state.inventory,
        [asset.commodityId]: {
          qty: nextQty,
          avgCost: nextAvgCost,
          purity: nextPurity,
        },
      },
      assets: state.assets.map((a) =>
        a.id === assetId ? { ...a, storedQty: a.storedQty - takeQty } : a
      ),
    },
    'success',
    `استلمت ${takeQty} وحدة من ${item.nameAr} (نقاء ${asset.storedPurity}x) من مخزن الموقع.`,
    `Collected ${takeQty}x ${item.nameEn} (${asset.storedPurity}x Purity) from site storage.`
  );
  return recordLedger(nextState, {
    category: 'trade',
    kind: 'asset_collect',
    cityId: asset.cityId,
    itemId: asset.commodityId,
    qty: takeQty,
    unitPrice: asset.storedAvgCost,
    titleAr: `استلام إنتاج: ${takeQty} ${item.nameAr}`,
    titleEn: `Collected Output: ${takeQty}x ${item.nameEn}`,
    detailAr: `نقاء ${asset.storedPurity}x • تكلفة الوحدة ~$${asset.storedAvgCost.toLocaleString()}`,
    detailEn: `${asset.storedPurity}x Purity • Unit cost ~$${asset.storedAvgCost.toLocaleString()}`,
    severity: 'positive',
  });
}

export function getAssetLiquidationBreakdown(asset: ProductionAsset): {
  capExRefund: number;
  stockSalvage: number;
  totalRefund: number;
} {
  const capExRefund = Math.round(asset.investedCapEx * 0.55);
  const stockSalvage =
    asset.storedQty > 0
      ? Math.round(
          asset.storedQty *
            (COMMODITY_MAP[asset.commodityId]?.basePrice ?? asset.storedAvgCost) *
            (asset.storedPurity || 1) *
            0.5
        )
      : 0;
  return {
    capExRefund,
    stockSalvage,
    totalRefund: capExRefund + stockSalvage,
  };
}

export function liquidateAsset(state: GameState, assetId: string): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  const asset = (state.assets || []).find((a) => a.id === assetId);
  if (!asset || asset.sealedDaysLeft > 0) return state;

  const bp = ASSET_BLUEPRINT_MAP[asset.typeId];
  const { capExRefund, stockSalvage, totalRefund } = getAssetLiquidationBreakdown(asset);

  const nextState = pushLog(
    {
      ...state,
      dirtyCash: state.dirtyCash + totalRefund,
      assets: state.assets.filter((a) => a.id !== assetId),
    },
    'warn',
    stockSalvage > 0
      ? `تمت تصفية ${bp.nameAr} واسترداد $${totalRefund.toLocaleString()} ($${capExRefund.toLocaleString()} رأس مال + $${stockSalvage.toLocaleString()} تصفية ${asset.storedQty} وحدة مخزّنة).`
      : `تمت تصفية ${bp.nameAr} واسترداد $${totalRefund.toLocaleString()} (55% من رأس المال).`,
    stockSalvage > 0
      ? `Liquidated ${bp.nameEn} for $${totalRefund.toLocaleString()} ($${capExRefund.toLocaleString()} CapEx + $${stockSalvage.toLocaleString()} 50% salvage on ${asset.storedQty} stored units).`
      : `Liquidated ${bp.nameEn} for $${totalRefund.toLocaleString()} (55% CapEx recovery).`
  );
  return recordLedger(nextState, {
    category: 'empire',
    kind: 'asset_liquidate',
    cityId: asset.cityId,
    titleAr: `تصفية منشأة: ${bp.nameAr}`,
    titleEn: `Liquidated Facility: ${bp.nameEn}`,
    detailAr:
      stockSalvage > 0
        ? `55% رأس المال ($${capExRefund.toLocaleString()}) + 50% تصفية مخزون ($${stockSalvage.toLocaleString()})`
        : `استرداد 55% من رأس المال (+$${totalRefund.toLocaleString()})`,
    detailEn:
      stockSalvage > 0
        ? `55% CapEx ($${capExRefund.toLocaleString()}) + 50% stored stock salvage ($${stockSalvage.toLocaleString()})`
        : `Recovered 55% CapEx (+$${totalRefund.toLocaleString()})`,
    cashDelta: totalRefund,
    severity: 'warn',
  });
}

export function processDailyAssetsTick(state: GameState): {
  nextAssets: ProductionAsset[];
  dirtyCash: number;
  cleanCash: number;
  checking: number;
  precursors: number;
  enforcersLost: number;
  heatDelta: number;
  suspicionDelta: number;
  loyaltyDelta: number;
  repelledSiteRaids: number;
  sealedSites: number;
  dismantledSites: number;
  opExSpent: number;
  inputCostSpent: number;
  nextPrng: number;
  logs: { type: PagerMessage['type']; ar: string; en: string }[];
  ledgerEntries: LedgerEntryInput[];
} {
  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  let checking = state.bank.checking;
  let precursors = state.precursors ?? 0;
  let enforcersLost = 0;
  let heatDelta = 0;
  let suspicionDelta = 0;
  let loyaltyDelta = 0;
  let repelledSiteRaids = 0;
  let sealedSites = 0;
  let dismantledSites = 0;
  let opExSpent = 0;
  let inputCostSpent = 0;
  let rng = state.prngState;
  const logs: { type: PagerMessage['type']; ar: string; en: string }[] = [];
  const ledgerEntries: LedgerEntryInput[] = [];

  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  // Garrison defense now uses weighted combat rank + armed arsenal firepower via computeGarrisonDefenseScore

  const raidProbByDiff: Record<string, number> = {
    easy: 0.1,
    medium: 0.14,
    hard: 0.19,
    legendary: 0.25,
  };
  const dismantleProbByDiff: Record<string, number> = {
    easy: 0.35,
    medium: 0.5,
    hard: 0.65,
    legendary: 0.85,
  };

  const allAssetsSnapshot = state.assets || [];
  const synergies = getIndustrialSynergies(allAssetsSnapshot);
  if (synergies.dailyLoyaltyBonus > 0) {
    loyaltyDelta += synergies.dailyLoyaltyBonus;
  }

  let remainingEnforcersPool = state.gang.enforcers;
  const survivingAssets: ProductionAsset[] = [];

  for (const rawAsset of allAssetsSnapshot) {
    const bp = ASSET_BLUEPRINT_MAP[rawAsset.typeId];
    const city = CITY_MAP[rawAsset.cityId];
    const item = COMMODITY_MAP[rawAsset.commodityId];
    if (!bp || !city || !item) continue;

    const physics = getAssetPhysicsKind(rawAsset.typeId);
    const clampedGarrison = Math.min(rawAsset.garrison || 0, remainingEnforcersPool);
    remainingEnforcersPool = Math.max(0, remainingEnforcersPool - clampedGarrison);

    let asset: ProductionAsset = { ...rawAsset, garrison: clampedGarrison };

    // Organic agricultural produce freshness decay (refined Heroin/Morphine powders remain stable)
    if (
      AGRICULTURAL_COMMODITIES.has(asset.commodityId) &&
      asset.storedQty > 0 &&
      asset.storedPurity > 0.9
    ) {
      asset.storedPurity = Math.max(0.9, Number((asset.storedPurity - 0.005).toFixed(3)));
    }

    // 1. Sealed facility countdown
    if (asset.sealedDaysLeft > 0) {
      asset.sealedDaysLeft -= 1;
      asset.assetHeat = Math.max(0, Math.round((asset.assetHeat - 3.0) * 10) / 10);
      if (asset.sealedDaysLeft === 0) {
        logs.push({
          type: 'info',
          ar: `انتهى تشميع ${bp.nameAr} في ${city.nameAr} ويمكنك استئناف التشغيل الآن.`,
          en: `${bp.nameEn} in ${city.nameEn} is unsealed and ready to operate.`,
        });
      }
      survivingAssets.push(asset);
      continue;
    }

    // 2. Daily Fixed OpEx (includes Duplicate Drag if owning multiple copies of same blueprint)
    const dailyOpEx = getAssetDailyOpEx(asset, allAssetsSnapshot);
    let opExPaid = true;
    if (dailyOpEx > 0) {
      const avail = dirtyCash + cleanCash + checking;
      if (avail >= dailyOpEx) {
        let rem = dailyOpEx;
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
        if (rem > 0) {
          checking = Math.max(0, checking - rem);
        }
        opExSpent += dailyOpEx;
      } else {
        opExPaid = false;
        loyaltyDelta -= 5;
        logs.push({
          type: 'warn',
          ar: `تعذّر سداد مصاريف تشغيل ${bp.nameAr} ($${dailyOpEx.toLocaleString()}) — توقف الإنتاج مؤقتًا.`,
          en: `Failed to cover ${bp.nameEn} daily upkeep ($${dailyOpEx.toLocaleString()}) — production paused.`,
        });
      }
    }

    // 3. Mothballed state
    if (asset.mothballed) {
      asset.assetHeat = Math.max(0, Math.round((asset.assetHeat - 3.0) * 10) / 10);
      survivingAssets.push(asset);
      continue;
    }

    // 4. Retooling countdown
    if (asset.retoolDaysLeft > 0) {
      asset.retoolDaysLeft -= 1;
      asset.assetHeat = Math.max(0, Math.round((asset.assetHeat - 1.5) * 10) / 10);
      survivingAssets.push(asset);
      continue;
    }

    // 5. Production Cycle (with 3-Physics Rules)
    const maxStorage = getAssetMaxStorage(asset);
    const startedAtMaxStorage = asset.storedQty >= maxStorage;
    if (opExPaid && !startedAtMaxStorage) {
      asset.cycleProgress += 1;

      if (asset.cycleProgress >= bp.cycleDays) {
        const contractCfg = INPUT_CONTRACTS[asset.inputContract];
        let disrupted = false;
        if (contractCfg.disruptionChance > 0) {
          const rDis = nextRand(rng);
          rng = rDis.nextState;
          if (rDis.value < contractCfg.disruptionChance) {
            disrupted = true;
            asset.cycleProgress = Math.max(0, bp.cycleDays - 1);
            logs.push({
              type: 'warn',
              ar: `تأخرت شحنة مدخلات السوق السوداء لـ ${bp.nameAr} (${city.nameAr}) يومًا واحدًا.`,
              en: `Black market input shipment for ${bp.nameEn} (${city.nameEn}) delayed by 1 day.`,
            });
          }
        }

        if (!disrupted) {
          let inputCost = getAssetBatchInputCost(asset);
          let batchOut = getAssetBatchOutput(asset);
          let physicsTagAr = '';
          let physicsTagEn = '';

          // ENG-19: Preview Chemical precursor cost & heat penalty BEFORE committing; only consume if cash covers batch!
          let drumsToConsume = 0;
          let missingPrecursorsHeat = 0;
          if (physics === 'chemical') {
            // Active Pharma Diversion Network cuts chemical batch input cost (-4%..-16%)
            if (synergies.chemInputDiscountPct > 0) {
              inputCost = Math.max(1, Math.round(inputCost * (1 - synergies.chemInputDiscountPct)));
            }
            // Phase 5 Council Precursor Quota Redirect (-15% for Godfather, +15% if squeezed by hostile AI Godfather)
            const quotaMod = getCouncilPrecursorModifiers(
              state.council,
              asset.ownerId || 'player',
              state.day
            );
            if (quotaMod.active) {
              inputCost = Math.max(1, Math.round(inputCost * quotaMod.chemInputMult));
            }
            const reqDrums = getPrecursorsPerBatch(asset.typeId, asset.tier);
            if (precursors >= reqDrums) {
              drumsToConsume = reqDrums;
              const isPortHub = getPrecursorCityPrice(asset.cityId) !== null;
              const courierPerDrum = isPortHub ? 0 : state.cargoLevel >= 3 ? 60 : 120;
              const courierCost = courierPerDrum * reqDrums;
              inputCost = Math.round(inputCost * 0.75) + courierCost;
              physicsTagAr =
                courierCost > 0
                  ? ` • استخدم ${reqDrums} سلائف (-25% + $${courierCost.toLocaleString()} نقل)`
                  : ` • استخدم ${reqDrums} سلائف (-25% تكلفة)`;
              physicsTagEn =
                courierCost > 0
                  ? ` • Used ${reqDrums} Precursors (-25% + $${courierCost.toLocaleString()} haul)`
                  : ` • Used ${reqDrums} Precursors (-25% cost)`;
            } else {
              inputCost = Math.round(inputCost * 1.35);
              missingPrecursorsHeat = 6;
              physicsTagAr = ' • نقص سلائف (+35% تكلفة و+6 حرارة)';
              physicsTagEn = ' • No Precursors (+35% cost, +6 Heat)';
            }
          }

          // Agricultural Physics: Seasonal Bumper Harvest vs Blight
          if (physics === 'agricultural') {
            const rSeason = nextRand(rng);
            rng = rSeason.nextState;
            if (rSeason.value < 0.14) {
              batchOut = Math.round(batchOut * 1.35);
              physicsTagAr = ' • موسم حصاد وفير (+35%)!';
              physicsTagEn = ' • Bumper Harvest (+35%)!';
            } else if (rSeason.value > 0.91) {
              batchOut = Math.max(1, Math.round(batchOut * 0.75));
              physicsTagAr = ' • موجة جفاف (-25% محصول)';
              physicsTagEn = ' • Seasonal Drought (-25% yield)';
            }
          }

          // Diversion Physics: Front synergy bonus
          if (physics === 'diversion' && state.frontLevel >= 3) {
            batchOut = Math.round(batchOut * 1.1);
          }

          // Proportional partial-batch scaling when site storage is nearly full (zero wasted inputs/precursors!)
          const spaceLeft = Math.max(0, maxStorage - asset.storedQty);
          const produced = Math.min(batchOut, spaceLeft);
          const batchFillRatio = produced / Math.max(1, batchOut);
          if (produced < batchOut) {
            inputCost = Math.max(1, Math.round(inputCost * batchFillRatio));
            if (drumsToConsume > 0) {
              drumsToConsume = Math.max(1, Math.ceil(drumsToConsume * batchFillRatio));
            }
          }

          const avail = dirtyCash + cleanCash + checking;
          if (produced > 0 && avail >= inputCost) {
            if (drumsToConsume > 0) precursors -= drumsToConsume;
            if (missingPrecursorsHeat > 0) {
              asset.assetHeat = Math.min(100, asset.assetHeat + missingPrecursorsHeat);
            }
            let rem = inputCost;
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
            if (rem > 0) {
              checking = Math.max(0, checking - rem);
            }
            inputCostSpent += inputCost;

            const tierCfg = getAssetTierConfig(asset.tier);
            const cycleOpEx =
              getAssetDailyOpEx({ ...asset, mothballed: false, storedQty: 0 }, allAssetsSnapshot) * bp.cycleDays;
            const realizedUnitCost = Math.max(
              1,
              Math.round((cycleOpEx * batchFillRatio + inputCost) / Math.max(1, produced))
            );

            const nextStored = asset.storedQty + produced;
            asset.storedAvgCost = Math.round(
              (asset.storedQty * asset.storedAvgCost + produced * realizedUnitCost) /
                Math.max(1, nextStored)
            );
            asset.storedPurity = Number(
              (
                (asset.storedQty * (asset.storedPurity || 1) +
                  produced * tierCfg.purity) /
                Math.max(1, nextStored)
              ).toFixed(3)
            );
            asset.storedQty = nextStored;
            asset.cycleProgress = 0;

            logs.push({
              type: 'success',
              ar: `أنتج ${bp.nameAr} (${city.nameAr}) دفعة جديدة: +${produced} ${item.nameAr} (نقاء ${tierCfg.purity}x)${physicsTagAr}`,
              en: `${bp.nameEn} (${city.nameEn}) completed batch: +${produced} ${item.nameEn} (${tierCfg.purity}x Purity)${physicsTagEn}`,
            });
          } else {
            asset.cycleProgress = bp.cycleDays - 1;
            logs.push({
              type: 'warn',
              ar: `لا يوجد رصيد كافٍ ($${inputCost.toLocaleString()}) لعقد إمداد ${bp.nameAr}.`,
              en: `Insufficient funds ($${inputCost.toLocaleString()}) for ${bp.nameEn} input batch.`,
            });
          }
        }
      }
    } else if (asset.storedQty >= maxStorage && state.day % 3 === 0) {
      logs.push({
        type: 'warn',
        ar: `مخزن ${bp.nameAr} (${city.nameAr}) ممتلئ (${asset.storedQty}/${maxStorage})! الإنتاج متوقف والمصاريف مستمرة.`,
        en: `${bp.nameEn} (${city.nameEn}) storage full (${asset.storedQty}/${maxStorage})! Production halted while upkeep bleeds.`,
      });
    }

    // 6. Daily Asset Heat & Audit Suspicion
    const netHeatDelta = getAssetDailyHeatRate(asset, state);
    asset.assetHeat = Math.max(
      0,
      Math.min(100, Math.round((asset.assetHeat + netHeatDelta) * 10) / 10)
    );

    // Full-storage Standby & unpaid paused facilities emit 0 Audit Suspicion
    if (opExPaid && !startedAtMaxStorage) {
      const methodCfg = PRODUCTION_METHODS[asset.method];
      const contractCfg = INPUT_CONTRACTS[asset.inputContract];
      const dupDrag = getAssetDuplicateDrag(asset, allAssetsSnapshot);
      const dailySusp =
        (bp.baseSuspPerDay * methodCfg.suspMult + contractCfg.extraSuspPerDay) *
        dupDrag.heatSuspMult *
        diff.suspicionMult;
      suspicionDelta += dailySusp;
    }

    // 7. Low Loyalty Mutiny / Theft Check (active Cannabis Estate halves mutiny risk!)
    if (state.gang.loyalty < 35 && asset.storedQty > 0) {
      const rMut = nextRand(rng);
      rng = rMut.nextState;
      if (rMut.value < 0.12 * synergies.mutinyRiskMult) {
        const stolen = Math.max(1, Math.round(asset.storedQty * 0.3));
        const estLoss = Math.round(stolen * (asset.storedAvgCost || item.basePrice));
        asset.storedQty -= stolen;
        asset.assetHeat = Math.min(100, asset.assetHeat + 18);
        logs.push({
          type: 'danger',
          ar: `خيانة عمال في ${bp.nameAr}! سرقوا ${stolen} ${item.nameAr} وسرّبوا معلومات للشرطة (+18 حرارة موقع).`,
          en: `Crew mutiny at ${bp.nameEn}! Stole ${stolen} ${item.nameEn} and leaked site info (+18 Asset Heat).`,
        });
        ledgerEntries.push({
          category: 'empire',
          kind: 'asset_mutiny',
          cityId: asset.cityId,
          itemId: asset.commodityId,
          qty: stolen,
          profit: estLoss > 0 ? -estLoss : undefined,
          titleAr: `خيانة عمال في ${bp.nameAr}`,
          titleEn: `Crew Mutiny at ${bp.nameEn}`,
          detailAr: `سُرقت ${stolen} ${item.nameAr} (+18 حرارة موقع)`,
          detailEn: `Stolen ${stolen}x ${item.nameEn} (+18 Asset Heat)`,
          severity: 'danger',
        });
      }
    }

    // 8. Site Raid & Dismantlement Risk (Asset Heat >= 65)
    let dismantled = false;
    if (asset.assetHeat >= 65) {
      const rRaid = nextRand(rng);
      rng = rRaid.nextState;
      const prob = raidProbByDiff[diff.id] ?? 0.14;
      if (rRaid.value < prob) {
        const garrisonEval = computeGarrisonDefenseScore(asset, state);
        const rFight = nextRand(rng);
        rng = rFight.nextState;
        const defendOdds = garrisonEval.defendOddsPct / 100;

        if (asset.garrison > 0 && rFight.value < defendOdds) {
          const loss = asset.garrison > 1 && rFight.value > defendOdds * 0.5 ? 1 : 0;
          asset.garrison -= loss;
          enforcersLost += loss;
          asset.assetHeat = 38;
          heatDelta += 10;
          repelledSiteRaids += 1;
          logs.push({
            type: 'warn',
            ar: `صدّت حامية ${bp.nameAr} (${city.nameAr}) مداهمة أمنية! ${
              loss > 0 ? 'فقدت حارسًا واحدًا' : 'بدون خسائر'
            } والمخزون سليم.`,
            en: `${bp.nameEn} (${city.nameEn}) garrison repelled a Site Raid! ${
              loss > 0 ? 'Lost 1 Enforcer' : 'Zero casualties'
            }; facility & stock saved.`,
          });
          ledgerEntries.push({
            category: 'gang',
            kind: 'asset_raid_repelled',
            cityId: asset.cityId,
            titleAr: `صدّ مداهمة موقع: ${bp.nameAr}`,
            titleEn: `Site Raid Repelled: ${bp.nameEn}`,
            detailAr: `${city.nameAr} • ${loss > 0 ? 'خسارة حارس واحد' : 'بدون خسائر'} • +10% Heat`,
            detailEn: `${city.nameEn} • ${loss > 0 ? '1 Enforcer KIA' : 'Zero casualties'} • +10% Heat`,
            severity: 'warn',
          });
        } else {
          // P1-10 Fix: Failed garrison defense suffers real casualties instead of 100% immortal guards!
          if (asset.garrison > 0) {
            const lostGuards = Math.max(1, Math.ceil(asset.garrison * 0.5));
            asset.garrison = Math.max(0, asset.garrison - lostGuards);
            enforcersLost += lostGuards;
          }
          const seized = asset.storedQty;
          asset.storedQty = 0;
          heatDelta += 12;
          const rDis = nextRand(rng);
          rng = rDis.nextState;
          const dismantleProb = dismantleProbByDiff[diff.id] ?? 0.5;
          if (rDis.value < dismantleProb) {
            dismantled = true;
            dismantledSites += 1;
            logs.push({
              type: 'danger',
              ar: `كارثة! داهمت السلطات ${bp.nameAr} (${city.nameAr}) وصادرت ${seized} وحدة وفككت المنشأة نهائيًا!`,
              en: `DISASTER! Authorities raided ${bp.nameEn} (${city.nameEn}), seized ${seized} units, and permanently dismantled the facility!`,
            });
            ledgerEntries.push({
              category: 'empire',
              kind: 'asset_raid_dismantled',
              cityId: asset.cityId,
              itemId: asset.commodityId,
              qty: seized > 0 ? seized : undefined,
              profit: -Math.round(asset.investedCapEx * 0.55),
              titleAr: `تفكيك منشأة في مداهمة: ${bp.nameAr}`,
              titleEn: `Facility Dismantled in Raid: ${bp.nameEn}`,
              detailAr: `${city.nameAr} • مصادرة ${seized} وحدة وتفكيك نهائي`,
              detailEn: `${city.nameEn} • Seized ${seized} units & permanently dismantled`,
              severity: 'danger',
            });
          } else {
            asset.sealedDaysLeft = 7;
            asset.assetHeat = 20;
            sealedSites += 1;
            logs.push({
              type: 'danger',
              ar: `مداهمة موقع ${bp.nameAr} (${city.nameAr})! صودرت ${seized} وحدة وتم تشميع المنشأة لمدة 7 أيام.`,
              en: `Site Raid on ${bp.nameEn} (${city.nameEn})! Seized ${seized} units and sealed facility for 7 days.`,
            });
            ledgerEntries.push({
              category: 'empire',
              kind: 'asset_raid_sealed',
              cityId: asset.cityId,
              itemId: asset.commodityId,
              qty: seized > 0 ? seized : undefined,
              titleAr: `تشميع منشأة (7 أيام): ${bp.nameAr}`,
              titleEn: `Facility Sealed (7d): ${bp.nameEn}`,
              detailAr: `${city.nameAr} • مصادرة ${seized} وحدة وتشميع 7 أيام`,
              detailEn: `${city.nameEn} • Seized ${seized} units & sealed for 7 days`,
              severity: 'danger',
            });
          }
        }
      }
    }

    if (!dismantled) {
      survivingAssets.push(asset);
    }
  }

  return {
    nextAssets: survivingAssets,
    dirtyCash,
    cleanCash,
    checking,
    precursors,
    enforcersLost,
    heatDelta,
    suspicionDelta: Math.round(suspicionDelta * 10) / 10,
    loyaltyDelta,
    repelledSiteRaids,
    sealedSites,
    dismantledSites,
    opExSpent,
    inputCostSpent,
    nextPrng: rng,
    logs,
    ledgerEntries,
  };
}