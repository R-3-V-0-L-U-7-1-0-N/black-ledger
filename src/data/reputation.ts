import { DifficultyLevel } from '../engine/types';

export interface RankGateRequirements {
  minNetWorth: number;
  minFrontLevel: number;
  minAssets: number;
  minEnforcers: number;
  requireOffshore: boolean;
}

export interface ReputationRankConfig {
  level: number; // 1..10
  nameEn: string;
  nameAr: string;
  minRp: number;
  gates: RankGateRequirements;
  wholesaleSaleBonus: number; // Added to daily broker match probability (e.g. +0.02..+0.18)
  councilInfluenceBonus: number; // Added to Godfather Council election score
  lobbyDiscount: number; // Discount on Council lobbying (0..0.18)
  loyaltyBonusDiscount: number; // Discount on Gang loyalty bonus (0..0.18)
  federalScrutinyMult: number; // Realistic high-profile FBI raid settlement/bribe scaling (1.00..1.22)
  badgeColor: string;
  accentText: string;
}

export const MIN_RANK = 1;
export const MAX_RANK = 10;

export const REPUTATION_CONSTANTS = {
  dailyTradeRpCap: 85,
  snitchDurationDays: 15,
  flipRpPenaltyRatio: 0.35,
  flipFlatPenalty: 120,
  federalPrisonRpPenaltyRatio: 0.15,
  federalPrisonFlatPenalty: 60,
  loanSharkRpPenalty: 25,
  fallGuyRpPenalty: 20,
  siteDismantledRpPenalty: 80,
  derankHysteresisRatio: 0.85,
  snitchLobbyPenaltyMult: 1.5,
  snitchWholesalePenalty: -0.15,
  snitchInfluencePenalty: -15,
};

export const DIFFICULTY_RP_MULT: Record<DifficultyLevel, number> = {
  easy: 0.9,
  medium: 1.0,
  hard: 1.2,
  legendary: 1.45,
};

export const REPUTATION_RANKS: ReputationRankConfig[] = [
  {
    level: 1,
    nameEn: 'Nobody',
    nameAr: 'نكرة',
    minRp: 0,
    gates: {
      minNetWorth: 0,
      minFrontLevel: 0,
      minAssets: 0,
      minEnforcers: 0,
      requireOffshore: false,
    },
    wholesaleSaleBonus: 0,
    councilInfluenceBonus: 0,
    lobbyDiscount: 0,
    loyaltyBonusDiscount: 0,
    federalScrutinyMult: 1.0,
    badgeColor: 'bg-zinc-900/90 text-zinc-300 border-zinc-700',
    accentText: 'text-zinc-300',
  },
  {
    level: 2,
    nameEn: 'Street Hustler',
    nameAr: 'تاجر شوارع',
    minRp: 120,
    gates: {
      minNetWorth: 0,
      minFrontLevel: 0,
      minAssets: 0,
      minEnforcers: 0,
      requireOffshore: false,
    },
    wholesaleSaleBonus: 0.02,
    councilInfluenceBonus: 4,
    lobbyDiscount: 0.02,
    loyaltyBonusDiscount: 0.02,
    federalScrutinyMult: 1.0,
    badgeColor: 'bg-stone-900/90 text-stone-200 border-stone-500/70',
    accentText: 'text-stone-200',
  },
  {
    level: 3,
    nameEn: 'Corner Boss',
    nameAr: 'معلم حي',
    minRp: 320,
    gates: {
      minNetWorth: 12000,
      minFrontLevel: 0,
      minAssets: 0,
      minEnforcers: 0,
      requireOffshore: false,
    },
    wholesaleSaleBonus: 0.04,
    councilInfluenceBonus: 8,
    lobbyDiscount: 0.04,
    loyaltyBonusDiscount: 0.04,
    federalScrutinyMult: 1.0,
    badgeColor: 'bg-emerald-950/70 text-emerald-300 border-emerald-500/50',
    accentText: 'text-emerald-300',
  },
  {
    level: 4,
    nameEn: 'Smuggler',
    nameAr: 'مهرّب دولي',
    minRp: 650,
    gates: {
      minNetWorth: 35000,
      minFrontLevel: 0,
      minAssets: 0,
      minEnforcers: 0,
      requireOffshore: false,
    },
    wholesaleSaleBonus: 0.06,
    councilInfluenceBonus: 13,
    lobbyDiscount: 0.06,
    loyaltyBonusDiscount: 0.06,
    federalScrutinyMult: 1.0,
    badgeColor: 'bg-teal-950/70 text-teal-300 border-teal-500/50',
    accentText: 'text-teal-300',
  },
  {
    level: 5,
    nameEn: 'Syndicate Broker',
    nameAr: 'سمسار كارتيل',
    minRp: 1150,
    gates: {
      minNetWorth: 90000,
      minFrontLevel: 1,
      minAssets: 0,
      minEnforcers: 0,
      requireOffshore: false,
    },
    wholesaleSaleBonus: 0.08,
    councilInfluenceBonus: 18,
    lobbyDiscount: 0.08,
    loyaltyBonusDiscount: 0.08,
    federalScrutinyMult: 1.0,
    badgeColor: 'bg-sky-950/70 text-sky-300 border-sky-500/50',
    accentText: 'text-sky-300',
  },
  {
    level: 6,
    nameEn: 'Capo',
    nameAr: 'كابو نقابة',
    minRp: 1900,
    gates: {
      minNetWorth: 220000,
      minFrontLevel: 2,
      minAssets: 0,
      minEnforcers: 2,
      requireOffshore: false,
    },
    wholesaleSaleBonus: 0.1,
    councilInfluenceBonus: 24,
    lobbyDiscount: 0.1,
    loyaltyBonusDiscount: 0.1,
    federalScrutinyMult: 1.0,
    badgeColor: 'bg-indigo-950/70 text-indigo-300 border-indigo-500/55',
    accentText: 'text-indigo-300',
  },
  {
    level: 7,
    nameEn: 'Cartel Boss',
    nameAr: 'زعيم كارتيل',
    minRp: 3000,
    gates: {
      minNetWorth: 500000,
      minFrontLevel: 2,
      minAssets: 1,
      minEnforcers: 0,
      requireOffshore: false,
    },
    wholesaleSaleBonus: 0.12,
    councilInfluenceBonus: 30,
    lobbyDiscount: 0.12,
    loyaltyBonusDiscount: 0.12,
    federalScrutinyMult: 1.05,
    badgeColor: 'bg-purple-950/70 text-purple-300 border-purple-500/60',
    accentText: 'text-purple-300',
  },
  {
    level: 8,
    nameEn: 'Kingpin',
    nameAr: 'زعيم إمبراطورية',
    minRp: 4600,
    gates: {
      minNetWorth: 1200000,
      minFrontLevel: 3,
      minAssets: 2,
      minEnforcers: 0,
      requireOffshore: false,
    },
    wholesaleSaleBonus: 0.14,
    councilInfluenceBonus: 36,
    lobbyDiscount: 0.14,
    loyaltyBonusDiscount: 0.14,
    federalScrutinyMult: 1.1,
    badgeColor: 'bg-amber-950/70 text-amber-300 border-amber-500/65',
    accentText: 'text-amber-300',
  },
  {
    level: 9,
    nameEn: 'Don',
    nameAr: 'الدون',
    minRp: 7000,
    gates: {
      minNetWorth: 4000000,
      minFrontLevel: 4,
      minAssets: 3,
      minEnforcers: 0,
      requireOffshore: false,
    },
    wholesaleSaleBonus: 0.16,
    councilInfluenceBonus: 42,
    lobbyDiscount: 0.16,
    loyaltyBonusDiscount: 0.16,
    federalScrutinyMult: 1.16,
    badgeColor: 'bg-orange-950/70 text-orange-300 border-orange-500/70',
    accentText: 'text-orange-300',
  },
  {
    level: 10,
    nameEn: 'Shadow Sovereign',
    nameAr: 'سيد الظل',
    minRp: 10500,
    gates: {
      minNetWorth: 12000000,
      minFrontLevel: 5,
      minAssets: 4,
      minEnforcers: 0,
      requireOffshore: true,
    },
    wholesaleSaleBonus: 0.18,
    councilInfluenceBonus: 50,
    lobbyDiscount: 0.18,
    loyaltyBonusDiscount: 0.18,
    federalScrutinyMult: 1.22,
    badgeColor: 'bg-rose-950/85 text-rose-200 border-rose-500/80 shadow-[0_0_12px_rgba(244,63,94,0.28)]',
    accentText: 'text-rose-300',
  },
];

export function getRankConfig(level: number): ReputationRankConfig {
  const clamped = Math.max(MIN_RANK, Math.min(MAX_RANK, Math.floor(level || MIN_RANK)));
  return REPUTATION_RANKS[clamped - 1];
}
