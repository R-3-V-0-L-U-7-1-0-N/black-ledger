import { describe, expect, it } from 'vitest';
import { BANK_CONSTANTS, CD_OPTIONS, normalizeGangState } from '../../data/upgrades';
import { buildSaveEnvelope, parseAndValidateSaveFile } from '../../utils/saveManager';
import { depositChecking, depositOffshore, processDailyBankTick } from '../bank';
import { executeBulkTender, refreshBulkTenders } from '../bulkMarket';
import {
  buyWholesaleListing,
  cancelWholesaleListing,
  openOrUpgradeStashHouse,
  postWholesaleListing,
  processLivingEconomyTick,
} from '../economy';
import { activateGoDark } from '../heatOps';
import { applyMarketShareGain } from '../monopoly';
import { createInitialState, isBankrupt } from '../turnProcessor';
import { GameState } from '../types';
import { executeFamilyExtort } from '../underworld';
import { demandSyndicateCapitulation, raidRivalFacility } from '../warfare';

describe('Wave 5 — Critical Solo & UI Red Team P0/P1 Seal', () => {
  it('1. E1-01 [P0]: Remote Wholesale Premium Cancel is a punitive 45% salvage AFTER tax WITH Heat & Saturation (closes Shadow Liquidation)', () => {
    let s: GameState = {
      ...createInitialState('90d', 95001, 'medium'),
      cityId: 'manhattan',
      dirtyCash: 20_000,
      heat: 80,
      inventory: { cocaine: { qty: 20, avgCost: 1_200, purity: 1.25 } },
      wholesaleListings: [],
    };
    s = postWholesaleListing(s, 'cocaine', 20, 'premium', false, 'player');
    const lot = s.wholesaleListings![0];

    const inBronx: GameState = { ...s, cityId: 'bronx' };
    const cancelled = cancelWholesaleListing(inBronx, lot.id, 'player');
    const gained = cancelled.dirtyCash - inBronx.dirtyCash;
    const oldExploitPayout = Math.round(lot.qty * lot.unitPrice * 0.65);

    expect(gained).toBeGreaterThan(0);
    expect(gained).toBeLessThan(oldExploitPayout * 0.7);
    expect(cancelled.heat).toBeGreaterThan(inBronx.heat);
    expect(cancelled.saturation.manhattan?.cocaine ?? 0).toBeGreaterThan(
      inBronx.saturation.manhattan?.cocaine ?? 0
    );
  });

  it('2. E1-02 [P0]: buyWholesaleListing records streetBoughtToday, applies Heat & AI broker tax (blocks same-day Bulk flip)', () => {
    const base = createInitialState('90d', 95002, 'medium');
    const s: GameState = {
      ...base,
      cityId: 'local_docks',
      dirtyCash: 400_000,
      heat: 65,
      cargoLevel: 3,
      reputation: { ...base.reputation!, rank: 6, rp: 3_000 },
      wholesaleListings: [
        {
          id: 'wl-ai-test',
          cityId: 'local_docks',
          commodityId: 'cocaine',
          sellerId: 'marco',
          sellerNameAr: 'ماركو',
          sellerNameEn: 'Marco',
          isHuman: false,
          qty: 60,
          unitPrice: 1_200,
          priceTier: 'market',
          purity: 1.15,
          createdDay: 1,
          expiresDay: 5,
        },
      ],
    };
    const bought = buyWholesaleListing(s, 'wl-ai-test', 40, 'player');
    expect(bought.streetBoughtToday?.cocaine).toBe(40);
    expect(bought.heat).toBeGreaterThan(s.heat);
    expect(s.dirtyCash - bought.dirtyCash).toBeGreaterThan(40 * 1_200);

    const withTender: GameState = {
      ...refreshBulkTenders(bought, true),
      bulkMarket: {
        ...bought.bulkMarket!,
        tenders: [
          {
            id: 'bulk-sell-test',
            kind: 'sell_contract',
            commodityId: 'cocaine',
            cityId: 'local_docks',
            qty: 40,
            unitPrice: 2_100,
            vipOnly: false,
            minRank: 3,
            recommendedEscortFp: 100,
            baseRiskPct: 10,
            expiresDay: 5,
            sponsorNameAr: 'الميناء',
            sponsorNameEn: 'Port',
          },
        ],
      },
    };
    expect(executeBulkTender(withTender, 'bulk-sell-test', false, 'player')).toBe(withTender);
  });

  it('3. C2-01 [P0] & C2-06 [P2]: Blocks Day-1 Remote 7-Don Capitulation sweep & enforces RPG-7 ammoPerFight=2', () => {
    const base = createInitialState('90d', 95003, 'medium', 'domination');
    const normG = normalizeGangState(base.gang);
    const strongBronx: GameState = {
      ...base,
      cityId: 'bronx',
      cargoLevel: 4,
      gang: normalizeGangState({
        ...normG,
        enforcerTier: 3,
        combatUnits: { soldiers: 6, sicarios: 6, militia: 4, specops: 2 },
        arsenal: {
          ...normG.arsenal,
          rifle_ak: { qty: 12, ammo: 120, condition: 100 },
          rpg_7: { qty: 1, ammo: 1, condition: 100 },
        },
      }),
    };

    expect(demandSyndicateCapitulation(strongBronx, 'marco', 'player')).toBe(strongBronx);

    const crippledMarco = { ...strongBronx.syndicateWorld!.dons.marco, assets: [] };
    const crippledViktor = { ...strongBronx.syndicateWorld!.dons.viktor, assets: [] };
    const ready: GameState = {
      ...strongBronx,
      syndicateWorld: {
        ...strongBronx.syndicateWorld!,
        dons: {
          ...strongBronx.syndicateWorld!.dons,
          marco: crippledMarco,
          viktor: crippledViktor,
        },
      },
    };
    const afterFirst = demandSyndicateCapitulation(ready, 'marco', 'player');
    expect(afterFirst.syndicateWorld!.dons.marco).toBeUndefined();
    expect(afterFirst.warfare!.raidCooldownUntil).toBeGreaterThan(ready.day);
    expect(afterFirst.wanted!.points).toBeGreaterThan(0);
    expect(demandSyndicateCapitulation(afterFirst, 'viktor', 'player')).toBe(afterFirst);

    const site = strongBronx.syndicateWorld!.dons.marco.assets[0];
    const after1RocketRaid = raidRivalFacility(
      { ...strongBronx, cityId: site.cityId },
      'marco',
      site.id,
      'loot_burn',
      'player'
    );
    expect(normalizeGangState(after1RocketRaid.gang).arsenal.rpg_7.ammo).toBe(1);
  });

  it('4. E1-03, E1-04, E1-05 & E1-06 [P1]: Blocks $1K seed Offshore Day 29->30 snipe, fixes CD/Bond curve, scales Stash/Drip on Legendary, blocks Go Dark bank & Bronx $18 zombie', () => {
    const base = createInitialState('90d', 95004, 'medium');
    let seedSnipe: GameState = {
      ...base,
      day: 1,
      bank: { ...base.bank, offshoreUnlocked: true, checking: 10_010_000, offshore: 0 },
    };
    seedSnipe = depositOffshore(seedSnipe, 1_000);
    seedSnipe = depositOffshore({ ...seedSnipe, day: 29 }, 10_000_000);
    const day30 = processDailyBankTick({ ...seedSnipe, day: 30 });
    expect(day30.bankYieldEarned).toBe(0);

    const cd30 = CD_OPTIONS.find((c) => c.termDays === 30)!;
    const cd365 = CD_OPTIONS.find((c) => c.termDays === 365)!;
    expect(cd30.rate).toBe(0.015);
    expect(cd365.rate).toBeGreaterThanOrEqual(0.28);
    const corpMonthlyEv =
      (1 - BANK_CONSTANTS.corpBondDefaultChance) * BANK_CONSTANTS.corpBondMonthlyCoupon -
      BANK_CONSTANTS.corpBondDefaultChance * 0.45;
    expect(corpMonthlyEv).toBeGreaterThan(BANK_CONSTANTS.govBondMonthlyCoupon);

    let medSt = openOrUpgradeStashHouse({
      ...createInitialState('90d', 95005, 'medium'),
      cityId: 'manhattan',
      dirtyCash: 100_000,
    });
    let legSt = openOrUpgradeStashHouse({
      ...createInitialState('90d', 95005, 'legendary'),
      cityId: 'manhattan',
      dirtyCash: 100_000,
    });
    medSt = {
      ...medSt,
      stashHouses: {
        ...medSt.stashHouses!,
        manhattan: {
          ...medSt.stashHouses!.manhattan,
          items: { fentanyl: { qty: 40, avgCost: 2000, purity: 1.2, dripEnabled: true } },
        },
      },
    };
    legSt = {
      ...legSt,
      stashHouses: {
        ...legSt.stashHouses!,
        manhattan: {
          ...legSt.stashHouses!.manhattan,
          items: { fentanyl: { qty: 40, avgCost: 2000, purity: 1.2, dripEnabled: true } },
        },
      },
    };
    const medTick = processLivingEconomyTick(medSt, 'player', false);
    const legTick = processLivingEconomyTick(legSt, 'player', false);
    expect(legTick.stashUpkeepTotal).toBeGreaterThan(medTick.stashUpkeepTotal);
    expect(legTick.heatDelta).toBeGreaterThan(medTick.heatDelta);

    let lockedMc = applyMarketShareGain({}, 'manhattan', 'cocaine', 'player', 85);
    lockedMc = applyMarketShareGain(lockedMc, 'manhattan', 'crack', 'player', 85);
    const lockTick = processLivingEconomyTick(
      { ...base, marketControl: lockedMc, thirst: { manhattan: { cocaine: 80 } } },
      'player',
      true
    );
    expect(lockTick.thirst.manhattan?.crack ?? 0).toBe(0);

    const hiding = activateGoDark({
      ...base,
      heat: 60,
      cleanCash: 20_000,
      gang: { ...base.gang, hasSafeHouse: true },
    });
    expect(depositChecking(hiding, 5_000)).toBe(hiding);

    const legInit = createInitialState('90d', 95006, 'legendary');
    const minUnitPrice = Math.min(
      ...Object.values(legInit.prices)
        .filter((p) => p && (p.stock ?? 0) > 0)
        .map((p) => p.price)
    );
    // Ensure checking is >= $15 (previously bypassed the old < 15 dust check in Bronx!) yet strictly < cheapest buyable unit!
    const zombieChecking = Math.max(16, minUnitPrice - 1);
    const boostedPrices =
      minUnitPrice <= 16
        ? Object.fromEntries(
            Object.entries(legInit.prices).map(([k, v]) => [k, { ...v, price: Math.max(25, v.price) }])
          )
        : legInit.prices;
    const legZombie18: GameState = {
      ...legInit,
      cityId: 'bronx',
      prices: boostedPrices,
      dirtyCash: 0,
      cleanCash: 0,
      bank: { ...legInit.bank, checking: Math.min(zombieChecking, 20), offshore: 0 },
    };
    expect(isBankrupt(legZombie18)).toBe(true);
  });

  it('5. C2-02 & Save Security: Jammed/1-bullet RPG grants 0 extortion leverage & saveManager preserves gameMode + strips __proto__', () => {
    const base = createInitialState('90d', 95007, 'medium', 'domination');
    const normG = normalizeGangState(base.gang);
    const richRivals = base.rivals.map((r) => (r.id === 'marco' ? { ...r, netWorth: 500_000 } : r));
    const unarmed: GameState = {
      ...base,
      rivals: richRivals,
      gang: normalizeGangState({ ...normG, combatUnits: { soldiers: 2, sicarios: 0, militia: 0, specops: 0 } }),
    };
    const jammedRpg: GameState = {
      ...unarmed,
      gang: normalizeGangState({
        ...normalizeGangState(unarmed.gang),
        arsenal: {
          ...normalizeGangState(unarmed.gang).arsenal,
          rpg_7: { qty: 2, ammo: 1, condition: 8 },
        },
      }),
    };
    expect(executeFamilyExtort(jammedRpg, 'marco').dirtyCash - jammedRpg.dirtyCash).toBe(
      executeFamilyExtort(unarmed, 'marco').dirtyCash - unarmed.dirtyCash
    );

    const env = buildSaveEnvelope(base, 'slot-1', 'Dom Run', false);
    expect(env.meta.gameMode).toBe('domination');
    const evilJson = JSON.stringify(env).replace('"magic":', '"__proto__":{"polluted":true},"magic":');
    const res = parseAndValidateSaveFile(evilJson);
    expect(res.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
