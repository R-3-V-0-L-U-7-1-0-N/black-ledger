import {
  AssetTypeId,
  InputContractType,
  ProductionAsset,
  ProductionMethod,
} from '../engine/types';

export interface AssetBlueprint {
  id: AssetTypeId;
  nameEn: string;
  nameAr: string;
  descEn: string;
  descAr: string;
  defaultCommodityId: string;
  allowedCommodities: string[];
  idealCities: string[];
  agricultural: boolean; // If true, requires ideal source city
  unlockNetWorth: number;
  unlockFrontLevel: number;
  baseCapEx: number;
  baseDailyOpEx: number;
  baseInputPerBatch: number;
  cycleDays: number;
  baseBatchOutput: number;
  baseStorage: number;
  baseHeatPerDay: number;
  baseSuspPerDay: number;
}

export const ASSET_BLUEPRINTS: AssetBlueprint[] = [
  {
    id: 'cannabis_estate',
    nameEn: 'Cannabis Estate',
    nameAr: 'مزرعة القنب والحشيش',
    descEn: 'Low-heat agricultural estate yielding bulk batches in source regions.',
    descAr: 'مزرعة زراعية منخفضة الحرارة تنتج دفعات وفيرة في مناطق المنبع.',
    defaultCommodityId: 'hashish',
    allowedCommodities: ['hashish', 'weed', 'shrooms', 'spice'],
    idealCities: ['chefchaouen', 'bronx', 'rotterdam'],
    agricultural: true,
    unlockNetWorth: 30000,
    unlockFrontLevel: 1,
    baseCapEx: 32000,
    baseDailyOpEx: 260,
    baseInputPerBatch: 320,
    cycleDays: 5,
    baseBatchOutput: 115,
    baseStorage: 250,
    baseHeatPerDay: 1.2,
    baseSuspPerDay: 0.3,
  },
  {
    id: 'pharma_diversion',
    nameEn: 'Pharma Diversion Network',
    nameAr: 'شبكة التحويل الدوائي',
    descEn: 'Clinic & wholesaler diversion inside major cities. Ultra-low street Heat, high Audit Suspicion.',
    descAr: 'تحويل دوائي عبر مخازن طبية داخل المدن الكبرى. حرارة شوارع ضعيفة جدًا مقابل تدقيق مالي مرتفع.',
    defaultCommodityId: 'oxycodone',
    allowedCommodities: ['oxycodone', 'xanax', 'codeine', 'ketamine'],
    idealCities: ['mumbai', 'manhattan', 'miami', 'london', 'schiphol'],
    agricultural: false,
    unlockNetWorth: 70000,
    unlockFrontLevel: 2,
    baseCapEx: 70000,
    baseDailyOpEx: 720,
    baseInputPerBatch: 2400,
    cycleDays: 3,
    baseBatchOutput: 21,
    baseStorage: 80,
    baseHeatPerDay: 0.9,
    baseSuspPerDay: 2.8,
  },
  {
    id: 'synthetic_lab',
    nameEn: 'Synthetic Chemistry Lab',
    nameAr: 'معمل التخليق الكيميائي',
    descEn: 'Fast 2-day turnaround for stimulants & hallucinogens. High waste Heat without Front cover.',
    descAr: 'دورة إنتاج سريعة (يومان) للمنشطات والمهلوسات. حرارة أمنية مرتفعة بدون غطاء شركة استيراد.',
    defaultCommodityId: 'meth',
    allowedCommodities: [
      'meth',
      'ecstasy',
      'speed',
      'captagon',
      'lsd',
      'dmt',
      'pcp',
    ],
    idealCities: ['tijuana', 'prague', 'rotterdam', 'mumbai', 'local_docks', 'hongkong'],
    agricultural: false,
    unlockNetWorth: 110000,
    unlockFrontLevel: 2,
    baseCapEx: 175000,
    baseDailyOpEx: 1400,
    baseInputPerBatch: 2600,
    cycleDays: 2,
    baseBatchOutput: 20,
    baseStorage: 120,
    baseHeatPerDay: 3.6,
    baseSuspPerDay: 1.2,
  },
  {
    id: 'poppy_complex',
    nameEn: 'Poppy & Opium Complex',
    nameAr: 'مجمع الخشخاش والأفيون',
    descEn: 'Long 7-day harvest cycles with huge stockpile capacity for riding out market shortages.',
    descAr: 'دورات حصاد طويلة (7 أيام) وسعة تخزين ضخمة للاستفادة من أزمات الشح والأسعار المرتفعة.',
    defaultCommodityId: 'heroin',
    allowedCommodities: ['heroin', 'morphine'],
    idealCities: ['kabul', 'tijuana'],
    agricultural: true,
    unlockNetWorth: 160000,
    unlockFrontLevel: 3,
    baseCapEx: 200000,
    baseDailyOpEx: 1600,
    baseInputPerBatch: 4600,
    cycleDays: 7,
    baseBatchOutput: 52,
    baseStorage: 220,
    baseHeatPerDay: 2.9,
    baseSuspPerDay: 0.8,
  },
  {
    id: 'cocaine_refinery',
    nameEn: 'Cocaine Refinery',
    nameAr: 'مصنع تكرير الكوكايين',
    descEn: 'Semi-industrial refining hub delivering high-margin Cocaine & Crack batches.',
    descAr: 'مجمع تكرير شبه صناعي لإنتاج الكوكايين والكراك بهوامش ربح ضخمة وتكلفة تشغيل ثقيلة.',
    defaultCommodityId: 'cocaine',
    allowedCommodities: ['cocaine', 'crack'],
    idealCities: ['medellin', 'antwerp'],
    agricultural: false,
    unlockNetWorth: 220000,
    unlockFrontLevel: 3,
    baseCapEx: 330000,
    baseDailyOpEx: 2400,
    baseInputPerBatch: 6000,
    cycleDays: 4,
    baseBatchOutput: 36,
    baseStorage: 180,
    baseHeatPerDay: 3.8,
    baseSuspPerDay: 1.4,
  },
  {
    id: 'fentanyl_microlab',
    nameEn: 'Fentanyl Micro-Lab',
    nameAr: 'معمل الفينتانيل المتقدم',
    descEn: 'End-game ultra-potent synthesis. Massive profit-to-weight ratio with brutal FBI scrutiny.',
    descAr: 'ذروة الإنتاج للمراحل المتأخرة. أعلى عائد مقابل الوزن في اللعبة مع بصمة أمنية شرسة جدًا.',
    defaultCommodityId: 'fentanyl',
    allowedCommodities: ['fentanyl'],
    idealCities: ['tijuana', 'hongkong', 'local_docks'],
    agricultural: false,
    unlockNetWorth: 550000,
    unlockFrontLevel: 4,
    baseCapEx: 480000,
    baseDailyOpEx: 3600,
    baseInputPerBatch: 6200,
    cycleDays: 3,
    baseBatchOutput: 16,
    baseStorage: 65,
    baseHeatPerDay: 6.5,
    baseSuspPerDay: 2.5,
  },
];

export const ASSET_BLUEPRINT_MAP: Record<AssetTypeId, AssetBlueprint> = Object.fromEntries(
  ASSET_BLUEPRINTS.map((b) => [b.id, b])
) as Record<AssetTypeId, AssetBlueprint>;

export interface AssetTierConfig {
  tier: number;
  nameEn: string;
  nameAr: string;
  upgradeCapExMult: number; // Incremental cost relative to baseCapEx (0 for T1)
  opExMult: number;
  outputMult: number;
  storageMult: number;
  heatMult: number;
  purity: number;
}

export const ASSET_TIERS: AssetTierConfig[] = [
  {
    tier: 1,
    nameEn: 'Hidden Operation',
    nameAr: 'منشأة مخفية',
    upgradeCapExMult: 0,
    opExMult: 1.0,
    outputMult: 1.0,
    storageMult: 1.0,
    heatMult: 1.0,
    purity: 1.0,
  },
  {
    tier: 2,
    nameEn: 'Fortified Compound',
    nameAr: 'مجمع محصّن',
    upgradeCapExMult: 1.3,
    opExMult: 1.85,
    outputMult: 1.8,
    storageMult: 1.6,
    heatMult: 1.4,
    purity: 1.12,
  },
  {
    tier: 3,
    nameEn: 'Industrial Complex',
    nameAr: 'مجمع صناعي',
    upgradeCapExMult: 2.9,
    opExMult: 3.5,
    outputMult: 3.0,
    storageMult: 2.5,
    heatMult: 2.0,
    purity: 1.25,
  },
  {
    tier: 4,
    nameEn: 'Syndicate Mega-Hub',
    nameAr: 'مركز نقابة عملاق',
    upgradeCapExMult: 6.3,
    opExMult: 7.0,
    outputMult: 4.6,
    storageMult: 4.0,
    heatMult: 2.8,
    purity: 1.38,
  },
];

export interface ProductionMethodConfig {
  id: ProductionMethod;
  nameEn: string;
  nameAr: string;
  descEn: string;
  descAr: string;
  costMult: number;
  outputMult: number;
  heatMult: number;
  suspMult: number;
  minFrontLevel: number;
}

export const PRODUCTION_METHODS: Record<ProductionMethod, ProductionMethodConfig> = {
  dirty_dumping: {
    id: 'dirty_dumping',
    nameEn: 'Dirty Dumping',
    nameAr: 'تصريف عشوائي رخيص',
    descEn: '-15% cost & +5% output, but 2.2x Asset Heat.',
    descAr: 'تكلفة أقل 15% وإنتاج +5%، لكن حرارة الموقع تتضاعف 2.2x.',
    costMult: 0.85,
    outputMult: 1.05,
    heatMult: 2.2,
    suspMult: 0.8,
    minFrontLevel: 0,
  },
  standard: {
    id: 'standard',
    nameEn: 'Standard Clandestine',
    nameAr: 'تشغيل سري قياسي',
    descEn: 'Balanced operating cost, output, and security footprint.',
    descAr: 'توازن قياسي بين تكلفة التشغيل والإنتاج والبصمة الأمنية.',
    costMult: 1.0,
    outputMult: 1.0,
    heatMult: 1.0,
    suspMult: 1.0,
    minFrontLevel: 0,
  },
  shell_cover: {
    id: 'shell_cover',
    nameEn: 'Shell Corp Cover',
    nameAr: 'تغطية شركة واجهة',
    descEn: 'Requires Front Lv.4+. Cuts Asset Heat by 55% for +12% cost & higher Audit Suspicion.',
    descAr: 'يتطلب واجهة Lv.4+. يخفض حرارة الموقع 55% مقابل +12% تكلفة وشك مالي أعلى.',
    costMult: 1.12,
    outputMult: 1.0,
    heatMult: 0.45,
    suspMult: 1.8,
    minFrontLevel: 3,
  },
  overdrive: {
    id: 'overdrive',
    nameEn: 'Overdrive Rush',
    nameAr: 'الضغط الأقصى',
    descEn: '+45% output for short-term market spikes, at +55% cost & 2.6x Asset Heat.',
    descAr: 'إنتاج +45% لاقتناص أزمات السوق مؤقتًا، مقابل +55% تكلفة و2.6x حرارة موقع.',
    costMult: 1.55,
    outputMult: 1.45,
    heatMult: 2.6,
    suspMult: 1.4,
    minFrontLevel: 0,
  },
};

export interface InputContractConfig {
  id: InputContractType;
  nameEn: string;
  nameAr: string;
  descEn: string;
  descAr: string;
  costMult: number;
  heatMult: number;
  extraSuspPerDay: number;
  disruptionChance: number;
  minFrontLevel: number;
}

export const INPUT_CONTRACTS: Record<InputContractType, InputContractConfig> = {
  black_market: {
    id: 'black_market',
    nameEn: 'Black Market Suppliers',
    nameAr: 'مورّدو السوق السوداء',
    descEn: '-20% batch cost, +35% Heat, 10% batch delay risk.',
    descAr: 'تكلفة دفعة أقل 20%، حرارة +35%، وخطر تأخير 10%.',
    costMult: 0.8,
    heatMult: 1.35,
    extraSuspPerDay: 0,
    disruptionChance: 0.1,
    minFrontLevel: 0,
  },
  standard: {
    id: 'standard',
    nameEn: 'Standard Brokers',
    nameAr: 'تعاقد قياسي مستقر',
    descEn: 'Reliable supply at normal cost and Heat.',
    descAr: 'إمداد مستقر بتكلفة وحرارة طبيعية.',
    costMult: 1.0,
    heatMult: 1.0,
    extraSuspPerDay: 0,
    disruptionChance: 0,
    minFrontLevel: 0,
  },
  shell_import: {
    id: 'shell_import',
    nameEn: 'Import/Export Cover',
    nameAr: 'تغطية شركة الاستيراد',
    descEn: 'Requires Front Lv.4+. -25% Heat, +15% cost, +0.8 Suspicion/d.',
    descAr: 'يتطلب واجهة Lv.4+. حرارة -25%، تكلفة +15%، و+0.8 شك مالي يوميًا.',
    costMult: 1.15,
    heatMult: 0.75,
    extraSuspPerDay: 0.8,
    disruptionChance: 0,
    minFrontLevel: 3,
  },
};

/**
 * Maximum number of production assets scales with Legal Front tier:
 * Lv.0 = 0, Lv.1 = 1, Lv.2 = 2, Lv.3 = 3, Lv.4 = 4, Lv.5 = 6.
 */
export function getMaxAssets(frontLevel: number): number {
  if (frontLevel <= 0) return 0;
  if (frontLevel >= 5) return 6;
  return frontLevel;
}

/**
 * Flexible Duplicate Scaling (NO hard cap per blueprint):
 * Building duplicate facilities of the same type escalates CapEx and adds ongoing
 * specialist/logistics OpEx (+20%/extra copy) and DEA pattern Heat & Suspicion (+25%/extra copy).
 */
export const DUPLICATE_ASSET_CAPEX_MULTS = [1.0, 1.85, 3.2, 5.2, 8.0, 12.0] as const;
export const DUPLICATE_OPEX_DRAG_PER_COPY = 0.2;
export const DUPLICATE_HEAT_SUSP_DRAG_PER_COPY = 0.25;

export interface IndustrialSynergies {
  /** Highest active (non-mothballed, non-sealed) Pharma Diversion tier (0 if none) */
  pharmaTier: number;
  /** Safe daily launder cap bonus (+6%..+24%) */
  launderCapBonusPct: number;
  /** Chemical lab batch input discount (-4%..-16%) */
  chemInputDiscountPct: number;
  /** Highest active (non-mothballed, non-sealed) Cannabis Estate tier (0 if none) */
  cannabisTier: number;
  /** Daily gang loyalty stabilization (+1 at T1-T2, +2 at T3-T4) */
  dailyLoyaltyBonus: number;
  /** Facility crew mutiny probability multiplier (0.5x when active Cannabis Estate exists) */
  mutinyRiskMult: number;
}

/**
 * Pure, non-stacking Industrial Synergies calculated from highest active Tier per support blueprint.
 * Gives early-game assets (Pharma Diversion & Cannabis Estate) vital permanent endgame value.
 */
export function getIndustrialSynergies(
  assets: ProductionAsset[] = []
): IndustrialSynergies {
  let pharmaTier = 0;
  let cannabisTier = 0;

  for (const a of assets || []) {
    if (!a || a.mothballed || a.sealedDaysLeft > 0) continue;
    if (a.typeId === 'pharma_diversion' && a.tier > pharmaTier) {
      pharmaTier = a.tier;
    } else if (a.typeId === 'cannabis_estate' && a.tier > cannabisTier) {
      cannabisTier = a.tier;
    }
  }

  return {
    pharmaTier,
    launderCapBonusPct: Number((pharmaTier * 0.06).toFixed(2)),
    chemInputDiscountPct: Number((pharmaTier * 0.04).toFixed(2)),
    cannabisTier,
    dailyLoyaltyBonus: cannabisTier >= 3 ? 2 : cannabisTier >= 1 ? 1 : 0,
    mutinyRiskMult: cannabisTier >= 1 ? 0.5 : 1.0,
  };
}