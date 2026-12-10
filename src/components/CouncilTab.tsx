import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Crown,
  Factory,
  Flame,
  Gavel,
  Gift,
  Handshake,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  Siren,
  Skull,
  Sparkles,
  Swords,
  TrendingUp,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { CITIES, CITY_MAP } from '../data/cities';
import { COMMODITIES, COMMODITY_MAP } from '../data/commodities';
import { normalizeGangState } from '../data/upgrades';
import {
  AutoVoteMode,
  CommodityCategory,
  ExpandedCouncilDecreeKind,
  ExpandedDecreePayload,
  FacilityRaidMode,
  GameState,
  GodfatherDecree,
  Lang,
} from '../engine/types';
import {
  COUNCIL_V2_CONFIG,
  getActiveCouncilDecrees,
  getCouncilLegitimacy,
} from '../engine/councilDecrees';
import { getModeConfig } from '../data/modes';
import { DON_MEMBERSHIP_REQUIREMENTS, SPONSORSHIP_CONFIG } from '../data/syndicates';
import { ASSET_BLUEPRINT_MAP } from '../data/assets';
import { getAvailableEnforcers } from '../engine/assets';
import { getActiveFirepower } from '../engine/combat';
import {
  WARFARE_CONFIG,
  WARFARE_CONSTANTS,
  canRaidFacilityLocally,
  getStrongholdStrikePreview,
  hasValidCasusBelli,
  isAtWar,
  isCommissionSanctioned,
  normalizeWarfareState,
} from '../engine/warfare';
import { getEffectiveLobbyCost } from '../engine/reputation';
import {
  checkDonRequirements,
  isCommissionGraceActive,
  normalizeSyndicateWorldState,
} from '../engine/syndicates';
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
  onExpandedDecree?: (kind: ExpandedCouncilDecreeKind, payload: ExpandedDecreePayload) => void;
  onSabotage?: (rivalId: string) => void;
  onSetAutoVoteMode?: (mode: AutoVoteMode) => void;
  onWashRep?: (direction: 'honor' | 'infamous') => void;
  onFamilyGift?: (rivalId: string) => void;
  onFamilyExtort?: (rivalId: string) => void;
  onSponsorCrew?: (crewId: string) => void;
  onSetVassalTribute?: (targetId: string, rate: number) => void;
  onVotePetition?: (vote: 'approve' | 'reject') => void;
  onRaidFacility?: (targetRivalId: string, facilityId: string, mode: FacilityRaidMode) => void;
  onDemandCapitulation?: (targetRivalId: string) => void;
  onStrongholdEliminate?: (targetRivalId: string) => void;
  onNegotiateTruce?: (rivalId: string) => void;
  onRespondUltimatum?: (choice: 'pay' | 'defy') => void;
  navIntent?: { seq: number; subView?: string; focusEntityId?: string };
}

type MafiaView = 'overview' | 'families' | 'rising' | 'council';

export const CouncilTab: React.FC<Props> = React.memo(({
  state,
  lang,
  myActorId = 'player',
  isOnline = false,
  onLobby,
  onDecree,
  onExpandedDecree,
  onSabotage,
  onSetAutoVoteMode,
  onWashRep,
  onFamilyGift,
  onFamilyExtort,
  onSponsorCrew,
  onSetVassalTribute,
  onVotePetition,
  onRaidFacility,
  onDemandCapitulation,
  onStrongholdEliminate,
  onNegotiateTruce,
  onRespondUltimatum,
  navIntent,
}) => {
  const isAr = lang === 'ar';
  const [view, setView] = useState<MafiaView>('overview');
  const [targetId, setTargetId] = useState(state.rivals[0]?.id || '');
  const effectiveTargetId = state.rivals.some((r) => r.id === targetId) ? targetId : (state.rivals[0]?.id || '');
  const [decreeCityId, setDecreeCityId] = useState(state.cityId || 'miami');
  const [decreeCommId, setDecreeCommId] = useState('cocaine');
  const [decreeCategory, setDecreeCategory] = useState<CommodityCategory>('stimulants');
  const [confirmWarKey, setConfirmWarKey] = useState<string | null>(null);
  const [highlightedEntityId, setHighlightedEntityId] = useState<string | null>(null);

  useEffect(() => {
    if (!navIntent) return;
    const validViews: MafiaView[] = ['overview', 'families', 'rising', 'council'];
    const targetSub = navIntent.subView as MafiaView | undefined;
    const timers: number[] = [];
    if (targetSub && validViews.includes(targetSub)) {
      timers.push(window.setTimeout(() => setView(targetSub), 0));
    }
    if (navIntent.focusEntityId) {
      const entityId = navIntent.focusEntityId;
      timers.push(
        window.setTimeout(() => {
          setHighlightedEntityId(entityId);
          if (typeof document !== 'undefined') {
            const el = document.querySelector(`[data-entity-id="${entityId}"]`);
            if (el && typeof el.scrollIntoView === 'function') {
              el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }
        }, 60)
      );
      timers.push(window.setTimeout(() => setHighlightedEntityId(null), 3800));
    }
    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [navIntent]);

  useEffect(() => {
    if (!confirmWarKey) return;
    const t = setTimeout(() => setConfirmWarKey(null), 4000);
    return () => clearTimeout(t);
  }, [confirmWarKey]);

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
  const freeEnforcersCount = getAvailableEnforcers(state);
  const activePlayerFp = getActiveFirepower(state);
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

  const synWorld = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const risingCrewList = Object.values(synWorld.risingCrews);
  const pendingPetition = synWorld.pendingPetition;
  const modeCfg = getModeConfig(state.gameMode);
  const warfare = normalizeWarfareState(state.warfare);
  const raidCdLeft = Math.max(0, warfare.raidCooldownUntil - state.day);
  const sanctioned = isCommissionSanctioned(warfare, state.day);
  const councilLegit = getCouncilLegitimacy(state.council);
  const activeDecrees = getActiveCouncilDecrees(state.council, state.day);
  const atDecreeCap = activeDecrees.length >= COUNCIL_V2_CONFIG.maxActiveDecrees;
  const activeVassalCount = [
    ...Object.values(synWorld.dons),
    ...Object.values(synWorld.risingCrews),
  ].filter((a) => a.sponsorId === myActorId).length;
  const atVassalCap = activeVassalCount >= SPONSORSHIP_CONFIG.maxActiveVassals;

  const showFamilies = view === 'overview' || view === 'families';
  const showRising = view === 'overview' || view === 'rising';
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
            {/* Axis Labels — U4-01 RTL Fix: dir="ltr" locks Infamy (-1,500) on left & Honor (+1,500) on right to match track below */}
            <div dir="ltr" className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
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
        <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-white/[0.07] bg-zinc-900/60">
          {(
            [
              { id: 'overview', icon: Crown, ar: 'نظرة شاملة', en: 'Overview', badge: 0 },
              { id: 'families', icon: Users, ar: `الدونات (${state.rivals.length})`, en: `Dons (${state.rivals.length})`, badge: 0 },
              {
                id: 'rising',
                icon: TrendingUp,
                ar: `العصابات الصاعدة (${risingCrewList.length})`,
                en: `Rising Crews (${risingCrewList.length})`,
                badge: pendingPetition ? 1 : 0,
              },
              { id: 'council', icon: Gavel, ar: 'مجلس العرّاب', en: 'Council', badge: 0 },
            ] as const
          ).map((tabOpt) => {
            const Icon = tabOpt.icon;
            const active = view === tabOpt.id;
            return (
              <button
                key={tabOpt.id}
                type="button"
                data-tour={`council-subtab-${tabOpt.id}`}
                onClick={() => setView(tabOpt.id)}
                className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2.5 font-bold text-[11px] cursor-pointer transition border-b-2 ${
                  active
                    ? 'bg-zinc-900 text-amber-300 border-amber-400'
                    : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isAr ? tabOpt.ar : tabOpt.en}</span>
                {tabOpt.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-zinc-950 font-mono text-[9px] font-black animate-pulse">
                    !
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ================= INTEGRATED FEATURE: GODFATHER COUNCIL ================= */}
      {showCouncil && (
        <>
          <div data-alert-focus="council-header" className="bg-amber-950/25 border border-amber-500/35 rounded-2xl p-4 space-y-3">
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
                <div className="col-span-2 sm:col-span-1 bg-zinc-950 border border-white/[0.07] rounded-xl px-3 py-2 text-center">
                  <div className="text-[10px] text-zinc-400">
                    {isAr ? 'شرعية العرّاب' : 'Legitimacy'}
                  </div>
                  <div
                    className={`text-sm font-black ${
                      councilLegit <= 25
                        ? 'text-rose-400 animate-pulse'
                        : councilLegit <= 50
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {councilLegit}%
                  </div>
                </div>
              </div>
            </div>

            {activeDecrees.length > 0 && (
              <div className="pt-2.5 border-t border-amber-500/20 space-y-1.5">
                <div className="text-[10px] font-mono font-bold text-amber-300 uppercase">
                  {isAr
                    ? `المراسيم النشطة (${activeDecrees.length}/${COUNCIL_V2_CONFIG.maxActiveDecrees})`
                    : `Active Commission Decrees (${activeDecrees.length}/${COUNCIL_V2_CONFIG.maxActiveDecrees})`}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeDecrees.map((ad) => (
                    <span
                      key={ad.id}
                      className="text-[10px] font-mono bg-amber-500/15 border border-amber-500/40 text-amber-100 px-2 py-1 rounded-lg"
                    >
                      ⚖ {isAr ? ad.titleAr : ad.titleEn} ({Math.max(1, ad.expiresDay - state.day)}d)
                    </span>
                  ))}
                </div>
              </div>
            )}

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
                disabled={isBlocked || !isGodfather || cooldownLeft > 0 || totalWithChecking < 8000}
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

              <div className="bg-zinc-900/70 border border-white/[0.07] rounded-xl p-3 space-y-2 min-w-0 overflow-hidden">
                <div className="font-bold text-rose-400 flex items-center gap-1">
                  <Siren className="w-3.5 h-3.5" />
                  {isAr ? '4. بلاغ FBI ضد منافس ($10,000)' : '4. FBI Tip-Off Strike ($10,000)'}
                </div>
                <div className="flex flex-col sm:flex-row gap-1.5 min-w-0">
                  <select
                    value={effectiveTargetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    className="w-full sm:flex-1 min-w-0 min-h-[40px] sm:min-h-[32px] bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 text-zinc-100 text-base sm:text-xs"
                  >
                    {state.rivals.map((r) => (
                      <option key={r.id} value={r.id}>
                        {isAr ? r.nameAr : r.nameEn}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isBlocked || !isGodfather || cooldownLeft > 0 || totalWithChecking < 10000 || !effectiveTargetId}
                    onClick={() => onDecree('fbi_tipoff', effectiveTargetId)}
                    className="w-full sm:w-auto shrink-0 min-h-[40px] sm:min-h-[32px] bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white px-3 py-1 rounded-lg font-bold cursor-pointer"
                  >
                    {isAr ? 'اضرب' : 'Strike'}
                  </button>
                </div>
              </div>
            </div>

            {/* Phase 5: Godfather Council 2.0 Strategic Market & War Decrees */}
            {onExpandedDecree && (
              <div data-tour="council-v2-decrees" className="pt-3 border-t border-white/[0.08] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-black text-xs text-amber-300 flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5" />
                    {isAr
                      ? 'مراسيم السوق والسياسة العليا (Council 2.0)'
                      : 'Strategic Market & Law Decrees (Council 2.0)'}
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {isAr
                      ? `حد أقصى مرسومان نشطان (${activeDecrees.length}/${COUNCIL_V2_CONFIG.maxActiveDecrees})`
                      : `Max ${COUNCIL_V2_CONFIG.maxActiveDecrees} concurrent (${activeDecrees.length}/${COUNCIL_V2_CONFIG.maxActiveDecrees})`}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {/* 5. Market Embargo */}
                  <div className="bg-zinc-900/70 border border-white/[0.07] rounded-xl p-3 space-y-2 min-w-0 overflow-hidden">
                    <div className="font-bold text-amber-300 text-xs">
                      {isAr ? '5. حظر سوق (Embargo • $12,000)' : '5. Market Embargo ($12,000)'}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {isAr ? '-55% معروض منافس • +22% سعر • +20 عطش (6 أيام • -12 شرعية)' : '-55% stock • +22% price • +20 Thirst (6d • -12 Legitimacy)'}
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 min-w-0">
                        <select
                          value={decreeCityId}
                          onChange={(e) => setDecreeCityId(e.target.value)}
                          className="w-full min-w-0 min-h-[40px] sm:min-h-[32px] bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-zinc-100 text-base sm:text-xs"
                        >
                          {CITIES.map((c) => (
                            <option key={c.id} value={c.id}>
                              {isAr ? c.nameAr : c.nameEn}
                            </option>
                          ))}
                        </select>
                        <select
                          value={decreeCommId}
                          onChange={(e) => setDecreeCommId(e.target.value)}
                          className="w-full min-w-0 min-h-[40px] sm:min-h-[32px] bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-zinc-100 text-base sm:text-xs"
                        >
                          {COMMODITIES.map((c) => (
                            <option key={c.id} value={c.id}>
                              {isAr ? c.nameAr : c.nameEn}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        disabled={isBlocked || !isGodfather || cooldownLeft > 0 || atDecreeCap || totalWithChecking < 12000}
                        onClick={() =>
                          onExpandedDecree('market_embargo', {
                            cityId: decreeCityId,
                            commodityId: decreeCommId,
                          })
                        }
                        className="w-full min-h-[40px] sm:min-h-[32px] bg-amber-600 hover:bg-amber-500 disabled:opacity-35 text-white px-3 py-1 rounded-lg font-bold text-xs cursor-pointer"
                      >
                        {isAr ? 'حظر' : 'Enact'}
                      </button>
                    </div>
                  </div>

                  {/* 6. Cartel Price Floor */}
                  <div className="bg-zinc-900/70 border border-white/[0.07] rounded-xl p-3 space-y-2 min-w-0 overflow-hidden">
                    <div className="font-bold text-emerald-300 text-xs">
                      {isAr ? '6. تثبيت سعر الفئة ($10,000)' : '6. Cartel Price Floor ($10,000)'}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {isAr ? '+15% سعر في الفاخرة والمواني لمدة 6 أيام (+6 شرعية)' : '+15% price in Luxury/Hubs for 6d (+6 Legitimacy)'}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-1.5 min-w-0">
                      <select
                        value={decreeCategory}
                        onChange={(e) => setDecreeCategory(e.target.value as CommodityCategory)}
                        className="w-full sm:flex-1 min-w-0 min-h-[40px] sm:min-h-[32px] bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-zinc-100 text-base sm:text-xs"
                      >
                        <option value="cannabis">{isAr ? 'القنب' : 'Cannabis'}</option>
                        <option value="pharma">{isAr ? 'الأدوية' : 'Pharma'}</option>
                        <option value="hallucinogens">{isAr ? 'المهلوسات' : 'Hallucinogens'}</option>
                        <option value="stimulants">{isAr ? 'المنشطات' : 'Stimulants'}</option>
                        <option value="depressants">{isAr ? 'المهدئات والأفيونيات' : 'Depressants'}</option>
                      </select>
                      <button
                        type="button"
                        disabled={isBlocked || !isGodfather || cooldownLeft > 0 || atDecreeCap || totalWithChecking < 10000}
                        onClick={() => onExpandedDecree('price_floor', { category: decreeCategory })}
                        className="w-full sm:w-auto shrink-0 min-h-[40px] sm:min-h-[32px] bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white px-3 py-1 rounded-lg font-bold text-xs cursor-pointer"
                      >
                        {isAr ? 'تثبيت' : 'Enact'}
                      </button>
                    </div>
                  </div>

                  {/* 7. Precursor Quota Redirect */}
                  <button
                    type="button"
                    disabled={isBlocked || !isGodfather || cooldownLeft > 0 || atDecreeCap || totalWithChecking < 9000}
                    onClick={() => onExpandedDecree('precursor_quota', {})}
                    className="bg-zinc-900/70 hover:bg-zinc-900 disabled:opacity-35 border border-white/[0.07] rounded-xl p-3 text-start cursor-pointer transition space-y-1"
                  >
                    <div className="font-bold text-purple-300 text-xs">
                      {isAr ? '7. توجيه حصص السلائف ($9,000)' : '7. Precursor Quota Redirect ($9,000)'}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {isAr
                        ? '-25% سعر براميل السلائف و-15% خامات معامل الكيمياء (7 أيام • -10 شرعية)'
                        : '-25% precursor drum cost & -15% chem lab inputs (7d • -10 Legitimacy)'}
                    </div>
                  </button>

                  {/* 8. Syndicate Customs Corridor */}
                  <div className="bg-zinc-900/70 border border-white/[0.07] rounded-xl p-3 space-y-2 min-w-0 overflow-hidden">
                    <div className="font-bold text-sky-300 text-xs">
                      {isAr ? '8. فتح ممر جمركي ($14,000)' : '8. Customs Corridor ($14,000)'}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {isAr ? '-30% خطر جمارك و-20% رشوة لمدة 5 أيام (+8 شرعية)' : '-30% customs risk & -20% bribe for 5d (+8 Legitimacy)'}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-1.5 min-w-0">
                      <select
                        value={decreeCityId}
                        onChange={(e) => setDecreeCityId(e.target.value)}
                        className="w-full sm:flex-1 min-w-0 min-h-[40px] sm:min-h-[32px] bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-zinc-100 text-base sm:text-xs"
                      >
                        {CITIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {isAr ? c.nameAr : c.nameEn}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={isBlocked || !isGodfather || cooldownLeft > 0 || atDecreeCap || totalWithChecking < 14000}
                        onClick={() => onExpandedDecree('customs_corridor', { cityId: decreeCityId })}
                        className="w-full sm:w-auto shrink-0 min-h-[40px] sm:min-h-[32px] bg-sky-600 hover:bg-sky-500 disabled:opacity-35 text-white px-3 py-1 rounded-lg font-bold text-xs cursor-pointer"
                      >
                        {isAr ? 'فتح' : 'Open'}
                      </button>
                    </div>
                  </div>

                  {/* 9 & 10: War Decrees (Active in Cartel War / Domination Mode) */}
                  {modeCfg.councilWarDecrees && (
                    <>
                      <button
                        type="button"
                        disabled={isBlocked || !isGodfather || cooldownLeft > 0 || atDecreeCap || totalWithChecking < 8000}
                        onClick={() => onExpandedDecree('pax_mafiosa', {})}
                        className="bg-emerald-950/35 hover:bg-emerald-950/55 disabled:opacity-35 border border-emerald-500/35 rounded-xl p-3 text-start cursor-pointer transition space-y-1"
                      >
                        <div className="font-bold text-emerald-300 text-xs">
                          {isAr ? '9. هدنة المجلس العليا — Pax Mafiosa ($8,000)' : '9. Pax Mafiosa Ceasefire ($8,000)'}
                        </div>
                        <div className="text-[10px] text-zinc-300">
                          {isAr
                            ? 'توقف كل الحروب 10 أيام • +12 شرعية • +55 شرف • كسرها يخصم -300 رهبة!'
                            : 'Halts all Blood Feuds 10d • +12 Legitimacy • +55 Honor • Breaking costs -300 Infamy!'}
                        </div>
                      </button>

                      <div className="bg-rose-950/30 border border-rose-500/35 rounded-xl p-3 space-y-2 min-w-0 overflow-hidden">
                        <div className="font-bold text-rose-300 text-xs">
                          {isAr ? '10. عقوبة مجلس ورفع حماية ($12,000)' : '10. Commission Sanction ($12,000)'}
                        </div>
                        <div className="text-[10px] text-zinc-300">
                          {isAr ? 'تمسح عروضه وتمنحك Casus Belli شريف 10 أيام (-18 شرعية)' : 'Wipes listings & grants 10d Casus Belli (-18 Legitimacy)'}
                        </div>
                        <div className="flex flex-col sm:flex-row gap-1.5 min-w-0">
                          <select
                            value={effectiveTargetId}
                            onChange={(e) => setTargetId(e.target.value)}
                            className="w-full sm:flex-1 min-w-0 min-h-[40px] sm:min-h-[32px] bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-zinc-100 text-base sm:text-xs"
                          >
                            {state.rivals.map((r) => (
                              <option key={r.id} value={r.id}>
                                {isAr ? r.nameAr : r.nameEn}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={isBlocked || !isGodfather || cooldownLeft > 0 || atDecreeCap || totalWithChecking < 12000 || !effectiveTargetId}
                            onClick={() => onExpandedDecree('council_sanction', { targetRivalId: effectiveTargetId })}
                            className="w-full sm:w-auto shrink-0 min-h-[40px] sm:min-h-[32px] bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white px-3 py-1 rounded-lg font-bold text-xs cursor-pointer"
                          >
                            {isAr ? 'معاقبة' : 'Sanction'}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* ================= CARTEL WARFARE: PENDING ULTIMATUM & SANCTION BANNER ================= */}
      {showFamilies && modeCfg.allowKineticWarfare && (warfare.pendingUltimatum || sanctioned) && (
        <div className="space-y-2.5">
          {warfare.pendingUltimatum && (
            <div data-alert-focus="council-ultimatum" className="rounded-2xl border border-rose-500/60 bg-rose-950/35 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-black text-rose-200 text-xs flex items-center gap-1.5">
                    <Swords className="w-4 h-4 text-rose-400" />
                    {isAr
                      ? `إنذار حرب من ${warfare.pendingUltimatum.fromNameAr} (المهلة: اليوم ${warfare.pendingUltimatum.deadlineDay})`
                      : `WAR ULTIMATUM from ${warfare.pendingUltimatum.fromNameEn} (Deadline: Day ${warfare.pendingUltimatum.deadlineDay})`}
                  </div>
                  <p className="text-[11px] text-rose-100/80 mt-0.5">
                    {isAr ? warfare.pendingUltimatum.reasonAr : warfare.pendingUltimatum.reasonEn}
                  </p>
                </div>
                {onRespondUltimatum && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBlocked || totalWithChecking < warfare.pendingUltimatum.demandCash}
                      onClick={() => onRespondUltimatum('pay')}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-35 text-white font-bold text-xs cursor-pointer"
                    >
                      {isAr
                        ? `دفع ($${warfare.pendingUltimatum.demandCash.toLocaleString()})`
                        : `Pay ($${warfare.pendingUltimatum.demandCash.toLocaleString()})`}
                    </button>
                    <button
                      type="button"
                      disabled={isBlocked}
                      onClick={() => onRespondUltimatum('defy')}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white font-bold text-xs cursor-pointer"
                    >
                      {isAr ? 'تحدّي (حرب + Casus Belli)' : 'Defy (War + Casus Belli)'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
          {sanctioned && (
            <div className="rounded-xl border border-rose-500/45 bg-rose-950/25 px-3.5 py-2 text-[11px] text-rose-200 font-semibold">
              {isAr
                ? `عقوبة مجلس نشطة حتى اليوم ${warfare.sanctionedUntilDay} بسبب خرق حصانة الوافد الجديد!`
                : `Active Commission Sanction until Day ${warfare.sanctionedUntilDay} for violating Blood Law Grace!`}
            </div>
          )}
        </div>
      )}

      {/* ================= THE 7 MAFIA FAMILIES ================= */}
      {showFamilies && (
        <div data-alert-focus="council-families" className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-black text-sm text-zinc-100 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-amber-400" />
              {isAr
                ? `دونات المجلس والدبلوماسية (${state.rivals.length})`
                : `Commission Dons & Diplomacy (${state.rivals.length})`}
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

          {(() => {
            const latestWarOutcome = state.pagerLog.find(
              (m) => m.day === state.day && m.id.startsWith('war-')
            );
            if (!latestWarOutcome) return null;
            return (
              <div
                data-warfare-outcome-banner="true"
                className={`rounded-xl border px-3.5 py-2.5 flex items-center gap-2.5 text-xs ${
                  latestWarOutcome.type === 'danger'
                    ? 'bg-rose-950/55 border-rose-500/50 text-rose-100'
                    : latestWarOutcome.type === 'warn'
                    ? 'bg-amber-950/45 border-amber-500/45 text-amber-100'
                    : 'bg-emerald-950/45 border-emerald-500/45 text-emerald-100'
                }`}
              >
                {latestWarOutcome.type === 'danger' ? (
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                ) : (
                  <Swords className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                <span className="leading-snug font-semibold">
                  {isAr ? latestWarOutcome.textAr : latestWarOutcome.textEn}
                </span>
              </div>
            );
          })()}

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
              const donActor = synWorld.dons[r.id];
              const inGrace = isCommissionGraceActive(donActor, state.day);
              const graceLeft = inGrace && donActor?.commissionGraceUntilDay
                ? Math.max(1, donActor.commissionGraceUntilDay - state.day)
                : 0;
              const isMyVassal = donActor?.sponsorId === myActorId;

              return (
                <div
                  key={r.id}
                  data-entity-id={r.id}
                  className={`bg-zinc-900/70 border rounded-xl p-3.5 space-y-2.5 transition-all ${
                    highlightedEntityId === r.id
                      ? 'border-amber-400 ring-2 ring-amber-400/70 shadow-[0_0_24px_rgba(245,158,11,0.35)]'
                      : disrupted
                      ? 'border-rose-500/50'
                      : 'border-white/[0.07]'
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
                        {inGrace && (
                          <span className="text-[10px] font-mono bg-sky-500/20 border border-sky-500/40 text-sky-200 px-1.5 py-0.5 rounded inline-flex items-center gap-0.5">
                            <Shield className="w-2.5 h-2.5" />
                            {isAr ? `حصانة ${graceLeft}ي` : `Grace ${graceLeft}d`}
                          </span>
                        )}
                        {isMyVassal && (
                          <span className="text-[10px] font-mono bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 px-1.5 py-0.5 rounded">
                            {isAr ? 'تابع لك' : 'VASSAL'}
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

                  {donActor && (
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-zinc-300 bg-zinc-950/80 border border-white/[0.05] rounded-lg px-2 py-1">
                      <span className="inline-flex items-center gap-1 text-rose-300">
                        <Swords className="w-3 h-3" /> {donActor.firepower} FP
                      </span>
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <Factory className="w-3 h-3" /> {donActor.assets.length}{' '}
                        {isAr ? 'منشأة' : 'Site(s)'}
                      </span>
                      {isMyVassal && (
                        <span className="text-emerald-300">
                          {isAr
                            ? `ولاء ${donActor.sponsorLoyalty ?? 70}% • طموح ${donActor.ambition ?? 20}%`
                            : `Loy ${donActor.sponsorLoyalty ?? 70}% • Amb ${donActor.ambition ?? 20}%`}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Vassal Don Tax Cut Controls — explicit loyalty/ambition impact labels (MAFIA-01) */}
                  {isMyVassal && donActor && onSetVassalTribute && (
                    <div className="space-y-1.5 bg-emerald-950/25 border border-emerald-500/25 rounded-lg p-2">
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="text-emerald-200 font-semibold">
                          {isAr ? 'الضريبة المسحوبة من التابع:' : 'Tax Cut You Collect:'}
                        </span>
                        <span className="text-[9px] text-zinc-400">
                          {isAr ? 'الأقل يرفع الولاء' : 'Lower = higher loyalty'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {SPONSORSHIP_CONFIG.tributeRates.map((rate) => {
                          const active = Math.abs((donActor.tributeRate ?? 0.12) - rate) < 0.01;
                          const tag =
                            rate <= 0.06
                              ? isAr ? '+3 ولاء' : '+3 Loy'
                              : rate >= 0.2
                              ? isAr ? '-3 ولاء' : '-3 Loy'
                              : isAr ? '+1 ولاء' : '+1 Loy';
                          return (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => onSetVassalTribute(donActor.id, rate)}
                              className={`min-h-[34px] px-1.5 py-1 rounded text-[10px] font-mono font-bold border cursor-pointer flex flex-col items-center leading-tight ${
                                active
                                  ? rate >= 0.2
                                    ? 'bg-rose-600 text-white border-rose-400'
                                    : 'bg-emerald-600 text-white border-emerald-400'
                                  : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                              }`}
                            >
                              <span>{Math.round(rate * 100)}%</span>
                              <span className="text-[9px] opacity-85">{tag}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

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
                          onClick={() => {
                            const k = `extort_${r.id}`;
                            if (confirmWarKey === k) {
                              setConfirmWarKey(null);
                              onFamilyExtort(r.id);
                            } else {
                              setConfirmWarKey(k);
                            }
                          }}
                          className={`min-h-[40px] sm:min-h-[34px] flex items-center justify-center gap-1 disabled:opacity-30 border px-2 py-1 rounded-lg font-semibold cursor-pointer text-[11px] transition active:scale-[0.98] ${
                            confirmWarKey === `extort_${r.id}`
                              ? 'bg-amber-500 text-zinc-950 border-amber-200 font-black'
                              : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/35'
                          }`}
                        >
                          <Skull className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {confirmWarKey === `extort_${r.id}`
                              ? isAr
                                ? 'تأكيد الخاوة؟'
                                : 'Confirm Extort?'
                              : isAr
                              ? `خاوة (+$${extortPayout.toLocaleString()})`
                              : `Extort (+$${extortPayout.toLocaleString()})`}
                          </span>
                        </button>
                      )}

                      {onSabotage && (
                        <button
                          type="button"
                          disabled={isBlocked || layingLow || disrupted || totalWithChecking < sabotageCost}
                          onClick={() => {
                            const k = `sabotage_${r.id}`;
                            if (confirmWarKey === k) {
                              setConfirmWarKey(null);
                              onSabotage(r.id);
                            } else {
                              setConfirmWarKey(k);
                            }
                          }}
                          className={`min-h-[40px] sm:min-h-[34px] flex items-center justify-center gap-1 disabled:opacity-30 border px-2 py-1 rounded-lg font-semibold cursor-pointer text-[11px] transition active:scale-[0.98] ${
                            confirmWarKey === `sabotage_${r.id}`
                              ? 'bg-rose-600 text-white border-rose-300 font-black'
                              : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/35'
                          }`}
                        >
                          <Flame className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {confirmWarKey === `sabotage_${r.id}`
                              ? isAr
                                ? 'تأكيد التخريب؟'
                                : 'Confirm Sabotage?'
                              : isAr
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

                    {/* Phase 4: Cartel Warfare Operations (Active in Domination / Cartel War Mode) */}
                    {modeCfg.allowKineticWarfare && donActor && (
                      <div className="pt-2 border-t border-rose-500/20 space-y-2">
                        {(() => {
                          const warActive = isAtWar(warfare, myActorId, r.id, state.day);
                          const hasCb = hasValidCasusBelli(warfare, myActorId, r.id, state.day);
                          const activeSites = donActor.assets.filter((a) => a.sealedDaysLeft <= 0);
                          const truceCost = Math.max(
                            WARFARE_CONFIG.truceBaseCost,
                            Math.min(75_000, Math.round(donActor.netWorth * 0.12))
                          );
                          return (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono">
                                <span className="font-bold text-rose-300 flex items-center gap-1">
                                  <Swords className="w-3 h-3" />
                                  {isAr ? 'عمليات حرب الكارتيلات' : 'Cartel Warfare Ops'}
                                </span>
                                <div className="flex items-center gap-1 flex-wrap">
                                  {raidCdLeft > 0 && (
                                    <span
                                      data-warfare-cooldown="true"
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-950/75 border border-amber-500/45 text-amber-200 font-bold"
                                    >
                                      <Clock className="w-2.5 h-2.5" />
                                      {isAr ? `تبريد: ${raidCdLeft}ي` : `Cooldown: ${raidCdLeft}d`}
                                    </span>
                                  )}
                                  {warActive && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-600/35 text-rose-200 font-bold">
                                      {isAr ? 'حرب نشطة' : 'AT WAR'}
                                    </span>
                                  )}
                                  {hasCb && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-600/25 border border-emerald-500/40 text-emerald-200 font-bold">
                                      {isAr ? 'ثأر شريف (+Honor)' : 'Casus Belli (+Honor)'}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {activeSites.length > 0 && onRaidFacility && (
                                <div className="space-y-1.5">
                                  {activeSites.slice(0, 2).map((site) => {
                                    const bp = ASSET_BLUEPRINT_MAP[site.typeId];
                                    const siteCity = CITY_MAP[site.cityId];
                                    const localReach = canRaidFacilityLocally(state, site.cityId);
                                    const minRaidEnf = WARFARE_CONSTANTS.raidMinFreeEnforcers;
                                    const canRaid =
                                      !isBlocked &&
                                      !layingLow &&
                                      raidCdLeft === 0 &&
                                      localReach &&
                                      freeEnforcersCount >= minRaidEnf;
                                    const raidLockNote =
                                      raidCdLeft > 0
                                        ? isAr
                                          ? `تبريد الغارات: متبقٍ ${raidCdLeft} يوم قبل الهجوم التالي.`
                                          : `Raid Cooldown: ${raidCdLeft}d remaining before next strike.`
                                        : layingLow
                                        ? isAr
                                          ? 'مقفل أثناء الاختفاء (Go Dark).'
                                          : 'Locked while Laying Low (Go Dark).'
                                        : !localReach
                                        ? isAr
                                          ? `مقفل: يتطلب التواجد في ${siteCity?.nameAr} أو فتح مخزن سري هناك.`
                                          : `Locked: Travel to ${siteCity?.nameEn} or open a local Stash House.`
                                        : freeEnforcersCount < minRaidEnf
                                        ? isAr
                                          ? `مقفل: تحتاج ${minRaidEnf}+ مقاتلين أحرار (المتاح: ${freeEnforcersCount}).`
                                          : `Locked: Need ${minRaidEnf}+ free fighters (${freeEnforcersCount} free).`
                                        : '';
                                    return (
                                      <div
                                        key={site.id}
                                        className="bg-zinc-950/90 border border-white/[0.06] rounded-lg p-2 space-y-1.5"
                                      >
                                        <div className="flex items-center justify-between text-[10px] font-mono text-zinc-300">
                                          <span className="truncate font-bold">
                                            {isAr ? bp?.nameAr : bp?.nameEn} ({isAr ? siteCity?.nameAr : siteCity?.nameEn})
                                          </span>
                                          <span className="text-amber-300 shrink-0">
                                            {site.storedQty}u • {site.garrison}G
                                          </span>
                                        </div>
                                        <div className="grid grid-cols-2 gap-1.5">
                                          <button
                                            type="button"
                                            disabled={!canRaid}
                                            title={raidLockNote}
                                            onClick={() => {
                                              if (!canRaid) return;
                                              const k = `smash_${site.id}`;
                                              if (confirmWarKey === k) {
                                                setConfirmWarKey(null);
                                                onRaidFacility(r.id, site.id, 'smash_grab');
                                              } else {
                                                setConfirmWarKey(k);
                                              }
                                            }}
                                            className={`min-h-[40px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg disabled:opacity-35 disabled:cursor-not-allowed border font-bold text-[11px] cursor-pointer transition active:scale-[0.98] ${
                                              confirmWarKey === `smash_${site.id}`
                                                ? 'bg-amber-500 text-zinc-950 border-amber-300'
                                                : 'bg-amber-600/20 hover:bg-amber-600/35 text-amber-200 border-amber-500/40'
                                            }`}
                                          >
                                            {raidCdLeft > 0
                                              ? isAr
                                                ? `نهب سريع (تبريد ${raidCdLeft}ي)`
                                                : `Smash (CD ${raidCdLeft}d)`
                                              : confirmWarKey === `smash_${site.id}`
                                              ? isAr
                                                ? 'تأكيد النهب؟'
                                                : 'Confirm Raid?'
                                              : isAr
                                              ? 'نهب سريع (Smash)'
                                              : 'Smash & Grab'}
                                          </button>
                                          <button
                                            type="button"
                                            disabled={!canRaid}
                                            title={raidLockNote}
                                            onClick={() => {
                                              if (!canRaid) return;
                                              const k = `burn_${site.id}`;
                                              if (confirmWarKey === k) {
                                                setConfirmWarKey(null);
                                                onRaidFacility(r.id, site.id, 'loot_burn');
                                              } else {
                                                setConfirmWarKey(k);
                                              }
                                            }}
                                            className={`min-h-[40px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg disabled:opacity-35 disabled:cursor-not-allowed border font-bold text-[11px] cursor-pointer transition active:scale-[0.98] ${
                                              confirmWarKey === `burn_${site.id}`
                                                ? 'bg-rose-600 text-white border-rose-300'
                                                : 'bg-rose-600/25 hover:bg-rose-600/40 text-rose-200 border-rose-500/45'
                                            }`}
                                          >
                                            {raidCdLeft > 0
                                              ? isAr
                                                ? `نهب وحرق (تبريد ${raidCdLeft}ي)`
                                                : `Burn (CD ${raidCdLeft}d)`
                                              : confirmWarKey === `burn_${site.id}`
                                              ? isAr
                                                ? 'تأكيد الحرق؟'
                                                : 'Confirm Burn?'
                                              : isAr
                                              ? 'نهب وحرق (Burn)'
                                              : 'Loot & Burn'}
                                          </button>
                                        </div>
                                        {raidLockNote && (
                                          <div className="text-[10px] text-amber-300/90 leading-snug">
                                            {raidLockNote}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {(() => {
                                const minStrongholdEnf = WARFARE_CONSTANTS.strongholdMinFreeEnforcers;
                                const strongholdPreview =
                                  activeSites.length === 0 ? getStrongholdStrikePreview(state, r.id) : null;
                                const strongholdLocalReach = canRaidFacilityLocally(state, donActor.homeCityId);
                                const strongholdCityName = isAr
                                  ? CITY_MAP[donActor.homeCityId]?.nameAr || donActor.homeCityId
                                  : CITY_MAP[donActor.homeCityId]?.nameEn || donActor.homeCityId;
                                const capRequiredFp = Math.max(
                                  WARFARE_CONSTANTS.capMinPlayerFp,
                                  Math.round(Math.max(0, donActor.firepower) * WARFARE_CONSTANTS.capDonFpMult)
                                );
                                const canCapitulate =
                                  !isBlocked &&
                                  !layingLow &&
                                  modeCfg.allowSyndicateElimination &&
                                  raidCdLeft === 0 &&
                                  activePlayerFp >= capRequiredFp;
                                const canStrongholdHit =
                                  !isBlocked &&
                                  !layingLow &&
                                  modeCfg.allowSyndicateElimination &&
                                  raidCdLeft === 0 &&
                                  strongholdLocalReach &&
                                  freeEnforcersCount >= minStrongholdEnf;

                                const capLockReason =
                                  raidCdLeft > 0
                                    ? isAr
                                      ? `تبريد العمليات: متبقٍ ${raidCdLeft} يوم`
                                      : `Cooldown: ${raidCdLeft}d remaining`
                                    : layingLow
                                    ? isAr
                                      ? 'مقفل أثناء الاختفاء (Go Dark)'
                                      : 'Locked while Laying Low (Go Dark)'
                                    : !modeCfg.allowSyndicateElimination
                                    ? isAr
                                      ? 'متاح فقط في وضع حرب الكارتيلات'
                                      : 'Available only in Cartel War mode'
                                    : activePlayerFp < capRequiredFp
                                    ? isAr
                                      ? `الاستسلام يتطلب ${capRequiredFp} قوة نارية (لديك ${activePlayerFp})`
                                      : `Capitulation needs ${capRequiredFp} FP (you have ${activePlayerFp})`
                                    : '';

                                const strongholdLockReason =
                                  raidCdLeft > 0
                                    ? isAr
                                      ? `تبريد الضربات: متبقٍ ${raidCdLeft} يوم قبل الضربة القاضية`
                                      : `Cooldown: ${raidCdLeft}d remaining before Final Stronghold Hit`
                                    : layingLow
                                    ? isAr
                                      ? 'مقفل أثناء الاختفاء (Go Dark)'
                                      : 'Locked while Laying Low (Go Dark)'
                                    : !modeCfg.allowSyndicateElimination
                                    ? isAr
                                      ? 'متاح فقط في وضع حرب الكارتيلات'
                                      : 'Available only in Cartel War mode'
                                    : !strongholdLocalReach
                                    ? isAr
                                      ? `يتطلب التواجد في ${strongholdCityName} أو فتح مخزن سري هناك`
                                      : `Travel to ${strongholdCityName} or own a local Stash House`
                                    : freeEnforcersCount < minStrongholdEnf
                                    ? isAr
                                      ? `يتطلب ${minStrongholdEnf}+ مقاتلين أحرار (المتاح حاليًا: ${freeEnforcersCount})`
                                      : `Requires ${minStrongholdEnf}+ free fighters (${freeEnforcersCount} free)`
                                    : '';

                                return (
                                  <div className="space-y-1.5">
                                    {activeSites.length === 0 && strongholdPreview && onStrongholdEliminate && (
                                      <div
                                        data-stronghold-preview={r.id}
                                        className="rounded-lg bg-zinc-950/90 border border-rose-500/25 px-2.5 py-2 space-y-1"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono">
                                          <span className="text-zinc-400">
                                            {isAr ? 'فرصة الضربة القاضية للمقر' : 'Stronghold Hit Win Odds'}
                                          </span>
                                          <span
                                            className={`font-black ${
                                              strongholdPreview.winOddsPct >= 70
                                                ? 'text-emerald-400'
                                                : strongholdPreview.winOddsPct >= 45
                                                ? 'text-amber-300'
                                                : 'text-rose-400'
                                            }`}
                                          >
                                            {strongholdPreview.winOddsPct}% ({strongholdPreview.playerFp} FP vs{' '}
                                            {strongholdPreview.guardFp} {isAr ? 'حراسة' : 'Guard FP'})
                                          </span>
                                        </div>
                                        <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                                          <div
                                            className={`h-full rounded-full ${
                                              strongholdPreview.winOddsPct >= 70
                                                ? 'bg-emerald-500'
                                                : strongholdPreview.winOddsPct >= 45
                                                ? 'bg-amber-400'
                                                : 'bg-rose-500'
                                            }`}
                                            style={{ width: `${strongholdPreview.winOddsPct}%` }}
                                          />
                                        </div>
                                        {strongholdPreview.winOddsPct < 50 && (
                                          <div className="text-[10px] text-rose-300/90">
                                            {isAr
                                              ? 'تحذير: فرصتك منخفضة — جنّد مقاتلين وسلّحهم من الترسانة قبل الهجوم لتجنّب الفشل وخسارة المقاتلين.'
                                              : 'Warning: Low win odds — recruit fighters & equip Armory weapons before striking to avoid heavy losses.'}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                    <div className="flex flex-wrap gap-1.5">
                                      {warActive && onNegotiateTruce && (
                                        <button
                                          type="button"
                                          disabled={isBlocked || totalWithChecking < truceCost}
                                          onClick={() => onNegotiateTruce(r.id)}
                                          className="flex-1 min-h-[40px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 disabled:cursor-not-allowed text-zinc-200 border border-zinc-600 font-bold text-[11px] cursor-pointer transition"
                                        >
                                          {isAr ? `هدنة ($${truceCost.toLocaleString()})` : `Truce ($${truceCost.toLocaleString()})`}
                                        </button>
                                      )}
                                      {activeSites.length === 0 && onDemandCapitulation && (
                                        <button
                                          type="button"
                                          data-warfare-capitulation={r.id}
                                          disabled={!canCapitulate}
                                          title={capLockReason}
                                          onClick={() => {
                                            if (!canCapitulate) return;
                                            const k = `cap_${r.id}`;
                                            if (confirmWarKey === k) {
                                              setConfirmWarKey(null);
                                              onDemandCapitulation(r.id);
                                            } else {
                                              setConfirmWarKey(k);
                                            }
                                          }}
                                          className={`flex-1 min-h-[40px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg disabled:opacity-35 disabled:cursor-not-allowed text-white font-bold text-[11px] cursor-pointer transition active:scale-[0.98] ${
                                            confirmWarKey === `cap_${r.id}`
                                              ? 'bg-emerald-500 ring-2 ring-emerald-300'
                                              : 'bg-emerald-600 hover:bg-emerald-500'
                                          }`}
                                        >
                                          {raidCdLeft > 0
                                            ? isAr
                                              ? `طلب استسلام (تبريد ${raidCdLeft}ي)`
                                              : `Demand Capitulation (Cooldown: ${raidCdLeft}d)`
                                            : confirmWarKey === `cap_${r.id}`
                                            ? isAr
                                              ? 'تأكيد فرض الاستسلام؟'
                                              : 'Confirm Capitulation?'
                                            : isAr
                                            ? 'طلب استسلام وتصفية'
                                            : 'Demand Capitulation'}
                                        </button>
                                      )}
                                      {activeSites.length === 0 && onStrongholdEliminate && (
                                        <button
                                          type="button"
                                          data-warfare-stronghold={r.id}
                                          disabled={!canStrongholdHit}
                                          title={strongholdLockReason}
                                          onClick={() => {
                                            if (!canStrongholdHit) return;
                                            const k = `strong_${r.id}`;
                                            if (confirmWarKey === k) {
                                              setConfirmWarKey(null);
                                              onStrongholdEliminate(r.id);
                                            } else {
                                              setConfirmWarKey(k);
                                            }
                                          }}
                                          className={`flex-1 min-h-[40px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg disabled:opacity-35 disabled:cursor-not-allowed text-white font-bold text-[11px] cursor-pointer transition active:scale-[0.98] ${
                                            confirmWarKey === `strong_${r.id}`
                                              ? 'bg-rose-500 ring-2 ring-rose-300'
                                              : 'bg-rose-700 hover:bg-rose-600'
                                          }`}
                                        >
                                          {raidCdLeft > 0
                                            ? isAr
                                              ? `الضربة القاضية (تبريد ${raidCdLeft}ي)`
                                              : `Final Stronghold Hit (Cooldown: ${raidCdLeft}d)`
                                            : confirmWarKey === `strong_${r.id}`
                                            ? isAr
                                              ? 'تأكيد تصفية المقر؟'
                                              : 'Confirm Final Hit?'
                                            : isAr
                                            ? 'الضربة القاضية للمقر'
                                            : 'Final Stronghold Hit'}
                                        </button>
                                      )}
                                    </div>
                                    {activeSites.length === 0 && (strongholdLockReason || capLockReason) && (
                                      <div className="text-[10px] text-amber-300/90 leading-snug space-y-0.5">
                                        {raidCdLeft > 0 ? (
                                          <div className="inline-flex items-center gap-1 font-mono">
                                            <Clock className="w-3 h-3 shrink-0" />
                                            <span>
                                              {isAr
                                                ? `فترة تبريد نشطة: متبقٍ ${raidCdLeft} يوم قبل تنفيذ الضربة القاضية أو فرض الاستسلام.`
                                                : `Cooldown active: ${raidCdLeft}d remaining before Final Stronghold Hit or Capitulation.`}
                                            </span>
                                          </div>
                                        ) : (
                                          <>
                                            {strongholdLockReason && onStrongholdEliminate && (
                                              <div>• {strongholdLockReason}</div>
                                            )}
                                            {capLockReason &&
                                              onDemandCapitulation &&
                                              capLockReason !== strongholdLockReason && (
                                                <div>• {capLockReason}</div>
                                              )}
                                          </>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {synWorld.fallenSyndicates.length > 0 && (
            <div className="pt-3 border-t border-white/[0.06] space-y-1.5">
              <div className="text-[11px] font-bold text-zinc-400">
                {isAr
                  ? `سجل العائلات الساقطة (${synWorld.fallenSyndicates.length})`
                  : `Fallen Syndicates Archive (${synWorld.fallenSyndicates.length})`}
              </div>
              <div className="flex flex-wrap gap-2">
                {synWorld.fallenSyndicates.map((f) => (
                  <span
                    key={f.id}
                    className="text-[10px] font-mono bg-zinc-900/90 border border-zinc-800 text-zinc-400 px-2 py-1 rounded-lg"
                  >
                    ☠ {isAr ? f.nameAr : f.nameEn} (D{f.eliminatedDay})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= RISING STREET CREWS & COMMISSION PETITIONS ================= */}
      {showRising && (
        <div className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-black text-sm text-zinc-100 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              {isAr
                ? 'العصابات الصاعدة وتصويت الانضمام للمجلس'
                : 'Rising Street Crews & Commission Admissions'}
            </h3>
            <span className="text-[11px] font-mono text-zinc-400">
              {isAr
                ? `شروط الـ Don: $${DON_MEMBERSHIP_REQUIREMENTS.minNetWorth.toLocaleString()} • ${DON_MEMBERSHIP_REQUIREMENTS.minFirepower} FP • ${DON_MEMBERSHIP_REQUIREMENTS.minAssets}+ منشأة • ${DON_MEMBERSHIP_REQUIREMENTS.minSurvivalDays}+ يوم`
                : `Don Reqs: $${DON_MEMBERSHIP_REQUIREMENTS.minNetWorth.toLocaleString()} • ${DON_MEMBERSHIP_REQUIREMENTS.minFirepower} FP • ${DON_MEMBERSHIP_REQUIREMENTS.minAssets}+ Site • ${DON_MEMBERSHIP_REQUIREMENTS.minSurvivalDays}+d`}
            </span>
          </div>

          {pendingPetition && (
            <div
              data-alert-focus="council-petition"
              className="rounded-xl border border-amber-500/50 bg-amber-950/30 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-black text-amber-200 text-xs flex items-center gap-1.5">
                    <Gavel className="w-4 h-4 text-amber-400" />
                    {isAr
                      ? `طلب انضمام للمجلس: ${pendingPetition.crewNameAr}`
                      : `Commission Membership Petition: ${pendingPetition.crewNameEn}`}
                  </div>
                  <p className="text-[11px] text-amber-100/80 mt-0.5">
                    {isAr
                      ? `استوفت العصابة كل شروط الـ Don. يتطلب القبول أغلبية صارمة (${pendingPetition.requiredVotes} من ${pendingPetition.totalVoters} أصوات).`
                      : `Crew satisfied all Don requirements. Admission requires a strict majority (${pendingPetition.requiredVotes}/${pendingPetition.totalVoters} votes).`}
                  </p>
                </div>
                {onVotePetition && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBlocked}
                      onClick={() => onVotePetition('approve')}
                      className="min-h-[36px] flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white font-bold text-xs cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isAr ? 'موافقة (قبول)' : 'Approve Seat'}
                    </button>
                    <button
                      type="button"
                      disabled={isBlocked}
                      onClick={() => onVotePetition('reject')}
                      className="min-h-[36px] flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white font-bold text-xs cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      {isAr ? 'رفض (15ي)' : 'Reject (15d)'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {risingCrewList.length === 0 ? (
            <div className="text-xs text-zinc-500 italic py-4 text-center">
              {isAr
                ? 'لا توجد عصابات صاعدة نشطة حاليًا.'
                : 'No active Rising Street Crews at the moment.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {risingCrewList.map((crew) => {
                const req = checkDonRequirements(crew, state.day);
                const city = CITY_MAP[crew.homeCityId];
                const isSponsoredByMe = crew.sponsorId === myActorId;
                const canSponsor =
                  !isBlocked &&
                  !layingLow &&
                  !crew.sponsorId &&
                  !atVassalCap &&
                  totalWithChecking >= SPONSORSHIP_CONFIG.sponsorCost;
                const rebelDanger =
                  isSponsoredByMe &&
                  (crew.ambition ?? 0) >= SPONSORSHIP_CONFIG.betrayalWarningAmbition &&
                  (crew.sponsorLoyalty ?? 100) <= SPONSORSHIP_CONFIG.betrayalWarningLoyalty;

                return (
                  <div
                    key={crew.id}
                    data-entity-id={crew.id}
                    className={`bg-zinc-900/70 border rounded-xl p-3.5 space-y-2.5 transition-all ${
                      highlightedEntityId === crew.id
                        ? 'border-amber-400 ring-2 ring-amber-400/70 shadow-[0_0_24px_rgba(245,158,11,0.35)]'
                        : rebelDanger
                        ? 'border-rose-500/60'
                        : isSponsoredByMe
                        ? 'border-emerald-500/40'
                        : 'border-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-zinc-100 flex flex-wrap items-center gap-1.5">
                          <span>{isAr ? crew.nameAr : crew.nameEn}</span>
                          {isSponsoredByMe && (
                            <span className="text-[10px] font-mono bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 px-1.5 py-0.5 rounded">
                              {isAr ? 'تحت رعايتك' : 'SPONSORED'}
                            </span>
                          )}
                          {rebelDanger && (
                            <span className="text-[10px] font-mono bg-rose-600/30 border border-rose-500/50 text-rose-200 px-1.5 py-0.5 rounded animate-pulse">
                              {isAr ? 'خطر انقلاب!' : 'REBELLION RISK!'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {isAr ? crew.roleAr : crew.roleEn}
                        </div>
                      </div>
                      <div className="text-end font-mono">
                        <div className="text-emerald-400 font-bold">
                          ${crew.netWorth.toLocaleString()}
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          {city ? (isAr ? city.nameAr : city.nameEn) : crew.homeCityId}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                      <div
                        className={`px-2 py-1 rounded border ${
                          req.meetsNetWorth
                            ? 'bg-emerald-950/40 border-emerald-500/35 text-emerald-300'
                            : 'bg-zinc-950 border-white/[0.06] text-zinc-400'
                        }`}
                      >
                        {req.meetsNetWorth ? '✓' : '○'} NW: ${(crew.netWorth / 1000).toFixed(0)}K / 250K
                      </div>
                      <div
                        className={`px-2 py-1 rounded border ${
                          req.meetsFirepower
                            ? 'bg-emerald-950/40 border-emerald-500/35 text-emerald-300'
                            : 'bg-zinc-950 border-white/[0.06] text-zinc-400'
                        }`}
                      >
                        {req.meetsFirepower ? '✓' : '○'} FP: {crew.firepower} / {DON_MEMBERSHIP_REQUIREMENTS.minFirepower}
                      </div>
                      <div
                        className={`px-2 py-1 rounded border ${
                          req.meetsAssets
                            ? 'bg-emerald-950/40 border-emerald-500/35 text-emerald-300'
                            : 'bg-zinc-950 border-white/[0.06] text-zinc-400'
                        }`}
                      >
                        {req.meetsAssets ? '✓' : '○'} {isAr ? 'منشآت:' : 'Sites:'} {req.activeAssetsCount} / 1
                      </div>
                      <div
                        className={`px-2 py-1 rounded border ${
                          req.meetsDays
                            ? 'bg-emerald-950/40 border-emerald-500/35 text-emerald-300'
                            : 'bg-zinc-950 border-white/[0.06] text-zinc-400'
                        }`}
                      >
                        {req.meetsDays ? '✓' : '○'} {isAr ? 'صمود:' : 'Age:'} {req.daysActive} / {DON_MEMBERSHIP_REQUIREMENTS.minSurvivalDays}d
                      </div>
                    </div>

                    <div className="text-[11px] text-zinc-400 italic">
                      {isAr ? crew.lastActionAr : crew.lastActionEn}
                    </div>

                    {isSponsoredByMe ? (
                      <div className="pt-2 border-t border-white/[0.06] space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-mono">
                          <span className="text-emerald-300">
                            {isAr ? `الولاء: ${crew.sponsorLoyalty ?? 75}%` : `Loyalty: ${crew.sponsorLoyalty ?? 75}%`}
                          </span>
                          <span className={(crew.ambition ?? 0) >= 65 ? 'text-rose-400 font-bold' : 'text-amber-300'}>
                            {isAr ? `الطموح: ${crew.ambition ?? 20}%` : `Ambition: ${crew.ambition ?? 20}%`}
                          </span>
                        </div>
                        {onSetVassalTribute && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-zinc-300 font-semibold">
                                {isAr ? 'الضريبة المسحوبة من التابع:' : 'Tax Cut You Collect:'}
                              </span>
                              <span className="text-[9px] text-zinc-400">
                                {isAr ? 'الأقل يرفع الولاء' : 'Lower = higher loyalty'}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1">
                              {SPONSORSHIP_CONFIG.tributeRates.map((rate) => {
                                const active = Math.abs((crew.tributeRate ?? 0.12) - rate) < 0.01;
                                const tag =
                                  rate <= 0.06
                                    ? isAr ? '+3 ولاء' : '+3 Loy'
                                    : rate >= 0.2
                                    ? isAr ? '-3 ولاء' : '-3 Loy'
                                    : isAr ? '+1 ولاء' : '+1 Loy';
                                return (
                                  <button
                                    key={rate}
                                    type="button"
                                    onClick={() => onSetVassalTribute(crew.id, rate)}
                                    className={`min-h-[34px] px-1.5 py-1 rounded text-[10px] font-mono font-bold border cursor-pointer flex flex-col items-center leading-tight ${
                                      active
                                        ? rate >= 0.2
                                          ? 'bg-rose-600 text-white border-rose-400'
                                          : 'bg-emerald-600 text-white border-emerald-400'
                                        : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                                    }`}
                                  >
                                    <span>{Math.round(rate * 100)}%</span>
                                    <span className="text-[9px] opacity-85">{tag}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      onSponsorCrew && !crew.sponsorId && (
                        <div className="pt-2 border-t border-white/[0.06]">
                          <button
                            type="button"
                            disabled={!canSponsor}
                            onClick={() => onSponsorCrew(crew.id)}
                            className="w-full min-h-[34px] flex items-center justify-center gap-1.5 bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-35 text-emerald-200 border border-emerald-500/40 px-3 py-1.5 rounded-lg font-bold text-[11px] cursor-pointer"
                          >
                            <Handshake className="w-3.5 h-3.5" />
                            {atVassalCap
                              ? isAr
                                ? `الحد الأقصى للتابعين (${SPONSORSHIP_CONFIG.maxActiveVassals}/${SPONSORSHIP_CONFIG.maxActiveVassals})`
                                : `Max Vassals (${SPONSORSHIP_CONFIG.maxActiveVassals}/${SPONSORSHIP_CONFIG.maxActiveVassals})`
                              : isAr
                              ? `رعاية وتبنّي ($${SPONSORSHIP_CONFIG.sponsorCost.toLocaleString()})`
                              : `Sponsor Crew ($${SPONSORSHIP_CONFIG.sponsorCost.toLocaleString()})`}
                          </button>
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
