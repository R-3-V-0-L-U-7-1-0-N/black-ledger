import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import {
  BULK_MARKET_CONFIG,
  estimateConvoyEscortFp,
  executeBulkTender,
  getBulkTenderPreview,
  manualRefreshBulkTenders,
  normalizeBulkMarketState,
  refreshBulkTenders,
} from '../bulkMarket';
import {
  applyMarketShareGain,
  applySabotageMarketShareHit,
  getActorMarketShare,
  getEffectiveCartelPolicy,
  processDailyMonopolyTick,
  setCityCartelPolicy,
} from '../monopoly';
import { createInitialState } from '../turnProcessor';
import { BulkTender, CartelPricingPolicy, GameState } from '../types';

describe('Phase 1C Part 1 — Monopoly & BulkMarket Security, DRY & Honesty Seal (L3/L4)', () => {
  it('1. monopoly.ts validates policy strings, blocks NaN share corruption & self-sabotage, and logs exact difficulty-scaled counter-dump drop', () => {
    const base = createInitialState('90d', 12101, 'legendary');

    // Forged policy string is rejected cleanly
    const forged = setCityCartelPolicy(base, 'miami', 'forged_policy' as CartelPricingPolicy);
    expect(forged).toBe(base);
    expect(getEffectiveCartelPolicy(forged, 'miami')).toBe('balanced');

    // NaN share in rival entry MUST NOT break 100% total share re-normalization
    const poisonedMc = {
      miami: {
        cocaine: {
          shares: { rival_a: Number.NaN, rival_b: 60 },
          controllerId: 'rival_b',
        },
      },
    };
    const gained = applyMarketShareGain(poisonedMc, 'miami', 'cocaine', 'player', 70);
    const totalShare = Object.values(gained.miami.cocaine.shares).reduce((a, b) => a + b, 0);
    expect(Number.isFinite(totalShare)).toBe(true);
    expect(totalShare).toBeLessThanOrEqual(100);
    expect(gained.miami.cocaine.shares.player).toBeGreaterThanOrEqual(69);

    // Self-sabotage (attackerId === victimId) is a strict no-op
    expect(
      applySabotageMarketShareHit(gained, 'miami', ['cocaine'], 'player', 'player')
    ).toBe(gained);

    // Legendary counter-dumping drop is -8% (5 * 1.55 = 7.75 -> 8), NOT hardcoded -5%!
    const marco = base.rivals.find((r) => r.homeCityId === 'local_docks') || base.rivals[0];
    const homeCity = marco.homeCityId || marco.cityId;
    const specComm = marco.specialtyCommodities?.[0] || 'cocaine';
    const legSqueeze: GameState = {
      ...setCityCartelPolicy(base, homeCity, 'squeeze'),
      rivals: base.rivals.map((r) =>
        r.id === marco.id ? { ...r, relation: -20, disruptedDaysLeft: 0 } : r
      ),
      marketControl: applyMarketShareGain(base.marketControl, homeCity, specComm, 'player', 82),
    };
    const tick = processDailyMonopolyTick(legSqueeze, 'player');
    expect(tick.logs.length).toBeGreaterThan(0);
    expect(tick.logs[0].en).toContain('-8% share');
    expect(tick.logs[0].en).not.toContain('-5% share');
  });

  it('2. bulkMarket.ts blocks NaN free-spend bypasses, rejects expired tenders & uses shared weapon condition curve', () => {
    const base = createInitialState('90d', 12102, 'medium');
    const withBoard = refreshBulkTenders({ ...base, day: 5 }, true);
    const sampleTender = withBoard.bulkMarket!.tenders[0];

    // P1 Security Fix: On Day 7 tenders (expiresDay=9) are still active -> $8,000 fee applies, and NaN dirtyCash MUST be blocked!
    const nanState: GameState = {
      ...withBoard,
      day: 7,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...withBoard.bank, checking: 0 },
      reputation: { ...withBoard.reputation!, rank: 8, rp: 5000 },
    };
    expect(manualRefreshBulkTenders(nanState)).toBe(nanState);

    const buyTender: BulkTender = {
      ...sampleTender,
      id: 'bulk_test_nan_buy',
      kind: 'buy_container',
      cityId: nanState.cityId,
      commodityId: 'weed',
      qty: 40,
      unitPrice: 50,
      vipOnly: false,
      minRank: 1,
      expiresDay: 15,
    };
    const buyPreview = getBulkTenderPreview(nanState, buyTender, false);
    expect(buyPreview.canExecute).toBe(false);
    expect(buyPreview.lockReasonEn).toContain('Insufficient funds');

    // Expired tender MUST be rejected by preview & executeBulkTender
    const expiredTender: BulkTender = { ...buyTender, id: 'bulk_expired', expiresDay: 4 };
    const fundedWithExpired: GameState = {
      ...withBoard,
      day: 10,
      dirtyCash: 250_000,
      cargoLevel: 5,
      reputation: { ...withBoard.reputation!, rank: 8, rp: 5000 },
      bulkMarket: { ...normalizeBulkMarketState(withBoard.bulkMarket), tenders: [expiredTender] },
    };
    const expPrev = getBulkTenderPreview(fundedWithExpired, expiredTender, false);
    expect(expPrev.canExecute).toBe(false);
    expect(expPrev.lockReasonEn).toContain('expired');
    expect(executeBulkTender(fundedWithExpired, expiredTender.id, false)).toBe(fundedWithExpired);

    // estimateConvoyEscortFp ignores jammed weapons (<=10%) & computes finite firepower cleanly
    const normGang = normalizeGangState(base.gang);
    const armedJammed: GameState = {
      ...base,
      gang: {
        ...normGang,
        enforcers: 2,
        combatUnits: { soldiers: 2, sicarios: 0, militia: 0, specops: 0 },
        arsenal: {
          ...normGang.arsenal,
          pistol_9mm: { qty: 2, ammo: 20, condition: 8 }, // jammed
        },
      },
    };
    const armedHealthy: GameState = {
      ...armedJammed,
      gang: {
        ...armedJammed.gang,
        arsenal: {
          ...normGang.arsenal,
          pistol_9mm: { qty: 2, ammo: 20, condition: 90 },
        },
      },
    };
    expect(estimateConvoyEscortFp(armedHealthy)).toBeGreaterThan(estimateConvoyEscortFp(armedJammed));
  });

  it('3. bulkMarket.ts executeBulkTender cleanly executes both buy_container & sell_contract without NaN and updates marketControl', () => {
    const base = createInitialState('90d', 12103, 'medium');
    const buyTender: BulkTender = {
      id: 'bulk_buy_ok',
      kind: 'buy_container',
      commodityId: 'cocaine',
      cityId: 'bronx',
      qty: 40,
      unitPrice: 1200,
      vipOnly: false,
      minRank: 3,
      recommendedEscortFp: 120,
      baseRiskPct: 2,
      expiresDay: 10,
      sponsorNameAr: 'كارتل',
      sponsorNameEn: 'Cartel',
    };
    const sellTender: BulkTender = {
      ...buyTender,
      id: 'bulk_sell_ok',
      kind: 'sell_contract',
      unitPrice: 1800,
    };

    const readyBuy: GameState = {
      ...base,
      day: 3,
      dirtyCash: 200_000,
      cargoLevel: 3,
      reputation: { ...base.reputation!, rank: 5, rp: 1500 },
      bulkMarket: {
        ...normalizeBulkMarketState(base.bulkMarket),
        tenders: [buyTender, sellTender],
      },
    };
    const afterBuy = executeBulkTender(readyBuy, buyTender.id, false, 'player');
    expect(afterBuy.dirtyCash).toBe(200_000 - 40 * 1200);
    expect(afterBuy.prices.cocaine.demand).toBe(0);
    expect(afterBuy.inventory.cocaine.qty).toBeGreaterThan(0);
    expect(afterBuy.bulkMarket!.completedCount).toBe(1);

    // Sell contract pulls seamlessly from Pocket Cargo & raises player market share
    const readySell: GameState = {
      ...afterBuy,
      streetBoughtToday: {},
      inventory: { cocaine: { qty: 50, avgCost: 1200, purity: 1.1 } },
    };
    const afterSell = executeBulkTender(readySell, sellTender.id, false, 'player');
    expect(afterSell.dirtyCash).toBeGreaterThan(readySell.dirtyCash);
    expect(afterSell.inventory.cocaine.qty).toBe(10);
    expect(getActorMarketShare(afterSell, 'bronx', 'cocaine', 'player')).toBeGreaterThanOrEqual(
      BULK_MARKET_CONFIG.shareGainMin
    );
  });
});
