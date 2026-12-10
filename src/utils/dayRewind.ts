import { GameState } from '../engine/types';
import { hydrateSavedState } from './saveManager';

export const MAX_REWIND_DAYS = 14;
export const PERSISTED_REWIND_DAYS = 5;
const REWIND_STORAGE_KEY = 'black_ledger_day_rewind_v1';

interface PersistedRewindEnvelope {
  seed: number;
  durationMode: GameState['durationMode'];
  difficulty: GameState['difficulty'];
  gameMode: GameState['gameMode'];
  snapshots: GameState[];
}

export function cloneGameState(state: GameState): GameState {
  if (typeof structuredClone === 'function') {
    return structuredClone(state);
  }
  return JSON.parse(JSON.stringify(state)) as GameState;
}

/**
 * Records a clean end-of-day snapshot right before time advances to a newer day.
 * Deduplicates by day number and caps memory usage to the latest MAX_REWIND_DAYS days.
 */
export function pushDayRewindSnapshot(
  history: readonly GameState[],
  prevDayState: GameState
): GameState[] {
  const snap = cloneGameState(prevDayState);
  const filtered = history.filter((item) => item.day < snap.day);
  const next = [...filtered, snap];
  if (next.length > MAX_REWIND_DAYS) {
    return next.slice(next.length - MAX_REWIND_DAYS);
  }
  return next;
}

/**
 * Steps forward multiple days one day at a time, capturing every intermediate day boundary
 * so clicking Rewind after "+7 Days" steps back 1 exact day (e.g. D20 -> D19 -> D18...).
 */
export function advanceMultiDaysWithHistory(
  startState: GameState,
  days: number,
  stepOneDay: (s: GameState) => GameState
): { nextState: GameState; capturedDays: GameState[] } {
  const steps = Math.max(1, Math.floor(Number.isFinite(days) ? days : 1));
  let cur = startState;
  const capturedDays: GameState[] = [];

  for (let i = 0; i < steps; i++) {
    if (
      cur.gameOver ||
      Boolean(cur.activeRaid) ||
      Boolean(cur.activeTrial) ||
      Boolean(cur.council?.electionPending)
    ) {
      break;
    }
    const next = stepOneDay(cur);
    if (next.day > cur.day) {
      capturedDays.push(cloneGameState(cur));
    }
    cur = next;
    if (next === cur && i === 0 && capturedDays.length === 0) {
      // No day progress possible (e.g. blocked state)
      break;
    }
  }

  return { nextState: cur, capturedDays };
}

/**
 * Returns the exact day number that Rewind will jump back to (strictly < currentDay), or null.
 */
export function getPreviousRewindDay(
  history: readonly GameState[],
  currentDay: number
): number | null {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].day < currentDay) {
      return history[i].day;
    }
  }
  return null;
}

/**
 * Pops the exact previous day snapshot (e.g. Day 13 when currently on Day 14),
 * discarding any stale entries >= currentDay and returning a fresh immutable clone.
 */
export function popDayRewindSnapshot(
  history: readonly GameState[],
  currentDay: number
): { targetState: GameState | null; nextHistory: GameState[] } {
  const valid = history.filter((snap) => snap.day < currentDay);
  if (valid.length === 0) {
    return { targetState: null, nextHistory: [] };
  }
  const target = valid[valid.length - 1];
  return {
    targetState: cloneGameState(target),
    nextHistory: valid.slice(0, -1),
  };
}

export function readPersistedRewindHistory(currentState: GameState): GameState[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(REWIND_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<PersistedRewindEnvelope> | null;
    if (!parsed || !Array.isArray(parsed.snapshots)) return [];
    if (
      parsed.seed !== currentState.seed ||
      parsed.durationMode !== currentState.durationMode ||
      parsed.difficulty !== currentState.difficulty ||
      (parsed.gameMode || 'tycoon') !== (currentState.gameMode || 'tycoon')
    ) {
      return [];
    }
    const out: GameState[] = [];
    for (const rawSnap of parsed.snapshots.slice(-PERSISTED_REWIND_DAYS)) {
      if (!rawSnap || typeof rawSnap !== 'object') continue;
      const hydrated = hydrateSavedState(rawSnap);
      if (hydrated.day < currentState.day) {
        out.push(hydrated);
      }
    }
    return out.sort((a, b) => a.day - b.day);
  } catch {
    return [];
  }
}

export function writePersistedRewindHistory(
  history: readonly GameState[],
  currentState: GameState
): void {
  if (typeof localStorage === 'undefined') return;
  const trimmed = history
    .filter((snap) => snap.day < currentState.day)
    .slice(-PERSISTED_REWIND_DAYS);
  if (trimmed.length === 0) {
    clearPersistedRewindHistory();
    return;
  }
  for (let keep = trimmed.length; keep >= 1; keep--) {
    try {
      const payload: PersistedRewindEnvelope = {
        seed: currentState.seed,
        durationMode: currentState.durationMode,
        difficulty: currentState.difficulty,
        gameMode: currentState.gameMode,
        snapshots: trimmed.slice(-keep),
      };
      localStorage.setItem(REWIND_STORAGE_KEY, JSON.stringify(payload));
      return;
    } catch {
      // QuotaExceededError: retry with fewer persisted snapshots
    }
  }
}

export function clearPersistedRewindHistory(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(REWIND_STORAGE_KEY);
  } catch {
    // ignore storage restriction
  }
}
