import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface UseDraggableOptions {
  /** Enable/disable dragging dynamically (default: true). */
  enabled?: boolean;
  /** Whenever this key changes (e.g., modal open/close or tutorial step), offset resets to (0, 0). */
  resetKey?: string | number | boolean;
  /** Minimum viewport width in px required to allow dragging (default: 768 — PC/desktop & tablet). */
  minViewportWidth?: number;
}

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, label, [data-no-drag="true"]';
const VIEWPORT_MARGIN_PX = 8;
const MIN_VISIBLE_PX = 84;

export function useDraggable(options: UseDraggableOptions = {}) {
  const { enabled = true, resetKey, minViewportWidth = 768 } = options;

  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const targetElRef = useRef<HTMLElement | null>(null);
  const offsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const sessionRef = useRef<DragSession | null>(null);
  const cleanupListenersRef = useRef<(() => void) | null>(null);

  const setTargetRef = useCallback((el: HTMLElement | null) => {
    targetElRef.current = el;
  }, []);

  const stopActiveSession = useCallback(() => {
    if (cleanupListenersRef.current) {
      cleanupListenersRef.current();
      cleanupListenersRef.current = null;
    }
    sessionRef.current = null;
    setIsDragging(false);
  }, []);

  const resetPosition = useCallback(() => {
    stopActiveSession();
    offsetRef.current = { x: 0, y: 0 };
    setOffset({ x: 0, y: 0 });
  }, [stopActiveSession]);

  // Reset cleanly whenever resetKey changes without synchronous setState in effect
  useEffect(() => {
    if (offsetRef.current.x === 0 && offsetRef.current.y === 0) return;
    const t = window.setTimeout(() => {
      offsetRef.current = { x: 0, y: 0 };
      setOffset({ x: 0, y: 0 });
    }, 0);
    return () => window.clearTimeout(t);
  }, [resetKey]);

  // Clean up window pointer listeners on unmount
  useEffect(() => {
    return () => {
      if (cleanupListenersRef.current) {
        cleanupListenersRef.current();
        cleanupListenersRef.current = null;
      }
    };
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!enabled) return;
      if (typeof window === 'undefined') return;
      // Desktop/mouse/pen only — never interfere with phone touch scrolling
      if (e.pointerType === 'touch') return;
      if (e.button !== 0) return;
      if (window.innerWidth < minViewportWidth) return;

      const target = e.target as HTMLElement | null;
      if (target && target.closest(INTERACTIVE_SELECTOR)) return;

      const el = targetElRef.current;
      const cur = offsetRef.current;
      let minX = -window.innerWidth + MIN_VISIBLE_PX;
      let maxX = window.innerWidth - MIN_VISIBLE_PX;
      let minY = -window.innerHeight + MIN_VISIBLE_PX;
      let maxY = window.innerHeight - MIN_VISIBLE_PX;

      if (el) {
        const rect = el.getBoundingClientRect();
        // Base (untranslated) box coordinates so clamping stays exact across repeated drags
        const baseLeft = rect.left - cur.x;
        const baseRight = rect.right - cur.x;
        const baseTop = rect.top - cur.y;
        const visibleX = Math.min(rect.width, MIN_VISIBLE_PX);
        const visibleY = Math.min(rect.height, MIN_VISIBLE_PX);

        minX = VIEWPORT_MARGIN_PX + visibleX - baseRight;
        maxX = window.innerWidth - VIEWPORT_MARGIN_PX - visibleX - baseLeft;
        minY = VIEWPORT_MARGIN_PX - baseTop;
        maxY = window.innerHeight - VIEWPORT_MARGIN_PX - visibleY - baseTop;
      }

      e.preventDefault();
      stopActiveSession();

      sessionRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: cur.x,
        origY: cur.y,
        minX,
        maxX,
        minY,
        maxY,
      };
      setIsDragging(true);

      const onMove = (ev: PointerEvent) => {
        const s = sessionRef.current;
        if (!s || ev.pointerId !== s.pointerId) return;
        const rawX = s.origX + (ev.clientX - s.startX);
        const rawY = s.origY + (ev.clientY - s.startY);
        const nextX = Math.round(Math.max(s.minX, Math.min(s.maxX, rawX)));
        const nextY = Math.round(Math.max(s.minY, Math.min(s.maxY, rawY)));
        offsetRef.current = { x: nextX, y: nextY };
        setOffset({ x: nextX, y: nextY });
      };

      const onEnd = (ev: PointerEvent) => {
        const s = sessionRef.current;
        if (!s || ev.pointerId !== s.pointerId) return;
        stopActiveSession();
      };

      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);

      cleanupListenersRef.current = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
      };
    },
    [enabled, minViewportWidth, stopActiveSession]
  );

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (!enabled) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest(INTERACTIVE_SELECTOR)) return;
      if (offsetRef.current.x !== 0 || offsetRef.current.y !== 0) {
        resetPosition();
      }
    },
    [enabled, resetPosition]
  );

  const hasMoved = offset.x !== 0 || offset.y !== 0;
  const dragStyle: React.CSSProperties | undefined = hasMoved
    ? { transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }
    : undefined;

  return {
    setTargetRef,
    dragHandleProps: {
      onPointerDown: handlePointerDown,
      onDoubleClick: handleDoubleClick,
      'data-drag-handle': 'true' as const,
    },
    dragStyle,
    isDragging,
    hasMoved,
    resetPosition,
  };
}
