import React from 'react';
import {
  AlertTriangle,
  Bell,
  Crown,
  DollarSign,
  Factory,
  Flame,
  GripHorizontal,
  ShoppingBag,
  Swords,
  X,
} from 'lucide-react';
import {
  AlertPriority,
  AlertTargetRoute,
  OperationalAlert,
  getAlertToastDurationMs,
} from '../engine/alerts';
import { Lang } from '../engine/types';
import { useDraggable } from '../hooks/useDraggable';
import { OverlayPortal } from './ui/OverlayPortal';

export interface ActiveAlertToast {
  toastKey: string;
  alert: OperationalAlert;
}

interface Props {
  toasts: ActiveAlertToast[];
  lang: Lang;
  offsetForMilestone?: boolean;
  onNavigate: (route: AlertTargetRoute, subView?: string, focusEntityId?: string) => void;
  onDismiss: (toastKey: string) => void;
  onMuteAll: () => void;
}

function categoryIcon(cat: OperationalAlert['category']) {
  if (cat === 'security') return <Flame className="w-4 h-4 shrink-0" />;
  if (cat === 'finance') return <DollarSign className="w-4 h-4 shrink-0" />;
  if (cat === 'assets') return <Factory className="w-4 h-4 shrink-0" />;
  if (cat === 'gang') return <Swords className="w-4 h-4 shrink-0" />;
  if (cat === 'mafia') return <Crown className="w-4 h-4 shrink-0" />;
  return <ShoppingBag className="w-4 h-4 shrink-0" />;
}

function priorityMeta(alert: OperationalAlert, isAr: boolean) {
  const priority: AlertPriority =
    alert.priority ??
    (alert.severity === 'danger'
      ? 'high'
      : alert.severity === 'warn'
      ? 'medium'
      : 'low');

  if (priority === 'critical') {
    return {
      priority,
      badge: isAr ? 'P0 • خطر حرج' : 'P0 • CRITICAL',
      badgeCls: 'bg-red-500 text-white border-red-300/70',
      stripeCls: 'bg-red-400',
      barCls: 'bg-red-400/70',
      cardCls:
        'bg-[#22080f]/98 border-red-400/80 ring-1 ring-red-500/45 text-red-50 shadow-[0_20px_50px_rgba(225,29,72,0.45)]',
      iconCls: 'bg-red-500/30 border-red-400/65 text-red-200 animate-pulse',
    };
  }
  if (priority === 'high' || alert.toneHint === 'red') {
    return {
      priority,
      badge: isAr ? 'P1 • خطر أحمر' : 'P1 • RED ALERT',
      badgeCls: 'bg-rose-500/25 text-rose-200 border-rose-400/50',
      stripeCls: 'bg-rose-500',
      barCls: 'bg-rose-400/70',
      cardCls:
        'bg-[#1c0a10]/96 border-rose-500/65 text-rose-50 shadow-[0_16px_42px_rgba(225,29,72,0.32)]',
      iconCls: 'bg-rose-500/25 border-rose-400/50 text-rose-300',
    };
  }
  if (priority === 'medium' || alert.toneHint === 'orange') {
    return {
      priority,
      badge: isAr ? 'P2 • خطر برتقالي' : 'P2 • DANGER',
      badgeCls: 'bg-orange-500/25 text-orange-200 border-orange-400/50',
      stripeCls: 'bg-orange-500',
      barCls: 'bg-orange-400/70',
      cardCls:
        'bg-[#1f1208]/96 border-orange-500/65 text-orange-50 shadow-[0_16px_40px_rgba(249,115,22,0.26)]',
      iconCls: 'bg-orange-500/20 border-orange-400/50 text-orange-300',
    };
  }
  return {
    priority,
    badge: isAr ? 'تنبيه' : 'NOTICE',
    badgeCls: 'bg-yellow-500/20 text-yellow-200 border-yellow-400/45',
    stripeCls: 'bg-yellow-400',
    barCls: 'bg-yellow-400/70',
    cardCls:
      'bg-[#19160a]/96 border-yellow-500/50 text-yellow-50 shadow-[0_14px_38px_rgba(0,0,0,0.65)]',
    iconCls: 'bg-yellow-500/20 border-yellow-400/45 text-yellow-300',
  };
}

interface ToastCardProps {
  toastKey: string;
  alert: OperationalAlert;
  idx: number;
  totalCount: number;
  isAr: boolean;
  onNavigate: (route: AlertTargetRoute, subView?: string, focusEntityId?: string) => void;
  onDismiss: (toastKey: string) => void;
  onMuteAll: () => void;
}

const DraggableAlertToastCard: React.FC<ToastCardProps> = ({
  toastKey,
  alert,
  idx,
  totalCount,
  isAr,
  onNavigate,
  onDismiss,
  onMuteAll,
}) => {
  const meta = priorityMeta(alert, isAr);
  const durMs = getAlertToastDurationMs(meta.priority);
  const { setTargetRef, dragHandleProps, dragStyle, isDragging, hasMoved } = useDraggable({
    enabled: true,
    resetKey: toastKey,
  });

  return (
    <div
      ref={setTargetRef}
      style={dragStyle}
      className={`${idx > 0 ? 'hidden lg:flex' : 'flex'} flex-col relative overflow-hidden ${
        isDragging || hasMoved ? '' : 'bl-slide-up'
      } pointer-events-auto w-full max-w-sm rounded-2xl border backdrop-blur-xl ${meta.cardCls}`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 start-0 w-1 ${meta.stripeCls}`}
      />

      <div
        {...dragHandleProps}
        title={isAr ? 'اسحب لتحريك الإشعار (نقر مزدوج لإعادة الضبط)' : 'Drag to move (double-click to reset)'}
        className="hidden md:flex items-center justify-center gap-1.5 py-1 bg-black/30 border-b border-white/[0.08] text-[10px] font-mono text-white/60 hover:text-white/95 cursor-grab active:cursor-grabbing select-none"
      >
        <GripHorizontal className="w-3.5 h-3.5" />
        <span>{isAr ? 'اسحب للتحريك' : 'Drag to move'}</span>
      </div>

      <div className="ps-4 pe-3 py-3 flex items-start gap-3">
        <button
          type="button"
          onClick={() => {
            onNavigate(alert.route, alert.subView, alert.focusEntityId);
            onDismiss(toastKey);
          }}
          className="flex items-start gap-3 text-start min-w-0 flex-1 cursor-pointer group active:scale-[0.99] transition-transform"
        >
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${meta.iconCls}`}
          >
            {meta.priority === 'critical' || meta.priority === 'high' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              categoryIcon(alert.category)
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`text-[10px] font-mono font-black px-1.5 py-0.5 rounded border leading-none ${meta.badgeCls}`}
              >
                {meta.badge}
              </span>
              {idx === 0 && totalCount > 1 && (
                <span className="lg:hidden text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/35 text-zinc-200 border border-white/15">
                  +{totalCount - 1}
                </span>
              )}
            </div>
            <div className="font-black text-xs sm:text-[13px] leading-snug">
              {isAr ? alert.titleAr : alert.titleEn}
            </div>
            <div className="text-[11px] opacity-90 leading-snug line-clamp-2">
              {isAr ? alert.detailAr : alert.detailEn}
            </div>
            {(alert.actionAr || alert.actionEn) && (
              <div className="inline-flex items-center gap-1 text-[11px] font-bold underline decoration-white/40 underline-offset-2 pt-0.5 opacity-95 group-hover:opacity-100">
                <span>{isAr ? alert.actionAr : alert.actionEn}</span>
              </div>
            )}
          </div>
        </button>

        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-label={isAr ? 'إغلاق الإشعار' : 'Dismiss alert'}
            onClick={() => onDismiss(toastKey)}
            className="w-9 h-9 rounded-xl bg-black/30 hover:bg-black/50 active:scale-95 flex items-center justify-center cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>
          <button
            type="button"
            title={isAr ? 'كتم الإشعارات المنبثقة' : 'Mute live popups'}
            aria-label={isAr ? 'كتم الإشعارات المنبثقة' : 'Mute live popups'}
            onClick={onMuteAll}
            className="w-9 h-9 rounded-xl bg-black/20 hover:bg-black/45 active:scale-95 flex items-center justify-center opacity-75 hover:opacity-100 cursor-pointer transition"
          >
            <Bell className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="absolute bottom-0 inset-x-0 h-[2px] bg-white/[0.06]"
      >
        <div
          className={`h-full bl-toast-drain ${meta.barCls}`}
          style={{ animationDuration: `${durMs}ms` }}
        />
      </div>
    </div>
  );
};

export const AlertToastStack: React.FC<Props> = React.memo(({
  toasts,
  lang,
  offsetForMilestone = false,
  onNavigate,
  onDismiss,
  onMuteAll,
}) => {
  if (toasts.length === 0) return null;
  const isAr = lang === 'ar';

  return (
    <OverlayPortal>
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      role="status"
      aria-live="polite"
      data-toast-stack="true"
      className={`fixed ${
        offsetForMilestone ? 'top-44 lg:top-44' : 'top-[126px] lg:top-28'
      } inset-x-3 lg:inset-x-auto lg:end-5 z-[72] flex flex-col gap-2.5 items-center lg:items-end pointer-events-none`}
    >
      {toasts.slice(0, 2).map(({ toastKey, alert }, idx) => (
        <DraggableAlertToastCard
          key={toastKey}
          toastKey={toastKey}
          alert={alert}
          idx={idx}
          totalCount={toasts.length}
          isAr={isAr}
          onNavigate={onNavigate}
          onDismiss={onDismiss}
          onMuteAll={onMuteAll}
        />
      ))}
    </div>
    </OverlayPortal>
  );
});
