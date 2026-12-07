/**
 * Combat, Raid & Legal Trial Engine Facade (Phase 1B Part 2 — L3/L4 Modularized).
 * Preserves 100% backward compatibility for all 31 importing modules while delegating
 * core deployment/attrition to `combatCore.ts`, raid outcomes to `raidResolution.ts`,
 * and legal trial outcomes to `trialResolution.ts`.
 */

export {
  COMBAT_CONSTANTS,
  computeCombatDeployment,
  computeFallGuySettlementCost,
  createRaidEncounter,
  evaluateFallGuy,
  getActiveFirepower,
  getEscapeChance,
  getTotalLiquidFunds,
  spendCashOrChecking,
  splitCashOrDebt,
  trimExcessInventoryToCapacity,
} from './combatCore';
export type { CombatDeployment, FallGuyAssessment, WeaponAssignment } from './combatCore';

export { resolveRaidChoice } from './raidResolution';
export type { RaidResolutionResult } from './raidResolution';

export { resolveTrialChoice } from './trialResolution';
export type { TrialResolutionResult } from './trialResolution';
