import { describe, expect, it } from 'vitest';
import { GAME_UPDATES, LATEST_GAME_UPDATE } from '../../data/updates';
import { normalizeGangState } from '../../data/upgrades';
import {
  COUNCIL_CONSTANTS,
  getRivalGrowthTaper,
  processRivalsAndCouncilTurn,
} from '../council';
import { createInitialState } from '../turnProcessor';
import { GameState } from '../types';
import { WARFARE_CONSTANTS, raidRivalFacility } from '../warfare';

function makeArmedDominationState(seed: number): GameState {
  const base = createInitialState('endless', seed, 'medium', 'domination');
  const normBase = normalizeGangState(base.gang);
  const gang = normalizeGangState({
    ...normBase,
    combatUnits: { soldiers: 10, sicarios: 8, militia: 6, specops: 6 },
    arsenal: {
      ...normBase.arsenal,
      rifle_ak: { qty: 16, ammo: 150, condition: 100 },
      rpg_7: { qty: 3, ammo: 15, condition: 100 },
    },
  });
  return {
    ...base,
    dirtyCash: 500_000,
    cargoLevel: 4,
    gang,
  };
}

describe('v2.4.2 — Living Market Makers & War Economy Rebalance Seal', () => {
  it('1. Caps Concede raid cash strictly at $75K (zero billion-dollar payouts) & preserves spoils hierarchy', () => {
    expect(WARFARE_CONSTANTS.concedeMaxCash).toBe(75_000);
    expect(WARFARE_CONSTANTS.concedeMaxCash).toBeLessThan(WARFARE_CONSTANTS.capSpoilsMax);
    expect(WARFARE_CONSTANTS.capSpoilsMax).toBeLessThan(WARFARE_CONSTANTS.strongholdWinSpoilsMax);

    const dom = makeArmedDominationState(24201);
    const marco = dom.syndicateWorld!.dons.marco;
    const site = marco.assets[0];
    // Simulate an ultra-wealthy $200M Don with weak firepower so Concede triggers
    const megaDonState: GameState = {
      ...dom,
      cityId: site.cityId,
      rivals: dom.rivals.map((r) => (r.id === 'marco' ? { ...r, netWorth: 200_000_000 } : r)),
      syndicateWorld: {
        ...dom.syndicateWorld!,
        dons: {
          ...dom.syndicateWorld!.dons,
          marco: {
            ...marco,
            cash: 130_000_000,
            netWorth: 200_000_000,
            firepower: 50,
            assets: [{ ...site, storedQty: 10, garrison: 1 }],
          },
        },
      },
    };

    const afterRaid = raidRivalFacility(megaDonState, 'marco', site.id, 'smash_grab', 'player');
    const cashGain = afterRaid.dirtyCash - megaDonState.dirtyCash;
    // Total cash gain (concede cash + any tiny overflow fence) must stay bounded near $75K, NEVER millions/billions!
    expect(cashGain).toBeLessThanOrEqual(WARFARE_CONSTANTS.concedeMaxCash + 25_000);
    expect(cashGain).toBeGreaterThanOrEqual(WARFARE_CONSTANTS.concedeMinCash);
  });

  it('2. Smoothly tapers rival Market Maker growth with a realistic $250M ceiling (no $100B runaway)', () => {
    expect(COUNCIL_CONSTANTS.maxRivalNetWorth).toBe(250_000_000);
    expect(getRivalGrowthTaper(250_000)).toBe(1.0);
    expect(getRivalGrowthTaper(5_500_000)).toBeLessThan(0.8);
    expect(getRivalGrowthTaper(5_500_000)).toBeGreaterThan(0.42);
    expect(getRivalGrowthTaper(30_000_000)).toBeLessThan(0.42);
    expect(getRivalGrowthTaper(80_000_000)).toBe(0.05);
  });

  it('3. Living Market Makers stay active in markets AND experience genuine trading/bust losses over time', () => {
    let cur = createInitialState('endless', 24203, 'medium', 'tycoon');
    let observedLossDays = 0;
    let observedGainDays = 0;

    for (let day = 1; day <= 180; day++) {
      const prevNwById = Object.fromEntries(cur.rivals.map((r) => [r.id, r.netWorth]));
      const res = processRivalsAndCouncilTurn(cur, 'player');
      for (const r of res.nextRivals) {
        const prev = prevNwById[r.id] ?? r.netWorth;
        if (r.netWorth < prev) observedLossDays++;
        else if (r.netWorth > prev) observedGainDays++;
        expect(r.netWorth).toBeLessThanOrEqual(COUNCIL_CONSTANTS.maxRivalNetWorth);
        expect(Number.isFinite(r.netWorth)).toBe(true);
      }
      cur = {
        ...cur,
        day: cur.day + 1,
        prngState: res.nextPrng,
        rivals: res.nextRivals,
        council: { ...res.nextCouncil, electionPending: false },
        saturation: res.nextSaturation,
        thirst: res.nextThirst,
      };
    }

    // Dons genuinely win AND lose while remaining healthy Market Makers driving saturation/thirst!
    expect(observedGainDays).toBeGreaterThan(100);
    expect(observedLossDays).toBeGreaterThan(10);
    expect(Object.keys(cur.saturation).length).toBeGreaterThan(0);
    const maxNw = Math.max(...cur.rivals.map((r) => r.netWorth));
    expect(maxNw).toBeGreaterThan(80_000);
    expect(maxNw).toBeLessThan(20_000_000);
  });

  it('4. Disrupted Dons and 0-asset Dons bleed real operating overhead instead of phantom growth', () => {
    const base = createInitialState('endless', 24204, 'medium', 'domination');
    const disruptedState: GameState = {
      ...base,
      rivals: base.rivals.map((r) =>
        r.id === 'marco' ? { ...r, netWorth: 200_000, disruptedDaysLeft: 3 } : r
      ),
    };
    const afterDisrupt = processRivalsAndCouncilTurn(disruptedState, 'player');
    const marcoAfterDisrupt = afterDisrupt.nextRivals.find((r) => r.id === 'marco')!;
    expect(marcoAfterDisrupt.netWorth).toBeLessThan(200_000);

    // Zero active facilities -> bleeds daily overhead toward $0
    const zeroSiteState: GameState = {
      ...base,
      rivals: base.rivals.map((r) => (r.id === 'marco' ? { ...r, netWorth: 100_000 } : r)),
      syndicateWorld: {
        ...base.syndicateWorld!,
        dons: {
          ...base.syndicateWorld!.dons,
          marco: {
            ...base.syndicateWorld!.dons.marco,
            netWorth: 100_000,
            cash: 65_000,
            assets: [],
          },
        },
      },
    };
    const afterZeroSite = processRivalsAndCouncilTurn(zeroSiteState, 'player');
    const marcoZero = afterZeroSite.nextRivals.find((r) => r.id === 'marco')!;
    expect(marcoZero.netWorth).toBeLessThan(100_000);
  });

  it('5. Updates changelog promotes v2.4.2 as LATEST_GAME_UPDATE', () => {
    expect(LATEST_GAME_UPDATE.version).toBe('v2.4.2');
    expect(GAME_UPDATES.some((u) => u.version === 'v2.4.2')).toBe(true);
  });
});
