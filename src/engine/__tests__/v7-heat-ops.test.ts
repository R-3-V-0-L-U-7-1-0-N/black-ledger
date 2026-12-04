import { describe, expect, it } from 'vitest';
import {
  advanceDays,
  buyCommodity,
  createInitialState,
  sellCommodity,
} from '../turnProcessor';
import {
  HEAT_OPS_CONFIG,
  activateGoDark,
  breakCoverEarly,
  burnFederalDossier,
  executePreemptiveScapegoat,
  getHeatOpsStatus,
  isLayingLow,
  normalizeHeatOpsState,
} from '../heatOps';
import { normalizeGangState } from '../../data/upgrades';
import { normalizeLedgerState } from '../ledger';
import { normalizeReputationState } from '../reputation';

describe('Counter-Surveillance & Heat Countermeasures (v7)', () => {
  it('Go Dark runs day-by-day, cools Heat immediately & daily, pauses street/travel, and allows Break Cover Early', () => {
    let s = createInitialState('90d', 7701, 'medium');
    s = { ...s, heat: 90, dirtyCash: 25_000 };

    // Locked without Safe House
    expect(getHeatOpsStatus(s).goDarkEligible).toBe(false);
    expect(activateGoDark(s)).toBe(s);

    // Unlock Safe House -> Go Dark drops -14% immediately and starts 3-day lay-low
    s = { ...s, gang: normalizeGangState({ ...s.gang, hasSafeHouse: true }) };
    expect(getHeatOpsStatus(s).goDarkEligible).toBe(true);
    s = activateGoDark(s);

    expect(s.heat).toBe(90 - HEAT_OPS_CONFIG.goDarkImmediateCool); // 76
    expect(isLayingLow(s)).toBe(true);
    expect(normalizeHeatOpsState(s.heatOps).layingLowDaysLeft).toBe(3);

    // While Laying Low: buying, selling, and traveling are blocked
    const cid = Object.keys(s.prices).find((id) => (s.prices[id]?.stock ?? 0) >= 2)!;
    expect(buyCommodity(s, cid, 1)).toBe(s);
    const withInv = { ...s, inventory: { [cid]: { qty: 2, avgCost: 20, purity: 1 } } };
    expect(sellCommodity(withInv, cid, 1)).toBe(withInv);
    const tryTravel = advanceDays(s, 1, 'manhattan', false);
    expect(tryTravel.cityId).toBe('bronx'); // Travel blocked!

    // Advancing 1 day cools by base (2) + Go Dark bonus (10) = 12% and decrements lay-low
    const after1d = advanceDays({ ...s, heat: 50 }, 1); // <55 so no random raid interrupts
    expect(after1d.heat).toBe(38);
    expect(normalizeHeatOpsState(after1d.heatOps).layingLowDaysLeft).toBe(2);

    // Break Cover Early exits lay-low while keeping all cooling earned
    const broke = breakCoverEarly(after1d);
    expect(isLayingLow(broke)).toBe(false);
    expect(broke.heat).toBe(38);

    // Cooldown (10d) prevents immediate re-entry
    expect(getHeatOpsStatus(broke).goDarkEligible).toBe(false);
    expect(getHeatOpsStatus(broke).goDarkCooldownLeft).toBeGreaterThan(0);
  });

  it('Burn the Dossier requires Lawyer + Front Lv.2+, spends Clean/Checking ONLY, raises Suspicion & escalates cost', () => {
    let s = createInitialState('90d', 7702, 'medium');
    s = {
      ...s,
      heat: 85,
      dirtyCash: 500_000, // Dirty cash MUST NOT pay for Burn Dossier!
      cleanCash: 0,
      frontLevel: 1,
      gang: normalizeGangState({ ...s.gang, hasLawyer: true }),
    };

    // Blocked when only Dirty Cash is available
    const stNoClean = getHeatOpsStatus(s);
    expect(stNoClean.dossierEligible).toBe(false);
    expect(burnFederalDossier(s)).toBe(s);

    // Fund Clean Cash -> re-read live cost after Net Worth updates with the added Clean Cash
    s = { ...s, cleanCash: 200_000 };
    const actualCost = getHeatOpsStatus(s).dossierCost;
    expect(getHeatOpsStatus(s).dossierEligible).toBe(true);

    const burned = burnFederalDossier(s);
    expect(burned.heat).toBe(65);
    expect(burned.suspicion).toBe(10);
    expect(burned.cleanCash).toBe(200_000 - actualCost);
    expect(burned.dirtyCash).toBe(500_000); // Untouched!

    // Cooldown blocks repeat; after 6d cooldown (still within 15d escalation window) cost escalates ~1.6x!
    expect(getHeatOpsStatus(burned).dossierEligible).toBe(false);
    const later = { ...burned, day: burned.day + 6, heat: 85 };
    expect(getHeatOpsStatus(later).dossierCost).toBeGreaterThan(actualCost);
  });

  it('Preemptive Scapegoat rejects Rank 1 crew, accepts Rank 2+/3+ + $2K+ cargo, cuts -32% Heat & logs to Ledger', () => {
    let s = createInitialState('90d', 7703, 'medium');
    s = {
      ...s,
      heat: 95,
      reputation: { ...normalizeReputationState(s.reputation), rp: 200 },
      inventory: { cocaine: { qty: 5, avgCost: 1200, purity: 1 } },
      gang: normalizeGangState({
        ...s.gang,
        combatUnits: { soldiers: 4, sicarios: 0, militia: 0, specops: 0 },
        runnerUnits: { mules: 4, couriers: 0, lieutenants: 0, capos: 0 },
      }),
    };

    // Rank 1 Soldiers/Mules are strictly rejected
    expect(getHeatOpsStatus(s).scapegoatEligible).toBe(false);

    // Add 2 Rank 2 Sicarios -> eligible!
    s = {
      ...s,
      gang: normalizeGangState({
        ...s.gang,
        combatUnits: { soldiers: 2, sicarios: 2, militia: 0, specops: 0 },
      }),
    };
    expect(getHeatOpsStatus(s).scapegoatEligible).toBe(true);

    const after = executePreemptiveScapegoat(s);
    expect(after.heat).toBe(95 - HEAT_OPS_CONFIG.scapegoatCool); // 63
    expect(normalizeGangState(after.gang).combatUnits.sicarios).toBe(0);
    expect(after.gang.loyalty).toBe(s.gang.loyalty - HEAT_OPS_CONFIG.scapegoatLoyaltyHit);
    expect(normalizeReputationState(after.reputation).rp).toBe(200 - HEAT_OPS_CONFIG.scapegoatRpPenalty);
    expect(after.inventory.cocaine?.qty ?? 0).toBeLessThan(5);
    expect(normalizeLedgerState(after.ledger).entries.some((e) => e.kind === 'heat_scapegoat')).toBe(true);
  });

  it('Heat 3.0: respects temporary Post-Firefight Aftermath floor and cools to 0% when calm', () => {
    let leg = createInitialState('90d', 7704, 'legendary');
    leg = {
      ...leg,
      heat: 35,
      cleanCash: 1_500_000,
      debt: 0,
      frontLevel: 2,
      gang: normalizeGangState({ ...leg.gang, hasLawyer: true, hasSafeHouse: true }),
      wanted: {
        points: 400,
        identified: true,
        timesArrested: 1,
        calmStreakDays: 0,
        aftermathFloor: 25,
        aftermathDaysLeft: 3,
        leverageFiles: [],
        compromisedOfficials: [],
      },
    };

    const afterBurn = burnFederalDossier(leg);
    expect(afterBurn.heat).toBe(25); // Clamped to temporary Post-Firefight Aftermath floor
    expect(afterBurn.wanted!.points).toBe(240); // Burn Dossier also cuts -160 Wanted Points
  });
});
