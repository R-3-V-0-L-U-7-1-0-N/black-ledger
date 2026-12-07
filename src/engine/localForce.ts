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
import { CombatRankId, GameState, ProductionAsset, WeaponId } from './types';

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

const COMBAT_DEDUCTION_ORDER: readonly CombatRankId[] = [
  'soldiers',
  'sicarios',
  'militia',
  'specops',
];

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
 * Pure helper: deducts remote facility garrisons (lowest ranks first) from total combat units
 * to yield the exact combat roster physically present in `state.cityId`.
 */
export function computeLocalCombatUnits(state: GameState): {
  localCombat: Record<CombatRankId, number>;
  localFighters: number;
  remoteGarrison: number;
} {
  const norm = normalizeGangState(state.gang);
  let remoteLeft = (state.assets || []).reduce(
    (sum, a) => (a.cityId !== state.cityId ? sum + safeNonNegInt(a.garrison) : sum),
    0
  );
  const remoteGarrison = remoteLeft;
  const localCombat: Record<CombatRankId, number> = { ...norm.combatUnits };

  for (const rId of COMBAT_DEDUCTION_ORDER) {
    if (remoteLeft <= 0) break;
    const avail = safeNonNegInt(localCombat[rId]);
    const take = Math.min(remoteLeft, avail);
    localCombat[rId] = Math.max(0, avail - take);
    remoteLeft -= take;
  }

  const localFighters = COMBAT_DEDUCTION_ORDER.reduce(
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
 * Pure invariant guard: clamps facility garrisons sequentially so total assigned guards
 * can NEVER exceed `maxEnforcers` (eliminates GARRISON_OVERFLOW duplication).
 */
export function clampGarrisonAllocations(
  assets: ProductionAsset[] | undefined,
  maxEnforcers: number
): ProductionAsset[] {
  let pool = safeNonNegInt(maxEnforcers);
  return (assets || []).map((a) => {
    const cur = safeNonNegInt(a.garrison);
    const keep = Math.min(cur, pool);
    pool = Math.max(0, pool - keep);
    return keep === a.garrison ? a : { ...a, garrison: keep };
  });
}
