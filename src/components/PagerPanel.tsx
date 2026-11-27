import React, { useState } from 'react';
import {
  CheckCircle2,
  FastForward,
  LogOut,
  MessageSquare,
  Play,
  Radio,
  Send,
  Trophy,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { GameState, Lang } from '../engine/types';

export interface LeaderboardEntry {
  socketId: string;
  name: string;
  ready: boolean;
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

interface Props {
  state: GameState;
  lang: Lang;
  autoEndDay: boolean;
  onToggleAutoEndDay: () => void;
  onAdvanceDay: () => void;
  onAdvanceWeek: () => void;
  mp: {
    code: string;
    mySocketId: string;
    myReady: boolean;
    myPendingCity: string | null;
    leaderboard: LeaderboardEntry[];
    chatMessages: ChatMessage[];
    onToggleReady: () => void;
    onSendChat: (text: string) => void;
    onLeaveRoom: () => void;
  } | null;
}

export const PagerPanel: React.FC<Props> = ({
  state,
  lang,
  autoEndDay,
  onToggleAutoEndDay,
  onAdvanceDay,
  onAdvanceWeek,
  mp,
}) => {
  const isAr = lang === 'ar';
  const [chatInput, setChatInput] = useState('');

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mp || !chatInput.trim()) return;
    mp.onSendChat(chatInput);
    setChatInput('');
  };

  const sortedBoard = mp
    ? [...mp.leaderboard].sort((a, b) => b.netWorth - a.netWorth)
    : [];

  return (
    <aside className="space-y-4 text-xs">
      {/* Time / Multiplayer Controls */}
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-3">
        {mp ? (
          <>
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
              <div>
                <div className="text-[10px] text-zinc-400">
                  {isAr ? 'غرفة الأونلاين' : 'Online Room'}
                </div>
                <div className="font-mono font-black text-sky-400 text-sm">
                  {mp.code}
                </div>
              </div>
              <button
                onClick={mp.onLeaveRoom}
                className="flex items-center gap-1 text-rose-400 hover:bg-rose-500/10 px-2 py-1 rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                {isAr ? 'خروج' : 'Leave'}
              </button>
            </div>

            <button
              onClick={mp.onToggleReady}
              disabled={state.gameOver || !!state.activeRaid || !!state.council?.electionPending}
              className={`w-full py-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-35 ${
                mp.myReady
                  ? 'bg-amber-600 hover:bg-amber-500 text-zinc-950'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {mp.myReady
                ? isAr
                  ? 'جاهز (بانتظار الباقي...)'
                  : 'Ready (Waiting...)'
                : isAr
                ? 'إنهاء اليوم (End Day)'
                : 'End Day (Ready)'}
            </button>

            <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer select-none pt-0.5">
              <input
                type="checkbox"
                checked={autoEndDay}
                onChange={onToggleAutoEndDay}
                className="accent-emerald-500 w-3.5 h-3.5 cursor-pointer"
              />
              <span>
                {isAr
                  ? 'تفعيل إنهاء اليوم تلقائيًا (Auto-Ready)'
                  : 'Auto End Day (Auto-Ready)'}
              </span>
            </label>

            {/* Leaderboard */}
            <div className="space-y-1.5 pt-2 border-t border-zinc-800">
              <div className="font-bold text-amber-400 flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5" />
                {isAr ? 'ترتيب اللاعبين' : 'Leaderboard'}
              </div>
              {sortedBoard.map((p, idx) => (
                <div
                  key={p.socketId}
                  className={`flex items-center justify-between px-2 py-1.5 rounded-lg border ${
                    p.socketId === mp.mySocketId
                      ? 'bg-emerald-950/30 border-emerald-500/40'
                      : 'bg-zinc-950 border-zinc-800'
                  }`}
                >
                  <div className="truncate">
                    <span className="font-bold text-zinc-200">
                      #{idx + 1} {p.name}
                    </span>
                    <div className="text-[10px] text-zinc-400">
                      {CITY_MAP[p.cityId]
                        ? isAr
                          ? CITY_MAP[p.cityId].nameAr
                          : CITY_MAP[p.cityId].nameEn
                        : p.cityId}
                    </div>
                  </div>
                  <div className="text-end font-mono">
                    <div className="text-emerald-400 font-bold">
                      ${p.netWorth.toLocaleString()}
                    </div>
                    <div
                      className={`text-[10px] ${
                        p.ready ? 'text-emerald-400' : 'text-zinc-500'
                      }`}
                    >
                      {p.ready ? (isAr ? '✓ جاهز' : '✓ Ready') : isAr ? 'يلعب...' : 'Playing'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={onAdvanceDay}
                disabled={state.gameOver || !!state.activeRaid || !!state.council?.electionPending}
                className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white py-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {isAr ? 'يوم (+1)' : '+1 Day'}
              </button>
              <button
                onClick={onAdvanceWeek}
                disabled={state.gameOver || !!state.activeRaid || !!state.council?.electionPending}
                className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 text-zinc-100 py-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FastForward className="w-3.5 h-3.5" />
                {isAr ? 'أسبوع (+7)' : '+7 Days'}
              </button>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoEndDay}
                onChange={onToggleAutoEndDay}
                className="accent-emerald-500 w-3.5 h-3.5 cursor-pointer"
              />
              <span>
                {isAr
                  ? 'تعدية الأيام تلقائيًا (Auto End Day)'
                  : 'Auto End Day (1.5s)'}
              </span>
            </label>
          </>
        )}
      </div>

      {/* Online Text Chat */}
      {mp && (
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
          <div className="font-bold text-sky-400 flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5" />
            {isAr ? 'شات الغرفة (Online Chat)' : 'Room Chat'}
          </div>

          <div className="h-44 overflow-y-auto bg-zinc-950 border border-zinc-800 rounded-lg p-2 space-y-1.5">
            {mp.chatMessages.length === 0 ? (
              <div className="text-zinc-500 text-center py-8 text-[11px]">
                {isAr ? 'لا توجد رسائل بعد...' : 'No messages yet...'}
              </div>
            ) : (
              mp.chatMessages.map((m) => (
                <div key={m.id} className="text-[11px] leading-relaxed">
                  <span className="text-zinc-500 font-mono text-[10px] me-1">
                    [{m.time}]
                  </span>
                  <span className="font-bold text-sky-300 me-1">{m.sender}:</span>
                  <span className="text-zinc-200 break-words">{m.text}</span>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleChatSubmit} className="flex gap-1.5">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={isAr ? 'اكتب رسالة...' : 'Type a message...'}
              maxLength={200}
              className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              disabled={!chatInput.trim()}
              className="bg-sky-600 hover:bg-sky-500 disabled:opacity-35 text-white px-2.5 py-1.5 rounded-lg cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Pager Log */}
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2">
        <div className="font-bold text-emerald-400 flex items-center gap-1.5">
          <Radio className="w-3.5 h-3.5" />
          {isAr ? 'البيجر وسجل الأحداث' : 'Pager & Event Log'}
        </div>
        <div className="max-h-72 overflow-y-auto space-y-1.5 pe-1">
          {state.pagerLog.map((log) => (
            <div
              key={log.id}
              className={`p-2 rounded-lg border text-[11px] leading-relaxed ${
                log.type === 'danger'
                  ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  : log.type === 'warn'
                  ? 'bg-amber-950/30 border-amber-500/30 text-amber-200'
                  : log.type === 'success'
                  ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-200'
                  : log.type === 'rival'
                  ? 'bg-purple-950/30 border-purple-500/30 text-purple-200'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-300'
              }`}
            >
              <span className="font-mono text-[10px] text-zinc-400 me-1">
                [D{log.day}]
              </span>
              {isAr ? log.textAr : log.textEn}
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
};