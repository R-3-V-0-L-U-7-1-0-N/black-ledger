import { ASSET_BLUEPRINT_MAP } from '../data/assets';
import { getModeConfig } from '../data/modes';
import { getActiveFirepower } from './combat';
import { isLayingLow } from './heatOps';
import { getNetWorth } from './market';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import { nextRand } from './prng';
import { isCommissionGraceActive, normalizeSyndicateWorldState } from './syndicates';
import { CasusBelliRecord, GameState, RivalUltimatum, SyndicateActor } from './types';
import {
  WARFARE_CONFIG,
  WARFARE_CONSTANTS,
  appendWarLog,
  eliminateSyndicateDon,
  isAtWar,
  normalizeWarfareState,
} from './warfareCore';
import { escalateUltimatumToWar } from './warfareOperations';

/** Phase 2: Eliminates AI Dons bankrupt for 3 consecutive days with 0 facilities. */
function processDonBankruptcies(state: GameState): GameState {
  const world = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const bankruptIds: string[] = [];
  const updatedDons: Record<string, SyndicateActor> = { ...world.dons };

  for (const [id, don] of Object.entries(updatedDons)) {
    if (don.assets.length === 0 && safeNonNeg(don.cash) < WARFARE_CONFIG.bankruptcyCashFloor) {
      const nextDays = safeNonNegInt(don.bankruptDays) + 1;
      updatedDons[id] = { ...don, bankruptDays: nextDays };
      if (nextDays >= WARFARE_CONFIG.bankruptcyDaysRequired) {
        bankruptIds.push(id);
      }
    } else if (safeNonNegInt(don.bankruptDays) > 0) {
      updatedDons[id] = { ...don, bankruptDays: 0 };
    }
  }

  let cur: GameState = { ...state, syndicateWorld: { ...world, dons: updatedDons } };
  for (const bid of bankruptIds) {
    cur = eliminateSyndicateDon(
      cur,
      bid,
      'إفلاس مالي كامل بعد خسارة جميع الأصول والسيولة',
      'Total economic bankruptcy after losing all facilities and liquidity'
    );
    if (cur.gameOver) return cur;
  }
  return cur;
}

/** Phase 3: Strong hostile Don issues a telegraphed Ultimatum when player NW >= $180K. */
function maybeIssueRivalUltimatum(
  state: GameState,
  actorId: string,
  warAgg: number,
  rngStart: number
): { nextState: GameState; nextPrng: number } {
  const c = WARFARE_CONSTANTS;
  const playerNw = getNetWorth(state, actorId);
  const playerFp = getActiveFirepower(state);
  const curWf = normalizeWarfareState(state.warfare);

  if (curWf.pendingUltimatum || playerNw < c.ultimatumMinPlayerNw || isLayingLow(state)) {
    return { nextState: state, nextPrng: rngStart };
  }

  const rInit = nextRand(rngStart);
  const rng = rInit.nextState;
  if (rInit.value >= Math.min(c.ultimatumMaxChance, c.ultimatumBaseChance * warAgg)) {
    return { nextState: state, nextPrng: rng };
  }

  const curWorld = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const candidate = Object.values(curWorld.dons).find(
    (d) =>
      d.relation <= c.ultimatumHostileRelMax &&
      safeNonNegInt(d.disruptedDaysLeft) <= 0 &&
      safeNonNeg(d.firepower) >= Math.max(c.ultimatumMinDonFp, playerFp * c.ultimatumPlayerFpRatio) &&
      !isAtWar(curWf, actorId, d.id, state.day)
  );
  if (!candidate) {
    return { nextState: state, nextPrng: rng };
  }

  const demandCash = clamp(
    Math.round(playerNw * c.ultimatumDemandNwRate),
    c.ultimatumDemandMin,
    c.ultimatumDemandMax
  );
  const ult: RivalUltimatum = {
    id: `ult-${candidate.id}-${state.day}`,
    fromRivalId: candidate.id,
    fromNameAr: candidate.nameAr,
    fromNameEn: candidate.nameEn,
    cityId: candidate.homeCityId,
    demandCash,
    issuedDay: state.day,
    deadlineDay: state.day + WARFARE_CONFIG.ultimatumWindowDays,
    reasonAr: 'يرى توسّعك تهديدًا لنفوذه ويطالب بإتاوة تهدئة قبل شن غارة.',
    reasonEn: 'Views your expansion as a turf threat and demands tribute before striking.',
  };

  const nextState = appendWarLog(
    { ...state, warfare: { ...curWf, pendingUltimatum: ult } },
    'danger',
    `إنذار من ${candidate.nameAr}! يطالب بـ $${formatUsd(demandCash)} خلال يومين وإلا سيعلن الحرب ويضرب مصانعك!`,
    `ULTIMATUM from ${candidate.nameEn}! Demands $${formatUsd(demandCash)} within 2 days or war breaks out!`
  );
  return { nextState, nextPrng: rng };
}

/** Phase 4: Active Blood Feud retaliatory strike against weakest garrisoned player facility. */
function processBloodFeudRetaliation(
  state: GameState,
  actorId: string,
  warAgg: number,
  rngStart: number
): { nextState: GameState; nextPrng: number } {
  const c = WARFARE_CONSTANTS;
  const afterWf = normalizeWarfareState(state.warfare);
  const activePlayerWar = afterWf.activeWars.find(
    (w) =>
      (w.actorA === actorId || w.actorB === actorId) &&
      state.day >= safeNonNeg(w.lastStrikeDay) + c.retaliationMinIntervalDays
  );
  if (!activePlayerWar || state.assets.length === 0 || isLayingLow(state)) {
    return { nextState: state, nextPrng: rngStart };
  }

  const enemyId = activePlayerWar.actorA === actorId ? activePlayerWar.actorB : activePlayerWar.actorA;
  const curWorld = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
  const enemyDon = curWorld.dons[enemyId];
  const rStrike = nextRand(rngStart);
  const rng = rStrike.nextState;

  if (
    !enemyDon ||
    safeNonNegInt(enemyDon.disruptedDaysLeft) > 0 ||
    rStrike.value >= Math.min(c.retaliationMaxChance, c.retaliationBaseChance * warAgg)
  ) {
    return { nextState: state, nextPrng: rng };
  }

  const vulnerable = [...state.assets]
    .filter((a) => a.sealedDaysLeft <= 0 && !a.mothballed)
    .sort((a, b) => safeNonNegInt(a.garrison) - safeNonNegInt(b.garrison))[0];
  if (!vulnerable) {
    return { nextState: state, nextPrng: rng };
  }

  const defended =
    safeNonNegInt(vulnerable.garrison) * c.retaliationGarrisonPowerPerGuard >=
    safeNonNeg(enemyDon.firepower) * c.retaliationDonFpRatio;
  const bp = ASSET_BLUEPRINT_MAP[vulnerable.typeId];

  if (defended) {
    return {
      nextState: appendWarLog(
        state,
        'success',
        `صدّت حاميتك في ${bp?.nameAr || vulnerable.typeId} غارة ثأرية من ${enemyDon.nameAr}!`,
        `Your garrison at ${bp?.nameEn || vulnerable.typeId} repelled a Blood Feud raid by ${enemyDon.nameEn}!`
      ),
      nextPrng: rng,
    };
  }

  const stolen = Math.floor(safeNonNegInt(vulnerable.storedQty) * c.retaliationStealShare);
  const nextAssets = state.assets.map((a) =>
    a.id === vulnerable.id
      ? { ...a, storedQty: Math.max(0, safeNonNegInt(a.storedQty) - stolen), sealedDaysLeft: c.retaliationSealDays }
      : a
  );
  const nextGrievancesWithHit: CasusBelliRecord[] = [
    ...afterWf.grievances,
    {
      id: `cb-hit-${actorId}-${enemyId}-${state.day}`,
      victimId: actorId,
      againstId: enemyId,
      reasonAr: `غارة ثأرية على منشأتك (${bp?.nameAr || vulnerable.typeId})`,
      reasonEn: `Blood Feud raid on your ${bp?.nameEn || vulnerable.typeId}`,
      createdDay: state.day,
      expiresDay: state.day + WARFARE_CONFIG.casusBelliDays,
      consumed: false,
    },
  ];
  const nextDonsRevoke = { ...curWorld.dons };
  if (isCommissionGraceActive(enemyDon, state.day)) {
    nextDonsRevoke[enemyId] = { ...enemyDon, commissionGraceUntilDay: state.day };
  }

  const nextState = appendWarLog(
    {
      ...state,
      assets: nextAssets,
      syndicateWorld: { ...curWorld, dons: nextDonsRevoke },
      warfare: {
        ...afterWf,
        grievances: nextGrievancesWithHit.slice(-c.grievancesCap),
        activeWars: afterWf.activeWars.map((w) =>
          w.id === activePlayerWar.id ? { ...w, lastStrikeDay: state.day } : w
        ),
      },
    },
    'danger',
    `غارة معادية! اقتحم رجال ${enemyDon.nameAr} منشأتك (${bp?.nameAr || vulnerable.typeId})، نهبوا ${stolen} وحدة وعطّلوها ${c.retaliationSealDays} أيام!`,
    `ENEMY RAID! ${enemyDon.nameEn}'s crew hit your ${bp?.nameEn || vulnerable.typeId}, looted ${stolen}u and disabled it for ${c.retaliationSealDays} days!`
  );
  return { nextState, nextPrng: rng };
}

/** Daily Cartel Warfare Tick (kinetic AI actions run only in Domination mode; expires old wars/CBs in all modes). */
export function processDailyWarfareTick(
  state: GameState,
  actorId: string = 'player'
): GameState {
  const wf = normalizeWarfareState(state.warfare);
  const modeCfg = getModeConfig(state.gameMode);

  const nextWars = wf.activeWars.filter((w) => w.expiresDay >= state.day);
  const nextGrievances = wf.grievances.filter((g) => !g.consumed && g.expiresDay >= state.day);

  let cur: GameState = {
    ...state,
    warfare: { ...wf, activeWars: nextWars, grievances: nextGrievances },
  };
  if (!modeCfg.allowKineticWarfare) {
    return cur;
  }

  // 1. Auto-escalate expired unanswered Ultimatum cleanly (even if an Election is pending today!)
  if (wf.pendingUltimatum && state.day > wf.pendingUltimatum.deadlineDay) {
    const curWf = normalizeWarfareState(cur.warfare);
    cur = escalateUltimatumToWar(cur, curWf, wf.pendingUltimatum, actorId);
  }

  // Preserve exact deterministic PRNG seed mixing & draw order
  let rng = ((cur.prngState ^ Math.imul(cur.day + 109, 0x9e3779b9)) >>> 0) || 777;

  // 2. AI Don bankruptcy eliminations
  cur = processDonBankruptcies(cur);
  if (cur.gameOver) return cur;

  const warAgg = getDifficultyConfig(cur.difficulty).warAggressionMult;

  // 3. Rational AI Ultimatum initiative
  const ultRes = maybeIssueRivalUltimatum(cur, actorId, warAgg, rng);
  cur = ultRes.nextState;
  rng = ultRes.nextPrng;

  // 4. Active Blood Feud retaliatory strike
  const retRes = processBloodFeudRetaliation(cur, actorId, warAgg, rng);
  cur = retRes.nextState;
  rng = retRes.nextPrng;

  return { ...cur, prngState: rng };
}
