import { describe, expect, it } from 'vitest';
import {
  castElectionVote,
  issueExpandedCouncilDecree,
  issueGodfatherDecree,
  lobbyRival,
  processRivalsAndCouncilTurn,
  resolveMultiplayerElection,
  setAutoVoteMode,
} from '../council';
import { COUNCIL_V2_CONFIG } from '../councilDecrees';
import { createInitialState } from '../turnProcessor';
import { AutoVoteMode, GameState } from '../types';
import {
  executeFamilyExtort,
  executeFamilyGift,
  getFamilyExtortPayout,
  getFamilyGiftCost,
  getUnderworldTributeCost,
  normalizeUnderworldRepState,
  washUnderworldReputation,
} from '../underworld';

describe('Phase 1D Part 1 — Underworld & Council Security, Cycle-Free DAG & Determinism Seal (L3/L4)', () => {
  it('1. underworld.ts seals NaN free-spend bypasses, NaN tribute cost, forged wash direction & normalizes optional fields', () => {
    const base = createInitialState('90d', 13101, 'medium');
    const rival = base.rivals[0];

    // NormalizedUnderworldRepState guarantees numeric cooldowns & eventSeq
    const norm = normalizeUnderworldRepState({ score: Number.NaN });
    expect(norm.score).toBe(0);
    expect(norm.washCooldownUntil).toBe(1);
    expect(norm.familyActionCooldownUntil).toBe(1);
    expect(norm.eventSeq).toBe(0);

    // P1 Security Fix: NaN dirtyCash MUST NOT produce NaN tribute cost or allow free Tribute/BloodStatement/Gift!
    const nanState: GameState = {
      ...base,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...base.bank, checking: 0 },
      gang: { ...base.gang, enforcers: 4, combatUnits: { soldiers: 4, sicarios: 0, militia: 0, specops: 0 } },
    };
    expect(Number.isFinite(getUnderworldTributeCost(nanState))).toBe(true);
    expect(getUnderworldTributeCost(nanState)).toBe(10_000);
    expect(washUnderworldReputation(nanState, 'honor')).toBe(nanState);
    expect(washUnderworldReputation(nanState, 'infamous')).toBe(nanState);
    expect(executeFamilyGift(nanState, rival.id)).toBe(nanState);

    // Forged direction must be a strict no-op (never fall through to Blood Statement!)
    const rich: GameState = {
      ...base,
      dirtyCash: 50_000,
      gang: { ...base.gang, enforcers: 4, combatUnits: { soldiers: 4, sicarios: 0, militia: 0, specops: 0 } },
    };
    expect(washUnderworldReputation(rich, 'forged_dir' as 'honor')).toBe(rich);
    expect(getFamilyGiftCost(Number.NaN)).toBe(5_000);
    expect(getFamilyExtortPayout(Number.NaN)).toBe(0);

    // Valid Gift & Extort succeed cleanly with finite outputs
    const afterGift = executeFamilyGift(rich, rival.id);
    expect(afterGift.dirtyCash).toBeLessThan(rich.dirtyCash);
    expect(afterGift.underworldRep!.score).toBe(45);

    const readyExtort: GameState = { ...rich, day: 10 };
    const afterExtort = executeFamilyExtort(readyExtort, rival.id);
    expect(afterExtort.dirtyCash).toBeGreaterThan(readyExtort.dirtyCash);
    expect(afterExtort.underworldRep!.score).toBeLessThan(0);
  });

  it('2. council.ts rejects forged AutoVoteMode, blocks NaN free lobbying/decrees & validates sanction targets before spending', () => {
    const base = createInitialState('90d', 13102, 'medium', 'domination');
    const rival = base.rivals[0];

    // Forged auto-vote mode is ignored safely
    expect(setAutoVoteMode(base, 'hacked' as AutoVoteMode)).toBe(base);
    expect(setAutoVoteMode(base, 'self').council.autoVoteMode).toBe('self');

    // P1 Security Fix: NaN dirtyCash MUST block lobbyRival, bribe_precinct, fbi_tipoff & expanded decrees!
    const nanGodfather: GameState = {
      ...base,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...base.bank, checking: 0 },
      council: { ...base.council, godfatherId: 'player', decreeCooldownUntil: 1 },
    };
    expect(lobbyRival(nanGodfather, rival.id)).toBe(nanGodfather);
    expect(issueGodfatherDecree(nanGodfather, 'bribe_precinct')).toBe(nanGodfather);
    expect(issueGodfatherDecree(nanGodfather, 'fbi_tipoff', rival.id)).toBe(nanGodfather);
    expect(issueExpandedCouncilDecree(nanGodfather, 'market_embargo', { cityId: 'bronx', commodityId: 'cocaine' })).toBe(nanGodfather);

    // Validate-before-spend: council_sanction with missing/invalid targetRivalId MUST NOT spend cash!
    const richGf: GameState = {
      ...base,
      dirtyCash: 100_000,
      council: { ...base.council, godfatherId: 'player', decreeCooldownUntil: 1 },
    };
    expect(issueExpandedCouncilDecree(richGf, 'council_sanction', {})).toBe(richGf);
    expect(issueExpandedCouncilDecree(richGf, 'council_sanction', { targetRivalId: 'nonexistent_don' })).toBe(richGf);
  });

  it('3. council.ts resets legitimacy on Multiplayer election win & executes classic + Council 2.0 decrees cleanly', () => {
    const base = createInitialState('90d', 13103, 'medium', 'domination');

    // MP election resets collapsed legitimacy (15 -> initialLegitimacy 75) so new Godfather doesn't immediately face a snap coup!
    const collapsedCouncil = { ...base.council, legitimacy: 15, electionPending: true };
    const mpRes = resolveMultiplayerElection(
      base.rivals,
      collapsedCouncil,
      30,
      [{ socketId: 'sock-1', name: 'Don Alpha', netWorth: 200_000, frontLevel: 3, bribedRivalIds: base.rivals.map((r) => r.id) }],
      { 'sock-1': 'sock-1' },
      base.prngState
    );
    expect(mpRes.nextCouncil.godfatherId).toBe('sock-1');
    expect(mpRes.nextCouncil.legitimacy).toBe(COUNCIL_V2_CONFIG.initialLegitimacy);

    // Solo election & decree execution with NaN heat resilience
    const pendingSolo: GameState = {
      ...base,
      dirtyCash: 150_000,
      heat: Number.NaN,
      rivals: base.rivals.map((r) => ({ ...r, bribedForElection: true })),
      council: { ...base.council, electionPending: true },
    };
    const elected = castElectionVote(pendingSolo, 'player');
    expect(elected.council.godfatherId).toBe('player');

    const afterBribe = issueGodfatherDecree(elected, 'bribe_precinct');
    expect(Number.isFinite(afterBribe.heat)).toBe(true);
    expect(afterBribe.dirtyCash).toBe(150_000 - 8_000);

    const readyExpanded: GameState = {
      ...afterBribe,
      day: afterBribe.day + 5,
      council: { ...afterBribe.council, decreeCooldownUntil: 1 },
    };
    const afterFloor = issueExpandedCouncilDecree(readyExpanded, 'price_floor', { category: 'stimulants' });
    expect(afterFloor.council.activeDecrees?.length).toBe(1);
    expect(afterFloor.council.activeDecrees?.[0].kind).toBe('price_floor');

    // Daily rivals & council turn stays deterministic & finite
    const turn1 = processRivalsAndCouncilTurn(afterFloor, 'player');
    const turn2 = processRivalsAndCouncilTurn(afterFloor, 'player');
    expect(turn1).toEqual(turn2);
    expect(Number.isFinite(turn1.dirtyCashDelta)).toBe(true);
    expect(Number.isFinite(turn1.heatDelta)).toBe(true);
  });
});
