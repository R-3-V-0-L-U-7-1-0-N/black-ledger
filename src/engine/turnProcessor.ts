/**
 * Turn Processor & Player Actions Engine Facade (Phase 1D Part 3B — L3/L4 Complete).
 * Preserves 100% backward compatibility for all 62 importing modules while delegating
 * state initialization/bankruptcy to `turnCore.ts`, street & upgrade actions to `streetActions.ts`,
 * gang/armory actions to `gangActions.ts`, and the daily progression pipeline to `dayAdvancer.ts`.
 */

export {
  TURN_CORE_CONSTANTS,
  appendLog,
  calculateNetWorth,
  checkBankruptcy,
  computeTradeHeatGain,
  createInitialState,
  isBankrupt,
  spendCash,
  surrenderGame,
} from './turnCore';

export {
  STREET_ACTION_CONSTANTS,
  buyCommodity,
  doStreetHustle,
  downgradeCargo,
  downgradeFront,
  dumpCargo,
  getCargoDowngradeStatus,
  getFrontDowngradeStatus,
  launderMoney,
  payDebt,
  sellCommodity,
  takeEmergencyLoan,
  upgradeCargo,
  upgradeFront,
} from './streetActions';

export {
  GANG_ACTION_CONSTANTS,
  gangAction,
  getAmmoDepotDowngradeStatus,
  getArmoryDowngradeStatus,
} from './gangActions';
export type { GangActionType } from './gangActions';

export { DAY_ADVANCER_CONSTANTS, advanceDays } from './dayAdvancer';
