export type Lang = 'ar' | 'en';

export type DurationMode = '30d' | '90d' | '180d' | '1y' | '5y' | '10y' | 'endless';

export type CommodityCategory =
  | 'cannabis'
  | 'pharma'
  | 'hallucinogens'
  | 'stimulants'
  | 'depressants';

export interface Commodity {
  id: string;
  nameEn: string;
  nameAr: string;
  category: CommodityCategory;
  basePrice: number;
  weight: number; // Cargo units per item
  heatFactor: number; // Multiplier on Heat generated when trading
  customsFactor: number; // Multiplier on customs detection risk
  volatility: number; // Daily price swing factor (0.06 - 0.16)
  descAr: string;
  descEn: string;
}

export type CityType = 'local' | 'source' | 'luxury' | 'hub';

export interface City {
  id: string;
  nameEn: string;
  nameAr: string;
  regionAr: string;
  regionEn: string;
  type: CityType;
  isInternational: boolean;
  travelCost: number;
  travelDays: number;
  basePriceMult: number; // Overall price level
  policeMult: number; // Heat multiplier
  customsBaseRisk: number; // 0 to 1
  marketCapacity: number; // How fast saturation hits
  specialties: Record<string, number>; // Specific commodity price multipliers
  prosAr: string;
  prosEn: string;
  consAr: string;
  consEn: string;
  unlockMinNetWorth: number; // Progressive unlocking (0 = unlocked at start)
}

export interface InventoryItem {
  qty: number;
  avgCost: number;
}

export interface CDAccount {
  id: string;
  principal: number;
  rate: number; // Total return rate at maturity (e.g. 0.03, 0.06, 0.10, 0.18)
  termDays: number;
  startDay: number;
  maturityDay: number;
}

export interface BondHolding {
  id: string;
  kind: 'gov' | 'corp';
  principal: number;
  monthlyCouponRate: number;
  startDay: number;
  maturityDay: number;
  lastCouponDay: number;
}

export interface BankState {
  checking: number;
  offshore: number;
  offshoreUnlocked: boolean;
  cds: CDAccount[];
  bonds: BondHolding[];
}

export interface GangState {
  runners: number;
  enforcers: number;
  hasDriver: boolean;
  hasLawyer: boolean;
  loyalty: number; // 0 - 100
  lightWeapons: number; // Portable (9mm)
  mediumWeapons: number; // SMG / Shotguns (HQ)
  heavyWeapons: number; // Rifles + Kevlar (HQ)
  hasSafeHouse: boolean;
  hasFakePassport: boolean;
  hasEscapeVehicle: boolean;
}

export interface MarketPriceEntry {
  price: number;
  prevPrice: number;
  saturation: number; // -0.45 to +0.45
  trend: 'up' | 'down' | 'flat';
}

export interface RaidEncounter {
  agency: 'police' | 'fbi';
  severity: number; // 1 to 10
  requiredFirepower: number;
  bribeCost: number;
  bailCost: number;
  escapeChance: number; // 0 to 100
  firefightChance: number; // 0 to 100
  reasonAr: string;
  reasonEn: string;
}

export interface PagerMessage {
  id: string;
  day: number;
  type: 'info' | 'warn' | 'danger' | 'success' | 'rival';
  textAr: string;
  textEn: string;
}

export interface RivalState {
  name: string;
  cityId: string;
  netWorth: number;
  truceDaysLeft: number;
  lastActionAr: string;
  lastActionEn: string;
}

export interface GameState {
  seed: number;
  prngState: number;
  day: number;
  maxDays: number | null; // null = endless
  durationMode: DurationMode;
  cityId: string;

  dirtyCash: number;
  cleanCash: number;
  debt: number;
  debtInterestRate: number;

  heat: number; // 0 - 100
  suspicion: number; // 0 - 100 (Front audit risk)
  launderedToday: number;

  frontLevel: number; // 0 to 5 (6 levels)
  cargoLevel: number; // 0 to 5 (6 levels)

  inventory: Record<string, InventoryItem>;
  // saturation[cityId][commodityId]
  saturation: Record<string, Record<string, number>>;
  // current prices for current city
  prices: Record<string, MarketPriceEntry>;

  bank: BankState;
  gang: GangState;
  rival: RivalState;

  activeRaid: RaidEncounter | null;
  gameOver: boolean;
  victory: boolean;
  endReasonAr: string;
  endReasonEn: string;

  logSeq: number;
  pagerLog: PagerMessage[];
}