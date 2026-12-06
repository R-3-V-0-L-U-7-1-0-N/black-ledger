import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import {
  assignAssetGarrison,
  buildAsset,
  clampAssetGarrisons,
  getAssetDailyOpEx,
  liquidateAsset,
  switchAssetCommodity,
} from '../assets';
import { withdrawChecking, withdrawOffshore } from '../bank';
import { resolveTrialChoice } from '../combat';
import { computeEmpireAnalytics } from '../ledgerAnalytics';
import { processDebtCollectorTick } from '../loanShark';
import { createInitialState } from '../turnProcessor';
import { GameState } from '../types';
import { executeFamilyExtort, normalizeUnderworldRepState } from '../underworld';

describe('Round 2 Sectors C & D Deep Audit Seal — Smurfing, Extortion, Garrisons, Flip Sync & Analytics', () => {
  it('1. Sector C #1 Fix: Cumulative daily tracking closes Checking & Offshore Smurfing exploits', () => {
    // High-heat Checking smurfing: two $6,000 withdrawals in one day cross $10K bracket -> triggers +4% Suspicion!
    let s: GameState = {
      ...createInitialState('90d', 99301, 'medium'),
      heat: 85,
      suspicion: 0,
      bank: {
        checking: 100_000,
        offshore: 1_000_000,
        offshoreUnlocked: true,
        cds: [],
        bonds: [],
      },
    };
    s = withdrawChecking(s, 6_000);
    expect(s.suspicion).toBe(0);
    s = withdrawChecking(s, 6_000);
    expect(s.suspicion).toBe(4);
    expect(s.bankWithdrawnToday).toBe(12_000);

    // Offshore smurfing: Front Lv.0 safeWireCap = $250K -> withdrawing $200K then $200K triggers suspicion on 2nd wire!
    let off: GameState = { ...s, suspicion: 0, frontLevel: 0 };
    off = withdrawOffshore(off, 200_000);
    expect(off.suspicion).toBe(0);
    off = withdrawOffshore(off, 200_000);
    expect(off.suspicion).toBeGreaterThan(0);
    expect(off.offshoreWithdrawnToday).toBe(400_000);
  });

  it('2. Sector D #2 Fix: Extortion requires FREE enforcers, scales payout by real Firepower, syncs SyndicateWorld & enforces Grace Period', () => {
    const base = createInitialState('90d', 99302, 'medium', 'domination');
    const normG = normalizeGangState(base.gang);
    let s: GameState = {
      ...base,
      dirtyCash: 300_000,
      frontLevel: 2,
      cityId: 'chefchaouen',
      gang: normalizeGangState({
        ...normG,
        combatUnits: { soldiers: 2, sicarios: 0, militia: 0, specops: 0 },
      }),
    };
    // Garrison both soldiers in a facility -> 0 free enforcers -> extortion strictly blocked!
    s = buildAsset(s, 'cannabis_estate', 'chefchaouen', 'player');
    s = assignAssetGarrison(s, s.assets[0].id, 2);
    expect(executeFamilyExtort(s, 'marco')).toBe(s);

    // Free the 2 unarmed soldiers vs strong armed crew -> armed crew extracts strictly higher tribute!
    const unarmedFree = assignAssetGarrison(s, s.assets[0].id, -2);
    const armedFree: GameState = {
      ...unarmedFree,
      gang: normalizeGangState({
        ...normalizeGangState(unarmedFree.gang),
        combatUnits: { soldiers: 6, sicarios: 4, militia: 2, specops: 2 },
        arsenal: {
          ...normalizeGangState(unarmedFree.gang).arsenal,
          rifle_ak: { qty: 8, ammo: 60, condition: 100 },
        },
      }),
    };
    const richRivals = unarmedFree.rivals.map((r) => (r.id === 'marco' ? { ...r, netWorth: 400_000 } : r));
    const extUnarmed = executeFamilyExtort({ ...unarmedFree, rivals: richRivals }, 'marco');
    const extArmed = executeFamilyExtort({ ...armedFree, rivals: richRivals }, 'marco');
    expect(extArmed.dirtyCash - armedFree.dirtyCash).toBeGreaterThan(
      extUnarmed.dirtyCash - unarmedFree.dirtyCash
    );
    // SyndicateWorld Don synced & victim receives Casus Belli!
    expect(extArmed.syndicateWorld!.dons.marco.netWorth).toBeLessThan(
      armedFree.syndicateWorld!.dons.marco.netWorth
    );
    expect(extArmed.warfare!.grievances.some((g) => g.victimId === 'marco' && g.againstId === 'player')).toBe(true);

    // Extorting a Don inside 14-day Commission Grace Period inflicts -350 Infamy & 15d Sanction!
    const graceState: GameState = {
      ...armedFree,
      rivals: richRivals,
      syndicateWorld: {
        ...armedFree.syndicateWorld!,
        dons: {
          ...armedFree.syndicateWorld!.dons,
          marco: { ...armedFree.syndicateWorld!.dons.marco, commissionGraceUntilDay: armedFree.day + 10 },
        },
      },
    };
    const brokeGrace = executeFamilyExtort(graceState, 'marco');
    expect(normalizeUnderworldRepState(brokeGrace.underworldRep).score).toBe(-350);
    expect(brokeGrace.warfare!.sanctionedUntilDay).toBeGreaterThan(graceState.day);
  });

  it('3. Sector C #3, #6 & Sector D #4, #5 Fixes: Garrison clamping, Go Dark Asset Guards, Trial Flip Sync & Duplicate OpEx in Ledger Analytics', () => {
    let s: GameState = {
      ...createInitialState('90d', 99303, 'hard'),
      dirtyCash: 2_000_000,
      frontLevel: 4,
      cityId: 'tijuana',
      gang: normalizeGangState({
        ...normalizeGangState(createInitialState('90d', 99303, 'hard').gang),
        combatUnits: { soldiers: 2, sicarios: 0, militia: 0, specops: 0 },
      }),
    };
    s = buildAsset(s, 'synthetic_lab', 'tijuana', 'player');
    s = buildAsset(s, 'synthetic_lab', 'tijuana', 'player'); // Duplicate!
    s = assignAssetGarrison(s, s.assets[0].id, 2);

    // Ledger Analytics assetOpEx MUST include Duplicate Drag (matches getAssetDailyOpEx(a, state.assets))
    const analytics = computeEmpireAnalytics(s, 'player');
    const exactOpEx = s.assets.reduce((sum, a) => sum + getAssetDailyOpEx(a, s.assets), 0);
    expect(analytics.burn.assetOpEx).toBe(exactOpEx);

    // Go Dark blocks operational asset mutations (switch, liquidate, garrison)
    const darkState: GameState = {
      ...s,
      heatOps: { ...s.heatOps!, layingLowDaysLeft: 2 },
    };
    expect(switchAssetCommodity(darkState, darkState.assets[0].id, 'ecstasy')).toBe(darkState);
    expect(liquidateAsset(darkState, darkState.assets[0].id)).toBe(darkState);
    expect(assignAssetGarrison(darkState, darkState.assets[0].id, -1)).toBe(darkState);

    // Loan Shark Collector enforcer loss clamps facility garrison immediately (zero ghost guards!)
    const brokeDebt: GameState = {
      ...s,
      day: 10,
      dirtyCash: 0,
      cleanCash: 0,
      bank: { ...s.bank, checking: 0 },
      debt: 50_000,
      inventory: {},
      loanShark: { loansTaken: 1, lastLoanDay: 1, collectorDueDay: 10, timesCollected: 0 },
    };
    const coll = processDebtCollectorTick(brokeDebt);
    expect(coll.triggered).toBe(true);
    const totalGarrAfter = coll.nextState.assets.reduce((sum, a) => sum + a.garrison, 0);
    expect(totalGarrAfter).toBeLessThanOrEqual(coll.nextState.gang.enforcers);
    expect(clampAssetGarrisons(s.assets, 1)[0].garrison).toBe(1);

    // Federal Trial 'flip' syncs SyndicateWorld Don wealth & issues Casus Belli!
    const withTrial: GameState = {
      ...s,
      activeTrial: {
        agency: 'fbi',
        caseStrength: 80,
        bailCost: 0,
        pleaFine: 40_000,
        defenseLegalFee: 20_000,
        acquittalChance: 0,
        defenseWinChance: 30,
        seizedCargoValue: 0,
        seizedDirtyCash: 0,
        reasonAr: 'قضية',
        reasonEn: 'Federal indictment',
      },
    };
    const marcoBefore = withTrial.syndicateWorld!.dons.marco.netWorth;
    const flipped = resolveTrialChoice(withTrial, 'flip', 'marco', 'player', true).nextState;
    expect(flipped.syndicateWorld!.dons.marco.netWorth).toBeLessThan(marcoBefore);
    expect(flipped.warfare!.grievances.some((g) => g.victimId === 'marco' && g.againstId === 'player')).toBe(true);
  });
});
