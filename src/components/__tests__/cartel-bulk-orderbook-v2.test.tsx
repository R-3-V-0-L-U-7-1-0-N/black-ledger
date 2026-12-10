import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  buyGlobalBulkListing,
  cancelGlobalBulkListing,
  estimateGlobalBulkFillChance,
  fillGlobalBulkBuyOrder,
  getBulkPriceBounds,
  getGlobalBulkPostPreview,
  postGlobalBulkListing,
  processDailyGlobalBulkTick,
  settleGlobalBulkBuyOrderForBuyer,
} from '../../engine/bulkMarket';
import { openOrUpgradeStashHouse } from '../../engine/economy';
import { getNetWorth } from '../../engine/market';
import { createInitialState, isBankrupt } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { hydrateSavedState } from '../../utils/saveManager';
import { GAME_UPDATES } from '../../data/updates';
import { MarketTab } from '../MarketTab';
import { UpdatesModal } from '../UpdatesModal';

const noop = () => {};

function buildRank4BulkState(): GameState {
  const base = createInitialState('90d', 77401, 'medium');
  const funded: GameState = {
    ...base,
    day: 15,
    dirtyCash: 350_000,
    reputation: { ...base.reputation!, rank: 4, rp: 1_200 },
    inventory: {
      weed: { qty: 60, avgCost: 45, purity: 1.15 },
      cocaine: { qty: 35, avgCost: 1_100, purity: 1.1 },
    },
  };
  return openOrUpgradeStashHouse(funded);
}

describe('Cartel Bulk 2.0 — Unified Sell & Buy Order Book, Open Custom $ Pricing & Instant Cancel', () => {
  it('1. Enforces Rank 3+ gate, supports Open Custom $ Sell Orders, prevents fake NW inflation & returns cargo on Cancel', () => {
    const lowRank = {
      ...createInitialState('90d', 77402, 'medium'),
      inventory: { weed: { qty: 40, avgCost: 45, purity: 1 } },
    };
    const blockedPrev = getGlobalBulkPostPreview(lowRank, 'weed', 30, 'market', false, {
      side: 'sell',
      customUnitPrice: 60,
    });
    expect(blockedPrev.canPost).toBe(false);
    expect(blockedPrev.lockReasonEn).toContain('Rank 3+');

    const ready = buildRank4BulkState();
    const nwBefore = getNetWorth(ready, 'player');
    const bounds = getBulkPriceBounds(ready, 'weed');
    expect(bounds.isOpenPricing).toBe(true);

    // Open pricing allows posting a very high ask ($50,000/u), but AI fill chance drops to 0% & NW does NOT inflate!
    const highAsk = postGlobalBulkListing(
      ready,
      'weed',
      30,
      'market',
      false,
      'player',
      'أنت',
      'You',
      { side: 'sell', customUnitPrice: 50_000 }
    );
    expect(highAsk.bulkMarket!.globalListings!.length).toBe(1);
    expect(highAsk.bulkMarket!.globalListings![0].unitPrice).toBe(50_000);
    expect(
      estimateGlobalBulkFillChance(highAsk, 'weed', highAsk.cityId, 50_000, 1.15, 'sell')
    ).toBe(0);
    expect(getNetWorth(highAsk, 'player')).toBeLessThanOrEqual(nwBefore + 5_000);

    // Cancel Sell Order returns all 30 units cleanly to origin Stash
    const listingId = highAsk.bulkMarket!.globalListings![0].id;
    const cancelled = cancelGlobalBulkListing(highAsk, listingId, 'player');
    expect(cancelled.bulkMarket!.globalListings!.length).toBe(0);
    expect(cancelled.stashHouses![ready.cityId].items.weed.qty).toBe(30);
  });

  it('2. Buy Order locks 100% Escrow Cash, shields from false Legendary bankruptcy, refunds 100% on Cancel & hydrates cleanly', () => {
    const baseLeg = createInitialState('90d', 77403, 'legendary');
    let s: GameState = openOrUpgradeStashHouse({
      ...baseLeg,
      day: 12,
      dirtyCash: 80_000,
      reputation: { ...baseLeg.reputation!, rank: 4, rp: 1_200 },
    });
    const cashBefore = s.dirtyCash;
    const refP = getBulkPriceBounds(s, 'weed').refPrice;
    const buyPrice = Math.max(10, refP);
    const qty = 30;
    const expectedEscrow = qty * buyPrice;

    const posted = postGlobalBulkListing(
      s,
      'weed',
      qty,
      'market',
      false,
      'player',
      'أنت',
      'You',
      { side: 'buy', customUnitPrice: buyPrice }
    );
    expect(posted.dirtyCash).toBe(cashBefore - expectedEscrow);
    const order = posted.bulkMarket!.globalListings![0];
    expect(order.side).toBe('buy');
    expect(order.escrowCash).toBe(expectedEscrow);

    // Even if remaining liquid cash is $0 on Legendary, active Buy Order Escrow prevents false bankruptcy!
    const zeroCashWithEscrow: GameState = {
      ...posted,
      dirtyCash: 0,
      cleanCash: 0,
      bank: { ...posted.bank, checking: 0 },
      stashHouses: {},
      inventory: {},
    };
    expect(isBankrupt(zeroCashWithEscrow, 'player')).toBe(false);

    // Save/hydrate preserves side='buy', escrowCash & customPrice
    const hydrated = hydrateSavedState(JSON.parse(JSON.stringify(posted)));
    expect(hydrated.bulkMarket!.globalListings![0].side).toBe('buy');
    expect(hydrated.bulkMarket!.globalListings![0].escrowCash).toBe(expectedEscrow);

    // Cancel Buy Order -> 100% Escrow Refund!
    const refunded = cancelGlobalBulkListing(hydrated, order.id, 'player');
    expect(refunded.dirtyCash).toBe(cashBefore);
    expect(refunded.bulkMarket!.globalListings!.length).toBe(0);
    expect(refunded.ledger!.entries.some((e) => e.kind === 'bulk_buy_order_refund')).toBe(true);
  });

  it('3. Lowball Buy Order gets 0% AI fill while competitive Buy Order fills via daily AI tick OR P2P online player', () => {
    const s = buildRank4BulkState();
    const refP = getBulkPriceBounds(s, 'cocaine').refPrice;
    expect(estimateGlobalBulkFillChance(s, 'cocaine', s.cityId, Math.round(refP * 0.4), 1, 'buy')).toBe(0);
    expect(estimateGlobalBulkFillChance(s, 'cocaine', s.cityId, Math.round(refP * 1.25), 1, 'buy')).toBeGreaterThan(0.6);

    // Competitive Buy Order fills naturally via daily tick -> delivers cargo into origin Stash
    const competitive = postGlobalBulkListing(
      s,
      'weed',
      25,
      'market',
      false,
      'player',
      'أنت',
      'You',
      { side: 'buy', customUnitPrice: Math.round(getBulkPriceBounds(s, 'weed').refPrice * 1.3) }
    );
    let filledByAi: GameState | null = null;
    for (let sd = 1; sd <= 20; sd++) {
      const ticked = processDailyGlobalBulkTick({ ...competitive, prngState: sd * 3571 }, 'player', false);
      if (ticked.bulkMarket!.globalListings!.length === 0) {
        filledByAi = ticked;
        break;
      }
    }
    expect(filledByAi).not.toBeNull();
    expect(filledByAi!.stashHouses![s.cityId].items.weed.qty).toBeGreaterThan(0);

    // P2P Online flow: Player B sells directly into Player A's Buy Order!
    const buyerOrder = competitive.bulkMarket!.globalListings![0];
    const sellerState = buildRank4BulkState();
    const fillRes = fillGlobalBulkBuyOrder(sellerState, buyerOrder, 'player_b');
    expect(fillRes.filled).toBe(true);
    expect(fillRes.payout).toBe(buyerOrder.escrowCash);
    expect(fillRes.nextSellerState.dirtyCash).toBe(sellerState.dirtyCash + fillRes.payout);

    const buyerSettled = settleGlobalBulkBuyOrderForBuyer(
      competitive,
      buyerOrder,
      'player',
      fillRes.avgPurity,
      'Player B',
      'Player B'
    ).nextState;
    expect(buyerSettled.bulkMarket!.globalListings!.length).toBe(0);
    expect(buyerSettled.stashHouses![s.cityId].items.weed.qty).toBeGreaterThan(0);

    // P2P Buy a Sell Order still works cleanly
    const sellPosted = postGlobalBulkListing(
      s,
      'weed',
      25,
      'market',
      false,
      'player_a',
      'Player A',
      'Player A',
      { side: 'sell', customUnitPrice: 60 }
    );
    const buyRes = buyGlobalBulkListing(buildRank4BulkState(), sellPosted.bulkMarket!.globalListings![0], 'player_b');
    expect(buyRes.bought).toBe(true);
    expect(buyRes.totalPaid).toBe(1_500);
  });

  it('4. MarketTab renders unified Cartel Bulk Order Book (zero Local Wholesale / Undercut) & UpdatesModal shows v2.4.0', () => {
    const s = buildRank4BulkState();
    const withBuy = postGlobalBulkListing(
      s,
      'weed',
      25,
      'market',
      false,
      'player',
      'أنت',
      'You',
      { side: 'buy', customUnitPrice: 55 }
    );
    const htmlEn = renderToStaticMarkup(
      <MarketTab
        state={withBuy}
        lang="en"
        myActorId="player"
        onBuy={noop}
        onSell={noop}
        onPostGlobalBulk={noop}
        onCancelGlobalBulk={noop}
        onBuyGlobalBulk={noop}
        onFillGlobalBulkBuy={noop}
        navIntent={{ seq: 1, subView: 'bulk' }}
      />
    );
    // Note: SSR uses initial subView='street'; verify header tab label & zero Local Wholesale clutter
    expect(htmlEn).toContain('data-exchange-tab="true"');
    expect(htmlEn).toContain('Cartel Bulk');
    expect(htmlEn).not.toContain('Local — Wholesale');
    expect(htmlEn).not.toContain('Fast Undercut (-10%)');

    // Verify UpdatesModal displays v2.4.0 changelog in both EN and AR
    expect(GAME_UPDATES.some((u) => u.version === 'v2.4.0')).toBe(true);
    const updEn = renderToStaticMarkup(<UpdatesModal open={true} lang="en" onClose={noop} />);
    expect(updEn).toContain('v2.4.0');
    expect(updEn).toContain('Unified Cartel Bulk 2.0');
    const updAr = renderToStaticMarkup(<UpdatesModal open={true} lang="ar" onClose={noop} />);
    expect(updAr).toContain('بورصة الكارتيل الموحّدة');
  });
});
