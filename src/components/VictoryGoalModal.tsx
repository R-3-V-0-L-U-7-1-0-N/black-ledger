import React, { useEffect, useState } from 'react';
import { CheckCircle2, Crown, ShieldCheck, Swords, Target, Trophy, X } from 'lucide-react';
import {
  VICTORY_GOAL_CONFIGS,
  buildVictoryPresetConfig,
  normalizeVictoryGoal,
} from '../data/modes';
import { CustomVictoryConfig, GameState, Lang, VictoryGoalId } from '../engine/types';
import {
  evaluateVictoryGoalStatus,
  formatCompactGoalMoney,
  getEffectiveVictoryConfig,
  hasAnyVictoryCriterion,
} from '../engine/victory';
import { subscribeNestedBack } from '../utils/nativeBridge';

interface Props {
  open: boolean;
  state: GameState;
  lang: Lang;
  myActorId?: string;
  onClose: () => void;
  onApply: (goalId: VictoryGoalId, custom?: CustomVictoryConfig) => void;
}

const QUICK_NET_WORTH = [0, 250_000, 1_000_000, 5_000_000, 10_000_000, 50_000_000, 100_000_000];
const QUICK_OFFSHORE = [0, 50_000, 250_000, 1_000_000, 2_500_000, 10_000_000];

export const VictoryGoalModal: React.FC<Props> = ({
  open,
  state,
  lang,
  myActorId = 'player',
  onClose,
  onApply,
}) => {
  const isAr = lang === 'ar';
  const isDomination = state.gameMode === 'domination';

  const initialGoal = normalizeVictoryGoal(state.victoryGoal);
  const initialCfg =
    getEffectiveVictoryConfig(state) || buildVictoryPresetConfig('net_worth', state.durationMode);

  const [selectedGoal, setSelectedGoal] = useState<VictoryGoalId>(initialGoal);
  const [draft, setDraft] = useState<CustomVictoryConfig>(initialCfg);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const unsub = subscribeNestedBack(onClose);
    return () => {
      window.removeEventListener('keydown', onKey);
      unsub();
    };
  }, [open, onClose]);

  if (!open) return null;

  const liveStatus = evaluateVictoryGoalStatus(state, myActorId);
  const previewState: GameState = {
    ...state,
    victoryGoal: selectedGoal,
    customVictory: selectedGoal === 'open' ? undefined : draft,
  };
  const previewStatus = evaluateVictoryGoalStatus(previewState, myActorId);

  const handleSelectPreset = (gid: VictoryGoalId) => {
    setSelectedGoal(gid);
    if (gid !== 'open' && gid !== 'custom') {
      setDraft(buildVictoryPresetConfig(gid, state.durationMode));
    }
  };

  const updateDraft = (patch: Partial<CustomVictoryConfig>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    if (selectedGoal === 'open') {
      setSelectedGoal('custom');
    }
  };

  const canSave = selectedGoal === 'open' || hasAnyVictoryCriterion(draft);

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? 'أهداف الفوز وتخصيص الجولة' : 'Victory Goals & Custom Objectives'}
        className="w-full max-w-2xl max-h-[92dvh] bg-zinc-950 border border-amber-500/40 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-white/[0.08] bg-zinc-900/95 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                isDomination
                  ? 'bg-rose-500/15 border-rose-500/45 text-rose-300'
                  : 'bg-amber-500/15 border-amber-500/45 text-amber-300'
              }`}
            >
              {isDomination ? <Swords className="w-5 h-5" /> : <Trophy className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-sm sm:text-base text-zinc-100 truncate">
                {isDomination
                  ? isAr
                    ? 'هدف حروب الكارتيلات — الناجي الأخير'
                    : 'Cartel War Goal — Last Don Standing'
                  : isAr
                  ? 'أهداف الفوز وتخصيص الشروط (Tycoon)'
                  : 'Customizable Victory Goals (Tycoon)'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {isDomination
                  ? isAr
                    ? 'اقضِ على جميع الدونات المنافسين عبر الإفلاس أو الاستسلام أو الضربة القاضية.'
                    : 'Eliminate every rival Don via Bankruptcy, Capitulation, or Final Stronghold Hit.'
                  : isAr
                  ? 'الافتراضي لعب مفتوح بلا قيود — أو خصّص أرقامك وشروط انتصارك بنفسك بحرية كاملة!'
                  : 'Open Free Play by default — or customize every single target & rule freely!'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="min-w-[38px] min-h-[38px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto overscroll-contain p-4 space-y-4">
          {isDomination ? (
            <div className="bg-rose-950/25 border border-rose-500/35 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between font-mono text-sm">
                <span className="font-bold text-rose-200">
                  {isAr ? 'التقدّم نحو السيادة المطلقة' : 'Progress to Supreme Don'}
                </span>
                <span className="font-black text-rose-300">{liveStatus.progressPct}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-zinc-900 overflow-hidden border border-white/[0.06]">
                <div
                  className="h-full bg-gradient-to-r from-rose-600 to-amber-500 transition-all"
                  style={{ width: `${liveStatus.progressPct}%` }}
                />
              </div>
              <p className="text-xs text-zinc-300">
                {isAr ? liveStatus.detailAr : liveStatus.detailEn}
              </p>
            </div>
          ) : (
            <>
              {/* 1. Quick Presets Row */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-zinc-300 flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-amber-400" />
                  {isAr
                    ? '1. اختر قالبًا سريعًا (أو خصّص أي رقم بالأسفل):'
                    : '1. Pick a Quick Preset (or customize every number below):'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(Object.keys(VICTORY_GOAL_CONFIGS) as VictoryGoalId[]).map((gid) => {
                    const cfg = VICTORY_GOAL_CONFIGS[gid];
                    const active = selectedGoal === gid;
                    return (
                      <button
                        key={gid}
                        type="button"
                        onClick={() => handleSelectPreset(gid)}
                        className={`p-2.5 rounded-xl border text-start cursor-pointer transition ${
                          active
                            ? gid === 'open'
                              ? 'bg-emerald-600/20 border-emerald-500 text-emerald-100'
                              : 'bg-amber-500/20 border-amber-400 text-amber-100'
                            : 'bg-zinc-900/75 border-white/[0.08] text-zinc-300 hover:border-white/[0.2]'
                        }`}
                      >
                        <div className="font-bold text-xs flex items-center justify-between gap-1">
                          <span className="truncate">{isAr ? cfg.shortAr : cfg.shortEn}</span>
                          {active && <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />}
                        </div>
                        <div className="text-[10px] opacity-80 mt-0.5 line-clamp-2">
                          {isAr ? cfg.descAr : cfg.descEn}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Full Free Customization Controls */}
              {selectedGoal !== 'open' && (
                <div className="bg-zinc-900/70 border border-white/[0.08] rounded-2xl p-3.5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-xs text-amber-300">
                      {isAr
                        ? '2. خصّص شروط الفوز بحرية كاملة (ضع 0 لتعطيل أي شرط)'
                        : '2. Customize Every Target Freely (set 0 to disable any condition)'}
                    </span>
                  </div>

                  {/* Net Worth Target + Quick Chips + Direct Input + Rivals Race Toggle */}
                  <div className="space-y-1.5 pb-3 border-b border-white/[0.06]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-bold text-zinc-200">
                        {isAr ? 'هدف صافي الثروة (Net Worth):' : 'Net Worth Target:'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1000000000}
                        step={50000}
                        value={draft.netWorthTarget}
                        onChange={(e) =>
                          updateDraft({
                            netWorthTarget: Math.max(
                              0,
                              Math.min(1_000_000_000, Math.floor(Number(e.target.value) || 0))
                            ),
                          })
                        }
                        className="w-36 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 font-mono text-xs text-emerald-300 text-end"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {QUICK_NET_WORTH.map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => updateDraft({ netWorthTarget: val })}
                          className={`px-2 py-0.5 rounded-md font-mono text-[10px] border cursor-pointer ${
                            draft.netWorthTarget === val
                              ? 'bg-emerald-600 text-white border-emerald-400'
                              : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:border-zinc-600'
                          }`}
                        >
                          {val === 0 ? (isAr ? 'معطّل' : 'Off') : formatCompactGoalMoney(val)}
                        </button>
                      ))}
                    </div>
                    {draft.netWorthTarget > 0 && (
                      <label className="flex items-center gap-2 pt-1 text-[11px] text-zinc-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.rivalsRace}
                          onChange={(e) => updateDraft({ rivalsRace: e.target.checked })}
                          className="accent-amber-500 w-4 h-4 cursor-pointer"
                        />
                        <span>
                          {isAr
                            ? 'تفعيل السباق ضد الدونات (لو سبقك أحد الدونات للهدف تخسر السباق)'
                            : 'Enable Rival Race (if a rival Don hits the target first, you lose the race)'}
                        </span>
                      </label>
                    )}
                  </div>

                  {/* Rank + Monopolies + Category Locks */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pb-3 border-b border-white/[0.06]">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-zinc-300 block">
                        {isAr ? 'الرتبة (Rank):' : 'Target Rank:'}
                      </label>
                      <select
                        value={draft.rankTarget}
                        onChange={(e) => updateDraft({ rankTarget: Number(e.target.value) })}
                        className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 font-mono text-xs text-zinc-100"
                      >
                        <option value={0}>{isAr ? 'معطّل (Off)' : 'Off'}</option>
                        {[3, 4, 5, 6, 7, 8, 9, 10].map((r) => (
                          <option key={r} value={r}>
                            Rank {r}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-zinc-300 block">
                        {isAr ? 'احتكارات محلية (75%+):' : 'Monopolies (75%+):'}
                      </label>
                      <select
                        value={draft.monopoliesTarget}
                        onChange={(e) => updateDraft({ monopoliesTarget: Number(e.target.value) })}
                        className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 font-mono text-xs text-zinc-100"
                      >
                        <option value={0}>{isAr ? 'معطّل (Off)' : 'Off'}</option>
                        {[1, 2, 3, 4, 5, 6, 8, 10].map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-zinc-300 block">
                        {isAr ? 'قفل البدائل (Lock):' : 'Category Locks:'}
                      </label>
                      <select
                        value={draft.categoryLocksTarget}
                        onChange={(e) => updateDraft({ categoryLocksTarget: Number(e.target.value) })}
                        className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 font-mono text-xs text-zinc-100"
                      >
                        <option value={0}>{isAr ? 'معطّل (Off)' : 'Off'}</option>
                        {[1, 2, 3, 4, 5].map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Offshore Target + Godfather & Debt-Free Toggles */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-bold text-zinc-200">
                        {isAr ? 'خزينة الأوفشور (Offshore):' : 'Offshore Vault Target:'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={500000000}
                        step={25000}
                        value={draft.offshoreTarget}
                        onChange={(e) =>
                          updateDraft({
                            offshoreTarget: Math.max(
                              0,
                              Math.min(500_000_000, Math.floor(Number(e.target.value) || 0))
                            ),
                          })
                        }
                        className="w-36 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 font-mono text-xs text-teal-300 text-end"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {QUICK_OFFSHORE.map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => updateDraft({ offshoreTarget: val })}
                          className={`px-2 py-0.5 rounded-md font-mono text-[10px] border cursor-pointer ${
                            draft.offshoreTarget === val
                              ? 'bg-teal-600 text-white border-teal-400'
                              : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:border-zinc-600'
                          }`}
                        >
                          {val === 0 ? (isAr ? 'معطّل' : 'Off') : formatCompactGoalMoney(val)}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <label className="flex items-center gap-2 bg-zinc-950 border border-white/[0.06] rounded-xl px-3 py-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.requireGodfather}
                          onChange={(e) => updateDraft({ requireGodfather: e.target.checked })}
                          className="accent-amber-500 w-4 h-4 cursor-pointer"
                        />
                        <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="font-semibold text-zinc-200">
                          {isAr ? 'اشتراط الجلوس كعرّاب للمجلس' : 'Require Godfather Chair'}
                        </span>
                      </label>

                      <label className="flex items-center gap-2 bg-zinc-950 border border-white/[0.06] rounded-xl px-3 py-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.requireDebtFree}
                          onChange={(e) => updateDraft({ requireDebtFree: e.target.checked })}
                          className="accent-emerald-500 w-4 h-4 cursor-pointer"
                        />
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="font-semibold text-zinc-200">
                          {isAr ? 'اشتراط تصفير الديون ($0 Debt)' : 'Require Zero Debt ($0)'}
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. Live Progress Preview */}
              {previewStatus.active && previewStatus.criteria.length > 0 && (
                <div className="bg-amber-950/20 border border-amber-500/35 rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-black text-amber-200">
                      {isAr ? 'تقدّمك الحي نحو الهدف:' : 'Live Goal Progress:'}
                    </span>
                    <span className="font-mono font-black text-amber-300">
                      {previewStatus.progressPct}%
                    </span>
                  </div>
                  <div className="space-y-2">
                    {previewStatus.criteria.map((cr) => (
                      <div key={cr.key} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={cr.met ? 'text-emerald-300 font-bold' : 'text-zinc-300'}>
                            {cr.met ? '✓ ' : '○ '}
                            {isAr ? cr.labelAr : cr.labelEn}
                          </span>
                          <span className="font-mono font-bold text-zinc-200">
                            {isAr ? cr.valueAr : cr.valueEn}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              cr.met ? 'bg-emerald-400' : 'bg-amber-400'
                            }`}
                            style={{ width: `${cr.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  {draft.netWorthTarget > 0 && draft.rivalsRace && previewStatus.leadingRival && (
                    <div className="pt-2 border-t border-amber-500/20 text-[11px] font-mono text-zinc-300 flex items-center justify-between">
                      <span>{isAr ? 'أقرب دون منافس في السباق:' : 'Leading Rival in Race:'}</span>
                      <span className="text-rose-300 font-bold">
                        {isAr ? previewStatus.leadingRival.nameAr : previewStatus.leadingRival.nameEn} (
                        {formatCompactGoalMoney(previewStatus.leadingRival.netWorth)})
                      </span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-white/[0.08] bg-zinc-900/90 flex items-center justify-end gap-2 shrink-0 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
          {!isDomination && (
            <button
              type="button"
              disabled={!canSave}
              onClick={() => {
                onApply(selectedGoal, selectedGoal === 'open' ? undefined : draft);
                onClose();
              }}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-35 text-zinc-950 font-black cursor-pointer"
            >
              {selectedGoal === 'open'
                ? isAr
                  ? 'حفظ (لعب مفتوح)'
                  : 'Save (Open Play)'
                : isAr
                ? 'تطبيق أهداف الفوز'
                : 'Apply Victory Goals'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
