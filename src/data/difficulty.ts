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
  /** Difficulty 2.0: Couples street demand proportionally to stockMult so Legendary never inflates prices via fake deficits */
  demandMult: number;
  /** Difficulty 2.0: Minimum Heat % where proactive nightly raids begin (Easy 62% -> Medium 55% -> Hard 48% -> Legendary 40%) */
  raidHeatThreshold: number;
  /** Difficulty 2.0: Daily passive Heat cooling speed multiplier (Easy 1.25x -> Legendary 0.72x) */
  heatCoolMult: number;
  /** Difficulty 2.0: Financial Audit Suspicion gain multiplier (Easy 0.75x -> Legendary 1.45x) */
  suspicionMult: number;
  /** Difficulty 2.0: Minimum Audit Suspicion % triggering surprise Tax Audits (Easy 72% -> Legendary 50%) */
  auditThreshold: number;
  /** Difficulty 2.0: Safe daily laundering cap multiplier (Easy 1.20x -> Legendary 0.80x) */
  launderCapMult: number;
  /** Difficulty 2.0: Customs & Raid Bribe cost multiplier (Easy 0.80x -> Legendary 1.45x) */
  bribeCostMult: number;
  /** Difficulty 2.0: Institutional Wanted Points (WP) gain multiplier (Easy 0.75x -> Legendary 1.50x) */
  wantedGainMult: number;
  /** Difficulty 2.0: Rival Cartel Warfare aggression, facility defense, counter-dumping & Bulk risk multiplier */
  warAggressionMult: number;
  /** Difficulty 2.0: Core daily fixed operating upkeep multiplier (Front, Cargo Fleet, Crew Wages) */
  upkeepMult: number;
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
    descAr: 'رأس مال أعلى، سوق أوسع، تبريد أسرع، شرطة وجمارك أهدأ، ومصاريف أخف.',
    descEn: 'Higher starting cash, wider supply & demand, faster cooling, calmer police & lighter upkeep.',
    startDirtyCash: 5000,
    startCleanCash: 1000,
    startDebt: 2500,
    debtInterestMult: 0.6,
    heatGainMult: 0.72,
    customsRiskMult: 0.72,
    raidProbMult: 0.7,
    raidPowerMult: 0.8,
    stockMult: 1.25,
    demandMult: 1.2,
    raidHeatThreshold: 62,
    heatCoolMult: 1.25,
    suspicionMult: 0.75,
    auditThreshold: 72,
    launderCapMult: 1.2,
    bribeCostMult: 0.8,
    wantedGainMult: 0.75,
    warAggressionMult: 0.75,
    upkeepMult: 0.85,
    heatFloorMillion: 0,
    heatFloorTenMil: 0,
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
    demandMult: 1.0,
    raidHeatThreshold: 55,
    heatCoolMult: 1.0,
    suspicionMult: 1.0,
    auditThreshold: 65,
    launderCapMult: 1.0,
    bribeCostMult: 1.0,
    wantedGainMult: 1.0,
    warAggressionMult: 1.0,
    upkeepMult: 1.0,
    heatFloorMillion: 0,
    heatFloorTenMil: 0,
    allowLoanShark: true,
    allowStreetHustle: true,
  },
  hard: {
    id: 'hard',
    nameAr: 'صعب (محترف)',
    nameEn: 'Hard',
    descAr: 'مداهمات استباقية (48% Heat)، جمارك ورشاوى أغلى، تدقيق ضريبي أسرع (58%)، ومنافسون أشرس.',
    descEn: 'Proactive raids (48% Heat), pricier bribes, faster tax audits (58%), tighter supply & sharper rivals.',
    startDirtyCash: 2200,
    startCleanCash: 250,
    startDebt: 7500,
    debtInterestMult: 1.35,
    heatGainMult: 1.3,
    customsRiskMult: 1.28,
    raidProbMult: 1.3,
    raidPowerMult: 1.25,
    stockMult: 0.85,
    demandMult: 0.85,
    raidHeatThreshold: 48,
    heatCoolMult: 0.85,
    suspicionMult: 1.25,
    auditThreshold: 58,
    launderCapMult: 0.9,
    bribeCostMult: 1.2,
    wantedGainMult: 1.25,
    warAggressionMult: 1.3,
    upkeepMult: 1.1,
    heatFloorMillion: 0,
    heatFloorTenMil: 0,
    allowLoanShark: true,
    allowStreetHustle: false,
  },
  legendary: {
    id: 'legendary',
    nameAr: 'أسطوري (Legendary)',
    nameEn: 'Legendary',
    descAr: 'لا رحمة (Ironman): مداهمات من 40% Heat، تدقيق من 50% شك، تبريد بطيء (0.72×)، رشاوى 1.45×، مصاريف 1.22×، وكارتيلات شرسة بلا قروض طوارئ.',
    descEn: 'No mercy (Ironman): raids from 40% Heat, audits from 50% Suspicion, 0.72× cooling, 1.45× bribes, 1.22× upkeep & ruthless cartels with zero bailouts.',
    startDirtyCash: 2200,
    startCleanCash: 0,
    startDebt: 6000,
    debtInterestMult: 1.6,
    heatGainMult: 1.5,
    customsRiskMult: 1.55,
    raidProbMult: 1.6,
    raidPowerMult: 1.55,
    stockMult: 0.72,
    demandMult: 0.72,
    raidHeatThreshold: 40,
    heatCoolMult: 0.72,
    suspicionMult: 1.45,
    auditThreshold: 50,
    launderCapMult: 0.8,
    bribeCostMult: 1.45,
    wantedGainMult: 1.5,
    warAggressionMult: 1.55,
    upkeepMult: 1.22,
    heatFloorMillion: 0,
    heatFloorTenMil: 0,
    allowLoanShark: false,
    allowStreetHustle: false,
  },
};
