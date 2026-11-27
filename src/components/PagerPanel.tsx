import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FastForward,
  LogOut,
  Play,
  Radio,
  Trophy,
  UserX,
} from 'lucide-react';
import { GameState, Lang } from '../engine/types';
import { CITY_MAP } from '../data/cities';

export interface LeaderboardEntry {
  socketId: string;
  name: string;
  ready: boolean;
  cityId: string;
  netWorth: number;
  pendingCity: string | null;
}

interface Props {
  state: GameState;
  lang: Lang;
  onAdvanceDay: () => void;
  onAdvanceWeek: () => void;
  mp?: {
    code: string;
    mySocketId: string;
    myReady: boolean;
    myPendingCity: string | null;
    leaderboard: LeaderboardEntry[];
    onToggleReady: () => void;
    onLeaveRoom: () => void;
  } | null;
}

export const PagerPanel: React.FC<Props> = ({
  state,
  lang,
  onAdvanceDay,
  onAdvanceWeek,
  mp,
}) => {
  const isAr = lang === 'ar';
  const [copied, setCopied] = useState(false);
  const rivalCity = CITY_MAP[state.rival.cityId];

  const copyCode = () => {
    if (!mp) return;
    navigator.clipboard.writeText(mp.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <aside className="space-y-3">
      {/* Multiplayer Room Panel OR Single Player Time Controls */}
      {mp ? (
        <div className="bg-zinc-900 border border-emerald-600/50 rounded-xl p-3 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] text-zinc-400">
                {isAr ? 'كود الغرفة (شاركه مع صاحبك)' : 'Room Code'}
              </div>
              <div className="font-mono font-black text-base text-emerald-400 tracking-wider">
                {mp.code}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={copyCode}
                className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                title={isAr ? 'نسخ الكود' : 'Copy Code'}
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={mp.onLeaveRoom}
                className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 cursor-pointer"
                title={isAr ? 'مغادرة الغرفة' : 'Leave Room'}
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {mp.myPendingCity && (
            <div className="bg-sky-950/50 border border-sky-700/50 text-sky-300 px-2.5 py-1.5 rounded-lg text-[11px]">
              {isAr ? 'رحلة مجدولة إلى:' : 'Queued travel to:'}{' '}
              <span className="font-bold">
                {isAr ? CITY_MAP[mp.myPendingCity]?.nameAr : CITY_MAP[mp.myPendingCity]?.nameEn}
              </span>
            </div>
          )}

          <button
            onClick={mp.onToggleReady}
            className={`w-full flex items-center justify-center gap-1.5 py-2.5 rounded-lg font-bold cursor-pointer transition ${
              mp.myReady
                ? 'bg-amber-500/20 border border-amber-500/50 text-amber-300 hover:bg-amber-500/30'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {mp.myReady ? (
              <>
                <Clock className="w-4 h-4 animate-spin" />
                {isAr ? 'جاهز — في انتظار الباقي...' : 'Ready — Waiting for others...'}
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                {isAr ? 'جاهز لليوم التالي (Ready)' : 'Ready for Next Day'}
              </>
            )}
          </button>

          {/* Leaderboard */}
          <div className="space-y-1.5 pt-2 border-t border-zinc-800">
            <div className="flex items-center gap-1 text-[11px] font-bold text-amber-400">
              <Trophy className="w-3.5 h-3.5" />
              {isAr ? `اللاعبون (${mp.leaderboard.length})` : `Players (${mp.leaderboard.length})`}
            </div>
            {[...mp.leaderboard]
              .sort((a, b) => b.netWorth - a.netWorth)
              .map((p) => {
                const c = CITY_MAP[p.cityId];
                const isMe = p.socketId === mp.mySocketId;
                return (
                  <div
                    key={p.socketId}
                    className={`flex items-center justify-between px-2 py-1.5 rounded-lg border ${
                      isMe
                        ? 'bg-emerald-950/30 border-emerald-700/50'
                        : 'bg-zinc-950 border-zinc-800'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-zinc-100 flex items-center gap-1.5">
                        <span>{p.name}</span>
                        {p.ready && (
                          <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-1.5 rounded">
                            {isAr ? 'جاهز' : 'Ready'}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {isAr ? c?.nameAr : c?.nameEn}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-sky-300">
                      ${p.netWorth.toLocaleString()}
                    </span>
                  </div>
                );
              })}
          </div>
        </div>
      ) : (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onAdvanceDay}
              className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg text-xs font-bold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {isAr ? 'اليوم التالي (+1)' : 'Next Day (+1)'}
            </button>
            <button
              onClick={onAdvanceWeek}
              className="flex items-center justify-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 py-2 rounded-lg text-xs font-bold cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" />
              {isAr ? 'تخطي أسبوع (+7)' : 'Skip Week (+7)'}
            </button>
          </div>
        </div>
      )}

      {/* Rival Card */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 text-xs space-y-1.5">
        <div className="flex items-center justify-between text-purple-300 font-bold">
          <span className="flex items-center gap-1.5">
            <UserX className="w-4 h-4" />
            {state.rival.name}
          </span>
          <span className="font-mono">${state.rival.netWorth.toLocaleString()}</span>
        </div>
        <div className="text-zinc-400">
          {isAr ? 'الموقع:' : 'Location:'}{' '}
          <span className="text-zinc-200">
            {isAr ? rivalCity.nameAr : rivalCity.nameEn}
          </span>
        </div>
        <div className="text-zinc-500 text-[11px]">
          {isAr ? state.rival.lastActionAr : state.rival.lastActionEn}
        </div>
      </div>

      {/* Pager Feed */}
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 mb-2">
          <Radio className="w-3.5 h-3.5 animate-pulse" />
          {isAr ? 'سجل البيجر (Pager)' : 'Pager Feed'}
        </div>
        <div className="space-y-1.5 max-h-[420px] overflow-y-auto pe-1">
          {state.pagerLog.map((msg) => (
            <div
              key={msg.id}
              className={`text-[11px] p-2 rounded-lg border ${
                msg.type === 'danger'
                  ? 'bg-rose-950/40 border-rose-800/60 text-rose-200'
                  : msg.type === 'warn'
                    ? 'bg-amber-950/40 border-amber-800/60 text-amber-200'
                    : msg.type === 'success'
                      ? 'bg-emerald-950/30 border-emerald-800/50 text-emerald-200'
                      : msg.type === 'rival'
                        ? 'bg-purple-950/30 border-purple-800/50 text-purple-200'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300'
              }`}
            >
              <span className="font-mono text-[10px] opacity-60 me-1.5">
                [D{msg.day}]
              </span>
              {isAr ? msg.textAr : msg.textEn}
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
};