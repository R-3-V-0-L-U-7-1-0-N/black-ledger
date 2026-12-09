import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  depositCargoToStash,
  estimateStashUnitPrice,
  getStashMarketPrice,
  openOrUpgradeStashHouse,
  processLivingEconomyTick,
  setStashHeatBreaker,
  setStashItemRules,
  toggleStashDrip,
} from '../../engine/economy';
import { generateCityPrices } from '../../engine/market';
import { advanceDays, createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { hydrateSavedState } from '../../utils/saveManager';
import { MarketTab } from '../MarketTab';

const noop = () => {};

function buildFundedStashState(cityId: string = 'manhattan'): GameState {
  const base = createInitialState('90d', 99401, 'medium');
  const pRes = generateCityPrices(cityId, {}, null, base.prngState, 'medium');
  const funded: GameState = {
    ...base,
    cityId,
    prices: pRes.prices,
    prngState: pRes.nextPrng,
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

describe('Stash 2.0 Smart Order Desk — Market-Price Triggers, Remote Live Quotes & Cartel Policy Removal', () => {
  it('1. Drip Min Price triggers strictly on live Street Market Price (matching London Heroin scenario)', () => {
    let s = buildFundedStashState('london');
    // Force exact Street Market price = $4,151 (exact London Heroin shortage scenario)
    s = {
      ...s,
      prices: {
        ...s.prices,
        cocaine: { ...s.prices.cocaine, price: 4_151 },
      },
    };
    s = toggleStashDrip(s, 'cocaine');
    expect(getStashMarketPrice(s, 'london', 'cocaine')).toBe(4_151);

    // Drip Min Price $4,200 (> $4,151 Market) -> holds stock
    const heldState = setStashItemRules(s, 'cocaine', { dripMinPrice: 4_200 });
    const tickHeld = processLivingEconomyTick(heldState, 'player', false, false);
    expect(tickHeld.stashHouses.london.items.cocaine.qty).toBe(60);
    expect(tickHeld.dripRevenueTotal).toBe(0);

    // Drip Min Price $4,000 (<= $4,151 Market) -> fires immediately even if Broker Tax/Purity lowers Net Payout!
    const hotTaxState: GameState = { ...setStashItemRules(s, 'cocaine', { dripMinPrice: 4_000 }), heat: 65 };
    const netPayout = estimateStashUnitPrice(hotTaxState, 'london', 'cocaine', 1.0, 'player');
    expect(netPayout).toBeLessThan(4_000);
    const tickSold = processLivingEconomyTick(hotTaxState, 'player', false, false);
    expect(tickSold.stashHouses.london.items.cocaine.qty).toBeLessThan(60);
    expect(tickSold.dripRevenueTotal).toBeGreaterThan(0);
  });

  it('2. Auto Peak Dump triggers on live Market Price before Drip, respects demand cap & reconciles Daily Ledger', () => {
    let s = buildFundedStashState('manhattan');
    const mktPrice = getStashMarketPrice(s, 'manhattan', 'cocaine');

    // Arm Auto Peak Dump at <= mktPrice (even with dripEnabled=false)
    s = setStashItemRules(s, 'cocaine', { autoPeakDumpPrice: mktPrice });
    const afterDay = advanceDays(s, 1);

    const remQty = afterDay.stashHouses?.manhattan?.items?.cocaine?.qty ?? 0;
    expect(remQty).toBeLessThan(60);
    expect(afterDay.dirtyCash).toBeGreaterThan(s.dirtyCash);

    const snap = afterDay.ledger?.dailySnapshots?.[0];
    expect(snap).toBeDefined();
    expect(Math.abs(snap!.cashEnd - snap!.cashStart - snap!.cashDelta)).toBeLessThanOrEqual(2);
  });

  it('3. Reserve Floor protects reserved units from normal Auto-Drip while selling surplus only', () => {
    let s = buildFundedStashState('manhattan');
    s = toggleStashDrip(s, 'cocaine');
    s = setStashItemRules(s, 'cocaine', { reserveQty: 58 });
    const tick1 = processLivingEconomyTick(s, 'player', false, false);
    expect(tick1.stashHouses.manhattan.items.cocaine.qty).toBe(58);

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
    s = setStashItemRules(s, 'weed', {
      dripMinPrice: 99_999,
      reserveQty: 35,
      spoilageGuard: true,
    });
    const tick = processLivingEconomyTick(s, 'player', false, false);
    expect(tick.stashHouses.manhattan.items.weed?.qty ?? 0).toBeLessThan(40);
    expect(tick.dripRevenueTotal).toBeGreaterThan(0);
  });

  it('6. Remote Stash market prices fluctuate across days & Cartel Policy panel is completely removed from MarketTab', () => {
    let s = buildFundedStashState('manhattan');
    s = setStashItemRules(s, 'cocaine', {
      dripMinPrice: 2_200,
      autoPeakDumpPrice: 3_100,
      reserveQty: 20,
    });
    s = setStashHeatBreaker(s, 70);

    // Move player to London and check remote Manhattan market quotes across 6 days -> must NOT stay frozen!
    const inLondon: GameState = { ...s, cityId: 'london' };
    const remoteQuotes = new Set<number>();
    for (let d = 1; d <= 6; d++) {
      remoteQuotes.add(getStashMarketPrice({ ...inLondon, day: d }, 'manhattan', 'cocaine'));
    }
    expect(remoteQuotes.size).toBeGreaterThanOrEqual(3);

    const remoteToggled = toggleStashDrip(inLondon, 'cocaine', 'manhattan');
    expect(remoteToggled.stashHouses?.manhattan?.items?.cocaine?.dripEnabled).toBe(true);

    // Save/hydrate preserves all Stash 2.0 fields cleanly
    const hydrated = hydrateSavedState(JSON.parse(JSON.stringify(remoteToggled)));
    const hItem = hydrated.stashHouses?.manhattan?.items?.cocaine;
    expect(hItem?.dripMinPrice).toBe(2_200);
    expect(hItem?.autoPeakDumpPrice).toBe(3_100);
    expect(hItem?.reserveQty).toBe(20);
    expect(hydrated.stashHouses?.manhattan?.maxHeatPause).toBe(70);

    // MarketTab renders cleanly and contains ZERO Cartel Policy UI menu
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
    expect(html).not.toContain('market-cartel-policy');
    expect(html).not.toContain('Cartel Policy in');
  });
});
