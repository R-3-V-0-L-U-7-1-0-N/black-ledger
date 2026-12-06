import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Factory,
  Lock,
  Package,
  ShieldAlert,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { ASSET_BLUEPRINT_MAP } from '../data/assets';
import { CARGO_UPGRADES } from '../data/upgrades';
import {
  getCargoCapacity,
  getCargoUsed,
  getEffectiveBrokerTax,
} from '../engine/market';
import { getStashUsedWeight } from '../engine/economy';
import { getMonopolyPolicySellMultiplier } from '../engine/monopoly';
import { isLayingLow } from '../engine/heatOps';
import { GameState, Lang } from '../engine/types';
import { formatSignedMoney } from '../utils/format';

interface Props {
  open: boolean;
  state: GameState;
  lang: Lang;
  onClose: () => void;
  onSell: (commodityId: string, qty: number) => void;
  onDepositStash: (commodityId: string, qty: number) => void;
  onWithdrawStash?: (commodityId: string, qty: number) => void;
  onDumpCargo: (commodityId: string, qty: number) => void;
}

export const CargoModal: React.FC<Props> = ({
  open,
  state,
  lang,
  onClose,
  onSell,
  onDepositStash,
  onWithdrawStash,
  onDumpCargo,
}) => {
  const [view, setView] = useState<'pocket' | 'global'>('pocket');
  const [dumpTargetId, setDumpTargetId] = useState<string | null>(null);
  const [dumpQtyInput, setDumpQtyInput] = useState<string>('1');
  const [dumpConfirm, setDumpConfirm] = useState<boolean>(false);
  const [stashTargetId, setStashTargetId] = useState<string | null>(null);
  const [stashQtyInput, setStashQtyInput] = useState<string>('1');
  const [globalWithdrawId, setGlobalWithdrawId] = useState<string | null>(null);
  const [globalWithdrawInput, setGlobalWithdrawInput] = useState<string>('1');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isAr = lang === 'ar';
  const city = CITY_MAP[state.cityId];
  const isBlocked =
    state.gameOver || Boolean(state.activeRaid) || Boolean(state.activeTrial);
  const layingLow = isLayingLow(state);

  const cargoUsed = getCargoUsed(state.inventory);
  const cargoCap = getCargoCapacity(state);
  const freeWeight = Math.max(0, Math.round((cargoCap - cargoUsed) * 100) / 100);
  const fillPct = Math.min(100, Math.round((cargoUsed / Math.max(1, cargoCap)) * 100));

  const baseCargo = CARGO_UPGRADES[state.cargoLevel]?.capacity ?? 100;
  const runnerCargo = Math.max(0, cargoCap - baseCargo);
  const brokerTax = getEffectiveBrokerTax(state);
  const localStash = state.stashHouses?.[state.cityId];
  const localStashFree = localStash
    ? Math.max(0, localStash.capacity - getStashUsedWeight(localStash))
    : 0;

  const pocketItems = Object.entries(state.inventory)
    .filter(([, inv]) => inv && inv.qty > 0)
    .map(([cid, inv]) => {
      const item = COMMODITY_MAP[cid];
      if (!item) return null;
      const entry = state.prices[cid];
      const purity = inv.purity ?? 1;
      const thirst = entry?.thirst ?? state.thirst?.[state.cityId]?.[cid] ?? 0;
      const policyMult = getMonopolyPolicySellMultiplier(
        state,
        state.cityId,
        cid,
        thirst
      ).mult;
      const livePrice = entry?.price ?? item.basePrice;
      const sellUnit = Math.max(
        1,
        Math.round(livePrice * purity * policyMult * (1 - brokerTax))
      );
      const totalWeight = Math.round(inv.qty * item.weight * 100) / 100;
      const totalBookCost = Math.round(inv.qty * inv.avgCost);
      const totalMarketVal = Math.round(inv.qty * sellUnit);
      const unrealizedPnl = totalMarketVal - totalBookCost;
      const pnlPct =
        totalBookCost > 0 ? Math.round((unrealizedPnl / totalBookCost) * 100) : 0;
      const maxSellHere = Math.min(inv.qty, entry?.demand ?? 0);
      const maxDepositHere = localStash
        ? Math.min(inv.qty, Math.floor(localStashFree / item.weight + 1e-9))
        : 0;

      return {
        cid,
        item,
        inv,
        purity,
        sellUnit,
        totalWeight,
        totalMarketVal,
        unrealizedPnl,
        pnlPct,
        maxSellHere,
        maxDepositHere,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.totalMarketVal - a.totalMarketVal);

  const totalPocketVal = pocketItems.reduce((s, r) => s + r.totalMarketVal, 0);
  const totalPocketPnl = pocketItems.reduce((s, r) => s + r.unrealizedPnl, 0);

  let weightedCustoms = 0;
  for (const r of pocketItems) {
    weightedCustoms += r.totalWeight * r.item.customsFactor;
  }
  const avgCustomsFactor =
    cargoUsed > 0 ? Number((weightedCustoms / cargoUsed).toFixed(2)) : 0;

  // Global stock in Stash Houses + Production Assets
  const remoteStashes = Object.entries(state.stashHouses || {})
    .map(([cid, house]) => {
      const items = Object.entries(house.items || {}).filter(([, it]) => it.qty > 0);
      return { cityId: cid, house, items };
    })
    .filter((x) => x.items.length > 0);

  const assetsWithStock = (state.assets || []).filter((a) => a.storedQty > 0);
  const globalCount =
    remoteStashes.reduce((s, r) => s + r.items.length, 0) + assetsWithStock.length;

  const openDumpPanel = (cid: string, maxQty: number) => {
    if (dumpTargetId === cid) {
      setDumpTargetId(null);
      setDumpConfirm(false);
      return;
    }
    setStashTargetId(null);
    setDumpTargetId(cid);
    setDumpQtyInput(String(Math.min(maxQty, Math.max(1, Math.ceil(maxQty / 2)))));
    setDumpConfirm(false);
  };

  const openStashDepositPanel = (cid: string, maxQty: number) => {
    if (stashTargetId === cid) {
      setStashTargetId(null);
      return;
    }
    setDumpTargetId(null);
    setDumpConfirm(false);
    setStashTargetId(cid);
    setStashQtyInput(String(Math.max(1, maxQty)));
  };

  const executeStashDeposit = (cid: string, maxQty: number) => {
    const qty = Math.floor(Math.max(0, Math.min(maxQty, Number(stashQtyInput) || 0)));
    if (qty <= 0) return;
    onDepositStash(cid, qty);
    if (qty >= maxQty) {
      setStashTargetId(null);
    } else {
      setStashQtyInput(String(Math.max(1, Math.min(maxQty - qty, qty))));
    }
  };

  const executeDump = (cid: string, maxQty: number) => {
    const qty = Math.floor(Math.max(0, Math.min(maxQty, Number(dumpQtyInput) || 0)));
    if (qty <= 0) return;
    if (!dumpConfirm) {
      setDumpConfirm(true);
      return;
    }
    onDumpCargo(cid, qty);
    setDumpConfirm(false);
    if (qty >= maxQty) {
      setDumpTargetId(null);
    } else {
      setDumpQtyInput(String(Math.min(maxQty - qty, qty)));
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/85 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-zinc-950 border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[92dvh] flex flex-col shadow-2xl pb-safe-modal text-xs overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-900/85 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0">
              <Package className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-sm text-zinc-100 truncate">
                {isAr ? 'بيان الشحنة والمخزون (Cargo Manifest)' : 'Cargo Manifest & Global Stock'}
              </h2>
              <p className="text-[11px] font-mono text-zinc-400 truncate">
                {cargoUsed} / {cargoCap}w ({fillPct}%) •{' '}
                {isAr ? `الفارغ: ${freeWeight}w` : `Free: ${freeWeight}w`} •{' '}
                {isAr ? city?.nameAr : city?.nameEn}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={isAr ? 'إغلاق' : 'Close'}
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-2 border-b border-zinc-800 bg-zinc-900/40 shrink-0">
          <button
            type="button"
            onClick={() => setView('pocket')}
            className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg font-bold cursor-pointer transition ${
              view === 'pocket'
                ? 'bg-emerald-600 text-white'
                : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            {isAr ? `حمولة الجيب (${pocketItems.length})` : `Pocket Cargo (${pocketItems.length})`}
          </button>
          <button
            type="button"
            onClick={() => setView('global')}
            className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg font-bold cursor-pointer transition ${
              view === 'global'
                ? 'bg-amber-600 text-zinc-950'
                : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
            }`}
          >
            <Warehouse className="w-3.5 h-3.5" />
            {isAr ? `المخازن العالمية (${globalCount})` : `Global Stock (${globalCount})`}
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3.5">
          {view === 'pocket' && (
            <>
              {/* Capacity & Risk Telemetry Summary */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="text-zinc-300">
                    {isAr ? 'الأسطول:' : 'Fleet:'} <strong>{baseCargo}w</strong> +{' '}
                    {isAr ? 'الموزّعون:' : 'Runners:'}{' '}
                    <strong className="text-sky-300">+{runnerCargo}w</strong>
                  </span>
                  <span
                    className={`font-bold ${
                      avgCustomsFactor >= 1.2
                        ? 'text-rose-400'
                        : avgCustomsFactor > 0 && avgCustomsFactor <= 0.65
                        ? 'text-emerald-400'
                        : 'text-zinc-300'
                    }`}
                  >
                    {isAr ? 'معامل كشف الجمارك:' : 'Customs Profile:'}{' '}
                    {cargoUsed > 0 ? `${avgCustomsFactor.toFixed(2)}×` : '0× (Clean)'}
                  </span>
                </div>

                <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      fillPct >= 90
                        ? 'bg-rose-500'
                        : fillPct >= 65
                        ? 'bg-amber-400'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${fillPct}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5">
                    <span className="text-[10px] text-zinc-500 block font-sans">
                      {isAr ? 'القيمة السوقية هنا' : 'Live Value Here'}
                    </span>
                    <span className="font-bold text-sky-300">
                      ${totalPocketVal.toLocaleString()}
                    </span>
                  </div>
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5">
                    <span className="text-[10px] text-zinc-500 block font-sans">
                      {isAr ? 'الربح/الخسارة غير المحقّقة' : 'Unrealized P&L Here'}
                    </span>
                    <span
                      className={`font-bold ${
                        totalPocketPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatSignedMoney(totalPocketPnl)}
                    </span>
                  </div>
                </div>

                {cargoUsed > 120 && (
                  <div className="flex items-center gap-1.5 text-[10px] text-amber-300 bg-amber-950/35 border border-amber-500/35 rounded-lg px-2.5 py-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isAr
                        ? 'وزن الشحنة يتجاوز 120w — مطار سخيبول وهونج كونج سيفرضان +16% خطر تفتيش إضافي.'
                        : 'Cargo exceeds 120w — Schiphol & Hong Kong airports add +16% customs risk penalty.'}
                    </span>
                  </div>
                )}
              </div>

              {pocketItems.length === 0 ? (
                <div className="text-center text-zinc-500 py-10 bg-zinc-900/40 border border-dashed border-zinc-800 rounded-xl">
                  {isAr
                    ? 'شنطتك فارغة الآن (0w) — السفر الدولي آمن بنسبة 0% جمارك.'
                    : 'Your pocket cargo is empty (0w) — cross-border flights carry 0% customs risk.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pocketItems.map(
                    ({
                      cid,
                      item,
                      inv,
                      purity,
                      sellUnit,
                      totalWeight,
                      totalMarketVal,
                      unrealizedPnl,
                      pnlPct,
                      maxSellHere,
                      maxDepositHere,
                    }) => {
                      const isHighRisk = item.customsFactor >= 1.2;
                      const isStealth = item.customsFactor <= 0.65;
                      const dumpOpen = dumpTargetId === cid;
                      const parsedDump = Math.floor(
                        Math.max(0, Math.min(inv.qty, Number(dumpQtyInput) || 0))
                      );

                      return (
                        <div
                          key={cid}
                          className="bg-zinc-900/85 border border-zinc-800 rounded-xl p-3 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-sm text-zinc-100">
                                  {isAr ? item.nameAr : item.nameEn}
                                </span>
                                <span className="font-mono font-bold text-sky-300">
                                  ×{inv.qty}
                                </span>
                                <span className="text-[10px] font-mono text-zinc-400">
                                  ({totalWeight}w)
                                </span>
                                {purity > 1.01 && (
                                  <span className="text-[10px] font-mono bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded">
                                    {purity.toFixed(2)}x
                                  </span>
                                )}
                                <span
                                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                    isHighRisk
                                      ? 'bg-rose-950/60 text-rose-300 border-rose-500/45'
                                      : isStealth
                                      ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                                      : 'bg-zinc-950 text-zinc-400 border-zinc-800'
                                  }`}
                                >
                                  {isAr ? 'جمارك' : 'Cust'} {item.customsFactor}×
                                </span>
                              </div>
                              <div className="text-[11px] font-mono text-zinc-400 mt-1 flex flex-wrap gap-x-2.5">
                                <span>
                                  {isAr ? 'متوسط الشراء:' : 'Avg:'} ${inv.avgCost.toLocaleString()}
                                </span>
                                <span>
                                  {isAr ? 'البيع هنا:' : 'Here:'} ${sellUnit.toLocaleString()}
                                </span>
                              </div>
                            </div>

                            <div className="text-end font-mono shrink-0">
                              <div className="font-bold text-zinc-100">
                                ${totalMarketVal.toLocaleString()}
                              </div>
                              <div
                                className={`text-[11px] font-bold ${
                                  unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {formatSignedMoney(unrealizedPnl)} (
                                {pnlPct > 0 ? `+${pnlPct}` : pnlPct}%)
                              </div>
                            </div>
                          </div>

                          {/* Action Row */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBlocked || layingLow || maxSellHere <= 0}
                              onClick={() => onSell(cid, maxSellHere)}
                              className="min-h-[36px] flex-1 inline-flex items-center justify-center gap-1 bg-amber-600/20 hover:bg-amber-600/35 disabled:opacity-35 disabled:cursor-not-allowed text-amber-300 border border-amber-500/40 px-2.5 py-1 rounded-lg font-bold cursor-pointer"
                            >
                              {layingLow && <Lock className="w-3 h-3 shrink-0" />}
                              <span>
                                {layingLow
                                  ? isAr
                                    ? 'مغلق (اختفاء)'
                                    : 'Locked (Go Dark)'
                                  : isAr
                                  ? `بيع هنا (${maxSellHere})`
                                  : `Sell Here (${maxSellHere})`}
                              </span>
                            </button>

                            {localStash && (
                              <button
                                type="button"
                                disabled={isBlocked || maxDepositHere <= 0}
                                onClick={() => openStashDepositPanel(cid, maxDepositHere)}
                                className={`min-h-[36px] flex-1 border px-2.5 py-1 rounded-lg font-bold cursor-pointer disabled:opacity-30 transition ${
                                  stashTargetId === cid
                                    ? 'bg-purple-600 text-white border-purple-400'
                                    : 'bg-purple-600/20 hover:bg-purple-600/35 text-purple-200 border-purple-500/40'
                                }`}
                              >
                                {isAr
                                  ? `إيداع بالمخزن (≤${maxDepositHere})`
                                  : `To Stash (≤${maxDepositHere})`}
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBlocked}
                              onClick={() => openDumpPanel(cid, inv.qty)}
                              className={`min-h-[36px] flex items-center justify-center gap-1 px-3 py-1 rounded-lg border font-bold cursor-pointer transition disabled:opacity-30 ${
                                dumpOpen
                                  ? 'bg-rose-600 text-white border-rose-400'
                                  : 'bg-zinc-950 hover:bg-rose-950/60 text-rose-400 border-zinc-800 hover:border-rose-500/50'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              {isAr ? 'تخلّص' : 'Dump'}
                            </button>
                          </div>

                          {/* Expandable Custom Stash Deposit Panel */}
                          {localStash && stashTargetId === cid && maxDepositHere > 0 && (() => {
                            const parsedStash = Math.floor(
                              Math.max(0, Math.min(maxDepositHere, Number(stashQtyInput) || 0))
                            );
                            const stashMoveW = Math.round(parsedStash * item.weight * 10) / 10;
                            return (
                              <div className="bg-purple-950/25 border border-purple-500/40 rounded-xl p-3 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-purple-200">
                                  <span className="font-bold">
                                    {isAr
                                      ? `إيداع كمية مخصصة إلى مخزن ${city?.nameAr} (الحد: ${maxDepositHere})`
                                      : `Move custom amount to ${city?.nameEn} Stash (max: ${maxDepositHere})`}
                                  </span>
                                  <span className="font-mono text-[10px] text-zinc-400">
                                    {isAr ? 'متاح بالمخزن:' : 'Stash free:'}{' '}
                                    <strong className="text-purple-300">
                                      {Math.round(localStashFree * 10) / 10}w
                                    </strong>
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 font-mono">
                                  {[
                                    { label: '1', val: Math.min(maxDepositHere, 1) },
                                    { label: '25%', val: Math.max(1, Math.floor(maxDepositHere * 0.25)) },
                                    { label: '50%', val: Math.max(1, Math.floor(maxDepositHere * 0.5)) },
                                    { label: isAr ? 'الكل' : 'Max', val: maxDepositHere },
                                  ].map((preset) => (
                                    <button
                                      key={preset.label}
                                      type="button"
                                      onClick={() => setStashQtyInput(String(preset.val))}
                                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 font-bold cursor-pointer"
                                    >
                                      {preset.label}
                                    </button>
                                  ))}

                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    max={maxDepositHere}
                                    value={stashQtyInput}
                                    onChange={(e) => setStashQtyInput(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') executeStashDeposit(cid, maxDepositHere);
                                    }}
                                    className="w-20 min-h-[34px] bg-zinc-950 border border-zinc-700 focus:border-purple-500 focus:outline-none rounded-lg px-2 py-1 text-center font-bold text-zinc-100"
                                  />

                                  <button
                                    type="button"
                                    disabled={isBlocked || parsedStash <= 0}
                                    onClick={() => executeStashDeposit(cid, maxDepositHere)}
                                    className="flex-1 min-h-[34px] px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-sans font-black cursor-pointer disabled:opacity-30"
                                  >
                                    {isAr
                                      ? `إيداع ${parsedStash} وحدة (-${stashMoveW}w)`
                                      : `Deposit ${parsedStash}u (-${stashMoveW}w)`}
                                  </button>
                                </div>
                              </div>
                            );
                          })()}

                          {/* Expandable Custom Dump Panel */}
                          {dumpOpen && (
                            <div className="bg-rose-950/25 border border-rose-500/40 rounded-xl p-3 space-y-2.5">
                              <div className="flex items-start gap-1.5 text-[11px] text-rose-200 leading-relaxed">
                                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                                <span>
                                  {isAr
                                    ? 'التخلص من البضاعة يعطي $0 ولا يخفض الـ Heat، لكنه يخفض الوزن وخطر الجمارك والمضبوطات فورًا.'
                                    : 'Dumping yields $0 and does NOT lower Heat, but immediately reduces weight, customs risk & arrest seizure value.'}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 font-mono">
                                {[
                                  { label: '1', val: 1 },
                                  { label: '50%', val: Math.max(1, Math.floor(inv.qty / 2)) },
                                  { label: isAr ? 'الكل' : 'All', val: inv.qty },
                                ].map((preset) => (
                                  <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() => {
                                      setDumpQtyInput(String(preset.val));
                                      setDumpConfirm(false);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 font-bold cursor-pointer"
                                  >
                                    {preset.label}
                                  </button>
                                ))}

                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={1}
                                  max={inv.qty}
                                  value={dumpQtyInput}
                                  onChange={(e) => {
                                    setDumpQtyInput(e.target.value);
                                    setDumpConfirm(false);
                                  }}
                                  className="w-20 min-h-[34px] bg-zinc-950 border border-zinc-700 focus:border-rose-500 focus:outline-none rounded-lg px-2 py-1 text-center font-bold text-zinc-100"
                                />

                                <button
                                  type="button"
                                  disabled={parsedDump <= 0}
                                  onClick={() => executeDump(cid, inv.qty)}
                                  className={`flex-1 min-h-[34px] px-3 py-1 rounded-lg font-sans font-black cursor-pointer disabled:opacity-30 ${
                                    dumpConfirm
                                      ? 'bg-rose-500 text-white animate-pulse'
                                      : 'bg-rose-600/80 hover:bg-rose-600 text-white'
                                  }`}
                                >
                                  {dumpConfirm
                                    ? isAr
                                      ? `تأكيد رمي ${parsedDump} (-${Math.round(parsedDump * item.weight * 10) / 10}w)؟`
                                      : `Confirm Dump ${parsedDump} (-${Math.round(parsedDump * item.weight * 10) / 10}w)?`
                                    : isAr
                                    ? `رمي ${parsedDump} وحدة`
                                    : `Dump ${parsedDump}u`}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    }
                  )}
                </div>
              )}
            </>
          )}

          {view === 'global' && (
            <div className="space-y-3">
              {remoteStashes.length === 0 && assetsWithStock.length === 0 ? (
                <div className="text-center text-zinc-500 py-10 bg-zinc-900/40 border border-dashed border-zinc-800 rounded-xl">
                  {isAr
                    ? 'لا توجد بضائع مخزّنة في المخازن السرية أو المصانع عبر العالم حاليًا.'
                    : 'No goods are currently stored in remote Stash Houses or Production Assets.'}
                </div>
              ) : (
                <>
                  {remoteStashes.length > 0 && (
                    <div className="space-y-2">
                      <div className="font-bold text-amber-300 flex items-center gap-1.5">
                        <Warehouse className="w-4 h-4" />
                        {isAr ? 'مخزون المخازن السرية (Stash Houses)' : 'City Stash Houses'}
                      </div>
                      {remoteStashes.map(({ cityId, house, items }) => {
                        const cObj = CITY_MAP[cityId];
                        return (
                          <div
                            key={cityId}
                            className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between font-bold text-zinc-200">
                              <span>
                                {cObj ? (isAr ? cObj.nameAr : cObj.nameEn) : cityId} (Lv.
                                {house.level})
                              </span>
                              <span className="font-mono text-[11px] text-zinc-400">
                                {getStashUsedWeight(house)} / {house.capacity}w
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {items.map(([itemId, st]) => {
                                const com = COMMODITY_MAP[itemId];
                                const isHere = cityId === state.cityId;
                                const maxHereW =
                                  isHere && com
                                    ? Math.min(st.qty, Math.floor(freeWeight / com.weight + 1e-9))
                                    : 0;
                                const canWithdrawHere =
                                  Boolean(onWithdrawStash) && isHere && !isBlocked && maxHereW > 0;
                                const isPicked = isHere && globalWithdrawId === itemId;

                                return canWithdrawHere ? (
                                  <button
                                    key={itemId}
                                    type="button"
                                    onClick={() => {
                                      if (isPicked) {
                                        setGlobalWithdrawId(null);
                                      } else {
                                        setGlobalWithdrawId(itemId);
                                        setGlobalWithdrawInput(String(Math.max(1, maxHereW)));
                                      }
                                    }}
                                    className={`font-mono text-[11px] px-2.5 py-1 rounded-lg border cursor-pointer transition ${
                                      isPicked
                                        ? 'bg-sky-600/30 border-sky-400 text-white'
                                        : 'bg-zinc-950 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
                                    }`}
                                  >
                                    {isAr ? com?.nameAr : com?.nameEn}{' '}
                                    <strong className="text-sky-300">×{st.qty}</strong>{' '}
                                    <span className="text-emerald-400">
                                      ({st.purity.toFixed(2)}x)
                                    </span>
                                    <span className="ms-1.5 text-[10px] text-sky-300 underline">
                                      {isAr ? 'سحب' : 'Move'}
                                    </span>
                                  </button>
                                ) : (
                                  <span
                                    key={itemId}
                                    className="font-mono text-[11px] bg-zinc-950 border border-zinc-800 px-2 py-1 rounded-lg text-zinc-200"
                                  >
                                    {isAr ? com?.nameAr : com?.nameEn}{' '}
                                    <strong className="text-sky-300">×{st.qty}</strong>{' '}
                                    <span className="text-emerald-400">
                                      ({st.purity.toFixed(2)}x)
                                    </span>
                                    {st.dripEnabled && (
                                      <span className="ms-1 text-amber-300">• Drip</span>
                                    )}
                                  </span>
                                );
                              })}
                            </div>

                            {cityId === state.cityId &&
                              globalWithdrawId &&
                              house.items[globalWithdrawId] &&
                              onWithdrawStash &&
                              (() => {
                                const com = COMMODITY_MAP[globalWithdrawId];
                                const stItem = house.items[globalWithdrawId];
                                if (!com || !stItem) return null;
                                const maxW = Math.min(
                                  stItem.qty,
                                  Math.floor(freeWeight / com.weight + 1e-9)
                                );
                                const parsedW = Math.floor(
                                  Math.max(0, Math.min(maxW, Number(globalWithdrawInput) || 0))
                                );
                                const moveW = Math.round(parsedW * com.weight * 10) / 10;
                                const runWithdraw = () => {
                                  if (isBlocked || parsedW <= 0) return;
                                  onWithdrawStash(globalWithdrawId, parsedW);
                                  if (parsedW >= maxW || parsedW >= stItem.qty) {
                                    setGlobalWithdrawId(null);
                                  } else {
                                    setGlobalWithdrawInput(
                                      String(Math.max(1, Math.min(maxW - parsedW, parsedW)))
                                    );
                                  }
                                };
                                return (
                                  <div className="bg-sky-950/30 border border-sky-500/40 rounded-xl p-2.5 space-y-2 mt-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-sky-200">
                                      <span className="font-bold">
                                        {isAr
                                          ? `سحب ${com.nameAr} للشنطة (أقصى سحب: ${maxW})`
                                          : `Withdraw ${com.nameEn} to Cargo (max: ${maxW})`}
                                      </span>
                                      <span className="font-mono text-[10px] text-zinc-400">
                                        {isAr ? 'الشنطة الفارغة:' : 'Free Cargo:'}{' '}
                                        <strong className="text-sky-300">{freeWeight}w</strong>
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 font-mono">
                                      {[
                                        { label: '1', val: Math.min(maxW, 1) },
                                        { label: '25%', val: Math.max(1, Math.floor(maxW * 0.25)) },
                                        { label: '50%', val: Math.max(1, Math.floor(maxW * 0.5)) },
                                        { label: isAr ? 'الكل' : 'Max', val: maxW },
                                      ].map((p) => (
                                        <button
                                          key={p.label}
                                          type="button"
                                          onClick={() => setGlobalWithdrawInput(String(p.val))}
                                          className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 font-bold cursor-pointer"
                                        >
                                          {p.label}
                                        </button>
                                      ))}
                                      <input
                                        type="number"
                                        inputMode="numeric"
                                        min={1}
                                        max={Math.max(1, maxW)}
                                        value={globalWithdrawInput}
                                        onChange={(e) => setGlobalWithdrawInput(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') runWithdraw();
                                        }}
                                        className="w-20 min-h-[32px] bg-zinc-950 border border-zinc-700 focus:border-sky-500 focus:outline-none rounded-lg px-2 py-1 text-center font-bold text-zinc-100"
                                      />
                                      <button
                                        type="button"
                                        disabled={isBlocked || parsedW <= 0}
                                        onClick={runWithdraw}
                                        className="flex-1 min-h-[32px] px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white font-sans font-black cursor-pointer"
                                      >
                                        {isAr
                                          ? `سحب ${parsedW} (+${moveW}w)`
                                          : `Withdraw ${parsedW}u (+${moveW}w)`}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })()}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {assetsWithStock.length > 0 && (
                    <div className="space-y-2">
                      <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                        <Factory className="w-4 h-4" />
                        {isAr ? 'مخزون المصانع الجاهز للاستلام' : 'Production Facility Storage'}
                      </div>
                      {assetsWithStock.map((a) => {
                        const bp = ASSET_BLUEPRINT_MAP[a.typeId];
                        const cObj = CITY_MAP[a.cityId];
                        const com = COMMODITY_MAP[a.commodityId];
                        return (
                          <div
                            key={a.id}
                            className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3 flex items-center justify-between gap-2"
                          >
                            <div>
                              <div className="font-bold text-zinc-100">
                                {isAr ? bp?.nameAr : bp?.nameEn} (T{a.tier})
                              </div>
                              <div className="text-[11px] text-zinc-400">
                                {cObj ? (isAr ? cObj.nameAr : cObj.nameEn) : a.cityId}
                              </div>
                            </div>
                            <div className="text-end font-mono">
                              <div className="font-bold text-emerald-300">
                                {a.storedQty} {isAr ? com?.nameAr : com?.nameEn}
                              </div>
                              <div className="text-[10px] text-zinc-400">
                                {a.storedPurity.toFixed(2)}x Purity
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
