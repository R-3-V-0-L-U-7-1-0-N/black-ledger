import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { Landmark, Plane, ShoppingBag, Users, Wifi } from 'lucide-react';
import { DurationMode, GameState, Lang } from './engine/types';
import {
  advanceDays,
  appendLog,
  buyCommodity,
  createInitialState,
  gangAction,
  launderMoney,
  payDebt,
  sellCommodity,
  upgradeCargo,
  upgradeFront,
} from './engine/turnProcessor';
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
import { resolveRaidChoice } from './engine/combat';
import { getNetWorth } from './engine/market';
import { CITY_MAP } from './data/cities';
import { SFX } from './utils/sound';
import { TopBar } from './components/TopBar';
import { MarketTab } from './components/MarketTab';
import { TravelTab } from './components/TravelTab';
import { BankFrontTab } from './components/BankFrontTab';
import { GangTab } from './components/GangTab';
import { LeaderboardEntry, PagerPanel } from './components/PagerPanel';
import { RaidModal } from './components/RaidModal';
import { CodexModal } from './components/CodexModal';
import { MultiplayerModal } from './components/MultiplayerModal';

const SAVE_KEY = 'black_ledger_v03_save';
const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';

type TabId = 'market' | 'travel' | 'bank' | 'gang';

interface MpRoomState {
  code: string;
  mySocketId: string;
  myReady: boolean;
  myPendingCity: string | null;
  leaderboard: LeaderboardEntry[];
  state: GameState;
}

export default function App() {
  const [lang, setLang] = useState<Lang>('ar');
  const [tab, setTab] = useState<TabId>('market');
  const [codexOpen, setCodexOpen] = useState(false);
  const [mpModalOpen, setMpModalOpen] = useState(false);
  const [mpError, setMpError] = useState('');
  const [mpRoom, setMpRoom] = useState<MpRoomState | null>(null);
  const socketRef = useRef<Socket | null>(null);

  const [localState, setLocalState] = useState<GameState>(() => {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) return JSON.parse(raw) as GameState;
    } catch {
      // ignore corrupted save
    }
    return createInitialState('90d');
  });

  useEffect(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(localState));
    } catch {
      // ignore storage quota
    }
  }, [localState]);

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  const ensureSocket = (): Socket => {
    if (socketRef.current && socketRef.current.connected) {
      return socketRef.current;
    }
    const socket = io(SERVER_URL);
    socket.on('room_update', (data) => {
      setMpError('');
      setMpModalOpen(false);
      setMpRoom({
        code: data.code,
        mySocketId: socket.id || '',
        myReady: data.myReady,
        myPendingCity: data.myPendingTravel?.cityId ?? null,
        leaderboard: data.leaderboard,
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
      type,
      payload,
    });
  };

  const state = mpRoom ? mpRoom.state : localState;
  const isAr = lang === 'ar';

  const handleCreateRoom = (playerName: string, durationMode: DurationMode) => {
    setMpError('');
    const s = ensureSocket();
    s.emit('create_room', { playerName, durationMode });
  };

  const handleJoinRoom = (code: string, playerName: string) => {
    setMpError('');
    const s = ensureSocket();
    s.emit('join_room', { code, playerName });
  };

  const handleLeaveRoom = () => {
    socketRef.current?.disconnect();
    socketRef.current = null;
    setMpRoom(null);
  };

  const handleNewGame = (mode: DurationMode) => {
    if (mpRoom) handleLeaveRoom();
    setLocalState(createInitialState(mode));
    setTab('market');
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

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen bg-zinc-950 text-zinc-100 font-sans selection:bg-emerald-500/30"
    >
      <TopBar
        state={state}
        lang={lang}
        onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
        onOpenCodex={() => setCodexOpen(true)}
        onNewGame={handleNewGame}
        onPayDebt={(amt) => {
          SFX.cash();
          if (mpRoom) emitMp('pay_debt', { amount: amt });
          else setLocalState((s) => payDebt(s, amt));
        }}
      />

      <main className="max-w-7xl mx-auto p-4 grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Main Workspace (3 cols) */}
        <section className="lg:col-span-3 space-y-4">
          {/* Tabs + Multiplayer Button */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-900/80 border border-zinc-800 p-1.5 rounded-xl">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'market', icon: ShoppingBag, ar: 'السوق (20)', en: 'Market (20)' },
                  { id: 'travel', icon: Plane, ar: 'السفر والخريطة (16)', en: 'World Map (16)' },
                  { id: 'bank', icon: Landmark, ar: 'البنك والغسيل', en: 'Bank & Fronts' },
                  { id: 'gang', icon: Users, ar: 'العصابة والسلاح', en: 'Gang & Arsenal' },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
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

            {!mpRoom && (
              <button
                onClick={() => setMpModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/40 cursor-pointer"
              >
                <Wifi className="w-4 h-4" />
                {isAr ? 'أونلاين (Multiplayer)' : 'Multiplayer'}
              </button>
            )}
          </div>

          {tab === 'market' && (
            <MarketTab
              state={state}
              lang={lang}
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
            />
          )}

          {tab === 'travel' && (
            <TravelTab state={state} lang={lang} onTravel={handleTravel} />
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
        </section>

        {/* Pager & Time / MP Controls (1 col) */}
        <PagerPanel
          state={state}
          lang={lang}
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
                  mySocketId: mpRoom.mySocketId,
                  myReady: mpRoom.myReady,
                  myPendingCity: mpRoom.myPendingCity,
                  leaderboard: mpRoom.leaderboard,
                  onToggleReady: () => {
                    SFX.pager();
                    emitMp('toggle_ready');
                  },
                  onLeaveRoom: handleLeaveRoom,
                }
              : null
          }
        />
      </main>

      {/* Modals */}
      <RaidModal state={state} lang={lang} onChoice={handleRaidChoice} />
      <CodexModal open={codexOpen} lang={lang} onClose={() => setCodexOpen(false)} />
      <MultiplayerModal
        open={mpModalOpen}
        lang={lang}
        error={mpError}
        onClose={() => setMpModalOpen(false)}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
      />

      {/* Game Over / Victory Overlay */}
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