import React from 'react';
import {
  BookOpen,
  Flame,
  FlaskConical,
  Globe,
  RefreshCw,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { DurationMode, GameState, Lang } from '../engine/types';
import { CITY_MAP } from '../data/cities';
import { DURATION_CONFIGS } from '../data/upgrades';
import { getCargoCapacity, getCargoUsed, getNetWorth } from '../engine/market';

interface Props {
  state: GameState;
  lang: Lang;
  sandboxEnabled?: boolean;
  isOnline?: boolean;
  onToggleSandbox?: () => void;
  onOpenSandbox?: () => void;
  onToggleLang: () => void;
  onOpenCodex: () => void;
  onNewGame: (mode: DurationMode) => void;
  onPayDebt: (amount: number) => void;
}

export const TopBar: React.FC<Props> = ({
  state,
  lang,
  sandboxEnabled = false,
  isOnline = false,
  onToggleSandbox,
  onOpenSandbox,
  onToggleLang,
  onOpenCodex,
  onNewGame,
  onPayDebt,
}) => {
  const isAr = lang === 'ar';
  const city = CITY_MAP[state.cityId];
  const netWorth = getNetWorth(state);
  const cargoUsed = getCargoUsed(state.inventory);
  const cargoCap = getCargoCapacity(state);

  return (
    <header className="bg-zinc-950 border-b border-zinc-800 px-4 py-3 sticky top-0 z-30">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
        {/* Brand & Day */}
        <div className="flex items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-black tracking-wider text-emerald-400">
                BLACK LEDGER
              </h1>
              {sandboxEnabled && (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-fuchsia-600/25 text-fuchsia-300 border border-fuchsia-500/40">
                  <FlaskConical className="w-3 h-3" />
                  SANDBOX
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">
              {isAr ? `اليوم ${state.day}` : `Day ${state.day}`}
              {state.maxDays ? ` / ${state.maxDays}` : ' / ∞'} •{' '}
              <span className="text-zinc-200 font-semibold">
                {isAr ? city.nameAr : city.nameEn}
              </span>
            </p>
          </div>
        </div>

        {/* Core Stats */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 flex items-center gap-2">
            <Wallet className="w-3.5 h-3.5 text-amber-400" />
            <div>
              <span className="text-zinc-400 block text-[10px]">
                {isAr ? 'كاش قذر' : 'Dirty Cash'}
              </span>
              <span className="font-mono font-bold text-amber-300">
                ${state.dirtyCash.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5">
            <span className="text-zinc-400 block text-[10px]">
              {isAr ? 'كاش نضيف' : 'Clean Cash'}
            </span>
            <span className="font-mono font-bold text-emerald-400">
              ${state.cleanCash.toLocaleString()}
            </span>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 flex items-center gap-2">
            <div>
              <span className="text-zinc-400 block text-[10px]">
                {isAr ? 'الدين' : 'Debt'}
              </span>
              <span className="font-mono font-bold text-rose-400">
                ${state.debt.toLocaleString()}
              </span>
            </div>
            {state.debt > 0 && state.dirtyCash + state.cleanCash > 0 && (
              <button
                onClick={() => onPayDebt(state.debt)}
                className="text-[10px] bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 px-1.5 py-0.5 rounded border border-rose-500/30 cursor-pointer"
              >
                {isAr ? 'سداد' : 'Pay'}
              </button>
            )}
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5">
            <span className="text-zinc-400 block text-[10px]">
              {isAr ? 'صافي الثروة' : 'Net Worth'}
            </span>
            <span className="font-mono font-bold text-sky-300">
              ${netWorth.toLocaleString()}
            </span>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5">
            <span className="text-zinc-400 block text-[10px]">
              {isAr ? 'الشحن (Cargo)' : 'Cargo'}
            </span>
            <span className="font-mono font-bold text-zinc-200">
              {cargoUsed} / {cargoCap}
            </span>
          </div>

          <div
            className={`border rounded-lg px-3 py-1.5 flex items-center gap-1.5 ${
              state.heat >= 75
                ? 'bg-rose-950/60 border-rose-600 text-rose-300'
                : state.heat >= 45
                ? 'bg-amber-950/50 border-amber-600 text-amber-300'
                : 'bg-zinc-900 border-zinc-800 text-zinc-300'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <div>
              <span className="block text-[10px] opacity-80">Heat</span>
              <span className="font-mono font-bold">{Math.round(state.heat)}%</span>
            </div>
          </div>

          {state.suspicion > 0 && (
            <div className="bg-purple-950/40 border border-purple-700/50 text-purple-300 rounded-lg px-2.5 py-1.5 flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span className="font-mono font-bold">{state.suspicion}%</span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {!isOnline && onToggleSandbox && (
            <button
              onClick={onToggleSandbox}
              title={
                isAr
                  ? 'تفعيل/إيقاف وضع المختبر الحر (Sandbox)'
                  : 'Toggle Solo Sandbox Lab Mode'
              }
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                sandboxEnabled
                  ? 'bg-fuchsia-600 text-white border-fuchsia-400'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-fuchsia-300 border-fuchsia-500/40'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              {isAr ? 'مختبر' : 'Sandbox'}
            </button>
          )}

          {isOnline && sandboxEnabled && onOpenSandbox && (
            <button
              onClick={onOpenSandbox}
              title={isAr ? 'فتح لوحة المختبر' : 'Open Sandbox Lab Console'}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-fuchsia-600 hover:bg-fuchsia-500 text-white border border-fuchsia-400 cursor-pointer transition"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              {isAr ? 'مختبر Sandbox' : 'Lab Console'}
            </button>
          )}

          <button
            onClick={onOpenCodex}
            className="flex items-center gap-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            {isAr ? 'الدليل (Codex)' : 'Codex'}
          </button>

          <button
            onClick={onToggleLang}
            className="flex items-center gap-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            {isAr ? 'EN' : 'عربي'}
          </button>

          <select
            value={state.durationMode}
            onChange={(e) => onNewGame(e.target.value as DurationMode)}
            title={isAr ? 'بدء جولة جديدة بمدة محددة' : 'Start new run with duration'}
            className="bg-zinc-900 text-zinc-200 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs cursor-pointer"
          >
            {(Object.keys(DURATION_CONFIGS) as DurationMode[]).map((m) => (
              <option key={m} value={m}>
                {isAr
                  ? `جولة: ${DURATION_CONFIGS[m].labelAr}`
                  : `Run: ${DURATION_CONFIGS[m].labelEn}`}
              </option>
            ))}
          </select>

          <button
            onClick={() => onNewGame(state.durationMode)}
            title={isAr ? 'إعادة الجولة' : 'Restart Run'}
            className="p-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};