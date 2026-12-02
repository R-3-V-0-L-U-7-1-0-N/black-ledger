import { MutableRefObject, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { DifficultyLevel, DurationMode, GameState } from '../engine/types';
import { SandboxPolicy } from '../engine/sandbox';
import { ChatMessage, LeaderboardEntry } from '../components/PagerPanel';
import { ElectionStatus } from '../components/ElectionModal';
import { SFX } from '../utils/sound';

const PLAYER_ID_KEY = 'black_ledger_mp_player_id';
const AUTH_TOKENS_KEY = 'black_ledger_mp_auth_tokens';
const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';

export interface MpRoomState {
  code: string;
  difficulty: DifficultyLevel;
  sandbox: boolean;
  sandboxPolicy: SandboxPolicy;
  hostPlayerId: string;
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
    const existing = sessionStorage.getItem(PLAYER_ID_KEY);
    if (existing) return existing;
    const generated = createSecurePlayerId();
    sessionStorage.setItem(PLAYER_ID_KEY, generated);
    return generated;
  } catch {
    return createSecurePlayerId();
  }
}

function readStoredTokens(): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(AUTH_TOKENS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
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
  } catch {
    // ignore storage quota
  }
}

function getStoredToken(code: string): string | undefined {
  return readStoredTokens()[code.toUpperCase()];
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
  const pendingSandboxCreateRef = useRef<boolean>(false);

  const lastMpDayRef = useRef<number | null>(null);
  const chatInitRoomRef = useRef<string | null>(null);
  const lastSeenChatIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeRoomCodeRef.current = mpRoom?.code ?? null;
    activeAuthTokenRef.current = mpRoom?.myAuthToken ?? '';
  }, [mpRoom?.code, mpRoom?.myAuthToken]);

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  // Auto-Ready timer in Multiplayer mode
  useEffect(() => {
    if (
      !autoEndDay ||
      !autoEndDayRef.current ||
      !mpRoom ||
      mpRoom.myReady ||
      mpRoom.state.gameOver ||
      mpRoom.state.activeRaid ||
      mpRoom.state.activeTrial ||
      mpRoom.state.council?.electionPending
    ) {
      return;
    }

    const timer = setTimeout(() => {
      if (socketRef.current && autoEndDayRef.current) {
        socketRef.current.emit('player_action', {
          code: mpRoom.code,
          playerId: mpRoom.myPlayerId,
          authToken: mpRoom.myAuthToken,
          type: 'toggle_ready',
        });
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [
    autoEndDay,
    autoEndDayRef,
    mpRoom?.code,
    mpRoom?.myPlayerId,
    mpRoom?.myAuthToken,
    mpRoom?.myReady,
    mpRoom?.state.day,
    mpRoom?.state.gameOver,
    mpRoom?.state.activeRaid,
    mpRoom?.state.activeTrial,
    mpRoom?.state.council?.electionPending,
  ]);

  const ensureSocket = (): Socket => {
    if (socketRef.current) {
      if (!socketRef.current.connected) {
        socketRef.current.connect();
      }
      return socketRef.current;
    }

    const socket = io(SERVER_URL);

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
            sessionStorage.setItem(PLAYER_ID_KEY, auth.playerId);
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
      setMpError('تعذّر الاتصال بالسيرفر — جاري إعادة المحاولة / Server connection failed — retrying...');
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
          sessionStorage.setItem(PLAYER_ID_KEY, data.myPlayerId);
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
        setMpRoom(null);
      }
    });

    socketRef.current = socket;
    return socket;
  };

  const emitMp = (type: string, payload?: unknown) => {
    if (!mpRoom || !socketRef.current) return;
    socketRef.current.emit('player_action', {
      code: mpRoom.code,
      playerId: mpRoom.myPlayerId,
      authToken: mpRoom.myAuthToken,
      type,
      payload,
    });
  };

  const handleCreateRoom = (
    playerName: string,
    durationMode: DurationMode,
    difficulty: DifficultyLevel,
    sandbox: boolean,
    sandboxPolicy: SandboxPolicy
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
      playerId: playerIdRef.current,
    });
  };

  const handleJoinRoom = (code: string, playerName: string) => {
    setMpError('');
    const s = ensureSocket();
    const cleanCode = code.trim().toUpperCase();
    s.emit('join_room', {
      code: cleanCode,
      playerName,
      playerId: playerIdRef.current,
      authToken: getStoredToken(cleanCode),
    });
  };

  const handleSendChat = (text: string) => {
    if (!mpRoom || !socketRef.current) return;
    socketRef.current.emit('send_chat', {
      code: mpRoom.code,
      playerId: mpRoom.myPlayerId,
      authToken: mpRoom.myAuthToken,
      text,
    });
  };

  const handleLeaveRoom = () => {
    const closingSocket = socketRef.current;
    if (mpRoom && closingSocket) {
      closingSocket.emit('leave_room', {
        code: mpRoom.code,
        playerId: mpRoom.myPlayerId,
        authToken: mpRoom.myAuthToken,
      });
      setTimeout(() => {
        closingSocket.disconnect();
      }, 150);
    } else {
      closingSocket?.disconnect();
    }
    socketRef.current = null;
    activeRoomCodeRef.current = null;
    activeAuthTokenRef.current = '';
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
