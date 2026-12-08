import { SandboxPolicy } from '../src/engine/sandbox';
import {
  AutoVoteMode,
  CartelWarfareState,
  CouncilRival,
  CouncilState,
  DifficultyLevel,
  DurationMode,
  GameMode,
  GameState,
  GlobalBulkListing,
  GlobalMapEvent,
  SyndicateWorldState,
  VictoryGoalId,
  WholesaleListing,
} from '../src/engine/types';
import { RoomRole } from '../src/engine/roomGovernance';

export interface ChatMessage {
  id: string;
  sender: string;
  senderRank?: number;
  text: string;
  time: string;
}

export interface PlayerSlot {
  playerId: string;
  authTokenHash: string;
  authTokenExpiresAt: number;
  prevAuthTokenHash?: string;
  prevAuthTokenGraceUntil?: number;
  lastActionSeq?: number;
  lastIpHash?: string;
  socketId: string;
  connected: boolean;
  disconnectedAt: number | null;
  name: string;
  ready: boolean;
  autoVoteMode: AutoVoteMode;
  pendingTravel: { cityId: string; withBribe: boolean } | null;
  inTransit?: { cityId: string; daysLeft: number; withBribe: boolean; paidUpfront?: boolean } | null;
  inCustodyDaysLeft?: number;
  bribedRivals: string[];
  rivalRelations?: Record<string, number>;
  state: GameState;
}

export interface Room {
  code: string;
  hostPlayerId: string;
  adminPlayerIds: string[];
  isLocked: boolean;
  passwordSalt: string | null;
  passwordHash: string | null;
  kickedPlayerIds: string[];
  ipBanSalt?: string;
  kickedIpHashes?: string[];
  durationMode: DurationMode;
  difficulty: DifficultyLevel;
  gameMode?: GameMode;
  victoryGoal?: VictoryGoalId;
  sandbox: boolean;
  sandboxPolicy: SandboxPolicy;
  seed: number;
  prngState: number;
  day: number;
  sharedSaturation: GameState['saturation'];
  sharedThirst: Record<string, Record<string, number>>;
  sharedMarketControl?: GameState['marketControl'];
  sharedWholesaleListings: WholesaleListing[];
  sharedGlobalBulkListings?: GlobalBulkListing[];
  sharedMapEvents: GlobalMapEvent[];
  rivals: CouncilRival[];
  syndicateWorld?: SyndicateWorldState;
  warfare?: CartelWarfareState;
  council: CouncilState;
  electionVotes: Record<string, string>;
  electionTimer: ReturnType<typeof setTimeout> | null;
  chatMessages: ChatMessage[];
  players: Record<string, PlayerSlot>;
}

export type SerializedRoom = Omit<Room, 'electionTimer'>;

export interface PublicLeaderboardEntry {
  socketId: string;
  name: string;
  role: RoomRole;
  ready: boolean;
  gameOver: boolean;
  cityId: string;
  netWorth: number;
  rank: number;
  isSnitch: boolean;
  pendingCity: string | null;
}

export interface ElectionStatusPayload {
  pending: boolean;
  votedPlayerIds: string[];
  totalHumans: number;
  pendingNames: string[];
  disconnectedPendingNames: string[];
  deadlineTs: number | null;
}

export interface RoomUpdatePayload {
  code: string;
  hostPlayerId: string;
  adminPlayerIds: string[];
  isLocked: boolean;
  hasPassword: boolean;
  difficulty: DifficultyLevel;
  gameMode?: GameMode;
  sandbox: boolean;
  sandboxPolicy: SandboxPolicy;
  day: number;
  myPlayerId: string;
  myName: string;
  leaderboard: PublicLeaderboardEntry[];
  chatMessages: ChatMessage[];
  myState: GameState;
  myReady: boolean;
  myInTransitOrCustody: boolean;
  myPendingTravel: { cityId: string; withBribe: boolean } | null;
  myVoteSubmitted: boolean;
  electionStatus: ElectionStatusPayload;
}

export interface ServerStatusResponse {
  ok: true;
  version: string;
  sandboxSupported: true;
  persistence: 'postgres' | 'file';
  corsLocked: boolean;
  activeRooms: number;
}

export interface ReadinessResponse {
  ok: boolean;
  version: string;
  persistence: 'postgres' | 'file';
  storeLatencyMs: number;
  activeRooms: number;
  error?: string;
}
