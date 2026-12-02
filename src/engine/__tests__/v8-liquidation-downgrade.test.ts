import { describe, expect, it } from 'vitest';
import {
  createInitialState,
  downgradeCargo,
  downgradeFront,
  gangAction,
  getAmmoDepotDowngradeStatus,
  getArmoryDowngradeStatus,
  getCargoDowngradeStatus,
  getFrontDowngradeStatus,
  isBankrupt,
  upgradeCargo,
  upgradeFront,
} from '../turnProcessor';
import {
  buyPrecursors,
  downgradeOrCloseStashHouse,
  getStashDowngradeInfo,
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  sellPrecursors,
} from '../economy';
import { buildAsset } from '../assets';
import { activateGoDark } from '../heatOps';
import {
  AMMO_DEPOT_UPGRADES,
  ARMORY_UPGRADES,
  CARGO_UPGRADES,
  FRONT_UPGRADES,
  GANG_PRICES,
  LIQUIDATION_REFUND_RATE,
  WEAPON_MAP,
  getAmmoSellValue,
  getWeaponRestockCost,
  getWeaponSellValue,
  normalizeGangState,
} from '../../data/upgrades';
import { normalizeLedgerState } from '../ledger';

describe('Comprehensive Sell, Downgrade & Dismiss Liquidation (v8)', () => {
  it('downgrades Legal Front (55% to Clean Cash) & Cargo Fleet (55% to Dirty Cash) with strict anti-conflict guards', () => {
    let s = createInitialState('90d', 8801, 'medium');
    s = { ...s, dirtyCash: 400_000, cleanCash: 0 };

    // Upgrade Front to Lv.2 (idx 1) and Cargo to Lv.2 (idx 1)
    s = upgradeFront(s);
    s = upgradeCargo(s);
    expect(s.frontLevel).toBe(1);
    expect(s.cargoLevel).toBe(1);

    // Hiring a Rank 2 Sicario (requires Front Lv.2) MUST block Front downgrade!
    s = gangAction(s, 'hire_combat:sicarios');
    expect(getFrontDowngradeStatus(s).eligible).toBe(false);
    expect(downgradeFront(s)).toBe(s);

    // Dismissing the Sicario (-2 Loyalty, $0 refund) unblocks Front downgrade
    const loyaltyBefore = s.gang.loyalty;
    s = gangAction(s, 'dismiss_combat:sicarios');
    expect(normalizeGangState(s.gang).combatUnits.sicarios).toBe(0);
    expect(s.gang.loyalty).toBe(loyaltyBefore - 2);
    expect(getFrontDowngradeStatus(s).eligible).toBe(true);

    // Building a Cannabis Estate (requires Front Lv.2) also blocks Front downgrade
    const withAsset = buildAsset(s, 'cannabis_estate', 'chefchaouen');
    expect(getFrontDowngradeStatus(withAsset).eligible).toBe(false);

    // Executing downgradeFront credits 55% of Lv.2 cost into Clean Cash & logs to Ledger
    const expectedFrontRefund = Math.round(FRONT_UPGRADES[1].cost * LIQUIDATION_REFUND_RATE);
    const afterFront = downgradeFront(s);
    expect(afterFront.frontLevel).toBe(0);
    expect(afterFront.cleanCash).toBe(expectedFrontRefund);
    expect(
      normalizeLedgerState(afterFront.ledger).entries.some((e) => e.kind === 'downgrade_front')
    ).toBe(true);

    // Cargo overflow guard: carrying 150w blocks downgrading from 260w to 100w!
    const heavyCargo = {
      ...afterFront,
      inventory: { weed: { qty: 100, avgCost: 30, purity: 1 } }, // 150w
    };
    expect(getCargoDowngradeStatus(heavyCargo).eligible).toBe(false);
    expect(downgradeCargo(heavyCargo)).toBe(heavyCargo);

    // Clear cargo -> downgradeCargo refunds 55% to Dirty Cash
    const dirtyBefore = afterFront.dirtyCash;
    const expectedCargoRefund = Math.round(CARGO_UPGRADES[1].cost * LIQUIDATION_REFUND_RATE);
    const afterCargo = downgradeCargo(afterFront);
    expect(afterCargo.cargoLevel).toBe(0);
    expect(afterCargo.dirtyCash).toBe(dirtyBefore + expectedCargoRefund);
  });

  it('sells Weapons (condition-scaled 55%), Ammo (45%, zero-arbitrage), Armory & Depot with tier/capacity guards', () => {
    let s = createInitialState('90d', 8802, 'medium');
    s = { ...s, dirtyCash: 500_000 };

    // Upgrade Armory to Lv.2 (unlocks T3 smg_mp5) and Ammo Depot to Lv.2
    s = gangAction(s, 'upgrade_armory');
    s = gangAction(s, 'upgrade_ammo_depot');
    expect(normalizeGangState(s.gang).armoryLevel).toBe(1);
    expect(normalizeGangState(s.gang).ammoDepotLevel).toBe(1);

    // Buy 1 T3 SMG -> blocks Armory downgrade back to Lv.1 (max T2)
    s = gangAction(s, 'buy_weapon:smg_mp5');
    expect(getArmoryDowngradeStatus(s).eligible).toBe(false);

    // Verify condition scaling: 50% damaged SMG sells for half of 100% condition resale
    const fullVal = getWeaponSellValue('smg_mp5', 100);
    const halfVal = getWeaponSellValue('smg_mp5', 50);
    expect(fullVal).toBe(Math.round(WEAPON_MAP.smg_mp5.unitCost * 0.55));
    expect(halfVal).toBe(Math.round(WEAPON_MAP.smg_mp5.unitCost * 0.55 * 0.5));

    // Verify ZERO ammo buy/sell arbitrage even at max Lv.6 Ammo Depot (-28% buy discount)
    const minBuyPack = getWeaponRestockCost('smg_mp5', 5);
    const maxSellPack = getAmmoSellValue('smg_mp5', WEAPON_MAP.smg_mp5.ammoPackSize);
    expect(maxSellPack).toBeLessThan(minBuyPack);

    // Sell the SMG -> unblocks Armory downgrade
    const cashBeforeSell = s.dirtyCash;
    s = gangAction(s, 'sell_weapon:smg_mp5');
    expect(normalizeGangState(s.gang).arsenal.smg_mp5.qty).toBe(0);
    expect(s.dirtyCash).toBe(cashBeforeSell + fullVal);
    expect(getArmoryDowngradeStatus(s).eligible).toBe(true);

    // Sell leftover SMG ammo
    const ammoBefore = normalizeGangState(s.gang).arsenal.smg_mp5.ammo;
    expect(ammoBefore).toBeGreaterThan(0);
    s = gangAction(s, 'sell_ammo:smg_mp5');
    expect(normalizeGangState(s.gang).arsenal.smg_mp5.ammo).toBe(0);
    expect(getAmmoDepotDowngradeStatus(s).eligible).toBe(true);

    // Downgrade Armory & Ammo Depot -> 55% refund each
    const cashBeforeInfra = s.dirtyCash;
    s = gangAction(s, 'downgrade_armory');
    s = gangAction(s, 'downgrade_ammo_depot');
    expect(normalizeGangState(s.gang).armoryLevel).toBe(0);
    expect(normalizeGangState(s.gang).ammoDepotLevel).toBe(0);
    expect(s.dirtyCash).toBe(
      cashBeforeInfra +
        Math.round(ARMORY_UPGRADES[1].cost * 0.55) +
        Math.round(AMMO_DEPOT_UPGRADES[1].cost * 0.55)
    );
  });

  it('supports firing specialists, selling Escape Gear (blocking Safe House during Go Dark), closing Stash Houses, and Legendary bankruptcy protection', () => {
    let s = createInitialState('90d', 8803, 'legendary');
    s = { ...s, dirtyCash: 300_000, cityId: 'local_docks' };

    // Hire Driver & Lawyer, buy Safe House & Escape Vehicle, buy Precursors, open Stash House
    s = gangAction(s, 'hire_driver');
    s = gangAction(s, 'hire_lawyer');
    s = gangAction(s, 'buy_safehouse');
    s = gangAction(s, 'buy_vehicle');
    s = buyPrecursors(s, 10);
    s = openOrUpgradeStashHouse(s);

    // Safe House CANNOT be sold while Laying Low inside it!
    const hiding = activateGoDark({ ...s, heat: 85 });
    expect(gangAction(hiding, 'sell_safehouse')).toBe(hiding);

    // Outside Go Dark -> selling Safe House & Escape Vehicle pays 55%
    const cashBeforeGear = s.dirtyCash;
    s = gangAction(s, 'sell_safehouse');
    s = gangAction(s, 'sell_vehicle');
    expect(s.gang.hasSafeHouse).toBe(false);
    expect(s.gang.hasEscapeVehicle).toBe(false);
    expect(s.dirtyCash).toBe(
      cashBeforeGear +
        Math.round(GANG_PRICES.safeHouseCost * 0.55) +
        Math.round(GANG_PRICES.escapeVehicleCost * 0.55)
    );

    // Fire Driver & Lawyer (-5 Loyalty each)
    const lyl = s.gang.loyalty;
    s = gangAction(s, 'fire_driver');
    s = gangAction(s, 'fire_lawyer');
    expect(s.gang.hasDriver).toBe(false);
    expect(s.gang.hasLawyer).toBe(false);
    expect(s.gang.loyalty).toBe(lyl - 10);

    // Sell Precursors (55% local port price)
    const precCash = s.dirtyCash;
    s = sellPrecursors(s, 5);
    expect(s.precursors).toBe(5);
    expect(s.dirtyCash).toBeGreaterThan(precCash);

    // Stash House close blocked when holding goods, allowed when empty
    const cid = Object.keys(s.prices).find((id) => (s.prices[id]?.stock ?? 0) >= 2)!;
    const stocked = hoardMarketToStash(s, cid, 2);
    expect(getStashDowngradeInfo(stocked).eligible).toBe(false);

    expect(getStashDowngradeInfo(s).eligible).toBe(true);
    const closed = downgradeOrCloseStashHouse(s);
    expect(closed.stashHouses?.[s.cityId]).toBeUndefined();

    // Legendary Bankruptcy Protection: $0 cash with a sellable weapon is NOT bankrupt!
    let leg = createInitialState('90d', 8804, 'legendary');
    leg = gangAction({ ...leg, dirtyCash: 5_000 }, 'buy_weapon:pistol_9mm');
    const zeroCashWithGun = { ...leg, dirtyCash: 0, cleanCash: 0 };
    expect(isBankrupt(zeroCashWithGun)).toBe(false);
  });
});
