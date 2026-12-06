import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { COMMODITY_MAP, getCommodityCityPriceMult } from '../data/commodities';
import {
  COMBAT_RANKS,
  ENFORCER_TIERS,
  WEAPON_CATALOG,
  normalizeGangState,
} from '../data/upgrades';
import {
  BulkMarketState,
  BulkTender,
  BulkTenderKind,
  GameState,
  PagerMessage,
} from './types';
import { nextRand } from './prng';
import { applyTradeSaturation, getCargoCapacity, getCargoUsed } from './market';
import { getAvailableEnforcers } from './assets';
import { getCityMarketEventModifiers } from './worldEvents';
import { getStashUsedWeight } from './economy';
import { isLayingLow } from './heatOps';
import { applyMarketShareGain } from './monopoly';
import { recordLedger } from './ledger';
import { awardReputation, normalizeReputationState } from './reputation';
import { getPlayerUnderworldAlignment, shiftUnderworldRep } from './underworld';
import { addWantedPoints, getAgencySuppression } from './wanted';

export const BULK_MARKET_CONFIG = {
  refreshIntervalDays: 3,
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
};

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

export function createInitialBulkMarket(): BulkMarketState {
  return {
    tenders: [],
    lastRefreshDay: 0,
    completedCount: 0,
    manualRefreshCooldownUntil: 1,
    dailyExecutedDay: 0,
    dailyExecutedCount: 0,
  };
}

export function normalizeBulkMarketState(
  b?: Partial<BulkMarketState> | null
): BulkMarketState {
  if (!b || typeof b !== 'object') return createInitialBulkMarket();
  const tenders: BulkTender[] = [];
  if (Array.isArray(b.tenders)) {
    for (const t of b.tenders) {
      if (tenders.length >= 8) break;
      if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !t.id.trim()) continue;
      if (t.kind !== 'buy_container' && t.kind !== 'sell_contract') continue;
      if (typeof t.commodityId !== 'string' || !COMMODITY_MAP[t.commodityId]) continue;
      if (typeof t.cityId !== 'string' || !CITY_MAP[t.cityId]) continue;
      const rawQty = Number(t.qty);
      const rawUnit = Number(t.unitPrice);
      if (!Number.isFinite(rawQty) || rawQty < 1 || !Number.isFinite(rawUnit) || rawUnit < 1) continue;
      const qty = Math.max(1, Math.min(5_000, Math.floor(rawQty)));
      const unitPrice = Math.max(1, Math.min(1_000_000, Math.round(rawUnit)));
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
        minRank: Number.isFinite(minR) ? Math.max(1, Math.min(10, Math.floor(minR))) : 3,
        recommendedEscortFp: Number.isFinite(recFp) ? Math.max(0, Math.min(5_000, Math.round(recFp))) : 150,
        baseRiskPct: Number.isFinite(risk) ? Math.max(2, Math.min(60, Math.round(risk))) : 18,
        expiresDay: Math.max(1, Math.floor(Number(t.expiresDay) || 1)),
        sponsorNameAr: typeof t.sponsorNameAr === 'string' && t.sponsorNameAr.trim() ? t.sponsorNameAr.slice(0, 120) : 'كارتل شحن',
        sponsorNameEn: typeof t.sponsorNameEn === 'string' && t.sponsorNameEn.trim() ? t.sponsorNameEn.slice(0, 120) : 'Cartel Freight',
      });
    }
  }
  return {
    tenders,
    lastRefreshDay: Math.max(0, Math.floor(Number(b.lastRefreshDay) || 0)),
    completedCount: Math.max(0, Math.floor(Number(b.completedCount) || 0)),
    manualRefreshCooldownUntil: Math.max(1, Math.floor(Number(b.manualRefreshCooldownUntil) || 1)),
    dailyExecutedDay: Math.max(0, Math.floor(Number(b.dailyExecutedDay) || 0)),
    dailyExecutedCount: Math.max(0, Math.floor(Number(b.dailyExecutedCount) || 0)),
  };
}

/**
 * Estimates free (non-garrisoned) syndicate combat firepower available to escort a Bulk Convoy.
 * Gives endgame armies and heavy weapons a continuous, profitable economic role.
 */
export function estimateConvoyEscortFp(state: GameState): number {
  const norm = normalizeGangState(state.gang);
  const totalEnf = norm.enforcers;
  if (totalEnf <= 0) return 0;
  const freeEnf = getAvailableEnforcers(state);
  if (freeEnf <= 0) return 0;

  const freeRatio = Math.min(1, freeEnf / totalEnf);
  const tierIdx = Math.max(0, Math.min(ENFORCER_TIERS.length - 1, (norm.enforcerTier || 1) - 1));
  const tierMult = ENFORCER_TIERS[tierIdx].multiplier;

  let baseFp = 0;
  for (const r of COMBAT_RANKS) {
    baseFp += (norm.combatUnits[r.id] || 0) * r.baseFirepower;
  }
  let weaponFp = 0;
  let slotsLeft = totalEnf;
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
    weaponFp += readyCount * w.firepower * condMult * 0.65;
    slotsLeft -= readyCount;
  }
  return Math.round((baseFp + weaponFp) * freeRatio * tierMult);
}

/** Counts total available units of a commodity across Pocket + Local Stash + Local Production Assets. */
export function getLocalBulkAvailableQty(state: GameState, commodityId: string): number {
  const pocket = state.inventory[commodityId]?.qty ?? 0;
  const stash = state.stashHouses?.[state.cityId]?.items?.[commodityId]?.qty ?? 0;
  // P1-05 Anti-Exploit: Exclude units bought off the street in this city today from immediate export flip
  const boughtToday = Math.max(0, state.streetBoughtToday?.[commodityId] ?? 0);
  const eligibleStreetStock = Math.max(0, pocket + stash - boughtToday);
  const assetsQty = (state.assets || [])
    .filter((a) => a.cityId === state.cityId && a.commodityId === commodityId && a.sealedDaysLeft <= 0)
    .reduce((sum, a) => sum + (a.storedQty || 0), 0);
  return eligibleStreetStock + assetsQty;
}

export function refreshBulkTenders(state: GameState, force: boolean = false): GameState {
  const cur = normalizeBulkMarketState(state.bulkMarket);
  const active = cur.tenders.filter((t) => t.expiresDay >= state.day);
  const dueForRefresh =
    force ||
    active.length < 3 ||
    state.day - cur.lastRefreshDay >= BULK_MARKET_CONFIG.refreshIntervalDays;

  if (!dueForRefresh) {
    return active.length === cur.tenders.length
      ? state
      : { ...state, bulkMarket: { ...cur, tenders: active } };
  }

  let rng = state.prngState;
  const generated: BulkTender[] = [];
  const cityHubMatch = BULK_HUB_SPECS.find((h) => h.cityId === state.cityId);

  // Build 4 fresh tenders: 2 in player's current city (for immediate utility) + 2 major global hubs
  // Includes 1 exclusive VIP Bulk Tender (The Patron +875 / The Untouchable +1300, or Rank 8+)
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
    const r1 = nextRand(rng);
    rng = r1.nextState;
    const r2 = nextRand(rng);
    rng = r2.nextState;
    const r3 = nextRand(rng);
    rng = r3.nextState;

    // Anti-Exploit: Never pair a buy_container & sell_contract for the exact same commodity in the same city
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

    // City-anchored Bulk pricing coupled to live Street Thirst, Saturation & Global Events (bounded)
    const hubCity = CITY_MAP[sl.hub.cityId];
    const localMult = hubCity ? getCommodityCityPriceMult(hubCity, commId) : 1.0;
    const localRef = item.basePrice * localMult;
    const cityThirst = state.thirst?.[sl.hub.cityId]?.[commId] ?? 0;
    const citySat = state.saturation?.[sl.hub.cityId]?.[commId] ?? 0;
    const evMod = getCityMarketEventModifiers(state.mapEvents, sl.hub.cityId, commId);

    let liveMarketMult = 1.0;
    if (sl.kind === 'sell_contract') {
      if (cityThirst >= 45 || evMod.priceMult > 1.1) {
        liveMarketMult *= Math.min(1.18, 1 + (cityThirst >= 45 ? 0.12 : 0) + (evMod.priceMult > 1.1 ? 0.08 : 0));
      }
      if (citySat >= 0.35) {
        liveMarketMult *= 0.85;
      }
    } else {
      if (evMod.priceMult < 0.85) {
        liveMarketMult *= 0.88;
      } else if (cityThirst >= 55) {
        liveMarketMult *= 1.1;
      }
    }

    const unitPrice =
      sl.kind === 'buy_container'
        ? Math.max(5, Math.round(localRef * liveMarketMult * (0.82 + r3.value * 0.08))) // -10%..-18% container discount off local market
        : Math.max(5, Math.round(localRef * liveMarketMult * (sl.vipOnly ? 1.24 + r3.value * 0.1 : 1.1 + r3.value * 0.1))); // +10%..+34% export premium over local market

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
      qty: Math.max(40, qty),
      unitPrice,
      vipOnly: sl.vipOnly,
      minRank: sl.vipOnly ? 6 : BULK_MARKET_CONFIG.standardMinRank,
      recommendedEscortFp,
      baseRiskPct,
      expiresDay: state.day + BULK_MARKET_CONFIG.tenderLifetimeDays,
      sponsorNameAr: sl.hub.sponsorAr,
      sponsorNameEn: sl.hub.sponsorEn,
    });
  }

  return {
    ...state,
    prngState: rng,
    bulkMarket: {
      ...cur,
      tenders: generated,
      lastRefreshDay: state.day,
    },
  };
}

/**
 * Player-triggered manual Bulk Market refresh (Anti-Exploit Hardened):
 * - Free if the board is empty (0 active tenders); otherwise requires $8,000 Broker Retainer Fee
 * - Enforces a strict 2-day manual refresh cooldown to prevent infinite cherry-picking.
 */
export function manualRefreshBulkTenders(state: GameState): GameState {
  if (
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending ||
    isLayingLow(state)
  ) {
    return state;
  }
  const bm = normalizeBulkMarketState(state.bulkMarket);
  const activeCount = bm.tenders.filter((t) => t.expiresDay >= state.day).length;
  if (activeCount > 0 && state.day < (bm.manualRefreshCooldownUntil ?? 1)) {
    return state;
  }
  const fee = activeCount === 0 ? 0 : BULK_MARKET_CONFIG.manualRefreshFee;
  const totalLiquid = state.dirtyCash + state.cleanCash + state.bank.checking;
  if (fee > 0 && totalLiquid < fee) {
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
        titleAr: `تحديث عقود الكارتيل (-$${fee.toLocaleString()})`,
        titleEn: `Refreshed Cartel Bulk Board (-$${fee.toLocaleString()})`,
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
  const isBlocked = Boolean(
    state.gameOver ||
      state.activeRaid ||
      state.activeTrial ||
      state.council?.electionPending ||
      isLayingLow(state)
  );

  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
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
  const totalValue = Math.round(tender.qty * tender.unitPrice * bonusMult);

  // Convoy Escort Risk Mitigation (up to -75% from Escort FP, plus Infamous deterrence & DEA mole cover)
  const escortCoverage =
    useEscort && tender.recommendedEscortFp > 0
      ? Math.min(1, escortFp / tender.recommendedEscortFp)
      : 0;
  const escortMitigation = escortCoverage * 0.75;
  const infamousMitigation =
    uw.isApexInfamy ? BULK_MARKET_CONFIG.infamousAmbushDeterrence : 0;
  const deaMoleSupp = getAgencySuppression(state, 'customs_dea');

  const rawRisk =
    tender.baseRiskPct *
    diff.warAggressionMult *
    (1 - escortMitigation) *
    (1 - infamousMitigation) *
    (1 - deaMoleSupp);
  const effectiveRiskPct = Math.max(2, Math.min(65, Math.round(rawRisk)));

  const localAvailableQty = getLocalBulkAvailableQty(state, tender.commodityId);
  const localStash = state.stashHouses?.[state.cityId];
  const unitWeight = Math.max(0.05, item?.weight ?? 1);
  const stashFreeW = localStash
    ? Math.max(0, localStash.capacity - getStashUsedWeight(localStash))
    : 0;
  const pocketFreeW = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));
  const maxUnitFit = Math.floor(stashFreeW / unitWeight) + Math.floor(pocketFreeW / unitWeight);
  const freeStorageWeight = Math.round(maxUnitFit * unitWeight * 10) / 10;
  const requiredWeight = Math.round(tender.qty * unitWeight * 10) / 10;

  const totalLiquid = state.dirtyCash + state.cleanCash + state.bank.checking;
  const bm = normalizeBulkMarketState(state.bulkMarket);
  const todayDone = bm.dailyExecutedDay === state.day ? (bm.dailyExecutedCount ?? 0) : 0;
  const vipEligible =
    uw.vipContractsUnlocked || rep.rank >= BULK_MARKET_CONFIG.vipFallbackMinRank;

  let lockReasonAr = '';
  let lockReasonEn = '';

  if (isBlocked) {
    lockReasonAr = 'غير متاح أثناء الأزمات أو الاختفاء.';
    lockReasonEn = 'Unavailable during crises or Go Dark.';
  } else if (todayDone >= BULK_MARKET_CONFIG.maxDailyContracts) {
    lockReasonAr = `بلغت الحد اليومي لعقود الحاويات (${BULK_MARKET_CONFIG.maxDailyContracts}/يوم).`;
    lockReasonEn = `Daily container contract quota reached (${BULK_MARKET_CONFIG.maxDailyContracts}/day).`;
  } else if (state.cityId !== tender.cityId) {
    const c = CITY_MAP[tender.cityId];
    lockReasonAr = `سافر إلى ${c?.nameAr || tender.cityId} لتنفيذ العقد.`;
    lockReasonEn = `Travel to ${c?.nameEn || tender.cityId} to execute.`;
  } else if (tender.vipOnly && state.day < (state.warfare?.sanctionedUntilDay ?? 0)) {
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
      lockReasonAr = `رصيد غير كافٍ ($${(totalValue + escortFee).toLocaleString()}).`;
      lockReasonEn = `Insufficient funds ($${(totalValue + escortFee).toLocaleString()}).`;
    } else if (maxUnitFit < tender.qty) {
      lockReasonAr = `المساحة غير كافية (${freeStorageWeight}/${requiredWeight}w — افتح مخزنًا محليًا).`;
      lockReasonEn = `Insufficient space (${freeStorageWeight}/${requiredWeight}w — open a local Stash).`;
    }
  } else {
    if (localAvailableQty < tender.qty) {
      lockReasonAr = `الكمية المحلية غير كافية (${localAvailableQty}/${tender.qty} بين المصانع والمخزن والشنطة).`;
      lockReasonEn = `Insufficient local stock (${localAvailableQty}/${tender.qty} across Assets/Stash/Cargo).`;
    } else if (escortFee > 0 && totalLiquid < escortFee) {
      lockReasonAr = `تحتاج $${escortFee.toLocaleString()} لتمويل القافلة.`;
      lockReasonEn = `Need $${escortFee.toLocaleString()} to fund Convoy Escort.`;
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
    ].slice(0, 60),
  };
}

function deductLiquidFunds(state: GameState, amount: number): GameState {
  let rem = Math.max(0, amount);
  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  let checking = state.bank.checking;
  const d = Math.min(dirtyCash, rem);
  dirtyCash -= d;
  rem -= d;
  const c = Math.min(cleanCash, rem);
  cleanCash -= c;
  rem -= c;
  if (rem > 0) checking = Math.max(0, checking - rem);
  return { ...state, dirtyCash, cleanCash, bank: { ...state.bank, checking } };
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

  let next: GameState = {
    ...state,
    prngState: r.nextState,
    bulkMarket: {
      ...bm,
      tenders: remainingTenders,
      completedCount: bm.completedCount + 1,
      dailyExecutedDay: state.day,
      dailyExecutedCount:
        (bm.dailyExecutedDay === state.day ? (bm.dailyExecutedCount ?? 0) : 0) + 1,
    },
  };

  if (tender.kind === 'buy_container') {
    const totalOutlay = preview.totalValue + preview.escortFee;
    next = deductLiquidFunds(next, totalOutlay);
    const deliveredQty = intercepted ? Math.max(1, Math.round(tender.qty * 0.7)) : tender.qty;
    const lostQty = tender.qty - deliveredQty;

    // Route container into local Stash House first, overflow into pocket cargo
    let toPlace = deliveredQty;
    const nextStashHouses = { ...(next.stashHouses || {}) };
    const localStash = nextStashHouses[state.cityId];
    if (localStash && toPlace > 0) {
      const freeW = Math.max(0, localStash.capacity - getStashUsedWeight(localStash));
      const fitStash = Math.min(toPlace, Math.floor(freeW / item.weight));
      if (fitStash > 0) {
        const prevSt = localStash.items[tender.commodityId] || {
          qty: 0,
          avgCost: tender.unitPrice,
          purity: 1,
          dripEnabled: false,
        };
        const newQty = prevSt.qty + fitStash;
        const newAvg = Math.round(
          (prevSt.qty * prevSt.avgCost + fitStash * tender.unitPrice) / newQty
        );
        const newPur = Number(
          ((prevSt.qty * (prevSt.purity ?? 1) + fitStash * 1) / newQty).toFixed(3)
        );
        nextStashHouses[state.cityId] = {
          ...localStash,
          items: {
            ...localStash.items,
            [tender.commodityId]: {
              ...prevSt,
              qty: newQty,
              avgCost: newAvg,
              purity: newPur,
            },
          },
        };
        toPlace -= fitStash;
      }
    }

    const nextInv = { ...next.inventory };
    if (toPlace > 0) {
      const pocketFreeW = Math.max(0, getCargoCapacity(next) - getCargoUsed(nextInv));
      const safePocketUnits = Math.min(toPlace, Math.floor(pocketFreeW / Math.max(0.05, item.weight)));
      if (safePocketUnits > 0) {
        const prevInv = nextInv[tender.commodityId] || {
          qty: 0,
          avgCost: tender.unitPrice,
          purity: 1,
        };
        const newQty = prevInv.qty + safePocketUnits;
        const newAvg = Math.round(
          (prevInv.qty * prevInv.avgCost + safePocketUnits * tender.unitPrice) / newQty
        );
        const newPur = Number(
          ((prevInv.qty * (prevInv.purity ?? 1) + safePocketUnits * 1) / newQty).toFixed(3)
        );
        nextInv[tender.commodityId] = { qty: newQty, avgCost: newAvg, purity: newPur };
      }
    }


    const bulkDiff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
    const cleanBuyHeat = Math.min(
      14,
      Math.max(
        3,
        Math.round(
          (2.2 + Math.log10(1 + totalOutlay / 25_000) * 3.0) *
            Math.max(0.7, item.heatFactor) *
            bulkDiff.heatGainMult *
            10
        ) / 10
      )
    );
    const heatGain = intercepted ? Math.min(26, Math.round((cleanBuyHeat * 1.9 + 6) * 10) / 10) : cleanBuyHeat;
    // P1-05 Anti-Exploit: Container import floods local street buyers (demand -> 0 + saturation) so you cannot immediately flip -18% containers on local street!
    const nextBuyPrices = next.prices[tender.commodityId]
      ? {
          ...next.prices,
          [tender.commodityId]: {
            ...next.prices[tender.commodityId],
            demand: 0,
          },
        }
      : next.prices;
    const nextBuySat = applyTradeSaturation(
      next.saturation,
      state.cityId,
      tender.commodityId,
      Math.round(deliveredQty * 0.6)
    );
    next = {
      ...next,
      stashHouses: nextStashHouses,
      inventory: nextInv,
      prices: nextBuyPrices,
      saturation: nextBuySat,
      heat: Math.min(100, Math.round((next.heat + heatGain) * 10) / 10),
    };
    const prevWpBuy = next.wanted?.points ?? 0;
    if (intercepted) {
      next = addWantedPoints(next, Math.round(75 * bulkDiff.wantedGainMult), {
        frontCoverApplies: true,
        godfatherApplies: true,
        actorId,
        agency: 'customs_dea',
      });
    } else {
      next = shiftUnderworldRep(
        next,
        25,
        `استلام حاوية كارتيل نظيفة (${deliveredQty} ${item.nameAr})`,
        `Clean Cartel container import (${deliveredQty}x ${item.nameEn})`
      );
      next = awardReputation(
        next,
        25,
        `صفقة حاوية كارتيل (${deliveredQty} ${item.nameAr})`,
        `Cartel Container Import (${deliveredQty}x ${item.nameEn})`,
        { actorId }
      );
    }
    const wpAddedBuy = Math.max(0, (next.wanted?.points ?? 0) - prevWpBuy);

    next = pushBulkLog(
      next,
      intercepted ? 'warn' : 'success',
      intercepted
        ? `كمين على القافلة! تم إنقاذ ${deliveredQty} ${item.nameAr} وفقدان ${lostQty} (+${heatGain}% Heat${wpAddedBuy > 0 ? ` / +${wpAddedBuy} WP` : ''}).`
        : `نجحت شحنة الحاوية! استلمت ${deliveredQty} ${item.nameAr} بسعر $${tender.unitPrice.toLocaleString()}/وحدة.`,
      intercepted
        ? `Convoy Ambush! Salvaged ${deliveredQty}x ${item.nameEn}, lost ${lostQty} (+${heatGain}% Heat${wpAddedBuy > 0 ? ` / +${wpAddedBuy} WP` : ''}).`
        : `Container Delivered! Received ${deliveredQty}x ${item.nameEn} @ $${tender.unitPrice.toLocaleString()}/u.`
    );
    next = recordLedger(
      next,
      {
        category: 'trade',
        kind: 'bulk_container_buy',
        cityId: state.cityId,
        itemId: tender.commodityId,
        qty: deliveredQty,
        unitPrice: tender.unitPrice,
        cashDelta: -totalOutlay,
        heatDelta: heatGain,
        titleAr: `حاوية توريد كارتيل: +${deliveredQty} ${item.nameAr}`,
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
    return next;
  }

  // sell_contract: Pull seamlessly from Local Assets -> Local Stash -> Pocket Cargo
  if (preview.escortFee > 0) {
    next = deductLiquidFunds(next, preview.escortFee);
  }
  let needed = tender.qty;
  let weightedPuritySum = 0;
  let weightedCostSum = 0;

  // 1) Pull from local Production Assets first (direct factory-to-container exit!)
  const nextAssets = (next.assets || []).map((a) => {
    if (
      needed <= 0 ||
      a.cityId !== state.cityId ||
      a.commodityId !== tender.commodityId ||
      a.sealedDaysLeft > 0 ||
      a.storedQty <= 0
    ) {
      return a;
    }
    const take = Math.min(needed, a.storedQty);
    needed -= take;
    weightedPuritySum += take * (a.storedPurity || 1);
    weightedCostSum += take * (a.storedAvgCost || item.basePrice);
    return { ...a, storedQty: a.storedQty - take };
  });

  // 2) Pull from local Stash House
  const nextStashHouses = { ...(next.stashHouses || {}) };
  const localStash = nextStashHouses[state.cityId];
  if (needed > 0 && localStash && localStash.items[tender.commodityId]?.qty > 0) {
    const stItem = localStash.items[tender.commodityId];
    const take = Math.min(needed, stItem.qty);
    needed -= take;
    weightedPuritySum += take * (stItem.purity ?? 1);
    weightedCostSum += take * (stItem.avgCost || item.basePrice);
    const nextItems = { ...localStash.items };
    if (stItem.qty - take <= 0) delete nextItems[tender.commodityId];
    else nextItems[tender.commodityId] = { ...stItem, qty: stItem.qty - take };
    nextStashHouses[state.cityId] = { ...localStash, items: nextItems };
  }

  // 3) Pull remaining from Pocket Cargo
  const nextInv = { ...next.inventory };
  if (needed > 0 && nextInv[tender.commodityId]?.qty > 0) {
    const invItem = nextInv[tender.commodityId];
    const take = Math.min(needed, invItem.qty);
    needed -= take;
    weightedPuritySum += take * (invItem.purity ?? 1);
    weightedCostSum += take * (invItem.avgCost || item.basePrice);
    if (invItem.qty - take <= 0) delete nextInv[tender.commodityId];
    else nextInv[tender.commodityId] = { ...invItem, qty: invItem.qty - take };
  }

  const avgPurity = Math.max(1, weightedPuritySum / Math.max(1, tender.qty));
  const grossPayout = Math.round(preview.totalValue * Math.min(1.4, avgPurity));
  const finalPayout = intercepted ? Math.round(grossPayout * 0.72) : grossPayout;
  const realizedProfit = finalPayout - Math.round(weightedCostSum) - preview.escortFee;
  const sellBulkDiff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const cleanSellHeat = Math.min(
    15,
    Math.max(
      3.5,
      Math.round(
        (2.5 + Math.log10(1 + finalPayout / 25_000) * 3.2) *
          Math.max(0.7, item.heatFactor) *
          sellBulkDiff.heatGainMult *
          10
      ) / 10
    )
  );
  const heatGain = intercepted ? Math.min(28, Math.round((cleanSellHeat * 1.9 + 6) * 10) / 10) : cleanSellHeat;

  const bulkShareGain = Math.min(15, Math.max(3, Math.round(tender.qty / 14)));
  next = {
    ...next,
    assets: nextAssets,
    stashHouses: nextStashHouses,
    inventory: nextInv,
    marketControl: applyMarketShareGain(next.marketControl, state.cityId, tender.commodityId, actorId, bulkShareGain),
    dirtyCash: next.dirtyCash + finalPayout,
    heat: Math.min(100, Math.round((next.heat + heatGain) * 10) / 10),
  };

  const prevWpSell = next.wanted?.points ?? 0;
  if (intercepted) {
    next = addWantedPoints(next, Math.round(95 * DIFFICULTY_CONFIGS[state.difficulty || 'medium'].wantedGainMult), {
      frontCoverApplies: true,
      godfatherApplies: true,
      actorId,
      agency: 'customs_dea',
    });
  } else {
    next = shiftUnderworldRep(
      next,
      tender.vipOnly ? 75 : 45,
      `تنفيذ عقد تصدير حاويات (${tender.qty} ${item.nameAr})`,
      `Fulfilled Cartel Export Contract (${tender.qty}x ${item.nameEn})`
    );
    next = awardReputation(
      next,
      tender.vipOnly ? 65 : 35,
      `إتمام عقد كميات كارتيل (${tender.qty} ${item.nameAr})`,
      `Completed Cartel Bulk Contract (${tender.qty}x ${item.nameEn})`,
      { actorId }
    );
  }
  const wpAddedSell = Math.max(0, (next.wanted?.points ?? 0) - prevWpSell);

  next = pushBulkLog(
    next,
    intercepted ? 'warn' : 'success',
    intercepted
      ? `تم اعتراض جزء من قافلة التصدير! استلمت $${finalPayout.toLocaleString()} فقط (+${heatGain}% Heat${wpAddedSell > 0 ? ` / +${wpAddedSell} WP` : ''}).`
      : `عقد تصدير ناجح! شحنت ${tender.qty} ${item.nameAr} (نقاء ${avgPurity.toFixed(2)}×) وحققت $${finalPayout.toLocaleString()}.`,
    intercepted
      ? `Export Convoy Partially Intercepted! Collected $${finalPayout.toLocaleString()} (+${heatGain}% Heat${wpAddedSell > 0 ? ` / +${wpAddedSell} WP` : ''}).`
      : `Bulk Contract Fulfilled! Shipped ${tender.qty}x ${item.nameEn} (${avgPurity.toFixed(2)}× purity) for $${finalPayout.toLocaleString()}.`
  );
  next = recordLedger(
    next,
    {
      category: 'trade',
      kind: 'bulk_contract_sell',
      cityId: state.cityId,
      itemId: tender.commodityId,
      qty: tender.qty,
      unitPrice: tender.unitPrice,
      cashDelta: finalPayout - preview.escortFee,
      profit: realizedProfit,
      heatDelta: heatGain,
      titleAr: `عقد تصدير حاويات: ${tender.qty} ${item.nameAr}`,
      titleEn: `Cartel Bulk Export: ${tender.qty}x ${item.nameEn}`,
      detailAr: `عائد $${finalPayout.toLocaleString()} • نقاء ${avgPurity.toFixed(2)}× • ${intercepted ? 'اعتراض جزئي' : 'تسليم نظيف'}`,
      detailEn: `Payout $${finalPayout.toLocaleString()} • ${avgPurity.toFixed(2)}× purity • ${intercepted ? 'Partial ambush' : 'Clean delivery'}`,
      severity: intercepted ? 'warn' : 'positive',
    },
    { totalTradeRevenue: finalPayout, totalRealizedProfit: realizedProfit }
  );
  return next;
}
