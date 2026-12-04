import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  EyeOff,
  FileWarning,
  Flame,
  FolderLock,
  LogOut,
  Radio,
  Scale,
  ShieldAlert,
  Siren,
  Skull,
  Star,
  UserMinus,
  X,
} from 'lucide-react';
import { getHeatEffects } from '../engine/market';
import { HEAT_OPS_CONFIG, getHeatOpsStatus } from '../engine/heatOps';
import {
  LAW_AGENCIES,
  LAW_PERKS,
  WANTED_CONFIG,
  WANTED_MAX_POINTS,
  getAgencySuppression,
  getBlackmailPreview,
  getDirectThreatPreview,
  getGatherIntelCost,
  getPlayerWantedStars,
  getWantedAgencyLabel,
  normalizeWantedState,
} from '../engine/wanted';
import {
  BlackmailMode,
  GameState,
  Lang,
  LawAgencyId,
  LawPerkId,
} from '../engine/types';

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
  onBuyLawPerk?: (perkId: LawPerkId) => void;
  onGatherIntel?: (agency: LawAgencyId) => void;
  onBlackmail?: (fileId: string, mode: BlackmailMode) => void;
  onDirectThreat?: (agency: LawAgencyId) => void;
  onOpenLawSection?: () => void;
}

type LawSubTab = 'tactical' | 'wanted' | 'leverage';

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
  onBuyLawPerk,
  onGatherIntel,
  onBlackmail,
  onDirectThreat,
  onOpenLawSection,
}) => {
  const [confirmScapegoat, setConfirmScapegoat] = useState(false);
  const [subTab, setSubTab] = useState<LawSubTab>('tactical');

  useEffect(() => {
    if (!open) return;
    setConfirmScapegoat(false);
    setSubTab('tactical');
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
  const wanted = normalizeWantedState(state.wanted);
  const stars = getPlayerWantedStars(state);
  const agencyLabel = getWantedAgencyLabel(stars);
  const totalFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const isBlocked = Boolean(
    state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending
  );
  const intelCdLeft = Math.max(0, (wanted.intelCooldownUntil ?? 1) - state.day);
  const blackmailCdLeft = Math.max(0, (wanted.blackmailCooldownUntil ?? 1) - state.day);
  const threatCdLeft = Math.max(0, (wanted.threatCooldownUntil ?? 1) - state.day);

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
      <div className="bg-zinc-950 border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[92dvh] flex flex-col shadow-2xl pb-safe-modal text-xs overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-900/85 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
              <Scale className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-sm text-zinc-100 truncate">
                {isAr
                  ? 'قسم الجهات القانونية ومكافحة المراقبة'
                  : 'Law Enforcement Hub & Counter-Surveillance'}
              </h2>
              <p className={`text-[11px] font-mono font-bold truncate ${tierColor}`}>
                Heat: {Math.round(state.heat)}% ({tierLabel}) • Wanted: {stars}★ ({wanted.points} WP)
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

        {onOpenLawSection && (
          <div className="px-4 py-2 bg-zinc-900/60 border-b border-zinc-800/80 flex items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] text-zinc-400 truncate">
              {isAr
                ? 'أصبح للجهات القانونية والمطلوبية قسم مستقل بالكامل.'
                : 'Law Enforcement & Wanted Dossier now has its own full section.'}
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLawSection();
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold text-[11px] cursor-pointer shrink-0 transition"
            >
              {isAr ? 'فتح قسم القانون ←' : 'Open Law Tab →'}
            </button>
          </div>
        )}

        {/* Sub-Tab Switcher */}
        <div className="grid grid-cols-3 gap-1.5 px-4 pt-3 pb-2 border-b border-zinc-800/80 bg-zinc-950 shrink-0">
          {(
            [
              {
                id: 'tactical',
                icon: Flame,
                ar: 'الحرارة الميدانية',
                en: 'Tactical Heat',
              },
              {
                id: 'wanted',
                icon: Siren,
                ar: `المطلوبية (${stars}★)`,
                en: `Wanted (${stars}★)`,
              },
              {
                id: 'leverage',
                icon: FolderLock,
                ar: `الابتزاز والتهديد (${wanted.leverageFiles.length})`,
                en: `Blackmail & Threats (${wanted.leverageFiles.length})`,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`min-h-[36px] flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg border font-bold text-[11px] cursor-pointer transition ${
                  active
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/60'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:bg-zinc-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isAr ? t.ar : t.en}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3.5">
          {/* ================= TAB 1: TACTICAL HEAT ================= */}
          {subTab === 'tactical' && (
            <>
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
                      <p className="text-[11px] text-zinc-300 mt-0.5 leading-relaxed">
                        {isAr
                          ? 'أنت مختبئ يومًا بيوم: السوق والسفر والمصانع مجمدة، بينما تستفيد من -10%/يوم تبريد إضافي و-65% خطر مداهمة حتى 0% بالكامل.'
                          : 'Running day-by-day: Market, Travel & Assets are paused while earning -10%/d extra cooling & -65% raid risk all the way down to 0%.'}
                      </p>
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
                      <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">
                        {isAr
                          ? `تبريد فوري -${HEAT_OPS_CONFIG.goDarkImmediateCool}% + -${HEAT_OPS_CONFIG.goDarkDailyCool}%/يوم حتى 0% + تلاشي أسرع بمرتين لأرضية الاشتباك.`
                          : `Instant -${HEAT_OPS_CONFIG.goDarkImmediateCool}% + -${HEAT_OPS_CONFIG.goDarkDailyCool}%/d down to 0%, and 2× faster Post-Firefight Aftermath decay.`}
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
                          ? `خفض ضخم -${HEAT_OPS_CONFIG.scapegoatCool}% Heat و-${WANTED_CONFIG.scapegoatWantedReduction} WP، مقابل تسليم كوادر R2+/R3+ وبضاعة وميل -18 نحو The Infamous.`
                          : `Massive -${HEAT_OPS_CONFIG.scapegoatCool}% Heat & -${WANTED_CONFIG.scapegoatWantedReduction} WP by sacrificing R2+/R3+ crew + pocket cargo (-18 Infamous shift).`}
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
            </>
          )}

          {/* ================= TAB 2: WANTED LEVEL, AGENCIES & LAW PERKS ================= */}
          {subTab === 'wanted' && (
            <>
              {/* Institutional Wanted Status Card */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`w-4 h-4 ${
                            n <= stars
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-zinc-700'
                          }`}
                        />
                      ))}
                      <span className="font-mono font-black text-sm text-amber-300 ms-1">
                        {wanted.points} / {WANTED_MAX_POINTS} WP
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-300 mt-1">
                      {isAr ? agencyLabel.nameAr : agencyLabel.nameEn}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded-full border ${
                      wanted.identified
                        ? 'bg-rose-950/70 text-rose-300 border-rose-500/50'
                        : 'bg-emerald-950/70 text-emerald-300 border-emerald-500/50'
                    }`}
                  >
                    {wanted.identified
                      ? isAr
                        ? `هوية موثّقة (${wanted.timesArrested} قبض)`
                        : `IDENTIFIED (${wanted.timesArrested} arrests)`
                      : isAr
                      ? 'شبح غير مُعرّف (سقف 1★)'
                      : 'UNIDENTIFIED GHOST (1★ CAP)'}
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="h-2 bg-zinc-950 border border-zinc-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      stars >= 4
                        ? 'bg-rose-500'
                        : stars >= 2
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, (wanted.points / WANTED_MAX_POINTS) * 100)}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[10px] font-mono text-zinc-400">
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2">
                    <div>{isAr ? 'حساسية الحرارة' : 'Heat Sensitivity'}</div>
                    <div className="text-amber-300 font-bold text-xs">
                      {(1 + stars * 0.12).toFixed(2)}×
                    </div>
                  </div>
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2">
                    <div>{isAr ? 'تجميد القضية (Cold Case)' : 'Cold-Case Streak'}</div>
                    <div className="text-emerald-400 font-bold text-xs">
                      {wanted.calmStreakDays}d / {WANTED_CONFIG.coldCaseStartDays}d
                      {state.gang.hasLawyer ? ' (2×)' : ''}
                    </div>
                  </div>
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2 col-span-2 sm:col-span-1">
                    <div>{isAr ? 'مراقبة المطارات (3★+)' : 'Airport Watchlist'}</div>
                    <div
                      className={`font-bold text-xs ${
                        stars >= 3 && !state.gang.hasFakePassport
                          ? 'text-rose-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {stars >= 3
                        ? state.gang.hasFakePassport
                          ? isAr
                            ? 'متجاوز (جواز مزوّر)'
                            : 'Bypassed (Passport)'
                          : isAr
                          ? 'محظور دوليًا'
                          : 'NO-FLY ACTIVE'
                        : isAr
                        ? 'مفتوح'
                        : 'Clear'}
                    </div>
                  </div>
                </div>
              </div>

              {/* 4 Active Law Enforcement Agencies */}
              <div className="space-y-2">
                <div className="font-bold text-zinc-200 text-xs">
                  {isAr ? 'الجهات القانونية الأربع وحالة الاختراق' : 'The 4 Law Agencies & Active Moles'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {LAW_AGENCIES.map((ag) => {
                    const supp = getAgencySuppression(state, ag.id);
                    const comp = wanted.compromisedOfficials.find(
                      (c) => c.agency === ag.id && c.untilDay > state.day
                    );
                    return (
                      <div
                        key={ag.id}
                        className={`bg-zinc-900/90 border rounded-xl p-3 space-y-1 ${
                          supp > 0 ? 'border-emerald-500/50' : 'border-zinc-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-zinc-100">
                            {isAr ? ag.nameAr : ag.nameEn}
                          </span>
                          {supp > 0 && comp && (
                            <span className="text-[10px] font-mono bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded">
                              -{Math.round(supp * 100)}% ({comp.untilDay - state.day}d)
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          {isAr ? ag.jurisdictionAr : ag.jurisdictionEn}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3 Law Enforcement Perks */}
              <div className="space-y-2">
                <div className="font-bold text-amber-300 text-xs flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" />
                  {isAr ? 'أدوات ومزايا الابتزاز والتهديد (Law Perks)' : 'Blackmail & Threat Perks'}
                </div>
                <div className="space-y-2">
                  {(Object.keys(LAW_PERKS) as LawPerkId[]).map((pid) => {
                    const perk = LAW_PERKS[pid];
                    const owned =
                      (pid === 'wiretap' && Boolean(wanted.hasWiretapNetwork)) ||
                      (pid === 'fixer' && Boolean(wanted.hasMediaFixer)) ||
                      (pid === 'iron_nerve' && Boolean(wanted.hasIronNerve));
                    const canBuy = !owned && !isBlocked && totalFunds >= perk.cost && Boolean(onBuyLawPerk);
                    return (
                      <div
                        key={pid}
                        className={`bg-zinc-900 border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          owned ? 'border-emerald-500/45' : 'border-zinc-800'
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="font-bold text-zinc-100">
                            {isAr ? perk.nameAr : perk.nameEn}
                          </div>
                          <p className="text-[11px] text-zinc-400 leading-relaxed">
                            {isAr ? perk.descAr : perk.descEn}
                          </p>
                        </div>
                        {owned ? (
                          <span className="text-[11px] font-mono font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-500/40 px-2.5 py-1 rounded-lg shrink-0 text-center">
                            {isAr ? '✓ مفعّل' : '✓ ACTIVE'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canBuy}
                            onClick={() => onBuyLawPerk?.(pid)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-600/25 hover:bg-amber-600/40 disabled:opacity-35 text-amber-200 border border-amber-500/45 font-mono font-bold cursor-pointer shrink-0"
                          >
                            ${perk.cost.toLocaleString()}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ================= TAB 3: BLACKMAIL & DIRECT THREATS ================= */}
          {subTab === 'leverage' && (
            <>
              {/* Step 1: Gather Kompromat Files */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-sky-300 flex items-center gap-1.5">
                    <FolderLock className="w-4 h-4" />
                    {isAr ? '1. جمع أوراق الضغط (Gather Kompromat)' : '1. Gather Leverage Files (Kompromat)'}
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {intelCdLeft > 0
                      ? isAr
                        ? `انتظار: ${intelCdLeft}ي`
                        : `CD: ${intelCdLeft}d`
                      : wanted.hasWiretapNetwork
                      ? isAr
                        ? 'تنصّت نشط (T2–T3 • -25%)'
                        : 'Wiretap Active (T2–T3 • -25%)'
                      : isAr
                      ? 'جاهز (T1–T2)'
                      : 'Ready (T1–T2)'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {LAW_AGENCIES.map((ag) => {
                    const cost = getGatherIntelCost(state, ag.id);
                    const canGather =
                      !isBlocked &&
                      intelCdLeft === 0 &&
                      wanted.leverageFiles.length < 12 &&
                      totalFunds >= cost &&
                      Boolean(onGatherIntel);
                    return (
                      <button
                        key={ag.id}
                        type="button"
                        disabled={!canGather}
                        onClick={() => onGatherIntel?.(ag.id)}
                        className="min-h-[42px] p-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 disabled:opacity-35 border border-zinc-800 text-start cursor-pointer transition"
                      >
                        <div className="font-bold text-zinc-200 text-[11px] truncate">
                          {isAr ? ag.nameAr : ag.nameEn}
                        </div>
                        <div className="text-[10px] font-mono text-sky-300">
                          ${cost.toLocaleString()}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Execute Blackmail Using Collected Kompromat */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-amber-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" />
                    {isAr
                      ? `2. ملفات الابتزاز المجمّعة (${wanted.leverageFiles.length})`
                      : `2. Collected Blackmail Files (${wanted.leverageFiles.length})`}
                  </div>
                  {blackmailCdLeft > 0 && (
                    <span className="text-[10px] font-mono text-rose-300">
                      {isAr ? `انتظار الابتزاز: ${blackmailCdLeft}ي` : `Blackmail CD: ${blackmailCdLeft}d`}
                    </span>
                  )}
                </div>

                {wanted.leverageFiles.length === 0 ? (
                  <p className="text-[11px] text-zinc-500 italic">
                    {isAr
                      ? 'لا توجد ملفات ضغط حاليًا. اجمع ملفًا على أي جهة قانونية بالأعلى لتنفيذ الابتزاز.'
                      : 'No leverage files yet. Gather intel on any agency above to unlock Blackmail.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {wanted.leverageFiles.map((file) => {
                      const prev = getBlackmailPreview(state, file, myActorId);
                      const canUse = !isBlocked && blackmailCdLeft === 0 && Boolean(onBlackmail);
                      return (
                        <div
                          key={file.id}
                          className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <span className="text-[10px] font-mono bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded me-1.5">
                                T{file.tier}
                              </span>
                              <span className="font-bold text-zinc-200">
                                {isAr ? file.labelAr : file.labelEn}
                              </span>
                            </div>
                            <span className="font-mono font-bold text-emerald-400 text-[11px]">
                              {prev.successChancePct}%
                            </span>
                          </div>
                          <div className="text-[10px] text-zinc-400 font-mono">
                            {isAr
                              ? `فشل: +${prev.failHeatGain}% Heat / +${prev.failWpGain} WP • شك: +${prev.suspicionGain}%${prev.jurisdictionScalePct < 100 ? ` • اختصاص ${prev.jurisdictionScalePct}%` : ''}`
                              : `Fail: +${prev.failHeatGain}% Heat / +${prev.failWpGain} WP • Susp: +${prev.suspicionGain}%${prev.jurisdictionScalePct < 100 ? ` • Juris. ${prev.jurisdictionScalePct}%` : ''}`}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              disabled={!canUse}
                              onClick={() => onBlackmail?.(file.id, 'expunge')}
                              className="min-h-[36px] px-2 py-1 rounded-lg bg-amber-600/25 hover:bg-amber-600/40 disabled:opacity-35 text-amber-200 border border-amber-500/45 font-bold text-[10px] cursor-pointer"
                            >
                              {isAr
                                ? `شطب (-${prev.wpReductionExpunge} WP / -${prev.heatReductionExpunge}% Heat)`
                                : `Expunge (-${prev.wpReductionExpunge} WP / -${prev.heatReductionExpunge}% Heat)`}
                            </button>
                            <button
                              type="button"
                              disabled={!canUse}
                              onClick={() => onBlackmail?.(file.id, 'compromise')}
                              className="min-h-[36px] px-2 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-35 text-emerald-200 border border-emerald-500/45 font-bold text-[10px] cursor-pointer"
                            >
                              {isAr
                                ? `اختراق 15ي (-${prev.compromiseStrengthPct}% ضغط)`
                                : `Compromise 15d (-${prev.compromiseStrengthPct}%)`}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Step 3: Direct Threats & Intimidation */}
              <div className="bg-zinc-900 border border-rose-500/30 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-rose-300 flex items-center gap-1.5">
                    <Skull className="w-4 h-4" />
                    {isAr ? '3. التهديد والترهيب المباشر (Direct Threats)' : '3. Direct Threats & Intimidation'}
                  </div>
                  {threatCdLeft > 0 && (
                    <span className="text-[10px] font-mono text-rose-300">
                      {isAr ? `انتظار: ${threatCdLeft}ي` : `CD: ${threatCdLeft}d`}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400">
                  {isAr
                    ? 'يعتمد على سمعة The Infamous وقوة عصابتك. فعّال ضد الشرطة والجمارك، لكنه خطير جدًا ضد الـ FBI والإنتربول.'
                    : 'Powered by The Infamous reputation & gang firepower. Strong vs Local PD/Customs, high backlash risk vs FBI/Interpol.'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {LAW_AGENCIES.map((ag) => {
                    const prev = getDirectThreatPreview(state, ag.id);
                    return (
                      <button
                        key={ag.id}
                        type="button"
                        disabled={!prev.eligible || !onDirectThreat}
                        onClick={() => onDirectThreat?.(ag.id)}
                        className="p-2.5 rounded-lg bg-zinc-950 hover:bg-rose-950/40 disabled:opacity-35 border border-rose-500/30 text-start cursor-pointer transition space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-zinc-200 text-[11px]">
                            {isAr ? ag.nameAr : ag.nameEn}
                          </span>
                          <span
                            className={`font-mono font-bold text-[11px] ${
                              prev.successChancePct >= 65
                                ? 'text-emerald-400'
                                : prev.successChancePct >= 40
                                ? 'text-amber-300'
                                : 'text-rose-400'
                            }`}
                          >
                            {prev.successChancePct}%
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-zinc-400">
                          {isAr
                            ? `نجاح: -${prev.wpReduction} WP • فشل: +${prev.failHeatGain}% Heat / +${prev.failWpGain} WP`
                            : `Win: -${prev.wpReduction} WP • Fail: +${prev.failHeatGain}% Heat / +${prev.failWpGain} WP`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
