import { CITY_MAP } from '../data/cities';
import {
  CARGO_UPGRADES,
  COMBAT_RANKS,
  ENFORCER_TIERS,
  WEAPON_CATALOG,
  WEAPON_MAP,
  normalizeGangState,
} from '../data/upgrades';
import { clamp, safeNonNeg, safeNonNegInt } from './mathGuards';
import { CombatRankId, GameState, GangState, ProductionAsset, WeaponId } from './types';

/** Single Source of Truth for local weapon readiness, condition scaling & firepower math. */
export const LOCAL_FORCE_CONSTANTS = {
  jammedConditionMax: 10,
  pristineConditionMin: 75,
  wornConditionMin: 40,
  wornConditionSpan: 35,
  wornConditionBaseMult: 0.65,
  wornConditionBonusSpan: 0.35,
  damagedConditionMult: 0.42,
  unarmedFighterPowerScale: 0.72,
  threatWeaponBonusScale: 0.45,
} as const;

export const COMBAT_RANK_ORDER: readonly CombatRankId[] = [
  'soldiers',
  'sicarios',
  'militia',
  'specops',
];

export function createEmptyGarrisonUnits(): Record<CombatRankId, number> {
  return { soldiers: 0, sicarios: 0, militia: 0, specops: 0 };
}

export function sumGarrisonUnits(units?: Partial<Record<CombatRankId, number>> | null): number {
  if (!units) return 0;
  return COMBAT_RANK_ORDER.reduce((sum, id) => sum + safeNonNegInt(units[id]), 0);
}

/**
 * True only when `asset.garrisonUnits` exists AND its sum matches `asset.garrison`.
 * Prevents stale zeroed `garrisonUnits` from masking direct `garrison` mutations in legacy saves or fixtures.
 */
export function hasSyncedGarrisonUnits(
  asset: Pick<ProductionAsset, 'garrison' | 'garrisonUnits'>
): boolean {
  if (!asset.garrisonUnits) return false;
  return sumGarrisonUnits(asset.garrisonUnits) === safeNonNegInt(asset.garrison);
}

/**
 * Resolves an asset's per-rank garrison roster.
 * - If `asset.garrisonUnits` is explicitly synced with `asset.garrison`, returns its sanitized per-rank counts.
 * - For legacy/fixture assets where `garrison` was set directly without updating `garrisonUnits`, allocates
 *   lowest-rank-first from `fallbackPool` (or places into `soldiers` if no pool is supplied).
 */
export function resolveAssetGarrisonUnits(
  asset: Pick<ProductionAsset, 'garrison' | 'garrisonUnits'>,
  fallbackPool?: Partial<Record<CombatRankId, number>>
): Record<CombatRankId, number> {
  const out = createEmptyGarrisonUnits();
  if (hasSyncedGarrisonUnits(asset) && asset.garrisonUnits) {
    for (const id of COMBAT_RANK_ORDER) {
      out[id] = safeNonNegInt(asset.garrisonUnits[id]);
    }
    return out;
  }

  let rem = safeNonNegInt(asset.garrison);
  if (rem <= 0) return out;

  if (fallbackPool) {
    for (const id of COMBAT_RANK_ORDER) {
      if (rem <= 0) break;
      const avail = safeNonNegInt(fallbackPool[id]);
      const take = Math.min(rem, avail);
      out[id] = take;
      rem -= take;
    }
  }
  if (rem > 0) {
    out.soldiers += rem;
  }
  return out;
}

/** Deducts casualties from an asset's actual stationed ranks (lowest present rank first). */
export function deductGarrisonCasualties(
  units: Record<CombatRankId, number>,
  lostCount: number
): {
  nextUnits: Record<CombatRankId, number>;
  lostByRank: Record<CombatRankId, number>;
  actualLost: number;
} {
  const nextUnits: Record<CombatRankId, number> = { ...units };
  const lostByRank = createEmptyGarrisonUnits();
  let rem = safeNonNegInt(lostCount);
  let actualLost = 0;

  for (const id of COMBAT_RANK_ORDER) {
    if (rem <= 0) break;
    const avail = safeNonNegInt(nextUnits[id]);
    const take = Math.min(rem, avail);
    if (take > 0) {
      nextUnits[id] = avail - take;
      lostByRank[id] = take;
      rem -= take;
      actualLost += take;
    }
  }
  return { nextUnits, lostByRank, actualLost };
}

/** Deducts exact per-rank casualties from `gang.combatUnits` while keeping totals strictly synced. */
export function deductCombatUnitsByRank(
  gang: GangState,
  lostByRank: Partial<Record<CombatRankId, number>>
): Required<GangState> {
  const norm = normalizeGangState(gang);
  const nextCombat: Record<CombatRankId, number> = { ...norm.combatUnits };
  let overflow = 0;

  for (const id of COMBAT_RANK_ORDER) {
    const loss = safeNonNegInt(lostByRank[id]);
    if (loss <= 0) continue;
    const take = Math.min(loss, nextCombat[id]);
    nextCombat[id] -= take;
    overflow += loss - take;
  }
  if (overflow > 0) {
    for (const id of COMBAT_RANK_ORDER) {
      if (overflow <= 0) break;
      const take = Math.min(overflow, nextCombat[id]);
      nextCombat[id] -= take;
      overflow -= take;
    }
  }

  return normalizeGangState({
    ...norm,
    combatUnits: nextCombat,
  });
}

/** Returns the combat effectiveness multiplier (`0.42..1.00`) for a weapon's condition (`0..100`). */
export function getWeaponConditionMultiplier(condition: number): number {
  const c = LOCAL_FORCE_CONSTANTS;
  const cond = clamp(condition, 0, 100);
  if (cond >= c.pristineConditionMin) return 1.0;
  if (cond >= c.wornConditionMin) {
    return (
      c.wornConditionBaseMult +
      ((cond - c.wornConditionMin) / c.wornConditionSpan) * c.wornConditionBonusSpan
    );
  }
  return c.damagedConditionMult;
}

/** True when heavy (non-portable) weapons can be deployed in the player's current city. */
export function canDeployHeavyWeapons(state: GameState): boolean {
  const cityCfg = CITY_MAP[state.cityId];
  return (
    !cityCfg?.isInternational ||
    (CARGO_UPGRADES[state.cargoLevel]?.allowsHeavyWeaponTransit ?? false)
  );
}

/**
 * Pure helper: deducts exact remote facility garrisons (per-rank when assigned, lowest-rank-first for legacy)
 * from total combat units to yield the exact combat roster physically present in `state.cityId`.
 */
export function computeLocalCombatUnits(state: GameState): {
  localCombat: Record<CombatRankId, number>;
  localFighters: number;
  remoteGarrison: number;
} {
  const norm = normalizeGangState(state.gang);
  const localCombat: Record<CombatRankId, number> = { ...norm.combatUnits };
  let remoteGarrison = 0;
  let legacyRemoteLeft = 0;

  for (const a of state.assets || []) {
    if (a.cityId === state.cityId) continue;
    if (hasSyncedGarrisonUnits(a) && a.garrisonUnits) {
      for (const rId of COMBAT_RANK_ORDER) {
        const assigned = safeNonNegInt(a.garrisonUnits[rId]);
        if (assigned <= 0) continue;
        remoteGarrison += assigned;
        const take = Math.min(assigned, localCombat[rId]);
        localCombat[rId] -= take;
        legacyRemoteLeft += assigned - take;
      }
    } else {
      const g = safeNonNegInt(a.garrison);
      remoteGarrison += g;
      legacyRemoteLeft += g;
    }
  }

  for (const rId of COMBAT_RANK_ORDER) {
    if (legacyRemoteLeft <= 0) break;
    const avail = safeNonNegInt(localCombat[rId]);
    const take = Math.min(legacyRemoteLeft, avail);
    localCombat[rId] = Math.max(0, avail - take);
    legacyRemoteLeft -= take;
  }

  const localFighters = COMBAT_RANK_ORDER.reduce(
    (sum, rId) => sum + safeNonNegInt(localCombat[rId]),
    0
  );
  return { localCombat, localFighters, remoteGarrison };
}

/**
 * Single Source of Truth for active local raid-deterrence firepower (1:1 top-down weapon pairing).
 * Shared by heatOps.ts (tonightRaidChancePct) and combat.ts (computeCombatDeployment).
 */
export function computeActiveLocalFirepower(state: GameState): number {
  const norm = normalizeGangState(state.gang);
  const canUseHeavy = canDeployHeavyWeapons(state);
  const divisionMult = ENFORCER_TIERS[norm.enforcerTier - 1]?.multiplier ?? 1.0;

  const readyPools: { id: WeaponId; remaining: number; condMult: number }[] = [];
  for (const w of [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower)) {
    const st = norm.arsenal[w.id];
    if (
      !st ||
      st.qty <= 0 ||
      (!w.portable && !canUseHeavy) ||
      st.condition <= LOCAL_FORCE_CONSTANTS.jammedConditionMax
    ) {
      continue;
    }
    const readyCount = Math.min(
      safeNonNegInt(st.qty),
      Math.floor(safeNonNeg(st.ammo) / Math.max(1, w.ammoPerFight))
    );
    if (readyCount > 0) {
      readyPools.push({
        id: w.id,
        remaining: readyCount,
        condMult: getWeaponConditionMultiplier(st.condition),
      });
    }
  }

  const { localCombat } = computeLocalCombatUnits(state);
  let rawFp = 0;
  for (const rank of [...COMBAT_RANKS].sort((a, b) => b.rankLevel - a.rankLevel)) {
    let left = safeNonNegInt(localCombat[rank.id]);
    if (left <= 0) continue;
    for (const pool of readyPools) {
      if (left <= 0) break;
      if (pool.remaining <= 0) continue;
      const take = Math.min(left, pool.remaining);
      const wCfg = WEAPON_MAP[pool.id];
      rawFp +=
        take *
        (rank.baseFirepower + wCfg.firepower * pool.condMult * rank.weaponSynergy) *
        divisionMult;
      left -= take;
      pool.remaining -= take;
    }
    if (left > 0) {
      rawFp +=
        left *
        rank.baseFirepower *
        LOCAL_FORCE_CONSTANTS.unarmedFighterPowerScale *
        divisionMult;
    }
  }
  return Math.round(rawFp);
}

/**
 * Total Syndicate Firepower across ALL combat units (including stationed garrisons & heavy arsenal)
 * regardless of the player's current travel city. Used for Vassal loyalty/ambition comparison (MAFIA-03).
 */
export function computeTotalSyndicateFirepower(state: GameState): number {
  const norm = normalizeGangState(state.gang);
  const divisionMult = ENFORCER_TIERS[norm.enforcerTier - 1]?.multiplier ?? 1.0;

  const readyPools: { id: WeaponId; remaining: number; condMult: number }[] = [];
  for (const w of [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower)) {
    const st = norm.arsenal[w.id];
    if (!st || st.qty <= 0 || st.condition <= LOCAL_FORCE_CONSTANTS.jammedConditionMax) continue;
    const readyCount = Math.min(
      safeNonNegInt(st.qty),
      Math.floor(safeNonNeg(st.ammo) / Math.max(1, w.ammoPerFight))
    );
    if (readyCount > 0) {
      readyPools.push({
        id: w.id,
        remaining: readyCount,
        condMult: getWeaponConditionMultiplier(st.condition),
      });
    }
  }

  let rawFp = 0;
  for (const rank of [...COMBAT_RANKS].sort((a, b) => b.rankLevel - a.rankLevel)) {
    let left = safeNonNegInt(norm.combatUnits[rank.id]);
    if (left <= 0) continue;
    for (const pool of readyPools) {
      if (left <= 0) break;
      if (pool.remaining <= 0) continue;
      const take = Math.min(left, pool.remaining);
      const wCfg = WEAPON_MAP[pool.id];
      rawFp +=
        take *
        (rank.baseFirepower + wCfg.firepower * pool.condMult * rank.weaponSynergy) *
        divisionMult;
      left -= take;
      pool.remaining -= take;
    }
    if (left > 0) {
      rawFp +=
        left *
        rank.baseFirepower *
        LOCAL_FORCE_CONSTANTS.unarmedFighterPowerScale *
        divisionMult;
    }
  }
  return Math.round(rawFp);
}

/**
 * Single Source of Truth for local syndicate intimidation power used by Law Direct Threats.
 * Excludes remote garrisons & HQ-locked heavy guns and caps weapon slots 1:1 to local fighters.
 */
export function computeSyndicateThreatPower(state: GameState): number {
  const norm = normalizeGangState(state.gang);
  if (norm.enforcers <= 0) return 0;

  const canUseHeavy = canDeployHeavyWeapons(state);
  const { localCombat, localFighters } = computeLocalCombatUnits(state);
  if (localFighters <= 0) return 0;

  let fighterPower = 0;
  for (const r of COMBAT_RANKS) {
    fighterPower += safeNonNegInt(localCombat[r.id]) * r.baseFirepower;
  }

  let weaponBonus = 0;
  let slotsLeft = localFighters;
  for (const w of [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower)) {
    if (slotsLeft <= 0) break;
    if (!w.portable && !canUseHeavy) continue;
    const stock = norm.arsenal?.[w.id];
    const cond = stock?.condition ?? 100;
    if (!stock || stock.qty <= 0 || cond <= LOCAL_FORCE_CONSTANTS.jammedConditionMax) continue;
    const ammoSupported = Math.floor(safeNonNeg(stock.ammo) / Math.max(1, w.ammoPerFight));
    const readyCount = Math.min(safeNonNegInt(stock.qty), ammoSupported, slotsLeft);
    if (readyCount <= 0) continue;
    weaponBonus +=
      readyCount *
      w.firepower *
      getWeaponConditionMultiplier(cond) *
      LOCAL_FORCE_CONSTANTS.threatWeaponBonusScale;
    slotsLeft -= readyCount;
  }
  return Math.round(fighterPower + weaponBonus);
}

/**
 * Pure invariant guard: clamps facility garrisons sequentially (per-rank when `combatUnits` is supplied,
 * or total-capped otherwise) so total & per-rank assigned guards can NEVER exceed owned combat units.
 */
export function clampGarrisonAllocations(
  assets: ProductionAsset[] | undefined,
  maxEnforcers: number,
  combatUnits?: Record<CombatRankId, number>
): ProductionAsset[] {
  if (combatUnits) {
    const remByRank: Record<CombatRankId, number> = {
      soldiers: safeNonNegInt(combatUnits.soldiers),
      sicarios: safeNonNegInt(combatUnits.sicarios),
      militia: safeNonNegInt(combatUnits.militia),
      specops: safeNonNegInt(combatUnits.specops),
    };
    return (assets || []).map((a) => {
      const resolved = resolveAssetGarrisonUnits(a, remByRank);
      const nextUnits = createEmptyGarrisonUnits();
      let total = 0;
      for (const id of COMBAT_RANK_ORDER) {
        const keep = Math.min(resolved[id], remByRank[id]);
        nextUnits[id] = keep;
        remByRank[id] -= keep;
        total += keep;
      }
      return { ...a, garrison: total, garrisonUnits: nextUnits };
    });
  }

  let pool = safeNonNegInt(maxEnforcers);
  return (assets || []).map((a) => {
    const synced = hasSyncedGarrisonUnits(a);
    const cur = synced ? sumGarrisonUnits(a.garrisonUnits) : safeNonNegInt(a.garrison);
    const keep = Math.min(cur, pool);
    pool = Math.max(0, pool - keep);
    if (!synced) {
      return keep === a.garrison ? a : { ...a, garrison: keep };
    }
    const trim = Math.max(0, cur - keep);
    const { nextUnits } = trim > 0
      ? deductGarrisonCasualties(resolveAssetGarrisonUnits(a), trim)
      : { nextUnits: resolveAssetGarrisonUnits(a) };
    return { ...a, garrison: keep, garrisonUnits: nextUnits };
  });
}
