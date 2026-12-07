import React, { useCallback, useEffect, useState } from 'react';
import { formatSignedMoney } from '../utils/format';
import { subscribeNestedBack } from '../utils/nativeBridge';
import { OverlayPortal } from './ui/OverlayPortal';
import {
  Crown,
  Flame,
  Lock,
  TrendingDown,
  TrendingUp,
  Warehouse,
  X,
} from 'lucide-react';
import {
  Commodity,
  CommodityCategory,
  InventoryItem,
  Lang,
  MarketItemStatus,
  MarketPriceEntry,
} from '../engine/types';

export interface MarketRowData {
  c: Commodity;
  p: MarketPriceEntry;
  stock: number;
  demand: number;
  status: MarketItemStatus;
  thirst: number;
  thirstMult: number;
  inv: InventoryItem | undefined;
  ownedQty: number;
  purity: number;
  buyUnitPrice: number;
  sellUnitPrice: number;
  diffPct: number;
  unitProfit: number;
  maxBuy: number;
  maxSell: number;
  maxHoard: number;
  myShare?: number;
  isMonopoly?: boolean;
  rivalShare?: number;
}

interface Props {
  rows: MarketRowData[];
  lang: Lang;
  brokerTax: number;
  hasLocalStash: boolean;
  locked?: boolean;
  onBuy: (id: string, qty: number) => void;
  onSell: (id: string, qty: number) => void;
  onHoardStash?: (id: string, qty: number) => void;
}

const CATEGORY_STRIPE: Record<CommodityCategory, string> = {
  cannabis: 'border-s-emerald-500',
  pharma: 'border-s-sky-500',
  hallucinogens: 'border-s-purple-500',
  stimulants: 'border-s-amber-400',
  depressants: 'border-s-rose-500',
};

const CATEGORY_DOT: Record<CommodityCategory, string> = {
  cannabis: 'bg-emerald-500',
  pharma: 'bg-sky-500',
  hallucinogens: 'bg-purple-500',
  stimulants: 'bg-amber-400',
  depressants: 'bg-rose-500',
};

function formatCompactPrice(price: number): string {
  if (price >= 10_000) return `$${(price / 1000).toFixed(1)}k`;
  return `$${price.toLocaleString()}`;
}

interface TileProps {
  row: MarketRowData;
  isAr: boolean;
  selected: boolean;
  locked: boolean;
  onSelect: (id: string) => void;
  onQuickBuyMax: (id: string, qty: number) => void;
  onQuickSellAll: (id: string, qty: number) => void;
}

const MatrixTile: React.FC<TileProps> = React.memo(
  ({ row, isAr, selected, locked, onSelect, onQuickBuyMax, onQuickSellAll }) => {
    const {
      c,
      p,
      stock,
      demand,
      status,
      thirst,
      ownedQty,
      purity,
      diffPct,
      maxBuy,
      maxSell,
      myShare = 0,
      isMonopoly = false,
      rivalShare = 0,
    } = row;

    const maxStockRef = Math.max(1, p.maxStock || stock || 1);
    const stockPct = Math.max(0, Math.min(100, Math.round((stock / maxStockRef) * 100)));

    const isHotDrought = thirst >= 45;
    let cardFrame =
      'bg-zinc-900/90 border-zinc-800/95 hover:border-zinc-600/90 hover:bg-zinc-900';

    if (selected) {
      cardFrame =
        'bg-emerald-950/30 border-emerald-400 ring-1 ring-emerald-400/70 shadow-[0_0_16px_rgba(16,185,129,0.22)]';
    } else if (status === 'crackdown') {
      cardFrame =
        'bg-rose-950/20 border-rose-500/50 hover:border-rose-400/80 shadow-[inset_0_0_12px_rgba(244,63,94,0.08)]';
    } else if (status === 'shortage' || isHotDrought) {
      cardFrame =
        'bg-amber-950/20 border-amber-500/55 hover:border-amber-400/85 shadow-[inset_0_0_12px_rgba(245,158,11,0.08)]';
    } else if (status === 'surplus') {
      cardFrame =
        'bg-emerald-950/20 border-emerald-500/50 hover:border-emerald-400/80 shadow-[inset_0_0_12px_rgba(16,185,129,0.08)]';
    } else if (ownedQty > 0) {
      cardFrame = 'bg-zinc-900/95 border-sky-500/45 hover:border-sky-400/80';
    }

    const stockBarColor =
      stock === 0
        ? 'bg-rose-500/80'
        : status === 'surplus'
        ? 'bg-emerald-400'
        : status === 'shortage' || isHotDrought
        ? 'bg-amber-400'
        : 'bg-zinc-500/75';

    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(c.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(c.id);
          }
        }}
        className={`group relative rounded-xl border border-s-[3px] p-2.5 flex flex-col justify-between gap-1.5 text-start cursor-pointer select-none transition-all overflow-hidden ${CATEGORY_STRIPE[c.category]} ${cardFrame}`}
      >
        {/* Row 1: Commodity Name + Owned / Status Badge */}
        <div className="flex items-start justify-between gap-1 min-w-0">
          <div className="min-w-0">
            <div className="font-bold text-xs text-zinc-100 truncate leading-tight flex items-center gap-1">
              <span className="truncate">{isAr ? c.nameAr : c.nameEn}</span>
              {c.id === 'fentanyl' && (
                <span className="text-[8px] font-mono font-black bg-rose-500/25 text-rose-300 px-1 rounded shrink-0">
                  FBI
                </span>
              )}
            </div>
            <div className="text-[10px] font-mono text-zinc-500 leading-tight mt-0.5 flex items-center gap-1">
              <span>{c.weight}w</span>
              {thirst >= 25 && (
                <span className="text-amber-300 font-bold">
                  • {Math.round(thirst)}%🔥
                </span>
              )}
              {isMonopoly ? (
                <span className="inline-flex items-center gap-0.5 text-amber-300 font-bold">
                  • <Crown className="w-2.5 h-2.5 inline" />{Math.round(myShare)}%
                </span>
              ) : myShare >= 15 ? (
                <span className="text-sky-300 font-bold">• {Math.round(myShare)}%</span>
              ) : rivalShare >= 50 ? (
                <span className="text-rose-400">• R{Math.round(rivalShare)}%</span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col items-end gap-0.5 shrink-0">
            {ownedQty > 0 && (
              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/35 leading-none">
                ×{ownedQty}
                {purity > 1.05 ? '★' : ''}
              </span>
            )}
            {status !== 'normal' && (
              <span
                className={`text-[8px] font-bold uppercase tracking-wide px-1 py-0.5 rounded leading-none ${
                  status === 'surplus'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : status === 'shortage'
                    ? 'bg-amber-500/25 text-amber-300'
                    : 'bg-rose-600/25 text-rose-300'
                }`}
              >
                {status === 'surplus'
                  ? isAr
                    ? 'فائض'
                    : 'SURPLUS'
                  : status === 'shortage'
                  ? isAr
                    ? 'شحّ'
                    : 'SHORT'
                  : isAr
                  ? 'حملة'
                  : 'RAIDED'}
              </span>
            )}
          </div>
        </div>

        {/* Row 2: Price + Trend / vs Avg + Desktop Hover Micro-Actions */}
        <div className="flex items-end justify-between gap-1 pt-0.5">
          <div className="font-mono min-w-0">
            <div className="flex items-center gap-1 text-sm font-black text-zinc-100 leading-none">
              <span className="truncate">{formatCompactPrice(p.price)}</span>
              {p.trend === 'up' && (
                <TrendingUp className="w-3 h-3 text-emerald-400 shrink-0" />
              )}
              {p.trend === 'down' && (
                <TrendingDown className="w-3 h-3 text-rose-400 shrink-0" />
              )}
            </div>
          </div>

          {/* Default vsAvg pill (swaps to 1-click Max/All on Desktop hover only when unlocked) */}
          <span
            className={`font-mono text-[10px] font-bold px-1 py-0.5 rounded leading-none shrink-0 ${
              locked ? '' : 'md:group-hover:hidden'
            } ${
              diffPct <= -15
                ? 'bg-emerald-500/20 text-emerald-300'
                : diffPct >= 20
                ? 'bg-amber-500/20 text-amber-300'
                : 'text-zinc-400'
            }`}
          >
            {diffPct > 0 ? `+${diffPct}%` : `${diffPct}%`}
          </span>

          {/* Desktop Quick Hover Trade Pills (strictly hidden while Laying Low) */}
          {!locked && (
          <div className="hidden md:group-hover:flex items-center gap-1 shrink-0">
            {maxBuy > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickBuyMax(c.id, maxBuy);
                }}
                title={isAr ? `شراء الأقصى (${maxBuy})` : `Quick Buy Max (${maxBuy})`}
                className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-[9px] font-black leading-none cursor-pointer shadow-sm"
              >
                +{maxBuy}
              </button>
            )}
            {maxSell > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickSellAll(c.id, maxSell);
                }}
                title={isAr ? `بيع الكل (${maxSell})` : `Quick Sell All (${maxSell})`}
                className="px-1.5 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-mono text-[9px] font-black leading-none cursor-pointer shadow-sm"
              >
                {isAr ? 'بيع' : 'ALL'}
              </button>
            )}
          </div>
          )}
        </div>

        {/* Bottom Micro Stock/Demand Bar */}
        <div
          className="h-1 w-full bg-zinc-800/90 rounded-full overflow-hidden"
          title={
            isAr
              ? `متاح: ${stock} • طلب: ${demand}`
              : `Stock: ${stock} • Demand: ${demand}`
          }
        >
          <div
            className={`h-full transition-all duration-300 ${stockBarColor}`}
            style={{ width: `${stock === 0 ? 100 : Math.max(6, stockPct)}%` }}
          />
        </div>
      </div>
    );
  }
);
MatrixTile.displayName = 'MatrixTile';

export const MarketMatrixView: React.FC<Props> = ({
  rows,
  lang,
  brokerTax,
  hasLocalStash,
  locked = false,
  onBuy,
  onSell,
  onHoardStash,
}) => {
  const isAr = lang === 'ar';
  const [selectedId, setSelectedId] = useState<string>(rows[0]?.c.id || 'weed');
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);

  // Close mobile ticket sheet on Escape/Back & lock background scroll while open
  useEffect(() => {
    if (!mobileSheetOpen) return;
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const unsubBack = subscribeNestedBack(() => setMobileSheetOpen(false));
    return () => {
      if (typeof document !== 'undefined') {
        document.body.style.overflow = prevOverflow;
      }
      window.removeEventListener('keydown', onKey);
      unsubBack();
    };
  }, [mobileSheetOpen]);

  // P0 Fix: Keep useCallback strictly above early return so hook order never violates Rules of Hooks
  const handleTileSelect = useCallback((id: string) => {
    setSelectedId(id);
    // On phones (< 768px), tapping any tile opens the thumb Trade Ticket sheet immediately
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileSheetOpen(true);
    }
  }, []);

  if (rows.length === 0) return null;

  const activeRow = rows.find((r) => r.c.id === selectedId) || rows[0];
  const {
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
  } = activeRow;

  const showHoard = Boolean(hasLocalStash && onHoardStash);

  return (
    <div className="space-y-2.5">
      {/* ================= DESKTOP DOCKED TRADE TICKET (>= 768px) ================= */}
      <div className="hidden md:block bg-zinc-900/95 border border-zinc-700/80 rounded-xl p-3 shadow-lg space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Selected Commodity Identity & Live Telemetry */}
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`w-2.5 h-8 rounded-full shrink-0 ${CATEGORY_DOT[c.category]}`}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-black text-sm text-zinc-100">
                  {isAr ? c.nameAr : c.nameEn}
                </h3>
                <span className="text-[10px] font-mono text-zinc-400">
                  ({c.weight}w)
                </span>
                <span className="font-mono font-black text-sm text-emerald-300">
                  ${p.price.toLocaleString()}
                </span>
                <span
                  className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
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
                {status !== 'normal' && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                      status === 'surplus'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : status === 'shortage'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-rose-600/20 text-rose-300 border-rose-500/40'
                    }`}
                  >
                    {status === 'surplus'
                      ? isAr
                        ? 'فائض'
                        : 'Surplus'
                      : status === 'shortage'
                      ? isAr
                        ? 'نقص حاد'
                        : 'Shortage'
                      : isAr
                      ? 'حملة أمنية'
                      : 'Crackdown'}
                  </span>
                )}
                {thirst >= 25 && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/35 px-1.5 py-0.5 rounded">
                    <Flame className="w-3 h-3" />
                    {Math.round(thirst)}% (×{thirstMult.toFixed(2)})
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-zinc-400 mt-0.5">
                <span>
                  {isAr ? 'متاح:' : 'In:'}{' '}
                  <strong className={stock === 0 ? 'text-rose-400' : 'text-emerald-300'}>
                    {stock}
                  </strong>
                </span>
                <span>
                  {isAr ? 'طلب:' : 'Dem:'}{' '}
                  <strong className={demand === 0 ? 'text-rose-400' : 'text-amber-300'}>
                    {demand}
                  </strong>
                </span>
                {p.prevPrice !== p.price && (
                  <span className="text-zinc-500">
                    {isAr ? `24س: $${p.prevPrice.toLocaleString()}` : `24h: $${p.prevPrice.toLocaleString()}`}
                  </span>
                )}
                <span>
                  {isAr ? 'بحوزتك:' : 'Owned:'}{' '}
                  <strong className="text-sky-300">{ownedQty}</strong>
                  {ownedQty > 0 && purity > 1.01 && (
                    <span className="text-emerald-400 ms-1">({purity.toFixed(2)}x)</span>
                  )}
                </span>
                {inv && ownedQty > 0 && (
                  <span>
                    {isAr ? 'متوسط:' : 'Avg:'} ${inv.avgCost.toLocaleString()} (
                    <strong
                      className={unitProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}
                    >
                      {formatSignedMoney(unitProfit)}/{isAr ? 'وحدة' : 'u'}
                    </strong>
                    )
                  </span>
                )}
                {brokerTax > 0 && (
                  <span className="text-rose-400">
                    {isAr ? 'ش:' : 'B:'} ${buyUnitPrice.toLocaleString()} •{' '}
                    {isAr ? 'ب:' : 'S:'} ${sellUnitPrice.toLocaleString()}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Direct Execution Controls (1-Click Buy / Sell / Hoard — Visually Locked during Go Dark) */}
          {locked ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-950/55 border border-sky-500/45 text-sky-300 font-bold text-xs select-none cursor-not-allowed">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isAr
                  ? 'التداول مغلق أثناء الاختفاء (Go Dark)'
                  : 'Trading Locked (Laying Low)'}
              </span>
            </div>
          ) : (
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
            {/* Buy Cluster */}
            <div className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 p-1 rounded-lg">
              <button
                type="button"
                disabled={locked || maxBuy <= 0}
                onClick={() => onBuy(c.id, 1)}
                className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 disabled:opacity-30 text-emerald-300 font-bold cursor-pointer"
              >
                +1
              </button>
              <button
                type="button"
                disabled={locked || maxBuy <= 0}
                onClick={() => onBuy(c.id, Math.min(10, maxBuy))}
                className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 disabled:opacity-30 text-emerald-300 font-bold cursor-pointer"
              >
                +{Math.min(10, maxBuy || 10)}
              </button>
              <button
                type="button"
                disabled={locked || maxBuy <= 0}
                onClick={() => onBuy(c.id, Math.min(50, maxBuy))}
                className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 disabled:opacity-30 text-emerald-300 font-bold cursor-pointer"
              >
                +{Math.min(50, maxBuy || 50)}
              </button>
              <button
                type="button"
                disabled={locked || maxBuy <= 0}
                onClick={() => onBuy(c.id, maxBuy)}
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white font-sans font-bold cursor-pointer"
              >
                {isAr
                  ? `الأقصى${maxBuy > 0 ? ` (${maxBuy})` : ''}`
                  : `Max${maxBuy > 0 ? ` (${maxBuy})` : ''}`}
              </button>
            </div>

            {/* Sell Cluster */}
            <div className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 p-1 rounded-lg">
              <button
                type="button"
                disabled={locked || maxSell <= 0}
                onClick={() => onSell(c.id, 1)}
                className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/40 disabled:opacity-30 text-amber-300 font-bold cursor-pointer"
              >
                -1
              </button>
              <button
                type="button"
                disabled={locked || maxSell <= 0}
                onClick={() => onSell(c.id, Math.min(10, maxSell))}
                className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/40 disabled:opacity-30 text-amber-300 font-bold cursor-pointer"
              >
                -{Math.min(10, maxSell || 10)}
              </button>
              <button
                type="button"
                disabled={locked || maxSell <= 0}
                onClick={() => onSell(c.id, maxSell)}
                className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-30 text-zinc-950 font-sans font-black cursor-pointer"
              >
                {isAr
                  ? `الكل${maxSell > 0 ? ` (${maxSell})` : ''}`
                  : `All${maxSell > 0 ? ` (${maxSell})` : ''}`}
              </button>
            </div>

            {/* Hoard to Local Stash */}
            {showHoard && onHoardStash && (
              <button
                type="button"
                disabled={locked || maxHoard <= 0}
                onClick={() => onHoardStash(c.id, maxHoard)}
                title={
                  isAr
                    ? 'شفط السوق للمخزن السري لتعطيش المدينة!'
                    : 'Hoard directly into Stash House to squeeze supply!'
                }
                className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 disabled:opacity-30 text-purple-200 border border-purple-500/40 font-sans font-bold cursor-pointer"
              >
                <Warehouse className="w-3.5 h-3.5" />
                <span>{isAr ? 'تخزين' : 'Hoard'}</span>
              </button>
            )}
          </div>
          )}
        </div>
      </div>

      {/* Phone Helper Hint */}
      <div className="md:hidden text-[11px] text-zinc-400 px-1 flex items-center justify-between">
        <span>
          {isAr
            ? 'اضغط على أي منتج لفتح نافذة التداول السريعة'
            : 'Tap any tile to open the Quick Trade Ticket'}
        </span>
        <span className="font-mono text-emerald-400 font-bold">
          {rows.length} {isAr ? 'منتج' : 'items'}
        </span>
      </div>

      {/* ================= RESPONSIVE 5×4 MATRIX BOARD (PC: 5 cols | Tablet: 4 | Phone: 2) ================= */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2">
        {rows.map((row) => (
          <MatrixTile
            key={row.c.id}
            row={row}
            isAr={isAr}
            selected={row.c.id === activeRow.c.id}
            locked={locked}
            onSelect={handleTileSelect}
            onQuickBuyMax={onBuy}
            onQuickSellAll={onSell}
          />
        ))}
      </div>

      {/* ================= PHONE QUICK TRADE TICKET BOTTOM SHEET (< 768px) ================= */}
      {mobileSheetOpen && (
        <OverlayPortal>
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="md:hidden fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-end bl-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileSheetOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? c.nameAr : c.nameEn}
            onClick={(e) => e.stopPropagation()}
            className="bg-zinc-950 border-t border-zinc-700/90 rounded-t-3xl w-full max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl text-xs bl-sheet-in"
          >
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="w-10 h-1 rounded-full bg-white/20" />
            </div>

            {/* Sticky Sheet Header */}
            <div className="flex items-start justify-between gap-2 px-4 pt-1.5 pb-3 border-b border-white/[0.08] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-2 h-9 rounded-full shrink-0 ${CATEGORY_DOT[c.category]}`}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="font-black text-base text-zinc-100 truncate">
                      {isAr ? c.nameAr : c.nameEn}
                    </h3>
                    <span className="text-[11px] font-mono text-zinc-400">
                      ({c.weight}w)
                    </span>
                    {status !== 'normal' && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          status === 'surplus'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : status === 'shortage'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-rose-600/25 text-rose-300'
                        }`}
                      >
                        {status === 'surplus'
                          ? isAr
                            ? 'فائض'
                            : 'Surplus'
                          : status === 'shortage'
                          ? isAr
                            ? 'نقص حاد'
                            : 'Shortage'
                          : isAr
                          ? 'حملة'
                          : 'Crackdown'}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {isAr ? c.descAr : c.descEn}
                  </div>
                </div>
              </div>

              <button
                type="button"
                aria-label={isAr ? 'إغلاق' : 'Close'}
                onClick={() => setMobileSheetOpen(false)}
                className="w-11 h-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body — guarantees Buy, Sell & Hoard are 100% visible & reachable */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-safe-modal space-y-3.5">
            {/* Live Metrics Strip */}
            <div className="grid grid-cols-4 gap-1.5 bg-zinc-900 border border-zinc-800 rounded-xl p-2.5 font-mono text-center">
              <div>
                <div className="text-[9px] text-zinc-500 font-sans">
                  {isAr ? 'السعر' : 'Price'}
                </div>
                <div className="font-black text-emerald-300 text-sm">
                  ${p.price.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[9px] text-zinc-500 font-sans">
                  {isAr ? 'المتاح' : 'Stock'}
                </div>
                <div className={stock === 0 ? 'font-bold text-rose-400' : 'font-bold text-zinc-100'}>
                  {stock}
                </div>
              </div>
              <div>
                <div className="text-[9px] text-zinc-500 font-sans">
                  {isAr ? 'الطلب' : 'Demand'}
                </div>
                <div className={demand === 0 ? 'font-bold text-rose-400' : 'font-bold text-amber-300'}>
                  {demand}
                </div>
              </div>
              <div>
                <div className="text-[9px] text-zinc-500 font-sans">
                  {isAr ? 'بحوزتك' : 'Owned'}
                </div>
                <div className="font-bold text-sky-300">
                  {ownedQty}
                  {ownedQty > 0 && purity > 1.01 ? ` (${purity.toFixed(1)}x)` : ''}
                </div>
              </div>
            </div>

            {(inv && ownedQty > 0) || brokerTax > 0 || thirst >= 25 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 font-mono text-[11px]">
                {inv && ownedQty > 0 && (
                  <span className="text-zinc-400">
                    {isAr ? 'متوسط:' : 'Avg:'} ${inv.avgCost.toLocaleString()} •{' '}
                    <strong
                      className={unitProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}
                    >
                      {formatSignedMoney(unitProfit)}/{isAr ? 'وحدة' : 'u'}
                    </strong>
                  </span>
                )}
                {thirst >= 25 && (
                  <span className="text-amber-300 font-bold">
                    {isAr ? `عطش ${Math.round(thirst)}%` : `Thirst ${Math.round(thirst)}%`} (×
                    {thirstMult.toFixed(2)})
                  </span>
                )}
                {brokerTax > 0 && (
                  <span className="text-rose-400">
                    {isAr ? 'ش:' : 'B:'} ${buyUnitPrice.toLocaleString()} •{' '}
                    {isAr ? 'ب:' : 'S:'} ${sellUnitPrice.toLocaleString()}
                  </span>
                )}
              </div>
            ) : null}

            {locked && (
              <div className="flex items-center gap-2 bg-sky-950/55 border border-sky-500/50 text-sky-200 rounded-xl px-3 py-2 text-[11px] font-bold">
                <Lock className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span>
                  {isAr
                    ? 'التداول مغلق مؤقتًا أثناء الاختفاء (Go Dark) — اكسر الاختفاء للعودة للبيع والشراء.'
                    : 'Trading is locked while Laying Low (Go Dark) — break cover to trade.'}
                </span>
              </div>
            )}

            {/* Phone Buy Controls */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                {isAr ? 'شراء فوري' : 'Instant Buy'}
              </div>
              <div className="grid grid-cols-4 gap-1.5 font-mono">
                <button
                  type="button"
                  disabled={locked || maxBuy <= 0}
                  onClick={() => onBuy(c.id, 1)}
                  className="min-h-[42px] rounded-xl bg-emerald-600/20 active:bg-emerald-600/40 disabled:opacity-30 text-emerald-300 border border-emerald-500/35 font-bold cursor-pointer"
                >
                  +1
                </button>
                <button
                  type="button"
                  disabled={locked || maxBuy <= 0}
                  onClick={() => onBuy(c.id, Math.min(10, maxBuy))}
                  className="min-h-[42px] rounded-xl bg-emerald-600/20 active:bg-emerald-600/40 disabled:opacity-30 text-emerald-300 border border-emerald-500/35 font-bold cursor-pointer"
                >
                  +{Math.min(10, maxBuy || 10)}
                </button>
                <button
                  type="button"
                  disabled={locked || maxBuy <= 0}
                  onClick={() => onBuy(c.id, Math.min(50, maxBuy))}
                  className="min-h-[42px] rounded-xl bg-emerald-600/20 active:bg-emerald-600/40 disabled:opacity-30 text-emerald-300 border border-emerald-500/35 font-bold cursor-pointer"
                >
                  +{Math.min(50, maxBuy || 50)}
                </button>
                <button
                  type="button"
                  disabled={locked || maxBuy <= 0}
                  onClick={() => onBuy(c.id, maxBuy)}
                  className="min-h-[42px] rounded-xl bg-emerald-600 active:bg-emerald-500 disabled:opacity-30 text-white font-sans font-black cursor-pointer"
                >
                  {isAr ? `أقصى (${maxBuy})` : `Max (${maxBuy})`}
                </button>
              </div>
            </div>

            {/* Phone Sell Controls */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                {isAr ? 'بيع فوري' : 'Instant Sell'}
              </div>
              <div className="grid grid-cols-3 gap-1.5 font-mono">
                <button
                  type="button"
                  disabled={locked || maxSell <= 0}
                  onClick={() => onSell(c.id, 1)}
                  className="min-h-[42px] rounded-xl bg-amber-500/20 active:bg-amber-500/40 disabled:opacity-30 text-amber-300 border border-amber-500/35 font-bold cursor-pointer"
                >
                  -1
                </button>
                <button
                  type="button"
                  disabled={locked || maxSell <= 0}
                  onClick={() => onSell(c.id, Math.min(10, maxSell))}
                  className="min-h-[42px] rounded-xl bg-amber-500/20 active:bg-amber-500/40 disabled:opacity-30 text-amber-300 border border-amber-500/35 font-bold cursor-pointer"
                >
                  -{Math.min(10, maxSell || 10)}
                </button>
                <button
                  type="button"
                  disabled={locked || maxSell <= 0}
                  onClick={() => onSell(c.id, maxSell)}
                  className="min-h-[42px] rounded-xl bg-amber-500 active:bg-amber-400 disabled:opacity-30 text-zinc-950 font-sans font-black cursor-pointer"
                >
                  {isAr ? `الكل (${maxSell})` : `All (${maxSell})`}
                </button>
              </div>
            </div>

            {/* Optional Hoard to Local Stash */}
            {showHoard && onHoardStash && (
              <button
                type="button"
                disabled={locked || maxHoard <= 0}
                onClick={() => onHoardStash(c.id, maxHoard)}
                className="w-full min-h-[42px] flex items-center justify-center gap-1.5 rounded-xl bg-purple-600/25 active:bg-purple-600/45 disabled:opacity-30 text-purple-200 border border-purple-500/40 font-bold cursor-pointer"
              >
                <Warehouse className="w-4 h-4" />
                <span>
                  {isAr
                    ? `شفط وتخزين بالمخزن السري (${maxHoard})`
                    : `Hoard into Local Stash (${maxHoard})`}
                </span>
              </button>
            )}
            </div>
          </div>
        </div>
        </OverlayPortal>
      )}
    </div>
  );
};
