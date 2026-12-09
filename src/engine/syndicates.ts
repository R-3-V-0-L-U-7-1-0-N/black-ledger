import { ASSET_BLUEPRINT_MAP } from '../data/assets';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_MARKET_MAKER_MULT } from './economy';
import { getModeConfig } from '../data/modes';
import {
  ARCHETYPE_DEFAULT_BLUEPRINT,
  DON_MEMBERSHIP_REQUIREMENTS,
  RESERVE_SYNDICATES,
  ReserveSyndicateSpec,
  SPONSORSHIP_CONFIG,
} from '../data/syndicates';
import {
  getParamilitaryCouncilInfluence,
  normalizeGangState,
} from '../data/upgrades';
import { getActiveFirepower } from './combat';
import { computeTotalSyndicateFirepower } from './localForce';
import { isLayingLow } from './heatOps';
import { recordLedger } from './ledger';
import { getNetWorth } from './market';
import { nextRand } from './prng';
import { awardReputation, getReputationEffects } from './reputation';
import {
  AssetTypeId,
  CommissionPetition,
  CouncilRival,
  DifficultyLevel,
  FallenSyndicate,
  GameState,
  PagerMessage,
  ProductionAsset,
  PublicActorSummary,
  SyndicateActor,
  SyndicateWorldState,
} from './types';
import { normalizeUnderworldRepState, shiftUnderworldRep } from './underworld';

/** Strict majority formula: >50% required (e.g. 5->3, 6->4, 7->4, 8->5) */
export function getRequiredMajorityVotes(totalVoters: number): number {
  const safe = Math.max(1, Math.floor(totalVoters));
  return Math.floor(safe / 2) + 1;
}

export interface DonRequirementCheck {
  eligible: boolean;
  meetsNetWorth: boolean;
  meetsFirepower: boolean;
  meetsAssets: boolean;
  meetsDays: boolean;
  daysActive: number;
  activeAssetsCount: number;
}

export function checkDonRequirements(
  crew: SyndicateActor,
  currentDay: number
): DonRequirementCheck {
  const daysActive = Math.max(0, currentDay - (crew.foundedDay || 1));
  const activeAssetsCount = (crew.assets || []).filter((a) => a.sealedDaysLeft <= 0).length;
  const meetsNetWorth = crew.netWorth >= DON_MEMBERSHIP_REQUIREMENTS.minNetWorth;
  const meetsFirepower = crew.firepower >= DON_MEMBERSHIP_REQUIREMENTS.minFirepower;
  const meetsAssets = activeAssetsCount >= DON_MEMBERSHIP_REQUIREMENTS.minAssets;
  const meetsDays = daysActive >= DON_MEMBERSHIP_REQUIREMENTS.minSurvivalDays;
  return {
    eligible: meetsNetWorth && meetsFirepower && meetsAssets && meetsDays,
    meetsNetWorth,
    meetsFirepower,
    meetsAssets,
    meetsDays,
    daysActive,
    activeAssetsCount,
  };
}

export function isCommissionGraceActive(
  actor: Pick<SyndicateActor, 'commissionGraceUntilDay'> | undefined,
  currentDay: number
): boolean {
  if (!actor || !actor.commissionGraceUntilDay) return false;
  return currentDay < actor.commissionGraceUntilDay;
}

function makeStarterFacility(
  ownerId: string,
  typeId: AssetTypeId,
  preferredCityId: string,
  tier: number,
  day: number,
  seq: number
): ProductionAsset {
  const bp = ASSET_BLUEPRINT_MAP[typeId] || ASSET_BLUEPRINT_MAP.cannabis_estate;
  const cityId =
    bp.agricultural && !bp.idealCities.includes(preferredCityId)
      ? bp.idealCities[0]
      : CITY_MAP[preferredCityId]
      ? preferredCityId
      : bp.idealCities[0];
  return {
    id: `wasset-${ownerId}-${typeId}-${day}-${seq}`,
    typeId: bp.id,
    cityId,
    commodityId: bp.defaultCommodityId,
    tier: Math.max(1, Math.min(4, tier)),
    method: 'standard',
    methodCooldownUntil: day,
    inputContract: 'standard',
    cycleProgress: 0,
    retoolDaysLeft: 0,
    storedQty: Math.round(bp.baseBatchOutput * 0.4),
    storedAvgCost: Math.max(10, Math.round((COMMODITY_MAP[bp.defaultCommodityId]?.basePrice ?? 100) * 0.35)),
    storedPurity: tier >= 2 ? 1.12 : 1.0,
    assetHeat: 10,
    garrison: Math.max(1, tier),
    mothballed: false,
    sealedDaysLeft: 0,
    investedCapEx: bp.baseCapEx,
    ownerId,
  };
}

function buildDonActorFromRival(
  r: CouncilRival,
  difficulty: DifficultyLevel,
  idx: number
): SyndicateActor {
  const diffMult =
    difficulty === 'easy' ? 0.85 : difficulty === 'hard' ? 1.25 : difficulty === 'legendary' ? 1.45 : 1.0;
  const blueprint = ARCHETYPE_DEFAULT_BLUEPRINT[r.archetype] || 'cannabis_estate';
  const home = r.homeCityId && CITY_MAP[r.homeCityId] ? r.homeCityId : r.cityId;
  const starterAsset = makeStarterFacility(r.id, blueprint, home, 1, 1, idx + 1);
  const baseEnforcers =
    r.archetype === 'enforcer' ? 8 : r.archetype === 'whale' || r.archetype === 'shark' ? 6 : 4;
  const enforcers = Math.max(2, Math.round(baseEnforcers * diffMult));
  const firepower = Math.round(enforcers * 32 * diffMult);
  const uwScore =
    r.archetype === 'snitch' || r.archetype === 'enforcer'
      ? -180
      : r.archetype === 'ghost' || r.archetype === 'whale'
      ? 220
      : 60;

  return {
    id: r.id,
    nameAr: r.nameAr,
    nameEn: r.nameEn,
    roleAr: r.roleAr,
    roleEn: r.roleEn,
    archetype: r.archetype,
    tier: 'don',
    isHuman: false,
    cityId: r.cityId,
    homeCityId: home,
    specialtyCommodities: [...(r.specialtyCommodities || [])],
    cash: Math.max(5_000, Math.round(r.netWorth * 0.7)),
    netWorth: Math.max(1_000, Math.round(r.netWorth)),
    firepower,
    enforcers,
    loyalty: 78,
    underworldScore: uwScore,
    influence: r.influence,
    relation: r.relation,
    bribedForElection: r.bribedForElection,
    disruptedDaysLeft: r.disruptedDaysLeft ?? 0,
    assets: [starterAsset],
    bankruptDays: 0,
    foundedDay: 1,
    joinedCommissionDay: 1,
    sponsorId: null,
    lastActionAr: r.lastActionAr,
    lastActionEn: r.lastActionEn,
  };
}

function buildRisingCrewFromSpec(
  spec: ReserveSyndicateSpec,
  day: number,
  difficulty: DifficultyLevel
): SyndicateActor {
  const diffMult =
    difficulty === 'easy' ? 0.9 : difficulty === 'hard' ? 1.15 : difficulty === 'legendary' ? 1.25 : 1.0;
  const cash = Math.round(spec.startCash * diffMult);
  return {
    id: spec.id,
    nameAr: spec.nameAr,
    nameEn: spec.nameEn,
    roleAr: spec.roleAr,
    roleEn: spec.roleEn,
    archetype: spec.archetype,
    tier: 'rising',
    isHuman: false,
    cityId: spec.homeCityId,
    homeCityId: spec.homeCityId,
    specialtyCommodities: [...spec.specialtyCommodities],
    cash,
    netWorth: cash,
    firepower: Math.round(spec.startFirepower * diffMult),
    enforcers: spec.startEnforcers,
    loyalty: 75,
    underworldScore: spec.startUnderworldScore,
    influence: 8,
    relation: 0,
    bribedForElection: false,
    disruptedDaysLeft: 0,
    assets: [],
    bankruptDays: 0,
    foundedDay: day,
    sponsorId: null,
    sponsorLoyalty: 0,
    ambition: 15,
    tributeRate: 0.12,
    nextPetitionDay: day + DON_MEMBERSHIP_REQUIREMENTS.minSurvivalDays,
    lastActionAr: spec.introAr,
    lastActionEn: spec.introEn,
  };
}

export function createInitialSyndicateWorld(
  rivals: CouncilRival[],
  difficulty: DifficultyLevel = 'medium',
  seed: number = 1337
): SyndicateWorldState {
  const dons: Record<string, SyndicateActor> = {};
  rivals.forEach((r, idx) => {
    dons[r.id] = buildDonActorFromRival(r, difficulty, idx);
  });

  // Deterministic Seeded Fisher-Yates Shuffle so every New Game draws a fresh trio from 14 Noir Rising Crews!
  const pool = [...RESERVE_SYNDICATES];
  let rng = ((Math.floor(seed) ^ 0x5bd1e995) >>> 0) || 1337;
  for (let i = pool.length - 1; i > 0; i--) {
    const step = nextRand(rng);
    rng = step.nextState;
    const j = Math.floor(step.value * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const risingCrews: Record<string, SyndicateActor> = {};
  const usedReserveIds: string[] = [];
  for (const spec of pool.slice(0, 3)) {
    risingCrews[spec.id] = buildRisingCrewFromSpec(spec, 1, difficulty);
    usedReserveIds.push(spec.id);
  }

  return {
    dons,
    risingCrews,
    fallenSyndicates: [],
    pendingPetition: null,
    usedReserveIds,
  };
}

function sanitizeActor(raw: Partial<SyndicateActor>, fallbackTier: 'don' | 'rising'): SyndicateActor | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  const num = (v: unknown, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
  const cityId = typeof raw.cityId === 'string' && CITY_MAP[raw.cityId] ? raw.cityId : 'bronx';
  const homeCityId =
    typeof raw.homeCityId === 'string' && CITY_MAP[raw.homeCityId] ? raw.homeCityId : cityId;
  const cleanAssets: ProductionAsset[] = Array.isArray(raw.assets)
    ? raw.assets
        .filter((a) => a && typeof a.id === 'string' && ASSET_BLUEPRINT_MAP[a.typeId] && CITY_MAP[a.cityId])
        .map((a) => ({
          ...a,
          storedQty: Math.max(0, Math.floor(num(a.storedQty, 0))),
          garrison: Math.max(0, Math.floor(num(a.garrison, 0))),
          assetHeat: Math.max(0, Math.min(100, num(a.assetHeat, 10))),
          ownerId: raw.id!.slice(0, 80),
        }))
    : [];

  return {
    id: raw.id.slice(0, 80),
    nameAr: typeof raw.nameAr === 'string' && raw.nameAr.trim() ? raw.nameAr : raw.id,
    nameEn: typeof raw.nameEn === 'string' && raw.nameEn.trim() ? raw.nameEn : raw.id,
    roleAr: typeof raw.roleAr === 'string' ? raw.roleAr : '',
    roleEn: typeof raw.roleEn === 'string' ? raw.roleEn : '',
    archetype: raw.archetype || 'smuggler',
    tier: raw.tier === 'don' || raw.tier === 'rising' ? raw.tier : fallbackTier,
    isHuman: Boolean(raw.isHuman),
    cityId,
    homeCityId,
    specialtyCommodities: Array.isArray(raw.specialtyCommodities)
      ? raw.specialtyCommodities.filter((c) => typeof c === 'string' && Boolean(COMMODITY_MAP[c]))
      : [],
    cash: Math.max(0, Math.round(num(raw.cash, 10_000))),
    netWorth: Math.max(0, Math.round(num(raw.netWorth, 15_000))),
    firepower: Math.max(0, Math.round(num(raw.firepower, 50))),
    enforcers: Math.max(0, Math.floor(num(raw.enforcers, 2))),
    loyalty: Math.max(0, Math.min(100, Math.round(num(raw.loyalty, 75)))),
    underworldScore: Math.max(-1500, Math.min(1500, Math.round(num(raw.underworldScore, 0)))),
    influence: Math.max(0, Math.round(num(raw.influence, 10))),
    relation: Math.max(-100, Math.min(100, Math.round(num(raw.relation, 0)))),
    bribedForElection: Boolean(raw.bribedForElection),
    disruptedDaysLeft: Math.max(0, Math.floor(num(raw.disruptedDaysLeft, 0))),
    assets: cleanAssets,
    bankruptDays: Math.max(0, Math.floor(num(raw.bankruptDays, 0))),
    foundedDay: Math.max(1, Math.floor(num(raw.foundedDay, 1))),
    joinedCommissionDay:
      raw.joinedCommissionDay !== undefined ? Math.max(1, Math.floor(num(raw.joinedCommissionDay, 1))) : undefined,
    commissionGraceUntilDay:
      raw.commissionGraceUntilDay !== undefined
        ? Math.max(1, Math.floor(num(raw.commissionGraceUntilDay, 1)))
        : undefined,
    sponsorId: typeof raw.sponsorId === 'string' && raw.sponsorId.trim() ? raw.sponsorId : null,
    sponsorLoyalty:
      raw.sponsorLoyalty !== undefined ? Math.max(0, Math.min(100, Math.round(num(raw.sponsorLoyalty, 70)))) : undefined,
    ambition:
      raw.ambition !== undefined ? Math.max(0, Math.min(100, Math.round(num(raw.ambition, 20)))) : undefined,
    tributeRate:
      raw.tributeRate !== undefined ? Math.max(0.05, Math.min(0.25, num(raw.tributeRate, 0.12))) : undefined,
    nextPetitionDay:
      raw.nextPetitionDay !== undefined ? Math.max(1, Math.floor(num(raw.nextPetitionDay, 1))) : undefined,
    lastActionAr: typeof raw.lastActionAr === 'string' ? raw.lastActionAr : '',
    lastActionEn: typeof raw.lastActionEn === 'string' ? raw.lastActionEn : '',
  };
}

export function normalizeSyndicateWorldState(
  raw: Partial<SyndicateWorldState> | undefined | null,
  rivals: CouncilRival[],
  difficulty: DifficultyLevel = 'medium'
): SyndicateWorldState {
  if (!raw || typeof raw !== 'object') {
    return createInitialSyndicateWorld(rivals, difficulty);
  }

  const dons: Record<string, SyndicateActor> = {};
  if (raw.dons && typeof raw.dons === 'object') {
    for (const [id, entry] of Object.entries(raw.dons)) {
      const clean = sanitizeActor({ ...entry, id }, 'don');
      if (clean) dons[clean.id] = clean;
    }
  }
  rivals.forEach((r, idx) => {
    if (!dons[r.id]) {
      dons[r.id] = buildDonActorFromRival(r, difficulty, idx);
    } else {
      dons[r.id] = {
        ...dons[r.id],
        cityId: r.cityId,
        netWorth: r.netWorth,
        relation: r.relation,
        bribedForElection: r.bribedForElection,
        disruptedDaysLeft: r.disruptedDaysLeft ?? dons[r.id].disruptedDaysLeft,
        lastActionAr: r.lastActionAr,
        lastActionEn: r.lastActionEn,
      };
    }
  });

  const risingCrews: Record<string, SyndicateActor> = {};
  if (raw.risingCrews && typeof raw.risingCrews === 'object') {
    for (const [id, entry] of Object.entries(raw.risingCrews)) {
      const clean = sanitizeActor({ ...entry, id }, 'rising');
      if (clean && !dons[clean.id]) risingCrews[clean.id] = clean;
    }
  }

  const fallenSyndicates: FallenSyndicate[] = Array.isArray(raw.fallenSyndicates)
    ? raw.fallenSyndicates
        .filter((f) => f && typeof f.id === 'string' && typeof f.nameEn === 'string')
        .slice(0, 30)
    : [];

  const pendingPetition: CommissionPetition | null =
    raw.pendingPetition &&
    typeof raw.pendingPetition.crewId === 'string' &&
    risingCrews[raw.pendingPetition.crewId]
      ? {
          id: String(raw.pendingPetition.id || `pet-${raw.pendingPetition.crewId}`),
          crewId: raw.pendingPetition.crewId,
          crewNameAr: raw.pendingPetition.crewNameAr || risingCrews[raw.pendingPetition.crewId].nameAr,
          crewNameEn: raw.pendingPetition.crewNameEn || risingCrews[raw.pendingPetition.crewId].nameEn,
          proposedDay: Math.max(1, Math.floor(Number(raw.pendingPetition.proposedDay) || 1)),
          expiresDay: Math.max(1, Math.floor(Number(raw.pendingPetition.expiresDay) || 1)),
          requiredVotes: Math.max(1, Math.floor(Number(raw.pendingPetition.requiredVotes) || 1)),
          totalVoters: Math.max(1, Math.floor(Number(raw.pendingPetition.totalVoters) || 1)),
          playerVote:
            raw.pendingPetition.playerVote === 'approve' || raw.pendingPetition.playerVote === 'reject'
              ? raw.pendingPetition.playerVote
              : null,
        }
      : null;

  const usedReserveIds = Array.isArray(raw.usedReserveIds)
    ? raw.usedReserveIds.filter((s): s is string => typeof s === 'string')
    : Object.keys(risingCrews);

  return {
    dons,
    risingCrews,
    fallenSyndicates,
    pendingPetition,
    usedReserveIds,
  };
}

/**
 * Actor-Agnostic Public Summary Selector (MMO & Fog-of-War ready):
 * Reads 'player', any Commission Don, or any Rising Crew into one unified public shape.
 */
export function getPublicActorSummary(
  state: GameState,
  actorId: string
): PublicActorSummary | null {
  if (actorId === 'player') {
    const g = normalizeGangState(state.gang);
    const repFx = getReputationEffects(state, 'player');
    const influence =
      15 +
      state.frontLevel * 10 +
      repFx.councilInfluenceBonus +
      getParamilitaryCouncilInfluence(state.gang);
    return {
      id: 'player',
      nameAr: 'أنت (الزعيم)',
      nameEn: 'You (Boss)',
      isHuman: true,
      tier: 'don',
      cityId: state.cityId,
      netWorth: getNetWorth(state, 'player'),
      firepower: getActiveFirepower(state),
      enforcers: g.enforcers,
      assetCount: (state.assets || []).length,
      underworldScore: normalizeUnderworldRepState(state.underworldRep).score,
      influence,
      inCommissionGrace: false,
      sponsorId: null,
    };
  }

  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const actor = world.dons[actorId] || world.risingCrews[actorId];
  if (!actor) return null;
  return {
    id: actor.id,
    nameAr: actor.nameAr,
    nameEn: actor.nameEn,
    isHuman: actor.isHuman,
    tier: actor.tier,
    cityId: actor.cityId,
    netWorth: actor.netWorth,
    firepower: actor.firepower,
    enforcers: actor.enforcers,
    assetCount: actor.assets.length,
    underworldScore: actor.underworldScore,
    influence: actor.influence,
    inCommissionGrace: isCommissionGraceActive(actor, state.day),
    sponsorId: actor.sponsorId ?? null,
  };
}

function appendSyndicateLog(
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

function spendSponsorFunds(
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
 * Patronage Action: Sponsor a Rising Crew ($35,000) to accelerate its rise as a loyal Vassal.
 */
export function sponsorRisingCrew(
  state: GameState,
  crewId: string,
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

  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const crew = world.risingCrews[crewId];
  if (!crew || crew.sponsorId) return state;

  // Anti-Exploit (Round 1 P1 #6): Cap max concurrent sponsored Vassals (2)
  const currentVassals = [
    ...Object.values(world.dons),
    ...Object.values(world.risingCrews),
  ].filter((a) => a.sponsorId === actorId).length;
  if (currentVassals >= SPONSORSHIP_CONFIG.maxActiveVassals) return state;

  const patronNw = getNetWorth(state, actorId);
  if (patronNw < SPONSORSHIP_CONFIG.minPatronNetWorth) return state;

  const paid = spendSponsorFunds(state, SPONSORSHIP_CONFIG.sponsorCost);
  if (!paid) return state;

  const updatedCrew: SyndicateActor = {
    ...crew,
    sponsorId: actorId,
    sponsorLoyalty: SPONSORSHIP_CONFIG.initialLoyalty,
    ambition: SPONSORSHIP_CONFIG.initialAmbition,
    tributeRate: 0.12,
    cash: crew.cash + SPONSORSHIP_CONFIG.crewCashGrant,
    netWorth: crew.netWorth + SPONSORSHIP_CONFIG.crewCashGrant,
    firepower: crew.firepower + SPONSORSHIP_CONFIG.crewFirepowerBoost,
    enforcers: crew.enforcers + SPONSORSHIP_CONFIG.crewEnforcersBoost,
    relation: Math.min(100, crew.relation + 30),
    lastActionAr: 'تعمل تحت رعايتك وتبني نفوذها للانضمام إلى المجلس.',
    lastActionEn: 'Operating under your patronage while building strength for a Commission seat.',
  };

  let next: GameState = {
    ...state,
    dirtyCash: paid.dirtyCash,
    cleanCash: paid.cleanCash,
    bank: { ...state.bank, checking: paid.checking },
    syndicateWorld: {
      ...world,
      risingCrews: {
        ...world.risingCrews,
        [crewId]: updatedCrew,
      },
    },
  };

  next = shiftUnderworldRep(
    next,
    25,
    `رعاية العصابة الصاعدة (${crew.nameAr})`,
    `Sponsored Rising Crew (${crew.nameEn})`
  );
  next = awardReputation(
    next,
    30,
    `رعاية عصابة صاعدة: ${crew.nameAr}`,
    `Patronage: Sponsored ${crew.nameEn}`,
    { milestoneKey: `sponsor_${crewId}`, actorId }
  );
  next = appendSyndicateLog(
    next,
    'success',
    `رعيت العصابة الصاعدة «${crew.nameAr}» مقابل $${SPONSORSHIP_CONFIG.sponsorCost.toLocaleString()}! ستدفع لك إتاوة يومية وتدعمك في المجلس ما دمت عادلًا وقويًا.`,
    `Sponsored Rising Crew "${crew.nameEn}" for $${SPONSORSHIP_CONFIG.sponsorCost.toLocaleString()}! They will pay daily tribute and back your Council agenda while loyal.`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'syndicate_sponsor',
    cityId: crew.homeCityId,
    cashDelta: -SPONSORSHIP_CONFIG.sponsorCost,
    titleAr: `رعاية عصابة صاعدة: ${crew.nameAr}`,
    titleEn: `Sponsored Rising Crew: ${crew.nameEn}`,
    detailAr: `تمويل +$${SPONSORSHIP_CONFIG.crewCashGrant.toLocaleString()} و+${SPONSORSHIP_CONFIG.crewFirepowerBoost} FP • إتاوة 12%`,
    detailEn: `+$${SPONSORSHIP_CONFIG.crewCashGrant.toLocaleString()} funding & +${SPONSORSHIP_CONFIG.crewFirepowerBoost} FP • 12% tribute`,
    severity: 'positive',
  });
}

/** Adjusts tribute cut (5% generous / 12% balanced / 22% greedy) on any sponsored Rising Crew or Vassal Don. */
export function setVassalTributeRate(
  state: GameState,
  targetId: string,
  rate: number,
  actorId: string = 'player'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  if (!Number.isFinite(rate)) return state;
  // BUG-006/007 Fix: Strictly accept ONLY official tribute rates [0.05, 0.12, 0.22]
  const matched = SPONSORSHIP_CONFIG.tributeRates.find((r) => Math.abs(r - rate) < 1e-6);
  if (matched === undefined) return state;
  const clamped = matched;
  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);

  if (world.risingCrews[targetId]?.sponsorId === actorId) {
    return {
      ...state,
      syndicateWorld: {
        ...world,
        risingCrews: {
          ...world.risingCrews,
          [targetId]: { ...world.risingCrews[targetId], tributeRate: clamped },
        },
      },
    };
  }
  if (world.dons[targetId]?.sponsorId === actorId) {
    return {
      ...state,
      syndicateWorld: {
        ...world,
        dons: {
          ...world.dons,
          [targetId]: { ...world.dons[targetId], tributeRate: clamped },
        },
      },
    };
  }
  return state;
}

/**
 * Resolves a pending Commission Membership Petition using STRICT MAJORITY (>50%) voting!
 */
export function voteOnMembershipPetition(
  state: GameState,
  vote: 'approve' | 'reject',
  actorId: string = 'player'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return state;
  }

  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const pet = world.pendingPetition;
  if (!pet) return state;
  const crew = world.risingCrews[pet.crewId];
  if (!crew) {
    return { ...state, syndicateWorld: { ...world, pendingPetition: null } };
  }

  const aliveDons = Object.values(world.dons);
  const totalVoters = 1 + aliveDons.length;
  const requiredVotes = getRequiredMajorityVotes(totalVoters);

  let yesVotes = vote === 'approve' ? 1 : 0;
  let noVotes = vote === 'reject' ? 1 : 0;
  let rng = (state.prngState ^ Math.imul(state.day + 17, 0x9e3779b9)) >>> 0;

  for (const don of aliveDons) {
    const r = nextRand(rng);
    rng = r.nextState;
    const sameHome = don.homeCityId === crew.homeCityId;
    const overlapsComm = don.specialtyCommodities.some((c) => crew.specialtyCommodities.includes(c));
    let approveProb = 0.52;
    if (sameHome) approveProb -= 0.35;
    if (overlapsComm) approveProb -= 0.14;
    if (crew.sponsorId === actorId && (don.bribedForElection || don.relation >= 40)) {
      approveProb += 0.35;
    } else if (don.archetype === 'smuggler' || don.archetype === 'shark') {
      approveProb += 0.1;
    } else if (don.archetype === 'enforcer' || don.archetype === 'snitch') {
      approveProb -= 0.1;
    }
    if (r.value < Math.max(0.08, Math.min(0.92, approveProb))) {
      yesVotes += 1;
    } else {
      noVotes += 1;
    }
  }

  const approved = yesVotes >= requiredVotes;

  if (approved) {
    const promotedDon: SyndicateActor = {
      ...crew,
      tier: 'don',
      influence: Math.max(16, crew.influence + 10),
      joinedCommissionDay: state.day,
      commissionGraceUntilDay: state.day + DON_MEMBERSHIP_REQUIREMENTS.gracePeriodDays,
      relation: Math.max(-100, Math.min(100, crew.relation + (vote === 'approve' ? 20 : -20))),
      lastActionAr: `انضم حديثًا لمجلس المافيا (${yesVotes}/${totalVoters}) بحصانة ${DON_MEMBERSHIP_REQUIREMENTS.gracePeriodDays} يومًا!`,
      lastActionEn: `Admitted to the Commission (${yesVotes}/${totalVoters}) with ${DON_MEMBERSHIP_REQUIREMENTS.gracePeriodDays}d Blood Law grace!`,
    };

    const nextRising = { ...world.risingCrews };
    delete nextRising[crew.id];

    const newRivalProjection: CouncilRival = {
      id: promotedDon.id,
      nameAr: promotedDon.nameAr,
      nameEn: promotedDon.nameEn,
      roleAr: promotedDon.roleAr,
      roleEn: promotedDon.roleEn,
      archetype: promotedDon.archetype,
      cityId: promotedDon.cityId,
      homeCityId: promotedDon.homeCityId,
      specialtyCommodities: promotedDon.specialtyCommodities,
      marketPower: DIFFICULTY_MARKET_MAKER_MULT[state.difficulty || 'medium'] ?? 1.0,
      disruptedDaysLeft: 0,
      netWorth: promotedDon.netWorth,
      influence: promotedDon.influence,
      relation: promotedDon.relation,
      bribedForElection: false,
      lastActionAr: promotedDon.lastActionAr,
      lastActionEn: promotedDon.lastActionEn,
    };

    let next: GameState = {
      ...state,
      rivals: [...state.rivals, newRivalProjection],
      syndicateWorld: {
        ...world,
        dons: { ...world.dons, [promotedDon.id]: promotedDon },
        risingCrews: nextRising,
        pendingPetition: null,
      },
    };

    next = appendSyndicateLog(
      next,
      'rival',
      `صوّت المجلس بقبول انضمام «${crew.nameAr}» كـ Don جديد (${yesVotes} موافق مقابل ${noVotes} رافض — المطلوب ${requiredVotes}) مع حصانة عُرفية ${DON_MEMBERSHIP_REQUIREMENTS.gracePeriodDays} يومًا!`,
      `The Commission voted to admit "${crew.nameEn}" as a new Don (${yesVotes}-${noVotes}, needed ${requiredVotes}) with a ${DON_MEMBERSHIP_REQUIREMENTS.gracePeriodDays}-day Blood Law grace period!`
    );
    return recordLedger(next, {
      category: 'empire',
      kind: 'commission_admit',
      cityId: crew.homeCityId,
      titleAr: `ترقية Don جديد: ${crew.nameAr}`,
      titleEn: `New Commission Don: ${crew.nameEn}`,
      detailAr: `تصويت الأغلبية: ${yesVotes}/${totalVoters} • حصانة ${DON_MEMBERSHIP_REQUIREMENTS.gracePeriodDays} يومًا`,
      detailEn: `Majority vote: ${yesVotes}/${totalVoters} • ${DON_MEMBERSHIP_REQUIREMENTS.gracePeriodDays}d Grace`,
      severity: 'positive',
    });
  }

  const rejectedCrew: SyndicateActor = {
    ...crew,
    nextPetitionDay: state.day + DON_MEMBERSHIP_REQUIREMENTS.rejectionCooldownDays,
    relation: Math.max(-100, crew.relation + (vote === 'reject' ? -25 : 10)),
    ambition: Math.min(100, (crew.ambition ?? 20) + (vote === 'reject' ? 15 : 5)),
    lastActionAr: `رُفض طلبه للمجلس (${yesVotes}/${totalVoters}) — يترقّب الجولة القادمة بعد ${DON_MEMBERSHIP_REQUIREMENTS.rejectionCooldownDays} يومًا.`,
    lastActionEn: `Commission bid rejected (${yesVotes}/${totalVoters}) — regrouping for ${DON_MEMBERSHIP_REQUIREMENTS.rejectionCooldownDays}d.`,
  };

  const next = appendSyndicateLog(
    {
      ...state,
      syndicateWorld: {
        ...world,
        risingCrews: { ...world.risingCrews, [crew.id]: rejectedCrew },
        pendingPetition: null,
      },
    },
    'info',
    `رفض المجلس انضمام «${crew.nameAr}» (${yesVotes} موافق مقابل ${noVotes} رافض — المطلوب ${requiredVotes}).`,
    `The Commission rejected "${crew.nameEn}"’s membership bid (${yesVotes}-${noVotes}, needed ${requiredVotes}).`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'commission_reject',
    cityId: crew.homeCityId,
    titleAr: `رفض انضمام: ${crew.nameAr}`,
    titleEn: `Commission Bid Rejected: ${crew.nameEn}`,
    detailAr: `الأصوات: ${yesVotes}/${totalVoters} (المطلوب ${requiredVotes})`,
    detailEn: `Votes: ${yesVotes}/${totalVoters} (needed ${requiredVotes})`,
    severity: 'neutral',
  });
}

/**
 * Daily Actor-Agnostic World Tick (uses independent deterministic sub-seed
 * so existing council/market PRNG sequences remain 100% deterministic!).
 */
export function processDailySyndicateWorldTick(
  state: GameState,
  actorId: string = 'player'
): {
  nextWorld: SyndicateWorldState;
  nextRivals: CouncilRival[];
  tributeDirtyCashDelta: number;
  logs: { type: PagerMessage['type']; ar: string; en: string }[];
} {
  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const modeCfg = getModeConfig(state.gameMode);
  const rivalGrowthMult = DIFFICULTY_MARKET_MAKER_MULT[state.difficulty || 'medium'] ?? 1.0;
  let rng = ((state.prngState ^ Math.imul(state.day, 0x85ebca6b)) >>> 0) || 1337;

  const logs: { type: PagerMessage['type']; ar: string; en: string }[] = [];
  let tributeDirtyCashDelta = 0;

  const playerNw = getNetWorth(state, actorId);
  const playerFp = computeTotalSyndicateFirepower(state);
  const playerUwScore = normalizeUnderworldRepState(state.underworldRep).score;

  // 1. Update Commission Dons' real actors & sync from live rivals
  const nextDons: Record<string, SyndicateActor> = {};
  const nextRivals = state.rivals.map((r) => ({ ...r }));
  const rivalMap = new Map(nextRivals.map((r) => [r.id, r]));

  for (const [id, rawDon] of Object.entries(world.dons)) {
    const rSync = rivalMap.get(id);
    if (!rSync) continue;

    const don: SyndicateActor = {
      ...rawDon,
      cityId: rSync.cityId,
      netWorth: rSync.netWorth,
      // P2-10 Fix: Preserve depleted Don cash when 0 assets so Bankruptcy elimination path genuinely triggers!
      cash:
        rawDon.assets.length === 0 && rawDon.cash < 12_000
          ? Math.max(0, Math.min(rawDon.cash, Math.round(rSync.netWorth * 0.65)))
          : Math.max(2_000, Math.round(rSync.netWorth * 0.65)),
      relation: rSync.relation,
      bribedForElection: rSync.bribedForElection,
      disruptedDaysLeft: rSync.disruptedDaysLeft ?? 0,
      lastActionAr: rSync.lastActionAr,
      lastActionEn: rSync.lastActionEn,
      assets: rawDon.assets.map((a) => {
        const bp = ASSET_BLUEPRINT_MAP[a.typeId];
        if (!bp || a.mothballed) return a;
        // P2-03 Fix: Decrement sealedDaysLeft daily so burned AI facilities unseal after 12d instead of staying frozen forever!
        if (a.sealedDaysLeft > 0) {
          return { ...a, sealedDaysLeft: Math.max(0, a.sealedDaysLeft - 1) };
        }
        const nextProg = a.cycleProgress + 1;
        if (nextProg >= bp.cycleDays) {
          const produced = Math.min(bp.baseStorage, a.storedQty + Math.round(bp.baseBatchOutput * 0.5));
          return { ...a, cycleProgress: 0, storedQty: produced };
        }
        return { ...a, cycleProgress: nextProg };
      }),
    };

    const targetFp = Math.max(80, Math.min(1800, Math.round(Math.sqrt(don.netWorth) * 0.65)));
    if (don.firepower < targetFp && don.disruptedDaysLeft <= 0) {
      don.firepower = Math.min(targetFp, don.firepower + 4);
      don.enforcers = Math.max(don.enforcers, Math.round(don.firepower / 35));
    }

    if (don.sponsorId === actorId) {
      const rate = don.tributeRate ?? 0.12;
      const dailyTribute = Math.min(15_000, Math.max(400, Math.round(don.netWorth * 0.008 * rate)));
      tributeDirtyCashDelta += dailyTribute;

      let loy = don.sponsorLoyalty ?? 70;
      let amb = don.ambition ?? 25;
      if (rate >= 0.2) {
        loy -= 3;
        amb += 4;
      } else if (rate <= 0.06) {
        loy += 3;
        amb -= 3;
      } else {
        loy += 1;
      }
      if (don.netWorth >= playerNw * 0.75 || (playerFp > 0 && don.firepower >= playerFp * 0.75)) {
        amb += 2;
        loy -= 1;
      }
      if (playerUwScore <= -875) {
        loy -= 1;
      }
      don.sponsorLoyalty = Math.max(0, Math.min(100, loy));
      don.ambition = Math.max(0, Math.min(100, amb));

      if (
        don.ambition >= SPONSORSHIP_CONFIG.betrayalTriggerAmbition &&
        don.sponsorLoyalty <= SPONSORSHIP_CONFIG.betrayalTriggerLoyalty
      ) {
        don.sponsorId = null;
        don.relation = Math.max(-100, don.relation - 55);
        rSync.relation = don.relation;
        rSync.bribedForElection = false;
        don.bribedForElection = false;
        don.lastActionAr = 'انقلب عليك وأعلن استقلاله التام عن رعايتك!';
        don.lastActionEn = 'Betrayed your patronage and declared full independence!';
        rSync.lastActionAr = don.lastActionAr;
        rSync.lastActionEn = don.lastActionEn;
        logs.push({
          type: 'danger',
          ar: `انقلاب في المافيا! الدون «${don.nameAr}» تمرّد على رعايتك وأوقف الإتاوة بعد تصاعد طموحه وتراجع ولائه!`,
          en: `SYNDICATE BETRAYAL! Don "${don.nameEn}" broke free from your patronage after ambition outgrew loyalty!`,
        });
      }
    }

    nextDons[id] = don;
  }

  // 2. Simulate Rising Crews organically
  const nextRising: Record<string, SyndicateActor> = {};
  let nextPetition: CommissionPetition | null = world.pendingPetition;
  let expiredPetitionCrewId: string | null = null;

  if (nextPetition && state.day > nextPetition.expiresDay) {
    const expCrew = world.risingCrews[nextPetition.crewId];
    expiredPetitionCrewId = nextPetition.crewId;
    if (expCrew) {
      logs.push({
        type: 'info',
        ar: `انتهت مهلة التصويت لطلب انضمام «${expCrew.nameAr}» وتأجّل طلبه 15 يومًا.`,
        en: `Membership vote for "${expCrew.nameEn}" expired without quorum; deferred 15 days.`,
      });
    }
    nextPetition = null;
  }

  for (const [id, rawCrew] of Object.entries(world.risingCrews)) {
    const rRoll = nextRand(rng);
    rng = rRoll.nextState;

    // BL-04 Fix: Apply the 15-day deferral cooldown to the expired petition's crew BEFORE re-evaluating petitions!
    const crew: SyndicateActor = {
      ...rawCrew,
      ...(id === expiredPetitionCrewId
        ? { nextPetitionDay: state.day + DON_MEMBERSHIP_REQUIREMENTS.rejectionCooldownDays }
        : {}),
      assets: rawCrew.assets.map((a) => ({ ...a })),
    };

    const sponsoredBoost = crew.sponsorId === actorId ? 1.35 : 1.0;
    const dailyProfit = Math.round(
      (3_800 + crew.assets.length * 4_200 + rRoll.value * 4_500) *
        rivalGrowthMult *
        sponsoredBoost
    );
    crew.cash += dailyProfit;

    if (crew.assets.length === 0 && crew.cash >= 90_000) {
      const bpId = ARCHETYPE_DEFAULT_BLUEPRINT[crew.archetype] || 'cannabis_estate';
      const bp = ASSET_BLUEPRINT_MAP[bpId];
      const cost = Math.min(crew.cash - 15_000, bp.baseCapEx);
      crew.cash = Math.max(15_000, crew.cash - Math.max(25_000, cost));
      crew.assets.push(makeStarterFacility(crew.id, bpId, crew.homeCityId, 1, state.day, 1));
      crew.lastActionAr = `أسّس أول منشأة (${bp.nameAr}) استعدادًا للترشح للمجلس.`;
      crew.lastActionEn = `Built their first ${bp.nameEn} on the road to a Commission seat.`;
    }

    if (crew.firepower < 220 && crew.cash >= 20_000 && rRoll.value > 0.35) {
      crew.firepower += Math.round(5 + rRoll.value * 6);
      crew.enforcers = Math.max(crew.enforcers, Math.round(crew.firepower / 22));
      crew.cash -= 2_500;
    }

    const assetEq = crew.assets.reduce((s, a) => s + Math.round(a.investedCapEx * 0.65), 0);
    crew.netWorth = Math.max(crew.cash, crew.cash + assetEq);

    if (crew.sponsorId === actorId) {
      const rate = crew.tributeRate ?? 0.12;
      const trib = Math.min(8_000, Math.max(250, Math.round(dailyProfit * rate)));
      tributeDirtyCashDelta += trib;
      crew.cash = Math.max(5_000, crew.cash - trib);

      let loy = crew.sponsorLoyalty ?? 75;
      let amb = crew.ambition ?? 20;
      if (rate >= 0.2) {
        loy -= 3;
        amb += 4;
      } else if (rate <= 0.06) {
        loy += 3;
        amb -= 3;
      } else {
        loy += 1;
      }
      if (crew.netWorth >= playerNw * 0.75) {
        amb += 2;
      }
      crew.sponsorLoyalty = Math.max(0, Math.min(100, loy));
      crew.ambition = Math.max(0, Math.min(100, amb));

      if (
        crew.ambition >= SPONSORSHIP_CONFIG.betrayalTriggerAmbition &&
        crew.sponsorLoyalty <= SPONSORSHIP_CONFIG.betrayalTriggerLoyalty
      ) {
        crew.sponsorId = null;
        crew.relation = Math.max(-100, crew.relation - 45);
        crew.lastActionAr = 'انشق عن رعايتك وقرر شق طريقه منفردًا!';
        crew.lastActionEn = 'Broke away from your patronage to carve their own path!';
        logs.push({
          type: 'danger',
          ar: `انشقاق عصابة صاعدة! «${crew.nameAr}» أنهت ولاءها لك بعد تصاعد الطموح والضغط!`,
          en: `VASSAL BREAKAWAY! Rising Crew "${crew.nameEn}" renounced your patronage!`,
        });
      }
    }

    const aliveDonCount = Object.keys(nextDons).length;
    const reqCheck = checkDonRequirements(crew, state.day);
    const canPetitionInMode =
      modeCfg.allowVacuumEmergence || aliveDonCount >= 3;
    if (
      !nextPetition &&
      canPetitionInMode &&
      aliveDonCount < DON_MEMBERSHIP_REQUIREMENTS.maxActiveDons &&
      reqCheck.eligible &&
      state.day >= (crew.nextPetitionDay ?? 1)
    ) {
      const totalVoters = 1 + aliveDonCount;
      const requiredVotes = getRequiredMajorityVotes(totalVoters);
      nextPetition = {
        id: `pet-${crew.id}-${state.day}`,
        crewId: crew.id,
        crewNameAr: crew.nameAr,
        crewNameEn: crew.nameEn,
        proposedDay: state.day,
        expiresDay: state.day + DON_MEMBERSHIP_REQUIREMENTS.petitionLifetimeDays,
        requiredVotes,
        totalVoters,
        playerVote: null,
      };
      logs.push({
        type: 'rival',
        ar: `طلب انضمام للمجلس! استوفت العصابة الصاعدة «${crew.nameAr}» كل شروط الـ Don وتطلب تصويت الأغلبية (${requiredVotes}/${totalVoters}) في قسم المافيا.`,
        en: `COMMISSION PETITION! Rising Crew "${crew.nameEn}" met all Don requirements and requests a strict majority vote (${requiredVotes}/${totalVoters}) in the Mafia Hub.`,
      });
    }

    nextRising[id] = crew;
  }

  // 3. Replenish Rising Crews randomly (seeded) from remaining RESERVE_SYNDICATES
  const usedIds = new Set(world.usedReserveIds);
  if (Object.keys(nextRising).length < 3 && state.day % 12 === 0) {
    const candidates = RESERVE_SYNDICATES.filter(
      (s) => !usedIds.has(s.id) && !nextDons[s.id] && !nextRising[s.id]
    );
    const rPick = nextRand(rng);
    rng = rPick.nextState;
    const nextSpec =
      candidates.length > 0 ? candidates[Math.floor(rPick.value * candidates.length)] : undefined;
    if (nextSpec) {
      nextRising[nextSpec.id] = buildRisingCrewFromSpec(nextSpec, state.day, state.difficulty);
      usedIds.add(nextSpec.id);
      logs.push({
        type: 'info',
        ar: `ظهور عصابة صاعدة جديدة: «${nextSpec.nameAr}» في ${CITY_MAP[nextSpec.homeCityId]?.nameAr || nextSpec.homeCityId}.`,
        en: `New Rising Crew emerged: "${nextSpec.nameEn}" in ${CITY_MAP[nextSpec.homeCityId]?.nameEn || nextSpec.homeCityId}.`,
      });
    }
  }

  return {
    nextWorld: {
      dons: nextDons,
      risingCrews: nextRising,
      fallenSyndicates: world.fallenSyndicates,
      pendingPetition: nextPetition,
      usedReserveIds: Array.from(usedIds),
    },
    nextRivals,
    tributeDirtyCashDelta,
    logs,
  };
}
