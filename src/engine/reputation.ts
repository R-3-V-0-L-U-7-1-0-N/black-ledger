import {
  DIFFICULTY_RP_MULT,
  MAX_RANK,
  MIN_RANK,
  REPUTATION_CONSTANTS,
  REPUTATION_RANKS,
  ReputationRankConfig,
  getRankConfig,
} from '../data/reputation';
import { getGangBonusCost, normalizeGangState } from '../data/upgrades';
import { GameState, PagerMessage, ReputationEvent, ReputationState } from './types';
import { getNetWorth } from './market';
import { recordLedger } from './ledger';

function finiteOr(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

export function createInitialReputation(): ReputationState {
  return {
    rp: 0,
    rank: MIN_RANK,
    peakRank: MIN_RANK,
    tradeRpDay: 1,
    tradeRpToday: 0,
    milestones: [],
    snitchUntilDay: 0,
    eventSeq: 0,
    history: [],
  };
}

export function normalizeReputationState(
  rep?: ReputationState | null
): ReputationState {
  if (!rep) return createInitialReputation();
  // Backward-compatible with any v5 save where initial rank was 0 -> clamp safely to 1..10
  const rawRank = Math.floor(finiteOr(rep.rank, MIN_RANK));
  const rank = Math.max(MIN_RANK, Math.min(MAX_RANK, rawRank < MIN_RANK ? MIN_RANK : rawRank));
  const rawPeak = Math.floor(finiteOr(rep.peakRank, rank));
  const peakRank = Math.max(rank, Math.min(MAX_RANK, rawPeak < MIN_RANK ? MIN_RANK : rawPeak));
  return {
    rp: Math.max(0, Math.round(finiteOr(rep.rp, 0))),
    rank,
    peakRank,
    tradeRpDay: Math.max(1, Math.floor(finiteOr(rep.tradeRpDay, 1))),
    tradeRpToday: Math.max(0, Math.round(finiteOr(rep.tradeRpToday, 0))),
    milestones: Array.isArray(rep.milestones) ? rep.milestones : [],
    snitchUntilDay: Math.max(0, Math.floor(finiteOr(rep.snitchUntilDay, 0))),
    eventSeq: Math.max(0, Math.floor(finiteOr(rep.eventSeq, Array.isArray(rep.history) ? rep.history.length : 0))),
    history: Array.isArray(rep.history) ? rep.history.slice(0, 20) : [],
  };
}

export interface RankGateCheck {
  key: 'rp' | 'netWorth' | 'frontLevel' | 'assets' | 'enforcers' | 'offshore';
  met: boolean;
  current: number;
  required: number;
  labelAr: string;
  labelEn: string;
}

export interface ReputationEffects {
  rp: number;
  rank: number;
  peakRank: number;
  rankConfig: ReputationRankConfig;
  nextRankConfig: ReputationRankConfig | null;
  isSnitch: boolean;
  snitchDaysLeft: number;
  wholesaleSaleBonus: number;
  councilInfluenceBonus: number;
  lobbyCostMult: number;
  loyaltyBonusCostMult: number;
  federalScrutinyMult: number;
  nextGates: RankGateCheck[];
}

export function checkRankGates(
  state: GameState,
  target: ReputationRankConfig,
  rpOverride?: number,
  actorId: string = 'player'
): RankGateCheck[] {
  const rep = normalizeReputationState(state.reputation);
  const currentRp = rpOverride !== undefined ? rpOverride : rep.rp;
  const netWorth = getNetWorth(state, actorId);
  const normGang = normalizeGangState(state.gang);
  const assetCount = (state.assets || []).length;

  const checks: RankGateCheck[] = [
    {
      key: 'rp',
      met: currentRp >= target.minRp,
      current: currentRp,
      required: target.minRp,
      labelAr: `نقاط السمعة (RP)`,
      labelEn: `Reputation (RP)`,
    },
  ];

  if (target.gates.minNetWorth > 0) {
    checks.push({
      key: 'netWorth',
      met: netWorth >= target.gates.minNetWorth,
      current: netWorth,
      required: target.gates.minNetWorth,
      labelAr: `صافي الثروة`,
      labelEn: `Net Worth`,
    });
  }

  if (target.gates.minFrontLevel > 0) {
    checks.push({
      key: 'frontLevel',
      met: state.frontLevel >= target.gates.minFrontLevel,
      current: state.frontLevel + 1,
      required: target.gates.minFrontLevel + 1,
      labelAr: `مستوى الواجهة الشرعية`,
      labelEn: `Legal Front Lv`,
    });
  }

  if (target.gates.minAssets > 0) {
    checks.push({
      key: 'assets',
      met: assetCount >= target.gates.minAssets,
      current: assetCount,
      required: target.gates.minAssets,
      labelAr: `المصانع والأصول الإنتاجية`,
      labelEn: `Production Assets`,
    });
  }

  if (target.gates.minEnforcers > 0) {
    checks.push({
      key: 'enforcers',
      met: normGang.enforcers >= target.gates.minEnforcers,
      current: normGang.enforcers,
      required: target.gates.minEnforcers,
      labelAr: `مقاتلو الجناح القتالي`,
      labelEn: `Paramilitary Fighters`,
    });
  }

  if (target.gates.requireOffshore) {
    checks.push({
      key: 'offshore',
      met: Boolean(state.bank.offshoreUnlocked && state.bank.offshore >= 10000),
      current: state.bank.offshore,
      required: 10000,
      labelAr: `حساب أوفشور نشط ($10K+)`,
      labelEn: `Active Offshore ($10K+)`,
    });
  }

  return checks;
}

function computeEligibleRank(
  state: GameState,
  rp: number,
  actorId: string = 'player'
): number {
  let highest = MIN_RANK;
  for (const cfg of REPUTATION_RANKS) {
    if (cfg.level <= MIN_RANK) continue;
    const checks = checkRankGates(state, cfg, rp, actorId);
    if (checks.every((c) => c.met)) {
      highest = cfg.level;
    } else {
      break;
    }
  }
  return highest;
}

export function getReputationEffects(
  state: GameState,
  actorId: string = 'player'
): ReputationEffects {
  const rep = normalizeReputationState(state.reputation);
  const rankConfig = getRankConfig(rep.rank);
  const nextRankConfig = rep.rank < MAX_RANK ? getRankConfig(rep.rank + 1) : null;

  const snitchDaysLeft = Math.max(0, rep.snitchUntilDay - state.day);
  const isSnitch = snitchDaysLeft > 0;

  const wholesaleSaleBonus = isSnitch
    ? REPUTATION_CONSTANTS.snitchWholesalePenalty
    : rankConfig.wholesaleSaleBonus;

  const councilInfluenceBonus = isSnitch
    ? REPUTATION_CONSTANTS.snitchInfluencePenalty
    : rankConfig.councilInfluenceBonus;

  const baseLobbyMult = Number((1 - rankConfig.lobbyDiscount).toFixed(3));
  const lobbyCostMult = isSnitch
    ? Number((baseLobbyMult * REPUTATION_CONSTANTS.snitchLobbyPenaltyMult).toFixed(3))
    : baseLobbyMult;

  const loyaltyBonusCostMult = Number((1 - rankConfig.loyaltyBonusDiscount).toFixed(3));

  const nextGates = nextRankConfig
    ? checkRankGates(state, nextRankConfig, rep.rp, actorId)
    : [];

  return {
    rp: rep.rp,
    rank: rep.rank,
    peakRank: rep.peakRank,
    rankConfig,
    nextRankConfig,
    isSnitch,
    snitchDaysLeft,
    wholesaleSaleBonus,
    councilInfluenceBonus,
    lobbyCostMult,
    loyaltyBonusCostMult,
    federalScrutinyMult: rankConfig.federalScrutinyMult,
    nextGates,
  };
}

export function getEffectiveLobbyCost(
  rivalNetWorth: number,
  state: GameState,
  actorId: string = 'player'
): number {
  const base = Math.max(3000, Math.round(rivalNetWorth * 0.12));
  const fx = getReputationEffects(state, actorId);
  return Math.max(2000, Math.round(base * fx.lobbyCostMult));
}

export function getEffectiveGangBonusCost(
  gang: GameState['gang'],
  netWorth: number,
  state: GameState,
  actorId: string = 'player'
): number {
  const base = getGangBonusCost(gang, netWorth);
  const fx = getReputationEffects(state, actorId);
  return Math.max(500, Math.round(base * fx.loyaltyBonusCostMult));
}

/**
 * Logarithmic anti-farming RP calculator for realized positive trade profit ONLY.
 * Zero or negative profit yields 0 RP.
 */
export function computeTradeProfitRp(profit: number, purity: number = 1): number {
  if (!Number.isFinite(profit) || profit <= 0) return 0;
  const purityBonus = purity >= 1.15 ? 1.2 : 1.0;
  const raw = Math.floor(Math.log10(1 + profit / 150) * 16 * purityBonus);
  return Math.max(0, Math.min(35, raw));
}

function pushRepLog(
  state: GameState,
  type: PagerMessage['type'],
  textAr: string,
  textEn: string
): GameState {
  const nextSeq = state.logSeq + 1;
  return {
    ...state,
    logSeq: nextSeq,
    pagerLog: [
      {
        id: `log-${state.day}-${nextSeq}`,
        day: state.day,
        type,
        textAr,
        textEn,
      },
      ...state.pagerLog,
    ].slice(0, 80),
  };
}

/**
 * Re-evaluates player rank cleanly with anti-jitter hysteresis:
 * - Promotes immediately whenever RP + Empire Gates are met.
 * - Only demotes when RP drops below 85% of the current rank's threshold (genuine reputation damage).
 */
export function reconcileReputationRank(
  state: GameState,
  actorId: string = 'player'
): GameState {
  const rep = normalizeReputationState(state.reputation);
  const eligible = computeEligibleRank(state, rep.rp, actorId);
  let nextRank = rep.rank;

  if (eligible > rep.rank) {
    nextRank = eligible;
  } else if (rep.rank > MIN_RANK) {
    const curCfg = getRankConfig(rep.rank);
    const demoteThreshold = Math.floor(
      curCfg.minRp * REPUTATION_CONSTANTS.derankHysteresisRatio
    );
    if (rep.rp < demoteThreshold) {
      let rpRank = MIN_RANK;
      for (const cfg of REPUTATION_RANKS) {
        if (rep.rp >= cfg.minRp) rpRank = cfg.level;
        else break;
      }
      nextRank = Math.max(MIN_RANK, Math.min(rep.rank, Math.max(eligible, rpRank)));
    }
  }

  const nextPeak = Math.max(rep.peakRank, nextRank);
  if (
    nextRank === rep.rank &&
    nextPeak === rep.peakRank &&
    state.reputation !== undefined &&
    state.reputation.rank >= MIN_RANK
  ) {
    return state;
  }

  let nextState: GameState = {
    ...state,
    reputation: {
      ...rep,
      rank: nextRank,
      peakRank: nextPeak,
    },
  };

  if (nextRank > rep.rank) {
    const cfg = getRankConfig(nextRank);
    nextState = pushRepLog(
      nextState,
      'success',
      `ترقية في السمعة! وصلت إلى الرتبة R${cfg.level}: ${cfg.nameAr} (${cfg.nameEn})!`,
      `RANK UP! You reached Rank ${cfg.level}: ${cfg.nameEn}!`
    );
    nextState = recordLedger(nextState, {
      category: 'empire',
      kind: 'rank_up',
      cityId: nextState.cityId,
      titleAr: `ترقية رتبة: R${cfg.level} ${cfg.nameAr}`,
      titleEn: `Rank Promotion: R${cfg.level} ${cfg.nameEn}`,
      detailAr: `السمعة الحالية: ${rep.rp.toLocaleString()} RP`,
      detailEn: `Current Reputation: ${rep.rp.toLocaleString()} RP`,
      severity: 'positive',
    });
  } else if (nextRank < rep.rank) {
    const cfg = getRankConfig(nextRank);
    nextState = pushRepLog(
      nextState,
      'danger',
      `تراجعت هيبتك في السوق إلى الرتبة R${cfg.level}: ${cfg.nameAr}!`,
      `REPUTATION DROP! Your street standing fell to Rank ${cfg.level}: ${cfg.nameEn}.`
    );
    nextState = recordLedger(nextState, {
      category: 'empire',
      kind: 'rank_drop',
      cityId: nextState.cityId,
      titleAr: `تراجع الرتبة إلى R${cfg.level} ${cfg.nameAr}`,
      titleEn: `Rank Demoted to R${cfg.level} ${cfg.nameEn}`,
      detailAr: `السمعة الحالية: ${rep.rp.toLocaleString()} RP`,
      detailEn: `Current Reputation: ${rep.rp.toLocaleString()} RP`,
      severity: 'danger',
    });
  }

  return nextState;
}

export function awardReputation(
  state: GameState,
  baseDelta: number,
  reasonAr: string,
  reasonEn: string,
  opts?: {
    isTradeProfit?: boolean;
    milestoneKey?: string;
    actorId?: string;
    skipDiffMult?: boolean;
  }
): GameState {
  if (!Number.isFinite(baseDelta) || baseDelta <= 0) return state;

  const rep = normalizeReputationState(state.reputation);
  if (opts?.milestoneKey && rep.milestones.includes(opts.milestoneKey)) {
    return state;
  }

  const diffMult = opts?.skipDiffMult
    ? 1.0
    : DIFFICULTY_RP_MULT[state.difficulty || 'medium'] ?? 1.0;

  let gain = Math.max(1, Math.round(baseDelta * diffMult));

  let tradeRpDay = rep.tradeRpDay;
  let tradeRpToday = rep.tradeRpToday;
  if (opts?.isTradeProfit) {
    if (tradeRpDay !== state.day) {
      tradeRpDay = state.day;
      tradeRpToday = 0;
    }
    const remainingCap = Math.max(
      0,
      REPUTATION_CONSTANTS.dailyTradeRpCap - tradeRpToday
    );
    gain = Math.min(gain, remainingCap);
    if (gain <= 0) {
      return reconcileReputationRank(state, opts?.actorId);
    }
    tradeRpToday += gain;
  }

  const nextMilestones = opts?.milestoneKey
    ? [...rep.milestones, opts.milestoneKey]
    : rep.milestones;

  // P2-05 Determinism: Pure state-embedded monotonic eventSeq (100% deterministic & strictly unique forever!)
  const nextEventSeq = (rep.eventSeq ?? rep.history.length) + 1;
  const ev: ReputationEvent = {
    id: `rp-${state.day}-${state.logSeq}-${nextEventSeq}`,
    day: state.day,
    delta: gain,
    reasonAr,
    reasonEn,
  };

  const nextState: GameState = {
    ...state,
    reputation: {
      ...rep,
      rp: rep.rp + gain,
      tradeRpDay,
      tradeRpToday,
      milestones: nextMilestones,
      eventSeq: nextEventSeq,
      history: [ev, ...rep.history].slice(0, 20),
    },
  };

  return reconcileReputationRank(nextState, opts?.actorId);
}

export function penalizeReputation(
  state: GameState,
  opts: {
    flatPenalty?: number;
    ratioPenalty?: number;
    markSnitch?: boolean;
    reasonAr: string;
    reasonEn: string;
    actorId?: string;
  }
): GameState {
  const rep = normalizeReputationState(state.reputation);
  const ratioLoss = opts.ratioPenalty ? Math.round(rep.rp * opts.ratioPenalty) : 0;
  const flatLoss = opts.flatPenalty ? Math.round(opts.flatPenalty) : 0;
  const loss = Math.max(0, Math.max(ratioLoss, flatLoss));
  const nextRp = Math.max(0, rep.rp - loss);
  const actualLoss = rep.rp - nextRp;

  const snitchUntilDay = opts.markSnitch
    ? Math.max(rep.snitchUntilDay, state.day + REPUTATION_CONSTANTS.snitchDurationDays)
    : rep.snitchUntilDay;

  // P2-05 Determinism: Pure state-embedded monotonic eventSeq (100% deterministic & strictly unique forever!)
  const nextEventSeq = (rep.eventSeq ?? rep.history.length) + 1;
  const ev: ReputationEvent = {
    id: `rp-${state.day}-${state.logSeq}-${nextEventSeq}`,
    day: state.day,
    delta: -actualLoss,
    reasonAr: opts.reasonAr,
    reasonEn: opts.reasonEn,
  };

  const nextState: GameState = {
    ...state,
    reputation: {
      ...rep,
      rp: nextRp,
      snitchUntilDay,
      eventSeq: nextEventSeq,
      history: [ev, ...rep.history].slice(0, 20),
    },
  };

  return reconcileReputationRank(nextState, opts.actorId);
}
