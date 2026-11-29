import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FastForward,
  LogOut,
  MessageSquare,
  Radio,
  Send,
  ShieldAlert,
  SkipForward,
  Trophy,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { DifficultyLevel, GameState, Lang } from '../engine/types';

export interface LeaderboardEntry {
  socketId: string;
  name: string;
  ready: boolean;
  gameOver?: boolean;
  cityId: string;
  netWorth: number;
  pendingCity: string | null;
}

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  time: string;
}

export interface MpPanelProps {
  code: string;
  difficulty: DifficultyLevel;
  mySocketId: string;
  myReady: boolean;
  myPendingCity: string | null;
  leaderboard: LeaderboardEntry[];
  chatMessages: ChatMessage[];
  onToggleReady: () => void;
  onSendChat: (text: string) => void;
  onLeaveRoom: () => void;
}

interface Props {
  state: GameState;
  lang: Lang;
  autoEndDay: boolean;
  autoEndDaysTarget: number;
  autoDaysRemaining: number | null;
  onToggleAutoEndDay: () => void;
  onChangeAutoEndDaysTarget: (days: number) => void;
  onAdvanceDay: () => void;
  onAdvanceWeek: () => void;
  mp: MpPanelProps | null;
}

export const PagerPanel: React.FC<Props> = ({
  state,
  lang,
  autoEndDay,
  autoEndDaysTarget,
  autoDaysRemaining,
  onToggleAutoEndDay,
  onChangeAutoEndDaysTarget,
  onAdvanceDay,
  onAdvanceWeek,
  mp,
}) => {
  const isAr = lang === 'ar';
  const [chatText, setChatText] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mp?.chatMessages.length]);

  const blocked =
    state.gameOver ||
    Boolean(state.activeRaid) ||
    Boolean(state.activeTrial) ||
    Boolean(state.council?.electionPending);

  const sortedBoard = mp
    ? [...mp.leaderboard].sort((a, b) => b.netWorth - a.netWorth)
    : [];

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mp || !chatText.trim()) return;
    mp.onSendChat(chatText.trim());
    setChatText('');
  };

  return (
    <aside className="space-y-4 text-xs">
      {/* Turn / Online Room Controls */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3.5 space-y-3">
        {mp ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] text-zinc-400">
                  {isAr ? 'غرفة أونلاين' : 'Online Room'}
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-black text-sm text-sky-400">
                    {mp.code}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] bg-zinc-950 border border-zinc-700 text-amber-300 px-1.5 py-0.5 rounded font-bold">
                    <ShieldAlert className="w-3 h-3" />
                    {isAr
                      ? DIFFICULTY_CONFIGS[mp.difficulty]?.nameAr
                      : DIFFICULTY_CONFIGS[mp.difficulty]?.nameEn}
                  </span>
                </div>
              </div>
              <button
                onClick={mp.onLeaveRoom}
                className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                {isAr ? 'مغادرة' : 'Leave'}
              </button>
            </div>

            <button
              disabled={blocked}
              onClick={mp.onToggleReady}
              className={`w-full py-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-35 transition ${
                mp.myReady
                  ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {mp.myReady
                ? isAr
                  ? 'جاهز (في انتظار البقية...)'
                  : 'Ready (Waiting...)'
                : isAr
                ? 'إنهاء اليوم (جاهز)'
                : 'End Day (Ready)'}
            </button>

            {mp.myPendingCity && (
              <div className="text-[11px] text-sky-300 font-semibold text-center">
                {isAr
                  ? `سفر مجدول إلى: ${CITY_MAP[mp.myPendingCity]?.nameAr}`
                  : `Travel queued: ${CITY_MAP[mp.myPendingCity]?.nameEn}`}
              </div>
            )}
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              disabled={blocked}
              onClick={onAdvanceDay}
              className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white py-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
              {isAr ? '+1 يوم' : '+1 Day'}
            </button>
            <button
              disabled={blocked}
              onClick={onAdvanceWeek}
              className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 text-zinc-100 border border-zinc-700 py-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FastForward className="w-4 h-4" />
              {isAr ? '+7 أيام' : '+7 Days'}
            </button>
          </div>
        )}

        {/* Auto End Day + Configurable Days Target (0 = Forever) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
          <label className="flex items-center gap-2 cursor-pointer select-none text-zinc-300">
            <input
              type="checkbox"
              checked={autoEndDay}
              onChange={onToggleAutoEndDay}
              className="accent-emerald-500 w-4 h-4 cursor-pointer"
            />
            <span className="font-semibold">
              {mp
                ? isAr
                  ? 'إنهاء تلقائي'
                  : 'Auto-Ready'
                : isAr
                ? 'تجاوز تلقائي'
                : 'Auto End Day'}
            </span>
          </label>

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={0}
              max={3650}
              value={autoEndDaysTarget}
              onChange={(e) =>
                onChangeAutoEndDaysTarget(Number(e.target.value))
              }
              title={
                isAr
                  ? 'عدد الأيام للتجاوز التلقائي (0 = للأبد)'
                  : 'Number of days to auto-advance (0 = forever)'
              }
              className="w-16 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 font-mono text-center text-zinc-100"
            />
            <span className="text-[10px] font-mono text-zinc-400">
              {autoEndDay
                ? autoDaysRemaining !== null
                  ? isAr
                    ? `متبقي ${autoDaysRemaining}`
                    : `${autoDaysRemaining}d left`
                  : '∞'
                : autoEndDaysTarget === 0
                ? '0 = ∞'
                : isAr
                ? 'يوم'
                : 'days'}
            </span>
          </div>
        </div>
      </div>

      {/* Online Leaderboard & Live Chat */}
      {mp && (
        <>
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2">
            <h3 className="font-bold text-amber-400 flex items-center gap-1.5">
              <Trophy className="w-4 h-4" />
              {isAr ? 'لوحة الصدارة' : 'Leaderboard'}
            </h3>
            <div className="space-y-1.5">
              {sortedBoard.map((p, idx) => {
                const isMe = p.socketId === mp.mySocketId;
                const city = CITY_MAP[p.cityId];
                return (
                  <div
                    key={p.socketId}
                    className={`rounded-lg px-2.5 py-2 border flex items-center justify-between gap-2 ${
                      isMe
                        ? 'bg-emerald-950/30 border-emerald-500/40'
                        : 'bg-zinc-950 border-zinc-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-zinc-100 truncate">
                        #{idx + 1} {p.name}
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        {isAr ? city?.nameAr : city?.nameEn}
                      </div>
                    </div>
                    <div className="text-end shrink-0 font-mono">
                      <div className="font-bold text-emerald-300">
                        ${p.netWorth.toLocaleString()}
                      </div>
                      <div
                        className={`text-[10px] font-semibold ${
                          p.gameOver
                            ? 'text-sky-400'
                            : p.ready
                            ? 'text-emerald-400'
                            : 'text-zinc-500'
                        }`}
                      >
                        {p.gameOver
                          ? isAr
                            ? 'انتهى'
                            : 'Finished'
                          : p.ready
                          ? isAr
                            ? '✓ جاهز'
                            : '✓ Ready'
                          : isAr
                          ? 'يلعب'
                          : 'Playing'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2">
            <h3 className="font-bold text-sky-400 flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4" />
              {isAr ? 'شات الغرفة' : 'Room Chat'}
            </h3>

            <div className="h-36 overflow-y-auto bg-zinc-950 border border-zinc-800 rounded-lg p-2 space-y-1.5">
              {mp.chatMessages.length === 0 ? (
                <div className="text-zinc-600 text-center py-8">
                  {isAr ? 'لا توجد رسائل بعد' : 'No messages yet'}
                </div>
              ) : (
                mp.chatMessages.map((msg) => (
                  <div key={msg.id} className="text-[11px] leading-snug">
                    <span className="text-zinc-500 font-mono me-1">[{msg.time}]</span>
                    <span className="font-bold text-sky-300 me-1">{msg.sender}:</span>
                    <span className="text-zinc-200 break-words">{msg.text}</span>
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>

            <form onSubmit={handleChatSubmit} className="flex gap-1.5">
              <input
                type="text"
                maxLength={200}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder={isAr ? 'اكتب رسالة...' : 'Type a message...'}
                className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-zinc-100 focus:outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={!chatText.trim()}
                className="bg-sky-600 hover:bg-sky-500 disabled:opacity-35 text-white px-2.5 py-1.5 rounded-lg cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </>
      )}

      {/* Pager & Event Log */}
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2">
        <h3 className="font-bold text-emerald-400 flex items-center gap-1.5">
          <Radio className="w-4 h-4" />
          {isAr ? 'البيجر وسجل الأحداث' : 'Pager & Event Log'}
        </h3>

        <div className="max-h-80 overflow-y-auto space-y-1.5 pe-1">
          {state.pagerLog.map((log) => (
            <div
              key={log.id}
              className={`rounded-lg px-2.5 py-2 border text-[11px] leading-relaxed ${
                log.type === 'danger'
                  ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  : log.type === 'warn'
                  ? 'bg-amber-950/35 border-amber-500/35 text-amber-200'
                  : log.type === 'success'
                  ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                  : log.type === 'rival'
                  ? 'bg-purple-950/35 border-purple-500/35 text-purple-200'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-300'
              }`}
            >
              <span className="font-mono text-zinc-500 me-1.5">[D{log.day}]</span>
              {isAr ? log.textAr : log.textEn}
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
};