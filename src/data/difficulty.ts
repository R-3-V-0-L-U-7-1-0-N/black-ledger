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
  customsRiskMult: number;
  raidProbMult: number;
  raidPowerMult: number;
  stockMult: number;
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
    descAr: 'رأس مال أعلى، مخزون أوفر، وشرطة وجمارك أهدأ.',
    descEn: 'Higher starting cash, generous market supply, calmer police & customs.',
    startDirtyCash: 5000,
    startCleanCash: 1000,
    startDebt: 2500,
    debtInterestMult: 0.6,
    heatGainMult: 0.72,
    customsRiskMult: 0.72,
    raidProbMult: 0.7,
    raidPowerMult: 0.8,
    stockMult: 1.25,
    heatFloorMillion: 10,
    heatFloorTenMil: 18,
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
    customsRiskMult: 1.0,
    raidProbMult: 1.0,
    raidPowerMult: 1.0,
    stockMult: 1.0,
    heatFloorMillion: 18,
    heatFloorTenMil: 30,
    allowLoanShark: true,
    allowStreetHustle: true,
  },
  hard: {
    id: 'hard',
    nameAr: 'صعب (محترف)',
    nameEn: 'Hard',
    descAr: 'جمارك متشددة، مخزون أضيق، ومداهمات أقوى.',
    descEn: 'Strict customs, tighter supply, stronger raids.',
    startDirtyCash: 2200,
    startCleanCash: 250,
    startDebt: 7500,
    debtInterestMult: 1.35,
    heatGainMult: 1.3,
    customsRiskMult: 1.28,
    raidProbMult: 1.3,
    raidPowerMult: 1.25,
    stockMult: 0.85,
    heatFloorMillion: 25,
    heatFloorTenMil: 40,
    allowLoanShark: true,
    allowStreetHustle: false,
  },
  legendary: {
    id: 'legendary',
    nameAr: 'أسطوري (Legendary)',
    nameEn: 'Legendary',
    descAr: 'لا رحمة: مخزون شحيح، جمارك قاتلة، ومداهمات شرسة بدون قروض طوارئ.',
    descEn: 'No mercy: scarce supply, brutal customs, relentless raids, no bailouts.',
    startDirtyCash: 1500,
    startCleanCash: 0,
    startDebt: 10000,
    debtInterestMult: 1.6,
    heatGainMult: 1.6,
    customsRiskMult: 1.55,
    raidProbMult: 1.65,
    raidPowerMult: 1.55,
    stockMult: 0.7,
    heatFloorMillion: 32,
    heatFloorTenMil: 50,
    allowLoanShark: false,
    allowStreetHustle: false,
  },
};