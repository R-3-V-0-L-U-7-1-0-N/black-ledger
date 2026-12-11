import React from 'react';

export type NeonButtonVariant = 'primary' | 'secondary' | 'danger' | 'accent' | 'ghost';

export interface CyberButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: NeonButtonVariant;
  size?: 'sm' | 'md' | 'lg';
}

const BUTTON_VARIANTS: Record<NeonButtonVariant, string> = {
  primary:
    'bg-amber-600/20 border-amber-500/50 text-amber-200 hover:bg-amber-500/30',
  secondary:
    'bg-zinc-900 border-zinc-700 text-zinc-200 hover:bg-zinc-800',
  danger:
    'bg-rose-600/25 border-rose-500/55 text-rose-200 hover:bg-rose-600/40',
  accent:
    'bg-sky-600/20 border-sky-500/50 text-sky-200 hover:bg-sky-600/35',
  ghost:
    'bg-transparent border-transparent text-zinc-300 hover:bg-white/[0.06]',
};

const BUTTON_SIZES = {
  sm: 'min-h-[34px] px-2.5 py-1 text-[11px]',
  md: 'min-h-[40px] px-3.5 py-1.5 text-xs',
  lg: 'min-h-[46px] px-5 py-2.5 text-sm',
};

export const CyberButton: React.FC<CyberButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}) => (
  <button
    type={rest.type ?? 'button'}
    data-cyber-btn={variant}
    className={`inline-flex items-center justify-center gap-1.5 rounded-xl border font-bold tracking-wide cursor-pointer transition active:scale-[0.97] disabled:opacity-35 disabled:cursor-not-allowed ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
    {...rest}
  >
    {children}
  </button>
);

export type CyberPanelTone = 'magenta' | 'purple' | 'crimson' | 'cyan';

const PANEL_TONE: Record<CyberPanelTone, string> = {
  magenta: 'border-amber-500/45',
  purple: 'border-white/[0.09]',
  crimson: 'border-rose-500/55',
  cyan: 'border-sky-500/45',
};

export const CyberPanel: React.FC<{
  tone?: CyberPanelTone;
  className?: string;
  children: React.ReactNode;
}> = ({ tone = 'purple', className = '', children }) => (
  <section
    data-cyber-panel={tone}
    className={`relative rounded-2xl border bg-zinc-950/90 p-4 shadow-[0_8px_28px_rgba(0,0,0,0.45)] ${PANEL_TONE[tone]} ${className}`}
  >
    {children}
  </section>
);

export const CyberHeading: React.FC<{
  as?: 'h1' | 'h2' | 'h3';
  eyebrow?: string;
  className?: string;
  children: React.ReactNode;
}> = ({ as: Tag = 'h2', eyebrow, className = '', children }) => (
  <div className="space-y-0.5">
    {eyebrow && (
      <div className="text-[10px] font-mono font-bold uppercase tracking-[0.2em] text-amber-300/90">
        {eyebrow}
      </div>
    )}
    <Tag className={`font-display font-black tracking-wider text-zinc-100 ${className}`}>
      {children}
    </Tag>
  </div>
);

export const CyberStat: React.FC<{
  label: string;
  value: string;
  tone?: 'cyan' | 'magenta' | 'crimson' | 'acid';
}> = ({ label, value, tone = 'cyan' }) => {
  const toneCls =
    tone === 'crimson'
      ? 'text-rose-400'
      : tone === 'magenta'
      ? 'text-amber-300'
      : tone === 'acid'
      ? 'text-emerald-400'
      : 'text-sky-300';
  return (
    <div
      data-cyber-stat={tone}
      className="rounded-xl border border-white/[0.08] bg-zinc-900/75 px-3 py-2"
    >
      <div className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">{label}</div>
      <div className={`font-mono text-base font-black leading-tight mt-0.5 ${toneCls}`}>
        {value}
      </div>
    </div>
  );
};
