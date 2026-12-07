import { describe, expect, it } from 'vitest';
import { createLogger, serializeError } from '../logger';
import {
  boundedInt,
  cleanStr,
  parseAssetTypeId,
  parseAutoVoteMode,
  parseBlackmailMode,
  parseCartelPolicy,
  parseCityId,
  parseCommodityId,
  parseCreateRoomPayload,
  parseDifficulty,
  parseDuration,
  parseExpandedDecreeKind,
  parseFacilityRaidMode,
  parseGameMode,
  parseGangActionType,
  parseGodfatherDecree,
  parseInputContract,
  parseJoinRoomPayload,
  parseLawAgencyId,
  parseLawPerkId,
  parseLeaveRoomPayload,
  parsePlayerActionEnvelope,
  parseProductionMethod,
  parseRaidChoice,
  parseRejoinRoomPayload,
  parseSendChatPayload,
  parseTrialChoice,
  parseVictoryGoal,
  parseWholesaleTier,
  posInt,
} from '../validation';

describe('Phase 2A — Server Structured Logger & Runtime Schema Validation Seal (L3/L4)', () => {
  it('1. logger.ts emits valid single-line JSON records & safely serializes Error instances', () => {
    const captured: { level: string; line: string }[] = [];
    const log = createLogger('test-scope', (level, line) => captured.push({ level, line }));
    const child = log.child('sub');

    child.warn('Transient failure', { roomCode: 'BL-1234', err: new Error('db timeout') });
    expect(captured.length).toBe(1);
    expect(captured[0].level).toBe('warn');

    const parsed = JSON.parse(captured[0].line) as {
      scope: string;
      msg: string;
      meta: { roomCode: string; err: { name: string; message: string } };
    };
    expect(parsed.scope).toBe('test-scope:sub');
    expect(parsed.msg).toBe('Transient failure');
    expect(parsed.meta.roomCode).toBe('BL-1234');
    expect(parsed.meta.err.message).toBe('db timeout');
    expect(serializeError('plain text').message).toBe('plain text');
  });

  it('2. primitive & domain enum validators reject NaN, Infinity, negatives, and forged strings while accepting exact unions', () => {
    expect(posInt(Number.NaN)).toBeNull();
    expect(posInt(Number.POSITIVE_INFINITY)).toBeNull();
    expect(posInt(0)).toBeNull();
    expect(posInt(-5)).toBeNull();
    expect(posInt(42.9, 100)).toBe(42);
    expect(posInt(999, 100)).toBe(100);

    expect(boundedInt(Number.NaN, -10, 10)).toBeNull();
    expect(boundedInt(-11, -10, 10)).toBeNull();
    expect(boundedInt(11, -10, 10)).toBeNull();
    expect(boundedInt(-5.2, -10, 10)).toBe(-6);

    expect(cleanStr('  hello world  ', 5)).toBe('hello');
    expect(cleanStr(12345)).toBe('');

    expect(parseDifficulty('legendary')).toBe('legendary');
    expect(parseDifficulty('forged')).toBe('medium');
    expect(parseDuration('endless')).toBe('endless');
    expect(parseDuration('999y')).toBe('90d');
    expect(parseGameMode('domination')).toBe('domination');
    expect(parseGameMode('bogus')).toBe('tycoon');
    expect(parseVictoryGoal('monopoly_king')).toBe('monopoly_king');
    expect(parseVictoryGoal('bogus')).toBe('open');

    // Exact enum guards replacing every `as any` in server/index.ts
    expect(parseAssetTypeId('synthetic_lab')).toBe('synthetic_lab');
    expect(parseAssetTypeId('fake_lab')).toBeNull();
    expect(parseProductionMethod('shell_cover')).toBe('shell_cover');
    expect(parseProductionMethod('forged')).toBeNull();
    expect(parseInputContract('shell_import')).toBe('shell_import');
    expect(parseInputContract('forged')).toBeNull();
    expect(parseWholesaleTier('premium')).toBe('premium');
    expect(parseWholesaleTier('free')).toBeNull();
    expect(parseCartelPolicy('squeeze')).toBe('squeeze');
    expect(parseCartelPolicy('cheat')).toBeNull();
    expect(parseGodfatherDecree('fbi_tipoff')).toBe('fbi_tipoff');
    expect(parseGodfatherDecree('nuke')).toBeNull();
    expect(parseExpandedDecreeKind('pax_mafiosa')).toBe('pax_mafiosa');
    expect(parseExpandedDecreeKind('bogus')).toBeNull();
    expect(parseAutoVoteMode('random')).toBe('random');
    expect(parseAutoVoteMode('hack')).toBeNull();
    expect(parseLawAgencyId('interpol')).toBe('interpol');
    expect(parseLawAgencyId('cia')).toBeNull();
    expect(parseLawPerkId('iron_nerve')).toBe('iron_nerve');
    expect(parseLawPerkId('godmode')).toBeNull();
    expect(parseBlackmailMode('compromise')).toBe('compromise');
    expect(parseBlackmailMode('other')).toBeNull();
    expect(parseFacilityRaidMode('loot_burn')).toBe('loot_burn');
    expect(parseFacilityRaidMode('nuke')).toBeNull();
    expect(parseRaidChoice('firefight')).toBe('firefight');
    expect(parseRaidChoice('teleport')).toBeNull();
    expect(parseTrialChoice('defense')).toBe('defense');
    expect(parseTrialChoice('bribe')).toBeNull();
    expect(parseCityId('rotterdam')).toBe('rotterdam');
    expect(parseCityId('atlantis')).toBeNull();
    expect(parseCommodityId('cocaine')).toBe('cocaine');
    expect(parseCommodityId('unobtanium')).toBeNull();

    // GangActionType strict validator (static + parameterized prefixes)
    expect(parseGangActionType('hire_driver')).toBe('hire_driver');
    expect(parseGangActionType('hire_combat:specops')).toBe('hire_combat:specops');
    expect(parseGangActionType('buy_weapon:rifle_ak')).toBe('buy_weapon:rifle_ak');
    expect(parseGangActionType('buy_weapon:ak47')).toBeNull();
    expect(parseGangActionType('hire_combat:ninjas')).toBeNull();
    expect(parseGangActionType('unknown_action')).toBeNull();
  });

  it('3. Socket.IO envelope parsers reject malformed payloads & normalize valid requests deterministically', () => {
    const createRes = parseCreateRoomPayload({
      playerName: '  Don Vito  ',
      difficulty: 'hard',
      durationMode: '180d',
      gameMode: 'domination',
      sandboxEnabled: true,
      sandboxMode: 'everyone',
    });
    expect(createRes.ok).toBe(true);
    if (createRes.ok) {
      expect(createRes.data.playerName).toBe('Don Vito');
      expect(createRes.data.difficulty).toBe('hard');
      expect(createRes.data.gameMode).toBe('domination');
      expect(createRes.data.sandboxMode).toBe('everyone');
    }

    expect(parseJoinRoomPayload({}).ok).toBe(false);
    const joinOk = parseJoinRoomPayload({ roomCode: ' abcd ', playerName: 'Guest' });
    expect(joinOk.ok).toBe(true);
    if (joinOk.ok) expect(joinOk.data.roomCode).toBe('ABCD');

    expect(parseRejoinRoomPayload({ roomCode: 'ABCD', playerId: 'p1' }).ok).toBe(false);
    expect(parseRejoinRoomPayload({ roomCode: 'ABCD', playerId: 'p1', authToken: 'tok' }).ok).toBe(true);

    expect(parseLeaveRoomPayload(null).ok).toBe(false);
    expect(parseSendChatPayload({ roomCode: 'ABCD', text: '   ' }).ok).toBe(false);
    expect(parseSendChatPayload({ roomCode: 'ABCD', text: 'hello' }).ok).toBe(true);

    expect(parsePlayerActionEnvelope({ roomCode: 'ABCD' }).ok).toBe(false);
    const actOk = parsePlayerActionEnvelope({
      roomCode: 'abcd',
      playerId: 'p1',
      authToken: 'tok',
      type: 'buy',
      payload: { id: 'weed', qty: 10 },
      actionSeq: 4,
    });
    expect(actOk.ok).toBe(true);
    if (actOk.ok) {
      expect(actOk.data.roomCode).toBe('ABCD');
      expect(actOk.data.actionSeq).toBe(4);
      expect(actOk.data.payload.id).toBe('weed');
    }

    // Non-positive or float actionSeq is rejected cleanly to null
    const badSeq = parsePlayerActionEnvelope({
      roomCode: 'ABCD',
      type: 'buy',
      actionSeq: 1.5,
    });
    expect(badSeq.ok).toBe(true);
    if (badSeq.ok) expect(badSeq.data.actionSeq).toBeNull();
  });
});
