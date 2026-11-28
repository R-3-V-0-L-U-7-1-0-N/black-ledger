import React, { useState } from 'react';
import { Crown, Gavel, Handshake, ShieldAlert, Siren } from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { GameState, GodfatherDecree, Lang } from '../engine/types';

interface Props {
  state: GameState;
  lang: Lang;
  myActorId?: string;
  onLobby: (rivalId: string) => void;
  onDecree: (decree: GodfatherDecree, targetRivalId?: string) => void;
}

export const CouncilTab: React.FC<Props> = ({
  state,
  lang,
  myActorId = 'player',
  onLobby,
  onDecree,
}) => {
  const isAr = lang === 'ar';
  const [targetId, setTargetId] = useState(state.rivals[0]?.id || 'marco');

  const isGodfather = state.council.godfatherId === myActorId;
  const daysToElection = Math.max(0, state.council.nextElectionDay - state.day);
  const cooldownLeft = Math.max(0, state.council.decreeCooldownUntil - state.day);
  const totalCash = state.dirtyCash + state.cleanCash;

  const totalSeats = state.council.candidates?.length || 1 + state.rivals.length;
  const expectedVotes =
    1 + state.rivals.filter((r) => r.bribedForElection || r.relation >= 45).length;

  return (
    <div className="space-y-4 text-xs">
      {/* Godfather Status Banner */}
      <div className="bg-amber-950/30 border border-amber-500/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="font-bold text-sm text-amber-400 flex items-center gap-1.5">
            <Crown className="w-4 h-4" />
            {isAr ? 'مجلس العرّاب (The Godfather Council)' : 'The Godfather Council'}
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

        <div className="flex gap-3 font-mono">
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
                ? 'مغلقة — افُز بالانتخابات أولاً'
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
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="flex-1 bg-zinc-900 border border-zinc-700 rounded px-2 py-1 text-zinc-200"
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
                className="bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white px-3 py-1 rounded font-bold cursor-pointer"
              >
                {isAr ? 'تنفيذ' : 'Strike'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* The 7 Syndicates List */}
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-sm text-zinc-100">
            {isAr ? 'أعضاء المجلس السبعة (The 7 Syndicates)' : 'The 7 Syndicates'}
          </h3>
          <span className="text-[11px] text-zinc-400">
            {isAr
              ? 'البوتات تصوّت أيضًا تلقائيًا للأقوى ثروةً ونفوذًا حتى بدون رشوة.'
              : 'Bots also vote organically for wealthier/influential players.'}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {state.rivals.map((r) => {
            const lobbyCost = Math.max(3000, Math.round(r.netWorth * 0.12));
            const city = CITY_MAP[r.cityId];
            return (
              <div
                key={r.id}
                className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-zinc-100 flex items-center gap-1.5">
                      {state.council.godfatherId === r.id && (
                        <Crown className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      {isAr ? r.nameAr : r.nameEn}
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

                <div className="text-[11px] text-zinc-400 italic">
                  {isAr ? r.lastActionAr : r.lastActionEn}
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-zinc-800">
                  <span
                    className={`font-mono text-[11px] ${
                      r.bribedForElection || r.relation >= 45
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

                  <button
                    disabled={r.bribedForElection || totalCash < lobbyCost}
                    onClick={() => onLobby(r.id)}
                    className="flex items-center gap-1 bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-2.5 py-1 rounded font-semibold cursor-pointer"
                  >
                    <Handshake className="w-3.5 h-3.5" />
                    {isAr
                      ? `شراء صوت ($${lobbyCost.toLocaleString()})`
                      : `Lobby ($${lobbyCost.toLocaleString()})`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};