import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Circle,
  Clock,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react';
import { REPUTATION_RANKS } from '../data/reputation';
import {
  getReputationEffects,
  normalizeReputationState,
} from '../engine/reputation';
import { GameState, Lang } from '../engine/types';
import { formatMoney } from '../utils/format';
import { RankEmblem } from './RankEmblem';

interface Props {
  open: boolean;
  state: GameState;
  lang: Lang;
  myActorId?: string;
  onClose: () => void;
}

function fmtGateVal(key: string, val: number): string {
  if (key === 'netWorth' || key === 'offshore') {
    return formatMoney(val);
  }
  if (key === 'frontLevel') return `Lv.${val}`;
  return val.toLocaleString();
}

export const ReputationModal: React.FC<Props> = ({
  open,
  state,
  lang,
  myActorId = 'player',
  onClose,
}) => {
  const [view, setView] = useState<'overview' | 'ladder' | 'history'>('overview');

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
  const rep = normalizeReputationState(state.reputation);
  const fx = getReputationEffects(state, myActorId);
  const cur = fx.rankConfig;
  const next = fx.nextRankConfig;

  const rpFloor = cur.minRp;
  const rpTarget = next ? next.minRp : cur.minRp;
  const rpProgressPct = next
    ? Math.max(
        0,
        Math.min(100, Math.round(((rep.rp - rpFloor) / Math.max(1, rpTarget - rpFloor)) * 100))
      )
    : 100;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-zinc-950 border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl max-w-xl w-full max-h-[90dvh] flex flex-col shadow-2xl pb-safe text-xs overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-900/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                fx.isSnitch ? 'bg-rose-950/80 border-rose-500/70' : cur.badgeColor
              }`}
            >
              <RankEmblem rank={cur.level} isSnitch={fx.isSnitch} size={28} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="font-black text-sm text-zinc-100 truncate">
                  {isAr ? cur.nameAr : cur.nameEn}
                </h2>
                <span className="text-[10px] font-mono text-zinc-400">
                  ({isAr ? `R${cur.level}/10 • ${cur.nameEn}` : `Rank ${cur.level} / 10`})
                </span>
                {fx.isSnitch && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-600/25 text-rose-300 border border-rose-500/50">
                    <AlertTriangle className="w-3 h-3" />
                    {isAr ? `وشّاي (${fx.snitchDaysLeft}ي)` : `SNITCH (${fx.snitchDaysLeft}d)`}
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono text-zinc-400">
                {rep.rp.toLocaleString()} RP •{' '}
                {isAr ? `أعلى رتبة: R${rep.peakRank}` : `Peak: R${rep.peakRank}`}
              </div>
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

        {/* Sub-Tabs */}
        <div className="grid grid-cols-3 gap-1 p-2 border-b border-zinc-800 bg-zinc-900/40 shrink-0">
          {(
            [
              { id: 'overview', icon: Award, ar: 'الهيبة والمزايا', en: 'Rank & Perks' },
              { id: 'ladder', icon: TrendingUp, ar: 'سلم الرتب (1–10)', en: 'Ladder (1–10)' },
              {
                id: 'history',
                icon: Clock,
                ar: `السجل (${rep.history.length})`,
                en: `Log (${rep.history.length})`,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setView(t.id)}
                className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg font-bold cursor-pointer transition ${
                  view === t.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isAr ? t.ar : t.en}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4">
          {view === 'overview' && (
            <>
              {/* Snitch Penalty Alert */}
              {fx.isSnitch && (
                <div className="flex items-start gap-2 bg-rose-950/50 border border-rose-500/50 text-rose-200 rounded-xl p-3 text-[11px] leading-relaxed">
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>
                    {isAr
                      ? `وسم «وشّاي / Snitch» نشط لـ ${fx.snitchDaysLeft} يوم متبقي: تنخفض ثقة سماسرة الجملة (-15%)، ويتراجع نفوذك في المجلس (-15)، وترتفع تكلفة شراء الأصوات (+50%).`
                      : `Marked as SNITCH for ${fx.snitchDaysLeft} more day(s): Wholesale broker trust drops (-15%), Council influence drops (-15), and Lobbying costs +50%.`}
                  </span>
                </div>
              )}

              {/* Progress to Next Rank */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-zinc-100">
                    {next
                      ? isAr
                        ? `الرتبة التالية: R${next.level} — ${next.nameAr}`
                        : `Next Rank: R${next.level} — ${next.nameEn}`
                      : isAr
                      ? 'وصلت إلى القمة المطلقة: سيد الظل (Rank 10)!'
                      : 'Max Rank Achieved: Shadow Sovereign (Rank 10)!'}
                  </div>
                  <span className="font-mono text-emerald-400 font-bold">
                    {next
                      ? `${rep.rp.toLocaleString()} / ${next.minRp.toLocaleString()} RP`
                      : `${rep.rp.toLocaleString()} RP`}
                  </span>
                </div>

                <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all"
                    style={{ width: `${rpProgressPct}%` }}
                  />
                </div>

                {/* Empire Gate Checklist */}
                {next && fx.nextGates.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      {isAr ? 'شروط الترقية المطلوبة:' : 'Promotion Requirements:'}
                    </div>
                    {fx.nextGates.map((g) => (
                      <div
                        key={g.key}
                        className="flex items-center justify-between gap-2 bg-zinc-950 border border-zinc-800/90 rounded-lg px-2.5 py-1.5 font-mono text-[11px]"
                      >
                        <span className="flex items-center gap-1.5 font-sans">
                          {g.met ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <Circle className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                          )}
                          <span className={g.met ? 'text-zinc-200' : 'text-zinc-400'}>
                            {isAr ? g.labelAr : g.labelEn}
                          </span>
                        </span>
                        <span className={g.met ? 'text-emerald-400 font-bold' : 'text-amber-300'}>
                          {fmtGateVal(g.key, g.current)} / {fmtGateVal(g.key, g.required)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Active Effects Grid */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                <div className="font-bold text-amber-300">
                  {isAr ? 'التأثيرات الفعلية للرتبة الحالية' : 'Active Rank Effects'}
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-400 font-sans">
                      {isAr ? 'ثقة بورصة الجملة' : 'Wholesale Broker Trust'}
                    </div>
                    <div
                      className={`text-sm font-bold ${
                        fx.wholesaleSaleBonus >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {fx.wholesaleSaleBonus >= 0 ? '+' : ''}
                      {Math.round(fx.wholesaleSaleBonus * 100)}%
                    </div>
                  </div>

                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-400 font-sans">
                      {isAr ? 'الوزن السياسي بالمجلس' : 'Council Election Weight'}
                    </div>
                    <div
                      className={`text-sm font-bold ${
                        fx.councilInfluenceBonus >= 0 ? 'text-sky-300' : 'text-rose-400'
                      }`}
                    >
                      {fx.councilInfluenceBonus >= 0 ? '+' : ''}
                      {fx.councilInfluenceBonus}
                    </div>
                  </div>

                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-400 font-sans">
                      {isAr ? 'تكلفة اللوبي / الولاء' : 'Lobby / Loyalty Cost'}
                    </div>
                    <div className="text-sm font-bold text-amber-300">
                      {fx.isSnitch
                        ? `+${Math.round((fx.lobbyCostMult - 1) * 100)}%`
                        : `-${Math.round(cur.lobbyDiscount * 100)}%`}{' '}
                      / -{Math.round(cur.loyaltyBonusDiscount * 100)}%
                    </div>
                  </div>

                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-400 font-sans">
                      {isAr ? 'رقابة الـ FBI (تسويات)' : 'FBI High-Profile Scrutiny'}
                    </div>
                    <div
                      className={`text-sm font-bold ${
                        fx.federalScrutinyMult > 1 ? 'text-rose-300' : 'text-zinc-300'
                      }`}
                    >
                      {fx.federalScrutinyMult.toFixed(2)}×
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-zinc-400 leading-relaxed pt-1">
                  {isAr
                    ? 'كيف ترفع سمعتك؟ الأرباح الصافية من التداول والتقطير والجملة (بسقف يومي يمنع الاستغلال)، التهريب الدولي ببضاعة 25w+، الفوز بالاشتباكات المسلحة، تأسيس المصانع وترقيتها، تفريغ العطش، تخريب المنافسين، والفوز بمجلس العرّاب.'
                    : 'Earn RP via realized trade/wholesale profits (daily-capped), international smuggling (25w+ cargo), winning firefights, building/upgrading assets, drought peak dumps, rival sabotage, and winning Godfather elections.'}
                </div>
              </div>
            </>
          )}

          {view === 'ladder' && (
            <div className="space-y-2">
              {REPUTATION_RANKS.map((r) => {
                const isCurrent = r.level === cur.level;
                const unlocked = r.level <= cur.level;
                return (
                  <div
                    key={r.level}
                    className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                      isCurrent
                        ? 'bg-emerald-950/35 border-emerald-500/60'
                        : unlocked
                        ? 'bg-zinc-900/80 border-zinc-800'
                        : 'bg-zinc-950 border-zinc-800/70 opacity-75'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${r.badgeColor}`}
                      >
                        <RankEmblem rank={r.level} size={22} />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-zinc-100 truncate">
                          <span className="font-mono text-zinc-400 me-1.5">R{r.level}</span>
                          {isAr ? `${r.nameAr} (${r.nameEn})` : r.nameEn}
                          {isCurrent && (
                            <span className="ms-1.5 text-[10px] text-emerald-400 font-mono">
                              ★
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-zinc-400 font-mono">
                          {r.minRp.toLocaleString()} RP
                          {r.gates.minNetWorth > 0
                            ? ` • $${(r.gates.minNetWorth / 1000).toLocaleString()}K NW`
                            : ''}
                          {r.gates.minFrontLevel > 0
                            ? ` • Front Lv.${r.gates.minFrontLevel + 1}`
                            : ''}
                          {r.gates.minAssets > 0 ? ` • ${r.gates.minAssets} Assets` : ''}
                          {r.gates.minEnforcers > 0 ? ` • ${r.gates.minEnforcers} Fighters` : ''}
                          {r.gates.requireOffshore ? ' • Offshore $10K+' : ''}
                        </div>
                      </div>
                    </div>

                    <div className="text-end font-mono text-[10px] text-zinc-300 shrink-0">
                      <div className="text-emerald-400">
                        +{Math.round(r.wholesaleSaleBonus * 100)}% WL
                      </div>
                      <div className="text-sky-300">+{r.councilInfluenceBonus} Inf</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {view === 'history' && (
            <div className="space-y-1.5">
              {rep.history.length === 0 ? (
                <div className="text-center text-zinc-500 py-8">
                  {isAr
                    ? 'لم تُسجّل أحداث سمعة بعد. ابدأ التداول والعمليات لبناء اسمك!'
                    : 'No reputation events logged yet. Start trading and running operations to build your name!'}
                </div>
              ) : (
                rep.history.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 bg-zinc-900/80 border border-zinc-800 rounded-lg px-3 py-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-zinc-500 me-1.5">D{ev.day}</span>
                      <span className="text-zinc-200">
                        {isAr ? ev.reasonAr : ev.reasonEn}
                      </span>
                    </div>
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        ev.delta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {ev.delta > 0 ? `+${ev.delta}` : ev.delta === 0 ? '0' : ev.delta} RP
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
