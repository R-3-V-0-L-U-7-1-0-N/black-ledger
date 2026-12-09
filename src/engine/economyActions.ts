import { CITY_MAP } from '../data/cities';
import {
  COMMODITY_MAP,
  getCommodityCityPriceMult,
  getEffectiveItemMarketCap,
} from '../data/commodities';
import { STASH_HOUSE_TIERS, getDistributionStealthReduction } from '../data/upgrades';
import { getCouncilPrecursorModifiers } from './councilDecrees';
import {
  AGRICULTURAL_COMMODITIES,
  ECONOMY_CONSTANTS,
  STASH_ORDER_CONSTANTS,
  VALID_CARTEL_POLICIES,
  WHOLESALE_TIER_MULT,
  adjustCityThirst,
  capWholesaleListings,
  getPrecursorCityPrice,
  getSafeItemWeight,
  getStashOpenOrUpgradeCost,
  getStashUsedWeight,
  mergeWeightedLot,
  preserveStashItemRules,
  pushEcoLog,
  safePosInt,
  spendEcoCash,
} from './economyCore';
import { isLayingLow } from './heatOps';
import { recordLedger } from './ledger';
import {
  applyTradeSaturation,
  getCargoCapacity,
  getCargoUsed,
  getEffectiveBrokerTax,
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
import {
  MONOPOLY_CONFIG,
  applyMarketShareGain,
  applySabotageMarketShareHit,
  getMonopolyPolicySellMultiplier,
} from './monopoly';
import { awardReputation, computeTradeProfitRp } from './reputation';
import {
  CartelPricingPolicy,
  CityStashHouse,
  GameState,
  StashItem,
  StashItemRules,
  WholesaleListing,
  WholesalePriceTier,
} from './types';
import { shiftUnderworldRep } from './underworld';
import { getCityCustomsEventModifiers } from './worldEvents';

// === 1. Stash House Actions ===

export function openOrUpgradeStashHouse(
  state: GameState,
  actorId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state)) return state;
  const houses = state.stashHouses || {};
  const existing = houses[state.cityId];
  const curLvl = safeNonNegInt(existing?.level);
  const cost = getStashOpenOrUpgradeCost(state.cityId, curLvl);
  const nextTier = STASH_HOUSE_TIERS[curLvl];
  const city = CITY_MAP[state.cityId];
  if (cost === null || !nextTier || !city) return state;

  const paid = spendEcoCash(state, cost, true);
  if (!paid) return state;

  const nextHouse: CityStashHouse = {
    cityId: state.cityId,
    level: nextTier.level,
    capacity: nextTier.capacity,
    dailyUpkeep: nextTier.upkeep,
    items: existing ? { ...existing.items } : {},
    ownerId: existing?.ownerId || actorId,
  };

  const nextState = pushEcoLog(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      bank: { ...state.bank, checking: paid.checking },
      stashHouses: { ...houses, [state.cityId]: nextHouse },
    },
    'success',
    curLvl === 0
      ? `فتحت مخزنًا سريًا في ${city.nameAr} (سعة ${nextTier.capacity}w) لتخزين وتعطيش السوق!`
      : `تمت ترقية المخزن السري في ${city.nameAr} إلى Lv.${nextTier.level} (${nextTier.capacity}w).`,
    curLvl === 0
      ? `Opened a Stash House in ${city.nameEn} (${nextTier.capacity}w capacity) for hoarding & droughts!`
      : `Upgraded ${city.nameEn} Stash House to Lv.${nextTier.level} (${nextTier.capacity}w).`
  );
  return recordLedger(nextState, {
    category: 'empire',
    kind: 'stash_upgrade',
    cityId: state.cityId,
    titleAr: curLvl === 0 ? `فتح مخزن سري (${city.nameAr})` : `ترقية المخزن السري إلى Lv.${nextTier.level}`,
    titleEn: curLvl === 0 ? `Opened Stash House (${city.nameEn})` : `Upgraded Stash House to Lv.${nextTier.level}`,
    detailAr: `سعة ${nextTier.capacity}w • حراسة $${nextTier.upkeep}/يوم`,
    detailEn: `${nextTier.capacity}w capacity • $${nextTier.upkeep}/d upkeep`,
    cashDelta: -cost,
    severity: 'positive',
  });
}

export function getStashDowngradeInfo(state: GameState): {
  eligible: boolean;
  isClose: boolean;
  refund: number;
  reasonAr: string;
  reasonEn: string;
} {
  const house = state.stashHouses?.[state.cityId];
  if (!house) {
    return { eligible: false, isClose: false, refund: 0, reasonAr: '', reasonEn: '' };
  }
  const isBlocked = isActionCrisisLocked(state);
  const lvl = Math.max(1, safeNonNegInt(house.level, 1));
  const curCost = getStashOpenOrUpgradeCost(state.cityId, lvl - 1) ?? 0;
  const refund = Math.round(curCost * ECONOMY_CONSTANTS.stashLiquidationRatio);
  const usedWeight = getStashUsedWeight(house);

  if (isBlocked) {
    return {
      eligible: false,
      isClose: lvl === 1,
      refund,
      reasonAr: 'مغلق أثناء الأزمات.',
      reasonEn: 'Blocked during active crisis.',
    };
  }

  if (lvl <= 1) {
    const hasItems = usedWeight > 0 || Object.keys(house.items || {}).length > 0;
    if (hasItems) {
      return {
        eligible: false,
        isClose: true,
        refund,
        reasonAr: 'أفرغ جميع البضائع من المخزن أولاً قبل إغلاقه.',
        reasonEn: 'Empty all stored goods before closing this Stash House.',
      };
    }
    return { eligible: true, isClose: true, refund, reasonAr: '', reasonEn: '' };
  }

  const prevTier = STASH_HOUSE_TIERS[lvl - 2];
  if (!prevTier) {
    return { eligible: false, isClose: false, refund: 0, reasonAr: '', reasonEn: '' };
  }
  if (usedWeight > prevTier.capacity) {
    return {
      eligible: false,
      isClose: false,
      refund,
      reasonAr: `الوزن المخزّن (${usedWeight}w) يتجاوز سعة Lv.${prevTier.level} (${prevTier.capacity}w).`,
      reasonEn: `Stored weight (${usedWeight}w) exceeds Lv.${prevTier.level} cap (${prevTier.capacity}w).`,
    };
  }
  return { eligible: true, isClose: false, refund, reasonAr: '', reasonEn: '' };
}

export function downgradeOrCloseStashHouse(state: GameState): GameState {
  const info = getStashDowngradeInfo(state);
  if (!info.eligible) return state;

  const houses = state.stashHouses || {};
  const house = houses[state.cityId];
  const city = CITY_MAP[state.cityId];
  if (!house || !city) return state;

  const nextHouses = { ...houses };
  const safeDirty = safeNonNeg(state.dirtyCash);

  if (info.isClose) {
    delete nextHouses[state.cityId];
    const nextState = pushEcoLog(
      { ...state, dirtyCash: safeDirty + info.refund, stashHouses: nextHouses },
      'info',
      `أغلقت المخزن السري في ${city.nameAr} واسترددت $${formatUsd(info.refund)} (توقف مصروف الحراسة اليومي).`,
      `Closed ${city.nameEn} Stash House and recovered $${formatUsd(info.refund)} (daily upkeep stopped).`
    );
    return recordLedger(nextState, {
      category: 'empire',
      kind: 'stash_close',
      cityId: state.cityId,
      titleAr: `إغلاق المخزن السري (${city.nameAr})`,
      titleEn: `Closed Stash House (${city.nameEn})`,
      detailAr: `تصفية 55%: +$${formatUsd(info.refund)} • توفير $${house.dailyUpkeep}/يوم`,
      detailEn: `55% liquidation: +$${formatUsd(info.refund)} • saved $${house.dailyUpkeep}/d`,
      cashDelta: info.refund,
      severity: 'neutral',
    });
  }

  const prevTier = STASH_HOUSE_TIERS[Math.max(0, safeNonNegInt(house.level, 2) - 2)];
  if (!prevTier) return state;
  nextHouses[state.cityId] = {
    ...house,
    level: prevTier.level,
    capacity: prevTier.capacity,
    dailyUpkeep: prevTier.upkeep,
  };
  const nextState = pushEcoLog(
    { ...state, dirtyCash: safeDirty + info.refund, stashHouses: nextHouses },
    'info',
    `خفّضت المخزن السري في ${city.nameAr} إلى Lv.${prevTier.level} (${prevTier.capacity}w) واسترددت $${formatUsd(info.refund)}.`,
    `Downgraded ${city.nameEn} Stash House to Lv.${prevTier.level} (${prevTier.capacity}w) for +$${formatUsd(info.refund)}.`
  );
  return recordLedger(nextState, {
    category: 'empire',
    kind: 'stash_downgrade',
    cityId: state.cityId,
    titleAr: `تخفيض المخزن السري إلى Lv.${prevTier.level} (${city.nameAr})`,
    titleEn: `Downgraded Stash House to Lv.${prevTier.level} (${city.nameEn})`,
    detailAr: `استرداد 55%: +$${formatUsd(info.refund)} • الحراسة الجديدة $${prevTier.upkeep}/يوم`,
    detailEn: `55% refund: +$${formatUsd(info.refund)} • new upkeep $${prevTier.upkeep}/d`,
    cashDelta: info.refund,
    severity: 'neutral',
  });
}

export function hoardMarketToStash(
  state: GameState,
  commodityId: string,
  qty: number,
  actorId: string = 'player'
): GameState {
  const safeQty = safePosInt(qty);
  if (safeQty <= 0 || isActionCrisisLocked(state) || isLayingLow(state)) return state;

  const house = state.stashHouses?.[state.cityId];
  const item = COMMODITY_MAP[commodityId];
  const entry = state.prices?.[commodityId];
  const city = CITY_MAP[state.cityId];
  if (!house || !item || !entry || !city) return state;

  const ec = ECONOMY_CONSTANTS;
  const freeW = Math.max(0, safeNonNeg(house.capacity) - getStashUsedWeight(house));
  const maxFit = Math.floor(freeW / getSafeItemWeight(item.weight));
  const actualQty = Math.min(safeQty, safeNonNegInt(entry.stock), maxFit);
  if (actualQty <= 0) return state;

  const brokerTax = getEffectiveBrokerTax(state);
  const thirstVal = safeNonNeg(entry.thirst ?? state.thirst?.[state.cityId]?.[commodityId]);
  const buySqueezeMult = Math.max(
    1.0,
    getMonopolyPolicySellMultiplier(state, state.cityId, commodityId, thirstVal, actorId).mult
  );
  const unitPrice = Math.round(safeNonNeg(entry.price) * buySqueezeMult * (1 + brokerTax));
  const cost = unitPrice * actualQty;
  const paid = spendEcoCash(state, cost, false);
  if (!paid) return state;

  const prev = house.items[commodityId];
  const merged = mergeWeightedLot(prev, actualQty, unitPrice, 1);

  const diff = getDifficultyConfig(state.difficulty);
  const stealthMult = 1 - getDistributionStealthReduction(state.gang);
  const evPolMult = getCityCustomsEventModifiers(state.mapEvents, state.cityId).policeMult;
  const hoardItemCap = Math.max(
    ec.hoardMinItemCap,
    entry.maxStock || getEffectiveItemMarketCap(city, commodityId, 'stock')
  );
  const thirstGain = Math.min(ec.hoardThirstMaxGain, (actualQty / hoardItemCap) * ec.hoardThirstScale);
  const nextThirst = adjustCityThirst(state.thirst, state.cityId, commodityId, thirstGain);
  const nextSat = applyTradeSaturation(state.saturation, state.cityId, commodityId, -actualQty);

  const volumeHeat = actualQty * item.weight * ec.hoardVolumeHeatRate;
  const valueHeat = Math.pow(cost / ec.hoardValueHeatDivisor, ec.hoardValueHeatExp) * ec.hoardValueHeatScale;
  const hoardHeatGain =
    (volumeHeat + valueHeat) *
    item.heatFactor *
    city.policeMult *
    evPolMult *
    diff.heatGainMult *
    stealthMult;

  const safeHeat = safeNonNeg(state.heat);
  const nextHoardHeat = clamp(roundTo(safeHeat + hoardHeatGain, 1), 0, 100);
  const hoardHeatDelta = roundTo(nextHoardHeat - safeHeat, 1);

  const nextHouse: CityStashHouse = {
    ...house,
    items: {
      ...house.items,
      [commodityId]: {
        ...preserveStashItemRules(prev),
        qty: merged.qty,
        avgCost: merged.avgCost,
        purity: merged.purity,
        dripEnabled: prev?.dripEnabled ?? false,
      },
    },
  };

  return recordLedger(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      heat: nextHoardHeat,
      stashHouses: { ...(state.stashHouses || {}), [state.cityId]: nextHouse },
      streetBoughtToday: {
        ...(state.streetBoughtToday || {}),
        [commodityId]: safeNonNegInt(state.streetBoughtToday?.[commodityId]) + actualQty,
      },
      thirst: nextThirst,
      saturation: nextSat,
      prices: {
        ...state.prices,
        [commodityId]: {
          ...entry,
          stock: Math.max(0, safeNonNegInt(entry.stock) - actualQty),
          thirst: Math.round(nextThirst[state.cityId]?.[commodityId] ?? 0),
        },
      },
    },
    {
      category: 'trade',
      kind: 'hoard',
      cityId: state.cityId,
      itemId: commodityId,
      qty: actualQty,
      unitPrice,
      cashDelta: -cost,
      ...(hoardHeatDelta > 0 ? { heatDelta: hoardHeatDelta } : {}),
      titleAr: `شفط للمخزن: ${actualQty} ${item.nameAr}`,
      titleEn: `Hoarded to Stash: ${actualQty}x ${item.nameEn}`,
      detailAr: `سعر الوحدة $${formatUsd(unitPrice)} • الإجمالي -$${formatUsd(cost)}`,
      detailEn: `$${formatUsd(unitPrice)}/u • Total -$${formatUsd(cost)}`,
      severity: 'neutral',
    },
    { totalTradeCost: cost }
  );
}

export function depositCargoToStash(
  state: GameState,
  commodityId: string,
  qty: number
): GameState {
  const safeQty = safePosInt(qty);
  if (safeQty <= 0 || isActionCrisisLocked(state)) return state;
  const house = state.stashHouses?.[state.cityId];
  const item = COMMODITY_MAP[commodityId];
  const owned = state.inventory[commodityId];
  const ownedQty = safeNonNegInt(owned?.qty);
  if (!house || !item || !owned || ownedQty <= 0) return state;

  const freeW = Math.max(0, safeNonNeg(house.capacity) - getStashUsedWeight(house));
  const maxFit = Math.floor(freeW / getSafeItemWeight(item.weight) + ECONOMY_CONSTANTS.weightEpsilon);
  const moveQty = Math.min(safeQty, ownedQty, maxFit);
  if (moveQty <= 0) return state;

  const prev = house.items[commodityId];
  const merged = mergeWeightedLot(prev, moveQty, owned.avgCost, owned.purity ?? 1);

  const nextInv = { ...state.inventory };
  if (ownedQty - moveQty <= 0) delete nextInv[commodityId];
  else nextInv[commodityId] = { ...owned, qty: ownedQty - moveQty };

  return {
    ...state,
    inventory: nextInv,
    stashHouses: {
      ...(state.stashHouses || {}),
      [state.cityId]: {
        ...house,
        items: {
          ...house.items,
          [commodityId]: {
            ...preserveStashItemRules(prev),
            qty: merged.qty,
            avgCost: merged.avgCost,
            purity: merged.purity,
            dripEnabled: prev?.dripEnabled ?? false,
          },
        },
      },
    },
  };
}

export function withdrawStashToCargo(
  state: GameState,
  commodityId: string,
  qty: number
): GameState {
  const safeQty = safePosInt(qty);
  if (safeQty <= 0 || isActionCrisisLocked(state)) return state;
  const house = state.stashHouses?.[state.cityId];
  const item = COMMODITY_MAP[commodityId];
  const stashed = house?.items?.[commodityId];
  const stashedQty = safeNonNegInt(stashed?.qty);
  if (!house || !item || !stashed || stashedQty <= 0) return state;

  const freeCargo = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));
  const maxFit = Math.floor(freeCargo / getSafeItemWeight(item.weight) + ECONOMY_CONSTANTS.weightEpsilon);
  const moveQty = Math.min(safeQty, stashedQty, maxFit);
  if (moveQty <= 0) return state;

  const merged = mergeWeightedLot(state.inventory[commodityId], moveQty, stashed.avgCost, stashed.purity);
  const nextHouseItems = { ...house.items };
  if (stashedQty - moveQty <= 0) delete nextHouseItems[commodityId];
  else nextHouseItems[commodityId] = { ...stashed, qty: stashedQty - moveQty };

  return {
    ...state,
    inventory: {
      ...state.inventory,
      [commodityId]: { qty: merged.qty, avgCost: merged.avgCost, purity: merged.purity },
    },
    stashHouses: {
      ...(state.stashHouses || {}),
      [state.cityId]: { ...house, items: nextHouseItems },
    },
  };
}

export function toggleStashDrip(
  state: GameState,
  commodityId: string,
  cityId?: string
): GameState {
  if (isActionCrisisLocked(state)) return state;
  const targetCity = cityId && CITY_MAP[cityId] ? cityId : state.cityId;
  const house = state.stashHouses?.[targetCity];
  const stashed = house?.items?.[commodityId];
  if (!house || !stashed) return state;

  return {
    ...state,
    stashHouses: {
      ...(state.stashHouses || {}),
      [targetCity]: {
        ...house,
        items: {
          ...house.items,
          [commodityId]: { ...stashed, dripEnabled: !stashed.dripEnabled },
        },
      },
    },
  };
}

/** Stash 2.0: Configure custom Drip Min Price, Auto Peak Dump Price, Reserve Floor & Spoilage Guard (local or remote). */
export function setStashItemRules(
  state: GameState,
  commodityId: string,
  rules: StashItemRules,
  cityId?: string
): GameState {
  if (isActionCrisisLocked(state)) return state;
  const targetCity = cityId && CITY_MAP[cityId] ? cityId : state.cityId;
  const house = state.stashHouses?.[targetCity];
  const stashed = house?.items?.[commodityId];
  if (!house || !stashed || !COMMODITY_MAP[commodityId]) return state;

  const sc = STASH_ORDER_CONSTANTS;
  const nextDripMin =
    typeof rules.dripMinPrice === 'number' && Number.isFinite(rules.dripMinPrice) && rules.dripMinPrice >= 1
      ? Math.min(sc.maxTargetPrice, Math.round(rules.dripMinPrice))
      : undefined;
  const nextAutoDump =
    typeof rules.autoPeakDumpPrice === 'number' &&
    Number.isFinite(rules.autoPeakDumpPrice) &&
    rules.autoPeakDumpPrice >= 1
      ? Math.min(sc.maxTargetPrice, Math.round(rules.autoPeakDumpPrice))
      : undefined;
  const nextReserve =
    typeof rules.reserveQty === 'number' && Number.isFinite(rules.reserveQty) && rules.reserveQty >= 1
      ? Math.min(sc.maxReserveQty, Math.floor(rules.reserveQty))
      : undefined;
  const nextSpoilage =
    Boolean(rules.spoilageGuard) && AGRICULTURAL_COMMODITIES.has(commodityId);

  const updatedItem: StashItem = {
    qty: stashed.qty,
    avgCost: stashed.avgCost,
    purity: stashed.purity,
    dripEnabled: stashed.dripEnabled,
    ...(nextDripMin !== undefined ? { dripMinPrice: nextDripMin } : {}),
    ...(nextAutoDump !== undefined ? { autoPeakDumpPrice: nextAutoDump } : {}),
    ...(nextReserve !== undefined ? { reserveQty: nextReserve } : {}),
    ...(nextSpoilage ? { spoilageGuard: true } : {}),
  };

  return {
    ...state,
    stashHouses: {
      ...(state.stashHouses || {}),
      [targetCity]: {
        ...house,
        items: {
          ...house.items,
          [commodityId]: updatedItem,
        },
      },
    },
  };
}

/** Stash 2.0: Configure per-stash Heat Circuit Breaker (pauses automated sales at/above threshold %). */
export function setStashHeatBreaker(
  state: GameState,
  maxHeatPause: number | undefined,
  cityId?: string
): GameState {
  if (isActionCrisisLocked(state)) return state;
  const targetCity = cityId && CITY_MAP[cityId] ? cityId : state.cityId;
  const house = state.stashHouses?.[targetCity];
  if (!house) return state;

  const sc = STASH_ORDER_CONSTANTS;
  const cleanLimit =
    typeof maxHeatPause === 'number' && Number.isFinite(maxHeatPause) && maxHeatPause > 0
      ? Math.round(clamp(maxHeatPause, sc.minHeatCircuitBreaker, sc.maxHeatCircuitBreaker))
      : undefined;

  const nextHouse: CityStashHouse = {
    cityId: house.cityId,
    level: house.level,
    capacity: house.capacity,
    dailyUpkeep: house.dailyUpkeep,
    items: house.items,
    ...(house.ownerId ? { ownerId: house.ownerId } : {}),
    ...(cleanLimit !== undefined ? { maxHeatPause: cleanLimit } : {}),
  };

  return {
    ...state,
    stashHouses: {
      ...(state.stashHouses || {}),
      [targetCity]: nextHouse,
    },
  };
}

export function setCartelPolicy(
  state: GameState,
  policy: CartelPricingPolicy
): GameState {
  if (isActionCrisisLocked(state) || !VALID_CARTEL_POLICIES.has(policy)) return state;
  return { ...state, cartelPolicy: policy };
}

export function peakDumpStash(
  state: GameState,
  commodityId: string,
  actorId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state) || isLayingLow(state)) return state;

  const house = state.stashHouses?.[state.cityId];
  const stashed = house?.items?.[commodityId];
  const entry = state.prices?.[commodityId];
  const item = COMMODITY_MAP[commodityId];
  const stashedQty = safeNonNegInt(stashed?.qty);
  if (!house || !stashed || stashedQty <= 0 || !entry || !item) return state;

  const remDemand = safeNonNegInt(entry.demand);
  if (remDemand <= 0) return state;
  const sellQty = Math.min(stashedQty, remDemand);
  if (sellQty <= 0) return state;

  const ec = ECONOMY_CONSTANTS;
  const thirstBefore = safeNonNeg(state.thirst?.[state.cityId]?.[commodityId] ?? entry.thirst);
  const brokerTax = getEffectiveBrokerTax(state);
  const monEval = getMonopolyPolicySellMultiplier(
    state,
    state.cityId,
    commodityId,
    thirstBefore,
    actorId
  );
  const purity = safeNonNeg(stashed.purity, 1) || 1;
  const unitPrice = Math.max(
    1,
    Math.round(safeNonNeg(entry.price) * purity * monEval.mult * (1 - brokerTax))
  );
  const revenue = unitPrice * sellQty;

  const nextHouseItems = { ...house.items };
  if (stashedQty - sellQty <= 0) delete nextHouseItems[commodityId];
  else nextHouseItems[commodityId] = { ...stashed, qty: stashedQty - sellQty };

  const nextThirst = adjustCityThirst(state.thirst, state.cityId, commodityId, ec.peakDumpThirstDrop);
  const nextSat = applyTradeSaturation(
    state.saturation,
    state.cityId,
    commodityId,
    sellQty * ec.peakDumpSatMult
  );
  const city = CITY_MAP[state.cityId];
  const diff = getDifficultyConfig(state.difficulty);
  const stealthMult = 1 - getDistributionStealthReduction(state.gang);
  const evPolMult = getCityCustomsEventModifiers(state.mapEvents, state.cityId).policeMult;
  const volumeHeat = sellQty * item.weight * ec.peakDumpVolumeHeatRate;
  const valueHeat =
    Math.pow(revenue / ec.peakDumpValueHeatDivisor, ec.peakDumpValueHeatExp) * ec.peakDumpValueHeatScale;
  const heatGain = roundTo(
    (volumeHeat + valueHeat) *
      item.heatFactor *
      (city?.policeMult ?? 1.0) *
      evPolMult *
      diff.heatGainMult *
      stealthMult,
    1
  );

  const thirstAfter = nextThirst[state.cityId]?.[commodityId] ?? 0;
  const satAfter = nextSat[state.cityId]?.[commodityId] ?? entry.saturation;
  const crashFactor = Math.max(
    ec.peakDumpCrashFloor,
    (Math.max(ec.peakDumpSatFloor, 1 - satAfter) /
      Math.max(ec.peakDumpSatFloor, 1 - (entry.saturation ?? 0))) *
      (1 - Math.max(0, thirstBefore - thirstAfter) * ec.peakDumpThirstCrashRate)
  );
  const crashedPrice = Math.max(ec.peakDumpMinCrashedPrice, Math.round(entry.price * crashFactor));
  const profit = (unitPrice - safeNonNeg(stashed.avgCost)) * sellQty;
  const safeHeat = safeNonNeg(state.heat);
  const nextDumpHeat = clamp(roundTo(safeHeat + heatGain, 1), 0, 100);
  const dumpHeatDelta = roundTo(nextDumpHeat - safeHeat, 1);
  const dumpShareGain =
    Math.min(ec.peakDumpShareCap, (sellQty / Math.max(8, entry.maxDemand || 25)) * ec.peakDumpShareScale) *
    (monEval.policy === 'undercut' ? MONOPOLY_CONFIG.undercutShareMult : 1.0);
  const nextMarketControl = applyMarketShareGain(
    state.marketControl,
    state.cityId,
    commodityId,
    actorId,
    dumpShareGain
  );

  let nextState = pushEcoLog(
    {
      ...state,
      dirtyCash: safeNonNeg(state.dirtyCash) + revenue,
      heat: nextDumpHeat,
      thirst: nextThirst,
      saturation: nextSat,
      marketControl: nextMarketControl,
      stashHouses: {
        ...(state.stashHouses || {}),
        [state.cityId]: { ...house, items: nextHouseItems },
      },
      prices: {
        ...state.prices,
        [commodityId]: {
          ...entry,
          price: crashedPrice,
          stock: 0,
          saturation: satAfter,
          trend: crashedPrice < entry.price ? 'down' : entry.trend,
          demand: Math.max(0, remDemand - sellQty),
          thirst: Math.round(thirstAfter),
        },
      },
    },
    'success',
    `تفريغ ذروة (Peak Dump): بعت ${sellQty} ${item.nameAr} من المخزن مقابل $${formatUsd(revenue)}!`,
    `Peak Dump: Sold ${sellQty}x ${item.nameEn} from Stash for $${formatUsd(revenue)}!`
  );

  if (thirstBefore >= ec.peakDumpDroughtRpThirst && profit > 0) {
    nextState = awardReputation(
      nextState,
      ec.peakDumpDroughtRpReward,
      `تفريغ ذروة عطش (${item.nameAr})`,
      `Drought Peak Dump (${item.nameEn})`,
      { isTradeProfit: true, actorId }
    );
  } else {
    const tradeRp = computeTradeProfitRp(profit, purity);
    if (tradeRp > 0) {
      nextState = awardReputation(
        nextState,
        tradeRp,
        `أرباح تفريغ المخزن (${item.nameAr})`,
        `Stash sale profit (${item.nameEn})`,
        { isTradeProfit: true, actorId }
      );
    }
  }
  return recordLedger(
    nextState,
    {
      category: 'trade',
      kind: 'peak_dump',
      cityId: state.cityId,
      itemId: commodityId,
      qty: sellQty,
      unitPrice,
      cashDelta: revenue,
      profit,
      ...(dumpHeatDelta > 0 ? { heatDelta: dumpHeatDelta } : {}),
      titleAr: `تفريغ ذروة: ${sellQty} ${item.nameAr}`,
      titleEn: `Peak Dump: ${sellQty}x ${item.nameEn}`,
      detailAr: `$${formatUsd(unitPrice)}/وحدة (نقاء ${purity.toFixed(2)}x) • صافي الربح: ${profit === 0 ? '$0' : profit > 0 ? `+$${formatUsd(profit)}` : `-$${formatUsd(Math.abs(profit))}`}`,
      detailEn: `$${formatUsd(unitPrice)}/u (${purity.toFixed(2)}x) • Realized P&L: ${profit === 0 ? '$0' : profit > 0 ? `+$${formatUsd(profit)}` : `-$${formatUsd(Math.abs(profit))}`}`,
      severity: profit >= 0 ? 'positive' : 'warn',
    },
    { totalTradeRevenue: revenue, totalRealizedProfit: profit }
  );
}

// === 2. Chemical Precursors ===

export function buyPrecursors(
  state: GameState,
  drums: number,
  actorId: string = 'player'
): GameState {
  const safeDrums = safePosInt(drums);
  if (safeDrums <= 0 || isActionCrisisLocked(state) || isLayingLow(state)) return state;
  const baseUnitPrice = getPrecursorCityPrice(state.cityId);
  if (!baseUnitPrice) return state;

  const ec = ECONOMY_CONSTANTS;
  const quotaMod = getCouncilPrecursorModifiers(state.council, actorId, state.day);
  const unitPrice = Math.max(ec.precursorMinBuyPrice, Math.round(baseUnitPrice * quotaMod.buyMult));
  const current = safeNonNegInt(state.precursors);
  const actualDrums = Math.min(safeDrums, Math.max(0, ec.precursorMaxStorage - current));
  if (actualDrums <= 0) return state;

  const cost = actualDrums * unitPrice;
  const paid = spendEcoCash(state, cost, true);
  if (!paid) return state;

  const nextState = pushEcoLog(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      bank: { ...state.bank, checking: paid.checking },
      precursors: current + actualDrums,
    },
    'success',
    `اشتريت ${actualDrums} برميل سلائف كيميائية (Precursors) مقابل $${formatUsd(cost)}.`,
    `Purchased ${actualDrums} Chemical Precursor drums for $${formatUsd(cost)}.`
  );
  return recordLedger(nextState, {
    category: 'empire',
    kind: 'buy_precursors',
    cityId: state.cityId,
    qty: actualDrums,
    unitPrice,
    cashDelta: -cost,
    titleAr: `شراء ${actualDrums} برميل سلائف كيميائية`,
    titleEn: `Bought ${actualDrums} Chemical Precursors`,
    detailAr: `$${unitPrice}/برميل • الإجمالي -$${formatUsd(cost)}`,
    detailEn: `$${unitPrice}/drum • Total -$${formatUsd(cost)}`,
    severity: 'neutral',
  });
}

export function sellPrecursors(state: GameState, drums: number): GameState {
  const safeDrums = safePosInt(drums);
  if (safeDrums <= 0 || isActionCrisisLocked(state) || isLayingLow(state)) return state;
  const unitBuy = getPrecursorCityPrice(state.cityId);
  if (!unitBuy) return state;

  const current = safeNonNegInt(state.precursors);
  const actualDrums = Math.min(safeDrums, current);
  if (actualDrums <= 0) return state;

  const ec = ECONOMY_CONSTANTS;
  const unitSell = Math.min(ec.precursorSellUnitCap, Math.round(unitBuy * ec.precursorSellRatio));
  const proceeds = actualDrums * unitSell;

  const nextState = pushEcoLog(
    {
      ...state,
      dirtyCash: safeNonNeg(state.dirtyCash) + proceeds,
      precursors: current - actualDrums,
    },
    'info',
    `بعت ${actualDrums} برميل سلائف كيميائية في السوق السوداء مقابل +$${formatUsd(proceeds)}.`,
    `Liquidated ${actualDrums} Precursor drums for +$${formatUsd(proceeds)}.`
  );
  return recordLedger(nextState, {
    category: 'empire',
    kind: 'sell_precursors',
    cityId: state.cityId,
    qty: actualDrums,
    unitPrice: unitSell,
    cashDelta: proceeds,
    titleAr: `تصفية ${actualDrums} برميل سلائف كيميائية`,
    titleEn: `Sold ${actualDrums} Chemical Precursors`,
    detailAr: `$${unitSell}/برميل (55%) • الإجمالي +$${formatUsd(proceeds)}`,
    detailEn: `$${unitSell}/drum (55%) • Total +$${formatUsd(proceeds)}`,
    severity: 'neutral',
  });
}

// === 3. Wholesale Consignment Board Actions ===

export function postWholesaleListing(
  state: GameState,
  commodityId: string,
  qty: number,
  priceTier: WholesalePriceTier,
  fromStash: boolean = false,
  sellerId: string = 'player',
  sellerNameAr: string = 'أنت (كارتيل)',
  sellerNameEn: string = 'You (Cartel)'
): GameState {
  const safeQty = safePosInt(qty);
  if (safeQty <= 0 || isActionCrisisLocked(state) || isLayingLow(state)) return state;
  if (!WHOLESALE_TIER_MULT[priceTier]) return state;
  const entry = state.prices?.[commodityId];
  const item = COMMODITY_MAP[commodityId];
  if (!entry || !item) return state;

  let actualQty = 0;
  let purity = 1;
  let origAvgCost = safeNonNeg(entry.price);
  let nextInventory = state.inventory;
  let nextStashHouses = state.stashHouses || {};

  if (fromStash) {
    const house = nextStashHouses[state.cityId];
    const stashed = house?.items?.[commodityId];
    const stQty = safeNonNegInt(stashed?.qty);
    if (!house || !stashed || stQty <= 0) return state;
    actualQty = Math.min(safeQty, stQty);
    purity = safeNonNeg(stashed.purity, 1) || 1;
    origAvgCost = safeNonNeg(stashed.avgCost) || safeNonNeg(entry.price);
    const nextItems = { ...house.items };
    if (stQty - actualQty <= 0) delete nextItems[commodityId];
    else nextItems[commodityId] = { ...stashed, qty: stQty - actualQty };
    nextStashHouses = { ...nextStashHouses, [state.cityId]: { ...house, items: nextItems } };
  } else {
    const owned = state.inventory[commodityId];
    const ownedQty = safeNonNegInt(owned?.qty);
    if (!owned || ownedQty <= 0) return state;
    actualQty = Math.min(safeQty, ownedQty);
    purity = safeNonNeg(owned.purity, 1) || 1;
    origAvgCost = safeNonNeg(owned.avgCost) || safeNonNeg(entry.price);
    nextInventory = { ...state.inventory };
    if (ownedQty - actualQty <= 0) delete nextInventory[commodityId];
    else nextInventory[commodityId] = { ...owned, qty: ownedQty - actualQty };
  }

  const ec = ECONOMY_CONSTANTS;
  const unitPrice = Math.max(
    ec.wholesaleMinUnitPrice,
    Math.round(safeNonNeg(entry.price) * purity * WHOLESALE_TIER_MULT[priceTier])
  );
  const nextSeq = state.logSeq + 1;
  const listing: WholesaleListing = {
    id: `wl-${state.day}-${nextSeq}`,
    cityId: state.cityId,
    commodityId,
    sellerId,
    sellerNameAr,
    sellerNameEn,
    isHuman: true,
    qty: actualQty,
    unitPrice,
    origAvgCost,
    priceTier,
    purity,
    createdDay: state.day,
    expiresDay: state.day + ec.wholesaleDurationDays,
  };

  return pushEcoLog(
    {
      ...state,
      logSeq: nextSeq,
      inventory: nextInventory,
      stashHouses: nextStashHouses,
      wholesaleListings: capWholesaleListings(
        [listing, ...(state.wholesaleListings || [])],
        ec.wholesalePostMaxListings
      ),
    },
    'info',
    `طرحت شحنة جملة: ${actualQty} ${item.nameAr} (${purity.toFixed(2)}x) بسعر $${formatUsd(unitPrice)}/وحدة.`,
    `Posted Wholesale Lot: ${actualQty}x ${item.nameEn} (${purity.toFixed(2)}x) at $${formatUsd(unitPrice)}/u.`
  );
}

export function buyWholesaleListing(
  state: GameState,
  listingId: string,
  qty?: number,
  buyerId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state) || isLayingLow(state)) return state;
  const list = state.wholesaleListings || [];
  const listing = list.find((l) => l.id === listingId);
  const listingQty = safeNonNegInt(listing?.qty);
  if (!listing || listing.cityId !== state.cityId || listingQty <= 0) return state;
  if (listing.sellerId === buyerId) return state;

  const item = COMMODITY_MAP[listing.commodityId];
  if (!item) return state;

  const ec = ECONOMY_CONSTANTS;
  const freeCargo = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));
  const maxFit = Math.floor(freeCargo / getSafeItemWeight(item.weight) + ec.weightEpsilon);
  const wlBuyTax = listing.isHuman ? 0 : getEffectiveBrokerTax(state) * ec.wholesaleAiBuyTaxMult;
  const effectiveUnitCost = Math.max(1, Math.round(safeNonNeg(listing.unitPrice) * (1 + wlBuyTax)));
  const availCash = safeNonNeg(state.dirtyCash) + safeNonNeg(state.cleanCash);
  const maxAfford = Math.floor(availCash / effectiveUnitCost);
  const requested = qty !== undefined ? safePosInt(qty) : listingQty;
  if (requested <= 0) return state;
  const buyQty = Math.min(requested, listingQty, maxFit, maxAfford);
  if (buyQty <= 0) return state;

  const cost = buyQty * effectiveUnitCost;
  const paid = spendEcoCash(state, cost, false);
  if (!paid) return state;

  const purity = safeNonNeg(listing.purity, 1) || 1;
  const merged = mergeWeightedLot(state.inventory[listing.commodityId], buyQty, effectiveUnitCost, purity);

  const nextListings = list
    .map((l) => (l.id === listingId ? { ...l, qty: listingQty - buyQty } : l))
    .filter((l) => l.qty > 0);

  const nextRivals = state.rivals.map((r) =>
    r.id === listing.sellerId
      ? { ...r, netWorth: r.netWorth + Math.round(cost * ec.wholesaleRivalRevenueShare) }
      : r
  );

  const city = CITY_MAP[state.cityId];
  const wlItemCap = getEffectiveItemMarketCap(city, listing.commodityId, 'stock');
  const thirstGain = Math.min(ec.wholesaleBuyThirstCap, (buyQty / wlItemCap) * ec.wholesaleBuyThirstScale);
  const nextThirst = adjustCityThirst(state.thirst, state.cityId, listing.commodityId, thirstGain);

  const wlDiff = getDifficultyConfig(state.difficulty);
  const wlBuyHeat = clamp(
    roundTo(
      (Math.log10(1 + cost / ec.wholesaleBuyHeatLogDiv) * ec.wholesaleBuyHeatLogScale +
        buyQty * item.weight * ec.wholesaleBuyHeatWeightRate) *
        item.heatFactor *
        (city?.policeMult ?? 1.0) *
        wlDiff.heatGainMult,
      1
    ),
    ec.wholesaleBuyHeatMin,
    ec.wholesaleBuyHeatMax
  );
  const safeHeat = safeNonNeg(state.heat);
  const nextHeatAfterWlBuy = clamp(roundTo(safeHeat + wlBuyHeat, 1), 0, 100);
  const actualWlHeatDelta = roundTo(nextHeatAfterWlBuy - safeHeat, 1);

  const nextState = pushEcoLog(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      heat: nextHeatAfterWlBuy,
      rivals: nextRivals,
      thirst: nextThirst,
      wholesaleListings: nextListings,
      streetBoughtToday: {
        ...(state.streetBoughtToday || {}),
        [listing.commodityId]: safeNonNegInt(state.streetBoughtToday?.[listing.commodityId]) + buyQty,
      },
      inventory: {
        ...state.inventory,
        [listing.commodityId]: { qty: merged.qty, avgCost: merged.avgCost, purity: merged.purity },
      },
    },
    'success',
    `اشتريت ${buyQty} ${item.nameAr} (${purity.toFixed(2)}x) من عرض ${listing.sellerNameAr} مقابل $${formatUsd(cost)}${actualWlHeatDelta > 0 ? ` (+${actualWlHeatDelta}% Heat)` : ''}.`,
    `Bought ${buyQty}x ${item.nameEn} (${purity.toFixed(2)}x) from ${listing.sellerNameEn} for $${formatUsd(cost)}${actualWlHeatDelta > 0 ? ` (+${actualWlHeatDelta}% Heat)` : ''}.`
  );
  return recordLedger(
    nextState,
    {
      category: 'trade',
      kind: 'wholesale_buy',
      cityId: state.cityId,
      itemId: listing.commodityId,
      qty: buyQty,
      unitPrice: effectiveUnitCost,
      cashDelta: -cost,
      ...(actualWlHeatDelta > 0 ? { heatDelta: actualWlHeatDelta } : {}),
      titleAr: `شراء جملة: ${buyQty} ${item.nameAr}`,
      titleEn: `Wholesale Buy: ${buyQty}x ${item.nameEn}`,
      detailAr: `من ${listing.sellerNameAr} • $${formatUsd(effectiveUnitCost)}/وحدة (نقاء ${purity.toFixed(2)}x)`,
      detailEn: `From ${listing.sellerNameEn} • $${formatUsd(effectiveUnitCost)}/u (${purity.toFixed(2)}x)`,
      severity: 'neutral',
    },
    { totalTradeCost: cost }
  );
}

export function cancelWholesaleListing(
  state: GameState,
  listingId: string,
  sellerId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state)) return state;
  const list = state.wholesaleListings || [];
  const listing = list.find((l) => l.id === listingId && l.sellerId === sellerId);
  if (!listing) return state;

  const item = COMMODITY_MAP[listing.commodityId];
  if (!item) return state;

  const ec = ECONOMY_CONSTANTS;
  const house = state.stashHouses?.[listing.cityId];
  const lotQty = safeNonNegInt(listing.qty);
  const lotWeight = lotQty * item.weight;
  const fitsInCityStash = Boolean(
    house && getStashUsedWeight(house) + lotWeight <= safeNonNeg(house.capacity) + ec.capacityFitEpsilon
  );
  const fitsInLocalCargo =
    listing.cityId === state.cityId &&
    getCargoUsed(state.inventory) + lotWeight <= getCargoCapacity(state) + ec.capacityFitEpsilon;

  const restoredCost = safeNonNeg(listing.origAvgCost ?? listing.unitPrice);
  const purity = safeNonNeg(listing.purity, 1) || 1;
  const remainingListings = list.filter((l) => l.id !== listingId);

  if (fitsInCityStash && house) {
    const prev = house.items[listing.commodityId];
    const merged = mergeWeightedLot(prev, lotQty, restoredCost, purity);
    return pushEcoLog(
      {
        ...state,
        stashHouses: {
          ...(state.stashHouses || {}),
          [listing.cityId]: {
            ...house,
            items: {
              ...house.items,
              [listing.commodityId]: {
                qty: merged.qty,
                avgCost: merged.avgCost,
                purity: merged.purity,
                dripEnabled: prev?.dripEnabled ?? false,
              },
            },
          },
        },
        wholesaleListings: remainingListings,
      },
      'info',
      `سحبت عرض الجملة (${lotQty} ${item.nameAr}) إلى المخزن السري في ${CITY_MAP[listing.cityId]?.nameAr || listing.cityId}.`,
      `Cancelled wholesale lot (${lotQty}x ${item.nameEn}) back into ${CITY_MAP[listing.cityId]?.nameEn || listing.cityId} Stash.`
    );
  }

  if (fitsInLocalCargo) {
    const merged = mergeWeightedLot(state.inventory[listing.commodityId], lotQty, restoredCost, purity);
    return pushEcoLog(
      {
        ...state,
        inventory: {
          ...state.inventory,
          [listing.commodityId]: { qty: merged.qty, avgCost: merged.avgCost, purity: merged.purity },
        },
        wholesaleListings: remainingListings,
      },
      'info',
      `سحبت عرض الجملة (${lotQty} ${item.nameAr}) إلى شنطتك.`,
      `Cancelled wholesale lot (${lotQty}x ${item.nameEn}) back to pocket cargo.`
    );
  }

  // E1-01 Anti-Exploit: Punitive remote/over-capacity broker salvage (45% net after tax + Heat + Saturation)
  const liqCity = CITY_MAP[listing.cityId] || CITY_MAP[state.cityId];
  const baseCityRef = Math.round(
    item.basePrice * getCommodityCityPriceMult(liqCity, listing.commodityId) * purity
  );
  const capUnit = Math.min(safeNonNeg(listing.unitPrice), Math.max(ec.wholesaleMinUnitPrice, baseCityRef));
  const cancelBrokerTax = getEffectiveBrokerTax(state);
  const liqUnit = Math.max(1, Math.round(capUnit * ec.wholesaleCancelSalvageRatio * (1 - cancelBrokerTax)));
  const proceeds = lotQty * liqUnit;
  const cancelDiff = getDifficultyConfig(state.difficulty);
  const cancelHeatGain = clamp(
    roundTo(
      (Math.log10(1 + proceeds / ec.wholesaleCancelHeatLogDiv) * ec.wholesaleCancelHeatLogScale +
        lotQty * item.weight * ec.wholesaleCancelHeatWeightRate) *
        item.heatFactor *
        (liqCity?.policeMult ?? 1.0) *
        cancelDiff.heatGainMult,
      1
    ),
    ec.wholesaleCancelHeatMin,
    ec.wholesaleCancelHeatMax
  );
  const safeHeat = safeNonNeg(state.heat);
  const nextCancelHeat = clamp(roundTo(safeHeat + cancelHeatGain, 1), 0, 100);
  const actualCancelHeatDelta = roundTo(nextCancelHeat - safeHeat, 1);
  const nextCancelSat = applyTradeSaturation(
    state.saturation,
    listing.cityId,
    listing.commodityId,
    lotQty * ec.wholesaleCancelSatMult
  );

  const nextState = pushEcoLog(
    {
      ...state,
      dirtyCash: safeNonNeg(state.dirtyCash) + proceeds,
      heat: nextCancelHeat,
      saturation: nextCancelSat,
      wholesaleListings: remainingListings,
    },
    'warn',
    `تصفية طارئة عن بُعد/لضيق السعة (${lotQty} ${item.nameAr}): استرددت +$${formatUsd(proceeds)} (45% بعد العمولة • +${actualCancelHeatDelta}% Heat).`,
    `Emergency remote/over-cap liquidation (${lotQty}x ${item.nameEn}): salvaged +$${formatUsd(proceeds)} (45% net after tax • +${actualCancelHeatDelta}% Heat).`
  );
  return recordLedger(
    nextState,
    {
      category: 'trade',
      kind: 'wholesale_cancel_liquidate',
      cityId: listing.cityId,
      itemId: listing.commodityId,
      qty: lotQty,
      unitPrice: liqUnit,
      cashDelta: proceeds,
      ...(actualCancelHeatDelta > 0 ? { heatDelta: actualCancelHeatDelta } : {}),
      titleAr: `تصفية عرض جملة ملغى: ${lotQty} ${item.nameAr}`,
      titleEn: `Liquidated Cancelled Lot: ${lotQty}x ${item.nameEn}`,
      detailAr: `تصفية طارئة عبر سمسار (45% صافي): +$${formatUsd(proceeds)} • +${actualCancelHeatDelta}% Heat`,
      detailEn: `Emergency broker salvage (45% net): +$${formatUsd(proceeds)} • +${actualCancelHeatDelta}% Heat`,
      severity: 'warn',
    },
    { totalTradeRevenue: proceeds }
  );
}

// === 4. Supply Chokepoint Sabotage ===

export function sabotageRivalSupply(
  state: GameState,
  rivalId: string,
  actorId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state) || isLayingLow(state)) return state;
  const rival = state.rivals.find((r) => r.id === rivalId);
  if (!rival || safeNonNeg(rival.disruptedDaysLeft) > 0) return state;

  const ec = ECONOMY_CONSTANTS;
  const cost = clamp(
    Math.round(safeNonNeg(rival.netWorth) * ec.sabotageWealthRate),
    ec.sabotageMinCost,
    ec.sabotageMaxCost
  );
  const paid = spendEcoCash(state, cost, true);
  if (!paid) return state;

  const targetCity = rival.cityId;
  const targetComms = rival.specialtyCommodities || ['cocaine', 'hashish'];
  let nextThirst = state.thirst || {};
  for (const cid of targetComms) {
    nextThirst = adjustCityThirst(nextThirst, targetCity, cid, ec.sabotageThirstSpike);
  }

  const nextListings = (state.wholesaleListings || []).filter((l) => l.sellerId !== rivalId);
  const nextRivals = state.rivals.map((r) =>
    r.id === rivalId
      ? {
          ...r,
          disruptedDaysLeft: ec.sabotageDisruptDays,
          relation: Math.max(-100, r.relation - ec.sabotageRelationDrop),
          lastActionAr: 'تم تخريب قافلة إمداده وتوقفت شحناته لـ 4 أيام!',
          lastActionEn: 'Supply convoy sabotaged — shipments halted for 4 days!',
        }
      : r
  );

  const safeHeat = safeNonNeg(state.heat);
  const nextSabHeat = clamp(roundTo(safeHeat + ec.sabotageHeatGain, 1), 0, 100);
  const sabHeatDelta = roundTo(nextSabHeat - safeHeat, 1);
  const nextMarketControl = applySabotageMarketShareHit(
    state.marketControl,
    targetCity,
    targetComms,
    rivalId,
    actorId
  );

  const nextState = pushEcoLog(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      bank: { ...state.bank, checking: paid.checking },
      heat: nextSabHeat,
      rivals: nextRivals,
      thirst: nextThirst,
      wholesaleListings: nextListings,
      marketControl: nextMarketControl,
    },
    'warn',
    `ضربة إمداد ناجحة ضد ${rival.nameAr} ($${formatUsd(cost)})! توقفت شحناته لـ 4 أيام وبدأ السوق يعطش!`,
    `Sabotaged ${rival.nameEn}'s supply line ($${formatUsd(cost)})! Shipments halted 4d — city Thirst spiking!`
  );
  let withRep = awardReputation(
    nextState,
    ec.sabotageRpReward,
    `تخريب قوافل ${rival.nameAr}`,
    `Sabotaged ${rival.nameEn}'s supply line`,
    { actorId, milestoneKey: `sabotage_${rivalId}_m${Math.floor(state.day / ec.sabotageRpWindowDays)}` }
  );
  withRep = shiftUnderworldRep(
    withRep,
    ec.sabotageUnderworldPenalty,
    `تخريب خطوط إمداد ${rival.nameAr}`,
    `Sabotaged ${rival.nameEn}'s supply convoys`
  );
  return recordLedger(withRep, {
    category: 'empire',
    kind: 'sabotage',
    cityId: targetCity,
    cashDelta: -cost,
    ...(sabHeatDelta > 0 ? { heatDelta: sabHeatDelta } : {}),
    titleAr: `تخريب قوافل ${rival.nameAr}`,
    titleEn: `Sabotaged ${rival.nameEn}'s Convoys`,
    detailAr: `تعطيل إمداده 4 أيام وإشعال العطش • التكلفة -$${formatUsd(cost)}`,
    detailEn: `4-day supply halt & drought spike • Cost -$${formatUsd(cost)}`,
    severity: 'warn',
  });
}
