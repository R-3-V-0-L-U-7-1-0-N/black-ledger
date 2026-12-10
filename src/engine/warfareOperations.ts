import { ASSET_BLUEPRINT_MAP } from '../data/assets';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { getModeConfig } from '../data/modes';
import { deductCombatUnits, normalizeGangState } from '../data/upgrades';
import { clampAssetGarrisons, getAvailableEnforcers } from './assets';
import { computeCombatDeployment, getActiveFirepower } from './combat';
import { isActorCouncilSanctioned, isPaxMafiosaActive } from './councilDecrees';
import { adjustCityThirst, getStashUsedWeight } from './economy';
import { getSafeItemWeight } from './economyCore';
import { isLayingLow } from './heatOps';
import { recordLedger } from './ledger';
import { LOCAL_FORCE_CONSTANTS } from './localForce';
import { getCargoCapacity, getCargoUsed } from './market';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  isActionCrisisLocked,
  roundTo,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import { applySabotageMarketShareHit } from './monopoly';
import { nextRand } from './prng';
import { awardReputation } from './reputation';
import { isCommissionGraceActive, normalizeSyndicateWorldState } from './syndicates';
import {
  CartelWar,
  CartelWarfareState,
  CasusBelliRecord,
  City,
  FacilityRaidMode,
  GameState,
  ProductionAsset,
  RivalUltimatum,
  SyndicateActor,
} from './types';
import { addWantedPoints } from './wanted';
import {
  WARFARE_CONFIG,
  WARFARE_CONSTANTS,
  appendWarLog,
  applyKineticAmmoWear,
  applyWarfareUnderworldStanding,
  canRaidFacilityLocally,
  eliminateSyndicateDon,
  evaluateRivalWarResponse,
  hasValidCasusBelli,
  isAtWar,
  normalizeWarfareState,
  spendWarFunds,
} from './warfareCore';

/** Pure helper: loots stored facility goods into Pocket -> Local Stash -> 40% Fence Cash. */
function lootFacilityStorage(
  state: GameState,
  targetAsset: ProductionAsset,
  mode: FacilityRaidMode
): {
  nextInventory: GameState['inventory'];
  nextStashHouses: NonNullable<GameState['stashHouses']>;
  rawLoot: number;
  lootedUnits: number;
  fencedCash: number;
} {
  const c = WARFARE_CONSTANTS;
  const nextInventory = { ...state.inventory };
  let nextStashHouses = state.stashHouses ? { ...state.stashHouses } : {};
  const storedQty = safeNonNegInt(targetAsset.storedQty);
  const lootFrac = mode === 'loot_burn' ? c.lootFracBurn : c.lootFracSmash;
  const rawLoot = Math.min(storedQty, Math.max(storedQty > 0 ? 1 : 0, Math.round(storedQty * lootFrac)));
  const com = COMMODITY_MAP[targetAsset.commodityId];
  let lootedUnits = 0;
  let fencedCash = 0;

  if (rawLoot > 0 && com) {
    const unitWeight = getSafeItemWeight(com.weight);
    const assetPurity = safeNonNeg(targetAsset.storedPurity, 1) || 1;
    let remainingLoot = rawLoot;

    if (state.cityId === targetAsset.cityId) {
      const freeW = Math.max(0, getCargoCapacity(state) - getCargoUsed(nextInventory));
      const fitPocket = Math.min(remainingLoot, Math.floor(freeW / unitWeight));
      if (fitPocket > 0) {
        const prev = nextInventory[com.id];
        const prevQty = safeNonNegInt(prev?.qty);
        const nextQty = prevQty + fitPocket;
        const prevAvg = safeNonNeg(prev?.avgCost);
        const prevPur = safeNonNeg(prev?.purity, 1) || 1;
        nextInventory[com.id] = {
          qty: nextQty,
          avgCost: Math.max(1, Math.round((prevQty * prevAvg) / nextQty)),
          purity: Number(((prevQty * prevPur + fitPocket * assetPurity) / nextQty).toFixed(3)),
        };
        lootedUnits += fitPocket;
        remainingLoot -= fitPocket;
      }
    }

    const localHouse = nextStashHouses[targetAsset.cityId];
    if (remainingLoot > 0 && localHouse) {
      const freeStW = Math.max(0, safeNonNeg(localHouse.capacity) - getStashUsedWeight(localHouse));
      const fitStash = Math.min(remainingLoot, Math.floor(freeStW / unitWeight));
      if (fitStash > 0) {
        const prevSt = localHouse.items[com.id] || {
          qty: 0,
          avgCost: 1,
          purity: assetPurity,
          dripEnabled: false,
        };
        const prevQty = safeNonNegInt(prevSt.qty);
        const nextQty = prevQty + fitStash;
        const prevPur = safeNonNeg(prevSt.purity, 1) || 1;
        nextStashHouses = {
          ...nextStashHouses,
          [targetAsset.cityId]: {
            ...localHouse,
            items: {
              ...localHouse.items,
              [com.id]: {
                ...prevSt,
                qty: nextQty,
                purity: Number(((prevQty * prevPur + fitStash * assetPurity) / nextQty).toFixed(3)),
              },
            },
          },
        };
        lootedUnits += fitStash;
        remainingLoot -= fitStash;
      }
    }

    if (remainingLoot > 0) {
      fencedCash = Math.round(remainingLoot * com.basePrice * WARFARE_CONFIG.overflowFenceRate);
    }
  }

  return { nextInventory, nextStashHouses, rawLoot, lootedUnits, fencedCash };
}

/** Pure helper: resolves rival Don's rational response (Vendetta / Asymmetric / Concede & Retreat). */
function resolveRivalRaidResponse(params: {
  state: GameState;
  wf: CartelWarfareState;
  targetDon: SyndicateActor;
  targetAsset: ProductionAsset;
  city: City | undefined;
  actorId: string;
  targetRivalId: string;
  nextDonFp: number;
  nextDonCash: number;
  effectiveAttackFp: number;
  playerCasualties: number;
  victory: boolean;
  marketControlIn: GameState['marketControl'];
}): {
  nextWars: CartelWar[];
  nextDonCash: number;
  concedeCash: number;
  responseHeatExtra: number;
  nextMarketControl: GameState['marketControl'];
  responseAr: string;
  responseEn: string;
} {
  const c = WARFARE_CONSTANTS;
  const { state, wf, targetDon, targetAsset, city, actorId, targetRivalId, victory } = params;
  const response = evaluateRivalWarResponse(
    { firepower: params.nextDonFp, archetype: targetDon.archetype },
    params.effectiveAttackFp
  );
  const nextWars = [...wf.activeWars];
  let nextDonCash = params.nextDonCash;
  let concedeCash = 0;
  let responseHeatExtra = 0;
  let nextMarketControl = params.marketControlIn;
  let responseAr = '';
  let responseEn = '';

  if (response === 'vendetta') {
    if (!isAtWar({ ...wf, activeWars: nextWars }, actorId, targetRivalId, state.day)) {
      nextWars.push({
        id: `war-${actorId}-${targetRivalId}-${state.day}`,
        actorA: actorId,
        actorB: targetRivalId,
        startedDay: state.day,
        expiresDay: state.day + WARFARE_CONFIG.warDurationDays,
        aggressorId: actorId,
        casualtiesA: params.playerCasualties,
        casualtiesB: victory ? 2 : 1,
        lastStrikeDay: state.day,
      });
    }
    responseAr = `أعلن ${targetDon.nameAr} ثأرًا وحربًا مفتوحة ضدك لمدة ${WARFARE_CONFIG.warDurationDays} يومًا!`;
    responseEn = `${targetDon.nameEn} declared a ${WARFARE_CONFIG.warDurationDays}-day Blood Feud Vendetta against you!`;
  } else if (response === 'asymmetric') {
    responseHeatExtra = c.asymmetricHeatPenalty;
    responseAr = `ردّ ${targetDon.nameAr} بحرب غير متماثلة وسرّب تحركاتك للشرطة (+${c.asymmetricHeatPenalty}% Heat) بدلاً من المواجهة المباشرة.`;
    responseEn = `${targetDon.nameEn} avoided a frontal clash and leaked your raid to police (+${c.asymmetricHeatPenalty}% Heat).`;
  } else {
    concedeCash = Math.min(
      nextDonCash,
      c.concedeMaxCash,
      Math.max(c.concedeMinCash, Math.round(nextDonCash * c.concedeCashShare))
    );
    nextDonCash = Math.max(0, nextDonCash - concedeCash);
    nextMarketControl = applySabotageMarketShareHit(
      nextMarketControl,
      targetAsset.cityId,
      targetDon.specialtyCommodities,
      targetRivalId,
      actorId
    );
    responseAr = `تراجع ${targetDon.nameAr} لضعفه النسبي وتنازل عن نفوذه في ${city?.nameAr || targetAsset.cityId} ودفع $${formatUsd(concedeCash)} لتفادي الدمار الشامل!`;
    responseEn = `${targetDon.nameEn} conceded defeat in ${city?.nameEn || targetAsset.cityId}, surrendering local turf and paying $${formatUsd(concedeCash)} to cut losses!`;
  }

  return { nextWars, nextDonCash, concedeCash, responseHeatExtra, nextMarketControl, responseAr, responseEn };
}

/** Kinetic Facility Raid ('smash_grab' or 'loot_burn'). */
export function raidRivalFacility(
  state: GameState,
  targetRivalId: string,
  facilityId: string,
  mode: FacilityRaidMode,
  actorId: string = 'player'
): GameState {
  if (mode !== 'smash_grab' && mode !== 'loot_burn') return state;
  if (isActionCrisisLocked(state) || isLayingLow(state)) return state;
  if (!getModeConfig(state.gameMode).allowKineticWarfare) return state;

  const wf = normalizeWarfareState(state.warfare);
  if (state.day < wf.raidCooldownUntil) return state;

  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const targetDon = world.dons[targetRivalId];
  if (!targetDon) return state;

  const assetIdx = targetDon.assets.findIndex((a) => a.id === facilityId && a.sealedDaysLeft <= 0);
  if (assetIdx === -1) return state;
  const targetAsset = targetDon.assets[assetIdx];
  if (!canRaidFacilityLocally(state, targetAsset.cityId)) return state;

  const c = WARFARE_CONSTANTS;
  const freeEnforcers = getAvailableEnforcers(state);
  if (freeEnforcers < c.raidMinFreeEnforcers) return state;

  const g = normalizeGangState(state.gang);
  const deployment = computeCombatDeployment(state);
  const basePlayerFp = deployment.totalFirepower;
  const rpgStock = g.arsenal.rpg_7;
  const rpgReadyCount =
    deployment.canUseHeavy && safeNonNeg(rpgStock?.condition) > LOCAL_FORCE_CONSTANTS.jammedConditionMax
      ? Math.min(safeNonNegInt(rpgStock?.qty), Math.floor(safeNonNeg(rpgStock?.ammo) / c.rpgAmmoPerShot))
      : 0;
  const hasRpg = rpgReadyCount > 0;

  const armedAfterAmmo = applyKineticAmmoWear(state.gang, deployment, {
    ammoFraction: c.raidAmmoShare,
    conditionWear: c.raidWeaponWear,
    extraRpgShot: mode === 'loot_burn' && hasRpg,
    extraRpgWear: c.rpgExtraWear,
  });

  const rpgBonusFp =
    mode === 'loot_burn' && hasRpg
      ? Math.min(
          Math.round(basePlayerFp * (WARFARE_CONFIG.rpgDemolitionBonusMult - 1)),
          rpgReadyCount * c.rpgBonusCapPerLauncher
        )
      : 0;
  const effectiveAttackFp = basePlayerFp + rpgBonusFp;
  const diff = getDifficultyConfig(state.difficulty);
  const siteDefenseFp = Math.max(
    c.siteDefMinFp,
    Math.round(
      (safeNonNegInt(targetAsset.garrison) * c.siteDefPerGuard +
        safeNonNegInt(targetAsset.tier, 1) * c.siteDefPerTier +
        safeNonNeg(targetDon.firepower) * c.siteDefDonFpShare) *
        diff.warAggressionMult
    )
  );

  const city = CITY_MAP[targetAsset.cityId];
  const policeMult = city?.policeMult ?? c.defaultCityPoliceMult;

  // Preserve exact deterministic PRNG seed mixing & draw order
  let rng = ((state.prngState ^ Math.imul(state.day + 31, 0x9e3779b9)) >>> 0) || 42;
  const rFight = nextRand(rng);
  rng = rFight.nextState;

  const winChance = clamp(
    (effectiveAttackFp / Math.max(1, effectiveAttackFp + siteDefenseFp)) * c.raidWinScale,
    c.raidWinMinChance,
    c.raidWinMaxChance
  );
  const victory = rFight.value < winChance;

  const sanctionedTarget = isActorCouncilSanctioned(state.council, targetRivalId, state.day);
  const hasJustCause =
    sanctionedTarget || hasValidCasusBelli(wf, actorId, targetRivalId, state.day);
  const brokePax = isPaxMafiosaActive(state.council, state.day) && !sanctionedTarget;
  const brokeGrace = isCommissionGraceActive(targetDon, state.day) && !hasJustCause;

  const nextGrievances = wf.grievances.map((gr) => ({ ...gr }));
  if (hasJustCause) {
    const idxG = nextGrievances.findIndex(
      (gr) => !gr.consumed && gr.expiresDay >= state.day && gr.victimId === actorId && gr.againstId === targetRivalId
    );
    if (idxG !== -1) nextGrievances[idxG].consumed = true;
  }

  const baseHeat = mode === 'loot_burn' ? c.raidBaseHeatBurn : c.raidBaseHeatSmash;
  const heatGain = Math.min(c.raidMaxHeatGain, roundTo(baseHeat * policeMult * diff.heatGainMult, 1));
  const wpGain = Math.round(
    (mode === 'loot_burn' ? c.raidBaseWpBurn : c.raidBaseWpSmash) * policeMult * diff.wantedGainMult
  );

  let nextDirtyCash = safeNonNeg(state.dirtyCash);
  let nextInventory = { ...state.inventory };
  let nextStashHouses = state.stashHouses ? { ...state.stashHouses } : {};
  let nextGang = armedAfterAmmo;
  let playerCasualties = 0;
  let lootedUnits = 0;
  let fencedCash = 0;
  let burnedSite = false;

  const updatedAssets: ProductionAsset[] = targetDon.assets.map((a) => ({ ...a }));
  let nextDonFp = safeNonNeg(targetDon.firepower);
  let nextDonEnforcers = safeNonNegInt(targetDon.enforcers, 1);
  let nextDonCash = safeNonNeg(targetDon.cash);
  let nextMarketControl = state.marketControl;
  let nextThirst = state.thirst || {};

  if (victory) {
    playerCasualties = rFight.value > winChance * c.raidVictoryCasualtyRollRatio ? Math.min(freeEnforcers - 1, 1) : 0;
    if (playerCasualties > 0) {
      nextGang = deductCombatUnits(nextGang, playerCasualties);
    }

    const lootRes = lootFacilityStorage(state, targetAsset, mode);
    nextInventory = lootRes.nextInventory;
    nextStashHouses = lootRes.nextStashHouses;
    lootedUnits = lootRes.lootedUnits;
    fencedCash = lootRes.fencedCash;
    nextDirtyCash += fencedCash;

    if (mode === 'loot_burn') {
      burnedSite = true;
      if (hasRpg || targetAsset.tier <= 1) {
        updatedAssets.splice(assetIdx, 1);
      } else {
        updatedAssets[assetIdx] = {
          ...updatedAssets[assetIdx],
          storedQty: 0,
          sealedDaysLeft: WARFARE_CONFIG.burnSealDays,
          assetHeat: c.burnAssetHeatReset,
          garrison: Math.max(0, safeNonNegInt(updatedAssets[assetIdx].garrison) - 1),
        };
      }
      nextThirst = adjustCityThirst(nextThirst, targetAsset.cityId, targetAsset.commodityId, c.burnThirstSpike);
      nextMarketControl = applySabotageMarketShareHit(
        nextMarketControl,
        targetAsset.cityId,
        [targetAsset.commodityId],
        targetRivalId,
        actorId
      );
    } else {
      updatedAssets[assetIdx] = {
        ...updatedAssets[assetIdx],
        storedQty: Math.max(0, safeNonNegInt(targetAsset.storedQty) - lootRes.rawLoot),
        assetHeat: clamp(safeNonNeg(targetAsset.assetHeat) + c.smashAssetHeatGain, 0, 100),
        garrison: safeNonNegInt(updatedAssets[assetIdx].garrison) + 1,
      };
    }

    nextDonFp = Math.max(
      c.donMinFpAfterRaid,
      Math.round(nextDonFp * (mode === 'loot_burn' ? c.donFpMultBurn : c.donFpMultSmash))
    );
    nextDonEnforcers = Math.max(1, Math.round(nextDonFp / c.donEnforcersDivisor));
    nextDonCash = Math.max(
      0,
      Math.round(nextDonCash * (mode === 'loot_burn' ? c.donCashMultBurn : c.donCashMultSmash))
    );
  } else {
    playerCasualties = Math.min(freeEnforcers, Math.max(1, Math.ceil(freeEnforcers * c.raidLossCasualtyRatio)));
    nextGang = deductCombatUnits(nextGang, playerCasualties);
  }

  const resp = resolveRivalRaidResponse({
    state,
    wf,
    targetDon,
    targetAsset,
    city,
    actorId,
    targetRivalId,
    nextDonFp,
    nextDonCash,
    effectiveAttackFp,
    playerCasualties,
    victory,
    marketControlIn: nextMarketControl,
  });
  nextDonCash = resp.nextDonCash;
  nextDirtyCash += resp.concedeCash;
  nextMarketControl = resp.nextMarketControl;

  nextGrievances.push({
    id: `cb-${targetRivalId}-${actorId}-${state.day}`,
    victimId: targetRivalId,
    againstId: actorId,
    reasonAr: `غارة مسلحة على منشأة في ${city?.nameAr || targetAsset.cityId}`,
    reasonEn: `Armed facility raid in ${city?.nameEn || targetAsset.cityId}`,
    createdDay: state.day,
    expiresDay: state.day + WARFARE_CONFIG.casusBelliDays,
    consumed: false,
  });

  let nextSanctionedUntil = wf.sanctionedUntilDay;
  const nextDons: Record<string, SyndicateActor> = { ...world.dons };
  if (brokeGrace) {
    nextSanctionedUntil = Math.max(nextSanctionedUntil, state.day + WARFARE_CONFIG.graceBreakSanctionDays);
    for (const d of Object.values(nextDons)) {
      if (d.id !== targetRivalId && d.underworldScore >= 0) {
        nextGrievances.push({
          id: `cb-grace-${d.id}-${actorId}-${state.day}`,
          victimId: d.id,
          againstId: actorId,
          reasonAr: `خرق حصانة الوافد الجديد (${targetDon.nameAr})`,
          reasonEn: `Violated newcomer Blood Law Grace (${targetDon.nameEn})`,
          createdDay: state.day,
          expiresDay: state.day + WARFARE_CONFIG.casusBelliDays,
          consumed: false,
        });
      }
    }
  }

  const nextDonAssetEq = updatedAssets.reduce(
    (s, a) => s + Math.round(safeNonNeg(a.investedCapEx) * c.donAssetEquityRatio),
    0
  );
  const nextDonNw = Math.max(0, nextDonCash + nextDonAssetEq);
  nextDons[targetRivalId] = {
    ...targetDon,
    assets: updatedAssets,
    cash: nextDonCash,
    netWorth: nextDonNw,
    firepower: nextDonFp,
    enforcers: nextDonEnforcers,
    relation: Math.max(-100, targetDon.relation - (mode === 'loot_burn' ? c.raidRelationDropBurn : c.raidRelationDropSmash)),
    disruptedDaysLeft: Math.max(
      safeNonNegInt(targetDon.disruptedDaysLeft),
      burnedSite ? c.raidDisruptDaysBurn : c.raidDisruptDaysSmash
    ),
    lastActionAr: resp.responseAr,
    lastActionEn: resp.responseEn,
  };

  const nextRivals = state.rivals.map((r) =>
    r.id === targetRivalId
      ? {
          ...r,
          netWorth: nextDonNw,
          relation: nextDons[targetRivalId].relation,
          disruptedDaysLeft: nextDons[targetRivalId].disruptedDaysLeft,
          lastActionAr: resp.responseAr,
          lastActionEn: resp.responseEn,
        }
      : r
  );

  const safeHeat = safeNonNeg(state.heat);
  const totalHeatGain = roundTo(heatGain + resp.responseHeatExtra, 1);

  let next: GameState = {
    ...state,
    prngState: rng,
    dirtyCash: nextDirtyCash,
    heat: clamp(roundTo(safeHeat + totalHeatGain, 1), 0, 100),
    inventory: nextInventory,
    stashHouses: nextStashHouses,
    gang: nextGang,
    assets: playerCasualties > 0 ? clampAssetGarrisons(state.assets, nextGang.enforcers, nextGang.combatUnits) : state.assets,
    rivals: nextRivals,
    thirst: nextThirst,
    marketControl: nextMarketControl,
    syndicateWorld: { ...world, dons: nextDons },
    warfare: {
      ...wf,
      activeWars: resp.nextWars,
      grievances: nextGrievances.slice(-c.grievancesCap),
      raidCooldownUntil: state.day + WARFARE_CONFIG.raidCooldownDays,
      sanctionedUntilDay: nextSanctionedUntil,
    },
  };

  next = addWantedPoints(next, wpGain, {
    identifyOnAdd: true,
    frontCoverApplies: false,
    godfatherApplies: true,
    actorId,
    agency: policeMult >= c.raidFbiPoliceMultMin ? 'fbi' : 'local_pd',
  });

  next = applyWarfareUnderworldStanding(next, {
    brokePax,
    brokeGrace,
    hasJustCause,
    unprovokedDelta:
      mode === 'loot_burn' ? WARFARE_CONFIG.unprovokedBurnInfamy : WARFARE_CONFIG.unprovokedSmashInfamy,
    paxAr: `خرق هدنة المجلس العليا (Pax Mafiosa) بالهجوم على ${targetDon.nameAr}`,
    paxEn: `Broke Pax Mafiosa Commission Ceasefire by raiding ${targetDon.nameEn}`,
    graceAr: `خرق حصانة الدم ضد ${targetDon.nameAr} (عقوبة مجلس 15 يومًا!)`,
    graceEn: `Violated Blood Law Grace against ${targetDon.nameEn} (15d Commission Sanction!)`,
    honorAr: `ثأر شريف ومشروع ضد ${targetDon.nameAr}`,
    honorEn: `Justified Honor Retaliation against ${targetDon.nameEn}`,
    unprovokedAr: `هجوم مسلح بدون مبرر على منشأة ${targetDon.nameAr}`,
    unprovokedEn: `Unprovoked armed raid on ${targetDon.nameEn}'s facility`,
  });

  if (victory) {
    next = awardReputation(
      next,
      mode === 'loot_burn' ? c.raidWinRpBurn : c.raidWinRpSmash,
      `غارة كارتيل ناجحة ضد ${targetDon.nameAr}`,
      `Successful Cartel Raid against ${targetDon.nameEn}`,
      { actorId, milestoneKey: `war_raid_${targetRivalId}_m${Math.floor(state.day / c.raidRpWindowDays)}` }
    );
  }

  const bp = ASSET_BLUEPRINT_MAP[targetAsset.typeId];
  const opAr = mode === 'loot_burn' ? 'نهب وحرق' : 'غارة نهب';
  const opEn = mode === 'loot_burn' ? 'Loot & Burn' : 'Smash & Grab';

  next = appendWarLog(
    next,
    victory ? 'warn' : 'danger',
    victory
      ? `نجحت عملية ${opAr} على ${bp?.nameAr || targetAsset.typeId} (${targetDon.nameAr})! نهبت ${lootedUnits} وحدة${
          fencedCash > 0 ? ` + $${formatUsd(fencedCash)} تصريف فوري` : ''
        }${burnedSite ? ' وتم تدمير/تشميع المنشأة!' : '.'} ${resp.responseAr}`
      : `فشلت عملية ${opAr} ضد ${targetDon.nameAr}! خسرت ${playerCasualties} مقاتلين. ${resp.responseAr}`,
    victory
      ? `${opEn} succeeded on ${targetDon.nameEn}'s ${bp?.nameEn || targetAsset.typeId}! Looted ${lootedUnits}u${
          fencedCash > 0 ? ` + $${formatUsd(fencedCash)} fenced overflow` : ''
        }${burnedSite ? ' and burned the facility!' : '.'} ${resp.responseEn}`
      : `${opEn} repelled by ${targetDon.nameEn}! Lost ${playerCasualties} enforcer(s). ${resp.responseEn}`
  );

  return recordLedger(next, {
    category: 'gang',
    kind: mode === 'loot_burn' ? 'war_loot_burn' : 'war_smash_grab',
    cityId: targetAsset.cityId,
    cashDelta: fencedCash + resp.concedeCash > 0 ? fencedCash + resp.concedeCash : undefined,
    heatDelta: totalHeatGain,
    titleAr: `${opAr}: ${targetDon.nameAr}`,
    titleEn: `${opEn}: ${targetDon.nameEn}`,
    detailAr: victory
      ? `نهب ${lootedUnits} وحدة${burnedSite ? ' وتدمير المنشأة' : ''} • ${resp.responseAr}`
      : `فشل الهجوم • خسارة ${playerCasualties} مقاتلين`,
    detailEn: victory
      ? `Looted ${lootedUnits}u${burnedSite ? ' & burned site' : ''} • ${resp.responseEn}`
      : `Raid repelled • Lost ${playerCasualties} enforcer(s)`,
    severity: victory ? 'warn' : 'danger',
  });
}

/** Elimination Method #2: Demand Unconditional Capitulation from a broken rival (0 active sites). */
export function demandSyndicateCapitulation(
  state: GameState,
  targetRivalId: string,
  actorId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state) || isLayingLow(state)) return state;
  if (!getModeConfig(state.gameMode).allowSyndicateElimination) return state;

  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const don = world.dons[targetRivalId];
  if (!don) return state;

  const wf = normalizeWarfareState(state.warfare);
  if (state.day < wf.raidCooldownUntil) return state;

  const c = WARFARE_CONSTANTS;
  const playerFp = getActiveFirepower(state);
  const activeSites = don.assets.filter((a) => a.sealedDaysLeft <= 0).length;
  if (activeSites !== 0 || playerFp < Math.max(c.capMinPlayerFp, Math.round(safeNonNeg(don.firepower) * c.capDonFpMult))) {
    return state;
  }

  const diff = getDifficultyConfig(state.difficulty);
  const sanctionedTarget = isActorCouncilSanctioned(state.council, targetRivalId, state.day);
  const hasJustCause =
    sanctionedTarget || hasValidCasusBelli(wf, actorId, targetRivalId, state.day);
  const brokePax = isPaxMafiosaActive(state.council, state.day) && !sanctionedTarget;
  const brokeGrace = isCommissionGraceActive(don, state.day) && !hasJustCause;
  const nextSanctionedUntil = brokeGrace
    ? Math.max(wf.sanctionedUntilDay, state.day + WARFARE_CONFIG.graceBreakSanctionDays)
    : wf.sanctionedUntilDay;

  const capHeat = Math.min(c.capMaxHeat, roundTo(c.capBaseHeat * diff.heatGainMult, 1));
  const warSpoils = Math.min(c.capSpoilsMax, Math.round(safeNonNeg(don.cash) * c.capSpoilsShare));

  let withSpoils: GameState = {
    ...state,
    dirtyCash: safeNonNeg(state.dirtyCash) + warSpoils,
    heat: clamp(roundTo(safeNonNeg(state.heat) + capHeat, 1), 0, 100),
    marketControl: applySabotageMarketShareHit(
      state.marketControl,
      don.homeCityId,
      don.specialtyCommodities,
      targetRivalId,
      actorId
    ),
    warfare: {
      ...wf,
      raidCooldownUntil: state.day + WARFARE_CONFIG.raidCooldownDays,
      sanctionedUntilDay: nextSanctionedUntil,
    },
  };

  withSpoils = addWantedPoints(withSpoils, Math.round(c.capWpBase * diff.wantedGainMult), {
    identifyOnAdd: true,
    frontCoverApplies: false,
    godfatherApplies: true,
    actorId,
    agency: 'fbi',
  });

  withSpoils = applyWarfareUnderworldStanding(withSpoils, {
    brokePax,
    brokeGrace,
    hasJustCause,
    unprovokedDelta: c.capUnprovokedInfamy,
    paxAr: `خرق هدنة المجلس العليا بفرض الاستسلام على ${don.nameAr}`,
    paxEn: `Broke Pax Mafiosa Ceasefire by forcing ${don.nameEn}'s capitulation`,
    graceAr: `خرق حصانة الدم بفرض الاستسلام على ${don.nameAr}`,
    graceEn: `Violated Blood Law Grace by forcing ${don.nameEn}'s capitulation`,
    honorAr: `استسلام مشروع بعد ثأر شريف ضد ${don.nameAr}`,
    honorEn: `Justified capitulation enforced on ${don.nameEn}`,
    unprovokedAr: `فرض استسلام وحلّ قسري على ${don.nameAr}`,
    unprovokedEn: `Forced coercive dissolution of ${don.nameEn}`,
  });

  withSpoils = recordLedger(withSpoils, {
    category: 'gang',
    kind: 'war_capitulation',
    cityId: don.homeCityId,
    cashDelta: warSpoils > 0 ? warSpoils : undefined,
    heatDelta: capHeat,
    titleAr: `غنائم استسلام: ${don.nameAr}`,
    titleEn: `Capitulation Spoils: ${don.nameEn}`,
    detailAr: `حلّ العائلة القسري • +$${formatUsd(warSpoils)} • +${capHeat}% Heat`,
    detailEn: `Forced dissolution • +$${formatUsd(warSpoils)} • +${capHeat}% Heat`,
    severity: 'warn',
  });

  const rewarded = awardReputation(
    withSpoils,
    c.capRpReward,
    `استسلام غير مشروط من ${don.nameAr}`,
    `Unconditional Capitulation from ${don.nameEn}`,
    { milestoneKey: `elim_${targetRivalId}`, actorId }
  );

  return eliminateSyndicateDon(
    rewarded,
    targetRivalId,
    `استسلام وحلّ العائلة أمام تفوقك (+$${formatUsd(warSpoils)} غنائم)`,
    `Unconditional capitulation & dissolution (+$${formatUsd(warSpoils)} war spoils)`
  );
}

export interface StrongholdStrikePreview {
  playerFp: number;
  guardFp: number;
  winOdds: number;
  winOddsPct: number;
  minFreeEnforcers: number;
  freeEnforcers: number;
  failLossMax: number;
  failHeatGain: number;
  winHeatGain: number;
  estSpoils: number;
}

/**
 * Single Source of Truth for Final Stronghold Hit combat odds & spoils preview.
 * Shared identically by `executeStrongholdElimination` and `CouncilTab` UI so players
 * always see exact Firepower vs Guard FP & Win Odds % before pulling the trigger.
 */
export function getStrongholdStrikePreview(
  state: GameState,
  targetRivalId: string
): StrongholdStrikePreview | null {
  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const don = world.dons[targetRivalId];
  if (!don) return null;

  const c = WARFARE_CONSTANTS;
  const diff = getDifficultyConfig(state.difficulty);
  const stDeploy = computeCombatDeployment(state);
  const playerFp = stDeploy.totalFirepower;
  const guardFp = Math.max(
    c.strongholdMinGuardFp,
    Math.round(safeNonNeg(don.firepower) * c.strongholdGuardFpScale * diff.warAggressionMult)
  );
  const winOdds = clamp(
    playerFp / Math.max(1, playerFp + guardFp * c.strongholdGuardOddsWeight),
    c.strongholdWinMinOdds,
    c.strongholdWinMaxOdds
  );
  const estSpoils = Math.min(
    c.strongholdWinSpoilsMax,
    Math.round(safeNonNeg(don.cash) * c.strongholdWinSpoilsShare)
  );
  return {
    playerFp,
    guardFp,
    winOdds,
    winOddsPct: Math.round(winOdds * 100),
    minFreeEnforcers: c.strongholdMinFreeEnforcers,
    freeEnforcers: getAvailableEnforcers(state),
    failLossMax: c.strongholdFailLossMax,
    failHeatGain: c.strongholdFailHeatGain,
    winHeatGain: c.strongholdWinHeatGain,
    estSpoils,
  };
}

/** Elimination Method #3: Final Stronghold Hit on a crippled rival (0 active facilities). */
export function executeStrongholdElimination(
  state: GameState,
  targetRivalId: string,
  actorId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state) || isLayingLow(state)) return state;
  if (!getModeConfig(state.gameMode).allowSyndicateElimination) return state;

  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const don = world.dons[targetRivalId];
  if (!don) return state;

  if (don.assets.some((a) => a.sealedDaysLeft <= 0)) return state;
  if (!canRaidFacilityLocally(state, don.homeCityId)) return state;

  const c = WARFARE_CONSTANTS;
  const freeEnforcers = getAvailableEnforcers(state);
  if (freeEnforcers < c.strongholdMinFreeEnforcers) return state;

  const wf = normalizeWarfareState(state.warfare);
  // BUG-004 Fix: Enforce raidCooldownUntil on Stronghold Elimination attempts
  if (state.day < wf.raidCooldownUntil) return state;
  const sanctionedTarget = isActorCouncilSanctioned(state.council, targetRivalId, state.day);
  const hasJustCause =
    sanctionedTarget || hasValidCasusBelli(wf, actorId, targetRivalId, state.day);
  const brokePax = isPaxMafiosaActive(state.council, state.day) && !sanctionedTarget;
  const brokeGrace = isCommissionGraceActive(don, state.day) && !hasJustCause;
  const nextSanctionedUntil = brokeGrace
    ? Math.max(wf.sanctionedUntilDay, state.day + WARFARE_CONFIG.graceBreakSanctionDays)
    : wf.sanctionedUntilDay;

  const stDeploy = computeCombatDeployment(state);
  const gangAfterAmmo = applyKineticAmmoWear(state.gang, stDeploy, {
    ammoFraction: c.strongholdAmmoShare,
    conditionWear: c.strongholdWeaponWear,
  });

  const diff = getDifficultyConfig(state.difficulty);
  const preview = getStrongholdStrikePreview(state, targetRivalId);
  const playerFp = preview ? preview.playerFp : stDeploy.totalFirepower;
  const guardFp = preview
    ? preview.guardFp
    : Math.max(
        c.strongholdMinGuardFp,
        Math.round(safeNonNeg(don.firepower) * c.strongholdGuardFpScale * diff.warAggressionMult)
      );
  const winOdds = preview
    ? preview.winOdds
    : clamp(
        playerFp / Math.max(1, playerFp + guardFp * c.strongholdGuardOddsWeight),
        c.strongholdWinMinOdds,
        c.strongholdWinMaxOdds
      );
  const winOddsPct = Math.round(winOdds * 100);
  // Preserve exact deterministic PRNG mixing & draw
  let rng = ((state.prngState ^ Math.imul(state.day + 71, 0x85ebca6b)) >>> 0) || 99;
  const roll = nextRand(rng);
  rng = roll.nextState;

  const nextRaidCd = state.day + WARFARE_CONFIG.raidCooldownDays;
  if (roll.value >= winOdds) {
    const loss = Math.min(freeEnforcers, c.strongholdFailLossMax);
    const gangAfterLoss = deductCombatUnits(normalizeGangState(gangAfterAmmo), loss);
    const prevHeat = safeNonNeg(state.heat);
    const nextHeat = clamp(roundTo(prevHeat + c.strongholdFailHeatGain, 1), 0, 100);
    let failState: GameState = {
      ...state,
      prngState: rng,
      gang: gangAfterLoss,
      assets: clampAssetGarrisons(state.assets, gangAfterLoss.enforcers, gangAfterLoss.combatUnits),
      heat: nextHeat,
      warfare: { ...wf, raidCooldownUntil: nextRaidCd },
    };
    failState = addWantedPoints(failState, Math.round(65 * diff.wantedGainMult), {
      identifyOnAdd: true,
      frontCoverApplies: false,
      godfatherApplies: true,
      actorId,
      agency: 'fbi',
    });
    failState = recordLedger(
      failState,
      {
        category: 'gang',
        kind: 'war_stronghold_fail',
        cityId: don.homeCityId,
        heatDelta: roundTo(nextHeat - prevHeat, 1),
        titleAr: `فشل الضربة القاضية على مقر ${don.nameAr}`,
        titleEn: `Stronghold Strike Failed: ${don.nameEn}`,
        detailAr: `فرصة النجاح كانت ${winOddsPct}% (${playerFp} FP ضد ${guardFp} حراسة) • خسارة ${loss} مقاتلين • تبريد ${WARFARE_CONFIG.raidCooldownDays} يوم`,
        detailEn: `Odds were ${winOddsPct}% (${playerFp} FP vs ${guardFp} Guard FP) • Lost ${loss} fighter(s) • ${WARFARE_CONFIG.raidCooldownDays}d cooldown`,
        severity: 'danger',
      },
      { totalFightersLost: loss }
    );
    return appendWarLog(
      failState,
      'danger',
      `فشلت الضربة القاضية على مقر ${don.nameAr} (فرصة النجاح ${winOddsPct}% — ${playerFp} FP ضد ${guardFp} حراسة)! خسرت ${loss} مقاتلين وارتفعت الحرارة +${c.strongholdFailHeatGain}% (تبريد ${WARFARE_CONFIG.raidCooldownDays} يوم).`,
      `Stronghold strike on ${don.nameEn} FAILED (${winOddsPct}% odds — ${playerFp} FP vs ${guardFp} Guard FP)! Lost ${loss} fighter(s), +${c.strongholdFailHeatGain}% Heat (${WARFARE_CONFIG.raidCooldownDays}d cooldown).`
    );
  }

  const spoils = Math.min(
    c.strongholdWinSpoilsMax,
    Math.round(safeNonNeg(don.cash) * c.strongholdWinSpoilsShare)
  );
  let next: GameState = {
    ...state,
    prngState: rng,
    gang: gangAfterAmmo,
    dirtyCash: safeNonNeg(state.dirtyCash) + spoils,
    heat: clamp(roundTo(safeNonNeg(state.heat) + c.strongholdWinHeatGain, 1), 0, 100),
    warfare: { ...wf, raidCooldownUntil: nextRaidCd, sanctionedUntilDay: nextSanctionedUntil },
  };

  // BUG-004 Fix: Assassinating a rival Don's stronghold triggers serious Federal Wanted Points
  next = addWantedPoints(next, Math.round(135 * diff.wantedGainMult), {
    identifyOnAdd: true,
    frontCoverApplies: false,
    godfatherApplies: true,
    actorId,
    agency: 'fbi',
  });

  next = applyWarfareUnderworldStanding(next, {
    brokePax,
    brokeGrace,
    hasJustCause,
    unprovokedDelta: c.strongholdUnprovokedInfamy,
    paxAr: `خرق هدنة المجلس العليا بتصفية مقر ${don.nameAr}`,
    paxEn: `Broke Pax Mafiosa Ceasefire by eliminating ${don.nameEn}'s stronghold`,
    graceAr: `خرق حصانة الدم بتصفية مقر ${don.nameAr}`,
    graceEn: `Violated Blood Law Grace by eliminating ${don.nameEn}'s stronghold`,
    honorAr: `تصفية شريفة ومشروعة لمقر ${don.nameAr}`,
    honorEn: `Justified stronghold elimination of ${don.nameEn}`,
    unprovokedAr: `تصفية دموية غير مبررة لمقر ${don.nameAr}`,
    unprovokedEn: `Unprovoked stronghold assassination of ${don.nameEn}`,
  });

  next = awardReputation(
    next,
    c.strongholdRpReward,
    `الضربة القاضية وتصفية مقر ${don.nameAr}`,
    `Final Stronghold Elimination of ${don.nameEn}`,
    { milestoneKey: `elim_${targetRivalId}`, actorId }
  );

  return eliminateSyndicateDon(
    next,
    targetRivalId,
    `تصفية مقر الدون نهائيًا (+$${formatUsd(spoils)})`,
    `Stronghold permanently eliminated (+$${formatUsd(spoils)})`
  );
}

/** Negotiate a 15-day Blood Feud Truce with a rival Don. */
export function negotiateWarTruce(
  state: GameState,
  rivalId: string,
  actorId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state)) return state;
  const wf = normalizeWarfareState(state.warfare);
  if (!isAtWar(wf, actorId, rivalId, state.day)) return state;

  const c = WARFARE_CONSTANTS;
  const rival = state.rivals.find((r) => r.id === rivalId);
  const truceMult = getDifficultyConfig(state.difficulty).bribeCostMult;
  const rivalNw = safeNonNeg(rival?.netWorth, c.truceFallbackRivalNw) || c.truceFallbackRivalNw;
  const cost = Math.round(
    clamp(Math.round(rivalNw * c.truceRivalNwRate), WARFARE_CONFIG.truceBaseCost, c.truceMaxBaseCost) *
      truceMult
  );
  const paid = spendWarFunds(state, cost);
  if (!paid) return state;

  const nextWars = wf.activeWars.filter(
    (w) => !((w.actorA === actorId && w.actorB === rivalId) || (w.actorA === rivalId && w.actorB === actorId))
  );
  const next = appendWarLog(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      bank: { ...state.bank, checking: paid.checking },
      warfare: { ...wf, activeWars: nextWars },
    },
    'info',
    `وقّعت هدنة سلام مع ${rival?.nameAr || rivalId} مقابل $${formatUsd(cost)} وأنهيت حالة الحرب!`,
    `Signed a formal Truce with ${rival?.nameEn || rivalId} for $${formatUsd(cost)}, ending the Blood Feud!`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'war_truce',
    cityId: state.cityId,
    cashDelta: -cost,
    titleAr: `هدنة حرب مع ${rival?.nameAr || rivalId}`,
    titleEn: `War Truce with ${rival?.nameEn || rivalId}`,
    detailAr: `تعويض سلام -$${formatUsd(cost)}`,
    detailEn: `Peace settlement -$${formatUsd(cost)}`,
    severity: 'neutral',
  });
}

/** Internal pure helper: escalates a defied or expired Ultimatum into Blood Feud + Casus Belli. */
export function escalateUltimatumToWar(
  state: GameState,
  wf: CartelWarfareState,
  ult: RivalUltimatum,
  actorId: string
): GameState {
  const nextWars = [...wf.activeWars];
  if (!isAtWar(wf, actorId, ult.fromRivalId, state.day)) {
    nextWars.push({
      id: `war-ult-${ult.fromRivalId}-${state.day}`,
      actorA: ult.fromRivalId,
      actorB: actorId,
      startedDay: state.day,
      expiresDay: state.day + WARFARE_CONFIG.warDurationDays,
      aggressorId: ult.fromRivalId,
      casualtiesA: 0,
      casualtiesB: 0,
    });
  }
  const nextGrievances: CasusBelliRecord[] = [
    ...wf.grievances,
    {
      id: `cb-ult-${actorId}-${ult.fromRivalId}-${state.day}`,
      victimId: actorId,
      againstId: ult.fromRivalId,
      reasonAr: `تحدّي إنذار ابتزاز من ${ult.fromNameAr}`,
      reasonEn: `Defied extortion ultimatum from ${ult.fromNameEn}`,
      createdDay: state.day,
      expiresDay: state.day + WARFARE_CONFIG.casusBelliDays,
      consumed: false,
    },
  ];
  return appendWarLog(
    {
      ...state,
      warfare: {
        ...wf,
        activeWars: nextWars,
        grievances: nextGrievances.slice(-WARFARE_CONSTANTS.grievancesCap),
        pendingUltimatum: null,
      },
    },
    'danger',
    `رفضت إنذار ${ult.fromNameAr}! اندلعت حرب مفتوحة وحصلت على حق ثأر شريف (Casus Belli) للرد عليه بدون خسارة سمعة!`,
    `Defied ${ult.fromNameEn}'s ultimatum! Open war declared—you now hold valid Casus Belli to retaliate with Honor!`
  );
}

/** Respond to a Rival Don's Ultimatum ('pay' tribute for peace, or 'defy' to trigger Blood Feud + Casus Belli!). */
export function respondToUltimatum(
  state: GameState,
  choice: 'pay' | 'defy',
  actorId: string = 'player'
): GameState {
  if (choice !== 'pay' && choice !== 'defy') return state;
  if (isActionCrisisLocked(state)) return state;
  const wf = normalizeWarfareState(state.warfare);
  const ult = wf.pendingUltimatum;
  if (!ult) return state;

  if (choice === 'pay') {
    const paid = spendWarFunds(state, ult.demandCash);
    if (!paid) return state;
    const next = appendWarLog(
      {
        ...state,
        dirtyCash: paid.dirtyCash,
        cleanCash: paid.cleanCash,
        bank: { ...state.bank, checking: paid.checking },
        warfare: { ...wf, pendingUltimatum: null },
      },
      'info',
      `دفعت $${formatUsd(ult.demandCash)} لتسوية إنذار ${ult.fromNameAr} وتجنّبت اندلاع حرب مفتوحة.`,
      `Paid $${formatUsd(ult.demandCash)} to settle ${ult.fromNameEn}'s ultimatum and avert open war.`
    );
    return recordLedger(next, {
      category: 'empire',
      kind: 'ultimatum_paid',
      cityId: ult.cityId,
      cashDelta: -ult.demandCash,
      titleAr: `تسوية إنذار: ${ult.fromNameAr}`,
      titleEn: `Settled Ultimatum: ${ult.fromNameEn}`,
      detailAr: `دفع -$${formatUsd(ult.demandCash)} لتفادي الحرب`,
      detailEn: `Paid -$${formatUsd(ult.demandCash)} to avert war`,
      severity: 'warn',
    });
  }

  return escalateUltimatumToWar(state, wf, ult, actorId);
}
