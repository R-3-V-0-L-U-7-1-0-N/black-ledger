import { describe, expect, it } from 'vitest';
import {
  advanceDays,
  createInitialState,
  gangAction,
  isBankrupt,
} from '../turnProcessor';
import {
  computeCombatDeployment,
  createRaidEncounter,
  getEscapeChance,
  resolveRaidChoice,
  resolveTrialChoice,
} from '../combat';
import {
  cancelWholesaleListing,
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
  postWholesaleListing,
} from '../economy';
import { openCD, buyBond } from '../bank';
import { activateGoDark, getHeatOpsStatus, normalizeHeatOpsState } from '../heatOps';
import { applySandboxAction, computeMathXRay } from '../sandbox';
import { normalizeReputationState } from '../reputation';
import { normalizeGangState } from '../../data/upgrades';

describe('Checkpoint Hardening, Combat/Escape Rebalance & Bidirectional Sandbox (v9.2)', () => {
  it('P0.1: blocks zero-customs Wholesale Teleport & Cargo Overflow on cancelWholesaleListing', () => {
    let s = createInitialState('90d', 9201, 'medium');
    s = {
      ...s,
      cityId: 'medellin',
      dirtyCash: 20_000,
      inventory: { cocaine: { qty: 10, avgCost: 700, purity: 1 } },
      wholesaleListings: [],
    };
    s = postWholesaleListing(s, 'cocaine', 10, 'market', false, 'player');
    expect(s.inventory.cocaine).toBeUndefined();
    const lotId = s.wholesaleListings![0].id;

    // Move to Tokyo with NO stash in Medellin -> cancelling MUST liquidate at 65%, NOT teleport Cocaine to Tokyo pocket!
    const inTokyo = { ...s, cityId: 'tokyo' };
    const cancelledRemote = cancelWholesaleListing(inTokyo, lotId, 'player');
    expect(cancelledRemote.inventory.cocaine).toBeUndefined();
    expect(cancelledRemote.dirtyCash).toBeGreaterThan(inTokyo.dirtyCash);
    expect(cancelledRemote.wholesaleListings?.length).toBe(0);
  });

  it('P0.2: prevents infinite same-day Peak Dump and immediately crashes local market price', () => {
    let s = createInitialState('90d', 9202, 'medium');
    s = { ...s, dirtyCash: 100_000 };
    s = openOrUpgradeStashHouse(s);
    const cid = Object.keys(s.prices).find((id) => (s.prices[id]?.stock ?? 0) >= 5)!;
    s = hoardMarketToStash(s, cid, 5);

    const house = s.stashHouses![s.cityId];
    s = {
      ...s,
      stashHouses: {
        ...s.stashHouses,
        [s.cityId]: {
          ...house,
          items: {
            ...house.items,
            [cid]: { ...house.items[cid], qty: 200 },
          },
        },
      },
    };
    const priceBefore = s.prices[cid].price;
    const afterFirstDump = peakDumpStash(s, cid);
    expect(afterFirstDump.prices[cid].demand).toBe(0);
    expect(afterFirstDump.prices[cid].price).toBeLessThanOrEqual(priceBefore);

    // Second dump on the SAME day MUST be blocked (returns unchanged state)
    const afterSecondDump = peakDumpStash(afterFirstDump, cid);
    expect(afterSecondDump).toBe(afterFirstDump);
  });

  it('P0.3: Federal Trial Conviction freezes domestic CDs & Bonds too (ONLY Offshore survives)', () => {
    let s = createInitialState('90d', 9203, 'medium');
    s = {
      ...s,
      cleanCash: 100_000,
      bank: { ...s.bank, checking: 50_000, offshoreUnlocked: true, offshore: 15_000 },
    };
    s = openCD(s, 30_000, 30);
    s = buyBond(s, 'gov', 20_000);
    expect(s.bank.cds.length).toBe(1);
    expect(s.bank.bonds.length).toBe(1);

    const onTrial = {
      ...s,
      activeTrial: {
        agency: 'fbi' as const,
        caseStrength: 99,
        bailCost: 0,
        pleaFine: 50_000,
        defenseLegalFee: 10_000,
        acquittalChance: 0,
        defenseWinChance: 0,
        seizedCargoValue: 0,
        seizedDirtyCash: 0,
        reasonAr: 't',
        reasonEn: 't',
      },
    };
    const res = resolveTrialChoice(onTrial, 'defense');
    expect(res.nextState.gameOver).toBe(false);
    expect(res.nextState.bank.offshore).toBe(15_000);
    expect(res.nextState.bank.checking).toBe(0);
    expect(res.nextState.bank.cds.length).toBe(0);
    expect(res.nextState.bank.bonds.length).toBe(0);
  });

  it('P1.1, P1.2, P1.3, P1.4: enforces unlockMinNetWorth, Precursors bankruptcy guard, clears layingLow on arrest, and reflects Marseille cooling', () => {
    // P1.1: Cannot fly to Tokyo ($150K unlock) on Day 1 via advanceDays
    let s = createInitialState('90d', 9204, 'medium');
    s = { ...s, dirtyCash: 10_000 };
    const blockedTokyo = advanceDays(s, 3, 'tokyo', false);
    expect(blockedTokyo.cityId).toBe('bronx');

    // P1.2: Legendary with $0 cash but Precursors in local district / port is NOT bankrupt
    const legWithPrec = {
      ...createInitialState('90d', 9205, 'legendary'),
      dirtyCash: 0,
      cleanCash: 0,
      precursors: 10,
      cityId: 'bronx',
    };
    expect(isBankrupt(legWithPrec)).toBe(false);

    // P1.3: Laying Low is cleared upon raid escape or arrest
    const hiding = activateGoDark({
      ...s,
      heat: 85,
      gang: { ...s.gang, hasSafeHouse: true },
    });
    expect(normalizeHeatOpsState(hiding.heatOps).layingLowDaysLeft).toBe(3);
    const raidedWhileHiding = {
      ...hiding,
      activeRaid: { ...createRaidEncounter(hiding, 'police', 't', 't'), escapeChance: 100 },
    };
    const escaped = resolveRaidChoice(raidedWhileHiding, 'escape');
    expect(normalizeHeatOpsState(escaped.nextState.heatOps).layingLowDaysLeft).toBe(0);

    // P1.4: Marseille +1.5/d cooling reflected in both HeatOps & Math X-Ray
    const bronxCool = getHeatOpsStatus({ ...s, cityId: 'bronx' }).dailyCoolRate;
    const marseilleCool = getHeatOpsStatus({ ...s, cityId: 'marseille' }).dailyCoolRate;
    expect(marseilleCool).toBeCloseTo(bronxCool + 1.5, 1);
    expect(computeMathXRay({ ...s, cityId: 'marseille' }).dailyHeatDecay).toBeCloseTo(
      computeMathXRay({ ...s, cityId: 'bronx' }).dailyHeatDecay + 1.5,
      1
    );
  });

  it('Combat & Escape Rebalance: 0% unarmed firefight, Police win Heat capped at 82%, HQ locked weapons telemetry, and context-aware Escape without free Tokyo teleport', () => {
    const base = createInitialState('90d', 9206, 'medium');

    // Unarmed player gets 0% firefightChance
    const unarmedRaid = createRaidEncounter({ ...base, heat: 65 }, 'police', 't', 't');
    expect(unarmedRaid.firefightChance).toBe(0);

    // Armed player winning Police firefight does NOT jump to Heat 100% (caps at 82%)
    let armed = { ...base, dirtyCash: 200_000, heat: 56 };
    armed = gangAction(armed, 'hire_combat:soldiers');
    armed = gangAction(armed, 'buy_weapon:shotgun_tac');
    const polRaid = {
      ...createRaidEncounter(armed, 'police', 't', 't'),
      firefightChance: 100,
    };
    const wonPol = resolveRaidChoice({ ...armed, activeRaid: polRaid }, 'firefight');
    expect(wonPol.nextState.heat).toBe(74);

    // HQ locked weapons counted transparently when abroad without Cargo Lv.4+
    const abroadDep = computeCombatDeployment({ ...armed, cityId: 'miami', cargoLevel: 0 });
    expect(abroadDep.hqLockedWeapons).toBe(1);

    // Dynamic Escape: Easy > Medium > Hard > Legendary; Tokyo < Bronx
    const escEasy = getEscapeChance({ ...base, difficulty: 'easy', heat: 60 }, false);
    const escMed = getEscapeChance({ ...base, difficulty: 'medium', heat: 60 }, false);
    const escLeg = getEscapeChance({ ...base, difficulty: 'legendary', heat: 60 }, false);
    expect(escEasy).toBeGreaterThan(escMed);
    expect(escMed).toBeGreaterThan(escLeg);

    const escBronx = getEscapeChance({ ...base, cityId: 'bronx', heat: 60 }, false);
    const escTokyo = getEscapeChance({ ...base, cityId: 'tokyo', heat: 60 }, false);
    expect(escBronx).toBeGreaterThan(escTokyo);

    // Abroad escape WITHOUT Fake Passport does NOT magically teleport from Tokyo to Bronx!
    const tokyoRaidState = {
      ...base,
      cityId: 'tokyo',
      dirtyCash: 100_000,
      heat: 80,
      gang: { ...base.gang, hasDriver: true, hasEscapeVehicle: true, hasFakePassport: false },
      activeRaid: { ...createRaidEncounter({ ...base, cityId: 'tokyo', heat: 80 }, 'police', 't', 't'), escapeChance: 100 },
    };
    const escRes = resolveRaidChoice(tokyoRaidState, 'escape');
    expect(escRes.nextState.cityId).toBe('tokyo');
    expect(escRes.nextState.dirtyCash).toBe(75_000);
    expect(escRes.nextState.heat).toBe(50);
  });

  it('Bidirectional Sandbox (+/-): supports adding AND subtracting Cash, Debt, Precursors, RP, Cargo, Gang & Assets', () => {
    let s = createInitialState('90d', 9207, 'medium');

    s = applySandboxAction(s, { kind: 'add_cash', dirty: 50_000, debt: 10_000, precursors: 50 });
    expect(s.dirtyCash).toBe(53_500);
    expect(s.debt).toBe(15_000);
    expect(s.precursors).toBe(50);

    s = applySandboxAction(s, { kind: 'add_cash', dirty: -20_000, debt: -5_000, precursors: -20 });
    expect(s.dirtyCash).toBe(33_500);
    expect(s.debt).toBe(10_000);
    expect(s.precursors).toBe(30);

    s = applySandboxAction(s, { kind: 'add_rp', amount: 1_000 });
    expect(normalizeReputationState(s.reputation).rp).toBe(1_000);
    s = applySandboxAction(s, { kind: 'add_rp', amount: -400 });
    expect(normalizeReputationState(s.reputation).rp).toBe(600);

    s = applySandboxAction(s, { kind: 'spawn_cargo', commodityId: 'cocaine', qty: 20, purity: 1.2 });
    expect(s.inventory.cocaine.qty).toBe(20);
    s = applySandboxAction(s, { kind: 'remove_cargo', commodityId: 'cocaine', qty: 8 });
    expect(s.inventory.cocaine.qty).toBe(12);

    s = applySandboxAction(s, { kind: 'adjust_gang', armoryDelta: 2, combatRank: { id: 'soldiers', delta: 4 } });
    expect(normalizeGangState(s.gang).armoryLevel).toBe(2);
    expect(normalizeGangState(s.gang).combatUnits.soldiers).toBe(4);
    s = applySandboxAction(s, { kind: 'adjust_gang', armoryDelta: -1, combatRank: { id: 'soldiers', delta: -2 } });
    expect(normalizeGangState(s.gang).armoryLevel).toBe(1);
    expect(normalizeGangState(s.gang).combatUnits.soldiers).toBe(2);

    s = applySandboxAction(s, { kind: 'spawn_asset', typeId: 'cannabis_estate', tier: 2 });
    expect(s.assets.length).toBe(1);
    s = applySandboxAction(s, { kind: 'adjust_assets_heat', delta: 40 });
    expect(s.assets[0].assetHeat).toBe(45);
    s = applySandboxAction(s, { kind: 'adjust_assets_heat', delta: -25 });
    expect(s.assets[0].assetHeat).toBe(20);
    s = applySandboxAction(s, { kind: 'remove_last_asset' });
    expect(s.assets.length).toBe(0);
  });
});
