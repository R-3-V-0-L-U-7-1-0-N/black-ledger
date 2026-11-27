import { DifficultyLevel } from '../engine/types';

export interface DifficultyConfig {
  id: DifficultyLevel;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  startDirtyCash: number;
  startCleanCash: number;
  startDebt: number;
  debtInterestMult: number;
  heatGainMult: number;
  upkeepThreshold: number;
  upkeepRate: number;
  heatFloorMillion: number;
  heatFloorTenMil: number;
  allowLoanShark: boolean;
  allowStreetHustle: boolean;
}

export const DIFFICULTY_CONFIGS: Record<DifficultyLevel, DifficultyConfig> = {
  easy: {
    id: 'easy',
    nameAr: 'سهل (مبتدئ)',
    nameEn: 'Easy',
    descAr: 'رأس مال أعلى، فايدة أقل، ونظام نجاة كامل.',
    descEn: 'Higher starting cash, lower interest, full survival safety net.',
    startDirtyCash: 5000,
    startCleanCash: 1000,
    startDebt: 2500,
    debtInterestMult: 0.6,
    heatGainMult: 0.7,
    upkeepThreshold: 1_000_000,
    upkeepRate: 0.01,
    heatFloorMillion: 10,
    heatFloorTenMil: 20,
    allowLoanShark: true,
    allowStreetHustle: true,
  },
  medium: {
    id: 'medium',
    nameAr: 'متوسط (متوازن)',
    nameEn: 'Medium',
    descAr: 'التجربة القياسية المتوازنة للعبة.',
    descEn: 'The standard balanced Black Ledger experience.',
    startDirtyCash: 3500,
    startCleanCash: 500,
    startDebt: 5000,
    debtInterestMult: 1.0,
    heatGainMult: 1.0,
    upkeepThreshold: 500_000,
    upkeepRate: 0.02,
    heatFloorMillion: 20,
    heatFloorTenMil: 35,
    allowLoanShark: true,
    allowStreetHustle: true,
  },
  hard: {
    id: 'hard',
    nameAr: 'صعب (محترف)',
    nameEn: 'Hard',
    descAr: 'شرطة أشرس، دين أعلى، ومصاريف حماية تقيلة للحيتان.',
    descEn: 'Aggressive police, heavier debt, steep whale upkeep.',
    startDirtyCash: 2000,
    startCleanCash: 250,
    startDebt: 7500,
    debtInterestMult: 1.35,
    heatGainMult: 1.35,
    upkeepThreshold: 400_000,
    upkeepRate: 0.035,
    heatFloorMillion: 30,
    heatFloorTenMil: 45,
    allowLoanShark: true,
    allowStreetHustle: false,
  },
  legendary: {
    id: 'legendary',
    nameAr: 'أسطوري (Legendary)',
    nameEn: 'Legendary',
    descAr: 'لا رحمة: مفيش قروض طوارئ، والشرطة وراك دايمًا.',
    descEn: 'No mercy: no emergency bailouts, relentless Heat.',
    startDirtyCash: 1500,
    startCleanCash: 0,
    startDebt: 10000,
    debtInterestMult: 1.65,
    heatGainMult: 1.7,
    upkeepThreshold: 300_000,
    upkeepRate: 0.05,
    heatFloorMillion: 35,
    heatFloorTenMil: 55,
    allowLoanShark: false,
    allowStreetHustle: false,
  },
};