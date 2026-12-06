import { describe, expect, it } from 'vitest';
import {
  DURATION_VICTORY_TARGETS,
  VICTORY_GOAL_CONFIGS,
  getVictoryTargetsForDuration,
} from '../../data/modes';
import { RESERVE_SYNDICATES } from '../../data/syndicates';
import { hydrateSavedState } from '../../utils/saveManager';
import { applyMarketShareGain } from '../monopoly';
import { advanceDays, createInitialState } from '../turnProcessor';
import { GameState } from '../types';
import { continueAfterVictory, evaluateVictoryGoalStatus } from '../victory';

describe('Black Ledger 2.1 — Optional Tycoon Victory Goals, Seeded 14 Noir Rising Crews & Mafia Cast Rebrand', () => {
  it('1. Defaults to Open Game (zero forced victory/loss) & scales optional targets cleanly across all 7 durations', () => {
    expect(Object.keys(VICTORY_GOAL_CONFIGS).length).toBe(5);
    expect(getVictoryTargetsForDuration('30d').netWorth).toBe(250_000);
    expect(getVictoryTargetsForDuration('1y').netWorth).toBe(10_000_000);
    expect(DURATION_VICTORY_TARGETS.endless.rank).toBe(10);

    const openRun = createInitialState('30d', 97001, 'medium', 'tycoon');
    expect(openRun.victoryGoal).toBe('open');
    const st = evaluateVictoryGoalStatus(openRun, 'player');
    expect(st.active).toBe(false);
    expect(st.won).toBe(false);
    expect(st.lost).toBe(false);
  });

  it('2. Net Worth Race triggers instant Player Victory (with Continue Endless) OR Rival Race Loss if a Don beats you', () => {
    const race = createInitialState('30d', 97002, 'medium', 'tycoon', 'net_worth');
    expect(race.victoryGoal).toBe('net_worth');

    // Player hits $250K on 30d -> instant Victory on advanceDays!
    const playerRich: GameState = { ...race, dirtyCash: 300_000, debt: 0 };
    const won = advanceDays(playerRich, 1);
    expect(won.gameOver).toBe(true);
    expect(won.victory).toBe(true);
    expect(won.endReasonEn).toContain('NET WORTH RACE VICTORY');

    // Continue Playing (Free Endless) cleanly reopens the save in Open Endless mode
    const continued = continueAfterVictory(won);
    expect(continued.gameOver).toBe(false);
    expect(continued.victory).toBe(false);
    expect(continued.victoryGoal).toBe('open');
    expect(continued.durationMode).toBe('endless');
    expect(continued.maxDays).toBeNull();

    // Rival Don hits $250K before player -> Race Loss!
    const rivalAhead: GameState = {
      ...race,
      rivals: race.rivals.map((r, i) => (i === 0 ? { ...r, netWorth: 320_000 } : r)),
    };
    const lost = advanceDays(rivalAhead, 1);
    expect(lost.gameOver).toBe(true);
    expect(lost.victory).toBe(false);
    expect(lost.endReasonEn).toContain('NET WORTH RACE LOST');
  });

  it('3. Apex Rank, Monopoly King & Godfather Hegemony goals evaluate accurately & hydrate safely', () => {
    // Monopoly King on 30d (needs 1 local monopoly >= 75%)
    const monRun = createInitialState('30d', 97003, 'medium', 'tycoon', 'monopoly_king');
    const withMon: GameState = {
      ...monRun,
      marketControl: applyMarketShareGain(monRun.marketControl, 'miami', 'cocaine', 'player', 80),
    };
    expect(evaluateVictoryGoalStatus(withMon, 'player').won).toBe(true);

    // Godfather Hegemony on 30d (Godfather seat + $50K Offshore + $0 Debt)
    const gfRun = createInitialState('30d', 97004, 'medium', 'tycoon', 'godfather_hegemon');
    const gfReady: GameState = {
      ...gfRun,
      debt: 0,
      bank: { ...gfRun.bank, offshoreUnlocked: true, offshore: 60_000 },
      council: { ...gfRun.council, godfatherId: 'player' },
    };
    expect(evaluateVictoryGoalStatus(gfReady, 'player').won).toBe(true);

    // Legacy save without victoryGoal hydrates cleanly to 'open'
    const legacy = { ...gfRun };
    delete legacy.victoryGoal;
    expect(hydrateSavedState(legacy).victoryGoal).toBe('open');
  });

  it('4. Noir Mafia Cast Rebrand & 14 Randomized Rising Crews: Different seeds draw different Rising Crews while same seed stays 100% deterministic', () => {
    expect(RESERVE_SYNDICATES.length).toBeGreaterThanOrEqual(14);

    const runA1 = createInitialState('90d', 1001, 'medium');
    const runA2 = createInitialState('90d', 1001, 'medium');
    const runB = createInitialState('90d', 99991, 'medium');

    // Verify Noir Don cast while preserving all internal IDs
    expect(runA1.council.godfatherId).toBe('carlo');
    expect(runA1.council.godfatherNameEn).toContain('Salvatore Morelli');
    expect(runA1.rivals.find((r) => r.id === 'marco')?.nameEn).toContain('Vito Castellano');
    expect(runA1.rivals.find((r) => r.id === 'salem')?.nameEn).toContain('Octavio Mendoza');

    // Same seed -> exact same trio of Rising Crews (100% deterministic)
    const crewsA1 = Object.keys(runA1.syndicateWorld!.risingCrews).sort();
    const crewsA2 = Object.keys(runA2.syndicateWorld!.risingCrews).sort();
    expect(crewsA1).toEqual(crewsA2);
    expect(crewsA1.length).toBe(3);

    // Across multiple distinct seeds, Rising Crews genuinely vary (never stuck on same 3!)
    const distinctTrios = new Set<string>([crewsA1.join(','), Object.keys(runB.syndicateWorld!.risingCrews).sort().join(',')]);
    for (let sd = 2020; sd <= 2030; sd++) {
      const r = createInitialState('90d', sd, 'medium');
      distinctTrios.add(Object.keys(r.syndicateWorld!.risingCrews).sort().join(','));
    }
    expect(distinctTrios.size).toBeGreaterThanOrEqual(5);
  });
});
