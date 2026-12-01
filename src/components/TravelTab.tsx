import React, { useState } from 'react';
import { EyeOff, Flame, Lock, Plane, ShieldCheck } from 'lucide-react';
import { CITIES, CITY_MAP } from '../data/cities';
import { CityType, GameState, Lang } from '../engine/types';
import {
  calculateCustomsRisk,
  doesCustomsBribeApply,
  getCustomsBribeCost,
  getHeatEffects,
  getNetWorth,
  getRouteKey,
  isCrossBorderRoute,
} from '../engine/market';
import { isLayingLow } from '../engine/heatOps';

interface Props {
  state: GameState;
  lang: Lang;
  onTravel: (cityId: string, withBribe: boolean) => void;
  onOpenHeat?: () => void;
}

const GROUPS: { type: CityType; ar: string; en: string; shortAr: string; shortEn: string }[] = [
  {
    type: 'local',
    ar: 'الأحياء المحلية (مجاني)',
    en: 'Local Districts (Free)',
    shortAr: 'محلي',
    shortEn: 'Local',
  },
  {
    type: 'source',
    ar: 'مناطق المنبع والإنتاج',
    en: 'Global Source Regions',
    shortAr: 'المنبع',
    shortEn: 'Source',
  },
  {
    type: 'hub',
    ar: 'المواني والمطارات الاستراتيجية',
    en: 'Ports & Airport Hubs',
    shortAr: 'المواني',
    shortEn: 'Hubs',
  },
  {
    type: 'luxury',
    ar: 'الأسواق الفاخرة (أعلى بيع)',
    en: 'Luxury Markets (Top Selling)',
    shortAr: 'الفاخرة',
    shortEn: 'Luxury',
  },
];

export const TravelTab: React.FC<Props> = ({ state, lang, onTravel, onOpenHeat }) => {
  const isAr = lang === 'ar';
  const [withBribe, setWithBribe] = useState(false);
  const [groupFilter, setGroupFilter] = useState<'all' | CityType>('all');

  const netWorth = getNetWorth(state);
  const totalFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const heatFx = getHeatEffects(state.heat);
  const currentCity = CITY_MAP[state.cityId];
  const layingLow = isLayingLow(state);

  const visibleGroups =
    groupFilter === 'all' ? GROUPS : GROUPS.filter((g) => g.type === groupFilter);

  return (
    <div className="space-y-3.5 md:space-y-4 text-xs">
      {layingLow && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-950/45 border border-sky-500/50 text-sky-200 px-3 py-2.5 rounded-xl text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <EyeOff className="w-4 h-4 text-sky-300 shrink-0" />
            <span>
              {isAr
                ? `السفر مغلق أثناء الاختفاء في المخبأ السري (متبقي ${state.heatOps?.layingLowDaysLeft} يوم). اكسر الاختفاء للتحرك.`
                : `Travel is locked while Laying Low (${state.heatOps?.layingLowDaysLeft}d left). Break cover to travel.`}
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

      {/* Customs Bribe & Route Heat Banner */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 bg-zinc-900/80 border border-zinc-800 rounded-xl p-3">
        <div className="text-zinc-300 leading-relaxed">
          {isAr
            ? 'تكرار نفس مسار التهريب يرفع حرارة المسار (Route Heat)، مما يزيد خطر الجمارك وتكلفة الرشوة.'
            : 'Repeating the same smuggling route builds Route Heat, increasing customs danger & bribe costs.'}
          {currentCity?.isInternational && (
            <span className="block text-amber-300 mt-0.5 font-semibold">
              {isAr
                ? 'أنت حاليًا في مدينة دولية: العودة لأي حي محلي مع بضاعة تخضع لتفتيش الجمارك.'
                : 'You are currently abroad: returning to any local district with cargo crosses customs.'}
            </span>
          )}
        </div>

        <label className="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center sm:justify-start gap-2 bg-zinc-950 border border-zinc-700 px-3 py-2 rounded-xl sm:rounded-lg cursor-pointer select-none shrink-0">
          <input
            type="checkbox"
            checked={withBribe}
            onChange={(e) => setWithBribe(e.target.checked)}
            className="accent-emerald-500 w-4 h-4 cursor-pointer"
          />
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-semibold text-emerald-300">
            {isAr ? 'دفع رشوة جمارك (-55% خطر)' : 'Pay Customs Bribe (-55% risk)'}
          </span>
        </label>
      </div>

      {/* Quick Region Filter Pills (1-tap jump on phones, clean bar on desktop) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setGroupFilter('all')}
          className={`shrink-0 min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition ${
            groupFilter === 'all'
              ? 'bg-emerald-600 text-white'
              : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
          }`}
        >
          {isAr ? `الكل (${CITIES.length})` : `All (${CITIES.length})`}
        </button>
        {GROUPS.map((g) => (
          <button
            key={g.type}
            type="button"
            onClick={() => setGroupFilter(g.type)}
            className={`shrink-0 min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition ${
              groupFilter === g.type
                ? 'bg-emerald-600 text-white'
                : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            {isAr ? g.shortAr : g.shortEn}
          </button>
        ))}
      </div>

      {/* City Groups */}
      {visibleGroups.map((group) => {
        const list = CITIES.filter((c) => c.type === group.type);
        if (list.length === 0) return null;

        return (
          <div key={group.type} className="space-y-2">
            <h3 className="text-sm font-bold text-zinc-200 px-0.5">
              {isAr ? group.ar : group.en}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-3">
              {list.map((city) => {
                const isHere = city.id === state.cityId;
                const lockedByWealth =
                  city.unlockMinNetWorth > 0 && netWorth < city.unlockMinNetWorth;

                const crossBorder = isCrossBorderRoute(state.cityId, city.id);
                const bribeApplies =
                  !isHere && withBribe && doesCustomsBribeApply(state, city.id);
                const bribeCost = bribeApplies
                  ? getCustomsBribeCost(state, city.id)
                  : 0;
                const totalFare = city.travelCost + bribeCost;

                const risk = isHere
                  ? 0
                  : calculateCustomsRisk(state, city.id, bribeApplies);
                const riskPct = Math.round(risk * 100);

                const rKey = getRouteKey(state.cityId, city.id);
                const rHeat = isHere ? 0 : state.routeHeat?.[rKey] ?? 0;

                const noFlyBlocked =
                  !isHere &&
                  crossBorder &&
                  heatFx.internationalBlocked &&
                  !state.gang.hasFakePassport &&
                  !bribeApplies;

                const canAfford = totalFunds >= totalFare;
                const canTravel =
                  !isHere && !lockedByWealth && !noFlyBlocked && canAfford;

                return (
                  <div
                    key={city.id}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${
                      isHere
                        ? 'bg-emerald-950/20 border-emerald-500/50'
                        : lockedByWealth
                        ? 'bg-zinc-950/60 border-zinc-800/70 opacity-65'
                        : 'bg-zinc-900/80 border-zinc-800'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-sm text-zinc-100">
                            {isAr ? city.nameAr : city.nameEn}
                          </span>{' '}
                          <span className="text-zinc-500">
                            ({isAr ? city.regionAr : city.regionEn})
                          </span>
                        </div>
                        <span className="font-mono text-zinc-300 bg-zinc-950/80 border border-zinc-800 rounded-md px-1.5 py-0.5 text-[11px] shrink-0">
                          {city.travelDays}d • ${city.travelCost.toLocaleString()}
                        </span>
                      </div>

                      <div className="text-[11px] text-emerald-400 leading-snug">
                        + {isAr ? city.prosAr : city.prosEn}
                      </div>
                      <div className="text-[11px] text-rose-400 leading-snug">
                        - {isAr ? city.consAr : city.consEn}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 pt-2.5 border-t border-zinc-800/80">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        {!crossBorder ? (
                          <span className="text-zinc-500">
                            {isAr ? 'بدون جمارك' : 'No customs'}
                          </span>
                        ) : (
                          <span
                            className={`font-semibold ${
                              riskPct >= 35
                                ? 'text-rose-400'
                                : riskPct >= 15
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                            }`}
                          >
                            {isAr ? `الجمارك: ${riskPct}%` : `Customs: ${riskPct}%`}
                          </span>
                        )}

                        {rHeat > 0 && (
                          <span className="inline-flex items-center gap-1 bg-rose-950/60 border border-rose-500/30 text-rose-300 px-1.5 py-0.5 rounded text-[10px]">
                            <Flame className="w-3 h-3" />
                            {isAr ? `مسار ${rHeat}%` : `Route ${rHeat}%`}
                          </span>
                        )}

                        {bribeApplies && bribeCost > 0 && (
                          <span className="text-[10px] text-emerald-400">
                            (+${bribeCost.toLocaleString()} {isAr ? 'رشوة' : 'bribe'})
                          </span>
                        )}
                      </div>

                      {isHere ? (
                        <span className="text-emerald-400 font-bold text-[11px]">
                          {isAr ? 'موقعك الحالي' : 'Current Location'}
                        </span>
                      ) : lockedByWealth ? (
                        <span className="inline-flex items-center gap-1 text-amber-400 font-semibold text-[11px]">
                          <Lock className="w-3.5 h-3.5" />
                          {isAr
                            ? `يتطلب $${city.unlockMinNetWorth.toLocaleString()}`
                            : `Requires $${city.unlockMinNetWorth.toLocaleString()}`}
                        </span>
                      ) : layingLow ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-950/50 border border-sky-500/40 text-sky-300 font-bold text-[11px] select-none cursor-not-allowed">
                          <Lock className="w-3.5 h-3.5" />
                          {isAr ? 'مغلق (اختفاء)' : 'Locked (Go Dark)'}
                        </span>
                      ) : noFlyBlocked ? (
                        <span className="inline-flex items-center gap-1 text-rose-400 font-bold text-[11px]">
                          <Lock className="w-3.5 h-3.5" />
                          {isAr ? 'حظر سفر (Heat 80%+)' : 'No-Fly (Heat 80%+)'}
                        </span>
                      ) : (
                        <button
                          disabled={!canTravel}
                          onClick={() => onTravel(city.id, bribeApplies)}
                          className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 bg-sky-600 hover:bg-sky-500 active:bg-sky-400 disabled:opacity-30 text-white px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-lg font-bold cursor-pointer"
                        >
                          <Plane className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {totalFare > 0
                              ? isAr
                                ? `سفر ($${totalFare.toLocaleString()})`
                                : `Travel ($${totalFare.toLocaleString()})`
                              : isAr
                              ? 'سفر'
                              : 'Travel'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
