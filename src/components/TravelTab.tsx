import React, { useState } from 'react';
import { Lock, Plane, ShieldCheck } from 'lucide-react';
import { CITIES } from '../data/cities';
import { CityType, GameState, Lang } from '../engine/types';
import {
  calculateCustomsRisk,
  getCustomsBribeCost,
  getNetWorth,
} from '../engine/market';

interface Props {
  state: GameState;
  lang: Lang;
  onTravel: (cityId: string, withBribe: boolean) => void;
}

const GROUPS: { type: CityType; ar: string; en: string }[] = [
  { type: 'local', ar: 'النطاق المحلي (سفر مجاني)', en: 'Local Districts (Free)' },
  { type: 'source', ar: 'منابع الإنتاج (أرخص شراء)', en: 'Production Sources (Cheapest Buy)' },
  { type: 'luxury', ar: 'الأسواق الفاخرة (أعلى بيع)', en: 'Luxury Markets (Top Payouts)' },
  { type: 'hub', ar: 'المواني والمطارات الاستراتيجية', en: 'Strategic Ports & Airports' },
];

export const TravelTab: React.FC<Props> = ({ state, lang, onTravel }) => {
  const isAr = lang === 'ar';
  const [useBribe, setUseBribe] = useState(false);
  const netWorth = getNetWorth(state);
  const totalCash = state.dirtyCash + state.cleanCash;

  return (
    <div className="space-y-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-zinc-300">
          {isAr
            ? 'اختر وجهتك التالية. السفر الدولي ببضاعة يعرضك لتفتيش الجمارك.'
            : 'Choose your next destination. International travel with cargo risks customs inspection.'}
        </div>
        <label className="flex items-center gap-2 cursor-pointer bg-zinc-950 border border-zinc-700 px-3 py-1.5 rounded-lg">
          <input
            type="checkbox"
            checked={useBribe}
            onChange={(e) => setUseBribe(e.target.checked)}
            className="accent-emerald-500"
          />
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span className="text-emerald-300 font-semibold">
            {isAr ? 'دفع رشوة جمارك (-60% خطر)' : 'Pay Customs Bribe (-60% risk)'}
          </span>
        </label>
      </div>

      {GROUPS.map((g) => {
        const list = CITIES.filter((c) => c.type === g.type);
        return (
          <div key={g.type} className="space-y-2">
            <h3 className="text-sm font-bold text-zinc-200 px-1">
              {isAr ? g.ar : g.en}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {list.map((city) => {
                const isHere = state.cityId === city.id;
                const unlocked = city.unlockMinNetWorth === 0 || netWorth >= city.unlockMinNetWorth;
                const risk = calculateCustomsRisk(state, city.id, useBribe);
                const bribeCost = useBribe && city.isInternational ? getCustomsBribeCost(state, city.id) : 0;
                const totalCost = city.travelCost + bribeCost;
                const canAfford = totalCash >= totalCost;

                return (
                  <div
                    key={city.id}
                    className={`border rounded-xl p-3.5 flex flex-col justify-between gap-2 ${
                      isHere
                        ? 'bg-emerald-950/30 border-emerald-500/50'
                        : unlocked
                          ? 'bg-zinc-900/80 border-zinc-800'
                          : 'bg-zinc-950/60 border-zinc-800/60 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-bold text-zinc-100 text-sm">
                            {isAr ? city.nameAr : city.nameEn}
                          </span>
                          <span className="text-xs text-zinc-400 ms-2">
                            ({isAr ? city.regionAr : city.regionEn})
                          </span>
                        </div>
                        <span className="text-xs font-mono text-zinc-400">
                          {city.travelDays}d • ${city.travelCost.toLocaleString()}
                        </span>
                      </div>

                      <p className="text-xs text-emerald-400 mt-1.5">
                        + {isAr ? city.prosAr : city.prosEn}
                      </p>
                      <p className="text-xs text-rose-400 mt-0.5">
                        - {isAr ? city.consAr : city.consEn}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-zinc-800/80 text-xs">
                      {city.isInternational ? (
                        <span
                          className={`font-mono ${
                            risk >= 0.35
                              ? 'text-rose-400'
                              : risk >= 0.15
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                          }`}
                        >
                          {isAr ? 'جمارك:' : 'Customs:'} {Math.round(risk * 100)}%
                        </span>
                      ) : (
                        <span className="text-zinc-500">
                          {isAr ? 'بدون جمارك' : 'No customs'}
                        </span>
                      )}

                      {isHere ? (
                        <span className="text-emerald-400 font-bold">
                          {isAr ? 'موقعك الحالي' : 'Current Location'}
                        </span>
                      ) : !unlocked ? (
                        <span className="flex items-center gap-1 text-zinc-400">
                          <Lock className="w-3.5 h-3.5" />
                          ${city.unlockMinNetWorth.toLocaleString()}
                        </span>
                      ) : (
                        <button
                          disabled={!canAfford}
                          onClick={() => onTravel(city.id, useBribe)}
                          className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1 rounded-lg font-semibold cursor-pointer"
                        >
                          <Plane className="w-3.5 h-3.5" />
                          {isAr ? 'سفر' : 'Travel'}
                          {totalCost > 0 && ` ($${totalCost.toLocaleString()})`}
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