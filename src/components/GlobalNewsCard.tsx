import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Globe2, Sparkles } from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { GlobalMapEvent, Lang } from '../engine/types';
import { normalizeMapEvents } from '../engine/worldEvents';

interface Props {
  mapEvents?: GlobalMapEvent[];
  day: number;
  currentCityId: string;
  lang: Lang;
}

/**
 * Independent Global World News Dispatch Card.
 * Kept strictly separate from city-specific exchange/atlas cards across ALL tabs.
 */
export const GlobalNewsCard: React.FC<Props> = React.memo(({
  mapEvents,
  day,
  currentCityId,
  lang,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const isAr = lang === 'ar';

  const activeEvents = normalizeMapEvents(mapEvents).filter(
    (ev) => ev.expiresDay > day
  );

  if (activeEvents.length === 0) return null;

  const hasDanger = activeEvents.some((ev) => ev.kind === 'dea_crackdown');

  return (
    <section
      data-global-news-card="true"
      aria-label={isAr ? 'الأخبار العالمية' : 'Global News'}
      className={`rounded-2xl border overflow-hidden shadow-[0_8px_28px_rgba(0,0,0,0.45)] text-xs ${
        hasDanger
          ? 'bg-zinc-950/95 border-rose-500/35'
          : 'bg-zinc-950/95 border-amber-500/25'
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-zinc-900/75 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono text-[10px] font-black uppercase tracking-wider shrink-0 ${
              hasDanger
                ? 'bg-rose-500/15 border-rose-400/45 text-rose-200'
                : 'bg-amber-500/15 border-amber-400/45 text-amber-200'
            }`}
          >
            <Globe2 className="w-3 h-3 shrink-0" />
            {isAr ? 'أخبار عالمية' : 'GLOBAL NEWS'}
          </span>
          <span className="font-bold text-zinc-200 truncate flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0 hidden sm:inline" />
            <span className="truncate">
              {isAr
                ? `أحداث العالم النشطة (${activeEvents.length})`
                : `Active World Events (${activeEvents.length})`}
            </span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          aria-label={
            collapsed
              ? isAr
                ? 'عرض الأخبار العالمية'
                : 'Expand global news'
              : isAr
              ? 'طي الأخبار العالمية'
              : 'Collapse global news'
          }
          className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/[0.08] text-zinc-300 text-[11px] font-bold shrink-0 cursor-pointer transition"
        >
          <span>{collapsed ? (isAr ? 'عرض' : 'Show') : isAr ? 'طي' : 'Hide'}</span>
          {collapsed ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {activeEvents.map((ev) => {
            const daysLeft = Math.max(1, ev.expiresDay - day);
            const isDanger = ev.kind === 'dea_crackdown';
            const evCity = CITY_MAP[ev.cityId];
            const isHere = ev.cityId === currentCityId;
            return (
              <div
                key={ev.id}
                className={`rounded-xl border px-3 py-2 space-y-1 min-w-0 ${
                  isDanger
                    ? 'bg-rose-950/35 border-rose-500/40'
                    : isHere
                    ? 'bg-amber-950/30 border-amber-400/45'
                    : 'bg-black/40 border-white/[0.08]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-bold truncate ${
                      isDanger ? 'text-rose-300' : 'text-amber-300'
                    }`}
                  >
                    {isAr ? ev.titleAr : ev.titleEn}
                  </span>
                  <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                    {daysLeft}d
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                  {evCity && (
                    <span
                      className={`px-1.5 py-0.5 rounded border ${
                        isHere
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300 font-bold'
                          : 'bg-white/[0.04] border-white/[0.08] text-zinc-300'
                      }`}
                    >
                      {isAr ? evCity.nameAr : evCity.nameEn}
                      {isHere ? (isAr ? ' • موقعك' : ' • HERE') : ''}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-zinc-300 leading-snug">
                  {isAr ? ev.effectAr : ev.effectEn}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
});
