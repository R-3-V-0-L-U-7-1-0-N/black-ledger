import { describe, expect, it } from 'vitest';
import { CITY_MAP } from '../../data/cities';
import { getCommodityCityVolumeScale } from '../../data/commodities';
import { normalizeGangState } from '../../data/upgrades';
import {
  generateCityPrices,
  getSupplyDemandPressure,
  getSyndicateMarketAccessMult,
} from '../market';
import { createInitialState } from '../turnProcessor';

describe('Market Equilibrium v2 — Supply/Demand Coupling, Mass vs. Luxury Realism & Megacity Scaling', () => {
  it('Supply-Demand log-elasticity pressure scales prices smoothly & symmetrically around 1.0', () => {
    const balanced = getSupplyDemandPressure(100, 100);
    expect(balanced.priceMult).toBe(1);
    expect(balanced.state).toBe('balanced');

    const deficit = getSupplyDemandPressure(60, 180);
    expect(deficit.state).toBe('deficit');
    expect(deficit.priceMult).toBeGreaterThan(1.15);

    const oversupply = getSupplyDemandPressure(200, 70);
    expect(oversupply.state).toBe('oversupply');
    expect(oversupply.priceMult).toBeLessThan(0.9);

    const dry = getSupplyDemandPressure(0, 80);
    expect(dry.state).toBe('deficit');
    expect(dry.priceMult).toBe(1.18);
  });

  it('Enforces strict Surplus (In > Dem) & Shortage (Dem > In) coherence and prevents contradictory red drops in calm deficits', () => {
    let prev = generateCityPrices('tokyo', {}, null, 8801, 'medium', false, {}, []).prices;
    let rng = 8802;
    let surplusCount = 0;
    let shortageCount = 0;

    for (let day = 0; day < 40; day++) {
      const res = generateCityPrices('tokyo', {}, prev, rng, 'medium', false, {}, []);
      rng = res.nextPrng;
      for (const entry of Object.values(res.prices)) {
        if (entry.status === 'surplus') {
          surplusCount += 1;
          expect(entry.maxStock).toBeGreaterThan(entry.maxDemand);
        }
        if (entry.status === 'shortage') {
          shortageCount += 1;
          expect(entry.maxDemand).toBeGreaterThan(entry.maxStock);
          expect(entry.trend).not.toBe('down');
        }
        // Calm deficit market (sat === 0, Dem >= 1.25x Stock) must NEVER flash a contradictory downward arrow
        if (entry.stock > 0 && entry.demand / entry.stock >= 1.25 && entry.status !== 'surplus') {
          expect(entry.trend).not.toBe('down');
        }
      }
      prev = res.prices;
    }

    expect(surplusCount + shortageCount).toBeGreaterThan(0);
  });

  it('Megacities scale above starter Bronx & Syndicate Rank expands Network Access across all active (non-crackdown) listings', () => {
    expect(CITY_MAP.tokyo.marketCapacity).toBeGreaterThan(CITY_MAP.bronx.marketCapacity * 4);
    expect(CITY_MAP.rotterdam.marketCapacity).toBeGreaterThan(CITY_MAP.tokyo.marketCapacity);

    expect(getSyndicateMarketAccessMult(1)).toBe(1.0);
    expect(getSyndicateMarketAccessMult(10)).toBe(1.72);

    // Seed 5503 verified non-crackdown for Tokyo cocaine, weed, spice, fentanyl
    const r1 = generateCityPrices('tokyo', {}, null, 5503, 'medium', false, {}, [], undefined, 1);
    const r10 = generateCityPrices('tokyo', {}, null, 5503, 'medium', false, {}, [], undefined, 10);

    expect(r1.prices.cocaine.status).not.toBe('crackdown');
    expect(r10.prices.cocaine.maxDemand).toBeGreaterThan(r1.prices.cocaine.maxDemand);
    expect(r10.prices.cocaine.maxStock).toBeGreaterThan(r1.prices.cocaine.maxStock);

    // Every non-crackdown commodity strictly scales Stock & Demand from R1 -> R10
    for (const [cid, e1] of Object.entries(r1.prices)) {
      const e10 = r10.prices[cid];
      expect(e10.maxDemand).toBeGreaterThan(e1.maxDemand);
      if (e1.status !== 'crackdown') {
        expect(e10.maxStock).toBeGreaterThan(e1.maxStock);
      }
    }
  });

  it('Realistic Mass-Street vs. Luxury/Boutique Volume Ratios & Socioeconomic City Demographics', () => {
    // Cheap mass-street goods strictly out-volume luxury/rare goods by an order of magnitude
    const tkSpice = getCommodityCityVolumeScale('spice', 'tokyo', 'luxury', 'demand');
    const tkWeed = getCommodityCityVolumeScale('weed', 'tokyo', 'luxury', 'demand');
    const tkCocaine = getCommodityCityVolumeScale('cocaine', 'tokyo', 'luxury', 'demand');
    const tkDmt = getCommodityCityVolumeScale('dmt', 'tokyo', 'luxury', 'demand');
    const tkFent = getCommodityCityVolumeScale('fentanyl', 'tokyo', 'luxury', 'demand');
    const tkCrack = getCommodityCityVolumeScale('crack', 'tokyo', 'luxury', 'demand');

    expect(tkSpice).toBeGreaterThan(tkWeed);
    expect(tkWeed).toBeGreaterThan(tkCocaine * 10);
    expect(tkWeed).toBeGreaterThan(tkFent * 40);
    expect(tkCrack).toBeGreaterThan(tkDmt * 2);

    // Socioeconomic demographics: Bronx favors mass-street turnover; Luxury Tokyo & Manhattan favor elite goods
    const bxWeed = getCommodityCityVolumeScale('weed', 'bronx', 'local', 'demand');
    const bxCoc = getCommodityCityVolumeScale('cocaine', 'bronx', 'local', 'demand');
    const manCoc = getCommodityCityVolumeScale('cocaine', 'manhattan', 'local', 'demand');
    expect(bxWeed).toBeGreaterThan(tkWeed); // Per-capacity share of weed is higher in Bronx than luxury Tokyo
    expect(manCoc).toBeGreaterThan(bxCoc);  // Wall Street Manhattan has far stronger elite Cocaine appetite than Bronx
    expect(tkCocaine).toBeGreaterThan(bxCoc);

    // Live generated Tokyo market reflects mass >> elite >> ultra-rare cleanly
    const tokyo = generateCityPrices('tokyo', {}, null, 5503, 'medium', false, {}, [], undefined, 1).prices;
    expect(tokyo.spice.maxDemand).toBeGreaterThan(tokyo.weed.maxDemand);
    expect(tokyo.weed.maxDemand).toBeGreaterThan(tokyo.cocaine.maxDemand * 8);
    expect(tokyo.cocaine.maxDemand).toBeGreaterThan(tokyo.fentanyl.maxDemand * 2);
  });

  it('Anti-Exploit: Hiring Distribution Runners boosts personal sell demand WITHOUT inflating macro buy prices', () => {
    const base = createInitialState('90d', 5502, 'medium');
    const crewGang = normalizeGangState({
      ...base.gang,
      runnerUnits: { mules: 3, couriers: 2, lieutenants: 2, capos: 1 },
    });

    const solo = generateCityPrices('london', {}, null, 5503, 'medium', false, {}, [], base.gang, 5);
    const withRunners = generateCityPrices('london', {}, null, 5503, 'medium', false, {}, [], crewGang, 5);

    expect(withRunners.prices.cocaine.maxDemand).toBeGreaterThan(solo.prices.cocaine.maxDemand);
    expect(withRunners.prices.cocaine.price).toBe(solo.prices.cocaine.price);
  });
});
