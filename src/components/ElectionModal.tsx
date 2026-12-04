import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Crown,
  Shuffle,
  UserCheck,
  Users,
  Vote,
  WifiOff,
} from 'lucide-react';
import { AutoVoteMode, GameState, Lang } from '../engine/types';
import { ELECTION_WINDOW_SECONDS, pickAutoVoteTarget } from '../engine/council';
import { formatMoney } from '../utils/format';

export interface ElectionStatus {
  pending: boolean;
  votedPlayerIds: string[];
  totalHumans: number;
  pendingNames: string[];
  disconnectedPendingNames: string[];
  deadlineTs?: number | null;
}

interface Props {
  state: GameState;
  lang: Lang;
  myActorId?: string;
  myVoteSubmitted?: boolean;
  electionStatus?: ElectionStatus | null;
  onVote: (candidateId: string) => void;
  onSetAutoVoteMode?: (mode: AutoVoteMode) => void;
  onForceTally?: () => void;
}

export const ElectionModal: React.FC<Props> = ({
  state,
  lang,
  myActorId = 'player',
  myVoteSubmitted = false,
  electionStatus = null,
  onVote,
  onSetAutoVoteMode,
  onForceTally,
}) => {
  const isPending = Boolean(
    state.council?.electionPending &&
      !state.gameOver &&
      !state.activeRaid &&
      !state.activeTrial
  );

  const autoMode: AutoVoteMode = state.council?.autoVoteMode || 'manual';
  const sharedCandidates = state.council?.candidates;
  const isSharedMp = Boolean(sharedCandidates && sharedCandidates.length > 0);

  const allCandidateIds = useMemo(() => {
    if (isSharedMp && sharedCandidates) {
      return sharedCandidates.map((c) => c.id);
    }
    return ['player', ...(state.rivals || []).map((r) => r.id)];
  }, [isSharedMp, sharedCandidates, state.rivals]);

  const [secondsLeft, setSecondsLeft] = useState<number>(ELECTION_WINDOW_SECONDS);
  const autoFiredRef = useRef<boolean>(false);

  // UI-12: Keep latest onVote in a ref so parent re-renders NEVER cancel Auto-Vote or lock out deadline vote
  const onVoteRef = useRef(onVote);
  useEffect(() => {
    onVoteRef.current = onVote;
  }, [onVote]);

  // Reset guard whenever a new election opens
  useEffect(() => {
    if (!isPending) {
      autoFiredRef.current = false;
      return;
    }

    const deadline =
      electionStatus?.deadlineTs ||
      state.council?.electionDeadlineTs ||
      Date.now() + ELECTION_WINDOW_SECONDS * 1000;

    // Immediate auto-vote if player pre-selected Auto: Self or Auto: Random
    if (!myVoteSubmitted && !autoFiredRef.current && autoMode !== 'manual') {
      const target = pickAutoVoteTarget(
        allCandidateIds,
        myActorId,
        autoMode,
        state.prngState ^ state.day
      );
      const t = setTimeout(() => {
        if (!autoFiredRef.current) {
          autoFiredRef.current = true;
          onVoteRef.current(target);
        }
      }, 350);
      return () => clearTimeout(t);
    }

    const updateTick = () => {
      const remMs = Math.max(0, deadline - Date.now());
      const remSec = Math.ceil(remMs / 1000);
      setSecondsLeft(remSec);

      if (remMs <= 0 && !myVoteSubmitted && !autoFiredRef.current) {
        autoFiredRef.current = true;
        const target = pickAutoVoteTarget(
          allCandidateIds,
          myActorId,
          autoMode === 'random' ? 'random' : 'self',
          state.prngState ^ state.day
        );
        onVoteRef.current(target);
      }
    };

    const initTick = setTimeout(updateTick, 0);
    const interval = setInterval(updateTick, 250);
    return () => {
      clearTimeout(initTick);
      clearInterval(interval);
    };
  }, [
    isPending,
    myVoteSubmitted,
    autoMode,
    allCandidateIds,
    myActorId,
    state.prngState,
    state.day,
    electionStatus?.deadlineTs,
    state.council?.electionDeadlineTs,
  ]);

  if (!isPending) return null;

  const isAr = lang === 'ar';
  const humanCandidates = isSharedMp
    ? sharedCandidates!.filter((c) => c.isHuman)
    : [];
  const totalSeats = isSharedMp ? sharedCandidates!.length : 1 + state.rivals.length;
  const assuredVotes =
    1 + state.rivals.filter((r) => r.bribedForElection || r.relation >= 45).length;

  const votedCount = electionStatus?.votedPlayerIds.length ?? 0;
  const totalHumans = electionStatus?.totalHumans ?? humanCandidates.length;
  const pendingNames = electionStatus?.pendingNames ?? [];
  const disconnectedNames = electionStatus?.disconnectedPendingNames ?? [];
  const pct = Math.max(0, Math.min(100, (secondsLeft / ELECTION_WINDOW_SECONDS) * 100));

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-zinc-950 border-t sm:border border-amber-500/50 rounded-t-2xl sm:rounded-2xl max-w-lg w-full p-5 sm:p-6 pb-safe-modal space-y-4 max-h-[92dvh] overflow-y-auto overscroll-contain">
        <div className="text-center space-y-1">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-amber-500/20 text-amber-400">
            <Crown className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-black text-amber-400">
            {isSharedMp
              ? isAr
                ? 'انتخابات مجلس العرّاب الشهرية (أونلاين)!'
                : 'Monthly Online Godfather Election!'
              : isAr
              ? 'انتخابات مجلس العرّاب الشهرية!'
              : 'Monthly Godfather Election!'}
          </h2>
          <p className="text-xs text-zinc-400">
            {isAr
              ? `اليوم ${state.day} — إجمالي الأصوات: ${totalSeats} • أصواتك المضمونة: ${assuredVotes}.`
              : `Day ${state.day} — ${totalSeats} total voters • Your secured votes: ${assuredVotes}.`}
          </p>
        </div>

        {/* 10-Second Countdown Bar */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="flex items-center gap-1.5 text-amber-300 font-bold">
              <Clock className="w-3.5 h-3.5" />
              {isAr ? 'الوقت المتبقي للتصويت:' : 'Voting Window:'}
            </span>
            <span
              className={`font-black text-sm ${
                secondsLeft <= 3 ? 'text-rose-400 animate-pulse' : 'text-emerald-400'
              }`}
            >
              {secondsLeft}s / {ELECTION_WINDOW_SECONDS}s
            </span>
          </div>
          <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-200 ${
                secondsLeft <= 3 ? 'bg-rose-500' : 'bg-amber-400'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Auto-Vote Preference Switcher */}
        {onSetAutoVoteMode && (
          <div className="grid grid-cols-3 gap-1.5 text-[11px]">
            {(
              [
                { id: 'manual', icon: Clock, ar: 'يدوي (10ث)', en: 'Manual (10s)' },
                { id: 'self', icon: UserCheck, ar: 'تلقائي: لنفسي', en: 'Auto: Self' },
                { id: 'random', icon: Shuffle, ar: 'تلقائي: عشوائي', en: 'Auto: Random' },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  onClick={() => onSetAutoVoteMode(opt.id)}
                  className={`min-h-[40px] sm:min-h-0 flex items-center justify-center gap-1 py-1.5 px-1.5 sm:px-2 rounded-lg border font-bold cursor-pointer transition text-[10px] sm:text-[11px] ${
                    autoMode === opt.id
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-3 h-3 shrink-0" />
                  <span>{isAr ? opt.ar : opt.en}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Live Multiplayer Vote Progress Bar */}
        {isSharedMp && electionStatus && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-sky-300 font-bold">
              {isAr
                ? `تصويت اللاعبين: ${votedCount} / ${totalHumans}`
                : `Human Votes: ${votedCount} / ${totalHumans}`}
            </span>
            {pendingNames.length > 0 && (
              <span className="text-zinc-400">
                {isAr ? 'بانتظار:' : 'Waiting on:'}{' '}
                <strong className="text-amber-300">{pendingNames.join('، ')}</strong>
              </span>
            )}
          </div>
        )}

        {myVoteSubmitted ? (
          <div className="bg-sky-950/40 border border-sky-500/40 rounded-xl p-5 text-center space-y-3">
            <Clock className="w-6 h-6 text-sky-400 mx-auto animate-pulse" />
            <div className="font-bold text-sky-300 text-sm">
              {isAr ? 'تم تسجيل صوتك بنجاح!' : 'Your vote has been recorded!'}
            </div>
            <div className="text-xs text-zinc-400">
              {isAr
                ? `بانتظار تصويت: ${pendingNames.join('، ') || 'باقي اللاعبين'} (سيُفرز تلقائيًا عند انتهاء الـ ${secondsLeft} ثانية).`
                : `Waiting for ${pendingNames.join(', ') || 'other players'} (auto-tallies in ${secondsLeft}s).`}
            </div>

            {disconnectedNames.length > 0 && onForceTally && (
              <div className="pt-2 border-t border-sky-500/30 space-y-2">
                <div className="text-[11px] text-amber-300 flex items-center justify-center gap-1.5">
                  <WifiOff className="w-3.5 h-3.5" />
                  {isAr
                    ? `غير متصل حاليًا: ${disconnectedNames.join('، ')}`
                    : `Currently offline: ${disconnectedNames.join(', ')}`}
                </div>
                <button
                  onClick={onForceTally}
                  className="bg-amber-600 hover:bg-amber-500 text-zinc-950 px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                >
                  {isAr
                    ? 'تخطي غير المتصلين وفرز الأصوات الآن'
                    : 'Skip Offline Players & Tally Now'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 text-xs">
            {/* Human Candidates */}
            {isSharedMp ? (
              <div className="space-y-2">
                <div className="text-[11px] text-sky-400 font-bold flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" />
                  {isAr
                    ? 'اللاعبون الحقيقيون في الغرفة (صوّت لنفسك أو لصاحبك):'
                    : 'Human Players in Room (Vote for yourself or a friend):'}
                </div>
                {humanCandidates.map((h) => {
                  const isMe = h.id === myActorId;
                  const hasVoted = electionStatus?.votedPlayerIds.includes(h.id);
                  return (
                    <button
                      key={h.id}
                      onClick={() => onVote(h.id)}
                      className={`w-full flex items-center justify-between rounded-xl p-3 cursor-pointer transition border ${
                        isMe
                          ? 'bg-emerald-950/40 hover:bg-emerald-900/50 border-emerald-500/50'
                          : 'bg-sky-950/35 hover:bg-sky-900/45 border-sky-500/40'
                      }`}
                    >
                      <div className="text-start">
                        <div
                          className={`font-bold text-sm flex items-center gap-1.5 ${
                            isMe ? 'text-emerald-300' : 'text-sky-300'
                          }`}
                        >
                          {h.nameEn} {isMe && (isAr ? '(أنت)' : '(You)')}
                          {hasVoted && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded font-normal">
                              <CheckCircle2 className="w-3 h-3" />
                              {isAr ? 'صوّت' : 'Voted'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 font-mono">
                          {formatMoney(h.netWorth)}
                        </div>
                      </div>
                      <span
                        className={`flex items-center gap-1 text-white px-3 py-1.5 rounded-lg font-bold ${
                          isMe ? 'bg-emerald-600' : 'bg-sky-600'
                        }`}
                      >
                        <Vote className="w-3.5 h-3.5" />
                        {isAr ? 'تصويت' : 'Vote'}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <button
                onClick={() => onVote('player')}
                className="w-full flex items-center justify-between bg-emerald-950/40 hover:bg-emerald-900/50 border border-emerald-500/50 rounded-xl p-3 cursor-pointer transition"
              >
                <div className="text-start">
                  <div className="font-bold text-emerald-300 text-sm">
                    {isAr ? 'صوّت لنفسك (أنت الزعيم)' : 'Vote for Yourself (You)'}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {isAr
                      ? `أصوات مضمونة: ${assuredVotes} من ${totalSeats} (+ تصويت عضوي من البوتات)`
                      : `Secured votes: ${assuredVotes}/${totalSeats} (+ organic bot votes)`}
                  </div>
                </div>
                <span className="flex items-center gap-1 bg-emerald-600 text-white px-3 py-1.5 rounded-lg font-bold">
                  <Vote className="w-3.5 h-3.5" />
                  {isAr ? 'تصويت' : 'Vote'}
                </span>
              </button>
            )}

            {/* Vote for any of the 7 Syndicate Bots */}
            <div className="text-[11px] text-zinc-500 pt-1">
              {isSharedMp
                ? isAr
                  ? 'أو صوّت لأحد زعماء المجلس السبعة:'
                  : 'Or vote for one of the 7 Council Rivals:'
                : isAr
                ? 'أو صوّت لأحد زعماء المجلس السبعة (يرفع علاقتك به +25):'
                : 'Or vote for one of the 7 Council Rivals (+25 relation):'}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {state.rivals.map((r) => (
                <button
                  key={r.id}
                  onClick={() => onVote(r.id)}
                  className="min-h-[48px] sm:min-h-0 flex items-center justify-between bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg p-2.5 text-start cursor-pointer transition"
                >
                  <div>
                    <div className="font-bold text-zinc-100">
                      {isAr ? r.nameAr : r.nameEn}
                    </div>
                    <div className="text-[10px] text-zinc-400 font-mono">
                      ${r.netWorth.toLocaleString()}
                    </div>
                  </div>
                  <span className="text-[11px] text-amber-400 font-bold">
                    {isAr ? 'صوّت' : 'Vote'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};