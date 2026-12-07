import React from 'react';
import { Crown, GripHorizontal, ShieldCheck, Skull, Star, X, Zap } from 'lucide-react';
import { Lang } from '../engine/types';
import { TacticalMilestoneToast } from '../hooks/useAlertNotifications';
import { useDraggable } from '../hooks/useDraggable';
import { TabId } from './navTabs';
import { OverlayPortal } from './ui/OverlayPortal';

interface Props {
  toast: TacticalMilestoneToast | null;
  lang: Lang;
  onNavigateTab: (tab: TabId) => void;
  onDismiss: () => void;
}

export const TacticalMilestoneBanner: React.FC<Props> = React.memo(({
  toast,
  lang,
  onNavigateTab,
  onDismiss,
}) => {
  const isAr = lang === 'ar';
  const { setTargetRef, dragHandleProps, dragStyle, isDragging, hasMoved } = useDraggable({
    enabled: Boolean(toast),
    resetKey: toast?.id ?? 0,
  });

  if (!toast) return null;

  return (
    <OverlayPortal>
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      role="status"
      aria-live="polite"
      className="fixed top-[126px] lg:top-24 inset-x-3 lg:inset-x-auto lg:end-5 z-[75] flex justify-center lg:justify-end pointer-events-none"
    >
      <div
        ref={setTargetRef}
        style={dragStyle}
        className={`${isDragging || hasMoved ? '' : 'bl-slide-up'} pointer-events-auto max-w-sm w-full lg:w-auto rounded-2xl border backdrop-blur-xl shadow-[0_12px_36px_rgba(0,0,0,0.7)] overflow-hidden ${
          toast.tone === 'rose'
            ? 'bg-rose-950/92 border-rose-500/50 text-rose-100'
            : toast.tone === 'emerald'
            ? 'bg-emerald-950/92 border-emerald-500/50 text-emerald-100'
            : toast.tone === 'fuchsia'
            ? 'bg-fuchsia-950/92 border-fuchsia-500/50 text-fuchsia-100'
            : 'bg-amber-950/92 border-amber-500/50 text-amber-100'
        }`}
      >
        <div
          {...dragHandleProps}
          title={isAr ? 'اسحب لتحريك الإشعار (نقر مزدوج لإعادة الضبط)' : 'Drag to move (double-click to reset)'}
          className="hidden md:flex items-center justify-center gap-1.5 py-1 bg-black/30 border-b border-white/[0.08] text-[10px] font-mono text-white/60 hover:text-white/90 cursor-grab active:cursor-grabbing select-none"
        >
          <GripHorizontal className="w-3.5 h-3.5" />
          <span>{isAr ? 'اسحب للتحريك' : 'Drag to move'}</span>
        </div>

        <div className="px-3.5 py-2.5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (toast.targetTab) onNavigateTab(toast.targetTab);
              onDismiss();
            }}
            className="flex items-center gap-2.5 text-start min-w-0 flex-1 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-xl bg-black/35 border border-white/15 flex items-center justify-center shrink-0">
              {toast.icon === 'star' ? (
                <Star className="w-4 h-4 fill-current" />
              ) : toast.icon === 'skull' ? (
                <Skull className="w-4 h-4" />
              ) : toast.icon === 'shield' ? (
                <ShieldCheck className="w-4 h-4" />
              ) : toast.icon === 'zap' ? (
                <Zap className="w-4 h-4" />
              ) : (
                <Crown className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="font-black text-xs leading-snug truncate">
                {isAr ? toast.titleAr : toast.titleEn}
              </div>
              <div className="text-[10px] opacity-80 truncate">
                {isAr ? toast.subAr : toast.subEn}
              </div>
            </div>
          </button>
          <button
            type="button"
            aria-label={isAr ? 'إغلاق الإشعار' : 'Dismiss notification'}
            onClick={onDismiss}
            className="w-7 h-7 rounded-lg bg-black/25 hover:bg-black/45 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
    </OverlayPortal>
  );
});
