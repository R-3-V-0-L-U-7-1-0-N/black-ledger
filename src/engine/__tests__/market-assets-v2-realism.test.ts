import { describe, expect, it } from 'vitest';
import { ASSET_BLUEPRINTS, PRODUCTION_METHODS } from '../../data/assets';
import { CITIES, CITY_MAP } from '../../data/cities';
import {
  COMMODITIES,
  COMMODITY_MAP,
  getCommodityCityPriceMult,
  getEffectiveItemMarketCap,
} from '../../data/commodities';
import {
  buildAsset,
  getAssetDailyHeatRate,
  getAssetDailyOpEx,
  getAssetUnitCostEstimate,
  processDailyAssetsTick,
} from '../assets';
import { refreshBulkTenders } from '../bulkMarket';
import { resolveTrialChoice } from '../combat';
import { AGRICULTURAL_COMMODITIES, processLivingEconomyTick } from '../economy';
import { applyTradeSaturation, generateCityPrices } from '../market';
import { computeTradeHeatGain, createInitialState, sellCommodity } from '../turnProcessor';
import { GameState } from '../types';

describe('Market & Assets 2.0 Realism Overhaul — Zero-Monopoly Geography, Item-Scaled Mechanics & Anti-Exploit Seal', () => {
  it('Fix #1: Ends Tokyo monopoly — every Luxury & Underworld hub owns authentic World #1 niches and discounts street trash in wealthy cities', () => {
    const winners = new Map<string, string[]>();
    for (const com of COMMODITIES) {
      let bestCity = CITIES[0];
      let bestMult = -1;
      for (const c of CITIES) {
        const m = getCommodityCityPriceMult(c, com.id);
        if (m > bestMult) {
          bestMult = m;
          bestCity = c;
        }
      }
      winners.set(bestCity.id, [...(winners.get(bestCity.id) || []), com.id]);
    }

    expect(winners.get('miami')).toContain('cocaine');
    expect(winners.get('miami')).toContain('oxycodone');
    expect(winners.get('london')).toContain('ketamine');
    expect(winners.get('london')).toContain('heroin');
    expect(winners.get('vegas')).toContain('ecstasy');
    expect(winners.get('vegas')).toContain('dmt');
    expect(winners.get('dubai')).toContain('captagon');
    expect(winners.get('dubai')).toContain('hashish');
    expect(winners.get('sydney')).toContain('meth');
    expect(winners.get('sydney')).toContain('speed');
    expect(winners.get('tokyo')).toContain('fentanyl');
    expect(winners.get('tokyo')).toContain('lsd');
    expect(winners.get('marseille')).toContain('weed');
    expect(winners.get('marseille')).toContain('spice');

    for (const [, list] of winners.entries()) {
      expect(list.length).toBeLessThanOrEqual(5);
    }

    expect(getCommodityCityPriceMult(CITY_MAP.tokyo, 'spice')).toBeLessThan(CITY_MAP.tokyo.basePriceMult);
    expect(getCommodityCityPriceMult(CITY_MAP.kabul, 'oxycodone')).toBeGreaterThan(
      getCommodityCityPriceMult(CITY_MAP.bronx, 'oxycodone')
    );
  });

  it('Fix #2: Item-specific Market Cap fixes Fentanyl vs Spice Heat & Saturation inversion', () => {
    const fentCap = getEffectiveItemMarketCap(CITY_MAP.tokyo, 'fentanyl', 'demand');
    const weedCap = getEffectiveItemMarketCap(CITY_MAP.tokyo, 'weed', 'demand');
    expect(weedCap).toBeGreaterThan(fentCap * 20);

    const fentHeat = computeTradeHeatGain({
      qty: fentCap,
      weightPerUnit: COMMODITY_MAP.fentanyl.weight,
      tradeValue: fentCap * 8400,
      itemHeatFactor: COMMODITY_MAP.fentanyl.heatFactor,
      cityMarketCapacity: CITY_MAP.tokyo.marketCapacity,
      effectiveItemCap: fentCap,
      cityPoliceMult: CITY_MAP.tokyo.policeMult,
      eventPoliceMult: 1,
      diffHeatGainMult: 1,
      stealthMult: 1,
      isSell: true,
    });
    const weedQuietHeat = computeTradeHeatGain({
      qty: Math.round(weedCap * 0.25),
      weightPerUnit: COMMODITY_MAP.weed.weight,
      tradeValue: Math.round(weedCap * 0.25) * 55,
      itemHeatFactor: COMMODITY_MAP.weed.heatFactor,
      cityMarketCapacity: CITY_MAP.tokyo.marketCapacity,
      effectiveItemCap: weedCap,
      cityPoliceMult: CITY_MAP.tokyo.policeMult,
      eventPoliceMult: 1,
      diffHeatGainMult: 1,
      stealthMult: 1,
      isSell: true,
    });
    expect(fentHeat).toBeGreaterThan(20);
    expect(fentHeat).toBeGreaterThan(weedQuietHeat * 4);

    const satFent = applyTradeSaturation({}, 'tokyo', 'fentanyl', fentCap).tokyo.fentanyl;
    const satWeed = applyTradeSaturation({}, 'tokyo', 'weed', weedCap).tokyo.weed;
    expect(satFent).toBeGreaterThan(0.4);
    expect(Math.abs(satFent - satWeed)).toBeLessThan(0.05);

    const base: GameState = {
      ...createInitialState('90d', 41001, 'medium'),
      cityId: 'tokyo',
      heat: 0,
      prices: generateCityPrices('tokyo', {}, null, 41001, 'medium', false, {}, []).prices,
      inventory: { fentanyl: { qty: 12, avgCost: 2000, purity: 1 } },
    };
    const dem = base.prices.fentanyl.demand;
    const afterSell = sellCommodity(base, 'fentanyl', dem);
    expect(afterSell.heat).toBeGreaterThan(15);
  });

  it('Fix #3 & #4: City-relative Shortage/Surplus bounds & City-anchored Bulk Market close same-city 200%+ arbitrage', () => {
    const medPrices = generateCityPrices(
      'medellin',
      {},
      null,
      41002,
      'medium',
      false,
      { medellin: { cocaine: 60 } },
      []
    ).prices;
    expect(medPrices.cocaine.status).toBe('shortage');
    expect(medPrices.cocaine.price).toBeLessThan(1650);

    let medState: GameState = {
      ...createInitialState('90d', 41003, 'medium'),
      cityId: 'medellin',
      dirtyCash: 2_000_000,
    };
    medState = refreshBulkTenders(medState, true);
    const medSell = medState.bulkMarket!.tenders.find(
      (t) => t.cityId === 'medellin' && t.kind === 'sell_contract'
    )!;
    expect(medSell).toBeDefined();
    const medLocalRef =
      COMMODITY_MAP[medSell.commodityId].basePrice *
      getCommodityCityPriceMult(CITY_MAP.medellin, medSell.commodityId);
    expect(medSell.unitPrice).toBeLessThanOrEqual(Math.round(medLocalRef * 1.4));

    let tkState: GameState = {
      ...createInitialState('90d', 41004, 'medium'),
      cityId: 'tokyo',
      dirtyCash: 2_000_000,
    };
    tkState = refreshBulkTenders(tkState, true);
    const tkBuy = tkState.bulkMarket!.tenders.find(
      (t) => t.cityId === 'tokyo' && t.kind === 'buy_container'
    )!;
    expect(tkBuy).toBeDefined();
    const tkLocalRef =
      COMMODITY_MAP[tkBuy.commodityId].basePrice *
      getCommodityCityPriceMult(CITY_MAP.tokyo, tkBuy.commodityId);
    expect(tkBuy.unitPrice).toBeGreaterThanOrEqual(Math.round(tkLocalRef * 0.8));
  });

  it('Fix #5: Auto-Drip scales Heat with commodity value & Wholesale Board applies real Saturation', () => {
    const base: GameState = {
      ...createInitialState('90d', 41005, 'medium'),
      cityId: 'tokyo',
      dirtyCash: 500_000,
      stashHouses: {
        tokyo: {
          cityId: 'tokyo',
          level: 2,
          capacity: 750,
          dailyUpkeep: 380,
          items: {
            fentanyl: { qty: 15, avgCost: 2000, purity: 1.2, dripEnabled: true },
          },
        },
      },
      wholesaleListings: [
        {
          id: 'wl-sat-test',
          cityId: 'cayman',
          commodityId: 'cocaine',
          sellerId: 'player',
          sellerNameAr: 'أنت',
          sellerNameEn: 'You',
          isHuman: true,
          qty: 30,
          unitPrice: 1800,
          origAvgCost: 1000,
          priceTier: 'undercut',
          purity: 1.1,
          createdDay: 1,
          expiresDay: 5,
        },
      ],
    };
    const tick = processLivingEconomyTick(base, 'player', false, false);
    expect(tick.heatDelta).toBeGreaterThan(2.0);
    if (tick.wholesaleRevenueTotal > 0) {
      expect(tick.saturation.cayman?.cocaine ?? 0).toBeGreaterThan(0);
    }
  });

  it('Fix #6: Assets Realism — Zero losing commodity switch traps, Tokyo Refinery non-ideal heat floor, 50% retool OpEx, chemical stability & precursor haulage', () => {
    for (const bp of ASSET_BLUEPRINTS) {
      for (const cid of bp.allowedCommodities) {
        const unit = getAssetUnitCostEstimate({
          id: 't',
          typeId: bp.id,
          cityId: bp.idealCities[0],
          commodityId: cid,
          tier: 1,
          method: 'standard',
          methodCooldownUntil: 1,
          inputContract: 'standard',
          cycleProgress: 0,
          retoolDaysLeft: 0,
          storedQty: 0,
          storedAvgCost: 0,
          storedPurity: 1,
          assetHeat: 5,
          garrison: 0,
          mothballed: false,
          sealedDaysLeft: 0,
          investedCapEx: bp.baseCapEx,
        });
        expect(unit).toBeLessThan(COMMODITY_MAP[cid].basePrice * 0.7);
      }
    }

    expect(PRODUCTION_METHODS.overdrive.costMult / PRODUCTION_METHODS.overdrive.outputMult).toBeGreaterThan(1.0);
    expect(AGRICULTURAL_COMMODITIES.has('heroin')).toBe(false);
    expect(AGRICULTURAL_COMMODITIES.has('morphine')).toBe(false);
    expect(AGRICULTURAL_COMMODITIES.has('weed')).toBe(true);

    let tkRef: GameState = {
      ...createInitialState('90d', 41006, 'medium'),
      cityId: 'tokyo',
      dirtyCash: 2_000_000,
      frontLevel: 4,
      precursors: 20,
    };
    tkRef = buildAsset(tkRef, 'cocaine_refinery', 'tokyo');
    const shieldedAsset = {
      ...tkRef.assets[0],
      method: 'shell_cover' as const,
      inputContract: 'shell_import' as const,
    };
    expect(getAssetDailyHeatRate(shieldedAsset, tkRef)).toBeGreaterThan(1.0);

    const normalOpEx = getAssetDailyOpEx(tkRef.assets[0]);
    const retoolOpEx = getAssetDailyOpEx({ ...tkRef.assets[0], retoolDaysLeft: 2 });
    expect(retoolOpEx).toBe(Math.round(normalOpEx * 0.5));

    const tokyoBatch = processDailyAssetsTick({
      ...tkRef,
      assets: [{ ...tkRef.assets[0], cycleProgress: 3 }],
    });
    let antState: GameState = {
      ...createInitialState('90d', 41007, 'medium'),
      cityId: 'antwerp',
      dirtyCash: 2_000_000,
      frontLevel: 4,
      precursors: 20,
    };
    antState = buildAsset(antState, 'cocaine_refinery', 'antwerp');
    const antwerpBatch = processDailyAssetsTick({
      ...antState,
      assets: [{ ...antState.assets[0], cycleProgress: 3 }],
    });
    expect(tokyoBatch.inputCostSpent).toBeGreaterThan(antwerpBatch.inputCostSpent);
  });

  it('Fix #7: Multi-day prison/custody skips clamp expired human wholesale listings to release day & purge expired AI lots (zero WHOLESALE_GHOST_LISTING)', () => {
    const base = createInitialState('90d', 41008, 'medium');
    const inTrial: GameState = {
      ...base,
      day: 20,
      dirtyCash: 100_000,
      activeTrial: {
        agency: 'fbi',
        caseStrength: 50,
        bailCost: 10_000,
        pleaFine: 20_000,
        defenseLegalFee: 10_000,
        acquittalChance: 50,
        defenseWinChance: 50,
        seizedCargoValue: 0,
        seizedDirtyCash: 0,
        reasonAr: 'تجربة',
        reasonEn: 'Test trial',
      },
      wholesaleListings: [
        {
          id: 'wl-human-old',
          cityId: 'bronx',
          commodityId: 'weed',
          sellerId: 'player',
          sellerNameAr: 'أنت',
          sellerNameEn: 'You',
          isHuman: true,
          qty: 5,
          unitPrice: 40,
          origAvgCost: 30,
          priceTier: 'market',
          purity: 1,
          createdDay: 16,
          expiresDay: 21,
        },
        {
          id: 'wl-ai-old',
          cityId: 'bronx',
          commodityId: 'weed',
          sellerId: 'marco',
          sellerNameAr: 'ماركو',
          sellerNameEn: 'Marco',
          isHuman: false,
          qty: 10,
          unitPrice: 45,
          priceTier: 'market',
          purity: 1,
          createdDay: 16,
          expiresDay: 21,
        },
      ],
    };

    // 5-day Plea Deal advances Day 20 -> Day 25
    const afterPlea = resolveTrialChoice(inTrial, 'plea', undefined, 'player').nextState;
    expect(afterPlea.day).toBe(25);
    expect(afterPlea.wholesaleListings!.some((l) => l.id === 'wl-ai-old')).toBe(false);
    const humanLot = afterPlea.wholesaleListings!.find((l) => l.id === 'wl-human-old');
    expect(humanLot).toBeDefined();
    expect(humanLot!.expiresDay).toBe(25); // Never < day - 2; settles cleanly on next turn!

    // Flip (2-day skip) also preserves relocated wholesale cleanup & removes target rival's listings
    const afterFlip = resolveTrialChoice(inTrial, 'flip', 'marco', 'player').nextState;
    expect(afterFlip.day).toBe(22);
    expect(afterFlip.wholesaleListings!.some((l) => l.sellerId === 'marco')).toBe(false);
    const flipHumanLot = afterFlip.wholesaleListings!.find((l) => l.id === 'wl-human-old');
    expect(flipHumanLot!.expiresDay).toBe(22);
  });
});
