import { CustomVictoryConfig, DurationMode, GameMode, VictoryGoalId } from '../engine/types';

export interface GameModeConfig {
  id: GameMode;
  nameAr: string;
  nameEn: string;
  taglineAr: string;
  taglineEn: string;
  victoryRule: 'duration_score' | 'last_don_standing';
  allowKineticWarfare: boolean;
  allowSyndicateElimination: boolean;
  assetBackedSupply: boolean;
  councilWarDecrees: boolean;
  allowVacuumEmergence: boolean;
  /** True once all mode mechanics are live; Domination unlocks progressively across Phases 2-5 */
  playableNow: boolean;
}

export const MODE_CONFIGS: Record<GameMode, GameModeConfig> = {
  tycoon: {
    id: 'tycoon',
    nameAr: 'إمبراطورية الاقتصاد (Syndicate Tycoon)',
    nameEn: 'Syndicate Tycoon',
    taglineAr:
      'ابنِ إمبراطورية تجارية وصناعية، سيطر على السوق والغسيل، وتفوّق بالثروة والنفوذ السياسي دون حروب تدمير مصانع.',
    taglineEn:
      'Build a global trade & industrial empire, dominate markets and laundering, and win on Net Worth & Council influence without kinetic facility warfare.',
    victoryRule: 'duration_score',
    allowKineticWarfare: false,
    allowSyndicateElimination: false,
    assetBackedSupply: true,
    councilWarDecrees: false,
    allowVacuumEmergence: true,
    playableNow: true,
  },
  domination: {
    id: 'domination',
    nameAr: 'حروب الكارتيلات — الناجي الأخير (Cartel War)',
    nameEn: 'Cartel War — Last Don Standing',
    taglineAr:
      'صراع وجودي دموي: انهب ودمّر مصانع العائلات المنافسة، خُض حروب ثأر عقلانية، وكن الدون الأخير الصامد على الخريطة.',
    taglineEn:
      'Total underworld warfare: raid and burn rival facilities, wage calculated blood feuds, and eliminate every rival syndicate to stand as Supreme Don.',
    victoryRule: 'last_don_standing',
    allowKineticWarfare: true,
    allowSyndicateElimination: true,
    assetBackedSupply: true,
    councilWarDecrees: true,
    allowVacuumEmergence: false,
    playableNow: true,
  },
};

export function getModeConfig(mode?: GameMode): GameModeConfig {
  return MODE_CONFIGS[mode === 'domination' ? 'domination' : 'tycoon'];
}

export interface VictoryGoalConfig {
  id: VictoryGoalId;
  nameAr: string;
  nameEn: string;
  shortAr: string;
  shortEn: string;
  descAr: string;
  descEn: string;
}

export const VICTORY_GOAL_CONFIGS: Record<VictoryGoalId, VictoryGoalConfig> = {
  open: {
    id: 'open',
    nameAr: 'لعب مفتوح (Open Game)',
    nameEn: 'Open Game (Free Play)',
    shortAr: 'مفتوح',
    shortEn: 'Open',
    descAr: 'بدون شروط إجبارية — العب بحرية كاملة حتى نهاية المدة أو للأبد في Endless.',
    descEn: 'No mandatory objective — play freely until duration ends or forever in Endless.',
  },
  net_worth: {
    id: 'net_worth',
    nameAr: 'سباق الثروة (Net Worth Race)',
    nameEn: 'Net Worth Race',
    shortAr: 'ثروة',
    shortEn: 'Net Worth',
    descAr: 'أول من يصل للثروة المستهدفة (أنت أو أحد الدونات) يفوز بالجولة فورًا!',
    descEn: 'First syndicate to hit the target Net Worth (you or a rival Don) wins immediately!',
  },
  rank_apex: {
    id: 'rank_apex',
    nameAr: 'قمة الرتب (Apex Rank)',
    nameEn: 'Apex Rank',
    shortAr: 'الرتبة',
    shortEn: 'Apex Rank',
    descAr: 'بلوغ الرتبة المستهدفة (حتى Rank 10) مع تصفير جميع الديون ($0 Debt).',
    descEn: 'Reach the target Syndicate Rank (up to Rank 10) completely debt-free ($0 Debt).',
  },
  monopoly_king: {
    id: 'monopoly_king',
    nameAr: 'إمبراطور الاحتكار (Monopoly King)',
    nameEn: 'Monopoly King',
    shortAr: 'احتكار',
    shortEn: 'Monopoly',
    descAr: 'السيطرة على عدد مستهدف من الاحتكارات المحلية (75%+) وقفل البدائل.',
    descEn: 'Hold the target number of Local Monopolies (75%+) and Category Locks.',
  },
  godfather_hegemon: {
    id: 'godfather_hegemon',
    nameAr: 'هيمنة العرّاب (Godfather Hegemony)',
    nameEn: 'Godfather Hegemony',
    shortAr: 'العرّاب',
    shortEn: 'Godfather',
    descAr: 'الجلوس على كرسي العرّاب + خزينة أوفشور مستهدفة + تصفير الديون.',
    descEn: 'Hold the Godfather Chair + target Offshore vault reserve + $0 Debt.',
  },
  custom: {
    id: 'custom',
    nameAr: 'أهداف مخصّصة (Custom Goals)',
    nameEn: 'Custom Goals (Mix & Match)',
    shortAr: 'مخصّص',
    shortEn: 'Custom',
    descAr: 'حدّد أرقامك وشروطك بنفسك بحرية كاملة: ثروة، رتبة، احتكارات، أوفشور، كرسي العرّاب، وسباق الخصوم!',
    descEn: 'Customize every target freely: Net Worth, Rank, Monopolies, Offshore, Godfather Chair, and Rival Race!',
  },
};

export interface VictoryGoalTargets {
  netWorth: number;
  rank: number;
  monopolies: number;
  categoryLocks: number;
  offshore: number;
}

export const DURATION_VICTORY_TARGETS: Record<DurationMode, VictoryGoalTargets> = {
  '30d': { netWorth: 250_000, rank: 5, monopolies: 1, categoryLocks: 0, offshore: 50_000 },
  '90d': { netWorth: 1_500_000, rank: 7, monopolies: 2, categoryLocks: 0, offshore: 250_000 },
  '180d': { netWorth: 5_000_000, rank: 9, monopolies: 3, categoryLocks: 1, offshore: 1_000_000 },
  '1y': { netWorth: 10_000_000, rank: 10, monopolies: 4, categoryLocks: 1, offshore: 2_500_000 },
  '5y': { netWorth: 50_000_000, rank: 10, monopolies: 5, categoryLocks: 2, offshore: 10_000_000 },
  '10y': { netWorth: 100_000_000, rank: 10, monopolies: 6, categoryLocks: 2, offshore: 20_000_000 },
  endless: { netWorth: 10_000_000, rank: 10, monopolies: 4, categoryLocks: 1, offshore: 2_500_000 },
};

export function getVictoryTargetsForDuration(duration: DurationMode): VictoryGoalTargets {
  return DURATION_VICTORY_TARGETS[duration] || DURATION_VICTORY_TARGETS['90d'];
}

export function normalizeVictoryGoal(raw?: unknown): VictoryGoalId {
  if (
    raw === 'net_worth' ||
    raw === 'rank_apex' ||
    raw === 'monopoly_king' ||
    raw === 'godfather_hegemon' ||
    raw === 'custom'
  ) {
    return raw;
  }
  return 'open';
}

/** Builds editable starting targets for any preset goal so the player can customize EVERY number freely! */
export function buildVictoryPresetConfig(
  goalId: VictoryGoalId,
  duration: DurationMode
): CustomVictoryConfig {
  const t = getVictoryTargetsForDuration(duration);
  if (goalId === 'net_worth') {
    return {
      netWorthTarget: t.netWorth,
      rivalsRace: true,
      rankTarget: 0,
      monopoliesTarget: 0,
      categoryLocksTarget: 0,
      offshoreTarget: 0,
      requireGodfather: false,
      requireDebtFree: false,
    };
  }
  if (goalId === 'rank_apex') {
    return {
      netWorthTarget: 0,
      rivalsRace: false,
      rankTarget: t.rank,
      monopoliesTarget: 0,
      categoryLocksTarget: 0,
      offshoreTarget: 0,
      requireGodfather: false,
      requireDebtFree: true,
    };
  }
  if (goalId === 'monopoly_king') {
    return {
      netWorthTarget: 0,
      rivalsRace: false,
      rankTarget: 0,
      monopoliesTarget: t.monopolies,
      categoryLocksTarget: t.categoryLocks,
      offshoreTarget: 0,
      requireGodfather: false,
      requireDebtFree: false,
    };
  }
  if (goalId === 'godfather_hegemon') {
    return {
      netWorthTarget: 0,
      rivalsRace: false,
      rankTarget: 0,
      monopoliesTarget: 0,
      categoryLocksTarget: 0,
      offshoreTarget: t.offshore,
      requireGodfather: true,
      requireDebtFree: true,
    };
  }
  if (goalId === 'custom') {
    return {
      netWorthTarget: t.netWorth,
      rivalsRace: true,
      rankTarget: 0,
      monopoliesTarget: 0,
      categoryLocksTarget: 0,
      offshoreTarget: 0,
      requireGodfather: false,
      requireDebtFree: false,
    };
  }
  return {
    netWorthTarget: 0,
    rivalsRace: false,
    rankTarget: 0,
    monopoliesTarget: 0,
    categoryLocksTarget: 0,
    offshoreTarget: 0,
    requireGodfather: false,
    requireDebtFree: false,
  };
}

export function normalizeCustomVictory(
  raw: unknown,
  goalId: VictoryGoalId,
  duration: DurationMode
): CustomVictoryConfig | undefined {
  if (!raw || typeof raw !== 'object') {
    return goalId === 'open' ? undefined : buildVictoryPresetConfig(goalId, duration);
  }
  const o = raw as Partial<CustomVictoryConfig>;
  const num = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v)
      ? Math.max(min, Math.min(max, Math.round(v)))
      : 0;
  return {
    netWorthTarget: num(o.netWorthTarget, 0, 1_000_000_000),
    rivalsRace: Boolean(o.rivalsRace),
    rankTarget: o.rankTarget ? Math.max(3, Math.min(10, num(o.rankTarget, 0, 10))) : 0,
    monopoliesTarget: num(o.monopoliesTarget, 0, 12),
    categoryLocksTarget: num(o.categoryLocksTarget, 0, 5),
    offshoreTarget: num(o.offshoreTarget, 0, 500_000_000),
    requireGodfather: Boolean(o.requireGodfather),
    requireDebtFree: Boolean(o.requireDebtFree),
  };
}
