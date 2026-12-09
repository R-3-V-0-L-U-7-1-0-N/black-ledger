import { getIndustrialSynergies } from '../data/assets';
import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { getFrontModeModifiers } from './bankingOverhaul';
import { COMMODITY_MAP, getCommodityCityPriceMult, getCommodityCityVolumeScale } from '../data/commodities';
import {
  BANK_CONSTANTS,
  CARGO_UPGRADES,
  FRONT_UPGRADES,
  LIQUIDATION_REFUND_RATE,
  WEAPON_MAP,
  getDistributionDemandBoost,
  getWeaponMaintainCost,
  getWeaponRestockCost,
} from '../data/upgrades';
import { getCouncilMarketModifiers } from './councilDecrees';
import {
  MONOPOLY_CONFIG,
  getMonopolyPolicySellMultiplier,
  getSourceBottleneckCommodities,
} from './monopoly';
import { getPlayerUnderworldAlignment } from './underworld';
import {
  GameState,
  GlobalMapEvent,
  MapEventKind,
  PagerMessage,
  WeaponId,
  WeaponStock,
} from './types';
import { nextRand } from './prng';

interface EventTemplate {
  kind: MapEventKind;
  cityIds: string[];
  commoditiesByCity?: Record<string, string[]>;
  durationDays: number;
  titleAr: (cityAr: string) => string;
  titleEn: (cityEn: string) => string;
  effectAr: string;
  effectEn: string;
}

const EVENT_TEMPLATES: EventTemplate[] = [
  {
    kind: 'festival_boom',
    cityIds: ['vegas', 'miami', 'london', 'sydney', 'dubai', 'tokyo'],
    commoditiesByCity: {
      vegas: ['ecstasy', 'shrooms'],
      miami: ['cocaine', 'oxycodone'],
      london: ['ketamine', 'xanax'],
      sydney: ['meth', 'ecstasy'],
      dubai: ['captagon', 'hashish'],
      tokyo: ['fentanyl', 'lsd'],
    },
    durationDays: 4,
    titleAr: (c) => `موسم مهرجانات في ${c}`,
    titleEn: (c) => `${c} Festival Surge`,
    effectAr: '+45% سعر وطلب على سلع المدينة المميزة',
    effectEn: '+45% price & demand on signature commodities',
  },
  {
    kind: 'customs_strike',
    cityIds: ['rotterdam', 'antwerp', 'istanbul', 'marseille', 'hongkong', 'sydney'],
    durationDays: 3,
    titleAr: (c) => `إضراب موظفي الجمارك في ${c}`,
    titleEn: (c) => `${c} Customs Strike`,
    effectAr: '-45% خطر التفتيش الجمركي و-30% تكلفة الرشوة',
    effectEn: '-45% customs risk & -30% border bribe cost',
  },
  {
    kind: 'dea_crackdown',
    cityIds: ['miami', 'tijuana', 'juarez', 'medellin', 'tokyo', 'london', 'dubai'],
    durationDays: 3,
    titleAr: (c) => `حملة أمنية مشددة في ${c}`,
    titleEn: (c) => `${c} Joint DEA Sweep`,
    effectAr: '+25% خطر الجمارك و+30% شراسة الشرطة',
    effectEn: '+25% customs risk & +30% police pressure',
  },
  {
    kind: 'port_surplus',
    cityIds: ['medellin', 'chefchaouen', 'mumbai', 'prague', 'tijuana', 'kabul', 'rotterdam'],
    commoditiesByCity: {
      medellin: ['cocaine', 'crack'],
      chefchaouen: ['hashish', 'weed'],
      mumbai: ['xanax', 'oxycodone'],
      prague: ['speed', 'captagon'],
      tijuana: ['meth', 'heroin'],
      kabul: ['heroin', 'morphine'],
      rotterdam: ['ecstasy', 'lsd'],
    },
    durationDays: 3,
    titleAr: (c) => `فائض شحنات ضخم في ${c}`,
    titleEn: (c) => `${c} Supply Glut`,
    effectAr: '-28% سعر شراء و+70% مخزون على سلع المنبع',
    effectEn: '-28% buy price & +70% stock on origin goods',
  },
  {
    kind: 'shadow_amnesty',
    cityIds: ['zurich', 'cayman', 'dubai', 'london'],
    durationDays: 4,
    titleAr: (c) => `نافذة تمويل ظل في ${c}`,
    titleEn: (c) => `${c} Shadow Finance Window`,
    effectAr: '-2% رسوم أوفشور إضافية و+30% سقف غسيل يومي',
    effectEn: '-2% extra Offshore wire fee & +30% safe launder cap',
  },
];

export function normalizeMapEvents(events?: GlobalMapEvent[] | null): GlobalMapEvent[] {
  if (!Array.isArray(events)) return [];
  return events.filter(
    (e) =>
      e &&
      typeof e.id === 'string' &&
      typeof e.cityId === 'string' &&
      Boolean(CITY_MAP[e.cityId]) &&
      typeof e.expiresDay === 'number'
  );
}

function buildEvent(
  tpl: EventTemplate,
  cityId: string,
  day: number,
  seq: number
): GlobalMapEvent {
  const city = CITY_MAP[cityId];
  return {
    id: `me-${day}-${seq}-${cityId}`,
    cityId,
    kind: tpl.kind,
    commodities: tpl.commoditiesByCity?.[cityId],
    titleAr: tpl.titleAr(city.nameAr),
    titleEn: tpl.titleEn(city.nameEn),
    effectAr: tpl.effectAr,
    effectEn: tpl.effectEn,
    expiresDay: day + tpl.durationDays,
  };
}

/**
 * Deterministically seeds 2 lively global events on Day 1 (never targeting bronx
 * so Day-1 starter tests remain untouched).
 */
export function createInitialMapEvents(seed: number): GlobalMapEvent[] {
  let rng = (seed ^ 0x5f3759df) >>> 0;
  const r1 = nextRand(rng);
  rng = r1.nextState;
  const r2 = nextRand(rng);
  rng = r2.nextState;

  const boomTpl = EVENT_TEMPLATES[0];
  const strikeTpl = EVENT_TEMPLATES[1];

  const city1 = boomTpl.cityIds[Math.floor(r1.value * boomTpl.cityIds.length)] || 'miami';
  let city2 = strikeTpl.cityIds[Math.floor(r2.value * strikeTpl.cityIds.length)] || 'rotterdam';
  if (city2 === city1) city2 = 'rotterdam';

  return [
    buildEvent(boomTpl, city1, 1, 1),
    buildEvent(strikeTpl, city2, 1, 2),
  ];
}

export function processGlobalMapEventsTick(
  currentEvents: GlobalMapEvent[] | undefined,
  day: number,
  prngState: number
): {
  nextEvents: GlobalMapEvent[];
  nextPrng: number;
  logs: { type: PagerMessage['type']; ar: string; en: string }[];
} {
  let rng = prngState;
  const surviving = normalizeMapEvents(currentEvents).filter((e) => e.expiresDay > day);
  const logs: { type: PagerMessage['type']; ar: string; en: string }[] = [];

  const rRoll = nextRand(rng);
  rng = rRoll.nextState;

  const shouldSpawn =
    surviving.length < 2 || (surviving.length < 3 && rRoll.value < 0.34);

  if (shouldSpawn) {
    const rTpl = nextRand(rng);
    rng = rTpl.nextState;
    const tpl = EVENT_TEMPLATES[Math.floor(rTpl.value * EVENT_TEMPLATES.length)];
    const busyCities = new Set(surviving.map((e) => e.cityId));
    const candidates = tpl.cityIds.filter((cid) => !busyCities.has(cid) && Boolean(CITY_MAP[cid]));
    if (candidates.length > 0) {
      const rCity = nextRand(rng);
      rng = rCity.nextState;
      const chosenCity = candidates[Math.floor(rCity.value * candidates.length)];
      const ev = buildEvent(tpl, chosenCity, day, surviving.length + 1);
      surviving.push(ev);
      logs.push({
        type: ev.kind === 'dea_crackdown' ? 'warn' : 'info',
        ar: `حدث عالمي (${ev.expiresDay - day} أيام): ${ev.titleAr} — ${ev.effectAr}.`,
        en: `Global Event (${ev.expiresDay - day}d): ${ev.titleEn} — ${ev.effectEn}.`,
      });
    }
  }

  return { nextEvents: surviving, nextPrng: rng, logs };
}

export function getActiveCityEvent(
  events: GlobalMapEvent[] | undefined,
  cityId: string
): GlobalMapEvent | null {
  if (!events || events.length === 0) return null;
  return events.find((e) => e.cityId === cityId) ?? null;
}

export function getCityMarketEventModifiers(
  events: GlobalMapEvent[] | undefined,
  cityId: string,
  commodityId: string
): { priceMult: number; stockMult: number; demandMult: number } {
  const ev = getActiveCityEvent(events, cityId);
  if (!ev) return { priceMult: 1, stockMult: 1, demandMult: 1 };

  const matchesItem = !ev.commodities || ev.commodities.includes(commodityId);
  if (ev.kind === 'festival_boom' && matchesItem) {
    return { priceMult: 1.45, stockMult: 0.85, demandMult: 1.45 };
  }
  if (ev.kind === 'port_surplus' && matchesItem) {
    return { priceMult: 0.72, stockMult: 1.7, demandMult: 0.9 };
  }
  return { priceMult: 1, stockMult: 1, demandMult: 1 };
}

export function getCityCustomsEventModifiers(
  events: GlobalMapEvent[] | undefined,
  cityId: string
): { riskMult: number; bribeMult: number; policeMult: number } {
  const ev = getActiveCityEvent(events, cityId);
  if (!ev) return { riskMult: 1, bribeMult: 1, policeMult: 1 };
  if (ev.kind === 'customs_strike') {
    return { riskMult: 0.55, bribeMult: 0.7, policeMult: 0.9 };
  }
  if (ev.kind === 'dea_crackdown') {
    return { riskMult: 1.25, bribeMult: 1.25, policeMult: 1.3 };
  }
  return { riskMult: 1, bribeMult: 1, policeMult: 1 };
}

/**
 * Effective Offshore wire fee combining Legal Front tier (8% -> 6% -> 4%),
 * city trait (Dubai/Zurich/Cayman -2%), and active Shadow Finance event (-2%), floored at 2%.
 */
export function getEffectiveCityOffshoreFeeRate(state: GameState): number {
  const base =
    state.frontLevel >= 4
      ? 0.04
      : state.frontLevel >= 2
      ? 0.06
      : BANK_CONSTANTS.offshoreDepositFee;
  const cityDelta = CITY_MAP[state.cityId]?.traits?.offshoreFeeDelta ?? 0;
  const ev = getActiveCityEvent(state.mapEvents, state.cityId);
  const eventDelta = ev?.kind === 'shadow_amnesty' ? -0.02 : 0;
  return Math.max(0.02, Number((base + cityDelta + eventDelta).toFixed(3)));
}

/**
 * Effective Offshore repatriation fee: 2% normally, 0% in Cayman Islands.
 */
export function getEffectiveOffshoreRepatriationRate(state: GameState): number {
  const base = BANK_CONSTANTS.offshoreWithdrawFee;
  const cityDelta = CITY_MAP[state.cityId]?.traits?.offshoreWithdrawDelta ?? 0;
  return Math.max(0, Number((base + cityDelta).toFixed(3)));
}

/**
 * Effective daily safe laundering cap factoring Havens (Zurich +40%, Cayman +25%)
 * and Shadow Finance events (+30%).
 */
export function getEffectiveDailyLaunderCap(state: GameState): number {
  const front = FRONT_UPGRADES[state.frontLevel];
  const baseCap = front?.dailyCap ?? 10000;
  const cityMult = CITY_MAP[state.cityId]?.traits?.launderCapMult ?? 1.0;
  const ev = getActiveCityEvent(state.mapEvents, state.cityId);
  const eventMult = ev?.kind === 'shadow_amnesty' ? 1.3 : 1.0;
  const pharmaSynergyMult = 1 + getIndustrialSynergies(state.assets).launderCapBonusPct;
  const diffCapMult = DIFFICULTY_CONFIGS[state.difficulty || 'medium'].launderCapMult;
  const frontModeMult = getFrontModeModifiers(state).launderCapMult;
  return Math.round(baseCap * cityMult * eventMult * pharmaSynergyMult * diffCapMult * frontModeMult);
}

/**
 * Anti-Teleport Realism Rule (v9.1):
 * In international Underworld Arms Bazaars (Marseille / Juarez), portable arms
 * always qualify for the black-market discount & resale premium. Non-portable
 * heavy ordnance (Shotguns, Rifles, .50 BMG, M2, RPG-7) requires Logistics
 * Cargo Lv.4+ (allowsHeavyWeaponTransit) to smuggle crates back to your Armory!
 */
export function doesUnderworldArmsDealApply(
  weaponId: WeaponId,
  cityId: string,
  cargoLevel: number
): boolean {
  const w = WEAPON_MAP[weaponId];
  const city = CITY_MAP[cityId];
  if (!w || !city?.traits) return false;
  const hasArmsTrait = Boolean(
    city.traits.weaponBuyDiscount || city.traits.weaponSellRate
  );
  if (!hasArmsTrait) return false;
  if (w.portable || !city.isInternational) return true;
  return Boolean(CARGO_UPGRADES[cargoLevel]?.allowsHeavyWeaponTransit);
}

export function getEffectiveWeaponBuyCost(
  weaponId: WeaponId,
  cityId: string,
  cargoLevel: number = 0
): number {
  const w = WEAPON_MAP[weaponId];
  if (!w) return 0;
  if (!doesUnderworldArmsDealApply(weaponId, cityId, cargoLevel)) {
    return w.unitCost;
  }
  const disc = CITY_MAP[cityId]?.traits?.weaponBuyDiscount ?? 0;
  return Math.max(100, Math.round(w.unitCost * (1 - disc)));
}

/**
 * Smuggling discounted arms out of an Underworld Arms Bazaar generates realistic Heat
 * (+1.5% for portable arms, +3.0% for heavy ordnance).
 */
export function getUnderworldWeaponBuyHeat(
  weaponId: WeaponId,
  cityId: string,
  cargoLevel: number
): number {
  const w = WEAPON_MAP[weaponId];
  if (!w) return 0;
  const disc = CITY_MAP[cityId]?.traits?.weaponBuyDiscount ?? 0;
  if (disc <= 0 || !doesUnderworldArmsDealApply(weaponId, cityId, cargoLevel)) {
    return 0;
  }
  return w.portable ? 1.5 : 3.0;
}

export function getEffectiveWeaponSellValue(
  weaponId: WeaponId,
  condition: number,
  cityId: string,
  cargoLevel: number = 0
): number {
  const w = WEAPON_MAP[weaponId];
  if (!w) return 0;
  const qualifies = doesUnderworldArmsDealApply(weaponId, cityId, cargoLevel);
  const rate = qualifies
    ? CITY_MAP[cityId]?.traits?.weaponSellRate ?? LIQUIDATION_REFUND_RATE
    : LIQUIDATION_REFUND_RATE;
  const condFactor = Math.max(0.1, Math.min(100, condition) / 100);
  return Math.max(50, Math.round(w.unitCost * rate * condFactor));
}

export function getEffectiveAmmoRestockCost(
  weaponId: WeaponId,
  ammoDepotLevel: number,
  cityId: string,
  cargoLevel: number = 0
): number {
  const base = getWeaponRestockCost(weaponId, ammoDepotLevel);
  // ENG-27: Heavy ammo abroad requires Cargo Lv.4+ (same anti-teleport rule as weapons)
  if (!doesUnderworldArmsDealApply(weaponId, cityId, cargoLevel)) {
    return base;
  }
  const disc = CITY_MAP[cityId]?.traits?.weaponBuyDiscount ?? 0;
  return Math.max(20, Math.round(base * (1 - disc)));
}

export function getEffectiveWeaponMaintainCost(
  weaponId: WeaponId,
  stock: WeaponStock,
  armoryLevel: number,
  cityId: string
): number {
  const base = getWeaponMaintainCost(weaponId, stock, armoryLevel);
  if (base <= 0) return 0;
  const cityDisc = CITY_MAP[cityId]?.traits?.weaponRepairDiscount ?? 0;
  return Math.max(35, Math.round(base * (1 - cityDisc)));
}

/**
 * Honest Demand-Capped & Saturation-Aware Cargo Payout Preview (v9.1):
 * Never misleads players carrying bulk cargo into small-demand cities.
 * Computes both realistic Day-1 unload revenue and multi-day full-lot estimate.
 */
export function estimateCargoPayoutInCity(
  state: GameState,
  targetCityId: string,
  totalTravelFare: number
): {
  hasCargo: boolean;
  totalUnits: number;
  day1SellableUnits: number;
  day1SellablePct: number;
  isDemandCapped: boolean;
  estDaysToClear: number;
  estDay1Revenue: number;
  estDay1NetProfit: number;
  estRevenue: number;
  bookCost: number;
  estNetProfit: number;
} {
  const city = CITY_MAP[targetCityId];
  if (!city) {
    return {
      hasCargo: false,
      totalUnits: 0,
      day1SellableUnits: 0,
      day1SellablePct: 100,
      isDemandCapped: false,
      estDaysToClear: 0,
      estDay1Revenue: 0,
      estDay1NetProfit: 0,
      estRevenue: 0,
      bookCost: 0,
      estNetProfit: 0,
    };
  }

  const heatTax = state.heat >= 80 ? 0.16 : state.heat >= 60 ? 0.1 : 0;
  const uwDelta = getPlayerUnderworldAlignment(state).brokerTaxDelta;
  const brokerTax = Math.max(0, Math.min(0.28, Number((heatTax + uwDelta).toFixed(3))));
  const runnerDemandMult = 1 + getDistributionDemandBoost(state.gang);
  const citySat = state.saturation?.[targetCityId] || {};
  const cityThirst = state.thirst?.[targetCityId] || {};
  // ENG-23: Only include city events that will STILL be active on arrival day
  const arrivalDay =
    targetCityId === state.cityId
      ? state.day
      : state.day + Math.max(1, city.travelDays || 1);
  const arrivalEvents = (state.mapEvents || []).filter(
    (e) => e.expiresDay > arrivalDay
  );

  let totalUnits = 0;
  let day1SellableUnits = 0;
  let estDay1Revenue = 0;
  let day1BookCost = 0;
  let estRevenue = 0;
  let bookCost = 0;
  let maxDaysNeeded = 1;
  let isDemandCapped = false;
  let hasCargo = false;
  const sourceBottlenecks = getSourceBottleneckCommodities(state);

  for (const [cid, inv] of Object.entries(state.inventory || {})) {
    if (!inv || inv.qty <= 0) continue;
    const item = COMMODITY_MAP[cid];
    if (!item) continue;
    hasCargo = true;
    totalUnits += inv.qty;

    const cityMult = getCommodityCityPriceMult(city, cid);
    const sat = citySat[cid] ?? 0;
    const satFactor = Math.max(0.32, 1 - sat);
    const t = Math.max(0, Math.min(100, cityThirst[cid] ?? 0));
    const thirstMult =
      t < 25
        ? 1.0
        : t < 50
        ? 1.0 + ((t - 25) / 25) * 0.35
        : t < 75
        ? 1.35 + ((t - 50) / 25) * 0.5
        : 1.85 + ((t - 75) / 25) * 0.75;
    const evMod = getCityMarketEventModifiers(arrivalEvents, targetCityId, cid);
    const councilMod = getCouncilMarketModifiers(
      state.council,
      targetCityId,
      cid,
      item.category,
      arrivalDay
    );
    const hasBottleneck = Boolean(
      sourceBottlenecks[cid] && (city.type === 'luxury' || city.type === 'hub')
    );
    const bottleneckMult = hasBottleneck ? 1 + MONOPOLY_CONFIG.sourceBottleneckPriceBonus : 1.0;
    const monPolicyMult = getMonopolyPolicySellMultiplier(
      state,
      targetCityId,
      cid,
      t,
      'player'
    ).mult;
    const purity = inv.purity ?? 1;

    const estUnit = Math.max(
      1,
      Math.round(
        item.basePrice *
          cityMult *
          satFactor *
          thirstMult *
          evMod.priceMult *
          councilMod.priceMult *
          bottleneckMult *
          monPolicyMult *
          purity *
          (1 - brokerTax)
      )
    );

    // Mirror market.ts demand formula (Mass-Street vs. Elite/Rare + Demographics + Rank Access)
    const rankNum = Math.max(1, Math.min(10, Math.floor(state.reputation?.rank ?? 1)));
    const accessMult = 1 + (rankNum - 1) * 0.08;
    const demandVolScale = getCommodityCityVolumeScale(cid, city.id, city.type, 'demand');
    const demandAffinity = cityMult >= 1.35 ? 1.45 : cityMult <= 0.72 ? 0.5 : 1.0;
    const satDemandPenalty = sat > 0.15 ? Math.max(0.35, 1 - sat) : 1.0;
    const estDayDemand = Math.max(
      4,
      Math.round(
        city.marketCapacity *
          demandVolScale *
          accessMult *
          demandAffinity *
          evMod.demandMult *
          satDemandPenalty *
          runnerDemandMult
      )
    );

    const day1Qty = Math.min(inv.qty, estDayDemand);
    day1SellableUnits += day1Qty;
    estDay1Revenue += estUnit * day1Qty;
    day1BookCost += Math.round(inv.avgCost * day1Qty);

    const overflowQty = inv.qty - day1Qty;
    if (overflowQty > 0) {
      isDemandCapped = true;
      const daysForItem = Math.ceil(inv.qty / Math.max(1, estDayDemand));
      if (daysForItem > maxDaysNeeded) maxDaysNeeded = daysForItem;
      // Apply realistic saturation haircut (~12%–25%) to overflow units sold on subsequent days
      const overflowHaircut = Math.max(0.75, 1 - Math.min(0.25, (overflowQty / Math.max(8, estDayDemand)) * 0.25));
      estRevenue += estUnit * day1Qty + Math.round(estUnit * overflowHaircut) * overflowQty;
    } else {
      estRevenue += estUnit * inv.qty;
    }

    bookCost += Math.round(inv.avgCost * inv.qty);
  }

  const day1SellablePct =
    totalUnits > 0 ? Math.round((day1SellableUnits / totalUnits) * 100) : 100;

  return {
    hasCargo,
    totalUnits,
    day1SellableUnits,
    day1SellablePct,
    isDemandCapped,
    estDaysToClear: hasCargo ? maxDaysNeeded : 0,
    estDay1Revenue,
    estDay1NetProfit: estDay1Revenue - day1BookCost - totalTravelFare,
    estRevenue,
    bookCost,
    estNetProfit: estRevenue - bookCost - totalTravelFare,
  };
}
