import { describe, expect, it } from 'vitest';
import {
  RoomGovernanceState,
  applyDemoteAdmin,
  applyKickPlayer,
  applyPromoteAdmin,
  applyToggleRoomLock,
  applyTransferHost,
  canKickTarget,
  canSetRoomPassword,
  getPlayerRole,
  isRoomManager,
  pickSuccessorHost,
} from '../roomGovernance';
import { advanceDays, createInitialState } from '../turnProcessor';

describe('Audit Batch 2 — Online Room Governance (Host, Admin, Kick, Lock, Transfer) & Transit Guard', () => {
  const baseGov: RoomGovernanceState = {
    hostPlayerId: 'host-1',
    adminPlayerIds: [],
    isLocked: false,
    hasPassword: false,
    kickedPlayerIds: [],
  };
  const members = ['host-1', 'admin-2', 'member-3', 'member-4'];

  it('promotes/demotes Admins (Host-only) and grants Admins full management privileges except touching Host', () => {
    expect(applyPromoteAdmin(baseGov, 'member-3', 'admin-2', members)).toBeNull();

    const withAdmin = applyPromoteAdmin(baseGov, 'host-1', 'admin-2', members);
    expect(withAdmin).not.toBeNull();
    expect(getPlayerRole(withAdmin!, 'host-1')).toBe('host');
    expect(getPlayerRole(withAdmin!, 'admin-2')).toBe('admin');
    expect(getPlayerRole(withAdmin!, 'member-3')).toBe('member');
    expect(isRoomManager(withAdmin!, 'admin-2')).toBe(true);
    expect(canSetRoomPassword(withAdmin!, 'admin-2')).toBe(true);

    const lockedByAdmin = applyToggleRoomLock(withAdmin!, 'admin-2');
    expect(lockedByAdmin?.isLocked).toBe(true);
    expect(canKickTarget(withAdmin!, 'admin-2', 'member-3')).toBe(true);
    expect(canKickTarget(withAdmin!, 'admin-2', 'host-1')).toBe(false);
    expect(applyKickPlayer(withAdmin!, 'admin-2', 'host-1', members)).toBeNull();
    expect(applyPromoteAdmin(withAdmin!, 'admin-2', 'member-3', members)).toBeNull();
    expect(applyDemoteAdmin(withAdmin!, 'admin-2', 'admin-2', members)).toBeNull();

    const demoted = applyDemoteAdmin(withAdmin!, 'host-1', 'admin-2', members);
    expect(demoted?.adminPlayerIds).toEqual([]);
    expect(isRoomManager(demoted!, 'admin-2')).toBe(false);
  });

  it('enforces Kick Player ban list, Host Transfer (preserving previous Host as Admin), and Admin-first Host succession', () => {
    const withAdmin = applyPromoteAdmin(baseGov, 'host-1', 'admin-2', members)!;

    const afterKick = applyKickPlayer(withAdmin, 'admin-2', 'member-4', members)!;
    expect(afterKick.kickedPlayerIds).toContain('member-4');

    const transferred = applyTransferHost(afterKick, 'host-1', 'member-3', ['host-1', 'admin-2', 'member-3'])!;
    expect(transferred.hostPlayerId).toBe('member-3');
    expect(transferred.adminPlayerIds).toContain('host-1');
    expect(transferred.adminPlayerIds).toContain('admin-2');

    const nextHost = pickSuccessorHost(
      { hostPlayerId: 'member-3', adminPlayerIds: ['admin-2'] },
      [
        { playerId: 'member-4', connected: true },
        { playerId: 'admin-2', connected: true },
      ]
    );
    expect(nextHost).toBe('admin-2');
  });

  it('prevents raids and destination city traits during external online transit/custody days', () => {
    const base = createInitialState('90d', 6201, 'legendary');
    const inCustody = {
      ...base,
      cityId: 'marseille',
      heat: 95,
      dirtyCash: 50_000,
    };
    const next = advanceDays(inCustody, 1, undefined, false, 'pl-1', false, false, true);
    expect(next.activeRaid).toBeNull();
    expect(next.heat).toBe(93);
  });
});
