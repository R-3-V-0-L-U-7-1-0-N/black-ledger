import { describe, expect, it } from 'vitest';
import {
  advanceDays,
  createInitialState,
  launderMoney,
  payDebt,
  upgradeCargo,
  upgradeFront,
} from '../turnProcessor';
import {
  buyPrecursors,
  buyWholesaleListing,
  cancelWholesaleListing,
  depositCargoToStash,
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
  postWholesaleListing,
  processLivingEconomyTick,
  sabotageRivalSupply,
  toggleStashDrip,
  withdrawStashToCargo,
} from '../economy';
import {
  assignAssetGarrison,
  buildAsset,
  collectAssetOutput,
  liquidateAsset,
  setAssetContract,
  setAssetMethod,
  upgradeAsset,
} from '../assets';
import {
  breakCD,
  buyBond,
  depositChecking,
  depositOffshore,
  openCD,
  processDailyBankTick,
  sellBondEarly,
  unlockOffshore,
  withdrawChecking,
  withdrawOffshore,
} from '../bank';
import { createRaidEncounter, resolveTrialChoice } from '../combat';
import { issueGodfatherDecree, lobbyRival } from '../council';
import { getNetWorth } from '../market';

describe('Living Economy, Wholesale & Multiplayer Actor Isolation', () => {
  it('supports Stash House hoarding, deposit/withdraw, drip toggle, and peak dump', () => {
    let s = createInitialState('90d', 1111, 'medium');
    s = { ...s, dirtyCash: 150_000 };

    s = openOrUpgradeStashHouse(s);
    expect(s.stashHouses?.[s.cityId]?.level).toBe(1);

    const targetId = Object.keys(s.prices).find((id) => (s.prices[id]?.stock ?? 0) >= 5)!;
    s = hoardMarketToStash(s, targetId, 5);
    expect(s.stashHouses?.[s.cityId]?.items[targetId]?.qty).toBe(5);

    s = toggleStashDrip(s, targetId);
    expect(s.stashHouses?.[s.cityId]?.items[targetId]?.dripEnabled).toBe(true);

    s = withdrawStashToCargo(s, targetId, 2);
    expect(s.inventory[targetId]?.qty).toBe(2);
    expect(s.stashHouses?.[s.cityId]?.items[targetId]?.qty).toBe(3);

    s = depositCargoToStash(s, targetId, 2);
    expect(s.inventory[targetId]).toBeUndefined();
    expect(s.stashHouses?.[s.cityId]?.items[targetId]?.qty).toBe(5);

    const cashBeforeDump = s.dirtyCash;
    s = peakDumpStash(s, targetId);
    expect(s.dirtyCash).toBeGreaterThan(cashBeforeDump);
    expect(s.stashHouses?.[s.cityId]?.items[targetId]).toBeUndefined();
  });

  it('preserves weighted purity when cancelling a wholesale lot (H2 regression test)', () => {
    let s = createInitialState('90d', 2222, 'medium');
    s = {
      ...s,
      inventory: {
        cocaine: { qty: 10, avgCost: 1200, purity: 1.35 },
      },
    };

    s = postWholesaleListing(s, 'cocaine', 9, 'market', false, 'player');
    expect(s.inventory.cocaine.qty).toBe(1);

    s = {
      ...s,
      inventory: {
        cocaine: { qty: 1, avgCost: 1500, purity: 1.0 },
      },
    };

    const lotId = s.wholesaleListings![0].id;
    s = cancelWholesaleListing(s, lotId, 'player');
    expect(s.inventory.cocaine.qty).toBe(10);
    expect(s.inventory.cocaine.purity).toBeCloseTo(1.315, 3);
  });

  it('processes multiplayer actorId wholesale lots cleanly without dropping other players (C1 & C3)', () => {
    let p1 = createInitialState('90d', 3333, 'medium');
    p1 = {
      ...p1,
      dirtyCash: 20_000,
      inventory: { weed: { qty: 20, avgCost: 30, purity: 1.2 } },
      wholesaleListings: [],
    };

    p1 = postWholesaleListing(p1, 'weed', 20, 'undercut', false, 'pl-alpha', 'Alpha', 'Alpha');
    expect(p1.wholesaleListings?.length).toBe(1);

    const nwWithoutListing = p1.dirtyCash + p1.cleanCash - p1.debt;
    expect(getNetWorth(p1, 'pl-alpha')).toBeGreaterThan(nwWithoutListing);

    const selfBuy = buyWholesaleListing(p1, p1.wholesaleListings![0].id, 5, 'pl-alpha');
    expect(selfBuy.wholesaleListings![0].qty).toBe(20);

    const betaTick = processLivingEconomyTick(
      { ...p1, day: p1.day + 6 },
      'pl-beta',
      false
    );
    expect(betaTick.wholesaleListings.some((l) => l.sellerId === 'pl-alpha')).toBe(true);

    const alphaExpired = processLivingEconomyTick(
      { ...p1, day: p1.day + 6 },
      'pl-alpha',
      false
    );
    expect(alphaExpired.dirtyCashDelta).toBeGreaterThan(0);
    expect(alphaExpired.wholesaleListings.some((l) => l.sellerId === 'pl-alpha')).toBe(false);
  });

  it('rejects invalid wholesale priceTier gracefully (H3)', () => {
    let s = createInitialState('90d', 3334, 'medium');
    s = { ...s, inventory: { weed: { qty: 10, avgCost: 30, purity: 1 } }, wholesaleListings: [] };
    const next = postWholesaleListing(s, 'weed', 5, 'bogus_tier' as any, false, 'player');
    expect(next.wholesaleListings?.length).toBe(0);
    expect(next.inventory.weed.qty).toBe(10);
  });
});

describe('Banking, CD Terms & Crisis Exploit Prevention (C2 & H1)', () => {
  it('supports all 4 CD terms including 90d (6%) and 180d (10%), bonds, and offshore accounts', () => {
    let s = createInitialState('90d', 4444, 'medium');
    s = { ...s, cleanCash: 200_000 };

    s = depositChecking(s, 50_000);
    expect(s.bank.checking).toBe(50_000);

    s = openCD(s, 10_000, 90);
    s = openCD(s, 10_000, 180);
    expect(s.bank.cds.length).toBe(2);
    expect(s.bank.cds[0].rate).toBe(0.06);
    expect(s.bank.cds[1].rate).toBe(0.1);

    const tick = processDailyBankTick({ ...s, day: s.day + 90 });
    expect(tick.nextBank.cds.length).toBe(1);
    expect(tick.nextBank.checking).toBe(s.bank.checking + 10_600);

    const afterBreak = breakCD(s, s.bank.cds[0].id);
    expect(afterBreak.bank.cds.length).toBe(1);
    expect(afterBreak.bank.checking).toBe(s.bank.checking + 9_000);

    let b = buyBond(s, 'gov', 10_000);
    expect(b.bank.bonds.length).toBe(1);
    b = sellBondEarly(b, b.bank.bonds[0].id);
    expect(b.bank.bonds.length).toBe(0);

    let off = unlockOffshore(s);
    expect(off.bank.offshoreUnlocked).toBe(true);

    // Realistic pipeline: Offshore wires MUST originate from Bank Checking (Front Lv.1 = 8% fee)
    const cleanOnlyState = { ...off, cleanCash: 50_000, bank: { ...off.bank, checking: 0 } };
    expect(depositOffshore(cleanOnlyState, 10_000)).toBe(cleanOnlyState);

    // Front Lv.1 (idx 0): 8% wire fee ($20,000 -> $18,400 net)
    const funded = { ...off, frontLevel: 0, bank: { ...off.bank, checking: 40_000 } };
    off = depositOffshore(funded, 20_000);
    expect(off.bank.offshore).toBe(18_400);
    expect(off.bank.checking).toBe(20_000);

    // Front Lv.3 (idx 2): 6% wire fee ($10,000 -> $9,400 net)
    const midFront = depositOffshore({ ...off, frontLevel: 2 }, 10_000);
    expect(midFront.bank.offshore).toBe(18_400 + 9_400);

    // Front Lv.5 (idx 4): 4% wire fee ($10,000 -> $9,600 net)
    const topFront = depositOffshore({ ...off, frontLevel: 4 }, 10_000);
    expect(topFront.bank.offshore).toBe(18_400 + 9_600);

    // Offshore repatriation charges 2% and credits Checking strictly (not Clean Cash)
    const checkingBeforeRepat = off.bank.checking;
    const cleanBeforeRepat = off.cleanCash;
    off = withdrawOffshore(off, 5_000);
    expect(off.bank.offshore).toBe(13_400);
    expect(off.bank.checking).toBe(checkingBeforeRepat + 4_900);
    expect(off.cleanCash).toBe(cleanBeforeRepat);

    // CTR Compliance Flag: Cash deposit >= $25,000 raises Suspicion +4%, below $25K adds 0%
    const baseCtr = { ...createInitialState('90d', 4449, 'medium'), cleanCash: 60_000, suspicion: 0 };
    expect(depositChecking(baseCtr, 20_000).suspicion).toBe(0);
    expect(depositChecking(baseCtr, 25_000).suspicion).toBe(4);
  });

  it('blocks bank, laundering, upgrades, debt, and wholesale cancel during active raid/trial (C2)', () => {
    let s = createInitialState('90d', 4445, 'medium');
    s = {
      ...s,
      dirtyCash: 50_000,
      cleanCash: 100_000,
      bank: { ...s.bank, checking: 50_000, offshoreUnlocked: true, offshore: 20_000 },
      activeRaid: createRaidEncounter(s, 'fbi', 'test', 'test'),
    };

    expect(depositChecking(s, 10_000)).toBe(s);
    expect(withdrawChecking(s, 10_000)).toBe(s);
    expect(openCD(s, 10_000, 30)).toBe(s);
    expect(buyBond(s, 'gov', 10_000)).toBe(s);
    expect(depositOffshore(s, 10_000)).toBe(s);
    expect(withdrawOffshore(s, 5_000)).toBe(s);
    expect(launderMoney(s, 5_000)).toBe(s);
    expect(payDebt(s, 1_000)).toBe(s);
    expect(upgradeFront(s)).toBe(s);
    expect(upgradeCargo(s)).toBe(s);
    expect(cancelWholesaleListing(s, 'any', 'player')).toBe(s);
  });
});

describe('Production Assets, Council Integrity & Legal Trials', () => {
  it('builds, upgrades, configures, collects, and liquidates production assets', () => {
    let s = createInitialState('90d', 5551, 'medium');
    s = {
      ...s,
      dirtyCash: 1_000_000,
      cleanCash: 500_000,
      frontLevel: 3,
      cityId: 'local_docks',
    };

    s = buyPrecursors(s, 10);
    expect(s.precursors).toBe(10);

    s = buildAsset(s, 'cannabis_estate', 'chefchaouen');
    expect(s.assets.length).toBe(1);
    const assetId = s.assets[0].id;

    s = upgradeAsset(s, assetId);
    expect(s.assets[0].tier).toBe(2);

    s = setAssetMethod(s, assetId, 'shell_cover');
    expect(s.assets[0].method).toBe('shell_cover');

    s = setAssetContract(s, assetId, 'shell_import');
    expect(s.assets[0].inputContract).toBe('shell_import');

    s = {
      ...s,
      cityId: 'chefchaouen',
      assets: [{ ...s.assets[0], storedQty: 15, storedPurity: 1.12, storedAvgCost: 20 }],
    };
    s = collectAssetOutput(s, assetId);
    expect(s.inventory[s.assets[0].commodityId]?.qty).toBe(15);
    expect(s.assets[0].storedQty).toBe(0);

    s = assignAssetGarrison(s, assetId, 1);
    expect(s.assets[0].garrison).toBe(0);

    const cashBeforeLiq = s.dirtyCash;
    s = liquidateAsset(s, assetId);
    expect(s.assets.length).toBe(0);
    expect(s.dirtyCash).toBeGreaterThan(cashBeforeLiq);
  });

  it('prevents duplicate rival lobbying (H3) and honors MP Godfather heat cooling (C3)', () => {
    let s = createInitialState('90d', 6661, 'medium');
    s = { ...s, dirtyCash: 500_000, heat: 40 };

    const rivalId = s.rivals[0].id;
    const afterFirst = lobbyRival(s, rivalId);
    expect(afterFirst.rivals[0].bribedForElection).toBe(true);
    const cashAfterFirst = afterFirst.dirtyCash;

    const afterSecond = lobbyRival(afterFirst, rivalId);
    expect(afterSecond.dirtyCash).toBe(cashAfterFirst);

    const afterSab = sabotageRivalSupply(afterFirst, rivalId);
    expect(afterSab.rivals[0].disruptedDaysLeft).toBeGreaterThan(0);

    let gf = {
      ...afterFirst,
      council: { ...afterFirst.council, godfatherId: 'pl-boss' },
    };
    gf = issueGodfatherDecree(gf, 'bribe_precinct', undefined, 'pl-boss');
    expect(gf.heat).toBeLessThan(afterFirst.heat);

    const cooledNormal = advanceDays(
      { ...s, heat: 30, council: { ...s.council, godfatherId: 'carlo' } },
      1,
      undefined,
      false,
      'pl-boss'
    );
    const cooledGf = advanceDays(
      { ...s, heat: 30, council: { ...s.council, godfatherId: 'pl-boss' } },
      1,
      undefined,
      false,
      'pl-boss'
    );
    expect(cooledGf.heat).toBeLessThan(cooledNormal.heat);
  });

  it('protects players with $10K+ Offshore backup in FBI Federal Trials', () => {
    let s = createInitialState('90d', 7771, 'medium');
    s = {
      ...s,
      dirtyCash: 0,
      cleanCash: 0,
      bank: { ...s.bank, checking: 5000, offshoreUnlocked: true, offshore: 15_000 },
      activeTrial: {
        agency: 'fbi',
        caseStrength: 99,
        seizedCargoValue: 50_000,
        seizedDirtyCash: 20_000,
        bailCost: 0,
        acquittalChance: 0,
        defenseWinChance: 0,
        defenseLegalFee: 10_000,
        pleaFine: 15_000,
        reasonAr: 'test',
        reasonEn: 'test',
      },
    };

    const survived = resolveTrialChoice(s, 'defense');
    expect(survived.nextState.gameOver).toBe(false);
    expect(survived.nextState.bank.offshore).toBe(15_000);
    expect(survived.nextState.bank.checking).toBe(0);

    const noShield = { ...s, bank: { ...s.bank, offshore: 0 } };
    const lost = resolveTrialChoice(noShield, 'defense');
    expect(lost.nextState.gameOver).toBe(true);
  });
});
