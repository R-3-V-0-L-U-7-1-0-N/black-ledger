import {
  VICTORY_GOAL_CONFIGS,
  buildVictoryPresetConfig,
  normalizeCustomVictory,
  normalizeVictoryGoal,
} from '../data/modes';
import { getNetWorth } from './market';
import { MONOPOLY_CONFIG, isCategoryLockedInCity } from './monopoly';
import { getReputationEffects } from './reputation';
import {
  CommodityCategory,
  CustomVictoryConfig,
  GameState,
  VictoryGoalId,
} from './types';

export interface VictoryCriterionProgress {
  key: string;
  met: boolean;
  pct: number;
  labelAr: string;
  labelEn: string;
  valueAr: string;
  valueEn: string;
}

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
  criteria: VictoryCriterionProgress[];
  leadingRival?: { nameAr: string; nameEn: string; netWorth: number } | null;
}

const ALL_CATEGORIES: CommodityCategory[] = [
  'cannabis',
  'pharma',
  'hallucinogens',
  'stimulants',
  'depressants',
];

export function formatCompactGoalMoney(n: number): string {
  const neg = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${neg}$${(abs / 1_000_000_000).toFixed(abs % 1_000_000_000 === 0 ? 0 : 1)}B`;
  if (abs >= 1_000_000) return `${neg}$${(abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${neg}$${Math.round(abs / 1_000)}K`;
  return `${neg}$${Math.round(abs)}`;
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

export function getEffectiveVictoryConfig(state: GameState): CustomVictoryConfig | null {
  const goalId = normalizeVictoryGoal(state.victoryGoal);
  if (goalId === 'open') return null;
  if (state.customVictory) {
    return (
      normalizeCustomVictory(state.customVictory, goalId, state.durationMode) ||
      buildVictoryPresetConfig(goalId, state.durationMode)
    );
  }
  return buildVictoryPresetConfig(goalId, state.durationMode);
}

export function hasAnyVictoryCriterion(cfg: CustomVictoryConfig | null | undefined): boolean {
  if (!cfg) return false;
  return Boolean(
    cfg.netWorthTarget > 0 ||
      cfg.rankTarget > 0 ||
      cfg.monopoliesTarget > 0 ||
      cfg.categoryLocksTarget > 0 ||
      cfg.offshoreTarget > 0 ||
      cfg.requireGodfather ||
      cfg.requireDebtFree
  );
}

/**
 * Evaluates live progress & instant win/loss triggers for ANY customizable Tycoon Victory Goal
 * (or Last Don Standing status in Cartel War Domination mode).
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
      labelAr: `دونات: ${aliveDons}`,
      labelEn: `Dons: ${aliveDons}`,
      detailAr: `الناجي الأخير: تم تصفية ${eliminated} عائلة ومتبقي ${aliveDons}.`,
      detailEn: `Last Don Standing: ${eliminated} eliminated, ${aliveDons} remaining.`,
      reasonAr: '',
      reasonEn: '',
      criteria: [
        {
          key: 'dons',
          met: aliveDons === 0,
          pct,
          labelAr: 'تصفية جميع الدونات المنافسين',
          labelEn: 'Eliminate All Rival Dons',
          valueAr: `${eliminated} / ${total}`,
          valueEn: `${eliminated} / ${total}`,
        },
      ],
      leadingRival: null,
    };
  }

  const goalId = normalizeVictoryGoal(state.victoryGoal);
  const cfgMeta = VICTORY_GOAL_CONFIGS[goalId];
  const cfg = getEffectiveVictoryConfig(state);

  if (goalId === 'open' || !cfg || !hasAnyVictoryCriterion(cfg)) {
    return {
      goalId: 'open',
      active: false,
      won: false,
      lost: false,
      progressPct: 0,
      labelAr: cfgMeta.shortAr,
      labelEn: cfgMeta.shortEn,
      detailAr: cfgMeta.descAr,
      detailEn: cfgMeta.descEn,
      reasonAr: '',
      reasonEn: '',
      criteria: [],
      leadingRival: null,
    };
  }

  const criteria: VictoryCriterionProgress[] = [];
  const nw = getNetWorth(state, actorId);
  let rivalWinner: { nameAr: string; nameEn: string; netWorth: number } | null = null;
  let leadingRival: { nameAr: string; nameEn: string; netWorth: number } | null = null;

  if (state.rivals.length > 0) {
    const sortedRivals = [...state.rivals].sort((a, b) => b.netWorth - a.netWorth);
    leadingRival = {
      nameAr: sortedRivals[0].nameAr,
      nameEn: sortedRivals[0].nameEn,
      netWorth: sortedRivals[0].netWorth,
    };
  }

  if (cfg.netWorthTarget > 0) {
    const pct = Math.max(0, Math.min(100, Math.round((nw / cfg.netWorthTarget) * 100)));
    const met = nw >= cfg.netWorthTarget;
    if (cfg.rivalsRace && !met) {
      const rWin = state.rivals.find((r) => r.netWorth >= cfg.netWorthTarget);
      if (rWin) {
        rivalWinner = { nameAr: rWin.nameAr, nameEn: rWin.nameEn, netWorth: rWin.netWorth };
      }
    }
    criteria.push({
      key: 'net_worth',
      met,
      pct,
      labelAr: cfg.rivalsRace ? 'صافي الثروة (سباق ضد الدونات)' : 'صافي الثروة المستهدف',
      labelEn: cfg.rivalsRace ? 'Net Worth (Race vs Dons)' : 'Target Net Worth',
      valueAr: `${formatCompactGoalMoney(Math.max(0, nw))} / ${formatCompactGoalMoney(cfg.netWorthTarget)}`,
      valueEn: `${formatCompactGoalMoney(Math.max(0, nw))} / ${formatCompactGoalMoney(cfg.netWorthTarget)}`,
    });
  }

  if (cfg.rankTarget > 0) {
    const rep = getReputationEffects(state, actorId);
    const pct = Math.max(0, Math.min(100, Math.round((rep.rank / cfg.rankTarget) * 100)));
    criteria.push({
      key: 'rank',
      met: rep.rank >= cfg.rankTarget,
      pct,
      labelAr: 'الرتبة المطلوبة',
      labelEn: 'Target Syndicate Rank',
      valueAr: `R${rep.rank} / R${cfg.rankTarget}`,
      valueEn: `R${rep.rank} / R${cfg.rankTarget}`,
    });
  }

  if (cfg.monopoliesTarget > 0 || cfg.categoryLocksTarget > 0) {
    const { monopolies, categoryLocks } = countActorMonopoliesAndLocks(state, actorId);
    if (cfg.monopoliesTarget > 0) {
      const pct = Math.min(100, Math.round((monopolies / cfg.monopoliesTarget) * 100));
      criteria.push({
        key: 'monopolies',
        met: monopolies >= cfg.monopoliesTarget,
        pct,
        labelAr: 'الاحتكارات المحلية (75%+)',
        labelEn: 'Local Monopolies (75%+)',
        valueAr: `${monopolies} / ${cfg.monopoliesTarget}`,
        valueEn: `${monopolies} / ${cfg.monopoliesTarget}`,
      });
    }
    if (cfg.categoryLocksTarget > 0) {
      const pct = Math.min(100, Math.round((categoryLocks / cfg.categoryLocksTarget) * 100));
      criteria.push({
        key: 'category_locks',
        met: categoryLocks >= cfg.categoryLocksTarget,
        pct,
        labelAr: 'قفل البدائل (Category Lock)',
        labelEn: 'Category Locks',
        valueAr: `${categoryLocks} / ${cfg.categoryLocksTarget}`,
        valueEn: `${categoryLocks} / ${cfg.categoryLocksTarget}`,
      });
    }
  }

  if (cfg.offshoreTarget > 0) {
    const off = state.bank.offshore || 0;
    const pct = Math.max(0, Math.min(100, Math.round((off / cfg.offshoreTarget) * 100)));
    criteria.push({
      key: 'offshore',
      met: off >= cfg.offshoreTarget,
      pct,
      labelAr: 'خزينة الأوفشور',
      labelEn: 'Offshore Vault',
      valueAr: `${formatCompactGoalMoney(off)} / ${formatCompactGoalMoney(cfg.offshoreTarget)}`,
      valueEn: `${formatCompactGoalMoney(off)} / ${formatCompactGoalMoney(cfg.offshoreTarget)}`,
    });
  }

  if (cfg.requireGodfather) {
    const isGf = state.council.godfatherId === actorId;
    criteria.push({
      key: 'godfather',
      met: isGf,
      pct: isGf ? 100 : 0,
      labelAr: 'كرسي العرّاب',
      labelEn: 'Godfather Chair',
      valueAr: isGf ? 'عرّاب حالي ✓' : 'غير مُنتخَب',
      valueEn: isGf ? 'Seated ✓' : 'Not Seated',
    });
  }

  if (cfg.requireDebtFree) {
    const free = state.debt <= 0;
    criteria.push({
      key: 'debt_free',
      met: free,
      pct: free ? 100 : 0,
      labelAr: 'تصفير الديون',
      labelEn: 'Zero Debt',
      valueAr: free ? '$0 ✓' : `$${state.debt.toLocaleString()}`,
      valueEn: free ? '$0 ✓' : `$${state.debt.toLocaleString()}`,
    });
  }

  const totalPct =
    criteria.length > 0
      ? Math.round(criteria.reduce((s, c) => s + c.pct, 0) / criteria.length)
      : 0;
  const allMet = criteria.length > 0 && criteria.every((c) => c.met);
  const lost = !allMet && Boolean(rivalWinner);

  const summaryPartsAr = criteria.map((c) => `${c.labelAr}: ${c.valueAr}`);
  const summaryPartsEn = criteria.map((c) => `${c.labelEn}: ${c.valueEn}`);

  const compactLabelAr =
    criteria.length === 1 && criteria[0].key === 'net_worth'
      ? `${formatCompactGoalMoney(cfg.netWorthTarget)} (${totalPct}%)`
      : `${cfgMeta.shortAr} ${totalPct}%`;
  const compactLabelEn =
    criteria.length === 1 && criteria[0].key === 'net_worth'
      ? `${formatCompactGoalMoney(cfg.netWorthTarget)} (${totalPct}%)`
      : `${cfgMeta.shortEn} ${totalPct}%`;

  return {
    goalId,
    active: true,
    won: allMet,
    lost,
    progressPct: totalPct,
    labelAr: compactLabelAr,
    labelEn: compactLabelEn,
    detailAr: summaryPartsAr.join(' • '),
    detailEn: summaryPartsEn.join(' • '),
    reasonAr: allMet
      ? `انتصار مُحقّق (${cfgMeta.nameAr})! أنجزت جميع أهدافك المختارة في اليوم ${state.day}: ${summaryPartsAr.join(' • ')}.`
      : rivalWinner
      ? `خسرت سباق الثروة! سبقك «${rivalWinner.nameAr}» وبلغ هدف ${formatCompactGoalMoney(cfg.netWorthTarget)} أولاً في اليوم ${state.day}.`
      : '',
    reasonEn: allMet
      ? `VICTORY ACHIEVED (${cfgMeta.nameEn})! You completed all chosen goals on Day ${state.day}: ${summaryPartsEn.join(' • ')}.`
      : rivalWinner
      ? `NET WORTH RACE LOST! ${rivalWinner.nameEn} reached ${formatCompactGoalMoney(cfg.netWorthTarget)} first on Day ${state.day}.`
      : '',
    criteria,
    leadingRival,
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
    customVictory: undefined,
    durationMode: 'endless',
    maxDays: null,
  };
}
