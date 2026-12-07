import { ASSET_BLUEPRINT_MAP } from '../data/assets';
import { CITY_MAP } from '../data/cities';
import { COMMODITIES, COMMODITY_MAP } from '../data/commodities';
import { DifficultyConfig } from '../data/difficulty';
import { getModeConfig } from '../data/modes';
import {
  clamp,
  getDifficultyConfig,
  isActionCrisisLocked,
  roundTo,
  safeDivide,
  safeFinite,
  safeNonNeg,
} from './mathGuards';
import {
  CartelPricingPolicy,
  City,
  CommodityCategory,
  CouncilRival,
  CouncilState,
  GameState,
  MarketControlEntry,
  PagerMessage,
  PhysicalSupplyProfile,
  ProductionAsset,
} from './types';

export const MONOPOLY_CONFIG = {
  dominantThreshold: 50,
  monopolyThreshold: 75,
  categoryLockMinMonopolies: 2,
  minTrackedShare: 0.5,
  initialPrimaryShare: 46,
  initialSecondaryShare: 38,
  initialShareCap: 48,
  artisanalBaselineFloor: 0.25,
  industrialWeightShare: 0.75,
  assetTierBasePower: 0.8,
  assetTierStepPower: 0.45,
  baselineRefMin: 1.25,
  baselineRefScale: 0.85,
  maxSupplyIndex: 1.45,
  minStockMult: 0.35,
  maxStockMult: 1.35,
  deficitPriceSlope: 0.36,
  maxDeficitPriceMult: 1.28,
  surplusPriceSlope: 0.24,
  minSurplusPriceMult: 0.88,
  sourceBottleneckPriceBonus: 0.1,
  undercutSellMult: 0.9,
  monopolySqueezeMult: 1.22,
  categoryLockSqueezeBonus: 0.08,
  thirstSqueezeMin: 40,
  thirstSqueezeBaseMult: 1.15,
  thirstSqueezeLockedMult: 1.2,
  undercutShareMult: 1.75,
  dailyMaintainedBoost: 2,
  dailyIdleDecay: 3,
  counterDumpHostileRelationCutoff: 40,
  counterDumpBaseDrop: 5,
  counterDumpMinDrop: 3,
  counterDumpBaseGain: 4,
  counterDumpMinGain: 2,
  skimBaseFactor: 0.42,
  skimMinPerMonopoly: 400,
  skimCatLockMult: 1.25,
  dailyMaxSkimPerMonopoly: 6_500,
  dailyMaxTotalSkim: 25_000,
  squeezeScrutinyHeatPerSite: 1.5,
  squeezeScrutinyHeatCap: 4.5,
  squeezeScrutinyWpPerSite: 12,
  squeezeScrutinyWpCap: 36,
  sabotageVictimDrop: 22,
  sabotageAttackerGain: 14,
} as const;

const ALL_COMMODITY_CATEGORIES: readonly CommodityCategory[] = [
  'cannabis',
  'pharma',
  'hallucinogens',
  'stimulants',
  'depressants',
];

const VALID_CARTEL_POLICIES = new Set<string>(['undercut', 'balanced', 'squeeze']);

export interface WorldMarketContext {
  physicalSupply?: Record<string, PhysicalSupplyProfile>;
  lockedCategories?: Set<string>;
  sourceBottlenecks?: Record<string, string>;
  dominantCommodities?: Set<string>;
  council?: CouncilState;
  currentDay?: number;
}

/**
 * Seeds initial territorial Market Share (38%–48%) for the Commission Dons in their home hubs
 * so Singleplayer begins with real entrenched turf to contest and dismantle.
 */
export function createInitialMarketControl(
  rivals: CouncilRival[]
): Record<string, Record<string, MarketControlEntry>> {
  const map: Record<string, Record<string, MarketControlEntry>> = {};
  for (const r of rivals || []) {
    const home = r.homeCityId && CITY_MAP[r.homeCityId] ? r.homeCityId : r.cityId;
    if (!CITY_MAP[home]) continue;
    const comms = (r.specialtyCommodities || []).slice(0, 2);
    for (let i = 0; i < comms.length; i++) {
      const cid = comms[i];
      if (!COMMODITY_MAP[cid]) continue;
      if (!map[home]) map[home] = {};
      const existing = map[home][cid]?.shares ? { ...map[home][cid].shares } : {};
      const startShare =
        i === 0 ? MONOPOLY_CONFIG.initialPrimaryShare : MONOPOLY_CONFIG.initialSecondaryShare;
      existing[r.id] = Math.min(
        MONOPOLY_CONFIG.initialShareCap,
        safeNonNeg(existing[r.id]) + startShare
      );
      map[home][cid] = finalizeControlEntry(existing);
    }
  }
  return map;
}

function finalizeControlEntry(rawShares: Record<string, number>): MarketControlEntry {
  const cleaned: Record<string, number> = {};
  let total = 0;
  for (const [aid, val] of Object.entries(rawShares || {})) {
    if (!aid || !Number.isFinite(val) || val < MONOPOLY_CONFIG.minTrackedShare) continue;
    const clamped = clamp(roundTo(val, 1), 0, 100);
    if (clamped >= MONOPOLY_CONFIG.minTrackedShare) {
      cleaned[aid] = clamped;
      total += clamped;
    }
  }
  if (total > 100) {
    const scale = 100 / total;
    for (const aid of Object.keys(cleaned)) {
      cleaned[aid] = Math.floor(cleaned[aid] * scale * 10) / 10;
    }
  }
  let topId: string | null = null;
  let topShare = 0;
  for (const [aid, sh] of Object.entries(cleaned)) {
    if (sh > topShare) {
      topShare = sh;
      topId = aid;
    }
  }
  return {
    shares: cleaned,
    controllerId: topShare >= MONOPOLY_CONFIG.dominantThreshold ? topId : null,
  };
}

export function normalizeMarketControl(
  raw: GameState['marketControl'] | undefined | null,
  rivals: CouncilRival[] = []
): Record<string, Record<string, MarketControlEntry>> {
  if (!raw || typeof raw !== 'object') {
    return createInitialMarketControl(rivals);
  }
  const out: Record<string, Record<string, MarketControlEntry>> = {};
  for (const [cityId, items] of Object.entries(raw)) {
    if (!CITY_MAP[cityId] || !items || typeof items !== 'object') continue;
    const cityOut: Record<string, MarketControlEntry> = {};
    for (const [cid, entry] of Object.entries(items)) {
      if (!COMMODITY_MAP[cid] || !entry || typeof entry !== 'object') continue;
      const cleanEntry = finalizeControlEntry(entry.shares || {});
      if (Object.keys(cleanEntry.shares).length > 0) {
        cityOut[cid] = cleanEntry;
      }
    }
    if (Object.keys(cityOut).length > 0) {
      out[cityId] = cityOut;
    }
  }
  return out;
}

export function getEffectiveCartelPolicy(
  state: GameState,
  cityId: string = state.cityId
): CartelPricingPolicy {
  const override = state.cityCartelPolicies?.[cityId];
  if (override && VALID_CARTEL_POLICIES.has(override)) {
    return override;
  }
  const globalPolicy = state.cartelPolicy;
  return globalPolicy && VALID_CARTEL_POLICIES.has(globalPolicy) ? globalPolicy : 'balanced';
}

export function setCityCartelPolicy(
  state: GameState,
  cityId: string,
  policy: CartelPricingPolicy
): GameState {
  if (
    isActionCrisisLocked(state) ||
    !CITY_MAP[cityId] ||
    !VALID_CARTEL_POLICIES.has(policy)
  ) {
    return state;
  }
  return {
    ...state,
    cityCartelPolicies: {
      ...(state.cityCartelPolicies || {}),
      [cityId]: policy,
    },
  };
}

export function getActorMarketShare(
  state: Pick<GameState, 'marketControl'>,
  cityId: string,
  commodityId: string,
  actorId: string = 'player'
): number {
  return roundTo(safeNonNeg(state.marketControl?.[cityId]?.[commodityId]?.shares?.[actorId]), 1);
}

export function getMarketController(
  state: Pick<GameState, 'marketControl'>,
  cityId: string,
  commodityId: string
): {
  controllerId: string | null;
  share: number;
  isDominant: boolean;
  isMonopoly: boolean;
} {
  const entry = state.marketControl?.[cityId]?.[commodityId];
  if (!entry || !entry.controllerId) {
    return { controllerId: null, share: 0, isDominant: false, isMonopoly: false };
  }
  const share = safeNonNeg(entry.shares?.[entry.controllerId]);
  return {
    controllerId: entry.controllerId,
    share,
    isDominant: share >= MONOPOLY_CONFIG.dominantThreshold,
    isMonopoly: share >= MONOPOLY_CONFIG.monopolyThreshold,
  };
}

/** Pure helper: evaluates Category Lock directly on a city's MarketControlEntry map. */
function isCategoryLockedInCityEntries(
  cityEntries: Record<string, MarketControlEntry> | undefined,
  category: CommodityCategory,
  actorId?: string
): boolean {
  if (!cityEntries) return false;
  const countsByActor: Record<string, number> = {};
  for (const c of COMMODITIES) {
    if (c.category !== category) continue;
    const entry = cityEntries[c.id];
    if (!entry) continue;
    for (const [aid, sh] of Object.entries(entry.shares || {})) {
      if (actorId && aid !== actorId) continue;
      if (safeNonNeg(sh) >= MONOPOLY_CONFIG.monopolyThreshold) {
        countsByActor[aid] = (countsByActor[aid] ?? 0) + 1;
        if (countsByActor[aid] >= MONOPOLY_CONFIG.categoryLockMinMonopolies) return true;
      }
    }
  }
  return false;
}

/**
 * Category Lock (Substitution Lock):
 * Holding 75%+ Local Monopoly on 2+ commodities in the SAME CommodityCategory within a city
 * eliminates substitute escape and grants extra Squeeze pricing power.
 */
export function isCategoryLockedInCity(
  state: Pick<GameState, 'marketControl'>,
  cityId: string,
  category: CommodityCategory,
  actorId?: string
): boolean {
  return isCategoryLockedInCityEntries(state.marketControl?.[cityId], category, actorId);
}

export function getLockedCategoriesInCity(
  state: Pick<GameState, 'marketControl'>,
  cityId: string
): Set<string> {
  const locked = new Set<string>();
  for (const cat of ALL_COMMODITY_CATEGORIES) {
    if (isCategoryLockedInCity(state, cityId, cat)) {
      locked.add(cat);
    }
  }
  return locked;
}

/**
 * Source Bottleneck:
 * Holding 75%+ Monopoly on a commodity inside a 'source' city lifts its global price +10% in Luxury & Hub markets!
 */
export function getSourceBottleneckCommodities(
  state: Pick<GameState, 'marketControl'>
): Record<string, string> {
  const bottlenecks: Record<string, string> = {};
  for (const [cityId, entries] of Object.entries(state.marketControl || {})) {
    const city = CITY_MAP[cityId];
    if (!city || city.type !== 'source') continue;
    for (const [cid, entry] of Object.entries(entries || {})) {
      if (
        entry.controllerId &&
        safeNonNeg(entry.shares?.[entry.controllerId]) >= MONOPOLY_CONFIG.monopolyThreshold
      ) {
        bottlenecks[cid] = entry.controllerId;
      }
    }
  }
  return bottlenecks;
}

export function getMonopolyPolicySellMultiplier(
  state: GameState,
  cityId: string,
  commodityId: string,
  thirstVal: number,
  actorId: string = 'player'
): { mult: number; policy: CartelPricingPolicy; isMonopoly: boolean; categoryLocked: boolean } {
  const policy = getEffectiveCartelPolicy(state, cityId);
  const myShare = getActorMarketShare(state, cityId, commodityId, actorId);
  const isMonopoly = myShare >= MONOPOLY_CONFIG.monopolyThreshold;
  const item = COMMODITY_MAP[commodityId];
  const categoryLocked = Boolean(
    item && isCategoryLockedInCity(state, cityId, item.category, actorId)
  );
  const safeThirst = safeNonNeg(thirstVal);

  if (policy === 'undercut') {
    return { mult: MONOPOLY_CONFIG.undercutSellMult, policy, isMonopoly, categoryLocked };
  }
  if (policy === 'squeeze') {
    if (isMonopoly) {
      const mult = Number(
        (
          MONOPOLY_CONFIG.monopolySqueezeMult +
          (categoryLocked ? MONOPOLY_CONFIG.categoryLockSqueezeBonus : 0)
        ).toFixed(2)
      );
      return { mult, policy, isMonopoly, categoryLocked };
    }
    if (safeThirst >= MONOPOLY_CONFIG.thirstSqueezeMin) {
      const mult = categoryLocked
        ? MONOPOLY_CONFIG.thirstSqueezeLockedMult
        : MONOPOLY_CONFIG.thirstSqueezeBaseMult;
      return { mult, policy, isMonopoly, categoryLocked };
    }
  }
  return { mult: 1.0, policy, isMonopoly, categoryLocked };
}

/**
 * Dual-Layer Asset-Backed Physical Supply Model (Phase 3):
 * - Layer 1 (25% Artisanal Baseline): small independent growers/cooks ensure no commodity hits 0 globally.
 * - Layer 2 (75% World Cartel Assets): real production facilities owned by Dons, Rising Crews & Player.
 */
export function computeGlobalPhysicalSupply(
  state: GameState
): Record<string, PhysicalSupplyProfile> {
  const modeCfg = getModeConfig(state.gameMode);
  const profiles: Record<string, PhysicalSupplyProfile> = {};

  if (!modeCfg.assetBackedSupply || !state.syndicateWorld) {
    return profiles;
  }

  const activeWeight: Record<string, number> = {};
  const totalWeight: Record<string, number> = {};
  const activeSites: Record<string, number> = {};
  const disruptedSites: Record<string, number> = {};

  const ingestAsset = (a: ProductionAsset, ownerDisrupted: boolean) => {
    const bp = ASSET_BLUEPRINT_MAP[a.typeId];
    if (!bp) return;
    const cid = a.commodityId;
    const tier = Math.max(1, safeNonNeg(a.tier, 1));
    const tierPower =
      MONOPOLY_CONFIG.assetTierBasePower + tier * MONOPOLY_CONFIG.assetTierStepPower;
    const isActive = !a.mothballed && safeNonNeg(a.sealedDaysLeft) <= 0 && !ownerDisrupted;
    totalWeight[cid] = (totalWeight[cid] ?? 0) + tierPower;
    if (isActive) {
      activeWeight[cid] = (activeWeight[cid] ?? 0) + tierPower;
      activeSites[cid] = (activeSites[cid] ?? 0) + 1;
    } else {
      disruptedSites[cid] = (disruptedSites[cid] ?? 0) + 1;
    }
  };

  for (const a of state.assets || []) {
    ingestAsset(a, false);
  }
  for (const don of Object.values(state.syndicateWorld.dons || {})) {
    const isDisrupted = safeNonNeg(don.disruptedDaysLeft) > 0;
    for (const a of don.assets || []) {
      ingestAsset(a, isDisrupted);
    }
  }
  for (const crew of Object.values(state.syndicateWorld.risingCrews || {})) {
    const isDisrupted = safeNonNeg(crew.disruptedDaysLeft) > 0;
    for (const a of crew.assets || []) {
      ingestAsset(a, isDisrupted);
    }
  }

  for (const com of COMMODITIES) {
    const tw = totalWeight[com.id] ?? 0;
    const aw = activeWeight[com.id] ?? 0;
    const aSites = activeSites[com.id] ?? 0;
    const dSites = disruptedSites[com.id] ?? 0;

    if (tw <= 0) {
      profiles[com.id] = {
        supplyIndex: 1.0,
        stockMult: 1.0,
        priceMult: 1.0,
        activeSites: 0,
        disruptedSites: 0,
      };
      continue;
    }

    const baselineRef = Math.max(
      MONOPOLY_CONFIG.baselineRefMin,
      tw * MONOPOLY_CONFIG.baselineRefScale
    );
    const industrialRatio = safeDivide(aw, baselineRef, 0);
    const supplyIndex = clamp(
      Number(
        (
          MONOPOLY_CONFIG.artisanalBaselineFloor +
          MONOPOLY_CONFIG.industrialWeightShare * industrialRatio
        ).toFixed(2)
      ),
      MONOPOLY_CONFIG.artisanalBaselineFloor,
      MONOPOLY_CONFIG.maxSupplyIndex
    );

    const stockMult = clamp(
      Number(
        (
          MONOPOLY_CONFIG.artisanalBaselineFloor +
          supplyIndex * MONOPOLY_CONFIG.industrialWeightShare
        ).toFixed(2)
      ),
      MONOPOLY_CONFIG.minStockMult,
      MONOPOLY_CONFIG.maxStockMult
    );
    const priceMult =
      supplyIndex < 1.0
        ? Math.min(
            MONOPOLY_CONFIG.maxDeficitPriceMult,
            Number((1 + (1 - supplyIndex) * MONOPOLY_CONFIG.deficitPriceSlope).toFixed(3))
          )
        : Math.max(
            MONOPOLY_CONFIG.minSurplusPriceMult,
            Number((1 - (supplyIndex - 1) * MONOPOLY_CONFIG.surplusPriceSlope).toFixed(3))
          );

    profiles[com.id] = {
      supplyIndex,
      stockMult,
      priceMult,
      activeSites: aSites,
      disruptedSites: dSites,
    };
  }

  return profiles;
}

export function buildWorldMarketContext(
  state: GameState,
  cityId: string = state.cityId
): WorldMarketContext {
  const physicalSupply = computeGlobalPhysicalSupply(state);
  const lockedCategories = getLockedCategoriesInCity(state, cityId);
  const sourceBottlenecks = getSourceBottleneckCommodities(state);
  const dominantCommodities = new Set<string>();
  const cityEntries = state.marketControl?.[cityId] || {};
  for (const [cid, entry] of Object.entries(cityEntries)) {
    if (
      entry.controllerId &&
      safeNonNeg(entry.shares?.[entry.controllerId]) >= MONOPOLY_CONFIG.dominantThreshold
    ) {
      dominantCommodities.add(cid);
    }
  }
  return {
    physicalSupply,
    lockedCategories,
    sourceBottlenecks,
    dominantCommodities,
    council: state.council,
    currentDay: state.day,
  };
}

export function applyMarketShareGain(
  marketControl: GameState['marketControl'],
  cityId: string,
  commodityId: string,
  actorId: string,
  rawGain: number
): Record<string, Record<string, MarketControlEntry>> {
  if (
    !actorId ||
    !CITY_MAP[cityId] ||
    !COMMODITY_MAP[commodityId] ||
    !Number.isFinite(rawGain) ||
    rawGain <= 0
  ) {
    return marketControl || {};
  }
  const prevCity = marketControl?.[cityId] || {};
  const rawPrev = prevCity[commodityId]?.shares || {};
  const prevShares: Record<string, number> = {};
  for (const [aid, sh] of Object.entries(rawPrev)) {
    const clean = safeNonNeg(sh);
    if (clean > 0) prevShares[aid] = clean;
  }

  const curVal = safeNonNeg(prevShares[actorId]);
  const nextVal = Math.min(100, curVal + rawGain);
  const actualDelta = Math.max(0, nextVal - curVal);

  let othersSum = 0;
  for (const [aid, sh] of Object.entries(prevShares)) {
    if (aid !== actorId) othersSum += sh;
  }
  if (nextVal + othersSum > 100 && othersSum > 0) {
    const excess = nextVal + othersSum - 100;
    const keepScale = Math.max(0, (othersSum - excess) / othersSum);
    for (const aid of Object.keys(prevShares)) {
      if (aid !== actorId) {
        prevShares[aid] = Math.max(0, prevShares[aid] * keepScale);
      }
    }
  }
  prevShares[actorId] = curVal + actualDelta;

  return {
    ...(marketControl || {}),
    [cityId]: {
      ...prevCity,
      [commodityId]: finalizeControlEntry(prevShares),
    },
  };
}

/** Removes an eliminated syndicate's dead shares across all 24 cities so zero ghost monopolies remain! */
export function purgeActorFromMarketControl(
  marketControl: GameState['marketControl'],
  deadActorId: string
): Record<string, Record<string, MarketControlEntry>> {
  if (!marketControl) return {};
  const nextMap: Record<string, Record<string, MarketControlEntry>> = {};
  for (const [cityId, items] of Object.entries(marketControl)) {
    const nextCity: Record<string, MarketControlEntry> = {};
    for (const [cid, entry] of Object.entries(items || {})) {
      const shares = { ...(entry.shares || {}) };
      delete shares[deadActorId];
      const cleaned = finalizeControlEntry(shares);
      if (Object.keys(cleaned.shares).length > 0) {
        nextCity[cid] = cleaned;
      }
    }
    if (Object.keys(nextCity).length > 0) {
      nextMap[cityId] = nextCity;
    }
  }
  return nextMap;
}

export function applySabotageMarketShareHit(
  marketControl: GameState['marketControl'],
  cityId: string,
  commodities: string[],
  victimId: string,
  attackerId: string
): Record<string, Record<string, MarketControlEntry>> {
  if (!CITY_MAP[cityId] || !victimId || !attackerId || victimId === attackerId) {
    return marketControl || {};
  }
  const nextMap: Record<string, Record<string, MarketControlEntry>> = {
    ...(marketControl || {}),
  };
  const nextCity: Record<string, MarketControlEntry> = {
    ...(nextMap[cityId] || {}),
  };

  for (const cid of commodities) {
    if (!COMMODITY_MAP[cid]) continue;
    const shares = { ...(nextCity[cid]?.shares || {}) };
    const victimShare = safeNonNeg(shares[victimId]);
    if (victimShare > 0) {
      shares[victimId] = Math.max(0, victimShare - MONOPOLY_CONFIG.sabotageVictimDrop);
    }
    shares[attackerId] = Math.min(
      100,
      safeNonNeg(shares[attackerId]) + MONOPOLY_CONFIG.sabotageAttackerGain
    );
    nextCity[cid] = finalizeControlEntry(shares);
  }

  nextMap[cityId] = nextCity;
  return nextMap;
}

function buildPlayerPresenceSet(state: GameState): Set<string> {
  const presence = new Set<string>();
  for (const a of state.assets || []) {
    if (!a.mothballed && safeNonNeg(a.sealedDaysLeft) <= 0) {
      presence.add(`${a.cityId}:${a.commodityId}`);
    }
  }
  for (const [cityId, house] of Object.entries(state.stashHouses || {})) {
    for (const [cid, item] of Object.entries(house?.items || {})) {
      if (item && safeNonNeg(item.qty) > 0) {
        presence.add(`${cityId}:${cid}`);
      }
    }
  }
  return presence;
}

function buildTurfDonMap(rivals: CouncilRival[] | undefined): Map<string, CouncilRival> {
  const map = new Map<string, CouncilRival>();
  for (const r of rivals || []) {
    const home = r.homeCityId || r.cityId;
    for (const cid of r.specialtyCommodities || []) {
      map.set(`${home}:${cid}`, r);
    }
  }
  return map;
}

/** Pass 1 per city: updates & finalizes all shares + applies hostile rival counter-dumping. */
function advanceCityMarketShares(params: {
  city: City;
  items: Record<string, MarketControlEntry>;
  cityPolicy: CartelPricingPolicy;
  diff: DifficultyConfig;
  actorId: string;
  playerPresence: Set<string>;
  donByHomeComm: Map<string, CouncilRival>;
  counterDumpLogged: boolean;
}): {
  nextCity: Record<string, MarketControlEntry>;
  counterDumpLog: { type: PagerMessage['type']; ar: string; en: string } | null;
} {
  const { city, items, cityPolicy, diff, actorId, playerPresence, donByHomeComm } = params;
  const nextCity: Record<string, MarketControlEntry> = {};
  let counterDumpLog: { type: PagerMessage['type']; ar: string; en: string } | null = null;
  let alreadyLogged = params.counterDumpLogged;

  for (const [cid, entry] of Object.entries(items)) {
    const com = COMMODITY_MAP[cid];
    if (!com) continue;
    const shares = { ...entry.shares };
    const myShare = safeNonNeg(shares[actorId]);

    if (myShare > 0) {
      const hasLocalPresence = playerPresence.has(`${city.id}:${cid}`);
      shares[actorId] = hasLocalPresence
        ? Math.min(100, myShare + MONOPOLY_CONFIG.dailyMaintainedBoost)
        : Math.max(0, myShare - MONOPOLY_CONFIG.dailyIdleDecay);

      const turfDon = donByHomeComm.get(`${city.id}:${cid}`);
      if (
        turfDon &&
        turfDon.id !== actorId &&
        safeNonNeg(turfDon.disruptedDaysLeft) <= 0 &&
        safeFinite(turfDon.relation, 0) < MONOPOLY_CONFIG.counterDumpHostileRelationCutoff &&
        cityPolicy === 'squeeze' &&
        shares[actorId] >= MONOPOLY_CONFIG.dominantThreshold
      ) {
        const pushDrop = Math.max(
          MONOPOLY_CONFIG.counterDumpMinDrop,
          Math.round(MONOPOLY_CONFIG.counterDumpBaseDrop * diff.warAggressionMult)
        );
        const pushGain = Math.max(
          MONOPOLY_CONFIG.counterDumpMinGain,
          Math.round(MONOPOLY_CONFIG.counterDumpBaseGain * diff.warAggressionMult)
        );
        shares[actorId] = Math.max(0, shares[actorId] - pushDrop);
        shares[turfDon.id] = Math.min(100, safeNonNeg(shares[turfDon.id]) + pushGain);
        if (!alreadyLogged) {
          alreadyLogged = true;
          counterDumpLog = {
            type: 'rival',
            ar: `حرب أسعار مضادة! قام ${turfDon.nameAr} بإغراق ${city.nameAr} لكسر ضغطك الاحتكاري على ${com.nameAr} (-${pushDrop}% حصة).`,
            en: `Rival Counter-Dumping! ${turfDon.nameEn} flooded ${city.nameEn} to push back your ${com.nameEn} squeeze (-${pushDrop}% share).`,
          };
        }
      }
    }

    const finalized = finalizeControlEntry(shares);
    if (Object.keys(finalized.shares).length > 0) {
      nextCity[cid] = finalized;
    }
  }

  return { nextCity, counterDumpLog };
}

/** Pass 2 per city: computes street skim & squeeze scrutiny from finalized city shares (zero stale state). */
function computeCityMonopolyYield(
  city: City,
  nextCity: Record<string, MarketControlEntry>,
  cityPolicy: CartelPricingPolicy,
  diff: DifficultyConfig,
  actorId: string
): { skimCash: number; heatDelta: number; wpDelta: number } {
  let skimCash = 0;
  let heatDelta = 0;
  let wpDelta = 0;

  for (const [cid, finalized] of Object.entries(nextCity)) {
    const com = COMMODITY_MAP[cid];
    if (!com) continue;
    const finalMyShare = safeNonNeg(finalized.shares[actorId]);
    if (finalMyShare < MONOPOLY_CONFIG.monopolyThreshold) continue;

    const catLock = isCategoryLockedInCityEntries(nextCity, com.category, actorId);
    const baseSkim = Math.round(
      city.marketCapacity * Math.sqrt(com.basePrice) * MONOPOLY_CONFIG.skimBaseFactor
    );
    const skim = clamp(
      Math.round(baseSkim * (catLock ? MONOPOLY_CONFIG.skimCatLockMult : 1.0)),
      MONOPOLY_CONFIG.skimMinPerMonopoly,
      MONOPOLY_CONFIG.dailyMaxSkimPerMonopoly
    );
    skimCash += skim;

    if (cityPolicy === 'squeeze') {
      heatDelta = roundTo(heatDelta + MONOPOLY_CONFIG.squeezeScrutinyHeatPerSite * diff.heatGainMult, 1);
      wpDelta += Math.round(MONOPOLY_CONFIG.squeezeScrutinyWpPerSite * diff.wantedGainMult);
    }
  }

  return { skimCash, heatDelta, wpDelta };
}

export function processDailyMonopolyTick(
  state: GameState,
  actorId: string = 'player'
): {
  nextMarketControl: Record<string, Record<string, MarketControlEntry>>;
  streetSkimDirtyCash: number;
  scrutinyHeatDelta: number;
  scrutinyWpDelta: number;
  logs: { type: PagerMessage['type']; ar: string; en: string }[];
} {
  const mc = normalizeMarketControl(state.marketControl, state.rivals);
  const diff = getDifficultyConfig(state.difficulty);
  const nextMap: Record<string, Record<string, MarketControlEntry>> = {};
  const logs: { type: PagerMessage['type']; ar: string; en: string }[] = [];

  let streetSkimDirtyCash = 0;
  let scrutinyHeatDelta = 0;
  let scrutinyWpDelta = 0;
  let counterDumpLogged = false;

  const playerPresence = buildPlayerPresenceSet(state);
  const donByHomeComm = buildTurfDonMap(state.rivals);
  const maxHeatCap = roundTo(MONOPOLY_CONFIG.squeezeScrutinyHeatCap * diff.heatGainMult, 1);
  const maxWpCap = Math.round(MONOPOLY_CONFIG.squeezeScrutinyWpCap * diff.wantedGainMult);

  for (const [cityId, items] of Object.entries(mc)) {
    const city = CITY_MAP[cityId];
    if (!city) continue;
    const cityPolicy = getEffectiveCartelPolicy(state, cityId);

    const { nextCity, counterDumpLog } = advanceCityMarketShares({
      city,
      items,
      cityPolicy,
      diff,
      actorId,
      playerPresence,
      donByHomeComm,
      counterDumpLogged,
    });
    if (counterDumpLog) {
      counterDumpLogged = true;
      logs.push(counterDumpLog);
    }
    if (Object.keys(nextCity).length > 0) {
      nextMap[cityId] = nextCity;
    }

    const yieldRes = computeCityMonopolyYield(city, nextCity, cityPolicy, diff, actorId);
    streetSkimDirtyCash = Math.min(
      MONOPOLY_CONFIG.dailyMaxTotalSkim,
      streetSkimDirtyCash + yieldRes.skimCash
    );
    scrutinyHeatDelta = Math.min(maxHeatCap, roundTo(scrutinyHeatDelta + yieldRes.heatDelta, 1));
    scrutinyWpDelta = Math.min(maxWpCap, scrutinyWpDelta + yieldRes.wpDelta);
  }

  return {
    nextMarketControl: nextMap,
    streetSkimDirtyCash,
    scrutinyHeatDelta,
    scrutinyWpDelta,
    logs,
  };
}
