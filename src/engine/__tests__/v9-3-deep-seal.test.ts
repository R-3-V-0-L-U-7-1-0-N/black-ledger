import { describe, expect, it } from 'vitest';
import {
  advanceDays,
  createInitialState,
  gangAction,
} from '../turnProcessor';
import {
  createRaidEncounter,
  resolveRaidChoice,
  resolveTrialChoice,
} from '../combat';
import {
  cancelWholesaleListing,
  postWholesaleListing,
} from '../economy';
import {
  activateGoDark,
  breakCoverEarly,
} from '../heatOps';
import {
  buildAsset,
  collectAssetOutput,
  liquidateAsset,
  upgradeAsset,
} from '../assets';
import { applySandboxAction } from '../sandbox';
import {
  hydrateSavedState,
  parseAndValidateSaveFile,
} from '../../utils/saveManager';
import { normalizeReputationState } from '../reputation';

describe('Extended Deep Inspection Seal (v9.3 — S0/S1/S2/S3)', () => {
  it('S0.1 & S2.10: rejects corrupted load_snapshot / NaN sandbox inputs and clamps malicious .blsave imports', () => {
    const base = createInitialState('90d', 9301, 'medium');

    const badSnap = applySandboxAction(base, {
      kind: 'load_snapshot',
      snapshot: { day: 5, bank: null, gang: null } as any,
    });
    expect(badSnap).toBe(base);

    const nanCash = applySandboxAction(base, {
      kind: 'add_cash',
      dirty: Number.NaN,
      clean: Number.POSITIVE_INFINITY,
    });
    expect(Number.isFinite(nanCash.dirtyCash)).toBe(true);
    expect(Number.isFinite(nanCash.cleanCash)).toBe(true);

    const maliciousJson = JSON.stringify({
      ...base,
      frontLevel: 99,
      cargoLevel: -5,
      heat: 999,
      dirtyCash: Number.NaN,
      bank: { checking: -500, offshore: 100, offshoreUnlocked: true, cds: 'bad', bonds: null },
    });
    const parsed = parseAndValidateSaveFile(maliciousJson);
    expect(parsed.ok).toBe(true);
    const st = parsed.envelope!.state;
    expect(st.frontLevel).toBe(5);
    expect(st.cargoLevel).toBe(0);
    expect(st.heat).toBe(100);
    expect(st.dirtyCash).toBe(0);
    expect(Array.isArray(st.bank.cds)).toBe(true);
    expect(Array.isArray(st.bank.bonds)).toBe(true);
    expect(hydrateSavedState({ ...base, frontLevel: 42 } as any).frontLevel).toBe(5);
  });

  it('S0.3 & S0.4: customs interception advances day cleanly and deferTimeAdvance keeps online state.day locked', () => {
    let s = createInitialState('90d', 9302, 'hard');
    s = {
      ...s,
      dirtyCash: 300_000,
      heat: 95,
      gang: { ...s.gang, hasFakePassport: true },
      inventory: { fentanyl: { qty: 100, avgCost: 3000, purity: 1 } },
    };
    const afterTravel = advanceDays(s, 3, 'tokyo', false);
    expect(afterTravel.day).toBe(s.day + 3);
    if (afterTravel.activeRaid) {
      expect(afterTravel.cityId).toBe('tokyo');
    }

    const onTrial = {
      ...s,
      day: 10,
      bank: { ...s.bank, offshoreUnlocked: true, offshore: 20_000 },
      activeTrial: {
        agency: 'fbi' as const,
        caseStrength: 99,
        bailCost: 0,
        pleaFine: 10_000,
        defenseLegalFee: 10_000,
        acquittalChance: 0,
        defenseWinChance: 0,
        seizedCargoValue: 0,
        seizedDirtyCash: 0,
        reasonAr: 't',
        reasonEn: 't',
      },
    };
    const mpConvict = resolveTrialChoice(onTrial, 'defense', undefined, 'pl-online-1', true);
    expect(mpConvict.nextState.day).toBe(10);
    expect(mpConvict.deferredDays).toBe(10);
  });

  it('S1.5: breaking Go Dark cover on the SAME day (0 nights hidden) reverts the instant -14% Heat drop', () => {
    let s = createInitialState('90d', 9303, 'medium');
    s = { ...s, heat: 88, gang: { ...s.gang, hasSafeHouse: true } };

    const hiding = activateGoDark(s);
    expect(hiding.heat).toBe(74);

    const aborted = breakCoverEarly(hiding);
    expect(aborted.heat).toBe(88);
    expect(aborted.heatOps?.layingLowDaysLeft).toBe(0);
  });

  it('S1.6: Wholesale Undercut -> Cancel preserves origAvgCost (blocks fake profit & RP farming)', () => {
    let s = createInitialState('90d', 9304, 'medium');
    s = {
      ...s,
      inventory: { cocaine: { qty: 10, avgCost: 2500, purity: 1 } },
      wholesaleListings: [],
    };
    s = postWholesaleListing(s, 'cocaine', 10, 'undercut', false, 'player');
    const lot = s.wholesaleListings![0];
    expect(lot.origAvgCost).toBe(2500);

    const cancelled = cancelWholesaleListing(s, lot.id, 'player');
    expect(cancelled.inventory.cocaine?.avgCost).toBe(2500);
  });

  it('S1.7 & S2.11: Build -> Liquidate -> Build awards milestone RP only ONCE per blueprint & blocks asset ops during Go Dark', () => {
    let s = createInitialState('90d', 9305, 'medium');
    s = {
      ...s,
      dirtyCash: 300_000,
      frontLevel: 2,
      cityId: 'chefchaouen',
      gang: { ...s.gang, hasSafeHouse: true },
    };

    const built1 = buildAsset(s, 'cannabis_estate', 'chefchaouen', 'pl-1');
    const rpAfter1 = normalizeReputationState(built1.reputation).rp;
    expect(rpAfter1).toBe(105);

    const liq1 = liquidateAsset(built1, built1.assets[0].id);
    const built2 = buildAsset(liq1, 'cannabis_estate', 'chefchaouen', 'pl-1');
    const rpAfter2 = normalizeReputationState(built2.reputation).rp;
    expect(rpAfter2).toBe(rpAfter1);

    const dark = activateGoDark({ ...built2, heat: 70 });
    expect(buildAsset(dark, 'pharma_diversion', 'manhattan')).toBe(dark);
    expect(upgradeAsset(dark, dark.assets[0].id)).toBe(dark);
    const darkWithStock = {
      ...dark,
      assets: [{ ...dark.assets[0], storedQty: 15 }],
    };
    expect(collectAssetOutput(darkWithStock, darkWithStock.assets[0].id)).toBe(darkWithStock);
  });

  it('S1.8: winning a Police firefight when already at Heat 90% never reduces Heat to 82%', () => {
    let s = createInitialState('90d', 9306, 'medium');
    s = { ...s, dirtyCash: 100_000, heat: 90 };
    s = gangAction(s, 'hire_combat:soldiers');
    s = gangAction(s, 'buy_weapon:pistol_9mm');
    const raid = { ...createRaidEncounter(s, 'police', 't', 't'), firefightChance: 100 };
    const won = resolveRaidChoice({ ...s, activeRaid: raid }, 'firefight');
    expect(won.nextState.heat).toBe(90);
  });
});
