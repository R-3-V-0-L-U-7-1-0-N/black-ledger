import React from 'react';
import { Sparkles, Stamp } from 'lucide-react';
import { useTheme } from '../../context/useTheme';
import { Lang } from '../../engine/types';

export interface ThemeToggleProps {
  lang?: Lang;
  compact?: boolean;
  fullWidth?: boolean;
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  lang = 'en',
  compact = false,
  fullWidth = false,
  className = '',
}) => {
  const { theme, setTheme } = useTheme();
  const isAr = lang === 'ar';

  return (
    <div
      role="group"
      aria-label={isAr ? 'تبديل المظهر البصري' : 'Visual theme switcher'}
      data-testid="theme-toggle"
      data-active-theme={theme}
      className={`bl-theme-toggle inline-flex items-center gap-1 p-1 rounded-xl border border-white/[0.12] bg-zinc-950/90 ${
        fullWidth ? 'w-full grid grid-cols-2' : ''
      } ${className}`}
    >
      <button
        type="button"
        onClick={() => setTheme('classic')}
        aria-pressed={theme === 'classic'}
        title={isAr ? 'المظهر الكلاسيكي (مافيا نوار)' : 'Classic Theme (Mafia Noir)'}
        className={`inline-flex items-center justify-center gap-1.5 min-h-[48px] sm:min-h-[30px] px-2.5 rounded-lg text-xs font-bold cursor-pointer transition active:scale-[0.97] ${
          theme === 'classic'
            ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50 shadow-[0_0_12px_rgba(212,162,76,0.28)]'
            : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] border border-transparent'
        }`}
      >
        <Stamp className="w-3.5 h-3.5 shrink-0 text-amber-400" aria-hidden="true" />
        {!compact && <span>{isAr ? 'كلاسيك' : 'Classic'}</span>}
      </button>

      <button
        type="button"
        onClick={() => setTheme('neon')}
        aria-pressed={theme === 'neon'}
        title={isAr ? 'المظهر النيون (سايبربانك)' : 'Neon Theme (Cyberpunk Underworld)'}
        className={`inline-flex items-center justify-center gap-1.5 min-h-[48px] sm:min-h-[30px] px-2.5 rounded-lg text-xs font-bold cursor-pointer transition active:scale-[0.97] ${
          theme === 'neon'
            ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/75 shadow-[0_0_16px_rgba(0,212,255,0.45)]'
            : 'text-zinc-400 hover:text-cyan-200 hover:bg-cyan-500/10 border border-transparent'
        }`}
      >
        <Sparkles className="w-3.5 h-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
        {!compact && <span>{isAr ? 'نيون' : 'Neon'}</span>}
      </button>
    </div>
  );
};
