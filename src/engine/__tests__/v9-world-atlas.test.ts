import { describe, expect, it } from 'vitest';
import { CITIES, CITY_MAP } from '../../data/cities';
import {
  advanceDays,
  createInitialState,
  gangAction,
  launderMoney,
} from '../turnProcessor';
import { depositOffshore, withdrawOffshore } from '../bank';
import {
  buyPrecursors,
  getPrecursorCityPrice,
} from '../economy';
import {
  calculateCustomsRisk,
  generateCityPrices,
  getCustomsBribeCost,
} from '../market';
import {
  doesUnderworldArmsDealApply,
  estimateCargoPayoutInCity,
  getEffectiveAmmoRestockCost,
  getEffectiveCityOffshoreFeeRate,
  getEffectiveDailyLaunderCap,
  getEffectiveOffshoreRepatriationRate,
  getEffectiveWeaponBuyCost,
  getEffectiveWeaponMaintainCost,
  getEffectiveWeaponSellValue,
  processGlobalMapEventsTick,
} from '../worldEvents';
import { WEAPON_MAP, getAmmoSellValue, getWeaponMaintainCost } from '../../data/upgrades';
import { GlobalMapEvent } from '../types';

describe('World Atlas Overhaul Remastered (v9.1 — 24 Cities, 6 Balanced Tiers, Traits & Demand-Capped Preview)', () => {
  it('defines 24 unique cities across 6 balanced categories with deduplicated Luxury identities', () => {
    expect(CITIES.length).toBe(24);
    const ids = new Set(CITIES.map((c) => c.id));
    expect(ids.size).toBe(24);

    // Every category has >= 2 cities (zero single-card orphan layouts!)
    const counts: Record<string, number> = {};
    for (const c of CITIES) counts[c.type] = (counts[c.type] || 0) + 1;
    expect(counts).toEqual({
      local: 3,
      source: 6,
      hub: 5,
      luxury: 6,
      haven: 2,
      underworld: 2,
    });

    // Deduplicated Luxury identities
    expect(CITY_MAP.london.specialties.cocaine).toBeUndefined();
    expect(CITY_MAP.vegas.specialties.cocaine).toBeUndefined();
    expect(CITY_MAP.tokyo.specialties.cocaine).toBeUndefined();

    // Mumbai global pharma origin & cheapest Precursors ($310)
    expect(CITY_MAP.mumbai.specialties.xanax).toBeLessThan(0.5);
    expect(getPrecursorCityPrice('mumbai')).toBe(310);
  });

  it('enforces Financial Haven traits (Zurich & Cayman Islands 0% withdrawal) and London +20% launder suspicion', () => {
    const base = createInitialState('90d', 9911, 'medium');

    // Zurich: +40% safe launder cap, 2x suspicion cooling, -2% offshore wire fee
    const zurich = {
      ...base,
      cityId: 'zurich',
      frontLevel: 0,
      dirtyCash: 20_000,
      suspicion: 20,
      mapEvents: [] as GlobalMapEvent[],
      bank: { ...base.bank, checking: 20_000, offshoreUnlocked: true, offshore: 10_000 },
    };
    expect(getEffectiveDailyLaunderCap(zurich)).toBe(14_000);
    expect(launderMoney(zurich, 13_000).suspicion).toBe(20);
    expect(getEffectiveCityOffshoreFeeRate(zurich)).toBe(0.06);
    expect(depositOffshore(zurich, 10_000).bank.offshore).toBe(19_400);
    expect(advanceDays({ ...zurich, heat: 5 }, 1).suspicion).toBe(14); // -6/d vs -3/d

    // Cayman Islands: 0% Offshore repatriation fee + -2% deposit wire + +25% launder cap
    const cayman = { ...zurich, cityId: 'cayman' };
    expect(getEffectiveDailyLaunderCap(cayman)).toBe(12_500);
    expect(getEffectiveCityOffshoreFeeRate(cayman)).toBe(0.06);
    expect(getEffectiveOffshoreRepatriationRate(cayman)).toBe(0);
    const caymanWithdrawn = withdrawOffshore(cayman, 5_000);
    expect(caymanWithdrawn.bank.offshore).toBe(5_000);
    expect(caymanWithdrawn.bank.checking).toBe(25_000); // Full $5,000, $0 fee!

    // London: +20% launder suspicion pressure when exceeding safe cap
    const bronxOver = launderMoney({ ...zurich, cityId: 'bronx', suspicion: 0 }, 15_000);
    const londonOver = launderMoney({ ...zurich, cityId: 'london', suspicion: 0 }, 15_000);
    expect(londonOver.suspicion).toBeGreaterThan(bronxOver.suspicion);
  });

  it('enforces Underworld Arms Bazaars (Marseille & Ciudad Juarez) with Cargo Lv.4+ anti-teleport heavy arms guard & zero arbitrage', () => {
    const base = createInitialState('90d', 9912, 'medium');

    // Marseille: Portable pistol gets -15% discount & 65% resale at Cargo Lv.1 (+1.5 Heat)
    const marseilleLowCargo = {
      ...base,
      cityId: 'marseille',
      cargoLevel: 0,
      dirtyCash: 400_000,
      heat: 20,
      mapEvents: [] as GlobalMapEvent[],
      gang: { ...base.gang, armoryLevel: 5 },
    };
    expect(doesUnderworldArmsDealApply('pistol_9mm', 'marseille', 0)).toBe(true);
    expect(doesUnderworldArmsDealApply('rpg_7', 'marseille', 0)).toBe(false); // Anti-teleport guard!
    expect(getEffectiveWeaponBuyCost('rpg_7', 'marseille', 0)).toBe(WEAPON_MAP.rpg_7.unitCost);

    const buyPistol = getEffectiveWeaponBuyCost('pistol_9mm', 'marseille', 0);
    const sellPistol = getEffectiveWeaponSellValue('pistol_9mm', 100, 'marseille', 0);
    expect(buyPistol).toBe(Math.round(WEAPON_MAP.pistol_9mm.unitCost * 0.85));
    expect(sellPistol).toBe(Math.round(WEAPON_MAP.pistol_9mm.unitCost * 0.65));
    expect(sellPistol).toBeLessThan(buyPistol); // Zero weapon arbitrage

    const afterPistol = gangAction(marseilleLowCargo, 'buy_weapon:pistol_9mm');
    expect(afterPistol.dirtyCash).toBe(400_000 - buyPistol);
    expect(afterPistol.heat).toBe(21.5); // +1.5% arms smuggling Heat!

    // With Cargo Lv.4+ (cargoLevel >= 3), heavy RPG-7 qualifies for -15% discount (+3.0% Heat)
    const marseilleHeavy = { ...marseilleLowCargo, cargoLevel: 3 };
    expect(doesUnderworldArmsDealApply('rpg_7', 'marseille', 3)).toBe(true);
    const discountedRpg = getEffectiveWeaponBuyCost('rpg_7', 'marseille', 3);
    expect(discountedRpg).toBe(Math.round(WEAPON_MAP.rpg_7.unitCost * 0.85));
    const afterRpg = gangAction(marseilleHeavy, 'buy_weapon:rpg_7');
    expect(afterRpg.dirtyCash).toBe(400_000 - discountedRpg);
    expect(afterRpg.heat).toBe(23); // +3.0% heavy arms smuggling Heat!

    // Ciudad Juarez: -25% Weapon Maintenance discount + zero ammo arbitrage
    const damagedStock = { qty: 2, ammo: 4, condition: 50 };
    const baseRepair = getWeaponMaintainCost('rifle_ak', damagedStock, 2);
    const juarezRepair = getEffectiveWeaponMaintainCost('rifle_ak', damagedStock, 2, 'juarez');
    expect(juarezRepair).toBe(Math.round(baseRepair * 0.75));

    const minAmmoBuy = getEffectiveAmmoRestockCost('smg_mp5', 5, 'juarez');
    const maxAmmoSell = getAmmoSellValue('smg_mp5', WEAPON_MAP.smg_mp5.ammoPackSize);
    expect(maxAmmoSell).toBeLessThan(minAmmoBuy);

    // Istanbul -20% border bribe & Mumbai $310 Precursors
    const withCargo = {
      ...base,
      inventory: { weed: { qty: 20, avgCost: 30, purity: 1 } },
      mapEvents: [] as GlobalMapEvent[],
    };
    expect(getCustomsBribeCost(withCargo, 'istanbul')).toBeLessThan(
      getCustomsBribeCost(withCargo, 'prague')
    );
    const afterMumbaiPrec = buyPrecursors({ ...base, cityId: 'mumbai', dirtyCash: 10_000 }, 10);
    expect(afterMumbaiPrec.dirtyCash).toBe(10_000 - 3_100);
  });

  it('applies Global Map Events and computes honest Demand-Capped Cargo Payout Previews', () => {
    const base = createInitialState('90d', 9913, 'medium');
    expect((base.mapEvents || []).length).toBeGreaterThanOrEqual(2);

    // Festival Surge (+45% price) in Vegas on Ecstasy
    const festivalEv: GlobalMapEvent = {
      id: 'test-fest',
      cityId: 'vegas',
      kind: 'festival_boom',
      commodities: ['ecstasy'],
      titleAr: 'test',
      titleEn: 'Vegas Festival Surge',
      effectAr: '',
      effectEn: '',
      expiresDay: 10,
    };
    const normalGen = generateCityPrices('vegas', {}, null, 5050, 'medium', false, {}, []);
    const boomGen = generateCityPrices('vegas', {}, null, 5050, 'medium', false, {}, [festivalEv]);
    expect(boomGen.prices.ecstasy.price).toBeGreaterThan(normalGen.prices.ecstasy.price);

    // Customs Strike (-45% risk) in Rotterdam
    const strikeEv: GlobalMapEvent = {
      id: 'test-strike',
      cityId: 'rotterdam',
      kind: 'customs_strike',
      titleAr: 'test',
      titleEn: 'Rotterdam Customs Strike',
      effectAr: '',
      effectEn: '',
      expiresDay: 10,
    };
    const smallCargo = {
      ...base,
      inventory: { cocaine: { qty: 10, avgCost: 700, purity: 1 } },
      mapEvents: [] as GlobalMapEvent[],
    };
    expect(calculateCustomsRisk({ ...smallCargo, mapEvents: [strikeEv] }, 'rotterdam', false)).toBeLessThan(
      calculateCustomsRisk(smallCargo, 'rotterdam', false)
    );

    // Small lot fits Day-1 demand -> not demand-capped
    const miamiSmall = estimateCargoPayoutInCity(smallCargo, 'miami', 1500);
    expect(miamiSmall.hasCargo).toBe(true);
    expect(miamiSmall.isDemandCapped).toBe(false);
    expect(miamiSmall.estDay1Revenue).toBe(miamiSmall.estRevenue);

    // Massive bulk lot (500 Cocaine) into tiny Cayman Islands MUST flag isDemandCapped honestly!
    const massiveCargo = {
      ...base,
      inventory: { cocaine: { qty: 500, avgCost: 700, purity: 1 } },
      mapEvents: [] as GlobalMapEvent[],
    };
    const caymanBulk = estimateCargoPayoutInCity(massiveCargo, 'cayman', 2200);
    expect(caymanBulk.isDemandCapped).toBe(true);
    expect(caymanBulk.day1SellableUnits).toBeLessThan(500);
    expect(caymanBulk.estDay1Revenue).toBeLessThan(caymanBulk.estRevenue);
    expect(caymanBulk.estDaysToClear).toBeGreaterThan(1);

    // Event expiry & organic regeneration tick
    const expiredTick = processGlobalMapEventsTick([festivalEv], 10, 12345);
    expect(expiredTick.nextEvents.some((e) => e.id === 'test-fest')).toBe(false);
    expect(expiredTick.nextEvents.length).toBeGreaterThanOrEqual(1);
  });
});
