/**
 * Cartel Warfare Engine Facade (Phase 1D Part 2 — L3/L4 Modularized).
 * Preserves 100% backward compatibility for all 15 importing modules while delegating
 * core rules/elimination to `warfareCore.ts`, kinetic operations to `warfareOperations.ts`,
 * and daily warfare simulation to `warfareTick.ts`.
 */

export {
  WARFARE_CONFIG,
  WARFARE_CONSTANTS,
  applyKineticAmmoWear,
  applyWarfareUnderworldStanding,
  canRaidFacilityLocally,
  createInitialWarfareState,
  eliminateSyndicateDon,
  evaluateRivalWarResponse,
  hasValidCasusBelli,
  isAtWar,
  isCommissionSanctioned,
  normalizeWarfareState,
  spendWarFunds,
} from './warfareCore';

export {
  demandSyndicateCapitulation,
  executeStrongholdElimination,
  getStrongholdStrikePreview,
  negotiateWarTruce,
  raidRivalFacility,
  respondToUltimatum,
} from './warfareOperations';
export type { StrongholdStrikePreview } from './warfareOperations';

export { processDailyWarfareTick } from './warfareTick';
