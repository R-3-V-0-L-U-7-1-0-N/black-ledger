import React from 'react';
import { createPortal } from 'react-dom';

interface OverlayPortalProps {
  children: React.ReactNode;
}

/**
 * Mounts modal & bottom-sheet overlays directly onto `document.body` so they can NEVER be trapped
 * inside `<main className="relative z-10">` or clipped behind TopBar / MobileBottomNav.
 * Falls back cleanly to inline children during SSR (`renderToStaticMarkup`) tests.
 */
export const OverlayPortal: React.FC<OverlayPortalProps> = ({ children }) => {
  if (typeof document === 'undefined' || !document.body) {
    return <>{children}</>;
  }
  return createPortal(children, document.body);
};
