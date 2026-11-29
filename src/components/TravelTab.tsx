import React, { useState } from 'react';
import { Flame, Lock, Plane, ShieldCheck } from 'lucide-react';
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

interface Props {
  state: GameState;
  lang: Lang;
  onTravel: (cityId: string, withBribe: boolean) => void;
}

const GROUPS: { type: CityType; ar: string; en: string }[] = [
  { type: 'local', ar: 'الأحياء المحلية (مجاني)', en: 'Local Districts (Free)' },
  { type: 'source', ar: 'مناطق المنبع والإنتاج', en: 'Global Source Regions' },
  { type: 'hub', ar: 'المواني والمطارات الاستراتيجية', en: 'Ports & Airport Hubs' },
  { type: 'luxury', ar: 'الأسواق الفاخرة (أعلى بيع)', en: 'Luxury Markets (Top Selling)' },
];

export const TravelTab: React.FC<Props> = ({ state, lang, onTravel }) => {
  const isAr = lang === 'ar';
  const [withBribe, setWithBribe] = useState(false);

  const netWorth = getNetWorth(state);
  const totalFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const heatFx = getHeatEffects(state.heat);
  const currentCity = CITY_MAP[state.cityId];

  return (
    <div className="space-y-4 text-xs">
      {/* Customs Bribe & Route Heat Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-900/80 border border-zinc-800 rounded-xl p-3">
        <div className="text-zinc-300">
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

        <label className="flex items-center gap-2 bg-zinc-950 border border-zinc-700 px-3 py-2 rounded-lg cursor-pointer select-none">
          <input
            type="checkbox"
            checked={withBribe}
            onChange={(e) => setWithBribe(e.target.checked)}
            className="accent-emerald-500 w-4 h-4 cursor-pointer"
          />
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span className="font-semibold text-emerald-300">
            {isAr ? 'دفع رشوة جمارك (-55% خطر)' : 'Pay Customs Bribe (-55% risk)'}
          </span>
        </label>
      </div>

      {/* City Groups */}
      {GROUPS.map((group) => {
        const list = CITIES.filter((c) => c.type === group.type);
        if (list.length === 0) return null;

        return (
          <div key={group.type} className="space-y-2">
            <h3 className="text-sm font-bold text-zinc-200">
              {isAr ? group.ar : group.en}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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
                        <div>
                          <span className="font-bold text-sm text-zinc-100">
                            {isAr ? city.nameAr : city.nameEn}
                          </span>{' '}
                          <span className="text-zinc-500">
                            ({isAr ? city.regionAr : city.regionEn})
                          </span>
                        </div>
                        <span className="font-mono text-zinc-300 shrink-0">
                          {city.travelDays}d • ${city.travelCost.toLocaleString()}
                        </span>
                      </div>

                      <div className="text-[11px] text-emerald-400">
                        + {isAr ? city.prosAr : city.prosEn}
                      </div>
                      <div className="text-[11px] text-rose-400">
                        - {isAr ? city.consAr : city.consEn}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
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
                      ) : noFlyBlocked ? (
                        <span className="inline-flex items-center gap-1 text-rose-400 font-bold text-[11px]">
                          <Lock className="w-3.5 h-3.5" />
                          {isAr ? 'حظر سفر (Heat 80%+)' : 'No-Fly (Heat 80%+)'}
                        </span>
                      ) : (
                        <button
                          disabled={!canTravel}
                          onClick={() => onTravel(city.id, bribeApplies)}
                          className="inline-flex items-center gap-1.5 bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-bold cursor-pointer"
                        >
                          <Plane className="w-3.5 h-3.5" />
                          {totalFare > 0
                            ? isAr
                              ? `سفر ($${totalFare.toLocaleString()})`
                              : `Travel ($${totalFare.toLocaleString()})`
                            : isAr
                            ? 'سفر'
                            : 'Travel'}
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