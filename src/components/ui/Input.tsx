import React from 'react';

export interface NoirInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  tone?: 'gold' | 'steel' | 'emerald' | 'crimson';
}

export interface NoirSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  tone?: 'gold' | 'steel' | 'emerald' | 'crimson';
}

const FOCUS_BORDER: Record<NonNullable<NoirInputProps['tone']>, string> = {
  gold: 'focus:border-amber-400',
  steel: 'focus:border-sky-400',
  emerald: 'focus:border-emerald-400',
  crimson: 'focus:border-rose-400',
};

export const NoirInput = React.forwardRef<HTMLInputElement, NoirInputProps>(
  ({ tone = 'gold', className = '', ...rest }, ref) => (
    <input
      ref={ref}
      className={`w-full min-h-[44px] sm:min-h-[40px] bg-zinc-950/90 border border-white/[0.12] ${FOCUS_BORDER[tone]} rounded-xl px-3.5 py-2 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-500 transition ${className}`}
      {...rest}
    />
  )
);
NoirInput.displayName = 'NoirInput';

export const NoirSelect = React.forwardRef<HTMLSelectElement, NoirSelectProps>(
  ({ tone = 'gold', className = '', children, ...rest }, ref) => (
    <select
      ref={ref}
      className={`w-full min-h-[44px] sm:min-h-[40px] bg-zinc-950/90 border border-white/[0.12] ${FOCUS_BORDER[tone]} rounded-xl px-3 py-2 text-base sm:text-sm text-zinc-100 cursor-pointer transition ${className}`}
      {...rest}
    >
      {children}
    </select>
  )
);
NoirSelect.displayName = 'NoirSelect';
