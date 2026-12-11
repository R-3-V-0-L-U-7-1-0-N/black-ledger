import React, { useEffect, useMemo, useState } from 'react';
import {
  Crown,
  Droplets,
  EyeOff,
  Flame,
  FlaskConical,
  LayoutGrid,
  List,
  Lock,
  Package,
  Store,
  TrendingDown,
  TrendingUp,
  Warehouse,
  Zap,
} from 'lucide-react';
import { COMMODITIES, COMMODITY_MAP } from '../data/commodities';
import { CITY_MAP } from '../data/cities';
import {
  CommodityCategory,
  GameState,
  GlobalBulkOrderSide,
  Lang,
  StashItem,
  StashItemRules,
  WholesalePriceTier,
} from '../engine/types';
import {
  getCargoCapacity,
  getCargoUsed,
  getEffectiveBrokerTax,
  getHeatEffects,
  getSupplyDemandPressure,
  getSyndicateMarketAccessMult,
  getThirstPriceMultiplier,
} from '../engine/market';
import {
  BULK_MARKET_CONFIG,
  GLOBAL_BULK_CONFIG,
  estimateConvoyEscortFp,
  estimateGlobalBulkFillChance,
  getBulkPriceBounds,
  getBulkTenderPreview,
  getGlobalBulkPostPreview,
  getLocalBulkAvailableQty,
  normalizeBulkMarketState,
} from '../engine/bulkMarket';
import {
  AGRICULTURAL_COMMODITIES,
  estimateStashUnitPrice,
  getPrecursorCityPrice,
  getStashMarketPrice,
  getStashDowngradeInfo,
  getStashOpenOrUpgradeCost,
  getStashUsedWeight,
} from '../engine/economy';
import { MarketMatrixView, MarketRowData } from './MarketMatrixView';
import { isLayingLow } from '../engine/heatOps';
import {
  MONOPOLY_CONFIG,
  computeGlobalPhysicalSupply,
  getActorMarketShare,
  getLockedCategoriesInCity,
  getMarketController,
  getMonopolyPolicySellMultiplier,
  getSourceBottleneckCommodities,
} from '../engine/monopoly';
import { isWantedNoFlyActive } from '../engine/wanted';
import { formatSignedMoney } from '../utils/format';

interface Props {
  state: GameState;
  lang: Lang;
  myActorId?: string;
  onBuy: (id: string, qty: number) => void;
  onSell: (id: string, qty: number) => void;
  onOpenOrUpgradeStash?: () => void;
  onDowngradeOrCloseStash?: () => void;
  onHoardStash?: (id: string, qty: number) => void;
  onDepositStash?: (id: string, qty: number) => void;
  onWithdrawStash?: (id: string, qty: number) => void;
  onToggleDrip?: (id: string, cityId?: string) => void;
  onSetStashItemRules?: (id: string, rules: StashItemRules, cityId?: string) => void;
  onSetStashHeatBreaker?: (maxHeatPause: number | undefined, cityId?: string) => void;
  onPeakDump?: (id: string) => void;
  onBuyPrecursors?: (drums: number) => void;
  onSellPrecursors?: (drums: number) => void;
  onExecuteBulkTender?: (tenderId: string, useEscort: boolean) => void;
  onRefreshBulkTenders?: () => void;
  onPostGlobalBulk?: (
    commodityId: string,
    qty: number,
    tier: WholesalePriceTier,
    useEscort: boolean,
    opts?: { side?: GlobalBulkOrderSide; customUnitPrice?: number }
  ) => void;
  onCancelGlobalBulk?: (listingId: string) => void;
  onBuyGlobalBulk?: (listingId: string) => void;
  onFillGlobalBulkBuy?: (listingId: string) => void;
  navIntent?: { seq: number; subView?: string; focusEntityId?: string };
  onOpenHeat?: () => void;
}

const CATEGORIES: { id: 'all' | CommodityCategory; ar: string; en: string }[] = [
  { id: 'all', ar: 'الكل (20)', en: 'All (20)' },
  { id: 'cannabis', ar: 'قنب', en: 'Cannabis' },
  { id: 'pharma', ar: 'أدوية', en: 'Pharma' },
  { id: 'hallucinogens', ar: 'مهلوسات', en: 'Hallucinogens' },
  { id: 'stimulants', ar: 'منشطات', en: 'Stimulants' },
  { id: 'depressants', ar: 'مهدئات', en: 'Depressants' },
];

type SubView = 'street' | 'stash' | 'wholesale' | 'bulk';
type StreetLayout = 'classic' | 'matrix';

const LAYOUT_STORAGE_KEY = 'black_ledger_market_layout_v1';

function readInitialLayout(): StreetLayout {
  try {
    const saved = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (saved === 'matrix' || saved === 'classic') return saved;
  } catch {
    // ignore storage restriction
  }
  return 'classic';
}

export const MarketTab: React.FC<Props> = React.memo(({
  state,
  lang,
  myActorId = 'player',
  onBuy,
  onSell,
  onOpenOrUpgradeStash,
  onDowngradeOrCloseStash,
  onHoardStash,
  onDepositStash,
  onWithdrawStash,
  onToggleDrip,
  onSetStashItemRules,
  onSetStashHeatBreaker,
  onPeakDump,
  onBuyPrecursors,
  onSellPrecursors,
  onExecuteBulkTender,
  onRefreshBulkTenders,
  onPostGlobalBulk,
  onCancelGlobalBulk,
  onBuyGlobalBulk,
  onFillGlobalBulkBuy,
  navIntent,
  onOpenHeat,
}) => {
  const isAr = lang === 'ar';
  const [subView, setSubView] = useState<SubView>('street');
  const [streetLayout, setStreetLayout] = useState<StreetLayout>(readInitialLayout);
  const [filter, setFilter] = useState<'all' | CommodityCategory>('all');
  const [qtyMode, setQtyMode] = useState<number>(10);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmKey) return;
    const t = setTimeout(() => setConfirmKey(null), 4000);
    return () => clearTimeout(t);
  }, [confirmKey]);

  const handleSetLayout = (next: StreetLayout) => {
    setStreetLayout(next);
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, next);
    } catch {
      // ignore storage restriction
    }
  };

  // Custom Stash <-> Cargo transfer & Stash 2.0 Smart Orders state
  const [depositQtyMap, setDepositQtyMap] = useState<Record<string, string>>({});
  const [withdrawTargetId, setWithdrawTargetId] = useState<string | null>(null);
  const [withdrawQtyInput, setWithdrawQtyInput] = useState<string>('1');
  const [rulesTargetKey, setRulesTargetKey] = useState<string | null>(null);
  const [ruleDripMinInput, setRuleDripMinInput] = useState<string>('');
  const [ruleAutoDumpInput, setRuleAutoDumpInput] = useState<string>('');
  const [ruleReserveInput, setRuleReserveInput] = useState<string>('');
  const [ruleSpoilageGuard, setRuleSpoilageGuard] = useState<boolean>(false);

  const openRulesEditor = (cityIdKey: string, commId: string, st: StashItem) => {
    const key = `${cityIdKey}:${commId}`;
    if (rulesTargetKey === key) {
      setRulesTargetKey(null);
      return;
    }
    setRulesTargetKey(key);
    setRuleDripMinInput(st.dripMinPrice && st.dripMinPrice > 0 ? String(st.dripMinPrice) : '');
    setRuleAutoDumpInput(
      st.autoPeakDumpPrice && st.autoPeakDumpPrice > 0 ? String(st.autoPeakDumpPrice) : ''
    );
    setRuleReserveInput(st.reserveQty && st.reserveQty > 0 ? String(st.reserveQty) : '');
    setRuleSpoilageGuard(Boolean(st.spoilageGuard));
  };

  const commitRulesEditor = (cityIdKey: string, commId: string) => {
    if (!onSetStashItemRules) return;
    const parseOpt = (raw: string) => {
      const n = Math.floor(Number(raw) || 0);
      return n > 0 ? n : undefined;
    };
    onSetStashItemRules(
      commId,
      {
        dripMinPrice: parseOpt(ruleDripMinInput),
        autoPeakDumpPrice: parseOpt(ruleAutoDumpInput),
        reserveQty: parseOpt(ruleReserveInput),
        spoilageGuard: ruleSpoilageGuard,
      },
      cityIdKey
    );
    setRulesTargetKey(null);
  };

  // Cartel Bulk 2.0 Unified Order Book state
  const [useBulkEscort, setUseBulkEscort] = useState<boolean>(true);
  const [globalOrderSide, setGlobalOrderSide] = useState<GlobalBulkOrderSide>('sell');
  const [globalPostItem, setGlobalPostItem] = useState<string>('weed');
  const [globalPostQty, setGlobalPostQty] = useState<number>(25);
  const [globalCustomPriceInput, setGlobalCustomPriceInput] = useState<string>('');

  useEffect(() => {
    if (!navIntent?.subView) return;
    const raw = navIntent.subView;
    const t = window.setTimeout(() => {
      if (raw === 'bulk' || raw === 'wholesale') {
        setSubView('bulk');
      } else if (raw === 'street' || raw === 'stash') {
        setSubView(raw);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [navIntent]);

  const totalCash = state.dirtyCash + state.cleanCash;
  const totalWithChecking = totalCash + state.bank.checking;
  const freeCargo = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));
  const heatFx = getHeatEffects(state.heat);
  const effectiveBrokerTax = getEffectiveBrokerTax(state);
  const intlNoFly = heatFx.internationalBlocked || isWantedNoFlyActive(state);
  const syndicateRank = state.reputation?.rank ?? 1;
  const networkAccessMult = getSyndicateMarketAccessMult(syndicateRank);
  const bulkMarket = normalizeBulkMarketState(state.bulkMarket);
  const convoyEscortFp = estimateConvoyEscortFp(state);
  const layingLow = isLayingLow(state);
  const isCrisis = Boolean(
    state.gameOver ||
      state.activeRaid ||
      state.activeTrial ||
      state.council?.electionPending
  );

  const city = CITY_MAP[state.cityId];
  const localStash = state.stashHouses?.[state.cityId];
  const stashUsed = getStashUsedWeight(localStash);
  const stashFreeW = localStash ? Math.max(0, localStash.capacity - stashUsed) : 0;

  const stashUpgradeCost = getStashOpenOrUpgradeCost(
    state.cityId,
    localStash?.level ?? 0
  );
  const precursorPrice = getPrecursorCityPrice(state.cityId);
  const stashDown = getStashDowngradeInfo(state);

  const visible = useMemo(
    () =>
      filter === 'all'
        ? COMMODITIES
        : COMMODITIES.filter((c) => c.category === filter),
    [filter]
  );

  const physicalSupply = useMemo(() => computeGlobalPhysicalSupply(state), [state]);
  const lockedCatsInCity = useMemo(
    () => getLockedCategoriesInCity(state, state.cityId),
    [state]
  );
  const sourceBottlenecks = useMemo(() => getSourceBottleneckCommodities(state), [state]);

  // Compute row data once via useMemo for Classic Cards, Classic Table, and 5x4 Matrix
  const marketRows = useMemo<MarketRowData[]>(() => {
    const out: MarketRowData[] = [];
    for (const c of visible) {
      const p = state.prices[c.id];
      if (!p) continue;

      const stock = p.stock ?? 999;
      const demand = p.demand ?? 999;
      const status = p.status ?? 'normal';
      const thirst = p.thirst ?? state.thirst?.[state.cityId]?.[c.id] ?? 0;
      const thirstMult = getThirstPriceMultiplier(thirst);

      const inv = state.inventory[c.id];
      const ownedQty = inv?.qty ?? 0;
      const purity = inv?.purity ?? 1;

      const monEval = getMonopolyPolicySellMultiplier(
        state,
        state.cityId,
        c.id,
        thirst,
        myActorId
      );
      const policyMult = monEval.mult;
      const buySqueezeMult = Math.max(1.0, policyMult);
      const buyUnitPrice = Math.round(p.price * buySqueezeMult * (1 + effectiveBrokerTax));
      const sellUnitPrice = Math.max(
        1,
        Math.round(p.price * purity * policyMult * (1 - effectiveBrokerTax))
      );
      const diffPct = Math.round(((p.price - c.basePrice) / c.basePrice) * 100);
      const unitProfit = inv ? sellUnitPrice - inv.avgCost : 0;

      const maxAffordable = Math.floor(totalCash / Math.max(1, buyUnitPrice));
      const maxCargoFit = Math.floor(freeCargo / c.weight);
      const maxBuy = Math.max(0, Math.min(maxAffordable, maxCargoFit, stock));
      const maxSell = Math.max(0, Math.min(ownedQty, demand));

      const stashFreeW = localStash
        ? Math.max(0, localStash.capacity - stashUsed)
        : 0;
      const maxHoard = localStash
        ? Math.max(
            0,
            Math.min(maxAffordable, Math.floor(stashFreeW / c.weight), stock)
          )
        : 0;

      const myShare = getActorMarketShare(state, state.cityId, c.id, myActorId);
      const ctrlInfo = getMarketController(state, state.cityId, c.id);
      const rivalShare =
        ctrlInfo.controllerId && ctrlInfo.controllerId !== myActorId ? ctrlInfo.share : 0;

      out.push({
        c,
        p,
        stock,
        demand,
        status,
        thirst,
        thirstMult,
        inv,
        ownedQty,
        purity,
        buyUnitPrice,
        sellUnitPrice,
        diffPct,
        unitProfit,
        maxBuy,
        maxSell,
        maxHoard,
        myShare,
        isMonopoly: myShare >= MONOPOLY_CONFIG.monopolyThreshold,
        rivalShare,
      });
    }
    return out;
  }, [
    visible,
    state,
    myActorId,
    effectiveBrokerTax,
    totalCash,
    freeCargo,
    localStash,
    stashUsed,
  ]);

  return (
    <div className="space-y-3">
      {/* ================= LUXURY NOIR EXCHANGE COMMAND HERO ================= */}
      <div className="relative overflow-hidden rounded-2xl border border-amber-500/15 bl-card-elev text-xs">
        <div
          className={`pointer-events-none absolute inset-0 ${
            subView === 'bulk'
              ? 'bg-[radial-gradient(ellipse_at_top_right,_rgba(217,70,239,0.14),_transparent_58%)]'
              : subView === 'stash'
              ? 'bg-[radial-gradient(ellipse_at_top_right,_rgba(245,158,11,0.14),_transparent_58%)]'
              : subView === 'wholesale'
              ? 'bg-[radial-gradient(ellipse_at_top_right,_rgba(14,165,233,0.14),_transparent_58%)]'
              : 'bg-[radial-gradient(ellipse_at_top_right,_rgba(16,185,129,0.13),_transparent_58%)]'
          }`}
        />

        <div className="relative p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                subView === 'bulk'
                  ? 'bg-fuchsia-500/15 border-fuchsia-500/40 text-fuchsia-300'
                  : subView === 'stash'
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : subView === 'wholesale'
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              }`}
            >
              {subView === 'bulk' ? (
                <Zap className="w-5 h-5" />
              ) : subView === 'stash' ? (
                <Warehouse className="w-5 h-5" />
              ) : subView === 'wholesale' ? (
                <Package className="w-5 h-5" />
              ) : (
                <Store className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-zinc-400">
                {isAr ? 'بورصة السوق السوداء' : 'BLACK MARKET // EXCHANGE'}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <h2 className="font-display font-bold text-base sm:text-lg text-zinc-50 truncate">
                  {city ? (isAr ? city.nameAr : city.nameEn) : state.cityId}
                </h2>
                <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] text-zinc-300">
                  {isAr ? `سعة فارغة: ${Math.round(freeCargo * 10) / 10}w` : `Free: ${Math.round(freeCargo * 10) / 10}w`}
                </span>
                <span
                  title={
                    isAr
                      ? 'المعروض والطلب يمثلان قدرة وصول شبكتك اليومية في المدينة بوحدات جملة (وليس استهلاك المدينة كلها) — ويتوسع مع رتبتك والموزّعين.'
                      : 'Stock & Demand reflect your syndicate’s daily street broker access in wholesale units — expanding with Rank & Runners.'
                  }
                  className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
                >
                  {isAr
                    ? `وصول الشبكة ${networkAccessMult.toFixed(2)}× (R${syndicateRank})`
                    : `Network ${networkAccessMult.toFixed(2)}× (R${syndicateRank})`}
                </span>
                {effectiveBrokerTax > 0 && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35 text-rose-300 font-bold">
                    {isAr
                      ? `وسطاء ${Math.round(effectiveBrokerTax * 100)}%`
                      : `Broker ${Math.round(effectiveBrokerTax * 100)}%`}
                  </span>
                )}
                {lockedCatsInCity.size > 0 && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-200 font-bold inline-flex items-center gap-1">
                    <Crown className="w-3 h-3 text-amber-400" />
                    {isAr
                      ? `قفل بدائل نشط (${lockedCatsInCity.size})`
                      : `Category Lock (${lockedCatsInCity.size})`}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Precursors Quick Buy in Industrial/Port Hubs */}
          {precursorPrice && onBuyPrecursors && (
            <div data-alert-focus="market-precursors" className="flex items-center justify-between md:justify-start gap-2 bg-purple-950/35 border border-purple-500/35 px-2.5 py-1.5 rounded-xl shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <FlaskConical className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                <span className="text-purple-200 font-mono truncate">
                  {isAr ? 'سلائف:' : 'Precursors:'}{' '}
                  <strong>{state.precursors ?? 0}</strong> (${precursorPrice})
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={
                    isCrisis ||
                    (state.precursors ?? 0) >= 500 ||
                    totalWithChecking < precursorPrice * Math.min(5, 500 - (state.precursors ?? 0))
                  }
                  onClick={() => onBuyPrecursors(5)}
                  className="min-h-[30px] md:min-h-0 px-2.5 md:px-2 py-0.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-30 text-white font-bold cursor-pointer"
                >
                  +5
                </button>
                <button
                  type="button"
                  disabled={
                    isCrisis ||
                    (state.precursors ?? 0) >= 500 ||
                    totalWithChecking < precursorPrice * Math.min(20, 500 - (state.precursors ?? 0))
                  }
                  onClick={() => onBuyPrecursors(20)}
                  className="min-h-[30px] md:min-h-0 px-2.5 md:px-2 py-0.5 rounded-lg bg-purple-600/80 hover:bg-purple-500 disabled:opacity-30 text-white font-bold cursor-pointer"
                >
                  +20
                </button>
                {onSellPrecursors && (state.precursors ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (confirmKey === 'sell_prec') {
                        setConfirmKey(null);
                        onSellPrecursors(Math.min(5, state.precursors ?? 0));
                      } else {
                        setConfirmKey('sell_prec');
                      }
                    }}
                    title={
                      isAr
                        ? `بيع 5 براميل (55% = $${Math.round(precursorPrice * 0.55)}/برميل)`
                        : `Sell 5 drums (55% = $${Math.round(precursorPrice * 0.55)}/drum)`
                    }
                    className={`min-h-[30px] md:min-h-0 px-2 py-0.5 rounded-lg font-bold cursor-pointer transition ${
                      confirmKey === 'sell_prec'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-zinc-900 hover:bg-rose-950/70 text-rose-300 border border-rose-500/40'
                    }`}
                  >
                    {confirmKey === 'sell_prec'
                      ? isAr
                        ? 'تأكيد؟'
                        : 'Sure?'
                      : `-${Math.min(5, state.precursors ?? 0)}`}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Unified 3-Mode Exchange Switcher (Street | Stash | Syndicate Exchange [Local Wholesale + Global Cartel Bulk]) */}
        <div className="grid grid-cols-3 border-t border-white/[0.07] bg-zinc-900/60">
          <button
            type="button"
            onClick={() => setSubView('street')}
            className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2.5 font-bold cursor-pointer transition text-[11px] border-b-2 ${
              subView === 'street'
                ? 'bg-zinc-900 text-emerald-300 border-emerald-400'
                : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900/40'
            }`}
          >
            <Store className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isAr ? 'السوق' : 'Street'}</span>
          </button>

          <button
            type="button"
            data-tour="market-subtab-stash"
            onClick={() => setSubView('stash')}
            className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2.5 font-bold cursor-pointer transition text-[11px] border-b-2 ${
              subView === 'stash'
                ? 'bg-zinc-900 text-amber-300 border-amber-400'
                : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900/40'
            }`}
          >
            <Warehouse className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isAr ? 'المخزن' : 'Stash'}
              {localStash ? ` L${localStash.level}` : ''}
            </span>
          </button>

          <button
            type="button"
            data-tour="market-subtab-wholesale"
            data-exchange-tab="true"
            onClick={() => setSubView('bulk')}
            className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2.5 font-bold cursor-pointer transition text-[11px] border-b-2 ${
              subView === 'wholesale' || subView === 'bulk'
                ? 'bg-zinc-900 text-fuchsia-300 border-fuchsia-400'
                : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900/40'
            }`}
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isAr ? 'حاويات الكارتيل' : 'Cartel Bulk'}</span>
            <span className="font-mono text-[10px] bg-black/40 border border-white/[0.06] px-1.5 py-0.5 rounded shrink-0">
              {bulkMarket.tenders.length + (bulkMarket.globalListings?.length ?? 0)}
            </span>
          </button>
        </div>
      </div>

      {/* Active Safe House Lay-Low Banner */}
      {layingLow && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-950/45 border border-sky-500/50 text-sky-200 px-3 py-2.5 rounded-xl text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <EyeOff className="w-4 h-4 text-sky-300 shrink-0" />
            <span>
              {isAr
                ? `أنت مختبئ في المخبأ السري (متبقي ${state.heatOps?.layingLowDaysLeft} يوم): التداول في الشارع والجملة مجمّد مؤقتًا لتبريد حرارتك.`
                : `Laying Low in Safe House (${state.heatOps?.layingLowDaysLeft}d left): Street trading & wholesale deals are paused while cooling Heat.`}
            </span>
          </div>
          {onOpenHeat && (
            <button
              type="button"
              onClick={onOpenHeat}
              className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shrink-0"
            >
              {isAr ? 'إدارة الاختفاء' : 'Manage Cover'}
            </button>
          )}
        </div>
      )}

      {/* Heat / Alignment Penalty & No-Fly Banner */}
      {(effectiveBrokerTax > 0 || intlNoFly) && (
        <div className="flex items-center gap-2 bg-rose-950/40 border border-rose-500/40 text-rose-200 px-3 py-2 rounded-xl text-xs">
          <Flame className="w-4 h-4 text-rose-400 shrink-0" />
          <span>
            {isAr
              ? `${
                  effectiveBrokerTax > 0
                    ? `ضريبة الوسطاء (${Math.round(effectiveBrokerTax * 100)}% على الشراء والبيع بسبب Heat/السمعة)`
                    : 'قائمة الترقب الدولية (Wanted 3★+)'
                }${
                  intlNoFly
                    ? ' • السفر الدولي مغلق بدون جواز مزور أو رشوة!'
                    : '.'
                }`
              : `${
                  effectiveBrokerTax > 0
                    ? `Broker Risk Tax (${Math.round(effectiveBrokerTax * 100)}% on buys/sells from Heat & Alignment)`
                    : 'Airport Watchlist (Wanted 3★+)'
                }${
                  intlNoFly
                    ? ' • International flights locked without Fake Passport or Bribe!'
                    : '.'
                }`}
          </span>
        </div>
      )}

      {/* === SUB-VIEW 1: STREET MARKET === */}
      {subView === 'street' && (
        <div data-tour="market-street-panel" data-alert-focus="market-street-board" className="space-y-3">
          {/* Filters, View Switcher (Classic | Matrix) & Trade Quantity Bar */}
          <div className="flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-2 bg-zinc-950/90 border border-white/[0.08] p-2.5 md:p-3 rounded-2xl">
            <div className="flex items-center gap-1.5 overflow-x-auto bl-pill-rail md:flex-wrap pb-3 md:pb-0">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setFilter(cat.id)}
                  className={`shrink-0 min-h-[34px] md:min-h-0 px-3 md:px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition ${
                    filter === cat.id
                      ? 'bg-emerald-600 text-white font-bold'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  {isAr ? cat.ar : cat.en}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between md:justify-end gap-2 text-xs pt-1 md:pt-0 border-t border-zinc-800/70 md:border-t-0">
              {streetLayout === 'classic' && (
                <div className="flex items-center gap-1.5 flex-1 md:flex-none">
                  <span className="text-zinc-400 shrink-0">
                    {isAr ? 'الكمية:' : 'Qty:'}
                  </span>
                  <div className="grid grid-cols-4 md:flex gap-1 flex-1 md:flex-none">
                    {[1, 5, 10, 50].map((q) => (
                      <button
                        key={q}
                        onClick={() => setQtyMode(q)}
                        className={`min-h-[34px] md:min-h-0 px-2 py-1 rounded-lg md:rounded font-mono cursor-pointer transition ${
                          qtyMode === q
                            ? 'bg-amber-500 text-zinc-950 font-bold'
                            : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Classic | Matrix Layout Toggle */}
              <div className="inline-flex items-center bg-zinc-950 border border-zinc-700/80 p-0.5 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => handleSetLayout('classic')}
                  title={isAr ? 'العرض الكلاسيكي' : 'Classic Table/Cards View'}
                  className={`min-h-[30px] md:min-h-0 flex items-center gap-1 px-2.5 py-1 rounded-md font-bold text-[11px] cursor-pointer transition ${
                    streetLayout === 'classic'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <List className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'كلاسيكي' : 'Classic'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSetLayout('matrix')}
                  title={isAr ? 'لوحة المصفوفة 5×4' : '5×4 Matrix Board View'}
                  className={`min-h-[30px] md:min-h-0 flex items-center gap-1 px-2.5 py-1 rounded-md font-bold text-[11px] cursor-pointer transition ${
                    streetLayout === 'matrix'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'مصفوفة' : 'Matrix'}</span>
                </button>
              </div>
            </div>
          </div>

          {streetLayout === 'matrix' ? (
            <MarketMatrixView
              rows={marketRows}
              lang={lang}
              brokerTax={effectiveBrokerTax}
              hasLocalStash={Boolean(localStash)}
              locked={layingLow || isCrisis}
              onBuy={onBuy}
              onSell={onSell}
              onHoardStash={onHoardStash}
            />
          ) : (
            <>
          {/* ================= PHONE TRADE CARDS (< 768px) ================= */}
          <div className="md:hidden space-y-2.5">
            {marketRows.map(
              ({
                c,
                p,
                stock,
                demand,
                status,
                thirst,
                thirstMult,
                inv,
                ownedQty,
                purity,
                buyUnitPrice,
                sellUnitPrice,
                diffPct,
                unitProfit,
                maxBuy,
                maxSell,
                maxHoard,
              }) => {
                const buyBtnQty = Math.min(qtyMode, maxBuy || qtyMode);
                const sellBtnQty = Math.min(qtyMode, maxSell || qtyMode);
                const showHoard = Boolean(localStash && onHoardStash);

                return (
                  <div
                    key={c.id}
                    className={`bg-zinc-950/90 border rounded-2xl p-3.5 space-y-2.5 shadow-[0_6px_20px_rgba(0,0,0,0.35)] ${
                      ownedQty > 0
                        ? 'border-sky-500/45 shadow-[0_0_20px_rgba(14,165,233,0.08)]'
                        : status === 'crackdown'
                        ? 'border-rose-500/30 opacity-70'
                        : 'border-white/[0.08]'
                    }`}
                  >
                    {/* Card Header: Name + Badges | Price + vsAvg */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-zinc-100 flex flex-wrap items-center gap-1.5">
                          <span>{isAr ? c.nameAr : c.nameEn}</span>
                          <span className="text-[10px] font-mono text-zinc-500">
                            ({c.weight}w)
                          </span>
                          {c.id === 'fentanyl' && (
                            <span className="text-[10px] bg-rose-500/20 text-rose-400 px-1.5 py-0.5 rounded font-bold">
                              FBI
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {thirst >= 25 && (
                            <span
                              title={
                                isAr
                                  ? `مؤشر العطش: السعر ×${thirstMult.toFixed(2)}`
                                  : `Drought Thirst: Price ×${thirstMult.toFixed(2)}`
                              }
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                thirst >= 60
                                  ? 'bg-rose-500/25 text-rose-300 border-rose-500/40'
                                  : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                              }`}
                            >
                              {isAr ? `عطش ${Math.round(thirst)}%` : `Thirst ${Math.round(thirst)}%`}
                            </span>
                          )}
                          {status === 'crackdown' && (
                            <span className="text-[10px] bg-rose-600/25 text-rose-300 border border-rose-500/40 px-1.5 py-0.5 rounded">
                              {isAr ? 'حملة أمنية' : 'Crackdown'}
                            </span>
                          )}
                          {status === 'shortage' && (
                            <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded">
                              {isAr ? 'نقص حاد' : 'Shortage'}
                            </span>
                          )}
                          {status === 'surplus' && (
                            <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded">
                              {isAr ? 'فائض' : 'Surplus'}
                            </span>
                          )}
                          {(() => {
                            const mySh = getActorMarketShare(state, state.cityId, c.id, myActorId);
                            const ctrl = getMarketController(state, state.cityId, c.id);
                            if (mySh >= MONOPOLY_CONFIG.monopolyThreshold) {
                              return (
                                <span className="text-[10px] font-mono font-bold bg-amber-500/20 border border-amber-500/45 text-amber-200 px-1.5 py-0.5 rounded inline-flex items-center gap-0.5">
                                  <Crown className="w-2.5 h-2.5 text-amber-400" />
                                  {Math.round(mySh)}%
                                </span>
                              );
                            }
                            if (mySh >= 15) {
                              return (
                                <span className="text-[10px] font-mono bg-sky-500/15 border border-sky-500/35 text-sky-200 px-1.5 py-0.5 rounded">
                                  {isAr ? `حصتك ${Math.round(mySh)}%` : `Share ${Math.round(mySh)}%`}
                                </span>
                              );
                            }
                            if (ctrl.controllerId && ctrl.controllerId !== myActorId && ctrl.share >= 50) {
                              return (
                                <span className="text-[10px] font-mono bg-rose-950/60 border border-rose-500/35 text-rose-300 px-1.5 py-0.5 rounded">
                                  {isAr ? `مسيطر ${Math.round(ctrl.share)}%` : `Rival ${Math.round(ctrl.share)}%`}
                                </span>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      </div>

                      <div className="text-end font-mono shrink-0">
                        <div
                          title={
                            p.prevPrice !== p.price
                              ? isAr
                                ? `تغيّر 24 ساعة: $${p.prevPrice.toLocaleString()} ← $${p.price.toLocaleString()}`
                                : `24h Move: $${p.prevPrice.toLocaleString()} → $${p.price.toLocaleString()}`
                              : isAr
                              ? 'سعر مستقر خلال 24 ساعة'
                              : 'Stable over 24h'
                          }
                          className="flex items-center justify-end gap-1 text-base font-black text-zinc-100"
                        >
                          <span>${p.price.toLocaleString()}</span>
                          {p.trend === 'up' && (
                            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          {p.trend === 'down' && (
                            <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
                          )}
                        </div>
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            diffPct <= -15
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : diffPct >= 20
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {diffPct > 0 ? `+${diffPct}%` : `${diffPct}%`}{' '}
                          {isAr ? 'عن المتوسط' : 'vs Avg'}
                        </span>
                      </div>
                    </div>

                    {/* Compact Metrics Strip: Stock | Demand | Owned */}
                    <div className="grid grid-cols-3 gap-1.5 bg-zinc-950/80 border border-zinc-800/80 rounded-lg px-2.5 py-1.5 font-mono text-[11px]">
                      <div>
                        <span className="text-[9px] text-zinc-500 block">
                          {isAr ? 'المتاح' : 'Stock'}
                        </span>
                        <span
                          className={
                            stock === 0 ? 'text-rose-400 font-bold' : 'text-emerald-300 font-bold'
                          }
                        >
                          {stock}
                        </span>
                      </div>

                      <div>
                        <span className="text-[9px] text-zinc-500 block">
                          {isAr ? 'الطلب' : 'Demand'}
                        </span>
                        <span
                          className={
                            demand === 0 ? 'text-rose-400 font-bold' : 'text-amber-300 font-bold'
                          }
                        >
                          {demand}
                        </span>
                        {(() => {
                          const pr = getSupplyDemandPressure(stock, demand);
                          if (pr.state === 'balanced') return null;
                          return (
                            <span
                              className={`ms-1 text-[9px] font-bold ${
                                pr.state === 'deficit' ? 'text-amber-400' : 'text-sky-400'
                              }`}
                            >
                              {pr.state === 'deficit' ? '↑' : '↓'}
                            </span>
                          );
                        })()}
                      </div>

                      <div className="text-end">
                        <span className="text-[9px] text-zinc-500 block">
                          {isAr ? 'بحوزتك' : 'Owned'}
                        </span>
                        {ownedQty > 0 ? (
                          <span className="font-bold text-sky-300">
                            {ownedQty}
                            {purity > 1.01 && (
                              <span className="text-[9px] text-emerald-400 ms-0.5">
                                ({purity.toFixed(1)}x)
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-zinc-600">—</span>
                        )}
                      </div>
                    </div>

                    {/* Optional Effective Tax / Unit Profit Row */}
                    {(effectiveBrokerTax > 0 || ownedQty > 0) && (
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono px-0.5">
                        {effectiveBrokerTax > 0 ? (
                          <span className="text-rose-400">
                            {isAr ? 'ش:' : 'B:'} ${buyUnitPrice.toLocaleString()} •{' '}
                            {isAr ? 'ب:' : 'S:'} ${sellUnitPrice.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-zinc-500 truncate">
                            {isAr ? c.descAr : c.descEn}
                          </span>
                        )}

                        {ownedQty > 0 && inv && (
                          <span className="shrink-0 text-[10px]">
                            <span className="text-zinc-400">
                              {isAr ? 'متوسط' : 'Avg'} ${inv.avgCost.toLocaleString('en-US')}
                            </span>{' '}
                            <span
                              className={`font-bold ${
                                unitProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              ({formatSignedMoney(unitProfit)}/{isAr ? 'وحدة' : 'u'})
                            </span>
                          </span>
                        )}
                      </div>
                    )}

                    {layingLow ? (
                      <div className="min-h-[38px] flex items-center justify-center gap-1.5 rounded-xl bg-sky-950/40 border border-sky-500/35 text-sky-300/90 font-bold text-[11px] select-none cursor-not-allowed">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isAr ? 'مغلق أثناء الاختفاء (Go Dark)' : 'Locked (Laying Low)'}
                        </span>
                      </div>
                    ) : (
                      <>
                    {/* Action Row 1: Buy / Max / (Hoard) */}
                    <div
                      className={`grid gap-1.5 text-xs ${
                        showHoard ? 'grid-cols-3' : 'grid-cols-2'
                      }`}
                    >
                      <button
                        disabled={maxBuy <= 0}
                        onClick={() => onBuy(c.id, Math.min(qtyMode, maxBuy))}
                        className="min-h-[40px] px-2 py-1.5 rounded-xl bg-emerald-600/20 active:bg-emerald-600/40 disabled:opacity-30 disabled:cursor-not-allowed text-emerald-300 border border-emerald-500/35 font-bold cursor-pointer"
                      >
                        {isAr ? `شراء ${buyBtnQty}` : `Buy ${buyBtnQty}`}
                      </button>

                      <button
                        disabled={maxBuy <= 0}
                        onClick={() => onBuy(c.id, maxBuy)}
                        className="min-h-[40px] px-2 py-1.5 rounded-xl bg-emerald-600 active:bg-emerald-500 disabled:opacity-30 disabled:cursor-not-allowed text-white font-bold cursor-pointer"
                      >
                        {isAr
                          ? `الأقصى${maxBuy > 0 ? ` (${maxBuy})` : ''}`
                          : `Max${maxBuy > 0 ? ` (${maxBuy})` : ''}`}
                      </button>

                      {showHoard && onHoardStash && (
                        <button
                          disabled={maxHoard <= 0}
                          onClick={() => onHoardStash(c.id, maxHoard)}
                          title={
                            isAr
                              ? `شفط ${maxHoard} للمخزن السري ($${(maxHoard * buyUnitPrice).toLocaleString('en-US')})`
                              : `Hoard ${maxHoard}u to Stash ($${(maxHoard * buyUnitPrice).toLocaleString('en-US')})`
                          }
                          className="min-h-[40px] px-2 py-1.5 rounded-xl bg-purple-600/25 active:bg-purple-600/45 disabled:opacity-30 disabled:cursor-not-allowed text-purple-200 border border-purple-500/40 font-bold cursor-pointer"
                        >
                          {isAr
                            ? `تخزين${maxHoard > 0 ? ` (${maxHoard})` : ''}`
                            : `Hoard${maxHoard > 0 ? ` (${maxHoard})` : ''}`}
                        </button>
                      )}
                    </div>

                    {/* Action Row 2: Sell / Sell All (shown cleanly whenever player holds stock) */}
                    {ownedQty > 0 && (
                      <div className="grid grid-cols-2 gap-1.5 text-xs">
                        <button
                          disabled={maxSell <= 0}
                          onClick={() => onSell(c.id, Math.min(qtyMode, maxSell))}
                          className="min-h-[40px] px-2 py-1.5 rounded-xl bg-amber-500/20 active:bg-amber-500/40 disabled:opacity-30 disabled:cursor-not-allowed text-amber-300 border border-amber-500/35 font-bold cursor-pointer"
                        >
                          {isAr ? `بيع ${sellBtnQty}` : `Sell ${sellBtnQty}`}
                        </button>
                        <button
                          disabled={maxSell <= 0}
                          onClick={() => onSell(c.id, maxSell)}
                          className="min-h-[40px] px-2 py-1.5 rounded-xl bg-amber-600 active:bg-amber-500 disabled:opacity-30 disabled:cursor-not-allowed text-zinc-950 font-black cursor-pointer"
                        >
                          {isAr ? `بيع الكل (${maxSell})` : `Sell All (${maxSell})`}
                        </button>
                      </div>
                    )}
                      </>
                    )}
                  </div>
                );
              }
            )}
          </div>

          {/* ================= DESKTOP TABLE (>= 768px) ================= */}
          <div className="hidden md:block bg-zinc-950/90 border border-white/[0.08] rounded-2xl overflow-x-auto shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
            <table className="w-full text-xs text-start">
              <thead className="bg-zinc-900/80 text-zinc-400 border-b border-white/[0.07]">
                <tr>
                  <th className="p-2.5 text-start">{isAr ? 'السلعة' : 'Commodity'}</th>
                  <th className="p-2.5 text-start whitespace-nowrap">{isAr ? 'السعر' : 'Price'}</th>
                  <th className="p-2.5 text-start whitespace-nowrap">
                    {isAr ? 'المتاح / الطلب' : 'Stock / Dem'}
                  </th>
                  <th className="p-2.5 text-start whitespace-nowrap">
                    {isAr ? 'عن المتوسط' : 'vs Avg'}
                  </th>
                  <th className="p-2.5 text-start whitespace-nowrap">
                    {isAr ? 'بحوزتك' : 'Owned'}
                  </th>
                  <th className="p-2.5 text-end whitespace-nowrap">{isAr ? 'تداول' : 'Trade'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {marketRows.map(
                  ({
                    c,
                    p,
                    stock,
                    demand,
                    status,
                    thirst,
                    thirstMult,
                    inv,
                    ownedQty,
                    purity,
                    buyUnitPrice,
                    sellUnitPrice,
                    diffPct,
                    unitProfit,
                    maxBuy,
                    maxSell,
                    maxHoard,
                  }) => (
                    <tr
                      key={c.id}
                      className={`hover:bg-zinc-800/40 transition ${
                        status === 'crackdown' && ownedQty === 0 ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="p-2.5 min-w-[170px]">
                        <div className="font-bold text-zinc-100 flex flex-wrap items-center gap-1.5">
                          {isAr ? c.nameAr : c.nameEn}
                          <span className="text-[10px] font-mono text-zinc-500">
                            ({c.weight}w)
                          </span>
                          {c.id === 'fentanyl' && (
                            <span className="text-[10px] bg-rose-500/20 text-rose-400 px-1.5 py-0.5 rounded">
                              FBI
                            </span>
                          )}
                          {thirst >= 25 && (
                            <span
                              title={
                                isAr
                                  ? `مؤشر العطش: السعر ×${thirstMult.toFixed(2)}`
                                  : `Drought Thirst: Price ×${thirstMult.toFixed(2)}`
                              }
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                thirst >= 60
                                  ? 'bg-rose-500/25 text-rose-300 border-rose-500/40'
                                  : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                              }`}
                            >
                              {isAr ? `عطش ${Math.round(thirst)}%` : `Thirst ${Math.round(thirst)}%`}
                            </span>
                          )}
                          {status === 'crackdown' && (
                            <span className="text-[10px] bg-rose-600/25 text-rose-300 border border-rose-500/40 px-1.5 py-0.5 rounded">
                              {isAr ? 'حملة أمنية' : 'Crackdown'}
                            </span>
                          )}
                          {status === 'shortage' && (
                            <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded">
                              {isAr ? 'نقص حاد' : 'Shortage'}
                            </span>
                          )}
                          {status === 'surplus' && (
                            <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded">
                              {isAr ? 'فائض' : 'Surplus'}
                            </span>
                          )}
                          {(() => {
                            const mySh = getActorMarketShare(state, state.cityId, c.id, myActorId);
                            const ctrl = getMarketController(state, state.cityId, c.id);
                            const phys = physicalSupply[c.id];
                            const hasBtl = Boolean(sourceBottlenecks[c.id]);
                            return (
                              <>
                                {mySh >= MONOPOLY_CONFIG.monopolyThreshold ? (
                                  <span
                                    title={
                                      isAr
                                        ? 'احتكار محلي (75%+): سيطرة كاملة على السوق وإتاوة شارع يومية!'
                                        : 'Local Monopoly (75%+): Full local market control + daily Street Skim!'
                                    }
                                    className="text-[10px] font-mono font-bold bg-amber-500/20 border border-amber-500/45 text-amber-200 px-1.5 py-0.5 rounded inline-flex items-center gap-0.5"
                                  >
                                    <Crown className="w-2.5 h-2.5 text-amber-400" />
                                    {Math.round(mySh)}%
                                  </span>
                                ) : mySh >= 15 ? (
                                  <span className="text-[10px] font-mono bg-sky-500/15 border border-sky-500/35 text-sky-200 px-1.5 py-0.5 rounded">
                                    {isAr ? `حصتك ${Math.round(mySh)}%` : `Share ${Math.round(mySh)}%`}
                                  </span>
                                ) : ctrl.controllerId && ctrl.controllerId !== myActorId && ctrl.share >= 50 ? (
                                  <span className="text-[10px] font-mono bg-rose-950/60 border border-rose-500/35 text-rose-300 px-1.5 py-0.5 rounded">
                                    {isAr ? `نفوذ منافس ${Math.round(ctrl.share)}%` : `Rival ${Math.round(ctrl.share)}%`}
                                  </span>
                                ) : null}
                                {hasBtl && (city?.type === 'luxury' || city?.type === 'hub') && (
                                  <span className="text-[10px] font-mono bg-fuchsia-500/20 border border-fuchsia-500/40 text-fuchsia-200 px-1.5 py-0.5 rounded">
                                    {isAr ? 'احتكار منبع +10%' : 'Source Lock +10%'}
                                  </span>
                                )}
                                {phys && phys.supplyIndex <= 0.65 && (
                                  <span className="text-[10px] font-mono bg-orange-500/20 border border-orange-500/40 text-orange-200 px-1.5 py-0.5 rounded">
                                    {isAr
                                      ? `إمداد مصانع ${Math.round(phys.supplyIndex * 100)}%`
                                      : `Supply ${Math.round(phys.supplyIndex * 100)}%`}
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                        <div className="text-[11px] text-zinc-500 leading-snug">
                          {isAr ? c.descAr : c.descEn}
                        </div>
                      </td>

                      <td className="p-2.5 font-mono font-bold text-zinc-100 whitespace-nowrap">
                        <div
                          title={
                            p.prevPrice !== p.price
                              ? isAr
                                ? `تغيّر 24 ساعة: $${p.prevPrice.toLocaleString()} ← $${p.price.toLocaleString()}`
                                : `24h Move: $${p.prevPrice.toLocaleString()} → $${p.price.toLocaleString()}`
                              : isAr
                              ? 'سعر مستقر خلال 24 ساعة'
                              : 'Stable over 24h'
                          }
                          className="flex items-center gap-1"
                        >
                          ${p.price.toLocaleString()}
                          {p.trend === 'up' && (
                            <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          )}
                          {p.trend === 'down' && (
                            <TrendingDown className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          )}
                        </div>
                        {p.prevPrice !== p.price && (
                          <div className="text-[9px] text-zinc-500 font-normal leading-tight mt-0.5">
                            {isAr ? `أمس $${p.prevPrice.toLocaleString()}` : `24h $${p.prevPrice.toLocaleString()}`}
                          </div>
                        )}
                        {effectiveBrokerTax > 0 && (
                          <div className="text-[10px] text-rose-400 font-normal leading-tight mt-0.5">
                            <div>
                              {isAr ? 'ش:' : 'B:'} ${buyUnitPrice.toLocaleString()}
                            </div>
                            <div>
                              {isAr ? 'ب:' : 'S:'} ${sellUnitPrice.toLocaleString()}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="p-2.5 font-mono text-[11px] whitespace-nowrap">
                        <div
                          className={
                            stock === 0 ? 'text-rose-400 font-bold' : 'text-emerald-300'
                          }
                        >
                          {isAr ? 'متاح:' : 'In:'} {stock}
                        </div>
                        <div
                          className={
                            demand === 0 ? 'text-rose-400 font-bold' : 'text-amber-300'
                          }
                        >
                          {isAr ? 'طلب:' : 'Dem:'} {demand}
                        </div>
                        {(() => {
                          const pr = getSupplyDemandPressure(stock, demand);
                          if (pr.state === 'balanced') return null;
                          return (
                            <div
                              className={`text-[9px] font-sans font-bold mt-0.5 ${
                                pr.state === 'deficit' ? 'text-amber-400' : 'text-sky-400'
                              }`}
                            >
                              {pr.state === 'deficit'
                                ? isAr
                                  ? 'طلب > عرض'
                                  : 'High Demand'
                                : isAr
                                ? 'فائض عرض'
                                : 'Oversupply'}
                            </div>
                          );
                        })()}
                      </td>

                      <td className="p-2.5 font-mono whitespace-nowrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                            diffPct <= -15
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : diffPct >= 20
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'text-zinc-400'
                          }`}
                        >
                          {diffPct > 0 ? `+${diffPct}%` : `${diffPct}%`}
                        </span>
                      </td>

                      <td className="p-2.5 font-mono whitespace-nowrap">
                        {ownedQty > 0 ? (
                          <div>
                            <span className="font-bold text-sky-300">
                              {ownedQty}
                              {purity > 1.01 && (
                                <span className="ms-1 text-[10px] text-emerald-400">
                                  ({purity.toFixed(2)}x)
                                </span>
                              )}
                            </span>
                            {inv && (
                              <span className="block text-[10px] text-zinc-400">
                                {isAr ? 'متوسط' : 'Avg'} ${inv.avgCost.toLocaleString('en-US')}{' '}
                                <span
                                  className={unitProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}
                                >
                                  ({formatSignedMoney(unitProfit)})
                                </span>
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-zinc-600">—</span>
                        )}
                      </td>

                      <td className="p-2.5 whitespace-nowrap">
                        {layingLow ? (
                          <div className="flex justify-end">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-950/45 border border-sky-500/35 text-sky-300/85 font-bold text-[11px] select-none cursor-not-allowed">
                              <Lock className="w-3 h-3 shrink-0" />
                              {isAr ? 'مغلق (اختفاء)' : 'Locked (Go Dark)'}
                            </span>
                          </div>
                        ) : (
                        <div className="flex flex-nowrap items-center justify-end gap-1">
                          <button
                            disabled={maxBuy <= 0}
                            onClick={() => onBuy(c.id, Math.min(qtyMode, maxBuy))}
                            className="shrink-0 whitespace-nowrap px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 disabled:opacity-30 text-emerald-300 border border-emerald-500/30 font-semibold cursor-pointer"
                          >
                            {isAr
                              ? `شراء ${Math.min(qtyMode, maxBuy || qtyMode)}`
                              : `Buy ${Math.min(qtyMode, maxBuy || qtyMode)}`}
                          </button>
                          <button
                            disabled={maxBuy <= 0}
                            onClick={() => onBuy(c.id, maxBuy)}
                            className="shrink-0 whitespace-nowrap px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white font-semibold cursor-pointer"
                          >
                            {isAr ? 'الأقصى' : 'Max'}
                          </button>
                          {localStash && onHoardStash && (
                            <button
                              disabled={maxHoard <= 0}
                              onClick={() => onHoardStash(c.id, maxHoard)}
                              title={
                                isAr
                                  ? `شفط ${maxHoard} للمخزن السري ($${(maxHoard * buyUnitPrice).toLocaleString('en-US')}) لتعطيش المدينة!`
                                  : `Hoard ${maxHoard}u directly into Stash ($${(maxHoard * buyUnitPrice).toLocaleString('en-US')}) to squeeze supply!`
                              }
                              className="shrink-0 whitespace-nowrap px-2 py-1 rounded bg-purple-600/25 hover:bg-purple-600/40 disabled:opacity-30 text-purple-200 border border-purple-500/40 font-semibold cursor-pointer"
                            >
                              {isAr
                                ? `تخزين${maxHoard > 0 ? ` (${maxHoard})` : ''}`
                                : `Hoard${maxHoard > 0 ? ` (${maxHoard})` : ''}`}
                            </button>
                          )}
                          <button
                            disabled={maxSell <= 0}
                            onClick={() => onSell(c.id, Math.min(qtyMode, maxSell))}
                            className="shrink-0 whitespace-nowrap px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/40 disabled:opacity-30 text-amber-300 border border-amber-500/30 font-semibold cursor-pointer"
                          >
                            {isAr ? 'بيع' : 'Sell'}
                          </button>
                          <button
                            disabled={maxSell <= 0}
                            onClick={() => onSell(c.id, maxSell)}
                            className="shrink-0 whitespace-nowrap px-2 py-1 rounded bg-amber-600 hover:bg-amber-500 disabled:opacity-30 disabled:cursor-not-allowed text-zinc-950 font-bold cursor-pointer"
                          >
                            {isAr ? 'الكل' : 'All'}
                          </button>
                        </div>
                        )}
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
            </>
          )}
        </div>
      )}

      {/* === SUB-VIEW 2: STASH HOUSE & CARTEL SQUEEZE === */}
      {subView === 'stash' && (
        <div data-alert-focus="market-stash-panel" className="space-y-3 md:space-y-4 text-xs">
          {/* Stash Header & Cartel Pricing Policy */}
          <div className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
            <div>
              <h3 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
                <Warehouse className="w-4 h-4 shrink-0" />
                {isAr
                  ? `المخزن السري — ${city?.nameAr}`
                  : `City Stash House — ${city?.nameEn}`}
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                {localStash
                  ? isAr
                    ? `المستوى ${localStash.level}/3 • الوزن: ${stashUsed}/${localStash.capacity}w • الحراسة: $${localStash.dailyUpkeep}/يوم`
                    : `Level ${localStash.level}/3 • Weight: ${stashUsed}/${localStash.capacity}w • Upkeep: $${localStash.dailyUpkeep}/d`
                  : isAr
                  ? 'افتح مخزنًا سريًا لشفط بضاعة السوق وتعطيش المدينة ورفع السعر حتى 2.6x!'
                  : 'Open a Stash House to hoard stock off-market, build Drought Thirst up to 2.6x price, and drip-sell daily!'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              {onOpenOrUpgradeStash && stashUpgradeCost !== null && (
                <button
                  disabled={totalWithChecking < stashUpgradeCost}
                  onClick={onOpenOrUpgradeStash}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-0 bg-amber-500 hover:bg-amber-400 disabled:opacity-30 text-zinc-950 font-bold px-3.5 py-2 rounded-xl sm:rounded-lg font-mono cursor-pointer"
                >
                  {localStash
                    ? isAr
                      ? `ترقية Lv.${localStash.level + 1} ($${stashUpgradeCost.toLocaleString()})`
                      : `Upgrade Lv.${localStash.level + 1} ($${stashUpgradeCost.toLocaleString()})`
                    : isAr
                    ? `فتح مخزن ($${stashUpgradeCost.toLocaleString()})`
                    : `Open Stash ($${stashUpgradeCost.toLocaleString()})`}
                </button>
              )}

              {localStash && onDowngradeOrCloseStash && (
                <button
                  type="button"
                  disabled={!stashDown.eligible}
                  title={isAr ? stashDown.reasonAr : stashDown.reasonEn}
                  onClick={() => {
                    if (confirmKey === 'down_stash') {
                      setConfirmKey(null);
                      onDowngradeOrCloseStash();
                    } else {
                      setConfirmKey('down_stash');
                    }
                  }}
                  className={`w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3.5 py-2 rounded-xl sm:rounded-lg font-mono font-bold border cursor-pointer transition disabled:opacity-35 disabled:cursor-not-allowed ${
                    confirmKey === 'down_stash'
                      ? 'bg-rose-600 text-white border-rose-400'
                      : 'bg-zinc-950 hover:bg-rose-950/60 text-rose-300 border-rose-500/40'
                  }`}
                >
                  {confirmKey === 'down_stash'
                    ? isAr
                      ? `تأكيد (+$${stashDown.refund.toLocaleString()})؟`
                      : `Confirm (+$${stashDown.refund.toLocaleString()})?`
                    : stashDown.isClose
                    ? isAr
                      ? `إغلاق المخزن (+$${stashDown.refund.toLocaleString()})`
                      : `Close Stash (+$${stashDown.refund.toLocaleString()})`
                    : isAr
                    ? `تخفيض Lv.${localStash.level - 1} (+$${stashDown.refund.toLocaleString()})`
                    : `Downgrade Lv.${localStash.level - 1} (+$${stashDown.refund.toLocaleString()})`}
                </button>
              )}
            </div>
            {localStash && !stashDown.eligible && stashDown.reasonEn && (
              <div className="w-full text-[10px] text-amber-400/90">
                {isAr ? stashDown.reasonAr : stashDown.reasonEn}
              </div>
            )}
          </div>

          {/* Deposit from Cargo into Local Stash (Custom Amount) */}
          {localStash && Object.keys(state.inventory).length > 0 && onDepositStash && (
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-zinc-200">
                  {isAr ? 'إيداع من شنطتك إلى المخزن السري (كمية مخصصة)' : 'Deposit from Pocket Cargo to Stash (Custom Qty)'}
                </div>
                <span className="text-[11px] font-mono text-zinc-400">
                  {isAr ? 'مساحة متاحة بالمخزن:' : 'Stash Free:'}{' '}
                  <strong className="text-sky-300">{Math.round(stashFreeW * 10) / 10}w</strong>
                </span>
              </div>
              <div className="space-y-2">
                {Object.entries(state.inventory).map(([cid, inv]) => {
                  const item = COMMODITY_MAP[cid];
                  if (!item || inv.qty <= 0) return null;
                  const maxDeposit = Math.min(inv.qty, Math.floor(stashFreeW / item.weight + 1e-9));
                  const rawInput = depositQtyMap[cid];
                  const parsedInput =
                    rawInput === undefined
                      ? maxDeposit
                      : Math.floor(Math.max(0, Math.min(maxDeposit, Number(rawInput) || 0)));
                  const moveWeight = Math.round(parsedInput * item.weight * 10) / 10;

                  const applyDeposit = () => {
                    if (isCrisis || parsedInput <= 0 || maxDeposit <= 0) return;
                    onDepositStash(cid, parsedInput);
                    const remAfter = Math.max(0, maxDeposit - parsedInput);
                    setDepositQtyMap((prev) => ({
                      ...prev,
                      [cid]: String(Math.min(remAfter, parsedInput)),
                    }));
                  };

                  return (
                    <div
                      key={cid}
                      className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 bg-zinc-950 border border-zinc-800 rounded-xl p-2.5"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-zinc-100 flex flex-wrap items-center gap-1.5">
                          <span>{isAr ? item.nameAr : item.nameEn}</span>
                          <span className="font-mono text-amber-300">{inv.qty}u</span>
                          <span className="text-[10px] font-mono text-zinc-500">
                            ({item.weight}w/u • {isAr ? 'أقصى إيداع' : 'max'} {maxDeposit}u)
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 font-mono">
                        {[
                          { label: '1', val: Math.min(maxDeposit, 1) },
                          { label: '25%', val: Math.max(1, Math.floor(maxDeposit * 0.25)) },
                          { label: '50%', val: Math.max(1, Math.floor(maxDeposit * 0.5)) },
                          { label: isAr ? 'الكل' : 'Max', val: maxDeposit },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={isCrisis || maxDeposit <= 0}
                            onClick={() =>
                              setDepositQtyMap((prev) => ({ ...prev, [cid]: String(preset.val) }))
                            }
                            className="min-h-[32px] px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 text-zinc-300 border border-zinc-700 text-[11px] font-bold cursor-pointer"
                          >
                            {preset.label}
                          </button>
                        ))}

                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={Math.max(1, maxDeposit)}
                          disabled={isCrisis || maxDeposit <= 0}
                          aria-label={isAr ? `كمية إيداع ${item.nameAr}` : `Deposit qty for ${item.nameEn}`}
                          value={rawInput !== undefined ? rawInput : String(maxDeposit)}
                          onChange={(e) =>
                            setDepositQtyMap((prev) => ({ ...prev, [cid]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') applyDeposit();
                          }}
                          className="w-20 min-h-[40px] md:min-h-[34px] bg-zinc-900 border border-zinc-700 focus:border-purple-400 rounded-lg px-2 py-1 text-center font-mono font-bold text-zinc-100 text-base md:text-xs disabled:opacity-35"
                        />

                        <button
                          type="button"
                          disabled={isCrisis || maxDeposit <= 0 || parsedInput <= 0}
                          onClick={applyDeposit}
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 disabled:opacity-30 text-purple-200 border border-purple-500/45 font-sans font-bold text-xs cursor-pointer transition"
                        >
                          {isAr
                            ? `إيداع ${parsedInput} (${moveWeight}w)`
                            : `Deposit ${parsedInput}u (${moveWeight}w)`}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stash 2.0 Heat Circuit Breaker */}
          {localStash && onSetStashHeatBreaker && (
            <div
              data-stash-heat-breaker="true"
              className="bg-zinc-900/75 border border-zinc-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
            >
              <div className="min-w-0">
                <div className="font-bold text-zinc-100 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>
                    {isAr ? 'قاطع الحرارة التلقائي للمخزن' : 'Stash Heat Circuit Breaker'}
                  </span>
                  {localStash.maxHeatPause && state.heat >= localStash.maxHeatPause && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-600/30 border border-rose-500/50 text-rose-200">
                      {isAr ? 'مُتوقف الآن' : 'PAUSED'}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-zinc-400 mt-0.5">
                  {isAr
                    ? 'يوقف التقطير وتفريغ الذروة التلقائي فور وصول حرارتك إلى الحد المختار.'
                    : 'Auto-pauses Drip & Auto Peak Dump whenever your Heat hits the chosen ceiling.'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                {[
                  { label: isAr ? 'إيقاف' : 'Off', val: undefined },
                  { label: '55%', val: 55 },
                  { label: '70%', val: 70 },
                  { label: '85%', val: 85 },
                ].map((opt) => {
                  const active =
                    opt.val === undefined
                      ? !localStash.maxHeatPause
                      : localStash.maxHeatPause === opt.val;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      disabled={isCrisis}
                      onClick={() => onSetStashHeatBreaker(opt.val, state.cityId)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg border font-bold cursor-pointer transition disabled:opacity-35 ${
                        active
                          ? 'bg-rose-600/30 border-rose-400 text-rose-100'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stashed Items List */}
          {localStash && (
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3.5 md:p-4 space-y-2.5">
              <div className="font-bold text-zinc-100">
                {isAr ? 'مخزون المخزن السري الحالي' : 'Stored Goods in This City'}
              </div>
              {Object.keys(localStash.items).length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/[0.12] bg-black/30 px-4 py-6 text-center space-y-2.5">
                  <div className="text-xs font-bold text-zinc-300">
                    {isAr ? 'المخزن السري نظيف من أي أثر' : 'Safe Stash Clean & Empty'}
                  </div>
                  <p className="text-[11px] text-zinc-400 max-w-sm mx-auto leading-relaxed">
                    {isAr
                      ? 'استخدم زر «تخزين (Hoard)» من بورصة الشارع لشفط السوق ورفع العطش، أو أودع بضاعة من شنطتك أعلاه.'
                      : 'Use "Hoard" in the Street Market to absorb local supply and spike Thirst, or deposit pocket cargo above.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubView('street')}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 text-xs font-bold cursor-pointer transition"
                  >
                    {isAr ? 'الانتقال إلى بورصة الشارع' : 'Go to Street Market'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {Object.entries(localStash.items).map(([cid, st]) => {
                    const item = COMMODITY_MAP[cid];
                    const thirst = state.thirst?.[state.cityId]?.[cid] ?? 0;
                    if (!item) return null;
                    const maxWithdraw = Math.min(
                      st.qty,
                      Math.floor(freeCargo / item.weight + 1e-9)
                    );
                    const liveMarketPrice = getStashMarketPrice(state, state.cityId, cid);
                    const liveNetPayout = estimateStashUnitPrice(state, state.cityId, cid, st.purity, myActorId, {
                      marketPrice: liveMarketPrice,
                    });
                    const autoDumpArmed = Boolean(st.autoPeakDumpPrice && st.autoPeakDumpPrice > 0);
                    const autoDumpReady = Boolean(autoDumpArmed && liveMarketPrice >= (st.autoPeakDumpPrice ?? 0));
                    const dripFloorSet = Boolean(st.dripMinPrice && st.dripMinPrice > 0);
                    const stashHeatPausedNow = Boolean(
                      localStash.maxHeatPause &&
                        localStash.maxHeatPause > 0 &&
                        state.heat >= localStash.maxHeatPause
                    );
                    const dripBlockedByReserve = Boolean(
                      st.reserveQty && st.reserveQty > 0 && st.qty <= st.reserveQty
                    );
                    const dripReady = Boolean(
                      st.dripEnabled &&
                        !stashHeatPausedNow &&
                        !dripBlockedByReserve &&
                        (!dripFloorSet || liveMarketPrice >= (st.dripMinPrice ?? 0))
                    );
                    const withdrawOpen = withdrawTargetId === cid;
                    const parsedWithdraw = Math.floor(
                      Math.max(0, Math.min(maxWithdraw, Number(withdrawQtyInput) || 0))
                    );
                    const withdrawWeight = Math.round(parsedWithdraw * item.weight * 10) / 10;

                    const toggleWithdrawPanel = () => {
                      if (withdrawOpen) {
                        setWithdrawTargetId(null);
                        return;
                      }
                      setWithdrawTargetId(cid);
                      setWithdrawQtyInput(String(Math.max(1, maxWithdraw)));
                    };

                    const executeWithdraw = () => {
                      if (!onWithdrawStash || isCrisis || parsedWithdraw <= 0 || maxWithdraw <= 0) return;
                      onWithdrawStash(cid, parsedWithdraw);
                      const remAfter = Math.max(0, st.qty - parsedWithdraw);
                      if (remAfter <= 0 || parsedWithdraw >= maxWithdraw) {
                        setWithdrawTargetId(null);
                      } else {
                        setWithdrawQtyInput(
                          String(Math.max(1, Math.min(remAfter, maxWithdraw - parsedWithdraw)))
                        );
                      }
                    };

                    return (
                      <div
                        key={cid}
                        className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-2.5"
                      >
                        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5">
                          <div>
                            <div className="font-bold text-zinc-100 flex flex-wrap items-center gap-2">
                              {isAr ? item.nameAr : item.nameEn}
                              <span className="font-mono text-sky-300">{st.qty}u</span>
                              <span className="font-mono text-[10px] text-emerald-400">
                                ({st.purity.toFixed(2)}x)
                              </span>
                              <span className="font-mono text-[10px] text-zinc-500">
                                {item.weight}w/u
                              </span>
                              {thirst >= 25 && (
                                <span className="text-[10px] font-mono bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded">
                                  {isAr ? `عطش ${Math.round(thirst)}%` : `Thirst ${Math.round(thirst)}%`}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-400 font-mono mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              <span>
                                {isAr ? 'متوسط التكلفة:' : 'Avg Cost:'} ${st.avgCost.toLocaleString('en-US')}
                              </span>
                              <span className="text-amber-300 font-bold">
                                {isAr ? 'سعر السوق:' : 'Market:'} ${liveMarketPrice.toLocaleString('en-US')}
                              </span>
                              <span className="text-emerald-400">
                                {isAr ? 'صافي القبض:' : 'Net Payout:'} ${liveNetPayout.toLocaleString('en-US')}
                              </span>
                              {stashHeatPausedNow && (autoDumpArmed || st.dripEnabled) ? (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-950/70 border border-rose-500/55 text-rose-200 font-bold">
                                  {isAr ? '⏸ متوقف بالحرارة' : '⏸ Paused by Heat'}
                                </span>
                              ) : autoDumpReady ? (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/60 text-amber-200 font-bold">
                                  {isAr ? '⚡ جاهز للتفريغ غداً' : '⚡ Auto Dump Ready'}
                                </span>
                              ) : st.dripEnabled && dripBlockedByReserve ? (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-950/60 border border-purple-500/45 text-purple-200 font-bold">
                                  {isAr ? '🛡 عند حد الاحتياطي' : '🛡 Held at Reserve'}
                                </span>
                              ) : st.dripEnabled && dripFloorSet ? (
                                <span
                                  className={`text-[10px] px-1.5 py-0.5 rounded border font-bold ${
                                    dripReady
                                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                      : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                                  }`}
                                >
                                  {dripReady
                                    ? isAr
                                      ? '✓ التقطير سيعمل'
                                      : '✓ Drip Firing'
                                    : isAr
                                    ? '⏳ بانتظار السعر'
                                    : '⏳ Waiting for Market'}
                                </span>
                              ) : null}
                              {dripFloorSet && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950/60 border border-sky-500/40 text-sky-200">
                                  {isAr ? `تقطير ≥ $${st.dripMinPrice!.toLocaleString('en-US')}` : `Drip ≥ $${st.dripMinPrice!.toLocaleString('en-US')}`}
                                </span>
                              )}
                              {autoDumpArmed && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-amber-200">
                                  {isAr ? `تفريغ تلقائي ≥ $${st.autoPeakDumpPrice!.toLocaleString('en-US')}` : `Auto Dump ≥ $${st.autoPeakDumpPrice!.toLocaleString('en-US')}`}
                                </span>
                              )}
                              {st.reserveQty && st.reserveQty > 0 && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-950/60 border border-purple-500/40 text-purple-200">
                                  {isAr ? `احتياطي ${st.reserveQty}u` : `Reserve ${st.reserveQty}u`}
                                </span>
                              )}
                              {st.spoilageGuard && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-200">
                                  {isAr ? 'حماية تلف' : 'Spoilage Guard'}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5">
                            {onToggleDrip && (
                              <button
                                onClick={() => onToggleDrip(cid)}
                                className={`min-h-[38px] sm:min-h-0 flex items-center justify-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg font-bold cursor-pointer border text-[11px] sm:text-xs ${
                                  st.dripEnabled
                                    ? 'bg-sky-600 text-white border-sky-400'
                                    : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:bg-zinc-800'
                                }`}
                              >
                                <Droplets className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {st.dripEnabled
                                    ? isAr
                                      ? 'تقطير: ON'
                                      : 'Drip: ON'
                                    : isAr
                                    ? 'تقطير'
                                    : 'Auto Drip'}
                                </span>
                              </button>
                            )}

                            {onPeakDump && (
                              <button
                                disabled={layingLow || (state.prices[cid]?.demand ?? 0) <= 0}
                                onClick={() => {
                                  const pk = `peak_dump_${cid}`;
                                  if (confirmKey === pk) {
                                    setConfirmKey(null);
                                    onPeakDump(cid);
                                  } else {
                                    setConfirmKey(pk);
                                  }
                                }}
                                title={
                                  layingLow
                                    ? isAr
                                      ? 'مغلق أثناء الاختفاء'
                                      : 'Locked while Laying Low'
                                    : (state.prices[cid]?.demand ?? 0) <= 0
                                    ? isAr
                                      ? 'نفد الطلب اليومي في السوق — انتظر لليوم التالي'
                                      : 'Daily street demand exhausted — wait until tomorrow'
                                    : undefined
                                }
                                className={`min-h-[38px] sm:min-h-0 flex items-center justify-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg disabled:opacity-35 disabled:cursor-not-allowed font-bold cursor-pointer text-[11px] sm:text-xs transition ${
                                  confirmKey === `peak_dump_${cid}`
                                    ? 'bg-rose-500 text-white ring-2 ring-rose-300'
                                    : 'bg-amber-600 hover:bg-amber-500 text-zinc-950'
                                }`}
                              >
                                {layingLow ? (
                                  <Lock className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Zap className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span className="truncate">
                                  {layingLow
                                    ? isAr
                                      ? 'مغلق (اختفاء)'
                                      : 'Locked'
                                    : confirmKey === `peak_dump_${cid}`
                                    ? isAr
                                      ? 'تأكيد التفريغ؟'
                                      : 'Confirm Dump?'
                                    : isAr
                                    ? 'تفريغ الذروة'
                                    : 'Peak Dump'}
                                </span>
                              </button>
                            )}

                            {onSetStashItemRules && (
                              <button
                                type="button"
                                data-stash-rules-btn={cid}
                                disabled={isCrisis}
                                onClick={() => openRulesEditor(state.cityId, cid, st)}
                                className={`min-h-[38px] sm:min-h-0 px-2 sm:px-2.5 py-1.5 rounded-lg border font-bold cursor-pointer text-[11px] sm:text-xs truncate disabled:opacity-35 transition ${
                                  rulesTargetKey === `${state.cityId}:${cid}`
                                    ? 'bg-fuchsia-600 text-white border-fuchsia-400'
                                    : st.dripMinPrice || st.autoPeakDumpPrice || st.reserveQty || st.spoilageGuard
                                    ? 'bg-fuchsia-950/50 text-fuchsia-200 border-fuchsia-500/45 hover:bg-fuchsia-900/50'
                                    : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-zinc-700'
                                }`}
                              >
                                {isAr ? 'أوامر السعر' : 'Smart Orders'}
                              </button>
                            )}

                            {onWithdrawStash && (
                              <button
                                type="button"
                                disabled={isCrisis || maxWithdraw <= 0}
                                onClick={toggleWithdrawPanel}
                                className={`min-h-[38px] sm:min-h-0 px-2 sm:px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer text-[11px] sm:text-xs truncate disabled:opacity-35 transition ${
                                  withdrawOpen
                                    ? 'bg-sky-600 text-white border-sky-400'
                                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
                                }`}
                              >
                                {isAr ? 'سحب للشنطة' : 'To Cargo'}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Expandable Stash 2.0 Smart Orders Panel */}
                        {rulesTargetKey === `${state.cityId}:${cid}` && onSetStashItemRules && (
                          <div
                            data-stash-rules-panel={cid}
                            className="bg-fuchsia-950/20 border border-fuchsia-500/35 rounded-xl p-3 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="font-bold text-fuchsia-200">
                                {isAr
                                  ? `أوامر البيع الذكية — ${item.nameAr}`
                                  : `Smart Price Orders — ${item.nameEn}`}
                              </span>
                              <span className="font-mono text-[10px] text-zinc-400">
                                {isAr ? 'سعر السوق' : 'Market'}{' '}
                                <strong className="text-amber-300">
                                  ${liveMarketPrice.toLocaleString('en-US')}
                                </strong>{' '}
                                • {isAr ? 'صافي القبض' : 'Net'}{' '}
                                <strong className="text-emerald-300">
                                  ${liveNetPayout.toLocaleString('en-US')}
                                </strong>
                              </span>
                            </div>
                            <div className="text-[10px] text-zinc-400">
                              {isAr
                                ? 'تعمل الأوامر فور وصول سعر السوق الفعلي للهدف المحدد (وصافي القبض يتأثر بالنقاء وضريبة الوسطاء).'
                                : 'Triggers automatically when live Market Price hits your target (payout adjusts for Purity & Broker Tax).'}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div className="space-y-1">
                                <label className="block text-[10px] text-sky-300 font-bold">
                                  {isAr ? 'أدنى سعر للتقطير ($)' : 'Drip Min Price ($)'}
                                </label>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  placeholder={isAr ? 'أي سعر' : 'Any price'}
                                  value={ruleDripMinInput}
                                  onChange={(e) => setRuleDripMinInput(e.target.value)}
                                  className="w-full min-h-[38px] md:min-h-[32px] bg-zinc-950 border border-zinc-700 focus:border-sky-400 rounded-lg px-2 py-1 font-mono text-base md:text-xs text-zinc-100"
                                />
                                <div className="flex items-center gap-1 font-mono text-[9px]">
                                  {[
                                    { label: isAr ? 'السوق' : 'Mkt', mult: 1.0 },
                                    { label: '+15%', mult: 1.15 },
                                    { label: '+35%', mult: 1.35 },
                                  ].map((p) => (
                                    <button
                                      key={p.label}
                                      type="button"
                                      onClick={() =>
                                        setRuleDripMinInput(String(Math.max(1, Math.round(liveMarketPrice * p.mult))))
                                      }
                                      className="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-sky-300 cursor-pointer"
                                    >
                                      {p.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="space-y-1">
                                <label className="block text-[10px] text-amber-300 font-bold">
                                  {isAr ? 'سعر تفريغ الذروة التلقائي ($)' : 'Auto Peak Dump Price ($)'}
                                </label>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  placeholder={isAr ? 'يدوي فقط' : 'Manual only'}
                                  value={ruleAutoDumpInput}
                                  onChange={(e) => setRuleAutoDumpInput(e.target.value)}
                                  className="w-full min-h-[38px] md:min-h-[32px] bg-zinc-950 border border-zinc-700 focus:border-amber-400 rounded-lg px-2 py-1 font-mono text-base md:text-xs text-zinc-100"
                                />
                                <div className="flex items-center gap-1 font-mono text-[9px]">
                                  {[
                                    { label: '+25%', mult: 1.25 },
                                    { label: '+50%', mult: 1.5 },
                                    { label: '×2', mult: 2.0 },
                                  ].map((p) => (
                                    <button
                                      key={p.label}
                                      type="button"
                                      onClick={() =>
                                        setRuleAutoDumpInput(String(Math.max(1, Math.round(liveMarketPrice * p.mult))))
                                      }
                                      className="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-amber-300 cursor-pointer"
                                    >
                                      {p.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="space-y-1">
                                <label className="block text-[10px] text-purple-300 font-bold">
                                  {isAr ? 'احتياطي محجوز عن التقطير (وحدة)' : 'Reserve Floor (units)'}
                                </label>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  max={st.qty}
                                  placeholder="0"
                                  value={ruleReserveInput}
                                  onChange={(e) => setRuleReserveInput(e.target.value)}
                                  className="w-full min-h-[38px] md:min-h-[32px] bg-zinc-950 border border-zinc-700 focus:border-purple-400 rounded-lg px-2 py-1 font-mono text-base md:text-xs text-zinc-100"
                                />
                                <div className="text-[9px] text-zinc-500">
                                  {isAr ? 'لا يُباع بالتقطير العادي' : 'Protected from normal Drip'}
                                </div>
                              </div>
                            </div>

                            {AGRICULTURAL_COMMODITIES.has(cid) && (
                              <label className="flex items-center gap-2 text-[11px] text-emerald-200 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={ruleSpoilageGuard}
                                  onChange={(e) => setRuleSpoilageGuard(e.target.checked)}
                                  className="accent-emerald-500 w-4 h-4"
                                />
                                <span>
                                  {isAr
                                    ? 'حماية التلف الزراعي: بيع تلقائي فوري إذا انخفض النقاء إلى 0.88× أو أقل'
                                    : 'Agricultural Spoilage Guard: auto-sell if purity drops to 0.88x or lower'}
                                </span>
                              </label>
                            )}

                            {Number(ruleAutoDumpInput) > 0 &&
                              Number(ruleDripMinInput) > 0 &&
                              Number(ruleAutoDumpInput) <= Number(ruleDripMinInput) && (
                                <div className="text-[10px] text-amber-300 bg-amber-950/40 border border-amber-500/40 rounded-lg px-2.5 py-1.5">
                                  {isAr
                                    ? 'تنبيه: سعر التفريغ التلقائي أقل من أو يساوي سعر التقطير — التفريغ التلقائي له الأولوية وسيُنفّذ أولاً قبل التقطير!'
                                    : 'Heads up: Auto Peak Dump target is ≤ Drip Min Price — Auto Peak Dump has priority and will trigger first!'}
                                </div>
                              )}

                            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setRuleDripMinInput('');
                                  setRuleAutoDumpInput('');
                                  setRuleReserveInput('');
                                  setRuleSpoilageGuard(false);
                                }}
                                className="min-h-[34px] px-3 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 font-bold cursor-pointer"
                              >
                                {isAr ? 'مسح القواعد' : 'Clear'}
                              </button>
                              <button
                                type="button"
                                onClick={() => commitRulesEditor(state.cityId, cid)}
                                className="min-h-[34px] px-4 py-1 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-black cursor-pointer"
                              >
                                {isAr ? 'حفظ الأوامر' : 'Save Orders'}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Expandable Custom Withdraw Panel */}
                        {withdrawOpen && onWithdrawStash && (
                          <div className="bg-sky-950/25 border border-sky-500/40 rounded-xl p-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-sky-200">
                              <span className="font-bold">
                                {isAr
                                  ? `اختر كمية السحب إلى الشنطة (أقصى سحب: ${maxWithdraw} وحدة)`
                                  : `Choose custom amount to move to Cargo (max: ${maxWithdraw}u)`}
                              </span>
                              <span className="font-mono text-[10px] text-zinc-400">
                                {isAr ? 'المساحة الفارغة بالشنطة:' : 'Free Cargo:'}{' '}
                                <strong className="text-sky-300">{Math.round(freeCargo * 10) / 10}w</strong>
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 font-mono">
                              {[
                                { label: '1', val: Math.min(maxWithdraw, 1) },
                                { label: '25%', val: Math.max(1, Math.floor(maxWithdraw * 0.25)) },
                                { label: '50%', val: Math.max(1, Math.floor(maxWithdraw * 0.5)) },
                                { label: isAr ? 'الكل' : 'Max', val: maxWithdraw },
                              ].map((preset) => (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() => setWithdrawQtyInput(String(preset.val))}
                                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 font-bold cursor-pointer"
                                >
                                  {preset.label}
                                </button>
                              ))}

                              <input
                                type="number"
                                inputMode="numeric"
                                min={1}
                                max={Math.max(1, maxWithdraw)}
                                aria-label={isAr ? `كمية سحب ${item.nameAr}` : `Withdraw qty for ${item.nameEn}`}
                                value={withdrawQtyInput}
                                onChange={(e) => setWithdrawQtyInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') executeWithdraw();
                                }}
                                className="w-22 min-h-[40px] md:min-h-[34px] bg-zinc-950 border border-zinc-700 focus:border-sky-400 rounded-lg px-2 py-1 text-center font-mono font-bold text-base md:text-xs text-zinc-100"
                              />

                              <button
                                type="button"
                                disabled={isCrisis || parsedWithdraw <= 0}
                                onClick={executeWithdraw}
                                className="flex-1 min-h-[34px] px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white font-sans font-black cursor-pointer"
                              >
                                {isAr
                                  ? `سحب ${parsedWithdraw} وحدة (+${withdrawWeight}w)`
                                  : `Withdraw ${parsedWithdraw}u (+${withdrawWeight}w)`}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Remote Stash Houses — Control Auto-Drip, Heat Breaker & Smart Price Orders across all cities */}
          {(() => {
            const remoteEntries = Object.entries(state.stashHouses || {}).filter(
              ([rcid, h]) => rcid !== state.cityId && h && Object.keys(h.items || {}).length > 0
            );
            if (remoteEntries.length === 0) return null;
            return (
              <div
                data-remote-stash-desk="true"
                className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3.5 md:p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-zinc-100">
                    {isAr ? 'أوامر المخازن البعيدة (عن بُعد)' : 'Remote Stash Orders (Global Pager)'}
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {isAr
                      ? 'تحكم بالتقطير والأسعار عن بُعد • الإيداع والسحب محلي فقط'
                      : 'Remote Drip & Price Rules • Deposit/Withdraw requires local presence'}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {remoteEntries.map(([rcid, rHouse]) => {
                    const rCity = CITY_MAP[rcid];
                    return (
                      <div
                        key={rcid}
                        className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-amber-300">
                            {isAr ? rCity?.nameAr || rcid : rCity?.nameEn || rcid} (Lv.{rHouse.level})
                          </span>
                          {onSetStashHeatBreaker && (
                            <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                              <span className="text-zinc-500">
                                {isAr ? 'قاطع الحرارة:' : 'Heat Stop:'}
                              </span>
                              {rHouse.maxHeatPause && state.heat >= rHouse.maxHeatPause && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-600/30 border border-rose-500/50 text-rose-200 font-bold">
                                  {isAr ? 'مُتوقف' : 'PAUSED'}
                                </span>
                              )}
                              {[undefined, 55, 70, 85].map((hv) => (
                                <button
                                  key={String(hv ?? 'off')}
                                  type="button"
                                  disabled={isCrisis}
                                  onClick={() => onSetStashHeatBreaker(hv, rcid)}
                                  className={`px-2 py-0.5 rounded border cursor-pointer ${
                                    (hv === undefined ? !rHouse.maxHeatPause : rHouse.maxHeatPause === hv)
                                      ? 'bg-rose-600/30 border-rose-400 text-rose-100 font-bold'
                                      : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                                  }`}
                                >
                                  {hv === undefined ? (isAr ? 'إيقاف' : 'Off') : `${hv}%`}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          {Object.entries(rHouse.items).map(([commId, st]) => {
                            const rItem = COMMODITY_MAP[commId];
                            if (!rItem || st.qty <= 0) return null;
                            const remoteMarket = getStashMarketPrice(state, rcid, commId);
                            const liveNet = estimateStashUnitPrice(state, rcid, commId, st.purity, myActorId, {
                              marketPrice: remoteMarket,
                            });
                            const rKey = `${rcid}:${commId}`;
                            return (
                              <div
                                key={commId}
                                className="bg-zinc-900/70 border border-zinc-800/80 rounded-lg p-2 space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <div className="font-mono text-zinc-200 flex flex-wrap items-center gap-2">
                                    <span className="font-sans font-bold">
                                      {isAr ? rItem.nameAr : rItem.nameEn}
                                    </span>
                                    <span className="text-sky-300">{st.qty}u</span>
                                    <span className="text-amber-300 font-bold">
                                      {isAr ? 'السوق' : 'Mkt'} ${remoteMarket.toLocaleString('en-US')}
                                    </span>
                                    <span className="text-emerald-400">
                                      {isAr ? 'صافي' : 'Net'} ${liveNet.toLocaleString('en-US')}
                                    </span>
                                    {st.dripMinPrice && st.dripMinPrice > 0 && (
                                      <span className="text-[10px] text-sky-300">
                                        Drip≥${st.dripMinPrice.toLocaleString('en-US')}
                                      </span>
                                    )}
                                    {st.autoPeakDumpPrice && st.autoPeakDumpPrice > 0 && (
                                      <span className="text-[10px] text-amber-300">
                                        Dump≥${st.autoPeakDumpPrice.toLocaleString('en-US')}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    {onToggleDrip && (
                                      <button
                                        type="button"
                                        disabled={isCrisis}
                                        onClick={() => onToggleDrip(commId, rcid)}
                                        className={`px-2 py-1 rounded border text-[10px] font-bold cursor-pointer ${
                                          st.dripEnabled
                                            ? 'bg-sky-600 text-white border-sky-400'
                                            : 'bg-zinc-950 text-zinc-400 border-zinc-700'
                                        }`}
                                      >
                                        {st.dripEnabled
                                          ? isAr
                                            ? 'تقطير ON'
                                            : 'Drip ON'
                                          : isAr
                                          ? 'تقطير OFF'
                                          : 'Drip OFF'}
                                      </button>
                                    )}
                                    {onSetStashItemRules && (
                                      <button
                                        type="button"
                                        disabled={isCrisis}
                                        onClick={() => openRulesEditor(rcid, commId, st)}
                                        className="px-2 py-1 rounded border bg-fuchsia-950/50 border-fuchsia-500/40 text-fuchsia-200 text-[10px] font-bold cursor-pointer"
                                      >
                                        {isAr ? 'تعديل الأوامر' : 'Edit Orders'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                                {rulesTargetKey === rKey && onSetStashItemRules && (
                                  <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-zinc-800">
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min={0}
                                      placeholder={isAr ? 'أدنى تقطير $' : 'Drip Min $'}
                                      value={ruleDripMinInput}
                                      onChange={(e) => setRuleDripMinInput(e.target.value)}
                                      className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1 font-mono text-xs text-zinc-100"
                                    />
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min={0}
                                      placeholder={isAr ? 'تفريغ تلقائي $' : 'Auto Dump $'}
                                      value={ruleAutoDumpInput}
                                      onChange={(e) => setRuleAutoDumpInput(e.target.value)}
                                      className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1 font-mono text-xs text-zinc-100"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => commitRulesEditor(rcid, commId)}
                                      className="bg-fuchsia-600 hover:bg-fuchsia-500 text-white rounded px-2 py-1 font-bold text-xs cursor-pointer"
                                    >
                                      {isAr ? 'حفظ' : 'Save'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* === SUB-VIEW 3: CARTEL BULK 2.0 — UNIFIED ORDER BOOK (SELL & BUY ORDERS + PORT TENDERS) === */}
      {(subView === 'wholesale' || subView === 'bulk') && (
        <div className="space-y-3 md:space-y-4 text-xs">
          <div className="bg-zinc-950/90 border border-fuchsia-500/35 rounded-2xl p-4 space-y-3.5 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-black text-sm text-fuchsia-300 flex items-center gap-1.5">
                  <Zap className="w-4 h-4" />
                  {isAr
                    ? 'بورصة الكارتيل الموحّدة — أوامر البيع والشراء (Cartel Bulk 2.0)'
                    : 'Cartel Bulk Exchange — Sell & Buy Order Book'}
                </h3>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  {isAr
                    ? `تفتح من Rank ${BULK_MARKET_CONFIG.standardMinRank}+ (${GLOBAL_BULK_CONFIG.minContainerQty}+ وحدة): اطرح عروض بيع أو شراء بسعرك الحر بالدولار ($)، صفر ضريبة وسطاء، مع إمكانية الإلغاء واسترداد الضمان بالكامل.`
                    : `Unlocks at Rank ${BULK_MARKET_CONFIG.standardMinRank}+ (${GLOBAL_BULK_CONFIG.minContainerQty}+ units): post open-price ($) Sell or Buy orders with 0% broker tax, Escrow protection, and instant Cancel.`}
                </p>
              </div>
              <div className="flex items-center gap-2 font-mono">
                <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-sky-300 font-bold">
                  {isAr ? `قوة القافلة: ${convoyEscortFp} FP` : `Escort Ready: ${convoyEscortFp} FP`}
                </span>
                {onRefreshBulkTenders && (() => {
                  const activeCnt = bulkMarket.tenders.filter((t) => t.expiresDay >= state.day).length;
                  const refCd = Math.max(0, (bulkMarket.manualRefreshCooldownUntil ?? 1) - state.day);
                  const refFee = activeCnt === 0 ? 0 : BULK_MARKET_CONFIG.manualRefreshFee;
                  const canRef =
                    !isCrisis &&
                    !layingLow &&
                    (activeCnt === 0 || (refCd === 0 && totalWithChecking >= refFee));
                  return (
                    <button
                      type="button"
                      disabled={!canRef}
                      onClick={onRefreshBulkTenders}
                      className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 text-zinc-200 border border-zinc-700 font-bold cursor-pointer"
                    >
                      {activeCnt > 0 && refCd > 0
                        ? isAr
                          ? `تحديث العقود (${refCd}ي)`
                          : `Refresh (${refCd}d)`
                        : refFee > 0
                        ? isAr
                          ? `تحديث العقود ($${refFee.toLocaleString()})`
                          : `Refresh ($${refFee.toLocaleString()})`
                        : isAr
                        ? 'تحديث العقود'
                        : 'Refresh Tenders'}
                    </button>
                  );
                })()}
              </div>
            </div>

            {/* Convoy Escort Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2">
              <label className="flex items-center gap-2 cursor-pointer text-zinc-200 font-semibold">
                <input
                  type="checkbox"
                  checked={useBulkEscort}
                  onChange={(e) => setUseBulkEscort(e.target.checked)}
                  className="accent-fuchsia-500"
                />
                <span>
                  {isAr
                    ? `تأمين القافلة بالمقاتلين الأحرار (+$${BULK_MARKET_CONFIG.baseEscortFee.toLocaleString('en-US')} رسوم تأمين • يخفض الكمين حتى -75%)`
                    : `Deploy Armed Convoy Escort (+$${BULK_MARKET_CONFIG.baseEscortFee.toLocaleString('en-US')} retainer • cuts interception risk up to -75%)`}
                </span>
              </label>
              <div className="flex items-center gap-2 text-[10px] font-mono">
                {useBulkEscort && convoyEscortFp === 0 && (
                  <button
                    type="button"
                    onClick={() => setUseBulkEscort(false)}
                    className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold cursor-pointer"
                  >
                    {isAr ? 'شغّل بدون قافلة (0 أحرار)' : 'Switch to Unescorted (0 free)'}
                  </button>
                )}
                <span className="text-zinc-400">
                  {isAr
                    ? `صفقات مكتملة: ${bulkMarket.completedCount}`
                    : `Completed: ${bulkMarket.completedCount}`}
                </span>
              </div>
            </div>

            {/* Cartel Bulk 2.0 Open-Price Order Desk (Sell Order | Buy Order) */}
            {onPostGlobalBulk && (() => {
              const localAvail = getLocalBulkAvailableQty(state, globalPostItem, {
                allowSameDayStreetStock: true,
              });
              const bounds = getBulkPriceBounds(state, globalPostItem);
              const parsedCustomPrice = Math.floor(Number(globalCustomPriceInput) || 0);
              const effectivePrice = parsedCustomPrice > 0 ? parsedCustomPrice : bounds.refPrice;
              const postPrev = getGlobalBulkPostPreview(
                state,
                globalPostItem,
                globalPostQty,
                'market',
                useBulkEscort,
                { side: globalOrderSide, customUnitPrice: effectivePrice }
              );
              const isBuyOrder = globalOrderSide === 'buy';
              return (
                <div
                  data-global-bulk-form="true"
                  className={`rounded-xl border p-3.5 space-y-3 ${
                    isBuyOrder
                      ? 'bg-sky-950/20 border-sky-500/35'
                      : 'bg-fuchsia-950/15 border-fuchsia-500/35'
                  }`}
                >
                  {/* Side Switcher: Sell Order vs Buy Order */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-xl bg-zinc-950 border border-white/[0.08] p-1 gap-1">
                      <button
                        type="button"
                        data-bulk-side-btn="sell"
                        onClick={() => setGlobalOrderSide('sell')}
                        className={`min-h-[34px] px-3 py-1 rounded-lg font-black text-xs cursor-pointer transition ${
                          !isBuyOrder
                            ? 'bg-fuchsia-600 text-white shadow'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {isAr ? 'طرح عرض بيع (Sell)' : 'Post Sell Order'}
                      </button>
                      <button
                        type="button"
                        data-bulk-side-btn="buy"
                        onClick={() => setGlobalOrderSide('buy')}
                        className={`min-h-[34px] px-3 py-1 rounded-lg font-black text-xs cursor-pointer transition ${
                          isBuyOrder
                            ? 'bg-sky-600 text-white shadow'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {isAr ? 'طرح عرض شراء (Buy)' : 'Post Buy Order'}
                      </button>
                    </div>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {isBuyOrder
                        ? isAr
                          ? `سعة متاحة: ${postPrev.freeStorageWeight}w (مطلوب ${postPrev.requiredWeight}w)`
                          : `Storage Free: ${postPrev.freeStorageWeight}w (Need ${postPrev.requiredWeight}w)`
                        : isAr
                        ? `متاح محليًا (مصانع+مخزن+شنطة): ${localAvail} وحدة`
                        : `Local Stock (Sites+Stash+Cargo): ${localAvail}u`}
                    </span>
                  </div>

                  {/* Inputs: Commodity | Qty | Open Custom Price ($) | Submit */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-end">
                    <div className="space-y-1">
                      <label className="block text-[10px] text-zinc-400 font-bold">
                        {isAr ? 'السلعة' : 'Commodity'}
                      </label>
                      <select
                        aria-label={isAr ? 'السلعة لبورصة الكارتيل' : 'Commodity for Cartel Bulk'}
                        value={globalPostItem}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setGlobalPostItem(nextId);
                          const nextBounds = getBulkPriceBounds(state, nextId);
                          setGlobalCustomPriceInput(String(nextBounds.refPrice));
                        }}
                        className="w-full min-w-0 min-h-[40px] sm:min-h-[36px] bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-base sm:text-xs text-zinc-100"
                      >
                        {COMMODITIES.map((c) => {
                          const qtyHere = getLocalBulkAvailableQty(state, c.id, {
                            allowSameDayStreetStock: true,
                          });
                          const pHere = getBulkPriceBounds(state, c.id).refPrice;
                          return (
                            <option key={c.id} value={c.id}>
                              {isAr ? c.nameAr : c.nameEn}{' '}
                              {isBuyOrder
                                ? `($${pHere.toLocaleString('en-US')})`
                                : `(${qtyHere}${isAr ? ' وحدة' : 'u'})`}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] text-zinc-400 font-bold">
                        {isAr
                          ? `الكمية (الحد الأدنى ${GLOBAL_BULK_CONFIG.minContainerQty})`
                          : `Quantity (Min ${GLOBAL_BULK_CONFIG.minContainerQty})`}
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        aria-label={isAr ? 'كمية صفقة الكارتيل' : 'Cartel Bulk Quantity'}
                        min={GLOBAL_BULK_CONFIG.minContainerQty}
                        value={globalPostQty}
                        onChange={(e) =>
                          setGlobalPostQty(Math.max(1, Math.floor(Number(e.target.value) || 0)))
                        }
                        className="w-full min-w-0 min-h-[40px] sm:min-h-[36px] bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 font-mono text-base sm:text-xs text-zinc-100"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] text-amber-300 font-bold">
                        {isAr
                          ? `سعرك للوحدة ($) — السوق الآن $${bounds.refPrice.toLocaleString('en-US')}`
                          : `Your Unit Price ($) — Market $${bounds.refPrice.toLocaleString('en-US')}`}
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        data-bulk-price-input="true"
                        aria-label={isAr ? 'سعر الوحدة بالدولار' : 'Custom Unit Price ($)'}
                        min={bounds.minPrice}
                        max={bounds.maxPrice}
                        placeholder={String(bounds.refPrice)}
                        value={globalCustomPriceInput}
                        onChange={(e) => setGlobalCustomPriceInput(e.target.value)}
                        className="w-full min-w-0 min-h-[40px] sm:min-h-[36px] bg-zinc-950 border border-amber-500/45 focus:border-amber-400 rounded-lg px-2.5 py-1 font-mono text-base sm:text-xs text-amber-200 font-bold"
                      />
                      <div className="flex items-center gap-1 font-mono text-[9px]">
                        {[
                          { label: '-15%', mult: 0.85 },
                          { label: isAr ? 'السوق' : 'Mkt', mult: 1.0 },
                          { label: '+15%', mult: 1.15 },
                          { label: '+30%', mult: 1.3 },
                        ].map((chip) => {
                          const targetVal = Math.max(bounds.minPrice, Math.round(bounds.refPrice * chip.mult));
                          return (
                            <button
                              key={chip.label}
                              type="button"
                              onClick={() => setGlobalCustomPriceInput(String(targetVal))}
                              className="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-amber-300 cursor-pointer"
                            >
                              {chip.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-bulk-submit-btn="true"
                      disabled={!postPrev.canPost}
                      onClick={() =>
                        onPostGlobalBulk(globalPostItem, globalPostQty, 'market', useBulkEscort, {
                          side: globalOrderSide,
                          customUnitPrice: effectivePrice,
                        })
                      }
                      className={`w-full min-h-[42px] sm:min-h-[36px] rounded-lg disabled:opacity-35 disabled:cursor-not-allowed border px-3 py-1.5 font-black text-xs cursor-pointer transition ${
                        isBuyOrder
                          ? 'bg-sky-600/30 hover:bg-sky-600/45 text-sky-100 border-sky-400/55'
                          : 'bg-fuchsia-600/30 hover:bg-fuchsia-600/45 text-fuchsia-100 border-fuchsia-400/55'
                      }`}
                    >
                      {postPrev.canPost
                        ? isBuyOrder
                          ? isAr
                            ? `نشر عرض الشراء ($${(postPrev.escrowRequired + postPrev.escortFee).toLocaleString('en-US')})`
                            : `Post Buy Order ($${(postPrev.escrowRequired + postPrev.escortFee).toLocaleString('en-US')})`
                          : isAr
                          ? `نشر عرض البيع ($${postPrev.grossValue.toLocaleString('en-US')})`
                          : `Post Sell Order ($${postPrev.grossValue.toLocaleString('en-US')})`
                        : isAr
                        ? postPrev.lockReasonAr
                        : postPrev.lockReasonEn}
                    </button>
                  </div>

                  {/* Live Order Telemetry Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-950/90 border border-white/[0.06] px-3 py-2 text-[10px] font-mono">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-zinc-300">
                        {isBuyOrder && postPrev.escortFee > 0 ? (
                          <>
                            {isAr ? 'ضمان:' : 'Escrow:'}{' '}
                            <strong className="text-zinc-100">${postPrev.escrowRequired.toLocaleString('en-US')}</strong>
                            {' + '}
                            {isAr ? 'قافلة:' : 'Escort:'}{' '}
                            <strong className="text-amber-300">${postPrev.escortFee.toLocaleString('en-US')}</strong>
                            {' = '}
                            {isAr ? 'الإجمالي:' : 'Total:'}{' '}
                            <strong className="text-sky-300">
                              ${(postPrev.escrowRequired + postPrev.escortFee).toLocaleString('en-US')}
                            </strong>
                          </>
                        ) : !isBuyOrder && postPrev.escortFee > 0 ? (
                          <>
                            {isAr ? 'قيمة العرض:' : 'Order Value:'}{' '}
                            <strong className="text-zinc-100">${postPrev.grossValue.toLocaleString('en-US')}</strong>
                            {' • '}
                            {isAr ? 'رسوم قافلة:' : 'Escort:'}{' '}
                            <strong className="text-amber-300">-${postPrev.escortFee.toLocaleString('en-US')}</strong>
                          </>
                        ) : (
                          <>
                            {isAr ? 'إجمالي الصفقة:' : 'Order Total:'}{' '}
                            <strong className="text-zinc-100">${postPrev.grossValue.toLocaleString('en-US')}</strong>
                          </>
                        )}
                      </span>
                      <span
                        className={`font-bold ${
                          postPrev.estFillChancePct >= 45
                            ? 'text-emerald-400'
                            : postPrev.estFillChancePct > 0
                            ? 'text-amber-300'
                            : 'text-rose-400'
                        }`}
                      >
                        {isAr
                          ? `فرصة تنفيذ AI يوميًا: ${postPrev.estFillChancePct}%`
                          : `Est. Daily AI Fill: ${postPrev.estFillChancePct}%`}
                      </span>
                      <span className="text-zinc-400">
                        {isAr ? `كمين: ${postPrev.effectiveRiskPct}%` : `Ambush: ${postPrev.effectiveRiskPct}%`}
                      </span>
                    </div>
                    <span className="text-zinc-400">
                      {postPrev.estFillChancePct === 0
                        ? isAr
                          ? 'سعر خارج نطاق AI — متاح للاعبين الأونلاين فقط أو عدّل السعر'
                          : 'Outside AI range — MP players only unless price adjusted'
                        : isBuyOrder
                        ? postPrev.escortFee > 0
                          ? isAr
                            ? `الضمان ($${postPrev.escrowRequired.toLocaleString('en-US')}) يُسترد 100% عند الإلغاء • رسوم القافلة غير مستردة`
                            : `Escrow ($${postPrev.escrowRequired.toLocaleString('en-US')}) 100% refundable on Cancel • Escort fee non-refundable`
                          : isAr
                          ? 'الضمان محجوز ويُسترد 100% عند الإلغاء'
                          : 'Escrow locked — 100% refundable on Cancel'
                        : isAr
                        ? 'صفر ضريبة وسطاء • صالح 5 أيام • قابل للإلغاء'
                        : '0% broker tax • 5d board • Cancellable anytime'}
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Active Cartel Bulk Order Book (Your Sell & Buy Orders + Online Players' Orders, with Instant Cancel) */}
          {(bulkMarket.globalListings || []).length > 0 && (
            <div
              data-global-bulk-board="true"
              data-alert-focus="market-bulk-board"
              className="bg-zinc-900/75 border border-fuchsia-500/30 rounded-xl p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-fuchsia-300 text-xs">
                  {isAr
                    ? `دفتر أوامر الكارتيل النشطة (${bulkMarket.globalListings?.length ?? 0})`
                    : `Live Cartel Bulk Order Book (${bulkMarket.globalListings?.length ?? 0})`}
                </div>
                <span className="text-[10px] font-mono text-zinc-400">
                  {isAr
                    ? 'يمكنك إلغاء أي صفقة خاصة بك فورًا من هنا'
                    : 'Cancel any of your own active orders anytime'}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {(bulkMarket.globalListings || []).map((gl) => {
                  const gItem = COMMODITY_MAP[gl.commodityId];
                  const gOrigin = CITY_MAP[gl.originCityId];
                  const isMine =
                    gl.sellerId === myActorId || (myActorId === 'player' && gl.sellerId === 'player');
                  const isBuySide = gl.side === 'buy';
                  const daysLeft = Math.max(1, gl.expiresDay - state.day);
                  const totalVal = Math.round(gl.qty * gl.unitPrice);
                  const fillPct = Math.round(
                    estimateGlobalBulkFillChance(
                      state,
                      gl.commodityId,
                      gl.originCityId,
                      gl.unitPrice,
                      gl.purity,
                      isBuySide ? 'buy' : 'sell'
                    ) * 100
                  );
                  const myAvailForBuyOrder = !isMine && isBuySide
                    ? getLocalBulkAvailableQty(state, gl.commodityId)
                    : 0;
                  return (
                    <div
                      key={gl.id}
                      data-bulk-order-card={gl.id}
                      data-alert-focus={`bulk-order-${gl.id}`}
                      className={`bg-zinc-950/95 border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 ${
                        isBuySide ? 'border-sky-500/35' : 'border-fuchsia-500/30'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded border ${
                              isBuySide
                                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                                : 'bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-200'
                            }`}
                          >
                            {isBuySide ? (isAr ? 'طلب شراء' : 'BUY ORDER') : isAr ? 'عرض بيع' : 'SELL ORDER'}
                          </span>
                          <span className="font-bold text-zinc-100 truncate">
                            {gl.qty}× {isAr ? gItem?.nameAr : gItem?.nameEn}
                          </span>
                          <span className="text-[10px] font-mono text-amber-300 font-bold">
                            @${gl.unitPrice.toLocaleString('en-US')}/{isAr ? 'وحدة' : 'u'}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-zinc-400 flex flex-wrap items-center gap-x-2">
                          <span>{isAr ? gOrigin?.nameAr : gOrigin?.nameEn}</span>
                          <span>• ${totalVal.toLocaleString('en-US')}</span>
                          <span>• AI {fillPct}%/{isAr ? 'ي' : 'd'}</span>
                          <span>• {isAr ? `كمين ${gl.lockedRiskPct}%` : `Risk ${gl.lockedRiskPct}%`}</span>
                          <span>• {daysLeft}{isAr ? 'ي' : 'd'}</span>
                        </div>
                      </div>

                      {isMine && onCancelGlobalBulk ? (
                        <button
                          type="button"
                          data-bulk-cancel={gl.id}
                          disabled={isCrisis}
                          onClick={() => onCancelGlobalBulk(gl.id)}
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 disabled:opacity-35 text-rose-200 border border-rose-500/45 font-bold text-[11px] shrink-0 cursor-pointer transition"
                        >
                          {isBuySide
                            ? isAr
                              ? 'إلغاء (استرداد 100%)'
                              : 'Cancel (100% Refund)'
                            : isAr
                            ? 'إلغاء الشحنة'
                            : 'Cancel Order'}
                        </button>
                      ) : !isMine && !isBuySide && onBuyGlobalBulk ? (
                        <button
                          type="button"
                          disabled={isCrisis || layingLow}
                          onClick={() => onBuyGlobalBulk(gl.id)}
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 disabled:opacity-35 text-emerald-200 border border-emerald-500/40 font-bold text-[11px] shrink-0 cursor-pointer transition"
                        >
                          {isAr
                            ? `شراء ($${totalVal.toLocaleString('en-US')})`
                            : `Buy ($${totalVal.toLocaleString('en-US')})`}
                        </button>
                      ) : !isMine && isBuySide && onFillGlobalBulkBuy ? (
                        <button
                          type="button"
                          disabled={isCrisis || layingLow || myAvailForBuyOrder < gl.qty}
                          onClick={() => onFillGlobalBulkBuy(gl.id)}
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 disabled:opacity-35 text-sky-200 border border-sky-400/45 font-bold text-[11px] shrink-0 cursor-pointer transition"
                        >
                          {isAr
                            ? `توريد وبيع (+$${totalVal.toLocaleString('en-US')})`
                            : `Sell Into Order (+$${totalVal.toLocaleString('en-US')})`}
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {bulkMarket.tenders.length === 0 ? (
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-6 text-center space-y-2">
              <p className="text-zinc-400">
                {isAr
                  ? 'لا توجد عقود حاويات نشطة حاليًا — اضغط تحديث العقود أو أنهِ اليوم.'
                  : 'No active container tenders yet — click Refresh or advance the day.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {bulkMarket.tenders.map((t) => {
                const item = COMMODITY_MAP[t.commodityId];
                const tCity = CITY_MAP[t.cityId];
                const prev = getBulkTenderPreview(state, t, useBulkEscort);
                const isBuy = t.kind === 'buy_container';
                return (
                  <div
                    key={t.id}
                    className={`bg-zinc-950/90 border rounded-2xl p-4 space-y-3 transition hover:border-white/[0.16] ${
                      t.vipOnly
                        ? 'border-amber-500/50 shadow-[0_0_24px_rgba(245,158,11,0.08)]'
                        : isBuy
                        ? 'border-sky-500/35'
                        : 'border-emerald-500/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                              isBuy
                                ? 'bg-sky-500/20 text-sky-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {isBuy
                              ? isAr
                                ? 'شراء حاوية'
                                : 'IMPORT CONTAINER'
                              : isAr
                              ? 'عقد تصدير'
                              : 'EXPORT CONTRACT'}
                          </span>
                          {t.vipOnly && (
                            <span className="text-[10px] font-mono font-black bg-amber-500/25 text-amber-300 px-1.5 py-0.5 rounded">
                              VIP • PATRON+
                            </span>
                          )}
                        </div>
                        <div className="font-black text-sm text-zinc-100 mt-1">
                          {t.qty}× {isAr ? item?.nameAr : item?.nameEn}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {isAr ? t.sponsorNameAr : t.sponsorNameEn} •{' '}
                          <span className="text-zinc-300 font-semibold">
                            {isAr ? tCity?.nameAr : tCity?.nameEn}
                          </span>
                        </div>
                      </div>
                      <div className="text-end font-mono shrink-0">
                        <div className="font-black text-emerald-400">
                          ${prev.totalValue.toLocaleString()}
                        </div>
                        <div className="text-[10px] text-zinc-400">
                          ${t.unitPrice.toLocaleString()}/u
                          {prev.escortFee > 0 && (
                            <span className="text-amber-300 ms-1">
                              +${prev.escortFee.toLocaleString()} {isAr ? 'قافلة' : 'escort'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono text-center bg-zinc-950 border border-zinc-800 rounded-lg p-2">
                      <div>
                        <div className="text-zinc-500">{isAr ? 'خطر الكمين' : 'Ambush Risk'}</div>
                        <div
                          className={`font-bold ${
                            prev.effectiveRiskPct <= 10
                              ? 'text-emerald-400'
                              : prev.effectiveRiskPct <= 22
                              ? 'text-amber-300'
                              : 'text-rose-400'
                          }`}
                        >
                          {prev.effectiveRiskPct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-zinc-500">{isAr ? 'تأمين موصى' : 'Rec. Escort'}</div>
                        <div className="text-sky-300 font-bold">{t.recommendedEscortFp} FP</div>
                      </div>
                      <div>
                        <div className="text-zinc-500">{isAr ? 'ينتهي خلال' : 'Expires'}</div>
                        <div className="text-zinc-200 font-bold">
                          {Math.max(1, t.expiresDay - state.day + 1)}d
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!prev.canExecute || !onExecuteBulkTender}
                      onClick={() => onExecuteBulkTender?.(t.id, useBulkEscort)}
                      className={`w-full min-h-[38px] rounded-xl font-bold cursor-pointer transition disabled:opacity-35 border ${
                        isBuy
                          ? 'bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border-sky-500/45'
                          : 'bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 border-emerald-500/45'
                      }`}
                    >
                      {prev.canExecute
                        ? isBuy
                          ? isAr
                            ? `شراء الحاوية ($${(prev.totalValue + prev.escortFee).toLocaleString()})`
                            : `Buy Container ($${(prev.totalValue + prev.escortFee).toLocaleString()})`
                          : isAr
                          ? `تنفيذ عقد التصدير (+$${prev.totalValue.toLocaleString()})`
                          : `Ship Export Contract (+$${prev.totalValue.toLocaleString()})`
                        : isAr
                        ? prev.lockReasonAr
                        : prev.lockReasonEn}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
