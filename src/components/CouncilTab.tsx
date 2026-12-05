import React, { useState } from 'react';
import {
  Clock,
  Crown,
  Flame,
  Gavel,
  Gift,
  Handshake,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  Siren,
  Skull,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { normalizeGangState } from '../data/upgrades';
import { AutoVoteMode, GameState, GodfatherDecree, Lang } from '../engine/types';
import { getEffectiveLobbyCost } from '../engine/reputation';
import {
  UNDERWORLD_LADDER_HONOR,
  UNDERWORLD_LADDER_INFAMY,
  UNDERWORLD_REP_MAX,
  UNDERWORLD_WASH_CONFIG,
  getFamilyAlignmentAffinity,
  getFamilyExtortPayout,
  getFamilyGiftCost,
  getPlayerUnderworldAlignment,
  getUnderworldTributeCost,
  normalizeUnderworldRepState,
} from '../engine/underworld';

interface Props {
  state: GameState;
  lang: Lang;
  myActorId?: string;
  isOnline?: boolean;
  onLobby: (rivalId: string) => void;
  onDecree: (decree: GodfatherDecree, targetRivalId?: string) => void;
  onSabotage?: (rivalId: string) => void;
  onSetAutoVoteMode?: (mode: AutoVoteMode) => void;
  onWashRep?: (direction: 'honor' | 'infamous') => void;
  onFamilyGift?: (rivalId: string) => void;
  onFamilyExtort?: (rivalId: string) => void;
}

type MafiaView = 'overview' | 'families' | 'council';

export const CouncilTab: React.FC<Props> = ({
  state,
  lang,
  myActorId = 'player',
  isOnline = false,
  onLobby,
  onDecree,
  onSabotage,
  onSetAutoVoteMode,
  onWashRep,
  onFamilyGift,
  onFamilyExtort,
}) => {
  const isAr = lang === 'ar';
  const [view, setView] = useState<MafiaView>('overview');
  const [targetId, setTargetId] = useState(state.rivals[0]?.id || 'marco');

  const isGodfather = state.council.godfatherId === myActorId;
  const daysToElection = Math.max(0, state.council.nextElectionDay - state.day);
  const cooldownLeft = Math.max(0, state.council.decreeCooldownUntil - state.day);
  const totalCash = state.dirtyCash + state.cleanCash;
  const totalWithChecking = totalCash + state.bank.checking;
  const autoMode: AutoVoteMode = state.council.autoVoteMode || 'manual';

  const totalSeats = state.council.candidates?.length || 1 + state.rivals.length;
  const expectedVotes =
    1 +
    state.rivals.filter((r) => r.bribedForElection || (!isOnline && r.relation >= 45)).length;

  const uwState = normalizeUnderworldRepState(state.underworldRep);
  const uwAlign = getPlayerUnderworldAlignment(state);
  const scoreRatio = Math.min(1, Math.abs(uwState.score) / UNDERWORLD_REP_MAX);
  const halfBeamPct = scoreRatio * 50; // 0..50% extending outward from the exact 50% center fulcrum
  const markerLeftPct = Math.max(
    1.5,
    Math.min(98.5, 50 + (uwState.score / UNDERWORLD_REP_MAX) * 50)
  );
  const washCdLeft = Math.max(0, (uwState.washCooldownUntil ?? 1) - state.day);
  const familyCdLeft = Math.max(0, (uwState.familyActionCooldownUntil ?? 1) - state.day);
  const tributeCost = getUnderworldTributeCost(state);
  const enforcersCount = normalizeGangState(state.gang).enforcers;
  const layingLow = (state.heatOps?.layingLowDaysLeft ?? 0) > 0;
  const isBlocked = Boolean(
    state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending
  );

  const tributeLockedReason = isBlocked
    ? isAr
      ? 'مغلق أثناء الأزمات'
      : 'Locked during crisis'
    : washCdLeft > 0
    ? isAr
      ? `انتظار ${washCdLeft} يوم`
      : `Cooldown ${washCdLeft}d`
    : totalWithChecking < tributeCost
    ? isAr
      ? `تحتاج $${tributeCost.toLocaleString()}`
      : `Requires $${tributeCost.toLocaleString()}`
    : '';

  const bloodLockedReason = isBlocked
    ? isAr
      ? 'مغلق أثناء الأزمات'
      : 'Locked during crisis'
    : layingLow
    ? isAr
      ? 'مغلق أثناء الاختفاء (Go Dark)'
      : 'Locked while Laying Low (Go Dark)'
    : washCdLeft > 0
    ? isAr
      ? `انتظار ${washCdLeft} يوم`
      : `Cooldown ${washCdLeft}d`
    : enforcersCount < UNDERWORLD_WASH_CONFIG.bloodStatementMinEnforcers
    ? isAr
      ? `يتطلب ${UNDERWORLD_WASH_CONFIG.bloodStatementMinEnforcers} مقاتلين على الأقل`
      : `Requires ${UNDERWORLD_WASH_CONFIG.bloodStatementMinEnforcers}+ Enforcers`
    : totalWithChecking < UNDERWORLD_WASH_CONFIG.bloodStatementCost
    ? isAr
      ? `تحتاج $${UNDERWORLD_WASH_CONFIG.bloodStatementCost.toLocaleString()}`
      : `Requires $${UNDERWORLD_WASH_CONFIG.bloodStatementCost.toLocaleString()}`
    : '';

  const showFamilies = view === 'overview' || view === 'families';
  const showCouncil = view === 'overview' || view === 'council';

  // Display Infamy left-to-right from Tier 5 (-1300) inward to Tier 1 (-100)
  const infamyLeftToCenter = [...UNDERWORLD_LADDER_INFAMY].reverse();

  return (
    <div className="space-y-4 text-xs">
      {/* ================= HERO: LUXURY NOIR UNDERWORLD STANDING ================= */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-950 shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
        {/* Dynamic Ambient Aura */}
        <div
          className={`pointer-events-none absolute inset-0 ${
            uwAlign.side === 'infamy'
              ? 'bg-[radial-gradient(ellipse_at_top_left,_rgba(225,29,72,0.16),_transparent_58%)]'
              : uwAlign.side === 'honor'
              ? 'bg-[radial-gradient(ellipse_at_top_right,_rgba(16,185,129,0.16),_transparent_58%)]'
              : 'bg-[radial-gradient(ellipse_at_top,_rgba(245,158,11,0.08),_transparent_55%)]'
          }`}
        />

        <div className="relative p-4 sm:p-5 space-y-4">
          {/* Top Title & Sub-View Bar */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                  uwAlign.side === 'infamy'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    : uwAlign.side === 'honor'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-zinc-900 border-white/[0.1] text-amber-300'
                }`}
              >
                {uwAlign.side === 'infamy' ? (
                  <Skull className="w-5 h-5" />
                ) : uwAlign.side === 'honor' ? (
                  <ShieldCheck className="w-5 h-5" />
                ) : (
                  <Crown className="w-5 h-5" />
                )}
              </div>

              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-zinc-400">
                  {isAr ? 'السمعة والمكانة في عالم المافيا' : 'SYNDICATE // UNDERWORLD STANDING'}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <h2
                    className={`font-black text-base ${
                      uwAlign.side === 'infamy'
                        ? 'text-rose-300'
                        : uwAlign.side === 'honor'
                        ? 'text-emerald-300'
                        : 'text-zinc-100'
                    }`}
                  >
                    {isAr ? uwAlign.nameAr : uwAlign.nameEn}
                  </h2>
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] text-zinc-200">
                    {uwState.score > 0 ? `+${uwState.score}` : uwState.score} UP
                  </span>
                  {uwAlign.level > 0 && (
                    <span
                      className={`text-[10px] font-mono font-black px-1.5 py-0.5 rounded border ${
                        uwAlign.side === 'infamy'
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      }`}
                    >
                      {uwAlign.side === 'infamy' ? `INFAMY ${uwAlign.level}/5` : `HONOR ${uwAlign.level}/5`}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  {uwAlign.nextTierNameEn ? (
                    isAr ? (
                      <>
                        اللقب التالي:{' '}
                        <strong className="text-zinc-200">{uwAlign.nextTierNameAr}</strong> (متبقي{' '}
                        <span className="font-mono text-amber-300">{uwAlign.pointsToNext}</span> نقطة)
                      </>
                    ) : (
                      <>
                        Next Title:{' '}
                        <strong className="text-zinc-200">{uwAlign.nextTierNameEn}</strong> (
                        <span className="font-mono text-amber-300">{uwAlign.pointsToNext} UP</span> needed)
                      </>
                    )
                  ) : isAr ? (
                    'وصلت لذروة المسار الأعلى في العالم السفلي!'
                  ) : (
                    'Apex Underworld Legend achieved!'
                  )}
                </div>
              </div>
            </div>

            {/* Active Modifier Pills */}
            <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
              <div className="px-2.5 py-1.5 rounded-lg bg-zinc-900/90 border border-white/[0.07]">
                <span className="text-zinc-500">{isAr ? 'الوسطاء ' : 'Broker '}</span>
                <b
                  className={
                    uwAlign.brokerTaxDelta > 0
                      ? 'text-rose-400'
                      : uwAlign.brokerTaxDelta < 0
                      ? 'text-emerald-400'
                      : 'text-zinc-200'
                  }
                >
                  {uwAlign.brokerTaxDelta > 0
                    ? `+${Math.round(uwAlign.brokerTaxDelta * 100)}%`
                    : `${Math.round(uwAlign.brokerTaxDelta * 100)}%`}
                </b>
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-zinc-900/90 border border-white/[0.07]">
                <span className="text-zinc-500">{isAr ? 'التهديد ' : 'Threat '}</span>
                <b
                  className={
                    uwAlign.threatBonus > 0
                      ? 'text-rose-300'
                      : uwAlign.threatBonus < 0
                      ? 'text-zinc-400'
                      : 'text-zinc-200'
                  }
                >
                  {uwAlign.threatBonus > 0
                    ? `+${Math.round(uwAlign.threatBonus * 100)}%`
                    : `${Math.round(uwAlign.threatBonus * 100)}%`}
                </b>
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-zinc-900/90 border border-white/[0.07]">
                <span className="text-zinc-500">{isAr ? 'المجلس ' : 'Council '}</span>
                <b className="text-amber-300">{uwAlign.councilWeightMult.toFixed(2)}×</b>
              </div>
              {uwAlign.combatHireDiscount > 0 && (
                <div className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-300 font-bold">
                  {isAr
                    ? `تجنيد -${Math.round(uwAlign.combatHireDiscount * 100)}%`
                    : `Hire -${Math.round(uwAlign.combatHireDiscount * 100)}%`}
                </div>
              )}
              {uwAlign.vipContractsUnlocked && (
                <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-bold">
                  VIP BULK
                </div>
              )}
            </div>
          </div>

          {/* Precision Center-Outward Bipolar Standing Gauge */}
          <div className="bg-black/45 border border-white/[0.06] rounded-xl p-3.5 space-y-3">
            {/* Axis Labels */}
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
              <span className="text-rose-400 font-black flex items-center gap-1">
                <Skull className="w-3 h-3" />
                {isAr ? 'مسار الرهبة والدموية (-1,500)' : 'PATH OF INFAMY (-1,500)'}
              </span>
              <span className="text-zinc-500 font-bold">0</span>
              <span className="text-emerald-400 font-black flex items-center gap-1">
                {isAr ? 'مسار الشرف والمكانة (+1,500)' : 'PATH OF HONOR (+1,500)'}
                <ShieldCheck className="w-3 h-3" />
              </span>
            </div>

            {/* Precision Architectural Track (dir="ltr" so left is ALWAYS negative/Infamy & right is ALWAYS positive/Honor) */}
            <div dir="ltr" className="relative h-4 flex items-center">
              <div className="relative w-full h-2.5 rounded-full bg-zinc-900 border border-white/[0.08] overflow-hidden">
                {/* Directional Luminous Beam Radiating From Exact Center (50%) */}
                {uwState.score < 0 && (
                  <div
                    className="absolute inset-y-0 bg-gradient-to-l from-rose-600/80 via-rose-500 to-rose-400 shadow-[0_0_12px_rgba(244,63,94,0.65)] transition-all duration-300"
                    style={{
                      right: '50%',
                      width: `${halfBeamPct}%`,
                    }}
                  />
                )}
                {uwState.score > 0 && (
                  <div
                    className="absolute inset-y-0 bg-gradient-to-r from-emerald-600/80 via-emerald-400 to-amber-300 shadow-[0_0_12px_rgba(16,185,129,0.65)] transition-all duration-300"
                    style={{
                      left: '50%',
                      width: `${halfBeamPct}%`,
                    }}
                  />
                )}

                {/* 10 Etched Milestone Ticks */}
                {UNDERWORLD_LADDER_INFAMY.map((t) => (
                  <div
                    key={t.tier}
                    className="absolute inset-y-0 w-px bg-white/15"
                    style={{ left: `${50 - (t.threshold / UNDERWORLD_REP_MAX) * 50}%` }}
                  />
                ))}
                {UNDERWORLD_LADDER_HONOR.map((t) => (
                  <div
                    key={t.tier}
                    className="absolute inset-y-0 w-px bg-white/15"
                    style={{ left: `${50 + (t.threshold / UNDERWORLD_REP_MAX) * 50}%` }}
                  />
                ))}
              </div>

              {/* Center Fulcrum Diamond */}
              <div className="absolute left-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-zinc-700 border border-white/40 z-10" />

              {/* Active Score Indicator Needle */}
              <div
                className={`absolute -translate-x-1/2 w-3.5 h-3.5 rounded-full border-2 border-zinc-950 z-20 transition-all duration-300 shadow-lg ${
                  uwState.score < 0
                    ? 'bg-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.9)]'
                    : uwState.score > 0
                    ? 'bg-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.9)]'
                    : 'bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.8)]'
                }`}
                style={{ left: `${markerLeftPct}%` }}
              />
            </div>

            {/* Symmetric 5 vs 5 Escalating Title Ladder */}
            <div dir="ltr" className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
              {/* Left 5: Infamy Ladder (T5 -> T1) */}
              <div className="grid grid-cols-5 gap-1">
                {infamyLeftToCenter.map((t) => {
                  const reached = uwState.score <= -t.threshold;
                  const active = uwAlign.tier === t.tier;
                  return (
                    <div
                      key={t.tier}
                      title={`${isAr ? t.nameAr : t.nameEn} (-${t.threshold} UP)`}
                      className={`rounded-lg px-1 py-1.5 text-center border transition ${
                        active
                          ? 'bg-rose-500/20 border-rose-400/70 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.2)]'
                          : reached
                          ? 'bg-rose-950/35 border-rose-500/25 text-rose-300/80'
                          : 'bg-zinc-900/50 border-white/[0.04] text-zinc-500'
                      }`}
                    >
                      <div className="text-[9px] font-bold truncate">
                        {isAr ? t.shortAr : t.shortEn}
                      </div>
                      <div className="text-[8px] font-mono opacity-75">-{t.threshold}</div>
                    </div>
                  );
                })}
              </div>

              {/* Right 5: Honor Ladder (T1 -> T5) */}
              <div className="grid grid-cols-5 gap-1">
                {UNDERWORLD_LADDER_HONOR.map((t) => {
                  const reached = uwState.score >= t.threshold;
                  const active = uwAlign.tier === t.tier;
                  return (
                    <div
                      key={t.tier}
                      title={`${isAr ? t.nameAr : t.nameEn} (+${t.threshold} UP)`}
                      className={`rounded-lg px-1 py-1.5 text-center border transition ${
                        active
                          ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                          : reached
                          ? 'bg-emerald-950/35 border-emerald-500/25 text-emerald-300/80'
                          : 'bg-zinc-900/50 border-white/[0.04] text-zinc-500'
                      }`}
                    >
                      <div className="text-[9px] font-bold truncate">
                        {isAr ? t.shortAr : t.shortEn}
                      </div>
                      <div className="text-[8px] font-mono opacity-75">+{t.threshold}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* High-Craft Steering Action Cards (Explicit Lock Reasons, Zero Dead Blobs) */}
          {onWashRep && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={Boolean(tributeLockedReason)}
                onClick={() => onWashRep('honor')}
                className="group rounded-xl border border-emerald-500/35 bg-gradient-to-br from-emerald-950/45 to-zinc-950 hover:border-emerald-400/60 disabled:opacity-45 p-3 text-start cursor-pointer transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-emerald-300 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    {isAr ? 'توزيعات الشرف والمجاملات' : 'Underworld Tribute'}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-md">
                    +{UNDERWORLD_WASH_CONFIG.tributeShift} UP
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 mt-1.5 text-[10px] font-mono">
                  <span className="text-zinc-400">
                    {tributeLockedReason ||
                      (isAr
                        ? `التكلفة: $${tributeCost.toLocaleString()} • +${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} علاقات العائلات`
                        : `Cost: $${tributeCost.toLocaleString()} • +${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} family relations`)}
                  </span>
                  <span className="text-zinc-500">CD {UNDERWORLD_WASH_CONFIG.washCooldownDays}d</span>
                </div>
              </button>

              <button
                type="button"
                disabled={Boolean(bloodLockedReason)}
                onClick={() => onWashRep('infamous')}
                className="group rounded-xl border border-rose-500/35 bg-gradient-to-br from-rose-950/45 to-zinc-950 hover:border-rose-400/60 disabled:opacity-45 p-3 text-start cursor-pointer transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-rose-300 flex items-center gap-1.5">
                    <Skull className="w-4 h-4 shrink-0" />
                    {isAr ? 'استعراض قوة دموي' : 'Blood Statement'}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-rose-300 bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 rounded-md">
                    {UNDERWORLD_WASH_CONFIG.bloodStatementShift} UP
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 mt-1.5 text-[10px] font-mono">
                  <span className="text-zinc-400">
                    {bloodLockedReason ||
                      (isAr
                        ? `$${UNDERWORLD_WASH_CONFIG.bloodStatementCost.toLocaleString()} • +${UNDERWORLD_WASH_CONFIG.bloodStatementLoyaltyGain} ولاء • +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat`
                        : `$${UNDERWORLD_WASH_CONFIG.bloodStatementCost.toLocaleString()} • +${UNDERWORLD_WASH_CONFIG.bloodStatementLoyaltyGain} Loyalty • +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat`)}
                  </span>
                  <span className="text-zinc-500">CD {UNDERWORLD_WASH_CONFIG.washCooldownDays}d</span>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Segmented Mafia Section Switcher */}
        <div className="grid grid-cols-3 border-t border-white/[0.07] bg-zinc-900/60">
          {(
            [
              { id: 'overview', icon: Crown, ar: 'نظرة شاملة', en: 'Overview' },
              { id: 'families', icon: Users, ar: 'العائلات السبع', en: 'The 7 Families' },
              { id: 'council', icon: Gavel, ar: 'مجلس العرّاب', en: 'Godfather Council' },
            ] as const
          ).map((tabOpt) => {
            const Icon = tabOpt.icon;
            const active = view === tabOpt.id;
            return (
              <button
                key={tabOpt.id}
                type="button"
                onClick={() => setView(tabOpt.id)}
                className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2.5 font-bold text-[11px] cursor-pointer transition border-b-2 ${
                  active
                    ? 'bg-zinc-900 text-amber-300 border-amber-400'
                    : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isAr ? tabOpt.ar : tabOpt.en}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ================= INTEGRATED FEATURE: GODFATHER COUNCIL ================= */}
      {showCouncil && (
        <>
          <div className="bg-amber-950/25 border border-amber-500/35 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="font-black text-sm text-amber-300 flex items-center gap-1.5">
                  <Crown className="w-4 h-4" />
                  {isAr
                    ? 'مجلس العرّاب (انتخابات كل 30 يوم)'
                    : 'Godfather Council (30d Senate Cycle)'}
                </h3>
                <p className="text-zinc-200">
                  {isAr ? 'العرّاب الحالي:' : 'Current Godfather:'}{' '}
                  <span className="font-bold text-amber-300">
                    {isAr ? state.council.godfatherNameAr : state.council.godfatherNameEn}
                  </span>
                </p>
                <p className="text-[11px] text-zinc-400">
                  {isAr ? state.council.lastElectionSummaryAr : state.council.lastElectionSummaryEn}
                </p>
              </div>

              <div className="w-full sm:w-auto grid grid-cols-2 sm:flex gap-2 sm:gap-3 font-mono">
                <div className="bg-zinc-950 border border-white/[0.07] rounded-xl px-3 py-2 text-center">
                  <div className="text-[10px] text-zinc-400">
                    {isAr ? 'الانتخابات بعد' : 'Next Election'}
                  </div>
                  <div className="text-sm font-black text-sky-300">
                    {daysToElection} {isAr ? 'يوم' : 'd'}
                  </div>
                </div>
                <div className="bg-zinc-950 border border-white/[0.07] rounded-xl px-3 py-2 text-center">
                  <div className="text-[10px] text-zinc-400">
                    {isAr ? 'أصوات مضمونة' : 'Secured Votes'}
                  </div>
                  <div className="text-sm font-black text-emerald-400">
                    {expectedVotes} / {totalSeats}
                  </div>
                </div>
              </div>
            </div>

            {onSetAutoVoteMode && (
              <div
                data-tour="council-autovote"
                className="pt-2.5 border-t border-amber-500/20 flex flex-wrap items-center justify-between gap-2"
              >
                <span className="text-[11px] text-zinc-300 font-semibold">
                  {isAr
                    ? 'وضع التصويت التلقائي (AFK-Safe):'
                    : 'Auto-Vote Preference (AFK-Safe):'}
                </span>
                <div className="w-full sm:w-auto grid grid-cols-3 sm:flex sm:flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'manual', icon: Clock, ar: 'يدوي (10ث)', en: 'Manual (10s)' },
                      { id: 'self', icon: UserCheck, ar: 'تلقائي: لنفسي', en: 'Auto: Myself' },
                      { id: 'random', icon: Shuffle, ar: 'تلقائي: عشوائي', en: 'Auto: Random' },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        onClick={() => onSetAutoVoteMode(opt.id)}
                        className={`min-h-[36px] sm:min-h-0 flex items-center justify-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-lg border font-bold cursor-pointer transition text-[10px] sm:text-xs ${
                          autoMode === opt.id
                            ? 'bg-amber-500 text-zinc-950 border-amber-300'
                            : 'bg-zinc-950 text-zinc-300 border-zinc-700 hover:bg-zinc-800'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{isAr ? opt.ar : opt.en}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Godfather Decrees */}
          <div className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-emerald-400 flex items-center gap-1.5">
                <Gavel className="w-4 h-4" />
                {isAr ? 'مراسيم العرّاب (Godfather Decrees)' : 'Godfather Decrees'}
              </h3>
              {isGodfather ? (
                <span className="text-[11px] font-mono text-amber-300">
                  {cooldownLeft > 0
                    ? isAr
                      ? `فترة انتظار: ${cooldownLeft} يوم`
                      : `Cooldown: ${cooldownLeft}d`
                    : isAr
                    ? 'جاهز للإصدار'
                    : 'Ready to Issue'}
                </span>
              ) : (
                <span className="text-[11px] text-zinc-500">
                  {isAr ? 'فُز بانتخابات العرّاب أولاً' : 'Win the Election to unlock'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                disabled={isBlocked || !isGodfather || cooldownLeft > 0}
                onClick={() => onDecree('market_tax')}
                className="bg-zinc-900/70 hover:bg-zinc-900 disabled:opacity-35 border border-white/[0.07] rounded-xl p-3 text-start cursor-pointer transition space-y-1"
              >
                <div className="font-bold text-emerald-400">
                  {isAr ? '1. ضريبة السوق (إتاوة 5 أيام)' : '1. Market Tax (5d Tribute)'}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {isAr
                    ? 'إتاوة يومية من المنافسين (حتى $25K/يوم) • مجاني • -15 علاقات'
                    : 'Daily tribute from rivals (up to $25K/d) • Free • -15 Council relations'}
                </div>
              </button>

              <button
                disabled={isBlocked || !isGodfather || cooldownLeft > 0 || totalCash < 8000}
                onClick={() => onDecree('bribe_precinct')}
                className="bg-zinc-900/70 hover:bg-zinc-900 disabled:opacity-35 border border-white/[0.07] rounded-xl p-3 text-start cursor-pointer transition space-y-1"
              >
                <div className="font-bold text-sky-400">
                  {isAr ? '2. رشوة قطاع الشرطة ($8,000)' : '2. Bribe Precinct ($8,000)'}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {isAr
                    ? 'خفض فوري للحرارة -25% Heat عبر نفوذك كعرّاب'
                    : 'Instant -25% tactical Heat drop using Godfather pull'}
                </div>
              </button>

              <button
                disabled={isBlocked || !isGodfather || cooldownLeft > 0}
                onClick={() => onDecree('martial_law')}
                className="bg-zinc-900/70 hover:bg-zinc-900 disabled:opacity-35 border border-white/[0.07] rounded-xl p-3 text-start cursor-pointer transition space-y-1"
              >
                <div className="font-bold text-amber-400 flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  {isAr ? '3. الأحكام العرفية (+5 أيام)' : '3. Martial Law (+5d Election Delay)'}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {isAr
                    ? 'يؤجّل الانتخابات +5 أيام • +20% Heat • -25 علاقة • انتظار 7 أيام'
                    : 'Delays next election +5d • +20% Heat • -25 relations • 7d CD'}
                </div>
              </button>

              <div className="bg-zinc-900/70 border border-white/[0.07] rounded-xl p-3 space-y-2">
                <div className="font-bold text-rose-400 flex items-center gap-1">
                  <Siren className="w-3.5 h-3.5" />
                  {isAr ? '4. بلاغ FBI ضد منافس ($10,000)' : '4. FBI Tip-Off Strike ($10,000)'}
                </div>
                <div className="flex gap-1.5">
                  <select
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-zinc-200 text-[11px]"
                  >
                    {state.rivals.map((r) => (
                      <option key={r.id} value={r.id}>
                        {isAr ? r.nameAr : r.nameEn}
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={isBlocked || !isGodfather || cooldownLeft > 0 || totalCash < 10000}
                    onClick={() => onDecree('fbi_tipoff', targetId)}
                    className="bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white px-3 py-1 rounded-lg font-bold cursor-pointer"
                  >
                    {isAr ? 'اضرب' : 'Strike'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ================= THE 7 MAFIA FAMILIES ================= */}
      {showFamilies && (
        <div className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-black text-sm text-zinc-100 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-amber-400" />
              {isAr ? 'عائلات المافيا السبع والدبلوماسية' : 'The 7 Mafia Families & Diplomacy'}
            </h3>
            <span className="text-[11px] font-mono text-zinc-400">
              {familyCdLeft > 0
                ? isAr
                  ? `انتظار هدية/خاوة: ${familyCdLeft}ي`
                  : `Gift/Extort CD: ${familyCdLeft}d`
                : isAr
                ? 'هدية (+45 شرف) • خاوة (-85 رهبة) • تخريب • شراء صوت'
                : 'Gift (+45 Honor) • Extort (-85 Infamy) • Sabotage • Lobby'}
            </span>
          </div>

          <div data-tour="council-rivals" className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {state.rivals.map((r) => {
              const lobbyCost = getEffectiveLobbyCost(r.netWorth, state, myActorId);
              const sabotageCost = Math.max(
                6000,
                Math.min(25000, Math.round(r.netWorth * 0.08))
              );
              const giftCost = getFamilyGiftCost(r.netWorth);
              const extortPayout = getFamilyExtortPayout(r.netWorth);
              const affinity = getFamilyAlignmentAffinity(r.archetype);
              const city = CITY_MAP[r.cityId];
              const disrupted = (r.disruptedDaysLeft ?? 0) > 0;

              return (
                <div
                  key={r.id}
                  className={`bg-zinc-900/70 border rounded-xl p-3.5 space-y-2.5 ${
                    disrupted ? 'border-rose-500/50' : 'border-white/[0.07]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-zinc-100 flex items-center gap-1.5">
                        {state.council.godfatherId === r.id && (
                          <Crown className="w-3.5 h-3.5 text-amber-400" />
                        )}
                        {isAr ? r.nameAr : r.nameEn}
                        {disrupted && (
                          <span className="text-[10px] font-mono bg-rose-600/25 text-rose-300 px-1.5 py-0.5 rounded">
                            {isAr
                              ? `معطّل (${r.disruptedDaysLeft}d)`
                              : `Disrupted (${r.disruptedDaysLeft}d)`}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {isAr ? r.roleAr : r.roleEn}
                      </div>
                      <div className="text-[10px] text-zinc-500 mt-0.5">
                        {isAr ? affinity.labelAr : affinity.labelEn}
                      </div>
                    </div>
                    <div className="text-end font-mono">
                      <div className="text-emerald-400 font-bold">
                        ${r.netWorth.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {city ? (isAr ? city.nameAr : city.nameEn) : r.cityId}
                      </div>
                    </div>
                  </div>

                  {r.specialtyCommodities && r.specialtyCommodities.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {r.specialtyCommodities.map((cid) => (
                        <span
                          key={cid}
                          className="text-[10px] bg-zinc-950 border border-white/[0.06] text-zinc-300 px-1.5 py-0.5 rounded"
                        >
                          {isAr ? COMMODITY_MAP[cid]?.nameAr : COMMODITY_MAP[cid]?.nameEn}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="text-[11px] text-zinc-400 italic">
                    {isAr ? r.lastActionAr : r.lastActionEn}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between">
                      <span
                        className={`font-mono text-[11px] ${
                          r.bribedForElection || (!isOnline && r.relation >= 45)
                            ? 'text-emerald-400 font-bold'
                            : r.relation < 0
                            ? 'text-rose-400'
                            : 'text-zinc-400'
                        }`}
                      >
                        {r.bribedForElection
                          ? isAr
                            ? '✓ صوته مضمون لك'
                            : '✓ Vote Secured'
                          : `${isAr ? 'العلاقة:' : 'Rel:'} ${r.relation}`}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {onFamilyGift && (
                        <button
                          type="button"
                          disabled={isBlocked || familyCdLeft > 0 || totalWithChecking < giftCost}
                          onClick={() => onFamilyGift(r.id)}
                          className="min-h-[34px] flex items-center justify-center gap-1 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-30 text-emerald-300 border border-emerald-500/35 px-2 py-1 rounded-lg font-semibold cursor-pointer text-[11px]"
                        >
                          <Gift className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {isAr
                              ? `هدية ($${giftCost.toLocaleString()})`
                              : `Gift ($${giftCost.toLocaleString()})`}
                          </span>
                        </button>
                      )}

                      {onFamilyExtort && (
                        <button
                          type="button"
                          disabled={isBlocked || layingLow || familyCdLeft > 0 || enforcersCount < 2 || extortPayout <= 0}
                          onClick={() => onFamilyExtort(r.id)}
                          className="min-h-[34px] flex items-center justify-center gap-1 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-30 text-amber-300 border border-amber-500/35 px-2 py-1 rounded-lg font-semibold cursor-pointer text-[11px]"
                        >
                          <Skull className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {isAr
                              ? `خاوة (+$${extortPayout.toLocaleString()})`
                              : `Extort (+$${extortPayout.toLocaleString()})`}
                          </span>
                        </button>
                      )}

                      {onSabotage && (
                        <button
                          type="button"
                          disabled={isBlocked || layingLow || disrupted || totalWithChecking < sabotageCost}
                          onClick={() => onSabotage(r.id)}
                          className="min-h-[34px] flex items-center justify-center gap-1 bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-30 text-rose-300 border border-rose-500/35 px-2 py-1 rounded-lg font-semibold cursor-pointer text-[11px]"
                        >
                          <Flame className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {isAr
                              ? `تخريب ($${sabotageCost.toLocaleString()})`
                              : `Sabotage ($${sabotageCost.toLocaleString()})`}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBlocked || r.bribedForElection || totalCash < lobbyCost}
                        onClick={() => onLobby(r.id)}
                        className="min-h-[34px] flex items-center justify-center gap-1 bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-2 py-1 rounded-lg font-semibold cursor-pointer text-[11px]"
                      >
                        <Handshake className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {isAr
                            ? `شراء صوت ($${lobbyCost.toLocaleString()})`
                            : `Lobby ($${lobbyCost.toLocaleString()})`}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
