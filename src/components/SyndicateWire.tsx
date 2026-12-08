import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Flame,
  Newspaper,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { AlertTargetRoute, OperationalAlert } from '../engine/alerts';
import { Lang } from '../engine/types';

interface Props {
  alerts: OperationalAlert[];
  cityId: string;
  day: number;
  lang: Lang;
  onNavigate: (route: AlertTargetRoute, subView?: string, focusEntityId?: string) => void;
}

function wireToneStyle(al: OperationalAlert | null) {
  if (!al) {
    return {
      bar: 'bg-[var(--bl-surface-1)]/90 border-white/[0.08] text-zinc-300',
      pill: 'bg-white/[0.06] border-white/[0.1] text-zinc-300',
      dot: 'bg-emerald-400',
      cta: 'text-zinc-300 hover:text-white',
    };
  }
  if (al.priority === 'critical' || al.toneHint === 'red' || al.priority === 'high') {
    return {
      bar:
        al.priority === 'critical'
          ? 'bg-gradient-to-r from-red-950/90 via-[#1a0b10] to-[var(--bl-surface-1)] border-red-500/65 text-red-50 shadow-[0_6px_24px_rgba(225,29,72,0.22)]'
          : 'bg-gradient-to-r from-rose-950/75 via-[#180d12] to-[var(--bl-surface-1)] border-rose-500/45 text-rose-50',
      pill:
        al.priority === 'critical'
          ? 'bg-red-500 text-white border-red-300/60'
          : 'bg-rose-500/20 text-rose-200 border-rose-400/45',
      dot: 'bg-red-400 animate-pulse',
      cta: 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/40 text-rose-100',
    };
  }
  if (al.toneHint === 'orange' || al.priority === 'medium') {
    return {
      bar: 'bg-gradient-to-r from-orange-950/70 via-[#19110a] to-[var(--bl-surface-1)] border-orange-500/50 text-orange-50',
      pill: 'bg-orange-500/20 text-orange-200 border-orange-400/45',
      dot: 'bg-orange-400 animate-pulse',
      cta: 'bg-orange-500/20 hover:bg-orange-500/35 border-orange-400/40 text-orange-100',
    };
  }
  if (al.toneHint === 'yellow') {
    return {
      bar: 'bg-gradient-to-r from-yellow-950/55 via-[#17150b] to-[var(--bl-surface-1)] border-yellow-400/45 text-yellow-50',
      pill: 'bg-yellow-500/20 text-yellow-200 border-yellow-400/45',
      dot: 'bg-yellow-400',
      cta: 'bg-yellow-500/20 hover:bg-yellow-500/35 border-yellow-400/40 text-yellow-100',
    };
  }
  if (al.toneHint === 'emerald') {
    return {
      bar: 'bg-gradient-to-r from-emerald-950/55 via-[#0e1714] to-[var(--bl-surface-1)] border-emerald-500/40 text-emerald-50',
      pill: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
      dot: 'bg-emerald-400',
      cta: 'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/40 text-emerald-100',
    };
  }
  return {
    bar: 'bg-gradient-to-r from-sky-950/50 via-[#0e141b] to-[var(--bl-surface-1)] border-sky-500/35 text-sky-50',
    pill: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
    dot: 'bg-sky-400',
    cta: 'bg-sky-500/20 hover:bg-sky-500/35 border-sky-400/40 text-sky-100',
  };
}

/**
 * On-Screen Underworld Wire / Public News Dispatch:
 * Keeps important ongoing intel, Yellow Heat caution, market events, maturities & active alerts
 * visible right on the main screen (PC + Mobile) with ZERO popup spam.
 */
export const SyndicateWire: React.FC<Props> = React.memo(({
  alerts,
  cityId,
  day,
  lang,
  onNavigate,
}) => {
  const isAr = lang === 'ar';
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const count = alerts.length;
  const safeIndex = count > 0 ? index % count : 0;
  const current = count > 0 ? alerts[safeIndex] : null;

  useEffect(() => {
    if (count <= 1 || paused) return;
    const t = window.setInterval(() => {
      setIndex((i) => (i + 1) % count);
    }, 6500);
    return () => window.clearInterval(t);
  }, [count, paused]);

  const style = wireToneStyle(current);
  const city = CITY_MAP[cityId];
  const cityName = city ? (isAr ? city.nameAr : city.nameEn) : cityId;

  if (!current) {
    return (
      <div
        data-syndicate-wire="calm"
        className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5 text-xs ${style.bar}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold uppercase tracking-wider shrink-0 ${style.pill}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
            {isAr ? 'النشرة' : 'WIRE'}
          </span>
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400/80 shrink-0 hidden sm:block" />
          <span className="text-[11px] sm:text-xs text-zinc-400 truncate">
            {isAr
              ? `${cityName} • اليوم ${day} — الأجواء هادئة ولا توجد تحذيرات نشطة في الشارع.`
              : `${cityName} • Day ${day} — Streets calm, zero active threats on the wire.`}
          </span>
        </div>
        <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest shrink-0 hidden sm:inline">
          {isAr ? 'مشفّر' : 'ENCRYPTED'}
        </span>
      </div>
    );
  }

  const tagLabel =
    current.priority === 'critical'
      ? isAr ? 'عاجل P0' : 'CRIT P0'
      : current.priority === 'high'
      ? isAr ? 'خطر P1' : 'RED P1'
      : current.toneHint === 'orange'
      ? isAr ? 'خطر' : 'ORANGE'
      : current.toneHint === 'yellow'
      ? isAr ? 'قلق' : 'WATCH'
      : isAr ? 'أخبار' : 'NEWS';

  return (
    <div
      data-syndicate-wire="active"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${style.bar}`}
    >
      <button
        type="button"
        onClick={() => onNavigate(current.route, current.subView, current.focusEntityId)}
        className="flex items-center gap-2.5 min-w-0 flex-1 text-start cursor-pointer group"
      >
        <span
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono text-[10px] font-black uppercase tracking-wider shrink-0 ${style.pill}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
          {tagLabel}
        </span>

        {current.category === 'security' ? (
          <Flame className="w-3.5 h-3.5 shrink-0 opacity-85 hidden sm:block" />
        ) : current.severity === 'danger' ? (
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 opacity-85 hidden sm:block" />
        ) : current.category === 'market' ? (
          <Newspaper className="w-3.5 h-3.5 shrink-0 opacity-85 hidden sm:block" />
        ) : (
          <Radio className="w-3.5 h-3.5 shrink-0 opacity-85 hidden sm:block" />
        )}

        <div className="min-w-0 flex-1">
          <span className="font-bold text-xs leading-snug line-clamp-1">
            {isAr ? current.titleAr : current.titleEn}
          </span>
          <span className="hidden md:inline text-[11px] opacity-80 ms-2">
            — {isAr ? current.detailAr : current.detailEn}
          </span>
        </div>

        {(current.actionAr || current.actionEn) && (
          <span
            data-wire-cta="true"
            className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-[10px] font-bold shrink-0 transition ${style.cta}`}
          >
            {isAr ? current.actionAr : current.actionEn}
          </span>
        )}
      </button>

      {count > 1 && (
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={isAr ? 'الخبر السابق' : 'Previous wire item'}
            onClick={() => setIndex((i) => (i - 1 + count) % count)}
            className="w-7 h-7 rounded-lg bg-black/25 hover:bg-black/45 flex items-center justify-center cursor-pointer transition"
          >
            <ChevronLeft className="w-3.5 h-3.5 rtl:scale-x-[-1]" />
          </button>
          <span dir="ltr" className="font-mono text-[10px] opacity-80 min-w-[26px] text-center">
            {safeIndex + 1}/{count}
          </span>
          <button
            type="button"
            aria-label={isAr ? 'الخبر التالي' : 'Next wire item'}
            onClick={() => setIndex((i) => (i + 1) % count)}
            className="w-7 h-7 rounded-lg bg-black/25 hover:bg-black/45 flex items-center justify-center cursor-pointer transition"
          >
            <ChevronRight className="w-3.5 h-3.5 rtl:scale-x-[-1]" />
          </button>
        </div>
      )}
    </div>
  );
});
