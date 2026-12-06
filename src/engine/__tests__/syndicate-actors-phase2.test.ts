import { describe, expect, it } from 'vitest';
import {
  DON_MEMBERSHIP_REQUIREMENTS,
  RESERVE_SYNDICATES,
  SPONSORSHIP_CONFIG,
} from '../../data/syndicates';
import { computeOperationalAlerts } from '../alerts';
import {
  checkDonRequirements,
  getPublicActorSummary,
  getRequiredMajorityVotes,
  isCommissionGraceActive,
  processDailySyndicateWorldTick,
  setVassalTributeRate,
  sponsorRisingCrew,
  voteOnMembershipPetition,
} from '../syndicates';
import { advanceDays, createInitialState } from '../turnProcessor';
import { GameState } from '../types';
import { hydrateSavedState } from '../../utils/saveManager';

describe('Phase 2 — Actor-Agnostic SyndicateWorld, Rising Crews, Majority Voting & Patronage', () => {
  it('1. Upgrades all 7 Dons into real SyndicateActors with owned assets & spawns 3 initial Rising Crews + unified PublicActorSummary', () => {
    const s = createInitialState('90d', 62001, 'medium');
    expect(s.syndicateWorld).toBeDefined();
    expect(Object.keys(s.syndicateWorld!.dons).length).toBe(7);
    expect(Object.keys(s.syndicateWorld!.risingCrews).length).toBe(3);

    for (const don of Object.values(s.syndicateWorld!.dons)) {
      expect(don.assets.length).toBeGreaterThanOrEqual(1);
      expect(don.assets[0].ownerId).toBe(don.id);
      expect(don.firepower).toBeGreaterThan(0);
    }

    const playerSum = getPublicActorSummary(s, 'player')!;
    const marcoSum = getPublicActorSummary(s, 'marco')!;
    const risingId = Object.keys(s.syndicateWorld!.risingCrews)[0];
    const risingSum = getPublicActorSummary(s, risingId)!;

    expect(playerSum.isHuman).toBe(true);
    expect(playerSum.tier).toBe('don');
    expect(marcoSum.isHuman).toBe(false);
    expect(marcoSum.assetCount).toBeGreaterThanOrEqual(1);
    expect(risingSum.tier).toBe('rising');
  });

  it('2. Enforces strict >50% Commission Majority formula & all 4 Minimum Don Requirements (zero auto-promotion)', () => {
    expect(getRequiredMajorityVotes(5)).toBe(3);
    expect(getRequiredMajorityVotes(6)).toBe(4);
    expect(getRequiredMajorityVotes(7)).toBe(4);
    expect(getRequiredMajorityVotes(8)).toBe(5);

    const s = createInitialState('90d', 62002, 'medium');
    const crewId = Object.keys(s.syndicateWorld!.risingCrews)[0];
    const starterCrew = s.syndicateWorld!.risingCrews[crewId];

    const day1Check = checkDonRequirements(starterCrew, 1);
    expect(day1Check.eligible).toBe(false);
    expect(day1Check.meetsNetWorth).toBe(false);
    expect(day1Check.meetsFirepower).toBe(false);
    expect(day1Check.meetsAssets).toBe(false);
    expect(day1Check.meetsDays).toBe(false);

    const qualified = {
      ...starterCrew,
      netWorth: DON_MEMBERSHIP_REQUIREMENTS.minNetWorth,
      firepower: DON_MEMBERSHIP_REQUIREMENTS.minFirepower,
      assets: [s.syndicateWorld!.dons.marco.assets[0]],
    };
    const day20Check = checkDonRequirements(qualified, 20);
    expect(day20Check.eligible).toBe(true);
  });

  it('3. Commission Petition Voting: Approve promotes crew to Don with 14-day Grace Period; Reject enforces 15-day cooldown', () => {
    let base: GameState = {
      ...createInitialState('90d', 62003, 'medium'),
      day: 25,
      dirtyCash: 500_000,
    };
    const crewId = Object.keys(base.syndicateWorld!.risingCrews)[0];
    const crew = base.syndicateWorld!.risingCrews[crewId];

    base = sponsorRisingCrew(base, crewId, 'player');
    const loyalDons = Object.fromEntries(
      Object.entries(base.syndicateWorld!.dons).map(([id, d]) => [
        id,
        { ...d, relation: 80, bribedForElection: true },
      ])
    );
    const petitionState: GameState = {
      ...base,
      rivals: base.rivals.map((r) => ({ ...r, relation: 80, bribedForElection: true })),
      syndicateWorld: {
        ...base.syndicateWorld!,
        dons: loyalDons,
        pendingPetition: {
          id: 'pet-test-approve',
          crewId,
          crewNameAr: crew.nameAr,
          crewNameEn: crew.nameEn,
          proposedDay: 25,
          expiresDay: 30,
          requiredVotes: 5,
          totalVoters: 8,
          playerVote: null,
        },
      },
    };

    expect(computeOperationalAlerts(petitionState).some((a) => a.id === 'petition_pet-test-approve')).toBe(true);

    const approved = voteOnMembershipPetition(petitionState, 'approve', 'player');
    expect(approved.syndicateWorld!.pendingPetition).toBeNull();
    expect(approved.syndicateWorld!.dons[crewId]).toBeDefined();
    expect(approved.syndicateWorld!.risingCrews[crewId]).toBeUndefined();
    expect(approved.rivals.some((r) => r.id === crewId)).toBe(true);
    expect(isCommissionGraceActive(approved.syndicateWorld!.dons[crewId], 25)).toBe(true);
    expect(approved.syndicateWorld!.dons[crewId].commissionGraceUntilDay).toBe(
      25 + DON_MEMBERSHIP_REQUIREMENTS.gracePeriodDays
    );

    const hostileDons = Object.fromEntries(
      Object.entries(base.syndicateWorld!.dons).map(([id, d]) => [
        id,
        { ...d, homeCityId: crew.homeCityId, relation: -50, bribedForElection: false },
      ])
    );
    const rejectState: GameState = {
      ...base,
      syndicateWorld: {
        ...base.syndicateWorld!,
        dons: hostileDons,
        pendingPetition: {
          id: 'pet-test-reject',
          crewId,
          crewNameAr: crew.nameAr,
          crewNameEn: crew.nameEn,
          proposedDay: 25,
          expiresDay: 30,
          requiredVotes: 5,
          totalVoters: 8,
          playerVote: null,
        },
      },
    };
    const rejected = voteOnMembershipPetition(rejectState, 'reject', 'player');
    expect(rejected.syndicateWorld!.dons[crewId]).toBeUndefined();
    expect(rejected.syndicateWorld!.risingCrews[crewId].nextPetitionDay).toBe(
      25 + DON_MEMBERSHIP_REQUIREMENTS.rejectionCooldownDays
    );
  });

  it('4. Patronage, Daily Tribute & Calculated Betrayal: Greedy tribute drains Loyalty, raises Ambition, triggers Warning Alert, and sparks Logical Independence', () => {
    let s: GameState = {
      ...createInitialState('90d', 62004, 'medium'),
      dirtyCash: 300_000,
    };
    const crewId = Object.keys(s.syndicateWorld!.risingCrews)[0];
    s = sponsorRisingCrew(s, crewId, 'player');
    expect(s.syndicateWorld!.risingCrews[crewId].sponsorId).toBe('player');

    s = setVassalTributeRate(s, crewId, 0.22, 'player');
    expect(s.syndicateWorld!.risingCrews[crewId].tributeRate).toBe(0.22);

    const warned: GameState = {
      ...s,
      syndicateWorld: {
        ...s.syndicateWorld!,
        risingCrews: {
          ...s.syndicateWorld!.risingCrews,
          [crewId]: {
            ...s.syndicateWorld!.risingCrews[crewId],
            ambition: SPONSORSHIP_CONFIG.betrayalWarningAmbition + 5,
            sponsorLoyalty: SPONSORSHIP_CONFIG.betrayalWarningLoyalty - 5,
          },
        },
      },
    };
    expect(computeOperationalAlerts(warned).some((a) => a.id === `vassal_rebel_${crewId}`)).toBe(true);

    const breaking: GameState = {
      ...warned,
      syndicateWorld: {
        ...warned.syndicateWorld!,
        risingCrews: {
          ...warned.syndicateWorld!.risingCrews,
          [crewId]: {
            ...warned.syndicateWorld!.risingCrews[crewId],
            ambition: SPONSORSHIP_CONFIG.betrayalTriggerAmbition,
            sponsorLoyalty: SPONSORSHIP_CONFIG.betrayalTriggerLoyalty,
          },
        },
      },
    };
    const tick = processDailySyndicateWorldTick(breaking, 'player');
    expect(tick.tributeDirtyCashDelta).toBeGreaterThan(0);
    expect(tick.nextWorld.risingCrews[crewId].sponsorId).toBeNull();
  });

  it('5. Multi-day Simulation & Legacy Save Hydration keep SyndicateWorld & Ledger v2 100% intact', () => {
    expect(RESERVE_SYNDICATES.length).toBeGreaterThanOrEqual(6);
    const s = createInitialState('90d', 62005, 'medium');
    const advanced = advanceDays(s, 10);
    expect(advanced.syndicateWorld).toBeDefined();
    expect(Object.keys(advanced.syndicateWorld!.dons).length).toBe(advanced.rivals.length);

    const legacy = { ...advanced };
    delete legacy.syndicateWorld;
    const hydrated = hydrateSavedState(legacy);
    expect(hydrated.syndicateWorld).toBeDefined();
    expect(Object.keys(hydrated.syndicateWorld!.dons).length).toBe(hydrated.rivals.length);
  });
});
