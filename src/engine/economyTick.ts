import { CITIES, CITY_MAP } from '../data/cities';
import {
  COMMODITIES,
  COMMODITY_MAP,
  getCommodityCityPriceMult,
  getCommodityCityVolumeScale,
  getEffectiveItemMarketCap,
} from '../data/commodities';
import { getDistributionStealthReduction } from '../data/upgrades';
import {
  AGRICULTURAL_COMMODITIES,
  CARTEL_POLICY_CONFIG,
  DIFFICULTY_MARKET_MAKER_MULT,
  ECONOMY_CONSTANTS,
  STASH_ORDER_CONSTANTS,
  adjustCityThirst,
  capWholesaleListings,
  getSafeItemWeight,
  getStashUsedWeight,
  mergeWeightedLot,
  preserveStashItemRules,
} from './economyCore';
import {
  applyTradeSaturation,
  getEffectiveBrokerTax,
  getThirstPriceMultiplier,
} from './market';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  roundTo,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import {
  MONOPOLY_CONFIG,
  applyMarketShareGain,
  getEffectiveCartelPolicy,
  getMonopolyPolicySellMultiplier,
  isCategoryLockedInCity,
} from './monopoly';
import { nextRand } from './prng';
import { computeTradeProfitRp, getReputationEffects } from './reputation';
import {
  CityStashHouse,
  CouncilRival,
  DifficultyLevel,
  GameState,
  PagerMessage,
  WholesaleListing,
} from './types';
import { getCityMarketEventModifiers } from './worldEvents';

type EcoLog = { type: PagerMessage['type']; ar: string; en: string };

export function createInitialMarketMakerListings(
  rivals: CouncilRival[],
  difficulty: DifficultyLevel,
  prngState: number
): { listings: WholesaleListing[]; nextPrng: number } {
  const ec = ECONOMY_CONSTANTS;
  let rng = prngState;
  const mult = DIFFICULTY_MARKET_MAKER_MULT[difficulty] ?? 1.0;
  const listings: WholesaleListing[] = [];

  for (const r of rivals) {
    const cityId = CITY_MAP[r.cityId] ? r.cityId : 'bronx';
    const city = CITY_MAP[cityId];
    const specs = r.specialtyCommodities?.length ? r.specialtyCommodities : ['weed'];
    const cid = specs[0];
    const item = COMMODITY_MAP[cid];
    if (!city || !item) continue;

    const r1 = nextRand(rng);
    rng = r1.nextState;

    const qty = Math.max(ec.initMmMinQty, Math.round((ec.initMmBaseQty + r1.value * ec.initMmQtySpan) * mult));
    const purityBonus =
      r.archetype === 'chemist' ? ec.initMmChemistPurityBonus : ec.initMmStdPurityBonus;
    const purity = Number((1.0 + purityBonus * Math.min(ec.initMmPurityMultCap, mult)).toFixed(2));
    const cityMult = getCommodityCityPriceMult(city, cid);
    const unitPrice = Math.max(
      ec.initMmMinUnitPrice,
      Math.round(item.basePrice * cityMult * purity * ec.initMmPriceMult)
    );

    listings.push({
      id: `wl-init-${r.id}`,
      cityId,
      commodityId: cid,
      sellerId: r.id,
      sellerNameAr: r.nameAr,
      sellerNameEn: r.nameEn,
      isHuman: false,
      qty,
      unitPrice,
      priceTier: 'market',
      purity,
      createdDay: 1,
      expiresDay: ec.initMmExpiresDay,
    });
  }

  return { listings, nextPrng: rng };
}

/** Pure deterministic 32-bit FNV-1a hash for stateless remote-city daily market quotes (zero PRNG stream drift). */
function hashRemoteQuoteKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Single Source of Truth for the live Market Price used to trigger Stash 2.0 Smart Orders:
 * - For the player's current city: reads `state.prices[commodityId].price` directly (exact 1:1 parity with Street Market).
 *   Includes a sanity floor (`>= 0.45x` local reference) so synthetic tests that swap `cityId` without regenerating
 *   `state.prices` still compute that city's authentic price cleanly.
 * - For remote cities: computes a daily-fluctuating deterministic market quote from `(seed, day, cityId, commodityId)`
 *   using the exact same volatility, pressure, status, thirst, saturation & map event mechanics as Street Market.
 */
export function getStashMarketPrice(
  state: GameState,
  cityId: string,
  commodityId: string,
  overrides?: { thirst?: number; saturation?: number }
): number {
  const city = CITY_MAP[cityId];
  const item = COMMODITY_MAP[commodityId];
  const tk = ECONOMY_CONSTANTS.tick;
  if (!city || !item) return tk.dripMinUnitPrice;

  const cityMult = getCommodityCityPriceMult(city, commodityId);
  const evMod = getCityMarketEventModifiers(state.mapEvents, cityId, commodityId);
  const tVal = safeNonNeg(overrides?.thirst ?? state.thirst?.[cityId]?.[commodityId]);
  const satVal = overrides?.saturation ?? state.saturation?.[cityId]?.[commodityId] ?? 0;
  const satFactor = Math.max(tk.dripSatFloor, 1 - satVal);
  const localRef = item.basePrice * cityMult * evMod.priceMult * satFactor;

  if (cityId === state.cityId) {
    const liveEntry = state.prices?.[commodityId];
    if (liveEntry && Number.isFinite(liveEntry.price) && liveEntry.price >= localRef * 0.45) {
      return Math.max(tk.dripMinUnitPrice, Math.round(liveEntry.price));
    }
  }

  // Deterministic daily remote market quote (fluctuates every day with volatility, S/D pressure & market status)
  const dayNum = safeNonNegInt(state.day, 1);
  const baseSeed = safeNonNegInt(state.seed, 1);
  const quoteSeed =
    (baseSeed ^ Math.imul(dayNum, 2654435761) ^ hashRemoteQuoteKey(`${cityId}:${commodityId}`)) | 0;
  const r1 = nextRand(quoteSeed);
  const r2 = nextRand(r1.nextState);
  const r3 = nextRand(r2.nextState);

  const volMult = city.traits?.volatilityMult ?? 1.0;
  const swing = (r1.value * 2 - 1) * item.volatility * volMult * 0.72;
  const pressureMult = 0.88 + r3.value * 0.34; // realistic [0.88, 1.22] equilibrium band

  let statusMult = 1.0;
  const isSourceSpecialty = cityMult <= 0.72;
  const canHaveSurplus = cityMult <= 1.25 && tVal < 35;
  const isHighRisk = item.heatFactor >= 1.3 || item.basePrice >= 900;
  const crackdownProb = isSourceSpecialty ? 0.06 : isHighRisk ? 0.2 : 0.11;
  const surplusProb = canHaveSurplus ? (isSourceSpecialty ? 0.2 : 0.14) : 0;

  if (tVal >= 55) {
    statusMult = 1.05;
  } else if (r2.value < crackdownProb) {
    statusMult = 1.12;
  } else if (r2.value < crackdownProb + 0.15) {
    statusMult = 1.14;
  } else if (r2.value < crackdownProb + 0.15 + surplusProb) {
    statusMult = 0.86;
  }

  const rawRemote =
    localRef * getThirstPriceMultiplier(tVal) * pressureMult * statusMult * (1 + swing);
  return Math.max(tk.dripMinUnitPrice, Math.round(rawRemote));
}

/**
 * Single Source of Truth for effective net unit payout from a Stash House
 * (starts from live Market Price `getStashMarketPrice`, then applies purity, policy multiplier & broker tax).
 * Matches manual street sell and manual Peak Dump pricing formulas identically.
 */
export function estimateStashUnitPrice(
  state: GameState,
  cityId: string,
  commodityId: string,
  purity: number = 1,
  actorId: string = 'player',
  overrides?: { thirst?: number; saturation?: number; marketPrice?: number }
): number {
  const city = CITY_MAP[cityId];
  const item = COMMODITY_MAP[commodityId];
  const tk = ECONOMY_CONSTANTS.tick;
  if (!city || !item) return tk.dripMinUnitPrice;
  const tVal = safeNonNeg(overrides?.thirst ?? state.thirst?.[cityId]?.[commodityId]);
  const marketPrice =
    overrides?.marketPrice !== undefined
      ? Math.max(tk.dripMinUnitPrice, Math.round(overrides.marketPrice))
      : getStashMarketPrice(state, cityId, commodityId, overrides);
  const dripMonEval = getMonopolyPolicySellMultiplier(state, cityId, commodityId, tVal, actorId);
  const dripBrokerTax = getEffectiveBrokerTax(state);
  const safePurity = safeNonNeg(purity, 1) || 1;
  return Math.max(
    tk.dripMinUnitPrice,
    Math.round(marketPrice * safePurity * dripMonEval.mult * (1 - dripBrokerTax))
  );
}

/** Phase A: Stash House upkeep, agricultural purity decay, Auto Peak Dump, Spoilage Guard & Controlled Drip sales. */
function processStashHousesTick(params: {
  state: GameState;
  actorId: string;
  pausePlayerSales: boolean;
  thirstIn: Record<string, Record<string, number>>;
  saturationIn: GameState['saturation'];
  marketControlIn: GameState['marketControl'];
}): {
  nextHouses: Record<string, CityStashHouse>;
  thirst: Record<string, Record<string, number>>;
  saturation: GameState['saturation'];
  marketControl: GameState['marketControl'];
  dirtyCashDelta: number;
  heatDelta: number;
  tradeRpEarned: number;
  stashUpkeepTotal: number;
  dripRevenueTotal: number;
  peakDumpRevenueTotal: number;
  dripProfitTotal: number;
  logs: EcoLog[];
} {
  const tk = ECONOMY_CONSTANTS.tick;
  const { state, actorId, pausePlayerSales } = params;
  const ecoDiff = getDifficultyConfig(state.difficulty);
  const nextHouses: Record<string, CityStashHouse> = {};
  const logs: EcoLog[] = [];
  let nextThirst = params.thirstIn;
  let nextSaturation = params.saturationIn;
  let nextMarketControl = params.marketControlIn;
  let dirtyCashDelta = 0;
  let heatDelta = 0;
  let tradeRpEarned = 0;
  let stashUpkeepTotal = 0;
  let dripRevenueTotal = 0;
  let peakDumpRevenueTotal = 0;
  let dripProfitTotal = 0;

  for (const [cid, rawHouse] of Object.entries(state.stashHouses || {})) {
    const city = CITY_MAP[cid];
    if (!city) continue;
    const house: CityStashHouse = { ...rawHouse, items: { ...rawHouse.items } };
    const scaledStashUpkeep = Math.round(safeNonNeg(house.dailyUpkeep) * ecoDiff.upkeepMult);
    dirtyCashDelta -= scaledStashUpkeep;
    stashUpkeepTotal += scaledStashUpkeep;

    // Stash 2.0 Heat Circuit Breaker: pause automated sales when current Heat >= house threshold
    const houseHeatPaused = Boolean(
      house.maxHeatPause &&
        house.maxHeatPause > 0 &&
        safeNonNeg(state.heat) + heatDelta >= house.maxHeatPause
    );

    for (const [itemId, rawStashed] of Object.entries(house.items)) {
      const item = COMMODITY_MAP[itemId];
      const stQty = safeNonNegInt(rawStashed?.qty);
      if (!item || stQty <= 0) {
        delete house.items[itemId];
        continue;
      }

      const stashed = { ...rawStashed, qty: stQty, purity: safeNonNeg(rawStashed.purity, 1) || 1 };

      if (AGRICULTURAL_COMMODITIES.has(itemId) && stashed.purity > tk.stashAgriMinPurity) {
        stashed.purity = Math.max(
          tk.stashAgriMinPurity,
          Number((stashed.purity - tk.stashAgriDecayPerDay).toFixed(3))
        );
      }

      const autoDumpTarget = safeNonNegInt(stashed.autoPeakDumpPrice);
      const spoilageTriggered = Boolean(
        stashed.spoilageGuard &&
          AGRICULTURAL_COMMODITIES.has(itemId) &&
          stashed.purity <= STASH_ORDER_CONSTANTS.spoilageGuardPurityThreshold
      );
      const hasAutomatedRule = stashed.dripEnabled || autoDumpTarget > 0 || spoilageTriggered;

      if (hasAutomatedRule && !pausePlayerSales && !houseHeatPaused) {
        const ec = ECONOMY_CONSTANTS;
        const sc = STASH_ORDER_CONSTANTS;
        const cityPolicy = getEffectiveCartelPolicy(state, cid);
        const cityPolicyCfg = CARTEL_POLICY_CONFIG[cityPolicy];
        const dripVolScale = getCommodityCityVolumeScale(itemId, city.id, city.type, 'demand');
        const tVal = safeNonNeg(nextThirst[cid]?.[itemId]);
        const satVal = nextSaturation[cid]?.[itemId] ?? 0;
        const marketPrice = getStashMarketPrice(state, cid, itemId, {
          thirst: tVal,
          saturation: satVal,
        });
        const estUnit = estimateStashUnitPrice(state, cid, itemId, stashed.purity, actorId, {
          thirst: tVal,
          saturation: satVal,
          marketPrice,
        });

        // Priority 1: Automated Peak Dump (triggers before normal Drip when live Market Price >= target)
        if (autoDumpTarget > 0 && marketPrice >= autoDumpTarget) {
          const maxDumpDemand = Math.max(
            tk.dripMinDemand * 2,
            Math.round(city.marketCapacity * dripVolScale)
          );
          const dumpQty = Math.min(stashed.qty, Math.max(1, maxDumpDemand));
          const rev = dumpQty * estUnit;
          dirtyCashDelta += rev;
          peakDumpRevenueTotal += rev;
          const dumpProfit = (estUnit - safeNonNeg(stashed.avgCost)) * dumpQty;
          dripProfitTotal += dumpProfit;
          if (dumpProfit > 0) {
            tradeRpEarned += computeTradeProfitRp(dumpProfit, stashed.purity);
          }
          if (tVal >= ec.peakDumpDroughtRpThirst) {
            tradeRpEarned += ec.peakDumpDroughtRpReward;
          }
          stashed.qty -= dumpQty;
          nextSaturation = applyTradeSaturation(
            nextSaturation,
            cid,
            itemId,
            dumpQty * ec.peakDumpSatMult
          );
          nextThirst = adjustCityThirst(nextThirst, cid, itemId, ec.peakDumpThirstDrop);

          const dumpShareGain =
            Math.min(ec.peakDumpShareCap, (dumpQty / Math.max(8, maxDumpDemand)) * ec.peakDumpShareScale) *
            (cityPolicy === 'undercut' ? MONOPOLY_CONFIG.undercutShareMult : 1.0);
          nextMarketControl = applyMarketShareGain(
            nextMarketControl,
            cid,
            itemId,
            actorId,
            dumpShareGain
          );

          const stealthMult = 1 - getDistributionStealthReduction(state.gang);
          const dumpNoise =
            (dumpQty * item.weight * ec.peakDumpVolumeHeatRate +
              Math.pow(rev / ec.peakDumpValueHeatDivisor, ec.peakDumpValueHeatExp) *
                ec.peakDumpValueHeatScale) *
            item.heatFactor *
            city.policeMult *
            ecoDiff.heatGainMult *
            stealthMult;
          heatDelta += clamp(roundTo(dumpNoise, 1), sc.autoDumpHeatMin, sc.autoDumpHeatMax);

          logs.push({
            type: 'success',
            ar: `تفريغ ذروة تلقائي (${city.nameAr}): وصل سعر السوق $${formatUsd(marketPrice)} (الهدف $${formatUsd(autoDumpTarget)}) وباع المخزن ${dumpQty} ${item.nameAr} بصافي $${formatUsd(estUnit)}/وحدة (الإجمالي $${formatUsd(rev)})!`,
            en: `Auto Peak Dump (${city.nameEn}): Market hit $${formatUsd(marketPrice)} (target $${formatUsd(autoDumpTarget)}) — liquidated ${dumpQty}x ${item.nameEn} at $${formatUsd(estUnit)}/u ($${formatUsd(rev)})!`,
          });
        } else {
          // Priority 2: Controlled Auto-Drip (triggers when live Market Price >= Drip Min Price) OR Agricultural Spoilage Guard
          const minPrice = safeNonNegInt(stashed.dripMinPrice);
          const priceAllowsDrip = minPrice <= 0 || marketPrice >= minPrice;
          if ((stashed.dripEnabled && priceAllowsDrip) || spoilageTriggered) {
            const reserveFloor = spoilageTriggered ? 0 : safeNonNegInt(stashed.reserveQty);
            const availableForDrip = Math.max(0, stashed.qty - reserveFloor);
            if (availableForDrip > 0) {
              const estDemand = Math.max(
                tk.dripMinDemand,
                Math.round(city.marketCapacity * dripVolScale * cityPolicyCfg.dripDemandShare)
              );
              const dripQty = Math.min(availableForDrip, Math.max(1, estDemand));
              const rev = dripQty * estUnit;
              dirtyCashDelta += rev;
              dripRevenueTotal += rev;
              const dripProfit = (estUnit - safeNonNeg(stashed.avgCost)) * dripQty;
              dripProfitTotal += dripProfit;
              if (dripProfit > 0) {
                tradeRpEarned += computeTradeProfitRp(dripProfit, stashed.purity);
              }
              stashed.qty -= dripQty;
              nextSaturation = applyTradeSaturation(
                nextSaturation,
                cid,
                itemId,
                dripQty * tk.dripSatImpactMult
              );
              nextThirst = adjustCityThirst(nextThirst, cid, itemId, tk.dripThirstDrop);

              const dripShareGain =
                Math.min(tk.dripShareCap, (dripQty / Math.max(8, estDemand)) * tk.dripShareScale) *
                (cityPolicy === 'undercut' ? MONOPOLY_CONFIG.undercutShareMult : 1.0);
              nextMarketControl = applyMarketShareGain(
                nextMarketControl,
                cid,
                itemId,
                actorId,
                dripShareGain
              );

              const baseDripNoise =
                Math.log10(1 + rev / tk.dripNoiseLogDiv) *
                tk.dripNoiseLogScale *
                item.heatFactor *
                Math.max(tk.dripPoliceFloor, city.policeMult * tk.dripPoliceScale) *
                ecoDiff.heatGainMult;
              const droughtSpotlight =
                (tVal >= tk.dripSpotlightThirst
                  ? cityPolicy === 'squeeze'
                    ? tk.dripSpotlightSqueeze
                    : tk.dripSpotlightStd
                  : 0) * ecoDiff.heatGainMult;
              heatDelta += clamp(
                roundTo(baseDripNoise + droughtSpotlight, 1),
                tk.dripHeatMin,
                tk.dripHeatMax
              );

              if (spoilageTriggered) {
                logs.push({
                  type: 'warn',
                  ar: `إنقاذ قبل التلف (${city.nameAr}): انخفض نقاء ${item.nameAr} إلى ${stashed.purity.toFixed(2)}× فباع المخزن ${dripQty} وحدة مقابل $${formatUsd(rev)}.`,
                  en: `Spoilage Guard (${city.nameEn}): ${item.nameEn} purity hit ${stashed.purity.toFixed(2)}x — auto-sold ${dripQty}u for $${formatUsd(rev)}.`,
                });
              } else if (cid === state.cityId || rev >= tk.dripLogMinRev) {
                logs.push({
                  type: 'success',
                  ar: `تقطير ذكي (${city.nameAr}): باع المخزن ${dripQty} ${item.nameAr} مقابل $${formatUsd(rev)}.`,
                  en: `Controlled Drip (${city.nameEn}): Stash sold ${dripQty}x ${item.nameEn} for $${formatUsd(rev)}.`,
                });
              }
            }
          }
        }
      }

      if (stashed.qty <= 0) delete house.items[itemId];
      else house.items[itemId] = stashed;
    }

    nextHouses[cid] = house;
  }

  return {
    nextHouses,
    thirst: nextThirst,
    saturation: nextSaturation,
    marketControl: nextMarketControl,
    dirtyCashDelta,
    heatDelta,
    tradeRpEarned,
    stashUpkeepTotal,
    dripRevenueTotal,
    peakDumpRevenueTotal,
    dripProfitTotal,
    logs,
  };
}

/** Phase B: Wholesale Board broker matching, listing expiry & daily carry fees. */
function processWholesaleBoardTick(params: {
  state: GameState;
  actorId: string;
  generateMarketMakers: boolean;
  pausePlayerSales: boolean;
  nextHouses: Record<string, CityStashHouse>;
  thirstIn: Record<string, Record<string, number>>;
  saturationIn: GameState['saturation'];
  marketControlIn: GameState['marketControl'];
  rngStart: number;
}): {
  survivingListings: WholesaleListing[];
  thirst: Record<string, Record<string, number>>;
  saturation: GameState['saturation'];
  marketControl: GameState['marketControl'];
  dirtyCashDelta: number;
  heatDelta: number;
  tradeRpEarned: number;
  wholesaleRevenueTotal: number;
  wholesaleCarryFeesTotal: number;
  wholesaleExpiryLiquidationTotal: number;
  nextPrng: number;
  logs: EcoLog[];
} {
  const tk = ECONOMY_CONSTANTS.tick;
  const { state, actorId, generateMarketMakers, pausePlayerSales, nextHouses } = params;
  const repFx = getReputationEffects(state, actorId);
  const wlDiff = getDifficultyConfig(state.difficulty);
  const isPlayerSanctioned = state.day < safeNonNeg(state.warfare?.sanctionedUntilDay);

  const survivingListings: WholesaleListing[] = [];
  const logs: EcoLog[] = [];
  let rng = params.rngStart;
  let nextThirst = params.thirstIn;
  let nextSaturation = params.saturationIn;
  let nextMarketControl = params.marketControlIn;
  let dirtyCashDelta = 0;
  let heatDelta = 0;
  let tradeRpEarned = 0;
  let wholesaleRevenueTotal = 0;
  let wholesaleCarryFeesTotal = 0;
  let wholesaleExpiryLiquidationTotal = 0;

  for (const rawL of state.wholesaleListings || []) {
    const rawQty = safeNonNegInt(rawL.qty);
    if (rawQty <= 0) continue;
    const l: WholesaleListing = { ...rawL, qty: rawQty };

    if (l.isHuman && l.sellerId === actorId) {
      if (!pausePlayerSales) {
        const rBuy = nextRand(rng);
        rng = rBuy.nextState;
        const buyChance =
          l.priceTier === 'undercut'
            ? tk.wlUndercutChance
            : l.priceTier === 'market'
            ? tk.wlMarketChance
            : tk.wlPremiumChance;
        const purityBonus = l.purity > tk.wlHighPurityMin ? tk.wlPurityBonus : 0;

        const wlCity = CITY_MAP[l.cityId];
        const wlItem = COMMODITY_MAP[l.commodityId];
        const wlThirst = safeNonNeg(nextThirst[l.cityId]?.[l.commodityId]);
        const wlSat = nextSaturation[l.cityId]?.[l.commodityId] ?? 0;
        const wlEv = getCityMarketEventModifiers(state.mapEvents, l.cityId, l.commodityId);

        let streetCouplingDelta = 0;
        if (wlThirst >= tk.wlThirstBoostMin) streetCouplingDelta += tk.wlThirstBonus;
        if (wlEv.priceMult > 1.1) streetCouplingDelta += tk.wlEventBonus;
        if (wlSat >= tk.wlMidSatThreshold) {
          streetCouplingDelta -= wlSat >= tk.wlHighSatThreshold ? tk.wlHighSatPenalty : tk.wlMidSatPenalty;
        }
        if (wlCity && wlItem) {
          const liveStreetEst =
            wlItem.basePrice *
            getCommodityCityPriceMult(wlCity, l.commodityId) *
            Math.max(tk.dripSatFloor, 1 - wlSat) *
            (safeNonNeg(l.purity, 1) || 1);
          if (l.unitPrice > liveStreetEst * tk.wlOverpricedMult) {
            streetCouplingDelta -= tk.wlOverpricedPenalty;
          }
        }

        const effectiveBuyChance = clamp(
          buyChance + purityBonus + repFx.wholesaleSaleBonus + streetCouplingDelta,
          tk.wlMinBuyChance,
          tk.wlMaxBuyChance
        );

        if (rBuy.value < effectiveBuyChance) {
          const cityItemCap = wlCity
            ? getEffectiveItemMarketCap(wlCity, l.commodityId, 'demand')
            : tk.wlFallbackCityCap;
          const dailyAbsorptionCap = Math.max(
            tk.wlMinDailyAbsorption,
            Math.round(cityItemCap * tk.wlDailyAbsorptionMult)
          );
          const sellQty = Math.min(
            l.qty,
            dailyAbsorptionCap,
            Math.max(1, Math.round(l.qty * (tk.wlSellShareBase + rBuy.value * tk.wlSellShareSpan)))
          );
          const wlBrokerTax = getEffectiveBrokerTax(state);
          const netUnit = Math.max(1, Math.round(safeNonNeg(l.unitPrice) * (1 - wlBrokerTax)));
          const rev = sellQty * netUnit;
          const realizedWlProfit = (netUnit - safeNonNeg(l.origAvgCost ?? l.unitPrice)) * sellQty;
          dirtyCashDelta += rev;
          wholesaleRevenueTotal += rev;
          if (realizedWlProfit > 0) {
            tradeRpEarned += computeTradeProfitRp(realizedWlProfit, l.purity);
          }
          if (wlCity) {
            nextSaturation = applyTradeSaturation(nextSaturation, l.cityId, l.commodityId, sellQty * tk.wlSatMult);
            const wlRelief = -Math.min(tk.wlReliefCap, (sellQty / Math.max(8, cityItemCap)) * tk.wlReliefScale);
            nextThirst = adjustCityThirst(nextThirst, l.cityId, l.commodityId, wlRelief);
            const wlShare = Math.min(tk.wlShareCap, (sellQty / Math.max(8, cityItemCap)) * tk.wlShareScale);
            nextMarketControl = applyMarketShareGain(nextMarketControl, l.cityId, l.commodityId, actorId, wlShare);
          }
          const wlHeat = clamp(
            Number(
              (
                (Math.log10(1 + rev / tk.wlHeatLogDiv) * tk.wlHeatLogScale +
                  sellQty * (wlItem?.weight ?? 1) * tk.wlHeatWeightRate) *
                (wlItem?.heatFactor ?? 1) *
                wlDiff.heatGainMult
              ).toFixed(2)
            ),
            tk.wlHeatMin,
            tk.wlHeatMax
          );
          heatDelta += wlHeat;
          l.qty -= sellQty;
          logs.push({
            type: 'success',
            ar: `بورصة الجملة (${wlCity?.nameAr}): اشترى سماسرة ${sellQty} ${wlItem?.nameAr} من عرضك بمبلغ $${formatUsd(rev)}!`,
            en: `Wholesale Board (${wlCity?.nameEn}): Buyers took ${sellQty}x ${wlItem?.nameEn} from your lot for $${formatUsd(rev)}!`,
          });
        }
      }

      if (l.qty > 0 && state.day >= l.expiresDay) {
        const house = nextHouses[l.cityId];
        const item = COMMODITY_MAP[l.commodityId];
        if (house && item) {
          const freeW = Math.max(0, safeNonNeg(house.capacity) - getStashUsedWeight(house));
          const maxFit = Math.floor(freeW / getSafeItemWeight(item.weight));
          const storeQty = Math.min(l.qty, maxFit);
          const overflowQty = l.qty - storeQty;
          if (storeQty > 0) {
            const prev = house.items[l.commodityId];
            const merged = mergeWeightedLot(prev, storeQty, l.origAvgCost ?? l.unitPrice, l.purity);
            house.items[l.commodityId] = {
              ...preserveStashItemRules(prev),
              qty: merged.qty,
              avgCost: merged.avgCost,
              purity: merged.purity,
              dripEnabled: prev?.dripEnabled ?? false,
            };
          }
          if (overflowQty > 0) {
            const liq = Math.round(overflowQty * safeNonNeg(l.unitPrice) * tk.wlExpirySalvageRatio);
            dirtyCashDelta += liq;
            wholesaleExpiryLiquidationTotal += liq;
          }
        } else {
          const liq = Math.round(l.qty * safeNonNeg(l.unitPrice) * tk.wlExpirySalvageRatio);
          dirtyCashDelta += liq;
          wholesaleExpiryLiquidationTotal += liq;
        }
        continue;
      }

      if (l.qty > 0) {
        const sanctionMult = isPlayerSanctioned ? 2 : 1;
        const carryFee = Math.round(
          (tk.wlCarryBaseFee + l.qty * safeNonNeg(l.unitPrice) * tk.wlCarryValueRate) * sanctionMult
        );
        dirtyCashDelta -= carryFee;
        wholesaleCarryFeesTotal += carryFee;
        survivingListings.push(l);
      }
    } else if (l.isHuman) {
      survivingListings.push(l);
    } else if (!generateMarketMakers || state.day < l.expiresDay) {
      survivingListings.push(l);
    }
  }

  return {
    survivingListings,
    thirst: nextThirst,
    saturation: nextSaturation,
    marketControl: nextMarketControl,
    dirtyCashDelta,
    heatDelta,
    tradeRpEarned,
    wholesaleRevenueTotal,
    wholesaleCarryFeesTotal,
    wholesaleExpiryLiquidationTotal,
    nextPrng: rng,
    logs,
  };
}

/** Phase C: AI Market Makers post fresh physical wholesale lots (once per room turn). */
function postAiMarketMakerLots(
  state: GameState,
  survivingListings: WholesaleListing[],
  thirst: Record<string, Record<string, number>>,
  rngStart: number
): { listings: WholesaleListing[]; nextPrng: number } {
  const tk = ECONOMY_CONSTANTS.tick;
  const mmMult = DIFFICULTY_MARKET_MAKER_MULT[state.difficulty || 'medium'] ?? 1.0;
  let rng = rngStart;
  const out = [...survivingListings];

  for (const r of state.rivals) {
    if (safeNonNeg(r.disruptedDaysLeft) > 0) continue;
    const rPost = nextRand(rng);
    rng = rPost.nextState;
    if (rPost.value > tk.mmPostRollMax) continue;

    const cityId = CITY_MAP[r.cityId] ? r.cityId : 'bronx';
    const city = CITY_MAP[cityId];
    const specs = r.specialtyCommodities?.length ? r.specialtyCommodities : ['weed'];
    const cid = specs[Math.floor(rPost.value * 100) % specs.length];
    const item = COMMODITY_MAP[cid];
    if (!city || !item) continue;

    if (out.some((l) => l.sellerId === r.id && l.cityId === cityId && l.commodityId === cid)) {
      continue;
    }

    const qty = Math.max(tk.mmMinQty, Math.round((tk.mmBaseQty + rPost.value * tk.mmQtySpan) * mmMult));
    const purity = Number(
      (1.0 + (r.archetype === 'chemist' ? tk.mmChemistPurityBonus : tk.mmStdPurityBonus)).toFixed(2)
    );
    const cityMult = getCommodityCityPriceMult(city, cid);
    const tVal = safeNonNeg(thirst[cityId]?.[cid]);
    const unitPrice = Math.max(
      tk.mmMinUnitPrice,
      Math.round(
        item.basePrice *
          cityMult *
          purity *
          (tVal >= tk.mmHotThirstMin ? tk.mmHotPriceMult : tk.mmCalmPriceMult)
      )
    );

    out.push({
      id: `wl-${state.day}-${r.id}-${cid}`,
      cityId,
      commodityId: cid,
      sellerId: r.id,
      sellerNameAr: r.nameAr,
      sellerNameEn: r.nameEn,
      isHuman: false,
      qty,
      unitPrice,
      priceTier: tVal >= tk.mmHotThirstMin ? 'premium' : 'market',
      purity,
      createdDay: state.day,
      expiresDay: state.day + tk.mmDurationDays,
    });
  }

  return { listings: out, nextPrng: rng };
}

/** Phase D: Smuggler Arbitrage Magnet (breaks extreme droughts unless rivals are disrupted). */
function processSmugglerArbitrageMagnet(
  state: GameState,
  actorId: string,
  thirstIn: Record<string, Record<string, number>>,
  rngStart: number
): { thirst: Record<string, Record<string, number>>; nextPrng: number; logs: EcoLog[] } {
  const tk = ECONOMY_CONSTANTS.tick;
  let nextThirst = thirstIn;
  let rng = rngStart;
  const logs: EcoLog[] = [];

  for (const city of CITIES) {
    const cThirst = nextThirst[city.id];
    if (!cThirst) continue;
    const cityMagnetMult =
      actorId === 'player'
        ? CARTEL_POLICY_CONFIG[getEffectiveCartelPolicy(state, city.id)].magnetMult
        : 1.0;
    for (const [itemId, val] of Object.entries(cThirst)) {
      if (val >= tk.magnetMinThirst) {
        const rMag = nextRand(rng);
        rng = rMag.nextState;
        const magnetChance = Math.min(
          tk.magnetMaxChance,
          tk.magnetBaseChance * cityMagnetMult * (val / tk.magnetThirstRef)
        );
        const activeRival = state.rivals.find((rv) => safeNonNeg(rv.disruptedDaysLeft) <= 0);
        if (activeRival && rMag.value < magnetChance) {
          nextThirst = adjustCityThirst(nextThirst, city.id, itemId, tk.magnetThirstDrop);
          const item = COMMODITY_MAP[itemId];
          if (city.id === state.cityId || actorId !== 'player') {
            logs.push({
              type: 'rival',
              ar: `مغناطيس المهربين! ${activeRival.nameAr} رصد عطش ${city.nameAr} وضخ شحنة ${item?.nameAr} لكسر الاحتكار!`,
              en: `Arbitrage Magnet! ${activeRival.nameEn} detected ${city.nameEn}'s drought and flooded ${item?.nameEn} to break the squeeze!`,
            });
          }
        }
      }
    }
  }

  return { thirst: nextThirst, nextPrng: rng, logs };
}

/** Phase E: Natural daily Thirst cooling (-4/d) + Substitution Bleed onto cheaper alternatives. */
function decayAndBleedThirst(
  marketControl: GameState['marketControl'],
  actorId: string,
  thirstIn: Record<string, Record<string, number>>
): Record<string, Record<string, number>> {
  const tk = ECONOMY_CONSTANTS.tick;
  const decayed: Record<string, Record<string, number>> = {};

  for (const [cityId, items] of Object.entries(thirstIn)) {
    const nextCityMap: Record<string, number> = {};
    for (const [itemId, val] of Object.entries(items)) {
      const nextVal = Math.max(0, roundTo(safeNonNeg(val) - tk.naturalThirstDecay, 1));
      if (nextVal > 0) nextCityMap[itemId] = nextVal;
    }
    for (const [itemId, val] of Object.entries(items)) {
      if (val >= tk.substitutionBleedMinThirst) {
        const cur = COMMODITY_MAP[itemId];
        if (cur && !isCategoryLockedInCity({ marketControl }, cityId, cur.category, actorId)) {
          const alt = COMMODITIES.find(
            (x) => x.category === cur.category && x.id !== cur.id && x.basePrice < cur.basePrice
          );
          if (alt) {
            nextCityMap[alt.id] = clamp(
              roundTo(safeNonNeg(nextCityMap[alt.id]) + tk.substitutionBleedAdd, 1),
              0,
              100
            );
          }
        }
      }
    }
    if (Object.keys(nextCityMap).length > 0) {
      decayed[cityId] = nextCityMap;
    }
  }

  return decayed;
}

export function processLivingEconomyTick(
  state: GameState,
  actorId: string = 'player',
  generateMarketMakers: boolean = true,
  pausePlayerSales: boolean = false
): {
  stashHouses: Record<string, CityStashHouse>;
  wholesaleListings: WholesaleListing[];
  thirst: Record<string, Record<string, number>>;
  saturation: GameState['saturation'];
  marketControl: GameState['marketControl'];
  dirtyCashDelta: number;
  heatDelta: number;
  loyaltyDelta: number;
  tradeRpEarned: number;
  stashUpkeepTotal: number;
  dripRevenueTotal: number;
  peakDumpRevenueTotal: number;
  dripProfitTotal: number;
  wholesaleRevenueTotal: number;
  wholesaleCarryFeesTotal: number;
  wholesaleExpiryLiquidationTotal: number;
  nextPrng: number;
  logs: EcoLog[];
} {
  const phaseA = processStashHousesTick({
    state,
    actorId,
    pausePlayerSales,
    thirstIn: { ...(state.thirst || {}) },
    saturationIn: state.saturation,
    marketControlIn: state.marketControl,
  });

  const phaseB = processWholesaleBoardTick({
    state,
    actorId,
    generateMarketMakers,
    pausePlayerSales,
    nextHouses: phaseA.nextHouses,
    thirstIn: phaseA.thirst,
    saturationIn: phaseA.saturation,
    marketControlIn: phaseA.marketControl,
    rngStart: state.prngState,
  });

  let listings = phaseB.survivingListings;
  let thirst = phaseB.thirst;
  let rng = phaseB.nextPrng;
  const logs: EcoLog[] = [...phaseA.logs, ...phaseB.logs];

  if (generateMarketMakers) {
    const phaseC = postAiMarketMakerLots(state, listings, thirst, rng);
    listings = phaseC.listings;
    rng = phaseC.nextPrng;

    const phaseD = processSmugglerArbitrageMagnet(state, actorId, thirst, rng);
    thirst = phaseD.thirst;
    rng = phaseD.nextPrng;
    logs.push(...phaseD.logs);

    thirst = decayAndBleedThirst(phaseB.marketControl, actorId, thirst);
  }

  return {
    stashHouses: phaseA.nextHouses,
    wholesaleListings: capWholesaleListings(listings, ECONOMY_CONSTANTS.wholesaleTickMaxListings),
    thirst,
    saturation: phaseB.saturation,
    marketControl: phaseB.marketControl,
    dirtyCashDelta: phaseA.dirtyCashDelta + phaseB.dirtyCashDelta,
    heatDelta: phaseA.heatDelta + phaseB.heatDelta,
    loyaltyDelta: 0,
    tradeRpEarned: phaseA.tradeRpEarned + phaseB.tradeRpEarned,
    stashUpkeepTotal: phaseA.stashUpkeepTotal,
    dripRevenueTotal: phaseA.dripRevenueTotal,
    peakDumpRevenueTotal: phaseA.peakDumpRevenueTotal,
    dripProfitTotal: phaseA.dripProfitTotal,
    wholesaleRevenueTotal: phaseB.wholesaleRevenueTotal,
    wholesaleCarryFeesTotal: phaseB.wholesaleCarryFeesTotal,
    wholesaleExpiryLiquidationTotal: phaseB.wholesaleExpiryLiquidationTotal,
    nextPrng: rng,
    logs,
  };
}
