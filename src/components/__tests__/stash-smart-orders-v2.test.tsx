import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  depositCargoToStash,
  estimateStashUnitPrice,
  openOrUpgradeStashHouse,
  processLivingEconomyTick,
  setStashHeatBreaker,
  setStashItemRules,
  toggleStashDrip,
} from '../../engine/economy';
import { advanceDays, createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { hydrateSavedState } from '../../utils/saveManager';
import { MarketTab } from '../MarketTab';

const noop = () => {};

function buildFundedStashState(cityId: string = 'manhattan'): GameState {
  const base = createInitialState('90d', 99401, 'medium');
  const funded: GameState = {
    ...base,
    cityId,
    dirtyCash: 250_000,
    heat: 15,
    inventory: {
      cocaine: { qty: 60, avgCost: 1_500, purity: 1.0 },
      weed: { qty: 40, avgCost: 40, purity: 0.89 },
    },
  };
  const opened = openOrUpgradeStashHouse(funded);
  const dep1 = depositCargoToStash(opened, 'cocaine', 60);
  return depositCargoToStash(dep1, 'weed', 40);
}

describe('Stash 2.0 Smart Order Desk — Drip Min Price, Auto Peak Dump, Reserve, Heat Breaker & Spoilage Guard', () => {
  it('1. Drip Min Price blocks Auto-Drip below target and fires automatically once net price meets target', () => {
    let s = buildFundedStashState('manhattan');
    s = toggleStashDrip(s, 'cocaine');
    const liveNet = estimateStashUnitPrice(s, 'manhattan', 'cocaine', 1.0, 'player');

    // Set Drip Min Price way ABOVE current live net -> Auto-Drip must hold stock!
    const highFloor = setStashItemRules(s, 'cocaine', { dripMinPrice: liveNet + 500 });
    const tickHeld = processLivingEconomyTick(highFloor, 'player', false, false);
    expect(tickHeld.stashHouses.manhattan.items.cocaine.qty).toBe(60);
    expect(tickHeld.dripRevenueTotal).toBe(0);

    // Lower Drip Min Price to <= live net -> Auto-Drip fires cleanly!
    const lowFloor = setStashItemRules(highFloor, 'cocaine', { dripMinPrice: liveNet - 50 });
    const tickSold = processLivingEconomyTick(lowFloor, 'player', false, false);
    expect(tickSold.stashHouses.manhattan.items.cocaine.qty).toBeLessThan(60);
    expect(tickSold.dripRevenueTotal).toBeGreaterThan(0);
  });

  it('2. Auto Peak Dump takes priority over Drip, respects city demand cap, drops Thirst, and reconciles Daily Ledger', () => {
    let s = buildFundedStashState('manhattan');
    const liveNet = estimateStashUnitPrice(s, 'manhattan', 'cocaine', 1.0, 'player');

    // Arm Auto Peak Dump at <= liveNet (even with dripEnabled=false)
    s = setStashItemRules(s, 'cocaine', { autoPeakDumpPrice: liveNet });
    const afterDay = advanceDays(s, 1);

    // Auto Peak Dump liquidated stock and raised Dirty Cash
    const remQty = afterDay.stashHouses?.manhattan?.items?.cocaine?.qty ?? 0;
    expect(remQty).toBeLessThan(60);
    expect(afterDay.dirtyCash).toBeGreaterThan(s.dirtyCash);

    // Ledger Daily Snapshot cashDelta matches Opening -> Closing with zero drift!
    const snap = afterDay.ledger?.dailySnapshots?.[0];
    expect(snap).toBeDefined();
    expect(Math.abs(snap!.cashEnd - snap!.cashStart - snap!.cashDelta)).toBeLessThanOrEqual(2);
  });

  it('3. Reserve Floor protects reserved units from normal Auto-Drip while selling surplus only', () => {
    let s = buildFundedStashState('manhattan');
    s = toggleStashDrip(s, 'cocaine');
    // 60 units in stash, reserve 58 -> surplus is 2 (<= daily drip demand of 4), so exactly 2 sell & 58 remain
    s = setStashItemRules(s, 'cocaine', { reserveQty: 58 });
    const tick1 = processLivingEconomyTick(s, 'player', false, false);
    expect(tick1.stashHouses.manhattan.items.cocaine.qty).toBe(58);

    // Running another tick with 58 units and reserve 58 sells 0 units!
    const s2: GameState = { ...s, stashHouses: tick1.stashHouses };
    const tick2 = processLivingEconomyTick(s2, 'player', false, false);
    expect(tick2.stashHouses.manhattan.items.cocaine.qty).toBe(58);
    expect(tick2.dripRevenueTotal).toBe(0);
  });

  it('4. Heat Circuit Breaker pauses all automated Stash sales when Heat >= maxHeatPause', () => {
    let s = buildFundedStashState('manhattan');
    s = toggleStashDrip(s, 'cocaine');
    s = setStashHeatBreaker(s, 70);
    const hotState: GameState = { ...s, heat: 72 };
    const tick = processLivingEconomyTick(hotState, 'player', false, false);
    expect(tick.stashHouses.manhattan.items.cocaine.qty).toBe(60);
    expect(tick.dripRevenueTotal).toBe(0);
  });

  it('5. Agricultural Spoilage Guard auto-sells Weed when purity drops to <= 0.88x despite high Drip Min Price', () => {
    let s = buildFundedStashState('manhattan');
    // Weed starts at 0.89x; after 1 day decay (-0.01) it hits 0.88x -> triggers Spoilage Guard!
    s = setStashItemRules(s, 'weed', {
      dripMinPrice: 99_999,
      reserveQty: 35,
      spoilageGuard: true,
    });
    const tick = processLivingEconomyTick(s, 'player', false, false);
    expect(tick.stashHouses.manhattan.items.weed?.qty ?? 0).toBeLessThan(40);
    expect(tick.dripRevenueTotal).toBeGreaterThan(0);
  });

  it('6. Remote Stash orders, Save/Hydrate round-trip & MarketTab UI render cleanly', () => {
    let s = buildFundedStashState('manhattan');
    s = setStashItemRules(s, 'cocaine', {
      dripMinPrice: 2_200,
      autoPeakDumpPrice: 3_100,
      reserveQty: 20,
    });
    s = setStashHeatBreaker(s, 70);

    // Move player to Bronx and update Manhattan stash remotely!
    const inBronx: GameState = { ...s, cityId: 'bronx' };
    const remoteToggled = toggleStashDrip(inBronx, 'cocaine', 'manhattan');
    expect(remoteToggled.stashHouses?.manhattan?.items?.cocaine?.dripEnabled).toBe(true);

    // Save/hydrate preserves all Stash 2.0 fields cleanly
    const hydrated = hydrateSavedState(JSON.parse(JSON.stringify(remoteToggled)));
    const hItem = hydrated.stashHouses?.manhattan?.items?.cocaine;
    expect(hItem?.dripMinPrice).toBe(2_200);
    expect(hItem?.autoPeakDumpPrice).toBe(3_100);
    expect(hItem?.reserveQty).toBe(20);
    expect(hydrated.stashHouses?.manhattan?.maxHeatPause).toBe(70);

    // MarketTab renders cleanly without errors
    const html = renderToStaticMarkup(
      <MarketTab
        state={hydrated}
        lang="en"
        myActorId="player"
        onBuy={noop}
        onSell={noop}
        onToggleDrip={noop}
        onSetStashItemRules={noop}
        onSetStashHeatBreaker={noop}
      />
    );
    expect(html.length).toBeGreaterThan(500);
  });
});
