import React, { useEffect, useMemo, useState } from 'react';
import {
  Crown,
  DollarSign,
  FileText,
  ScrollText,
  Search,
  ShoppingBag,
  Swords,
  X,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { normalizeLedgerState } from '../engine/ledger';
import { GameState, Lang, LedgerCategory, LedgerEntry } from '../engine/types';

interface Props {
  open: boolean;
  state: GameState;
  lang: Lang;
  onClose: () => void;
}

type FilterTab = 'all' | LedgerCategory;

function formatSignedMoney(val: number): string {
  const abs = Math.abs(Math.round(val)).toLocaleString();
  if (val > 0) return `+$${abs}`;
  if (val < 0) return `-$${abs}`;
  return '$0';
}

export const LedgerModal: React.FC<Props> = ({ open, state, lang, onClose }) => {
  const [tab, setTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [dayFilter, setDayFilter] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const ledger = useMemo(() => normalizeLedgerState(state.ledger), [state.ledger]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const targetDay = dayFilter.trim() ? Math.floor(Number(dayFilter)) : null;

    return ledger.entries.filter((e) => {
      if (tab !== 'all' && e.category !== tab) return false;
      if (targetDay !== null && Number.isFinite(targetDay) && e.day !== targetDay) {
        return false;
      }
      if (q) {
        const city = e.cityId ? CITY_MAP[e.cityId] : null;
        const hay = [
          e.titleAr,
          e.titleEn,
          e.detailAr || '',
          e.detailEn || '',
          e.kind,
          city?.nameAr || '',
          city?.nameEn || '',
          `day ${e.day}`,
          `d${e.day}`,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ledger.entries, tab, search, dayFilter]);

  const groupedByDay = useMemo(() => {
    const groups: { day: number; items: LedgerEntry[] }[] = [];
    for (const entry of filteredEntries) {
      const last = groups[groups.length - 1];
      if (last && last.day === entry.day) {
        last.items.push(entry);
      } else {
        groups.push({ day: entry.day, items: [entry] });
      }
    }
    return groups;
  }, [filteredEntries]);

  if (!open) return null;

  const isAr = lang === 'ar';
  const st = ledger.stats;

  const categoryCounts = {
    all: ledger.entries.length,
    finance: ledger.entries.filter((e) => e.category === 'finance').length,
    trade: ledger.entries.filter((e) => e.category === 'trade').length,
    gang: ledger.entries.filter((e) => e.category === 'gang').length,
    empire: ledger.entries.filter((e) => e.category === 'empire').length,
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-zinc-950 border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl max-w-4xl w-full h-[94dvh] sm:h-[88vh] flex flex-col shadow-2xl pb-safe-modal text-xs overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-900/90 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
              <ScrollText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-sm text-zinc-100 truncate">
                {isAr
                  ? 'الدفتر الأسود — سجل التعاملات والمحاسبة الشامل'
                  : 'The Black Ledger — Complete Audit & Activity History'}
              </h2>
              <p className="text-[11px] font-mono text-zinc-400 truncate">
                {isAr
                  ? `اليوم ${state.day} • عرض ${filteredEntries.length} من ${ledger.entries.length} قيد (سقف 400 + إحصائيات دائمة)`
                  : `Day ${state.day} • Showing ${filteredEntries.length} of ${ledger.entries.length} entries (400 buffer + lifetime totals)`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Lifetime Accounting KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 p-3 border-b border-zinc-800 bg-zinc-900/40 font-mono shrink-0">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2">
            <div className="text-[10px] text-zinc-500 font-sans">
              {isAr ? 'صافي أرباح التجارة (مدى الحياة)' : 'Lifetime Trade P&L'}
            </div>
            <div
              className={`text-sm font-black ${
                st.totalRealizedProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatSignedMoney(st.totalRealizedProfit)}
            </div>
            <div className="text-[10px] text-zinc-500 truncate">
              {isAr ? 'مبيعات:' : 'Rev:'} ${st.totalTradeRevenue.toLocaleString()}
            </div>
          </div>

          <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2">
            <div className="text-[10px] text-zinc-500 font-sans">
              {isAr ? 'المصاريف والفوائد والغسيل' : 'Upkeep, Interest & Fees'}
            </div>
            <div className="text-sm font-black text-rose-400">
              -$
              {(
                st.totalUpkeepPaid +
                st.totalInterestAccrued +
                st.totalLaunderFees
              ).toLocaleString()}
            </div>
            <div className="text-[10px] text-zinc-500 truncate">
              {isAr ? 'دخل/بنك:' : 'Pass/Bnk:'} +$
              {(st.totalPassiveIncome + st.totalBankYield).toLocaleString()}
            </div>
          </div>

          <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2">
            <div className="text-[10px] text-zinc-500 font-sans">
              {isAr ? 'الرشاوى والغرامات والديون' : 'Fines, Bribes & Debt'}
            </div>
            <div className="text-sm font-black text-amber-300">
              -${st.totalFinesAndBribes.toLocaleString()}
            </div>
            <div className="text-[10px] text-zinc-500 truncate">
              {isAr ? 'سُدّد دين:' : 'Debt Paid:'} ${st.totalDebtPaid.toLocaleString()}
            </div>
          </div>

          <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2">
            <div className="text-[10px] text-zinc-500 font-sans">
              {isAr ? 'السجل القتالي والعصابة' : 'Combat & Crew Record'}
            </div>
            <div className="text-sm font-black text-sky-300">
              {st.firefightsWon}W / {st.firefightsLost}L • {st.totalFightersLost} KIA
            </div>
            <div className="text-[10px] text-zinc-500 truncate">
              {isAr ? 'إنفاق:' : 'Spend:'} ${st.totalGangSpend.toLocaleString()} •{' '}
              {st.totalWeaponsLost} {isAr ? 'سلاح' : 'wpn'}
            </div>
          </div>
        </div>

        {/* 5 Category Tabs + Search & Day Filter */}
        <div className="p-2.5 border-b border-zinc-800 bg-zinc-900/25 space-y-2 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', icon: FileText, ar: 'الكل', en: 'All' },
                { id: 'finance', icon: DollarSign, ar: 'المال والتدفق', en: 'Finance' },
                { id: 'trade', icon: ShoppingBag, ar: 'البضاعة والصفقات', en: 'Trades' },
                { id: 'gang', icon: Swords, ar: 'العصابة والقتال', en: 'Gang & Combat' },
                { id: 'empire', icon: Crown, ar: 'الإمبراطورية', en: 'Empire' },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`shrink-0 min-h-[34px] flex items-center gap-1.5 px-3 py-1 rounded-lg font-bold cursor-pointer transition ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 border border-zinc-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? t.ar : t.en}</span>
                  <span className="font-mono text-[10px] opacity-75">
                    ({categoryCounts[t.id]})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  isAr
                    ? 'بحث في السجل (سلعة، مدينة، معركة، فائدة...)'
                    : 'Search ledger (commodity, city, firefight, P&L...)'
                }
                className="w-full min-h-[36px] ps-8 pe-3 py-1 bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-lg text-sm sm:text-xs text-zinc-100"
              />
            </div>

            <input
              type="number"
              inputMode="numeric"
              min={1}
              value={dayFilter}
              onChange={(e) => setDayFilter(e.target.value)}
              placeholder={isAr ? 'اليوم #' : 'Day #'}
              className="w-24 min-h-[36px] bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-lg px-2.5 py-1 font-mono text-sm sm:text-xs text-zinc-100"
            />
          </div>
        </div>

        {/* Grouped Chronological Audit Entries */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 space-y-4">
          {groupedByDay.length === 0 ? (
            <div className="text-center text-zinc-500 py-12">
              {isAr
                ? 'لا توجد قيود مطابقة في الدفتر بعد. ستُسجّل كل صفقة ومصروف ومعركة هنا تلقائيًا.'
                : 'No matching audit records yet. Every trade, cashflow, and battle will be logged here automatically.'}
            </div>
          ) : (
            groupedByDay.map((group) => (
              <div key={group.day} className="space-y-1.5">
                <div className="sticky top-0 z-10 flex items-center gap-2 py-1 bg-zinc-950/95 backdrop-blur">
                  <span className="font-mono font-black text-[11px] bg-zinc-900 text-emerald-400 border border-zinc-800 px-2.5 py-0.5 rounded-full">
                    {isAr ? `اليوم ${group.day}` : `Day ${group.day}`}
                  </span>
                  <div className="h-px flex-1 bg-zinc-800/80" />
                </div>

                {group.items.map((ev) => {
                  const catBadge =
                    ev.category === 'finance'
                      ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                      : ev.category === 'trade'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : ev.category === 'gang'
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/35';

                  const borderAccent =
                    ev.severity === 'danger'
                      ? 'border-rose-500/40 bg-rose-950/20'
                      : ev.severity === 'warn'
                      ? 'border-amber-500/35 bg-amber-950/15'
                      : ev.severity === 'positive'
                      ? 'border-emerald-500/30 bg-zinc-900/75'
                      : 'border-zinc-800/90 bg-zinc-900/60';

                  return (
                    <div
                      key={ev.id}
                      className={`rounded-xl border px-3 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${borderAccent}`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${catBadge}`}
                          >
                            {ev.category}
                          </span>
                          <span className="font-bold text-zinc-100">
                            {isAr ? ev.titleAr : ev.titleEn}
                          </span>
                        </div>
                        {(ev.detailAr || ev.detailEn) && (
                          <div className="text-[11px] text-zinc-400 leading-relaxed">
                            {isAr ? ev.detailAr : ev.detailEn}
                          </div>
                        )}
                      </div>

                      <div className="flex sm:flex-col items-end justify-end gap-1.5 sm:gap-0.5 font-mono shrink-0">
                        {typeof ev.cashDelta === 'number' && ev.cashDelta !== 0 && (
                          <span
                            className={`font-black text-xs ${
                              ev.cashDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {formatSignedMoney(ev.cashDelta)}
                          </span>
                        )}
                        {typeof ev.debtDelta === 'number' && ev.debtDelta !== 0 && (
                          <span
                            className={`text-[10px] font-bold ${
                              ev.debtDelta < 0 ? 'text-emerald-300' : 'text-amber-300'
                            }`}
                          >
                            {isAr ? 'دين:' : 'Debt:'} {formatSignedMoney(ev.debtDelta)}
                          </span>
                        )}
                        {typeof ev.profit === 'number' && ev.profit !== 0 && (
                          <span
                            className={`text-[10px] font-bold ${
                              ev.profit > 0 ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            P&L {formatSignedMoney(ev.profit)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
