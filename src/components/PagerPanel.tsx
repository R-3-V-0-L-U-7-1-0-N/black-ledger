import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FastForward,
  LogOut,
  MessageSquare,
  Plane,
  Radio,
  Send,
  SkipForward,
  Users,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { DifficultyLevel, GameState, Lang } from '../engine/types';

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  time: string;
}

export interface LeaderboardEntry {
  socketId: string;
  name: string;
  ready: boolean;
  gameOver?: boolean;
  cityId: string;
  netWorth: number;
  pendingCity: string | null;
}

interface MpProps {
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
  mp: MpProps | null;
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
  const [copied, setCopied] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const isBlocked =
    state.gameOver ||
    Boolean(state.activeRaid) ||
    Boolean(state.activeTrial) ||
    Boolean(state.council?.electionPending);

  // Scroll ONLY inside the chat box — never scroll the main page window
  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, [mp?.chatMessages.length]);

  const handleCopyCode = () => {
    if (!mp) return;
    navigator.clipboard?.writeText(mp.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mp) return;
    const clean = chatText.trim();
    if (!clean) return;
    mp.onSendChat(clean);
    setChatText('');
  };

  const pendingCityObj = mp?.myPendingCity ? CITY_MAP[mp.myPendingCity] : null;
  const diffLabel = mp
    ? isAr
      ? DIFFICULTY_CONFIGS[mp.difficulty]?.nameAr
      : DIFFICULTY_CONFIGS[mp.difficulty]?.nameEn
    : '';

  return (
    <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start lg:max-h-[calc(100vh-5.5rem)] lg:overflow-y-auto lg:pe-0.5">
      {/* Turn / Time Controls Card */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2.5">
        {mp ? (
          <>
            {/* Room Info Header */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono font-black text-sky-400">{mp.code}</span>
                <button
                  onClick={handleCopyCode}
                  title={isAr ? 'نسخ كود الغرفة' : 'Copy room code'}
                  className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
                <span className="text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded truncate">
                  {diffLabel}
                </span>
              </div>
              <button
                onClick={mp.onLeaveRoom}
                title={isAr ? 'مغادرة الغرفة' : 'Leave Room'}
                className="flex items-center gap-1 text-[11px] text-rose-400 hover:text-rose-300 font-semibold cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                {isAr ? 'خروج' : 'Leave'}
              </button>
            </div>

            {/* Online Ready / End Day Button */}
            <button
              disabled={isBlocked}
              onClick={mp.onToggleReady}
              className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-35 ${
                mp.myReady
                  ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/50'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow'
              }`}
            >
              <SkipForward className="w-4 h-4" />
              {mp.myReady
                ? isAr
                  ? 'جاهز — بانتظار البقية (إلغاء)'
                  : 'Ready — Waiting (Cancel)'
                : isAr
                ? 'إنهاء اليوم (Ready)'
                : 'End Day (Ready)'}
            </button>

            {pendingCityObj && (
              <div className="flex items-center gap-1.5 text-[11px] text-sky-300 bg-sky-950/40 border border-sky-500/30 rounded-lg px-2.5 py-1.5">
                <Plane className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isAr
                    ? `محجوز سفر إلى: ${pendingCityObj.nameAr}`
                    : `Queued travel to: ${pendingCityObj.nameEn}`}
                </span>
              </div>
            )}
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              disabled={isBlocked}
              onClick={onAdvanceDay}
              className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white py-2.5 rounded-xl text-xs font-bold cursor-pointer shadow"
            >
              <SkipForward className="w-4 h-4" />
              {isAr ? '+1 يوم' : '+1 Day'}
            </button>
            <button
              disabled={isBlocked}
              onClick={onAdvanceWeek}
              className="flex items-center justify-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 text-zinc-100 py-2.5 rounded-xl text-xs font-bold border border-zinc-700 cursor-pointer"
            >
              <FastForward className="w-4 h-4" />
              {isAr ? '+7 أيام' : '+7 Days'}
            </button>
          </div>
        )}

        {/* Auto End Day Controls */}
        <div className="flex items-center justify-between gap-2 pt-1 text-xs">
          <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoEndDay}
              onChange={onToggleAutoEndDay}
              className="accent-emerald-500 w-3.5 h-3.5 cursor-pointer"
            />
            <span>
              {mp
                ? isAr
                  ? 'جاهز تلقائي'
                  : 'Auto-Ready'
                : isAr
                ? 'إنهاء تلقائي'
                : 'Auto End Day'}
            </span>
          </label>

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={0}
              max={3650}
              value={autoEndDaysTarget}
              onChange={(e) => onChangeAutoEndDaysTarget(Number(e.target.value))}
              title={isAr ? 'عدد الأيام (0 = لا نهائي)' : 'Days count (0 = infinite)'}
              className="w-14 bg-zinc-950 border border-zinc-700 rounded-md px-2 py-0.5 text-center font-mono text-xs text-zinc-100"
            />
            <span className="text-[10px] font-mono text-zinc-400">
              {autoEndDay && autoDaysRemaining !== null
                ? `${autoDaysRemaining}d`
                : '0 = ∞'}
            </span>
          </div>
        </div>
      </div>

      {/* Online Players Leaderboard */}
      {mp && (
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2 text-xs">
          <div className="font-bold text-sky-300 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            {isAr
              ? `اللاعبون في الغرفة (${mp.leaderboard.length})`
              : `Room Players (${mp.leaderboard.length})`}
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {[...mp.leaderboard]
              .sort((a, b) => b.netWorth - a.netWorth)
              .map((p) => {
                const isMe = p.socketId === mp.mySocketId;
                const c = CITY_MAP[p.cityId];
                return (
                  <div
                    key={p.socketId}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] ${
                      isMe
                        ? 'bg-emerald-950/35 border-emerald-500/40'
                        : 'bg-zinc-950 border-zinc-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-zinc-100 truncate">
                        {p.name} {isMe && (isAr ? '(أنت)' : '(You)')}
                      </div>
                      <div className="text-[10px] text-zinc-500 truncate">
                        {c ? (isAr ? c.nameAr : c.nameEn) : p.cityId}
                      </div>
                    </div>
                    <div className="text-end font-mono shrink-0">
                      <div className="font-bold text-sky-300">
                        ${p.netWorth.toLocaleString()}
                      </div>
                      <div
                        className={`text-[10px] ${
                          p.gameOver
                            ? 'text-zinc-500'
                            : p.ready
                            ? 'text-emerald-400 font-bold'
                            : 'text-amber-400'
                        }`}
                      >
                        {p.gameOver
                          ? isAr
                            ? 'انتهى'
                            : 'Finished'
                          : p.ready
                          ? isAr
                            ? 'جاهز ✓'
                            : 'Ready ✓'
                          : isAr
                          ? 'يفكّر...'
                          : 'Playing'}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Online Room Chat */}
      {mp && (
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2 text-xs">
          <div className="font-bold text-emerald-300 flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5" />
            {isAr ? 'دردشة الغرفة' : 'Room Chat'}
          </div>

          <div
            ref={chatScrollRef}
            className="h-36 overflow-y-auto overscroll-contain bg-zinc-950 border border-zinc-800 rounded-lg p-2 space-y-1.5 text-[11px]"
          >
            {mp.chatMessages.length === 0 ? (
              <div className="text-zinc-600 text-center py-6">
                {isAr ? 'لا توجد رسائل بعد...' : 'No messages yet...'}
              </div>
            ) : (
              mp.chatMessages.map((m) => (
                <div key={m.id} className="leading-snug break-words">
                  <span className="text-[10px] font-mono text-zinc-500 me-1">
                    [{m.time}]
                  </span>
                  <span className="font-bold text-sky-300 me-1">{m.sender}:</span>
                  <span className="text-zinc-200">{m.text}</span>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleChatSubmit} className="flex gap-1.5">
            <input
              type="text"
              maxLength={200}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder={isAr ? 'اكتب رسالة...' : 'Type a message...'}
              className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
            />
            <button
              type="submit"
              disabled={!chatText.trim()}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Pager & Event Log */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
          <Radio className="w-4 h-4" />
          <span>{isAr ? 'سجل البيجر والأحداث' : 'Pager & Event Log'}</span>
        </div>

        <div className="space-y-1.5 max-h-72 overflow-y-auto overscroll-contain pe-1">
          {state.pagerLog.map((msg) => {
            const style =
              msg.type === 'danger'
                ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                : msg.type === 'warn'
                ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                : msg.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : msg.type === 'rival'
                ? 'bg-purple-950/40 border-purple-500/40 text-purple-200'
                : 'bg-zinc-950 border-zinc-800 text-zinc-300';

            return (
              <div
                key={msg.id}
                className={`border rounded-lg px-2.5 py-2 text-[11px] leading-relaxed ${style}`}
              >
                <span className="font-mono font-bold opacity-75 me-1">
                  [D{msg.day}]
                </span>
                <span>{isAr ? msg.textAr : msg.textEn}</span>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
};