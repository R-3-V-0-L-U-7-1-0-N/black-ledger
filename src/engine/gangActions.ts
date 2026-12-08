import {
  AMMO_DEPOT_UPGRADES,
  ARMORY_UPGRADES,
  COMBAT_RANK_MAP,
  ENFORCER_TIERS,
  GANG_PRICES,
  LIQUIDATION_REFUND_RATE,
  RUNNER_RANK_MAP,
  RUNNER_TIERS,
  WEAPON_CATALOG,
  WEAPON_MAP,
  getAmmoSellValue,
  getMaxEnforcers,
  getMaxRunners,
  getTotalArsenalAmmo,
  getTotalArsenalWeapons,
  normalizeGangState,
} from '../data/upgrades';
import { getAvailableCombatUnitsByRank } from './assets';
import { isLayingLow } from './heatOps';
import { recordLedger } from './ledger';
import { getCargoCapacity, getCargoUsed, getNetWorth } from './market';
import {
  clamp,
  formatUsd,
  isActionCrisisLocked,
  roundTo,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import { getEffectiveGangBonusCost } from './reputation';
import { appendLog, checkBankruptcy, spendCash } from './turnCore';
import { CombatRankId, GameState, RunnerRankId, WeaponId } from './types';
import { getPlayerUnderworldAlignment } from './underworld';
import {
  getEffectiveAmmoRestockCost,
  getEffectiveWeaponBuyCost,
  getEffectiveWeaponMaintainCost,
  getEffectiveWeaponSellValue,
  getUnderworldWeaponBuyHeat,
} from './worldEvents';

export const GANG_ACTION_CONSTANTS = {
  minCombatHireCost: 500,
  minAmmoRestockCost: 20,
  starterAmmoFightMultiplier: 2,
  bulkRestockFightMultiplier: 3,
  loyaltyBonusGain: 20,
  dismissLoyaltyPenalty: 2,
  stepDownDoctrineLoyaltyPenalty: 3,
  fireSpecialistLoyaltyPenalty: 5,
} as const;

export type GangActionType =
  | 'hire_runner'
  | 'hire_enforcer'
  | `hire_combat:${CombatRankId}`
  | `dismiss_combat:${CombatRankId}`
  | `hire_runner_rank:${RunnerRankId}`
  | `dismiss_runner:${RunnerRankId}`
  | 'upgrade_runner_tier'
  | 'downgrade_runner_tier'
  | 'upgrade_enforcer_tier'
  | 'downgrade_enforcer_tier'
  | 'upgrade_armory'
  | 'downgrade_armory'
  | 'upgrade_ammo_depot'
  | 'downgrade_ammo_depot'
  | 'hire_driver'
  | 'fire_driver'
  | 'hire_lawyer'
  | 'fire_lawyer'
  | 'pay_bonus'
  | 'buy_light'
  | 'buy_medium'
  | 'buy_heavy'
  | `buy_weapon:${WeaponId}`
  | `sell_weapon:${WeaponId}`
  | `restock_ammo:${WeaponId}`
  | `sell_ammo:${WeaponId}`
  | `maintain_weapon:${WeaponId}`
  | 'restock_all_ammo'
  | 'maintain_all_weapons'
  | 'buy_safehouse'
  | 'sell_safehouse'
  | 'buy_passport'
  | 'buy_vehicle'
  | 'sell_vehicle';

const LEGACY_GANG_ACTION_ALIASES: Partial<Record<GangActionType, GangActionType>> = {
  hire_runner: 'hire_runner_rank:mules',
  hire_enforcer: 'hire_combat:soldiers',
  buy_light: 'buy_weapon:pistol_9mm',
  buy_medium: 'buy_weapon:smg_mp5',
  buy_heavy: 'buy_weapon:rifle_ak',
};

export function getArmoryDowngradeStatus(state: GameState): {
  eligible: boolean;
  refund: number;
  targetLevel: number;
  reasonAr: string;
  reasonEn: string;
} {
  const norm = normalizeGangState(state.gang);
  const curLvl = clamp(safeNonNegInt(norm.armoryLevel), 0, ARMORY_UPGRADES.length - 1);
  if (curLvl <= 0) {
    return { eligible: false, refund: 0, targetLevel: 0, reasonAr: '', reasonEn: '' };
  }
  const prevLvl = curLvl - 1;
  const cur = ARMORY_UPGRADES[curLvl];
  const prev = ARMORY_UPGRADES[prevLvl];
  const refund = Math.round(cur.cost * LIQUIDATION_REFUND_RATE);

  if (isActionCrisisLocked(state)) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: 'مغلق أثناء الأزمات أو الانتخابات.',
      reasonEn: 'Blocked during crisis or election.',
    };
  }

  const usedWeapons = getTotalArsenalWeapons(norm.arsenal);
  if (usedWeapons > prev.weaponCapacity) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `لديك ${usedWeapons} سلاح وسعة Lv.${prevLvl + 1} هي ${prev.weaponCapacity}. بِع الزيادة أولاً.`,
      reasonEn: `You own ${usedWeapons} guns; Armory Lv.${prevLvl + 1} holds ${prev.weaponCapacity}. Sell excess first.`,
    };
  }

  for (const w of WEAPON_CATALOG) {
    if ((norm.arsenal[w.id]?.qty ?? 0) > 0 && w.tier > prev.maxWeaponTier) {
      return {
        eligible: false,
        refund,
        targetLevel: prevLvl,
        reasonAr: `تملك ${w.nameAr} (T${w.tier}) ويتطلب مخزن Lv.${curLvl + 1}. بِعه أولاً.`,
        reasonEn: `You still own ${w.nameEn} (T${w.tier}). Sell high-tier guns first.`,
      };
    }
  }

  return { eligible: true, refund, targetLevel: prevLvl, reasonAr: '', reasonEn: '' };
}

export function getAmmoDepotDowngradeStatus(state: GameState): {
  eligible: boolean;
  refund: number;
  targetLevel: number;
  reasonAr: string;
  reasonEn: string;
} {
  const norm = normalizeGangState(state.gang);
  const curLvl = clamp(safeNonNegInt(norm.ammoDepotLevel), 0, AMMO_DEPOT_UPGRADES.length - 1);
  if (curLvl <= 0) {
    return { eligible: false, refund: 0, targetLevel: 0, reasonAr: '', reasonEn: '' };
  }
  const prevLvl = curLvl - 1;
  const cur = AMMO_DEPOT_UPGRADES[curLvl];
  const prev = AMMO_DEPOT_UPGRADES[prevLvl];
  const refund = Math.round(cur.cost * LIQUIDATION_REFUND_RATE);

  if (isActionCrisisLocked(state)) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: 'مغلق أثناء الأزمات أو الانتخابات.',
      reasonEn: 'Blocked during crisis or election.',
    };
  }

  const usedAmmo = getTotalArsenalAmmo(norm.arsenal);
  if (usedAmmo > prev.ammoCapacity) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `الذخيرة الحالية (${usedAmmo}) تتجاوز سعة Lv.${prevLvl + 1} (${prev.ammoCapacity}). بِع الفائض أولاً.`,
      reasonEn: `Current ammo (${usedAmmo}) exceeds Depot Lv.${prevLvl + 1} cap (${prev.ammoCapacity}). Sell excess first.`,
    };
  }

  return { eligible: true, refund, targetLevel: prevLvl, reasonAr: '', reasonEn: '' };
}

/** Sub-handler #1: Recruit & dismiss combat fighters and street runners. */
function handlePersonnelAction(
  state: GameState,
  norm: ReturnType<typeof normalizeGangState>,
  action: GangActionType
): GameState | null {
  const c = GANG_ACTION_CONSTANTS;
  const maxRunners = getMaxRunners(state.cargoLevel);
  const maxEnforcers = getMaxEnforcers(state.frontLevel);

  if (action.startsWith('hire_combat:')) {
    const rankId = action.slice('hire_combat:'.length) as CombatRankId;
    const cfg = COMBAT_RANK_MAP[rankId];
    if (!cfg || safeNonNegInt(state.frontLevel) < cfg.minFrontLevel || norm.enforcers >= maxEnforcers) {
      return state;
    }
    const uwDisc = getPlayerUnderworldAlignment(state).combatHireDiscount;
    const effectiveHireCost = Math.max(c.minCombatHireCost, Math.round(cfg.hireCost * (1 - uwDisc)));
    const paid = spendCash(state, effectiveHireCost, true);
    if (!paid) return state;

    const nextGang = normalizeGangState({
      ...norm,
      combatUnits: { ...norm.combatUnits, [rankId]: norm.combatUnits[rankId] + 1 },
    });
    return appendLog(
      { ...paid, gang: nextGang },
      'success',
      `تم تجنيد ${cfg.nameAr} (${nextGang.enforcers}/${maxEnforcers}).`,
      `Recruited ${cfg.nameEn} (${nextGang.enforcers}/${maxEnforcers}).`
    );
  }

  if (action.startsWith('hire_runner_rank:')) {
    const rankId = action.slice('hire_runner_rank:'.length) as RunnerRankId;
    const cfg = RUNNER_RANK_MAP[rankId];
    if (!cfg || safeNonNegInt(state.cargoLevel) < cfg.minCargoLevel || norm.runners >= maxRunners) {
      return state;
    }
    const paid = spendCash(state, cfg.hireCost, true);
    if (!paid) return state;

    const nextGang = normalizeGangState({
      ...norm,
      runnerUnits: { ...norm.runnerUnits, [rankId]: norm.runnerUnits[rankId] + 1 },
    });
    return appendLog(
      { ...paid, gang: nextGang },
      'success',
      `تم تجنيد ${cfg.nameAr} (${nextGang.runners}/${maxRunners}).`,
      `Recruited ${cfg.nameEn} (${nextGang.runners}/${maxRunners}).`
    );
  }

  if (action.startsWith('dismiss_combat:')) {
    const rankId = action.slice('dismiss_combat:'.length) as CombatRankId;
    const cfg = COMBAT_RANK_MAP[rankId];
    if (!cfg || norm.combatUnits[rankId] <= 0 || getAvailableCombatUnitsByRank(state)[rankId] <= 0) return state;

    const nextGang = normalizeGangState({
      ...norm,
      loyalty: Math.max(0, norm.loyalty - c.dismissLoyaltyPenalty),
      combatUnits: { ...norm.combatUnits, [rankId]: norm.combatUnits[rankId] - 1 },
    });
    return appendLog(
      { ...state, gang: nextGang },
      'info',
      `سرّحت عنصرًا من ${cfg.nameAr} (توقف الراتب اليومي، -${c.dismissLoyaltyPenalty} ولاء).`,
      `Dismissed 1 ${cfg.nameEn} (daily wage stopped, -${c.dismissLoyaltyPenalty} Loyalty).`
    );
  }

  if (action.startsWith('dismiss_runner:')) {
    const rankId = action.slice('dismiss_runner:'.length) as RunnerRankId;
    const cfg = RUNNER_RANK_MAP[rankId];
    if (!cfg || norm.runnerUnits[rankId] <= 0) return state;

    const candidateGang = normalizeGangState({
      ...norm,
      loyalty: Math.max(0, norm.loyalty - c.dismissLoyaltyPenalty),
      runnerUnits: { ...norm.runnerUnits, [rankId]: norm.runnerUnits[rankId] - 1 },
    });
    if (getCargoUsed(state.inventory) > getCargoCapacity({ ...state, gang: candidateGang })) {
      return state;
    }
    return appendLog(
      { ...state, gang: candidateGang },
      'info',
      `سرّحت عنصرًا من ${cfg.nameAr} (توقف الراتب اليومي، -${c.dismissLoyaltyPenalty} ولاء).`,
      `Dismissed 1 ${cfg.nameEn} (daily wage stopped, -${c.dismissLoyaltyPenalty} Loyalty).`
    );
  }

  return null;
}

/** Sub-handler #2: Division doctrine upgrades/step-downs & Armory/Ammo Depot upgrades/downgrades. */
function handleFacilityAndDoctrineAction(
  state: GameState,
  norm: ReturnType<typeof normalizeGangState>,
  action: GangActionType
): GameState | null {
  const c = GANG_ACTION_CONSTANTS;

  if (action === 'upgrade_runner_tier') {
    const nextTier = RUNNER_TIERS[norm.runnerTier];
    if (!nextTier) return state;
    const paid = spendCash(state, nextTier.cost, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, runnerTier: nextTier.tier }) },
      'success',
      `تمت ترقية عقيدة شبكة التوزيع إلى: ${nextTier.nameAr} (${nextTier.multiplier}x)!`,
      `Upgraded Distribution Division to Tier ${nextTier.tier}: ${nextTier.nameEn} (${nextTier.multiplier}x)!`
    );
  }

  if (action === 'upgrade_enforcer_tier') {
    const nextTier = ENFORCER_TIERS[norm.enforcerTier];
    if (!nextTier) return state;
    const paid = spendCash(state, nextTier.cost, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, enforcerTier: nextTier.tier }) },
      'success',
      `تمت ترقية عقيدة الجناح القتالي إلى: ${nextTier.nameAr} (${nextTier.multiplier}x قوة نارية)!`,
      `Upgraded Paramilitary Division to Tier ${nextTier.tier}: ${nextTier.nameEn} (${nextTier.multiplier}x firepower)!`
    );
  }

  if (action === 'downgrade_enforcer_tier') {
    if (norm.enforcerTier <= 1) return state;
    const prevTier = ENFORCER_TIERS[norm.enforcerTier - 2];
    if (!prevTier) return state;
    return appendLog(
      {
        ...state,
        gang: normalizeGangState({
          ...norm,
          enforcerTier: prevTier.tier,
          loyalty: Math.max(0, norm.loyalty - c.stepDownDoctrineLoyaltyPenalty),
        }),
      },
      'info',
      `خفّضت عقيدة الجناح القتالي إلى Tier ${prevTier.tier}: ${prevTier.nameAr} (تقليص مصاريف الأجور).`,
      `Stepped down Paramilitary Doctrine to Tier ${prevTier.tier}: ${prevTier.nameEn}.`
    );
  }

  if (action === 'downgrade_runner_tier') {
    if (norm.runnerTier <= 1) return state;
    const prevTier = RUNNER_TIERS[norm.runnerTier - 2];
    if (!prevTier) return state;
    const candidateGang = normalizeGangState({
      ...norm,
      runnerTier: prevTier.tier,
      loyalty: Math.max(0, norm.loyalty - c.stepDownDoctrineLoyaltyPenalty),
    });
    if (getCargoUsed(state.inventory) > getCargoCapacity({ ...state, gang: candidateGang })) {
      return state;
    }
    return appendLog(
      { ...state, gang: candidateGang },
      'info',
      `خفّضت عقيدة شبكة التوزيع إلى Tier ${prevTier.tier}: ${prevTier.nameAr} (تقليص مصاريف الأجور).`,
      `Stepped down Distribution Doctrine to Tier ${prevTier.tier}: ${prevTier.nameEn}.`
    );
  }

  if (action === 'upgrade_armory') {
    const nextArmory = ARMORY_UPGRADES[norm.armoryLevel + 1];
    if (!nextArmory) return state;
    const paid = spendCash(state, nextArmory.cost, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, armoryLevel: nextArmory.level }) },
      'success',
      `تم توسيع مخزن السلاح إلى: ${nextArmory.nameAr} (سعة ${nextArmory.weaponCapacity} سلاح)!`,
      `Expanded Armory to: ${nextArmory.nameEn} (${nextArmory.weaponCapacity} weapon cap)!`
    );
  }

  if (action === 'upgrade_ammo_depot') {
    const nextDepot = AMMO_DEPOT_UPGRADES[norm.ammoDepotLevel + 1];
    if (!nextDepot) return state;
    const paid = spendCash(state, nextDepot.cost, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, ammoDepotLevel: nextDepot.level }) },
      'success',
      `تم توسيع مخزن الذخيرة إلى: ${nextDepot.nameAr} (سعة ${nextDepot.ammoCapacity} مخزن)!`,
      `Expanded Ammo Depot to: ${nextDepot.nameEn} (${nextDepot.ammoCapacity} ammo cap)!`
    );
  }

  if (action === 'downgrade_armory') {
    const st = getArmoryDowngradeStatus(state);
    if (!st.eligible) return state;
    const prevArmory = ARMORY_UPGRADES[st.targetLevel];
    return appendLog(
      {
        ...state,
        dirtyCash: safeNonNeg(state.dirtyCash) + st.refund,
        gang: normalizeGangState({ ...norm, armoryLevel: st.targetLevel }),
      },
      'info',
      `خفّضت مخزن السلاح إلى: ${prevArmory.nameAr} واسترددت +$${formatUsd(st.refund)}.`,
      `Downgraded Armory to ${prevArmory.nameEn} for +$${formatUsd(st.refund)}.`
    );
  }

  if (action === 'downgrade_ammo_depot') {
    const st = getAmmoDepotDowngradeStatus(state);
    if (!st.eligible) return state;
    const prevDepot = AMMO_DEPOT_UPGRADES[st.targetLevel];
    return appendLog(
      {
        ...state,
        dirtyCash: safeNonNeg(state.dirtyCash) + st.refund,
        gang: normalizeGangState({ ...norm, ammoDepotLevel: st.targetLevel }),
      },
      'info',
      `خفّضت مخزن الذخيرة إلى: ${prevDepot.nameAr} واسترددت +$${formatUsd(st.refund)}.`,
      `Downgraded Ammo Depot to ${prevDepot.nameEn} for +$${formatUsd(st.refund)}.`
    );
  }

  return null;
}

/** Sub-handler #3: Weapons buy/sell, ammo restock/sell & arsenal maintenance. */
function handleArsenalAction(
  state: GameState,
  norm: ReturnType<typeof normalizeGangState>,
  action: GangActionType
): GameState | null {
  const c = GANG_ACTION_CONSTANTS;
  const armory = ARMORY_UPGRADES[clamp(norm.armoryLevel, 0, ARMORY_UPGRADES.length - 1)];
  const ammoDepot = AMMO_DEPOT_UPGRADES[clamp(norm.ammoDepotLevel, 0, AMMO_DEPOT_UPGRADES.length - 1)];

  if (action.startsWith('buy_weapon:')) {
    const wId = action.slice('buy_weapon:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    if (!w || w.tier > armory.maxWeaponTier) return state;
    if (getTotalArsenalWeapons(norm.arsenal) >= armory.weaponCapacity) return state;

    const unitBuyCost = getEffectiveWeaponBuyCost(wId, state.cityId, state.cargoLevel);
    const paid = spendCash(state, unitBuyCost, true);
    if (!paid) return state;

    const prev = norm.arsenal[wId];
    const newQty = prev.qty + 1;
    const nextCond =
      prev.qty === 0 ? 100 : Math.min(100, Math.round((prev.condition * prev.qty + 100) / newQty));
    const freeAmmoSpace = Math.max(0, ammoDepot.ammoCapacity - getTotalArsenalAmmo(norm.arsenal));
    const starterAmmo = Math.min(freeAmmoSpace, w.ammoPerFight * c.starterAmmoFightMultiplier);
    const armsSmuggleHeat = getUnderworldWeaponBuyHeat(wId, state.cityId, state.cargoLevel);

    const nextGang = normalizeGangState({
      ...norm,
      arsenal: {
        ...norm.arsenal,
        [wId]: { qty: newQty, ammo: prev.ammo + starterAmmo, condition: nextCond },
      },
    });
    return {
      ...paid,
      heat:
        armsSmuggleHeat > 0
          ? clamp(roundTo(safeNonNeg(paid.heat) + armsSmuggleHeat, 1), 0, 100)
          : paid.heat,
      gang: nextGang,
    };
  }

  if (action.startsWith('restock_ammo:')) {
    const wId = action.slice('restock_ammo:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    if (!w) return state;

    const freeSpace = Math.max(0, ammoDepot.ammoCapacity - getTotalArsenalAmmo(norm.arsenal));
    if (freeSpace <= 0) return state;

    const addAmt = Math.min(w.ammoPackSize, freeSpace);
    const packCost = getEffectiveAmmoRestockCost(wId, norm.ammoDepotLevel, state.cityId, state.cargoLevel);
    const cost = Math.max(c.minAmmoRestockCost, Math.round((packCost * addAmt) / w.ammoPackSize));
    const paid = spendCash(state, cost, true);
    if (!paid) return state;

    const prev = norm.arsenal[wId];
    return {
      ...paid,
      gang: normalizeGangState({
        ...norm,
        arsenal: { ...norm.arsenal, [wId]: { ...prev, ammo: prev.ammo + addAmt } },
      }),
    };
  }

  if (action === 'restock_all_ammo') {
    let freeSpace = Math.max(0, ammoDepot.ammoCapacity - getTotalArsenalAmmo(norm.arsenal));
    if (freeSpace <= 0) return state;

    const nextArsenal = { ...norm.arsenal };
    let totalCost = 0;
    let totalAdded = 0;
    for (const w of [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower)) {
      const st = norm.arsenal[w.id];
      if (!st || st.qty <= 0 || freeSpace <= 0) continue;
      const targetAmmo = st.qty * w.ammoPerFight * c.bulkRestockFightMultiplier;
      const add = Math.min(Math.max(0, targetAmmo - st.ammo), freeSpace);
      if (add <= 0) continue;
      const unitPrice =
        getEffectiveAmmoRestockCost(w.id, norm.ammoDepotLevel, state.cityId, state.cargoLevel) /
        w.ammoPackSize;
      totalCost += Math.round(add * unitPrice);
      totalAdded += add;
      freeSpace -= add;
      nextArsenal[w.id] = { ...st, ammo: st.ammo + add };
    }
    if (totalAdded <= 0 || totalCost <= 0) return state;
    const paid = spendCash(state, totalCost, true);
    if (!paid) return state;

    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, arsenal: nextArsenal }) },
      'success',
      `تمت تعبئة الذخيرة بالكامل (+${totalAdded} مخزن مقابل $${formatUsd(totalCost)}).`,
      `Restocked all weapon ammo (+${totalAdded} rounds for $${formatUsd(totalCost)}).`
    );
  }

  if (action.startsWith('maintain_weapon:')) {
    const wId = action.slice('maintain_weapon:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    const st = norm.arsenal[wId];
    if (!w || !st || st.qty <= 0 || st.condition >= 100) return state;

    const cost = getEffectiveWeaponMaintainCost(wId, st, norm.armoryLevel, state.cityId);
    const paid = spendCash(state, cost, true);
    if (!paid) return state;

    return appendLog(
      {
        ...paid,
        gang: normalizeGangState({
          ...norm,
          arsenal: { ...norm.arsenal, [wId]: { ...st, condition: 100 } },
        }),
      },
      'success',
      `تمت صيانة ${w.nameAr} بالكامل (100% مقابل $${formatUsd(cost)}).`,
      `Fully maintained ${w.nameEn} (100% for $${formatUsd(cost)}).`
    );
  }

  if (action === 'maintain_all_weapons') {
    const nextArsenal = { ...norm.arsenal };
    let totalCost = 0;
    for (const w of WEAPON_CATALOG) {
      const st = norm.arsenal[w.id];
      if (!st || st.qty <= 0 || st.condition >= 100) continue;
      totalCost += getEffectiveWeaponMaintainCost(w.id, st, norm.armoryLevel, state.cityId);
      nextArsenal[w.id] = { ...st, condition: 100 };
    }
    if (totalCost <= 0) return state;
    const paid = spendCash(state, totalCost, true);
    if (!paid) return state;

    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, arsenal: nextArsenal }) },
      'success',
      `تمت صيانة كامل الترسانة إلى 100% مقابل $${formatUsd(totalCost)}.`,
      `Maintained entire arsenal to 100% condition for $${formatUsd(totalCost)}.`
    );
  }

  if (action.startsWith('sell_weapon:')) {
    const wId = action.slice('sell_weapon:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    const st = norm.arsenal[wId];
    if (!w || !st || st.qty <= 0) return state;

    const proceeds = getEffectiveWeaponSellValue(wId, st.condition, state.cityId, state.cargoLevel);
    const nextQty = st.qty - 1;
    const nextGang = normalizeGangState({
      ...norm,
      arsenal: {
        ...norm.arsenal,
        [wId]: { ...st, qty: nextQty, condition: nextQty === 0 ? 100 : st.condition },
      },
    });
    return appendLog(
      { ...state, dirtyCash: safeNonNeg(state.dirtyCash) + proceeds, gang: nextGang },
      'info',
      `بعت قطعة ${w.nameAr} في السوق السوداء مقابل +$${formatUsd(proceeds)}.`,
      `Sold 1x ${w.nameEn} on the black market for +$${formatUsd(proceeds)}.`
    );
  }

  if (action.startsWith('sell_ammo:')) {
    const wId = action.slice('sell_ammo:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    const st = norm.arsenal[wId];
    if (!w || !st || st.ammo <= 0) return state;

    const soldAmt = Math.min(w.ammoPackSize, st.ammo);
    const proceeds = getAmmoSellValue(wId, soldAmt);
    const nextGang = normalizeGangState({
      ...norm,
      arsenal: { ...norm.arsenal, [wId]: { ...st, ammo: st.ammo - soldAmt } },
    });
    return { ...state, dirtyCash: safeNonNeg(state.dirtyCash) + proceeds, gang: nextGang };
  }

  return null;
}

/** Sub-handler #4: Specialists, Loyalty Bonus & Escape Gear. */
function handleSpecialistAndGearAction(
  state: GameState,
  norm: ReturnType<typeof normalizeGangState>,
  action: GangActionType,
  actorId: string
): GameState {
  const c = GANG_ACTION_CONSTANTS;

  if (action === 'hire_driver' && !norm.hasDriver) {
    const paid = spendCash(state, GANG_PRICES.driverHire, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, hasDriver: true }) },
      'success',
      'تم تعيين سائق هروب محترف (+22% فرصة نجاة).',
      'Hired a Getaway Driver (+22% escape odds).'
    );
  }

  if (action === 'hire_lawyer' && !norm.hasLawyer) {
    const paid = spendCash(state, GANG_PRICES.lawyerHire, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, hasLawyer: true }) },
      'success',
      'تم التعاقد مع محامي فاسد (يقلل الغرامات ويدافع عنك في المحكمة الفيدرالية).',
      'Retained a Corrupt Lawyer (reduces fines & strengthens Police/FBI legal defense).'
    );
  }

  if (action === 'pay_bonus') {
    if (norm.loyalty >= 100) return state;
    const cost = getEffectiveGangBonusCost(norm, getNetWorth(state, actorId), state, actorId);
    const paid = spendCash(state, cost, true);
    if (!paid) return state;
    const nextLoyalty = Math.min(100, norm.loyalty + c.loyaltyBonusGain);
    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, loyalty: nextLoyalty }) },
      'success',
      `وزعت مكافآت كارتيل ($${formatUsd(cost)}) وارتفع ولاء العصابة إلى ${nextLoyalty}%.`,
      `Paid syndicate bonuses ($${formatUsd(cost)}); loyalty rose to ${nextLoyalty}%.`
    );
  }

  if (action === 'buy_safehouse' && !norm.hasSafeHouse) {
    const paid = spendCash(state, GANG_PRICES.safeHouseCost, true);
    if (!paid) return state;
    return { ...paid, gang: normalizeGangState({ ...norm, hasSafeHouse: true }) };
  }

  if (action === 'buy_passport' && !norm.hasFakePassport) {
    const paid = spendCash(state, GANG_PRICES.fakePassportCost, true);
    if (!paid) return state;
    return { ...paid, gang: normalizeGangState({ ...norm, hasFakePassport: true }) };
  }

  if (action === 'buy_vehicle' && !norm.hasEscapeVehicle) {
    const paid = spendCash(state, GANG_PRICES.escapeVehicleCost, true);
    if (!paid) return state;
    return { ...paid, gang: normalizeGangState({ ...norm, hasEscapeVehicle: true }) };
  }

  if (action === 'fire_driver' && norm.hasDriver) {
    return appendLog(
      {
        ...state,
        gang: normalizeGangState({
          ...norm,
          hasDriver: false,
          loyalty: Math.max(0, norm.loyalty - c.fireSpecialistLoyaltyPenalty),
        }),
      },
      'info',
      `أنهيت عقد سائق الهروب (توفير $${GANG_PRICES.driverDailyWage}/يوم، -${c.fireSpecialistLoyaltyPenalty} ولاء).`,
      `Dismissed Getaway Driver (saved $${GANG_PRICES.driverDailyWage}/d, -${c.fireSpecialistLoyaltyPenalty} Loyalty).`
    );
  }

  if (action === 'fire_lawyer' && norm.hasLawyer) {
    return appendLog(
      {
        ...state,
        gang: normalizeGangState({
          ...norm,
          hasLawyer: false,
          loyalty: Math.max(0, norm.loyalty - c.fireSpecialistLoyaltyPenalty),
        }),
      },
      'info',
      `أنهيت عقد المحامي الفاسد (توفير $${GANG_PRICES.lawyerDailyWage}/يوم، -${c.fireSpecialistLoyaltyPenalty} ولاء).`,
      `Dismissed Corrupt Lawyer (saved $${GANG_PRICES.lawyerDailyWage}/d, -${c.fireSpecialistLoyaltyPenalty} Loyalty).`
    );
  }

  if (action === 'sell_safehouse' && norm.hasSafeHouse) {
    if (isLayingLow(state)) return state;
    const proceeds = Math.round(GANG_PRICES.safeHouseCost * LIQUIDATION_REFUND_RATE);
    return appendLog(
      {
        ...state,
        dirtyCash: safeNonNeg(state.dirtyCash) + proceeds,
        gang: normalizeGangState({ ...norm, hasSafeHouse: false }),
      },
      'info',
      `بعت المخبأ السري (55%) مقابل +$${formatUsd(proceeds)}.`,
      `Liquidated Safe House (55%) for +$${formatUsd(proceeds)}.`
    );
  }

  if (action === 'sell_vehicle' && norm.hasEscapeVehicle) {
    const proceeds = Math.round(GANG_PRICES.escapeVehicleCost * LIQUIDATION_REFUND_RATE);
    return appendLog(
      {
        ...state,
        dirtyCash: safeNonNeg(state.dirtyCash) + proceeds,
        gang: normalizeGangState({ ...norm, hasEscapeVehicle: false }),
      },
      'info',
      `بعت مركبة الهروب (55%) مقابل +$${formatUsd(proceeds)}.`,
      `Liquidated Escape Vehicle (55%) for +$${formatUsd(proceeds)}.`
    );
  }

  return state;
}

function executeGangAction(
  state: GameState,
  action: GangActionType,
  actorId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state)) return state;
  if (
    isLayingLow(state) &&
    (action.startsWith('buy_') ||
      action.startsWith('hire_') ||
      action.startsWith('restock_') ||
      action.startsWith('sell_weapon:') ||
      action.startsWith('sell_ammo:'))
  ) {
    return state;
  }

  const canonicalAction = LEGACY_GANG_ACTION_ALIASES[action] ?? action;
  const norm = normalizeGangState(state.gang);

  const personnelRes = handlePersonnelAction(state, norm, canonicalAction);
  if (personnelRes !== null) return personnelRes;

  const facilityRes = handleFacilityAndDoctrineAction(state, norm, canonicalAction);
  if (facilityRes !== null) return facilityRes;

  const arsenalRes = handleArsenalAction(state, norm, canonicalAction);
  if (arsenalRes !== null) return arsenalRes;

  return handleSpecialistAndGearAction(state, norm, canonicalAction, actorId);
}

function describeGangActionLedger(
  action: GangActionType,
  spent: number,
  earned: number
): { titleAr: string; titleEn: string; detailAr: string; detailEn: string } {
  let titleAr = 'عملية عصابة وتسليح';
  let titleEn = 'Syndicate Operation';
  let detailAr =
    earned > 0
      ? `تصفية واسترداد: +$${formatUsd(earned)}`
      : spent > 0
      ? `المصروف: -$${formatUsd(spent)}`
      : 'إعادة هيكلة وخفض مصاريف التشغيل اليومية';
  let detailEn =
    earned > 0
      ? `Liquidation proceeds: +$${formatUsd(earned)}`
      : spent > 0
      ? `Cost: -$${formatUsd(spent)}`
      : 'Restructured crew & lowered daily payroll';

  const canonical = LEGACY_GANG_ACTION_ALIASES[action] ?? action;
  if (canonical.startsWith('hire_combat:')) {
    const rankId = canonical.slice('hire_combat:'.length) as CombatRankId;
    const cfg = COMBAT_RANK_MAP[rankId];
    titleAr = `تجنيد مقاتل: ${cfg?.nameAr || rankId}`;
    titleEn = `Recruited Fighter: ${cfg?.nameEn || rankId}`;
  } else if (canonical.startsWith('hire_runner_rank:')) {
    const rankId = canonical.slice('hire_runner_rank:'.length) as RunnerRankId;
    const cfg = RUNNER_RANK_MAP[rankId];
    titleAr = `تجنيد موزّع: ${cfg?.nameAr || rankId}`;
    titleEn = `Recruited Distributor: ${cfg?.nameEn || rankId}`;
  } else if (canonical.startsWith('buy_weapon:')) {
    const wId = canonical.slice('buy_weapon:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    titleAr = `شراء سلاح: ${w?.nameAr || wId}`;
    titleEn = `Bought Weapon: ${w?.nameEn || wId}`;
  } else if (canonical.startsWith('restock_ammo:')) {
    const wId = canonical.slice('restock_ammo:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    titleAr = `شراء ذخيرة: ${w?.nameAr || wId}`;
    titleEn = `Restocked Ammo: ${w?.nameEn || wId}`;
  } else if (canonical === 'restock_all_ammo') {
    titleAr = 'تعبئة شاملة لكل الذخيرة';
    titleEn = 'Bulk Ammo Restock (All Weapons)';
  } else if (canonical.startsWith('maintain_weapon:')) {
    const wId = canonical.slice('maintain_weapon:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    titleAr = `صيانة سلاح: ${w?.nameAr || wId}`;
    titleEn = `Weapon Maintenance: ${w?.nameEn || wId}`;
  } else if (canonical === 'maintain_all_weapons') {
    titleAr = 'صيانة شاملة لكل الترسانة';
    titleEn = 'Full Arsenal Maintenance';
  } else if (canonical === 'upgrade_armory') {
    titleAr = 'توسعة مخزن السلاح (Armory)';
    titleEn = 'Expanded Syndicate Armory';
  } else if (canonical === 'upgrade_ammo_depot') {
    titleAr = 'توسعة مخزن الذخيرة (Ammo Depot)';
    titleEn = 'Expanded Ammo Depot';
  } else if (canonical === 'upgrade_enforcer_tier') {
    titleAr = 'ترقية عقيدة الجناح القتالي';
    titleEn = 'Upgraded Paramilitary Doctrine';
  } else if (canonical === 'upgrade_runner_tier') {
    titleAr = 'ترقية عقيدة شبكة التوزيع';
    titleEn = 'Upgraded Distribution Doctrine';
  } else if (canonical === 'hire_driver') {
    titleAr = 'تعيين سائق هروب محترف';
    titleEn = 'Hired Getaway Driver';
  } else if (canonical === 'hire_lawyer') {
    titleAr = 'التعاقد مع محامي فاسد';
    titleEn = 'Retained Corrupt Lawyer';
  } else if (canonical === 'pay_bonus') {
    titleAr = 'توزيع مكافآت ولاء العصابة (+20%)';
    titleEn = 'Paid Syndicate Loyalty Bonuses (+20%)';
  } else if (canonical === 'buy_safehouse') {
    titleAr = 'شراء مخبأ سري (+15% هروب)';
    titleEn = 'Bought Safe House (+15% Escape)';
  } else if (canonical === 'buy_passport') {
    titleAr = 'شراء جواز سفر مزوّر';
    titleEn = 'Bought Fake Passport';
  } else if (canonical === 'buy_vehicle') {
    titleAr = 'شراء مركبة هروب (+13% هروب)';
    titleEn = 'Bought Escape Vehicle (+13% Escape)';
  } else if (canonical.startsWith('dismiss_combat:')) {
    const rankId = canonical.slice('dismiss_combat:'.length) as CombatRankId;
    const cfg = COMBAT_RANK_MAP[rankId];
    titleAr = `تسريح مقاتل: ${cfg?.nameAr || rankId}`;
    titleEn = `Dismissed Fighter: ${cfg?.nameEn || rankId}`;
    detailAr = 'توقف الراتب اليومي (-2 ولاء)';
    detailEn = 'Daily wage stopped (-2 Loyalty)';
  } else if (canonical.startsWith('dismiss_runner:')) {
    const rankId = canonical.slice('dismiss_runner:'.length) as RunnerRankId;
    const cfg = RUNNER_RANK_MAP[rankId];
    titleAr = `تسريح موزّع: ${cfg?.nameAr || rankId}`;
    titleEn = `Dismissed Distributor: ${cfg?.nameEn || rankId}`;
    detailAr = 'توقف الراتب اليومي (-2 ولاء)';
    detailEn = 'Daily wage stopped (-2 Loyalty)';
  } else if (canonical === 'downgrade_enforcer_tier') {
    titleAr = 'تخفيض عقيدة الجناح القتالي';
    titleEn = 'Stepped Down Paramilitary Doctrine';
    detailAr = 'خفض الأجر الإضافي اليومي (-3 ولاء)';
    detailEn = 'Reduced extra daily wages (-3 Loyalty)';
  } else if (canonical === 'downgrade_runner_tier') {
    titleAr = 'تخفيض عقيدة شبكة التوزيع';
    titleEn = 'Stepped Down Distribution Doctrine';
    detailAr = 'خفض الأجر الإضافي اليومي (-3 ولاء)';
    detailEn = 'Reduced extra daily wages (-3 Loyalty)';
  } else if (canonical === 'downgrade_armory') {
    titleAr = 'تخفيض مخزن السلاح (Armory)';
    titleEn = 'Downgraded Syndicate Armory';
  } else if (canonical === 'downgrade_ammo_depot') {
    titleAr = 'تخفيض مخزن الذخيرة (Ammo Depot)';
    titleEn = 'Downgraded Ammo Depot';
  } else if (canonical.startsWith('sell_weapon:')) {
    const wId = canonical.slice('sell_weapon:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    titleAr = `بيع سلاح: ${w?.nameAr || wId}`;
    titleEn = `Sold Weapon: ${w?.nameEn || wId}`;
  } else if (canonical.startsWith('sell_ammo:')) {
    const wId = canonical.slice('sell_ammo:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    titleAr = `بيع ذخيرة: ${w?.nameAr || wId}`;
    titleEn = `Sold Ammo: ${w?.nameEn || wId}`;
  } else if (canonical === 'fire_driver') {
    titleAr = 'إنهاء عقد سائق الهروب';
    titleEn = 'Dismissed Getaway Driver';
    detailAr = `توفير $${GANG_PRICES.driverDailyWage}/يوم (-5 ولاء)`;
    detailEn = `Saved $${GANG_PRICES.driverDailyWage}/d (-5 Loyalty)`;
  } else if (canonical === 'fire_lawyer') {
    titleAr = 'إنهاء عقد المحامي الفاسد';
    titleEn = 'Dismissed Corrupt Lawyer';
    detailAr = `توفير $${GANG_PRICES.lawyerDailyWage}/يوم (-5 ولاء)`;
    detailEn = `Saved $${GANG_PRICES.lawyerDailyWage}/d (-5 Loyalty)`;
  } else if (canonical === 'sell_safehouse') {
    titleAr = 'بيع المخبأ السري (55%)';
    titleEn = 'Sold Safe House (55%)';
  } else if (canonical === 'sell_vehicle') {
    titleAr = 'بيع مركبة الهروب (55%)';
    titleEn = 'Sold Escape Vehicle (55%)';
  }

  return { titleAr, titleEn, detailAr, detailEn };
}

export function gangAction(
  state: GameState,
  action: GangActionType,
  actorId: string = 'player'
): GameState {
  const result = executeGangAction(state, action, actorId);
  if (result === state) return state;

  const prevFunds =
    safeNonNeg(state.dirtyCash) + safeNonNeg(state.cleanCash) + safeNonNeg(state.bank?.checking);
  const nextFunds =
    safeNonNeg(result.dirtyCash) + safeNonNeg(result.cleanCash) + safeNonNeg(result.bank?.checking);
  const netDelta = nextFunds - prevFunds;
  const spent = Math.max(0, -netDelta);
  const earned = Math.max(0, netDelta);

  const { titleAr, titleEn, detailAr, detailEn } = describeGangActionLedger(action, spent, earned);
  const gangHeatDelta = roundTo(safeNonNeg(result.heat) - safeNonNeg(state.heat), 1);
  const gangLoyaltyDelta = Math.round(result.gang.loyalty - state.gang.loyalty);

  const recorded = recordLedger(
    result,
    {
      category: 'gang',
      kind: `gang_${action.split(':')[0]}`,
      cityId: result.cityId,
      cashDelta: netDelta,
      ...(gangHeatDelta !== 0 ? { heatDelta: gangHeatDelta } : {}),
      ...(gangLoyaltyDelta !== 0 ? { loyaltyDelta: gangLoyaltyDelta } : {}),
      titleAr,
      titleEn,
      detailAr,
      detailEn,
      severity: earned > 0 ? 'positive' : 'neutral',
    },
    spent > 0 ? { totalGangSpend: spent } : undefined
  );
  return spent > 0 ? checkBankruptcy(recorded, actorId) : recorded;
}
