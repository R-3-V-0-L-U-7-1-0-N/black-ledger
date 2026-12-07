import React from 'react';

export type BadgeTone = 'gold' | 'crimson' | 'emerald' | 'steel' | 'fuchsia' | 'neutral';

export interface BadgeProps {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}

const BADGE_TONES: Record<BadgeTone, string> = {
  gold: 'bg-amber-500/15 text-amber-200 border-amber-400/40',
  crimson: 'bg-rose-500/18 text-rose-200 border-rose-400/45',
  emerald: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40',
  steel: 'bg-sky-500/15 text-sky-200 border-sky-400/40',
  fuchsia: 'bg-fuchsia-500/18 text-fuchsia-200 border-fuchsia-400/45',
  neutral: 'bg-white/[0.06] text-zinc-300 border-white/[0.12]',
};

export const Badge: React.FC<BadgeProps> = ({
  tone = 'neutral',
  className = '',
  children,
}) => (
  <span
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border font-mono font-bold text-[11px] leading-tight ${BADGE_TONES[tone]} ${className}`}
  >
    {children}
  </span>
);
