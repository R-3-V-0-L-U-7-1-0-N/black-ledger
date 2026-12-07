import { describe, expect, it } from 'vitest';
import {
  adjustCityThirst,
  buyPrecursors,
  buyWholesaleListing,
  cancelWholesaleListing,
  depositCargoToStash,
  hoardMarketToStash,
  mergeWeightedLot,
  openOrUpgradeStashHouse,
  peakDumpStash,
  postWholesaleListing,
  processLivingEconomyTick,
  sabotageRivalSupply,
  setCartelPolicy,
  withdrawStashToCargo,
} from '../economy';
import { createInitialState } from '../turnProcessor';
import { CartelPricingPolicy, GameState, WholesaleListing } from '../types';

describe('Phase 1C Part 2B — Economy Core, Actions & Living Tick Security & Modularity Seal (L3/L4)', () => {
  it('1. economyCore guards NaN thirst injection, validates cartelPolicy & merges weighted lots accurately', () => {
    const t0 = { bronx: { weed: 30 } };
    expect(adjustCityThirst(t0, 'bronx', 'weed', Number.NaN)).toBe(t0);
    expect(adjustCityThirst(t0, 'bronx', 'weed', 90).bronx.weed).toBe(100);
    expect(adjustCityThirst(t0, 'bronx', 'weed', -50).bronx.weed).toBeUndefined();

    // mergeWeightedLot computes exact weighted average cost & purity
    const merged = mergeWeightedLot({ qty: 10, avgCost: 100, purity: 1.0 }, 10, 200, 1.2);
    expect(merged).toEqual({ qty: 20, avgCost: 150, purity: 1.1 });
    expect(mergeWeightedLot(undefined, 5, 80, Number.NaN)).toEqual({ qty: 5, avgCost: 80, purity: 1 });

    // Forged policy string is rejected by setCartelPolicy
    const base = createInitialState('90d', 12301, 'medium');
    expect(setCartelPolicy(base, 'invalid_mode' as CartelPricingPolicy)).toBe(base);
    expect(setCartelPolicy(base, 'squeeze').cartelPolicy).toBe('squeeze');
  });

  it('2. economyActions blocks NaN free-spend bypasses across Stash, Hoard, Precursors, Wholesale Buy & Sabotage', () => {
    const base = createInitialState('90d', 12302, 'medium');
    const rival = base.rivals[0];
    const listing: WholesaleListing = {
      id: 'wl-nan-test',
      cityId: 'mumbai',
      commodityId: 'weed',
      sellerId: rival.id,
      sellerNameAr: rival.nameAr,
      sellerNameEn: rival.nameEn,
      isHuman: false,
      qty: 20,
      unitPrice: 40,
      priceTier: 'market',
      purity: 1,
      createdDay: 1,
      expiresDay: 10,
    };

    // P0/P1 Security Fix: NaN dirtyCash MUST block ALL cash-spending actions (ZERO free spend & ZERO NaN cascade!)
    const nanState: GameState = {
      ...base,
      cityId: 'mumbai', // precursor hub ($310)
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...base.bank, checking: 0 },
      wholesaleListings: [listing],
    };

    expect(openOrUpgradeStashHouse(nanState)).toBe(nanState);
    expect(buyPrecursors(nanState, 5)).toBe(nanState);
    expect(buyWholesaleListing(nanState, listing.id, 10)).toBe(nanState);
    expect(sabotageRivalSupply(nanState, rival.id)).toBe(nanState);

    // Also block NaN hoard when stash exists
    const funded = openOrUpgradeStashHouse({ ...base, dirtyCash: 50_000, debt: 0 });
    expect(funded.stashHouses?.bronx?.level).toBe(1);
    const nanWithStash: GameState = {
      ...funded,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...funded.bank, checking: 0 },
    };
    expect(hoardMarketToStash(nanWithStash, 'weed', 10)).toBe(nanWithStash);
  });

  it('3. Stash deposit/withdraw, Peak Dump, Wholesale post/cancel & Living Economy Tick execute cleanly without NaN', () => {
    const base = createInitialState('90d', 12303, 'medium');
    // Open Lv.1 Stash in bronx (localCost = $8,000, capacity = 350w)
    let s = openOrUpgradeStashHouse({
      ...base,
      dirtyCash: 30_000,
      debt: 0,
      inventory: { weed: { qty: 20, avgCost: 40, purity: 1.1 } },
    });
    expect(s.dirtyCash).toBe(22_000);
    expect(s.stashHouses?.bronx?.capacity).toBe(350);

    // Deposit 15 weed to Stash -> 5 left in pocket, 15 in stash; withdraw 5 -> 10 in pocket, 10 in stash
    s = depositCargoToStash(s, 'weed', 15);
    expect(s.inventory.weed.qty).toBe(5);
    expect(s.stashHouses!.bronx.items.weed.qty).toBe(15);

    s = withdrawStashToCargo(s, 'weed', 5);
    expect(s.inventory.weed.qty).toBe(10);
    expect(s.stashHouses!.bronx.items.weed.qty).toBe(10);

    // Post 5 weed from pocket to Wholesale & cancel back into Stash cleanly
    s = postWholesaleListing(s, 'weed', 5, 'market', false, 'player');
    expect(s.inventory.weed.qty).toBe(5);
    const postedId = s.wholesaleListings!.find((l) => l.isHuman && l.sellerId === 'player')!.id;
    s = cancelWholesaleListing(s, postedId, 'player');
    expect(s.stashHouses!.bronx.items.weed.qty).toBe(15);

    // Peak Dump sells stashed weed into street demand (ensure demand >= 10)
    const dumpReady: GameState = {
      ...s,
      prices: { ...s.prices, weed: { ...s.prices.weed, demand: 25, stock: 20 } },
    };
    const afterDump = peakDumpStash(dumpReady, 'weed', 'player');
    expect(afterDump.dirtyCash).toBeGreaterThan(dumpReady.dirtyCash);
    expect(afterDump.prices.weed.stock).toBe(0);
    expect(afterDump.stashHouses!.bronx.items.weed).toBeUndefined();

    // Living Economy Tick runs all 5 decomposed phases with finite outputs
    const tick = processLivingEconomyTick(s, 'player', true, false);
    expect(Number.isFinite(tick.dirtyCashDelta)).toBe(true);
    expect(Number.isFinite(tick.heatDelta)).toBe(true);
    expect(tick.stashUpkeepTotal).toBe(160); // Medium upkeepMult=1.0 * Lv.1 upkeep 160
  });
});
