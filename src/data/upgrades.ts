import { DurationMode } from '../engine/types';

export interface FrontUpgrade {
  level: number;
  nameAr: string;
  nameEn: string;
  cost: number; // Clean or Dirty cash to buy/upgrade
  dailyCap: number; // Safe daily laundering limit
  feeRate: number; // 0.15 = 15% laundering fee
  dailyUpkeep: number;
  passiveIncome: number; // Clean cash per day
  customsReduction: number; // 0 to 0.35
  heatDecayBonus: number; // Extra daily heat decay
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
    descAr: 'سعة غسيل أكبر بعمولة أقل (12%) ودخل يومي بسيط.',
    descEn: 'Higher safe limit, lower fee (12%), and modest passive income.',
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
    heatDecayBonus: 0.5,
    descAr: 'يغسل $100K يوميًا ويدر دخلًا نظيفًا ويهدئ الـ Heat قليلًا.',
    descEn: 'Launders $100K/day, generates clean income, and cools Heat slightly.',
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
    heatDecayBonus: 1,
    descAr: 'يخفض خطر الجمارك الدولية بنسبة 25% ويغسل $250K يوميًا.',
    descEn: 'Cuts international customs risk by 25% and launders $250K/day.',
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
    heatDecayBonus: 1.5,
    descAr: 'غسيل ضخم عبر مشاريع وهمية ودخل سلبي قوي.',
    descEn: 'Massive laundering via shell projects with strong passive income.',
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
    heatDecayBonus: 2.5,
    descAr: 'قمة الإمبراطورية المالية: عمولة 6% فقط وتبريد سريع للـ Heat.',
    descEn: 'Peak financial empire: 6% fee, huge daily cap, and rapid Heat cooling.',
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
    capacity: 300,
    dailyUpkeep: 120,
    customsReduction: 0.05,
    allowsHeavyWeaponTransit: false,
    descAr: 'سعة 300 وحدة ومخابئ تقلل خطر التفتيش 5%.',
    descEn: '300 capacity with hidden compartments (-5% customs risk).',
  },
  {
    level: 2,
    nameAr: 'مخزن سري وشاحنة نقل',
    nameEn: 'Secret Warehouse & Truck',
    cost: 55000,
    capacity: 900,
    dailyUpkeep: 450,
    customsReduction: 0.1,
    allowsHeavyWeaponTransit: false,
    descAr: 'سعة 900 وحدة لصفقات الجملة الكبرى.',
    descEn: '900 capacity built for serious wholesale runs.',
  },
  {
    level: 3,
    nameAr: 'حاويات شحن بحري',
    nameEn: 'Maritime Shipping Containers',
    cost: 220000,
    capacity: 2500,
    dailyUpkeep: 1500,
    customsReduction: 0.2,
    allowsHeavyWeaponTransit: true,
    descAr: 'سعة 2,500 وحدة وتسمح بنقل الأسلحة الثقيلة دوليًا.',
    descEn: '2,500 capacity and unlocks international heavy weapon transit.',
  },
  {
    level: 4,
    nameAr: 'طائرة شحن خاصة وقوارب سريعة',
    nameEn: 'Private Cargo Jet & Speedboats',
    cost: 900000,
    capacity: 7000,
    dailyUpkeep: 5000,
    customsReduction: 0.3,
    allowsHeavyWeaponTransit: true,
    descAr: 'سعة 7,000 وحدة وتخفيض 30% في خطر الجمارك.',
    descEn: '7,000 capacity and 30% customs risk reduction.',
  },
  {
    level: 5,
    nameAr: 'أسطول لوجستي وغواصات تهريب',
    nameEn: 'Logistics Fleet & Narco-Subs',
    cost: 3000000,
    capacity: 18000,
    dailyUpkeep: 15000,
    customsReduction: 0.45,
    allowsHeavyWeaponTransit: true,
    descAr: 'أقصى سعة شحن في اللعبة (18,000) وتقليل الجمارك 45%.',
    descEn: 'Ultimate 18,000 capacity and 45% customs risk reduction.',
  },
];

export const DURATION_CONFIGS: Record<
  DurationMode,
  { days: number | null; labelAr: string; labelEn: string; debtInterest: number }
> = {
  '30d': { days: 30, labelAr: '30 يوم', labelEn: '30 Days', debtInterest: 0.04 },
  '90d': { days: 90, labelAr: '3 شهور', labelEn: '3 Months', debtInterest: 0.025 },
  '180d': { days: 180, labelAr: '6 شهور', labelEn: '6 Months', debtInterest: 0.018 },
  '1y': { days: 365, labelAr: 'سنة', labelEn: '1 Year', debtInterest: 0.012 },
  '5y': { days: 1825, labelAr: '5 سنين', labelEn: '5 Years', debtInterest: 0.008 },
  '10y': { days: 3650, labelAr: '10 سنين', labelEn: '10 Years', debtInterest: 0.006 },
  endless: { days: null, labelAr: 'لا نهائي', labelEn: 'Endless', debtInterest: 0.01 },
};

export const CD_OPTIONS = [
  { termDays: 30, rate: 0.03, labelAr: 'وديعة 30 يوم (3%)', labelEn: '30-Day CD (3%)' },
  { termDays: 90, rate: 0.06, labelAr: 'وديعة 90 يوم (6%)', labelEn: '90-Day CD (6%)' },
  { termDays: 180, rate: 0.1, labelAr: 'وديعة 180 يوم (10%)', labelEn: '180-Day CD (10%)' },
  { termDays: 365, rate: 0.18, labelAr: 'وديعة سنة (18%)', labelEn: '1-Year CD (18%)' },
];

export const BANK_CONSTANTS = {
  cdEarlyPenalty: 0.1, // 10% principal loss on early break
  bondEarlyPenalty: 0.12, // 12% principal loss on early sale
  govBondMonthlyCoupon: 0.012, // 1.2% monthly
  corpBondMonthlyCoupon: 0.028, // 2.8% monthly (higher risk)
  corpBondDefaultChance: 0.04, // 4% chance per 30 days
  offshoreUnlockCost: 50000,
  offshoreDepositFee: 0.15, // 15% transfer fee
  offshoreMonthlyRate: 0.002, // 0.2% monthly
};

export const GANG_PRICES = {
  runnerHire: 4000,
  runnerDailyWage: 150,
  runnerCargoBonus: 40,
  enforcerHire: 9500,
  enforcerDailyWage: 400,
  enforcerFirepower: 12,
  driverHire: 25000,
  driverDailyWage: 600,
  lawyerHire: 45000,
  lawyerDailyWage: 900,
  bonusCostPerMember: 1500,

  lightWeaponCost: 1800, // 9mm pistol (+4 firepower, portable)
  lightWeaponPower: 4,
  mediumWeaponCost: 6500, // SMG / Shotgun (+12 firepower, HQ)
  mediumWeaponPower: 12,
  heavyWeaponCost: 18000, // Assault Rifle + Kevlar (+28 firepower, HQ)
  heavyWeaponPower: 28,

  safeHouseCost: 40000,
  fakePassportCost: 22000,
  escapeVehicleCost: 75000,
};