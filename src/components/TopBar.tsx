import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  DollarSign,
  Flag,
  Flame,
  FlaskConical,
  Globe,
  RefreshCw,
  ShieldAlert,
  Wallet,
  X,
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
  onSurrender: () => void;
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
  onSurrender,
}) => {
  const isAr = lang === 'ar';
  const city = CITY_MAP[state.cityId];
  const netWorth = getNetWorth(state);
  const cargoUsed = getCargoUsed(state.inventory);
  const cargoCap = getCargoCapacity(state);

  const totalCash = state.dirtyCash + state.cleanCash;
  const maxPayable = Math.floor(Math.min(state.debt, totalCash));

  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [customDebtAmt, setCustomDebtAmt] = useState<string>('');
  const [surrenderModalOpen, setSurrenderModalOpen] = useState(false);

  useEffect(() => {
    if (state.debt <= 0 && debtModalOpen) {
      setDebtModalOpen(false);
    }
  }, [state.debt, debtModalOpen]);

  useEffect(() => {
    if (state.gameOver && surrenderModalOpen) {
      setSurrenderModalOpen(false);
    }
  }, [state.gameOver, surrenderModalOpen]);

  useEffect(() => {
    if (!debtModalOpen && !surrenderModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDebtModalOpen(false);
        setSurrenderModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [debtModalOpen, surrenderModalOpen]);

  const openDebtModal = () => {
    const defaultAmt = Math.min(maxPayable, Math.max(1, Math.round(state.debt * 0.25)));
    setCustomDebtAmt(String(defaultAmt));
    setDebtModalOpen(true);
  };

  const parsedAmount = Math.floor(
    Math.max(0, Math.min(maxPayable, Number(customDebtAmt) || 0))
  );

  const handleApplyPct = (pct: number) => {
    const target = pct === 100 ? state.debt : Math.max(1, Math.round((state.debt * pct) / 100));
    const capped = Math.min(maxPayable, target);
    setCustomDebtAmt(String(capped));
  };

  const handleConfirmPayDebt = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedAmount <= 0) return;
    onPayDebt(parsedAmount);
    if (parsedAmount >= state.debt) {
      setDebtModalOpen(false);
    } else {
      const nextRemDebt = Math.max(0, state.debt - parsedAmount);
      const nextMax = Math.floor(Math.min(nextRemDebt, Math.max(0, totalCash - parsedAmount)));
      setCustomDebtAmt(String(Math.min(nextMax, Math.max(1, Math.round(nextRemDebt * 0.25)))));
    }
  };

  const remainingDebtPreview = Math.max(0, state.debt - parsedAmount);
  const dailyInterestSaved = Math.round(parsedAmount * (state.debtInterestRate || 0));

  return (
    <>
      <header className="bg-zinc-950 border-b border-zinc-800 px-3 sm:px-4 py-2.5 sm:py-3 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          {/* Brand & Day */}
          <div className="flex items-center gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black tracking-wider text-emerald-400">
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
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs">
            <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 sm:px-3 py-1.5 flex items-center gap-1.5 sm:gap-2">
              <Wallet className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <div>
                <span className="text-zinc-400 block text-[10px]">
                  {isAr ? 'كاش قذر' : 'Dirty Cash'}
                </span>
                <span className="font-mono font-bold text-amber-300">
                  ${state.dirtyCash.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 sm:px-3 py-1.5">
              <span className="text-zinc-400 block text-[10px]">
                {isAr ? 'كاش نضيف' : 'Clean Cash'}
              </span>
              <span className="font-mono font-bold text-emerald-400">
                ${state.cleanCash.toLocaleString()}
              </span>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 sm:px-3 py-1.5 flex items-center gap-2">
              <div>
                <span className="text-zinc-400 block text-[10px]">
                  {isAr ? 'الدين' : 'Debt'}
                </span>
                <span className="font-mono font-bold text-rose-400">
                  ${state.debt.toLocaleString()}
                </span>
              </div>
              {state.debt > 0 && maxPayable > 0 && (
                <button
                  onClick={openDebtModal}
                  className="text-[10px] font-bold bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 px-2 py-1 rounded border border-rose-500/40 cursor-pointer transition"
                >
                  {isAr ? 'سداد' : 'Pay'}
                </button>
              )}
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 sm:px-3 py-1.5">
              <span className="text-zinc-400 block text-[10px]">
                {isAr ? 'صافي الثروة' : 'Net Worth'}
              </span>
              <span className="font-mono font-bold text-sky-300">
                ${netWorth.toLocaleString()}
              </span>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 sm:px-3 py-1.5">
              <span className="text-zinc-400 block text-[10px]">
                {isAr ? 'الشحن (Cargo)' : 'Cargo'}
              </span>
              <span className="font-mono font-bold text-zinc-200">
                {cargoUsed} / {cargoCap}
              </span>
            </div>

            <div
              className={`border rounded-lg px-2.5 sm:px-3 py-1.5 flex items-center gap-1.5 ${
                state.heat >= 75
                  ? 'bg-rose-950/60 border-rose-600 text-rose-300'
                  : state.heat >= 45
                  ? 'bg-amber-950/50 border-amber-600 text-amber-300'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-300'
              }`}
            >
              <Flame className="w-3.5 h-3.5 shrink-0" />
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
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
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
              className="flex items-center gap-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              {isAr ? 'الدليل' : 'Codex'}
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

            {!state.gameOver && (
              <button
                onClick={() => setSurrenderModalOpen(true)}
                title={isAr ? 'استسلام وإنهاء الجولة' : 'Surrender / Give Up'}
                className="flex items-center gap-1 bg-rose-950/50 hover:bg-rose-900/60 text-rose-300 border border-rose-500/40 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition"
              >
                <Flag className="w-3.5 h-3.5" />
                {isAr ? 'استسلام' : 'Give Up'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Custom Debt Repayment Modal (Custom Amount + 25% / 50% / 75% / 100%) */}
      {debtModalOpen && state.debt > 0 && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDebtModalOpen(false);
          }}
        >
          <form
            onSubmit={handleConfirmPayDebt}
            className="bg-zinc-950 border border-rose-500/40 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center">
                  <DollarSign className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-black text-sm text-zinc-100">
                    {isAr ? 'سداد الدين (مبلغ مخصّص)' : 'Custom Debt Repayment'}
                  </h2>
                  <p className="text-[11px] text-zinc-400 font-mono">
                    {isAr ? 'الفائدة اليومية:' : 'Daily Interest:'}{' '}
                    {(state.debtInterestRate * 100).toFixed(2)}%
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDebtModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Debt & Cash Overview */}
            <div className="grid grid-cols-2 gap-2 font-mono">
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
                <div className="text-[10px] text-zinc-400">
                  {isAr ? 'إجمالي الدين الحالي' : 'Current Debt'}
                </div>
                <div className="text-sm font-bold text-rose-400">
                  ${state.debt.toLocaleString()}
                </div>
              </div>
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
                <div className="text-[10px] text-zinc-400">
                  {isAr ? 'الكاش المتاح (قذر + نضيف)' : 'Available Cash'}
                </div>
                <div className="text-sm font-bold text-emerald-400">
                  ${totalCash.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Quick Percentage Buttons: 25% / 50% / 75% / 100% */}
            <div className="space-y-1.5">
              <div className="text-[11px] text-zinc-400 font-semibold">
                {isAr ? 'نسب سريعة من الدين:' : 'Quick Debt Percentages:'}
              </div>
              <div className="grid grid-cols-4 gap-2 font-mono">
                {[25, 50, 75, 100].map((pct) => {
                  const rawTarget =
                    pct === 100
                      ? state.debt
                      : Math.max(1, Math.round((state.debt * pct) / 100));
                  const effectiveTarget = Math.min(maxPayable, rawTarget);
                  const isActive = parsedAmount === effectiveTarget && effectiveTarget > 0;
                  return (
                    <button
                      key={pct}
                      type="button"
                      disabled={maxPayable <= 0}
                      onClick={() => handleApplyPct(pct)}
                      className={`py-2 px-1 rounded-xl border font-bold cursor-pointer transition text-center ${
                        isActive
                          ? 'bg-rose-600 text-white border-rose-400'
                          : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-700'
                      }`}
                    >
                      <div className="text-xs">{pct}%</div>
                      <div className="text-[9px] opacity-80 truncate">
                        ${effectiveTarget.toLocaleString()}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Amount Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <label className="text-zinc-300 font-semibold">
                  {isAr ? 'مبلغ السداد المخصّص ($):' : 'Custom Amount ($):'}
                </label>
                <span className="font-mono text-zinc-500">
                  {isAr ? 'الحد الأقصى:' : 'Max:'} ${maxPayable.toLocaleString()}
                </span>
              </div>
              <input
                type="number"
                min={1}
                max={maxPayable}
                step={1}
                value={customDebtAmt}
                onChange={(e) => setCustomDebtAmt(e.target.value)}
                placeholder="0"
                className="w-full bg-zinc-900 border border-zinc-700 focus:border-rose-500 focus:outline-none rounded-xl px-3 py-2.5 font-mono text-sm font-bold text-zinc-100"
              />
            </div>

            {/* Live Repayment Preview */}
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3 space-y-1 font-mono text-[11px]">
              <div className="flex justify-between">
                <span className="text-zinc-400">
                  {isAr ? 'الدين المتبقي بعد السداد:' : 'Remaining Debt:'}
                </span>
                <span className="font-bold text-zinc-100">
                  ${remainingDebtPreview.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">
                  {isAr ? 'فائدة يومية موفَّرة:' : 'Daily Interest Saved:'}
                </span>
                <span className="font-bold text-emerald-400">
                  +${dailyInterestSaved.toLocaleString()}/d
                </span>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDebtModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={parsedAmount <= 0}
                className="flex-[2] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white font-black font-mono cursor-pointer shadow"
              >
                {isAr
                  ? `تأكيد سداد $${parsedAmount.toLocaleString()}`
                  : `Pay $${parsedAmount.toLocaleString()}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Surrender / Give Up Confirmation Modal */}
      {surrenderModalOpen && !state.gameOver && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSurrenderModalOpen(false);
          }}
        >
          <div className="bg-zinc-950 border border-rose-500/50 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center">
                  <Flag className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-black text-sm text-rose-300">
                    {isAr ? 'تأكيد الاستسلام' : 'Confirm Surrender'}
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    {isAr
                      ? `اليوم ${state.day} • صافي الثروة $${netWorth.toLocaleString()}`
                      : `Day ${state.day} • Net Worth $${netWorth.toLocaleString()}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSurrenderModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-zinc-300 leading-relaxed">
              {isOnline
                ? isAr
                  ? 'هل أنت متأكد من الاستسلام؟ ستُعلن خسارتك وخروجك من المنافسة في هذه الغرفة فورًا دون إمكانية التراجع.'
                  : 'Are you sure you want to surrender? You will immediately forfeit and be eliminated from this online room.'
                : isAr
                ? 'هل أنت متأكد من الاستسلام؟ ستنتهي جولتك الحالية كخسارة فورًا ولن تتمكن من التراجع.'
                : 'Are you sure you want to give up? Your current run will end immediately as a defeat.'}
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSurrenderModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer"
              >
                {isAr ? 'تراجع' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSurrenderModalOpen(false);
                  onSurrender();
                }}
                className="flex-[1.5] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black cursor-pointer shadow"
              >
                {isAr ? 'نعم، أستسلم' : 'Yes, Surrender'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
