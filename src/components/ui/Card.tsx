import React from 'react';

export interface NoirCardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: 'neutral' | 'gold' | 'crimson' | 'emerald' | 'steel';
  padding?: 'md' | 'lg';
}

const CARD_TONE: Record<NonNullable<NoirCardProps['tone']>, string> = {
  neutral: 'bl-card-elev border-white/[0.08]',
  gold: 'bg-amber-950/20 border-amber-500/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]',
  crimson: 'bg-rose-950/25 border-rose-500/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]',
  emerald: 'bg-emerald-950/20 border-emerald-500/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]',
  steel: 'bg-sky-950/20 border-sky-500/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]',
};

export const NoirCard: React.FC<NoirCardProps> = ({
  tone = 'neutral',
  padding = 'md',
  className = '',
  children,
  ...rest
}) => (
  <div
    className={`rounded-2xl border ${CARD_TONE[tone]} ${
      padding === 'lg' ? 'p-5' : 'p-4'
    } ${className}`}
    {...rest}
  >
    {children}
  </div>
);
