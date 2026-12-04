import React, { useState } from 'react';
import {
  Clock,
  Crown,
  Flame,
  Gavel,
  Gift,
  Handshake,
  ShieldAlert,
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
  onWashRep?: (direction: 'revered' | 'infamous') => void;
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
  const markerPct = Math.max(0, Math.min(100, ((uwState.score + 100) / 200) * 100));
  const washCdLeft = Math.max(0, (uwState.washCooldownUntil ?? 1) - state.day);
  const familyCdLeft = Math.max(0, (uwState.familyActionCooldownUntil ?? 1) - state.day);
  const tributeCost = getUnderworldTributeCost(state);
  const enforcersCount = normalizeGangState(state.gang).enforcers;
  const isBlocked = Boolean(
    state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending
  );

  const showFamilies = view === 'overview' || view === 'families';
  const showCouncil = view === 'overview' || view === 'council';

  return (
    <div className="space-y-4 text-xs">
      {/* Mafia Hub Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-900/90 border border-zinc-800 rounded-xl p-2.5">
        <div className="flex items-center gap-2">
          <Crown className="w-4 h-4 text-amber-400" />
          <span className="font-black text-sm text-zinc-100">
            {isAr ? 'عالم المافيا والنقابات (Mafia Hub)' : 'Underworld & Mafia Hub'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5 w-full sm:w-auto">
          {(
            [
              { id: 'overview', ar: 'نظرة شاملة', en: 'All' },
              { id: 'families', ar: 'العائلات السبع', en: '7 Families' },
              { id: 'council', ar: 'مجلس العرّاب', en: 'Council' },
            ] as const
          ).map((tabOpt) => (
            <button
              key={tabOpt.id}
              type="button"
              onClick={() => setView(tabOpt.id)}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg border font-bold text-[11px] cursor-pointer transition ${
                view === tabOpt.id
                  ? 'bg-amber-500 text-zinc-950 border-amber-300'
                  : 'bg-zinc-950 text-zinc-300 border-zinc-700 hover:bg-zinc-800'
              }`}
            >
              {isAr ? tabOpt.ar : tabOpt.en}
            </button>
          ))}
        </div>
      </div>

      {/* PILLAR 2: Bipolar Underworld Reputation Bar (-----|-----) */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] text-zinc-400 font-semibold">
              {isAr ? 'السمعة في عالم تحت الأرض (-----|-----)' : 'Underworld Reputation Alignment (-----|-----)'}
            </div>
            <div className="text-sm font-black flex items-center gap-2 mt-0.5">
              <span
                className={
                  uwState.score <= -30
                    ? 'text-rose-400'
                    : uwState.score >= 30
                    ? 'text-emerald-400'
                    : 'text-zinc-200'
                }
              >
                {isAr ? uwAlign.nameAr : uwAlign.nameEn}
              </span>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-300">
                {uwState.score > 0 ? `+${uwState.score}` : uwState.score}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
            <span className="px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-zinc-300">
              {isAr ? 'وسطاء:' : 'Broker:'}{' '}
              <b className={uwAlign.brokerTaxDelta > 0 ? 'text-rose-400' : uwAlign.brokerTaxDelta < 0 ? 'text-emerald-400' : 'text-zinc-300'}>
                {uwAlign.brokerTaxDelta > 0 ? `+${Math.round(uwAlign.brokerTaxDelta * 100)}%` : `${Math.round(uwAlign.brokerTaxDelta * 100)}%`}
              </b>
            </span>
            <span className="px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-zinc-300">
              {isAr ? 'تهديد:' : 'Threat:'}{' '}
              <b className={uwAlign.threatBonus > 0 ? 'text-rose-300' : uwAlign.threatBonus < 0 ? 'text-zinc-400' : 'text-zinc-300'}>
                {uwAlign.threatBonus > 0 ? `+${Math.round(uwAlign.threatBonus * 100)}%` : `${Math.round(uwAlign.threatBonus * 100)}%`}
              </b>
            </span>
            <span className="px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-zinc-300">
              {isAr ? 'المجلس:' : 'Council:'}{' '}
              <b className="text-amber-300">{uwAlign.councilWeightMult.toFixed(2)}×</b>
            </span>
            {uwAlign.combatHireDiscount > 0 && (
              <span className="px-2 py-1 rounded bg-rose-950/60 border border-rose-500/40 text-rose-300">
                {isAr
                  ? `تجنيد -${Math.round(uwAlign.combatHireDiscount * 100)}%`
                  : `Hire -${Math.round(uwAlign.combatHireDiscount * 100)}%`}
              </span>
            )}
          </div>
        </div>

        {/* Visual Bipolar Gauge: Red (Infamous) --- | --- Green (Revered) */}
        <div className="space-y-1">
          <div className="relative h-3 rounded-full overflow-hidden bg-gradient-to-r from-rose-600/80 via-zinc-700 to-emerald-500/80 border border-zinc-700">
            <div className="absolute inset-y-0 left-1/2 w-0.5 bg-white/80 z-10" />
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-zinc-950 shadow-lg z-20 transition-all"
              style={{ left: `${markerPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
            <span className="text-rose-400 font-bold">
              -100 {isAr ? 'سيئ الصيت (The Infamous)' : 'The Infamous'}
            </span>
            <span>0 {isAr ? 'حياد' : 'Neutral'}</span>
            <span className="text-emerald-400 font-bold">
              +100 {isAr ? 'المُهاب الموثوق (The Revered)' : 'The Revered'}
            </span>
          </div>
        </div>

        {/* Reputation Washing / Steering Actions */}
        {onWashRep && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-zinc-800">
            <button
              type="button"
              disabled={isBlocked || washCdLeft > 0 || totalWithChecking < tributeCost}
              onClick={() => onWashRep('revered')}
              className="min-h-[38px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-35 text-emerald-300 border border-emerald-500/40 font-bold cursor-pointer transition"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                {washCdLeft > 0
                  ? isAr
                    ? `غسيل سمعة (بعد ${washCdLeft}ي)`
                    : `Wash CD (${washCdLeft}d)`
                  : isAr
                  ? `توزيعات غسيل السمعة (+${UNDERWORLD_WASH_CONFIG.tributeShift} • $${tributeCost.toLocaleString()})`
                  : `Underworld Tribute (+${UNDERWORLD_WASH_CONFIG.tributeShift} • $${tributeCost.toLocaleString()})`}
              </span>
            </button>

            <button
              type="button"
              disabled={
                isBlocked ||
                washCdLeft > 0 ||
                enforcersCount < UNDERWORLD_WASH_CONFIG.bloodStatementMinEnforcers ||
                totalWithChecking < UNDERWORLD_WASH_CONFIG.bloodStatementCost
              }
              onClick={() => onWashRep('infamous')}
              className="min-h-[38px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 disabled:opacity-35 text-rose-300 border border-rose-500/40 font-bold cursor-pointer transition"
            >
              <Skull className="w-3.5 h-3.5 shrink-0" />
              <span>
                {washCdLeft > 0
                  ? isAr
                    ? `استعراض قوة (بعد ${washCdLeft}ي)`
                    : `Statement CD (${washCdLeft}d)`
                  : isAr
                  ? `استعراض قوة دموي (${UNDERWORLD_WASH_CONFIG.bloodStatementShift} • $${UNDERWORLD_WASH_CONFIG.bloodStatementCost.toLocaleString()})`
                  : `Blood Statement (${UNDERWORLD_WASH_CONFIG.bloodStatementShift} • $${UNDERWORLD_WASH_CONFIG.bloodStatementCost.toLocaleString()})`}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* INTEGRATED FEATURE: Godfather Council & Decrees */}
      {showCouncil && (
        <>
          <div className="bg-amber-950/30 border border-amber-500/40 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="font-bold text-sm text-amber-400 flex items-center gap-1.5">
                  <Crown className="w-4 h-4" />
                  {isAr
                    ? 'مجلس العرّاب (ميزة داخل المافيا • انتخابات كل 30 يوم)'
                    : 'Godfather Council (Mafia Senate • 30d Elections)'}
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
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-center">
                  <div className="text-[10px] text-zinc-400">
                    {isAr ? 'الانتخابات بعد' : 'Next Election'}
                  </div>
                  <div className="text-sm font-bold text-sky-300">
                    {daysToElection} {isAr ? 'يوم' : 'd'}
                  </div>
                </div>
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-center">
                  <div className="text-[10px] text-zinc-400">
                    {isAr ? 'أصوات مضمونة' : 'Secured Votes'}
                  </div>
                  <div className="text-sm font-bold text-emerald-400">
                    {expectedVotes} / {totalSeats}
                  </div>
                </div>
              </div>
            </div>

            {onSetAutoVoteMode && (
              <div
                data-tour="council-autovote"
                className="pt-2.5 border-t border-amber-500/25 flex flex-wrap items-center justify-between gap-2"
              >
                <span className="text-[11px] text-zinc-300 font-semibold">
                  {isAr
                    ? 'وضع التصويت التلقائي (عند الغياب / AFK):'
                    : 'Auto-Vote Preference (AFK-Safe):'}
                </span>
                <div className="w-full sm:w-auto grid grid-cols-3 sm:flex sm:flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'manual', icon: Clock, ar: 'يدوي (مهلة 10ث)', en: 'Manual (10s)' },
                      { id: 'self', icon: UserCheck, ar: 'تلقائي: لنفسي', en: 'Auto: Myself' },
                      { id: 'random', icon: Shuffle, ar: 'تلقائي: عشوائي', en: 'Auto: Random' },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        onClick={() => onSetAutoVoteMode(opt.id)}
                        className={`min-h-[38px] sm:min-h-0 flex items-center justify-center gap-1 px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-lg border font-bold cursor-pointer transition text-[10px] sm:text-xs ${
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
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-emerald-400 flex items-center gap-1.5">
                <Gavel className="w-4 h-4" />
                {isAr ? 'قرارات العرّاب (Godfather Decrees)' : 'Godfather Decrees'}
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
                disabled={!isGodfather || cooldownLeft > 0}
                onClick={() => onDecree('market_tax')}
                className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-35 border border-zinc-800 rounded-lg p-3 text-start cursor-pointer transition space-y-1"
              >
                <div className="font-bold text-emerald-400">
                  {isAr ? '1. ضريبة السوق (إتاوة 5 أيام)' : '1. Market Tax (5d Tribute)'}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {isAr
                    ? 'إتاوة يومية من المنافسين (حتى $25K/يوم) • مجاني • يغضب المجلس -15'
                    : 'Daily tribute from rivals (up to $25K/d) • Free • -15 Council relations'}
                </div>
              </button>

              <button
                disabled={!isGodfather || cooldownLeft > 0 || totalCash < 8000}
                onClick={() => onDecree('bribe_precinct')}
                className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-35 border border-zinc-800 rounded-lg p-3 text-start cursor-pointer transition space-y-1"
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
                disabled={!isGodfather || cooldownLeft > 0}
                onClick={() => onDecree('martial_law')}
                className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-35 border border-zinc-800 rounded-lg p-3 text-start cursor-pointer transition space-y-1"
              >
                <div className="font-bold text-amber-400 flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  {isAr ? '3. الأحكام العرفية (تأجيل +5 أيام)' : '3. Martial Law (+5d Election Delay)'}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {isAr
                    ? 'يؤجّل الانتخابات +5 أيام • +20% Heat • -25 علاقة • انتظار 7 أيام'
                    : 'Delays next election +5d • +20% Heat • -25 relations • 7d CD'}
                </div>
              </button>

              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2">
                <div className="font-bold text-rose-400 flex items-center gap-1">
                  <Siren className="w-3.5 h-3.5" />
                  {isAr ? '4. بلاغ FBI ضد منافس ($10,000)' : '4. FBI Tip-Off Strike ($10,000)'}
                </div>
                <div className="flex gap-1.5">
                  <select
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    className="flex-1 bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-zinc-200 text-[11px]"
                  >
                    {state.rivals.map((r) => (
                      <option key={r.id} value={r.id}>
                        {isAr ? r.nameAr : r.nameEn}
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={!isGodfather || cooldownLeft > 0 || totalCash < 10000}
                    onClick={() => onDecree('fbi_tipoff', targetId)}
                    className="bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white px-2.5 py-1 rounded font-bold cursor-pointer"
                  >
                    {isAr ? 'اضرب' : 'Strike'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* THE 7 MAFIA FAMILIES & DIPLOMACY */}
      {showFamilies && (
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-sm text-zinc-100 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-amber-400" />
              {isAr ? 'عائلات المافيا السبع والدبلوماسية' : 'The 7 Mafia Families & Diplomacy'}
            </h3>
            <span className="text-[11px] text-zinc-400">
              {familyCdLeft > 0
                ? isAr
                  ? `انتظار هدية/خاوة: ${familyCdLeft}ي`
                  : `Gift/Extort CD: ${familyCdLeft}d`
                : isAr
                ? 'قدّم هدية للموثوقية، افرض خاوة للرهبة، خرّب قوافلهم، أو اشترِ أصواتهم.'
                : 'Gift for Revered relations, Extort for cash & Infamous dread, Sabotage convoys, or Lobby votes.'}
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
                  className={`bg-zinc-950 border rounded-lg p-3 space-y-2 ${
                    disrupted ? 'border-rose-500/50' : 'border-zinc-800'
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
                          className="text-[10px] bg-zinc-900 border border-zinc-800 text-zinc-300 px-1.5 py-0.5 rounded"
                        >
                          {isAr ? COMMODITY_MAP[cid]?.nameAr : COMMODITY_MAP[cid]?.nameEn}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="text-[11px] text-zinc-400 italic">
                    {isAr ? r.lastActionAr : r.lastActionEn}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-zinc-800">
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
                          className="min-h-[34px] flex items-center justify-center gap-1 bg-emerald-600/15 hover:bg-emerald-600/30 disabled:opacity-30 text-emerald-300 border border-emerald-500/35 px-2 py-1 rounded-lg font-semibold cursor-pointer text-[11px]"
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
                          disabled={isBlocked || familyCdLeft > 0 || enforcersCount < 2}
                          onClick={() => onFamilyExtort(r.id)}
                          className="min-h-[34px] flex items-center justify-center gap-1 bg-amber-600/15 hover:bg-amber-600/30 disabled:opacity-30 text-amber-300 border border-amber-500/35 px-2 py-1 rounded-lg font-semibold cursor-pointer text-[11px]"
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
                          disabled={disrupted || totalWithChecking < sabotageCost}
                          onClick={() => onSabotage(r.id)}
                          className="min-h-[34px] flex items-center justify-center gap-1 bg-rose-600/20 hover:bg-rose-600/35 disabled:opacity-30 text-rose-300 border border-rose-500/40 px-2 py-1 rounded-lg font-semibold cursor-pointer text-[11px]"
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
                        disabled={r.bribedForElection || totalCash < lobbyCost}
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
