import { ASSET_BLUEPRINT_MAP } from '../data/assets';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { getModeConfig } from '../data/modes';
import { WEAPON_CATALOG, deductCombatUnits, normalizeGangState } from '../data/upgrades';
import { clampAssetGarrisons, getAvailableEnforcers } from './assets';
import { computeCombatDeployment, getActiveFirepower } from './combat';
import { adjustCityThirst, getStashUsedWeight } from './economy';
import { COUNCIL_V2_CONFIG, isActorCouncilSanctioned, isPaxMafiosaActive } from './councilDecrees';
import { isLayingLow } from './heatOps';
import { recordLedger } from './ledger';
import { getCargoCapacity, getCargoUsed, getNetWorth } from './market';
import { applySabotageMarketShareHit, purgeActorFromMarketControl } from './monopoly';
import { nextRand } from './prng';
import { awardReputation } from './reputation';
import {
  isCommissionGraceActive,
  normalizeSyndicateWorldState,
} from './syndicates';
import {
  CartelWar,
  CartelWarfareState,
  CasusBelliRecord,
  FacilityRaidMode,
  FallenSyndicate,
  GameState,
  PagerMessage,
  ProductionAsset,
  RivalUltimatum,
  RivalWarResponse,
  SyndicateActor,
} from './types';
import { shiftUnderworldRep } from './underworld';
import { addWantedPoints } from './wanted';

export const WARFARE_CONFIG = {
  raidCooldownDays: 2,
  warDurationDays: 15,
  casusBelliDays: 15,
  ultimatumWindowDays: 2,
  graceBreakInfamyPenalty: -350,
  graceBreakSanctionDays: 15,
  unprovokedSmashInfamy: -130,
  unprovokedBurnInfamy: -210,
  justifiedRetaliationHonor: 65,
  rpgDemolitionBonusMult: 1.35,
  overflowFenceRate: 0.4,
  burnSealDays: 12,
  bankruptcyCashFloor: 12_000,
  bankruptcyDaysRequired: 3,
  capitulationPowerRatio: 3.0,
  capitulationMaxRivalNw: 160_000,
  truceBaseCost: 22_000,
} as const;

export function createInitialWarfareState(): CartelWarfareState {
  return {
    activeWars: [],
    grievances: [],
    pendingUltimatum: null,
    raidCooldownUntil: 1,
    sanctionedUntilDay: 0,
    eliminatedCount: 0,
  };
}

export function normalizeWarfareState(
  raw?: Partial<CartelWarfareState> | null
): CartelWarfareState {
  if (!raw || typeof raw !== 'object') return createInitialWarfareState();
  const num = (v: unknown, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : fb;

  const activeWars: CartelWar[] = Array.isArray(raw.activeWars)
    ? raw.activeWars
        .filter((w) => w && typeof w.id === 'string' && typeof w.actorA === 'string' && typeof w.actorB === 'string')
        .map((w) => ({
          id: w.id,
          actorA: w.actorA,
          actorB: w.actorB,
          startedDay: Math.max(1, num(w.startedDay, 1)),
          expiresDay: Math.max(1, num(w.expiresDay, 15)),
          aggressorId: typeof w.aggressorId === 'string' ? w.aggressorId : w.actorA,
          casualtiesA: Math.max(0, num(w.casualtiesA, 0)),
          casualtiesB: Math.max(0, num(w.casualtiesB, 0)),
          lastStrikeDay: w.lastStrikeDay !== undefined ? Math.max(1, num(w.lastStrikeDay, 1)) : undefined,
        }))
    : [];

  const grievances: CasusBelliRecord[] = Array.isArray(raw.grievances)
    ? raw.grievances
        .filter((g) => g && typeof g.id === 'string' && typeof g.victimId === 'string' && typeof g.againstId === 'string')
        .map((g) => ({
          id: g.id,
          victimId: g.victimId,
          againstId: g.againstId,
          reasonAr: typeof g.reasonAr === 'string' ? g.reasonAr : '',
          reasonEn: typeof g.reasonEn === 'string' ? g.reasonEn : '',
          createdDay: Math.max(1, num(g.createdDay, 1)),
          expiresDay: Math.max(1, num(g.expiresDay, 15)),
          consumed: Boolean(g.consumed),
        }))
    : [];

  const pendingUltimatum: RivalUltimatum | null =
    raw.pendingUltimatum &&
    typeof raw.pendingUltimatum.id === 'string' &&
    typeof raw.pendingUltimatum.fromRivalId === 'string'
      ? {
          id: raw.pendingUltimatum.id,
          fromRivalId: raw.pendingUltimatum.fromRivalId,
          fromNameAr: raw.pendingUltimatum.fromNameAr || raw.pendingUltimatum.fromRivalId,
          fromNameEn: raw.pendingUltimatum.fromNameEn || raw.pendingUltimatum.fromRivalId,
          cityId: CITY_MAP[raw.pendingUltimatum.cityId] ? raw.pendingUltimatum.cityId : 'bronx',
          demandCash: Math.max(5_000, num(raw.pendingUltimatum.demandCash, 15_000)),
          issuedDay: Math.max(1, num(raw.pendingUltimatum.issuedDay, 1)),
          deadlineDay: Math.max(1, num(raw.pendingUltimatum.deadlineDay, 3)),
          reasonAr: raw.pendingUltimatum.reasonAr || '',
          reasonEn: raw.pendingUltimatum.reasonEn || '',
        }
      : null;

  return {
    activeWars,
    grievances,
    pendingUltimatum,
    raidCooldownUntil: Math.max(1, num(raw.raidCooldownUntil, 1)),
    sanctionedUntilDay: Math.max(0, num(raw.sanctionedUntilDay, 0)),
    eliminatedCount: Math.max(0, num(raw.eliminatedCount, 0)),
  };
}

export function isAtWar(
  warfare: CartelWarfareState | undefined,
  actorA: string,
  actorB: string,
  currentDay: number
): boolean {
  if (!warfare) return false;
  return warfare.activeWars.some(
    (w) =>
      w.expiresDay >= currentDay &&
      ((w.actorA === actorA && w.actorB === actorB) ||
        (w.actorA === actorB && w.actorB === actorA))
  );
}

export function hasValidCasusBelli(
  warfare: CartelWarfareState | undefined,
  victimId: string,
  againstId: string,
  currentDay: number
): boolean {
  if (!warfare) return false;
  return warfare.grievances.some(
    (g) =>
      !g.consumed &&
      g.expiresDay >= currentDay &&
      g.victimId === victimId &&
      g.againstId === againstId
  );
}

export function isCommissionSanctioned(
  warfare: CartelWarfareState | undefined,
  currentDay: number
): boolean {
  if (!warfare) return false;
  return currentDay < (warfare.sanctionedUntilDay ?? 0);
}

/**
 * Rational AI Strategy Evaluator (Zero mindless suicide attacks!):
 * - powerRatio >= 0.75 (or aggressive enforcer >= 0.65) -> Vendetta (Blood Feud)
 * - powerRatio 0.40..0.74 -> Asymmetric Response (police tip-off + sabotage)
 * - powerRatio < 0.40 -> Concede & Retreat (surrenders contested turf to preserve survival)
 */
export function evaluateRivalWarResponse(
  rival: Pick<SyndicateActor, 'firepower' | 'archetype'>,
  attackerFp: number
): RivalWarResponse {
  const safeAttacker = Math.max(25, attackerFp);
  const ratio = rival.firepower / safeAttacker;
  const vendettaThreshold =
    rival.archetype === 'enforcer' ? 0.65 : rival.archetype === 'ghost' || rival.archetype === 'snitch' ? 0.9 : 0.75;
  if (ratio >= vendettaThreshold) return 'vendetta';
  if (ratio >= 0.4) return 'asymmetric';
  return 'concede';
}

export function canRaidFacilityLocally(
  state: GameState,
  targetCityId: string
): boolean {
  if (state.cityId === targetCityId) return true;
  return Boolean(state.stashHouses?.[targetCityId]);
}

function appendWarLog(
  state: GameState,
  type: PagerMessage['type'],
  textAr: string,
  textEn: string
): GameState {
  const nextSeq = state.logSeq + 1;
  return {
    ...state,
    logSeq: nextSeq,
    pagerLog: [{ id: `log-${nextSeq}`, day: state.day, type, textAr, textEn }, ...state.pagerLog].slice(0, 80),
  };
}

function spendWarFunds(
  state: GameState,
  amount: number
): { dirtyCash: number; cleanCash: number; checking: number } | null {
  const total = state.dirtyCash + state.cleanCash + state.bank.checking;
  if (total < amount) return null;
  let rem = amount;
  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  let checking = state.bank.checking;
  const d = Math.min(dirtyCash, rem);
  dirtyCash -= d;
  rem -= d;
  const c = Math.min(cleanCash, rem);
  cleanCash -= c;
  rem -= c;
  if (rem > 0) checking = Math.max(0, checking - rem);
  return { dirtyCash, cleanCash, checking };
}

/**
 * Eliminates a defeated/bankrupt/capitulated Commission Don cleanly into fallenSyndicates,
 * clears their active wars/listings, and checks Last Don Standing victory in Domination mode!
 */
export function eliminateSyndicateDon(
  state: GameState,
  targetId: string,
  reasonAr: string,
  reasonEn: string
): GameState {
  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const targetDon = world.dons[targetId];
  const targetRival = state.rivals.find((r) => r.id === targetId);
  if (!targetDon && !targetRival) return state;

  const fallenEntry: FallenSyndicate = {
    id: targetId,
    nameAr: targetDon?.nameAr || targetRival?.nameAr || targetId,
    nameEn: targetDon?.nameEn || targetRival?.nameEn || targetId,
    archetype: targetDon?.archetype || targetRival?.archetype || 'smuggler',
    homeCityId: targetDon?.homeCityId || targetRival?.homeCityId || targetRival?.cityId || 'bronx',
    eliminatedDay: state.day,
    reasonAr,
    reasonEn,
  };

  const nextDons = { ...world.dons };
  delete nextDons[targetId];

  const nextRivals = state.rivals.filter((r) => r.id !== targetId);
  const nextListings = (state.wholesaleListings || []).filter((l) => l.sellerId !== targetId);

  const wf = normalizeWarfareState(state.warfare);
  const nextWars = wf.activeWars.filter((w) => w.actorA !== targetId && w.actorB !== targetId);
  const nextUlt = wf.pendingUltimatum?.fromRivalId === targetId ? null : wf.pendingUltimatum;

  // Transfer Council Godfather seat cleanly if the eliminated Don held it
  let nextCouncil = state.council;
  if (state.council.godfatherId === targetId) {
    nextCouncil = {
      ...state.council,
      godfatherId: 'player',
      godfatherNameAr: 'أنت (الزعيم)',
      godfatherNameEn: 'You (Boss)',
    };
  }

  const purgedMarketControl = purgeActorFromMarketControl(state.marketControl, targetId);

  let next: GameState = {
    ...state,
    rivals: nextRivals,
    wholesaleListings: nextListings,
    marketControl: purgedMarketControl,
    council: nextCouncil,
    syndicateWorld: {
      ...world,
      dons: nextDons,
      fallenSyndicates: [fallenEntry, ...world.fallenSyndicates].slice(0, 30),
    },
    warfare: {
      ...wf,
      activeWars: nextWars,
      pendingUltimatum: nextUlt,
      eliminatedCount: wf.eliminatedCount + 1,
    },
  };

  next = appendWarLog(
    next,
    'success',
    `سقوط عائلة كبرى! تم القضاء على «${fallenEntry.nameAr}» (${reasonAr}) وإخراجه من الخريطة نهائيًا!`,
    `SYNDICATE ELIMINATED! "${fallenEntry.nameEn}" has fallen (${reasonEn}) and been wiped off the map!`
  );

  next = recordLedger(next, {
    category: 'empire',
    kind: 'syndicate_eliminated',
    cityId: fallenEntry.homeCityId,
    titleAr: `تصفية عائلة: ${fallenEntry.nameAr}`,
    titleEn: `Eliminated Syndicate: ${fallenEntry.nameEn}`,
    detailAr: reasonAr,
    detailEn: reasonEn,
    severity: 'positive',
  });

  // Check Last Don Standing Victory in Domination Mode!
  const modeCfg = getModeConfig(next.gameMode);
  if (modeCfg.victoryRule === 'last_don_standing' && Object.keys(nextDons).length === 0) {
    next = {
      ...next,
      gameOver: true,
      victory: true,
      endReasonAr: `انتصار مطلق (الناجي الأخير)! قضيت على جميع العائلات المنافسة وأصبحت العرّاب الأوحد للعالم السفلي في اليوم ${next.day}.`,
      endReasonEn: `SUPREME DON VICTORY (Last Don Standing)! You eliminated every rival syndicate and conquered the entire underworld on Day ${next.day}.`,
    };
  }

  return next;
}

/**
 * Kinetic Facility Raid:
 * - 'smash_grab': Steals 55%–80% of stored items (Anti-Teleport: local city or local Stash required; overflow fenced at 40% cash).
 * - 'loot_burn': Steals stored items first, then burns/demolishes the rival facility (RPG-7 grants +35% demolition bonus!).
 * Never seizes the building itself (zero Free Tier-4 Factory exploit!).
 */
export function raidRivalFacility(
  state: GameState,
  targetRivalId: string,
  facilityId: string,
  mode: FacilityRaidMode,
  actorId: string = 'player'
): GameState {
  if (
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending ||
    isLayingLow(state)
  ) {
    return state;
  }
  const modeCfg = getModeConfig(state.gameMode);
  if (!modeCfg.allowKineticWarfare) return state;

  const wf = normalizeWarfareState(state.warfare);
  if (state.day < wf.raidCooldownUntil) return state;

  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const targetDon = world.dons[targetRivalId];
  if (!targetDon) return state;

  const assetIdx = targetDon.assets.findIndex((a) => a.id === facilityId && a.sealedDaysLeft <= 0);
  if (assetIdx === -1) return state;
  const targetAsset = targetDon.assets[assetIdx];

  // Anti-Teleport Realism Rule: Must be in target city OR own a local Stash House there
  if (!canRaidFacilityLocally(state, targetAsset.cityId)) return state;

  const freeEnforcers = getAvailableEnforcers(state);
  if (freeEnforcers < 2) return state;

  const g = normalizeGangState(state.gang);
  const deployment = computeCombatDeployment(state);
  const basePlayerFp = deployment.totalFirepower;
  // C2-06 Fix: Enforce ammoPerFight (2 rockets/launcher) & condition > 10 so 1 lone rocket cannot grant +35% demolition bonus!
  const rpgReadyCount =
    deployment.canUseHeavy && (g.arsenal.rpg_7?.condition ?? 0) > 10
      ? Math.min(g.arsenal.rpg_7?.qty ?? 0, Math.floor((g.arsenal.rpg_7?.ammo ?? 0) / 2))
      : 0;
  const hasRpg = rpgReadyCount > 0;

  // Anti-Exploit: Kinetic raids consume real deployed ammo, 1 RPG rocket on Loot & Burn, and wear condition down to 0 (genuinely jams!)
  const spentArsenal = { ...g.arsenal };
  for (const w of WEAPON_CATALOG) {
    spentArsenal[w.id] = { ...g.arsenal[w.id] };
  }
  let rpgSpentInCombat = false;
  for (const asgn of deployment.assignments) {
    const st = spentArsenal[asgn.weaponId];
    if (st && st.qty > 0) {
      const usedAmmo = Math.min(st.ammo, Math.max(1, Math.ceil(asgn.count * asgn.ammoPerFight * 0.5)));
      st.ammo -= usedAmmo;
      st.condition = Math.max(0, st.condition - 5);
      if (asgn.weaponId === 'rpg_7' && usedAmmo > 0) rpgSpentInCombat = true;
    }
  }
  if (mode === 'loot_burn' && hasRpg && !rpgSpentInCombat && spentArsenal.rpg_7.ammo > 0) {
    spentArsenal.rpg_7.ammo = Math.max(0, spentArsenal.rpg_7.ammo - 1);
    spentArsenal.rpg_7.condition = Math.max(0, spentArsenal.rpg_7.condition - 8);
  }
  const armedAfterAmmo = normalizeGangState({ ...g, arsenal: spentArsenal });
  const rpgBonusFp =
    mode === 'loot_burn' && hasRpg
      ? Math.min(
          Math.round(basePlayerFp * (WARFARE_CONFIG.rpgDemolitionBonusMult - 1)),
          rpgReadyCount * 160
        )
      : 0;
  const effectiveAttackFp = basePlayerFp + rpgBonusFp;
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const siteDefenseFp = Math.max(
    45,
    Math.round((targetAsset.garrison * 42 + targetAsset.tier * 35 + targetDon.firepower * 0.25) * diff.warAggressionMult)
  );

  const city = CITY_MAP[targetAsset.cityId];
  const policeMult = city?.policeMult ?? 1.2;

  let rng = ((state.prngState ^ Math.imul(state.day + 31, 0x9e3779b9)) >>> 0) || 42;
  const rFight = nextRand(rng);
  rng = rFight.nextState;

  const winChance = Math.max(
    0.15,
    Math.min(0.92, (effectiveAttackFp / Math.max(1, effectiveAttackFp + siteDefenseFp)) * 1.18)
  );
  const victory = rFight.value < winChance;

  // Check Pax Mafiosa Ceasefire, Blood Law Grace Period & Casus Belli (including official Commission Sanctions!)
  const sanctionedTarget = isActorCouncilSanctioned(state.council, targetRivalId, state.day);
  const hasJustCause =
    sanctionedTarget || hasValidCasusBelli(wf, actorId, targetRivalId, state.day);
  const brokePax = isPaxMafiosaActive(state.council, state.day) && !sanctionedTarget;
  const brokeGrace = isCommissionGraceActive(targetDon, state.day) && !hasJustCause;

  // Consume 1 Casus Belli if used (prevents infinite Honor farming!)
  let nextGrievances = wf.grievances.map((gr) => ({ ...gr }));
  if (hasJustCause) {
    const idxG = nextGrievances.findIndex(
      (gr) => !gr.consumed && gr.expiresDay >= state.day && gr.victimId === actorId && gr.againstId === targetRivalId
    );
    if (idxG !== -1) nextGrievances[idxG].consumed = true;
  }

  // Geography + Difficulty Scaled Heat & WP: heavy gunfire in Tokyo/London sparks massive crackdown!
  const baseHeat = mode === 'loot_burn' ? 16 : 9;
  const heatGain = Math.min(40, Math.round(baseHeat * policeMult * diff.heatGainMult * 10) / 10);
  const wpGain = Math.round((mode === 'loot_burn' ? 95 : 45) * policeMult * diff.wantedGainMult);

  let nextDirtyCash = state.dirtyCash;
  let nextInventory = { ...state.inventory };
  let nextStashHouses = state.stashHouses ? { ...state.stashHouses } : {};
  let nextGang = armedAfterAmmo;
  let playerCasualties = 0;
  let lootedUnits = 0;
  let fencedCash = 0;
  let concedeCash = 0;
  let burnedSite = false;

  const updatedAssets: ProductionAsset[] = targetDon.assets.map((a) => ({ ...a }));
  let nextDonFp = targetDon.firepower;
  let nextDonEnforcers = targetDon.enforcers;
  let nextDonCash = targetDon.cash;
  let nextMarketControl = state.marketControl;
  let nextThirst = state.thirst || {};

  if (victory) {
    playerCasualties = rFight.value > winChance * 0.55 ? Math.min(freeEnforcers - 1, 1) : 0;
    if (playerCasualties > 0) {
      nextGang = deductCombatUnits(nextGang, playerCasualties);
    }

    // Loot 55%..80% of stored items (strictly obeying free Cargo/Stash weight; overflow fences at 40% cash)
    const lootFrac = mode === 'loot_burn' ? 0.8 : 0.65;
    const rawLoot = Math.min(
      targetAsset.storedQty,
      Math.max(targetAsset.storedQty > 0 ? 1 : 0, Math.round(targetAsset.storedQty * lootFrac))
    );
    const com = COMMODITY_MAP[targetAsset.commodityId];
    if (rawLoot > 0 && com) {
      let remainingLoot = rawLoot;
      if (state.cityId === targetAsset.cityId) {
        const freeW = Math.max(0, getCargoCapacity(state) - getCargoUsed(nextInventory));
        const fitPocket = Math.min(remainingLoot, Math.floor(freeW / com.weight));
        if (fitPocket > 0) {
          const prev = nextInventory[com.id];
          const nextQty = (prev?.qty ?? 0) + fitPocket;
          const prevAvg = prev?.avgCost ?? 0;
          const prevPur = prev?.purity ?? 1;
          nextInventory[com.id] = {
            qty: nextQty,
            avgCost: Math.max(1, Math.round(((prev?.qty ?? 0) * prevAvg) / nextQty)),
            purity: Number((((prev?.qty ?? 0) * prevPur + fitPocket * (targetAsset.storedPurity || 1)) / nextQty).toFixed(3)),
          };
          lootedUnits += fitPocket;
          remainingLoot -= fitPocket;
        }
      }
      const localHouse = nextStashHouses[targetAsset.cityId];
      if (remainingLoot > 0 && localHouse) {
        const freeStW = Math.max(0, localHouse.capacity - getStashUsedWeight(localHouse));
        const fitStash = Math.min(remainingLoot, Math.floor(freeStW / com.weight));
        if (fitStash > 0) {
          const prevSt = localHouse.items[com.id] || {
            qty: 0,
            avgCost: 1,
            purity: targetAsset.storedPurity || 1,
            dripEnabled: false,
          };
          const nextQty = prevSt.qty + fitStash;
          nextStashHouses = {
            ...nextStashHouses,
            [targetAsset.cityId]: {
              ...localHouse,
              items: {
                ...localHouse.items,
                [com.id]: {
                  ...prevSt,
                  qty: nextQty,
                  purity: Number(((prevSt.qty * prevSt.purity + fitStash * (targetAsset.storedPurity || 1)) / nextQty).toFixed(3)),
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
        nextDirtyCash += fencedCash;
      }
    }

    // Apply facility damage (High Alert on Smash & Grab; Permanent Destruction or 12d Burn on Loot & Burn)
    if (mode === 'loot_burn') {
      burnedSite = true;
      if (hasRpg || targetAsset.tier <= 1) {
        updatedAssets.splice(assetIdx, 1);
      } else {
        updatedAssets[assetIdx] = {
          ...updatedAssets[assetIdx],
          storedQty: 0,
          sealedDaysLeft: WARFARE_CONFIG.burnSealDays,
          assetHeat: 75,
          garrison: Math.max(0, updatedAssets[assetIdx].garrison - 1),
        };
      }
      nextThirst = adjustCityThirst(nextThirst, targetAsset.cityId, targetAsset.commodityId, 28);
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
        storedQty: Math.max(0, targetAsset.storedQty - rawLoot),
        assetHeat: Math.min(100, targetAsset.assetHeat + 20),
        garrison: updatedAssets[assetIdx].garrison + 1, // High Alert reinforcement!
      };
    }

    nextDonFp = Math.max(20, Math.round(targetDon.firepower * (mode === 'loot_burn' ? 0.78 : 0.88)));
    nextDonEnforcers = Math.max(1, Math.round(nextDonFp / 32));
    nextDonCash = Math.max(0, Math.round(targetDon.cash * (mode === 'loot_burn' ? 0.8 : 0.92)));
  } else {
    // Repelled! Player takes heavier casualties and leaves empty-handed
    playerCasualties = Math.min(freeEnforcers, Math.max(1, Math.ceil(freeEnforcers * 0.25)));
    nextGang = deductCombatUnits(nextGang, playerCasualties);
  }

  // Rational Bidirectional AI Response (Vendetta vs Asymmetric vs Concede & Retreat!)
  const response = evaluateRivalWarResponse(
    { firepower: nextDonFp, archetype: targetDon.archetype },
    effectiveAttackFp
  );
  let nextWars = [...wf.activeWars];
  let responseHeatExtra = 0;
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
        casualtiesA: playerCasualties,
        casualtiesB: victory ? 2 : 1,
        lastStrikeDay: state.day,
      });
    }
    responseAr = `أعلن ${targetDon.nameAr} ثأرًا وحربًا مفتوحة ضدك لمدة ${WARFARE_CONFIG.warDurationDays} يومًا!`;
    responseEn = `${targetDon.nameEn} declared a ${WARFARE_CONFIG.warDurationDays}-day Blood Feud Vendetta against you!`;
  } else if (response === 'asymmetric') {
    responseHeatExtra = 8;
    responseAr = `ردّ ${targetDon.nameAr} بحرب غير متماثلة وسرّب تحركاتك للشرطة (+8% Heat) بدلاً من المواجهة المباشرة.`;
    responseEn = `${targetDon.nameEn} avoided a frontal clash and leaked your raid to police (+8% Heat).`;
  } else {
    // Concede & Retreat: Weak rival surrenders local turf & pays peace tribute to stop bleeding!
    concedeCash = Math.min(nextDonCash, Math.max(4_000, Math.round(nextDonCash * 0.18)));
    nextDonCash = Math.max(0, nextDonCash - concedeCash);
    nextDirtyCash += concedeCash;
    nextMarketControl = applySabotageMarketShareHit(
      nextMarketControl,
      targetAsset.cityId,
      targetDon.specialtyCommodities,
      targetRivalId,
      actorId
    );
    responseAr = `تراجع ${targetDon.nameAr} لضعفه النسبي وتنازل عن نفوذه في ${city?.nameAr || targetAsset.cityId} ودفع $${concedeCash.toLocaleString()} لتفادي الدمار الشامل!`;
    responseEn = `${targetDon.nameEn} conceded defeat in ${city?.nameEn || targetAsset.cityId}, surrendering local turf and paying $${concedeCash.toLocaleString()} to cut losses!`;
  }

  // Target gains Casus Belli against player; if Grace Period was broken, ALL honorable Dons gain Casus Belli!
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

  const nextDonAssetEq = updatedAssets.reduce((s, a) => s + Math.round(a.investedCapEx * 0.55), 0);
  const nextDonNw = Math.max(0, nextDonCash + nextDonAssetEq);
  nextDons[targetRivalId] = {
    ...targetDon,
    assets: updatedAssets,
    cash: nextDonCash,
    netWorth: nextDonNw,
    firepower: nextDonFp,
    enforcers: nextDonEnforcers,
    relation: Math.max(-100, targetDon.relation - (mode === 'loot_burn' ? 50 : 30)),
    disruptedDaysLeft: Math.max(targetDon.disruptedDaysLeft, burnedSite ? 6 : 2),
    lastActionAr: responseAr,
    lastActionEn: responseEn,
  };

  const nextRivals = state.rivals.map((r) =>
    r.id === targetRivalId
      ? {
          ...r,
          netWorth: nextDonNw,
          relation: nextDons[targetRivalId].relation,
          disruptedDaysLeft: nextDons[targetRivalId].disruptedDaysLeft,
          lastActionAr: responseAr,
          lastActionEn: responseEn,
        }
      : r
  );

  let next: GameState = {
    ...state,
    prngState: rng,
    dirtyCash: nextDirtyCash,
    heat: Math.min(100, Math.round((state.heat + heatGain + responseHeatExtra) * 10) / 10),
    inventory: nextInventory,
    stashHouses: nextStashHouses,
    gang: nextGang,
    assets: playerCasualties > 0 ? clampAssetGarrisons(state.assets, nextGang.enforcers) : state.assets,
    rivals: nextRivals,
    thirst: nextThirst,
    marketControl: nextMarketControl,
    syndicateWorld: {
      ...world,
      dons: nextDons,
    },
    warfare: {
      ...wf,
      activeWars: nextWars,
      grievances: nextGrievances.slice(-40),
      raidCooldownUntil: state.day + WARFARE_CONFIG.raidCooldownDays,
      sanctionedUntilDay: nextSanctionedUntil,
    },
  };

  next = addWantedPoints(next, wpGain, {
    identifyOnAdd: true,
    frontCoverApplies: false,
    godfatherApplies: true,
    actorId,
    agency: policeMult >= 1.5 ? 'fbi' : 'local_pd',
  });

  // 3-Pillar Underworld Standing Integration (Pax Mafiosa Violation vs Grace Violation vs Casus Belli vs Unprovoked!)
  if (brokePax) {
    next = shiftUnderworldRep(
      next,
      COUNCIL_V2_CONFIG.paxMafiosaBreakInfamy,
      `خرق هدنة المجلس العليا (Pax Mafiosa) بالهجوم على ${targetDon.nameAr}`,
      `Broke Pax Mafiosa Commission Ceasefire by raiding ${targetDon.nameEn}`
    );
  } else if (brokeGrace) {
    next = shiftUnderworldRep(
      next,
      WARFARE_CONFIG.graceBreakInfamyPenalty,
      `خرق حصانة الدم ضد ${targetDon.nameAr} (عقوبة مجلس 15 يومًا!)`,
      `Violated Blood Law Grace against ${targetDon.nameEn} (15d Commission Sanction!)`
    );
  } else if (hasJustCause) {
    next = shiftUnderworldRep(
      next,
      WARFARE_CONFIG.justifiedRetaliationHonor,
      `ثأر شريف ومشروع ضد ${targetDon.nameAr}`,
      `Justified Honor Retaliation against ${targetDon.nameEn}`
    );
  } else {
    const infamyHit =
      mode === 'loot_burn' ? WARFARE_CONFIG.unprovokedBurnInfamy : WARFARE_CONFIG.unprovokedSmashInfamy;
    next = shiftUnderworldRep(
      next,
      infamyHit,
      `هجوم مسلح بدون مبرر على منشأة ${targetDon.nameAr}`,
      `Unprovoked armed raid on ${targetDon.nameEn}'s facility`
    );
  }

  if (victory) {
    next = awardReputation(
      next,
      mode === 'loot_burn' ? 55 : 30,
      `غارة كارتيل ناجحة ضد ${targetDon.nameAr}`,
      `Successful Cartel Raid against ${targetDon.nameEn}`,
      { actorId, milestoneKey: `war_raid_${targetRivalId}_m${Math.floor(state.day / 30)}` }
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
          fencedCash > 0 ? ` + $${fencedCash.toLocaleString()} تصريف فوري` : ''
        }${burnedSite ? ' وتم تدمير/تشميع المنشأة!' : '.'} ${responseAr}`
      : `فشلت عملية ${opAr} ضد ${targetDon.nameAr}! خسرت ${playerCasualties} مقاتلين. ${responseAr}`,
    victory
      ? `${opEn} succeeded on ${targetDon.nameEn}'s ${bp?.nameEn || targetAsset.typeId}! Looted ${lootedUnits}u${
          fencedCash > 0 ? ` + $${fencedCash.toLocaleString()} fenced overflow` : ''
        }${burnedSite ? ' and burned the facility!' : '.'} ${responseEn}`
      : `${opEn} repelled by ${targetDon.nameEn}! Lost ${playerCasualties} enforcer(s). ${responseEn}`
  );

  return recordLedger(next, {
    category: 'gang',
    kind: mode === 'loot_burn' ? 'war_loot_burn' : 'war_smash_grab',
    cityId: targetAsset.cityId,
    cashDelta: fencedCash + concedeCash > 0 ? fencedCash + concedeCash : undefined,
    heatDelta: Math.round((heatGain + responseHeatExtra) * 10) / 10,
    titleAr: `${opAr}: ${targetDon.nameAr}`,
    titleEn: `${opEn}: ${targetDon.nameEn}`,
    detailAr: victory
      ? `نهب ${lootedUnits} وحدة${burnedSite ? ' وتدمير المنشأة' : ''} • ${responseAr}`
      : `فشل الهجوم • خسارة ${playerCasualties} مقاتلين`,
    detailEn: victory
      ? `Looted ${lootedUnits}u${burnedSite ? ' & burned site' : ''} • ${responseEn}`
      : `Raid repelled • Lost ${playerCasualties} enforcer(s)`,
    severity: victory ? 'warn' : 'danger',
  });
}

/**
 * Elimination Method #2 (Anti-Turtling): Demand Unconditional Capitulation from a broken rival.
 */
export function demandSyndicateCapitulation(
  state: GameState,
  targetRivalId: string,
  actorId: string = 'player'
): GameState {
  // P2-01 Fix: Block during Go Dark, require overwhelming Firepower superiority, and enforce Pax Mafiosa / Grace / Heat / Infamy!
  if (
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending ||
    isLayingLow(state)
  ) {
    return state;
  }
  if (!getModeConfig(state.gameMode).allowSyndicateElimination) return state;

  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const don = world.dons[targetRivalId];
  if (!don) return state;

  const wf = normalizeWarfareState(state.warfare);
  // C2-01 [P0] Anti-Exploit: Block Day-1 remote 7-Don wipe! Must dismantle ALL active rival facilities first (activeSites === 0) AND respect raidCooldownUntil!
  if (state.day < wf.raidCooldownUntil) return state;
  const playerFp = getActiveFirepower(state);
  const activeSites = don.assets.filter((a) => a.sealedDaysLeft <= 0).length;
  const eligible =
    activeSites === 0 && playerFp >= Math.max(120, Math.round(don.firepower * 1.5));
  if (!eligible) return state;
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const sanctionedTarget = isActorCouncilSanctioned(state.council, targetRivalId, state.day);
  const hasJustCause =
    sanctionedTarget || hasValidCasusBelli(wf, actorId, targetRivalId, state.day);
  const brokePax = isPaxMafiosaActive(state.council, state.day) && !sanctionedTarget;
  const brokeGrace = isCommissionGraceActive(don, state.day) && !hasJustCause;
  const nextSanctionedUntil = brokeGrace
    ? Math.max(wf.sanctionedUntilDay, state.day + WARFARE_CONFIG.graceBreakSanctionDays)
    : wf.sanctionedUntilDay;

  const capHeat = Math.min(20, Math.round(8 * diff.heatGainMult * 10) / 10);
  const warSpoils = Math.min(80_000, Math.round(don.cash * 0.45));
  let withSpoils: GameState = {
    ...state,
    dirtyCash: state.dirtyCash + warSpoils,
    heat: Math.min(100, Math.round((state.heat + capHeat) * 10) / 10),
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
  withSpoils = addWantedPoints(withSpoils, Math.round(45 * diff.wantedGainMult), {
    identifyOnAdd: true,
    frontCoverApplies: false,
    godfatherApplies: true,
    actorId,
    agency: 'fbi',
  });
  if (brokePax) {
    withSpoils = shiftUnderworldRep(
      withSpoils,
      COUNCIL_V2_CONFIG.paxMafiosaBreakInfamy,
      `خرق هدنة المجلس العليا بفرض الاستسلام على ${don.nameAr}`,
      `Broke Pax Mafiosa Ceasefire by forcing ${don.nameEn}'s capitulation`
    );
  } else if (brokeGrace) {
    withSpoils = shiftUnderworldRep(
      withSpoils,
      WARFARE_CONFIG.graceBreakInfamyPenalty,
      `خرق حصانة الدم بفرض الاستسلام على ${don.nameAr}`,
      `Violated Blood Law Grace by forcing ${don.nameEn}'s capitulation`
    );
  } else if (hasJustCause) {
    withSpoils = shiftUnderworldRep(
      withSpoils,
      WARFARE_CONFIG.justifiedRetaliationHonor,
      `استسلام مشروع بعد ثأر شريف ضد ${don.nameAr}`,
      `Justified capitulation enforced on ${don.nameEn}`
    );
  } else {
    withSpoils = shiftUnderworldRep(
      withSpoils,
      -90,
      `فرض استسلام وحلّ قسري على ${don.nameAr}`,
      `Forced coercive dissolution of ${don.nameEn}`
    );
  }
  withSpoils = recordLedger(withSpoils, {
    category: 'gang',
    kind: 'war_capitulation',
    cityId: don.homeCityId,
    cashDelta: warSpoils > 0 ? warSpoils : undefined,
    heatDelta: capHeat,
    titleAr: `غنائم استسلام: ${don.nameAr}`,
    titleEn: `Capitulation Spoils: ${don.nameEn}`,
    detailAr: `حلّ العائلة القسري • +$${warSpoils.toLocaleString()} • +${capHeat}% Heat`,
    detailEn: `Forced dissolution • +$${warSpoils.toLocaleString()} • +${capHeat}% Heat`,
    severity: 'warn',
  });
  const rewarded = awardReputation(
    withSpoils,
    120,
    `استسلام غير مشروط من ${don.nameAr}`,
    `Unconditional Capitulation from ${don.nameEn}`,
    { milestoneKey: `elim_${targetRivalId}`, actorId }
  );
  return eliminateSyndicateDon(
    rewarded,
    targetRivalId,
    `استسلام وحلّ العائلة أمام تفوقك (+$${warSpoils.toLocaleString()} غنائم)`,
    `Unconditional capitulation & dissolution (+$${warSpoils.toLocaleString()} war spoils)`
  );
}

/**
 * Elimination Method #3 (Anti-Turtling): Final Stronghold Hit on a crippled rival (0 active facilities).
 */
export function executeStrongholdElimination(
  state: GameState,
  targetRivalId: string,
  actorId: string = 'player'
): GameState {
  if (
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending ||
    isLayingLow(state)
  ) {
    return state;
  }
  if (!getModeConfig(state.gameMode).allowSyndicateElimination) return state;

  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const don = world.dons[targetRivalId];
  if (!don) return state;

  const activeSites = don.assets.filter((a) => a.sealedDaysLeft <= 0).length;
  if (activeSites > 0) return state;

  // Anti-Teleport Realism Rule (Round 1 P0 #2): Stronghold Hit requires local city presence or local Stash House!
  if (!canRaidFacilityLocally(state, don.homeCityId)) return state;

  const freeEnforcers = getAvailableEnforcers(state);
  if (freeEnforcers < 3) return state;

  // Enforce Pax Mafiosa, Blood Law Grace Period & Casus Belli on Stronghold Hits too!
  const wf = normalizeWarfareState(state.warfare);
  const sanctionedTarget = isActorCouncilSanctioned(state.council, targetRivalId, state.day);
  const hasJustCause =
    sanctionedTarget || hasValidCasusBelli(wf, actorId, targetRivalId, state.day);
  const brokePax = isPaxMafiosaActive(state.council, state.day) && !sanctionedTarget;
  const brokeGrace = isCommissionGraceActive(don, state.day) && !hasJustCause;
  const nextSanctionedUntil = brokeGrace
    ? Math.max(wf.sanctionedUntilDay, state.day + WARFARE_CONFIG.graceBreakSanctionDays)
    : wf.sanctionedUntilDay;

  const gNorm = normalizeGangState(state.gang);
  const stDeploy = computeCombatDeployment(state);
  const playerFp = stDeploy.totalFirepower;
  const stArsenal = { ...gNorm.arsenal };
  for (const w of WEAPON_CATALOG) {
    stArsenal[w.id] = { ...gNorm.arsenal[w.id] };
  }
  for (const asgn of stDeploy.assignments) {
    const st = stArsenal[asgn.weaponId];
    if (st && st.qty > 0) {
      st.ammo = Math.max(0, st.ammo - Math.max(1, Math.ceil(asgn.count * asgn.ammoPerFight * 0.6)));
      st.condition = Math.max(0, st.condition - 6);
    }
  }
  const gangAfterAmmo = normalizeGangState({ ...gNorm, arsenal: stArsenal });
  const guardFp = Math.max(60, Math.round(don.firepower * 0.75 * DIFFICULTY_CONFIGS[state.difficulty || 'medium'].warAggressionMult));
  let rng = ((state.prngState ^ Math.imul(state.day + 71, 0x85ebca6b)) >>> 0) || 99;
  const roll = nextRand(rng);
  rng = roll.nextState;
  const winOdds = Math.max(0.25, Math.min(0.95, playerFp / Math.max(1, playerFp + guardFp * 0.7)));

  if (roll.value >= winOdds) {
    const loss = Math.min(freeEnforcers, 2);
    const gangAfterLoss = deductCombatUnits(gangAfterAmmo, loss);
    const failed = appendWarLog(
      {
        ...state,
        prngState: rng,
        gang: gangAfterLoss,
        assets: clampAssetGarrisons(state.assets, gangAfterLoss.enforcers),
        heat: Math.min(100, state.heat + 15),
      },
      'danger',
      `فشلت الضربة القاضية على مقر ${don.nameAr}! خسرت ${loss} مقاتلين وارتفعت الحرارة +15%.`,
      `Stronghold strike on ${don.nameEn} failed! Lost ${loss} enforcers (+15% Heat).`
    );
    return failed;
  }

  const spoils = Math.min(100_000, Math.round(don.cash * 0.6));
  let next: GameState = {
    ...state,
    prngState: rng,
    gang: gangAfterAmmo,
    dirtyCash: state.dirtyCash + spoils,
    heat: Math.min(100, state.heat + 18),
    warfare: {
      ...wf,
      sanctionedUntilDay: nextSanctionedUntil,
    },
  };
  if (brokePax) {
    next = shiftUnderworldRep(
      next,
      COUNCIL_V2_CONFIG.paxMafiosaBreakInfamy,
      `خرق هدنة المجلس العليا بتصفية مقر ${don.nameAr}`,
      `Broke Pax Mafiosa Ceasefire by eliminating ${don.nameEn}'s stronghold`
    );
  } else if (brokeGrace) {
    next = shiftUnderworldRep(
      next,
      WARFARE_CONFIG.graceBreakInfamyPenalty,
      `خرق حصانة الدم بتصفية مقر ${don.nameAr}`,
      `Violated Blood Law Grace by eliminating ${don.nameEn}'s stronghold`
    );
  } else if (hasJustCause) {
    next = shiftUnderworldRep(
      next,
      WARFARE_CONFIG.justifiedRetaliationHonor,
      `تصفية شريفة ومشروعة لمقر ${don.nameAr}`,
      `Justified stronghold elimination of ${don.nameEn}`
    );
  } else {
    next = shiftUnderworldRep(
      next,
      -180,
      `تصفية دموية غير مبررة لمقر ${don.nameAr}`,
      `Unprovoked stronghold assassination of ${don.nameEn}`
    );
  }
  next = awardReputation(
    next,
    150,
    `الضربة القاضية وتصفية مقر ${don.nameAr}`,
    `Final Stronghold Elimination of ${don.nameEn}`,
    { milestoneKey: `elim_${targetRivalId}`, actorId }
  );
  return eliminateSyndicateDon(
    next,
    targetRivalId,
    `تصفية مقر الدون نهائيًا (+$${spoils.toLocaleString()})`,
    `Stronghold permanently eliminated (+$${spoils.toLocaleString()})`
  );
}

/** Negotiate a 15-day Blood Feud Truce with a rival Don. */
export function negotiateWarTruce(
  state: GameState,
  rivalId: string,
  actorId: string = 'player'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  const wf = normalizeWarfareState(state.warfare);
  if (!isAtWar(wf, actorId, rivalId, state.day)) return state;
  const rival = state.rivals.find((r) => r.id === rivalId);
  const truceMult = DIFFICULTY_CONFIGS[state.difficulty || 'medium'].bribeCostMult;
  const cost = Math.round(
    Math.max(
      WARFARE_CONFIG.truceBaseCost,
      Math.min(75_000, Math.round((rival?.netWorth ?? 50_000) * 0.12))
    ) * truceMult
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
    `وقّعت هدنة سلام مع ${rival?.nameAr || rivalId} مقابل $${cost.toLocaleString()} وأنهيت حالة الحرب!`,
    `Signed a formal Truce with ${rival?.nameEn || rivalId} for $${cost.toLocaleString()}, ending the Blood Feud!`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'war_truce',
    cityId: state.cityId,
    cashDelta: -cost,
    titleAr: `هدنة حرب مع ${rival?.nameAr || rivalId}`,
    titleEn: `War Truce with ${rival?.nameEn || rivalId}`,
    detailAr: `تعويض سلام -$${cost.toLocaleString()}`,
    detailEn: `Peace settlement -$${cost.toLocaleString()}`,
    severity: 'neutral',
  });
}

/** Respond to a Rival Don's Ultimatum ('pay' tribute for peace, or 'defy' to trigger Blood Feud + Casus Belli!). */
export function respondToUltimatum(
  state: GameState,
  choice: 'pay' | 'defy',
  actorId: string = 'player'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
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
      `دفعت $${ult.demandCash.toLocaleString()} لتسوية إنذار ${ult.fromNameAr} وتجنّبت اندلاع حرب مفتوحة.`,
      `Paid $${ult.demandCash.toLocaleString()} to settle ${ult.fromNameEn}'s ultimatum and avert open war.`
    );
    return recordLedger(next, {
      category: 'empire',
      kind: 'ultimatum_paid',
      cityId: ult.cityId,
      cashDelta: -ult.demandCash,
      titleAr: `تسوية إنذار: ${ult.fromNameAr}`,
      titleEn: `Settled Ultimatum: ${ult.fromNameEn}`,
      detailAr: `دفع -$${ult.demandCash.toLocaleString()} لتفادي الحرب`,
      detailEn: `Paid -$${ult.demandCash.toLocaleString()} to avert war`,
      severity: 'warn',
    });
  }

  // Defy -> War starts AND player receives valid Casus Belli (retaliating against aggressor grants Honor!)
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
        grievances: nextGrievances.slice(-40),
        pendingUltimatum: null,
      },
    },
    'danger',
    `رفضت إنذار ${ult.fromNameAr}! اندلعت حرب مفتوحة وحصلت على حق ثأر شريف (Casus Belli) للرد عليه بدون خسارة سمعة!`,
    `Defied ${ult.fromNameEn}'s ultimatum! Open war declared—you now hold valid Casus Belli to retaliate with Honor!`
  );
}

/**
 * Daily Cartel Warfare Tick (runs ONLY kinetic AI actions in Domination mode;
 * expires old wars/grievances cleanly in all modes).
 */
export function processDailyWarfareTick(
  state: GameState,
  actorId: string = 'player'
): GameState {
  const wf = normalizeWarfareState(state.warfare);
  const modeCfg = getModeConfig(state.gameMode);

  let nextWars = wf.activeWars.filter((w) => w.expiresDay >= state.day);
  let nextGrievances = wf.grievances.filter((g) => !g.consumed && g.expiresDay >= state.day);
  let nextUltimatum = wf.pendingUltimatum;

  let cur: GameState = {
    ...state,
    warfare: {
      ...wf,
      activeWars: nextWars,
      grievances: nextGrievances,
    },
  };

  if (!modeCfg.allowKineticWarfare) {
    return cur;
  }

  // 1. Auto-escalate expired unanswered Ultimatum into War + Casus Belli
  if (nextUltimatum && state.day > nextUltimatum.deadlineDay) {
    cur = respondToUltimatum(cur, 'defy', actorId);
    nextWars = cur.warfare!.activeWars;
    nextGrievances = cur.warfare!.grievances;
    nextUltimatum = null;
  }

  const world = normalizeSyndicateWorldState(cur.syndicateWorld, cur.rivals, cur.difficulty);
  let rng = ((cur.prngState ^ Math.imul(cur.day + 109, 0x9e3779b9)) >>> 0) || 777;

  // 2. Check AI Don Bankruptcy Elimination (3 consecutive days below floor with 0 facilities)
  const bankruptIds: string[] = [];
  const updatedDons: Record<string, SyndicateActor> = { ...world.dons };
  for (const [id, don] of Object.entries(updatedDons)) {
    if (don.assets.length === 0 && don.cash < WARFARE_CONFIG.bankruptcyCashFloor) {
      const nextDays = (don.bankruptDays || 0) + 1;
      updatedDons[id] = { ...don, bankruptDays: nextDays };
      if (nextDays >= WARFARE_CONFIG.bankruptcyDaysRequired) {
        bankruptIds.push(id);
      }
    } else if (don.bankruptDays > 0) {
      updatedDons[id] = { ...don, bankruptDays: 0 };
    }
  }
  cur = {
    ...cur,
    syndicateWorld: { ...world, dons: updatedDons },
  };
  for (const bid of bankruptIds) {
    cur = eliminateSyndicateDon(
      cur,
      bid,
      'إفلاس مالي كامل بعد خسارة جميع الأصول والسيولة',
      'Total economic bankruptcy after losing all facilities and liquidity'
    );
    if (cur.gameOver) return cur;
  }

  // 3. Rational Bidirectional AI Initiative:
  // A stronger hostile Don (when player NW >= $180K & no pending ultimatum) issues a telegraphed Ultimatum!
  const playerNw = getNetWorth(cur, actorId);
  const playerFp = getActiveFirepower(cur);
  const curWf = normalizeWarfareState(cur.warfare);

  const warAgg = DIFFICULTY_CONFIGS[cur.difficulty || 'medium'].warAggressionMult;
  if (!curWf.pendingUltimatum && playerNw >= 180_000 && !isLayingLow(cur)) {
    const rInit = nextRand(rng);
    rng = rInit.nextState;
    if (rInit.value < Math.min(0.22, 0.08 * warAgg)) {
      const curWorld = normalizeSyndicateWorldState(cur.syndicateWorld, cur.rivals, cur.difficulty);
      const aggressiveCandidate = Object.values(curWorld.dons).find(
        (d) =>
          d.relation <= -25 &&
          (d.disruptedDaysLeft ?? 0) <= 0 &&
          d.firepower >= Math.max(90, playerFp * 0.9) &&
          !isAtWar(curWf, actorId, d.id, cur.day)
      );
      if (aggressiveCandidate) {
        const demandCash = Math.min(60_000, Math.max(15_000, Math.round(playerNw * 0.06)));
        const ult: RivalUltimatum = {
          id: `ult-${aggressiveCandidate.id}-${cur.day}`,
          fromRivalId: aggressiveCandidate.id,
          fromNameAr: aggressiveCandidate.nameAr,
          fromNameEn: aggressiveCandidate.nameEn,
          cityId: aggressiveCandidate.homeCityId,
          demandCash,
          issuedDay: cur.day,
          deadlineDay: cur.day + WARFARE_CONFIG.ultimatumWindowDays,
          reasonAr: 'يرى توسّعك تهديدًا لنفوذه ويطالب بإتاوة تهدئة قبل شن غارة.',
          reasonEn: 'Views your expansion as a turf threat and demands tribute before striking.',
        };
        cur = appendWarLog(
          {
            ...cur,
            warfare: { ...curWf, pendingUltimatum: ult },
          },
          'danger',
          `إنذار من ${aggressiveCandidate.nameAr}! يطالب بـ $${demandCash.toLocaleString()} خلال يومين وإلا سيعلن الحرب ويضرب مصانعك!`,
          `ULTIMATUM from ${aggressiveCandidate.nameEn}! Demands $${demandCash.toLocaleString()} within 2 days or war breaks out!`
        );
      }
    }
  }

  // 4. Active Blood Feud Retaliatory Strike by hostile Don against an unguarded player facility
  const afterWf = normalizeWarfareState(cur.warfare);
  const activePlayerWar = afterWf.activeWars.find(
    (w) =>
      (w.actorA === actorId || w.actorB === actorId) &&
      cur.day >= (w.lastStrikeDay ?? 0) + 4
  );
  if (activePlayerWar && cur.assets.length > 0 && !isLayingLow(cur)) {
    const enemyId = activePlayerWar.actorA === actorId ? activePlayerWar.actorB : activePlayerWar.actorA;
    const curWorld = normalizeSyndicateWorldState(cur.syndicateWorld, cur.rivals, cur.difficulty);
    const enemyDon = curWorld.dons[enemyId];
    const rStrike = nextRand(rng);
    rng = rStrike.nextState;
    if (enemyDon && (enemyDon.disruptedDaysLeft ?? 0) <= 0 && rStrike.value < Math.min(0.45, 0.25 * warAgg)) {
      // Enemy targets weakest garrisoned active player facility
      const vulnerable = [...cur.assets]
        .filter((a) => a.sealedDaysLeft <= 0 && !a.mothballed)
        .sort((a, b) => a.garrison - b.garrison)[0];
      if (vulnerable) {
        const defended = vulnerable.garrison * 48 >= enemyDon.firepower * 0.45;
        const bp = ASSET_BLUEPRINT_MAP[vulnerable.typeId];
        if (defended) {
          cur = appendWarLog(
            cur,
            'success',
            `صدّت حاميتك في ${bp?.nameAr || vulnerable.typeId} غارة ثأرية من ${enemyDon.nameAr}!`,
            `Your garrison at ${bp?.nameEn || vulnerable.typeId} repelled a Blood Feud raid by ${enemyDon.nameEn}!`
          );
        } else {
          const stolen = Math.floor(vulnerable.storedQty * 0.5);
          const nextAssets = cur.assets.map((a) =>
            a.id === vulnerable.id
              ? { ...a, storedQty: Math.max(0, a.storedQty - stolen), sealedDaysLeft: 3 }
              : a
          );
          const nextGrievancesWithHit: CasusBelliRecord[] = [
            ...afterWf.grievances,
            {
              id: `cb-hit-${actorId}-${enemyId}-${cur.day}`,
              victimId: actorId,
              againstId: enemyId,
              reasonAr: `غارة ثأرية على منشأتك (${bp?.nameAr || vulnerable.typeId})`,
              reasonEn: `Blood Feud raid on your ${bp?.nameEn || vulnerable.typeId}`,
              createdDay: cur.day,
              expiresDay: cur.day + WARFARE_CONFIG.casusBelliDays,
              consumed: false,
            },
          ];
          // If enemy broke their own Commission Grace Period by attacking you, revoke it immediately!
          const nextDonsRevoke = { ...curWorld.dons };
          if (isCommissionGraceActive(enemyDon, cur.day)) {
            nextDonsRevoke[enemyId] = { ...enemyDon, commissionGraceUntilDay: cur.day };
          }
          cur = appendWarLog(
            {
              ...cur,
              assets: nextAssets,
              syndicateWorld: { ...curWorld, dons: nextDonsRevoke },
              warfare: {
                ...afterWf,
                grievances: nextGrievancesWithHit.slice(-40),
                activeWars: afterWf.activeWars.map((w) =>
                  w.id === activePlayerWar.id ? { ...w, lastStrikeDay: cur.day } : w
                ),
              },
            },
            'danger',
            `غارة معادية! اقتحم رجال ${enemyDon.nameAr} منشأتك (${bp?.nameAr || vulnerable.typeId})، نهبوا ${stolen} وحدة وعطّلوها 3 أيام!`,
            `ENEMY RAID! ${enemyDon.nameEn}'s crew hit your ${bp?.nameEn || vulnerable.typeId}, looted ${stolen}u and disabled it for 3 days!`
          );
        }
      }
    }
  }

  return { ...cur, prngState: rng };
}
