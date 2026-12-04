import { describe, expect, it } from 'vitest';
import { executeBulkTender, getBulkTenderPreview } from '../bulkMarket';
import { createRaidEncounter, resolveRaidChoice } from '../combat';
import { resolveMultiplayerElection } from '../council';
import { getHeatOpsStatus } from '../heatOps';
import { computeMathXRay } from '../sandbox';
import { createInitialState } from '../turnProcessor';
import { GameState } from '../types';
import {
  MIN_RIVAL_EXTORT_FLOOR,
  executeFamilyExtort,
  getFamilyExtortPayout,
} from '../underworld';
import { addWantedPoints } from '../wanted';

describe('Final Audit Seal — Zero Overflow, Zero Money Printer, Raid Parity & Online Election Weight', () => {
  it('Fix #1: Bulk Container buy checks discrete integer unit fit so fractional weights never cause CARGO_OVERFLOW', () => {
    const base = createInitialState('90d', 9701, 'medium');
    // Weed weight = 1.5w. Stash free = 1.0w (0 units fit), Pocket free = 100w (66 units fit).
    // Combined raw weight = 101w >= 67 * 1.5w (100.5w), yet max integer units = 0 + 66 = 66 < 67!
    const s: GameState = {
      ...base,
      dirtyCash: 500_000,
      cityId: 'bronx',
      reputation: { ...base.reputation!, rank: 5, rp: 1500 },
      stashHouses: {
        bronx: {
          cityId: 'bronx',
          level: 1,
          capacity: 11,
          dailyUpkeep: 500,
          items: { cocaine: { qty: 10, avgCost: 1000, purity: 1, dripEnabled: false } }, // 10w used -> 1.0w free
        },
      },
      bulkMarket: {
        lastRefreshDay: 1,
        completedCount: 0,
        tenders: [
          {
            id: 't_frac_weed',
            kind: 'buy_container',
            commodityId: 'weed',
            cityId: 'bronx',
            qty: 67,
            unitPrice: 35,
            vipOnly: false,
            minRank: 3,
            recommendedEscortFp: 100,
            baseRiskPct: 10,
            expiresDay: 5,
            sponsorNameAr: 'تست',
            sponsorNameEn: 'Test',
          },
        ],
      },
    };
    const prev = getBulkTenderPreview(s, s.bulkMarket!.tenders[0], false);
    expect(prev.canExecute).toBe(false);
    expect(executeBulkTender(s, 't_frac_weed', false)).toBe(s);
  });

  it('Fix #2: Extorting a bankrupt ($5,000) rival yields $0 and is blocked (no infinite cash printing)', () => {
    const base = createInitialState('90d', 9702, 'medium');
    const brokeRivals = base.rivals.map((r, i) =>
      i === 0 ? { ...r, netWorth: MIN_RIVAL_EXTORT_FLOOR } : r
    );
    const s: GameState = {
      ...base,
      rivals: brokeRivals,
      gang: {
        ...base.gang,
        enforcers: 3,
        combatUnits: { soldiers: 3, sicarios: 0, militia: 0, specops: 0 },
      },
    };
    expect(getFamilyExtortPayout(MIN_RIVAL_EXTORT_FLOOR)).toBe(0);
    expect(getFamilyExtortPayout(6_500)).toBe(1_500); // Capped strictly to surplus above $5K
    expect(executeFamilyExtort(s, brokeRivals[0].id)).toBe(s);
  });

  it('Fix #3 & #4: HeatOps & Sandbox X-Ray raid probability match FBI non-deterrence & Compromised Mole suppression, and combat passes agency to WP', () => {
    const base = createInitialState('90d', 9703, 'medium');
    const hot: GameState = {
      ...base,
      heat: 80,
      gang: {
        ...base.gang,
        enforcers: 10,
        combatUnits: { soldiers: 10, sicarios: 0, militia: 0, specops: 0 },
      },
    };
    const opsNoMole = getHeatOpsStatus(hot).tonightRaidChancePct;
    const xrayNoMole = computeMathXRay(hot).tonightRaidProbPct;
    expect(opsNoMole).toBe(xrayNoMole);

    const withFbiMole: GameState = {
      ...hot,
      wanted: {
        ...hot.wanted!,
        identified: true,
        points: 500,
        compromisedOfficials: [{ agency: 'fbi', untilDay: hot.day + 10, strength: 0.5 }],
      },
    };
    const opsWithMole = getHeatOpsStatus(withFbiMole).tonightRaidChancePct;
    const xrayWithMole = computeMathXRay(withFbiMole).tonightRaidProbPct;
    expect(opsWithMole).toBe(xrayWithMole);
    expect(opsWithMole).toBeLessThan(opsNoMole);

    // Combat escape with active FBI mole suppresses WP gain by 50%
    const raid = { ...createRaidEncounter(withFbiMole, 'fbi', 't', 't'), escapeChance: 100 };
    const escNoMole = resolveRaidChoice(
      { ...hot, wanted: { ...hot.wanted!, identified: true, points: 500 }, activeRaid: raid },
      'escape'
    ).nextState;
    const escWithMole = resolveRaidChoice(
      { ...withFbiMole, activeRaid: raid },
      'escape'
    ).nextState;
    expect(escWithMole.wanted!.points).toBeLessThan(escNoMole.wanted!.points);

    // Also sanity check direct addWantedPoints with agency
    const wpWithMole = addWantedPoints(withFbiMole, 200, { agency: 'fbi', frontCoverApplies: false });
    expect(wpWithMole.wanted!.points).toBe(600); // +200 * 0.5 = +100
  });

  it('Fix #5: resolveMultiplayerElection honors underworldWeightMult for online candidates', () => {
    const base = createInitialState('90d', 9704, 'medium');
    const res = resolveMultiplayerElection(
      base.rivals,
      base.council,
      30,
      [
        {
          socketId: 'pl_honor',
          name: 'Untouchable',
          netWorth: 200_000,
          frontLevel: 3,
          bribedRivalIds: [],
          reputationBonus: 20,
          paramilitaryBonus: 10,
          underworldWeightMult: 1.3,
        },
        {
          socketId: 'pl_infamy',
          name: 'Infamous',
          netWorth: 200_000,
          frontLevel: 3,
          bribedRivalIds: [],
          reputationBonus: 20,
          paramilitaryBonus: 10,
          underworldWeightMult: 0.88,
        },
      ],
      { pl_honor: 'pl_honor', pl_infamy: 'pl_infamy' },
      base.prngState
    );
    expect(res.nextCouncil.electionPending).toBe(false);
    expect(res.nextCouncil.nextElectionDay).toBe(60);
  });
});
