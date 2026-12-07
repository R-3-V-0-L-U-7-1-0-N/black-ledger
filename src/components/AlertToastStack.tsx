import React from 'react';
import {
  AlertTriangle,
  Bell,
  Crown,
  DollarSign,
  Factory,
  Flame,
  ShoppingBag,
  Swords,
  X,
} from 'lucide-react';
import { AlertPriority, AlertTargetRoute, OperationalAlert } from '../engine/alerts';
import { Lang } from '../engine/types';

export interface ActiveAlertToast {
  toastKey: string;
  alert: OperationalAlert;
}

interface Props {
  toasts: ActiveAlertToast[];
  lang: Lang;
  offsetForMilestone?: boolean;
  onNavigate: (route: AlertTargetRoute) => void;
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

function priorityMeta(priority: AlertPriority, isAr: boolean) {
  if (priority === 'critical') {
    return {
      badge: isAr ? 'P0 • حرج جدًا' : 'P0 • CRITICAL',
      badgeCls: 'bg-rose-500 text-white border-rose-300/60',
      cardCls:
        'bg-[#220911]/98 border-rose-400/80 ring-1 ring-rose-500/45 text-rose-50 shadow-[0_18px_48px_rgba(225,29,72,0.42)]',
      iconCls: 'bg-rose-500/30 border-rose-400/65 text-rose-200 animate-pulse',
    };
  }
  if (priority === 'high') {
    return {
      badge: isAr ? 'P1 • خطر' : 'P1 • DANGER',
      badgeCls: 'bg-rose-500/25 text-rose-200 border-rose-400/45',
      cardCls:
        'bg-rose-950/95 border-rose-500/60 text-rose-50 shadow-[0_14px_38px_rgba(225,29,72,0.28)]',
      iconCls: 'bg-rose-500/25 border-rose-400/50 text-rose-300',
    };
  }
  if (priority === 'medium') {
    return {
      badge: isAr ? 'P2 • تحذير' : 'P2 • WARNING',
      badgeCls: 'bg-amber-500/25 text-amber-200 border-amber-400/45',
      cardCls:
        'bg-amber-950/95 border-amber-500/60 text-amber-50 shadow-[0_14px_38px_rgba(245,158,11,0.24)]',
      iconCls: 'bg-amber-500/20 border-amber-400/45 text-amber-300',
    };
  }
  return {
    badge: isAr ? 'P3 • معلومة' : 'P3 • INFO',
    badgeCls: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
    cardCls:
      'bg-zinc-900/95 border-sky-500/45 text-zinc-100 shadow-[0_14px_38px_rgba(0,0,0,0.65)]',
    iconCls: 'bg-sky-500/20 border-sky-400/45 text-sky-300',
  };
}

export const AlertToastStack: React.FC<Props> = ({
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
    <div
      role="status"
      aria-live="polite"
      className={`fixed ${
        offsetForMilestone ? 'bottom-48 lg:top-44' : 'bottom-28 lg:top-28'
      } lg:bottom-auto inset-x-3 lg:inset-x-auto lg:end-4 z-[70] flex flex-col gap-2.5 items-center lg:items-end pointer-events-none`}
    >
      {toasts.map(({ toastKey, alert }) => {
        const prio: AlertPriority =
          alert.priority ??
          (alert.severity === 'danger'
            ? 'high'
            : alert.severity === 'warn'
            ? 'medium'
            : 'low');
        const meta = priorityMeta(prio, isAr);

        return (
          <div
            key={toastKey}
            className={`bl-slide-up pointer-events-auto w-full max-w-sm rounded-2xl border backdrop-blur-xl px-3.5 py-3 flex items-start gap-3 ${meta.cardCls}`}
          >
            <button
              type="button"
              onClick={() => {
                onNavigate(alert.route);
                onDismiss(toastKey);
              }}
              className="flex items-start gap-3 text-start min-w-0 flex-1 cursor-pointer group active:scale-[0.99] transition-transform"
            >
              <div
                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${meta.iconCls}`}
              >
                {prio === 'critical' || prio === 'high' ? (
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
        );
      })}
    </div>
  );
};
