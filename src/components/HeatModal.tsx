import React, { useState } from 'react';
import {
  AlertTriangle,
  EyeOff,
  FileWarning,
  Flame,
  LogOut,
  Scale,
  UserMinus,
} from 'lucide-react';
import { getHeatAlertTier, getHeatCautionThreshold, isHeatApex } from '../engine/alerts';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { HEAT_OPS_CONFIG, getEffectiveGoDarkDailyCool, getHeatOpsStatus } from '../engine/heatOps';
import { WANTED_CONFIG, getPlayerWantedStars, normalizeWantedState } from '../engine/wanted';
import { GameState, Lang } from '../engine/types';
import { ModalShell } from './ui';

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
  onOpenLawSection?: () => void;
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
  onOpenLawSection,
}) => {
  const [confirmScapegoat, setConfirmScapegoat] = useState(false);

  if (!open) return null;

  const isAr = lang === 'ar';
  const ops = getHeatOpsStatus(state, myActorId);
  const wanted = normalizeWantedState(state.wanted);
  const stars = getPlayerWantedStars(state);

  const heatTier = getHeatAlertTier(state.heat, state.difficulty || 'medium');
  const cautionMin = getHeatCautionThreshold(state.difficulty || 'medium');
  const raidMin = DIFFICULTY_CONFIGS[state.difficulty || 'medium'].raidHeatThreshold;
  const heatApex = isHeatApex(state.heat);

  const tierLabel =
    heatTier === 'critical' && heatApex
      ? isAr
        ? 'خطر حرج أقصى — مطاردة FBI'
        : 'Critical Apex — Extreme FBI Manhunt'
      : heatTier === 'critical'
      ? isAr
        ? 'خطر حرج (أحمر) — مطاردة FBI'
        : 'Critical (Red) — FBI Manhunt'
      : heatTier === 'danger'
      ? isAr
        ? 'خطر فعلي (برتقالي) — مداهمات شرطة'
        : 'Danger (Orange) — Police Raids Active'
      : heatTier === 'caution'
      ? isAr
        ? 'قلق ومراقبة (أصفر)'
        : 'Caution (Yellow) — Elevated Watch'
      : isAr
      ? 'هادئ (لا يوجد خطر)'
      : 'Calm — No Active Threat';

  const tierColor =
    heatTier === 'critical'
      ? 'text-rose-400'
      : heatTier === 'danger'
      ? 'text-orange-400'
      : heatTier === 'caution'
      ? 'text-yellow-300'
      : 'text-zinc-300';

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
    <ModalShell
      open={open}
      onClose={onClose}
      variant="dialog"
      size="md"
      tone={ops.layingLowDaysLeft > 0 ? 'steel' : heatTier === 'critical' ? 'crimson' : heatTier === 'danger' || heatTier === 'caution' ? 'gold' : 'slate'}
      closeLabel={isAr ? 'إغلاق' : 'Close'}
      eyebrow={isAr ? 'عمليات التمويه والتبريد // HEAT OPS' : 'COUNTER-SURVEILLANCE // HEAT OPS'}
      title={
        isAr
          ? 'غرفة التبريد الميداني السريع'
          : 'Tactical Heat & Counter-Surveillance'
      }
      subtitle={
        <span className={`font-mono font-bold ${tierColor}`}>
          {isAr ? 'الحرارة:' : 'Heat:'} {Math.round(state.heat)}% • {tierLabel}
        </span>
      }
      icon={ops.layingLowDaysLeft > 0 ? <EyeOff className="w-5 h-5" /> : <Flame className="w-5 h-5" />}
    >
          {/* 4-Stage Semantic Heat Ladder Indicator */}
          <div className="rounded-xl bg-black/35 border border-white/[0.08] p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-zinc-400">{isAr ? 'مقياس تدرج الخطر' : '4-Stage Threat Ladder'}</span>
              <span className={`font-black ${tierColor}`}>{Math.round(state.heat)}%</span>
            </div>
            <div className="grid grid-cols-4 gap-1 text-[10px] font-mono text-center">
              <div className={`rounded-lg px-1.5 py-1 border ${heatTier === 'calm' ? 'bg-white/[0.08] border-white/25 text-zinc-100 font-black' : 'bg-zinc-950/60 border-white/[0.05] text-zinc-500'}`}>
                {isAr ? 'هادئ' : 'Calm'} &lt;{cautionMin}%
              </div>
              <div className={`rounded-lg px-1.5 py-1 border ${heatTier === 'caution' ? 'bg-yellow-500/20 border-yellow-400/70 text-yellow-200 font-black' : 'bg-zinc-950/60 border-white/[0.05] text-zinc-500'}`}>
                {isAr ? 'قلق' : 'Yellow'} {cautionMin}%+
              </div>
              <div className={`rounded-lg px-1.5 py-1 border ${heatTier === 'danger' ? 'bg-orange-500/25 border-orange-400/80 text-orange-200 font-black' : 'bg-zinc-950/60 border-white/[0.05] text-zinc-500'}`}>
                {isAr ? 'خطر' : 'Orange'} {raidMin}%+
              </div>
              <div className={`rounded-lg px-1.5 py-1 border ${heatTier === 'critical' ? 'bg-rose-500/25 border-rose-400/80 text-rose-100 font-black' : 'bg-zinc-950/60 border-white/[0.05] text-zinc-500'}`}>
                {isAr ? 'حرج' : 'Red'} 75%+
              </div>
            </div>
          </div>

          {/* Live Telemetry Grid */}
          <div className="grid grid-cols-3 gap-2 font-mono text-center">
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
              <div className="text-[11px] text-zinc-400 font-sans">
                {isAr ? 'التبريد الليلي' : 'Daily Cool'}
              </div>
              <div className="text-sm font-black text-emerald-400">
                -{ops.dailyCoolRate}%/d
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
              <div className="text-[11px] text-zinc-400 font-sans">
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
              <div className="text-[11px] text-zinc-400 font-sans">
                {isAr ? 'أرضية ظرفية' : 'Active Floor'}
              </div>
              <div className="text-sm font-black text-sky-300">
                {ops.heatFloor}%
              </div>
            </div>
          </div>

          {ops.layingLowDaysLeft > 0 && (
            <div className="bg-sky-950/45 border border-sky-500/50 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-start gap-2">
                <EyeOff className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                <div>
                  <div className="font-black text-sky-200">
                    {isAr
                      ? `وضع الاختفاء نشط (Go Dark) — متبقي ${ops.layingLowDaysLeft} يوم`
                      : `Laying Low Active (Go Dark) — ${ops.layingLowDaysLeft}d remaining`}
                  </div>
                  {(() => {
                    const effGoDarkCool = Number(
                      (
                        getEffectiveGoDarkDailyCool(state) *
                        (DIFFICULTY_CONFIGS[state.difficulty || 'medium']?.heatCoolMult ?? 1)
                      ).toFixed(1)
                    );
                    return (
                      <p className="text-[11px] text-zinc-300 mt-0.5 leading-relaxed">
                        {isAr
                          ? `أنت مختبئ يومًا بيوم: السوق والسفر والمصانع مجمدة، بينما تستفيد من -${effGoDarkCool}%/يوم تبريد إضافي (إجمالي -${ops.dailyCoolRate}%/يوم) و-65% خطر مداهمة.`
                          : `Running day-by-day: Market, Travel & Assets are paused while earning -${effGoDarkCool}%/d extra cooling (total -${ops.dailyCoolRate}%/d) & -65% raid risk.`}
                      </p>
                    );
                  })()}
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
                <LogOut className="w-3.5 h-3.5 rtl:scale-x-[-1]" />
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

          {/* Option 1: Go Dark */}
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
                  {(() => {
                    const scaledGoDarkCool = Number(
                      (
                        getEffectiveGoDarkDailyCool(state) *
                        (DIFFICULTY_CONFIGS[state.difficulty || 'medium']?.heatCoolMult ?? 1)
                      ).toFixed(1)
                    );
                    return (
                      <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">
                        {isAr
                          ? `تبريد فوري -${HEAT_OPS_CONFIG.goDarkImmediateCool}% + -${scaledGoDarkCool}%/يوم حتى 0% + تلاشي أسرع بمرتين لأرضية الاشتباك.`
                          : `Instant -${HEAT_OPS_CONFIG.goDarkImmediateCool}% + -${scaledGoDarkCool}%/d down to 0%, and 2× faster Post-Firefight Aftermath decay.`}
                      </p>
                    );
                  })()}
                </div>
              </div>
              <span className="font-mono font-bold text-emerald-400 shrink-0">
                -{HEAT_OPS_CONFIG.goDarkImmediateCool}% / -{Number((getEffectiveGoDarkDailyCool(state) * (DIFFICULTY_CONFIGS[state.difficulty || 'medium']?.heatCoolMult ?? 1)).toFixed(1))}%d
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-zinc-400 bg-zinc-950 border border-zinc-800/80 rounded-lg px-2.5 py-1.5">
              <span>
                {isAr
                  ? `التكلفة: $${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/يوم • تجميد السوق/السفر/المصانع`
                  : `Upkeep: $${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/d • Pauses Market/Travel/Assets`}
              </span>
              <span>
                {isAr ? `انتظار: ${HEAT_OPS_CONFIG.goDarkCooldownDays}ي` : `CD: ${HEAT_OPS_CONFIG.goDarkCooldownDays}d`}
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

          {/* Option 2: Burn the Dossier */}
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
                      : '2. Burn the Federal Dossier (Legal Channel)'}
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">
                    {isAr
                      ? `خفض فوري -${HEAT_OPS_CONFIG.dossierCool}% Heat و-${WANTED_CONFIG.dossierWantedReduction} WP (مع خصم المحامي -25%)، يُدفع بالكاش النظيف/الجاري فقط.`
                      : `Instant -${HEAT_OPS_CONFIG.dossierCool}% Heat & -${WANTED_CONFIG.dossierWantedReduction} Wanted Points (with -25% Lawyer perk discount). Paid in Clean/Checking only.`}
                  </p>
                </div>
              </div>
              <div className="text-end font-mono shrink-0">
                <div className="font-bold text-emerald-400">
                  -{HEAT_OPS_CONFIG.dossierCool}% / -{WANTED_CONFIG.dossierWantedReduction}WP
                </div>
                <div className="text-[11px] text-amber-300 font-bold">
                  ${ops.dossierCost.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-zinc-400 bg-zinc-950 border border-zinc-800/80 rounded-lg px-2.5 py-1.5">
              <span>
                {isAr
                  ? `المتوفر نظيف/جاري: $${ops.dossierCleanAvailable.toLocaleString()} • +${HEAT_OPS_CONFIG.dossierSuspicionGain}% شك`
                  : `Clean/Checking: $${ops.dossierCleanAvailable.toLocaleString()} • +${HEAT_OPS_CONFIG.dossierSuspicionGain}% Suspicion`}
              </span>
              <span>
                {isAr
                  ? `انتظار: ${HEAT_OPS_CONFIG.dossierCooldownDays}ي${ops.dossierEscalationLevel > 0 ? ` • تصاعد ×${Math.pow(HEAT_OPS_CONFIG.dossierEscalationMult, Math.min(3, ops.dossierEscalationLevel)).toFixed(1)}` : ''}`
                  : `CD: ${HEAT_OPS_CONFIG.dossierCooldownDays}d${ops.dossierEscalationLevel > 0 ? ` • Esc ×${Math.pow(HEAT_OPS_CONFIG.dossierEscalationMult, Math.min(3, ops.dossierEscalationLevel)).toFixed(1)}` : ''}`}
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
                  ? `طمس الملفات الآن (-$${ops.dossierCost.toLocaleString()})`
                  : `Burn Dossier Now (-$${ops.dossierCost.toLocaleString()})`
                : isAr
                ? ops.dossierLockAr
                : ops.dossierLockEn}
            </button>
          </div>

          {/* Option 3: Preemptive Scapegoat */}
          <div className="bg-zinc-900/90 border border-rose-500/30 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/40 flex items-center justify-center shrink-0">
                  <UserMinus className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-sm text-rose-300">
                    {isAr
                      ? '3. كبش فداء استباقي (Preemptive Scapegoat)'
                      : '3. Preemptive Scapegoat (Sacrifice Crew)'}
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">
                    {isAr
                      ? `خفض ضخم -${HEAT_OPS_CONFIG.scapegoatCool}% Heat و-${WANTED_CONFIG.scapegoatWantedReduction} WP، مقابل تسليم كوادر R2+/R3+ وبضاعة وميل -145 Infamy UP.`
                      : `Massive -${HEAT_OPS_CONFIG.scapegoatCool}% Heat & -${WANTED_CONFIG.scapegoatWantedReduction} WP by sacrificing R2+/R3+ crew + pocket cargo (-145 Infamy UP).`}
                  </p>
                </div>
              </div>
              <span className="font-mono font-bold text-emerald-400 shrink-0">
                -{HEAT_OPS_CONFIG.scapegoatCool}% / -{WANTED_CONFIG.scapegoatWantedReduction}WP
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-zinc-400 bg-zinc-950 border border-zinc-800/80 rounded-lg px-2.5 py-1.5">
              <span>
                {isAr
                  ? `${ops.scapegoatSummaryAr} • -${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} ولاء • -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP`
                  : `${ops.scapegoatSummaryEn} • -${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} Loyalty • -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP`}
              </span>
              <span>
                {isAr ? `انتظار: ${HEAT_OPS_CONFIG.scapegoatCooldownDays}ي` : `CD: ${HEAT_OPS_CONFIG.scapegoatCooldownDays}d`}
              </span>
            </div>

            {confirmScapegoat && (
              <div className="bg-rose-950/60 border border-rose-500/60 rounded-lg p-2.5 flex items-center gap-2 text-rose-200 text-[11px]">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>
                  {isAr
                    ? 'تأكيد نهائي: ستخسر كوادر وبضاعة وولاء بشكل دائم. اضغط مجددًا للتنفيذ.'
                    : 'Final confirmation: Crew, cargo & loyalty will be permanently lost. Click again to execute.'}
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={!ops.scapegoatEligible}
              onClick={handleScapegoatClick}
              className={`w-full min-h-[40px] disabled:opacity-35 rounded-xl font-bold cursor-pointer transition border ${
                confirmScapegoat
                  ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400'
                  : 'bg-rose-600/20 hover:bg-rose-600/35 text-rose-200 border-rose-500/45'
              }`}
            >
              {ops.scapegoatEligible
                ? confirmScapegoat
                  ? isAr
                    ? 'تأكيد التضحية بكبش الفداء الآن'
                    : 'Confirm Preemptive Scapegoat Now'
                  : isAr
                  ? 'تنفيذ كبش الفداء الاستباقي'
                  : 'Execute Preemptive Scapegoat'
                : isAr
                ? ops.scapegoatLockAr
                : ops.scapegoatLockEn}
            </button>
          </div>

          {/* Clean Handoff Link to Full Institutional Law Enforcement Tab */}
          {onOpenLawSection && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLawSection();
              }}
              className="w-full rounded-xl border border-amber-500/35 bg-amber-950/20 hover:bg-amber-950/35 p-3 flex items-center justify-between gap-2 cursor-pointer transition"
            >
              <div className="flex items-center gap-2 text-start">
                <Scale className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <div className="font-bold text-amber-300 text-[11px]">
                    {isAr
                      ? `قسم الجهات القانونية (${stars}★ • ${wanted.points.toLocaleString()} WP)`
                      : `Law Enforcement Section (${stars}★ • ${wanted.points.toLocaleString()} WP)`}
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    {isAr
                      ? 'الابتزاز، ملفات Kompromat، التهديد المباشر والـ 3 Law Perks'
                      : 'Blackmail, Kompromat Vault, Direct Threats & Law Perks'}
                  </div>
                </div>
              </div>
              <span className="text-amber-300 font-bold text-[11px] shrink-0">
                {isAr ? 'فتح ←' : 'Open →'}
              </span>
            </button>
          )}
    </ModalShell>
  );
};
