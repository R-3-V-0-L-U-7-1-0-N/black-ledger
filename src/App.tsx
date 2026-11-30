import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Crown,
  Factory,
  Landmark,
  Plane,
  ShieldAlert,
  ShoppingBag,
  Users,
  Wifi,
} from 'lucide-react';
import {
  AssetTypeId,
  AutoVoteMode,
  CartelPricingPolicy,
  DifficultyLevel,
  DurationMode,
  GameState,
  InputContractType,
  Lang,
  ProductionMethod,
  WholesalePriceTier,
} from './engine/types';
import { DIFFICULTY_CONFIGS } from './data/difficulty';
import { normalizeGangState } from './data/upgrades';
import {
  advanceDays,
  appendLog,
  buyCommodity,
  createInitialState,
  doStreetHustle,
  gangAction,
  launderMoney,
  payDebt,
  sellCommodity,
  takeEmergencyLoan,
  upgradeCargo,
  upgradeFront,
} from './engine/turnProcessor';
import {
  ELECTION_CYCLE_DAYS,
  castElectionVote,
  createInitialCouncil,
  createInitialRivals,
  issueGodfatherDecree,
  lobbyRival,
  setAutoVoteMode,
} from './engine/council';
import {
  breakCD,
  buyBond,
  depositChecking,
  depositOffshore,
  openCD,
  sellBondEarly,
  unlockOffshore,
  withdrawChecking,
  withdrawOffshore,
} from './engine/bank';
import {
  assignAssetGarrison,
  buildAsset,
  collectAssetOutput,
  liquidateAsset,
  setAssetContract,
  setAssetMethod,
  switchAssetCommodity,
  toggleMothballAsset,
  upgradeAsset,
} from './engine/assets';
import {
  buyPrecursors,
  buyWholesaleListing,
  cancelWholesaleListing,
  depositCargoToStash,
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
  postWholesaleListing,
  sabotageRivalSupply,
  setCartelPolicy,
  toggleStashDrip,
  withdrawStashToCargo,
} from './engine/economy';
import {
  SandboxAction,
  SandboxPolicy,
  applySandboxAction,
} from './engine/sandbox';
import { resolveRaidChoice, resolveTrialChoice } from './engine/combat';
import { generateCityPrices, getNetWorth } from './engine/market';
import { CITY_MAP } from './data/cities';
import { SFX } from './utils/sound';
import { TopBar } from './components/TopBar';
import { MarketTab } from './components/MarketTab';
import { TravelTab } from './components/TravelTab';
import { BankFrontTab } from './components/BankFrontTab';
import { GangTab } from './components/GangTab';
import { CouncilTab } from './components/CouncilTab';
import { AssetsTab } from './components/AssetsTab';
import { ChatMessage, LeaderboardEntry, PagerPanel } from './components/PagerPanel';
import { RaidModal } from './components/RaidModal';
import { TrialModal } from './components/TrialModal';
import { ElectionModal, ElectionStatus } from './components/ElectionModal';
import { MultiplayerModal } from './components/MultiplayerModal';

const CodexModal = lazy(() =>
  import('./components/CodexModal').then((m) => ({ default: m.CodexModal }))
);
const SandboxPanel = lazy(() =>
  import('./components/SandboxPanel').then((m) => ({ default: m.SandboxPanel }))
);

const SAVE_KEY = 'black_ledger_v03_save';
const PLAYER_ID_KEY = 'black_ledger_mp_player_id';
const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';

type TabId = 'market' | 'travel' | 'assets' | 'bank' | 'gang' | 'council';

interface MpRoomState {
  code: string;
  difficulty: DifficultyLevel;
  sandbox: boolean;
  sandboxPolicy: SandboxPolicy;
  hostPlayerId: string;
  myPlayerId: string;
  myName: string;
  myReady: boolean;
  myPendingCity: string | null;
  myVoteSubmitted: boolean;
  electionStatus: ElectionStatus | null;
  leaderboard: LeaderboardEntry[];
  chatMessages: ChatMessage[];
  state: GameState;
}

function getOrCreatePlayerId(): string {
  try {
    const existing = sessionStorage.getItem(PLAYER_ID_KEY);
    if (existing) return existing;
    const generated = `pl-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    sessionStorage.setItem(PLAYER_ID_KEY, generated);
    return generated;
  } catch {
    return `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

function hydrateSavedState(parsed: GameState): GameState {
  const diff: DifficultyLevel = parsed.difficulty || 'medium';
  const firstPrice = Object.values(parsed.prices || {})[0];
  let prices = parsed.prices;
  let prngState = parsed.prngState;

  if (!firstPrice || typeof firstPrice.stock !== 'number') {
    const gen = generateCityPrices(
      parsed.cityId || 'bronx',
      parsed.saturation || {},
      parsed.prices || null,
      prngState || 12345,
      diff,
      false,
      parsed.thirst || {}
    );
    prices = gen.prices;
    prngState = gen.nextPrng;
  }

  return {
    ...parsed,
    prngState,
    prices,
    difficulty: diff,
    hustledToday: parsed.hustledToday ?? false,
    routeHeat: parsed.routeHeat || {},
    thirst: parsed.thirst || {},
    stashHouses: parsed.stashHouses || {},
    wholesaleListings: parsed.wholesaleListings || [],
    cartelPolicy: parsed.cartelPolicy || 'balanced',
    precursors: parsed.precursors ?? 0,
    assets: parsed.assets || [],
    activeTrial: parsed.activeTrial ?? null,
    gang: normalizeGangState(parsed.gang),
    rivals: parsed.rivals?.length ? parsed.rivals : createInitialRivals(diff),
    council: parsed.council
      ? {
          ...createInitialCouncil(),
          ...parsed.council,
          electionInterval: ELECTION_CYCLE_DAYS,
        }
      : createInitialCouncil(),
  };
}

export default function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [tab, setTab] = useState<TabId>('market');
  const [codexOpen, setCodexOpen] = useState(false);
  const [mpModalOpen, setMpModalOpen] = useState(false);
  const [mpError, setMpError] = useState('');
  const [mpRoom, setMpRoom] = useState<MpRoomState | null>(null);
  const [localSandbox, setLocalSandbox] = useState(false);
  const [sandboxPanelOpen, setSandboxPanelOpen] = useState(false);
  const [sandboxMismatchWarn, setSandboxMismatchWarn] = useState(false);

  // Auto End Day state (0 = forever, N > 0 = N days)
  const [autoEndDay, setAutoEndDay] = useState(false);
  const [autoEndDaysTarget, setAutoEndDaysTarget] = useState<number>(0);
  const [autoDaysRemaining, setAutoDaysRemaining] = useState<number | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const playerIdRef = useRef<string>(getOrCreatePlayerId());
  const activeRoomCodeRef = useRef<string | null>(null);
  const pendingSandboxCreateRef = useRef<boolean>(false);

  const autoEndDayRef = useRef<boolean>(false);
  const autoDaysRemainingRef = useRef<number | null>(null);
  const lastMpDayRef = useRef<number | null>(null);
  const chatInitRoomRef = useRef<string | null>(null);
  const lastSeenChatIdRef = useRef<string | null>(null);

  const [localState, setLocalState] = useState<GameState>(() => {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        return hydrateSavedState(JSON.parse(raw) as GameState);
      }
    } catch {
      // ignore corrupted save
    }
    return createInitialState('90d', undefined, 'medium');
  });

  useEffect(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(localState));
    } catch {
      // ignore storage quota
    }
  }, [localState]);

  useEffect(() => {
    activeRoomCodeRef.current = mpRoom?.code ?? null;
  }, [mpRoom?.code]);

  useEffect(() => {
    autoEndDayRef.current = autoEndDay;
  }, [autoEndDay]);

  useEffect(() => {
    autoDaysRemainingRef.current = autoDaysRemaining;
  }, [autoDaysRemaining]);

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  const handleToggleAutoEndDay = () => {
    setAutoEndDay((prev) => {
      const next = !prev;
      const nextRem = next && autoEndDaysTarget > 0 ? autoEndDaysTarget : null;
      autoEndDayRef.current = next;
      autoDaysRemainingRef.current = nextRem;
      setAutoDaysRemaining(nextRem);
      return next;
    });
  };

  const handleChangeAutoEndDaysTarget = (raw: number) => {
    const clean = Math.max(
      0,
      Math.min(3650, Math.floor(Number.isFinite(raw) ? raw : 0))
    );
    setAutoEndDaysTarget(clean);
    if (autoEndDayRef.current) {
      const nextRem = clean > 0 ? clean : null;
      autoDaysRemainingRef.current = nextRem;
      setAutoDaysRemaining(nextRem);
    }
  };

  // Auto End Day — Solo Mode
  useEffect(() => {
    if (
      !autoEndDay ||
      mpRoom ||
      localState.gameOver ||
      localState.activeRaid ||
      localState.activeTrial ||
      localState.council?.electionPending
    ) {
      return;
    }
    const timer = setInterval(() => {
      setLocalState((s) => advanceDays(s, 1));
      if (autoDaysRemainingRef.current !== null) {
        const nextLeft = autoDaysRemainingRef.current - 1;
        if (nextLeft <= 0) {
          autoEndDayRef.current = false;
          autoDaysRemainingRef.current = null;
          setAutoEndDay(false);
          setAutoDaysRemaining(null);
        } else {
          autoDaysRemainingRef.current = nextLeft;
          setAutoDaysRemaining(nextLeft);
        }
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [
    autoEndDay,
    mpRoom,
    localState.gameOver,
    localState.activeRaid,
    localState.activeTrial,
    localState.council?.electionPending,
  ]);

  // Auto End Day (Auto-Ready) — Multiplayer Mode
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
          playerId: playerIdRef.current,
          type: 'toggle_ready',
        });
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [
    autoEndDay,
    mpRoom?.code,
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
        });
      }
    });

    socket.on('room_update', (data) => {
      setMpError('');
      setMpModalOpen(false);

      if (pendingSandboxCreateRef.current && data.sandbox === undefined) {
        setSandboxMismatchWarn(true);
      } else if (data.sandbox !== undefined) {
        setSandboxMismatchWarn(false);
      }
      pendingSandboxCreateRef.current = false;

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
          autoEndDayRef.current = false;
          autoDaysRemainingRef.current = null;
          setAutoEndDay(false);
          setAutoDaysRemaining(null);
        } else {
          autoDaysRemainingRef.current = nextLeft;
          setAutoDaysRemaining(nextLeft);
        }
      }
      lastMpDayRef.current = newDay;

      if (data.myState?.gameOver && autoEndDayRef.current) {
        autoEndDayRef.current = false;
        autoDaysRemainingRef.current = null;
        setAutoEndDay(false);
        setAutoDaysRemaining(null);
      }

      setMpRoom({
        code: data.code,
        difficulty: data.difficulty || data.myState?.difficulty || 'medium',
        sandbox: Boolean(data.sandbox),
        sandboxPolicy: data.sandboxPolicy === 'host_gm' ? 'host_gm' : 'open',
        hostPlayerId: data.hostPlayerId || '',
        myPlayerId: data.myPlayerId || playerIdRef.current,
        myName: data.myName || 'Player',
        myReady: data.myReady,
        myPendingCity: data.myPendingTravel?.cityId ?? null,
        myVoteSubmitted: Boolean(data.myVoteSubmitted),
        electionStatus: data.electionStatus || null,
        leaderboard: data.leaderboard,
        chatMessages: msgs,
        state: data.myState,
      });
    });

    socket.on('room_error', (msg: string) => {
      setMpError(msg);
    });

    socketRef.current = socket;
    return socket;
  };

  const emitMp = (type: string, payload?: unknown) => {
    if (!mpRoom || !socketRef.current) return;
    socketRef.current.emit('player_action', {
      code: mpRoom.code,
      playerId: playerIdRef.current,
      type,
      payload,
    });
  };

  const state = mpRoom ? mpRoom.state : localState;
  const isAr = lang === 'ar';
  const myActorId = mpRoom ? mpRoom.myPlayerId : 'player';
  const sandboxEnabled = mpRoom ? mpRoom.sandbox : localSandbox;
  const isHost = Boolean(mpRoom && mpRoom.hostPlayerId === mpRoom.myPlayerId);
  const canControlSandbox = mpRoom
    ? mpRoom.sandbox && (mpRoom.sandboxPolicy === 'open' || isHost)
    : localSandbox;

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
    s.emit('join_room', {
      code,
      playerName,
      playerId: playerIdRef.current,
    });
  };

  const handleLeaveRoom = () => {
    if (mpRoom && socketRef.current) {
      socketRef.current.emit('leave_room', {
        code: mpRoom.code,
        playerId: playerIdRef.current,
      });
    }
    socketRef.current?.disconnect();
    socketRef.current = null;
    activeRoomCodeRef.current = null;
    chatInitRoomRef.current = null;
    lastSeenChatIdRef.current = null;
    lastMpDayRef.current = null;
    autoEndDayRef.current = false;
    autoDaysRemainingRef.current = null;
    pendingSandboxCreateRef.current = false;
    setSandboxPanelOpen(false);
    setSandboxMismatchWarn(false);
    setMpRoom(null);
    setAutoEndDay(false);
    setAutoDaysRemaining(null);
  };

  const handleNewGame = (mode: DurationMode, diff?: DifficultyLevel) => {
    if (mpRoom) handleLeaveRoom();
    const targetDiff = diff || localState.difficulty || 'medium';
    setLocalState(createInitialState(mode, undefined, targetDiff));
    autoEndDayRef.current = false;
    autoDaysRemainingRef.current = null;
    setAutoEndDay(false);
    setAutoDaysRemaining(null);
    setTab('market');
  };

  const handleChangeDifficulty = (newDiff: DifficultyLevel) => {
    if (mpRoom) return;
    setLocalState((s) => ({ ...s, difficulty: newDiff }));
  };

  const handleTravel = (cityId: string, withBribe: boolean) => {
    SFX.travel();
    if (mpRoom) {
      emitMp('queue_travel', { cityId, withBribe });
      setTab('market');
      return;
    }
    const days = CITY_MAP[cityId]?.travelDays ?? 1;
    setLocalState((s) => advanceDays(s, days, cityId, withBribe));
    setTab('market');
  };

  const handleRaidChoice = (choice: 'escape' | 'firefight' | 'fallguy' | 'bribe') => {
    if (mpRoom) {
      SFX.pager();
      emitMp('raid_choice', { choice });
      return;
    }
    setLocalState((s) => {
      const res = resolveRaidChoice(s, choice);
      if (res.logType === 'danger') SFX.danger();
      else SFX.pager();
      return appendLog(res.nextState, res.logType, res.ar, res.en);
    });
  };

  const handleTrialChoice = (
    choice: 'bail' | 'acquittal' | 'detention' | 'defense' | 'plea' | 'flip',
    targetRivalId?: string
  ) => {
    if (mpRoom) {
      SFX.pager();
      emitMp('trial_choice', { choice, targetRivalId });
      return;
    }
    setLocalState((s) => {
      const res = resolveTrialChoice(s, choice, targetRivalId);
      if (res.logType === 'danger') SFX.danger();
      else SFX.pager();
      return appendLog(res.nextState, res.logType, res.ar, res.en);
    });
  };

  const handleSetAutoVoteMode = (mode: AutoVoteMode) => {
    if (mpRoom) {
      emitMp('council_set_autovote', { mode });
      return;
    }
    setLocalState((s) => setAutoVoteMode(s, mode));
  };

  const handleSandboxAction = (action: SandboxAction) => {
    if (!canControlSandbox) return;
    SFX.pager();
    if (mpRoom) {
      emitMp('sandbox_action', { action });
      return;
    }
    setLocalState((s) => applySandboxAction(s, action));
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen bg-zinc-950 text-zinc-100 font-sans selection:bg-emerald-500/30"
    >
      <TopBar
        state={state}
        lang={lang}
        sandboxEnabled={sandboxEnabled}
        isOnline={Boolean(mpRoom)}
        onToggleSandbox={() =>
          setLocalSandbox((v) => {
            if (v) setSandboxPanelOpen(false);
            return !v;
          })
        }
        onOpenSandbox={() => setSandboxPanelOpen(true)}
        onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
        onOpenCodex={() => setCodexOpen(true)}
        onNewGame={(mode) => handleNewGame(mode)}
        onPayDebt={(amt) => {
          SFX.cash();
          if (mpRoom) emitMp('pay_debt', { amount: amt });
          else setLocalState((s) => payDebt(s, amt));
        }}
      />

      {sandboxMismatchWarn && mpRoom && (
        <div className="max-w-7xl mx-auto px-4 pt-3">
          <div className="flex items-center justify-between gap-2 bg-amber-950/60 border border-amber-500/50 text-amber-200 rounded-xl px-4 py-2.5 text-xs">
            <span>
              {isAr
                ? 'تنبيه: السيرفر المتصل به يعمل بنسخة قديمة لا تدعم Online Sandbox بعد. تأكد من رفع الكود وإعادة نشر Render (أو إعادة تشغيل السيرفر المحلي).'
                : 'Warning: Connected backend server is running an older build without Online Sandbox support. Push & redeploy Render (or restart your local server).'}
            </span>
            <button
              onClick={() => setSandboxMismatchWarn(false)}
              className="text-amber-300 hover:text-white font-bold px-2 cursor-pointer"
            >
              ×
            </button>
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto p-4 grid grid-cols-1 lg:grid-cols-4 gap-4 items-start">
        <section className="lg:col-span-3 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-900/80 border border-zinc-800 p-1.5 rounded-xl">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'market', icon: ShoppingBag, ar: 'السوق (20)', en: 'Market (20)' },
                  { id: 'travel', icon: Plane, ar: 'السفر (16)', en: 'Map (16)' },
                  { id: 'assets', icon: Factory, ar: 'الأصول', en: 'Assets' },
                  { id: 'bank', icon: Landmark, ar: 'البنك', en: 'Bank' },
                  { id: 'gang', icon: Users, ar: 'العصابة', en: 'Gang' },
                  { id: 'council', icon: Crown, ar: 'مجلس العرّاب', en: 'Council' },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
                      tab === t.id
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {isAr ? t.ar : t.en}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              {!mpRoom && (
                <div className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  <select
                    value={state.difficulty || 'medium'}
                    onChange={(e) =>
                      handleChangeDifficulty(e.target.value as DifficultyLevel)
                    }
                    className="bg-transparent text-xs font-bold text-zinc-200 focus:outline-none cursor-pointer"
                  >
                    {(Object.keys(DIFFICULTY_CONFIGS) as DifficultyLevel[]).map((d) => (
                      <option key={d} value={d} className="bg-zinc-900 text-zinc-100">
                        {isAr ? DIFFICULTY_CONFIGS[d].nameAr : DIFFICULTY_CONFIGS[d].nameEn}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!mpRoom && (
                <button
                  onClick={() => setMpModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/40 cursor-pointer"
                >
                  <Wifi className="w-4 h-4" />
                  {isAr ? 'أونلاين' : 'Online'}
                </button>
              )}
            </div>
          </div>

          {tab === 'market' && (
            <MarketTab
              state={state}
              lang={lang}
              myActorId={myActorId}
              onBuy={(id, qty) => {
                SFX.cash();
                if (mpRoom) emitMp('buy', { id, qty });
                else setLocalState((s) => buyCommodity(s, id, qty));
              }}
              onSell={(id, qty) => {
                SFX.cash();
                if (mpRoom) emitMp('sell', { id, qty });
                else setLocalState((s) => sellCommodity(s, id, qty));
              }}
              onOpenOrUpgradeStash={() => {
                SFX.cash();
                if (mpRoom) emitMp('stash_open_upgrade');
                else setLocalState((s) => openOrUpgradeStashHouse(s));
              }}
              onHoardStash={(id, qty) => {
                SFX.cash();
                if (mpRoom) emitMp('stash_hoard', { id, qty });
                else setLocalState((s) => hoardMarketToStash(s, id, qty));
              }}
              onDepositStash={(id, qty) => {
                SFX.pager();
                if (mpRoom) emitMp('stash_deposit', { id, qty });
                else setLocalState((s) => depositCargoToStash(s, id, qty));
              }}
              onWithdrawStash={(id, qty) => {
                SFX.pager();
                if (mpRoom) emitMp('stash_withdraw', { id, qty });
                else setLocalState((s) => withdrawStashToCargo(s, id, qty));
              }}
              onToggleDrip={(id) => {
                SFX.pager();
                if (mpRoom) emitMp('stash_toggle_drip', { id });
                else setLocalState((s) => toggleStashDrip(s, id));
              }}
              onPeakDump={(id) => {
                SFX.cash();
                if (mpRoom) emitMp('stash_peak_dump', { id });
                else setLocalState((s) => peakDumpStash(s, id));
              }}
              onSetCartelPolicy={(policy: CartelPricingPolicy) => {
                SFX.pager();
                if (mpRoom) emitMp('cartel_set_policy', { policy });
                else setLocalState((s) => setCartelPolicy(s, policy));
              }}
              onBuyPrecursors={(drums) => {
                SFX.cash();
                if (mpRoom) emitMp('buy_precursors', { drums });
                else setLocalState((s) => buyPrecursors(s, drums));
              }}
              onPostWholesale={(
                id: string,
                qty: number,
                tier: WholesalePriceTier,
                fromStash: boolean
              ) => {
                SFX.pager();
                if (mpRoom) emitMp('wholesale_post', { id, qty, tier, fromStash });
                else setLocalState((s) => postWholesaleListing(s, id, qty, tier, fromStash));
              }}
              onBuyWholesale={(listingId) => {
                SFX.cash();
                if (mpRoom) emitMp('wholesale_buy', { listingId });
                else setLocalState((s) => buyWholesaleListing(s, listingId));
              }}
              onCancelWholesale={(listingId) => {
                SFX.pager();
                if (mpRoom) emitMp('wholesale_cancel', { listingId });
                else setLocalState((s) => cancelWholesaleListing(s, listingId));
              }}
            />
          )}

          {tab === 'travel' && (
            <TravelTab state={state} lang={lang} onTravel={handleTravel} />
          )}

          {tab === 'assets' && (
            <AssetsTab
              state={state}
              lang={lang}
              onBuild={(typeId: AssetTypeId, cityId: string) => {
                SFX.cash();
                if (mpRoom) emitMp('asset_build', { typeId, cityId });
                else setLocalState((s) => buildAsset(s, typeId, cityId));
              }}
              onUpgrade={(assetId: string) => {
                SFX.cash();
                if (mpRoom) emitMp('asset_upgrade', { assetId });
                else setLocalState((s) => upgradeAsset(s, assetId));
              }}
              onSwitchCommodity={(assetId: string, commodityId: string) => {
                SFX.pager();
                if (mpRoom) emitMp('asset_switch_commodity', { assetId, commodityId });
                else setLocalState((s) => switchAssetCommodity(s, assetId, commodityId));
              }}
              onSetMethod={(assetId: string, method: ProductionMethod) => {
                SFX.pager();
                if (mpRoom) emitMp('asset_set_method', { assetId, method });
                else setLocalState((s) => setAssetMethod(s, assetId, method));
              }}
              onSetContract={(assetId: string, contract: InputContractType) => {
                SFX.pager();
                if (mpRoom) emitMp('asset_set_contract', { assetId, contract });
                else setLocalState((s) => setAssetContract(s, assetId, contract));
              }}
              onToggleMothball={(assetId: string) => {
                SFX.pager();
                if (mpRoom) emitMp('asset_toggle_mothball', { assetId });
                else setLocalState((s) => toggleMothballAsset(s, assetId));
              }}
              onAssignGarrison={(assetId: string, delta: number) => {
                SFX.pager();
                if (mpRoom) emitMp('asset_assign_garrison', { assetId, delta });
                else setLocalState((s) => assignAssetGarrison(s, assetId, delta));
              }}
              onCollect={(assetId: string) => {
                SFX.cash();
                if (mpRoom) emitMp('asset_collect', { assetId });
                else setLocalState((s) => collectAssetOutput(s, assetId));
              }}
              onLiquidate={(assetId: string) => {
                SFX.cash();
                if (mpRoom) emitMp('asset_liquidate', { assetId });
                else setLocalState((s) => liquidateAsset(s, assetId));
              }}
            />
          )}

          {tab === 'bank' && (
            <BankFrontTab
              state={state}
              lang={lang}
              onLaunder={(amt) => {
                SFX.cash();
                if (mpRoom) emitMp('launder', { amount: amt });
                else setLocalState((s) => launderMoney(s, amt));
              }}
              onUpgradeFront={() => {
                SFX.cash();
                if (mpRoom) emitMp('upgrade_front');
                else setLocalState((s) => upgradeFront(s));
              }}
              onUpgradeCargo={() => {
                SFX.cash();
                if (mpRoom) emitMp('upgrade_cargo');
                else setLocalState((s) => upgradeCargo(s));
              }}
              onDepositChecking={(amt) =>
                mpRoom
                  ? emitMp('bank_deposit', { amount: amt })
                  : setLocalState((s) => depositChecking(s, amt))
              }
              onWithdrawChecking={(amt) =>
                mpRoom
                  ? emitMp('bank_withdraw', { amount: amt })
                  : setLocalState((s) => withdrawChecking(s, amt))
              }
              onOpenCD={(amt, term) =>
                mpRoom
                  ? emitMp('bank_open_cd', { amount: amt, termDays: term })
                  : setLocalState((s) => openCD(s, amt, term))
              }
              onBreakCD={(id) =>
                mpRoom
                  ? emitMp('bank_break_cd', { id })
                  : setLocalState((s) => breakCD(s, id))
              }
              onBuyBond={(kind, amt) =>
                mpRoom
                  ? emitMp('bank_buy_bond', { kind, amount: amt })
                  : setLocalState((s) => buyBond(s, kind, amt))
              }
              onSellBond={(id) =>
                mpRoom
                  ? emitMp('bank_sell_bond', { id })
                  : setLocalState((s) => sellBondEarly(s, id))
              }
              onUnlockOffshore={() =>
                mpRoom
                  ? emitMp('bank_unlock_offshore')
                  : setLocalState((s) => unlockOffshore(s))
              }
              onDepositOffshore={(amt) =>
                mpRoom
                  ? emitMp('bank_deposit_offshore', { amount: amt })
                  : setLocalState((s) => depositOffshore(s, amt))
              }
              onWithdrawOffshore={(amt) =>
                mpRoom
                  ? emitMp('bank_withdraw_offshore', { amount: amt })
                  : setLocalState((s) => withdrawOffshore(s, amt))
              }
              onEmergencyLoan={() => {
                SFX.cash();
                if (mpRoom) emitMp('emergency_loan');
                else setLocalState((s) => takeEmergencyLoan(s));
              }}
              onStreetHustle={() => {
                SFX.cash();
                if (mpRoom) emitMp('street_hustle');
                else setLocalState((s) => doStreetHustle(s));
              }}
            />
          )}

          {tab === 'gang' && (
            <GangTab
              state={state}
              lang={lang}
              onAction={(act) => {
                SFX.cash();
                if (mpRoom) emitMp('gang', { action: act });
                else setLocalState((s) => gangAction(s, act));
              }}
            />
          )}

          {tab === 'council' && (
            <CouncilTab
              state={state}
              lang={lang}
              myActorId={myActorId}
              onLobby={(rivalId) => {
                SFX.cash();
                if (mpRoom) emitMp('council_lobby', { rivalId });
                else setLocalState((s) => lobbyRival(s, rivalId));
              }}
              onDecree={(decree, targetRivalId) => {
                SFX.pager();
                if (mpRoom) emitMp('council_decree', { decree, targetRivalId });
                else setLocalState((s) => issueGodfatherDecree(s, decree, targetRivalId));
              }}
              onSabotage={(rivalId) => {
                SFX.danger();
                if (mpRoom) emitMp('council_sabotage', { rivalId });
                else setLocalState((s) => sabotageRivalSupply(s, rivalId));
              }}
              onSetAutoVoteMode={handleSetAutoVoteMode}
            />
          )}
        </section>

        <PagerPanel
          state={state}
          lang={lang}
          autoEndDay={autoEndDay}
          autoEndDaysTarget={autoEndDaysTarget}
          autoDaysRemaining={autoDaysRemaining}
          onToggleAutoEndDay={handleToggleAutoEndDay}
          onChangeAutoEndDaysTarget={handleChangeAutoEndDaysTarget}
          onAdvanceDay={() => {
            SFX.pager();
            setLocalState((s) => advanceDays(s, 1));
          }}
          onAdvanceWeek={() => {
            SFX.pager();
            setLocalState((s) => advanceDays(s, 7));
          }}
          mp={
            mpRoom
              ? {
                  code: mpRoom.code,
                  difficulty: mpRoom.difficulty,
                  mySocketId: mpRoom.myPlayerId,
                  myReady: mpRoom.myReady,
                  myPendingCity: mpRoom.myPendingCity,
                  leaderboard: mpRoom.leaderboard,
                  chatMessages: mpRoom.chatMessages,
                  onToggleReady: () => {
                    SFX.pager();
                    emitMp('toggle_ready');
                  },
                  onSendChat: (text: string) => {
                    socketRef.current?.emit('send_chat', {
                      code: mpRoom.code,
                      playerId: playerIdRef.current,
                      text,
                    });
                  },
                  onLeaveRoom: handleLeaveRoom,
                }
              : null
          }
        />
      </main>

      <Suspense fallback={null}>
        {sandboxEnabled && (
          <SandboxPanel
            state={state}
            lang={lang}
            enabled={sandboxEnabled}
            canControl={canControlSandbox}
            isOnline={Boolean(mpRoom)}
            isHost={isHost}
            sandboxPolicy={mpRoom?.sandboxPolicy ?? 'open'}
            myActorId={myActorId}
            myActorName={mpRoom ? mpRoom.myName : isAr ? 'أنت (الزعيم)' : 'You (Boss)'}
            open={sandboxPanelOpen}
            onOpenChange={setSandboxPanelOpen}
            onAction={handleSandboxAction}
            onForceNextTurn={
              mpRoom && canControlSandbox
                ? () => {
                    SFX.pager();
                    emitMp('sandbox_force_turn');
                  }
                : undefined
            }
          />
        )}
      </Suspense>

      <RaidModal state={state} lang={lang} onChoice={handleRaidChoice} />
      <TrialModal state={state} lang={lang} onChoice={handleTrialChoice} />
      <ElectionModal
        state={state}
        lang={lang}
        myActorId={myActorId}
        myVoteSubmitted={mpRoom?.myVoteSubmitted ?? false}
        electionStatus={mpRoom?.electionStatus ?? null}
        onVote={(candidateId) => {
          SFX.pager();
          if (mpRoom) emitMp('council_vote', { candidateId });
          else setLocalState((s) => castElectionVote(s, candidateId));
        }}
        onSetAutoVoteMode={handleSetAutoVoteMode}
        onForceTally={
          mpRoom
            ? () => {
                SFX.pager();
                emitMp('force_tally_election');
              }
            : undefined
        }
      />

      <Suspense fallback={null}>
        {codexOpen && (
          <CodexModal open={codexOpen} lang={lang} onClose={() => setCodexOpen(false)} />
        )}
      </Suspense>

      <MultiplayerModal
        open={mpModalOpen}
        lang={lang}
        error={mpError}
        onClose={() => setMpModalOpen(false)}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
      />

      {state.gameOver && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="bg-zinc-950 border border-zinc-700 rounded-2xl max-w-md w-full p-6 text-center space-y-4">
            <h2
              className={`text-2xl font-black ${
                state.victory ? 'text-emerald-400' : 'text-rose-500'
              }`}
            >
              {state.victory
                ? isAr
                  ? 'انتهت الجولة بنجاح!'
                  : 'RUN COMPLETED!'
                : isAr
                ? 'انتهت اللعبة'
                : 'GAME OVER'}
            </h2>
            <p className="text-sm text-zinc-300">
              {isAr ? state.endReasonAr : state.endReasonEn}
            </p>
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 font-mono text-lg text-sky-300 font-bold">
              {isAr ? 'صافي الثروة النهائي:' : 'Final Net Worth:'} $
              {getNetWorth(state).toLocaleString()}
            </div>
            <button
              onClick={() => handleNewGame(state.durationMode)}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 rounded-xl font-bold cursor-pointer"
            >
              {isAr ? 'ابدأ جولة جديدة' : 'Start New Run'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}