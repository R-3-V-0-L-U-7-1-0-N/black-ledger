import { CITIES, CITY_MAP } from '../data/cities';
import {
  COMMODITIES,
  COMMODITY_MAP,
  getCommodityCityPriceMult,
  getCommodityCityVolumeScale,
  getEffectiveItemMarketCap,
} from '../data/commodities';
import {
  AGRICULTURAL_COMMODITIES,
  CARTEL_POLICY_CONFIG,
  DIFFICULTY_MARKET_MAKER_MULT,
  ECONOMY_CONSTANTS,
  adjustCityThirst,
  capWholesaleListings,
  getSafeItemWeight,
  getStashUsedWeight,
  mergeWeightedLot,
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

/** Phase A: Stash House upkeep, agricultural purity decay & Controlled Drip sales. */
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
  let dripProfitTotal = 0;

  for (const [cid, rawHouse] of Object.entries(state.stashHouses || {})) {
    const city = CITY_MAP[cid];
    if (!city) continue;
    const house: CityStashHouse = { ...rawHouse, items: { ...rawHouse.items } };
    const scaledStashUpkeep = Math.round(safeNonNeg(house.dailyUpkeep) * ecoDiff.upkeepMult);
    dirtyCashDelta -= scaledStashUpkeep;
    stashUpkeepTotal += scaledStashUpkeep;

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

      if (stashed.dripEnabled && !pausePlayerSales) {
        const cityPolicy = getEffectiveCartelPolicy(state, cid);
        const cityPolicyCfg = CARTEL_POLICY_CONFIG[cityPolicy];
        const dripVolScale = getCommodityCityVolumeScale(itemId, city.id, city.type, 'demand');
        const estDemand = Math.max(
          tk.dripMinDemand,
          Math.round(city.marketCapacity * dripVolScale * cityPolicyCfg.dripDemandShare)
        );
        const dripQty = Math.min(stashed.qty, Math.max(1, estDemand));
        const cityMult = getCommodityCityPriceMult(city, itemId);
        const evMod = getCityMarketEventModifiers(state.mapEvents, cid, itemId);
        const tVal = safeNonNeg(nextThirst[cid]?.[itemId]);
        const satVal = nextSaturation[cid]?.[itemId] ?? 0;
        const dripMonEval = getMonopolyPolicySellMultiplier(state, cid, itemId, tVal, actorId);
        const dripBrokerTax = getEffectiveBrokerTax(state);

        const estUnit = Math.max(
          tk.dripMinUnitPrice,
          Math.round(
            item.basePrice *
              cityMult *
              evMod.priceMult *
              Math.max(tk.dripSatFloor, 1 - satVal) *
              getThirstPriceMultiplier(tVal) *
              stashed.purity *
              dripMonEval.mult *
              (1 - dripBrokerTax)
          )
        );
        const rev = dripQty * estUnit;
        dirtyCashDelta += rev;
        dripRevenueTotal += rev;
        const dripProfit = (estUnit - safeNonNeg(stashed.avgCost)) * dripQty;
        dripProfitTotal += dripProfit;
        if (dripProfit > 0) {
          tradeRpEarned += computeTradeProfitRp(dripProfit, stashed.purity);
        }
        stashed.qty -= dripQty;
        nextSaturation = applyTradeSaturation(nextSaturation, cid, itemId, dripQty * tk.dripSatImpactMult);
        nextThirst = adjustCityThirst(nextThirst, cid, itemId, tk.dripThirstDrop);

        const dripShareGain =
          Math.min(tk.dripShareCap, (dripQty / Math.max(8, estDemand)) * tk.dripShareScale) *
          (cityPolicy === 'undercut' ? MONOPOLY_CONFIG.undercutShareMult : 1.0);
        nextMarketControl = applyMarketShareGain(nextMarketControl, cid, itemId, actorId, dripShareGain);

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
        heatDelta += clamp(roundTo(baseDripNoise + droughtSpotlight, 1), tk.dripHeatMin, tk.dripHeatMax);

        if (cid === state.cityId || rev >= tk.dripLogMinRev) {
          logs.push({
            type: 'success',
            ar: `تقطير ذكي (${city.nameAr}): باع المخزن ${dripQty} ${item.nameAr} مقابل $${formatUsd(rev)}.`,
            en: `Controlled Drip (${city.nameEn}): Stash sold ${dripQty}x ${item.nameEn} for $${formatUsd(rev)}.`,
          });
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
    dripProfitTotal: phaseA.dripProfitTotal,
    wholesaleRevenueTotal: phaseB.wholesaleRevenueTotal,
    wholesaleCarryFeesTotal: phaseB.wholesaleCarryFeesTotal,
    wholesaleExpiryLiquidationTotal: phaseB.wholesaleExpiryLiquidationTotal,
    nextPrng: rng,
    logs,
  };
}
