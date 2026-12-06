import { CITIES, CITY_MAP } from '../data/cities';
import {
  COMMODITIES,
  COMMODITY_MAP,
  getCommodityCityPriceMult,
  getCommodityCityVolumeScale,
  getEffectiveItemMarketCap,
} from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { getDistributionStealthReduction } from '../data/upgrades';
import { getCityCustomsEventModifiers, getCityMarketEventModifiers } from './worldEvents';
import {
  AssetTypeId,
  CartelPricingPolicy,
  CityStashHouse,
  CouncilRival,
  DifficultyLevel,
  GameState,
  PagerMessage,
  ProductionPhysicsKind,
  WholesaleListing,
  WholesalePriceTier,
} from './types';
import {
  applyTradeSaturation,
  getCargoCapacity,
  getCargoUsed,
  getEffectiveBrokerTax,
  getThirstPriceMultiplier,
} from './market';
import { nextRand } from './prng';
import {
  awardReputation,
  computeTradeProfitRp,
  getReputationEffects,
} from './reputation';
import { recordLedger } from './ledger';
import { isLayingLow } from './heatOps';
import { getCouncilPrecursorModifiers } from './councilDecrees';
import {
  MONOPOLY_CONFIG,
  applyMarketShareGain,
  applySabotageMarketShareHit,
  getEffectiveCartelPolicy,
  getMonopolyPolicySellMultiplier,
  isCategoryLockedInCity,
} from './monopoly';
import { shiftUnderworldRep } from './underworld';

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

export const STASH_HOUSE_TIERS = [
  { level: 1, capacity: 350, localCost: 8000, intlCost: 16000, upkeep: 160 },
  { level: 2, capacity: 750, localCost: 24000, intlCost: 42000, upkeep: 380 },
  { level: 3, capacity: 1400, localCost: 65000, intlCost: 95000, upkeep: 820 },
];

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
  return base + Math.max(0, tier - 1) * 2;
}

export function getPrecursorCityPrice(cityId: string): number | null {
  return PRECURSOR_HUB_PRICES[cityId] ?? null;
}

export function getStashUsedWeight(house?: CityStashHouse): number {
  if (!house) return 0;
  let w = 0;
  for (const [cid, item] of Object.entries(house.items || {})) {
    if (item.qty > 0 && COMMODITY_MAP[cid]) {
      w += item.qty * COMMODITY_MAP[cid].weight;
    }
  }
  return Math.round(w * 100) / 100;
}

export function getStashOpenOrUpgradeCost(
  cityId: string,
  currentLevel: number
): number | null {
  const nextTier = STASH_HOUSE_TIERS[currentLevel];
  if (!nextTier) return null;
  const city = CITY_MAP[cityId];
  return city?.isInternational ? nextTier.intlCost : nextTier.localCost;
}

export function adjustCityThirst(
  thirstMap: Record<string, Record<string, number>> | undefined,
  cityId: string,
  commodityId: string,
  delta: number
): Record<string, Record<string, number>> {
  const base = thirstMap || {};
  const cityMap = { ...(base[cityId] || {}) };
  const nextVal = Math.max(
    0,
    Math.min(100, Math.round(((cityMap[commodityId] ?? 0) + delta) * 10) / 10)
  );
  if (nextVal <= 0) delete cityMap[commodityId];
  else cityMap[commodityId] = nextVal;
  return { ...base, [cityId]: cityMap };
}

function pushEcoLog(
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

function spendAnyCash(
  state: GameState,
  cost: number,
  allowChecking: boolean = true
): { dirtyCash: number; cleanCash: number; checking: number } | null {
  const avail =
    state.dirtyCash + state.cleanCash + (allowChecking ? state.bank.checking : 0);
  if (avail < cost) return null;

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

// === 1. Stash House Actions ===

export function openOrUpgradeStashHouse(
  state: GameState,
  actorId: string = 'player'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  const houses = state.stashHouses || {};
  const existing = houses[state.cityId];
  const curLvl = existing?.level ?? 0;
  const cost = getStashOpenOrUpgradeCost(state.cityId, curLvl);
  const nextTier = STASH_HOUSE_TIERS[curLvl];
  if (cost === null || !nextTier) return state;

  const paid = spendAnyCash(state, cost, true);
  if (!paid) return state;

  const city = CITY_MAP[state.cityId];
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
  const isBlocked =
    state.gameOver ||
    Boolean(state.activeRaid) ||
    Boolean(state.activeTrial) ||
    Boolean(state.council?.electionPending);
  const curCost = getStashOpenOrUpgradeCost(state.cityId, house.level - 1) ?? 0;
  const refund = Math.round(curCost * 0.55);
  const usedWeight = getStashUsedWeight(house);

  if (isBlocked) {
    return {
      eligible: false,
      isClose: house.level === 1,
      refund,
      reasonAr: 'مغلق أثناء الأزمات.',
      reasonEn: 'Blocked during active crisis.',
    };
  }

  if (house.level <= 1) {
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

  const prevTier = STASH_HOUSE_TIERS[house.level - 2];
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
  if (!house) return state;

  const city = CITY_MAP[state.cityId];
  const nextHouses = { ...houses };

  if (info.isClose) {
    delete nextHouses[state.cityId];
    const nextState = pushEcoLog(
      {
        ...state,
        dirtyCash: state.dirtyCash + info.refund,
        stashHouses: nextHouses,
      },
      'info',
      `أغلقت المخزن السري في ${city.nameAr} واسترددت $${info.refund.toLocaleString()} (توقف مصروف الحراسة اليومي).`,
      `Closed ${city.nameEn} Stash House and recovered $${info.refund.toLocaleString()} (daily upkeep stopped).`
    );
    return recordLedger(nextState, {
      category: 'empire',
      kind: 'stash_close',
      cityId: state.cityId,
      titleAr: `إغلاق المخزن السري (${city.nameAr})`,
      titleEn: `Closed Stash House (${city.nameEn})`,
      detailAr: `تصفية 55%: +$${info.refund.toLocaleString()} • توفير $${house.dailyUpkeep}/يوم`,
      detailEn: `55% liquidation: +$${info.refund.toLocaleString()} • saved $${house.dailyUpkeep}/d`,
      cashDelta: info.refund,
      severity: 'neutral',
    });
  }

  const prevTier = STASH_HOUSE_TIERS[house.level - 2];
  nextHouses[state.cityId] = {
    ...house,
    level: prevTier.level,
    capacity: prevTier.capacity,
    dailyUpkeep: prevTier.upkeep,
  };
  const nextState = pushEcoLog(
    {
      ...state,
      dirtyCash: state.dirtyCash + info.refund,
      stashHouses: nextHouses,
    },
    'info',
    `خفّضت المخزن السري في ${city.nameAr} إلى Lv.${prevTier.level} (${prevTier.capacity}w) واسترددت $${info.refund.toLocaleString()}.`,
    `Downgraded ${city.nameEn} Stash House to Lv.${prevTier.level} (${prevTier.capacity}w) for +$${info.refund.toLocaleString()}.`
  );
  return recordLedger(nextState, {
    category: 'empire',
    kind: 'stash_downgrade',
    cityId: state.cityId,
    titleAr: `تخفيض المخزن السري إلى Lv.${prevTier.level} (${city.nameAr})`,
    titleEn: `Downgraded Stash House to Lv.${prevTier.level} (${city.nameEn})`,
    detailAr: `استرداد 55%: +$${info.refund.toLocaleString()} • الحراسة الجديدة $${prevTier.upkeep}/يوم`,
    detailEn: `55% refund: +$${info.refund.toLocaleString()} • new upkeep $${prevTier.upkeep}/d`,
    cashDelta: info.refund,
    severity: 'neutral',
  });
}

/**
 * Hoards stock directly from the local city market into the local Stash House,
 * bypassing pocket cargo limits and spiking city Thirst.
 */
function safePosInt(val: number): number {
  return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
}

function capWholesaleListings(
  listings: WholesaleListing[],
  maxTotal: number
): WholesaleListing[] {
  if (listings.length <= maxTotal) return listings;
  const humans = listings.filter((l) => l.isHuman);
  const bots = listings.filter((l) => !l.isHuman);
  const botSlots = Math.max(0, maxTotal - humans.length);
  return [...humans, ...bots.slice(0, botSlots)];
}

export function hoardMarketToStash(
  state: GameState,
  commodityId: string,
  qty: number,
  actorId: string = 'player'
): GameState {
  const safeQty = safePosInt(qty);
  if (
    safeQty <= 0 ||
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending ||
    isLayingLow(state)
  ) {
    return state;
  }
  const house = state.stashHouses?.[state.cityId];
  const item = COMMODITY_MAP[commodityId];
  const entry = state.prices[commodityId];
  if (!house || !item || !entry) return state;

  const freeW = Math.max(0, house.capacity - getStashUsedWeight(house));
  const maxFit = Math.floor(freeW / item.weight);
  const actualQty = Math.min(safeQty, entry.stock ?? 0, maxFit);
  if (actualQty <= 0) return state;

  // Anti-Exploit (Round 1 P0 #1): Hoarding from a squeezed Monopoly street pays the squeezed price
  const brokerTax = getEffectiveBrokerTax(state);
  const thirstVal = entry.thirst ?? state.thirst?.[state.cityId]?.[commodityId] ?? 0;
  const buySqueezeMult = Math.max(
    1.0,
    getMonopolyPolicySellMultiplier(state, state.cityId, commodityId, thirstVal, actorId).mult
  );
  const unitPrice = Math.round(entry.price * buySqueezeMult * (1 + brokerTax));
  const cost = unitPrice * actualQty;
  const paid = spendAnyCash(state, cost, false);
  if (!paid) return state;

  const prev = house.items[commodityId] || {
    qty: 0,
    avgCost: 0,
    purity: 1,
    dripEnabled: false,
  };
  const nextQty = prev.qty + actualQty;
  const nextAvg = Math.round((prev.qty * prev.avgCost + cost) / nextQty);
  const nextPurity = Number(
    ((prev.qty * prev.purity + actualQty * 1) / nextQty).toFixed(3)
  );

  const city = CITY_MAP[state.cityId];
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const stealthMult = 1 - getDistributionStealthReduction(state.gang);
  const evPolMult = getCityCustomsEventModifiers(state.mapEvents, state.cityId).policeMult;
  const hoardItemCap = Math.max(8, entry.maxStock || getEffectiveItemMarketCap(city, commodityId, 'stock'));
  const thirstGain = Math.min(35, (actualQty / hoardItemCap) * 30);
  const nextThirst = adjustCityThirst(state.thirst, state.cityId, commodityId, thirstGain);
  const nextSat = applyTradeSaturation(state.saturation, state.cityId, commodityId, -actualQty);

  // ENG-31: Hoarding scales Heat proportionally with commodity heatFactor, city policeMult & difficulty
  const volumeHeat = actualQty * item.weight * 0.065;
  const valueHeat = Math.pow(cost / 14000, 0.78) * 2.8;
  const hoardHeatGain =
    (volumeHeat + valueHeat) *
    item.heatFactor *
    city.policeMult *
    evPolMult *
    diff.heatGainMult *
    stealthMult;

  const nextHouse: CityStashHouse = {
    ...house,
    items: {
      ...house.items,
      [commodityId]: {
        qty: nextQty,
        avgCost: nextAvg,
        purity: nextPurity,
        dripEnabled: prev.dripEnabled,
      },
    },
  };

  const nextHoardHeat = Math.min(100, Math.round((state.heat + hoardHeatGain) * 10) / 10);
  const hoardHeatDelta = Math.round((nextHoardHeat - state.heat) * 10) / 10;

  return recordLedger(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      heat: nextHoardHeat,
      stashHouses: { ...(state.stashHouses || {}), [state.cityId]: nextHouse },
      streetBoughtToday: {
        ...(state.streetBoughtToday || {}),
        [commodityId]: (state.streetBoughtToday?.[commodityId] ?? 0) + actualQty,
      },
      thirst: nextThirst,
      saturation: nextSat,
      prices: {
        ...state.prices,
        [commodityId]: {
          ...entry,
          stock: Math.max(0, entry.stock - actualQty),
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
      detailAr: `سعر الوحدة $${unitPrice.toLocaleString()} • الإجمالي -$${cost.toLocaleString()}`,
      detailEn: `$${unitPrice.toLocaleString()}/u • Total -$${cost.toLocaleString()}`,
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
  if (safeQty <= 0 || state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  const house = state.stashHouses?.[state.cityId];
  const item = COMMODITY_MAP[commodityId];
  const owned = state.inventory[commodityId];
  if (!house || !item || !owned || owned.qty <= 0) return state;

  const freeW = Math.max(0, house.capacity - getStashUsedWeight(house));
  const maxFit = Math.floor(freeW / item.weight + 1e-9);
  const moveQty = Math.min(safeQty, owned.qty, maxFit);
  if (moveQty <= 0) return state;

  const prev = house.items[commodityId] || {
    qty: 0,
    avgCost: 0,
    purity: owned.purity ?? 1,
    dripEnabled: false,
  };
  const nextQty = prev.qty + moveQty;
  const nextAvg = Math.round((prev.qty * prev.avgCost + moveQty * owned.avgCost) / nextQty);
  const nextPurity = Number(
    ((prev.qty * prev.purity + moveQty * (owned.purity ?? 1)) / nextQty).toFixed(3)
  );

  const nextInv = { ...state.inventory };
  if (owned.qty - moveQty <= 0) delete nextInv[commodityId];
  else nextInv[commodityId] = { ...owned, qty: owned.qty - moveQty };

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
            qty: nextQty,
            avgCost: nextAvg,
            purity: nextPurity,
            dripEnabled: prev.dripEnabled,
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
  if (safeQty <= 0 || state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  const house = state.stashHouses?.[state.cityId];
  const item = COMMODITY_MAP[commodityId];
  const stashed = house?.items?.[commodityId];
  if (!house || !item || !stashed || stashed.qty <= 0) return state;

  const freeCargo = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));
  const maxFit = Math.floor(freeCargo / item.weight + 1e-9);
  const moveQty = Math.min(safeQty, stashed.qty, maxFit);
  if (moveQty <= 0) return state;

  const prev = state.inventory[commodityId] || { qty: 0, avgCost: 0, purity: 1 };
  const nextQty = prev.qty + moveQty;
  const nextAvg = Math.round((prev.qty * prev.avgCost + moveQty * stashed.avgCost) / nextQty);
  const nextPurity = Number(
    ((prev.qty * (prev.purity ?? 1) + moveQty * stashed.purity) / nextQty).toFixed(3)
  );

  const nextHouseItems = { ...house.items };
  if (stashed.qty - moveQty <= 0) delete nextHouseItems[commodityId];
  else nextHouseItems[commodityId] = { ...stashed, qty: stashed.qty - moveQty };

  return {
    ...state,
    inventory: {
      ...state.inventory,
      [commodityId]: { qty: nextQty, avgCost: nextAvg, purity: nextPurity },
    },
    stashHouses: {
      ...(state.stashHouses || {}),
      [state.cityId]: { ...house, items: nextHouseItems },
    },
  };
}

export function toggleStashDrip(state: GameState, commodityId: string): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  const house = state.stashHouses?.[state.cityId];
  const stashed = house?.items?.[commodityId];
  if (!house || !stashed) return state;

  return {
    ...state,
    stashHouses: {
      ...(state.stashHouses || {}),
      [state.cityId]: {
        ...house,
        items: {
          ...house.items,
          [commodityId]: { ...stashed, dripEnabled: !stashed.dripEnabled },
        },
      },
    },
  };
}

export function setCartelPolicy(
  state: GameState,
  policy: CartelPricingPolicy
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  return { ...state, cartelPolicy: policy };
}

/**
 * Peak Dump: instantly unloads stashed commodity into local street demand
 * at live drought price, then crashes Thirst and spikes Saturation.
 */
export function peakDumpStash(state: GameState, commodityId: string, actorId: string = 'player'): GameState {
  if (
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending ||
    isLayingLow(state)
  ) {
    return state;
  }
  const house = state.stashHouses?.[state.cityId];
  const stashed = house?.items?.[commodityId];
  const entry = state.prices[commodityId];
  const item = COMMODITY_MAP[commodityId];
  if (!house || !stashed || stashed.qty <= 0 || !entry || !item) return state;

  // ENG-30: Strictly respect remaining daily street demand (prevents 174% sell+dump bypass)
  if ((entry.demand ?? 0) <= 0) return state;
  const sellQty = Math.min(stashed.qty, entry.demand);
  if (sellQty <= 0) return state;

  const thirstBefore = state.thirst?.[state.cityId]?.[commodityId] ?? entry.thirst ?? 0;
  const brokerTax = getEffectiveBrokerTax(state);
  const monEval = getMonopolyPolicySellMultiplier(
    state,
    state.cityId,
    commodityId,
    thirstBefore,
    actorId
  );
  const policyMult = monEval.mult;
  const unitPrice = Math.max(
    1,
    Math.round(entry.price * stashed.purity * policyMult * (1 - brokerTax))
  );
  const revenue = unitPrice * sellQty;

  const nextHouseItems = { ...house.items };
  if (stashed.qty - sellQty <= 0) delete nextHouseItems[commodityId];
  else nextHouseItems[commodityId] = { ...stashed, qty: stashed.qty - sellQty };

  const nextThirst = adjustCityThirst(state.thirst, state.cityId, commodityId, -45);
  const nextSat = applyTradeSaturation(state.saturation, state.cityId, commodityId, sellQty * 1.15);
  const city = CITY_MAP[state.cityId];
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const stealthMult = 1 - getDistributionStealthReduction(state.gang);
  const evPolMult = getCityCustomsEventModifiers(state.mapEvents, state.cityId).policeMult;
  const volumeHeat = sellQty * item.weight * 0.12;
  const valueHeat = Math.pow(revenue / 10000, 0.8) * 4.0;
  const heatGain = Math.round(
    (volumeHeat + valueHeat) *
      item.heatFactor *
      (city?.policeMult ?? 1.0) *
      evPolMult *
      diff.heatGainMult *
      stealthMult *
      10
  ) / 10;
  const thirstAfter = nextThirst[state.cityId]?.[commodityId] ?? 0;
  const satAfter = nextSat[state.cityId]?.[commodityId] ?? entry.saturation;
  const crashFactor = Math.max(
    0.45,
    (Math.max(0.32, 1 - satAfter) / Math.max(0.32, 1 - (entry.saturation ?? 0))) *
      (1 - Math.max(0, thirstBefore - thirstAfter) * 0.006)
  );
  const crashedPrice = Math.max(5, Math.round(entry.price * crashFactor));
  const profit = (unitPrice - stashed.avgCost) * sellQty;
  const nextDumpHeat = Math.min(100, Math.round((state.heat + heatGain) * 10) / 10);
  const dumpHeatDelta = Math.round((nextDumpHeat - state.heat) * 10) / 10;
  const dumpShareGain =
    Math.min(14, (sellQty / Math.max(8, entry.maxDemand || 25)) * 11) *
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
      dirtyCash: state.dirtyCash + revenue,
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
          // P1-01 Anti-Exploit: Peak Dump absorbs/disrupts local street supply for the day so you cannot immediately rebuy at -55%!
          stock: 0,
          saturation: satAfter,
          trend: crashedPrice < entry.price ? 'down' : entry.trend,
          demand: Math.max(0, entry.demand - sellQty),
          thirst: Math.round(thirstAfter),
        },
      },
    },
    'success',
    `تفريغ ذروة (Peak Dump): بعت ${sellQty} ${item.nameAr} من المخزن مقابل $${revenue.toLocaleString()}!`,
    `Peak Dump: Sold ${sellQty}x ${item.nameEn} from Stash for $${revenue.toLocaleString()}!`
  );

  if (thirstBefore >= 45 && profit > 0) {
    nextState = awardReputation(
      nextState,
      35,
      `تفريغ ذروة عطش (${item.nameAr})`,
      `Drought Peak Dump (${item.nameEn})`,
      { isTradeProfit: true, actorId }
    );
  } else {
    const tradeRp = computeTradeProfitRp(profit, stashed.purity);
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
      detailAr: `$${unitPrice.toLocaleString()}/وحدة (نقاء ${stashed.purity.toFixed(2)}x) • صافي الربح: ${profit === 0 ? '$0' : profit > 0 ? `+$${profit.toLocaleString()}` : `-$${Math.abs(profit).toLocaleString()}`}`,
      detailEn: `$${unitPrice.toLocaleString()}/u (${stashed.purity.toFixed(2)}x) • Realized P&L: ${profit === 0 ? '$0' : profit > 0 ? `+$${profit.toLocaleString()}` : `-$${Math.abs(profit).toLocaleString()}`}`,
      severity: profit >= 0 ? 'positive' : 'warn',
    },
    {
      totalTradeRevenue: revenue,
      totalRealizedProfit: profit,
    }
  );
}

// === 2. Chemical Precursors ===

export function buyPrecursors(
  state: GameState,
  drums: number,
  actorId: string = 'player'
): GameState {
  const safeDrums = safePosInt(drums);
  if (safeDrums <= 0 || state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  const baseUnitPrice = getPrecursorCityPrice(state.cityId);
  if (!baseUnitPrice) return state;
  const quotaMod = getCouncilPrecursorModifiers(state.council, actorId, state.day);
  const unitPrice = Math.max(50, Math.round(baseUnitPrice * quotaMod.buyMult));

  const current = state.precursors || 0;
  const actualDrums = Math.min(safeDrums, Math.max(0, 500 - current));
  if (actualDrums <= 0) return state;

  const cost = actualDrums * unitPrice;
  const paid = spendAnyCash(state, cost, true);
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
    `اشتريت ${actualDrums} برميل سلائف كيميائية (Precursors) مقابل $${cost.toLocaleString()}.`,
    `Purchased ${actualDrums} Chemical Precursor drums for $${cost.toLocaleString()}.`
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
    detailAr: `$${unitPrice}/برميل • الإجمالي -$${cost.toLocaleString()}`,
    detailEn: `$${unitPrice}/drum • Total -$${cost.toLocaleString()}`,
    severity: 'neutral',
  });
}


export function sellPrecursors(state: GameState, drums: number): GameState {
  const safeDrums = safePosInt(drums);
  if (safeDrums <= 0 || state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  const unitBuy = getPrecursorCityPrice(state.cityId);
  if (!unitBuy) return state;

  const current = state.precursors || 0;
  const actualDrums = Math.min(safeDrums, current);
  if (actualDrums <= 0) return state;

  // P1-03 Anti-Exploit: 55% of local port buy price capped at $210 (strictly < $233 Mumbai precursor_quota buy -> 0% arbitrage!)
  const unitSell = Math.min(210, Math.round(unitBuy * 0.55));
  const proceeds = actualDrums * unitSell;

  const nextState = pushEcoLog(
    {
      ...state,
      dirtyCash: state.dirtyCash + proceeds,
      precursors: current - actualDrums,
    },
    'info',
    `بعت ${actualDrums} برميل سلائف كيميائية في السوق السوداء مقابل +$${proceeds.toLocaleString()}.`,
    `Liquidated ${actualDrums} Precursor drums for +$${proceeds.toLocaleString()}.`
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
    detailAr: `$${unitSell}/برميل (55%) • الإجمالي +$${proceeds.toLocaleString()}`,
    detailEn: `$${unitSell}/drum (55%) • Total +$${proceeds.toLocaleString()}`,
    severity: 'neutral',
  });
}

// === 3. Wholesale Consignment Board (AI Market Makers + Player P2P) ===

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
  if (safeQty <= 0 || state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  if (!WHOLESALE_TIER_MULT[priceTier]) return state;
  const entry = state.prices[commodityId];
  const item = COMMODITY_MAP[commodityId];
  if (!entry || !item) return state;

  let actualQty = 0;
  let purity = 1;
  let origAvgCost = entry.price;
  let nextInventory = state.inventory;
  let nextStashHouses = state.stashHouses || {};

  if (fromStash) {
    const house = nextStashHouses[state.cityId];
    const stashed = house?.items?.[commodityId];
    if (!house || !stashed || stashed.qty <= 0) return state;
    actualQty = Math.min(safeQty, stashed.qty);
    purity = stashed.purity || 1;
    origAvgCost = stashed.avgCost || entry.price;
    const nextItems = { ...house.items };
    if (stashed.qty - actualQty <= 0) delete nextItems[commodityId];
    else nextItems[commodityId] = { ...stashed, qty: stashed.qty - actualQty };
    nextStashHouses = { ...nextStashHouses, [state.cityId]: { ...house, items: nextItems } };
  } else {
    const owned = state.inventory[commodityId];
    if (!owned || owned.qty <= 0) return state;
    actualQty = Math.min(safeQty, owned.qty);
    purity = owned.purity ?? 1;
    origAvgCost = owned.avgCost || entry.price;
    nextInventory = { ...state.inventory };
    if (owned.qty - actualQty <= 0) delete nextInventory[commodityId];
    else nextInventory[commodityId] = { ...owned, qty: owned.qty - actualQty };
  }

  const unitPrice = Math.max(
    5,
    Math.round(entry.price * purity * WHOLESALE_TIER_MULT[priceTier])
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
    expiresDay: state.day + 5,
  };

  return pushEcoLog(
    {
      ...state,
      logSeq: nextSeq,
      inventory: nextInventory,
      stashHouses: nextStashHouses,
      wholesaleListings: capWholesaleListings([listing, ...(state.wholesaleListings || [])], 50),
    },
    'info',
    `طرحت شحنة جملة: ${actualQty} ${item.nameAr} (${purity.toFixed(2)}x) بسعر $${unitPrice.toLocaleString()}/وحدة.`,
    `Posted Wholesale Lot: ${actualQty}x ${item.nameEn} (${purity.toFixed(2)}x) at $${unitPrice.toLocaleString()}/u.`
  );
}

export function buyWholesaleListing(
  state: GameState,
  listingId: string,
  qty?: number,
  buyerId: string = 'player'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || isLayingLow(state)) return state;
  const list = state.wholesaleListings || [];
  const listing = list.find((l) => l.id === listingId);
  if (!listing || listing.cityId !== state.cityId || listing.qty <= 0) return state;
  if (listing.sellerId === buyerId) return state;

  const item = COMMODITY_MAP[listing.commodityId];
  if (!item) return state;

  // E1-02 [P0] Anti-Exploit: Apply half street BrokerTax on AI wholesale lots (keeps P2P human pricing exact) & track streetBoughtToday + Heat!
  const freeCargo = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));
  const maxFit = Math.floor(freeCargo / item.weight + 1e-9);
  const wlBuyTax = listing.isHuman ? 0 : getEffectiveBrokerTax(state) * 0.5;
  const effectiveUnitCost = Math.max(1, Math.round(listing.unitPrice * (1 + wlBuyTax)));
  const availCash = state.dirtyCash + state.cleanCash;
  const maxAfford = Math.floor(availCash / effectiveUnitCost);
  const requested = qty !== undefined ? safePosInt(qty) : listing.qty;
  if (requested <= 0) return state;
  const buyQty = Math.min(requested, listing.qty, maxFit, maxAfford);
  if (buyQty <= 0) return state;

  const cost = buyQty * effectiveUnitCost;
  const paid = spendAnyCash(state, cost, false);
  if (!paid) return state;

  const prev = state.inventory[listing.commodityId] || { qty: 0, avgCost: 0, purity: 1 };
  const nextQty = prev.qty + buyQty;
  const nextAvg = Math.round((prev.qty * prev.avgCost + cost) / nextQty);
  const nextPurity = Number(
    ((prev.qty * (prev.purity ?? 1) + buyQty * listing.purity) / nextQty).toFixed(3)
  );

  const nextListings = list
    .map((l) => (l.id === listingId ? { ...l, qty: l.qty - buyQty } : l))
    .filter((l) => l.qty > 0);

  const nextRivals = state.rivals.map((r) =>
    r.id === listing.sellerId ? { ...r, netWorth: r.netWorth + Math.round(cost * 0.25) } : r
  );

  const city = CITY_MAP[state.cityId];
  const wlItemCap = getEffectiveItemMarketCap(city, listing.commodityId, 'stock');
  const thirstGain = Math.min(20, (buyQty / wlItemCap) * 18);
  const nextThirst = adjustCityThirst(
    state.thirst,
    state.cityId,
    listing.commodityId,
    thirstGain
  );

  const wlDiff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const wlBuyHeat = Math.min(
    10,
    Math.max(
      0.5,
      Math.round(
        (Math.log10(1 + cost / 22_000) * 1.6 + buyQty * item.weight * 0.025) *
          item.heatFactor *
          (city?.policeMult ?? 1.0) *
          wlDiff.heatGainMult *
          10
      ) / 10
    )
  );
  const nextHeatAfterWlBuy = Math.min(100, Math.round((state.heat + wlBuyHeat) * 10) / 10);
  const actualWlHeatDelta = Math.round((nextHeatAfterWlBuy - state.heat) * 10) / 10;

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
        [listing.commodityId]: (state.streetBoughtToday?.[listing.commodityId] ?? 0) + buyQty,
      },
      inventory: {
        ...state.inventory,
        [listing.commodityId]: { qty: nextQty, avgCost: nextAvg, purity: nextPurity },
      },
    },
    'success',
    `اشتريت ${buyQty} ${item.nameAr} (${listing.purity.toFixed(2)}x) من عرض ${listing.sellerNameAr} مقابل $${cost.toLocaleString()}${actualWlHeatDelta > 0 ? ` (+${actualWlHeatDelta}% Heat)` : ''}.`,
    `Bought ${buyQty}x ${item.nameEn} (${listing.purity.toFixed(2)}x) from ${listing.sellerNameEn} for $${cost.toLocaleString()}${actualWlHeatDelta > 0 ? ` (+${actualWlHeatDelta}% Heat)` : ''}.`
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
      detailAr: `من ${listing.sellerNameAr} • $${effectiveUnitCost.toLocaleString()}/وحدة (نقاء ${listing.purity.toFixed(2)}x)`,
      detailEn: `From ${listing.sellerNameEn} • $${effectiveUnitCost.toLocaleString()}/u (${listing.purity.toFixed(2)}x)`,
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
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  const list = state.wholesaleListings || [];
  const listing = list.find((l) => l.id === listingId && l.sellerId === sellerId);
  if (!listing) return state;

  const item = COMMODITY_MAP[listing.commodityId];
  if (!item) return state;

  // Anti-Teleport & Anti-Cargo-Overflow Guard (P0.1):
  // 1) If listing's city has a Stash House with enough free capacity -> return to that city's stash.
  // 2) Else if player is physically in listing's city AND has enough pocket cargo capacity -> return to pocket.
  // 3) Else (remote city with no stash, or insufficient space) -> liquidate via local broker at 65% cash!
  let nextStashHouses = state.stashHouses || {};
  let nextInventory = { ...state.inventory };
  const house = nextStashHouses[listing.cityId];
  const lotWeight = listing.qty * item.weight;

  const fitsInCityStash = Boolean(
    house && getStashUsedWeight(house) + lotWeight <= house.capacity + 0.001
  );
  const fitsInLocalCargo =
    listing.cityId === state.cityId &&
    getCargoUsed(state.inventory) + lotWeight <= getCargoCapacity(state) + 0.001;

  const restoredCost = listing.origAvgCost ?? listing.unitPrice;
  if (fitsInCityStash && house) {
    const prev = house.items[listing.commodityId] || {
      qty: 0,
      avgCost: restoredCost,
      purity: listing.purity,
      dripEnabled: false,
    };
    const nextQty = prev.qty + listing.qty;
    const nextAvg = Math.round(
      (prev.qty * prev.avgCost + listing.qty * restoredCost) / nextQty
    );
    const nextPurity = Number(
      ((prev.qty * (prev.purity || 1) + listing.qty * listing.purity) / nextQty).toFixed(3)
    );
    nextStashHouses = {
      ...nextStashHouses,
      [listing.cityId]: {
        ...house,
        items: {
          ...house.items,
          [listing.commodityId]: {
            ...prev,
            qty: nextQty,
            avgCost: nextAvg,
            purity: nextPurity,
          },
        },
      },
    };
    return pushEcoLog(
      {
        ...state,
        stashHouses: nextStashHouses,
        wholesaleListings: list.filter((l) => l.id !== listingId),
      },
      'info',
      `سحبت عرض الجملة (${listing.qty} ${item.nameAr}) إلى المخزن السري في ${CITY_MAP[listing.cityId]?.nameAr || listing.cityId}.`,
      `Cancelled wholesale lot (${listing.qty}x ${item.nameEn}) back into ${CITY_MAP[listing.cityId]?.nameEn || listing.cityId} Stash.`
    );
  }

  if (fitsInLocalCargo) {
    const prev = nextInventory[listing.commodityId] || {
      qty: 0,
      avgCost: restoredCost,
      purity: listing.purity,
    };
    const nextQty = prev.qty + listing.qty;
    const nextAvg = Math.round(
      (prev.qty * prev.avgCost + listing.qty * restoredCost) / nextQty
    );
    const nextPurity = Number(
      ((prev.qty * (prev.purity ?? 1) + listing.qty * listing.purity) / nextQty).toFixed(3)
    );
    nextInventory[listing.commodityId] = {
      ...prev,
      qty: nextQty,
      avgCost: nextAvg,
      purity: nextPurity,
    };
    return pushEcoLog(
      {
        ...state,
        inventory: nextInventory,
        wholesaleListings: list.filter((l) => l.id !== listingId),
      },
      'info',
      `سحبت عرض الجملة (${listing.qty} ${item.nameAr}) إلى شنطتك.`,
      `Cancelled wholesale lot (${listing.qty}x ${item.nameEn}) back to pocket cargo.`
    );
  }

  // E1-01 [P0] Anti-Exploit: Remote/over-capacity liquidation is a punitive salvage (45% of base reference, AFTER brokerTax, WITH Heat & Saturation!)
  const liqCity = CITY_MAP[listing.cityId] || CITY_MAP[state.cityId];
  const baseCityRef = Math.round(
    item.basePrice * getCommodityCityPriceMult(liqCity, listing.commodityId) * (listing.purity || 1)
  );
  const capUnit = Math.min(listing.unitPrice, Math.max(5, baseCityRef));
  const cancelBrokerTax = getEffectiveBrokerTax(state);
  const liqUnit = Math.max(1, Math.round(capUnit * 0.45 * (1 - cancelBrokerTax)));
  const proceeds = listing.qty * liqUnit;
  const cancelDiff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const cancelHeatGain = Math.min(
    14,
    Math.max(
      1,
      Math.round(
        (Math.log10(1 + proceeds / 18_000) * 1.8 + listing.qty * item.weight * 0.03) *
          item.heatFactor *
          (liqCity?.policeMult ?? 1.0) *
          cancelDiff.heatGainMult *
          10
      ) / 10
    )
  );
  const nextCancelHeat = Math.min(100, Math.round((state.heat + cancelHeatGain) * 10) / 10);
  const actualCancelHeatDelta = Math.round((nextCancelHeat - state.heat) * 10) / 10;
  const nextCancelSat = applyTradeSaturation(
    state.saturation,
    listing.cityId,
    listing.commodityId,
    listing.qty * 0.85
  );

  const nextState = pushEcoLog(
    {
      ...state,
      dirtyCash: state.dirtyCash + proceeds,
      heat: nextCancelHeat,
      saturation: nextCancelSat,
      wholesaleListings: list.filter((l) => l.id !== listingId),
    },
    'warn',
    `تصفية طارئة عن بُعد/لضيق السعة (${listing.qty} ${item.nameAr}): استرددت +$${proceeds.toLocaleString()} (45% بعد العمولة • +${actualCancelHeatDelta}% Heat).`,
    `Emergency remote/over-cap liquidation (${listing.qty}x ${item.nameEn}): salvaged +$${proceeds.toLocaleString()} (45% net after tax • +${actualCancelHeatDelta}% Heat).`
  );
  return recordLedger(
    nextState,
    {
      category: 'trade',
      kind: 'wholesale_cancel_liquidate',
      cityId: listing.cityId,
      itemId: listing.commodityId,
      qty: listing.qty,
      unitPrice: liqUnit,
      cashDelta: proceeds,
      ...(actualCancelHeatDelta > 0 ? { heatDelta: actualCancelHeatDelta } : {}),
      titleAr: `تصفية عرض جملة ملغى: ${listing.qty} ${item.nameAr}`,
      titleEn: `Liquidated Cancelled Lot: ${listing.qty}x ${item.nameEn}`,
      detailAr: `تصفية طارئة عبر سمسار (45% صافي): +$${proceeds.toLocaleString()} • +${actualCancelHeatDelta}% Heat`,
      detailEn: `Emergency broker salvage (45% net): +$${proceeds.toLocaleString()} • +${actualCancelHeatDelta}% Heat`,
      severity: 'warn',
    },
    { totalTradeRevenue: proceeds }
  );
}

// === 4. Supply Chokepoint Sabotage (Create Organic Droughts!) ===

export function sabotageRivalSupply(
  state: GameState,
  rivalId: string,
  actorId: string = 'player'
): GameState {
  if (
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending ||
    isLayingLow(state)
  ) {
    return state;
  }
  const rival = state.rivals.find((r) => r.id === rivalId);
  if (!rival || (rival.disruptedDaysLeft ?? 0) > 0) return state;

  const cost = Math.max(6000, Math.min(25000, Math.round(rival.netWorth * 0.08)));
  const paid = spendAnyCash(state, cost, true);
  if (!paid) return state;

  const targetCity = rival.cityId;
  let nextThirst = state.thirst || {};
  for (const cid of rival.specialtyCommodities || ['cocaine', 'hashish']) {
    nextThirst = adjustCityThirst(nextThirst, targetCity, cid, 32);
  }

  // Wipe rival's active wholesale listings in their hub!
  const nextListings = (state.wholesaleListings || []).filter(
    (l) => l.sellerId !== rivalId
  );

  const nextRivals = state.rivals.map((r) =>
    r.id === rivalId
      ? {
          ...r,
          disruptedDaysLeft: 4,
          relation: Math.max(-100, r.relation - 35),
          lastActionAr: 'تم تخريب قافلة إمداده وتوقفت شحناته لـ 4 أيام!',
          lastActionEn: 'Supply convoy sabotaged — shipments halted for 4 days!',
        }
      : r
  );

  const nextSabHeat = Math.min(100, Math.round((state.heat + 7) * 10) / 10);
  const sabHeatDelta = Math.round((nextSabHeat - state.heat) * 10) / 10;
  const nextMarketControl = applySabotageMarketShareHit(
    state.marketControl,
    targetCity,
    rival.specialtyCommodities || ['cocaine', 'hashish'],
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
    `ضربة إمداد ناجحة ضد ${rival.nameAr} ($${cost.toLocaleString()})! توقفت شحناته لـ 4 أيام وبدأ السوق يعطش!`,
    `Sabotaged ${rival.nameEn}'s supply line ($${cost.toLocaleString()})! Shipments halted 4d — city Thirst spiking!`
  );
  let withRep = awardReputation(
    nextState,
    30,
    `تخريب قوافل ${rival.nameAr}`,
    `Sabotaged ${rival.nameEn}'s supply line`,
    { actorId, milestoneKey: `sabotage_${rivalId}_m${Math.floor(state.day / 30)}` }
  );
  withRep = shiftUnderworldRep(
    withRep,
    -35,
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
    detailAr: `تعطيل إمداده 4 أيام وإشعال العطش • التكلفة -$${cost.toLocaleString()}`,
    detailEn: `4-day supply halt & drought spike • Cost -$${cost.toLocaleString()}`,
    severity: 'warn',
  });
}

// === 5. Generate Initial Market Maker Listings (Solves Day-1 Cold Start) ===

export function createInitialMarketMakerListings(
  rivals: CouncilRival[],
  difficulty: DifficultyLevel,
  prngState: number
): { listings: WholesaleListing[]; nextPrng: number } {
  let rng = prngState;
  const mult = DIFFICULTY_MARKET_MAKER_MULT[difficulty] ?? 1.0;
  const listings: WholesaleListing[] = [];

  for (const r of rivals) {
    const cityId = CITY_MAP[r.cityId] ? r.cityId : 'bronx';
    const city = CITY_MAP[cityId];
    const specs = r.specialtyCommodities?.length ? r.specialtyCommodities : ['weed'];
    const cid = specs[0];
    const item = COMMODITY_MAP[cid];
    if (!city || !item) continue;

    const r1 = nextRand(rng);
    rng = r1.nextState;

    const qty = Math.max(8, Math.round((16 + r1.value * 24) * mult));
    const purity = Number((1.0 + (r.archetype === 'chemist' ? 0.16 : 0.08) * Math.min(1.4, mult)).toFixed(2));
    const cityMult = getCommodityCityPriceMult(city, cid);
    const unitPrice = Math.max(10, Math.round(item.basePrice * cityMult * purity * 0.96));

    listings.push({
      id: `wl-init-${r.id}`,
      cityId,
      commodityId: cid,
      sellerId: r.id,
      sellerNameAr: r.nameAr,
      sellerNameEn: r.nameEn,
      isHuman: false,
      qty,
      unitPrice,
      priceTier: 'market',
      purity,
      createdDay: 1,
      expiresDay: 6,
    });
  }

  return { listings, nextPrng: rng };
}

// === 6. Daily Living Economy Tick (Called from turnProcessor.ts) ===

export function processLivingEconomyTick(
  state: GameState,
  actorId: string = 'player',
  generateMarketMakers: boolean = true,
  pausePlayerSales: boolean = false
): {
  stashHouses: Record<string, CityStashHouse>;
  wholesaleListings: WholesaleListing[];
  thirst: Record<string, Record<string, number>>;
  saturation: GameState['saturation'];
  marketControl: GameState['marketControl'];
  dirtyCashDelta: number;
  heatDelta: number;
  loyaltyDelta: number;
  tradeRpEarned: number;
  stashUpkeepTotal: number;
  dripRevenueTotal: number;
  dripProfitTotal: number;
  wholesaleRevenueTotal: number;
  wholesaleCarryFeesTotal: number;
  wholesaleExpiryLiquidationTotal: number;
  nextPrng: number;
  logs: { type: PagerMessage['type']; ar: string; en: string }[];
} {
  let rng = state.prngState;
  let dirtyCashDelta = 0;
  let heatDelta = 0;
  let loyaltyDelta = 0;
  let tradeRpEarned = 0;
  let stashUpkeepTotal = 0;
  let dripRevenueTotal = 0;
  let dripProfitTotal = 0;
  let wholesaleRevenueTotal = 0;
  let wholesaleCarryFeesTotal = 0;
  let wholesaleExpiryLiquidationTotal = 0;
  const repFx = getReputationEffects(state, actorId);
  let nextSaturation = state.saturation;
  let nextThirst: Record<string, Record<string, number>> = { ...(state.thirst || {}) };
  let nextMarketControl = state.marketControl;
  const logs: { type: PagerMessage['type']; ar: string; en: string }[] = [];

  const isPlayerSanctioned = state.day < (state.warfare?.sanctionedUntilDay ?? 0);
  const mmMult = DIFFICULTY_MARKET_MAKER_MULT[state.difficulty || 'medium'] ?? 1.0;

  // A. Stash Houses: upkeep, agricultural purity decay, and Controlled Drip
  const nextHouses: Record<string, CityStashHouse> = {};
  for (const [cid, rawHouse] of Object.entries(state.stashHouses || {})) {
    const house: CityStashHouse = {
      ...rawHouse,
      items: { ...rawHouse.items },
    };
    const city = CITY_MAP[cid];
    if (!city) continue;

    // E1-05 [P1] Difficulty 2.0 Parity: Scale Stash guard upkeep by diff.upkeepMult
    const ecoDiff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
    const scaledStashUpkeep = Math.round(house.dailyUpkeep * ecoDiff.upkeepMult);
    dirtyCashDelta -= scaledStashUpkeep;
    stashUpkeepTotal += scaledStashUpkeep;

    for (const [itemId, rawStashed] of Object.entries(house.items)) {
      const item = COMMODITY_MAP[itemId];
      if (!item || rawStashed.qty <= 0) {
        delete house.items[itemId];
        continue;
      }

      let stashed = { ...rawStashed };

      // Agricultural freshness decay in long storage
      if (AGRICULTURAL_COMMODITIES.has(itemId) && stashed.purity > 0.85) {
        stashed.purity = Math.max(0.85, Number((stashed.purity - 0.01).toFixed(3)));
      }

      // ENG-46: Controlled Drip automated daily release pauses while Laying Low (Go Dark)
      if (stashed.dripEnabled && !pausePlayerSales) {
        const cityPolicy = getEffectiveCartelPolicy(state, cid);
        const cityPolicyCfg = CARTEL_POLICY_CONFIG[cityPolicy];
        const dripVolScale = getCommodityCityVolumeScale(itemId, city.id, city.type, 'demand');
        const estDemand = Math.max(
          4,
          Math.round(city.marketCapacity * dripVolScale * cityPolicyCfg.dripDemandShare)
        );
        const dripQty = Math.min(stashed.qty, Math.max(1, estDemand));
        const cityMult = getCommodityCityPriceMult(city, itemId);
        const evMod = getCityMarketEventModifiers(state.mapEvents, cid, itemId);
        const tVal = nextThirst[cid]?.[itemId] ?? 0;
        const satVal = nextSaturation[cid]?.[itemId] ?? 0;
        const dripMonEval = getMonopolyPolicySellMultiplier(state, cid, itemId, tVal, actorId);
        const dripPolicyMult = dripMonEval.mult;
        const dripBrokerTax = getEffectiveBrokerTax(state);
        const estUnit = Math.max(
          5,
          Math.round(
            item.basePrice *
              cityMult *
              evMod.priceMult *
              Math.max(0.35, 1 - satVal) *
              getThirstPriceMultiplier(tVal) *
              stashed.purity *
              dripPolicyMult *
              (1 - dripBrokerTax)
          )
        );
        const rev = dripQty * estUnit;
        dirtyCashDelta += rev;
        dripRevenueTotal += rev;
        const dripProfit = (estUnit - stashed.avgCost) * dripQty;
        dripProfitTotal += dripProfit;
        if (dripProfit > 0) {
          tradeRpEarned += computeTradeProfitRp(dripProfit, stashed.purity);
        }
        stashed.qty -= dripQty;
        nextSaturation = applyTradeSaturation(nextSaturation, cid, itemId, dripQty * 0.55);
        nextThirst = adjustCityThirst(nextThirst, cid, itemId, -3);
        const dripShareGain =
          Math.min(8, (dripQty / Math.max(8, estDemand)) * 4) *
          (cityPolicy === 'undercut' ? MONOPOLY_CONFIG.undercutShareMult : 1.0);
        nextMarketControl = applyMarketShareGain(nextMarketControl, cid, itemId, actorId, dripShareGain);

        // E1-05 [P1] Difficulty 2.0 Parity: Scale Auto-Drip Heat by diff.heatGainMult (prevents Legendary Heat bypass!)
        const baseDripNoise =
          Math.log10(1 + rev / 20_000) * 1.45 * item.heatFactor * Math.max(0.75, city.policeMult * 0.65) * ecoDiff.heatGainMult;
        const droughtSpotlight = (tVal >= 55 ? (cityPolicy === 'squeeze' ? 3.0 : 1.5) : 0) * ecoDiff.heatGainMult;
        heatDelta += Math.min(10, Math.max(0.4, Math.round((baseDripNoise + droughtSpotlight) * 10) / 10));

        if (cid === state.cityId || rev >= 5000) {
          logs.push({
            type: 'success',
            ar: `تقطير ذكي (${city.nameAr}): باع المخزن ${dripQty} ${item.nameAr} مقابل $${rev.toLocaleString()}.`,
            en: `Controlled Drip (${city.nameEn}): Stash sold ${dripQty}x ${item.nameEn} for $${rev.toLocaleString()}.`,
          });
        }
      }

      if (stashed.qty <= 0) delete house.items[itemId];
      else house.items[itemId] = stashed;
    }

    nextHouses[cid] = house;
  }

  // B. Wholesale Board: process player sales, expiry, and AI Market Maker listings
  const survivingListings: WholesaleListing[] = [];
  for (const rawL of state.wholesaleListings || []) {
    if (rawL.qty <= 0) continue;
    let l = { ...rawL };

    if (l.isHuman && l.sellerId === actorId) {
      // Street brokers & AI buyers match against this player's wholesale listing (paused while Laying Low)
      if (!pausePlayerSales) {
        const rBuy = nextRand(rng);
        rng = rBuy.nextState;
        const buyChance =
          l.priceTier === 'undercut' ? 0.85 : l.priceTier === 'market' ? 0.58 : 0.34;
        const purityBonus = l.purity > 1.05 ? 0.14 : 0;

        // Grand Economy 3.0: Couple Wholesale demand speed directly to live Street Thirst, Saturation & Events
        const wlCity = CITY_MAP[l.cityId];
        const wlItem = COMMODITY_MAP[l.commodityId];
        const wlThirst = nextThirst[l.cityId]?.[l.commodityId] ?? 0;
        const wlSat = nextSaturation[l.cityId]?.[l.commodityId] ?? 0;
        const wlEv = getCityMarketEventModifiers(state.mapEvents, l.cityId, l.commodityId);
        let streetCouplingDelta = 0;
        if (wlThirst >= 40) streetCouplingDelta += 0.15;
        if (wlEv.priceMult > 1.1) streetCouplingDelta += 0.1;
        if (wlSat >= 0.25) streetCouplingDelta -= wlSat >= 0.45 ? 0.28 : 0.18;
        if (wlCity && wlItem) {
          const liveStreetEst =
            wlItem.basePrice *
            getCommodityCityPriceMult(wlCity, l.commodityId) *
            Math.max(0.35, 1 - wlSat) *
            (l.purity || 1);
          if (l.unitPrice > liveStreetEst * 1.35) {
            streetCouplingDelta -= 0.18;
          }
        }

        const effectiveBuyChance = Math.max(
          0.15,
          Math.min(0.95, buyChance + purityBonus + repFx.wholesaleSaleBonus + streetCouplingDelta)
        );

        if (rBuy.value < effectiveBuyChance) {
          const item = COMMODITY_MAP[l.commodityId];
          const city = CITY_MAP[l.cityId];
          const cityItemCap = city
            ? getEffectiveItemMarketCap(city, l.commodityId, 'demand')
            : 40;
          const dailyAbsorptionCap = Math.max(12, Math.round(cityItemCap * 2.5));
          const sellQty = Math.min(
            l.qty,
            dailyAbsorptionCap,
            Math.max(1, Math.round(l.qty * (0.35 + rBuy.value * 0.5)))
          );
          // ENG-32 + Market v2: Apply brokerTax, partial saturation/thirst impact & value-scaled wholesale Heat
          const wlBrokerTax = getEffectiveBrokerTax(state);
          const netUnit = Math.max(1, Math.round(l.unitPrice * (1 - wlBrokerTax)));
          const rev = sellQty * netUnit;
          const realizedWlProfit = (netUnit - (l.origAvgCost ?? l.unitPrice)) * sellQty;
          dirtyCashDelta += rev;
          wholesaleRevenueTotal += rev;
          if (realizedWlProfit > 0) {
            tradeRpEarned += computeTradeProfitRp(realizedWlProfit, l.purity);
          }
          if (city) {
            nextSaturation = applyTradeSaturation(nextSaturation, l.cityId, l.commodityId, sellQty * 0.35);
            const wlRelief = -Math.min(12, (sellQty / Math.max(8, cityItemCap)) * 8);
            nextThirst = adjustCityThirst(nextThirst, l.cityId, l.commodityId, wlRelief);
            const wlShare = Math.min(8, (sellQty / Math.max(8, cityItemCap)) * 5);
            nextMarketControl = applyMarketShareGain(nextMarketControl, l.cityId, l.commodityId, actorId, wlShare);
          }
          const wlDiff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
          const wlHeat = Math.min(
            15,
            Math.max(
              0.5,
              Number(
                (
                  (Math.log10(1 + rev / 22_000) * 1.9 + sellQty * (item?.weight ?? 1) * 0.025) *
                  (item?.heatFactor ?? 1) *
                  wlDiff.heatGainMult
                ).toFixed(2)
              )
            )
          );
          heatDelta += wlHeat;
          l.qty -= sellQty;
          logs.push({
            type: 'success',
            ar: `بورصة الجملة (${city?.nameAr}): اشترى سماسرة ${sellQty} ${item?.nameAr} من عرضك بمبلغ $${rev.toLocaleString()}!`,
            en: `Wholesale Board (${city?.nameEn}): Buyers took ${sellQty}x ${item?.nameEn} from your lot for $${rev.toLocaleString()}!`,
          });
        }
      }

      if (l.qty > 0 && state.day >= l.expiresDay) {
        // ENG-32: Respect Stash House weight capacity on expiry; overflow liquidates at 65%
        const house = nextHouses[l.cityId];
        const item = COMMODITY_MAP[l.commodityId];
        if (house && item) {
          const freeW = Math.max(0, house.capacity - getStashUsedWeight(house));
          const maxFit = Math.floor(freeW / item.weight);
          const storeQty = Math.min(l.qty, maxFit);
          const overflowQty = l.qty - storeQty;
          if (storeQty > 0) {
            const expCost = l.origAvgCost ?? l.unitPrice;
            const prev = house.items[l.commodityId] || {
              qty: 0,
              avgCost: expCost,
              purity: l.purity,
              dripEnabled: false,
            };
            const nextQty = prev.qty + storeQty;
            const nextAvg = Math.round(
              (prev.qty * prev.avgCost + storeQty * expCost) / nextQty
            );
            const nextPurity = Number(
              ((prev.qty * (prev.purity || 1) + storeQty * l.purity) / nextQty).toFixed(3)
            );
            house.items[l.commodityId] = {
              ...prev,
              qty: nextQty,
              avgCost: nextAvg,
              purity: nextPurity,
            };
          }
          if (overflowQty > 0) {
            const liq = Math.round(overflowQty * l.unitPrice * 0.65);
            dirtyCashDelta += liq;
            wholesaleExpiryLiquidationTotal += liq;
          }
        } else {
          const liq = Math.round(l.qty * l.unitPrice * 0.65);
          dirtyCashDelta += liq;
          wholesaleExpiryLiquidationTotal += liq;
        }
        continue;
      }

      if (l.qty > 0) {
        // Audit Bug #5 Fix: Active Commission Sanction doubles daily Wholesale brokerage carry fees!
        const sanctionMult = isPlayerSanctioned ? 2 : 1;
        const carryFee = Math.round((20 + l.qty * l.unitPrice * 0.005) * sanctionMult);
        dirtyCashDelta -= carryFee;
        wholesaleCarryFeesTotal += carryFee;
        survivingListings.push(l);
      }
    } else if (l.isHuman) {
      // Preserve other human players' active listings untouched for their own turn tick
      survivingListings.push(l);
    } else if (!generateMarketMakers || state.day < l.expiresDay) {
      survivingListings.push(l);
    }
  }

  // C. AI Market Makers post fresh physical wholesale lots (only once per room turn)
  if (generateMarketMakers) for (const r of state.rivals) {
    if ((r.disruptedDaysLeft ?? 0) > 0) continue;
    const rPost = nextRand(rng);
    rng = rPost.nextState;
    if (rPost.value > 0.38) continue;

    const cityId = CITY_MAP[r.cityId] ? r.cityId : 'bronx';
    const city = CITY_MAP[cityId];
    const specs = r.specialtyCommodities?.length ? r.specialtyCommodities : ['weed'];
    const cid = specs[Math.floor(rPost.value * 100) % specs.length];
    const item = COMMODITY_MAP[cid];
    if (!city || !item) continue;

    const alreadyHas = survivingListings.some(
      (l) => l.sellerId === r.id && l.cityId === cityId && l.commodityId === cid
    );
    if (alreadyHas) continue;

    const qty = Math.max(6, Math.round((12 + rPost.value * 40) * mmMult));
    const purity = Number((1.0 + (r.archetype === 'chemist' ? 0.18 : 0.06)).toFixed(2));
    const cityMult = getCommodityCityPriceMult(city, cid);
    const tVal = nextThirst[cityId]?.[cid] ?? 0;
    const unitPrice = Math.max(
      8,
      Math.round(item.basePrice * cityMult * purity * (tVal >= 45 ? 1.12 : 0.94))
    );

    survivingListings.push({
      id: `wl-${state.day}-${r.id}-${cid}`,
      cityId,
      commodityId: cid,
      sellerId: r.id,
      sellerNameAr: r.nameAr,
      sellerNameEn: r.nameEn,
      isHuman: false,
      qty,
      unitPrice,
      priceTier: tVal >= 45 ? 'premium' : 'market',
      purity,
      createdDay: state.day,
      expiresDay: state.day + 4,
    });
  }

  // D. ENG-35: Smuggler Arbitrage Magnet (respects per-city policy in Solo; neutral 1.0x in MP rooms!)
  if (generateMarketMakers) for (const city of CITIES) {
    const cThirst = nextThirst[city.id];
    if (!cThirst) continue;
    const cityMagnetMult =
      actorId === 'player'
        ? CARTEL_POLICY_CONFIG[getEffectiveCartelPolicy(state, city.id)].magnetMult
        : 1.0;
    for (const [itemId, val] of Object.entries(cThirst)) {
      if (val >= 55) {
        const rMag = nextRand(rng);
        rng = rMag.nextState;
        const magnetChance = Math.min(0.65, 0.24 * cityMagnetMult * (val / 70));
        const activeRival = state.rivals.find((rv) => (rv.disruptedDaysLeft ?? 0) <= 0);
        if (activeRival && rMag.value < magnetChance) {
          nextThirst = adjustCityThirst(nextThirst, city.id, itemId, -24);
          const item = COMMODITY_MAP[itemId];
          if (city.id === state.cityId || actorId !== 'player') {
            logs.push({
              type: 'rival',
              ar: `مغناطيس المهربين! ${activeRival.nameAr} رصد عطش ${city.nameAr} وضخ شحنة ${item?.nameAr} لكسر الاحتكار!`,
              en: `Arbitrage Magnet! ${activeRival.nameEn} detected ${city.nameEn}'s drought and flooded ${item?.nameEn} to break the squeeze!`,
            });
          }
        }
      }
    }
  }

  // E. Natural Thirst Decay & Substitution Bleed (runs ONCE per room turn!)
  const decayedThirst: Record<string, Record<string, number>> = generateMarketMakers
    ? {}
    : nextThirst;
  if (generateMarketMakers) for (const [cityId, items] of Object.entries(nextThirst)) {
    const nextCityMap: Record<string, number> = {};
    // Pass 1: Natural daily Thirst cooling (-4/d)
    for (const [itemId, val] of Object.entries(items)) {
      const nextVal = Math.max(0, Math.round((val - 4) * 10) / 10);
      if (nextVal > 0) nextCityMap[itemId] = nextVal;
    }
    // Pass 2: Substitution Bleed (+6 onto cheaper substitute) — suppressed when Syndicate holds Category Lock!
    for (const [itemId, val] of Object.entries(items)) {
      if (val >= 68) {
        const cur = COMMODITY_MAP[itemId];
        if (cur && !isCategoryLockedInCity(state, cityId, cur.category, actorId)) {
          const alt = COMMODITIES.find(
            (x) => x.category === cur.category && x.id !== cur.id && x.basePrice < cur.basePrice
          );
          if (alt) {
            nextCityMap[alt.id] = Math.min(100, Math.round(((nextCityMap[alt.id] ?? 0) + 6) * 10) / 10);
          }
        }
      }
    }
    if (Object.keys(nextCityMap).length > 0) {
      decayedThirst[cityId] = nextCityMap;
    }
  }

  return {
    stashHouses: nextHouses,
    wholesaleListings: capWholesaleListings(survivingListings, 48),
    thirst: decayedThirst,
    saturation: nextSaturation,
    marketControl: nextMarketControl,
    dirtyCashDelta,
    heatDelta,
    loyaltyDelta,
    tradeRpEarned,
    stashUpkeepTotal,
    dripRevenueTotal,
    dripProfitTotal,
    wholesaleRevenueTotal,
    wholesaleCarryFeesTotal,
    wholesaleExpiryLiquidationTotal,
    nextPrng: rng,
    logs,
  };
}