/**
 * Living Economy Engine Facade (Phase 1C Part 2B — L3/L4 Modularized).
 * Preserves 100% backward compatibility for all 38 importing modules while delegating
 * core constants/helpers to `economyCore.ts`, player actions to `economyActions.ts`,
 * and daily world simulation to `economyTick.ts`.
 */

export {
  AGRICULTURAL_COMMODITIES,
  CARTEL_POLICY_CONFIG,
  DIFFICULTY_MARKET_MAKER_MULT,
  ECONOMY_CONSTANTS,
  PRECURSOR_HUB_PRICES,
  STASH_HOUSE_TIERS,
  STASH_ORDER_CONSTANTS,
  VALID_CARTEL_POLICIES,
  WHOLESALE_TIER_MULT,
  adjustCityThirst,
  capWholesaleListings,
  getAssetPhysicsKind,
  getPrecursorCityPrice,
  getPrecursorsPerBatch,
  getStashOpenOrUpgradeCost,
  getStashUsedWeight,
  mergeWeightedLot,
  preserveStashItemRules,
} from './economyCore';

export {
  buyPrecursors,
  buyWholesaleListing,
  cancelWholesaleListing,
  depositCargoToStash,
  downgradeOrCloseStashHouse,
  getStashDowngradeInfo,
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
  postWholesaleListing,
  sabotageRivalSupply,
  sellPrecursors,
  setCartelPolicy,
  setStashHeatBreaker,
  setStashItemRules,
  toggleStashDrip,
  withdrawStashToCargo,
} from './economyActions';

export {
  createInitialMarketMakerListings,
  estimateStashUnitPrice,
  getStashMarketPrice,
  processLivingEconomyTick,
} from './economyTick';
