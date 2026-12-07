import {
  CombatRankId,
  DurationMode,
  GangState,
  RunnerRankId,
  WeaponId,
  WeaponStock,
} from '../engine/types';

export interface FrontUpgrade {
  level: number;
  nameAr: string;
  nameEn: string;
  cost: number;
  dailyCap: number;
  feeRate: number;
  dailyUpkeep: number;
  passiveIncome: number;
  customsReduction: number;
  heatDecayBonus: number;
  /** 3-Pillar Perk: Legal cover slows institutional Wanted Point accumulation (-6% per level up to -30%) */
  wantedShieldPct: number;
  /** 3-Pillar Perk: Legitimate books accelerate daily Audit Suspicion decay (+0.5..+3.0/day) */
  suspicionDecayBonus: number;
  descAr: string;
  descEn: string;
}

export const FRONT_UPGRADES: FrontUpgrade[] = [
  {
    level: 0,
    nameAr: 'كافيه ليلي صغير',
    nameEn: 'Night Cafe',
    cost: 0,
    dailyCap: 10000,
    feeRate: 0.15,
    dailyUpkeep: 100,
    passiveIncome: 0,
    customsReduction: 0,
    heatDecayBonus: 0,
    wantedShieldPct: 0,
    suspicionDecayBonus: 0,
    descAr: 'بداية متواضعة لغسيل الكاش اليومي بعمولة 15%.',
    descEn: 'Humble starter front for daily laundering at a 15% cut.',
  },
  {
    level: 1,
    nameAr: 'مغسلة سيارات وملابس',
    nameEn: 'Car Wash & Laundromat',
    cost: 25000,
    dailyCap: 35000,
    feeRate: 0.12,
    dailyUpkeep: 350,
    passiveIncome: 250,
    customsReduction: 0,
    heatDecayBonus: 0,
    wantedShieldPct: 0.06,
    suspicionDecayBonus: 0.5,
    descAr: 'سعة غسيل $35K، عمولة 12%، ودرع -6% ضد تراكم المطلوبية (Wanted).',
    descEn: '$35K safe cap, 12% fee, and -6% Wanted accumulation shield.',
  },
  {
    level: 2,
    nameAr: 'ملهي ليلي ومطعم فاخر',
    nameEn: 'Nightclub & Lounge',
    cost: 90000,
    dailyCap: 100000,
    feeRate: 0.1,
    dailyUpkeep: 900,
    passiveIncome: 1100,
    customsReduction: 0.05,
    heatDecayBonus: 0,
    wantedShieldPct: 0.12,
    suspicionDecayBonus: 1.0,
    descAr: 'يغسل $100K يوميًا، يفتح التسويات القانونية، ويخفّض الشك والمطلوبية (-12%).',
    descEn: 'Launders $100K/d, unlocks legal settlements, and shields -12% Wanted & Suspicion.',
  },
  {
    level: 3,
    nameAr: 'شركة استيراد وتصدير',
    nameEn: 'Import/Export Corp',
    cost: 280000,
    dailyCap: 250000,
    feeRate: 0.09,
    dailyUpkeep: 2200,
    passiveIncome: 2800,
    customsReduction: 0.25,
    heatDecayBonus: 0,
    wantedShieldPct: 0.18,
    suspicionDecayBonus: 1.5,
    descAr: 'يخفض خطر الجمارك 25%، يغسل $250K يوميًا، ودرع -18% ضد المطلوبية.',
    descEn: '-25% international customs risk, $250K/d cap, and -18% Wanted shield.',
  },
  {
    level: 4,
    nameAr: 'شركة مقاولات وعقارات',
    nameEn: 'Real Estate & Contracting',
    cost: 850000,
    dailyCap: 500000,
    feeRate: 0.08,
    dailyUpkeep: 5500,
    passiveIncome: 7500,
    customsReduction: 0.25,
    heatDecayBonus: 0,
    wantedShieldPct: 0.24,
    suspicionDecayBonus: 2.2,
    descAr: 'غسيل ضخم عبر مشاريع وهمية، درع -24% للمطلوبية، وتنظيف أسرع للشك المالي.',
    descEn: 'Massive shell-project laundering, -24% Wanted shield, and rapid Suspicion cleanup.',
  },
  {
    level: 5,
    nameAr: 'كازينو وبنك ظل',
    nameEn: 'Casino & Shadow Bank',
    cost: 2500000,
    dailyCap: 850000,
    feeRate: 0.06,
    dailyUpkeep: 14000,
    passiveIncome: 18000,
    customsReduction: 0.35,
    heatDecayBonus: 0,
    wantedShieldPct: 0.3,
    suspicionDecayBonus: 3.0,
    descAr: 'قمة الغطاء المؤسسي: عمولة 6%، درع -30% للمطلوبية، وتفكيك سريع للشك المالي.',
    descEn: 'Peak institutional cover: 6% fee, -30% Wanted shield, and rapid Audit Suspicion decay.',
  },
];

export interface CargoUpgrade {
  level: number;
  nameAr: string;
  nameEn: string;
  cost: number;
  capacity: number;
  dailyUpkeep: number;
  customsReduction: number;
  allowsHeavyWeaponTransit: boolean;
  descAr: string;
  descEn: string;
}

export const CARGO_UPGRADES: CargoUpgrade[] = [
  {
    level: 0,
    nameAr: 'معطف وحقيبة ظهر',
    nameEn: 'Trench Coat & Backpack',
    cost: 0,
    capacity: 100,
    dailyUpkeep: 0,
    customsReduction: 0,
    allowsHeavyWeaponTransit: false,
    descAr: 'سعة مبدئية 100 وحدة بدون مصاريف تشغيل.',
    descEn: 'Starter 100 cargo capacity with zero upkeep.',
  },
  {
    level: 1,
    nameAr: 'فان معدّلة بمخابئ سرية',
    nameEn: 'Modified Stash Van',
    cost: 12000,
    capacity: 260,
    dailyUpkeep: 120,
    customsReduction: 0.05,
    allowsHeavyWeaponTransit: false,
    descAr: 'سعة 260 وحدة ومخابئ تقلل خطر التفتيش 5%.',
    descEn: '260 capacity with hidden compartments (-5% customs risk).',
  },
  {
    level: 2,
    nameAr: 'مخزن سري وشاحنة نقل',
    nameEn: 'Secret Warehouse & Truck',
    cost: 55000,
    capacity: 650,
    dailyUpkeep: 450,
    customsReduction: 0.1,
    allowsHeavyWeaponTransit: false,
    descAr: 'سعة 650 وحدة لصفقات الجملة الكبرى.',
    descEn: '650 capacity built for serious wholesale runs.',
  },
  {
    level: 3,
    nameAr: 'حاويات شحن بحري',
    nameEn: 'Maritime Shipping Containers',
    cost: 220000,
    capacity: 1600,
    dailyUpkeep: 1500,
    customsReduction: 0.18,
    allowsHeavyWeaponTransit: true,
    descAr: 'سعة 1,600 وحدة وتسمح بنقل الأسلحة الثقيلة دوليًا.',
    descEn: '1,600 capacity and unlocks international heavy weapon transit.',
  },
  {
    level: 4,
    nameAr: 'طائرة شحن خاصة وقوارب سريعة',
    nameEn: 'Private Cargo Jet & Speedboats',
    cost: 900000,
    capacity: 3800,
    dailyUpkeep: 5000,
    customsReduction: 0.28,
    allowsHeavyWeaponTransit: true,
    descAr: 'سعة 3,800 وحدة وتخفيض 28% في خطر الجمارك.',
    descEn: '3,800 capacity and 28% customs risk reduction.',
  },
  {
    level: 5,
    nameAr: 'أسطول لوجستي وغواصات تهريب',
    nameEn: 'Logistics Fleet & Narco-Subs',
    cost: 3000000,
    capacity: 8000,
    dailyUpkeep: 15000,
    customsReduction: 0.4,
    allowsHeavyWeaponTransit: true,
    descAr: 'أقصى سعة شحن في اللعبة (8,000) وتقليل الجمارك 40%.',
    descEn: 'Ultimate 8,000 capacity and 40% customs risk reduction.',
  },
];

export const DURATION_CONFIGS: Record<
  DurationMode,
  { days: number | null; labelAr: string; labelEn: string; debtInterest: number; pacingMult: number }
> = {
  '30d': { days: 30, labelAr: '30 يوم', labelEn: '30 Days', debtInterest: 0.032, pacingMult: 1.6 },
  '90d': { days: 90, labelAr: '3 شهور', labelEn: '3 Months', debtInterest: 0.024, pacingMult: 1.2 },
  '180d': { days: 180, labelAr: '6 شهور', labelEn: '6 Months', debtInterest: 0.018, pacingMult: 1.0 },
  '1y': { days: 365, labelAr: 'سنة', labelEn: '1 Year', debtInterest: 0.012, pacingMult: 1.0 },
  '5y': { days: 1825, labelAr: '5 سنين', labelEn: '5 Years', debtInterest: 0.008, pacingMult: 0.85 },
  '10y': { days: 3650, labelAr: '10 سنين', labelEn: '10 Years', debtInterest: 0.006, pacingMult: 0.85 },
  endless: { days: null, labelAr: 'لا نهائي', labelEn: 'Endless', debtInterest: 0.01, pacingMult: 0.85 },
};

export const CD_OPTIONS = [
  { termDays: 30, rate: 0.015, labelAr: 'وديعة 30 يوم (1.5%)', labelEn: '30-Day CD (1.5%)' },
  { termDays: 90, rate: 0.06, labelAr: 'وديعة 90 يوم (6%)', labelEn: '90-Day CD (6%)' },
  { termDays: 180, rate: 0.1, labelAr: 'وديعة 180 يوم (10%)', labelEn: '180-Day CD (10%)' },
  { termDays: 365, rate: 0.28, labelAr: 'وديعة سنة (28%)', labelEn: '1-Year CD (28%)' },
];

export const BANK_CONSTANTS = {
  cdEarlyPenalty: 0.1,
  bondEarlyPenalty: 0.12,
  govBondMonthlyCoupon: 0.012,
  corpBondMonthlyCoupon: 0.028,
  corpBondDefaultChance: 0.015,
  offshoreUnlockCost: 50000,
  offshoreDepositFee: 0.08, // Base 8% (Front Lv.1-2); drops to 6% (Lv.3-4) & 4% (Lv.5-6)
  offshoreWithdrawFee: 0.02, // 2% repatriation fee back into Checking
  offshoreMonthlyRate: 0.002,
  ctrDepositThreshold: 25000, // Large cash deposit >= $25K triggers +4% CTR Audit Suspicion
  ctrSuspicionBump: 4,
  highHeatWithdrawThreshold: 10000,
  highHeatWithdrawSuspicion: 4,
};

export interface StashHouseTier {
  level: number;
  capacity: number;
  localCost: number;
  intlCost: number;
  upkeep: number;
}

/** Single Source of Truth for Stash House upgrade tiers (shared by economy.ts, market.ts & CodexModal). */
export const STASH_HOUSE_TIERS: readonly StashHouseTier[] = [
  { level: 1, capacity: 350, localCost: 8000, intlCost: 16000, upkeep: 160 },
  { level: 2, capacity: 750, localCost: 24000, intlCost: 42000, upkeep: 380 },
  { level: 3, capacity: 1400, localCost: 65000, intlCost: 95000, upkeep: 820 },
];

/** @deprecated Legacy price map — prefer COMBAT_RANKS, RUNNER_RANKS, and WEAPON_CATALOG for rank/weapon costs. */
export const GANG_PRICES = {
  runnerHire: 2500,
  runnerDailyWage: 110,
  runnerCargoBonus: 40,
  enforcerHire: 3500,
  enforcerDailyWage: 160,
  enforcerFirepower: 14,
  driverHire: 20000,
  driverDailyWage: 250,
  lawyerHire: 38000,
  lawyerDailyWage: 450,
  bonusCostPerMember: 1500,

  lightWeaponCost: 1600,
  lightWeaponPower: 8,
  mediumWeaponCost: 8500,
  mediumWeaponPower: 26,
  heavyWeaponCost: 19500,
  heavyWeaponPower: 46,

  safeHouseCost: 40000,
  fakePassportCost: 22000,
  escapeVehicleCost: 75000,
};

// === 1. Hierarchical Paramilitary Wing (4 Progressive Ranks) ===
export interface CombatRankConfig {
  id: CombatRankId;
  rankLevel: number; // 1 to 4 (Higher rank gets strongest weapons first!)
  minFrontLevel: number;
  nameAr: string;
  nameEn: string;
  hireCost: number;
  dailyWage: number;
  baseFirepower: number;
  weaponSynergy: number; // Multiplier applied to their equipped weapon's firepower
  survivability: number; // Higher = less likely to die when taking hits
  descAr: string;
  descEn: string;
}

export const COMBAT_RANKS: CombatRankConfig[] = [
  {
    id: 'soldiers',
    rankLevel: 1,
    minFrontLevel: 0,
    nameAr: 'جنود الشوارع (Halcones)',
    nameEn: 'Street Soldiers (Halcones)',
    hireCost: 3500,
    dailyWage: 75,
    baseFirepower: 12,
    weaponSynergy: 1.0,
    survivability: 1.0,
    descAr: 'خط الدفاع الأول؛ أجر منخفض، ردع أمني، ويمتصون الخسائر الأولى في الاشتباكات.',
    descEn: 'Frontline muscle; low daily wage, street deterrence & absorb early casualties.',
  },
  {
    id: 'sicarios',
    rankLevel: 2,
    minFrontLevel: 1,
    nameAr: 'قتلة محترفون (Sicarios)',
    nameEn: 'Sicarios (Hitmen)',
    hireCost: 10000,
    dailyWage: 210,
    baseFirepower: 26,
    weaponSynergy: 1.25,
    survivability: 1.45,
    descAr: 'مقاتلون محترفون؛ دقة أعلى (+25% فعالية سلاح)، ردع مداهمات وحراسة الأصول.',
    descEn: 'Trained cartel hitmen; +25% weapon synergy, raid deterrence & strong asset guards.',
  },
  {
    id: 'militia',
    rankLevel: 3,
    minFrontLevel: 3,
    nameAr: 'ميليشيا مسلحة (Cartel Militia)',
    nameEn: 'Cartel Militia',
    hireCost: 32000,
    dailyWage: 560,
    baseFirepower: 52,
    weaponSynergy: 1.55,
    survivability: 2.0,
    descAr: 'وحدات شبه عسكرية مدرعة؛ تتسلح بالثقيل أولاً وتمنح نفوذًا في مجلس العرّاب.',
    descEn: 'Armored paramilitary squads; prioritized for heavy arms & Council influence.',
  },
  {
    id: 'specops',
    rankLevel: 4,
    minFrontLevel: 4,
    nameAr: 'قوات خاصة فاسدة (Ex-Commandos)',
    nameEn: 'Corrupt Special Forces',
    hireCost: 95000,
    dailyWage: 1400,
    baseFirepower: 96,
    weaponSynergy: 1.95,
    survivability: 2.8,
    descAr: 'النخبة العسكرية؛ +95% فعالية سلاح، ردع قوي ضد الـ FBI ونفوذ عالٍ بالمجلس.',
    descEn: 'Elite rogue commandos; +95% weapon synergy, strong FBI deterrence & Council clout.',
  },
];

export const COMBAT_RANK_MAP: Record<CombatRankId, CombatRankConfig> =
  Object.fromEntries(COMBAT_RANKS.map((r) => [r.id, r])) as Record<
    CombatRankId,
    CombatRankConfig
  >;

// === 2. Hierarchical Distribution Network (4 Progressive Ranks) ===
export interface RunnerRankConfig {
  id: RunnerRankId;
  rankLevel: number; // 1 to 4
  minCargoLevel: number;
  nameAr: string;
  nameEn: string;
  hireCost: number;
  dailyWage: number;
  cargoBonus: number;
  dealHeatReduction: number; // Additive stealth per unit (capped globally)
  demandBoost: number;       // Expands daily city street demand cap (+4%..+20% per unit)
  customsCover: number;      // Cuts cross-border customs risk & bribe cost (-0.5%..-5% per unit)
  descAr: string;
  descEn: string;
}

export const RUNNER_RANKS: RunnerRankConfig[] = [
  {
    id: 'mules',
    rankLevel: 1,
    minCargoLevel: 0,
    nameAr: 'موزّعو الشوارع (Street Mules)',
    nameEn: 'Street Mules',
    hireCost: 2000,
    dailyWage: 50,
    cargoBonus: 35,
    dealHeatReduction: 0.008,
    demandBoost: 0.04,
    customsCover: 0.005,
    descAr: 'أجر يومي خفيف (+35w سعة • +4% سقف طلب السوق يوميًا).',
    descEn: 'Low daily wage (+35w cargo • +4% daily street demand cap).',
  },
  {
    id: 'couriers',
    rankLevel: 2,
    minCargoLevel: 1,
    nameAr: 'سعاة الجملة (Couriers)',
    nameEn: 'Wholesale Couriers',
    hireCost: 7500,
    dailyWage: 150,
    cargoBonus: 80,
    dealHeatReduction: 0.018,
    demandBoost: 0.08,
    customsCover: 0.015,
    descAr: 'يوسّعون طلب السوق (+8%) ويخفضون خطر وتكلفة الجمارك (-1.5%).',
    descEn: 'Expands street demand (+8%) & cuts customs risk/bribes (-1.5%).',
  },
  {
    id: 'lieutenants',
    rankLevel: 3,
    minCargoLevel: 3,
    nameAr: 'ملازمو التهريب (Tenientes)',
    nameEn: 'Lieutenants (Tenientes)',
    hireCost: 24000,
    dailyWage: 400,
    cargoBonus: 180,
    dealHeatReduction: 0.03,
    demandBoost: 0.13,
    customsCover: 0.03,
    descAr: 'قيادات خطوط: +180w سعة، +13% طلب سوق يومي، و-3% جمارك ورشاوى.',
    descEn: 'Smuggling officers: +180w cargo, +13% street demand & -3% customs/bribes.',
  },
  {
    id: 'capos',
    rankLevel: 4,
    minCargoLevel: 4,
    nameAr: 'زعماء المناطق (Plaza Capos)',
    nameEn: 'Plaza Bosses (Capos)',
    hireCost: 72000,
    dailyWage: 1050,
    cargoBonus: 380,
    dealHeatReduction: 0.045,
    demandBoost: 0.2,
    customsCover: 0.05,
    descAr: 'نخبة التوزيع: +380w سعة، +20% طلب سوق، و-5% خطر ورشوة الجمارك!',
    descEn: 'Top plaza captains: +380w cargo, +20% street demand & -5% customs/bribes!',
  },
];

export const RUNNER_RANK_MAP: Record<RunnerRankId, RunnerRankConfig> =
  Object.fromEntries(RUNNER_RANKS.map((r) => [r.id, r])) as Record<
    RunnerRankId,
    RunnerRankConfig
  >;

// === 3. Division Doctrine Tiers (Global Multiplier per Wing) ===
export interface GangTierUpgrade {
  tier: number;
  nameAr: string;
  nameEn: string;
  cost: number;
  multiplier: number;
  heatReduction: number; // Distribution Wing stealth bonus
  casualtyMitigation: number; // Paramilitary Wing casualty reduction
  extraWagePerMember: number;
  descAr: string;
  descEn: string;
}

export const RUNNER_TIERS: GangTierUpgrade[] = [
  {
    tier: 1,
    nameAr: 'شبكة شوارع تقليدية',
    nameEn: 'Street Network',
    cost: 0,
    multiplier: 1.0,
    heatReduction: 0,
    casualtyMitigation: 0,
    extraWagePerMember: 0,
    descAr: 'كفاءة قياسية لكل رتب التوزيع (1.0x).',
    descEn: 'Baseline efficiency across all distribution ranks (1.0x).',
  },
  {
    tier: 2,
    nameAr: 'اتصالات مشفّرة ومخبأ جوال',
    nameEn: 'Encrypted Comms & Dead Drops',
    cost: 28000,
    multiplier: 1.3,
    heatReduction: 0.07,
    casualtyMitigation: 0,
    extraWagePerMember: 25,
    descAr: 'يرفع كفاءة التوزيع +30% ويخفض Heat الصفقات -7% لكل الرتب.',
    descEn: '+30% logistics efficiency & -7% deal Heat across all ranks.',
  },
  {
    tier: 3,
    nameAr: 'لوجستيات عابرة للحدود',
    nameEn: 'Cross-Border Logistics',
    cost: 110000,
    multiplier: 1.65,
    heatReduction: 0.14,
    casualtyMitigation: 0,
    extraWagePerMember: 65,
    descAr: 'كفاءة 1.65x وتخفيض Heat الصفقات -14% لكل الرتب.',
    descEn: '1.65x distribution power & -14% deal Heat across all ranks.',
  },
  {
    tier: 4,
    nameAr: 'شبكة شبحية (Ghost Cartel)',
    nameEn: 'Ghost Syndicate Network',
    cost: 360000,
    multiplier: 2.15,
    heatReduction: 0.22,
    casualtyMitigation: 0,
    extraWagePerMember: 140,
    descAr: 'ذروة الكفاءة (2.15x) وتخفيض Heat الصفقات -22% لكل الشبكة.',
    descEn: '2.15x distribution efficiency & -22% deal Heat syndicate-wide.',
  },
];

export const ENFORCER_TIERS: GangTierUpgrade[] = [
  {
    tier: 1,
    nameAr: 'تنظيم عصابات بدائي',
    nameEn: 'Street Crew Doctrine',
    cost: 0,
    multiplier: 1.0,
    heatReduction: 0,
    casualtyMitigation: 0,
    extraWagePerMember: 0,
    descAr: 'قوة قتالية قياسية لكل الوحدات والأسلحة (1.0x).',
    descEn: 'Standard firepower for all combat units & weapons (1.0x).',
  },
  {
    tier: 2,
    nameAr: 'دروع كيفلار وتدريب ميداني',
    nameEn: 'Kevlar & Tactical Drills',
    cost: 40000,
    multiplier: 1.3,
    heatReduction: 0,
    casualtyMitigation: 0.15,
    extraWagePerMember: 45,
    descAr: '+30% قوة نارية لجميع الوحدات وتقليل خسائر الأرواح وتآكل السلاح 15%.',
    descEn: '+30% squad firepower & -15% casualties and weapon wear.',
  },
  {
    tier: 3,
    nameAr: 'عقيدة شبه عسكرية',
    nameEn: 'Paramilitary Command',
    cost: 160000,
    multiplier: 1.65,
    heatReduction: 0,
    casualtyMitigation: 0.3,
    extraWagePerMember: 115,
    descAr: 'قوة نارية 1.65x وتقليل خسائر الاشتباكات وتلف السلاح 30%.',
    descEn: '1.65x firepower & -30% combat casualties and weapon wear.',
  },
  {
    tier: 4,
    nameAr: 'غرفة عمليات نخبة (Black Ops)',
    nameEn: 'Black Ops War Room',
    cost: 520000,
    multiplier: 2.1,
    heatReduction: 0,
    casualtyMitigation: 0.45,
    extraWagePerMember: 240,
    descAr: 'قوة نارية 2.1x لجميع القوات وتقليل الخسائر 45% لهيمنة كاملة ضد الـ FBI.',
    descEn: '2.1x total firepower & -45% casualties for anti-FBI dominance.',
  },
];

// === 4. Armory (Weapon Storage) & Ammo Depot (Cheaper Munitions Storage) ===
export interface ArmoryUpgrade {
  level: number; // 0..5
  nameAr: string;
  nameEn: string;
  cost: number;
  dailyUpkeep: number;
  weaponCapacity: number;
  maxWeaponTier: number; // 2..7
  repairDiscount: number; // 0..0.35
  descAr: string;
  descEn: string;
}

export const ARMORY_UPGRADES: ArmoryUpgrade[] = [
  {
    level: 0,
    nameAr: 'خزنة خلفية (مبدئي)',
    nameEn: 'Backroom Safe',
    cost: 0,
    dailyUpkeep: 0,
    weaponCapacity: 6,
    maxWeaponTier: 2,
    repairDiscount: 0,
    descAr: 'تخزن 6 أسلحة خفيفة (مسدسات وشوتجن).',
    descEn: 'Holds 6 light weapons (Pistols & Shotguns).',
  },
  {
    level: 1,
    nameAr: 'بدروم أسلحة مخفي',
    nameEn: 'Hidden Gun Basement',
    cost: 15000,
    dailyUpkeep: 90,
    weaponCapacity: 14,
    maxWeaponTier: 3,
    repairDiscount: 0.05,
    descAr: 'سعة 14 سلاحًا وتفتح رشاشات SMG (-5% صيانة).',
    descEn: '14 weapon slots & unlocks SMGs (-5% repair cost).',
  },
  {
    level: 2,
    nameAr: 'قبو أسلحة مصفّح',
    nameEn: 'Armored Gun Vault',
    cost: 55000,
    dailyUpkeep: 260,
    weaponCapacity: 26,
    maxWeaponTier: 4,
    repairDiscount: 0.1,
    descAr: 'سعة 26 سلاحًا وتفتح البنادق الهجومية AK/AR (-10% صيانة).',
    descEn: '26 weapon slots & unlocks AK/AR Assault Rifles (-10% repair).',
  },
  {
    level: 3,
    nameAr: 'ترسانة كارتيل + ورشة صيانة',
    nameEn: 'Cartel Armory & Workshop',
    cost: 180000,
    dailyUpkeep: 680,
    weaponCapacity: 42,
    maxWeaponTier: 5,
    repairDiscount: 0.2,
    descAr: 'سعة 42 سلاحًا وتفتح قناصات .50 BMG (-20% صيانة).',
    descEn: '42 weapon slots & unlocks .50 BMG Anti-Materiel (-20% repair).',
  },
  {
    level: 4,
    nameAr: 'ملجأ عسكري تحت الأرض',
    nameEn: 'Underground Military Bunker',
    cost: 550000,
    dailyUpkeep: 1500,
    weaponCapacity: 65,
    maxWeaponTier: 6,
    repairDiscount: 0.28,
    descAr: 'سعة 65 سلاحًا وتفتح الرشاشات الثقيلة M2 (-28% صيانة).',
    descEn: '65 weapon slots & unlocks M2 Heavy Machine Guns (-28% repair).',
  },
  {
    level: 5,
    nameAr: 'قلعة عمليات سوداء',
    nameEn: 'Black Ops Fortress',
    cost: 1500000,
    dailyUpkeep: 3200,
    weaponCapacity: 100,
    maxWeaponTier: 7,
    repairDiscount: 0.35,
    descAr: 'سعة 100 سلاح وتفتح قاذفات RPG-7 (-35% صيانة).',
    descEn: '100 weapon slots & unlocks RPG-7 Launchers (-35% repair).',
  },
];

export interface AmmoDepotUpgrade {
  level: number; // 0..5
  nameAr: string;
  nameEn: string;
  cost: number;
  dailyUpkeep: number;
  ammoCapacity: number; // Total magazines / shells / rockets
  ammoDiscount: number; // 0..0.28 bulk ammo discount
  descAr: string;
  descEn: string;
}

// Ammo Depot is consistently ~25%–30% of Armory cost & daily upkeep
export const AMMO_DEPOT_UPGRADES: AmmoDepotUpgrade[] = [
  {
    level: 0,
    nameAr: 'صناديق ذخيرة مبدئية',
    nameEn: 'Starter Ammo Crates',
    cost: 0,
    dailyUpkeep: 0,
    ammoCapacity: 40,
    ammoDiscount: 0,
    descAr: 'سعة 40 مخزن/قذيفة مجانًا.',
    descEn: 'Holds 40 magazines/rounds at zero upkeep.',
  },
  {
    level: 1,
    nameAr: 'مخزن ذخيرة فرعي',
    nameEn: 'Side Munitions Stash',
    cost: 4500,
    dailyUpkeep: 25,
    ammoCapacity: 110,
    ammoDiscount: 0.05,
    descAr: 'سعة 110 مخزن وخصم 5% على تعبئة الذخيرة.',
    descEn: '110 ammo capacity & 5% restock discount.',
  },
  {
    level: 2,
    nameAr: 'مستودع ذخيرة معزول',
    nameEn: 'Insulated Magazine Depot',
    cost: 16000,
    dailyUpkeep: 70,
    ammoCapacity: 240,
    ammoDiscount: 0.1,
    descAr: 'سعة 240 مخزن وخصم 10% على الذخيرة.',
    descEn: '240 ammo capacity & 10% bulk discount.',
  },
  {
    level: 3,
    nameAr: 'مخزن ذخيرة جملة',
    nameEn: 'Wholesale Munitions Hub',
    cost: 50000,
    dailyUpkeep: 170,
    ammoCapacity: 450,
    ammoDiscount: 0.15,
    descAr: 'سعة 450 مخزن وخصم 15% على كل الذخائر.',
    descEn: '450 ammo capacity & 15% bulk discount.',
  },
  {
    level: 4,
    nameAr: 'مجمع إمداد تكتيكي',
    nameEn: 'Tactical Supply Depot',
    cost: 140000,
    dailyUpkeep: 400,
    ammoCapacity: 800,
    ammoDiscount: 0.2,
    descAr: 'سعة 800 مخزن وخصم 20% على تعبئة الذخيرة.',
    descEn: '800 ammo capacity & 20% bulk discount.',
  },
  {
    level: 5,
    nameAr: 'ترسانة ذخيرة استراتيجية',
    nameEn: 'Strategic Munitions Arsenal',
    cost: 380000,
    dailyUpkeep: 900,
    ammoCapacity: 1500,
    ammoDiscount: 0.28,
    descAr: 'سعة 1,500 مخزن وخصم 28% لحروب طويلة الأمد.',
    descEn: '1,500 ammo capacity & 28% discount for prolonged cartel wars.',
  },
];

// === 5. Expanded 7-Class Gang & Paramilitary Arsenal ===
export interface WeaponConfig {
  id: WeaponId;
  tier: number; // 1..7 (Unlocked by Armory maxWeaponTier)
  category: 'light' | 'medium' | 'heavy';
  portable: boolean; // True = usable abroad without Cargo Lv.4+ heavy transit
  nameAr: string;
  nameEn: string;
  unitCost: number;
  firepower: number;
  ammoPackSize: number; // Magazines/rounds gained per Restock click
  ammoPackCost: number; // Much cheaper than gun cost
  ammoPerFight: number; // Consumed per deployed weapon in a firefight
  maintainCostPerGun: number; // Full repair cost from 0%->100% per weapon
  descAr: string;
  descEn: string;
}

export const WEAPON_CATALOG: WeaponConfig[] = [
  {
    id: 'pistol_9mm',
    tier: 1,
    category: 'light',
    portable: true,
    nameAr: 'مسدسات 9mm / .38 Super',
    nameEn: '9mm / .38 Super Pistols',
    unitCost: 1600,
    firepower: 10,
    ammoPackSize: 6,
    ammoPackCost: 140,
    ammoPerFight: 1,
    maintainCostPerGun: 220,
    descAr: 'محمولة دوليًا، ذخيرة رخيصة جدًا وصيانة سهلة.',
    descEn: 'Portable abroad; ultra-cheap ammo and easy maintenance.',
  },
  {
    id: 'shotgun_tac',
    tier: 2,
    category: 'light',
    portable: false,
    nameAr: 'بنادق شوتجن تكتيكية',
    nameEn: 'Tactical Shotguns',
    unitCost: 4200,
    firepower: 20,
    ammoPackSize: 6,
    ammoPackCost: 280,
    ammoPerFight: 1,
    maintainCostPerGun: 480,
    descAr: 'فعّالة في الاشتباكات القريبة ضد كبسات الشرطة المحلية.',
    descEn: 'Devastating close-quarters firepower against local police raids.',
  },
  {
    id: 'smg_mp5',
    tier: 3,
    category: 'medium',
    portable: true,
    nameAr: 'رشاشات Uzi / MP5',
    nameEn: 'Uzi / MP5 SMGs',
    unitCost: 8500,
    firepower: 32,
    ammoPackSize: 6,
    ammoPackCost: 540,
    ammoPerFight: 2,
    maintainCostPerGun: 950,
    descAr: 'سريعة ومحمولة دوليًا؛ توازن ممتاز بين القوة والمرونة.',
    descEn: 'Compact & portable abroad; balanced fire rate and mobility.',
  },
  {
    id: 'rifle_ak',
    tier: 4,
    category: 'medium',
    portable: false,
    nameAr: 'بنادق هجومية AK-47 / AR-15',
    nameEn: 'AK-47 / AR-15 Rifles',
    unitCost: 19500,
    firepower: 56,
    ammoPackSize: 6,
    ammoPackCost: 1150,
    ammoPerFight: 2,
    maintainCostPerGun: 1900,
    descAr: 'العمود الفقري لحروب الكارتيل (تتنقل دوليًا عند Cargo Lv.4+).',
    descEn: 'Cartel workhorse rifles (international transit at Cargo Lv.4+).',
  },
  {
    id: 'sniper_50',
    tier: 5,
    category: 'heavy',
    portable: false,
    nameAr: 'قناصات .50 BMG مضادة للمدرعات',
    nameEn: '.50 BMG Anti-Materiel',
    unitCost: 48000,
    firepower: 96,
    ammoPackSize: 5,
    ammoPackCost: 2600,
    ammoPerFight: 1,
    maintainCostPerGun: 4400,
    descAr: 'تخترق مدرعات الـ FBI؛ ذخيرة دقيقة وفعالية هائلة مع النخبة.',
    descEn: 'Pierces FBI armored SUVs; lethal when wielded by elite ranks.',
  },
  {
    id: 'hmg_m2',
    tier: 6,
    category: 'heavy',
    portable: false,
    nameAr: 'رشاشات ثقيلة M2 (.50 Cal)',
    nameEn: 'M2 Heavy Machine Guns',
    unitCost: 110000,
    firepower: 158,
    ammoPackSize: 6,
    ammoPackCost: 5400,
    ammoPerFight: 3,
    maintainCostPerGun: 9200,
    descAr: 'كثافة نارية كاسحة تستهلك ذخيرة عالية وصيانة احترافية.',
    descEn: 'Suppressive heavy firepower; high ammo burn and maintenance.',
  },
  {
    id: 'rpg_7',
    tier: 7,
    category: 'heavy',
    portable: false,
    nameAr: 'قاذفات RPG-7 وقنابل',
    nameEn: 'RPG-7 / Grenade Launchers',
    unitCost: 240000,
    firepower: 265,
    ammoPackSize: 4,
    ammoPackCost: 9800,
    ammoPerFight: 2,
    maintainCostPerGun: 18500,
    descAr: 'ذروة التسليح؛ الأولوية القصوى للقوات الخاصة لكسر حصار الـ FBI.',
    descEn: 'Peak syndicate ordnance; assigned to top ranks first to shatter FBI sieges.',
  },
];

export const WEAPON_MAP: Record<WeaponId, WeaponConfig> = Object.fromEntries(
  WEAPON_CATALOG.map((w) => [w.id, w])
) as Record<WeaponId, WeaponConfig>;

// === Capacity & Normalization Helpers ===
export function getMaxRunners(cargoLevel: number): number {
  return 4 + cargoLevel * 6; // 4 at Lv.0 -> 34 at Lv.5
}

export function getMaxEnforcers(frontLevel: number): number {
  return 4 + frontLevel * 6; // 4 at Lv.0 -> 34 at Lv.5
}

/** @deprecated Superseded by ARMORY_UPGRADES[armoryLevel].weaponCapacity. */
export function getMaxWeaponsPerCategory(enforcers: number): number {
  return Math.max(6, enforcers * 2);
}

export function createEmptyArsenal(): Record<WeaponId, WeaponStock> {
  return {
    pistol_9mm: { qty: 0, ammo: 0, condition: 100 },
    shotgun_tac: { qty: 0, ammo: 0, condition: 100 },
    smg_mp5: { qty: 0, ammo: 0, condition: 100 },
    rifle_ak: { qty: 0, ammo: 0, condition: 100 },
    sniper_50: { qty: 0, ammo: 0, condition: 100 },
    hmg_m2: { qty: 0, ammo: 0, condition: 100 },
    rpg_7: { qty: 0, ammo: 0, condition: 100 },
  };
}

export function createDefaultGangState(): GangState {
  return {
    runners: 0,
    enforcers: 0,
    runnerTier: 1,
    enforcerTier: 1,
    hasDriver: false,
    hasLawyer: false,
    loyalty: 80,
    lightWeapons: 0,
    mediumWeapons: 0,
    heavyWeapons: 0,
    hasSafeHouse: false,
    hasFakePassport: false,
    hasEscapeVehicle: false,
    combatUnits: { soldiers: 0, sicarios: 0, militia: 0, specops: 0 },
    runnerUnits: { mules: 0, couriers: 0, lieutenants: 0, capos: 0 },
    armoryLevel: 0,
    ammoDepotLevel: 0,
    arsenal: createEmptyArsenal(),
  };
}

export function getTotalCombatUnits(units: Record<CombatRankId, number>): number {
  return (
    (units.soldiers || 0) +
    (units.sicarios || 0) +
    (units.militia || 0) +
    (units.specops || 0)
  );
}

export function getTotalRunnerUnits(units: Record<RunnerRankId, number>): number {
  return (
    (units.mules || 0) +
    (units.couriers || 0) +
    (units.lieutenants || 0) +
    (units.capos || 0)
  );
}

export function getTotalArsenalWeapons(arsenal: Record<WeaponId, WeaponStock>): number {
  let sum = 0;
  for (const w of WEAPON_CATALOG) {
    sum += arsenal[w.id]?.qty ?? 0;
  }
  return sum;
}

export function getTotalArsenalAmmo(arsenal: Record<WeaponId, WeaponStock>): number {
  let sum = 0;
  for (const w of WEAPON_CATALOG) {
    sum += arsenal[w.id]?.ammo ?? 0;
  }
  return sum;
}

/**
 * Explicitly deducts combat casualties starting from lowest frontline ranks
 * (Soldiers -> Sicarios -> Militia -> SpecOps) and keeps totals synced.
 */
export function deductCombatUnits(gang: GangState, lostCount: number): Required<GangState> {
  const norm = normalizeGangState(gang);
  if (!Number.isFinite(lostCount) || lostCount <= 0) return norm;

  const nextCombat = { ...norm.combatUnits };
  let rem = Math.floor(lostCount);
  for (const id of ['soldiers', 'sicarios', 'militia', 'specops'] as CombatRankId[]) {
    if (rem <= 0) break;
    const take = Math.min(rem, nextCombat[id]);
    nextCombat[id] -= take;
    rem -= take;
  }

  return normalizeGangState({
    ...norm,
    combatUnits: nextCombat,
  });
}

/**
 * Guarantees backward compatibility for older saves & keeps legacy counters synced.
 * When combatUnits is present, combatUnits is the authoritative source of truth.
 */
function safeGangInt(val: unknown, fallback: number = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

export function normalizeGangState(gang: GangState): Required<GangState> {
  const baseCombat: Record<CombatRankId, number> = gang.combatUnits
    ? {
        soldiers: Math.max(0, Math.floor(gang.combatUnits.soldiers || 0)),
        sicarios: Math.max(0, Math.floor(gang.combatUnits.sicarios || 0)),
        militia: Math.max(0, Math.floor(gang.combatUnits.militia || 0)),
        specops: Math.max(0, Math.floor(gang.combatUnits.specops || 0)),
      }
    : {
        soldiers: Math.max(0, Math.floor(gang.enforcers || 0)),
        sicarios: 0,
        militia: 0,
        specops: 0,
      };
  const combatSum = getTotalCombatUnits(baseCombat);

  const baseRunners: Record<RunnerRankId, number> = gang.runnerUnits
    ? {
        mules: Math.max(0, Math.floor(gang.runnerUnits.mules || 0)),
        couriers: Math.max(0, Math.floor(gang.runnerUnits.couriers || 0)),
        lieutenants: Math.max(0, Math.floor(gang.runnerUnits.lieutenants || 0)),
        capos: Math.max(0, Math.floor(gang.runnerUnits.capos || 0)),
      }
    : {
        mules: Math.max(0, Math.floor(gang.runners || 0)),
        couriers: 0,
        lieutenants: 0,
        capos: 0,
      };
  const runnerSum = getTotalRunnerUnits(baseRunners);

  const empty = createEmptyArsenal();
  const arsenal: Record<WeaponId, WeaponStock> = gang.arsenal
    ? {
        pistol_9mm: {
          qty: Math.max(0, safeGangInt(gang.arsenal.pistol_9mm?.qty, 0)),
          ammo: Math.max(0, safeGangInt(gang.arsenal.pistol_9mm?.ammo, 0)),
          condition: Math.max(0, Math.min(100, safeGangInt(Math.round(Number(gang.arsenal.pistol_9mm?.condition)), 100))),
        },
        shotgun_tac: {
          qty: Math.max(0, safeGangInt(gang.arsenal.shotgun_tac?.qty, 0)),
          ammo: Math.max(0, safeGangInt(gang.arsenal.shotgun_tac?.ammo, 0)),
          condition: Math.max(0, Math.min(100, safeGangInt(Math.round(Number(gang.arsenal.shotgun_tac?.condition)), 100))),
        },
        smg_mp5: {
          qty: Math.max(0, safeGangInt(gang.arsenal.smg_mp5?.qty, 0)),
          ammo: Math.max(0, safeGangInt(gang.arsenal.smg_mp5?.ammo, 0)),
          condition: Math.max(0, Math.min(100, safeGangInt(Math.round(Number(gang.arsenal.smg_mp5?.condition)), 100))),
        },
        rifle_ak: {
          qty: Math.max(0, safeGangInt(gang.arsenal.rifle_ak?.qty, 0)),
          ammo: Math.max(0, safeGangInt(gang.arsenal.rifle_ak?.ammo, 0)),
          condition: Math.max(0, Math.min(100, safeGangInt(Math.round(Number(gang.arsenal.rifle_ak?.condition)), 100))),
        },
        sniper_50: {
          qty: Math.max(0, safeGangInt(gang.arsenal.sniper_50?.qty, 0)),
          ammo: Math.max(0, safeGangInt(gang.arsenal.sniper_50?.ammo, 0)),
          condition: Math.max(0, Math.min(100, safeGangInt(Math.round(Number(gang.arsenal.sniper_50?.condition)), 100))),
        },
        hmg_m2: {
          qty: Math.max(0, safeGangInt(gang.arsenal.hmg_m2?.qty, 0)),
          ammo: Math.max(0, safeGangInt(gang.arsenal.hmg_m2?.ammo, 0)),
          condition: Math.max(0, Math.min(100, safeGangInt(Math.round(Number(gang.arsenal.hmg_m2?.condition)), 100))),
        },
        rpg_7: {
          qty: Math.max(0, safeGangInt(gang.arsenal.rpg_7?.qty, 0)),
          ammo: Math.max(0, safeGangInt(gang.arsenal.rpg_7?.ammo, 0)),
          condition: Math.max(0, Math.min(100, safeGangInt(Math.round(Number(gang.arsenal.rpg_7?.condition)), 100))),
        },
      }
    : {
        ...empty,
        pistol_9mm: {
          qty: Math.max(0, Math.floor(gang.lightWeapons || 0)),
          ammo: Math.max(0, Math.floor((gang.lightWeapons || 0) * 6)),
          condition: 100,
        },
        smg_mp5: {
          qty: Math.max(0, Math.floor(gang.mediumWeapons || 0)),
          ammo: Math.max(0, Math.floor((gang.mediumWeapons || 0) * 6)),
          condition: 100,
        },
        rifle_ak: {
          qty: Math.max(0, Math.floor(gang.heavyWeapons || 0)),
          ammo: Math.max(0, Math.floor((gang.heavyWeapons || 0) * 6)),
          condition: 100,
        },
      };

  const lightWeapons = arsenal.pistol_9mm.qty + arsenal.shotgun_tac.qty;
  const mediumWeapons = arsenal.smg_mp5.qty + arsenal.rifle_ak.qty;
  const heavyWeapons =
    arsenal.sniper_50.qty + arsenal.hmg_m2.qty + arsenal.rpg_7.qty;

  const armoryLevel = Math.max(
    0,
    Math.min(ARMORY_UPGRADES.length - 1, safeGangInt(gang.armoryLevel, 0))
  );
  const ammoDepotLevel = Math.max(
    0,
    Math.min(AMMO_DEPOT_UPGRADES.length - 1, safeGangInt(gang.ammoDepotLevel, 0))
  );

  return {
    ...gang,
    runners: runnerSum,
    enforcers: combatSum,
    runnerTier: Math.max(1, Math.min(4, safeGangInt(gang.runnerTier, 1))),
    enforcerTier: Math.max(1, Math.min(4, safeGangInt(gang.enforcerTier, 1))),
    loyalty: Math.max(0, Math.min(100, safeGangInt(Math.round(Number(gang.loyalty)), 80))),
    lightWeapons,
    mediumWeapons,
    heavyWeapons,
    combatUnits: baseCombat,
    runnerUnits: baseRunners,
    armoryLevel,
    ammoDepotLevel,
    arsenal,
  };
}

export function getGangDailyWages(gang: GangState): number {
  const norm = normalizeGangState(gang);
  const runnerTier = RUNNER_TIERS[norm.runnerTier - 1];
  const enforcerTier = ENFORCER_TIERS[norm.enforcerTier - 1];

  let wages = 0;
  for (const r of COMBAT_RANKS) {
    const count = norm.combatUnits[r.id];
    wages += count * (r.dailyWage + (enforcerTier?.extraWagePerMember ?? 0));
  }
  for (const r of RUNNER_RANKS) {
    const count = norm.runnerUnits[r.id];
    wages += count * (r.dailyWage + (runnerTier?.extraWagePerMember ?? 0));
  }
  if (norm.hasDriver) wages += GANG_PRICES.driverDailyWage;
  if (norm.hasLawyer) wages += GANG_PRICES.lawyerDailyWage;

  wages += ARMORY_UPGRADES[norm.armoryLevel].dailyUpkeep;
  wages += AMMO_DEPOT_UPGRADES[norm.ammoDepotLevel].dailyUpkeep;
  return wages;
}

/**
 * Scales Loyalty Bonus realistically with BOTH syndicate payroll and Net Worth.
 */
export function getGangBonusCost(gang: GangState, netWorth: number): number {
  const norm = normalizeGangState(gang);
  const members = Math.max(1, norm.runners + norm.enforcers);
  const dailyWages = getGangDailyWages(norm);
  const payrollPart = Math.max(members * 700, Math.round(dailyWages * 2.5));
  const wealthPart = Math.round(Math.max(0, netWorth) * 0.0012);
  return Math.max(1200, Math.round(payrollPart + wealthPart));
}

export function getDistributionStealthReduction(gang: GangState): number {
  const norm = normalizeGangState(gang);
  const tierRed = RUNNER_TIERS[norm.runnerTier - 1]?.heatReduction ?? 0;
  let rankRed = 0;
  for (const r of RUNNER_RANKS) {
    rankRed += norm.runnerUnits[r.id] * r.dealHeatReduction;
  }
  // Heat 3.0 Ghost Ops Perk: Runners + Doctrine provide up to 55% Operational Cover on street deals
  return Math.min(0.55, tierRed + Math.min(0.33, rankRed));
}

/**
 * Runners expand daily street buyer demand in every city (up to +125% -> 2.25x demand),
 * turning Distribution Crew into a real revenue multiplier in capped luxury hubs.
 */
export function getDistributionDemandBoost(gang?: GangState | null): number {
  if (!gang) return 0;
  const norm = normalizeGangState(gang);
  const tierMult = 1 + ((RUNNER_TIERS[norm.runnerTier - 1]?.multiplier ?? 1) - 1) * 0.35;
  let raw = 0;
  for (const r of RUNNER_RANKS) {
    raw += (norm.runnerUnits[r.id] || 0) * r.demandBoost;
  }
  return Math.min(1.25, Number((raw * tierMult).toFixed(3)));
}

/**
 * Runners provide cross-border customs risk AND customs bribe cost cover (up to -30%),
 * making Distribution officers far cheaper than paying raw value-scaled border bribes.
 */
export function getSyndicateCustomsCover(gang?: GangState | null): number {
  if (!gang) return 0;
  const norm = normalizeGangState(gang);
  let cover = 0;
  for (const r of RUNNER_RANKS) {
    cover += (norm.runnerUnits[r.id] || 0) * r.customsCover;
  }
  return Math.min(0.3, Number(cover.toFixed(3)));
}

/**
 * Paramilitary presence adds ongoing Godfather Council election clout (up to +35 influence).
 */
export function getParamilitaryCouncilInfluence(gang?: GangState | null): number {
  if (!gang) return 0;
  const norm = normalizeGangState(gang);
  const raw =
    norm.combatUnits.soldiers * 0.5 +
    norm.combatUnits.sicarios * 1.5 +
    norm.combatUnits.militia * 3.0 +
    norm.combatUnits.specops * 6.0;
  return Math.min(35, Math.floor(raw));
}

/**
 * Active armed firepower deters local/federal raids before they even start (up to -35% nightly raid odds).
 */
export function getActiveRaidDeterrence(activeFirepower: number): number {
  if (!Number.isFinite(activeFirepower) || activeFirepower <= 0) return 0;
  // Local Police deterrence up to -40% at 1400 FP (FBI raids ignore street firepower deterrence)
  return Math.min(0.4, Number(((activeFirepower / 1400) * 0.4).toFixed(3)));
}

export function getWeaponRestockCost(weaponId: WeaponId, ammoDepotLevel: number): number {
  const w = WEAPON_MAP[weaponId];
  const depot = AMMO_DEPOT_UPGRADES[Math.max(0, Math.min(AMMO_DEPOT_UPGRADES.length - 1, ammoDepotLevel))];
  return Math.max(25, Math.round(w.ammoPackCost * (1 - depot.ammoDiscount)));
}

export function getWeaponMaintainCost(
  weaponId: WeaponId,
  stock: WeaponStock,
  armoryLevel: number
): number {
  if (stock.qty <= 0 || stock.condition >= 100) return 0;
  const w = WEAPON_MAP[weaponId];
  const armory = ARMORY_UPGRADES[Math.max(0, Math.min(ARMORY_UPGRADES.length - 1, armoryLevel))];
  const damageRatio = (100 - stock.condition) / 100;
  return Math.max(
    50,
    Math.round(stock.qty * w.maintainCostPerGun * damageRatio * (1 - armory.repairDiscount))
  );
}

export const LIQUIDATION_REFUND_RATE = 0.55;
export const AMMO_SELL_RATE = 0.45;

/**
 * Black-market weapon resale value scales with condition so damaged guns
 * cannot be bought, worn down, and flipped at full resale value.
 */
export function getWeaponSellValue(weaponId: WeaponId, condition: number): number {
  const w = WEAPON_MAP[weaponId];
  if (!w) return 0;
  const condFactor = Math.max(0.1, Math.min(100, condition) / 100);
  return Math.max(50, Math.round(w.unitCost * LIQUIDATION_REFUND_RATE * condFactor));
}

/**
 * Bulk munitions resale (45% of base pack price — strictly below the max 28%
 * Ammo Depot buy discount of 72%, preventing any buy-low/sell-high exploit).
 */
export function getAmmoSellValue(weaponId: WeaponId, qtyToSell: number): number {
  const w = WEAPON_MAP[weaponId];
  if (!w || qtyToSell <= 0) return 0;
  return Math.max(15, Math.round(((w.ammoPackCost * qtyToSell) / w.ammoPackSize) * AMMO_SELL_RATE));
}
