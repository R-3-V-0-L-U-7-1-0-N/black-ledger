import { describe, expect, it } from 'vitest';
import { advanceDays, createInitialState, gangAction } from '../turnProcessor';
import { getCargoCapacity, getCargoUsed, getNetWorth } from '../market';
import { openOrUpgradeStashHouse, processLivingEconomyTick, postWholesaleListing } from '../economy';
import { depositOffshore, openCD, processDailyBankTick } from '../bank';
import { activateGoDark, breakCoverEarly, executePreemptiveScapegoat } from '../heatOps';
import { estimateCargoPayoutInCity, getEffectiveAmmoRestockCost } from '../worldEvents';
import { buildAsset } from '../assets';
import { normalizeLedgerState } from '../ledger';
import { CITY_MAP } from '../../data/cities';
import { getWeaponRestockCost, normalizeGangState } from '../../data/upgrades';
import { GameState } from '../types';

describe('Recovery Batch 5 Regression Suite (Final 15 Findings -> 124/124)', () => {
  it('ENG-07: includes 55% Stash House CapEx liquidation equity in Net Worth without inflation', () => {
    const base: GameState = {
      ...createInitialState('90d', 15001, 'medium'),
      cityId: 'bronx',
      dirtyCash: 20_000,
      debt: 0,
    };
    const nwBefore = getNetWorth(base);
    const withStash = openOrUpgradeStashHouse(base);
    const nwAfter = getNetWorth(withStash);
    // Bronx Lv.1 Stash costs $8,000 -> 55% equity = $4,400 -> net change = -$3,600
    expect(nwBefore - nwAfter).toBe(3_600);
  });

  it('ENG-10 & ENG-11: catches up skipped Offshore monthly interest after prison jumps & logs individual bank maturities', () => {
    const base = createInitialState('90d', 15002, 'medium');
    let s: GameState = {
      ...base,
      day: 10,
      bank: { ...base.bank, offshoreUnlocked: true, checking: 20_000, offshore: 0 },
    };
    s = depositOffshore(s, 10_000);
    const jumped: GameState = { ...s, day: 36 };
    const tick = processDailyBankTick(jumped);
    expect(tick.nextBank.offshore).toBeGreaterThan(jumped.bank.offshore);
    expect(tick.nextBank.lastOffshoreInterestDay).toBe(30);
    expect(tick.ledgerEntries.some((e) => e.kind === 'offshore_interest')).toBe(true);

    const withCd = openCD({ ...base, day: 1, cleanCash: 5_000 }, 2_000, 30);
    const cdTick = processDailyBankTick({ ...withCd, day: 31 });
    expect(cdTick.ledgerEntries.some((e) => e.kind === 'cd_mature')).toBe(true);
  });

  it('ENG-21 & ENG-22: same-day Go Dark abort restores exact drop only; Runner scapegoat avoids fightersLost & trims cargo overflow', () => {
    // ENG-21: Active temporary aftermath floor (25%) clamps Go Dark drop from 31% -> 25% (exact 6% drop); abort returns 31%
    const legBase = createInitialState('90d', 15003, 'legendary');
    const nearFloor: GameState = {
      ...legBase,
      dirtyCash: 1_500_000,
      debt: 0,
      heat: 31,
      gang: { ...legBase.gang, hasSafeHouse: true },
      wanted: {
        points: 180,
        identified: false,
        timesArrested: 0,
        calmStreakDays: 0,
        aftermathFloor: 25,
        aftermathDaysLeft: 3,
        leverageFiles: [],
        compromisedOfficials: [],
      },
    };
    const dark = activateGoDark(nearFloor);
    expect(dark.heat).toBe(25);
    expect(dark.heatOps?.goDarkImmediateDropped).toBe(6);
    const aborted = breakCoverEarly(dark);
    expect(aborted.heat).toBe(31);

    // ENG-22: Sacrifice 1 Lieutenant (+180w -> total 280w cap) while holding 240 cocaine (240w).
    // 35% sacrifice leaves 156w > new 100w cap -> overflow trim reduces remaining weight to <= 100w!
    const base = createInitialState('90d', 15004, 'medium');
    const gangWithLt = normalizeGangState({
      ...base.gang,
      runnerUnits: { mules: 0, couriers: 0, lieutenants: 1, capos: 0 },
      combatUnits: { soldiers: 0, sicarios: 0, militia: 0, specops: 0 },
    });
    const fullCapState: GameState = {
      ...base,
      heat: 60,
      gang: gangWithLt,
      inventory: { cocaine: { qty: 240, avgCost: 600, purity: 1 } },
    };
    expect(getCargoCapacity(fullCapState)).toBe(280);

    const afterScapegoat = executePreemptiveScapegoat(fullCapState);
    const led = normalizeLedgerState(afterScapegoat.ledger);
    expect(led.stats.totalFightersLost).toBe(0);
    expect(getCargoCapacity(afterScapegoat)).toBe(100);
    expect(getCargoUsed(afterScapegoat.inventory)).toBeLessThanOrEqual(100);
  });

  it('ENG-23 & ENG-27: travel payout ignores events expiring mid-flight, keeps active ones & gates heavy ammo abroad to Cargo Lv.4+', () => {
    const base = createInitialState('90d', 15005, 'medium');
    const noEvent: GameState = {
      ...base,
      day: 10,
      cityId: 'bronx',
      inventory: { cocaine: { qty: 5, avgCost: 500, purity: 1 } },
      mapEvents: [],
    };
    // Marseille is 2d away (arrivalDay = 12). expiresDay=12 is expired upon arrival; expiresDay=13 is still active!
    const expiringEvent: GameState = {
      ...noEvent,
      mapEvents: [
        {
          id: 'me-expiring',
          cityId: 'marseille',
          kind: 'festival_boom',
          commodities: ['cocaine'],
          titleAr: 'test',
          titleEn: 'test',
          effectAr: 'test',
          effectEn: 'test',
          expiresDay: 12,
        },
      ],
    };
    const lastingEvent: GameState = {
      ...noEvent,
      mapEvents: [
        { ...expiringEvent.mapEvents![0], id: 'me-lasting', expiresDay: 13 },
      ],
    };
    const prevClean = estimateCargoPayoutInCity(noEvent, 'marseille', 2000);
    const prevExpiring = estimateCargoPayoutInCity(expiringEvent, 'marseille', 2000);
    const prevLasting = estimateCargoPayoutInCity(lastingEvent, 'marseille', 2000);
    expect(prevExpiring.estRevenue).toBe(prevClean.estRevenue);
    expect(prevLasting.estRevenue).toBeGreaterThan(prevClean.estRevenue);

    // ENG-27: Heavy ammo (rifle_ak) in Marseille gets NO discount at Cargo Lv.0, gets -15% at Cargo Lv.3 (Lv.4+)
    const baseRifleAmmo = getWeaponRestockCost('rifle_ak', 0);
    expect(getEffectiveAmmoRestockCost('rifle_ak', 0, 'marseille', 0)).toBe(baseRifleAmmo);
    expect(getEffectiveAmmoRestockCost('rifle_ak', 0, 'marseille', 3)).toBeLessThan(baseRifleAmmo);
    expect(getEffectiveAmmoRestockCost('pistol_9mm', 0, 'marseille', 0)).toBeLessThan(
      getWeaponRestockCost('pistol_9mm', 0)
    );
  });

  it('ENG-47 & ENG-52: keeps $0 cash + loyalty penalty without phantom -$100 Ledger cashDelta or inflated totalUpkeepPaid', () => {
    const base = createInitialState('90d', 15006, 'medium');
    const broke: GameState = {
      ...base,
      dirtyCash: 0,
      cleanCash: 0,
      debt: 0,
      frontLevel: 0, // $100 daily upkeep with $0 cash
      cargoLevel: 0,
      gang: { ...base.gang, loyalty: 80 },
    };
    const next = advanceDays(broke, 1);
    expect(next.dirtyCash).toBe(0);
    expect(next.cleanCash).toBe(0);
    expect(next.debt).toBe(0);
    expect(next.gang.loyalty).toBe(72);

    const led = normalizeLedgerState(next.ledger);
    const pnl = led.entries.find((e) => e.kind === 'daily_pnl');
    expect(pnl).toBeDefined();
    expect(pnl!.cashDelta).toBeUndefined();
    expect(pnl!.severity).toBe('warn');
    expect(led.stats.totalUpkeepPaid).toBe(0);

    // ENG-47 wholesale carry fees tracked
    let wl: GameState = {
      ...createInitialState('90d', 15007, 'medium'),
      dirtyCash: 5_000,
      inventory: { weed: { qty: 10, avgCost: 30, purity: 1 } },
    };
    wl = postWholesaleListing(wl, 'weed', 10, 'premium', false, 'player');
    const eco = processLivingEconomyTick(wl, 'player', false, true);
    expect(eco.wholesaleCarryFeesTotal).toBeGreaterThan(0);
  });

  it('ENG-56, ENG-58, ENG-26 & DATA-06: immediate gang bankruptcy, no mid-flight destination traits, Arabic city units clean', () => {
    const leg = createInitialState('90d', 15008, 'legendary');
    const lastDollar: GameState = {
      ...leg,
      dirtyCash: 3_500, // Exact hireCost of 1 Street Soldier (un-liquidatable)
      cleanCash: 0,
      debt: 0,
      inventory: {},
      bank: { ...leg.bank, checking: 0, offshore: 0, cds: [], bonds: [] },
    };
    const afterHire = gangAction(lastDollar, 'hire_combat:soldiers');
    expect(afterHire.dirtyCash).toBe(0);
    expect(afterHire.gameOver).toBe(true);

    // ENG-58: 2-day flight to Marseille -> day 1 transit = 2.0 cool, day 2 arrival = 3.5 cool -> 40 - 5.5 = 34.5 (not 33.0!)
    const flyer: GameState = {
      ...createInitialState('90d', 15009, 'medium'),
      cityId: 'bronx',
      dirtyCash: 100_000,
      debt: 0,
      heat: 40,
      inventory: {},
    };
    const arrived = advanceDays(flyer, 2, 'marseille');
    expect(arrived.cityId).toBe('marseille');
    expect(arrived.heat).toBeCloseTo(34.5, 1);

    // DATA-06: Arabic city strings no longer mix English '1d'
    expect(CITY_MAP.miami.prosAr).not.toContain('1d');
    expect(CITY_MAP.cayman.prosAr).not.toContain('1d');
    expect(CITY_MAP.juarez.prosAr).not.toContain('1d');
    expect(CITY_MAP.schiphol.traits?.badgeAr).not.toContain('1d');

    // ENG-26 sanity check
    const withAsset = buildAsset(
      { ...createInitialState('90d', 15010, 'medium'), dirtyCash: 1_000_000, frontLevel: 2 },
      'cannabis_estate',
      'chefchaouen'
    );
    expect(withAsset.assets.length).toBe(1);
  });
});
