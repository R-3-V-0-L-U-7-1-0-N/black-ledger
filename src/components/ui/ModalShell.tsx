import React, { useCallback, useEffect, useRef } from 'react';
import { GripHorizontal, X } from 'lucide-react';
import { useDraggable } from '../../hooks/useDraggable';
import { subscribeNestedBack } from '../../utils/nativeBridge';
import { OverlayPortal } from './OverlayPortal';

export type ModalTone = 'gold' | 'crimson' | 'emerald' | 'slate' | 'fuchsia' | 'steel';
export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';
export type ModalVariant = 'dialog' | 'sheet';

export interface ModalShellProps {
  open: boolean;
  onClose?: () => void;
  title: string;
  subtitle?: React.ReactNode;
  eyebrow?: string;
  icon?: React.ReactNode;
  tone?: ModalTone;
  size?: ModalSize;
  variant?: ModalVariant;
  dismissible?: boolean;
  closeLabel?: string;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  bodyClassName?: string;
  formOnSubmit?: React.FormEventHandler<HTMLFormElement>;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-2xl',
  xl: 'max-w-5xl',
};

const TONE_STYLES: Record<
  ModalTone,
  { border: string; glow: string; iconBox: string; eyebrow: string }
> = {
  gold: {
    border: 'border-amber-500/35',
    glow: 'from-amber-500/14 via-amber-500/[0.03] to-transparent',
    iconBox:
      'bg-amber-500/15 border-amber-400/45 text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.18)]',
    eyebrow: 'text-amber-300/90',
  },
  crimson: {
    border: 'border-rose-500/45',
    glow: 'from-rose-600/20 via-rose-950/10 to-transparent',
    iconBox:
      'bg-rose-500/15 border-rose-400/50 text-rose-300 shadow-[0_0_24px_rgba(225,29,72,0.22)]',
    eyebrow: 'text-rose-300/90',
  },
  emerald: {
    border: 'border-emerald-500/35',
    glow: 'from-emerald-500/14 via-emerald-950/10 to-transparent',
    iconBox:
      'bg-emerald-500/15 border-emerald-400/45 text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.18)]',
    eyebrow: 'text-emerald-300/90',
  },
  steel: {
    border: 'border-sky-500/35',
    glow: 'from-sky-500/14 via-sky-950/10 to-transparent',
    iconBox:
      'bg-sky-500/15 border-sky-400/45 text-sky-300 shadow-[0_0_24px_rgba(56,189,248,0.18)]',
    eyebrow: 'text-sky-300/90',
  },
  fuchsia: {
    border: 'border-fuchsia-500/40',
    glow: 'from-fuchsia-600/16 via-fuchsia-950/10 to-transparent',
    iconBox: 'bg-fuchsia-500/15 border-fuchsia-400/45 text-fuchsia-300',
    eyebrow: 'text-fuchsia-300/90',
  },
  slate: {
    border: 'border-white/[0.12]',
    glow: 'from-white/[0.06] via-transparent to-transparent',
    iconBox: 'bg-white/[0.06] border-white/[0.14] text-zinc-200',
    eyebrow: 'text-zinc-400',
  },
};

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const ModalShell: React.FC<ModalShellProps> = ({
  open,
  onClose,
  title,
  subtitle,
  eyebrow,
  icon,
  tone = 'gold',
  size = 'md',
  variant = 'dialog',
  dismissible = true,
  closeLabel = 'Close',
  headerExtra,
  footer,
  bodyClassName,
  formOnSubmit,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const { setTargetRef, dragHandleProps, dragStyle, isDragging, hasMoved } = useDraggable({
    enabled: open,
    resetKey: open,
  });

  const assignPanelRef = useCallback(
    (node: HTMLDivElement | null) => {
      panelRef.current = node;
      setTargetRef(node);
    },
    [setTargetRef]
  );

  useEffect(() => {
    if (!open) return;

    const prevOverflow =
      typeof document !== 'undefined' ? document.body.style.overflow : '';
    const previouslyFocused =
      typeof document !== 'undefined'
        ? (document.activeElement as HTMLElement | null)
        : null;

    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    }

    const handleClose = () => {
      if (dismissible && onClose) onClose();
    };

    const getFocusableElements = (): HTMLElement[] => {
      if (!panelRef.current) return [];
      return Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null);
    };

    // Move keyboard focus inside the modal on open so Tab NEVER escapes behind the overlay (Desktop BL-01)
    let focusRaf = 0;
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      focusRaf = window.requestAnimationFrame(() => {
        if (!panelRef.current) return;
        if (panelRef.current.contains(document.activeElement)) return;
        const focusables = getFocusableElements();
        if (focusables.length > 0) {
          focusables[0].focus();
        } else {
          panelRef.current.focus();
        }
      });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = getFocusableElements();
        if (focusables.length === 0) {
          e.preventDefault();
          panelRef.current.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (!active || !panelRef.current.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
          return;
        }
        if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', onKeyDown);
    }
    const unsubBack = dismissible && onClose ? subscribeNestedBack(handleClose) : () => {};

    return () => {
      if (focusRaf && typeof window !== 'undefined') {
        window.cancelAnimationFrame(focusRaf);
      }
      if (typeof document !== 'undefined') {
        document.body.style.overflow = prevOverflow;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onKeyDown);
      }
      unsubBack();
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [open, dismissible, onClose]);

  if (!open) return null;

  const t = TONE_STYLES[tone];
  const isSheet = variant === 'sheet';

  const innerContent = (
    <>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b ${t.glow}`}
      />

      {isSheet && (
        <div
          data-sheet-handle="true"
          className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0 relative z-10"
        >
          <span className="w-10 h-1 rounded-full bg-white/20" />
        </div>
      )}

      <div
        {...dragHandleProps}
        title="Drag header to move (double-click to recenter)"
        className="relative z-10 flex items-start justify-between gap-3 px-4 sm:px-5 py-3 sm:py-4 [@media(max-height:500px)]:py-2 border-b border-white/[0.08] shrink-0 md:cursor-grab md:active:cursor-grabbing md:select-none"
      >
        <div className="flex items-start gap-3.5 min-w-0">
          {icon && (
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${t.iconBox}`}
            >
              {icon}
            </div>
          )}
          <div className="min-w-0 space-y-0.5">
            {eyebrow && (
              <div
                className={`text-[10px] font-mono font-bold uppercase tracking-[0.18em] ${t.eyebrow}`}
              >
                {eyebrow}
              </div>
            )}
            <h2 className="font-display font-bold text-base sm:text-lg text-zinc-50 leading-snug">
              {title}
            </h2>
            {subtitle && (
              <div className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed [@media(max-height:500px)]:hidden">
                {subtitle}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            aria-hidden="true"
            className="hidden md:inline-flex items-center justify-center w-8 h-8 rounded-lg text-zinc-500 hover:text-zinc-300 transition"
          >
            <GripHorizontal className="w-4 h-4" />
          </span>
        {dismissible && onClose && (
          <button
            type="button"
            data-modal-close="true"
            onClick={onClose}
            aria-label={closeLabel}
            className="w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 border border-white/[0.1] text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        </div>
      </div>

      {headerExtra && (
        <div className="relative z-10 border-b border-white/[0.08] bg-black/25 shrink-0">
          {headerExtra}
        </div>
      )}

      <div
        className={`relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4 ${
          !footer && isSheet ? 'pb-safe-modal' : ''
        } ${bodyClassName || ''}`}
      >
        {children}
      </div>

      {footer && (
        <div
          className={`relative z-10 px-4 sm:px-5 py-3 sm:py-4 [@media(max-height:500px)]:py-2 border-t border-white/[0.08] bg-black/30 flex flex-wrap items-center justify-end gap-2.5 shrink-0 ${
            isSheet ? 'pb-safe-modal' : ''
          }`}
        >
          {footer}
        </div>
      )}
    </>
  );

  const animCls = isDragging || hasMoved ? '' : isSheet ? 'bl-sheet-in' : 'bl-modal-in';
  const panelClasses = `relative w-full ${SIZE_CLASSES[size]} max-h-[88dvh] sm:max-h-[90dvh] [@media(max-height:500px)]:max-h-[94dvh] bl-modal-elev ${
    isSheet
      ? `border-t sm:border ${t.border} rounded-t-3xl sm:rounded-2xl ${animCls}`
      : `border ${t.border} rounded-2xl ${animCls}`
  } flex flex-col overflow-hidden text-xs`;

  return (
    <OverlayPortal>
    <div
      data-modal-backdrop={tone}
      className={`fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex justify-center bl-fade-in ${
        isSheet
          ? 'items-end sm:items-center p-0 sm:p-6'
          : 'items-center p-4 sm:p-6'
      }`}
      onClick={() => {
        if (dismissible && onClose) onClose();
      }}
    >
      <div
        ref={assignPanelRef}
        tabIndex={-1}
        data-modal-variant={variant}
        data-modal-tone={tone}
        style={dragStyle}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={panelClasses}
      >
        {formOnSubmit ? (
          <form onSubmit={formOnSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
            {innerContent}
          </form>
        ) : (
          innerContent
        )}
      </div>
    </div>
    </OverlayPortal>
  );
};
