export type Lang = 'ar' | 'en';

export type DurationMode = '30d' | '90d' | '180d' | '1y' | '5y' | '10y' | 'endless';

export type DifficultyLevel = 'easy' | 'medium' | 'hard' | 'legendary';

export type GameMode = 'tycoon' | 'domination';

export type VictoryGoalId =
  | 'open'
  | 'net_worth'
  | 'rank_apex'
  | 'monopoly_king'
  | 'godfather_hegemon'
  | 'custom';

export interface CustomVictoryConfig {
  /** Target Net Worth ($0 = disabled) */
  netWorthTarget: number;
  /** If true, a rival Don reaching netWorthTarget first defeats you */
  rivalsRace: boolean;
  /** Target Syndicate Rank (0 = disabled, 3..10 = active) */
  rankTarget: number;
  /** Target Local Monopolies >= 75% (0 = disabled, 1..12 = active) */
  monopoliesTarget: number;
  /** Target Category Locks (0 = disabled, 1..5 = active) */
  categoryLocksTarget: number;
  /** Target Offshore Vault Balance ($0 = disabled) */
  offshoreTarget: number;
  /** Must hold the Godfather Chair to claim victory */
  requireGodfather: boolean;
  /** Must hold $0 Debt to claim victory */
  requireDebtFree: boolean;
}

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

export type CityType =
  | 'local'
  | 'source'
  | 'luxury'
  | 'hub'
  | 'haven'
  | 'underworld';

export interface CityTraits {
  badgeAr: string;
  badgeEn: string;
  offshoreFeeDelta?: number;      // e.g. -0.02 in Dubai / Zurich / Cayman (min 2% wire fee)
  offshoreWithdrawDelta?: number; // e.g. -0.02 in Cayman (0% offshore repatriation!)
  launderCapMult?: number;        // e.g. 1.40 in Zurich, 1.25 in Cayman
  launderSuspMult?: number;       // e.g. 1.20 in London (+20% launder suspicion pressure)
  suspicionDecayMult?: number;    // e.g. 2.0 in Zurich (2x daily suspicion cooling)
  auditFineMult?: number;         // e.g. 1.35 in Zurich (harsher audit fine if caught)
  weaponBuyDiscount?: number;     // e.g. 0.15 in Marseille & Juarez (-15% weapons & ammo)
  weaponSellRate?: number;        // e.g. 0.65 in Marseille, 0.60 in Juarez (vs 55%)
  weaponRepairDiscount?: number;  // e.g. 0.25 in Juarez (-25% gun maintenance cost)
  bribeCostMult?: number;         // e.g. 0.80 in Istanbul (-20% customs bribe cost)
  routeHeatGainMult?: number;     // e.g. 1.35 in Istanbul (+35% route heat build)
  heatDecayBonus?: number;        // e.g. 1.5 in Marseille, 1.0 in Juarez
  volatilityMult?: number;        // e.g. 1.35 in Las Vegas (wilder daily swings)
  heavyAirportPenalty?: boolean;  // true for Schiphol & Hong Kong (>120w +16% customs)
}

export type MapEventKind =
  | 'festival_boom'
  | 'customs_strike'
  | 'dea_crackdown'
  | 'port_surplus'
  | 'shadow_amnesty';

export interface GlobalMapEvent {
  id: string;
  cityId: string;
  kind: MapEventKind;
  commodities?: string[];
  titleAr: string;
  titleEn: string;
  effectAr: string;
  effectEn: string;
  expiresDay: number;
}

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
  traits?: CityTraits;
}

export interface InventoryItem {
  qty: number;
  avgCost: number;
  purity?: number; // 1.00 = street standard, up to 1.38 = Tier 4 Syndicate quality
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

export type FrontOperatingMode = 'legit' | 'balanced' | 'skim';

export interface BankCreditLoan {
  id: string;
  principal: number;
  remainingBalance: number;
  dailyRate: number;
  termDays: number;
  startDay: number;
  dueDay: number;
  defaulted: boolean;
}

export type BorrowerTierId = 'merchant' | 'broker' | 'crew' | 'cartel';
export type DefaultLoanAction = 'enforce' | 'extend' | 'seize';
export type LendingAccountId = 'dirty' | 'clean' | 'checking' | 'offshore';
export type LendingFundingSource = 'local' | 'offshore';

export interface PlayerLoanContract {
  id: string;
  borrowerTier: BorrowerTierId;
  borrowerNameAr: string;
  borrowerNameEn: string;
  principal: number;
  interestRate: number;
  totalDue: number;
  termDays: number;
  startDay: number;
  dueDay: number;
  defaultRiskPct: number;
  status: 'active' | 'defaulted';
  extensionsUsed: number;
  /** Loan Shark Desk 2.0: Player-chosen destination account for loan repayments */
  repaymentDest?: LendingAccountId;
  /** Loan Shark Desk 2.0: Funding pool used to issue principal ('local' = Dirty->Clean->Checking, or 'offshore') */
  fundingSource?: LendingFundingSource;
}

export interface BankState {
  checking: number;
  offshore: number;
  offshoreUnlocked: boolean;
  lastOffshoreInterestDay?: number;
  cds: CDAccount[];
  bonds: BondHolding[];
  /** Custom formal Bank Credit Line loans backed by Legal Front */
  creditLoans?: BankCreditLoan[];
  /** Unpaid defaulted bank credit balance (blocks new credit & garnishes Checking) */
  bankLienAmount?: number;
  /** Active/defaulted player-issued underworld Loan Shark contracts */
  lendingContracts?: PlayerLoanContract[];
}

// === Cartel War Economy: Hierarchical Ranks, Armory & Ammo Depot ===
export type CombatRankId = 'soldiers' | 'sicarios' | 'militia' | 'specops';

export type RunnerRankId = 'mules' | 'couriers' | 'lieutenants' | 'capos';

export type WeaponId =
  | 'pistol_9mm'
  | 'shotgun_tac'
  | 'smg_mp5'
  | 'rifle_ak'
  | 'sniper_50'
  | 'hmg_m2'
  | 'rpg_7';

export interface WeaponStock {
  qty: number; // Guns stored in Armory
  ammo: number; // Magazines / shells / rockets stored in Ammo Depot
  condition: number; // 0..100% average maintenance quality
}

export interface GangState {
  // Synced totals kept for full backward compatibility across engine/assets/market
  runners: number;
  enforcers: number;
  runnerTier: number; // 1 to 4 (Distribution Division Doctrine)
  enforcerTier: number; // 1 to 4 (Paramilitary Division Doctrine)
  hasDriver: boolean;
  hasLawyer: boolean;
  loyalty: number;
  lightWeapons: number;
  mediumWeapons: number;
  heavyWeapons: number;
  hasSafeHouse: boolean;
  hasFakePassport: boolean;
  hasEscapeVehicle: boolean;

  // Hierarchical Syndicate Units & Infrastructure
  combatUnits?: Record<CombatRankId, number>;
  runnerUnits?: Record<RunnerRankId, number>;
  armoryLevel?: number; // 0 to 5 (Lv.1 to Lv.6)
  ammoDepotLevel?: number; // 0 to 5 (Lv.1 to Lv.6)
  arsenal?: Record<WeaponId, WeaponStock>;
}

export type AssetTypeId =
  | 'cannabis_estate'
  | 'pharma_diversion'
  | 'synthetic_lab'
  | 'poppy_complex'
  | 'cocaine_refinery'
  | 'fentanyl_microlab';

export type ProductionMethod =
  | 'dirty_dumping'
  | 'standard'
  | 'shell_cover'
  | 'overdrive';

export type InputContractType =
  | 'black_market'
  | 'standard'
  | 'shell_import';

export type ProductionPhysicsKind = 'agricultural' | 'chemical' | 'diversion';

export interface ProductionAsset {
  id: string;
  typeId: AssetTypeId;
  cityId: string;
  commodityId: string;
  tier: number; // 1 to 4
  method: ProductionMethod;
  methodCooldownUntil: number;
  inputContract: InputContractType;
  cycleProgress: number;
  retoolDaysLeft: number;
  storedQty: number;
  storedAvgCost: number;
  storedPurity: number;
  assetHeat: number; // 0 to 100
  garrison: number; // Total assigned Combat Units guarding this facility (synced sum of garrisonUnits)
  garrisonUnits?: Record<CombatRankId, number>; // Exact per-rank garrison breakdown
  mothballed: boolean;
  sealedDaysLeft: number; // > 0 if temporarily sealed after a raid
  investedCapEx: number; // Cumulative CapEx for 55% liquidation value
  ownerId?: string; // Actor-agnostic owner ('player', AI rival id, or online playerId)
}

export type MarketItemStatus = 'normal' | 'shortage' | 'crackdown' | 'surplus';

export interface MarketPriceEntry {
  price: number;
  prevPrice: number;
  saturation: number;
  thirst?: number; // 0 to 100 drought/scarcity meter
  trend: 'up' | 'down' | 'flat';
  stock: number;
  maxStock: number;
  demand: number;
  maxDemand: number;
  status: MarketItemStatus;
}

// === Living Economy (Golden Architecture) ===
export type CartelPricingPolicy = 'undercut' | 'balanced' | 'squeeze';

export interface MarketControlEntry {
  /** Actor-agnostic market share map (actorId -> 0..100, sum <= 100) */
  shares: Record<string, number>;
  /** Dominant controller (>= 50% share), or null if contested */
  controllerId: string | null;
}

export interface PhysicalSupplyProfile {
  /** 0.25 (Artisanal Baseline floor) to 1.45 (industrial boom) */
  supplyIndex: number;
  stockMult: number;
  priceMult: number;
  activeSites: number;
  disruptedSites: number;
}

export type WholesalePriceTier = 'undercut' | 'market' | 'premium';

export interface StashItemRules {
  /** Minimum net unit sell price required before Auto-Drip sells (undefined/0 = sell at any price) */
  dripMinPrice?: number;
  /** Target net unit sell price that triggers automated Peak Dump liquidation (undefined/0 = manual only) */
  autoPeakDumpPrice?: number;
  /** Units protected from regular Auto-Drip (Auto Peak Dump / manual Peak Dump / Withdraw can still use them) */
  reserveQty?: number;
  /** Agricultural safety net: ignore dripMinPrice/reserveQty and auto-sell if purity drops to <= 0.88x */
  spoilageGuard?: boolean;
}

export interface StashItem extends StashItemRules {
  qty: number;
  avgCost: number;
  purity: number;
  dripEnabled: boolean;
}

export interface CityStashHouse {
  cityId: string;
  level: number; // 1 to 3
  capacity: number; // weight units (350 -> 750 -> 1400)
  dailyUpkeep: number;
  items: Record<string, StashItem>;
  /** Heat Circuit Breaker: pause all automated Drip & Auto Peak Dump in this stash when player Heat >= this % */
  maxHeatPause?: number;
  ownerId?: string; // Actor-agnostic owner ('player', AI rival id, or online playerId)
}

export interface WholesaleListing {
  id: string;
  cityId: string;
  commodityId: string;
  sellerId: string; // 'player', online playerId, or rival id
  sellerNameAr: string;
  sellerNameEn: string;
  isHuman: boolean;
  qty: number;
  unitPrice: number;
  origAvgCost?: number;
  priceTier: WholesalePriceTier;
  purity: number;
  createdDay: number;
  expiresDay: number;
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
  // Dynamic proportional Fall Guy scaling
  fallGuyCost?: number;
  fallGuyCount?: number;
  fallGuyMinRank?: number; // 1 = any, 2 = mid+, 3 = senior officer (or fallback squad)
  fallGuyAltCount?: number; // Alternative mid-rank squad size for FBI if no senior officers
  fallGuyLoyaltyHit?: number;
}

export interface LegalCase {
  agency: 'police' | 'fbi';
  caseStrength: number;
  bailCost: number;
  pleaFine: number;
  defenseLegalFee: number;
  acquittalChance: number;
  defenseWinChance: number;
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
  relation: number;
  bribedForElection: boolean;
  lastActionAr: string;
  lastActionEn: string;
  // Physical Market Maker metadata
  homeCityId?: string;
  specialtyCommodities?: string[];
  marketPower?: number; // Scales with difficulty
  disruptedDaysLeft?: number; // Halts supply convoys after FBI raid / sabotage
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

// === Phase 5 (Black Ledger 2.0): Godfather Council 2.0 Expanded Decrees & Legitimacy ===
export type ExpandedCouncilDecreeKind =
  | 'market_embargo'
  | 'price_floor'
  | 'precursor_quota'
  | 'customs_corridor'
  | 'pax_mafiosa'
  | 'council_sanction';

export interface ActiveCouncilDecree {
  id: string;
  kind: ExpandedCouncilDecreeKind;
  issuedBy: string;
  issuedDay: number;
  expiresDay: number;
  cityId?: string;
  commodityId?: string;
  category?: CommodityCategory;
  targetRivalId?: string;
  titleAr: string;
  titleEn: string;
}

export interface ExpandedDecreePayload {
  cityId?: string;
  commodityId?: string;
  category?: CommodityCategory;
  targetRivalId?: string;
}

export type AutoVoteMode = 'manual' | 'self' | 'random';

// === Phase 2 (Black Ledger 2.0): Actor-Agnostic Syndicate Entities & Rising Crews ===
export type SyndicateTier = 'don' | 'rising';

export interface SyndicateActor {
  id: string;
  nameAr: string;
  nameEn: string;
  roleAr: string;
  roleEn: string;
  archetype: RivalArchetype;
  tier: SyndicateTier;
  isHuman: boolean;
  cityId: string;
  homeCityId: string;
  specialtyCommodities: string[];
  cash: number;
  netWorth: number;
  firepower: number;
  enforcers: number;
  loyalty: number;
  underworldScore: number;
  influence: number;
  relation: number;
  bribedForElection: boolean;
  disruptedDaysLeft: number;
  assets: ProductionAsset[];
  bankruptDays: number;
  foundedDay: number;
  joinedCommissionDay?: number;
  /** 14-day Blood Law protection upon joining the Commission */
  commissionGraceUntilDay?: number;
  /** Patronage / Vassalage tracking ('player', another Don id, or null) */
  sponsorId?: string | null;
  sponsorLoyalty?: number;
  ambition?: number;
  tributeRate?: number;
  /** 15-day cooldown after a rejected Commission membership petition */
  nextPetitionDay?: number;
  lastActionAr: string;
  lastActionEn: string;
}

export interface FallenSyndicate {
  id: string;
  nameAr: string;
  nameEn: string;
  archetype: RivalArchetype;
  homeCityId: string;
  eliminatedDay: number;
  reasonAr: string;
  reasonEn: string;
}

export interface CommissionPetition {
  id: string;
  crewId: string;
  crewNameAr: string;
  crewNameEn: string;
  proposedDay: number;
  expiresDay: number;
  requiredVotes: number;
  totalVoters: number;
  playerVote?: 'approve' | 'reject' | null;
}

// === Phase 4 (Black Ledger 2.0): Cartel Warfare, Casus Belli & Rational Blood Feuds ===
export type FacilityRaidMode = 'smash_grab' | 'loot_burn';

export type RivalWarResponse = 'vendetta' | 'asymmetric' | 'concede';

export interface CartelWar {
  id: string;
  actorA: string;
  actorB: string;
  startedDay: number;
  expiresDay: number;
  aggressorId: string;
  casualtiesA: number;
  casualtiesB: number;
  lastStrikeDay?: number;
}

export interface CasusBelliRecord {
  id: string;
  victimId: string;
  againstId: string;
  reasonAr: string;
  reasonEn: string;
  createdDay: number;
  expiresDay: number;
  consumed: boolean;
}

export interface RivalUltimatum {
  id: string;
  fromRivalId: string;
  fromNameAr: string;
  fromNameEn: string;
  cityId: string;
  demandCash: number;
  issuedDay: number;
  deadlineDay: number;
  reasonAr: string;
  reasonEn: string;
}

export interface CartelWarfareState {
  activeWars: CartelWar[];
  grievances: CasusBelliRecord[];
  pendingUltimatum: RivalUltimatum | null;
  /** Cooldown day for kinetic raid operations (1 op per 2 days) */
  raidCooldownUntil: number;
  /** Automatic 15-day Commission Sanction when breaking Blood Law Grace Period */
  sanctionedUntilDay: number;
  /** Total syndicates eliminated during this run */
  eliminatedCount: number;
}

export interface SyndicateWorldState {
  /** Normalized O(1) Commission Don actors keyed by actorId (MMO & 10+ player ready) */
  dons: Record<string, SyndicateActor>;
  /** Active street crews competing to satisfy Minimum Don Requirements */
  risingCrews: Record<string, SyndicateActor>;
  /** Compact read-only archive of eliminated/bankrupt syndicates (prevents roster bloat) */
  fallenSyndicates: FallenSyndicate[];
  /** Pending strict-majority (>50%) Commission admission vote */
  pendingPetition: CommissionPetition | null;
  /** IDs consumed from RESERVE_SYNDICATES */
  usedReserveIds: string[];
}

export interface PublicActorSummary {
  id: string;
  nameAr: string;
  nameEn: string;
  isHuman: boolean;
  tier: SyndicateTier;
  cityId: string;
  netWorth: number;
  firepower: number;
  enforcers: number;
  assetCount: number;
  underworldScore: number;
  influence: number;
  inCommissionGrace: boolean;
  sponsorId: string | null;
}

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
  candidates?: ElectionCandidate[];
  autoVoteMode?: AutoVoteMode;
  electionDeadlineTs?: number | null;
  /** Phase 5: Godfather Legitimacy (0..100). Falling <= 20 with 4+ hostile Dons triggers an Emergency Coup! */
  legitimacy?: number;
  /** Phase 5: Max 2 concurrent active Council 2.0 Decrees */
  activeDecrees?: ActiveCouncilDecree[];
}

export interface ReputationEvent {
  id: string;
  day: number;
  delta: number;
  reasonAr: string;
  reasonEn: string;
}

export interface ReputationState {
  rp: number;
  rank: number; // 1..10
  peakRank: number;
  tradeRpDay: number;
  tradeRpToday: number;
  milestones: string[];
  snitchUntilDay: number;
  eventSeq?: number;
  history: ReputationEvent[];
}

export interface LoanSharkState {
  loansTaken: number;       // Escalation tier while debt > 0 (resets to 0 when debt === 0)
  lastLoanDay: number;      // Day of last Loan Shark borrow (0 = never)
  collectorDueDay: number;  // Day when Debt Collectors strike if Loan Shark debt remains unpaid (0 = inactive)
  timesCollected: number;   // Historical collector visits
}

export type LedgerCategory = 'finance' | 'trade' | 'gang' | 'empire';

export type LedgerFactorUnit = '$' | '%' | 'x' | 'u' | 'd' | 'rp' | 'pts';

export interface LedgerFactor {
  /** Compact i18n key translated in UI to keep Socket.IO & Save payloads lightweight */
  code: string;
  /** Numeric value for this factor */
  val: number;
  /** Display unit */
  unit?: LedgerFactorUnit;
  /** Semantic color hint */
  tone?: 'pos' | 'neg' | 'warn' | 'info';
}

export interface LedgerEntry {
  id: string;
  day: number;
  category: LedgerCategory;
  kind: string;
  cityId?: string;
  titleAr: string;
  titleEn: string;
  detailAr?: string;
  detailEn?: string;
  cashDelta?: number;
  debtDelta?: number;
  profit?: number;
  itemId?: string;
  qty?: number;
  unitPrice?: number;
  severity?: 'neutral' | 'positive' | 'warn' | 'danger';
  /** Ledger v2: structured cause-and-effect factors & non-cash deltas (optional for legacy saves) */
  factors?: LedgerFactor[];
  heatDelta?: number;
  suspicionDelta?: number;
  loyaltyDelta?: number;
  rpDelta?: number;
}

export interface DailyLedgerSnapshot {
  day: number;
  cityId: string;
  layingLow?: boolean;
  inTransit?: boolean;
  dirtyCash: number;
  cleanCash: number;
  bankTotal: number;
  debt: number;
  netWorth: number;
  heat: number;
  suspicion: number;
  loyalty: number;
  rp: number;
  cashStart: number;
  cashEnd: number;
  cashDelta: number;
  netWorthStart: number;
  netWorthDelta: number;
  debtDelta: number;
  heatStart: number;
  heatDelta: number;
  suspicionDelta: number;
  loyaltyDelta: number;
  rpDelta: number;
  cashFactors: LedgerFactor[];
  heatFactors: LedgerFactor[];
  riskFlags?: string[];
}

export interface LedgerLifetimeStats {
  totalTradeRevenue: number;
  totalTradeCost: number;
  totalRealizedProfit: number;
  totalUpkeepPaid: number;
  totalTravelFares?: number;
  totalPassiveIncome: number;
  totalInterestAccrued: number;
  totalBankYield: number;
  totalLaunderFees: number;
  totalFinesAndBribes: number;
  totalLoansBorrowed: number;
  totalDebtPaid: number;
  totalCargoDumpedUnits: number;
  totalGangSpend: number;
  totalFightersLost: number;
  totalWeaponsLost: number;
  totalAmmoSpent: number;
  firefightsWon: number;
  firefightsLost: number;
}

export interface LedgerState {
  seq: number;
  entries: LedgerEntry[];
  stats: LedgerLifetimeStats;
  /** Ledger v2: compact day-by-day Opening->Closing bridge snapshots (max 90 days) */
  dailySnapshots?: DailyLedgerSnapshot[];
}

export interface HeatOpsState {
  layingLowDaysLeft: number;      // > 0 while hiding day-by-day in Safe House
  goDarkImmediateDropped?: number; // Exact instant Heat dropped when Go Dark started (ENG-21)
  goDarkCooldownUntil: number;    // Day when Go Dark is available again
  goDarkUseCount?: number;        // Repeat Go Dark uses within burnout window (anti-spam)
  lastGoDarkDay?: number;         // Last day Go Dark was activated
  dossierCooldownUntil: number;   // Day when Burn Dossier is available again
  dossierBurnCount: number;       // Recent burns within escalation window
  lastDossierBurnDay: number;     // Last day Burn Dossier was used
  scapegoatCooldownUntil: number; // Day when Preemptive Scapegoat is available again
}

// === 3-Pillar Security & Perception Architecture ===

export type WantedStars = 0 | 1 | 2 | 3 | 4 | 5;
export type LeverageTier = 1 | 2 | 3;
export type LawAgencyId = 'local_pd' | 'customs_dea' | 'fbi' | 'interpol';
export type LawPerkId = 'wiretap' | 'fixer' | 'iron_nerve';
export type BlackmailMode = 'expunge' | 'compromise';
export type MoleManageAction = 'cover_tracks' | 'cut_loose';

export interface LeverageFile {
  id: string;
  agency: LawAgencyId;
  tier: LeverageTier;
  acquiredDay: number;
  labelAr: string;
  labelEn: string;
}

export interface CompromisedOfficial {
  agency: LawAgencyId;
  untilDay: number;
  strength: number; // 0.05..0.55 suppression factor
  /** Mole Network 2.0 Living Espionage telemetry (optional for legacy .blsave compatibility) */
  codenameAr?: string;
  codenameEn?: string;
  roleAr?: string;
  roleEn?: string;
  recruitedDay?: number;
  exposure?: number; // 0..100 Internal Affairs suspicion
  savesCount?: number; // Verified mathematical intercepts (raids/customs)
  favorCooldownUntil?: number;
  lastReportDay?: number;
  lastReportAr?: string;
  lastReportEn?: string;
}

export interface WantedState {
  /** Institutional Wanted Points (0..2500 escalating curve) -> derives 0★..5★ */
  points: number;
  /** Identification Gate: only true after an actual arrest/identification */
  identified: boolean;
  /** Total times actually arrested */
  timesArrested: number;
  /** Consecutive calm days (Heat <= 20%) driving slow Cold-Case Decay */
  calmStreakDays: number;
  /** Temporary Post-Firefight tactical Heat floor (0 when calm; clears in 2-3 days) */
  aftermathFloor: number;
  /** Remaining days on temporary Post-Firefight Aftermath floor */
  aftermathDaysLeft: number;
  /** Collected Kompromat/Blackmail files for Law Enforcement Hub */
  leverageFiles: LeverageFile[];
  /** Currently compromised officials suppressing agency pressure */
  compromisedOfficials: CompromisedOfficial[];
  /** Law Enforcement Perks (Phase 2) */
  hasWiretapNetwork?: boolean;
  hasMediaFixer?: boolean;
  hasIronNerve?: boolean;
  /** Countermeasure Cooldowns (Phase 2) */
  intelCooldownUntil?: number;
  blackmailCooldownUntil?: number;
  threatCooldownUntil?: number;
  /** Mole Network 2.0: Active Customs & DEA backdoor corridor expiry day */
  moleCustomsCorridorUntilDay?: number;
}

export type UnderworldAlignmentTier =
  | 'infamy_5'
  | 'infamy_4'
  | 'infamy_3'
  | 'infamy_2'
  | 'infamy_1'
  | 'neutral'
  | 'honor_1'
  | 'honor_2'
  | 'honor_3'
  | 'honor_4'
  | 'honor_5';

export interface UnderworldRepEvent {
  id: string;
  day: number;
  delta: number;
  reasonAr: string;
  reasonEn: string;
}

export interface UnderworldRepState {
  /** Bipolar underworld standing: -1500 (The Infamous) to 0 (Unmarked) to +1500 (The Untouchable) */
  score: number;
  eventSeq?: number;
  history: UnderworldRepEvent[];
  /** Cooldown day for Underworld Tribute / Blood Statement washing */
  washCooldownUntil?: number;
  /** Cooldown day for direct Mafia Family diplomacy (Gift / Extort) */
  familyActionCooldownUntil?: number;
}

// === Phase 3: Cartel Bulk Market (Container Tenders & Armed Convoys) ===

export type BulkTenderKind = 'buy_container' | 'sell_contract';

export interface BulkTender {
  id: string;
  kind: BulkTenderKind;
  commodityId: string;
  cityId: string;
  qty: number;
  unitPrice: number;
  vipOnly: boolean;
  minRank: number;
  recommendedEscortFp: number;
  baseRiskPct: number;
  expiresDay: number;
  sponsorNameAr: string;
  sponsorNameEn: string;
}

export type GlobalBulkOrderSide = 'sell' | 'buy';

export interface GlobalBulkListing {
  id: string;
  originCityId: string;
  commodityId: string;
  sellerId: string;
  sellerNameAr: string;
  sellerNameEn: string;
  isHuman: boolean;
  /** Cartel Bulk 2.0: 'sell' (default for legacy saves) or 'buy' (Escrow-backed Buy Order) */
  side?: GlobalBulkOrderSide;
  qty: number;
  unitPrice: number;
  origAvgCost?: number;
  /** Locked escrow cash for Buy Orders (refunded 100% upon Cancel or Expiry) */
  escrowCash?: number;
  /** True when posted with explicit custom dollar pricing */
  customPrice?: boolean;
  priceTier: WholesalePriceTier;
  purity: number;
  useEscort: boolean;
  escortFeePaid: number;
  lockedRiskPct: number;
  createdDay: number;
  expiresDay: number;
}

export interface BulkMarketState {
  tenders: BulkTender[];
  /** Supply-and-demand Global Cartel Bulk listings (5d board, zero instant money-printer) */
  globalListings?: GlobalBulkListing[];
  lastRefreshDay: number;
  completedCount: number;
  /** Anti-exploit cooldown for manual broker refresh (2d) */
  manualRefreshCooldownUntil?: number;
  /** Anti-exploit daily bulk contract quota tracking (max 2/day) */
  dailyExecutedDay?: number;
  dailyExecutedCount?: number;
}

export interface GameState {
  seed: number;
  prngState: number;
  day: number;
  maxDays: number | null;
  durationMode: DurationMode;
  difficulty: DifficultyLevel;
  gameMode?: GameMode;
  victoryGoal?: VictoryGoalId;
  customVictory?: CustomVictoryConfig;
  cityId: string;

  dirtyCash: number;
  cleanCash: number;
  debt: number;
  debtInterestRate: number;

  heat: number;
  suspicion: number;
  launderedToday: number;
  bankDepositedToday?: number;
  bankWithdrawnToday?: number;
  offshoreWithdrawnToday?: number;
  /** Units bought from street/hoarded today (prevents same-day street-to-Bulk export flip) */
  streetBoughtToday?: Record<string, number>;
  hustledToday: boolean;
  raidImmunityUntilDay?: number;
  policeRaidImmunityUntilDay?: number;

  frontLevel: number;
  /** Legal Front operating posture: legit (safe/cool), balanced, or skim (+35% cap, +60% income, +2.5% susp/d) */
  frontMode?: FrontOperatingMode;
  cargoLevel: number;

  inventory: Record<string, InventoryItem>;
  saturation: Record<string, Record<string, number>>;
  thirst?: Record<string, Record<string, number>>; // cityId -> commodityId -> 0..100
  routeHeat: Record<string, number>;
  prices: Record<string, MarketPriceEntry>;

  // Living Economy State
  stashHouses?: Record<string, CityStashHouse>;
  wholesaleListings?: WholesaleListing[];
  cartelPolicy?: CartelPricingPolicy;
  /** Per-city policy override so you can Undercut in one hub while Squeezing a Monopoly in another */
  cityCartelPolicies?: Record<string, CartelPricingPolicy>;
  /** Actor-agnostic City x Commodity Market Share & Monopoly control (cityId -> commodityId -> entry) */
  marketControl?: Record<string, Record<string, MarketControlEntry>>;
  precursors?: number; // Chemical precursor drums for synthetic/refinery labs

  bank: BankState;
  gang: GangState;
  assets: ProductionAsset[];
  rival: RivalState;
  rivals: CouncilRival[];
  syndicateWorld?: SyndicateWorldState;
  warfare?: CartelWarfareState;
  council: CouncilState;
  reputation?: ReputationState;
  loanShark?: LoanSharkState;
  ledger?: LedgerState;
  heatOps?: HeatOpsState;
  wanted?: WantedState;
  underworldRep?: UnderworldRepState;
  bulkMarket?: BulkMarketState;
  mapEvents?: GlobalMapEvent[];

  activeRaid: RaidEncounter | null;
  activeTrial: LegalCase | null;
  gameOver: boolean;
  victory: boolean;
  endReasonAr: string;
  endReasonEn: string;

  logSeq: number;
  pagerLog: PagerMessage[];
}