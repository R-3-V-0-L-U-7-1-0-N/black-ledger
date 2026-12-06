import { describe, expect, it } from 'vitest';
import { sabotageRivalSupply } from '../economy';
import { generateCityPrices } from '../market';
import {
  MONOPOLY_CONFIG,
  applyMarketShareGain,
  buildWorldMarketContext,
  computeGlobalPhysicalSupply,
  getActorMarketShare,
  getEffectiveCartelPolicy,
  getMarketController,
  getMonopolyPolicySellMultiplier,
  getSourceBottleneckCommodities,
  isCategoryLockedInCity,
  processDailyMonopolyTick,
  setCityCartelPolicy,
} from '../monopoly';
import { advanceDays, createInitialState, sellCommodity } from '../turnProcessor';
import { GameState } from '../types';
import { hydrateSavedState } from '../../utils/saveManager';

describe('Phase 3 — Asset-Backed Physical Supply, Monopoly, Category Lock & Source Bottleneck', () => {
  it('1. Asset-Backed Dual-Layer Supply: Disrupting rival facilities genuinely tightens physical supply & lifts prices while preserving 25% Artisanal Baseline floor', () => {
    const base = createInitialState('90d', 73001, 'medium');
    const normalSupply = computeGlobalPhysicalSupply(base);
    expect(normalSupply.cocaine.activeSites).toBeGreaterThanOrEqual(1);
    expect(normalSupply.cocaine.supplyIndex).toBeGreaterThanOrEqual(0.9);

    const disruptedDons = Object.fromEntries(
      Object.entries(base.syndicateWorld!.dons).map(([id, d]) => [
        id,
        { ...d, disruptedDaysLeft: 5 },
      ])
    );
    const disruptedState: GameState = {
      ...base,
      syndicateWorld: { ...base.syndicateWorld!, dons: disruptedDons },
    };
    const tightSupply = computeGlobalPhysicalSupply(disruptedState);
    expect(tightSupply.cocaine.supplyIndex).toBe(MONOPOLY_CONFIG.artisanalBaselineFloor);
    expect(tightSupply.cocaine.stockMult).toBeLessThan(normalSupply.cocaine.stockMult);
    expect(tightSupply.cocaine.priceMult).toBeGreaterThan(normalSupply.cocaine.priceMult);

    // Pick first deterministic non-crackdown seed so both quotes carry live stock (>0)
    let matchedSeed = -1;
    let pNormal = generateCityPrices(
      'miami',
      {},
      null,
      73002,
      'medium',
      false,
      {},
      [],
      base.gang,
      1,
      buildWorldMarketContext(base, 'miami')
    ).prices.cocaine;
    for (let sd = 73002; sd < 73050; sd++) {
      const candidate = generateCityPrices(
        'miami',
        {},
        null,
        sd,
        'medium',
        false,
        {},
        [],
        base.gang,
        1,
        buildWorldMarketContext(base, 'miami')
      ).prices.cocaine;
      if (candidate.status !== 'crackdown' && candidate.stock > 4) {
        matchedSeed = sd;
        pNormal = candidate;
        break;
      }
    }
    expect(matchedSeed).toBeGreaterThan(0);
    const pTight = generateCityPrices(
      'miami',
      {},
      null,
      matchedSeed,
      'medium',
      false,
      {},
      [],
      base.gang,
      1,
      buildWorldMarketContext(disruptedState, 'miami')
    ).prices.cocaine;
    expect(pTight.stock).toBeLessThan(pNormal.stock);
    expect(pTight.price).toBeGreaterThan(pNormal.price);
  });

  it('2. Per-City Cartel Policy & Undercut Price War capture Market Share 1.75x faster than Balanced', () => {
    const base: GameState = {
      ...createInitialState('90d', 73003, 'medium'),
      cityId: 'miami',
      inventory: {
        cocaine: { qty: 30, avgCost: 900, purity: 1.0 },
      },
    };
    const miamiPrices = generateCityPrices('miami', {}, null, 73003, 'medium').prices;
    const ready: GameState = { ...base, prices: miamiPrices };

    const balState = setCityCartelPolicy(ready, 'miami', 'balanced');
    const underState = setCityCartelPolicy(ready, 'miami', 'undercut');
    expect(getEffectiveCartelPolicy(underState, 'miami')).toBe('undercut');
    expect(getEffectiveCartelPolicy(underState, 'tokyo')).toBe('balanced');

    const afterBal = sellCommodity(balState, 'cocaine', 10, 'player');
    const afterUnder = sellCommodity(underState, 'cocaine', 10, 'player');

    const shBal = getActorMarketShare(afterBal, 'miami', 'cocaine', 'player');
    const shUnder = getActorMarketShare(afterUnder, 'miami', 'cocaine', 'player');
    expect(shBal).toBeGreaterThan(0);
    expect(shUnder).toBeGreaterThan(shBal * 1.5);
  });

  it('3. Local Monopoly (75%+) enables Squeeze at 0% Thirst, & Category Lock (2+ same-category monopolies) blocks Substitution escape & boosts Squeeze to +30%', () => {
    let s = createInitialState('90d', 73004, 'medium');
    s = setCityCartelPolicy(s, 'miami', 'squeeze');

    let mc = applyMarketShareGain(s.marketControl, 'miami', 'cocaine', 'player', 80);
    const singleMon: GameState = { ...s, marketControl: mc };
    expect(getMarketController(singleMon, 'miami', 'cocaine').isMonopoly).toBe(true);
    expect(isCategoryLockedInCity(singleMon, 'miami', 'stimulants', 'player')).toBe(false);

    const evalSingle = getMonopolyPolicySellMultiplier(singleMon, 'miami', 'cocaine', 0, 'player');
    expect(evalSingle.isMonopoly).toBe(true);
    expect(evalSingle.mult).toBe(MONOPOLY_CONFIG.monopolySqueezeMult);

    mc = applyMarketShareGain(mc, 'miami', 'crack', 'player', 80);
    const catLocked: GameState = { ...s, marketControl: mc };
    expect(isCategoryLockedInCity(catLocked, 'miami', 'stimulants', 'player')).toBe(true);

    const evalLocked = getMonopolyPolicySellMultiplier(catLocked, 'miami', 'cocaine', 0, 'player');
    expect(evalLocked.categoryLocked).toBe(true);
    expect(evalLocked.mult).toBe(1.3);

    const highThirst = { miami: { cocaine: 90 } };
    const pUnlocked = generateCityPrices(
      'miami',
      {},
      null,
      73005,
      'medium',
      false,
      highThirst,
      [],
      s.gang,
      1,
      buildWorldMarketContext(singleMon, 'miami')
    ).prices.cocaine;
    const pLocked = generateCityPrices(
      'miami',
      {},
      null,
      73005,
      'medium',
      false,
      highThirst,
      [],
      s.gang,
      1,
      buildWorldMarketContext(catLocked, 'miami')
    ).prices.cocaine;
    expect(pLocked.maxDemand).toBeGreaterThan(pUnlocked.maxDemand);
  });

  it('4. Source Bottleneck: Monopolizing a commodity in a Source City lifts its global Luxury/Hub price +10%', () => {
    const base = createInitialState('90d', 73006, 'medium');
    const mc = applyMarketShareGain(base.marketControl, 'medellin', 'cocaine', 'player', 82);
    const bottled: GameState = { ...base, marketControl: mc };

    const btlMap = getSourceBottleneckCommodities(bottled);
    expect(btlMap.cocaine).toBe('player');

    const pBase = generateCityPrices(
      'miami',
      {},
      null,
      73007,
      'medium',
      false,
      {},
      [],
      base.gang,
      1,
      buildWorldMarketContext(base, 'miami')
    ).prices.cocaine;
    const pBottled = generateCityPrices(
      'miami',
      {},
      null,
      73007,
      'medium',
      false,
      {},
      [],
      base.gang,
      1,
      buildWorldMarketContext(bottled, 'miami')
    ).prices.cocaine;
    expect(pBottled.price).toBeGreaterThan(pBase.price);
  });

  it('5. Anti-Snowball & Sabotage: Idle share decays, Squeezing a Don home turf triggers Rival Counter-Dumping & Kingpin Scrutiny, and Sabotage steals Market Share', () => {
    const s: GameState = {
      ...createInitialState('90d', 73008, 'medium'),
      dirtyCash: 200_000,
    };
    const marcoBefore = getActorMarketShare(s, 'local_docks', 'captagon', 'marco');
    expect(marcoBefore).toBeGreaterThanOrEqual(35);

    const afterSab = sabotageRivalSupply(s, 'marco', 'player');
    expect(getActorMarketShare(afterSab, 'local_docks', 'captagon', 'marco')).toBeLessThan(marcoBefore);
    expect(getActorMarketShare(afterSab, 'local_docks', 'captagon', 'player')).toBeGreaterThan(0);

    // Start at 88% so idle decay (-3%) + Rival Counter-Dumping (-5%) reduces share to 80%
    // while remaining >= 75% Monopoly to verify Street Skim + DEA Kingpin Scrutiny in the same tick
    const mc = applyMarketShareGain(s.marketControl, 'local_docks', 'captagon', 'player', 88);
    const squeezed: GameState = {
      ...setCityCartelPolicy(s, 'local_docks', 'squeeze'),
      marketControl: mc,
    };
    const tick = processDailyMonopolyTick(squeezed, 'player');
    expect(tick.streetSkimDirtyCash).toBeGreaterThan(0);
    expect(tick.scrutinyHeatDelta).toBeGreaterThan(0);
    expect(tick.scrutinyWpDelta).toBeGreaterThan(0);
    expect(tick.nextMarketControl.local_docks.captagon.shares.player).toBeLessThan(85);
    expect(tick.nextMarketControl.local_docks.captagon.shares.player).toBeGreaterThanOrEqual(75);
  });

  it('6. Multi-day Simulation & Legacy Save Hydration preserve MarketControl invariants & backward compatibility', () => {
    const s = createInitialState('90d', 73009, 'medium');
    const advanced = advanceDays(s, 5);
    expect(advanced.marketControl).toBeDefined();

    const legacy = { ...advanced };
    delete legacy.marketControl;
    delete legacy.cityCartelPolicies;
    const hydrated = hydrateSavedState(legacy);
    expect(hydrated.marketControl).toBeDefined();
    expect(hydrated.cityCartelPolicies).toEqual({});
  });
});
