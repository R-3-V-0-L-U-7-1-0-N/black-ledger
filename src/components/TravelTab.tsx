import React, { useState } from 'react';
import {
  AlertTriangle,
  EyeOff,
  Flame,
  Globe2,
  Lock,
  Plane,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { CITIES, CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { CityType, GameState, Lang } from '../engine/types';
import {
  calculateCustomsRisk,
  doesCustomsBribeApply,
  getCargoUsed,
  getCustomsBribeCost,
  getHeatEffects,
  getNetWorth,
  getRouteKey,
  isCrossBorderRoute,
} from '../engine/market';
import { isLayingLow } from '../engine/heatOps';
import { isWantedNoFlyActive } from '../engine/wanted';
import {
  estimateCargoPayoutInCity,
  getActiveCityEvent,
  normalizeMapEvents,
} from '../engine/worldEvents';
import { formatSignedMoney } from '../utils/format';

interface Props {
  state: GameState;
  lang: Lang;
  myActorId?: string;
  onTravel: (cityId: string, withBribe: boolean) => void;
  onOpenHeat?: () => void;
}

const GROUPS: {
  type: CityType;
  ar: string;
  en: string;
  shortAr: string;
  shortEn: string;
}[] = [
  {
    type: 'local',
    ar: 'الأحياء المحلية (مجاني)',
    en: 'Local Districts (Free)',
    shortAr: 'محلي',
    shortEn: 'Local',
  },
  {
    type: 'source',
    ar: 'مناطق المنبع والإنتاج (أرخص شراء)',
    en: 'Global Source Regions (Cheapest Buy)',
    shortAr: 'المنبع',
    shortEn: 'Source',
  },
  {
    type: 'hub',
    ar: 'المواني والمطارات الاستراتيجية (سعة ضخمة)',
    en: 'Ports & Airport Hubs (High Volume)',
    shortAr: 'المواني',
    shortEn: 'Hubs',
  },
  {
    type: 'luxury',
    ar: 'الأسواق الفاخرة (أعلى بيع — تخصصات متميزة)',
    en: 'Luxury Markets (Top Selling — Distinct Demand)',
    shortAr: 'الفاخرة',
    shortEn: 'Luxury',
  },
  {
    type: 'haven',
    ar: 'الملاذات المالية (غسيل وأوفشور)',
    en: 'Shadow Finance Havens (Laundering & Offshore)',
    shortAr: 'ملاذ مالي',
    shortEn: 'Havens',
  },
  {
    type: 'underworld',
    ar: 'معاقل العالم السفلي (سوق السلاح والتبريد)',
    en: 'Underworld Black Markets (Arms Bazaar & Cool-Off)',
    shortAr: 'عالم سفلي',
    shortEn: 'Underworld',
  },
];

export const TravelTab: React.FC<Props> = ({
  state,
  lang,
  myActorId = 'player',
  onTravel,
  onOpenHeat,
}) => {
  const isAr = lang === 'ar';
  const [withBribe, setWithBribe] = useState(false);
  const [groupFilter, setGroupFilter] = useState<'all' | CityType>('all');

  const netWorth = getNetWorth(state, myActorId);
  const totalFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const heatFx = getHeatEffects(state.heat);
  const currentCity = CITY_MAP[state.cityId];
  const layingLow = isLayingLow(state);
  const cargoUsed = getCargoUsed(state.inventory);
  const isCrisis = Boolean(
    state.gameOver ||
      state.activeRaid ||
      state.activeTrial ||
      state.council?.electionPending
  );
  const activeEvents = normalizeMapEvents(state.mapEvents).filter(
    (ev) => ev.expiresDay > state.day
  );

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

      {/* Live Global Map Events Ticker */}
      {activeEvents.length > 0 && (
        <div className="bg-zinc-900/90 border border-amber-500/35 rounded-xl p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-bold text-amber-300">
            <Globe2 className="w-4 h-4 shrink-0" />
            <span>
              {isAr
                ? `أحداث الخريطة العالمية النشطة (${activeEvents.length})`
                : `Active Global Map Events (${activeEvents.length})`}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {activeEvents.map((ev) => {
              const daysLeft = Math.max(1, ev.expiresDay - state.day);
              const isDanger = ev.kind === 'dea_crackdown';
              return (
                <div
                  key={ev.id}
                  className={`rounded-lg border px-2.5 py-2 space-y-0.5 ${
                    isDanger
                      ? 'bg-rose-950/35 border-rose-500/40'
                      : 'bg-zinc-950/90 border-zinc-800'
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
                  <div className="text-[11px] text-zinc-300 leading-snug">
                    {isAr ? ev.effectAr : ev.effectEn}
                  </div>
                </div>
              );
            })}
          </div>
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

        <label data-tour="travel-bribe-toggle" className="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center sm:justify-start gap-2 bg-zinc-950 border border-zinc-700 px-3 py-2 rounded-xl sm:rounded-lg cursor-pointer select-none shrink-0">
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

      {/* 6-Category Region Filter Pills */}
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
                  (heatFx.internationalBlocked || isWantedNoFlyActive(state)) &&
                  !state.gang.hasFakePassport &&
                  !bribeApplies;

                const canAfford = totalFunds >= totalFare;
                const canTravel =
                  !isCrisis && !isHere && !lockedByWealth && !noFlyBlocked && canAfford;

                const cityEv = getActiveCityEvent(activeEvents, city.id);
                const cargoPreview =
                  !isHere && cargoUsed > 0
                    ? estimateCargoPayoutInCity(state, city.id, totalFare)
                    : null;

                const specEntries = Object.entries(city.specialties).slice(0, 4);

                return (
                  <div
                    key={city.id}
                    data-tour={`travel-city-${city.id}`}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                      isHere
                        ? 'bg-emerald-950/20 border-emerald-500/50'
                        : lockedByWealth
                        ? 'bg-zinc-950/60 border-zinc-800/70 opacity-65'
                        : cityEv
                        ? cityEv.kind === 'dea_crackdown'
                          ? 'bg-rose-950/15 border-rose-500/45'
                          : 'bg-zinc-900/90 border-amber-500/45'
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

                      {/* Trait Badge + Active Global Event Pill */}
                      {(city.traits || cityEv) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {city.traits && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-sky-950/60 border border-sky-500/40 text-sky-200 px-2 py-0.5 rounded-md">
                              {isAr ? city.traits.badgeAr : city.traits.badgeEn}
                            </span>
                          )}
                          {cityEv && (
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                cityEv.kind === 'dea_crackdown'
                                  ? 'bg-rose-950/70 border-rose-500/50 text-rose-200'
                                  : 'bg-amber-950/70 border-amber-500/50 text-amber-200'
                              }`}
                            >
                              <Sparkles className="w-3 h-3 shrink-0" />
                              {isAr ? cityEv.titleAr : cityEv.titleEn} (
                              {Math.max(1, cityEv.expiresDay - state.day)}d)
                            </span>
                          )}
                        </div>
                      )}

                      {/* Signature Specialty Commodities Chips */}
                      {specEntries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5 font-mono text-[10px]">
                          {specEntries.map(([cid, mult]) => {
                            const com = COMMODITY_MAP[cid];
                            if (!com) return null;
                            const isCheap = mult <= 0.75;
                            const isHigh = mult >= 1.35;
                            return (
                              <span
                                key={cid}
                                className={`px-1.5 py-0.5 rounded border ${
                                  isHigh
                                    ? 'bg-emerald-950/50 border-emerald-500/35 text-emerald-300'
                                    : isCheap
                                    ? 'bg-sky-950/50 border-sky-500/35 text-sky-300'
                                    : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                                }`}
                              >
                                {isAr ? com.nameAr : com.nameEn} {mult.toFixed(2)}×
                              </span>
                            );
                          })}
                        </div>
                      )}

                      <div className="text-[11px] text-emerald-400 leading-snug">
                        + {isAr ? city.prosAr : city.prosEn}
                      </div>
                      <div className="text-[11px] text-rose-400 leading-snug">
                        - {isAr ? city.consAr : city.consEn}
                      </div>

                      {/* Honest Demand-Capped Cargo Payout Preview */}
                      {cargoPreview?.hasCargo && !lockedByWealth && (
                        <div className="bg-zinc-950/90 border border-zinc-800 rounded-lg px-2.5 py-1.5 space-y-1 font-mono text-[11px]">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="inline-flex items-center gap-1 text-zinc-400 font-sans">
                              <TrendingUp className="w-3 h-3 text-emerald-400 shrink-0" />
                              {cargoPreview.isDemandCapped
                                ? isAr
                                  ? `بيع يوم 1 (~${cargoPreview.day1SellablePct}%):`
                                  : `Day-1 Sale (~${cargoPreview.day1SellablePct}%):`
                                : isAr
                                ? 'تقدير بيع حمولتك:'
                                : 'Est. Cargo Sale:'}{' '}
                              <strong className="font-mono text-zinc-100">
                                ${(
                                  cargoPreview.isDemandCapped
                                    ? cargoPreview.estDay1Revenue
                                    : cargoPreview.estRevenue
                                ).toLocaleString()}
                              </strong>
                            </span>
                            <span
                              className={`font-bold ${
                                (cargoPreview.isDemandCapped
                                  ? cargoPreview.estDay1NetProfit
                                  : cargoPreview.estNetProfit) >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {isAr ? 'صافي:' : 'Net:'}{' '}
                              {formatSignedMoney(
                                cargoPreview.isDemandCapped
                                  ? cargoPreview.estDay1NetProfit
                                  : cargoPreview.estNetProfit
                              )}
                            </span>
                          </div>
                          {cargoPreview.isDemandCapped && (
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-amber-300/90 border-t border-zinc-800/80 pt-1">
                              <span className="inline-flex items-center gap-1 font-sans">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                {isAr
                                  ? `الطلب محدود: تصريف كامل الشحنة يحتاج ~${cargoPreview.estDaysToClear} أيام`
                                  : `Demand capped: full unload takes ~${cargoPreview.estDaysToClear}d`}
                              </span>
                              <span>
                                {isAr ? 'الإجمالي:' : 'Full:'} $
                                {cargoPreview.estRevenue.toLocaleString()} (
                                {formatSignedMoney(cargoPreview.estNetProfit)})
                              </span>
                            </div>
                          )}
                        </div>
                      )}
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
                          {isAr ? 'حظر سفر (Heat 80%+ / 3★+)' : 'No-Fly (Heat 80%+ / 3★+)'}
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
