import { describe, expect, it } from 'vitest';
import {
  advanceDays,
  buyCommodity,
  createInitialState,
  doStreetHustle,
  gangAction,
  isBankrupt,
  launderMoney,
  payDebt,
  sellCommodity,
} from '../turnProcessor';
import {
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
  postWholesaleListing,
  processLivingEconomyTick,
  setCartelPolicy,
} from '../economy';
import {
  computeCombatDeployment,
  createRaidEncounter,
  resolveRaidChoice,
  resolveTrialChoice,
} from '../combat';
import { issueGodfatherDecree, pickAutoVoteTarget } from '../council';
import { depositChecking, openCD } from '../bank';
import { applySandboxAction } from '../sandbox';
import { activateGoDark } from '../heatOps';
import { getNetWorth } from '../market';
import { buildAsset } from '../assets';
import { processDebtCollectorTick } from '../loanShark';
import { GameState } from '../types';
import {
  buildSaveEnvelope,
  hydrateSavedState,
  parseAndValidateSaveFile,
  serializeSaveFile,
} from '../../utils/saveManager';
import { deductCombatUnits, normalizeGangState } from '../../data/upgrades';

describe('Recovery Batch 1 & 2 Regression Suite', () => {
  it('ENG-14/15/08/34/49 & DATA-03: rejects NaN/Infinity across sandbox, bank, market, and gang normalization', () => {
    const base = createInitialState('90d', 12001, 'medium');

    const sbStats = applySandboxAction(base, {
      kind: 'set_stats',
      heat: Number.NaN,
      frontLevel: Number.NaN,
      cargoLevel: Number.POSITIVE_INFINITY,
      loyalty: Number.NaN,
    });
    expect(Number.isFinite(sbStats.heat)).toBe(true);
    expect(sbStats.frontLevel).toBe(base.frontLevel);
    expect(sbStats.cargoLevel).toBe(base.cargoLevel);

    const sbGang = applySandboxAction(base, {
      kind: 'adjust_gang',
      armoryDelta: Number.NaN,
      combatRank: { id: 'invalid_rank' as any, delta: 5 },
    });
    expect(normalizeGangState(sbGang.gang).armoryLevel).toBe(0);

    const normNan = normalizeGangState({
      ...base.gang,
      armoryLevel: Number.NaN,
      ammoDepotLevel: Number.NaN,
      loyalty: Number.NaN,
      runnerTier: 1.7,
    });
    expect(normNan.armoryLevel).toBe(0);
    expect(normNan.ammoDepotLevel).toBe(0);
    expect(normNan.loyalty).toBe(80);
    expect(normNan.runnerTier).toBe(1);

    const deductedNan = deductCombatUnits(
      { ...base.gang, combatUnits: { soldiers: 3, sicarios: 0, militia: 0, specops: 0 } },
      Number.NaN
    );
    expect(deductedNan.combatUnits.soldiers).toBe(3);

    expect(depositChecking({ ...base, cleanCash: 5000 }, Number.NaN)).toEqual({ ...base, cleanCash: 5000 });
    expect(openCD({ ...base, cleanCash: 5000 }, Number.NaN, 30).bank.cds.length).toBe(0);
    expect(buyCommodity(base, 'weed', Number.NaN)).toBe(base);
    expect(payDebt(base, Number.NaN)).toBe(base);
    expect(launderMoney(base, Number.NaN)).toBe(base);
  });

  it('ENG-29/30/31: closes 0% Thirst squeeze money printer, 174% Peak Dump demand bypass, and flat Hoard Heat cap', () => {
    let s = createInitialState('90d', 12002, 'medium');
    s = { ...s, dirtyCash: 200_000, heat: 0 };
    s = openOrUpgradeStashHouse(s);
    s = setCartelPolicy(s, 'squeeze');

    const cid = Object.keys(s.prices).find((id) => (s.prices[id]?.stock ?? 0) >= 10 && (s.prices[id]?.demand ?? 0) >= 5)!;
    const entry = s.prices[cid];
    const house = s.stashHouses![s.cityId];
    const zeroThirstState = {
      ...s,
      thirst: {},
      prices: { ...s.prices, [cid]: { ...entry, demand: 2, maxDemand: 20, thirst: 0 } },
      stashHouses: {
        ...s.stashHouses,
        [s.cityId]: {
          ...house,
          items: {
            [cid]: { qty: 50, avgCost: entry.price, purity: 1, dripEnabled: false },
          },
        },
      },
    };
    const dumped = peakDumpStash(zeroThirstState, cid);
    expect(dumped.stashHouses![s.cityId].items[cid].qty).toBe(48);
    expect(dumped.dirtyCash).toBe(zeroThirstState.dirtyCash + 2 * entry.price);

    const hotHoard = hoardMarketToStash(
      {
        ...s,
        cityId: 'manhattan',
        prices: {
          ...s.prices,
          fentanyl: {
            ...s.prices.fentanyl,
            price: 5000,
            stock: 30,
            demand: 20,
            maxStock: 30,
            maxDemand: 20,
            status: 'normal',
            saturation: 0,
            thirst: 0,
          },
        },
        stashHouses: {
          manhattan: { cityId: 'manhattan', level: 1, capacity: 350, dailyUpkeep: 160, items: {} },
        },
      },
      'fentanyl',
      20
    );
    expect(hotHoard.heat).toBeGreaterThan(5);
  });

  it('ENG-16/17/18/37/40/42/46: enforces Heat Floor, Martial Law 7d CD, remote Garrison exclusion, Go Dark Drip pause & Trial validation', () => {
    let s = createInitialState('90d', 12003, 'legendary');
    s = {
      ...s,
      dirtyCash: 1_500_000,
      debt: 0,
      heat: 45,
      council: { ...s.council, godfatherId: 'player', decreeCooldownUntil: 1 },
      wanted: {
        points: 150,
        identified: false,
        timesArrested: 0,
        calmStreakDays: 0,
        aftermathFloor: 25,
        aftermathDaysLeft: 3,
        leverageFiles: [],
        compromisedOfficials: [],
      },
    };

    const bribed = issueGodfatherDecree(s, 'bribe_precinct', undefined, 'player');
    expect(bribed.heat).toBe(25);

    const martial = issueGodfatherDecree(s, 'martial_law', undefined, 'player');
    expect(martial.council.nextElectionDay).toBe(s.council.nextElectionDay + 5);
    expect(martial.council.decreeCooldownUntil).toBe(s.day + 7);

    const pick1 = pickAutoVoteTarget(['a', 'b', 'c', 'd'], 'player', 'random', 424242);
    const pick2 = pickAutoVoteTarget(['a', 'b', 'c', 'd'], 'player', 'random', 424242);
    expect(pick1).toBe(pick2);

    let armed: GameState = { ...s, cityId: 'bronx', frontLevel: 2, gang: normalizeGangState({ ...s.gang, combatUnits: { soldiers: 3, sicarios: 0, militia: 0, specops: 0 } }) };
    armed = buildAsset(armed, 'cannabis_estate', 'chefchaouen');
    armed = {
      ...armed,
      assets: armed.assets.map((a) => ({ ...a, garrison: 2 })),
    };
    const dep = computeCombatDeployment(armed);
    expect(dep.totalFighters).toBe(1);

    const fbiTrialState = {
      ...s,
      activeTrial: {
        agency: 'fbi' as const,
        caseStrength: 99,
        bailCost: 0,
        pleaFine: 50_000,
        defenseLegalFee: 20_000,
        acquittalChance: 0,
        defenseWinChance: 0,
        seizedCargoValue: 0,
        seizedDirtyCash: 0,
        reasonAr: 't',
        reasonEn: 't',
      },
    };
    const badFlip = resolveTrialChoice(fbiTrialState, 'flip', undefined);
    expect(badFlip.nextState.activeTrial).not.toBeNull();
    expect(badFlip.nextState.gameOver).toBe(false);

    let dark = openOrUpgradeStashHouse({ ...s, dirtyCash: 200_000, heat: 70, gang: { ...s.gang, hasSafeHouse: true } });
    const h = dark.stashHouses![dark.cityId];
    dark = {
      ...dark,
      stashHouses: {
        ...dark.stashHouses,
        [dark.cityId]: {
          ...h,
          items: { weed: { qty: 20, avgCost: 30, purity: 1, dripEnabled: true } },
        },
      },
    };
    dark = activateGoDark(dark);
    const ecoPaused = processLivingEconomyTick(dark, 'player', false, true);
    expect(ecoPaused.dripRevenueTotal).toBe(0);
    expect(ecoPaused.stashHouses[dark.cityId].items.weed.qty).toBe(20);
  });

  it('ENG-02/03/05/33/48/50/51/57 & DATA-01/02: closes collectors bypass, precursor NW inflation, remote stash softlock, election actions & tamper seals', () => {
    let m = createInitialState('90d', 12004, 'medium');
    m = { ...m, cityId: 'mumbai', dirtyCash: 50_000, precursors: 0 };
    const nwBefore = getNetWorth(m);
    const nwAfter = getNetWorth({ ...m, dirtyCash: 50_000 - 3100, precursors: 10 });
    expect(nwAfter).toBeLessThanOrEqual(nwBefore);

    let ls = createInitialState('90d', 12005, 'medium');
    ls = {
      ...ls,
      day: 20,
      dirtyCash: 0,
      cleanCash: 5_000,
      debt: 4_000,
      loanShark: { loansTaken: 1, lastLoanDay: 1, collectorDueDay: 13, timesCollected: 0 },
    };
    const col = processDebtCollectorTick(ls);
    expect(col.triggered).toBe(true);
    expect(col.nextState.cleanCash).toBeLessThan(5_000);
    expect(col.nextState.debt).toBeLessThan(4_000);

    const strandedLeg = {
      ...createInitialState('90d', 12006, 'legendary'),
      cityId: 'bronx',
      dirtyCash: 0,
      cleanCash: 0,
      stashHouses: {
        tokyo: { cityId: 'tokyo', level: 1, capacity: 350, dailyUpkeep: 160, items: {} },
      },
    };
    expect(isBankrupt(strandedLeg)).toBe(true);

    const richBank = {
      ...createInitialState('90d', 12007, 'medium'),
      dirtyCash: 0,
      cleanCash: 0,
      bank: { ...createInitialState('90d', 12007, 'medium').bank, checking: 10_000 },
    };
    expect(doStreetHustle(richBank)).toBe(richBank);

    const electionState = {
      ...createInitialState('90d', 12008, 'medium'),
      dirtyCash: 50_000,
      council: { ...createInitialState('90d', 12008, 'medium').council, electionPending: true },
    };
    expect(buyCommodity(electionState, 'weed', 1)).toBe(electionState);
    expect(sellCommodity(electionState, 'weed', 1)).toBe(electionState);
    expect(gangAction(electionState, 'hire_combat:soldiers')).toBe(electionState);

    const mpPrepaid = { ...createInitialState('90d', 12009, 'medium'), dirtyCash: 1_000, debt: 0 };
    const arrived = advanceDays(mpPrepaid, 1, 'tokyo', false, 'pl-1', false, true);
    expect(arrived.cityId).toBe('tokyo');

    let wl = createInitialState('90d', 12010, 'medium');
    wl = {
      ...wl,
      inventory: { weed: { qty: 10, avgCost: 30, purity: 1 } },
      wholesaleListings: Array.from({ length: 50 }, (_, i) => ({
        id: `bot-${i}`,
        cityId: 'bronx',
        commodityId: 'weed',
        sellerId: `bot-${i}`,
        sellerNameAr: 'بوت',
        sellerNameEn: 'Bot',
        isHuman: false,
        qty: 5,
        unitPrice: 40,
        priceTier: 'market' as const,
        purity: 1,
        createdDay: 1,
        expiresDay: 5,
      })),
    };
    wl = postWholesaleListing(wl, 'weed', 10, 'market', false, 'pl-human');
    expect(wl.wholesaleListings?.some((l) => l.sellerId === 'pl-human')).toBe(true);

    const badDiff = hydrateSavedState({
      ...createInitialState('90d', 12011, 'medium'),
      difficulty: 'godmode' as any,
      inventory: [] as any,
    });
    expect(badDiff.difficulty).toBe('medium');
    expect(Array.isArray(badDiff.inventory)).toBe(false);

    const sandboxEnv = buildSaveEnvelope(
      createInitialState('90d', 12012, 'legendary'),
      'export',
      'Tampered',
      true
    );
    const tamperedRaw = serializeSaveFile({
      ...sandboxEnv,
      meta: { ...sandboxEnv.meta, integrity: 'ironman' },
    });
    const parsedTampered = parseAndValidateSaveFile(tamperedRaw);
    expect(parsedTampered.ok).toBe(true);
    expect(parsedTampered.envelope!.meta.integrity).toBe('sandbox');

    const legRaid = createInitialState('90d', 12013, 'legendary');
    const raidedRich = {
      ...legRaid,
      dirtyCash: 1_500_000,
      debt: 0,
      heat: 60,
      wanted: {
        points: 150,
        identified: false,
        timesArrested: 0,
        calmStreakDays: 0,
        aftermathFloor: 25,
        aftermathDaysLeft: 3,
        leverageFiles: [],
        compromisedOfficials: [],
      },
      activeRaid: { ...createRaidEncounter({ ...legRaid, dirtyCash: 1_500_000, debt: 0, heat: 60 }, 'police', 't', 't'), bribeChance: 100 },
    };
    const bribedRaid = resolveRaidChoice(raidedRich, 'bribe');
    expect(bribedRaid.nextState.heat).toBe(25);
  });
});
