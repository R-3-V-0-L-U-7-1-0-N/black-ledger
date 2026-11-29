import React, { useState } from 'react';
import { Flame, TrendingDown, TrendingUp } from 'lucide-react';
import { COMMODITIES } from '../data/commodities';
import { CommodityCategory, GameState, Lang } from '../engine/types';
import { getCargoCapacity, getCargoUsed, getHeatEffects } from '../engine/market';

interface Props {
  state: GameState;
  lang: Lang;
  onBuy: (id: string, qty: number) => void;
  onSell: (id: string, qty: number) => void;
}

const CATEGORIES: { id: 'all' | CommodityCategory; ar: string; en: string }[] = [
  { id: 'all', ar: 'الكل (20)', en: 'All (20)' },
  { id: 'cannabis', ar: 'قنب', en: 'Cannabis' },
  { id: 'pharma', ar: 'أدوية', en: 'Pharma' },
  { id: 'hallucinogens', ar: 'مهلوسات', en: 'Hallucinogens' },
  { id: 'stimulants', ar: 'منشطات', en: 'Stimulants' },
  { id: 'depressants', ar: 'مهدئات', en: 'Depressants' },
];

export const MarketTab: React.FC<Props> = ({ state, lang, onBuy, onSell }) => {
  const isAr = lang === 'ar';
  const [filter, setFilter] = useState<'all' | CommodityCategory>('all');
  const [qtyMode, setQtyMode] = useState<number>(10);

  const totalCash = state.dirtyCash + state.cleanCash;
  const freeCargo = Math.max(0, getCargoCapacity(state) - getCargoUsed(state.inventory));
  const heatFx = getHeatEffects(state.heat);

  const visible =
    filter === 'all'
      ? COMMODITIES
      : COMMODITIES.filter((c) => c.category === filter);

  return (
    <div className="space-y-3">
      {/* Heat Penalty Banner */}
      {heatFx.brokerTax > 0 && (
        <div className="flex items-center gap-2 bg-rose-950/40 border border-rose-500/40 text-rose-200 px-3 py-2 rounded-xl text-xs">
          <Flame className="w-4 h-4 text-rose-400 shrink-0" />
          <span>
            {isAr
              ? `تحذير Heat مرتفع (${Math.round(state.heat)}%): الوسطاء يفرضون عمولة مخاطرة ${Math.round(
                  heatFx.brokerTax * 100
                )}% على الشراء والبيع${
                  heatFx.internationalBlocked
                    ? ' + السفر الدولي مغلق بدون جواز مزور أو رشوة!'
                    : '.'
                }`
              : `High Heat Alert (${Math.round(state.heat)}%): Brokers charge a ${Math.round(
                  heatFx.brokerTax * 100
                )}% risk tax on buys/sells${
                  heatFx.internationalBlocked
                    ? ' + International flights locked without Fake Passport or Bribe!'
                    : '.'
                }`}
          </span>
        </div>
      )}

      {/* Filters & Quick Qty */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-900/80 border border-zinc-800 p-3 rounded-xl">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setFilter(cat.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition ${
                filter === cat.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              {isAr ? cat.ar : cat.en}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          <span className="text-zinc-400">{isAr ? 'الكمية:' : 'Qty:'}</span>
          {[1, 5, 10, 50].map((q) => (
            <button
              key={q}
              onClick={() => setQtyMode(q)}
              className={`px-2 py-1 rounded font-mono cursor-pointer ${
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

      {/* Commodities Table */}
      <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead className="bg-zinc-950/80 text-zinc-400 border-b border-zinc-800">
            <tr>
              <th className="p-3 text-start">{isAr ? 'السلعة' : 'Commodity'}</th>
              <th className="p-3 text-start">{isAr ? 'السعر' : 'Price'}</th>
              <th className="p-3 text-start">{isAr ? 'المتاح / الطلب' : 'Stock / Demand'}</th>
              <th className="p-3 text-start">{isAr ? 'مقابل المتوسط' : 'vs Avg'}</th>
              <th className="p-3 text-start">{isAr ? 'بحوزتك' : 'Owned'}</th>
              <th className="p-3 text-end">{isAr ? 'تداول' : 'Trade'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {visible.map((c) => {
              const p = state.prices[c.id];
              if (!p) return null;

              const stock = p.stock ?? 999;
              const demand = p.demand ?? 999;
              const status = p.status ?? 'normal';

              const inv = state.inventory[c.id];
              const ownedQty = inv?.qty ?? 0;
              const purity = inv?.purity ?? 1;

              const buyUnitPrice = Math.round(p.price * (1 + heatFx.brokerTax));
              const sellUnitPrice = Math.max(
                1,
                Math.round(p.price * purity * (1 - heatFx.brokerTax))
              );
              const diffPct = Math.round(((p.price - c.basePrice) / c.basePrice) * 100);
              const unitProfit = inv ? sellUnitPrice - inv.avgCost : 0;

              const maxAffordable = Math.floor(totalCash / Math.max(1, buyUnitPrice));
              const maxCargoFit = Math.floor(freeCargo / c.weight);
              const maxBuy = Math.max(0, Math.min(maxAffordable, maxCargoFit, stock));
              const maxSell = Math.max(0, Math.min(ownedQty, demand));

              return (
                <tr
                  key={c.id}
                  className={`hover:bg-zinc-800/40 transition ${
                    status === 'crackdown' && ownedQty === 0 ? 'opacity-65' : ''
                  }`}
                >
                  <td className="p-3">
                    <div className="font-bold text-zinc-100 flex flex-wrap items-center gap-1.5">
                      {isAr ? c.nameAr : c.nameEn}
                      <span className="text-[10px] font-mono text-zinc-500">({c.weight}w)</span>
                      {c.id === 'fentanyl' && (
                        <span className="text-[10px] bg-rose-500/20 text-rose-400 px-1.5 py-0.5 rounded">
                          FBI
                        </span>
                      )}
                      {status === 'crackdown' && (
                        <span className="text-[10px] bg-rose-600/25 text-rose-300 border border-rose-500/40 px-1.5 py-0.5 rounded">
                          {isAr ? 'حملة أمنية (مختفي)' : 'Crackdown (No Stock)'}
                        </span>
                      )}
                      {status === 'shortage' && (
                        <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded">
                          {isAr ? 'نقص حاد' : 'Shortage'}
                        </span>
                      )}
                      {status === 'surplus' && (
                        <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded">
                          {isAr ? 'شحنة فائض' : 'Surplus'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {isAr ? c.descAr : c.descEn}
                    </div>
                  </td>

                  <td className="p-3 font-mono font-bold text-zinc-100">
                    <div className="flex items-center gap-1">
                      ${p.price.toLocaleString()}
                      {p.trend === 'up' && (
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                      {p.trend === 'down' && (
                        <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
                      )}
                    </div>
                    {heatFx.brokerTax > 0 && (
                      <div className="text-[10px] text-rose-400 font-normal">
                        {isAr ? 'شراء' : 'B'}: ${buyUnitPrice.toLocaleString()} •{' '}
                        {isAr ? 'بيع' : 'S'}: ${sellUnitPrice.toLocaleString()}
                      </div>
                    )}
                  </td>

                  <td className="p-3 font-mono text-[11px]">
                    <div className={stock === 0 ? 'text-rose-400 font-bold' : 'text-emerald-300'}>
                      {isAr ? 'متاح:' : 'In:'} {stock}
                    </div>
                    <div className={demand === 0 ? 'text-rose-400 font-bold' : 'text-amber-300'}>
                      {isAr ? 'طلب:' : 'Dem:'} {demand}
                    </div>
                  </td>

                  <td className="p-3 font-mono">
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

                  <td className="p-3 font-mono">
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
                        <span
                          className={`block text-[10px] ${
                            unitProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {unitProfit >= 0 ? '+' : ''}${unitProfit.toLocaleString()}/u
                        </span>
                      </div>
                    ) : (
                      <span className="text-zinc-600">—</span>
                    )}
                  </td>

                  <td className="p-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        disabled={maxBuy <= 0}
                        onClick={() => onBuy(c.id, Math.min(qtyMode, maxBuy))}
                        className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 disabled:opacity-30 text-emerald-300 border border-emerald-500/30 font-semibold cursor-pointer"
                      >
                        {isAr
                          ? `شراء ${Math.min(qtyMode, maxBuy || qtyMode)}`
                          : `Buy ${Math.min(qtyMode, maxBuy || qtyMode)}`}
                      </button>
                      <button
                        disabled={maxBuy <= 0}
                        onClick={() => onBuy(c.id, maxBuy)}
                        className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white font-semibold cursor-pointer"
                      >
                        {isAr ? 'الأقصى' : 'Max'}
                      </button>
                      <button
                        disabled={maxSell <= 0}
                        onClick={() => onSell(c.id, Math.min(qtyMode, maxSell))}
                        className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/40 disabled:opacity-30 text-amber-300 border border-amber-500/30 font-semibold cursor-pointer"
                      >
                        {isAr ? 'بيع' : 'Sell'}
                      </button>
                      <button
                        disabled={maxSell <= 0}
                        onClick={() => onSell(c.id, maxSell)}
                        className="px-2 py-1 rounded bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 font-bold cursor-pointer"
                      >
                        {isAr ? 'الكل' : 'All'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};