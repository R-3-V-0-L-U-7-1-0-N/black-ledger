export type Lang = 'ar' | 'en';

export type DurationMode = '30d' | '90d' | '180d' | '1y' | '5y' | '10y' | 'endless';

export type DifficultyLevel = 'easy' | 'medium' | 'hard' | 'legendary';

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
  weight: number;
  heatFactor: number;
  customsFactor: number;
  volatility: number;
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
  basePriceMult: number;
  policeMult: number;
  customsBaseRisk: number;
  marketCapacity: number;
  specialties: Record<string, number>;
  prosAr: string;
  prosEn: string;
  consAr: string;
  consEn: string;
  unlockMinNetWorth: number;
}

export interface InventoryItem {
  qty: number;
  avgCost: number;
}

export interface CDAccount {
  id: string;
  principal: number;
  rate: number;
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
  runnerTier: number; // 1 to 4
  enforcerTier: number; // 1 to 4
  hasDriver: boolean;
  hasLawyer: boolean;
  loyalty: number;
  lightWeapons: number;
  mediumWeapons: number;
  heavyWeapons: number;
  hasSafeHouse: boolean;
  hasFakePassport: boolean;
  hasEscapeVehicle: boolean;
}

export type MarketItemStatus = 'normal' | 'shortage' | 'crackdown' | 'surplus';

export interface MarketPriceEntry {
  price: number;
  prevPrice: number;
  saturation: number;
  trend: 'up' | 'down' | 'flat';
  stock: number; // Remaining units available to BUY today (0 = crackdown/sold out)
  maxStock: number;
  demand: number; // Remaining units city will BUY from player today
  maxDemand: number;
  status: MarketItemStatus;
}

export interface RaidEncounter {
  agency: 'police' | 'fbi';
  severity: number;
  requiredFirepower: number;
  bribeCost: number;
  bribeChance: number;
  bailCost: number;
  escapeChance: number;
  firefightChance: number;
  reasonAr: string;
  reasonEn: string;
}

export interface LegalCase {
  agency: 'police' | 'fbi';
  caseStrength: number; // 10 to 98
  bailCost: number;
  pleaFine: number;
  defenseLegalFee: number;
  acquittalChance: number; // Police custody dismissal odds
  defenseWinChance: number; // FBI trial defense odds
  seizedCargoValue: number;
  seizedDirtyCash: number;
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

export type RivalArchetype =
  | 'whale'
  | 'ghost'
  | 'chemist'
  | 'smuggler'
  | 'enforcer'
  | 'snitch'
  | 'shark';

export interface CouncilRival {
  id: string;
  nameAr: string;
  nameEn: string;
  roleAr: string;
  roleEn: string;
  archetype: RivalArchetype;
  cityId: string;
  netWorth: number;
  influence: number;
  relation: number; // -100 to +100
  bribedForElection: boolean;
  lastActionAr: string;
  lastActionEn: string;
}

export interface ElectionCandidate {
  id: string;
  nameAr: string;
  nameEn: string;
  isHuman: boolean;
  netWorth: number;
  influence: number;
}

export type GodfatherDecree =
  | 'market_tax'
  | 'fbi_tipoff'
  | 'bribe_precinct'
  | 'martial_law';

export interface CouncilState {
  godfatherId: string;
  godfatherNameAr: string;
  godfatherNameEn: string;
  nextElectionDay: number;
  electionInterval: number;
  decreeCooldownUntil: number;
  marketTaxActiveUntil: number;
  lastElectionSummaryAr: string;
  lastElectionSummaryEn: string;
  electionPending: boolean;
  candidates?: ElectionCandidate[]; // Populated in multiplayer shared elections
}

export interface GameState {
  seed: number;
  prngState: number;
  day: number;
  maxDays: number | null;
  durationMode: DurationMode;
  difficulty: DifficultyLevel;
  cityId: string;

  dirtyCash: number;
  cleanCash: number;
  debt: number;
  debtInterestRate: number;

  heat: number;
  suspicion: number;
  launderedToday: number;
  hustledToday: boolean;

  frontLevel: number;
  cargoLevel: number;

  inventory: Record<string, InventoryItem>;
  saturation: Record<string, Record<string, number>>;
  routeHeat: Record<string, number>;
  prices: Record<string, MarketPriceEntry>;

  bank: BankState;
  gang: GangState;
  rival: RivalState;
  rivals: CouncilRival[];
  council: CouncilState;

  activeRaid: RaidEncounter | null;
  activeTrial: LegalCase | null;
  gameOver: boolean;
  victory: boolean;
  endReasonAr: string;
  endReasonEn: string;

  logSeq: number;
  pagerLog: PagerMessage[];
}