import { CITY_MAP } from '../data/cities';
import { getModeConfig } from '../data/modes';
import { WEAPON_CATALOG, normalizeGangState } from '../data/upgrades';
import { LiquidWallet, deductWalletFunds } from './assetEconomics';
import { CombatDeployment } from './combat';
import { COUNCIL_V2_CONFIG } from './councilDecrees';
import { recordLedger } from './ledger';
import {
  clamp,
  safeFinite,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import { purgeActorFromMarketControl } from './monopoly';
import { normalizeSyndicateWorldState } from './syndicates';
import {
  CartelWar,
  CartelWarfareState,
  CasusBelliRecord,
  FallenSyndicate,
  GameState,
  PagerMessage,
  SyndicateActor,
} from './types';
import { shiftUnderworldRep } from './underworld';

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

export const WARFARE_CONSTANTS = {
  pagerLogCap: 80,
  fallenSyndicatesCap: 30,
  grievancesCap: 40,
  minUltimatumDemand: 5_000,
  defaultUltimatumDemand: 15_000,
  minSafeAttackerFp: 25,
  enforcerVendettaRatio: 0.65,
  stealthVendettaRatio: 0.9,
  stdVendettaRatio: 0.75,
  asymmetricMinRatio: 0.4,
  raidMinFreeEnforcers: 2,
  rpgAmmoPerShot: 2,
  rpgBonusCapPerLauncher: 160,
  raidAmmoShare: 0.5,
  raidWeaponWear: 5,
  rpgExtraWear: 8,
  siteDefMinFp: 45,
  siteDefPerGuard: 42,
  siteDefPerTier: 35,
  siteDefDonFpShare: 0.25,
  defaultCityPoliceMult: 1.2,
  raidWinMinChance: 0.15,
  raidWinMaxChance: 0.92,
  raidWinScale: 1.18,
  raidBaseHeatBurn: 16,
  raidBaseHeatSmash: 9,
  raidMaxHeatGain: 40,
  raidBaseWpBurn: 95,
  raidBaseWpSmash: 45,
  raidFbiPoliceMultMin: 1.5,
  raidVictoryCasualtyRollRatio: 0.55,
  raidLossCasualtyRatio: 0.25,
  lootFracBurn: 0.8,
  lootFracSmash: 0.65,
  burnAssetHeatReset: 75,
  burnThirstSpike: 28,
  smashAssetHeatGain: 20,
  donMinFpAfterRaid: 20,
  donFpMultBurn: 0.78,
  donFpMultSmash: 0.88,
  donEnforcersDivisor: 32,
  donCashMultBurn: 0.8,
  donCashMultSmash: 0.92,
  asymmetricHeatPenalty: 8,
  concedeMinCash: 4_000,
  concedeMaxCash: 75_000,
  concedeCashShare: 0.14,
  donAssetEquityRatio: 0.55,
  raidRelationDropBurn: 50,
  raidRelationDropSmash: 30,
  raidDisruptDaysBurn: 6,
  raidDisruptDaysSmash: 2,
  raidWinRpBurn: 55,
  raidWinRpSmash: 30,
  raidRpWindowDays: 30,
  capMinPlayerFp: 120,
  capDonFpMult: 1.5,
  capBaseHeat: 8,
  capMaxHeat: 20,
  capSpoilsMax: 150_000,
  capSpoilsShare: 0.45,
  capWpBase: 45,
  capUnprovokedInfamy: -90,
  capRpReward: 120,
  strongholdMinFreeEnforcers: 3,
  strongholdAmmoShare: 0.6,
  strongholdWeaponWear: 6,
  strongholdMinGuardFp: 60,
  strongholdGuardFpScale: 0.75,
  strongholdWinMinOdds: 0.25,
  strongholdWinMaxOdds: 0.95,
  strongholdGuardOddsWeight: 0.7,
  strongholdFailLossMax: 2,
  strongholdFailHeatGain: 15,
  strongholdWinSpoilsMax: 250_000,
  strongholdWinSpoilsShare: 0.6,
  strongholdWinHeatGain: 18,
  strongholdUnprovokedInfamy: -180,
  strongholdRpReward: 150,
  truceMaxBaseCost: 75_000,
  truceRivalNwRate: 0.12,
  truceFallbackRivalNw: 50_000,
  ultimatumMinPlayerNw: 180_000,
  ultimatumBaseChance: 0.08,
  ultimatumMaxChance: 0.22,
  ultimatumHostileRelMax: -25,
  ultimatumMinDonFp: 90,
  ultimatumPlayerFpRatio: 0.9,
  ultimatumDemandMin: 15_000,
  ultimatumDemandMax: 60_000,
  ultimatumDemandNwRate: 0.06,
  retaliationMinIntervalDays: 4,
  retaliationBaseChance: 0.25,
  retaliationMaxChance: 0.45,
  retaliationGarrisonPowerPerGuard: 48,
  retaliationDonFpRatio: 0.45,
  retaliationStealShare: 0.5,
  retaliationSealDays: 3,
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
  const num = (v: unknown, fb: number): number =>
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

  const pendingUltimatum =
    raw.pendingUltimatum &&
    typeof raw.pendingUltimatum.id === 'string' &&
    typeof raw.pendingUltimatum.fromRivalId === 'string'
      ? {
          id: raw.pendingUltimatum.id,
          fromRivalId: raw.pendingUltimatum.fromRivalId,
          fromNameAr: raw.pendingUltimatum.fromNameAr || raw.pendingUltimatum.fromRivalId,
          fromNameEn: raw.pendingUltimatum.fromNameEn || raw.pendingUltimatum.fromRivalId,
          cityId: CITY_MAP[raw.pendingUltimatum.cityId] ? raw.pendingUltimatum.cityId : 'bronx',
          demandCash: Math.max(
            WARFARE_CONSTANTS.minUltimatumDemand,
            num(raw.pendingUltimatum.demandCash, WARFARE_CONSTANTS.defaultUltimatumDemand)
          ),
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
  return currentDay < safeNonNeg(warfare.sanctionedUntilDay);
}

/**
 * Rational AI Strategy Evaluator (Zero mindless suicide attacks!):
 * - powerRatio >= 0.75 (or enforcer >= 0.65 / ghost,snitch >= 0.90) -> Vendetta
 * - powerRatio >= 0.40 -> Asymmetric Response
 * - powerRatio < 0.40 -> Concede & Retreat
 */
export function evaluateRivalWarResponse(
  rival: Pick<SyndicateActor, 'firepower' | 'archetype'>,
  attackerFp: number
): 'vendetta' | 'asymmetric' | 'concede' {
  const c = WARFARE_CONSTANTS;
  const safeAttacker = Math.max(c.minSafeAttackerFp, safeFinite(attackerFp, 0));
  const ratio = safeNonNeg(rival.firepower) / safeAttacker;
  const vendettaThreshold =
    rival.archetype === 'enforcer'
      ? c.enforcerVendettaRatio
      : rival.archetype === 'ghost' || rival.archetype === 'snitch'
      ? c.stealthVendettaRatio
      : c.stdVendettaRatio;
  if (ratio >= vendettaThreshold) return 'vendetta';
  if (ratio >= c.asymmetricMinRatio) return 'asymmetric';
  return 'concede';
}

export function canRaidFacilityLocally(
  state: GameState,
  targetCityId: string
): boolean {
  if (state.cityId === targetCityId) return true;
  return Boolean(state.stashHouses?.[targetCityId]);
}

export function appendWarLog(
  state: GameState,
  type: PagerMessage['type'],
  textAr: string,
  textEn: string
): GameState {
  const nextSeq = state.logSeq + 1;
  return {
    ...state,
    logSeq: nextSeq,
    pagerLog: [{ id: `war-${nextSeq}`, day: state.day, type, textAr, textEn }, ...state.pagerLog].slice(
      0,
      WARFARE_CONSTANTS.pagerLogCap
    ),
  };
}

/** NaN-safe war payment delegating to single-source `deductWalletFunds`. */
export function spendWarFunds(state: GameState, amount: number): LiquidWallet | null {
  return deductWalletFunds(
    {
      dirtyCash: state.dirtyCash,
      cleanCash: state.cleanCash,
      checking: state.bank?.checking ?? 0,
    },
    amount,
    true
  );
}

/** Shared kinetic ammo consumption & condition wear helper (DRY across Facility Raids & Stronghold Hits). */
export function applyKineticAmmoWear(
  gang: GameState['gang'],
  deployment: CombatDeployment,
  opts: {
    ammoFraction: number;
    conditionWear: number;
    extraRpgShot?: boolean;
    extraRpgWear?: number;
  }
): GameState['gang'] {
  const g = normalizeGangState(gang);
  const spentArsenal = { ...g.arsenal };
  for (const w of WEAPON_CATALOG) {
    spentArsenal[w.id] = { ...g.arsenal[w.id] };
  }

  let rpgSpentInCombat = false;
  for (const asgn of deployment.assignments) {
    const st = spentArsenal[asgn.weaponId];
    if (st && st.qty > 0) {
      const usedAmmo = Math.min(
        safeNonNeg(st.ammo),
        Math.max(1, Math.ceil(asgn.count * asgn.ammoPerFight * opts.ammoFraction))
      );
      st.ammo = Math.max(0, safeNonNeg(st.ammo) - usedAmmo);
      st.condition = clamp(safeNonNeg(st.condition) - opts.conditionWear, 0, 100);
      if (asgn.weaponId === 'rpg_7' && usedAmmo > 0) rpgSpentInCombat = true;
    }
  }

  if (opts.extraRpgShot && !rpgSpentInCombat && safeNonNeg(spentArsenal.rpg_7.ammo) > 0) {
    spentArsenal.rpg_7.ammo = Math.max(0, safeNonNeg(spentArsenal.rpg_7.ammo) - 1);
    spentArsenal.rpg_7.condition = clamp(
      safeNonNeg(spentArsenal.rpg_7.condition) - (opts.extraRpgWear ?? WARFARE_CONSTANTS.rpgExtraWear),
      0,
      100
    );
  }

  return normalizeGangState({ ...g, arsenal: spentArsenal });
}

/** Single Source of Truth for 4-branch Underworld Standing shift across Raids, Capitulation & Stronghold Hits. */
export function applyWarfareUnderworldStanding(
  state: GameState,
  flags: {
    brokePax: boolean;
    brokeGrace: boolean;
    hasJustCause: boolean;
    unprovokedDelta: number;
    paxAr: string;
    paxEn: string;
    graceAr: string;
    graceEn: string;
    honorAr: string;
    honorEn: string;
    unprovokedAr: string;
    unprovokedEn: string;
  }
): GameState {
  if (flags.brokePax) {
    return shiftUnderworldRep(state, COUNCIL_V2_CONFIG.paxMafiosaBreakInfamy, flags.paxAr, flags.paxEn);
  }
  if (flags.brokeGrace) {
    return shiftUnderworldRep(state, WARFARE_CONFIG.graceBreakInfamyPenalty, flags.graceAr, flags.graceEn);
  }
  if (flags.hasJustCause) {
    return shiftUnderworldRep(state, WARFARE_CONFIG.justifiedRetaliationHonor, flags.honorAr, flags.honorEn);
  }
  return shiftUnderworldRep(state, flags.unprovokedDelta, flags.unprovokedAr, flags.unprovokedEn);
}

/**
 * Eliminates a defeated/bankrupt/capitulated Commission Don cleanly into fallenSyndicates,
 * clears their active wars/grievances/listings/marketControl, and checks Last Don Standing victory!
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
  const nextGrievances = wf.grievances.filter(
    (g) => g.victimId !== targetId && g.againstId !== targetId
  );
  const nextUlt = wf.pendingUltimatum?.fromRivalId === targetId ? null : wf.pendingUltimatum;

  let nextCouncil = state.council;
  if (state.council.godfatherId === targetId) {
    nextCouncil = {
      ...state.council,
      godfatherId: 'player',
      godfatherNameAr: 'أنت (الزعيم)',
      godfatherNameEn: 'You (Boss)',
      lastElectionSummaryAr: `أنت (الزعيم) تترأس مجلس العرّاب حاليًا بعد سقوط ${fallenEntry.nameAr}.`,
      lastElectionSummaryEn: `You (Boss) currently chair the Commission following the fall of ${fallenEntry.nameEn}.`,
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
      fallenSyndicates: [fallenEntry, ...world.fallenSyndicates].slice(
        0,
        WARFARE_CONSTANTS.fallenSyndicatesCap
      ),
    },
    warfare: {
      ...wf,
      activeWars: nextWars,
      grievances: nextGrievances,
      pendingUltimatum: nextUlt,
      eliminatedCount: safeNonNegInt(wf.eliminatedCount) + 1,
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
