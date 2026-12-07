import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  FastForward,
  Lock,
  LogOut,
  MessageSquare,
  Plane,
  Radio,
  Send,
  Shield,
  ShieldCheck,
  SkipForward,
  UserX,
  Users,
} from 'lucide-react';
import { RoomRole } from '../engine/roomGovernance';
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
  role?: RoomRole;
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
  hostPlayerId: string;
  adminPlayerIds: string[];
  isLocked: boolean;
  hasPassword: boolean;
  myReady: boolean;
  myLockedTurn?: boolean;
  myPendingCity: string | null;
  leaderboard: LeaderboardEntry[];
  chatMessages: ChatMessage[];
  onToggleReady: () => void;
  onSendChat: (text: string) => void;
  onLeaveRoom: () => void;
  onToggleRoomLock?: () => void;
  onSetRoomPassword?: (password: string) => void;
  onKickPlayer?: (targetPlayerId: string) => void;
  onPromoteAdmin?: (targetPlayerId: string) => void;
  onDemoteAdmin?: (targetPlayerId: string) => void;
  onTransferHost?: (targetPlayerId: string) => void;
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

export const PagerPanel: React.FC<Props> = React.memo(({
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
  const [govConfirmKey, setGovConfirmKey] = useState<string | null>(null);
  const [pwEditorOpen, setPwEditorOpen] = useState(false);
  const [pwInput, setPwInput] = useState('');

  useEffect(() => {
    if (!govConfirmKey) return;
    const t = setTimeout(() => setGovConfirmKey(null), 4000);
    return () => clearTimeout(t);
  }, [govConfirmKey]);
  const [sheetTab, setSheetTab] = useState<SheetSubTab>('log');
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const isBlocked =
    state.gameOver ||
    Boolean(state.activeRaid) ||
    Boolean(state.activeTrial) ||
    Boolean(state.council?.electionPending);

  const activeSheetTab: SheetSubTab = mp ? sheetTab : 'log';

  // Scroll ONLY inside the chat box — never scroll the main page window
  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, [mp?.chatMessages.length, activeSheetTab]);

  const copyTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const handleCopyCode = () => {
    if (!mp) return;
    navigator.clipboard?.writeText(mp.code).catch(() => {});
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1500);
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

  const showPlayers = Boolean(mp) && (!isSheet || activeSheetTab === 'players');
  const showChat = Boolean(mp) && (!isSheet || activeSheetTab === 'chat');
  const showLog = !isSheet || !mp || activeSheetTab === 'log';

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
                <LogOut className="w-3.5 h-3.5 rtl:scale-x-[-1]" />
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
              <SkipForward className="w-4 h-4 rtl:scale-x-[-1]" />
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
              <SkipForward className="w-4 h-4 rtl:scale-x-[-1]" />
              {isAr ? '+1 يوم' : '+1 Day'}
            </button>
            <button
              disabled={isBlocked}
              onClick={onAdvanceWeek}
              className="min-h-[42px] flex items-center justify-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 text-zinc-100 py-2.5 rounded-xl text-xs font-bold border border-zinc-700 cursor-pointer"
            >
              <FastForward className="w-4 h-4 rtl:scale-x-[-1]" />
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
              className="w-18 min-h-[38px] lg:min-h-[30px] bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-center font-mono text-base lg:text-xs text-zinc-100"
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
            const active = activeSheetTab === t.id;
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

      {/* Online Players Leaderboard & Room Governance (Host + Admins) */}
      {mp && showPlayers && (() => {
        const amHost = mp.hostPlayerId === mp.mySocketId;
        const amAdmin = !amHost && (mp.adminPlayerIds || []).includes(mp.mySocketId);
        const amManager = amHost || amAdmin;

        return (
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="font-bold text-sky-300 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              <span>
                {isAr
                  ? `اللاعبون (${mp.leaderboard.length})`
                  : `Players (${mp.leaderboard.length})`}
              </span>
            </div>
            <div className="flex items-center gap-1">
              {mp.isLocked && (
                <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-950/70 border border-rose-500/40 text-rose-300">
                  <Lock className="w-2.5 h-2.5" />
                  {isAr ? 'مغلقة' : 'Locked'}
                </span>
              )}
              {mp.hasPassword && (
                <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-500/40 text-amber-300">
                  <ShieldCheck className="w-2.5 h-2.5" />
                  {isAr ? 'كلمة سر' : 'PW'}
                </span>
              )}
            </div>
          </div>

          {amManager && (mp.onToggleRoomLock || mp.onSetRoomPassword) && (
            <div className="bg-zinc-950/90 border border-zinc-800 rounded-lg p-2 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {mp.onToggleRoomLock && (
                  <button
                    type="button"
                    onClick={mp.onToggleRoomLock}
                    className={`flex-1 min-h-[30px] inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold border cursor-pointer transition ${
                      mp.isLocked
                        ? 'bg-rose-600/25 border-rose-500/50 text-rose-200 hover:bg-rose-600/35'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:bg-zinc-800'
                    }`}
                  >
                    <Lock className="w-3 h-3" />
                    <span>
                      {mp.isLocked
                        ? isAr
                          ? 'فتح الغرفة'
                          : 'Unlock Room'
                        : isAr
                        ? 'قفل الغرفة'
                        : 'Lock Room'}
                    </span>
                  </button>
                )}
                {mp.onSetRoomPassword && (
                  <button
                    type="button"
                    onClick={() => setPwEditorOpen((v) => !v)}
                    className="flex-1 min-h-[30px] inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-amber-300 cursor-pointer transition"
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>
                      {mp.hasPassword
                        ? isAr
                          ? 'تغيير كلمة السر'
                          : 'Change PW'
                        : isAr
                        ? 'تعيين كلمة سر'
                        : 'Set Password'}
                    </span>
                  </button>
                )}
              </div>

              {pwEditorOpen && mp.onSetRoomPassword && (
                <div className="flex items-center gap-1 pt-1">
                  <input
                    type="password"
                    maxLength={32}
                    value={pwInput}
                    onChange={(e) => setPwInput(e.target.value)}
                    placeholder={isAr ? 'كلمة سر جديدة (فارغ = إزالة)' : 'New password (empty = clear)'}
                    className="flex-1 min-w-0 min-h-[38px] lg:min-h-[30px] bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1 text-base lg:text-xs text-zinc-100 focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      mp.onSetRoomPassword?.(pwInput.trim());
                      setPwInput('');
                      setPwEditorOpen(false);
                    }}
                    className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-[10px] cursor-pointer shrink-0"
                  >
                    {isAr ? 'حفظ' : 'Save'}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className={`space-y-1.5 overflow-y-auto ${isSheet ? 'max-h-72' : 'max-h-52'}`}>
            {[...mp.leaderboard]
              .sort((a, b) => b.netWorth - a.netWorth)
              .map((p) => {
                const isMe = p.socketId === mp.mySocketId;
                const role: RoomRole =
                  p.role ||
                  (p.socketId === mp.hostPlayerId
                    ? 'host'
                    : (mp.adminPlayerIds || []).includes(p.socketId)
                    ? 'admin'
                    : 'member');
                const c = CITY_MAP[p.cityId];
                const canKick = !isMe && (amHost || (amAdmin && role !== 'host'));
                const canPromote = amHost && !isMe && role === 'member';
                const canDemote = amHost && !isMe && role === 'admin';
                const canTransfer = amHost && !isMe;

                return (
                  <div
                    key={p.socketId}
                    className={`px-2.5 py-2 rounded-lg border text-[11px] space-y-1.5 ${
                      isMe
                        ? 'bg-emerald-950/35 border-emerald-500/40'
                        : 'bg-zinc-950 border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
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
                          {role === 'host' && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-black px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 shrink-0">
                              <Crown className="w-2.5 h-2.5" />
                              HOST
                            </span>
                          )}
                          {role === 'admin' && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-black px-1 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 shrink-0">
                              <ShieldCheck className="w-2.5 h-2.5" />
                              ADMIN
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

                    {(canPromote || canDemote || canTransfer || canKick) && (
                      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-zinc-800/80">
                        {canPromote && mp.onPromoteAdmin && (
                          <button
                            type="button"
                            onClick={() => mp.onPromoteAdmin?.(p.socketId)}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-sky-300 text-[10px] font-bold cursor-pointer"
                          >
                            <ShieldCheck className="w-2.5 h-2.5" />
                            <span>{isAr ? 'ترقية Admin' : 'Make Admin'}</span>
                          </button>
                        )}
                        {canDemote && mp.onDemoteAdmin && (
                          <button
                            type="button"
                            onClick={() => mp.onDemoteAdmin?.(p.socketId)}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 text-[10px] font-bold cursor-pointer"
                          >
                            <Shield className="w-2.5 h-2.5" />
                            <span>{isAr ? 'سحب Admin' : 'Demote'}</span>
                          </button>
                        )}
                        {canTransfer && mp.onTransferHost && (
                          <button
                            type="button"
                            onClick={() => {
                              const key = `host_${p.socketId}`;
                              if (govConfirmKey === key) {
                                setGovConfirmKey(null);
                                mp.onTransferHost?.(p.socketId);
                              } else {
                                setGovConfirmKey(key);
                              }
                            }}
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                              govConfirmKey === `host_${p.socketId}`
                                ? 'bg-amber-500 text-zinc-950 border-amber-400'
                                : 'bg-amber-600/15 hover:bg-amber-600/30 border-amber-500/40 text-amber-300'
                            }`}
                          >
                            <Crown className="w-2.5 h-2.5" />
                            <span>
                              {govConfirmKey === `host_${p.socketId}`
                                ? isAr
                                  ? 'تأكيد النقل؟'
                                  : 'Confirm Host?'
                                : isAr
                                ? 'نقل الهوست'
                                : 'Make Host'}
                            </span>
                          </button>
                        )}
                        {canKick && mp.onKickPlayer && (
                          <button
                            type="button"
                            onClick={() => {
                              const key = `kick_${p.socketId}`;
                              if (govConfirmKey === key) {
                                setGovConfirmKey(null);
                                mp.onKickPlayer?.(p.socketId);
                              } else {
                                setGovConfirmKey(key);
                              }
                            }}
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ms-auto ${
                              govConfirmKey === `kick_${p.socketId}`
                                ? 'bg-rose-600 text-white border-rose-400'
                                : 'bg-rose-950/60 hover:bg-rose-900/70 border-rose-500/40 text-rose-300'
                            }`}
                          >
                            <UserX className="w-2.5 h-2.5" />
                            <span>
                              {govConfirmKey === `kick_${p.socketId}`
                                ? isAr
                                  ? 'تأكيد الطرد؟'
                                  : 'Confirm Kick?'
                                : isAr
                                ? 'طرد'
                                : 'Kick'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
        );
      })()}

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
              className="min-w-[44px] min-h-[44px] flex items-center justify-center px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 disabled:opacity-30 text-zinc-950 cursor-pointer shrink-0 transition"
            >
              <Send className="w-4 h-4 rtl:scale-x-[-1]" />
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
});
