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
import { AlertTargetRoute, OperationalAlert } from '../engine/alerts';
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
      className={`fixed ${offsetForMilestone ? "bottom-48 lg:top-44" : "bottom-20 lg:top-28"} lg:bottom-auto inset-x-3 lg:inset-x-auto lg:end-4 z-[70] flex flex-col gap-2 items-center lg:items-end pointer-events-none transition-all`}
    >
      {toasts.map(({ toastKey, alert }) => {
        const isDanger = alert.severity === 'danger';
        const isWarn = alert.severity === 'warn';
        const cardStyle = isDanger
          ? 'bg-rose-950/95 border-rose-500/60 text-rose-50 shadow-[0_12px_36px_rgba(225,29,72,0.28)]'
          : isWarn
          ? 'bg-amber-950/95 border-amber-500/55 text-amber-50 shadow-[0_12px_36px_rgba(245,158,11,0.22)]'
          : 'bg-zinc-900/95 border-sky-500/45 text-zinc-100 shadow-[0_12px_36px_rgba(0,0,0,0.65)]';
        const iconStyle = isDanger
          ? 'bg-rose-500/25 border-rose-400/50 text-rose-300'
          : isWarn
          ? 'bg-amber-500/20 border-amber-400/45 text-amber-300'
          : 'bg-sky-500/20 border-sky-400/45 text-sky-300';

        return (
          <div
            key={toastKey}
            className={`bl-slide-up pointer-events-auto w-full max-w-sm rounded-2xl border backdrop-blur-xl px-3 py-2.5 flex items-start gap-2.5 ${cardStyle}`}
          >
            <button
              type="button"
              onClick={() => {
                onNavigate(alert.route);
                onDismiss(toastKey);
              }}
              className="flex items-start gap-2.5 text-start min-w-0 flex-1 cursor-pointer group"
            >
              <div
                className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${iconStyle}`}
              >
                {isDanger ? <AlertTriangle className="w-4 h-4 shrink-0" /> : categoryIcon(alert.category)}
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="font-black text-xs leading-snug">
                  {isAr ? alert.titleAr : alert.titleEn}
                </div>
                <div className="text-[11px] opacity-85 leading-snug line-clamp-2">
                  {isAr ? alert.detailAr : alert.detailEn}
                </div>
                {(alert.actionAr || alert.actionEn) && (
                  <div className="inline-flex items-center gap-1 text-[10px] font-bold underline decoration-white/35 underline-offset-2 pt-0.5 opacity-95 group-hover:opacity-100">
                    <span>{isAr ? alert.actionAr : alert.actionEn}</span>
                  </div>
                )}
              </div>
            </button>

            <div className="flex flex-col items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label={isAr ? 'إغلاق الإشعار' : 'Dismiss alert'}
                onClick={() => onDismiss(toastKey)}
                className="w-6 h-6 rounded-lg bg-black/25 hover:bg-black/45 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title={isAr ? 'كتم الإشعارات المنبثقة' : 'Mute live popups'}
                aria-label={isAr ? 'كتم الإشعارات المنبثقة' : 'Mute live popups'}
                onClick={onMuteAll}
                className="w-6 h-6 rounded-lg bg-black/20 hover:bg-black/45 flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer"
              >
                <Bell className="w-3 h-3" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
