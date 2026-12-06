import { MutableRefObject, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { DifficultyLevel, DurationMode, GameState } from '../engine/types';
import { SandboxPolicy } from '../engine/sandbox';
import { ChatMessage, LeaderboardEntry } from '../components/PagerPanel';
import { ElectionStatus } from '../components/ElectionModal';
import { SFX } from '../utils/sound';
import { getServerUrl } from '../utils/serverConfig';

const PLAYER_ID_KEY = 'black_ledger_mp_player_id';
const AUTH_TOKENS_KEY = 'black_ledger_mp_auth_tokens';
const ACTIVE_ROOM_KEY = 'black_ledger_mp_active_room';

function getStoredActiveRoom(): string | null {
  try {
    return sessionStorage.getItem(ACTIVE_ROOM_KEY) || null;
  } catch {
    return null;
  }
}

function setStoredActiveRoom(code: string | null): void {
  try {
    if (code) sessionStorage.setItem(ACTIVE_ROOM_KEY, code);
    else sessionStorage.removeItem(ACTIVE_ROOM_KEY);
  } catch {
    // Ignore storage errors
  }
}

export interface MpRoomState {
  code: string;
  difficulty: DifficultyLevel;
  sandbox: boolean;
  sandboxPolicy: SandboxPolicy;
  hostPlayerId: string;
  adminPlayerIds: string[];
  isLocked: boolean;
  hasPassword: boolean;
  myPlayerId: string;
  myAuthToken: string;
  myName: string;
  myReady: boolean;
  myInTransitOrCustody: boolean;
  myPendingCity: string | null;
  myVoteSubmitted: boolean;
  electionStatus: ElectionStatus | null;
  leaderboard: LeaderboardEntry[];
  chatMessages: ChatMessage[];
  state: GameState;
}

function createSecurePlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `pl-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(8);
    crypto.getRandomValues(buf);
    const hex = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
    return `pl-${hex}`;
  }
  return `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function getOrCreatePlayerId(): string {
  try {
    const existing =
      localStorage.getItem(PLAYER_ID_KEY) || sessionStorage.getItem(PLAYER_ID_KEY);
    if (existing) {
      localStorage.setItem(PLAYER_ID_KEY, existing);
      return existing;
    }
    const generated = createSecurePlayerId();
    localStorage.setItem(PLAYER_ID_KEY, generated);
    return generated;
  } catch {
    return createSecurePlayerId();
  }
}

function readStoredTokens(): Record<string, string> {
  try {
    // S3-04 Security: Prefer sessionStorage for ephemeral authTokens & clear legacy localStorage tokens
    const sessRaw = sessionStorage.getItem(AUTH_TOKENS_KEY);
    if (sessRaw) return JSON.parse(sessRaw) as Record<string, string>;
    const legacyRaw = localStorage.getItem(AUTH_TOKENS_KEY);
    if (legacyRaw) {
      sessionStorage.setItem(AUTH_TOKENS_KEY, legacyRaw);
      localStorage.removeItem(AUTH_TOKENS_KEY);
      return JSON.parse(legacyRaw) as Record<string, string>;
    }
    return {};
  } catch {
    return {};
  }
}

function writeStoredToken(code: string, token: string): void {
  if (!code || !token) return;
  try {
    const map = readStoredTokens();
    map[code.toUpperCase()] = token;
    sessionStorage.setItem(AUTH_TOKENS_KEY, JSON.stringify(map));
    localStorage.removeItem(AUTH_TOKENS_KEY);
  } catch {
    // ignore storage quota
  }
}

function getStoredToken(code: string): string | undefined {
  return readStoredTokens()[code.toUpperCase()];
}

function removeStoredToken(code: string | null | undefined): void {
  if (!code) return;
  try {
    const map = readStoredTokens();
    delete map[code.toUpperCase()];
    sessionStorage.setItem(AUTH_TOKENS_KEY, JSON.stringify(map));
    localStorage.removeItem(AUTH_TOKENS_KEY);
  } catch {
    // ignore storage errors
  }
}

interface UseMultiplayerOptions {
  autoEndDay: boolean;
  autoEndDayRef: MutableRefObject<boolean>;
  autoDaysRemainingRef: MutableRefObject<number | null>;
  onStopAutoEndDay: () => void;
  onUpdateAutoDaysRemaining: (next: number | null) => void;
  onLeaveCleanup: () => void;
}

export function useMultiplayer({
  autoEndDay,
  autoEndDayRef,
  autoDaysRemainingRef,
  onStopAutoEndDay,
  onUpdateAutoDaysRemaining,
  onLeaveCleanup,
}: UseMultiplayerOptions) {
  const [mpModalOpen, setMpModalOpen] = useState(false);
  const [mpError, setMpError] = useState('');
  const [mpRoom, setMpRoom] = useState<MpRoomState | null>(null);
  const [sandboxMismatchWarn, setSandboxMismatchWarn] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const playerIdRef = useRef<string>(getOrCreatePlayerId());
  const activeRoomCodeRef = useRef<string | null>(null);
  const activeAuthTokenRef = useRef<string>('');
  const actionSeqRef = useRef<number>(0);
  const pendingSandboxCreateRef = useRef<boolean>(false);

  const lastMpDayRef = useRef<number | null>(null);
  const chatInitRoomRef = useRef<string | null>(null);
  const lastSeenChatIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeRoomCodeRef.current = mpRoom?.code ?? null;
    activeAuthTokenRef.current = mpRoom?.myAuthToken ?? '';
    if (mpRoom?.code) {
      setStoredActiveRoom(mpRoom.code);
    }
  }, [mpRoom?.code, mpRoom?.myAuthToken]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const sock = socketRef.current;
      const code = activeRoomCodeRef.current;
      if (!sock || !code) return;
      // P3-05 Fix: Only reconnect & rejoin when actually disconnected; avoids unnecessary token rotation race with in-flight actions!
      if (!sock.connected) {
        sock.connect();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const ensureSocket = (): Socket => {
    if (socketRef.current) {
      if (!socketRef.current.connected) {
        socketRef.current.connect();
      }
      return socketRef.current;
    }

    // P3-11 Fix: Generous 65s timeout accommodates Render free-tier Cold Start wakeups cleanly
    const socket = io(getServerUrl(), { timeout: 65_000, reconnectionDelay: 1500, reconnectionDelayMax: 5000 });

    socket.on('connect', () => {
      if (activeRoomCodeRef.current) {
        socket.emit('rejoin_room', {
          code: activeRoomCodeRef.current,
          playerId: playerIdRef.current,
          authToken:
            activeAuthTokenRef.current || getStoredToken(activeRoomCodeRef.current),
        });
      }
    });

    socket.on(
      'session_auth',
      (auth: { code?: string; playerId?: string; authToken?: string }) => {
        if (auth?.playerId) {
          playerIdRef.current = auth.playerId;
          try {
            localStorage.setItem(PLAYER_ID_KEY, auth.playerId);
          } catch {
            // ignore
          }
        }
        if (auth?.code && auth?.authToken) {
          activeAuthTokenRef.current = auth.authToken;
          writeStoredToken(auth.code, auth.authToken);
        }
      }
    );

    socket.on('connect_error', () => {
      setMpError('السيرفر يستيقظ من وضع السكون (حتى 50 ثانية) — جاري إعادة المحاولة تلقائيًا... / Server waking from cold start (up to 50s) — retrying automatically...');
    });

    socket.on('disconnect', (reason: string) => {
      if (reason !== 'io client disconnect' && activeRoomCodeRef.current) {
        setMpError('انقطع الاتصال بالسيرفر مؤقتًا — جاري إعادة الاتصال / Connection lost — reconnecting...');
      }
    });

    socket.on('room_update', (data: any) => {
      if (!data || typeof data !== 'object' || !data.code || !data.myState) return;
      const wasInRoom = activeRoomCodeRef.current === data.code;
      setMpError('');
      if (!wasInRoom) {
        setMpModalOpen(false);
      }

      if (pendingSandboxCreateRef.current && data.sandbox === undefined) {
        setSandboxMismatchWarn(true);
      } else if (data.sandbox !== undefined) {
        setSandboxMismatchWarn(false);
      }
      pendingSandboxCreateRef.current = false;

      if (data.myPlayerId) {
        playerIdRef.current = data.myPlayerId;
        try {
          localStorage.setItem(PLAYER_ID_KEY, data.myPlayerId);
        } catch {
          // ignore
        }
      }
      const token: string = data.myAuthToken || activeAuthTokenRef.current || getStoredToken(data.code) || '';
      if (token) {
        writeStoredToken(data.code, token);
      }

      const msgs: ChatMessage[] = data.chatMessages || [];
      const latestId = msgs.length > 0 ? msgs[msgs.length - 1].id : null;
      if (chatInitRoomRef.current !== data.code) {
        chatInitRoomRef.current = data.code;
        lastSeenChatIdRef.current = latestId;
      } else if (latestId && latestId !== lastSeenChatIdRef.current) {
        lastSeenChatIdRef.current = latestId;
        SFX.chat();
      }

      const newDay: number = data.myState?.day ?? 1;
      if (
        lastMpDayRef.current !== null &&
        newDay > lastMpDayRef.current &&
        autoEndDayRef.current &&
        autoDaysRemainingRef.current !== null
      ) {
        const delta = newDay - lastMpDayRef.current;
        const nextLeft = autoDaysRemainingRef.current - delta;
        if (nextLeft <= 0) {
          onStopAutoEndDay();
        } else {
          onUpdateAutoDaysRemaining(nextLeft);
        }
      }
      lastMpDayRef.current = newDay;

      if (
        autoEndDayRef.current &&
        (data.myState?.gameOver ||
          data.myState?.activeRaid ||
          data.myState?.activeTrial ||
          data.myState?.council?.electionPending)
      ) {
        onStopAutoEndDay();
      }

      setMpRoom({
        code: data.code,
        difficulty: data.difficulty || data.myState?.difficulty || 'medium',
        sandbox: Boolean(data.sandbox),
        sandboxPolicy: data.sandboxPolicy === 'host_gm' ? 'host_gm' : 'open',
        hostPlayerId: data.hostPlayerId || '',
        adminPlayerIds: Array.isArray(data.adminPlayerIds) ? data.adminPlayerIds : [],
        isLocked: Boolean(data.isLocked),
        hasPassword: Boolean(data.hasPassword),
        myPlayerId: data.myPlayerId || playerIdRef.current,
        myAuthToken: token,
        myName: data.myName || 'Player',
        myReady: Boolean(data.myReady),
        myInTransitOrCustody: Boolean(data.myInTransitOrCustody),
        myPendingCity: data.myPendingTravel?.cityId ?? null,
        myVoteSubmitted: Boolean(data.myVoteSubmitted),
        electionStatus: data.electionStatus || null,
        leaderboard: data.leaderboard,
        chatMessages: msgs,
        state: data.myState,
      });
    });

    socket.on('room_kicked', (msg: string) => {
      const safeMsg =
        typeof msg === 'string'
          ? msg
          : 'تم طردك من الغرفة / You were kicked from the room';
      removeStoredToken(activeRoomCodeRef.current);
      activeRoomCodeRef.current = null;
      activeAuthTokenRef.current = '';
      setStoredActiveRoom(null);
      chatInitRoomRef.current = null;
      lastSeenChatIdRef.current = null;
      lastMpDayRef.current = null;
      pendingSandboxCreateRef.current = false;
      setSandboxMismatchWarn(false);
      setMpRoom(null);
      setMpError(safeMsg);
      setMpModalOpen(true);
      onLeaveCleanup();
    });

    socket.on('room_error', (msg: string) => {
      const safeMsg = typeof msg === 'string' ? msg : 'Multiplayer error';
      setMpError(safeMsg);
      if (
        activeRoomCodeRef.current &&
        (safeMsg.includes('Session or room expired') ||
          safeMsg.includes('Invalid session token') ||
          safeMsg.includes('Room not found'))
      ) {
        activeRoomCodeRef.current = null;
        activeAuthTokenRef.current = '';
        setStoredActiveRoom(null);
        setMpRoom(null);
      }
    });

    socketRef.current = socket;
    return socket;
  };

  useEffect(() => {
    const savedCode = getStoredActiveRoom();
    if (savedCode) {
      const savedToken = getStoredToken(savedCode);
      if (savedToken) {
        activeRoomCodeRef.current = savedCode;
        activeAuthTokenRef.current = savedToken;
        const sock = ensureSocket();
        if (sock.connected) {
          sock.emit('rejoin_room', {
            code: savedCode,
            playerId: playerIdRef.current,
            authToken: savedToken,
          });
        }
      }
    }
    return () => {
      socketRef.current?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mpCode = mpRoom?.code;
  const mpPlayerId = mpRoom?.myPlayerId;
  const mpAuthToken = mpRoom?.myAuthToken;
  const mpReady = mpRoom?.myReady;
  const mpDay = mpRoom?.state.day;
  const mpTurnBlocked = Boolean(
    mpRoom?.state.gameOver ||
      mpRoom?.state.activeRaid ||
      mpRoom?.state.activeTrial ||
      mpRoom?.state.council?.electionPending
  );

  // Auto-Ready timer in Multiplayer mode
  useEffect(() => {
    if (!autoEndDay || !autoEndDayRef.current || !mpCode || !mpPlayerId || mpReady || mpTurnBlocked) {
      return;
    }

    const timer = setTimeout(() => {
      if (socketRef.current && autoEndDayRef.current) {
        socketRef.current.emit('player_action', {
          code: mpCode,
          playerId: mpPlayerId,
          authToken: mpAuthToken,
          actionSeq: ++actionSeqRef.current,
          type: 'toggle_ready',
        });
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [
    autoEndDay,
    autoEndDayRef,
    mpCode,
    mpPlayerId,
    mpAuthToken,
    mpReady,
    mpDay,
    mpTurnBlocked,
  ]);


  const emitMp = (type: string, payload?: unknown) => {
    if (!mpRoom || !socketRef.current) return;
    const latestToken = activeAuthTokenRef.current || mpRoom.myAuthToken;
    socketRef.current.emit('player_action', {
      code: mpRoom.code,
      playerId: mpRoom.myPlayerId,
      authToken: latestToken,
      actionSeq: ++actionSeqRef.current,
      type,
      payload,
    });
  };

  const handleCreateRoom = (
    playerName: string,
    durationMode: DurationMode,
    difficulty: DifficultyLevel,
    sandbox: boolean,
    sandboxPolicy: SandboxPolicy,
    password?: string
  ) => {
    setMpError('');
    setSandboxMismatchWarn(false);
    pendingSandboxCreateRef.current = sandbox;
    const s = ensureSocket();
    s.emit('create_room', {
      playerName,
      durationMode,
      difficulty,
      sandbox,
      sandboxPolicy,
      password: password?.trim() || undefined,
      playerId: playerIdRef.current,
    });
  };

  const handleJoinRoom = (code: string, playerName: string, password?: string) => {
    setMpError('');
    const s = ensureSocket();
    const cleanCode = code.trim().toUpperCase();
    s.emit('join_room', {
      code: cleanCode,
      playerName,
      password: password?.trim() || undefined,
      playerId: playerIdRef.current,
      authToken: getStoredToken(cleanCode),
    });
  };

  const handleSendChat = (text: string) => {
    if (!mpRoom || !socketRef.current) return;
    const latestToken = activeAuthTokenRef.current || mpRoom.myAuthToken;
    socketRef.current.emit('send_chat', {
      code: mpRoom.code,
      playerId: mpRoom.myPlayerId,
      authToken: latestToken,
      text,
    });
  };

  const handleLeaveRoom = () => {
    const closingSocket = socketRef.current;
    const latestToken = activeAuthTokenRef.current || mpRoom?.myAuthToken || '';
    if (mpRoom && closingSocket) {
      closingSocket.emit('leave_room', {
        code: mpRoom.code,
        playerId: mpRoom.myPlayerId,
        authToken: latestToken,
      });
      setTimeout(() => {
        closingSocket.disconnect();
      }, 150);
    } else {
      closingSocket?.disconnect();
    }
    removeStoredToken(mpRoom?.code || activeRoomCodeRef.current);
    socketRef.current = null;
    activeRoomCodeRef.current = null;
    activeAuthTokenRef.current = '';
    actionSeqRef.current = 0;
    setStoredActiveRoom(null);
    chatInitRoomRef.current = null;
    lastSeenChatIdRef.current = null;
    lastMpDayRef.current = null;
    pendingSandboxCreateRef.current = false;
    setSandboxMismatchWarn(false);
    setMpRoom(null);
    onLeaveCleanup();
  };

  return {
    mpRoom,
    mpError,
    mpModalOpen,
    setMpModalOpen,
    sandboxMismatchWarn,
    setSandboxMismatchWarn,
    emitMp,
    handleCreateRoom,
    handleJoinRoom,
    handleSendChat,
    handleLeaveRoom,
  };
}
