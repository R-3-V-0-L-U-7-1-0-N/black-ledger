export type RoomRole = 'host' | 'admin' | 'member';

export interface RoomGovernanceState {
  hostPlayerId: string;
  adminPlayerIds: string[];
  isLocked: boolean;
  hasPassword: boolean;
  kickedPlayerIds: string[];
}

export interface RoomMemberRef {
  playerId: string;
  connected: boolean;
}

const MAX_KICKED_IDS = 100;

export function normalizeAdminIds(
  hostPlayerId: string,
  adminPlayerIds: string[] | undefined,
  existingPlayerIds?: Iterable<string>
): string[] {
  const validSet = existingPlayerIds ? new Set(existingPlayerIds) : null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of adminPlayerIds || []) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (!id || id === hostPlayerId || seen.has(id)) continue;
    if (validSet && !validSet.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function normalizeKickedIds(kickedPlayerIds: string[] | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of kickedPlayerIds || []) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out.slice(-MAX_KICKED_IDS);
}

export function getPlayerRole(
  gov: Pick<RoomGovernanceState, 'hostPlayerId' | 'adminPlayerIds'>,
  playerId: string
): RoomRole {
  if (!playerId) return 'member';
  if (gov.hostPlayerId === playerId) return 'host';
  if ((gov.adminPlayerIds || []).includes(playerId)) return 'admin';
  return 'member';
}

export function isRoomManager(
  gov: Pick<RoomGovernanceState, 'hostPlayerId' | 'adminPlayerIds'>,
  playerId: string
): boolean {
  const role = getPlayerRole(gov, playerId);
  return role === 'host' || role === 'admin';
}

export function canToggleRoomLock(
  gov: Pick<RoomGovernanceState, 'hostPlayerId' | 'adminPlayerIds'>,
  actorId: string
): boolean {
  return isRoomManager(gov, actorId);
}

export function canSetRoomPassword(
  gov: Pick<RoomGovernanceState, 'hostPlayerId' | 'adminPlayerIds'>,
  actorId: string
): boolean {
  return isRoomManager(gov, actorId);
}

export function canKickTarget(
  gov: Pick<RoomGovernanceState, 'hostPlayerId' | 'adminPlayerIds'>,
  actorId: string,
  targetId: string
): boolean {
  if (!actorId || !targetId || actorId === targetId) return false;
  const actorRole = getPlayerRole(gov, actorId);
  if (actorRole === 'host') return true;
  if (actorRole === 'admin') return targetId !== gov.hostPlayerId;
  return false;
}

export function canPromoteAdmin(
  gov: Pick<RoomGovernanceState, 'hostPlayerId' | 'adminPlayerIds'>,
  actorId: string,
  targetId: string
): boolean {
  if (!actorId || !targetId || actorId === targetId) return false;
  if (gov.hostPlayerId !== actorId) return false;
  if (targetId === gov.hostPlayerId) return false;
  return !(gov.adminPlayerIds || []).includes(targetId);
}

export function canDemoteAdmin(
  gov: Pick<RoomGovernanceState, 'hostPlayerId' | 'adminPlayerIds'>,
  actorId: string,
  targetId: string
): boolean {
  if (!actorId || !targetId || actorId === targetId) return false;
  if (gov.hostPlayerId !== actorId) return false;
  return (gov.adminPlayerIds || []).includes(targetId);
}

export function canTransferHost(
  gov: Pick<RoomGovernanceState, 'hostPlayerId' | 'adminPlayerIds'>,
  actorId: string,
  targetId: string
): boolean {
  if (!actorId || !targetId || actorId === targetId) return false;
  return gov.hostPlayerId === actorId;
}

export function applyPromoteAdmin(
  gov: RoomGovernanceState,
  actorId: string,
  targetId: string,
  existingPlayerIds: Iterable<string>
): RoomGovernanceState | null {
  const existing = new Set(existingPlayerIds);
  if (!existing.has(targetId) || !canPromoteAdmin(gov, actorId, targetId)) {
    return null;
  }
  return {
    ...gov,
    adminPlayerIds: normalizeAdminIds(
      gov.hostPlayerId,
      [...gov.adminPlayerIds, targetId],
      existing
    ),
  };
}

export function applyDemoteAdmin(
  gov: RoomGovernanceState,
  actorId: string,
  targetId: string,
  existingPlayerIds: Iterable<string>
): RoomGovernanceState | null {
  const existing = new Set(existingPlayerIds);
  if (!canDemoteAdmin(gov, actorId, targetId)) {
    return null;
  }
  return {
    ...gov,
    adminPlayerIds: normalizeAdminIds(
      gov.hostPlayerId,
      gov.adminPlayerIds.filter((id) => id !== targetId),
      existing
    ),
  };
}

export function applyTransferHost(
  gov: RoomGovernanceState,
  actorId: string,
  targetId: string,
  existingPlayerIds: Iterable<string>
): RoomGovernanceState | null {
  const existing = new Set(existingPlayerIds);
  if (!existing.has(targetId) || !canTransferHost(gov, actorId, targetId)) {
    return null;
  }
  const prevHost = gov.hostPlayerId;
  const nextAdmins = normalizeAdminIds(
    targetId,
    [...gov.adminPlayerIds.filter((id) => id !== targetId), prevHost],
    existing
  );
  return {
    ...gov,
    hostPlayerId: targetId,
    adminPlayerIds: nextAdmins,
  };
}

export function applyKickPlayer(
  gov: RoomGovernanceState,
  actorId: string,
  targetId: string,
  existingPlayerIds: Iterable<string>
): RoomGovernanceState | null {
  const existing = new Set(existingPlayerIds);
  if (!existing.has(targetId) || !canKickTarget(gov, actorId, targetId)) {
    return null;
  }
  existing.delete(targetId);
  return {
    ...gov,
    adminPlayerIds: normalizeAdminIds(
      gov.hostPlayerId,
      gov.adminPlayerIds.filter((id) => id !== targetId),
      existing
    ),
    kickedPlayerIds: normalizeKickedIds([...gov.kickedPlayerIds, targetId]),
  };
}

export function applyToggleRoomLock(
  gov: RoomGovernanceState,
  actorId: string
): RoomGovernanceState | null {
  if (!canToggleRoomLock(gov, actorId)) return null;
  return {
    ...gov,
    isLocked: !gov.isLocked,
  };
}

export function pickSuccessorHost(
  gov: Pick<RoomGovernanceState, 'hostPlayerId' | 'adminPlayerIds'>,
  remainingPlayers: RoomMemberRef[]
): string {
  if (remainingPlayers.length === 0) return '';
  const admins = new Set(gov.adminPlayerIds || []);
  const onlineAdmin = remainingPlayers.find((p) => p.connected && admins.has(p.playerId));
  if (onlineAdmin) return onlineAdmin.playerId;
  const onlineAny = remainingPlayers.find((p) => p.connected);
  if (onlineAny) return onlineAny.playerId;
  const offlineAdmin = remainingPlayers.find((p) => admins.has(p.playerId));
  if (offlineAdmin) return offlineAdmin.playerId;
  return remainingPlayers[0].playerId;
}
