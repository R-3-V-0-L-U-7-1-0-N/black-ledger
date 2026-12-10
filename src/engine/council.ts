/**
 * Mafia Council & Elections Engine Facade (Phase 1D Part 1 — L3/L4 Modularized).
 * Breaks the legacy `council.ts <-> turnProcessor.ts` circular dependency completely while
 * preserving 100% backward compatibility for all 18 importing modules.
 */

export {
  COUNCIL_CONSTANTS,
  ELECTION_CYCLE_DAYS,
  ELECTION_WINDOW_SECONDS,
  appendCouncilLog,
  castElectionVote,
  createInitialCouncil,
  createInitialRivals,
  getRivalGrowthTaper,
  lobbyRival,
  pickAutoVoteTarget,
  processRivalsAndCouncilTurn,
  resolveMultiplayerElection,
  setAutoVoteMode,
  spendCouncilCash,
} from './councilRivals';

export {
  issueExpandedCouncilDecree,
  issueGodfatherDecree,
} from './councilActions';
