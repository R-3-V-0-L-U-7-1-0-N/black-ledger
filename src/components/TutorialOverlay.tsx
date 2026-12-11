import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  GripHorizontal,
  Lightbulb,
  LogOut,
  RotateCcw,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { Lang } from '../engine/types';
import { useDraggable } from '../hooks/useDraggable';
import { OverlayPortal } from './ui/OverlayPortal';
import {
  TutorialChapter,
  TutorialChapterId,
  TutorialModalId,
  TutorialStep,
  TutorialTabId,
  TutorialUiSnapshot,
} from '../tutorial/types';

export type TutorialPhase = 'briefing' | 'active' | 'summary';

interface Props {
  chapter: TutorialChapter;
  stepIndex: number;
  phase: TutorialPhase;
  lang: Lang;
  ui: TutorialUiSnapshot;
  nextChapterId: TutorialChapterId | null;
  onStartSteps: () => void;
  onNextStep: () => void;
  onPrevStep: () => void;
  onSkipStep: () => void;
  onResetChapter: () => void;
  onStartNextChapter: (nextId: TutorialChapterId) => void;
  onOpenHub: () => void;
  onExitTutorial: () => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const MODAL_OPENER_TARGETS: Record<Exclude<TutorialModalId, null>, string> = {
  ledger: 'topbar-ledger',
  heat: 'topbar-heat',
  cargo: 'topbar-cargo',
  raid: 'raid-options',
  trial: 'topbar-telemetry',
  election: 'topbar-telemetry',
};

const TAB_LABELS: Record<TutorialTabId, { ar: string; en: string }> = {
  market: { ar: 'السوق (Market)', en: 'Market' },
  travel: { ar: 'السفر (Map)', en: 'Travel / Map' },
  assets: { ar: 'الأصول (Assets)', en: 'Assets' },
  bank: { ar: 'البنك (Bank)', en: 'Bank' },
  gang: { ar: 'العصابة (Gang)', en: 'Gang' },
  council: { ar: 'المافيا والمجلس (Mafia)', en: 'Mafia' },
  law: { ar: 'الجهات القانونية (Law)', en: 'Law Enforcement' },
};

const MODAL_LABELS: Record<Exclude<TutorialModalId, null>, { ar: string; en: string }> = {
  ledger: { ar: 'السجل الأسود (Ledger)', en: 'Black Ledger' },
  heat: { ar: 'غرفة التمويه (Heat Ops)', en: 'Heat Ops' },
  cargo: { ar: 'بيان الشحنة (Cargo)', en: 'Cargo Manifest' },
  raid: { ar: 'نافذة المداهمة (Raid)', en: 'Raid Modal' },
  trial: { ar: 'نافذة المحاكمة (Trial)', en: 'Trial Modal' },
  election: { ar: 'نافذة الانتخابات', en: 'Election Modal' },
};

function findVisibleTourElement(tourKey: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>(`[data-tour="${tourKey}"]`)
  );
  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return el;
    }
  }
  return null;
}

export const TutorialOverlay: React.FC<Props> = ({
  chapter,
  stepIndex,
  phase,
  lang,
  ui,
  nextChapterId,
  onStartSteps,
  onNextStep,
  onPrevStep,
  onSkipStep,
  onResetChapter,
  onStartNextChapter,
  onOpenHub,
  onExitTutorial,
}) => {
  const isAr = lang === 'ar';
  const step: TutorialStep | undefined = chapter.steps[stepIndex];
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  });
  const overlayDrag = useDraggable({
    enabled: true,
    resetKey: `${chapter.id}:${phase}:${stepIndex}`,
  });

  // Determine effective highlight target: auto-redirect to required tab or modal opener if not yet open
  const needsTabSwitch = Boolean(
    step?.requiredTab && ui.activeTab !== step.requiredTab && !step.requiredModal
  );
  const needsModalOpen = Boolean(
    step?.requiredModal && ui.openModal !== step.requiredModal
  );

  const effectiveTarget = !step
    ? ''
    : needsModalOpen && step.requiredModal
    ? MODAL_OPENER_TARGETS[step.requiredModal]
    : needsTabSwitch && step.requiredTab
    ? `nav-${step.requiredTab}`
    : step.target;

  const activeRect = phase === 'active' && Boolean(effectiveTarget) ? rect : null;

  // P4-04 UX: Allow pressing Escape to exit Tutorial ONLY when no modal (Cargo/Ledger/Heat) is open on top!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && ui.openModal === null) {
        onExitTutorial();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onExitTutorial, ui.openModal]);

  useEffect(() => {
    if (phase !== 'active' || !effectiveTarget) {
      return;
    }

    let rafId = 0;
    let scrolledOnce = false;

    const measure = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      const el = findVisibleTourElement(effectiveTarget);
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (!scrolledOnce && (r.top < 72 || r.bottom > window.innerHeight - 120)) {
        scrolledOnce = true;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setRect({
        top: Math.max(0, r.top - 6),
        left: Math.max(0, r.left - 6),
        width: r.width + 12,
        height: r.height + 12,
      });
    };

    const scheduleMeasure = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    };

    rafId = requestAnimationFrame(measure);
    const interval = window.setInterval(measure, 350);
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    window.addEventListener('scroll', scheduleMeasure, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      window.clearInterval(interval);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure);
    };
  }, [phase, effectiveTarget, ui.activeTab, ui.openModal, stepIndex]);

  // --- PHASE 1: CHAPTER BRIEFING POPUP ---
  if (phase === 'briefing') {
    return (
      <OverlayPortal>
      <div dir={isAr ? 'rtl' : 'ltr'} className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
        <div
          ref={overlayDrag.setTargetRef}
          style={overlayDrag.dragStyle}
          role="dialog"
          aria-modal="true"
          className="w-full max-w-lg max-h-[88dvh] overflow-y-auto overscroll-contain bg-zinc-950 border border-teal-500/50 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4 text-xs"
        >
          <div
            {...overlayDrag.dragHandleProps}
            title={isAr ? 'اسحب للتحريك' : 'Drag to move (double-click to recenter)'}
            className="flex items-start justify-between gap-3 md:cursor-grab md:active:cursor-grabbing md:select-none"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-teal-500/15 border border-teal-500/40 text-teal-300 flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[10px] font-bold text-teal-300 uppercase tracking-wider">
                  {isAr ? chapter.badgeAr : chapter.badgeEn}
                </div>
                <h2 className="font-black text-base text-zinc-100">
                  {isAr ? chapter.titleAr : chapter.titleEn}
                </h2>
              </div>
            </div>
            <span className="font-mono text-[11px] bg-zinc-900 border border-zinc-800 text-zinc-300 px-2 py-0.5 rounded-lg">
              {chapter.steps.length} {isAr ? 'خطوات' : 'Steps'}
            </span>
          </div>

          <p className="text-zinc-300 leading-relaxed text-[13px]">
            {isAr ? chapter.briefingAr : chapter.briefingEn}
          </p>

          <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3 space-y-1.5 text-[11px] text-zinc-400">
            <div className="font-bold text-zinc-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>{isAr ? 'كيف يعمل التدريب التفاعلي؟' : 'How Interactive Training Works'}</span>
            </div>
            <p>
              {isAr
                ? 'سيتم إضاءة الأزرار المطلوبة مباشرةً على الشاشة مع شروح منبثقة. نفّذ الحركة بيدك للانتقال تلقائيًا للخطوة التالية، أو استخدم زر التخطي/إعادة الفصل في أي وقت. حفظك الحقيقي محمي تمامًا.'
                : 'Required controls highlight live on screen with guided popups. Perform each action to auto-advance, or Skip/Reset anytime. Your real campaign save stays untouched.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onExitTutorial}
              className="min-h-[40px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 font-bold cursor-pointer"
            >
              {isAr ? 'العودة للعبة' : 'Back to Game'}
            </button>
            <button
              type="button"
              onClick={onStartSteps}
              className="min-h-[40px] px-5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-black cursor-pointer shadow"
            >
              {isAr ? 'ابدأ الخطوة الأولى ←' : 'Start Step 1 →'}
            </button>
          </div>
        </div>
      </div>
      </OverlayPortal>
    );
  }

  // --- PHASE 3: CHAPTER MASTERY SUMMARY POPUP ---
  if (phase === 'summary') {
    return (
      <OverlayPortal>
      <div dir={isAr ? 'rtl' : 'ltr'} className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
        <div
          ref={overlayDrag.setTargetRef}
          style={overlayDrag.dragStyle}
          role="dialog"
          aria-modal="true"
          className="w-full max-w-lg max-h-[88dvh] overflow-y-auto overscroll-contain bg-zinc-950 border border-emerald-500/50 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4 text-xs"
        >
          <div
            {...overlayDrag.dragHandleProps}
            title={isAr ? 'اسحب للتحريك' : 'Drag to move (double-click to recenter)'}
            className="flex items-center gap-3 md:cursor-grab md:active:cursor-grabbing md:select-none"
          >
            <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-500/45 text-emerald-300 flex items-center justify-center shrink-0">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[10px] font-bold text-emerald-300 uppercase tracking-wider">
                {isAr ? 'تم إتمام الفصل بنجاح!' : 'CHAPTER COMPLETED!'}
              </div>
              <h2 className="font-black text-base text-zinc-100">
                {isAr ? chapter.titleAr : chapter.titleEn}
              </h2>
            </div>
          </div>

          <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2">
            <div className="font-bold text-amber-300 flex items-center gap-1.5 text-xs">
              <Lightbulb className="w-4 h-4 shrink-0" />
              <span>{isAr ? 'قواعد المحترفين من هذا الفصل:' : 'Pro Takeaways From This Chapter:'}</span>
            </div>
            <ul className="space-y-1.5 text-zinc-300 text-[12px] leading-relaxed">
              {(isAr ? chapter.masteryTakeawaysAr : chapter.masteryTakeawaysEn).map(
                (tip, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{tip}</span>
                  </li>
                )
              )}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onExitTutorial}
                className="min-h-[40px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold cursor-pointer"
              >
                {isAr ? 'العودة لحفظي الحقيقي' : 'Return to My Save'}
              </button>
              <button
                type="button"
                onClick={onOpenHub}
                className="min-h-[40px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 font-semibold cursor-pointer"
              >
                {isAr ? 'كل الفصول' : 'All Chapters'}
              </button>
            </div>

            {nextChapterId && (
              <button
                type="button"
                onClick={() => onStartNextChapter(nextChapterId)}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black cursor-pointer shadow"
              >
                {isAr ? 'الفصل التالي ←' : 'Next Chapter →'}
              </button>
            )}
          </div>
        </div>
      </div>
      </OverlayPortal>
    );
  }

  if (!step) return null;

  // --- PHASE 2: LIVE INTERACTIVE SPOTLIGHT + FLOATING COACHMARK POPOVER ---
  const isCompactViewport = viewport.w < 768 || (viewport.w < 1024 && viewport.h < 540);
  const targetIsLowerBand = Boolean(
    effectiveTarget.startsWith('nav-') ||
      effectiveTarget === 'pager-advance-day' ||
      (activeRect && activeRect.top + activeRect.height / 2 > viewport.h * 0.52)
  );
  // BL-01 / BL-02 Fix: Dock Academy toolbar at bottom on desktop (or when compact target is in TopBar),
  // and flip the compact coachmark card to the TOP whenever targeting bottom nav tabs (Assets/Map/etc.)!
  const dockToolbarAtBottom =
    !isCompactViewport || Boolean(!targetIsLowerBand && activeRect && activeRect.top < 110);
  const cardWidth = Math.min(390, viewport.w - 24);
  const estimatedCardHeight = 250;

  let cardDockPos: 'top' | 'bottom' | 'floating' = 'floating';
  let cardStyle: React.CSSProperties = {};
  if (isCompactViewport || !activeRect) {
    if (isCompactViewport && targetIsLowerBand) {
      cardDockPos = 'top';
      const bottomClearance = activeRect
        ? Math.max(96, viewport.h - activeRect.top + 12)
        : 108;
      cardStyle = {
        position: 'fixed',
        left: '12px',
        right: '12px',
        top: dockToolbarAtBottom ? '10px' : '46px',
        maxWidth: '460px',
        maxHeight: `calc(100dvh - ${bottomClearance + (dockToolbarAtBottom ? 20 : 56)}px)`,
        overflowY: 'auto',
        marginInline: 'auto',
      };
    } else {
      cardDockPos = 'bottom';
      cardStyle = {
        position: 'fixed',
        left: '12px',
        right: '12px',
        bottom: dockToolbarAtBottom ? '52px' : '12px',
        maxWidth: '460px',
        maxHeight: '54dvh',
        overflowY: 'auto',
        marginInline: 'auto',
      };
    }
  } else {
    const spaceBelow = viewport.h - (activeRect.top + activeRect.height);
    const spaceAbove = activeRect.top;
    const clampedLeft = Math.max(
      12,
      Math.min(viewport.w - cardWidth - 12, activeRect.left + activeRect.width / 2 - cardWidth / 2)
    );

    if (spaceBelow >= estimatedCardHeight + 20) {
      cardStyle = {
        position: 'fixed',
        top: `${Math.min(viewport.h - estimatedCardHeight - 12, activeRect.top + activeRect.height + 14)}px`,
        left: `${clampedLeft}px`,
        width: `${cardWidth}px`,
      };
    } else if (spaceAbove >= estimatedCardHeight + 20) {
      cardStyle = {
        position: 'fixed',
        bottom: `${Math.min(viewport.h - 12, Math.max(dockToolbarAtBottom ? 56 : 12, viewport.h - activeRect.top + 14))}px`,
        left: `${clampedLeft}px`,
        width: `${cardWidth}px`,
      };
    } else {
      // Target is tall (e.g., full Market table): dock neatly at bottom-end corner above toolbar so controls stay clickable!
      cardStyle = {
        position: 'fixed',
        bottom: dockToolbarAtBottom ? '56px' : '16px',
        ...(isAr ? { left: '16px' } : { right: '16px' }),
        width: `${cardWidth}px`,
      };
    }
  }

  const redirectHint = needsModalOpen && step.requiredModal
    ? isAr
      ? `افتح ${MODAL_LABELS[step.requiredModal].ar} أولاً من الزر المضيء.`
      : `Open ${MODAL_LABELS[step.requiredModal].en} first using the highlighted button.`
    : needsTabSwitch && step.requiredTab
    ? isAr
      ? `انتقل إلى تبويب ${TAB_LABELS[step.requiredTab].ar} أولاً من الزر المضيء.`
      : `Switch to the ${TAB_LABELS[step.requiredTab].en} tab first using the highlighted button.`
    : null;

  return (
    <OverlayPortal>
    <div dir={isAr ? 'rtl' : 'ltr'} className="fixed inset-0 z-[60] pointer-events-none">
      {/* Persistent Academy Strip (Bottom-docked on desktop/TopBar steps so TopBar buttons are NEVER overlapped — BL-01) */}
      <div
        data-academy-toolbar-pos={dockToolbarAtBottom ? 'bottom' : 'top'}
        className={`fixed ${dockToolbarAtBottom ? 'bottom-3' : 'top-2'} inset-x-0 flex justify-center px-2 pointer-events-none z-[62]`}
      >
        <div className="pointer-events-auto inline-flex flex-wrap items-center gap-2 bg-zinc-950/95 border border-teal-500/60 shadow-xl rounded-full px-3 py-1 text-[11px] backdrop-blur-md">
          <span className="inline-flex items-center gap-1.5 font-black text-teal-300">
            <GraduationCap className="w-3.5 h-3.5" />
            <span>{isAr ? chapter.badgeAr : chapter.badgeEn}</span>
          </span>
          <span className="font-mono text-zinc-400">
            {stepIndex + 1}/{chapter.steps.length}
          </span>
          <button
            type="button"
            onClick={onOpenHub}
            className="text-zinc-300 hover:text-white font-semibold px-1.5 cursor-pointer"
          >
            {isAr ? 'الفصول' : 'Chapters'}
          </button>
          <button
            type="button"
            onClick={onResetChapter}
            title={isAr ? 'إعادة ضبط هذا الفصل' : 'Reset this chapter'}
            className="text-zinc-400 hover:text-amber-300 inline-flex items-center gap-1 px-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden sm:inline">{isAr ? 'إعادة' : 'Reset'}</span>
          </button>
          <button
            type="button"
            onClick={onExitTutorial}
            className="inline-flex items-center gap-1 bg-rose-600/25 hover:bg-rose-600/45 text-rose-200 border border-rose-500/40 rounded-full px-2.5 py-0.5 font-bold cursor-pointer"
          >
            <LogOut className="w-3 h-3 rtl:scale-x-[-1]" />
            <span>{isAr ? 'خروج' : 'Exit'}</span>
          </button>
        </div>
      </div>

      {/* Non-blocking Glowing Spotlight Ring (never traps clicks inside the UI!) */}
      {activeRect && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            top: `${activeRect.top}px`,
            left: `${activeRect.left}px`,
            width: `${activeRect.width}px`,
            height: `${activeRect.height}px`,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.45)',
          }}
          className="rounded-xl border-2 border-teal-400 ring-4 ring-teal-400/30 transition-all duration-200 pointer-events-none"
        />
      )}

      {/* Interactive Coachmark Popover Card (PC Draggable + Mobile Anti-Overlap Docking!) */}
      <div
        ref={overlayDrag.setTargetRef}
        data-academy-card-pos={cardDockPos}
        role="dialog"
        aria-label={isAr ? step.titleAr : step.titleEn}
        style={{ ...cardStyle, ...overlayDrag.dragStyle }}
        className="pointer-events-auto z-[63] bg-zinc-950/98 border border-teal-500/60 rounded-2xl shadow-2xl p-3.5 sm:p-4 space-y-2.5 text-xs backdrop-blur-md overscroll-contain"
      >
        <div
          {...overlayDrag.dragHandleProps}
          title={isAr ? 'اسحب لتحريك الشرح (نقر مزدوج لإعادة الضبط)' : 'Drag to move guide (double-click to reset)'}
          className="flex items-start justify-between gap-2 md:cursor-grab md:active:cursor-grabbing md:select-none"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <GripHorizontal className="hidden md:block w-3.5 h-3.5 text-teal-400/70 shrink-0" aria-hidden="true" />
            <h3 className="font-black text-sm text-teal-200 leading-snug">
              {isAr ? step.titleAr : step.titleEn}
            </h3>
          </div>
          <span className="font-mono text-[10px] font-bold bg-teal-500/15 text-teal-300 border border-teal-500/35 px-2 py-0.5 rounded-md shrink-0">
            {stepIndex + 1} / {chapter.steps.length}
          </span>
        </div>

        <p className="text-zinc-200 leading-relaxed text-[12px]">
          {isAr ? step.bodyAr : step.bodyEn}
        </p>

        {redirectHint && (
          <div className="bg-amber-950/60 border border-amber-500/50 text-amber-200 rounded-lg px-2.5 py-1.5 text-[11px] font-bold">
            {redirectHint}
          </div>
        )}

        {step.mode === 'action' && (step.actionPromptAr || step.actionPromptEn) && !redirectHint && (
          <div className="bg-emerald-950/55 border border-emerald-500/45 text-emerald-200 rounded-lg px-2.5 py-1.5 text-[11px] font-bold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{isAr ? step.actionPromptAr : step.actionPromptEn}</span>
          </div>
        )}

        {(step.proTipAr || step.proTipEn) && (
          <div className="bg-zinc-900/90 border border-zinc-800 text-zinc-300 rounded-lg px-2.5 py-1.5 text-[11px] flex items-start gap-1.5 leading-relaxed">
            <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <span>{isAr ? step.proTipAr : step.proTipEn}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-800/80">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={onPrevStep}
              className="min-h-[34px] px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 text-zinc-300 border border-zinc-800 inline-flex items-center gap-1 font-semibold cursor-pointer"
            >
              {isAr ? (
                <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <ChevronLeft className="w-3.5 h-3.5" />
              )}
              <span>{isAr ? 'السابق' : 'Back'}</span>
            </button>

            {step.mode === 'action' && (
              <button
                type="button"
                onClick={onSkipStep}
                className="min-h-[34px] px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 inline-flex items-center gap-1 font-semibold cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5 rtl:scale-x-[-1]" />
                <span>{isAr ? 'تخطي' : 'Skip'}</span>
              </button>
            )}
          </div>

          {step.mode === 'info' ? (
            <button
              type="button"
              onClick={onNextStep}
              className="min-h-[34px] px-4 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-black inline-flex items-center gap-1 cursor-pointer shadow"
            >
              <span>
                {stepIndex === chapter.steps.length - 1
                  ? isAr
                    ? 'إنهاء الفصل'
                    : 'Finish Chapter'
                  : isAr
                  ? 'التالي'
                  : 'Next'}
              </span>
              {isAr ? (
                <ChevronLeft className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <span className="text-[10px] font-mono text-teal-300/90 animate-pulse">
              {isAr ? 'بانتظار تنفيذك...' : 'Waiting for action...'}
            </span>
          )}
        </div>
      </div>
    </div>
    </OverlayPortal>
  );
};
