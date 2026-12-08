import React, { useEffect, useState } from 'react';
import {
  Flame,
  FolderLock,
  Radio,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Skull,
  Star,
} from 'lucide-react';
import { getHeatOpsStatus } from '../engine/heatOps';
import {
  LAW_AGENCIES,
  LAW_PERKS,
  UNIDENTIFIED_WP_CAP,
  WANTED_CONFIG,
  WANTED_MAX_POINTS,
  WANTED_STAR_THRESHOLDS,
  getAgencySuppression,
  getBlackmailPreview,
  getDirectThreatPreview,
  getGatherIntelCost,
  getWantedAgencyLabel,
  getWantedProgress,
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
  state: GameState;
  lang: Lang;
  myActorId?: string;
  onOpenHeat?: () => void;
  onBuyLawPerk: (perkId: LawPerkId) => void;
  onGatherIntel: (agency: LawAgencyId) => void;
  onBlackmail: (fileId: string, mode: BlackmailMode) => void;
  onDirectThreat: (agency: LawAgencyId) => void;
  navIntent?: { seq: number; subView?: string; focusEntityId?: string };
}

type LawSectionView = 'agencies' | 'vault';

const AGENCY_STAR_BADGE: Record<LawAgencyId, string> = {
  local_pd: '1★',
  customs_dea: '2★',
  fbi: '3★–4★',
  interpol: '5★',
};

const MOLE_EFFECT_LABEL: Record<LawAgencyId, { ar: string; en: string }> = {
  local_pd: {
    ar: 'يخفض احتمال مداهمات الشرطة الليلية ونقاط المطلوبية المحلية',
    en: 'Cuts nightly Police raid odds & Local PD Wanted gain',
  },
  customs_dea: {
    ar: 'يخفض خطر تفتيش الجمارك الدولية ومخاطر عقود حاويات الكارتيل',
    en: 'Cuts international Customs risk & Cartel Bulk ambush risk',
  },
  fbi: {
    ar: 'يخفض احتمال مداهمات الـ FBI الفيدرالية ونقاط المطلوبية الفيدرالية',
    en: 'Cuts Federal FBI raid odds & FBI Wanted gain',
  },
  interpol: {
    ar: 'يتجاوز حظر الطيران الدولي، ويخفض مخاطر ورشاوى الجمارك -45%، ويُضعف المحاكمات الفيدرالية',
    en: 'Bypasses No-Fly Watchlist, cuts intl customs & bribes up to -45%, and weakens Federal Trials',
  },
};

export const LawEnforcementTab: React.FC<Props> = React.memo(({
  state,
  lang,
  myActorId = 'player',
  onOpenHeat,
  onBuyLawPerk,
  onGatherIntel,
  onBlackmail,
  onDirectThreat,
  navIntent,
}) => {
  const isAr = lang === 'ar';
  const [view, setView] = useState<LawSectionView>('agencies');
  const [confirmLawKey, setConfirmLawKey] = useState<string | null>(null);

  useEffect(() => {
    if (!navIntent?.subView) return;
    if (navIntent.subView === 'agencies' || navIntent.subView === 'vault') {
      const target = navIntent.subView;
      const t = window.setTimeout(() => setView(target), 0);
      return () => window.clearTimeout(t);
    }
  }, [navIntent]);

  useEffect(() => {
    if (!confirmLawKey) return;
    const t = setTimeout(() => setConfirmLawKey(null), 4000);
    return () => clearTimeout(t);
  }, [confirmLawKey]);

  const wanted = normalizeWantedState(state.wanted);
  const progress = getWantedProgress(wanted.points);
  const stars = progress.stars;
  const agencyLabel = getWantedAgencyLabel(stars);
  const ops = getHeatOpsStatus(state, myActorId);
  const totalFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const isBlocked = Boolean(
    state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending
  );

  const intelCdLeft = Math.max(0, (wanted.intelCooldownUntil ?? 1) - state.day);
  const blackmailCdLeft = Math.max(0, (wanted.blackmailCooldownUntil ?? 1) - state.day);
  const threatCdLeft = Math.max(0, (wanted.threatCooldownUntil ?? 1) - state.day);
  const activeMoles = LAW_AGENCIES.flatMap((ag) => {
    const supp = getAgencySuppression(state, ag.id);
    const comp = wanted.compromisedOfficials.find(
      (c) => c.agency === ag.id && c.untilDay > state.day
    );
    if (supp <= 0 || !comp) return [];
    return [{ agency: ag, suppPct: Math.round(supp * 100), daysLeft: comp.untilDay - state.day }];
  });
  const activeMolesCount = activeMoles.length;
  const latestLawOutcome = state.pagerLog.find(
    (m) => m.day === state.day && m.id.startsWith('law-')
  );



  return (
    <div className="space-y-4 text-xs">
      {/* ================= CLASSIFIED FEDERAL DOSSIER HERO ================= */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-950 shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
        <div
          className={`pointer-events-none absolute inset-0 ${
            stars >= 4
              ? 'bg-[radial-gradient(ellipse_at_top_right,_rgba(225,29,72,0.18),_transparent_60%)]'
              : stars >= 2
              ? 'bg-[radial-gradient(ellipse_at_top_right,_rgba(245,158,11,0.14),_transparent_60%)]'
              : 'bg-[radial-gradient(ellipse_at_top_right,_rgba(16,185,129,0.10),_transparent_60%)]'
          }`}
        />

        <div className="relative p-4 sm:p-5 space-y-4">
          {/* Header Row */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                  stars >= 3
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    : stars >= 1
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                }`}
              >
                <Scale className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-zinc-400">
                  {isAr ? 'ملف الجهات القانونية والملاحقة' : 'LAW ENFORCEMENT // FEDERAL DOSSIER'}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`w-4 h-4 transition ${
                          n <= stars
                            ? stars >= 4
                              ? 'text-rose-400 fill-rose-400 drop-shadow-[0_0_6px_rgba(244,63,94,0.65)]'
                              : 'text-amber-400 fill-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.55)]'
                            : 'text-zinc-800 fill-zinc-900'
                        }`}
                      />
                    ))}
                  </div>
                  <h2 className="font-black text-base text-zinc-100">
                    {isAr ? agencyLabel.nameAr : agencyLabel.nameEn}
                  </h2>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-[10px] font-mono font-bold tracking-wider px-2.5 py-1 rounded-full border ${
                  wanted.identified
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                }`}
              >
                {wanted.identified ? (
                  <Siren className="w-3 h-3" />
                ) : (
                  <ShieldCheck className="w-3 h-3" />
                )}
                {wanted.identified
                  ? isAr
                    ? `هوية موثّقة • ${wanted.timesArrested} قبض`
                    : `IDENTIFIED • ${wanted.timesArrested} ARRESTS`
                  : isAr
                  ? `شبح غير مُعرّف (سقف ${UNIDENTIFIED_WP_CAP} WP)`
                  : `GHOST • 1★ CAP (${UNIDENTIFIED_WP_CAP} WP)`}
              </span>
            </div>
          </div>

          {/* Escalating Non-Linear Wanted Points Progress Track */}
          <div className="space-y-2 bg-black/40 border border-white/[0.06] rounded-xl p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
              <span className="text-zinc-200 font-bold">
                {progress.points.toLocaleString()} /{' '}
                {(progress.nextStarThreshold ?? WANTED_MAX_POINTS).toLocaleString()} WP
              </span>
              <span className="text-zinc-400">
                {progress.nextStarThreshold
                  ? isAr
                    ? `المتبقي للنجمة ${stars + 1}★: ${progress.wpToNextStar.toLocaleString()} WP`
                    : `${progress.wpToNextStar.toLocaleString()} WP to ${stars + 1}★`
                  : isAr
                  ? 'أقصى مستوى مطلوبية عالمية (5★)'
                  : 'APEX GLOBAL MANHUNT (5★)'}
              </span>
            </div>

            <div className="relative h-2.5 rounded-full bg-zinc-900 border border-white/[0.07] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  stars >= 4
                    ? 'bg-gradient-to-r from-amber-500 via-rose-500 to-rose-400'
                    : stars >= 2
                    ? 'bg-gradient-to-r from-amber-600 to-amber-400'
                    : 'bg-gradient-to-r from-emerald-500 to-amber-400'
                }`}
                style={{
                  width: `${Math.min(100, (progress.points / WANTED_MAX_POINTS) * 100)}%`,
                }}
              />
            </div>

            {/* Escalating Star Threshold Legend */}
            <div className="grid grid-cols-5 gap-1 pt-0.5 text-[10px] font-mono text-center">
              {[1, 2, 3, 4, 5].map((st) => {
                const req = WANTED_STAR_THRESHOLDS[st];
                const reached = progress.points >= req;
                return (
                  <div
                    key={st}
                    className={`rounded-md py-1 border ${
                      reached
                        ? st >= 4
                          ? 'bg-rose-500/15 border-rose-500/35 text-rose-300 font-bold'
                          : 'bg-amber-500/15 border-amber-500/35 text-amber-300 font-bold'
                        : 'bg-zinc-900/60 border-white/[0.04] text-zinc-500'
                    }`}
                  >
                    {st}★ • {req.toLocaleString()}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4 Live Law Telemetry KPI Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
            <div className="bg-zinc-900/70 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-500 font-sans">
                {isAr ? 'حساسية الحرارة' : 'Heat Sensitivity'}
              </div>
              <div className="text-sm font-black text-amber-300 mt-0.5">
                {(1 + stars * 0.12).toFixed(2)}×
              </div>
            </div>

            <div className="bg-zinc-900/70 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-500 font-sans">
                {isAr ? 'تبريد الملف (Cold Case)' : 'Cold-Case Streak'}
              </div>
              <div data-coldcase-streak="true" className="text-sm font-black text-emerald-400 mt-0.5">
                {wanted.calmStreakDays >= WANTED_CONFIG.coldCaseStartDays
                  ? isAr
                    ? `نشط (${wanted.calmStreakDays}ي)`
                    : `ACTIVE (${wanted.calmStreakDays}d)`
                  : isAr
                  ? `${wanted.calmStreakDays}/${WANTED_CONFIG.coldCaseStartDays}ي`
                  : `${wanted.calmStreakDays}/${WANTED_CONFIG.coldCaseStartDays}d`}
                {state.gang.hasLawyer ? ' • 2×' : ''}
              </div>
            </div>

            <div className="bg-zinc-900/70 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-500 font-sans">
                {isAr ? 'قائمة المطارات (3★+)' : 'Airport Watchlist'}
              </div>
              <div
                className={`text-sm font-black mt-0.5 ${
                  stars >= 3 && !state.gang.hasFakePassport
                    ? 'text-rose-400'
                    : 'text-emerald-400'
                }`}
              >
                {stars >= 3
                  ? state.gang.hasFakePassport
                    ? isAr
                      ? 'متجاوز'
                      : 'BYPASSED'
                    : isAr
                    ? 'حظر طيران'
                    : 'NO-FLY'
                  : isAr
                  ? 'مفتوح'
                  : 'CLEAR'}
              </div>
            </div>

            <div className="bg-zinc-900/70 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-500 font-sans">
                {isAr ? 'عملاء مُخترَقون' : 'Compromised Moles'}
              </div>
              <div className="text-sm font-black text-sky-300 mt-0.5">
                {activeMolesCount} / {LAW_AGENCIES.length}
              </div>
            </div>
          </div>
        </div>

        {/* Compact Tactical Heat Bridge Strip (Single Source of Truth -> Opens Quick Heat Modal) */}
        {onOpenHeat && (
          <div className="px-4 py-2 border-t border-white/[0.06] bg-black/35 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 font-mono text-zinc-300">
              <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>
                {isAr
                  ? `الحرارة الميدانية: ${Math.round(state.heat)}% • مداهمة الليلة: ${ops.tonightRaidChancePct}% • تبريد: -${ops.dailyCoolRate}%/ي`
                  : `Tactical Heat: ${Math.round(state.heat)}% • Raid Tonight: ${ops.tonightRaidChancePct}% • Cool: -${ops.dailyCoolRate}%/d`}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenHeat}
              className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/35 font-bold cursor-pointer transition"
            >
              {isAr ? 'عمليات التبريد السريع ←' : 'Quick Heat Ops →'}
            </button>
          </div>
        )}

        {/* Segmented Command Deck Switcher (2 Authoritative Institutional Views) */}
        <div className="grid grid-cols-2 border-t border-white/[0.07] bg-zinc-900/60">
          {(
            [
              {
                id: 'agencies',
                icon: Siren,
                ar: 'الجهات القانونية والترهيب',
                en: 'Agencies & Direct Threats',
              },
              {
                id: 'vault',
                icon: FolderLock,
                ar: `خزنة الابتزاز والمزايا (${wanted.leverageFiles.length})`,
                en: `Kompromat Vault & Perks (${wanted.leverageFiles.length})`,
              },
            ] as const
          ).map((seg) => {
            const Icon = seg.icon;
            const active = view === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => setView(seg.id)}
                className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2.5 font-bold text-[11px] cursor-pointer transition border-b-2 ${
                  active
                    ? 'bg-zinc-900 text-amber-300 border-amber-400'
                    : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isAr ? seg.ar : seg.en}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ================= VIEW 1: AGENCIES & DIRECT THREATS ================= */}
      {view === 'agencies' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="text-[11px] text-zinc-400">
              {isAr
                ? 'اجمع ملفات Kompromat لابتزاز المسؤولين بأمان، أو استخدم التهديد المباشر بقوة عصابتك وسمعة Infamy.'
                : 'Gather Kompromat files for surgical blackmail, or issue Direct Threats powered by your gang & Infamy standing.'}
            </span>
            <div className="flex items-center gap-2 font-mono text-[10px]">
              <span className="px-2 py-0.5 rounded bg-zinc-900 border border-white/[0.07] text-sky-300">
                {intelCdLeft > 0
                  ? isAr
                    ? `استخبارات: ${intelCdLeft}ي`
                    : `Intel CD: ${intelCdLeft}d`
                  : isAr
                  ? 'استخبارات: جاهز'
                  : 'Intel: READY'}
              </span>
              <span className="px-2 py-0.5 rounded bg-zinc-900 border border-white/[0.07] text-rose-300">
                {threatCdLeft > 0
                  ? isAr
                    ? `تهديد: ${threatCdLeft}ي`
                    : `Threat CD: ${threatCdLeft}d`
                  : isAr
                  ? 'تهديد: جاهز'
                  : 'Threat: READY'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {LAW_AGENCIES.map((ag) => {
              const supp = getAgencySuppression(state, ag.id);
              const comp = wanted.compromisedOfficials.find(
                (c) => c.agency === ag.id && c.untilDay > state.day
              );
              const gatherCost = getGatherIntelCost(state, ag.id);
              const canGather =
                !isBlocked &&
                intelCdLeft === 0 &&
                wanted.leverageFiles.length < 12 &&
                totalFunds >= gatherCost;
              const threatPrev = getDirectThreatPreview(state, ag.id);

              return (
                <div
                  key={ag.id}
                  className={`rounded-2xl border p-4 space-y-3 bg-zinc-950/90 transition ${
                    supp > 0
                      ? 'border-emerald-500/45 shadow-[0_0_24px_rgba(16,185,129,0.08)]'
                      : 'border-white/[0.08] hover:border-white/[0.14]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          {AGENCY_STAR_BADGE[ag.id]}
                        </span>
                        <h3 className="font-black text-sm text-zinc-100">
                          {isAr ? ag.nameAr : ag.nameEn}
                        </h3>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1">
                        {isAr ? ag.jurisdictionAr : ag.jurisdictionEn}
                      </p>
                    </div>
                    {supp > 0 && comp && (
                      <span className="text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 px-2 py-1 rounded-lg shrink-0">
                        -{Math.round(supp * 100)}% • {comp.untilDay - state.day}{isAr ? 'ي' : 'd'}
                      </span>
                    )}
                  </div>

                  {/* Direct Threat Odds Bar */}
                  <div className="bg-zinc-900/70 border border-white/[0.05] rounded-xl p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-zinc-400">
                        {isAr ? 'احتمال نجاح التهديد المباشر' : 'Direct Threat Success Odds'}
                      </span>
                      <span
                        className={`font-black ${
                          threatPrev.successChancePct >= 65
                            ? 'text-emerald-400'
                            : threatPrev.successChancePct >= 40
                            ? 'text-amber-300'
                            : 'text-rose-400'
                        }`}
                      >
                        {threatPrev.successChancePct}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-950 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          threatPrev.successChancePct >= 65
                            ? 'bg-emerald-500'
                            : threatPrev.successChancePct >= 40
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                        }`}
                        style={{ width: `${threatPrev.successChancePct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
                      <span className="text-emerald-400/90">
                        {isAr ? `نجاح: -${threatPrev.wpReduction} WP` : `Win: -${threatPrev.wpReduction} WP`}
                      </span>
                      <span className="text-rose-400/90">
                        {isAr
                          ? `فشل: +${threatPrev.failHeatGain}% Heat / +${threatPrev.failWpGain} WP`
                          : `Fail: +${threatPrev.failHeatGain}% / +${threatPrev.failWpGain} WP`}
                      </span>
                    </div>
                  </div>

                  {/* Dual Agency Action Buttons */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!canGather}
                      onClick={() => onGatherIntel(ag.id)}
                      className="min-h-[40px] flex flex-col items-center justify-center rounded-xl bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-35 text-sky-200 border border-sky-500/35 px-2 py-1.5 font-bold cursor-pointer transition"
                    >
                      <span className="flex items-center gap-1 text-[11px]">
                        <FolderLock className="w-3.5 h-3.5" />
                        {isAr ? 'جمع ملف ضغط' : 'Gather Intel'}
                      </span>
                      <span className="text-[10px] font-mono text-sky-300">
                        ${gatherCost.toLocaleString()}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={!threatPrev.eligible}
                      onClick={() => {
                        const k = `threat_${ag.id}`;
                        if (confirmLawKey === k) {
                          setConfirmLawKey(null);
                          onDirectThreat(ag.id);
                        } else {
                          setConfirmLawKey(k);
                        }
                      }}
                      className={`min-h-[44px] flex flex-col items-center justify-center rounded-xl disabled:opacity-35 border px-2 py-1.5 font-bold cursor-pointer transition active:scale-[0.98] ${
                        confirmLawKey === `threat_${ag.id}`
                          ? 'bg-rose-600 text-white border-rose-300 ring-2 ring-rose-400/50'
                          : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border-rose-500/35'
                      }`}
                    >
                      <span className="flex items-center gap-1 text-xs">
                        <Skull className="w-3.5 h-3.5" />
                        {confirmLawKey === `threat_${ag.id}`
                          ? isAr
                            ? 'تأكيد التهديد؟'
                            : 'Confirm Threat?'
                          : isAr
                          ? 'تهديد مباشر'
                          : 'Direct Threat'}
                      </span>
                      <span className="text-[10px] font-mono text-rose-300">
                        {(state.heatOps?.layingLowDaysLeft ?? 0) > 0
                          ? isAr
                            ? 'مغلق (اختفاء)'
                            : 'Locked (Go Dark)'
                          : threatPrev.enforcersCount < 1
                          ? isAr
                            ? 'يتطلب مقاتل 1+ بالمدينة'
                            : 'Need 1+ Local Fighter'
                          : threatCdLeft > 0
                          ? `CD ${threatCdLeft}d`
                          : wanted.points <= 0
                          ? isAr
                            ? `${threatPrev.successChancePct}% • غير مستفز (+8% Heat / 7ي)`
                            : `${threatPrev.successChancePct}% • Unprovoked (+8% Heat / 7d)`
                          : `${threatPrev.successChancePct}% • -${threatPrev.wpReduction} WP`}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= VIEW 2: KOMPROMAT VAULT & LAW PERKS ================= */}
      {view === 'vault' && (
        <div className="space-y-4">
          {/* 3 Counter-Intelligence Perks */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 font-black text-amber-300 text-xs uppercase tracking-wider px-1">
              <Radio className="w-3.5 h-3.5" />
              {isAr ? 'البنية الاستخباراتية للنفوذ القانوني (Law Perks)' : 'Counter-Intelligence Infrastructure'}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {(Object.keys(LAW_PERKS) as LawPerkId[]).map((pid) => {
                const perk = LAW_PERKS[pid];
                const owned =
                  (pid === 'wiretap' && Boolean(wanted.hasWiretapNetwork)) ||
                  (pid === 'fixer' && Boolean(wanted.hasMediaFixer)) ||
                  (pid === 'iron_nerve' && Boolean(wanted.hasIronNerve));
                const canBuy = !owned && !isBlocked && totalFunds >= perk.cost;
                return (
                  <div
                    key={pid}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 bg-zinc-950/90 ${
                      owned ? 'border-emerald-500/45' : 'border-white/[0.08]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-zinc-100 text-xs">
                          {isAr ? perk.nameAr : perk.nameEn}
                        </span>
                        {owned && (
                          <span className="text-[9px] font-mono font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-1.5 py-0.5 rounded">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        {isAr ? perk.descAr : perk.descEn}
                      </p>
                    </div>
                    {!owned && (
                      <button
                        type="button"
                        disabled={!canBuy}
                        onClick={() => onBuyLawPerk(pid)}
                        className="w-full min-h-[36px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-35 text-amber-200 border border-amber-500/40 font-mono font-bold cursor-pointer transition"
                      >
                        {isAr ? `تفعيل ($${perk.cost.toLocaleString()})` : `Unlock ($${perk.cost.toLocaleString()})`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Law Operation Outcome Banner (immediate feedback on Mole / Expunge success or backfire) */}
          {latestLawOutcome && (
            <div
              data-law-outcome-banner="true"
              className={`rounded-xl border px-3.5 py-2.5 flex items-center gap-2.5 text-xs ${
                latestLawOutcome.type === 'danger'
                  ? 'bg-rose-950/50 border-rose-500/45 text-rose-100'
                  : 'bg-emerald-950/45 border-emerald-500/45 text-emerald-100'
              }`}
            >
              {latestLawOutcome.type === 'danger' ? (
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <span className="leading-snug font-semibold">
                {isAr ? latestLawOutcome.textAr : latestLawOutcome.textEn}
              </span>
            </div>
          )}

          {/* Active Compromised Moles Roster (Visible right inside Vault so recruited moles never feel "missing"!) */}
          {activeMoles.length > 0 && (
            <div
              data-active-moles-roster="true"
              className="rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-black text-emerald-300 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {isAr
                      ? `عملاؤك المجنَّدون داخل المؤسسات (${activeMoles.length}/${LAW_AGENCIES.length})`
                      : `Active Compromised Moles (${activeMoles.length}/${LAW_AGENCIES.length})`}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-emerald-300/80">
                  {isAr ? 'حماية سلبية نشطة' : 'Passive Protection Active'}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {activeMoles.map(({ agency, suppPct, daysLeft }) => (
                  <div
                    key={agency.id}
                    className="rounded-xl border border-emerald-500/30 bg-zinc-950/90 px-3 py-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-zinc-100 text-xs">
                        {isAr ? agency.nameAr : agency.nameEn}
                      </span>
                      <span className="font-mono text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 shrink-0">
                        -{suppPct}% • {daysLeft}{isAr ? 'ي' : 'd'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-300 leading-snug">
                      {isAr ? MOLE_EFFECT_LABEL[agency.id].ar : MOLE_EFFECT_LABEL[agency.id].en}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Collected Kompromat Dossier Vault */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <div className="font-black text-zinc-200 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                {isAr
                  ? `ملفات الابتزاز المحفوظة (${wanted.leverageFiles.length} / 12)`
                  : `Collected Kompromat Vault (${wanted.leverageFiles.length} / 12)`}
              </div>
              {blackmailCdLeft > 0 && (
                <span className="text-[10px] font-mono text-rose-300 bg-rose-500/10 border border-rose-500/30 px-2 py-0.5 rounded-full">
                  {isAr ? `انتظار الابتزاز: ${blackmailCdLeft}ي` : `Blackmail CD: ${blackmailCdLeft}d`}
                </span>
              )}
            </div>

            {wanted.leverageFiles.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/[0.1] bg-zinc-950/60 p-8 text-center space-y-2">
                <FolderLock className="w-7 h-7 text-zinc-600 mx-auto" />
                <p className="text-zinc-400 font-semibold">
                  {isAr
                    ? 'الخزنة فارغة حاليًا. اذهب لتبويب «الجهات والترهيب» لجمع ملفات Kompromat على المسؤولين.'
                    : 'Your Kompromat Vault is empty. Switch to "Agencies & Threats" to gather dirt on law officials.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {wanted.leverageFiles.map((file) => {
                  const prev = getBlackmailPreview(state, file, myActorId);
                  const canUse = !isBlocked && blackmailCdLeft === 0;
                  const canExpunge = canUse && !(wanted.points <= 0 && state.heat <= 5);
                  return (
                    <div
                      key={file.id}
                      className="rounded-2xl border border-amber-500/30 bg-zinc-950/90 p-3.5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-mono font-black bg-amber-500/20 text-amber-300 border border-amber-500/40 px-1.5 py-0.5 rounded">
                              TIER {file.tier}
                            </span>
                            <span className="text-[10px] font-mono text-zinc-400 uppercase">
                              {file.agency.replace('_', ' ')}
                            </span>
                          </div>
                          <div className="font-bold text-zinc-100 mt-1">
                            {isAr ? file.labelAr : file.labelEn}
                          </div>
                        </div>
                        <span className="font-mono font-black text-emerald-400 text-sm">
                          {prev.successChancePct}%
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono text-zinc-400 bg-zinc-900/70 border border-white/[0.05] rounded-lg px-2.5 py-1.5">
                        <span>
                          {isAr
                            ? `فشل: +${prev.failHeatGain}% Heat / +${prev.failWpGain} WP`
                            : `Fail: +${prev.failHeatGain}% / +${prev.failWpGain} WP`}
                        </span>
                        <span>
                          {isAr ? `شك: +${prev.suspicionGain}%` : `Susp: +${prev.suspicionGain}%`}
                          {prev.jurisdictionScalePct < 100
                            ? isAr
                              ? ` • اختصاص ${prev.jurisdictionScalePct}%`
                              : ` • Juris ${prev.jurisdictionScalePct}%`
                            : ''}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={!canExpunge}
                          onClick={() => {
                            const k = `bm_exp_${file.id}`;
                            if (confirmLawKey === k) {
                              setConfirmLawKey(null);
                              onBlackmail(file.id, 'expunge');
                            } else {
                              setConfirmLawKey(k);
                            }
                          }}
                          className={`min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-xl disabled:opacity-35 border font-bold text-[11px] cursor-pointer transition active:scale-[0.98] ${
                            confirmLawKey === `bm_exp_${file.id}`
                              ? 'bg-amber-500 text-zinc-950 border-amber-200 font-black'
                              : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-500/40'
                          }`}
                        >
                          {confirmLawKey === `bm_exp_${file.id}`
                            ? isAr
                              ? 'تأكيد الشطب؟'
                              : 'Confirm Expunge?'
                            : isAr
                            ? `شطب (-${prev.wpReductionExpunge} WP)`
                            : `Expunge (-${prev.wpReductionExpunge} WP)`}
                        </button>
                        <button
                          type="button"
                          disabled={!canUse}
                          onClick={() => {
                            const k = `bm_mole_${file.id}`;
                            if (confirmLawKey === k) {
                              setConfirmLawKey(null);
                              onBlackmail(file.id, 'compromise');
                            } else {
                              setConfirmLawKey(k);
                            }
                          }}
                          className={`min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-xl disabled:opacity-35 border font-bold text-[11px] cursor-pointer transition active:scale-[0.98] ${
                            confirmLawKey === `bm_mole_${file.id}`
                              ? 'bg-emerald-500 text-zinc-950 border-emerald-200 font-black'
                              : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border-emerald-500/40'
                          }`}
                        >
                          {confirmLawKey === `bm_mole_${file.id}`
                            ? isAr
                              ? 'تأكيد الاختراق؟'
                              : 'Confirm Mole?'
                            : isAr
                            ? `اختراق 15ي (-${prev.compromiseStrengthPct}%)`
                            : `Mole 15d (-${prev.compromiseStrengthPct}%)`}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
