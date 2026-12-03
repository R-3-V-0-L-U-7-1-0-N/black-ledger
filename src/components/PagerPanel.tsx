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
import { getRankConfig } from '../data/reputation';
import { RankEmblem } from './RankEmblem';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { DifficultyLevel, GameState, Lang } from '../engine/types';
import { formatMoney } from '../utils/format';

export interface ChatMessage {
  id: string;
  sender: string;
  senderRank?: number;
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
  rank?: number;
  isSnitch?: boolean;
  pendingCity: string | null;
}

interface MpProps {
  code: string;
  difficulty: DifficultyLevel;
  mySocketId: string;
  myReady: boolean;
  myLockedTurn?: boolean;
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
  mode?: 'sidebar' | 'sheet';
  autoEndDay: boolean;
  autoEndDaysTarget: number;
  autoDaysRemaining: number | null;
  onToggleAutoEndDay: () => void;
  onChangeAutoEndDaysTarget: (days: number) => void;
  onAdvanceDay: () => void;
  onAdvanceWeek: () => void;
  mp: MpProps | null;
}

type SheetSubTab = 'log' | 'chat' | 'players';

export const PagerPanel: React.FC<Props> = ({
  state,
  lang,
  mode = 'sidebar',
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
  const isSheet = mode === 'sheet';
  const [chatText, setChatText] = useState('');
  const [copied, setCopied] = useState(false);
  const [sheetTab, setSheetTab] = useState<SheetSubTab>('log');
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const isBlocked =
    state.gameOver ||
    Boolean(state.activeRaid) ||
    Boolean(state.activeTrial) ||
    Boolean(state.council?.electionPending);

  // Reset sheet subtab to log if user leaves online room
  useEffect(() => {
    if (!mp && sheetTab !== 'log') {
      setSheetTab('log');
    }
  }, [mp, sheetTab]);

  // Scroll ONLY inside the chat box — never scroll the main page window
  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, [mp?.chatMessages.length, sheetTab]);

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

  const showPlayers = Boolean(mp) && (!isSheet || sheetTab === 'players');
  const showChat = Boolean(mp) && (!isSheet || sheetTab === 'chat');
  const showLog = !isSheet || !mp || sheetTab === 'log';

  return (
    <aside
      className={
        isSheet
          ? 'space-y-3'
          : 'hidden lg:block space-y-3 lg:sticky lg:top-[106px] lg:self-start lg:max-h-[calc(100vh-7.25rem)] lg:overflow-y-auto lg:pe-0.5'
      }
    >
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
                  className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                <span className="text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded truncate">
                  {diffLabel}
                </span>
              </div>
              <button
                onClick={mp.onLeaveRoom}
                title={isAr ? 'مغادرة الغرفة' : 'Leave Room'}
                className="flex items-center gap-1 text-[11px] text-rose-400 hover:text-rose-300 font-semibold cursor-pointer shrink-0 py-1 px-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                {isAr ? 'خروج' : 'Leave'}
              </button>
            </div>

            {/* Online Ready / End Day Button */}
            <button
              type="button"
              disabled={isBlocked || Boolean(mp.myLockedTurn)}
              onClick={mp.onToggleReady}
              className={`w-full min-h-[42px] py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed ${
                mp.myReady
                  ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/50'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow'
              }`}
            >
              <SkipForward className="w-4 h-4" />
              {mp.myLockedTurn
                ? isAr
                  ? 'في الطريق / الحجز (جاهز تلقائيًا)'
                  : 'In Transit / Custody (Auto-Ready)'
                : mp.myReady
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
              data-tour="pager-advance-day"
              disabled={isBlocked}
              onClick={onAdvanceDay}
              className="min-h-[42px] flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white py-2.5 rounded-xl text-xs font-bold cursor-pointer shadow"
            >
              <SkipForward className="w-4 h-4" />
              {isAr ? '+1 يوم' : '+1 Day'}
            </button>
            <button
              disabled={isBlocked}
              onClick={onAdvanceWeek}
              className="min-h-[42px] flex items-center justify-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 text-zinc-100 py-2.5 rounded-xl text-xs font-bold border border-zinc-700 cursor-pointer"
            >
              <FastForward className="w-4 h-4" />
              {isAr ? '+7 أيام' : '+7 Days'}
            </button>
          </div>
        )}

        {/* Auto End Day Controls */}
        <div className="flex items-center justify-between gap-2 pt-1 text-xs">
          <label className="flex items-center gap-2 text-zinc-300 cursor-pointer select-none py-1">
            <input
              type="checkbox"
              checked={autoEndDay}
              onChange={onToggleAutoEndDay}
              className="accent-emerald-500 w-4 h-4 cursor-pointer"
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
              inputMode="numeric"
              min={0}
              max={3650}
              value={autoEndDaysTarget}
              onChange={(e) => onChangeAutoEndDaysTarget(Number(e.target.value))}
              title={isAr ? 'عدد الأيام (0 = لا نهائي)' : 'Days count (0 = infinite)'}
              className="w-16 bg-zinc-950 border border-zinc-700 rounded-md px-2 py-1 text-center font-mono text-xs text-zinc-100"
            />
            <span className="text-[10px] font-mono text-zinc-400">
              {autoEndDay && autoDaysRemaining !== null
                ? `${autoDaysRemaining}d`
                : '0 = ∞'}
            </span>
          </div>
        </div>
      </div>

      {/* Phone Sheet Sub-Tabs when Online (keeps Log / Chat / Players 1 tap away) */}
      {isSheet && mp && (
        <div className="grid grid-cols-3 gap-1.5 bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs">
          {(
            [
              { id: 'log', icon: Radio, ar: 'الأحداث', en: 'Pager' },
              {
                id: 'chat',
                icon: MessageSquare,
                ar: `الشات (${mp.chatMessages.length})`,
                en: `Chat (${mp.chatMessages.length})`,
              },
              {
                id: 'players',
                icon: Users,
                ar: `اللاعبون (${mp.leaderboard.length})`,
                en: `Players (${mp.leaderboard.length})`,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = sheetTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSheetTab(t.id)}
                className={`min-h-[38px] flex items-center justify-center gap-1 rounded-lg font-bold cursor-pointer transition ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isAr ? t.ar : t.en}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Online Players Leaderboard */}
      {mp && showPlayers && (
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2 text-xs">
          <div className="font-bold text-sky-300 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            {isAr
              ? `اللاعبون في الغرفة (${mp.leaderboard.length})`
              : `Room Players (${mp.leaderboard.length})`}
          </div>
          <div className={`space-y-1.5 overflow-y-auto ${isSheet ? 'max-h-64' : 'max-h-40'}`}>
            {[...mp.leaderboard]
              .sort((a, b) => b.netWorth - a.netWorth)
              .map((p) => {
                const isMe = p.socketId === mp.mySocketId;
                const c = CITY_MAP[p.cityId];
                return (
                  <div
                    key={p.socketId}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-[11px] ${
                      isMe
                        ? 'bg-emerald-950/35 border-emerald-500/40'
                        : 'bg-zinc-950 border-zinc-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-zinc-100 truncate flex items-center gap-1">
                        {typeof p.rank === 'number' && (
                          <span
                            className={`inline-flex items-center gap-0.5 text-[9px] font-mono font-black px-1 py-0.5 rounded border shrink-0 ${
                              p.isSnitch
                                ? 'bg-rose-950/80 text-rose-300 border-rose-500/70'
                                : getRankConfig(p.rank).badgeColor
                            }`}
                          >
                            <RankEmblem rank={p.rank} isSnitch={Boolean(p.isSnitch)} size={12} />
                            <span>R{p.rank}</span>
                          </span>
                        )}
                        <span className="truncate">
                          {p.name} {isMe && (isAr ? '(أنت)' : '(You)')}
                        </span>
                      </div>
                      <div className="text-[10px] text-zinc-500 truncate">
                        {c ? (isAr ? c.nameAr : c.nameEn) : p.cityId}
                      </div>
                    </div>
                    <div className="text-end font-mono shrink-0">
                      <div className="font-bold text-sky-300">
                        {formatMoney(p.netWorth)}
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
      {mp && showChat && (
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2 text-xs">
          <div className="font-bold text-emerald-300 flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5" />
            {isAr ? 'دردشة الغرفة' : 'Room Chat'}
          </div>

          <div
            ref={chatScrollRef}
            className={`${
              isSheet ? 'h-52' : 'h-36'
            } overflow-y-auto overscroll-contain bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 space-y-1.5 text-xs`}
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
                  {typeof m.senderRank === 'number' && (
                    <span className="inline-flex items-center gap-0.5 align-middle text-[9px] font-mono font-bold text-amber-300 me-1">
                      <RankEmblem rank={m.senderRank} size={11} />
                      <span>R{m.senderRank}</span>
                    </span>
                  )}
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
              className="flex-1 min-w-0 min-h-[42px] bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-xl px-3 py-2 text-base lg:text-xs text-zinc-100"
            />
            <button
              type="submit"
              aria-label={isAr ? 'إرسال الرسالة' : 'Send message'}
              disabled={!chatText.trim()}
              className="min-w-[44px] min-h-[42px] flex items-center justify-center px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Pager & Event Log */}
      {showLog && (
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
            <Radio className="w-4 h-4" />
            <span>{isAr ? 'سجل البيجر والأحداث' : 'Pager & Event Log'}</span>
          </div>

          <div
            className={`space-y-1.5 overflow-y-auto overscroll-contain pe-1 ${
              isSheet ? 'max-h-[44vh]' : 'max-h-72'
            }`}
          >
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
                  className={`border rounded-lg px-2.5 py-2 text-xs lg:text-[11px] leading-relaxed ${style}`}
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
      )}
    </aside>
  );
};
