import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crown,
  DollarSign,
  FileText,
  MapPin,
  ScrollText,
  Search,
  ShoppingBag,
  Swords,
  X,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { normalizeLedgerState } from '../engine/ledger';
import { GameState, Lang, LedgerCategory, LedgerEntry } from '../engine/types';

interface Props {
  open: boolean;
  state: GameState;
  lang: Lang;
  onClose: () => void;
}

type FilterTab = 'all' | LedgerCategory;

const PAGE_SIZE = 40;

function formatSignedMoney(val: number): string {
  const rounded = Math.round(val);
  if (rounded === 0) return '$0';
  const abs = Math.abs(rounded).toLocaleString();
  return rounded > 0 ? `+$${abs}` : `-$${abs}`;
}

function formatOutflow(val: number): string {
  const rounded = Math.max(0, Math.round(val));
  return rounded === 0 ? '$0' : `-$${rounded.toLocaleString()}`;
}

function formatInflow(val: number): string {
  const rounded = Math.max(0, Math.round(val));
  return rounded === 0 ? '$0' : `+$${rounded.toLocaleString()}`;
}

export const LedgerModal: React.FC<Props> = ({ open, state, lang, onClose }) => {
  const [tab, setTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [dayFilter, setDayFilter] = useState('');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setVisibleCount(PAGE_SIZE);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Reset pagination & scroll position whenever filters change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [tab, search, dayFilter]);

  const ledger = useMemo(() => normalizeLedgerState(state.ledger), [state.ledger]);

  const categoryCounts = useMemo(() => {
    let finance = 0;
    let trade = 0;
    let gang = 0;
    let empire = 0;
    for (const e of ledger.entries) {
      if (e.category === 'finance') finance += 1;
      else if (e.category === 'trade') trade += 1;
      else if (e.category === 'gang') gang += 1;
      else if (e.category === 'empire') empire += 1;
    }
    return { all: ledger.entries.length, finance, trade, gang, empire };
  }, [ledger.entries]);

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
          `يوم ${e.day}`,
          `اليوم ${e.day}`,
          `ي${e.day}`,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ledger.entries, tab, search, dayFilter]);

  const pagedEntries = useMemo(
    () => filteredEntries.slice(0, visibleCount),
    [filteredEntries, visibleCount]
  );

  const groupedByDay = useMemo(() => {
    const groups: { day: number; items: LedgerEntry[] }[] = [];
    for (const entry of pagedEntries) {
      const last = groups[groups.length - 1];
      if (last && last.day === entry.day) {
        last.items.push(entry);
      } else {
        groups.push({ day: entry.day, items: [entry] });
      }
    }
    return groups;
  }, [pagedEntries]);

  if (!open) return null;

  const isAr = lang === 'ar';
  const st = ledger.stats;
  const remainingCount = Math.max(0, filteredEntries.length - pagedEntries.length);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-zinc-950 border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl max-w-4xl w-full h-[94dvh] sm:h-[88vh] flex flex-col shadow-2xl text-xs overflow-hidden">
        {/* Compact Pinned Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-900 shrink-0">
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
                  ? `اليوم ${state.day} • عرض ${pagedEntries.length} من ${filteredEntries.length} قيد (سقف 400 + إحصائيات دائمة)`
                  : `Day ${state.day} • Showing ${pagedEntries.length} of ${filteredEntries.length} entries (400 buffer + lifetime totals)`}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label={isAr ? 'إغلاق السجل' : 'Close Ledger'}
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Compact Pinned Category Tabs + Search & Day Filter */}
        <div className="p-2.5 border-b border-zinc-800 bg-zinc-900/50 space-y-2 shrink-0">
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
                aria-label={isAr ? 'بحث في السجل' : 'Search ledger'}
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
              aria-label={isAr ? 'تصفية حسب رقم اليوم' : 'Filter by day number'}
              inputMode="numeric"
              min={1}
              value={dayFilter}
              onChange={(e) => setDayFilter(e.target.value)}
              placeholder={isAr ? 'اليوم #' : 'Day #'}
              className="w-24 min-h-[36px] bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-lg px-2.5 py-1 font-mono text-sm sm:text-xs text-zinc-100"
            />
          </div>
        </div>

        {/* Single Lightweight Scrollable Body (KPIs scroll cleanly out of the way; ZERO sticky+blur GPU layers!) */}
        <div
          ref={scrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 pb-safe-modal space-y-4"
        >
          {/* Lifetime Accounting KPI Strip (Scrolls smoothly so mobile & PC get maximum reading viewport) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 font-mono">
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl px-2.5 py-2">
              <div className="text-[10px] text-zinc-400 font-sans">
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

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl px-2.5 py-2">
              <div className="text-[10px] text-zinc-400 font-sans">
                {isAr ? 'المصاريف والفوائد والعمولات' : 'Upkeep, Interest & Fees'}
              </div>
              <div className="text-sm font-black text-rose-400">
                {formatOutflow(
                  st.totalUpkeepPaid +
                    st.totalInterestAccrued +
                    st.totalLaunderFees
                )}
              </div>
              <div className="text-[10px] text-zinc-500 truncate">
                {isAr ? 'دخل/بنك:' : 'Pass/Bnk:'}{' '}
                {formatInflow(st.totalPassiveIncome + st.totalBankYield)}
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl px-2.5 py-2">
              <div className="text-[10px] text-zinc-400 font-sans">
                {isAr ? 'الرشاوى والغرامات والديون' : 'Fines, Bribes & Debt'}
              </div>
              <div className="text-sm font-black text-amber-300">
                {formatOutflow(st.totalFinesAndBribes)}
              </div>
              <div className="text-[10px] text-zinc-500 truncate">
                {isAr ? 'سُدّد دين:' : 'Debt Paid:'} ${st.totalDebtPaid.toLocaleString()}
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl px-2.5 py-2">
              <div className="text-[10px] text-zinc-400 font-sans">
                {isAr ? 'السجل القتالي والعصابة' : 'Combat & Crew Record'}
              </div>
              <div className="text-sm font-black text-sky-300">
                {isAr
                  ? `${st.firefightsWon} فوز / ${st.firefightsLost} خسارة • ${st.totalFightersLost} قتيل`
                  : `${st.firefightsWon}W / ${st.firefightsLost}L • ${st.totalFightersLost} KIA`}
              </div>
              <div className="text-[10px] text-zinc-500 truncate">
                {isAr ? 'إنفاق:' : 'Spend:'} ${st.totalGangSpend.toLocaleString()} •{' '}
                {st.totalWeaponsLost} {isAr ? 'سلاح' : 'wpn'}
              </div>
            </div>
          </div>

          {/* Grouped Chronological Audit Entries */}
          {groupedByDay.length === 0 ? (
            <div className="text-center text-zinc-500 py-12">
              {isAr
                ? 'لا توجد قيود مطابقة في الدفتر بعد. ستُسجّل كل صفقة ومصروف ومعركة هنا تلقائيًا.'
                : 'No matching audit records yet. Every trade, cashflow, and battle will be logged here automatically.'}
            </div>
          ) : (
            <div className="space-y-3.5">
              {groupedByDay.map((group) => (
                <div key={group.day} className="space-y-1.5">
                  {/* Lightweight static Day divider (zero sticky/backdrop-blur for rock-solid Android WebView & PC scrolling) */}
                  <div className="flex items-center gap-2 pt-1 pb-0.5">
                    <span className="font-mono font-black text-[11px] bg-zinc-900 text-emerald-400 border border-zinc-800 px-2.5 py-0.5 rounded-full shrink-0">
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

                    const isExpanded = expandedId === ev.id;
                    const cityObj = ev.cityId ? CITY_MAP[ev.cityId] : null;
                    const itemObj = ev.itemId ? COMMODITY_MAP[ev.itemId] : null;

                    return (
                      <div
                        key={ev.id}
                        className={`rounded-xl border transition ${borderAccent} ${
                          isExpanded ? 'ring-1 ring-emerald-500/40' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : ev.id)}
                          aria-expanded={isExpanded}
                          className="w-full text-start px-3 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 cursor-pointer hover:bg-white/[0.02] rounded-xl"
                        >
                          <div className="min-w-0 space-y-0.5 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${catBadge}`}
                              >
                                {isAr
                                  ? ev.category === 'finance'
                                    ? 'المال'
                                    : ev.category === 'trade'
                                    ? 'تجارة'
                                    : ev.category === 'gang'
                                    ? 'العصابة'
                                    : 'الإمبراطورية'
                                  : ev.category}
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

                          <div className="flex items-center justify-end gap-2 shrink-0">
                            <div className="flex sm:flex-col items-end justify-end gap-1.5 sm:gap-0.5 font-mono">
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
                                  {isAr ? 'صافي' : 'P&L'} {formatSignedMoney(ev.profit)}
                                </span>
                              )}
                            </div>
                            <span className="text-zinc-500">
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </span>
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="px-3 pb-3 pt-2 border-t border-zinc-800/80 space-y-2 text-[11px] bg-zinc-950/60 rounded-b-xl">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
                              <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2 py-1.5">
                                <div className="text-[9px] text-zinc-500 font-sans">
                                  {isAr ? 'اليوم والموقع' : 'Day & Location'}
                                </div>
                                <div className="text-zinc-200 font-bold flex items-center gap-1 truncate">
                                  <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                                  <span className="truncate">
                                    {isAr ? `ي${ev.day}` : `D${ev.day}`} •{' '}
                                    {cityObj ? (isAr ? cityObj.nameAr : cityObj.nameEn) : '—'}
                                  </span>
                                </div>
                              </div>

                              <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2 py-1.5">
                                <div className="text-[9px] text-zinc-500 font-sans">
                                  {isAr ? 'الأثر النقدي' : 'Cash Impact'}
                                </div>
                                <div
                                  className={`font-bold ${
                                    (ev.cashDelta ?? 0) > 0
                                      ? 'text-emerald-400'
                                      : (ev.cashDelta ?? 0) < 0
                                      ? 'text-rose-400'
                                      : 'text-zinc-300'
                                  }`}
                                >
                                  {formatSignedMoney(ev.cashDelta ?? 0)}
                                </div>
                              </div>

                              <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2 py-1.5">
                                <div className="text-[9px] text-zinc-500 font-sans">
                                  {isAr ? 'أثر الدين' : 'Debt Impact'}
                                </div>
                                <div
                                  className={`font-bold ${
                                    (ev.debtDelta ?? 0) < 0
                                      ? 'text-emerald-400'
                                      : (ev.debtDelta ?? 0) > 0
                                      ? 'text-amber-300'
                                      : 'text-zinc-300'
                                  }`}
                                >
                                  {formatSignedMoney(ev.debtDelta ?? 0)}
                                </div>
                              </div>

                              <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2 py-1.5">
                                <div className="text-[9px] text-zinc-500 font-sans">
                                  {isAr ? 'كود العملية' : 'Audit Code'}
                                </div>
                                <div className="text-zinc-300 font-bold truncate">{ev.kind}</div>
                              </div>
                            </div>

                            {(itemObj || typeof ev.qty === 'number' || typeof ev.profit === 'number') && (
                              <div className="flex flex-wrap gap-2 font-mono text-[10px]">
                                {itemObj && (
                                  <span className="bg-zinc-900 border border-zinc-800 rounded px-2 py-0.5 text-sky-300">
                                    {isAr ? 'السلعة:' : 'Item:'} {isAr ? itemObj.nameAr : itemObj.nameEn}
                                  </span>
                                )}
                                {typeof ev.qty === 'number' && ev.qty > 0 && (
                                  <span className="bg-zinc-900 border border-zinc-800 rounded px-2 py-0.5 text-zinc-200">
                                    {isAr ? 'الكمية:' : 'Qty:'} {ev.qty.toLocaleString()}
                                  </span>
                                )}
                                {typeof ev.unitPrice === 'number' && ev.unitPrice > 0 && (
                                  <span className="bg-zinc-900 border border-zinc-800 rounded px-2 py-0.5 text-amber-300">
                                    {isAr ? 'سعر الوحدة:' : 'Unit:'} ${ev.unitPrice.toLocaleString()}
                                  </span>
                                )}
                                {typeof ev.profit === 'number' && (
                                  <span
                                    className={`bg-zinc-900 border border-zinc-800 rounded px-2 py-0.5 font-bold ${
                                      ev.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                    }`}
                                  >
                                    {isAr ? 'صافي الربح:' : 'Realized P&L:'} {formatSignedMoney(ev.profit)}
                                  </span>
                                )}
                              </div>
                            )}

                            {(ev.detailAr || ev.detailEn) && (
                              <div className="text-zinc-300 bg-zinc-900/70 border border-zinc-800/80 rounded-lg px-2.5 py-2 leading-relaxed">
                                {isAr ? ev.detailAr : ev.detailEn}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}

              {/* Incremental Pagination Controls */}
              {remainingCount > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2 pb-2">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                    className="min-h-[42px] flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-emerald-300 font-bold cursor-pointer transition"
                  >
                    <ChevronDown className="w-4 h-4" />
                    {isAr
                      ? `عرض ${Math.min(PAGE_SIZE, remainingCount)} قيد أقدم (متبقي ${remainingCount})`
                      : `Load ${Math.min(PAGE_SIZE, remainingCount)} Older Entries (${remainingCount} left)`}
                  </button>
                  {remainingCount <= 120 && (
                    <button
                      type="button"
                      onClick={() => setVisibleCount(filteredEntries.length)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-200 font-semibold cursor-pointer transition"
                    >
                      {isAr ? 'عرض الكل' : 'Show All'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
