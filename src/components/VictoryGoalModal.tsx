import React, { useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Factory,
  MapPin,
  ShieldCheck,
  Skull,
  Swords,
  Target,
  Trophy,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import {
  VICTORY_GOAL_CONFIGS,
  buildVictoryPresetConfig,
  normalizeVictoryGoal,
} from '../data/modes';
import { normalizeSyndicateWorldState } from '../engine/syndicates';
import { CustomVictoryConfig, GameState, Lang, VictoryGoalId } from '../engine/types';
import {
  evaluateVictoryGoalStatus,
  formatCompactGoalMoney,
  getEffectiveVictoryConfig,
  hasAnyVictoryCriterion,
} from '../engine/victory';
import { ModalShell } from './ui/ModalShell';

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

  if (!open) return null;

  const liveStatus = evaluateVictoryGoalStatus(state, myActorId);
  const previewState: GameState = {
    ...state,
    victoryGoal: selectedGoal,
    customVictory: selectedGoal === 'open' ? undefined : draft,
  };
  const previewStatus = evaluateVictoryGoalStatus(previewState, myActorId);

  const synWorld = isDomination
    ? normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty)
    : null;
  const activeDons = synWorld ? Object.values(synWorld.dons) : [];
  const fallenDons = synWorld ? synWorld.fallenSyndicates : [];
  const totalDons = Math.max(1, activeDons.length + fallenDons.length);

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

  const tycoonFooter = !isDomination ? (
    <>
      <button
        type="button"
        onClick={onClose}
        className="min-h-[44px] px-5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-[0.98] border border-white/[0.1] text-zinc-200 font-bold text-sm cursor-pointer transition"
      >
        {isAr ? 'إلغاء' : 'Cancel'}
      </button>
      <button
        type="button"
        disabled={!canSave}
        onClick={() => {
          onApply(selectedGoal, selectedGoal === 'open' ? undefined : draft);
          onClose();
        }}
        className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] disabled:opacity-35 text-zinc-950 font-black text-sm cursor-pointer transition shadow-[0_6px_20px_rgba(245,158,11,0.28)]"
      >
        {selectedGoal === 'open'
          ? isAr
            ? 'حفظ (لعب مفتوح)'
            : 'Save (Open Play)'
          : isAr
          ? 'تطبيق أهداف الفوز'
          : 'Apply Victory Goals'}
      </button>
    </>
  ) : undefined;

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      variant="dialog"
      tone={isDomination ? 'crimson' : 'gold'}
      size="lg"
      closeLabel={isAr ? 'إغلاق' : 'Close'}
      eyebrow={
        isDomination
          ? isAr
            ? 'ملف حرب الكارتيلات // الناجي الأخير'
            : 'CARTEL WAR DOSSIER // LAST DON STANDING'
          : isAr
          ? 'عقد الإمبراطورية // أهداف الفوز'
          : 'SYNDICATE CHARTER // VICTORY OBJECTIVES'
      }
      title={
        isDomination
          ? isAr
            ? 'السيادة المطلقة على اللجنة'
            : 'Path to Supreme Don'
          : isAr
          ? 'أهداف الفوز وتخصيص الشروط'
          : 'Customizable Victory Goals'
      }
      subtitle={
        isDomination
          ? isAr
            ? 'اقضِ على جميع الدونات المنافسين عبر الإفلاس أو الاستسلام أو الضربة القاضية للمقر.'
            : 'Eliminate every rival Commission Don via Bankruptcy, Capitulation, or Final Stronghold Hit.'
          : isAr
          ? 'الافتراضي لعب مفتوح بلا قيود — أو خصّص أرقامك وشروط انتصارك بحرية كاملة.'
          : 'Open Free Play by default — or customize every single target and rule freely.'
      }
      icon={isDomination ? <Swords className="w-5 h-5" /> : <Trophy className="w-5 h-5" />}
      footer={tycoonFooter}
    >
      {isDomination ? (
        <div className="space-y-4">
          {/* Hero Supremacy Progress Dossier */}
          <div className="relative overflow-hidden rounded-2xl border border-rose-500/35 bg-gradient-to-br from-rose-950/45 via-[#181016] to-[#111116] p-5 space-y-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div className="flex items-end justify-between gap-3">
              <div className="space-y-1">
                <div className="text-[11px] font-mono uppercase tracking-[0.15em] text-rose-300/85">
                  {isAr ? 'نسبة الحسم العسكري' : 'SUPREMACY PROGRESS'}
                </div>
                <div className="text-sm text-zinc-200 font-semibold">
                  {isAr ? liveStatus.detailAr : liveStatus.detailEn}
                </div>
              </div>
              <div dir="ltr" className="font-mono font-black text-3xl text-rose-300 leading-none shrink-0">
                {liveStatus.progressPct}%
              </div>
            </div>

            <div className="h-3 rounded-full bg-black/50 overflow-hidden border border-white/[0.08] p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-600 via-rose-500 to-amber-400 transition-[width] duration-300"
                style={{ width: `${Math.max(liveStatus.progressPct > 0 ? 4 : 0, liveStatus.progressPct)}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-1">
              <div className="rounded-xl bg-black/35 border border-white/[0.06] px-3 py-2.5 text-center">
                <div className="text-[11px] text-zinc-400">{isAr ? 'تم إقصاؤهم' : 'Eliminated'}</div>
                <div className="font-mono font-black text-lg text-emerald-400 mt-0.5">
                  {fallenDons.length}
                </div>
              </div>
              <div className="rounded-xl bg-black/35 border border-white/[0.06] px-3 py-2.5 text-center">
                <div className="text-[11px] text-zinc-400">{isAr ? 'متبقّون' : 'Remaining'}</div>
                <div className="font-mono font-black text-lg text-rose-300 mt-0.5">
                  {activeDons.length}
                </div>
              </div>
              <div className="rounded-xl bg-black/35 border border-white/[0.06] px-3 py-2.5 text-center">
                <div className="text-[11px] text-zinc-400">{isAr ? 'إجمالي المقاعد' : 'Total Dons'}</div>
                <div className="font-mono font-black text-lg text-zinc-100 mt-0.5">
                  {totalDons}
                </div>
              </div>
            </div>
          </div>

          {/* Live Commission Hit-List (Active & Fallen Targets) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <Skull className="w-4 h-4 text-rose-400" />
                {isAr ? 'قائمة الأهداف النشطة (Commission Hit-List)' : 'Active Commission Hit-List'}
              </span>
              <span className="font-mono text-[11px] text-zinc-400">
                {activeDons.length} {isAr ? 'نشط' : 'active'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {activeDons.map((don) => {
                const home = CITY_MAP[don.homeCityId];
                const activeSites = (don.assets || []).filter((a) => a.sealedDaysLeft <= 0).length;
                return (
                  <div
                    key={don.id}
                    className="rounded-xl bg-white/[0.03] border border-white/[0.08] px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-xs sm:text-[13px] text-zinc-100 truncate">
                        {isAr ? don.nameAr : don.nameEn}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-zinc-400 mt-0.5 font-mono">
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 text-rose-400/80 shrink-0" />
                          {home ? (isAr ? home.nameAr : home.nameEn) : don.homeCityId}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-amber-300 shrink-0">
                          <Factory className="w-3 h-3 shrink-0" />
                          {activeSites}
                        </span>
                      </div>
                    </div>
                    <div className="text-end font-mono shrink-0">
                      <div className="text-xs font-bold text-rose-300">{don.firepower} FP</div>
                      <div className="text-[11px] text-zinc-400">
                        {formatCompactGoalMoney(don.netWorth)}
                      </div>
                    </div>
                  </div>
                );
              })}

              {fallenDons.map((fd) => (
                <div
                  key={fd.id}
                  className="rounded-xl bg-emerald-950/20 border border-emerald-500/25 px-3.5 py-2.5 flex items-center justify-between gap-2.5 opacity-80"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-zinc-400 line-through truncate">
                      {isAr ? fd.nameAr : fd.nameEn}
                    </div>
                    <div className="text-[11px] text-emerald-300/85 truncate mt-0.5">
                      {isAr ? `أُقصي يوم ${fd.eliminatedDay}` : `Eliminated Day ${fd.eliminatedDay}`}
                    </div>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* 1. Quick Presets Row */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-amber-400" />
              {isAr
                ? '1. اختر قالبًا سريعًا (أو خصّص أي رقم بالأسفل):'
                : '1. Pick a Quick Preset (or customize every number below):'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {(Object.keys(VICTORY_GOAL_CONFIGS) as VictoryGoalId[]).map((gid) => {
                const cfg = VICTORY_GOAL_CONFIGS[gid];
                const active = selectedGoal === gid;
                return (
                  <button
                    key={gid}
                    type="button"
                    onClick={() => handleSelectPreset(gid)}
                    className={`min-h-[68px] p-3 rounded-xl border text-start cursor-pointer transition active:scale-[0.98] ${
                      active
                        ? gid === 'open'
                          ? 'bg-emerald-500/15 border-emerald-400/70 text-emerald-50'
                          : 'bg-amber-500/15 border-amber-400/70 text-amber-50'
                        : 'bg-white/[0.03] border-white/[0.08] text-zinc-300 hover:border-white/[0.2]'
                    }`}
                  >
                    <div className="font-bold text-xs sm:text-[13px] flex items-center justify-between gap-1.5">
                      <span className="truncate">{isAr ? cfg.shortAr : cfg.shortEn}</span>
                      {active && <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-1 line-clamp-2 leading-snug">
                      {isAr ? cfg.descAr : cfg.descEn}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Full Free Customization Controls */}
          {selectedGoal !== 'open' && (
            <div className="bg-black/30 border border-white/[0.08] rounded-2xl p-4 space-y-4">
              <div className="font-black text-xs sm:text-sm text-amber-300">
                {isAr
                  ? '2. خصّص شروط الفوز بحرية كاملة (ضع 0 لتعطيل أي شرط)'
                  : '2. Customize Every Target Freely (set 0 to disable any condition)'}
              </div>

              {/* Net Worth Target + Quick Chips + Direct Input (16px on mobile to prevent iOS Safari zoom!) */}
              <div className="space-y-2 pb-4 border-b border-white/[0.06]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-bold text-xs sm:text-sm text-zinc-200">
                    {isAr ? 'هدف صافي الثروة (Net Worth):' : 'Net Worth Target:'}
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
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
                    className="w-40 min-h-[42px] bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-1.5 font-mono text-base sm:text-sm text-emerald-300 text-end"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_NET_WORTH.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateDraft({ netWorthTarget: val })}
                      className={`min-h-[36px] px-2.5 py-1 rounded-lg font-mono text-xs border cursor-pointer transition active:scale-95 ${
                        draft.netWorthTarget === val
                          ? 'bg-emerald-500 text-zinc-950 border-emerald-300 font-black'
                          : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      {val === 0 ? (isAr ? 'معطّل' : 'Off') : formatCompactGoalMoney(val)}
                    </button>
                  ))}
                </div>
                {draft.netWorthTarget > 0 && (
                  <label className="flex items-center gap-2.5 pt-1 text-xs text-zinc-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.rivalsRace}
                      onChange={(e) => updateDraft({ rivalsRace: e.target.checked })}
                      className="accent-amber-500 w-4 h-4 cursor-pointer shrink-0"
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
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pb-4 border-b border-white/[0.06]">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-zinc-300 block">
                    {isAr ? 'الرتبة (Rank):' : 'Target Rank:'}
                  </label>
                  <select
                    value={draft.rankTarget}
                    onChange={(e) => updateDraft({ rankTarget: Number(e.target.value) })}
                    className="w-full min-h-[42px] bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-1.5 font-mono text-base sm:text-sm text-zinc-100"
                  >
                    <option value={0}>{isAr ? 'معطّل (Off)' : 'Off'}</option>
                    {[3, 4, 5, 6, 7, 8, 9, 10].map((r) => (
                      <option key={r} value={r}>
                        Rank {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-zinc-300 block">
                    {isAr ? 'احتكارات محلية (75%+):' : 'Monopolies (75%+):'}
                  </label>
                  <select
                    value={draft.monopoliesTarget}
                    onChange={(e) => updateDraft({ monopoliesTarget: Number(e.target.value) })}
                    className="w-full min-h-[42px] bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-1.5 font-mono text-base sm:text-sm text-zinc-100"
                  >
                    <option value={0}>{isAr ? 'معطّل (Off)' : 'Off'}</option>
                    {[1, 2, 3, 4, 5, 6, 8, 10].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-zinc-300 block">
                    {isAr ? 'قفل البدائل (Lock):' : 'Category Locks:'}
                  </label>
                  <select
                    value={draft.categoryLocksTarget}
                    onChange={(e) => updateDraft({ categoryLocksTarget: Number(e.target.value) })}
                    className="w-full min-h-[42px] bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-1.5 font-mono text-base sm:text-sm text-zinc-100"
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
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-bold text-xs sm:text-sm text-zinc-200">
                    {isAr ? 'خزينة الأوفشور (Offshore):' : 'Offshore Vault Target:'}
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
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
                    className="w-40 min-h-[42px] bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-1.5 font-mono text-base sm:text-sm text-teal-300 text-end"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_OFFSHORE.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateDraft({ offshoreTarget: val })}
                      className={`min-h-[36px] px-2.5 py-1 rounded-lg font-mono text-xs border cursor-pointer transition active:scale-95 ${
                        draft.offshoreTarget === val
                          ? 'bg-teal-400 text-zinc-950 border-teal-200 font-black'
                          : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      {val === 0 ? (isAr ? 'معطّل' : 'Off') : formatCompactGoalMoney(val)}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <label className="min-h-[44px] flex items-center gap-2.5 bg-zinc-950/90 border border-white/[0.08] rounded-xl px-3.5 py-2.5 cursor-pointer select-none text-xs">
                    <input
                      type="checkbox"
                      checked={draft.requireGodfather}
                      onChange={(e) => updateDraft({ requireGodfather: e.target.checked })}
                      className="accent-amber-500 w-4 h-4 cursor-pointer shrink-0"
                    />
                    <Crown className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="font-semibold text-zinc-200">
                      {isAr ? 'اشتراط الجلوس كعرّاب للمجلس' : 'Require Godfather Chair'}
                    </span>
                  </label>

                  <label className="min-h-[44px] flex items-center gap-2.5 bg-zinc-950/90 border border-white/[0.08] rounded-xl px-3.5 py-2.5 cursor-pointer select-none text-xs">
                    <input
                      type="checkbox"
                      checked={draft.requireDebtFree}
                      onChange={(e) => updateDraft({ requireDebtFree: e.target.checked })}
                      className="accent-emerald-500 w-4 h-4 cursor-pointer shrink-0"
                    />
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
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
            <div className="bg-amber-950/20 border border-amber-500/35 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="font-black text-amber-200">
                  {isAr ? 'تقدّمك الحي نحو الهدف:' : 'Live Goal Progress:'}
                </span>
                <span dir="ltr" className="font-mono font-black text-amber-300">
                  {previewStatus.progressPct}%
                </span>
              </div>
              <div className="space-y-2.5">
                {previewStatus.criteria.map((cr) => (
                  <div key={cr.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className={cr.met ? 'text-emerald-300 font-bold' : 'text-zinc-300'}>
                        {cr.met ? '✓ ' : '○ '}
                        {isAr ? cr.labelAr : cr.labelEn}
                      </span>
                      <span dir="ltr" className="font-mono font-bold text-zinc-200">
                        {isAr ? cr.valueAr : cr.valueEn}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
                      <div
                        className={`h-full transition-[width] duration-300 ${
                          cr.met ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                        style={{ width: `${cr.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              {draft.netWorthTarget > 0 && draft.rivalsRace && previewStatus.leadingRival && (
                <div className="pt-2.5 border-t border-amber-500/20 text-xs font-mono text-zinc-300 flex items-center justify-between gap-2">
                  <span>{isAr ? 'أقرب دون منافس في السباق:' : 'Leading Rival in Race:'}</span>
                  <span className="text-rose-300 font-bold">
                    {isAr ? previewStatus.leadingRival.nameAr : previewStatus.leadingRival.nameEn} (
                    {formatCompactGoalMoney(previewStatus.leadingRival.netWorth)})
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
};
