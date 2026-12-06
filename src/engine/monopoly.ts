import { ASSET_BLUEPRINT_MAP } from '../data/assets';
import { CITY_MAP } from '../data/cities';
import { COMMODITIES, COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { getModeConfig } from '../data/modes';
import {
  CartelPricingPolicy,
  CommodityCategory,
  CouncilRival,
  GameState,
  MarketControlEntry,
  PagerMessage,
  CouncilState,
  PhysicalSupplyProfile,
  ProductionAsset,
} from './types';

export const MONOPOLY_CONFIG = {
  dominantThreshold: 50,
  monopolyThreshold: 75,
  artisanalBaselineFloor: 0.25,
  sourceBottleneckPriceBonus: 0.1,
  monopolySqueezeMult: 1.22,
  categoryLockSqueezeBonus: 0.08,
  undercutShareMult: 1.75,
  dailyMaintainedBoost: 2,
  dailyIdleDecay: 3,
  dailyMaxSkimPerMonopoly: 6_500,
  dailyMaxTotalSkim: 25_000,
  squeezeScrutinyHeatPerSite: 1.5,
  squeezeScrutinyHeatCap: 4.5,
  squeezeScrutinyWpPerSite: 12,
  squeezeScrutinyWpCap: 36,
  sabotageVictimDrop: 22,
  sabotageAttackerGain: 14,
} as const;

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
      const startShare = i === 0 ? 46 : 38;
      existing[r.id] = Math.min(48, (existing[r.id] ?? 0) + startShare);
      map[home][cid] = finalizeControlEntry(existing);
    }
  }
  return map;
}

function finalizeControlEntry(rawShares: Record<string, number>): MarketControlEntry {
  const cleaned: Record<string, number> = {};
  let total = 0;
  for (const [aid, val] of Object.entries(rawShares || {})) {
    if (!aid || !Number.isFinite(val) || val < 0.5) continue;
    const clamped = Math.max(0, Math.min(100, Math.round(val * 10) / 10));
    if (clamped >= 0.5) {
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
  if (override === 'undercut' || override === 'balanced' || override === 'squeeze') {
    return override;
  }
  return state.cartelPolicy || 'balanced';
}

export function setCityCartelPolicy(
  state: GameState,
  cityId: string,
  policy: CartelPricingPolicy
): GameState {
  if (
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending ||
    !CITY_MAP[cityId]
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
  return Math.round((state.marketControl?.[cityId]?.[commodityId]?.shares?.[actorId] ?? 0) * 10) / 10;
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
  const share = entry.shares[entry.controllerId] ?? 0;
  return {
    controllerId: entry.controllerId,
    share,
    isDominant: share >= MONOPOLY_CONFIG.dominantThreshold,
    isMonopoly: share >= MONOPOLY_CONFIG.monopolyThreshold,
  };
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
  const cityEntries = state.marketControl?.[cityId];
  if (!cityEntries) return false;
  const countsByActor: Record<string, number> = {};
  for (const c of COMMODITIES) {
    if (c.category !== category) continue;
    const entry = cityEntries[c.id];
    if (!entry) continue;
    for (const [aid, sh] of Object.entries(entry.shares)) {
      if (actorId && aid !== actorId) continue;
      if (sh >= MONOPOLY_CONFIG.monopolyThreshold) {
        countsByActor[aid] = (countsByActor[aid] ?? 0) + 1;
        if (countsByActor[aid] >= 2) return true;
      }
    }
  }
  return false;
}

export function getLockedCategoriesInCity(
  state: Pick<GameState, 'marketControl'>,
  cityId: string
): Set<string> {
  const locked = new Set<string>();
  const cats: CommodityCategory[] = [
    'cannabis',
    'pharma',
    'hallucinogens',
    'stimulants',
    'depressants',
  ];
  for (const cat of cats) {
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
        (entry.shares[entry.controllerId] ?? 0) >= MONOPOLY_CONFIG.monopolyThreshold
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

  if (policy === 'undercut') {
    return { mult: 0.9, policy, isMonopoly, categoryLocked };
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
    if (thirstVal >= 40) {
      return { mult: categoryLocked ? 1.2 : 1.15, policy, isMonopoly, categoryLocked };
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
    const tierPower = 0.8 + a.tier * 0.45;
    const isActive = !a.mothballed && a.sealedDaysLeft <= 0 && !ownerDisrupted;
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
    const isDisrupted = (don.disruptedDaysLeft ?? 0) > 0;
    for (const a of don.assets || []) {
      ingestAsset(a, isDisrupted);
    }
  }
  for (const crew of Object.values(state.syndicateWorld.risingCrews || {})) {
    const isDisrupted = (crew.disruptedDaysLeft ?? 0) > 0;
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

    const baselineRef = Math.max(1.25, tw * 0.85);
    const industrialRatio = aw / baselineRef;
    const supplyIndex = Math.max(
      MONOPOLY_CONFIG.artisanalBaselineFloor,
      Math.min(1.45, Number((0.25 + 0.75 * industrialRatio).toFixed(2)))
    );

    const stockMult = Math.max(0.35, Math.min(1.35, Number((0.25 + supplyIndex * 0.75).toFixed(2))));
    const priceMult =
      supplyIndex < 1.0
        ? Math.min(1.28, Number((1 + (1 - supplyIndex) * 0.36).toFixed(3)))
        : Math.max(0.88, Number((1 - (supplyIndex - 1) * 0.24).toFixed(3)));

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
      (entry.shares[entry.controllerId] ?? 0) >= MONOPOLY_CONFIG.dominantThreshold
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
  if (!CITY_MAP[cityId] || !COMMODITY_MAP[commodityId] || !Number.isFinite(rawGain) || rawGain <= 0) {
    return marketControl || {};
  }
  const prevCity = marketControl?.[cityId] || {};
  const prevShares = { ...(prevCity[commodityId]?.shares || {}) };
  const curVal = prevShares[actorId] ?? 0;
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
  if (!CITY_MAP[cityId]) return marketControl || {};
  const nextMap: Record<string, Record<string, MarketControlEntry>> = {
    ...(marketControl || {}),
  };
  const nextCity: Record<string, MarketControlEntry> = {
    ...(nextMap[cityId] || {}),
  };

  for (const cid of commodities) {
    if (!COMMODITY_MAP[cid]) continue;
    const shares = { ...(nextCity[cid]?.shares || {}) };
    if (shares[victimId]) {
      shares[victimId] = Math.max(0, shares[victimId] - MONOPOLY_CONFIG.sabotageVictimDrop);
    }
    shares[attackerId] = Math.min(100, (shares[attackerId] ?? 0) + MONOPOLY_CONFIG.sabotageAttackerGain);
    nextCity[cid] = finalizeControlEntry(shares);
  }

  nextMap[cityId] = nextCity;
  return nextMap;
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
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const nextMap: Record<string, Record<string, MarketControlEntry>> = {};
  const logs: { type: PagerMessage['type']; ar: string; en: string }[] = [];

  let streetSkimDirtyCash = 0;
  let scrutinyHeatDelta = 0;
  let scrutinyWpDelta = 0;
  let counterDumpLogged = false;

  const playerPresence = new Set<string>();
  for (const a of state.assets || []) {
    if (!a.mothballed && a.sealedDaysLeft <= 0) {
      playerPresence.add(`${a.cityId}:${a.commodityId}`);
    }
  }
  for (const [cityId, house] of Object.entries(state.stashHouses || {})) {
    for (const [cid, item] of Object.entries(house?.items || {})) {
      if (item && item.qty > 0) {
        playerPresence.add(`${cityId}:${cid}`);
      }
    }
  }

  const donByHomeComm = new Map<string, CouncilRival>();
  for (const r of state.rivals || []) {
    const home = r.homeCityId || r.cityId;
    for (const cid of r.specialtyCommodities || []) {
      donByHomeComm.set(`${home}:${cid}`, r);
    }
  }

  for (const [cityId, items] of Object.entries(mc)) {
    const city = CITY_MAP[cityId];
    if (!city) continue;
    const cityPolicy = getEffectiveCartelPolicy(state, cityId);
    const nextCity: Record<string, MarketControlEntry> = {};

    for (const [cid, entry] of Object.entries(items)) {
      const com = COMMODITY_MAP[cid];
      if (!com) continue;
      const shares = { ...entry.shares };

      const myShare = shares[actorId] ?? 0;
      if (myShare > 0) {
        const hasLocalPresence = playerPresence.has(`${cityId}:${cid}`);
        if (hasLocalPresence) {
          shares[actorId] = Math.min(100, myShare + MONOPOLY_CONFIG.dailyMaintainedBoost);
        } else {
          shares[actorId] = Math.max(0, myShare - MONOPOLY_CONFIG.dailyIdleDecay);
        }

        const turfDon = donByHomeComm.get(`${cityId}:${cid}`);
        if (
          turfDon &&
          turfDon.id !== actorId &&
          (turfDon.disruptedDaysLeft ?? 0) <= 0 &&
          turfDon.relation < 40 &&
          cityPolicy === 'squeeze' &&
          shares[actorId] >= MONOPOLY_CONFIG.dominantThreshold
        ) {
          const pushDrop = Math.max(3, Math.round(5 * diff.warAggressionMult));
          const pushGain = Math.max(2, Math.round(4 * diff.warAggressionMult));
          shares[actorId] = Math.max(0, shares[actorId] - pushDrop);
          shares[turfDon.id] = Math.min(100, (shares[turfDon.id] ?? 0) + pushGain);
          if (!counterDumpLogged) {
            counterDumpLogged = true;
            logs.push({
              type: 'rival',
              ar: `حرب أسعار مضادة! قام ${turfDon.nameAr} بإغراق ${city.nameAr} لكسر ضغطك الاحتكاري على ${com.nameAr} (-5% حصة).`,
              en: `Rival Counter-Dumping! ${turfDon.nameEn} flooded ${city.nameEn} to push back your ${com.nameEn} squeeze (-5% share).`,
            });
          }
        }
      }

      const finalized = finalizeControlEntry(shares);
      if (Object.keys(finalized.shares).length > 0) {
        nextCity[cid] = finalized;
      }

      const finalMyShare = finalized.shares[actorId] ?? 0;
      if (finalMyShare >= MONOPOLY_CONFIG.monopolyThreshold) {
        const catLock = isCategoryLockedInCity(state, cityId, com.category, actorId);
        const baseSkim = Math.round(city.marketCapacity * Math.sqrt(com.basePrice) * 0.42);
        const skim = Math.min(
          MONOPOLY_CONFIG.dailyMaxSkimPerMonopoly,
          Math.max(400, Math.round(baseSkim * (catLock ? 1.25 : 1.0)))
        );
        streetSkimDirtyCash = Math.min(
          MONOPOLY_CONFIG.dailyMaxTotalSkim,
          streetSkimDirtyCash + skim
        );

        if (cityPolicy === 'squeeze') {
          scrutinyHeatDelta = Math.min(
            Math.round(MONOPOLY_CONFIG.squeezeScrutinyHeatCap * diff.heatGainMult * 10) / 10,
            Math.round((scrutinyHeatDelta + MONOPOLY_CONFIG.squeezeScrutinyHeatPerSite * diff.heatGainMult) * 10) / 10
          );
          scrutinyWpDelta = Math.min(
            Math.round(MONOPOLY_CONFIG.squeezeScrutinyWpCap * diff.wantedGainMult),
            scrutinyWpDelta + Math.round(MONOPOLY_CONFIG.squeezeScrutinyWpPerSite * diff.wantedGainMult)
          );
        }
      }
    }

    if (Object.keys(nextCity).length > 0) {
      nextMap[cityId] = nextCity;
    }
  }

  return {
    nextMarketControl: nextMap,
    streetSkimDirtyCash,
    scrutinyHeatDelta,
    scrutinyWpDelta,
    logs,
  };
}
