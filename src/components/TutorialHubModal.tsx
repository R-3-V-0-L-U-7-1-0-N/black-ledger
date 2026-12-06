import React, { useEffect } from 'react';
import {
  Award,
  CheckCircle2,
  GraduationCap,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { Lang } from '../engine/types';
import { TOTAL_TUTORIAL_STEPS, TUTORIAL_CHAPTERS } from '../tutorial/curriculum';
import { TutorialChapterId, TutorialProgress } from '../tutorial/types';

interface Props {
  open: boolean;
  lang: Lang;
  isOnline: boolean;
  activeChapterId: TutorialChapterId | null;
  progress: TutorialProgress;
  onClose: () => void;
  onStartChapter: (chapterId: TutorialChapterId) => void;
  onExitTutorial: () => void;
  onResetProgress: () => void;
}

const ACCENT_STYLES: Record<
  'emerald' | 'sky' | 'amber' | 'fuchsia' | 'rose',
  { border: string; badge: string; btn: string }
> = {
  emerald: {
    border: 'border-emerald-500/40 hover:border-emerald-400/70',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    btn: 'bg-emerald-600 hover:bg-emerald-500 text-white',
  },
  sky: {
    border: 'border-sky-500/40 hover:border-sky-400/70',
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
    btn: 'bg-sky-600 hover:bg-sky-500 text-white',
  },
  amber: {
    border: 'border-amber-500/40 hover:border-amber-400/70',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    btn: 'bg-amber-500 hover:bg-amber-400 text-zinc-950',
  },
  fuchsia: {
    border: 'border-fuchsia-500/40 hover:border-fuchsia-400/70',
    badge: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/40',
    btn: 'bg-fuchsia-600 hover:bg-fuchsia-500 text-white',
  },
  rose: {
    border: 'border-rose-500/45 hover:border-rose-400/75',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/45',
    btn: 'bg-rose-600 hover:bg-rose-500 text-white',
  },
};

export const TutorialHubModal: React.FC<Props> = ({
  open,
  lang,
  isOnline,
  activeChapterId,
  progress,
  onClose,
  onStartChapter,
  onExitTutorial,
  onResetProgress,
}) => {
  const isAr = lang === 'ar';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const doneSteps = progress.completedStepIds.length;
  const pct =
    TOTAL_TUTORIAL_STEPS > 0
      ? Math.min(100, Math.round((doneSteps / TOTAL_TUTORIAL_STEPS) * 100))
      : 0;
  const allMastered = progress.completedChapterIds.length >= TUTORIAL_CHAPTERS.length;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? 'أكاديمية التدريب التفاعلي' : 'Interactive Command Academy'}
        className="w-full max-w-3xl max-h-[92dvh] bg-zinc-950 border border-zinc-800 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-zinc-800 bg-zinc-900/95 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-500/15 border border-teal-500/40 text-teal-300 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-sm sm:text-base text-zinc-100 flex items-center gap-2 flex-wrap">
                <span>
                  {isAr
                    ? 'أكاديمية Black Ledger 2.0 (مبتدئ ← سيادة 2.0)'
                    : 'Black Ledger 2.0 Academy (Beginner → Sovereign)'}
                </span>
                {allMastered && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full">
                    <Award className="w-3 h-3" />
                    {isAr ? 'خريج Master' : 'MASTER'}
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {isAr
                  ? 'شرح تفاعلي خطوة بخطوة بنوافذ منبثقة وإضاءة ذكية على كل نظام في اللعبة.'
                  : 'Hands-on interactive walkthroughs with live popups, spotlights & real mission checks.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق الأكاديمية' : 'Close Academy'}
            className="min-w-[38px] min-h-[38px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Save-Safety Banner + Progress Bar */}
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-300 font-bold text-[11px]">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {isAr
                    ? 'وضع معزول وآمن 100%: جولتك وحفظك الحقيقي محفوظان بالكامل ولن يتأثرا بأي خطوة تدريبية.'
                    : '100% Isolated Safe Mode: Your real campaign & Auto-Save remain untouched while training.'}
                </span>
              </div>
              <span className="font-mono font-bold text-teal-300 text-xs">
                {doneSteps} / {TOTAL_TUTORIAL_STEPS} ({pct}%)
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-zinc-950 border border-zinc-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 via-sky-500 to-fuchsia-500 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>

            {isOnline && (
              <div className="bg-amber-950/50 border border-amber-500/45 text-amber-200 rounded-lg px-3 py-2 text-[11px]">
                {isAr
                  ? 'وضع التدريب التفاعلي متاح في اللعب الفردي فقط. غادر الغرفة الجماعية أولاً لبدء أي فصل تدريبي.'
                  : 'Interactive Tutorial Mode is available in Solo play only. Leave the online room first to start a training chapter.'}
              </div>
            )}

            {activeChapterId && !isOnline && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-teal-950/45 border border-teal-500/45 rounded-lg px-3 py-2">
                <span className="text-teal-200 font-semibold text-[11px]">
                  {isAr
                    ? 'أنت حاليًا داخل وضع التدريب التفاعلي.'
                    : 'You are currently inside Interactive Tutorial Mode.'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onExitTutorial();
                    onClose();
                  }}
                  className="px-3 py-1 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white font-bold text-[11px] cursor-pointer"
                >
                  {isAr ? 'خروج والعودة لحفظي الحقيقي' : 'Exit & Restore My Real Save'}
                </button>
              </div>
            )}
          </div>

          {/* 4-Level Chapter Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {TUTORIAL_CHAPTERS.map((ch) => {
              const style = ACCENT_STYLES[ch.accentColor];
              const chapterDoneSteps = ch.steps.filter((s) =>
                progress.completedStepIds.includes(s.id)
              ).length;
              const isCompleted = progress.completedChapterIds.includes(ch.id);
              const isCurrent = activeChapterId === ch.id;

              return (
                <div
                  key={ch.id}
                  className={`bg-zinc-900/85 border ${style.border} rounded-xl p-3.5 flex flex-col justify-between gap-3 transition`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${style.badge}`}
                      >
                        <Sparkles className="w-3 h-3" />
                        {isAr ? ch.badgeAr : ch.badgeEn}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-400 flex items-center gap-1">
                        {isCompleted && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        {chapterDoneSteps}/{ch.steps.length}
                      </span>
                    </div>

                    <div>
                      <h3 className="font-black text-sm text-zinc-100">
                        {isAr ? ch.titleAr : ch.titleEn}
                      </h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                        {isAr ? ch.subtitleAr : ch.subtitleEn}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isOnline}
                    onClick={() => {
                      onStartChapter(ch.id);
                      onClose();
                    }}
                    className={`w-full min-h-[38px] rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-35 disabled:cursor-not-allowed ${style.btn}`}
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>
                      {isCurrent
                        ? isAr
                          ? 'إعادة تشغيل الفصل'
                          : 'Restart Chapter'
                        : isCompleted
                        ? isAr
                          ? 'مراجعة الفصل مجددًا'
                          : 'Replay Chapter'
                        : isAr
                        ? 'ابدأ التدريب العملي'
                        : 'Start Interactive Chapter'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-zinc-800 bg-zinc-900/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onResetProgress}
            disabled={doneSteps === 0}
            className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400 hover:text-rose-300 disabled:opacity-35 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isAr ? 'تصفير تقدم الأكاديمية' : 'Reset Academy Progress'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs cursor-pointer"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
