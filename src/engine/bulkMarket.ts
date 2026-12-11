import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP, getCommodityCityPriceMult } from '../data/commodities';
import {
  COMBAT_RANKS,
  ENFORCER_TIERS,
  WEAPON_CATALOG,
  normalizeGangState,
} from '../data/upgrades';
import { getAvailableEnforcers } from './assets';
import { getStashUsedWeight } from './economy';
import { isLayingLow } from './heatOps';
import { recordLedger } from './ledger';
import { LOCAL_FORCE_CONSTANTS, getWeaponConditionMultiplier } from './localForce';
import { applyTradeSaturation, getCargoCapacity, getCargoUsed } from './market';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  isActionCrisisLocked,
  roundTo,
  safeDivide,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import { applyMarketShareGain } from './monopoly';
import { nextRand } from './prng';
import { awardReputation, normalizeReputationState } from './reputation';
import {
  BulkMarketState,
  BulkTender,
  BulkTenderKind,
  Commodity,
  GameState,
  GlobalBulkListing,
  GlobalBulkOrderSide,
  PagerMessage,
  WholesalePriceTier,
} from './types';
import { getPlayerUnderworldAlignment, shiftUnderworldRep } from './underworld';
import { addWantedPoints, getAgencySuppression } from './wanted';
import { getCityMarketEventModifiers } from './worldEvents';

export type NormalizedBulkMarketState = Required<BulkMarketState>;

export const BULK_MARKET_CONFIG = {
  refreshIntervalDays: 5,
  tenderLifetimeDays: 4,
  manualRefreshFee: 8_000,
  manualRefreshCooldownDays: 2,
  maxDailyContracts: 2,
  baseEscortFee: 6_000,
  infamousEscortDiscount: 0.25,
  infamousAmbushDeterrence: 0.15,
  honorApexPayoutBonus: 0.06,
  vipMinHonorScore: 875,
  vipFallbackMinRank: 8,
  standardMinRank: 3,
  vipMinRank: 6,
  maxStoredTenders: 8,
  minActiveTendersBeforeRefresh: 3,
  maxTenderQty: 5_000,
  minTenderQty: 40,
  maxTenderUnitPrice: 1_000_000,
  minTenderUnitPrice: 5,
  minUnitWeight: 0.05,
  escortWeaponBonusScale: 0.65,
  escortMaxMitigation: 0.75,
  minEffectiveRiskPct: 2,
  maxEffectiveRiskPct: 65,
  buySalvageRatioOnAmbush: 0.7,
  sellPayoutRatioOnAmbush: 0.72,
  sellMaxPurityBonus: 1.4,
  buySaturationRatio: 0.6,
  buyHeatBase: 2.2,
  buyHeatLogCoeff: 3.0,
  buyHeatMin: 3,
  buyHeatMax: 14,
  buyHeatAmbushMult: 1.9,
  buyHeatAmbushAdd: 6,
  buyHeatAmbushMax: 26,
  buyAmbushWp: 75,
  buyCleanUpReward: 25,
  buyCleanRpReward: 25,
  sellHeatBase: 2.5,
  sellHeatLogCoeff: 3.2,
  sellHeatMin: 3.5,
  sellHeatMax: 15,
  sellHeatAmbushMult: 1.9,
  sellHeatAmbushAdd: 6,
  sellHeatAmbushMax: 28,
  sellAmbushWp: 95,
  sellCleanUpVip: 75,
  sellCleanUpStd: 45,
  sellCleanRpVip: 65,
  sellCleanRpStd: 35,
  sellHeatValueDivisor: 25_000,
  minItemHeatFactor: 0.7,
  shareGainDivisor: 14,
  shareGainMin: 3,
  shareGainMax: 15,
  pagerLogCap: 60,
} as const;

interface BulkHubSpec {
  cityId: string;
  commodities: string[];
  sponsorAr: string;
  sponsorEn: string;
}

export const BULK_HUB_SPECS: BulkHubSpec[] = [
  {
    cityId: 'local_docks',
    commodities: ['weed', 'hashish', 'spice', 'ecstasy', 'cocaine'],
    sponsorAr: 'نقابة أرصفة الميناء المحلي',
    sponsorEn: 'Local Docks Container Syndicate',
  },
  {
    cityId: 'rotterdam',
    commodities: ['ecstasy', 'lsd', 'speed', 'cocaine', 'hashish'],
    sponsorAr: 'شركة شحن روتردام الأوروبية',
    sponsorEn: 'Rotterdam Euro-Freight Cartel',
  },
  {
    cityId: 'antwerp',
    commodities: ['cocaine', 'crack', 'ketamine', 'captagon'],
    sponsorAr: 'كونسورتيوم ميناء أنتويرب',
    sponsorEn: 'Antwerp Port Consortium',
  },
  {
    cityId: 'medellin',
    commodities: ['cocaine', 'crack', 'weed'],
    sponsorAr: 'كارتل التصدير الكولومبي',
    sponsorEn: 'Medellin Export Cartel',
  },
  {
    cityId: 'miami',
    commodities: ['cocaine', 'oxycodone', 'codeine', 'ecstasy'],
    sponsorAr: 'وسطاء الخليج السريع — ميامي',
    sponsorEn: 'Miami Bay Bulk Brokers',
  },
  {
    cityId: 'tijuana',
    commodities: ['meth', 'heroin', 'fentanyl', 'pcp'],
    sponsorAr: 'عصابات الأنفاق — تيخوانا',
    sponsorEn: 'Tijuana Border Tunnel Collective',
  },
  {
    cityId: 'hongkong',
    commodities: ['fentanyl', 'meth', 'ketamine', 'dmt', 'heroin'],
    sponsorAr: 'ثلاثية شحن هونج كونج',
    sponsorEn: 'Hong Kong Harbor Triad',
  },
  {
    cityId: 'marseille',
    commodities: ['hashish', 'weed', 'spice', 'heroin', 'cocaine'],
    sponsorAr: 'مجمع المتوسط — مرسيليا',
    sponsorEn: 'Marseille Mediterranean Freight',
  },
  {
    cityId: 'mumbai',
    commodities: ['xanax', 'codeine', 'oxycodone', 'ketamine'],
    sponsorAr: 'نقابة الشحن الدوائي — مومباي',
    sponsorEn: 'Mumbai Pharma Freight Ring',
  },
  {
    cityId: 'dubai',
    commodities: ['captagon', 'hashish', 'morphine', 'cocaine'],
    sponsorAr: 'وسطاء جبل علي — دبي',
    sponsorEn: 'Dubai Free-Port Syndicate',
  },
  {
    cityId: 'vegas',
    commodities: ['ecstasy', 'dmt', 'shrooms', 'pcp'],
    sponsorAr: 'اتحاد الترفيه السري — فيغاس',
    sponsorEn: 'Vegas Strip Bulk Collective',
  },
  {
    cityId: 'prague',
    commodities: ['speed', 'captagon', 'meth', 'morphine'],
    sponsorAr: 'خطوط شرق أوروبا — براغ',
    sponsorEn: 'Prague Euro-Corridor Cartel',
  },
];

export function createInitialBulkMarket(): NormalizedBulkMarketState {
  return {
    tenders: [],
    globalListings: [],
    lastRefreshDay: 0,
    completedCount: 0,
    manualRefreshCooldownUntil: 1,
    dailyExecutedDay: 0,
    dailyExecutedCount: 0,
  };
}

export function normalizeBulkMarketState(
  b?: Partial<BulkMarketState> | null
): NormalizedBulkMarketState {
  if (!b || typeof b !== 'object') return createInitialBulkMarket();
  const tenders: BulkTender[] = [];
  if (Array.isArray(b.tenders)) {
    for (const t of b.tenders) {
      if (tenders.length >= BULK_MARKET_CONFIG.maxStoredTenders) break;
      if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !t.id.trim()) continue;
      if (t.kind !== 'buy_container' && t.kind !== 'sell_contract') continue;
      if (typeof t.commodityId !== 'string' || !COMMODITY_MAP[t.commodityId]) continue;
      if (typeof t.cityId !== 'string' || !CITY_MAP[t.cityId]) continue;
      const rawQty = Number(t.qty);
      const rawUnit = Number(t.unitPrice);
      if (!Number.isFinite(rawQty) || rawQty < 1 || !Number.isFinite(rawUnit) || rawUnit < 1) continue;
      const qty = clamp(Math.floor(rawQty), 1, BULK_MARKET_CONFIG.maxTenderQty);
      const unitPrice = clamp(Math.round(rawUnit), 1, BULK_MARKET_CONFIG.maxTenderUnitPrice);
      const recFp = Number(t.recommendedEscortFp);
      const risk = Number(t.baseRiskPct);
      const minR = Number(t.minRank);
      tenders.push({
        id: t.id.slice(0, 80),
        kind: t.kind,
        commodityId: t.commodityId,
        cityId: t.cityId,
        qty,
        unitPrice,
        vipOnly: Boolean(t.vipOnly),
        minRank: Number.isFinite(minR) ? clamp(Math.floor(minR), 1, 10) : BULK_MARKET_CONFIG.standardMinRank,
        recommendedEscortFp: Number.isFinite(recFp) ? clamp(Math.round(recFp), 0, 5_000) : 150,
        baseRiskPct: Number.isFinite(risk) ? clamp(Math.round(risk), 2, 60) : 18,
        expiresDay: Math.max(1, safeNonNegInt(t.expiresDay, 1)),
        sponsorNameAr: typeof t.sponsorNameAr === 'string' && t.sponsorNameAr.trim() ? t.sponsorNameAr.slice(0, 120) : 'كارتل شحن',
        sponsorNameEn: typeof t.sponsorNameEn === 'string' && t.sponsorNameEn.trim() ? t.sponsorNameEn.slice(0, 120) : 'Cartel Freight',
      });
    }
  }
  const globalListings: GlobalBulkListing[] = [];
  if (Array.isArray(b.globalListings)) {
    for (const g of b.globalListings) {
      if (globalListings.length >= 24) break;
      if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !g.id.trim()) continue;
      if (typeof g.commodityId !== 'string' || !COMMODITY_MAP[g.commodityId]) continue;
      if (typeof g.originCityId !== 'string' || !CITY_MAP[g.originCityId]) continue;
      const gQty = Number(g.qty);
      const gPrice = Number(g.unitPrice);
      if (!Number.isFinite(gQty) || gQty < 1 || !Number.isFinite(gPrice) || gPrice < 1) continue;
      const tier: WholesalePriceTier =
        g.priceTier === 'undercut' || g.priceTier === 'premium' ? g.priceTier : 'market';
      const side: GlobalBulkOrderSide = g.side === 'buy' ? 'buy' : 'sell';
      const cleanQty = clamp(Math.floor(gQty), 1, BULK_MARKET_CONFIG.maxTenderQty);
      const cleanUnitPrice = clamp(Math.round(gPrice), 1, BULK_MARKET_CONFIG.maxTenderUnitPrice);
      globalListings.push({
        id: g.id.slice(0, 80),
        originCityId: g.originCityId,
        commodityId: g.commodityId,
        sellerId: typeof g.sellerId === 'string' && g.sellerId.trim() ? g.sellerId.slice(0, 64) : 'player',
        sellerNameAr: typeof g.sellerNameAr === 'string' && g.sellerNameAr.trim() ? g.sellerNameAr.slice(0, 80) : 'أنت (كارتيل)',
        sellerNameEn: typeof g.sellerNameEn === 'string' && g.sellerNameEn.trim() ? g.sellerNameEn.slice(0, 80) : 'You (Cartel)',
        isHuman: Boolean(g.isHuman),
        side,
        qty: cleanQty,
        unitPrice: cleanUnitPrice,
        origAvgCost: Number.isFinite(Number(g.origAvgCost)) ? Math.max(0, Math.round(Number(g.origAvgCost))) : undefined,
        ...(side === 'buy'
          ? { escrowCash: safeNonNegInt(g.escrowCash, cleanQty * cleanUnitPrice) }
          : {}),
        ...(g.customPrice ? { customPrice: true } : {}),
        priceTier: tier,
        purity: clamp(safeNonNeg(g.purity, 1) || 1, 0.5, 1.6),
        useEscort: Boolean(g.useEscort),
        escortFeePaid: safeNonNegInt(g.escortFeePaid),
        lockedRiskPct: clamp(Math.round(safeNonNeg(g.lockedRiskPct, 18)), 2, 65),
        createdDay: Math.max(1, safeNonNegInt(g.createdDay, 1)),
        expiresDay: Math.max(1, safeNonNegInt(g.expiresDay, 1)),
      });
    }
  }
  return {
    tenders,
    globalListings,
    lastRefreshDay: safeNonNegInt(b.lastRefreshDay),
    completedCount: safeNonNegInt(b.completedCount),
    manualRefreshCooldownUntil: Math.max(1, safeNonNegInt(b.manualRefreshCooldownUntil, 1)),
    dailyExecutedDay: safeNonNegInt(b.dailyExecutedDay),
    dailyExecutedCount: safeNonNegInt(b.dailyExecutedCount),
  };
}

/**
 * Estimates free (non-garrisoned) syndicate combat firepower available to escort a Bulk Convoy.
 * Reuses `getWeaponConditionMultiplier` from `localForce.ts` (zero duplicated condition curves!).
 */
export function estimateConvoyEscortFp(state: GameState): number {
  const norm = normalizeGangState(state.gang);
  const totalEnf = norm.enforcers;
  if (totalEnf <= 0) return 0;
  const freeEnf = safeNonNegInt(getAvailableEnforcers(state));
  if (freeEnf <= 0) return 0;

  const freeRatio = Math.min(1, safeDivide(freeEnf, totalEnf, 0));
  const tierIdx = clamp(safeNonNegInt(norm.enforcerTier, 1) - 1, 0, ENFORCER_TIERS.length - 1);
  const tierMult = ENFORCER_TIERS[tierIdx].multiplier;

  let baseFp = 0;
  for (const r of COMBAT_RANKS) {
    baseFp += safeNonNegInt(norm.combatUnits[r.id]) * r.baseFirepower;
  }

  let weaponFp = 0;
  let slotsLeft = totalEnf;
  const weaponsDesc = [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower);
  for (const w of weaponsDesc) {
    if (slotsLeft <= 0) break;
    const stock = norm.arsenal[w.id];
    const cond = stock?.condition ?? 100;
    if (!stock || stock.qty <= 0 || cond <= LOCAL_FORCE_CONSTANTS.jammedConditionMax) continue;
    const ammoSupported = Math.floor(safeNonNeg(stock.ammo) / Math.max(1, w.ammoPerFight));
    const readyCount = Math.min(safeNonNegInt(stock.qty), ammoSupported, slotsLeft);
    if (readyCount <= 0) continue;
    weaponFp +=
      readyCount *
      w.firepower *
      getWeaponConditionMultiplier(cond) *
      BULK_MARKET_CONFIG.escortWeaponBonusScale;
    slotsLeft -= readyCount;
  }
  return Math.round((baseFp + weaponFp) * freeRatio * tierMult);
}

/** Counts total available units of a commodity across Pocket + Local Stash + Local Production Assets. */
export function getLocalBulkAvailableQty(
  state: GameState,
  commodityId: string,
  opts?: { allowSameDayStreetStock?: boolean }
): number {
  const pocket = safeNonNegInt(state.inventory?.[commodityId]?.qty);
  const stash = safeNonNegInt(state.stashHouses?.[state.cityId]?.items?.[commodityId]?.qty);
  const boughtToday = opts?.allowSameDayStreetStock
    ? 0
    : safeNonNegInt(state.streetBoughtToday?.[commodityId]);
  const eligibleStreetStock = Math.max(0, pocket + stash - boughtToday);
  const assetsQty = (state.assets || [])
    .filter(
      (a) =>
        a.cityId === state.cityId &&
        a.commodityId === commodityId &&
        safeNonNeg(a.sealedDaysLeft) <= 0
    )
    .reduce((sum, a) => sum + safeNonNegInt(a.storedQty), 0);
  return eligibleStreetStock + assetsQty;
}

function getSafeLiquidTotal(state: GameState): number {
  return (
    safeNonNeg(state.dirtyCash) +
    safeNonNeg(state.cleanCash) +
    safeNonNeg(state.bank?.checking)
  );
}

function deductLiquidFunds(state: GameState, amount: number): GameState {
  let rem = safeNonNeg(amount);
  let dirtyCash = safeNonNeg(state.dirtyCash);
  let cleanCash = safeNonNeg(state.cleanCash);
  let checking = safeNonNeg(state.bank?.checking);
  const d = Math.min(dirtyCash, rem);
  dirtyCash -= d;
  rem -= d;
  const c = Math.min(cleanCash, rem);
  cleanCash -= c;
  rem -= c;
  if (rem > 0) checking = Math.max(0, checking - rem);
  return { ...state, dirtyCash, cleanCash, bank: { ...state.bank, checking } };
}

function pushBulkLog(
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
      { id: `bulk-${state.day}-${nextSeq}`, day: state.day, type, textAr, textEn },
      ...state.pagerLog,
    ].slice(0, BULK_MARKET_CONFIG.pagerLogCap),
  };
}

export function refreshBulkTenders(state: GameState, force: boolean = false): GameState {
  const cur = normalizeBulkMarketState(state.bulkMarket);
  const active = cur.tenders.filter((t) => t.expiresDay >= state.day);
  const dueForRefresh =
    force ||
    active.length === 0 ||
    active.length < BULK_MARKET_CONFIG.minActiveTendersBeforeRefresh ||
    state.day - cur.lastRefreshDay >= BULK_MARKET_CONFIG.refreshIntervalDays;

  if (!dueForRefresh) {
    return active.length === cur.tenders.length
      ? state
      : { ...state, bulkMarket: { ...cur, tenders: active } };
  }

  // BL-15: Never prematurely discard still-valid fixed tenders on automatic ticks — only top up empty slots!
  const preservedTenders = force ? [] : active;

  let rng = state.prngState;
  const generated: BulkTender[] = [];
  const cityHubMatch = BULK_HUB_SPECS.find((h) => h.cityId === state.cityId);

  const slots: { hub: BulkHubSpec; kind: BulkTenderKind; vipOnly: boolean }[] = [
    {
      hub: cityHubMatch || {
        cityId: state.cityId,
        commodities: ['weed', 'cocaine', 'meth', 'heroin'],
        sponsorAr: `اتحاد حاويات ${CITY_MAP[state.cityId]?.nameAr || state.cityId}`,
        sponsorEn: `${CITY_MAP[state.cityId]?.nameEn || state.cityId} Bulk Cartel`,
      },
      kind: 'sell_contract',
      vipOnly: false,
    },
    {
      hub: cityHubMatch || {
        cityId: state.cityId,
        commodities: ['hashish', 'cocaine', 'oxycodone', 'ecstasy'],
        sponsorAr: `مورّدو الشحن — ${CITY_MAP[state.cityId]?.nameAr || state.cityId}`,
        sponsorEn: `${CITY_MAP[state.cityId]?.nameEn || state.cityId} Bulk Suppliers`,
      },
      kind: 'buy_container',
      vipOnly: false,
    },
    {
      hub: BULK_HUB_SPECS[state.day % BULK_HUB_SPECS.length],
      kind: 'sell_contract',
      vipOnly: true,
    },
    {
      hub: BULK_HUB_SPECS[(state.day + 3) % BULK_HUB_SPECS.length],
      kind: 'buy_container',
      vipOnly: false,
    },
  ];

  for (let i = 0; i < slots.length; i++) {
    const sl = slots[i];
    // Preserve exact deterministic PRNG draw order: r1 -> r2 -> r3
    const r1 = nextRand(rng);
    rng = r1.nextState;
    const r2 = nextRand(rng);
    rng = r2.nextState;
    const r3 = nextRand(rng);
    rng = r3.nextState;

    const usedOppositeComms = new Set(
      generated
        .filter((g) => g.cityId === sl.hub.cityId && g.kind !== sl.kind)
        .map((g) => g.commodityId)
    );
    const eligiblePool = sl.hub.commodities.filter((c) => !usedOppositeComms.has(c));
    const pickPool = eligiblePool.length > 0 ? eligiblePool : sl.hub.commodities;
    const commId = pickPool[Math.floor(r1.value * pickPool.length)] || 'cocaine';
    const item = COMMODITY_MAP[commId];
    if (!item) continue;

    const baseQty = item.basePrice >= 1200 ? 60 : item.basePrice >= 400 ? 110 : 200;
    const qty = Math.round((baseQty * (0.85 + r2.value * 0.75)) / 10) * 10;

    const hubCity = CITY_MAP[sl.hub.cityId];
    const localMult = hubCity ? getCommodityCityPriceMult(hubCity, commId) : 1.0;
    const localRef = item.basePrice * localMult;
    const cityThirst = safeNonNeg(state.thirst?.[sl.hub.cityId]?.[commId]);
    const citySat = safeNonNeg(state.saturation?.[sl.hub.cityId]?.[commId]);
    const evMod = getCityMarketEventModifiers(state.mapEvents, sl.hub.cityId, commId);

    let liveMarketMult = 1.0;
    if (sl.kind === 'sell_contract') {
      if (cityThirst >= 45 || evMod.priceMult > 1.1) {
        liveMarketMult *= Math.min(
          1.18,
          1 + (cityThirst >= 45 ? 0.12 : 0) + (evMod.priceMult > 1.1 ? 0.08 : 0)
        );
      }
      if (citySat >= 0.35) liveMarketMult *= 0.85;
    } else {
      if (evMod.priceMult < 0.85) liveMarketMult *= 0.88;
      else if (cityThirst >= 55) liveMarketMult *= 1.1;
    }

    const unitPrice =
      sl.kind === 'buy_container'
        ? Math.max(
            BULK_MARKET_CONFIG.minTenderUnitPrice,
            Math.round(localRef * liveMarketMult * (0.82 + r3.value * 0.08))
          )
        : Math.max(
            BULK_MARKET_CONFIG.minTenderUnitPrice,
            Math.round(
              localRef * liveMarketMult * (sl.vipOnly ? 1.24 + r3.value * 0.1 : 1.1 + r3.value * 0.1)
            )
          );

    const recommendedEscortFp = sl.vipOnly
      ? Math.round(280 + r2.value * 240)
      : Math.round(120 + r2.value * 180);
    const baseRiskPct = sl.vipOnly
      ? Math.round(18 + r3.value * 12)
      : Math.round(14 + r3.value * 18);

    generated.push({
      id: `bulk_${state.day}_${i}_${sl.hub.cityId}_${commId}`,
      kind: sl.kind,
      commodityId: commId,
      cityId: sl.hub.cityId,
      qty: Math.max(BULK_MARKET_CONFIG.minTenderQty, qty),
      unitPrice,
      vipOnly: sl.vipOnly,
      minRank: sl.vipOnly ? BULK_MARKET_CONFIG.vipMinRank : BULK_MARKET_CONFIG.standardMinRank,
      recommendedEscortFp,
      baseRiskPct,
      expiresDay: state.day + BULK_MARKET_CONFIG.tenderLifetimeDays,
      sponsorNameAr: sl.hub.sponsorAr,
      sponsorNameEn: sl.hub.sponsorEn,
    });
  }

  const finalTenders =
    preservedTenders.length > 0
      ? [
          ...preservedTenders,
          ...generated
            .filter((g) => !preservedTenders.some((p) => p.cityId === g.cityId && p.commodityId === g.commodityId && p.kind === g.kind))
            .slice(0, Math.max(0, 4 - preservedTenders.length)),
        ]
      : generated;

  return {
    ...state,
    prngState: rng,
    bulkMarket: {
      ...cur,
      tenders: finalTenders,
      lastRefreshDay: preservedTenders.length > 0 ? cur.lastRefreshDay : state.day,
    },
  };
}

export function manualRefreshBulkTenders(state: GameState): GameState {
  if (isActionCrisisLocked(state) || isLayingLow(state)) {
    return state;
  }
  const bm = normalizeBulkMarketState(state.bulkMarket);
  const activeCount = bm.tenders.filter((t) => t.expiresDay >= state.day).length;
  if (activeCount > 0 && state.day < bm.manualRefreshCooldownUntil) {
    return state;
  }
  const fee = activeCount === 0 ? 0 : BULK_MARKET_CONFIG.manualRefreshFee;
  if (fee > 0 && getSafeLiquidTotal(state) < fee) {
    return state;
  }

  let next = fee > 0 ? deductLiquidFunds(state, fee) : state;
  next = refreshBulkTenders(next, true);
  const refreshedBm = normalizeBulkMarketState(next.bulkMarket);
  next = {
    ...next,
    bulkMarket: {
      ...refreshedBm,
      manualRefreshCooldownUntil: state.day + BULK_MARKET_CONFIG.manualRefreshCooldownDays,
    },
  };
  if (fee > 0) {
    next = recordLedger(
      next,
      {
        category: 'trade',
        kind: 'bulk_manual_refresh',
        cityId: state.cityId,
        cashDelta: -fee,
        titleAr: `تحديث عقود الكارتيل (-$${formatUsd(fee)})`,
        titleEn: `Refreshed Cartel Bulk Board (-$${formatUsd(fee)})`,
        detailAr: 'عمولة سماسرة الحاويات (انتظار يومين)',
        detailEn: 'Container broker retainer fee (2d cooldown)',
        severity: 'neutral',
      },
      { totalFinesAndBribes: fee }
    );
  }
  return next;
}

export interface BulkTenderPreview {
  canExecute: boolean;
  lockReasonAr: string;
  lockReasonEn: string;
  totalValue: number;
  escortFee: number;
  escortFp: number;
  effectiveRiskPct: number;
  localAvailableQty: number;
  freeStorageWeight: number;
  requiredWeight: number;
}

export function getBulkTenderPreview(
  state: GameState,
  tender: BulkTender,
  useEscort: boolean
): BulkTenderPreview {
  const item = COMMODITY_MAP[tender.commodityId];
  const rep = normalizeReputationState(state.reputation);
  const uw = getPlayerUnderworldAlignment(state);
  const escortFp = estimateConvoyEscortFp(state);
  const isBlocked = isActionCrisisLocked(state) || isLayingLow(state);

  const diff = getDifficultyConfig(state.difficulty);
  const escortFee = useEscort
    ? Math.round(
        BULK_MARKET_CONFIG.baseEscortFee *
          diff.bribeCostMult *
          (uw.isApexInfamy ? 1 - BULK_MARKET_CONFIG.infamousEscortDiscount : 1)
      )
    : 0;

  const bonusMult =
    tender.kind === 'sell_contract' && uw.isApexHonor
      ? 1 + BULK_MARKET_CONFIG.honorApexPayoutBonus
      : 1;
  const totalValue = Math.round(safeNonNeg(tender.qty) * safeNonNeg(tender.unitPrice) * bonusMult);

  const escortCoverage =
    useEscort && tender.recommendedEscortFp > 0
      ? Math.min(1, safeDivide(escortFp, tender.recommendedEscortFp, 0))
      : 0;
  const escortMitigation = escortCoverage * BULK_MARKET_CONFIG.escortMaxMitigation;
  const infamousMitigation =
    uw.isApexInfamy ? BULK_MARKET_CONFIG.infamousAmbushDeterrence : 0;
  const deaMoleSupp = getAgencySuppression(state, 'customs_dea');

  const rawRisk =
    safeNonNeg(tender.baseRiskPct) *
    diff.warAggressionMult *
    (1 - escortMitigation) *
    (1 - infamousMitigation) *
    (1 - deaMoleSupp);
  const effectiveRiskPct = clamp(
    Math.round(rawRisk),
    BULK_MARKET_CONFIG.minEffectiveRiskPct,
    BULK_MARKET_CONFIG.maxEffectiveRiskPct
  );

  const localAvailableQty = getLocalBulkAvailableQty(state, tender.commodityId);
  const localStash = state.stashHouses?.[state.cityId];
  const unitWeight = Math.max(BULK_MARKET_CONFIG.minUnitWeight, item?.weight ?? 1);
  const stashFreeW = localStash
    ? Math.max(0, safeNonNeg(localStash.capacity) - getStashUsedWeight(localStash))
    : 0;
  const pocketFreeW = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));
  const maxUnitFit = Math.floor(stashFreeW / unitWeight) + Math.floor(pocketFreeW / unitWeight);
  const freeStorageWeight = roundTo(maxUnitFit * unitWeight, 1);
  const requiredWeight = roundTo(safeNonNeg(tender.qty) * unitWeight, 1);

  const totalLiquid = getSafeLiquidTotal(state);
  const bm = normalizeBulkMarketState(state.bulkMarket);
  const todayDone = bm.dailyExecutedDay === state.day ? bm.dailyExecutedCount : 0;
  const vipEligible =
    uw.vipContractsUnlocked || rep.rank >= BULK_MARKET_CONFIG.vipFallbackMinRank;

  let lockReasonAr = '';
  let lockReasonEn = '';

  if (isBlocked) {
    lockReasonAr = 'غير متاح أثناء الأزمات أو الاختفاء.';
    lockReasonEn = 'Unavailable during crises or Go Dark.';
  } else if (tender.expiresDay < state.day) {
    lockReasonAr = 'انتهت صلاحية هذا العقد — حدّث لوحة الحاويات.';
    lockReasonEn = 'This tender has expired — refresh the Bulk Board.';
  } else if (todayDone >= BULK_MARKET_CONFIG.maxDailyContracts) {
    lockReasonAr = `بلغت الحد اليومي لعقود الحاويات (${BULK_MARKET_CONFIG.maxDailyContracts}/يوم).`;
    lockReasonEn = `Daily container contract quota reached (${BULK_MARKET_CONFIG.maxDailyContracts}/day).`;
  } else if (state.cityId !== tender.cityId) {
    const c = CITY_MAP[tender.cityId];
    lockReasonAr = `سافر إلى ${c?.nameAr || tender.cityId} لتنفيذ العقد.`;
    lockReasonEn = `Travel to ${c?.nameEn || tender.cityId} to execute.`;
  } else if (tender.vipOnly && state.day < safeNonNeg(state.warfare?.sanctionedUntilDay)) {
    lockReasonAr = `محظور من عقود VIP بسبب عقوبة المجلس حتى اليوم ${state.warfare?.sanctionedUntilDay}.`;
    lockReasonEn = `Blocked from VIP contracts under Commission Sanction until Day ${state.warfare?.sanctionedUntilDay}.`;
  } else if (tender.vipOnly && !vipEligible) {
    lockReasonAr = 'حصري لرتبة الراعي الكبير (+875) فما فوق أو Rank 8+.';
    lockReasonEn = 'Exclusive to The Patron (+875 UP) or Rank 8+.';
  } else if (!tender.vipOnly && rep.rank < tender.minRank) {
    lockReasonAr = `يتطلب رتبة Rank ${tender.minRank}+.`;
    lockReasonEn = `Requires Syndicate Rank ${tender.minRank}+.`;
  } else if (useEscort && escortFp <= 0) {
    lockReasonAr = 'لا يوجد مقاتلون أحرار متاحون لتأمين القافلة.';
    lockReasonEn = 'No free combat enforcers available for Convoy Escort.';
  } else if (tender.kind === 'buy_container') {
    if (totalLiquid < totalValue + escortFee) {
      lockReasonAr = `رصيد غير كافٍ ($${formatUsd(totalValue + escortFee)}).`;
      lockReasonEn = `Insufficient funds ($${formatUsd(totalValue + escortFee)}).`;
    } else if (maxUnitFit < tender.qty) {
      lockReasonAr = `المساحة غير كافية (${freeStorageWeight}/${requiredWeight}w — افتح مخزنًا محليًا).`;
      lockReasonEn = `Insufficient space (${freeStorageWeight}/${requiredWeight}w — open a local Stash).`;
    }
  } else {
    if (localAvailableQty < tender.qty) {
      const boughtToday = safeNonNegInt(state.streetBoughtToday?.[tender.commodityId]);
      const rawTotal = getLocalBulkAvailableQty(state, tender.commodityId, { allowSameDayStreetStock: true });
      if (boughtToday > 0 && rawTotal >= tender.qty) {
        lockReasonAr = `تملك ${rawTotal} وحدة لكن ${boughtToday} منها مشتراة اليوم (تُفتح للعقود الفورية غدًا أو اطرحها كعرض بيع مفتوح).`;
        lockReasonEn = `You hold ${rawTotal}u, but ${boughtToday}u bought today unlock for Fixed Contracts tomorrow (or post an Open Sell Order now).`;
      } else {
        lockReasonAr = `الكمية المحلية غير كافية (${localAvailableQty}/${tender.qty} بين المصانع والمخزن والشنطة).`;
        lockReasonEn = `Insufficient local stock (${localAvailableQty}/${tender.qty} across Assets/Stash/Cargo).`;
      }
    } else if (escortFee > 0 && totalLiquid < escortFee) {
      lockReasonAr = `تحتاج $${formatUsd(escortFee)} لتمويل القافلة.`;
      lockReasonEn = `Need $${formatUsd(escortFee)} to fund Convoy Escort.`;
    }
  }

  return {
    canExecute: lockReasonEn === '',
    lockReasonAr,
    lockReasonEn,
    totalValue,
    escortFee,
    escortFp,
    effectiveRiskPct,
    localAvailableQty,
    freeStorageWeight,
    requiredWeight,
  };
}

/** Pure helper: routes imported container goods into Local Stash first, overflow into Pocket Cargo. */
function placeContainerCargo(
  state: GameState,
  commodityId: string,
  unitPrice: number,
  unitWeightRaw: number,
  deliveredQty: number,
  targetCityId: string = state.cityId,
  deliveredPurity: number = 1
): {
  nextStashHouses: GameState['stashHouses'];
  nextInv: GameState['inventory'];
  placedQty: number;
} {
  const unitWeight = Math.max(BULK_MARKET_CONFIG.minUnitWeight, unitWeightRaw);
  const safePur = clamp(safeNonNeg(deliveredPurity, 1) || 1, 0.5, 1.6);
  let toPlace = safeNonNegInt(deliveredQty);
  let placedQty = 0;
  const nextStashHouses = { ...(state.stashHouses || {}) };

  const depositToCityStash = (cid: string) => {
    const sh = nextStashHouses[cid];
    if (!sh || toPlace <= 0) return;
    const freeW = Math.max(0, safeNonNeg(sh.capacity) - getStashUsedWeight(sh));
    const fitStash = Math.min(toPlace, Math.floor(freeW / unitWeight));
    if (fitStash <= 0) return;
    const prevSt = sh.items[commodityId] || {
      qty: 0,
      avgCost: unitPrice,
      purity: safePur,
      dripEnabled: false,
    };
    const prevQty = safeNonNegInt(prevSt.qty);
    const newQty = prevQty + fitStash;
    const newAvg = Math.round((prevQty * safeNonNeg(prevSt.avgCost) + fitStash * unitPrice) / newQty);
    const newPur = Number(
      ((prevQty * (safeNonNeg(prevSt.purity, 1) || 1) + fitStash * safePur) / newQty).toFixed(3)
    );
    nextStashHouses[cid] = {
      ...sh,
      items: {
        ...sh.items,
        [commodityId]: { ...prevSt, qty: newQty, avgCost: newAvg, purity: newPur },
      },
    };
    toPlace -= fitStash;
    placedQty += fitStash;
  };

  depositToCityStash(targetCityId);
  if (toPlace > 0 && state.cityId !== targetCityId) {
    depositToCityStash(state.cityId);
  }

  const nextInv = { ...state.inventory };
  if (toPlace > 0) {
    const pocketFreeW = Math.max(0, getCargoCapacity(state) - getCargoUsed(nextInv));
    const safePocketUnits = Math.min(toPlace, Math.floor(pocketFreeW / unitWeight));
    if (safePocketUnits > 0) {
      const prevInv = nextInv[commodityId] || { qty: 0, avgCost: unitPrice, purity: safePur };
      const prevQty = safeNonNegInt(prevInv.qty);
      const newQty = prevQty + safePocketUnits;
      const newAvg = Math.round(
        (prevQty * safeNonNeg(prevInv.avgCost) + safePocketUnits * unitPrice) / newQty
      );
      const newPur = Number(
        ((prevQty * (safeNonNeg(prevInv.purity, 1) || 1) + safePocketUnits * safePur) / newQty).toFixed(3)
      );
      nextInv[commodityId] = { qty: newQty, avgCost: newAvg, purity: newPur };
      toPlace -= safePocketUnits;
      placedQty += safePocketUnits;
    }
  }

  return { nextStashHouses, nextInv, placedQty };
}

/** Pure helper: pulls export contract units seamlessly across Local Assets -> Local Stash -> Pocket Cargo. */
function pullExportContractStock(
  state: GameState,
  commodityId: string,
  basePrice: number,
  qty: number
): {
  nextAssets: GameState['assets'];
  nextStashHouses: GameState['stashHouses'];
  nextInv: GameState['inventory'];
  pulledQty: number;
  weightedPuritySum: number;
  weightedCostSum: number;
} {
  let needed = safeNonNegInt(qty);
  let pulledQty = 0;
  let weightedPuritySum = 0;
  let weightedCostSum = 0;

  const nextAssets = (state.assets || []).map((a) => {
    const stored = safeNonNegInt(a.storedQty);
    if (
      needed <= 0 ||
      a.cityId !== state.cityId ||
      a.commodityId !== commodityId ||
      safeNonNeg(a.sealedDaysLeft) > 0 ||
      stored <= 0
    ) {
      return a;
    }
    const take = Math.min(needed, stored);
    needed -= take;
    pulledQty += take;
    weightedPuritySum += take * (safeNonNeg(a.storedPurity, 1) || 1);
    weightedCostSum += take * (safeNonNeg(a.storedAvgCost) || basePrice);
    return { ...a, storedQty: stored - take };
  });

  const nextStashHouses = { ...(state.stashHouses || {}) };
  const localStash = nextStashHouses[state.cityId];
  const stItem = localStash?.items?.[commodityId];
  const stQty = safeNonNegInt(stItem?.qty);
  if (needed > 0 && localStash && stItem && stQty > 0) {
    const take = Math.min(needed, stQty);
    needed -= take;
    pulledQty += take;
    weightedPuritySum += take * (safeNonNeg(stItem.purity, 1) || 1);
    weightedCostSum += take * (safeNonNeg(stItem.avgCost) || basePrice);
    const nextItems = { ...localStash.items };
    if (stQty - take <= 0) delete nextItems[commodityId];
    else nextItems[commodityId] = { ...stItem, qty: stQty - take };
    nextStashHouses[state.cityId] = { ...localStash, items: nextItems };
  }

  const nextInv = { ...state.inventory };
  const invItem = nextInv[commodityId];
  const invQty = safeNonNegInt(invItem?.qty);
  if (needed > 0 && invItem && invQty > 0) {
    const take = Math.min(needed, invQty);
    needed -= take;
    pulledQty += take;
    weightedPuritySum += take * (safeNonNeg(invItem.purity, 1) || 1);
    weightedCostSum += take * (safeNonNeg(invItem.avgCost) || basePrice);
    if (invQty - take <= 0) delete nextInv[commodityId];
    else nextInv[commodityId] = { ...invItem, qty: invQty - take };
  }

  return { nextAssets, nextStashHouses, nextInv, pulledQty, weightedPuritySum, weightedCostSum };
}

function executeBulkBuyContainer(
  origState: GameState,
  baseNext: GameState,
  tender: BulkTender,
  preview: BulkTenderPreview,
  item: Commodity,
  intercepted: boolean,
  useEscort: boolean,
  actorId: string
): GameState {
  const cfg = BULK_MARKET_CONFIG;
  const totalOutlay = preview.totalValue + preview.escortFee;
  let next = deductLiquidFunds(baseNext, totalOutlay);
  const deliveredQty = intercepted
    ? Math.max(1, Math.round(tender.qty * cfg.buySalvageRatioOnAmbush))
    : tender.qty;
  const lostQty = Math.max(0, tender.qty - deliveredQty);

  const { nextStashHouses, nextInv } = placeContainerCargo(
    next,
    tender.commodityId,
    tender.unitPrice,
    item.weight,
    deliveredQty
  );

  const bulkDiff = getDifficultyConfig(origState.difficulty);
  const cleanBuyHeat = clamp(
    roundTo(
      (cfg.buyHeatBase + Math.log10(1 + totalOutlay / cfg.sellHeatValueDivisor) * cfg.buyHeatLogCoeff) *
        Math.max(cfg.minItemHeatFactor, item.heatFactor) *
        bulkDiff.heatGainMult,
      1
    ),
    cfg.buyHeatMin,
    cfg.buyHeatMax
  );
  const heatGain = intercepted
    ? Math.min(cfg.buyHeatAmbushMax, roundTo(cleanBuyHeat * cfg.buyHeatAmbushMult + cfg.buyHeatAmbushAdd, 1))
    : cleanBuyHeat;

  const nextBuyPrices = next.prices[tender.commodityId]
    ? { ...next.prices, [tender.commodityId]: { ...next.prices[tender.commodityId], demand: 0 } }
    : next.prices;
  const nextBuySat = applyTradeSaturation(
    next.saturation,
    origState.cityId,
    tender.commodityId,
    Math.round(deliveredQty * cfg.buySaturationRatio)
  );
  next = {
    ...next,
    stashHouses: nextStashHouses,
    inventory: nextInv,
    prices: nextBuyPrices,
    saturation: nextBuySat,
    heat: clamp(roundTo(safeNonNeg(next.heat) + heatGain, 1), 0, 100),
  };

  const prevWpBuy = safeNonNeg(next.wanted?.points);
  if (intercepted) {
    next = addWantedPoints(next, Math.round(cfg.buyAmbushWp * bulkDiff.wantedGainMult), {
      frontCoverApplies: true,
      godfatherApplies: true,
      actorId,
      agency: 'customs_dea',
    });
  } else {
    next = shiftUnderworldRep(
      next,
      cfg.buyCleanUpReward,
      `استلام حاوية كارتيل نظيفة (${deliveredQty} ${item.nameAr})`,
      `Clean Cartel container import (${deliveredQty}x ${item.nameEn})`
    );
    next = awardReputation(
      next,
      cfg.buyCleanRpReward,
      `صفقة حاوية كارتيل (${deliveredQty} ${item.nameAr})`,
      `Cartel Container Import (${deliveredQty}x ${item.nameEn})`,
      { actorId }
    );
  }
  const wpAddedBuy = Math.max(0, safeNonNeg(next.wanted?.points) - prevWpBuy);

  next = pushBulkLog(
    next,
    intercepted ? 'warn' : 'success',
    intercepted
      ? `كمين على القافلة! تم إنقاذ ${deliveredQty} ${item.nameAr} وفقدان ${lostQty} (+${heatGain}% Heat${wpAddedBuy > 0 ? ` / +${wpAddedBuy} WP` : ''}).`
      : `نجحت شحنة الحاوية! استلمت ${deliveredQty} ${item.nameAr} بسعر $${formatUsd(tender.unitPrice)}/وحدة.`,
    intercepted
      ? `Convoy Ambush! Salvaged ${deliveredQty}x ${item.nameEn}, lost ${lostQty} (+${heatGain}% Heat${wpAddedBuy > 0 ? ` / +${wpAddedBuy} WP` : ''}).`
      : `Container Delivered! Received ${deliveredQty}x ${item.nameEn} @ $${formatUsd(tender.unitPrice)}/u.`
  );
  return recordLedger(
    next,
    {
      category: 'trade',
      kind: 'bulk_container_buy',
      cityId: origState.cityId,
      itemId: tender.commodityId,
      qty: deliveredQty,
      unitPrice: tender.unitPrice,
      cashDelta: -totalOutlay,
      heatDelta: heatGain,
      titleAr: `شراء حاوية استيراد كارتيل: +${deliveredQty} ${item.nameAr}`,
      titleEn: `Cartel Container Buy: +${deliveredQty}x ${item.nameEn}`,
      detailAr: intercepted
        ? `كمين جزئي (خسارة ${lostQty}) • تأمين: ${useEscort ? 'مفعّل' : 'بدون'}`
        : `تسليم نظيف • تأمين القافلة: ${useEscort ? 'مفعّل' : 'بدون'}`,
      detailEn: intercepted
        ? `Partial ambush (lost ${lostQty}) • Escort: ${useEscort ? 'Armed' : 'None'}`
        : `Clean delivery • Escort: ${useEscort ? 'Armed' : 'None'}`,
      severity: intercepted ? 'warn' : 'positive',
    },
    { totalTradeCost: totalOutlay }
  );
}

function executeBulkSellContract(
  origState: GameState,
  baseNext: GameState,
  tender: BulkTender,
  preview: BulkTenderPreview,
  item: Commodity,
  intercepted: boolean,
  actorId: string
): GameState {
  const cfg = BULK_MARKET_CONFIG;
  let next = preview.escortFee > 0 ? deductLiquidFunds(baseNext, preview.escortFee) : baseNext;

  const pull = pullExportContractStock(next, tender.commodityId, item.basePrice, tender.qty);
  const avgPurity = Math.max(1, safeDivide(pull.weightedPuritySum, Math.max(1, pull.pulledQty), 1));
  const grossPayout = Math.round(preview.totalValue * Math.min(cfg.sellMaxPurityBonus, avgPurity));
  const finalPayout = intercepted ? Math.round(grossPayout * cfg.sellPayoutRatioOnAmbush) : grossPayout;
  const realizedProfit = finalPayout - Math.round(pull.weightedCostSum) - preview.escortFee;

  const sellBulkDiff = getDifficultyConfig(origState.difficulty);
  const cleanSellHeat = clamp(
    roundTo(
      (cfg.sellHeatBase + Math.log10(1 + finalPayout / cfg.sellHeatValueDivisor) * cfg.sellHeatLogCoeff) *
        Math.max(cfg.minItemHeatFactor, item.heatFactor) *
        sellBulkDiff.heatGainMult,
      1
    ),
    cfg.sellHeatMin,
    cfg.sellHeatMax
  );
  const heatGain = intercepted
    ? Math.min(cfg.sellHeatAmbushMax, roundTo(cleanSellHeat * cfg.sellHeatAmbushMult + cfg.sellHeatAmbushAdd, 1))
    : cleanSellHeat;

  const bulkShareGain = clamp(
    Math.round(tender.qty / cfg.shareGainDivisor),
    cfg.shareGainMin,
    cfg.shareGainMax
  );
  next = {
    ...next,
    assets: pull.nextAssets,
    stashHouses: pull.nextStashHouses,
    inventory: pull.nextInv,
    marketControl: applyMarketShareGain(
      next.marketControl,
      origState.cityId,
      tender.commodityId,
      actorId,
      bulkShareGain
    ),
    dirtyCash: safeNonNeg(next.dirtyCash) + finalPayout,
    heat: clamp(roundTo(safeNonNeg(next.heat) + heatGain, 1), 0, 100),
  };

  const prevWpSell = safeNonNeg(next.wanted?.points);
  if (intercepted) {
    next = addWantedPoints(next, Math.round(cfg.sellAmbushWp * sellBulkDiff.wantedGainMult), {
      frontCoverApplies: true,
      godfatherApplies: true,
      actorId,
      agency: 'customs_dea',
    });
  } else {
    next = shiftUnderworldRep(
      next,
      tender.vipOnly ? cfg.sellCleanUpVip : cfg.sellCleanUpStd,
      `تنفيذ عقد تصدير حاويات (${tender.qty} ${item.nameAr})`,
      `Fulfilled Cartel Export Contract (${tender.qty}x ${item.nameEn})`
    );
    next = awardReputation(
      next,
      tender.vipOnly ? cfg.sellCleanRpVip : cfg.sellCleanRpStd,
      `إتمام عقد كميات كارتيل (${tender.qty} ${item.nameAr})`,
      `Completed Cartel Bulk Contract (${tender.qty}x ${item.nameEn})`,
      { actorId }
    );
  }
  const wpAddedSell = Math.max(0, safeNonNeg(next.wanted?.points) - prevWpSell);

  next = pushBulkLog(
    next,
    intercepted ? 'warn' : 'success',
    intercepted
      ? `تم اعتراض جزء من قافلة التصدير! استلمت $${formatUsd(finalPayout)} فقط (+${heatGain}% Heat${wpAddedSell > 0 ? ` / +${wpAddedSell} WP` : ''}).`
      : `عقد تصدير ناجح! شحنت ${tender.qty} ${item.nameAr} (نقاء ${avgPurity.toFixed(2)}×) وحققت $${formatUsd(finalPayout)}.`,
    intercepted
      ? `Export Convoy Partially Intercepted! Collected $${formatUsd(finalPayout)} (+${heatGain}% Heat${wpAddedSell > 0 ? ` / +${wpAddedSell} WP` : ''}).`
      : `Bulk Contract Fulfilled! Shipped ${tender.qty}x ${item.nameEn} (${avgPurity.toFixed(2)}× purity) for $${formatUsd(finalPayout)}.`
  );
  return recordLedger(
    next,
    {
      category: 'trade',
      kind: 'bulk_contract_sell',
      cityId: origState.cityId,
      itemId: tender.commodityId,
      qty: tender.qty,
      unitPrice: tender.unitPrice,
      cashDelta: finalPayout - preview.escortFee,
      profit: realizedProfit,
      heatDelta: heatGain,
      titleAr: `عقد تصدير حاويات: ${tender.qty} ${item.nameAr}`,
      titleEn: `Cartel Bulk Export: ${tender.qty}x ${item.nameEn}`,
      detailAr: `عائد $${formatUsd(finalPayout)} • نقاء ${avgPurity.toFixed(2)}× • ${intercepted ? 'اعتراض جزئي' : 'تسليم نظيف'}`,
      detailEn: `Payout $${formatUsd(finalPayout)} • ${avgPurity.toFixed(2)}× purity • ${intercepted ? 'Partial ambush' : 'Clean delivery'}`,
      severity: intercepted ? 'warn' : 'positive',
    },
    { totalTradeRevenue: finalPayout, totalRealizedProfit: realizedProfit }
  );
}

export function executeBulkTender(
  state: GameState,
  tenderId: string,
  useEscort: boolean,
  actorId: string = 'player'
): GameState {
  const bm = normalizeBulkMarketState(state.bulkMarket);
  const tender = bm.tenders.find((t) => t.id === tenderId);
  if (!tender) return state;

  const preview = getBulkTenderPreview(state, tender, useEscort);
  if (!preview.canExecute) return state;

  const item = COMMODITY_MAP[tender.commodityId];
  if (!item) return state;

  const r = nextRand(state.prngState);
  const intercepted = r.value * 100 < preview.effectiveRiskPct;
  const remainingTenders = bm.tenders.filter((t) => t.id !== tenderId);

  const baseNext: GameState = {
    ...state,
    prngState: r.nextState,
    bulkMarket: {
      ...bm,
      tenders: remainingTenders,
      completedCount: bm.completedCount + 1,
      dailyExecutedDay: state.day,
      dailyExecutedCount: (bm.dailyExecutedDay === state.day ? bm.dailyExecutedCount : 0) + 1,
    },
  };

  return tender.kind === 'buy_container'
    ? executeBulkBuyContainer(state, baseNext, tender, preview, item, intercepted, useEscort, actorId)
    : executeBulkSellContract(state, baseNext, tender, preview, item, intercepted, actorId);
}

export const GLOBAL_BULK_CONFIG = {
  minContainerQty: 25,
  listingLifetimeDays: 5,
  maxActiveGlobalListings: 6,
  tierMult: { undercut: 0.9, market: 1.0, premium: 1.1 } as Record<WholesalePriceTier, number>,
  baseFillChance: { undercut: 0.62, market: 0.42, premium: 0.24 } as Record<WholesalePriceTier, number>,
  expiryLiquidationRatio: 0.65,
  sellZeroAiRatioCutoff: 1.85,
  buyZeroAiRatioCutoff: 0.55,
} as const;

export interface BulkPriceBounds {
  minPrice: number;
  maxPrice: number;
  refPrice: number;
  isOpenPricing: boolean;
}

/**
 * Single Source of Truth for Cartel Bulk custom pricing bounds.
 * Open Custom Pricing ($5..$1,000,000) by design; future per-commodity Min/Max bounds plug in cleanly right here.
 */
export function getBulkPriceBounds(state: GameState, commodityId: string): BulkPriceBounds {
  const item = COMMODITY_MAP[commodityId];
  const cfg = BULK_MARKET_CONFIG;
  if (!item) {
    return {
      minPrice: cfg.minTenderUnitPrice,
      maxPrice: cfg.maxTenderUnitPrice,
      refPrice: cfg.minTenderUnitPrice,
      isOpenPricing: true,
    };
  }
  const priceEntry = state.prices?.[commodityId];
  const city = CITY_MAP[state.cityId];
  const fallbackCityPrice = city
    ? Math.round(item.basePrice * getCommodityCityPriceMult(city, commodityId))
    : item.basePrice;
  const refPrice = Math.max(
    cfg.minTenderUnitPrice,
    Math.round(safeNonNeg(priceEntry?.price, fallbackCityPrice) || fallbackCityPrice)
  );
  return {
    minPrice: cfg.minTenderUnitPrice,
    maxPrice: cfg.maxTenderUnitPrice,
    refPrice,
    isOpenPricing: true,
  };
}

/**
 * Continuous price-elasticity curve shared identically by UI previews and daily AI settlement.
 * Prevents free-money exploits under open pricing: absurdly high Sell asks or lowball Buy bids get 0% AI fill,
 * while remaining live on the Order Book for human players in Online Multiplayer.
 */
export function estimateGlobalBulkFillChance(
  state: GameState,
  commodityId: string,
  originCityId: string,
  unitPrice: number,
  purity: number = 1,
  side: GlobalBulkOrderSide = 'sell'
): number {
  const item = COMMODITY_MAP[commodityId];
  if (!item || !Number.isFinite(unitPrice) || unitPrice <= 0) return 0;

  const originCity = CITY_MAP[originCityId];
  const refPrice =
    originCityId === state.cityId && state.prices?.[commodityId]?.price
      ? Math.max(1, safeNonNeg(state.prices[commodityId].price, item.basePrice))
      : Math.max(
          1,
          Math.round(
            item.basePrice * (originCity ? getCommodityCityPriceMult(originCity, commodityId) : 1)
          )
        );
  const ratio = unitPrice / refPrice;
  const thirstVal = safeNonNeg(state.thirst?.[originCityId]?.[commodityId]);
  const satVal = safeNonNeg(state.saturation?.[originCityId]?.[commodityId]);

  if (side === 'buy') {
    if (ratio <= GLOBAL_BULK_CONFIG.buyZeroAiRatioCutoff) return 0;
    let base: number;
    if (ratio >= 1.3) {
      base = 0.85;
    } else if (ratio >= 1.1) {
      base = 0.62 + ((ratio - 1.1) / 0.2) * (0.85 - 0.62);
    } else if (ratio >= 1.0) {
      base = 0.42 + ((ratio - 1.0) / 0.1) * (0.62 - 0.42);
    } else if (ratio >= 0.9) {
      base = 0.24 + ((ratio - 0.9) / 0.1) * (0.42 - 0.24);
    } else {
      base =
        ((ratio - GLOBAL_BULK_CONFIG.buyZeroAiRatioCutoff) /
          (0.9 - GLOBAL_BULK_CONFIG.buyZeroAiRatioCutoff)) *
        0.24;
    }
    const satBonus = satVal >= 0.35 ? 0.14 : 0;
    const thirstPenalty = thirstVal >= 40 ? -0.16 : 0;
    return clamp(roundTo(base + satBonus + thirstPenalty, 3), 0, 0.88);
  }

  // side === 'sell'
  if (ratio >= GLOBAL_BULK_CONFIG.sellZeroAiRatioCutoff) return 0;
  let base: number;
  if (ratio <= 0.7) {
    base = 0.85;
  } else if (ratio <= 0.9) {
    base = 0.85 - ((ratio - 0.7) / 0.2) * (0.85 - 0.62);
  } else if (ratio <= 1.0) {
    base = 0.62 - ((ratio - 0.9) / 0.1) * (0.62 - 0.42);
  } else if (ratio <= 1.1) {
    base = 0.42 - ((ratio - 1.0) / 0.1) * (0.42 - 0.24);
  } else {
    base =
      0.24 * (1 - (ratio - 1.1) / (GLOBAL_BULK_CONFIG.sellZeroAiRatioCutoff - 1.1));
  }
  const purityBonus = purity > 1.1 ? 0.08 : 0;
  const thirstBonus = thirstVal >= 35 ? 0.14 : 0;
  const satPenalty = satVal >= 0.4 ? -0.15 : 0;
  return clamp(roundTo(base + purityBonus + thirstBonus + satPenalty, 3), 0, 0.88);
}

function derivePriceTierFromRatio(unitPrice: number, refPrice: number): WholesalePriceTier {
  const ratio = unitPrice / Math.max(1, refPrice);
  if (ratio <= 0.94) return 'undercut';
  if (ratio >= 1.06) return 'premium';
  return 'market';
}

export interface GlobalBulkPostPreview {
  canPost: boolean;
  lockReasonAr: string;
  lockReasonEn: string;
  side: GlobalBulkOrderSide;
  qty: number;
  refPrice: number;
  unitPrice: number;
  grossValue: number;
  escrowRequired: number;
  escortFee: number;
  effectiveRiskPct: number;
  recommendedEscortFp: number;
  localAvailableQty: number;
  freeStorageWeight: number;
  requiredWeight: number;
  estFillChancePct: number;
}

export function getGlobalBulkPostPreview(
  state: GameState,
  commodityId: string,
  requestedQty: number,
  priceTier: WholesalePriceTier,
  useEscort: boolean,
  opts?: { side?: GlobalBulkOrderSide; customUnitPrice?: number }
): GlobalBulkPostPreview {
  const side: GlobalBulkOrderSide = opts?.side === 'buy' ? 'buy' : 'sell';
  const item = COMMODITY_MAP[commodityId];
  const cfg = BULK_MARKET_CONFIG;
  const gCfg = GLOBAL_BULK_CONFIG;
  const localAvailableQty = item
    ? getLocalBulkAvailableQty(state, commodityId, { allowSameDayStreetStock: true })
    : 0;
  const qty = Math.max(0, Math.floor(Number.isFinite(requestedQty) ? requestedQty : 0));
  const bounds = getBulkPriceBounds(state, commodityId);
  const refPrice = item ? bounds.refPrice : 0;

  const hasCustomPrice =
    opts?.customUnitPrice !== undefined && Number.isFinite(opts.customUnitPrice);
  const rawUnitPrice = hasCustomPrice
    ? Math.round(opts!.customUnitPrice!)
    : Math.round(refPrice * (gCfg.tierMult[priceTier] ?? 1.0));
  const unitPrice = Math.max(0, rawUnitPrice);
  const grossValue = Math.round(qty * unitPrice);
  const escrowRequired = side === 'buy' ? grossValue : 0;

  const rep = normalizeReputationState(state.reputation);
  const uw = getPlayerUnderworldAlignment(state);
  const diff = getDifficultyConfig(state.difficulty);
  const escortFp = estimateConvoyEscortFp(state);
  const freeEnf = safeNonNegInt(getAvailableEnforcers(state));
  const recommendedEscortFp = item
    ? Math.max(80, Math.round(85 + Math.max(gCfg.minContainerQty, qty) * Math.max(0.4, item.heatFactor) * 1.05))
    : 100;
  const escortFee = useEscort
    ? Math.round(cfg.baseEscortFee * (uw.isApexInfamy ? 1 - cfg.infamousEscortDiscount : 1))
    : 0;
  const escortCoverage =
    useEscort && recommendedEscortFp > 0 ? Math.min(1, safeDivide(escortFp, recommendedEscortFp, 0)) : 0;
  const baseRiskPct = item ? clamp(Math.round(15 + item.heatFactor * 14), 14, 42) : 20;
  const deaMoleSupp = getAgencySuppression(state, 'customs_dea');
  const interpolSupp = getAgencySuppression(state, 'interpol');
  const rawRisk =
    baseRiskPct *
    diff.warAggressionMult *
    (1 - escortCoverage * cfg.escortMaxMitigation) *
    (1 - (uw.isApexInfamy ? cfg.infamousAmbushDeterrence : 0)) *
    (1 - deaMoleSupp) *
    (1 - interpolSupp * 0.35);
  const effectiveRiskPct = clamp(Math.round(rawRisk), cfg.minEffectiveRiskPct, cfg.maxEffectiveRiskPct);

  const unitW = item ? Math.max(cfg.minUnitWeight, item.weight) : 1;
  const requiredWeight = roundTo(qty * unitW, 1);
  const localStash = state.stashHouses?.[state.cityId];
  const stashFreeW = localStash
    ? Math.max(0, safeNonNeg(localStash.capacity) - getStashUsedWeight(localStash))
    : 0;
  const pocketFreeW = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));
  const freeStorageWeight = roundTo(stashFreeW + pocketFreeW, 1);

  const bm = normalizeBulkMarketState(state.bulkMarket);
  const myGlobalCount = (bm.globalListings || []).filter(
    (l) => l.isHuman && (l.sellerId === 'player' || l.sellerId === state.council?.godfatherId)
  ).length;
  const liquidFunds = safeNonNeg(state.dirtyCash) + safeNonNeg(state.cleanCash) + safeNonNeg(state.bank?.checking);
  const totalUpfrontCash = escrowRequired + escortFee;
  const estFillChancePct = item
    ? Math.round(estimateGlobalBulkFillChance(state, commodityId, state.cityId, unitPrice, 1, side) * 100)
    : 0;

  let lockReasonAr = '';
  let lockReasonEn = '';
  if (!item) {
    lockReasonAr = 'سلعة غير صالحة.';
    lockReasonEn = 'Invalid commodity.';
  } else if (isActionCrisisLocked(state) || isLayingLow(state)) {
    lockReasonAr = 'غير متاح أثناء الأزمات أو الاختفاء.';
    lockReasonEn = 'Unavailable during crises or Go Dark.';
  } else if (rep.rank < cfg.standardMinRank) {
    lockReasonAr = `يتطلب رتبة Rank ${cfg.standardMinRank}+ (معلم حي).`;
    lockReasonEn = `Requires Syndicate Rank ${cfg.standardMinRank}+ (Corner Boss).`;
  } else if (myGlobalCount >= gCfg.maxActiveGlobalListings) {
    lockReasonAr = `بلغت الحد الأقصى لأوامر الكارتيل النشطة (${gCfg.maxActiveGlobalListings}).`;
    lockReasonEn = `Active Cartel Bulk order cap reached (${gCfg.maxActiveGlobalListings}).`;
  } else if (qty < gCfg.minContainerQty) {
    lockReasonAr = `الحد الأدنى لصفقة الكارتيل ${gCfg.minContainerQty} وحدة.`;
    lockReasonEn = `Cartel Bulk orders require at least ${gCfg.minContainerQty}u.`;
  } else if (unitPrice < bounds.minPrice || unitPrice > bounds.maxPrice) {
    lockReasonAr = `السعر يجب أن يكون بين $${formatUsd(bounds.minPrice)} و$${formatUsd(bounds.maxPrice)}.`;
    lockReasonEn = `Unit price must be between $${formatUsd(bounds.minPrice)} and $${formatUsd(bounds.maxPrice)}.`;
  } else if (side === 'sell' && qty > localAvailableQty) {
    lockReasonAr = `الكمية المطلوبة (${qty}) تتجاوز المتاح محليًا (${localAvailableQty}).`;
    lockReasonEn = `Requested (${qty}u) exceeds available local stock (${localAvailableQty}u).`;
  } else if (side === 'buy' && freeStorageWeight + 0.001 < requiredWeight) {
    lockReasonAr = `تحتاج سعة تخزين ${requiredWeight}w لاستلام الشحنة (المتاح ${freeStorageWeight}w — افتح/رقِّ المخزن).`;
    lockReasonEn = `Need ${requiredWeight}w free storage to receive cargo (${freeStorageWeight}w free — upgrade Stash).`;
  } else if (useEscort && freeEnf <= 0) {
    lockReasonAr = 'لا يوجد مقاتلون أحرار لتأمين القافلة (عطّل التأمين أو اسحب حارسًا).';
    lockReasonEn = 'No free combat enforcers for Escort (uncheck escort or free a guard).';
  } else if (totalUpfrontCash > 0 && liquidFunds < totalUpfrontCash) {
    lockReasonAr =
      side === 'buy'
        ? `تحتاج $${formatUsd(totalUpfrontCash)} كضمان شراء + تأمين قافلة.`
        : `تحتاج $${formatUsd(escortFee)} لتمويل القافلة.`;
    lockReasonEn =
      side === 'buy'
        ? `Need $${formatUsd(totalUpfrontCash)} for Buy Escrow + Escort.`
        : `Need $${formatUsd(escortFee)} to fund Convoy Escort.`;
  }

  return {
    canPost: lockReasonEn === '',
    lockReasonAr,
    lockReasonEn,
    side,
    qty,
    refPrice,
    unitPrice,
    grossValue,
    escrowRequired,
    escortFee,
    effectiveRiskPct,
    recommendedEscortFp,
    localAvailableQty,
    freeStorageWeight,
    requiredWeight,
    estFillChancePct,
  };
}

/**
 * Posts a Cartel Bulk 2.0 Order (Sell Order or Escrow-backed Buy Order, min 25u, open custom $ pricing).
 * - Sell Order: pulls stock from local Assets -> Stash -> Cargo onto the 5-day Global Order Book.
 * - Buy Order: locks 100% Escrow Cash (+ Escort Fee) so AI suppliers or online players can sell into it.
 */
export function postGlobalBulkListing(
  state: GameState,
  commodityId: string,
  requestedQty: number,
  priceTier: WholesalePriceTier,
  useEscort: boolean,
  actorId: string = 'player',
  sellerNameAr: string = 'أنت (كارتيل)',
  sellerNameEn: string = 'You (Cartel)',
  opts?: { side?: GlobalBulkOrderSide; customUnitPrice?: number }
): GameState {
  const side: GlobalBulkOrderSide = opts?.side === 'buy' ? 'buy' : 'sell';
  const prev = getGlobalBulkPostPreview(state, commodityId, requestedQty, priceTier, useEscort, opts);
  if (!prev.canPost) return state;
  const item = COMMODITY_MAP[commodityId];
  if (!item) return state;

  const derivedTier =
    opts?.customUnitPrice !== undefined
      ? derivePriceTierFromRatio(prev.unitPrice, prev.refPrice)
      : priceTier;
  const r = nextRand(state.prngState);
  const idSuffix = (r.nextState >>> 0) % 100_000;

  if (side === 'buy') {
    const totalUpfront = prev.escrowRequired + prev.escortFee;
    let next = deductLiquidFunds(state, totalUpfront);
    const bm = normalizeBulkMarketState(next.bulkMarket);
    const buyOrder: GlobalBulkListing = {
      id: `gbulk_buy_${next.cityId}_${commodityId}_${next.day}_${idSuffix}`,
      originCityId: next.cityId,
      commodityId,
      sellerId: actorId,
      sellerNameAr,
      sellerNameEn,
      isHuman: true,
      side: 'buy',
      qty: prev.qty,
      unitPrice: prev.unitPrice,
      escrowCash: prev.escrowRequired,
      customPrice: opts?.customUnitPrice !== undefined,
      priceTier: derivedTier,
      purity: 1,
      useEscort,
      escortFeePaid: prev.escortFee,
      lockedRiskPct: prev.effectiveRiskPct,
      createdDay: next.day,
      expiresDay: next.day + GLOBAL_BULK_CONFIG.listingLifetimeDays,
    };

    next = {
      ...next,
      prngState: r.nextState,
      bulkMarket: {
        ...bm,
        globalListings: [buyOrder, ...(bm.globalListings || [])].slice(0, 24),
      },
    };
    next = recordLedger(
      next,
      {
        category: 'trade',
        kind: 'bulk_buy_order_escrow',
        cityId: next.cityId,
        itemId: commodityId,
        qty: buyOrder.qty,
        unitPrice: buyOrder.unitPrice,
        cashDelta: -totalUpfront,
        titleAr: `طرح عرض شراء كارتيل: ${buyOrder.qty} ${item.nameAr}`,
        titleEn: `Posted Cartel Buy Order: ${buyOrder.qty}x ${item.nameEn}`,
        detailAr: `سعر $${formatUsd(buyOrder.unitPrice)}/وحدة • ضمان محجوز $${formatUsd(prev.escrowRequired)}${prev.escortFee > 0 ? ` + قافلة $${formatUsd(prev.escortFee)}` : ''}`,
        detailEn: `$${formatUsd(buyOrder.unitPrice)}/u • Escrow $${formatUsd(prev.escrowRequired)}${prev.escortFee > 0 ? ` + Escort $${formatUsd(prev.escortFee)}` : ''}`,
        severity: 'neutral',
      },
      prev.escortFee > 0 ? { totalFinesAndBribes: prev.escortFee } : undefined
    );
    return pushBulkLog(
      next,
      'info',
      `طرحت عرض شراء كارتيل: ${buyOrder.qty} ${item.nameAr} بسعر $${formatUsd(buyOrder.unitPrice)}/وحدة (ضمان $${formatUsd(prev.escrowRequired)} قابل للاسترداد 100% عند الإلغاء).`,
      `Posted Cartel Buy Order: ${buyOrder.qty}x ${item.nameEn} @ $${formatUsd(buyOrder.unitPrice)}/u ($${formatUsd(prev.escrowRequired)} Escrow — 100% refundable on Cancel).`
    );
  }

  // side === 'sell'
  let next = prev.escortFee > 0 ? deductLiquidFunds(state, prev.escortFee) : state;
  const pull = pullExportContractStock(next, commodityId, item.basePrice, prev.qty);
  if (pull.pulledQty < prev.qty) return state;

  const avgPurity = Math.max(1, roundTo(safeDivide(pull.weightedPuritySum, pull.pulledQty, 1), 3));
  const avgCost = Math.round(safeDivide(pull.weightedCostSum, pull.pulledQty, item.basePrice));
  const bm = normalizeBulkMarketState(next.bulkMarket);

  const listing: GlobalBulkListing = {
    id: `gbulk_${next.cityId}_${commodityId}_${next.day}_${idSuffix}`,
    originCityId: next.cityId,
    commodityId,
    sellerId: actorId,
    sellerNameAr,
    sellerNameEn,
    isHuman: true,
    side: 'sell',
    qty: pull.pulledQty,
    unitPrice: prev.unitPrice,
    origAvgCost: avgCost,
    customPrice: opts?.customUnitPrice !== undefined,
    priceTier: derivedTier,
    purity: avgPurity,
    useEscort,
    escortFeePaid: prev.escortFee,
    lockedRiskPct: prev.effectiveRiskPct,
    createdDay: next.day,
    expiresDay: next.day + GLOBAL_BULK_CONFIG.listingLifetimeDays,
  };

  next = {
    ...next,
    prngState: r.nextState,
    assets: pull.nextAssets,
    stashHouses: pull.nextStashHouses,
    inventory: pull.nextInv,
    bulkMarket: {
      ...bm,
      globalListings: [listing, ...(bm.globalListings || [])].slice(0, 24),
    },
  };
  if (prev.escortFee > 0) {
    next = recordLedger(
      next,
      {
        category: 'trade',
        kind: 'bulk_escort_fee',
        cityId: next.cityId,
        itemId: commodityId,
        cashDelta: -prev.escortFee,
        titleAr: `تأمين قافلة تصدير: ${item.nameAr}`,
        titleEn: `Export Convoy Escort: ${item.nameEn}`,
        detailAr: `رسوم تأمين قافلة لـ ${listing.qty} وحدة`,
        detailEn: `Armed escort retainer for ${listing.qty}u container`,
        severity: 'neutral',
      },
      { totalFinesAndBribes: prev.escortFee }
    );
  }
  return pushBulkLog(
    next,
    'info',
    `طرحت عرض بيع كارتيل: ${listing.qty} ${item.nameAr} بسعر $${formatUsd(listing.unitPrice)}/وحدة (صالح ${GLOBAL_BULK_CONFIG.listingLifetimeDays} أيام • خطر كمين ${listing.lockedRiskPct}%).`,
    `Listed Cartel Sell Order: ${listing.qty}x ${item.nameEn} @ $${formatUsd(listing.unitPrice)}/u (${GLOBAL_BULK_CONFIG.listingLifetimeDays}d board • ${listing.lockedRiskPct}% ambush risk).`
  );
}

/** Settles a sold Global Bulk Sell Order for its seller (used by daily AI demand & P2P online buys). */
export function settleGlobalBulkSaleForSeller(
  sellerState: GameState,
  listing: GlobalBulkListing,
  actorId: string = 'player'
): { nextState: GameState; intercepted: boolean; finalPayout: number } {
  const item = COMMODITY_MAP[listing.commodityId];
  if (!item) return { nextState: sellerState, intercepted: false, finalPayout: 0 };
  const cfg = BULK_MARKET_CONFIG;
  const r = nextRand(sellerState.prngState);
  const intercepted = r.value * 100 < listing.lockedRiskPct;

  const grossBase = Math.round(listing.qty * listing.unitPrice);
  const grossPayout = Math.round(grossBase * Math.min(cfg.sellMaxPurityBonus, Math.max(1, listing.purity)));
  const finalPayout = intercepted ? Math.round(grossPayout * cfg.sellPayoutRatioOnAmbush) : grossPayout;
  const origCostTotal = Math.round(listing.qty * (listing.origAvgCost ?? item.basePrice));
  const realizedProfit = finalPayout - origCostTotal - listing.escortFeePaid;

  const diff = getDifficultyConfig(sellerState.difficulty);
  const cleanHeat = clamp(
    roundTo(
      (cfg.sellHeatBase + Math.log10(1 + finalPayout / cfg.sellHeatValueDivisor) * cfg.sellHeatLogCoeff) *
        Math.max(cfg.minItemHeatFactor, item.heatFactor) *
        diff.heatGainMult,
      1
    ),
    cfg.sellHeatMin,
    cfg.sellHeatMax
  );
  const heatGain = intercepted
    ? Math.min(cfg.sellHeatAmbushMax, roundTo(cleanHeat * cfg.sellHeatAmbushMult + cfg.sellHeatAmbushAdd, 1))
    : cleanHeat;
  const shareGain = clamp(Math.round(listing.qty / cfg.shareGainDivisor), cfg.shareGainMin, cfg.shareGainMax);

  const bm = normalizeBulkMarketState(sellerState.bulkMarket);
  let next: GameState = {
    ...sellerState,
    prngState: r.nextState,
    dirtyCash: safeNonNeg(sellerState.dirtyCash) + finalPayout,
    heat: clamp(roundTo(safeNonNeg(sellerState.heat) + heatGain, 1), 0, 100),
    marketControl: applyMarketShareGain(
      sellerState.marketControl,
      listing.originCityId,
      listing.commodityId,
      actorId,
      shareGain
    ),
    bulkMarket: {
      ...bm,
      globalListings: (bm.globalListings || []).filter((l) => l.id !== listing.id),
      completedCount: bm.completedCount + 1,
    },
  };

  if (intercepted) {
    next = addWantedPoints(next, Math.round(cfg.sellAmbushWp * diff.wantedGainMult), {
      frontCoverApplies: true,
      godfatherApplies: true,
      actorId,
      agency: 'customs_dea',
    });
  } else {
    next = shiftUnderworldRep(
      next,
      cfg.sellCleanUpStd,
      `بيع حاوية عالمية (${listing.qty} ${item.nameAr})`,
      `Sold Global Bulk Container (${listing.qty}x ${item.nameEn})`
    );
    next = awardReputation(
      next,
      cfg.sellCleanRpStd,
      `بيع حاوية تصدير عالمية (${listing.qty} ${item.nameAr})`,
      `Global Bulk Export Settled (${listing.qty}x ${item.nameEn})`,
      { actorId }
    );
  }

  next = pushBulkLog(
    next,
    intercepted ? 'warn' : 'success',
    intercepted
      ? `تم بيع حاويتك العالمية (${listing.qty} ${item.nameAr}) مع اعتراض جزئي! استلمت $${formatUsd(finalPayout)} (+${heatGain}% Heat).`
      : `تم شراء حاويتك العالمية! شُحنت ${listing.qty} ${item.nameAr} (نقاء ${listing.purity.toFixed(2)}×) وعادت بـ $${formatUsd(finalPayout)}.`,
    intercepted
      ? `Global Container Sold with Partial Ambush! Collected $${formatUsd(finalPayout)} for ${listing.qty}x ${item.nameEn} (+${heatGain}% Heat).`
      : `Global Container Sold! Shipped ${listing.qty}x ${item.nameEn} (${listing.purity.toFixed(2)}×) for $${formatUsd(finalPayout)}.`
  );
  next = recordLedger(
    next,
    {
      category: 'trade',
      kind: 'bulk_contract_sell',
      cityId: listing.originCityId,
      itemId: listing.commodityId,
      qty: listing.qty,
      unitPrice: listing.unitPrice,
      cashDelta: finalPayout,
      profit: realizedProfit,
      heatDelta: heatGain,
      titleAr: `بيع حاوية عالمية: ${listing.qty} ${item.nameAr}`,
      titleEn: `Global Bulk Sale: ${listing.qty}x ${item.nameEn}`,
      detailAr: `عائد $${formatUsd(finalPayout)} • نقاء ${listing.purity.toFixed(2)}× • ${intercepted ? 'كمين جزئي' : 'تسليم نظيف'}`,
      detailEn: `Payout $${formatUsd(finalPayout)} • ${listing.purity.toFixed(2)}× • ${intercepted ? 'Partial ambush' : 'Clean delivery'}`,
      severity: intercepted ? 'warn' : 'positive',
    },
    { totalTradeRevenue: finalPayout, totalRealizedProfit: realizedProfit }
  );
  return { nextState: next, intercepted, finalPayout };
}

/** Settles a filled Cartel Bulk Buy Order for its buyer (used by daily AI suppliers & P2P online sellers). */
export function settleGlobalBulkBuyOrderForBuyer(
  buyerState: GameState,
  listing: GlobalBulkListing,
  actorId: string = 'player',
  deliveredPurity: number = 1,
  supplierNameAr: string = 'مورّد كارتيل',
  supplierNameEn: string = 'Cartel Supplier'
): { nextState: GameState; intercepted: boolean; deliveredQty: number } {
  const item = COMMODITY_MAP[listing.commodityId];
  if (!item) return { nextState: buyerState, intercepted: false, deliveredQty: 0 };
  const cfg = BULK_MARKET_CONFIG;
  const r = nextRand(buyerState.prngState);
  const intercepted = r.value * 100 < listing.lockedRiskPct;
  const deliveredQty = intercepted
    ? Math.max(1, Math.floor(listing.qty * cfg.buySalvageRatioOnAmbush))
    : listing.qty;
  const stored = placeContainerCargo(
    buyerState,
    listing.commodityId,
    listing.unitPrice,
    item.weight,
    deliveredQty,
    listing.originCityId,
    deliveredPurity
  );
  const overflowQty = Math.max(0, deliveredQty - stored.placedQty);
  const overflowRefund =
    overflowQty > 0
      ? Math.round(overflowQty * listing.unitPrice * GLOBAL_BULK_CONFIG.expiryLiquidationRatio)
      : 0;

  const diff = getDifficultyConfig(buyerState.difficulty);
  const orderValue = Math.round(listing.qty * listing.unitPrice);
  const cleanHeat = clamp(
    roundTo(
      (cfg.buyHeatBase + Math.log10(1 + orderValue / cfg.sellHeatValueDivisor) * cfg.buyHeatLogCoeff) *
        Math.max(cfg.minItemHeatFactor, item.heatFactor) *
        diff.heatGainMult,
      1
    ),
    cfg.buyHeatMin,
    cfg.buyHeatMax
  );
  const heatGain = intercepted
    ? Math.min(cfg.buyHeatAmbushMax, roundTo(cleanHeat * cfg.buyHeatAmbushMult + cfg.buyHeatAmbushAdd, 1))
    : cleanHeat;

  const bm = normalizeBulkMarketState(buyerState.bulkMarket);
  let next: GameState = {
    ...buyerState,
    prngState: r.nextState,
    dirtyCash: safeNonNeg(buyerState.dirtyCash) + overflowRefund,
    stashHouses: stored.nextStashHouses,
    inventory: stored.nextInv,
    heat: clamp(roundTo(safeNonNeg(buyerState.heat) + heatGain, 1), 0, 100),
    bulkMarket: {
      ...bm,
      globalListings: (bm.globalListings || []).filter((l) => l.id !== listing.id),
      completedCount: bm.completedCount + 1,
    },
  };

  if (intercepted) {
    next = addWantedPoints(next, Math.round(cfg.buyAmbushWp * diff.wantedGainMult), {
      frontCoverApplies: true,
      godfatherApplies: true,
      actorId,
      agency: 'customs_dea',
    });
  } else {
    next = shiftUnderworldRep(
      next,
      cfg.buyCleanUpReward,
      `استلام طلب شراء كارتيل (${deliveredQty} ${item.nameAr})`,
      `Received Cartel Buy Order (${deliveredQty}x ${item.nameEn})`
    );
    next = awardReputation(
      next,
      cfg.buyCleanRpReward,
      `تنفيذ عرض شراء كارتيل (${deliveredQty} ${item.nameAr})`,
      `Cartel Buy Order Fulfilled (${deliveredQty}x ${item.nameEn})`,
      { actorId }
    );
  }

  next = pushBulkLog(
    next,
    intercepted ? 'warn' : 'success',
    intercepted
      ? `كمين أثناء استلام عرض شرائك (${item.nameAr}) من ${supplierNameAr}! وصل ${stored.placedQty} وحدة (+${heatGain}% Heat)${overflowRefund > 0 ? ` وتصفية فائض $${formatUsd(overflowRefund)}` : ''}.`
      : `تم تنفيذ عرض شرائك عبر ${supplierNameAr}! استلمت +${stored.placedQty} ${item.nameAr} (${deliveredPurity.toFixed(2)}×) بسعر $${formatUsd(listing.unitPrice)}/وحدة.`,
    intercepted
      ? `Partial ambush on your ${item.nameEn} Buy Order from ${supplierNameEn}! Stored ${stored.placedQty}u (+${heatGain}% Heat)${overflowRefund > 0 ? `, overflow fenced $${formatUsd(overflowRefund)}` : ''}.`
      : `Cartel Buy Order Filled by ${supplierNameEn}! Received +${stored.placedQty}x ${item.nameEn} (${deliveredPurity.toFixed(2)}×) @ $${formatUsd(listing.unitPrice)}/u.`
  );
  next = recordLedger(next, {
    category: 'trade',
    kind: 'bulk_container_buy',
    cityId: listing.originCityId,
    itemId: listing.commodityId,
    qty: stored.placedQty,
    unitPrice: listing.unitPrice,
    ...(overflowRefund > 0 ? { cashDelta: overflowRefund } : {}),
    heatDelta: heatGain,
    titleAr: `استلام عرض شراء: ${stored.placedQty} ${item.nameAr}`,
    titleEn: `Buy Order Filled: ${stored.placedQty}x ${item.nameEn}`,
    detailAr: `عبر ${supplierNameAr} • ${intercepted ? 'كمين جزئي' : 'تسليم نظيف'} (الضمان مدفوع مسبقًا)`,
    detailEn: `Via ${supplierNameEn} • ${intercepted ? 'Partial ambush' : 'Clean delivery'} (Escrow pre-paid)`,
    severity: intercepted ? 'warn' : 'positive',
  });
  return { nextState: next, intercepted, deliveredQty: stored.placedQty };
}

/**
 * Cancels an active Cartel Bulk Order (Buy or Sell):
 * - Buy Order: refunds 100% of locked Escrow Cash cleanly with Ledger reconciliation.
 * - Sell Order: returns goods to Origin Stash -> Pocket Cargo (if in origin city) -> 65% Salvage if no space.
 */
export function cancelGlobalBulkListing(
  state: GameState,
  listingId: string,
  actorId: string = 'player',
  reason: 'manual' | 'expired' = 'manual'
): GameState {
  if (isActionCrisisLocked(state)) return state;
  const bm = normalizeBulkMarketState(state.bulkMarket);
  const listing = (bm.globalListings || []).find((l) => l.id === listingId && l.sellerId === actorId);
  if (!listing) return state;
  const item = COMMODITY_MAP[listing.commodityId];
  if (!item) return state;

  const remaining = (bm.globalListings || []).filter((l) => l.id !== listingId);

  // 1. Cancel Buy Order -> 100% Escrow Refund!
  if (listing.side === 'buy') {
    const refund = Math.round(safeNonNeg(listing.escrowCash, listing.qty * listing.unitPrice));
    let next: GameState = {
      ...state,
      dirtyCash: safeNonNeg(state.dirtyCash) + refund,
      bulkMarket: { ...bm, globalListings: remaining },
    };
    next = recordLedger(next, {
      category: 'trade',
      kind: 'bulk_buy_order_refund',
      cityId: listing.originCityId,
      itemId: listing.commodityId,
      qty: listing.qty,
      unitPrice: listing.unitPrice,
      cashDelta: refund,
      titleAr: `إلغاء عرض شراء: ${listing.qty} ${item.nameAr}`,
      titleEn: `Cancelled Buy Order: ${listing.qty}x ${item.nameEn}`,
      detailAr: `استرداد 100% من الضمان المحجوز (+$${formatUsd(refund)})`,
      detailEn: `100% Escrow refunded (+$${formatUsd(refund)})`,
      severity: 'neutral',
    });
    return pushBulkLog(
      next,
      'info',
      `تم إلغاء عرض شراء ${listing.qty} ${item.nameAr} واسترداد $${formatUsd(refund)} بالكامل إلى رصيدك.`,
      `Cancelled Buy Order for ${listing.qty}x ${item.nameEn} — refunded $${formatUsd(refund)} Escrow in full.`
    );
  }

  // 2. Cancel Sell Order -> Return to Origin Stash -> Pocket Cargo (if in origin city) -> 65% Salvage
  const unitW = Math.max(BULK_MARKET_CONFIG.minUnitWeight, item.weight);
  const needW = listing.qty * unitW;
  const originStash = state.stashHouses?.[listing.originCityId];
  const stashFreeW = originStash ? Math.max(0, safeNonNeg(originStash.capacity) - getStashUsedWeight(originStash)) : 0;

  if (originStash && stashFreeW + 0.001 >= needW) {
    const prevSt = originStash.items?.[listing.commodityId];
    const nextQty = (prevSt?.qty ?? 0) + listing.qty;
    const prevCost = prevSt ? prevSt.qty * prevSt.avgCost : 0;
    const addCost = listing.qty * (listing.origAvgCost ?? listing.unitPrice);
    const prevPur = prevSt ? prevSt.qty * (prevSt.purity ?? 1) : 0;
    const nextStashHouses = {
      ...(state.stashHouses || {}),
      [listing.originCityId]: {
        ...originStash,
        items: {
          ...originStash.items,
          [listing.commodityId]: {
            ...(prevSt || {}),
            qty: nextQty,
            avgCost: Math.round((prevCost + addCost) / Math.max(1, nextQty)),
            purity: Number(((prevPur + listing.qty * listing.purity) / Math.max(1, nextQty)).toFixed(3)),
            dripEnabled: prevSt?.dripEnabled ?? false,
          },
        },
      },
    };
    const originCity = CITY_MAP[listing.originCityId];
    const cityAr = originCity?.nameAr || listing.originCityId;
    const cityEn = originCity?.nameEn || listing.originCityId;
    let nextReturned: GameState = {
      ...state,
      stashHouses: nextStashHouses,
      bulkMarket: { ...bm, globalListings: remaining },
    };
    nextReturned = recordLedger(nextReturned, {
      category: 'trade',
      kind: 'bulk_order_returned',
      cityId: listing.originCityId,
      itemId: listing.commodityId,
      qty: listing.qty,
      unitPrice: listing.unitPrice,
      titleAr:
        reason === 'expired'
          ? `انتهت صلاحية عرض بيع: عادت ${listing.qty} ${item.nameAr} إلى مخزن ${cityAr}`
          : `إلغاء عرض بيع: عادت ${listing.qty} ${item.nameAr} إلى مخزن ${cityAr}`,
      titleEn:
        reason === 'expired'
          ? `Bulk Order Expired: ${listing.qty}x ${item.nameEn} returned to ${cityEn} Stash`
          : `Bulk Order Cancelled: ${listing.qty}x ${item.nameEn} returned to ${cityEn} Stash`,
      detailAr: `البضاعة محفوظة بالكامل في المخزن السري داخل ${cityAr} (سعر العرض كان $${formatUsd(listing.unitPrice)}/وحدة)`,
      detailEn: `Cargo safely returned to ${cityEn} Stash House (was listed @ $${formatUsd(listing.unitPrice)}/u)`,
      severity: reason === 'expired' ? 'warn' : 'neutral',
    });
    return pushBulkLog(
      nextReturned,
      reason === 'expired' ? 'warn' : 'info',
      reason === 'expired'
        ? `انتهت صلاحية عرض البيع وعادت ${listing.qty} ${item.nameAr} بالكامل إلى المخزن السري في ${cityAr}.`
        : `تم إلغاء عرض البيع وإعادة ${listing.qty} ${item.nameAr} إلى المخزن السري في ${cityAr}.`,
      reason === 'expired'
        ? `Cartel Sell Order expired — returned ${listing.qty}x ${item.nameEn} safely to your ${cityEn} Stash House.`
        : `Cancelled Cartel Sell Order and returned ${listing.qty}x ${item.nameEn} to your ${cityEn} Stash House.`
    );
  }

  const pocketFreeW = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));
  if (state.cityId === listing.originCityId && pocketFreeW + 0.001 >= needW) {
    const prevInv = state.inventory[listing.commodityId];
    const nextQty = (prevInv?.qty ?? 0) + listing.qty;
    const prevCost = prevInv ? prevInv.qty * prevInv.avgCost : 0;
    const addCost = listing.qty * (listing.origAvgCost ?? listing.unitPrice);
    const prevPur = prevInv ? prevInv.qty * (prevInv.purity ?? 1) : 0;
    return pushBulkLog(
      {
        ...state,
        inventory: {
          ...state.inventory,
          [listing.commodityId]: {
            qty: nextQty,
            avgCost: Math.round((prevCost + addCost) / Math.max(1, nextQty)),
            purity: Number(((prevPur + listing.qty * listing.purity) / Math.max(1, nextQty)).toFixed(3)),
          },
        },
        bulkMarket: { ...bm, globalListings: remaining },
      },
      'info',
      `تم إلغاء عرض البيع وإعادة ${listing.qty} ${item.nameAr} إلى شنطتك.`,
      `Cancelled Cartel Sell Order and returned ${listing.qty}x ${item.nameEn} to Pocket Cargo.`
    );
  }

  const refSalvageUnit = Math.min(
    listing.unitPrice,
    Math.max(item.basePrice, safeNonNeg(listing.origAvgCost, item.basePrice) * 1.4)
  );
  const salvage = Math.round(listing.qty * refSalvageUnit * GLOBAL_BULK_CONFIG.expiryLiquidationRatio);
  let next: GameState = {
    ...state,
    dirtyCash: safeNonNeg(state.dirtyCash) + salvage,
    bulkMarket: { ...bm, globalListings: remaining },
  };
  next = recordLedger(next, {
    category: 'trade',
    kind: 'bulk_cancel_salvage',
    cityId: listing.originCityId,
    itemId: listing.commodityId,
    qty: listing.qty,
    cashDelta: salvage,
    titleAr: `تصفية إلغاء شحنة: ${listing.qty} ${item.nameAr}`,
    titleEn: `Bulk Cancel Salvage: ${listing.qty}x ${item.nameEn}`,
    detailAr: `تصفية 65% (+$${formatUsd(salvage)}) لعدم توفر مساحة بالمخزن أو الشنطة`,
    detailEn: `Liquidated at 65% (+$${formatUsd(salvage)}) due to no Stash/Cargo space`,
    severity: 'warn',
  });
  return pushBulkLog(
    next,
    'warn',
    `تم إلغاء عرض البيع وتصفيته بـ 65% ($${formatUsd(salvage)}) لعدم توفر مساحة بالمخزن أو الشنطة.`,
    `Cancelled Cartel Sell Order — liquidated at 65% ($${formatUsd(salvage)}) due to no Stash/Cargo capacity.`
  );
}

/** Daily Supply & Demand tick for Cartel Bulk Sell & Buy Orders (uses continuous price elasticity). */
export function processDailyGlobalBulkTick(
  state: GameState,
  actorId: string = 'player',
  pausePlayerSales: boolean = false
): GameState {
  const bm = normalizeBulkMarketState(state.bulkMarket);
  const listings = bm.globalListings || [];
  if (listings.length === 0) return state;

  let cur = state;

  for (const listing of listings) {
    if (!listing.isHuman || listing.sellerId !== actorId) continue;

    // 0. Freeze order lifetime while Laying Low (Go Dark) so players never lose days on active Cartel Bulk orders
    if (pausePlayerSales) {
      const curBm = normalizeBulkMarketState(cur.bulkMarket);
      cur = {
        ...cur,
        bulkMarket: {
          ...curBm,
          globalListings: (curBm.globalListings || []).map((l) =>
            l.id === listing.id ? { ...l, expiresDay: l.expiresDay + 1 } : l
          ),
        },
      };
      continue;
    }

    // 1. Check natural AI buyer/supplier match
    if (cur.day <= listing.expiresDay) {
      const r = nextRand(cur.prngState);
      cur = { ...cur, prngState: r.nextState };
      const side: GlobalBulkOrderSide = listing.side === 'buy' ? 'buy' : 'sell';
      const fillChance = estimateGlobalBulkFillChance(
        cur,
        listing.commodityId,
        listing.originCityId,
        listing.unitPrice,
        listing.purity,
        side
      );

      if (fillChance > 0 && r.value < fillChance) {
        if (side === 'buy') {
          cur = settleGlobalBulkBuyOrderForBuyer(cur, listing, actorId).nextState;
        } else {
          cur = settleGlobalBulkSaleForSeller(cur, listing, actorId).nextState;
        }
        continue;
      }
    }

    // 2. Check expiry -> auto-return (returns Sell stock to origin Stash or refunds 100% Buy Escrow!)
    if (cur.day >= listing.expiresDay) {
      cur = cancelGlobalBulkListing(cur, listing.id, actorId, 'expired');
    }
  }
  return cur;
}

/** Allows a player (in MP) to buy another player's active Cartel Bulk Sell Order from ANY city! */
export function buyGlobalBulkListing(
  buyerState: GameState,
  listing: GlobalBulkListing,
  buyerId: string
): { nextBuyerState: GameState; bought: boolean; totalPaid: number } {
  if (isActionCrisisLocked(buyerState) || isLayingLow(buyerState)) {
    return { nextBuyerState: buyerState, bought: false, totalPaid: 0 };
  }
  if (listing.side === 'buy' || listing.sellerId === buyerId) {
    return { nextBuyerState: buyerState, bought: false, totalPaid: 0 };
  }
  const item = COMMODITY_MAP[listing.commodityId];
  if (!item) return { nextBuyerState: buyerState, bought: false, totalPaid: 0 };

  const totalPaid = Math.round(listing.qty * listing.unitPrice);
  const availFunds =
    safeNonNeg(buyerState.dirtyCash) +
    safeNonNeg(buyerState.cleanCash) +
    safeNonNeg(buyerState.bank?.checking);
  if (availFunds < totalPaid) return { nextBuyerState: buyerState, bought: false, totalPaid: 0 };

  const unitW = Math.max(BULK_MARKET_CONFIG.minUnitWeight, item.weight);
  const needW = listing.qty * unitW;
  const localStash = buyerState.stashHouses?.[buyerState.cityId];
  const stashFreeW = localStash ? Math.max(0, safeNonNeg(localStash.capacity) - getStashUsedWeight(localStash)) : 0;
  const pocketFreeW = Math.max(0, getCargoCapacity(buyerState) - getCargoUsed(buyerState.inventory));
  if (stashFreeW + pocketFreeW + 0.001 < needW) {
    return { nextBuyerState: buyerState, bought: false, totalPaid: 0 };
  }

  let next = deductLiquidFunds(buyerState, totalPaid);
  const stored = placeContainerCargo(
    next,
    listing.commodityId,
    listing.unitPrice,
    item.weight,
    listing.qty,
    buyerState.cityId,
    listing.purity
  );
  next = {
    ...next,
    stashHouses: stored.nextStashHouses,
    inventory: stored.nextInv,
  };
  next = recordLedger(next, {
    category: 'trade',
    kind: 'bulk_container_buy',
    cityId: buyerState.cityId,
    itemId: listing.commodityId,
    qty: listing.qty,
    unitPrice: listing.unitPrice,
    cashDelta: -totalPaid,
    titleAr: `شراء حاوية من ${listing.sellerNameAr}: ${listing.qty} ${item.nameAr}`,
    titleEn: `Bought Bulk Order from ${listing.sellerNameEn}: ${listing.qty}x ${item.nameEn}`,
    detailAr: `سعر $${formatUsd(listing.unitPrice)}/وحدة • نقاء ${listing.purity.toFixed(2)}×`,
    detailEn: `$${formatUsd(listing.unitPrice)}/u • ${listing.purity.toFixed(2)}× purity`,
    severity: 'neutral',
  });
  next = pushBulkLog(
    next,
    'success',
    `اشتريت حاوية عالمية من ${listing.sellerNameAr}: +${listing.qty} ${item.nameAr} مقابل $${formatUsd(totalPaid)}.`,
    `Bought Global Container from ${listing.sellerNameEn}: +${listing.qty}x ${item.nameEn} for $${formatUsd(totalPaid)}.`
  );
  return { nextBuyerState: next, bought: true, totalPaid };
}

/** Allows a player (in MP) to sell their stock directly into another player's Cartel Bulk Buy Order! */
export function fillGlobalBulkBuyOrder(
  sellerState: GameState,
  listing: GlobalBulkListing,
  sellerActorId: string
): { nextSellerState: GameState; filled: boolean; payout: number; avgPurity: number } {
  if (isActionCrisisLocked(sellerState) || isLayingLow(sellerState)) {
    return { nextSellerState: sellerState, filled: false, payout: 0, avgPurity: 1 };
  }
  if (listing.side !== 'buy' || listing.sellerId === sellerActorId) {
    return { nextSellerState: sellerState, filled: false, payout: 0, avgPurity: 1 };
  }
  const item = COMMODITY_MAP[listing.commodityId];
  if (!item) return { nextSellerState: sellerState, filled: false, payout: 0, avgPurity: 1 };

  const localAvail = getLocalBulkAvailableQty(sellerState, listing.commodityId, {
    allowSameDayStreetStock: true,
  });
  if (localAvail < listing.qty) {
    return { nextSellerState: sellerState, filled: false, payout: 0, avgPurity: 1 };
  }

  const pull = pullExportContractStock(sellerState, listing.commodityId, item.basePrice, listing.qty);
  if (pull.pulledQty < listing.qty) {
    return { nextSellerState: sellerState, filled: false, payout: 0, avgPurity: 1 };
  }

  const avgPurity = Math.max(1, roundTo(safeDivide(pull.weightedPuritySum, pull.pulledQty, 1), 3));
  const origCostTotal = Math.round(pull.weightedCostSum);
  const payout = Math.round(safeNonNeg(listing.escrowCash, listing.qty * listing.unitPrice));
  const realizedProfit = payout - origCostTotal;

  let next: GameState = {
    ...sellerState,
    dirtyCash: safeNonNeg(sellerState.dirtyCash) + payout,
    assets: pull.nextAssets,
    stashHouses: pull.nextStashHouses,
    inventory: pull.nextInv,
  };
  next = recordLedger(
    next,
    {
      category: 'trade',
      kind: 'bulk_contract_sell',
      cityId: sellerState.cityId,
      itemId: listing.commodityId,
      qty: listing.qty,
      unitPrice: listing.unitPrice,
      cashDelta: payout,
      profit: realizedProfit,
      titleAr: `توريد لطلب شراء ${listing.sellerNameAr}: ${listing.qty} ${item.nameAr}`,
      titleEn: `Filled ${listing.sellerNameEn}'s Buy Order: ${listing.qty}x ${item.nameEn}`,
      detailAr: `سعر $${formatUsd(listing.unitPrice)}/وحدة • الإجمالي +$${formatUsd(payout)}`,
      detailEn: `$${formatUsd(listing.unitPrice)}/u • Total +$${formatUsd(payout)}`,
      severity: 'positive',
    },
    { totalTradeRevenue: payout, totalRealizedProfit: realizedProfit }
  );
  next = pushBulkLog(
    next,
    'success',
    `بعت ${listing.qty} ${item.nameAr} لطلب شراء ${listing.sellerNameAr} مقابل +$${formatUsd(payout)}!`,
    `Sold ${listing.qty}x ${item.nameEn} into ${listing.sellerNameEn}'s Buy Order for +$${formatUsd(payout)}!`
  );
  return { nextSellerState: next, filled: true, payout, avgPurity };
}
