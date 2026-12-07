import { Dispatch, MutableRefObject, SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import { advanceDays } from '../engine/turnProcessor';
import { GameState } from '../engine/types';

const MAX_AUTO_END_DAYS = 3650;
const SOLO_AUTO_TICK_MS = 1500;

export function useAutoAdvanceState() {
  const [autoEndDay, setAutoEndDay] = useState(false);
  const [autoEndDaysTarget, setAutoEndDaysTarget] = useState<number>(0);
  const [autoDaysRemaining, setAutoDaysRemaining] = useState<number | null>(null);

  const autoEndDayRef = useRef<boolean>(false);
  const autoDaysRemainingRef = useRef<number | null>(null);

  useEffect(() => {
    autoEndDayRef.current = autoEndDay;
  }, [autoEndDay]);

  useEffect(() => {
    autoDaysRemainingRef.current = autoDaysRemaining;
  }, [autoDaysRemaining]);

  const stopAutoEndDay = useCallback(() => {
    autoEndDayRef.current = false;
    autoDaysRemainingRef.current = null;
    setAutoEndDay(false);
    setAutoDaysRemaining(null);
  }, []);

  const updateAutoDaysRemaining = useCallback((next: number | null) => {
    autoDaysRemainingRef.current = next;
    setAutoDaysRemaining(next);
  }, []);

  const handleToggleAutoEndDay = useCallback(() => {
    setAutoEndDay((prev) => {
      const next = !prev;
      const nextRem = next && autoEndDaysTarget > 0 ? autoEndDaysTarget : null;
      autoEndDayRef.current = next;
      autoDaysRemainingRef.current = nextRem;
      setAutoDaysRemaining(nextRem);
      return next;
    });
  }, [autoEndDaysTarget]);

  const handleChangeAutoEndDaysTarget = useCallback((raw: number) => {
    const clean = Math.max(
      0,
      Math.min(MAX_AUTO_END_DAYS, Math.floor(Number.isFinite(raw) ? raw : 0))
    );
    setAutoEndDaysTarget(clean);
    if (autoEndDayRef.current) {
      const nextRem = clean > 0 ? clean : null;
      autoDaysRemainingRef.current = nextRem;
      setAutoDaysRemaining(nextRem);
    }
  }, []);

  return {
    autoEndDay,
    autoEndDaysTarget,
    autoDaysRemaining,
    autoEndDayRef,
    autoDaysRemainingRef,
    stopAutoEndDay,
    updateAutoDaysRemaining,
    handleToggleAutoEndDay,
    handleChangeAutoEndDaysTarget,
  };
}

interface SoloAutoAdvanceEffectOptions {
  autoEndDay: boolean;
  isOnline: boolean;
  localState: GameState;
  setLocalState: Dispatch<SetStateAction<GameState>>;
  autoDaysRemainingRef: MutableRefObject<number | null>;
  stopAutoEndDay: () => void;
  updateAutoDaysRemaining: (next: number | null) => void;
}

/** Auto End Day — Solo Mode (stops cleanly upon any crisis, election, or ultimatum). */
export function useSoloAutoAdvanceEffect({
  autoEndDay,
  isOnline,
  localState,
  setLocalState,
  autoDaysRemainingRef,
  stopAutoEndDay,
  updateAutoDaysRemaining,
}: SoloAutoAdvanceEffectOptions): void {
  useEffect(() => {
    if (!autoEndDay || isOnline) return;
    if (
      localState.gameOver ||
      localState.activeRaid ||
      localState.activeTrial ||
      localState.council?.electionPending ||
      Boolean(localState.warfare?.pendingUltimatum)
    ) {
      const stopTimer = window.setTimeout(stopAutoEndDay, 0);
      return () => window.clearTimeout(stopTimer);
    }
    const timer = window.setInterval(() => {
      setLocalState((s) => {
        const next = advanceDays(s, 1);
        if (next.day > s.day && autoDaysRemainingRef.current !== null) {
          const nextLeft = autoDaysRemainingRef.current - 1;
          if (nextLeft <= 0) {
            queueMicrotask(() => stopAutoEndDay());
          } else {
            queueMicrotask(() => updateAutoDaysRemaining(nextLeft));
          }
        }
        return next;
      });
    }, SOLO_AUTO_TICK_MS);
    return () => window.clearInterval(timer);
  }, [
    autoEndDay,
    isOnline,
    localState.gameOver,
    localState.activeRaid,
    localState.activeTrial,
    localState.council?.electionPending,
    localState.warfare?.pendingUltimatum,
    autoDaysRemainingRef,
    setLocalState,
    stopAutoEndDay,
    updateAutoDaysRemaining,
  ]);
}
