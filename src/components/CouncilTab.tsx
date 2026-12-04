import React, { useState } from 'react';
import {
  Clock,
  Crown,
  Flame,
  Gavel,
  Handshake,
  ShieldAlert,
  Shuffle,
  Siren,
  UserCheck,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { AutoVoteMode, GameState, GodfatherDecree, Lang } from '../engine/types';
import { getEffectiveLobbyCost } from '../engine/reputation';

interface Props {
  state: GameState;
  lang: Lang;
  myActorId?: string;
  isOnline?: boolean;
  onLobby: (rivalId: string) => void;
  onDecree: (decree: GodfatherDecree, targetRivalId?: string) => void;
  onSabotage?: (rivalId: string) => void;
  onSetAutoVoteMode?: (mode: AutoVoteMode) => void;
}

export const CouncilTab: React.FC<Props> = ({
  state,
  lang,
  myActorId = 'player',
  isOnline = false,
  onLobby,
  onDecree,
  onSabotage,
  onSetAutoVoteMode,
}) => {
  const isAr = lang === 'ar';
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

  return (
    <div className="space-y-4 text-xs">
      {/* Godfather Status Banner */}
      <div className="bg-amber-950/30 border border-amber-500/40 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="font-bold text-sm text-amber-400 flex items-center gap-1.5">
              <Crown className="w-4 h-4" />
              {isAr
                ? 'مجلس العرّاب (انتخابات شهرية كل 30 يوم • مهلة 10 ثوانٍ)'
                : 'The Godfather Council (Monthly 30d Cycle • 10s Window)'}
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

        {/* Auto-Vote Preference Bar (AFK-Safe) */}
        {onSetAutoVoteMode && (
          <div data-tour="council-autovote" className="pt-2.5 border-t border-amber-500/25 flex flex-wrap items-center justify-between gap-2">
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

      {/* Godfather Decrees Panel */}
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-emerald-400 flex items-center gap-1.5">
            <Gavel className="w-4 h-4" />
            {isAr ? 'قرارات العرّاب (Godfather Decrees)' : 'Godfather Decrees'}
          </h3>
          <span className="font-mono text-[11px] text-zinc-400">
            {!isGodfather
              ? isAr
                ? 'مغلقة — فُز بالانتخابات أولاً'
                : 'Locked — Win elections first'
              : cooldownLeft > 0
              ? isAr
                ? `متاح بعد ${cooldownLeft} يوم`
                : `Cooldown: ${cooldownLeft}d`
              : isAr
              ? 'جاهز لإصدار قرار'
              : 'Ready to issue decree'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            disabled={!isGodfather || cooldownLeft > 0}
            onClick={() => onDecree('market_tax')}
            className="text-start bg-zinc-950 hover:bg-zinc-800 disabled:opacity-35 border border-zinc-800 rounded-lg p-3 space-y-1 cursor-pointer"
          >
            <div className="font-bold text-amber-300">
              {isAr ? 'فرض إتاوة السوق (5 أيام)' : 'Impose Market Tax (5d)'}
            </div>
            <div className="text-[11px] text-zinc-400">
              {isAr
                ? 'تحصل على دخل يومي من ثروات المنافسين، لكن يقلل علاقتهم بك (-15).'
                : 'Collect daily tribute from rivals, but lowers all relations (-15).'}
            </div>
          </button>

          <button
            disabled={!isGodfather || cooldownLeft > 0 || totalCash < 8000}
            onClick={() => onDecree('bribe_precinct')}
            className="text-start bg-zinc-950 hover:bg-zinc-800 disabled:opacity-35 border border-zinc-800 rounded-lg p-3 space-y-1 cursor-pointer"
          >
            <div className="font-bold text-sky-300">
              {isAr ? 'رشوة قسم الشرطة ($8,000)' : 'Bribe Precinct ($8,000)'}
            </div>
            <div className="text-[11px] text-zinc-400">
              {isAr ? 'يخفض الـ Heat فورًا بنسبة -25%.' : 'Instantly reduces your Heat by -25%.'}
            </div>
          </button>

          <button
            disabled={!isGodfather || cooldownLeft > 0}
            onClick={() => onDecree('martial_law')}
            className="text-start bg-zinc-950 hover:bg-zinc-800 disabled:opacity-35 border border-zinc-800 rounded-lg p-3 space-y-1 cursor-pointer"
          >
            <div className="font-bold text-rose-400 flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5" />
              {isAr ? 'تمديد الولاية (+5 أيام)' : 'Martial Law (+5d Term)'}
            </div>
            <div className="text-[11px] text-zinc-400">
              {isAr
                ? 'يؤجّل الانتخابات 5 أيام مقابل +20% Heat وغضب المجلس (-25).'
                : 'Delays elections by 5 days for +20% Heat and -25 relation.'}
            </div>
          </button>

          <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2">
            <div className="font-bold text-rose-400 flex items-center gap-1">
              <Siren className="w-3.5 h-3.5" />
              {isAr ? 'توجيه مداهمة FBI ($10,000)' : 'Order FBI Raid ($10,000)'}
            </div>
            <div className="flex gap-2">
              <select
                aria-label={isAr ? 'اختر المنافس المستهدف بمداهمة FBI' : 'Select rival for FBI raid'}
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="flex-1 min-h-[42px] md:min-h-0 bg-zinc-900 border border-zinc-700 rounded-lg md:rounded px-2.5 py-1.5 md:py-1 text-sm md:text-xs text-zinc-200"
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
                className="min-h-[42px] md:min-h-0 bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white px-3.5 py-1.5 md:py-1 rounded-lg md:rounded font-bold cursor-pointer shrink-0"
              >
                {isAr ? 'تنفيذ' : 'Strike'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* The 7 Market Makers & Syndicates */}
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-sm text-zinc-100">
            {isAr
              ? 'صنّاع السوق السبعة (The 7 Syndicates)'
              : 'The 7 Market Makers & Syndicates'}
          </h3>
          <span className="text-[11px] text-zinc-400">
            {isAr
              ? 'تخريب قوافل منافس يعطّل إمداده ويشعل العطش في مدينته فورًا!'
              : 'Sabotaging a rival halts their supply convoys and sparks a local drought!'}
          </span>
        </div>

        <div data-tour="council-rivals" className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {state.rivals.map((r) => {
            const lobbyCost = getEffectiveLobbyCost(r.netWorth, state, myActorId);
            const sabotageCost = Math.max(
              6000,
              Math.min(25000, Math.round(r.netWorth * 0.08))
            );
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

                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 pt-2 border-t border-zinc-800">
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

                  <div className="w-full sm:w-auto grid grid-cols-2 sm:flex items-center gap-1.5">
                    {onSabotage && (
                      <button
                        disabled={disrupted || totalWithChecking < sabotageCost}
                        onClick={() => onSabotage(r.id)}
                        title={
                          isAr
                            ? 'تخريب قوافل الإمداد 4 أيام لإشعال العطش'
                            : 'Sabotage supply convoys (4d) to spark a drought'
                        }
                        className="min-h-[40px] sm:min-h-0 flex items-center justify-center gap-1 bg-rose-600/20 hover:bg-rose-600/35 disabled:opacity-30 text-rose-300 border border-rose-500/40 px-2 py-1.5 sm:py-1 rounded-lg sm:rounded font-semibold cursor-pointer"
                      >
                        <Flame className="w-3 h-3" />
                        {isAr
                          ? `تخريب ($${sabotageCost.toLocaleString()})`
                          : `Sabotage ($${sabotageCost.toLocaleString()})`}
                      </button>
                    )}

                    <button
                      disabled={r.bribedForElection || totalCash < lobbyCost}
                      onClick={() => onLobby(r.id)}
                      className="min-h-[40px] sm:min-h-0 flex items-center justify-center gap-1 bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-2.5 py-1.5 sm:py-1 rounded-lg sm:rounded font-semibold cursor-pointer"
                    >
                      <Handshake className="w-3.5 h-3.5" />
                      {isAr
                        ? `شراء صوت ($${lobbyCost.toLocaleString()})`
                        : `Lobby ($${lobbyCost.toLocaleString()})`}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};