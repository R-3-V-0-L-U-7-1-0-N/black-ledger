import { describe, expect, it } from 'vitest';
import { createInitialState } from '../turnProcessor';
import { FacilityRaidMode, GameState } from '../types';
import {
  eliminateSyndicateDon,
  evaluateRivalWarResponse,
  isAtWar,
  negotiateWarTruce,
  normalizeWarfareState,
  processDailyWarfareTick,
  raidRivalFacility,
  respondToUltimatum,
  spendWarFunds,
} from '../warfare';

describe('Phase 1D Part 2 — Warfare Modularization, Security & Election-Safe Escalation Seal (L3/L4)', () => {
  it('1. spendWarFunds, negotiateWarTruce & respondToUltimatum seal NaN free-spend bypasses & forged inputs', () => {
    const dom = createInitialState('90d', 13201, 'medium', 'domination');
    const nanState: GameState = {
      ...dom,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...dom.bank, checking: 0 },
      warfare: {
        ...normalizeWarfareState(dom.warfare),
        activeWars: [
          {
            id: 'war-nan-1',
            actorA: 'player',
            actorB: 'marco',
            startedDay: 1,
            expiresDay: 16,
            aggressorId: 'player',
            casualtiesA: 0,
            casualtiesB: 0,
          },
        ],
        pendingUltimatum: {
          id: 'ult-nan-1',
          fromRivalId: 'marco',
          fromNameAr: 'فيتو',
          fromNameEn: 'Vito',
          cityId: 'local_docks',
          demandCash: 20_000,
          issuedDay: 1,
          deadlineDay: 3,
          reasonAr: 'إنذار',
          reasonEn: 'Ultimatum',
        },
      },
    };

    // P1 Security Fix: NaN dirtyCash MUST block spendWarFunds, Truce, and Ultimatum Pay!
    expect(spendWarFunds(nanState, 5_000)).toBeNull();
    expect(negotiateWarTruce(nanState, 'marco', 'player')).toBe(nanState);
    expect(respondToUltimatum(nanState, 'pay', 'player')).toBe(nanState);

    // Forged choice / mode are strict no-ops (no fallthrough!)
    const funded = { ...nanState, dirtyCash: 80_000 };
    expect(respondToUltimatum(funded, 'forged_choice' as 'pay', 'player')).toBe(funded);
    const marcoSite = funded.syndicateWorld!.dons.marco.assets[0];
    expect(
      raidRivalFacility(funded, 'marco', marcoSite.id, 'forged_mode' as FacilityRaidMode, 'player')
    ).toBe(funded);

    // evaluateRivalWarResponse handles NaN/0 attacker FP cleanly
    expect(evaluateRivalWarResponse({ firepower: 100, archetype: 'enforcer' }, Number.NaN)).toBe('vendetta');
    expect(evaluateRivalWarResponse({ firepower: Number.NaN, archetype: 'ghost' }, 200)).toBe('concede');
  });

  it('2. eliminateSyndicateDon purges dead wars, marketControl shares & stale grievances cleanly', () => {
    const dom = createInitialState('90d', 13202, 'medium', 'domination');
    const withGrievances: GameState = {
      ...dom,
      warfare: {
        ...normalizeWarfareState(dom.warfare),
        grievances: [
          {
            id: 'cb-dead-1',
            victimId: 'player',
            againstId: 'marco',
            reasonAr: 'سبب',
            reasonEn: 'Reason',
            createdDay: 1,
            expiresDay: 16,
            consumed: false,
          },
          {
            id: 'cb-keep-1',
            victimId: 'player',
            againstId: 'viktor',
            reasonAr: 'سبب',
            reasonEn: 'Reason',
            createdDay: 1,
            expiresDay: 16,
            consumed: false,
          },
        ],
      },
    };

    const eliminated = eliminateSyndicateDon(withGrievances, 'marco', 'سقط', 'Fell');
    expect(eliminated.syndicateWorld!.dons.marco).toBeUndefined();
    expect(eliminated.warfare!.grievances.some((g) => g.againstId === 'marco')).toBe(false);
    expect(eliminated.warfare!.grievances.some((g) => g.againstId === 'viktor')).toBe(true);
  });

  it('3. processDailyWarfareTick auto-escalates expired ultimatums even on Election Day & stays bit-exact deterministic', () => {
    const dom = createInitialState('90d', 13203, 'medium', 'domination');
    const expiredOnElection: GameState = {
      ...dom,
      day: 30,
      council: { ...dom.council, electionPending: true },
      warfare: {
        ...normalizeWarfareState(dom.warfare),
        pendingUltimatum: {
          id: 'ult-exp-30',
          fromRivalId: 'marco',
          fromNameAr: 'فيتو',
          fromNameEn: 'Vito',
          cityId: 'local_docks',
          demandCash: 25_000,
          issuedDay: 27,
          deadlineDay: 29,
          reasonAr: 'إنذار',
          reasonEn: 'Ultimatum',
        },
      },
    };

    // Player manual call is locked during electionPending, but daily tick MUST still auto-escalate expired ultimatum!
    expect(respondToUltimatum(expiredOnElection, 'defy', 'player')).toBe(expiredOnElection);

    const ticked1 = processDailyWarfareTick(expiredOnElection, 'player');
    const ticked2 = processDailyWarfareTick(expiredOnElection, 'player');
    expect(ticked1).toEqual(ticked2);
    expect(ticked1.warfare!.pendingUltimatum).toBeNull();
    expect(isAtWar(ticked1.warfare, 'player', 'marco', 30)).toBe(true);
  });
});
