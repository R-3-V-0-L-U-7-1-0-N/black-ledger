import {
  VICTORY_GOAL_CONFIGS,
  getVictoryTargetsForDuration,
  normalizeVictoryGoal,
} from '../data/modes';
import { getNetWorth } from './market';
import { MONOPOLY_CONFIG, isCategoryLockedInCity } from './monopoly';
import { getReputationEffects } from './reputation';
import { CommodityCategory, GameState, VictoryGoalId } from './types';

export interface VictoryGoalStatus {
  goalId: VictoryGoalId;
  active: boolean;
  won: boolean;
  lost: boolean;
  progressPct: number;
  labelAr: string;
  labelEn: string;
  detailAr: string;
  detailEn: string;
  reasonAr: string;
  reasonEn: string;
}

const ALL_CATEGORIES: CommodityCategory[] = [
  'cannabis',
  'pharma',
  'hallucinogens',
  'stimulants',
  'depressants',
];

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_000) return `$${Math.round(n / 1_000)}K`;
  return `$${n}`;
}

export function countActorMonopoliesAndLocks(
  state: GameState,
  actorId: string = 'player'
): { monopolies: number; categoryLocks: number } {
  let monopolies = 0;
  let categoryLocks = 0;
  for (const [cityId, entries] of Object.entries(state.marketControl || {})) {
    for (const entry of Object.values(entries || {})) {
      if ((entry.shares?.[actorId] ?? 0) >= MONOPOLY_CONFIG.monopolyThreshold) {
        monopolies += 1;
      }
    }
    for (const cat of ALL_CATEGORIES) {
      if (isCategoryLockedInCity(state, cityId, cat, actorId)) {
        categoryLocks += 1;
      }
    }
  }
  return { monopolies, categoryLocks };
}

/**
 * Evaluates live progress & instant win/loss triggers for optional Tycoon Victory Goals
 * (and live Don count tracker for Cartel War Domination mode).
 */
export function evaluateVictoryGoalStatus(
  state: GameState,
  actorId: string = 'player'
): VictoryGoalStatus {
  if (state.gameMode === 'domination') {
    const aliveDons = state.syndicateWorld
      ? Object.keys(state.syndicateWorld.dons).length
      : state.rivals.length;
    const eliminated = state.warfare?.eliminatedCount ?? 0;
    const total = Math.max(1, aliveDons + eliminated);
    const pct = Math.min(100, Math.round((eliminated / total) * 100));
    return {
      goalId: 'open',
      active: true,
      won: aliveDons === 0,
      lost: false,
      progressPct: pct,
      labelAr: `دونات متبقين: ${aliveDons}`,
      labelEn: `Dons Left: ${aliveDons}`,
      detailAr: `الناجي الأخير: تم تصفية ${eliminated} عائلة ومتبقي ${aliveDons}.`,
      detailEn: `Last Don Standing: ${eliminated} eliminated, ${aliveDons} remaining.`,
      reasonAr: '',
      reasonEn: '',
    };
  }

  const goalId = normalizeVictoryGoal(state.victoryGoal);
  const cfg = VICTORY_GOAL_CONFIGS[goalId];
  if (goalId === 'open') {
    return {
      goalId,
      active: false,
      won: false,
      lost: false,
      progressPct: 0,
      labelAr: cfg.shortAr,
      labelEn: cfg.shortEn,
      detailAr: cfg.descAr,
      detailEn: cfg.descEn,
      reasonAr: '',
      reasonEn: '',
    };
  }

  const targets = getVictoryTargetsForDuration(state.durationMode);

  if (goalId === 'net_worth') {
    const nw = getNetWorth(state, actorId);
    const target = targets.netWorth;
    const pct = Math.max(0, Math.min(100, Math.round((nw / Math.max(1, target)) * 100)));
    const rivalWinner = state.rivals.find((r) => r.netWorth >= target);
    const playerWon = nw >= target;
    const rivalWon = !playerWon && Boolean(rivalWinner);
    return {
      goalId,
      active: true,
      won: playerWon,
      lost: rivalWon,
      progressPct: pct,
      labelAr: `هدف ${formatCompact(target)} (${pct}%)`,
      labelEn: `Goal ${formatCompact(target)} (${pct}%)`,
      detailAr: `سباق الثروة: ${formatCompact(Math.max(0, nw))} / ${formatCompact(target)} قبل الدونات المنافسين.`,
      detailEn: `Net Worth Race: ${formatCompact(Math.max(0, nw))} / ${formatCompact(target)} before rival Dons.`,
      reasonAr: playerWon
        ? `انتصار سباق الثروة! بلغت صافي ثروة ${formatCompact(target)} قبل جميع الدونات في اليوم ${state.day}!`
        : rivalWinner
        ? `خسرت سباق الثروة! سبقك «${rivalWinner.nameAr}» وبلغ هدف ${formatCompact(target)} أولاً في اليوم ${state.day}.`
        : '',
      reasonEn: playerWon
        ? `NET WORTH RACE VICTORY! You reached ${formatCompact(target)} ahead of every rival Don on Day ${state.day}!`
        : rivalWinner
        ? `NET WORTH RACE LOST! ${rivalWinner.nameEn} reached ${formatCompact(target)} first on Day ${state.day}.`
        : '',
    };
  }

  if (goalId === 'rank_apex') {
    const rep = getReputationEffects(state, actorId);
    const targetRank = targets.rank;
    const pct = Math.max(0, Math.min(100, Math.round((rep.rank / Math.max(1, targetRank)) * 100)));
    const won = rep.rank >= targetRank && state.debt <= 0;
    return {
      goalId,
      active: true,
      won,
      lost: false,
      progressPct: pct,
      labelAr: `رتبة R${rep.rank}/R${targetRank}`,
      labelEn: `Rank R${rep.rank}/R${targetRank}`,
      detailAr: `بلوغ الرتبة R${targetRank} مع $0 ديون (الديون الحالية: $${state.debt.toLocaleString()}).`,
      detailEn: `Reach Rank ${targetRank} with $0 Debt (current debt: $${state.debt.toLocaleString()}).`,
      reasonAr: won
        ? `انتصار قمة الرتب! وصلت إلى الرتبة R${targetRank} بلا ديون وتُوّجت أسطورة العالم السفلي في اليوم ${state.day}!`
        : '',
      reasonEn: won
        ? `APEX RANK VICTORY! You achieved Rank ${targetRank} completely debt-free on Day ${state.day}!`
        : '',
    };
  }

  if (goalId === 'monopoly_king') {
    const { monopolies, categoryLocks } = countActorMonopoliesAndLocks(state, actorId);
    const needMon = targets.monopolies;
    const needLock = targets.categoryLocks;
    const monRatio = Math.min(1, monopolies / Math.max(1, needMon));
    const lockRatio = needLock > 0 ? Math.min(1, categoryLocks / needLock) : 1;
    const pct = Math.round(((monRatio + lockRatio) / 2) * 100);
    const won = monopolies >= needMon && categoryLocks >= needLock;
    return {
      goalId,
      active: true,
      won,
      lost: false,
      progressPct: pct,
      labelAr: `احتكار ${monopolies}/${needMon}${needLock > 0 ? ` • قفل ${categoryLocks}/${needLock}` : ''}`,
      labelEn: `Mon ${monopolies}/${needMon}${needLock > 0 ? ` • Lock ${categoryLocks}/${needLock}` : ''}`,
      detailAr: `امتلاك ${needMon} احتكار محلي (75%+)${needLock > 0 ? ` + ${needLock} قفل بدائل` : ''}.`,
      detailEn: `Hold ${needMon} Local Monopoly(ies) (75%+)${needLock > 0 ? ` + ${needLock} Category Lock(s)` : ''}.`,
      reasonAr: won
        ? `انتصار إمبراطور الاحتكار! أحكمت قبضتك على ${monopolies} احتكارات محلية في اليوم ${state.day}!`
        : '',
      reasonEn: won
        ? `MONOPOLY KING VICTORY! You locked down ${monopolies} Local Monopolies on Day ${state.day}!`
        : '',
    };
  }

  // godfather_hegemon
  const isGf = state.council.godfatherId === actorId;
  const offTarget = targets.offshore;
  const offRatio = Math.min(1, (state.bank.offshore || 0) / Math.max(1, offTarget));
  const pct = Math.round(((isGf ? 0.5 : 0) + offRatio * 0.5) * 100);
  const won = isGf && state.bank.offshore >= offTarget && state.debt <= 0;
  return {
    goalId,
    active: true,
    won,
    lost: false,
    progressPct: pct,
    labelAr: `${isGf ? '👑 عرّاب' : 'عرّاب ✗'} • أوفشور ${Math.round(offRatio * 100)}%`,
    labelEn: `${isGf ? '👑 GF' : 'GF ✗'} • Off ${Math.round(offRatio * 100)}%`,
    detailAr: `كرسي العرّاب + ${formatCompact(offTarget)} أوفشور + $0 ديون.`,
    detailEn: `Hold Godfather Chair + ${formatCompact(offTarget)} Offshore + $0 Debt.`,
    reasonAr: won
      ? `انتصار هيمنة العرّاب! جلست على عرش المجلس بخزينة أوفشور ${formatCompact(state.bank.offshore)} بلا ديون في اليوم ${state.day}!`
      : '',
    reasonEn: won
      ? `GODFATHER HEGEMONY VICTORY! You claimed the Commission Chair with ${formatCompact(state.bank.offshore)} Offshore debt-free on Day ${state.day}!`
      : '',
  };
}

/** Lets a player who won an optional goal seamlessly continue playing in Endless Free Play! */
export function continueAfterVictory(state: GameState): GameState {
  if (!state.gameOver || !state.victory) return state;
  return {
    ...state,
    gameOver: false,
    victory: false,
    endReasonAr: '',
    endReasonEn: '',
    victoryGoal: 'open',
    durationMode: 'endless',
    maxDays: null,
  };
}
