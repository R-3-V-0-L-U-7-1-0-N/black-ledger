import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  EyeOff,
  FileWarning,
  Flame,
  LogOut,
  ShieldAlert,
  UserMinus,
  X,
} from 'lucide-react';
import { getHeatEffects } from '../engine/market';
import { HEAT_OPS_CONFIG, getHeatOpsStatus } from '../engine/heatOps';
import { GameState, Lang } from '../engine/types';

interface Props {
  open: boolean;
  state: GameState;
  lang: Lang;
  myActorId?: string;
  onClose: () => void;
  onGoDark: () => void;
  onBreakCover: () => void;
  onBurnDossier: () => void;
  onScapegoat: () => void;
}

export const HeatModal: React.FC<Props> = ({
  open,
  state,
  lang,
  myActorId = 'player',
  onClose,
  onGoDark,
  onBreakCover,
  onBurnDossier,
  onScapegoat,
}) => {
  const [confirmScapegoat, setConfirmScapegoat] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmScapegoat(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isAr = lang === 'ar';
  const fx = getHeatEffects(state.heat);
  const ops = getHeatOpsStatus(state, myActorId);

  const tierLabel =
    fx.tier === 'most_wanted'
      ? isAr
        ? 'المطلوب رقم 1 (Most Wanted)'
        : 'Most Wanted'
      : fx.tier === 'hunted'
      ? isAr
        ? 'مُطارد (Hunted)'
        : 'Hunted'
      : fx.tier === 'watched'
      ? isAr
        ? 'تحت المراقبة (Watched)'
        : 'Watched'
      : isAr
      ? 'هادئ (Calm)'
      : 'Calm';

  const tierColor =
    fx.tier === 'most_wanted'
      ? 'text-rose-400'
      : fx.tier === 'hunted'
      ? 'text-amber-400'
      : fx.tier === 'watched'
      ? 'text-sky-400'
      : 'text-emerald-400';

  const handleScapegoatClick = () => {
    if (!ops.scapegoatEligible) return;
    if (!confirmScapegoat) {
      setConfirmScapegoat(true);
      return;
    }
    setConfirmScapegoat(false);
    onScapegoat();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-zinc-950 border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl max-w-xl w-full max-h-[92dvh] flex flex-col shadow-2xl pb-safe-modal text-xs overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-900/85 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-sm text-zinc-100 truncate">
                {isAr
                  ? 'غرفة التمويه ومكافحة المراقبة (Heat Ops)'
                  : 'Counter-Surveillance & Heat Ops'}
              </h2>
              <p className={`text-[11px] font-mono font-bold truncate ${tierColor}`}>
                Heat: {Math.round(state.heat)}% • {tierLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label={isAr ? 'إغلاق' : 'Close'}
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3.5">
          {/* Live Telemetry Grid */}
          <div className="grid grid-cols-3 gap-2 font-mono text-center">
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-500 font-sans">
                {isAr ? 'التبريد الليلي' : 'Daily Cool'}
              </div>
              <div className="text-sm font-black text-emerald-400">
                -{ops.dailyCoolRate}%/d
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-500 font-sans">
                {isAr ? 'مداهمة الليلة' : 'Raid Tonight'}
              </div>
              <div
                className={`text-sm font-black ${
                  ops.tonightRaidChancePct >= 25
                    ? 'text-rose-400'
                    : ops.tonightRaidChancePct > 0
                    ? 'text-amber-300'
                    : 'text-emerald-400'
                }`}
              >
                {ops.tonightRaidChancePct}%
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-500 font-sans">
                {isAr ? 'أرضية ظرفية' : 'Active Floor'}
              </div>
              <div className="text-sm font-black text-sky-300">
                {ops.heatFloor}%
              </div>
            </div>
          </div>

          {/* Active Lay-Low Banner */}
          {ops.layingLowDaysLeft > 0 && (
            <div className="bg-sky-950/45 border border-sky-500/50 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <EyeOff className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-black text-sky-200">
                      {isAr
                        ? `وضع الاختفاء نشط (Go Dark) — متبقي ${ops.layingLowDaysLeft} يوم`
                        : `Laying Low Active (Go Dark) — ${ops.layingLowDaysLeft}d remaining`}
                    </div>
                    <p className="text-[11px] text-zinc-300 mt-0.5 leading-relaxed">
                      {isAr
                        ? 'أنت مختبئ يومًا بيوم: السوق والسفر والمصانع والتقطير مجمدة، بينما تستفيد من -10%/يوم تبريد إضافي و-65% خطر مداهمة، وتقدر تدير البنك والديون والدفتر بحرية.'
                        : 'Running day-by-day: Market, Travel, Assets & Drip are paused while you earn -10%/d extra cooling & -65% raid risk. Bank, Debt, Council & Ledger remain open.'}
                    </p>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onBreakCover}
                className={`w-full min-h-[40px] flex items-center justify-center gap-1.5 text-white rounded-xl font-bold cursor-pointer ${
                  ops.layingLowDaysLeft >= HEAT_OPS_CONFIG.goDarkDays
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-sky-600 hover:bg-sky-500'
                }`}
              >
                <LogOut className="w-3.5 h-3.5" />
                {ops.layingLowDaysLeft >= HEAT_OPS_CONFIG.goDarkDays
                  ? isAr
                    ? `إلغاء الاختفاء اليوم (يتراجع عن تبريد -${HEAT_OPS_CONFIG.goDarkImmediateCool}%)`
                    : `Abort Lay-Low Same Day (Reverts -${HEAT_OPS_CONFIG.goDarkImmediateCool}% Cool)`
                  : isAr
                  ? 'كسر الاختفاء والعودة للشارع الآن (الاحتفاظ بالتبريد)'
                  : 'Break Cover Early & Return to Streets (Keep Cooling)'}
              </button>
            </div>
          )}

          {/* Option 1: Go Dark (Safe House Lay-Low) */}
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/35 flex items-center justify-center shrink-0">
                  <EyeOff className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-sm text-sky-300">
                    {isAr
                      ? `1. الاختفاء في المخبأ السري (Go Dark • ${HEAT_OPS_CONFIG.goDarkDays} أيام)`
                      : `1. Go Dark in Safe House (${HEAT_OPS_CONFIG.goDarkDays}-Day Lay-Low)`}
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">
                    {isAr
                      ? `تبريد فوري -${HEAT_OPS_CONFIG.goDarkImmediateCool}% + تبريد يومي -${HEAT_OPS_CONFIG.goDarkDailyCool}%/يوم + خفض خطر المداهمة -65%. تعيشها يومًا بيوم مع إمكانية الخروج المبكر.`
                      : `Instant -${HEAT_OPS_CONFIG.goDarkImmediateCool}% Heat + -${HEAT_OPS_CONFIG.goDarkDailyCool}%/day bonus cooling + -65% raid odds. Runs day-by-day with early exit anytime.`}
                  </p>
                </div>
              </div>
              <span className="font-mono font-bold text-emerald-400 shrink-0">
                -{HEAT_OPS_CONFIG.goDarkImmediateCool}% / -{HEAT_OPS_CONFIG.goDarkDailyCool}%d
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-zinc-400 bg-zinc-950 border border-zinc-800/80 rounded-lg px-2.5 py-1.5">
              <span>
                {isAr
                  ? `التكلفة: $${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/يوم • تجميد السوق/السفر/المصانع`
                  : `Upkeep: $${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/d • Pauses Market/Travel/Assets`}
              </span>
              <span>
                {isAr
                  ? `انتظار: ${HEAT_OPS_CONFIG.goDarkCooldownDays}ي`
                  : `CD: ${HEAT_OPS_CONFIG.goDarkCooldownDays}d`}
              </span>
            </div>

            <button
              type="button"
              data-tour="heat-godark-btn"
              disabled={!ops.goDarkEligible}
              onClick={onGoDark}
              className="w-full min-h-[40px] bg-sky-600/25 hover:bg-sky-600/40 disabled:opacity-35 text-sky-200 border border-sky-500/45 rounded-xl font-bold cursor-pointer transition"
            >
              {ops.goDarkEligible
                ? isAr
                  ? 'الدخول في وضع الاختفاء الآن'
                  : 'Enter Safe House Lay-Low'
                : isAr
                ? ops.goDarkLockAr
                : ops.goDarkLockEn}
            </button>
          </div>

          {/* Option 2: Burn the Dossier (Federal Fixer) */}
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/35 flex items-center justify-center shrink-0">
                  <FileWarning className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-sm text-amber-300">
                    {isAr
                      ? '2. طمس الملفات الفيدرالية (Burn the Dossier)'
                      : '2. Burn the Federal Dossier (Fixer Channel)'}
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">
                    {isAr
                      ? `خفض فوري -${HEAT_OPS_CONFIG.dossierCool}% بدون خسارة أيام، لكنه يُدفع من الكاش النظيف/الجاري فقط ويرفع الشك المالي +${HEAT_OPS_CONFIG.dossierSuspicionGain}% ويتضاعف سعره عند التكرار.`
                      : `Instant -${HEAT_OPS_CONFIG.dossierCool}% Heat with zero days lost. Paid strictly in Clean Cash / Checking, adds +${HEAT_OPS_CONFIG.dossierSuspicionGain}% Audit Suspicion, and escalates if repeated within 15d.`}
                  </p>
                </div>
              </div>
              <div className="text-end font-mono shrink-0">
                <div className="font-bold text-emerald-400">-{HEAT_OPS_CONFIG.dossierCool}%</div>
                <div className="text-[11px] text-amber-300 font-bold">
                  ${ops.dossierCost.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-zinc-400 bg-zinc-950 border border-zinc-800/80 rounded-lg px-2.5 py-1.5">
              <span>
                {isAr
                  ? `النظيف المتاح: $${ops.dossierCleanAvailable.toLocaleString()} • +${HEAT_OPS_CONFIG.dossierSuspicionGain}% شك`
                  : `Clean Avail: $${ops.dossierCleanAvailable.toLocaleString()} • +${HEAT_OPS_CONFIG.dossierSuspicionGain}% Susp`}
              </span>
              <span>
                {ops.dossierEscalationLevel > 0
                  ? isAr
                    ? `تضاعف ${ops.dossierEscalationLevel}× • انتظار ${HEAT_OPS_CONFIG.dossierCooldownDays}ي`
                    : `Escalated ${ops.dossierEscalationLevel}× • CD ${HEAT_OPS_CONFIG.dossierCooldownDays}d`
                  : isAr
                  ? `انتظار: ${HEAT_OPS_CONFIG.dossierCooldownDays}ي`
                  : `CD: ${HEAT_OPS_CONFIG.dossierCooldownDays}d`}
              </span>
            </div>

            <button
              type="button"
              disabled={!ops.dossierEligible}
              onClick={onBurnDossier}
              className="w-full min-h-[40px] bg-amber-600/25 hover:bg-amber-600/40 disabled:opacity-35 text-amber-200 border border-amber-500/45 rounded-xl font-bold cursor-pointer transition"
            >
              {ops.dossierEligible
                ? isAr
                  ? `دفع $${ops.dossierCost.toLocaleString()} وطمس الملفات الآن`
                  : `Pay $${ops.dossierCost.toLocaleString()} & Burn Dossier`
                : isAr
                ? ops.dossierLockAr
                : ops.dossierLockEn}
            </button>
          </div>

          {/* Option 3: Preemptive Scapegoat */}
          <div className="bg-zinc-900/90 border border-rose-500/30 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-400 border border-rose-500/40 flex items-center justify-center shrink-0">
                  <UserMinus className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-sm text-rose-300">
                    {isAr
                      ? '3. كبش فداء استباقي (Preemptive Scapegoat)'
                      : '3. Preemptive Scapegoat (Sacrifice Cell & Cargo)'}
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">
                    {isAr
                      ? `أكبر هبوط فوري (-${HEAT_OPS_CONFIG.scapegoatCool}% Heat) عند الطوارئ القصوى (85%–100%) عبر تسليم كوادر رتبة 2+/3+ وشحنة أدلة من جيبك.`
                      : `Steepest instant drop (-${HEAT_OPS_CONFIG.scapegoatCool}% Heat) for 85%–100% emergencies by turning over Rank 2+/3+ operatives and pocket cargo evidence.`}
                  </p>
                </div>
              </div>
              <span className="font-mono font-black text-emerald-400 shrink-0">
                -{HEAT_OPS_CONFIG.scapegoatCool}%
              </span>
            </div>

            <div className="flex items-start gap-1.5 text-[10px] font-mono text-rose-200/90 bg-rose-950/30 border border-rose-500/35 rounded-lg px-2.5 py-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
              <span>
                {isAr ? ops.scapegoatSummaryAr : ops.scapegoatSummaryEn} •{' '}
                {isAr
                  ? `انتظار ${HEAT_OPS_CONFIG.scapegoatCooldownDays}ي`
                  : `CD ${HEAT_OPS_CONFIG.scapegoatCooldownDays}d`}
              </span>
            </div>

            <button
              type="button"
              disabled={!ops.scapegoatEligible}
              onClick={handleScapegoatClick}
              className={`w-full min-h-[40px] rounded-xl font-bold cursor-pointer transition disabled:opacity-35 border ${
                confirmScapegoat
                  ? 'bg-rose-600 text-white border-rose-400 animate-pulse'
                  : 'bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border-rose-500/45'
              }`}
            >
              {!ops.scapegoatEligible
                ? isAr
                  ? ops.scapegoatLockAr
                  : ops.scapegoatLockEn
                : confirmScapegoat
                ? isAr
                  ? 'تأكيد نهائي؟ ستفقد الكوادر والبضاعة و-20 ولاء و-35 RP!'
                  : 'Final Confirm? Permanently sacrifices crew, cargo, -20 Loyalty & -35 RP!'
                : isAr
                ? 'تنفيذ صفقة كبش الفداء الاستباقي'
                : 'Execute Preemptive Scapegoat'}
            </button>
          </div>

          {ops.heatFloor > 0 && (
            <div className="flex items-center gap-1.5 text-[10px] text-zinc-400 px-1">
              <ShieldAlert className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>
                {isAr
                  ? `ملاحظة: بسبب حجم ثروتك ($1M+)، لا يمكن لأي إجراء خفض الحرارة تحت الأرضية الدائمة (${ops.heatFloor}%).`
                  : `Note: Due to your millionaire profile ($1M+), no countermeasure can drop Heat below your permanent floor (${ops.heatFloor}%).`}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
