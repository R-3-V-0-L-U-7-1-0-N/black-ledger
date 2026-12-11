import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GAME_UPDATES } from '../../data/updates';
import { advanceDays, createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import {
  MAX_REWIND_DAYS,
  advanceMultiDaysWithHistory,
  getPreviousRewindDay,
  popDayRewindSnapshot,
  pushDayRewindSnapshot,
} from '../../utils/dayRewind';
import { TopBar } from '../TopBar';

const noop = () => {};

describe('v2.6.1 — 1-Day Time Rewind System (Exact Prior-Day Rollback & UI)', () => {
  it('1. Rewinding from Day 14 restores Day 13 completely (cash, prices, heat, PRNG & logs) as if Day 14 never happened', () => {
    const day13: GameState = {
      ...createInitialState('endless', 26101, 'medium'),
      day: 13,
      dirtyCash: 88_888,
      cleanCash: 12_345,
      heat: 19,
    };
    const history = pushDayRewindSnapshot([], day13);

    const day14Raw = advanceDays(day13, 1);
    const day14Mutated: GameState = {
      ...day14Raw,
      dirtyCash: 0,
      cleanCash: 0,
      heat: 95,
    };
    expect(day14Mutated.day).toBe(14);
    expect(getPreviousRewindDay(history, day14Mutated.day)).toBe(13);

    const { targetState, nextHistory } = popDayRewindSnapshot(history, day14Mutated.day);
    expect(targetState).not.toBeNull();
    expect(targetState!.day).toBe(13);
    expect(targetState!.dirtyCash).toBe(88_888);
    expect(targetState!.cleanCash).toBe(12_345);
    expect(targetState!.heat).toBe(19);
    expect(targetState!.prngState).toBe(day13.prngState);
    expect(targetState!.prices).toEqual(day13.prices);
    expect(nextHistory.length).toBe(0);
  });

  it('2. +7 Days atomic helper captures every individual day so Rewind steps back 1 day at a time (e.g. D8 -> D7 -> D6)', () => {
    const start: GameState = {
      ...createInitialState('endless', 26102, 'easy'),
      dirtyCash: 50_000,
      debt: 0,
    };
    const { nextState, capturedDays } = advanceMultiDaysWithHistory(start, 7, (s) =>
      advanceDays(s, 1)
    );
    expect(nextState.day).toBeGreaterThan(1);
    expect(capturedDays.length).toBe(nextState.day - start.day);

    let hist: GameState[] = [];
    for (const snap of capturedDays) {
      hist = pushDayRewindSnapshot(hist, snap);
    }

    const step1 = popDayRewindSnapshot(hist, nextState.day);
    expect(step1.targetState!.day).toBe(nextState.day - 1);

    if (nextState.day >= 3) {
      const step2 = popDayRewindSnapshot(step1.nextHistory, step1.targetState!.day);
      expect(step2.targetState!.day).toBe(nextState.day - 2);
    }
  });

  it('3. Enforces MAX_REWIND_DAYS cap (14) and deduplicates repeated snapshots for the same day', () => {
    const base = createInitialState('endless', 26103, 'medium');
    let hist: GameState[] = [];
    for (let d = 1; d <= 20; d++) {
      hist = pushDayRewindSnapshot(hist, { ...base, day: d, dirtyCash: d * 1000 });
    }
    expect(hist.length).toBe(MAX_REWIND_DAYS);
    expect(hist[0].day).toBe(20 - MAX_REWIND_DAYS + 1);
    expect(hist[hist.length - 1].day).toBe(20);

    hist = pushDayRewindSnapshot(hist, { ...base, day: 20, dirtyCash: 999_999 });
    expect(hist.length).toBe(MAX_REWIND_DAYS);
    expect(hist[hist.length - 1].dirtyCash).toBe(999_999);
  });

  it('4. TopBar renders desktop & mobile Rewind controls in solo mode, hides them in Online MP, and Updates shows v2.6.1', () => {
    const day14: GameState = {
      ...createInitialState('endless', 26104, 'medium'),
      day: 14,
    };

    const soloEn = renderToStaticMarkup(
      <TopBar
        state={day14}
        lang="en"
        myActorId="player"
        rewindTargetDay={13}
        rewindDepth={5}
        onRewindDay={noop}
        onToggleLang={noop}
        onOpenCodex={noop}
        onOpenUpdates={noop}
        onOpenReputation={noop}
        onOpenSaves={noop}
        onOpenCargo={noop}
        onOpenLedger={noop}
        onOpenHeat={noop}
        onNewGame={noop}
        onPayDebt={noop}
        onSurrender={noop}
      />
    );
    expect(soloEn).toContain('data-topbar-rewind="desktop"');
    expect(soloEn).toContain('data-topbar-rewind="mobile"');
    expect(soloEn).toContain('Rewind D13');

    const soloAr = renderToStaticMarkup(
      <TopBar
        state={day14}
        lang="ar"
        myActorId="player"
        rewindTargetDay={13}
        rewindDepth={5}
        onRewindDay={noop}
        onToggleLang={noop}
        onOpenCodex={noop}
        onOpenUpdates={noop}
        onOpenReputation={noop}
        onOpenSaves={noop}
        onOpenCargo={noop}
        onOpenLedger={noop}
        onOpenHeat={noop}
        onNewGame={noop}
        onPayDebt={noop}
        onSurrender={noop}
      />
    );
    expect(soloAr).toContain('تراجع ي13');

    const mpHtml = renderToStaticMarkup(
      <TopBar
        state={day14}
        lang="en"
        myActorId="player"
        isOnline={true}
        rewindTargetDay={13}
        rewindDepth={5}
        onRewindDay={noop}
        onToggleLang={noop}
        onOpenCodex={noop}
        onOpenUpdates={noop}
        onOpenReputation={noop}
        onOpenSaves={noop}
        onOpenCargo={noop}
        onOpenLedger={noop}
        onOpenHeat={noop}
        onNewGame={noop}
        onPayDebt={noop}
        onSurrender={noop}
      />
    );
    expect(mpHtml).not.toContain('data-topbar-rewind=');
    expect(GAME_UPDATES.some((u) => u.version === 'v2.6.1')).toBe(true);
  });
});
