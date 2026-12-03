import { describe, expect, it } from 'vitest';
import {
  advanceDays,
  buyCommodity,
  createInitialState,
  sellCommodity,
} from '../turnProcessor';
import {
  LEDGER_MAX_SNAPSHOTS,
  normalizeLedgerState,
  recordDailySnapshot,
} from '../ledger';
import {
  computeEmpireAnalytics,
  getTotalLiquidAndBank,
} from '../ledgerAnalytics';
import { activateGoDark } from '../heatOps';
import { createRaidEncounter, resolveRaidChoice } from '../combat';
import { GameState } from '../types';

describe('Ledger v2 — Intelligence Dossier & Cause-Effect Invariants', () => {
  it('Invariant 1: Daily Opening->Closing Cash Bridge reconciles cashStart + cashDelta === cashEnd across normal and broke ($0) runs', () => {
    let s: GameState = {
      ...createInitialState('90d', 20261, 'medium'),
      dirtyCash: 15_000,
      cleanCash: 3_000,
      debt: 0,
      frontLevel: 1, // $350 upkeep, $250 passive
    };
    s = advanceDays(s, 5);
    const led = normalizeLedgerState(s.ledger);
    const snaps = led.dailySnapshots || [];
    expect(snaps.length).toBe(5);

    for (const snap of snaps) {
      expect(snap.cashStart + snap.cashDelta).toBe(snap.cashEnd);
      expect(snap.netWorthStart + snap.netWorthDelta).toBe(snap.netWorth);
      expect(Math.round((snap.heatStart + snap.heatDelta) * 10) / 10).toBe(snap.heat);
      expect(snap.cashFactors.length).toBeGreaterThan(0);
      expect(snap.heatFactors.length).toBeGreaterThan(0);
    }

    // Broke ($0) scenario (preserves ENG-52 rule: $0 floor + -8 loyalty, no debt, flags unpaid_upkeep)
    const brokeInit = createInitialState('90d', 20262, 'medium');
    const brokeBase: GameState = {
      ...brokeInit,
      dirtyCash: 0,
      cleanCash: 0,
      debt: 0,
      frontLevel: 0, // $100 upkeep
      gang: { ...brokeInit.gang, loyalty: 80 },
    };
    const brokeNext = advanceDays(brokeBase, 1);
    const brokeSnap = normalizeLedgerState(brokeNext.ledger).dailySnapshots?.[0];
    expect(brokeSnap).toBeDefined();
    expect(brokeSnap!.cashStart).toBe(0);
    expect(brokeSnap!.cashEnd).toBe(0);
    expect(brokeSnap!.cashDelta).toBe(0);
    expect(brokeSnap!.debt).toBe(0);
    expect(brokeSnap!.loyaltyDelta).toBe(-8);
    expect(brokeSnap!.riskFlags).toContain('unpaid_upkeep');
    expect(
      brokeSnap!.cashFactors.some((f) => f.code === 'unpaid_shortfall' && f.val === 100)
    ).toBe(true);
  });

  it('Invariant 2: buyCommodity & sellCommodity record structured cause-and-effect factors & heatDelta', () => {
    const s: GameState = {
      ...createInitialState('90d', 20263, 'medium'),
      dirtyCash: 50_000,
      heat: 65, // triggers 10% broker tax
    };
    const bought = buyCommodity(s, 'weed', 10);
    const buyEntry = normalizeLedgerState(bought.ledger).entries[0];
    expect(buyEntry.kind).toBe('buy');
    expect(buyEntry.heatDelta).toBeGreaterThan(0);
    expect(buyEntry.factors?.some((f) => f.code === 'market_price')).toBe(true);
    expect(buyEntry.factors?.some((f) => f.code === 'broker_tax' && f.val === 10)).toBe(true);

    const boosted: GameState = {
      ...bought,
      prices: {
        ...bought.prices,
        weed: { ...bought.prices.weed, price: bought.prices.weed.price * 2, demand: 100 },
      },
    };
    const sold = sellCommodity(boosted, 'weed', 10);
    const sellEntry = normalizeLedgerState(sold.ledger).entries[0];
    expect(sellEntry.kind).toBe('sell');
    expect(sellEntry.heatDelta).toBeGreaterThan(0);
    expect(sellEntry.factors?.some((f) => f.code === 'net_profit' && f.val > 0)).toBe(true);
    expect(sellEntry.factors?.some((f) => f.code === 'margin_pct' && f.val > 0)).toBe(true);
    expect(sellEntry.factors?.some((f) => f.code === 'broker_tax' && f.val === -10)).toBe(true);
  });

  it('Invariant 3: Daily Heat factors accurately explain Go Dark + Lawyer cooling', () => {
    const base = createInitialState('90d', 20264, 'medium');
    let s: GameState = {
      ...base,
      dirtyCash: 50_000,
      heat: 70,
      gang: { ...base.gang, hasSafeHouse: true, hasLawyer: true },
    };
    s = activateGoDark(s); // instant -14% -> 56%
    s = advanceDays(s, 1); // base 2.0 + lawyer 1.5 + goDark 10.0 = 13.5 cool -> 42.5%
    const snap = normalizeLedgerState(s.ledger).dailySnapshots?.[0];
    expect(snap).toBeDefined();
    expect(snap!.layingLow).toBe(true);
    expect(snap!.heatStart).toBe(56);
    expect(snap!.heat).toBe(42.5);
    expect(snap!.heatDelta).toBe(-13.5);
    expect(snap!.heatFactors.some((f) => f.code === 'cool_godark' && f.val === -10)).toBe(true);
    expect(snap!.heatFactors.some((f) => f.code === 'cool_lawyer' && f.val === -1.5)).toBe(true);
  });

  it('Invariant 4: Backward compatibility — legacy saves without dailySnapshots or factors normalize and analyze cleanly', () => {
    const base = createInitialState('90d', 20265, 'medium');
    const legacyState: GameState = {
      ...base,
      ledger: {
        seq: 1,
        entries: [
          {
            id: 'led-1-1',
            day: 1,
            category: 'trade',
            kind: 'buy',
            cityId: 'bronx',
            itemId: 'weed',
            qty: 5,
            unitPrice: 50,
            cashDelta: -250,
            titleAr: 'شراء قديم',
            titleEn: 'Legacy Buy',
          },
        ],
        stats: normalizeLedgerState(base.ledger).stats,
      },
    };
    const norm = normalizeLedgerState(legacyState.ledger);
    expect(norm.dailySnapshots).toEqual([]);
    const analytics = computeEmpireAnalytics(legacyState);
    expect(analytics.dayDossiers.length).toBeGreaterThanOrEqual(1);
    expect(analytics.commodities.length).toBe(1);
    expect(analytics.cities.length).toBe(1);
  });

  it('Invariant 5: Snapshot ring buffer caps strictly at LEDGER_MAX_SNAPSHOTS (90) & computeEmpireAnalytics reports Burn Rate + Runway', () => {
    let s: GameState = {
      ...createInitialState('endless', 20266, 'medium'),
      dirtyCash: 10_000,
      cleanCash: 0,
      debt: 0,
      frontLevel: 0, // $100/d upkeep, $0 passive -> $100/d net burn -> 100d runway
    };
    for (let d = 1; d <= 105; d++) {
      s = recordDailySnapshot(s, {
        day: d,
        cityId: 'bronx',
        dirtyCash: 10_000,
        cleanCash: 0,
        bankTotal: 0,
        debt: 0,
        netWorth: 10_000,
        heat: 5,
        suspicion: 0,
        loyalty: 75,
        rp: 0,
        cashStart: 10_000,
        cashEnd: 10_000,
        cashDelta: 0,
        netWorthStart: 10_000,
        netWorthDelta: 0,
        debtDelta: 0,
        heatStart: 5,
        heatDelta: 0,
        suspicionDelta: 0,
        loyaltyDelta: 0,
        rpDelta: 0,
        cashFactors: [],
        heatFactors: [],
      });
    }
    const snaps = normalizeLedgerState(s.ledger).dailySnapshots || [];
    expect(snaps.length).toBe(LEDGER_MAX_SNAPSHOTS);
    expect(snaps[0].day).toBe(105);

    const analytics = computeEmpireAnalytics(s);
    expect(analytics.burn.dailyFixedUpkeep).toBe(100);
    expect(analytics.burn.netDailyBurn).toBe(100);
    expect(analytics.burn.pocketRunwayDays).toBe(100);
    expect(getTotalLiquidAndBank(s)).toBe(10_000);
  });

  it('Invariant 6: Raid Ledger odds factors stay in 0..100% range & legacy 4500%/8800% saves self-heal on normalize', () => {
    // 1. Live raid bribe / escape records true 0..100% odds (not x100)
    const base: GameState = {
      ...createInitialState('90d', 20267, 'medium'),
      dirtyCash: 250_000,
      heat: 70,
    };
    const raid = createRaidEncounter(base, 'police', 'مداهمة', 'Raid', 'player');
    const withRaid: GameState = { ...base, activeRaid: raid };
    const bribed = resolveRaidChoice(withRaid, 'bribe', 'player', false).nextState;
    const led = normalizeLedgerState(bribed.ledger);
    const bribeEntry = led.entries.find((e) => e.kind === 'raid_bribe');
    if (bribeEntry?.factors) {
      const oddsFactor = bribeEntry.factors.find((f) => f.code === 'bribe_odds');
      expect(oddsFactor).toBeDefined();
      expect(oddsFactor!.val).toBeGreaterThan(0);
      expect(oddsFactor!.val).toBeLessThanOrEqual(100);
    }

    // 2. Legacy save with 4500% escape_odds & 8800% bribe_odds auto-heals to 45% and 88%
    const healed = normalizeLedgerState({
      seq: 2,
      stats: normalizeLedgerState(base.ledger).stats,
      entries: [
        {
          id: 'led-776-1',
          day: 776,
          category: 'gang',
          kind: 'raid_escape',
          titleAr: 'هروب',
          titleEn: 'Escape',
          factors: [
            { code: 'escape_odds', val: 4500, unit: '%', tone: 'info' },
            { code: 'bribe_odds', val: 8800, unit: '%', tone: 'info' },
          ],
        },
      ],
    });
    expect(healed.entries[0].factors?.[0].val).toBe(45);
    expect(healed.entries[0].factors?.[1].val).toBe(88);
  });
});
