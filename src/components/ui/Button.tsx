import React from 'react';

export type ButtonVariant = 'primary' | 'emerald' | 'danger' | 'steel' | 'secondary' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-amber-500 hover:bg-amber-400 text-zinc-950 border border-amber-300/60 font-black shadow-[0_6px_20px_rgba(245,158,11,0.24)]',
  emerald:
    'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 border border-emerald-300/60 font-black shadow-[0_6px_20px_rgba(16,185,129,0.22)]',
  danger:
    'bg-rose-600 hover:bg-rose-500 text-white border border-rose-400/50 font-black shadow-[0_6px_20px_rgba(225,29,72,0.25)]',
  steel:
    'bg-sky-400 hover:bg-sky-300 text-zinc-950 border border-sky-200/60 font-black shadow-[0_6px_20px_rgba(56,189,248,0.22)]',
  secondary:
    'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-100 border border-white/[0.12] font-bold',
  ghost:
    'bg-transparent hover:bg-white/[0.07] text-zinc-300 hover:text-white border border-transparent font-semibold',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[40px] sm:min-h-[34px] px-3 py-1.5 text-xs rounded-xl',
  md: 'min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs sm:text-sm rounded-xl',
  lg: 'min-h-[48px] sm:min-h-[44px] px-5 py-2.5 text-sm rounded-xl',
  icon: 'w-11 h-11 sm:w-9 sm:h-9 rounded-xl p-0',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  fullWidth = false,
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed ${
        VARIANT_CLASSES[variant]
      } ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
