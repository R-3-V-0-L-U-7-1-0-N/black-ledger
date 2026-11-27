import React, { useState } from 'react';
import { Users, X } from 'lucide-react';
import { DurationMode, Lang } from '../engine/types';
import { DURATION_CONFIGS } from '../data/upgrades';

interface Props {
  open: boolean;
  lang: Lang;
  error: string;
  onClose: () => void;
  onCreateRoom: (playerName: string, durationMode: DurationMode) => void;
  onJoinRoom: (code: string, playerName: string) => void;
}

export const MultiplayerModal: React.FC<Props> = ({
  open,
  lang,
  error,
  onClose,
  onCreateRoom,
  onJoinRoom,
}) => {
  const isAr = lang === 'ar';
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [duration, setDuration] = useState<DurationMode>('90d');

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-zinc-950 border border-zinc-700 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl text-xs">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
            <Users className="w-5 h-5" />
            <span>{isAr ? 'اللعب الجماعي (Multiplayer)' : 'Multiplayer Lobby'}</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="bg-rose-950/60 border border-rose-600/60 text-rose-300 p-2.5 rounded-lg">
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-zinc-400 block">
            {isAr ? 'اسمك في السوق (اللقب)' : 'Your Boss Name'}
          </label>
          <input
            type="text"
            placeholder={isAr ? 'مثال: El Patron' : 'e.g. El Patron'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100"
          />
        </div>

        {/* Create Room */}
        <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
          <div className="font-bold text-zinc-200">
            {isAr ? '1. إنشاء غرفة جديدة' : '1. Create New Room'}
          </div>
          <select
            value={duration}
            onChange={(e) => setDuration(e.target.value as DurationMode)}
            className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2 text-zinc-200"
          >
            {(Object.keys(DURATION_CONFIGS) as DurationMode[]).map((m) => (
              <option key={m} value={m}>
                {isAr
                  ? `مدة الجولة: ${DURATION_CONFIGS[m].labelAr}`
                  : `Duration: ${DURATION_CONFIGS[m].labelEn}`}
              </option>
            ))}
          </select>
          <button
            onClick={() => onCreateRoom(name || 'Boss 1', duration)}
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg font-bold cursor-pointer"
          >
            {isAr ? 'إنشاء الغرفة واستلام الكود' : 'Create Room & Get Code'}
          </button>
        </div>

        {/* Join Room */}
        <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
          <div className="font-bold text-zinc-200">
            {isAr ? '2. الدخول لغرفة صاحبك' : '2. Join Existing Room'}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="BL-XXXX"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 font-mono uppercase text-zinc-100"
            />
            <button
              disabled={!code.trim()}
              onClick={() => onJoinRoom(code, name || 'Boss 2')}
              className="bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-4 py-2 rounded-lg font-bold cursor-pointer"
            >
              {isAr ? 'دخول' : 'Join'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};