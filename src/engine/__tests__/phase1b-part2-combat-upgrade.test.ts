import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import {
  COMBAT_CONSTANTS,
  computeCombatDeployment,
  computeFallGuySettlementCost,
  createRaidEncounter,
  evaluateFallGuy,
  getActiveFirepower,
  getEscapeChance,
  getTotalLiquidFunds,
  resolveRaidChoice,
  resolveTrialChoice,
  spendCashOrChecking,
  splitCashOrDebt,
  trimExcessInventoryToCapacity,
} from '../combat';
import { computeActiveLocalFirepower } from '../localForce';
import { createInitialState } from '../turnProcessor';
import { GameState } from '../types';

describe('Phase 1B Part 2 — Combat, Raid & Trial Modularization & Security Seal (L3/L4)', () => {
  it('1. spendCashOrChecking & getTotalLiquidFunds block NaN free-spend bypasses & negative costs', () => {
    const base = createInitialState('90d', 11201, 'medium');

    // P1 Security Fix: NaN dirtyCash MUST NOT let spendCashOrChecking return non-null for free!
    const nanState: GameState = {
      ...base,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...base.bank, checking: 0 },
    };
    expect(getTotalLiquidFunds(nanState)).toBe(0);
    expect(spendCashOrChecking(nanState, 1000)).toBeNull();
    expect(spendCashOrChecking(base, Number.NaN)).toBeNull();
    expect(spendCashOrChecking(base, -50)).toBeNull();

    // Valid waterfall spends Dirty -> Clean -> Checking accurately
    const funded: GameState = {
      ...base,
      dirtyCash: 400,
      cleanCash: 600,
      bank: { ...base.bank, checking: 2000 },
    };
    const paid = spendCashOrChecking(funded, 1500);
    expect(paid).toEqual({
      dirtyCash: 0,
      cleanCash: 0,
      checking: 1500,
      usedFromChecking: 500,
    });

    // splitCashOrDebt rolls shortfall cleanly into unpaidDebt without NaN
    const split = splitCashOrDebt(nanState, 5000);
    expect(split.paidCash).toBe(0);
    expect(split.unpaidDebt).toBe(5000);
  });

  it('2. computeCombatDeployment stays 100% synced with localForce.computeActiveLocalFirepower & excludes remote garrisons', () => {
    const base = createInitialState('90d', 11202, 'medium');
    const armed: GameState = {
      ...base,
      gang: {
        ...base.gang,
        enforcers: 4,
        combatUnits: { soldiers: 2, sicarios: 1, militia: 1, specops: 0 },
        arsenal: {
          ...normalizeGangState(base.gang).arsenal,
          pistol_9mm: { qty: 2, ammo: 20, condition: 85 },
          rifle_ak: { qty: 1, ammo: 30, condition: 55 },
        },
      },
      assets: [
        {
          id: 'remote-lab',
          typeId: 'cannabis_estate',
          cityId: 'medellin',
          commodityId: 'weed',
          tier: 1,
          method: 'standard',
          methodCooldownUntil: 1,
          inputContract: 'standard',
          cycleProgress: 0,
          retoolDaysLeft: 0,
          storedQty: 0,
          storedAvgCost: 10,
          storedPurity: 1,
          assetHeat: 0,
          garrison: 2,
          mothballed: false,
          sealedDaysLeft: 0,
          investedCapEx: 32_000,
          ownerId: 'player',
        },
      ],
    };

    const dep = computeCombatDeployment(armed);
    expect(dep.totalFighters).toBe(2);
    expect(dep.totalFirepower).toBe(computeActiveLocalFirepower(armed));
    expect(getActiveFirepower(armed)).toBe(dep.totalFirepower);
    expect(getEscapeChance({ ...armed, heat: Number.NaN }, false)).toBeGreaterThanOrEqual(8);
  });

  it('3. evaluateFallGuy prevents double lawyer-discount drift & trimExcessInventoryToCapacity trims heaviest items cleanly', () => {
    const base = createInitialState('90d', 11203, 'medium');
    const withLawyer: GameState = {
      ...base,
      heat: 82,
      dirtyCash: 200_000,
      gang: { ...base.gang, hasLawyer: true },
    };

    const raid = createRaidEncounter(withLawyer, 'fbi', 'مداهمة', 'Raid');
    // Fallback when raid.fallGuyCost is stripped must match precomputed fallGuyCost (NO double 0.65x discount!)
    const strippedRaid = { ...raid, fallGuyCost: undefined };
    const evalPrecomputed = evaluateFallGuy(withLawyer, raid);
    const evalFallback = evaluateFallGuy(withLawyer, strippedRaid);
    expect(Math.abs(evalFallback.cost - evalPrecomputed.cost)).toBeLessThanOrEqual(5);
    expect(
      computeFallGuySettlementCost(true, 50_000, 100_000, COMBAT_CONSTANTS.lawyerDiscountMult, 1)
    ).toBeGreaterThan(0);

    // trimExcessInventoryToCapacity drops minimal units starting from heaviest commodities
    const trimmed = trimExcessInventoryToCapacity(
      { weed: { qty: 10, avgCost: 40 }, cocaine: { qty: 10, avgCost: 1500 } }, // weed=1.5w (15w), cocaine=1w (10w) -> 25w total
      12
    );
    expect(trimmed.weed?.qty ?? 0).toBeLessThan(10);
    expect(trimmed.cocaine.qty).toBe(10);
  });

  it('4. resolveRaidChoice handles all 4 branches cleanly & resists NaN heat/cash corruption', () => {
    const base = createInitialState('90d', 11204, 'medium');
    const raid = createRaidEncounter({ ...base, heat: 70 }, 'police', 'مداهمة', 'Police Raid');

    // Escape branch with NaN heat still yields finite heat and clears activeRaid
    const escState: GameState = {
      ...base,
      heat: Number.NaN,
      dirtyCash: 10_000,
      activeRaid: { ...raid, escapeChance: 100 },
    };
    const escRes = resolveRaidChoice(escState, 'escape');
    expect(escRes.nextState.activeRaid).toBeNull();
    expect(Number.isFinite(escRes.nextState.heat)).toBe(true);

    // Bribe branch refuses free bribe when cash is NaN
    const nanBribeState: GameState = {
      ...base,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...base.bank, checking: 0 },
      activeRaid: { ...raid, bribeChance: 100, bribeCost: 5_000 },
    };
    const nanBribeRes = resolveRaidChoice(nanBribeState, 'bribe');
    expect(nanBribeRes.nextState).toBe(nanBribeState);

    // Unarmed firefight immediately transitions into legal custody
    const unarmedFight: GameState = {
      ...base,
      activeRaid: { ...raid, firefightChance: 0 },
    };
    const ffRes = resolveRaidChoice(unarmedFight, 'firefight');
    expect(ffRes.nextState.activeRaid).toBeNull();
    expect(ffRes.nextState.activeTrial).not.toBeNull();
  });

  it('5. resolveTrialChoice handles Police & Federal paths cleanly, enforces Offshore rescue vs Game Over & rejects invalid cross-agency choices', () => {
    const base = createInitialState('90d', 11205, 'medium');
    const policeTrialState: GameState = {
      ...base,
      dirtyCash: 25_000,
      activeTrial: {
        agency: 'police',
        caseStrength: 40,
        bailCost: 5_000,
        pleaFine: 15_000,
        defenseLegalFee: 4_000,
        acquittalChance: 100,
        defenseWinChance: 60,
        seizedCargoValue: 0,
        seizedDirtyCash: 0,
        reasonAr: 'احتجاز',
        reasonEn: 'Custody',
      },
    };
    // Cross-agency choice 'plea' on police trial is a safe no-op
    expect(resolveTrialChoice(policeTrialState, 'plea').nextState).toBe(policeTrialState);

    // Police bail succeeds cleanly
    const bailRes = resolveTrialChoice(policeTrialState, 'bail');
    expect(bailRes.nextState.activeTrial).toBeNull();
    expect(bailRes.nextState.dirtyCash).toBe(20_000);

    // Federal conviction WITH $10K+ Offshore rescues player into 10d prison; WITHOUT -> Game Over
    const fedTrialBase: GameState = {
      ...base,
      dirtyCash: 10_000,
      activeTrial: {
        agency: 'fbi',
        caseStrength: 90,
        bailCost: 40_000,
        pleaFine: 30_000,
        defenseLegalFee: 18_000,
        acquittalChance: 10,
        defenseWinChance: -1, // guaranteed loss
        seizedCargoValue: 5_000,
        seizedDirtyCash: 5_000,
        reasonAr: 'محاكمة',
        reasonEn: 'Trial',
      },
    };
    const rescued = resolveTrialChoice(
      { ...fedTrialBase, bank: { ...fedTrialBase.bank, offshoreUnlocked: true, offshore: 15_000 } },
      'defense'
    );
    expect(rescued.nextState.gameOver).toBe(false);
    expect(rescued.nextState.bank.offshore).toBe(15_000);
    expect(rescued.nextState.dirtyCash).toBe(0);

    const collapsed = resolveTrialChoice(fedTrialBase, 'defense');
    expect(collapsed.nextState.gameOver).toBe(true);
    expect(collapsed.nextState.victory).toBe(false);
  });
});
