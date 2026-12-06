import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Camera,
  Clock,
  Crown,
  Download,
  Factory,
  FlaskConical,
  Plane,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Sparkles,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { CITIES, CITY_MAP } from '../data/cities';
import { COMMODITIES, COMMODITY_MAP } from '../data/commodities';
import { ASSET_BLUEPRINTS } from '../data/assets';
import { normalizeGangState } from '../data/upgrades';
import { normalizeReputationState } from '../engine/reputation';
import { getPlayerWantedStars } from '../engine/wanted';
import { normalizeUnderworldRepState } from '../engine/underworld';
import { AssetTypeId, GameState, Lang, MarketItemStatus } from '../engine/types';
import {
  SandboxAction,
  SandboxPolicy,
  SandboxPresetId,
  computeMathXRay,
} from '../engine/sandbox';

interface Props {
  state: GameState;
  lang: Lang;
  enabled: boolean;
  canControl: boolean;
  isOnline: boolean;
  isHost?: boolean;
  sandboxPolicy?: SandboxPolicy;
  myActorId?: string;
  myActorName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onAction: (action: SandboxAction) => void;
  onForceNextTurn?: () => void;
}

type LabTab = 'player' | 'time' | 'market' | 'empire' | 'lab';

const SNAPSHOT_KEY = 'black_ledger_sandbox_snapshots_v1';

interface SavedSnapshot {
  label: string;
  day: number;
  cityId: string;
  state: GameState;
}

function readSnapshots(): Record<string, SavedSnapshot> {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export const SandboxPanel: React.FC<Props> = ({
  state,
  lang,
  enabled,
  canControl,
  isOnline,
  isHost = false,
  sandboxPolicy = 'open',
  myActorId,
  myActorName,
  open: controlledOpen,
  onOpenChange,
  onAction,
  onForceNextTurn,
}) => {
  const isAr = lang === 'ar';
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setIsOpen = (val: boolean) => {
    if (onOpenChange) onOpenChange(val);
    else setInternalOpen(val);
  };

  const [tab, setTab] = useState<LabTab>('player');

  const [teleportCity, setTeleportCity] = useState(state.cityId);
  const [spawnItem, setSpawnItem] = useState('cocaine');
  const [spawnQty, setSpawnQty] = useState(25);
  const [spawnPurity, setSpawnPurity] = useState(1.25);

  const [marketItem, setMarketItem] = useState('cocaine');
  const [marketStatus, setMarketStatus] = useState<MarketItemStatus>('shortage');
  const [marketThirst, setMarketThirst] = useState(75);
  const [marketSat, setMarketSat] = useState(0);

  const [assetType, setAssetType] = useState<AssetTypeId>('cocaine_refinery');
  const [assetTier, setAssetTier] = useState(3);

  const [snapshots, setSnapshots] = useState<Record<string, SavedSnapshot>>(() =>
    readSnapshots()
  );
  const [jsonBox, setJsonBox] = useState('');
  const [jsonMsg, setJsonMsg] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (onOpenChange) onOpenChange(false);
        else setInternalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onOpenChange]);

  const wantedStarsLive = getPlayerWantedStars(state);
  const underworldScoreLive = normalizeUnderworldRepState(state.underworldRep).score;

  const xray = useMemo(
    () => (isOpen && tab === 'lab' ? computeMathXRay(state, myActorId || 'player') : null),
    [isOpen, tab, state, myActorId]
  );

  if (!enabled) return null;

  const saveSnap = (slot: string) => {
    const next = {
      ...snapshots,
      [slot]: {
        label: `Slot ${slot}`,
        day: state.day,
        cityId: state.cityId,
        state: JSON.parse(JSON.stringify(state)),
      },
    };
    setSnapshots(next);
    try {
      localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(next));
    } catch {
      // ignore quota
    }
  };

  const restoreSnap = (slot: string) => {
    const snap = snapshots[slot];
    if (!snap) return;
    onAction({ kind: 'load_snapshot', snapshot: snap.state });
  };

  const handleExportJson = () => {
    const str = JSON.stringify(state);
    setJsonBox(str);
    navigator.clipboard?.writeText(str).catch(() => {});
    setJsonMsg({ text: isAr ? 'تم نسخ الحالة كـ JSON!' : 'State JSON copied!', isError: false });
  };

  const handleImportJson = () => {
    try {
      const parsed = JSON.parse(jsonBox) as GameState;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.day !== 'number' ||
        !Number.isFinite(parsed.day) ||
        parsed.day < 1 ||
        typeof parsed.cityId !== 'string' ||
        !CITY_MAP[parsed.cityId] ||
        !parsed.bank ||
        typeof parsed.bank !== 'object' ||
        !parsed.gang ||
        typeof parsed.gang !== 'object'
      ) {
        setJsonMsg({
          text: isAr
            ? 'ملف JSON غير صالح (ينقصه day أو cityId أو bank أو gang).'
            : 'Invalid GameState JSON (missing valid day, cityId, bank, or gang).',
          isError: true,
        });
        return;
      }
      onAction({ kind: 'load_snapshot', snapshot: parsed });
      setJsonMsg({
        text: isAr ? 'تم استيراد الحالة بنجاح!' : 'Snapshot imported!',
        isError: false,
      });
    } catch {
      setJsonMsg({ text: isAr ? 'خطأ في صيغة JSON.' : 'Malformed JSON.', isError: true });
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Lab Drawer Modal (Triggered cleanly from TopBar on PC & Bottom Dock / Top HUD on Phone) */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 sm:backdrop-blur-sm flex items-center justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false);
          }}
        >
          <div className="bg-zinc-950 border-s border-fuchsia-500/40 w-full max-w-xl h-[100dvh] flex flex-col shadow-2xl text-xs pt-safe pb-safe">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-fuchsia-950/30">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-5 h-5 text-fuchsia-400" />
                <div>
                  <div className="font-black text-sm text-fuchsia-300">
                    {isAr ? 'لوحة مختبر المحاكاة (Sandbox Lab)' : 'Sandbox Simulation Lab'}
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    {isOnline
                      ? sandboxPolicy === 'host_gm'
                        ? isHost
                          ? isAr
                            ? 'وضع أونلاين: صلاحية الـ Game Master (أنت الهوست)'
                            : 'Online Mode: Host Game Master Authority'
                          : isAr
                          ? 'وضع أونلاين: العرض فقط (التحكم للهوست فقط)'
                          : 'Online Mode: Read-only X-Ray (Host GM Only)'
                        : isAr
                        ? 'وضع أونلاين: مختبر مفتوح لجميع اللاعبين'
                        : 'Online Mode: Open Lab (All Players)'
                      : isAr
                      ? 'وضع فردي: حرية محاكاة وتجارب كاملة'
                      : 'Solo Mode: Full Simulation & Testing Control'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label={isAr ? 'إغلاق المختبر' : 'Close Sandbox Lab'}
                onClick={() => setIsOpen(false)}
                className="w-9 h-9 sm:w-auto sm:h-auto flex items-center justify-center p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-5 gap-1 p-2 border-b border-zinc-800 bg-zinc-900/60">
              {(
                [
                  { id: 'player', icon: Sliders, ar: 'اللاعب', en: 'Player' },
                  { id: 'time', icon: Clock, ar: 'الزمن', en: 'Time' },
                  { id: 'market', icon: TrendingUp, ar: 'السوق', en: 'Market' },
                  { id: 'empire', icon: Factory, ar: 'الأصول', en: 'Empire' },
                  { id: 'lab', icon: Activity, ar: 'X-Ray', en: 'X-Ray' },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`min-h-[44px] sm:min-h-0 flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg font-bold cursor-pointer transition ${
                      tab === t.id
                        ? 'bg-fuchsia-600 text-white'
                        : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="text-[10px]">{isAr ? t.ar : t.en}</span>
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4">
              {!canControl && tab !== 'lab' && (
                <div className="bg-amber-950/40 border border-amber-500/40 text-amber-200 rounded-xl p-3">
                  {isAr
                    ? 'هذه الغرفة في وضع Host GM — الهوست فقط يملك صلاحية التعديل. يمكنك استخدام تبويب X-Ray لمتابعة أرقام المحرك الحية.'
                    : 'This room is in Host GM mode — only the Host can trigger Lab actions. You can still inspect live engine metrics in the X-Ray tab.'}
                </div>
              )}

              {/* === TAB 1: PLAYER, WALLETS, SLIDERS & TELEPORT === */}
              {tab === 'player' && (
                <div className="space-y-4">
                  {/* Bidirectional Wallets, Debt, Precursors & RP (- / +) */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-emerald-300">
                        {isAr ? 'التحكم بالمحافظ والديون والسمعة (- / +)' : 'Wallets, Debt, Precursors & RP (- / +)'}
                      </div>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'clear_snitch' })}
                        className="px-2 py-0.5 rounded bg-rose-600/20 hover:bg-rose-600/35 disabled:opacity-30 text-rose-300 border border-rose-500/30 text-[10px] font-bold cursor-pointer"
                      >
                        {isAr ? 'إزالة الوشّاي' : 'Clear Snitch'}
                      </button>
                    </div>

                    <div className="space-y-1.5 font-mono text-[11px]">
                      {[
                        {
                          label: isAr ? 'قذر (Dirty)' : 'Dirty Cash',
                          val: `$${state.dirtyCash.toLocaleString()}`,
                          color: 'text-amber-300',
                          step: '$50K',
                          onMinus: () => onAction({ kind: 'add_cash', dirty: -50000 }),
                          onPlus: () => onAction({ kind: 'add_cash', dirty: 50000 }),
                          onZero: () => onAction({ kind: 'set_wallets', dirtyCash: 0 }),
                        },
                        {
                          label: isAr ? 'نظيف (Clean)' : 'Clean Cash',
                          val: `$${state.cleanCash.toLocaleString()}`,
                          color: 'text-emerald-300',
                          step: '$100K',
                          onMinus: () => onAction({ kind: 'add_cash', clean: -100000 }),
                          onPlus: () => onAction({ kind: 'add_cash', clean: 100000 }),
                          onZero: () => onAction({ kind: 'set_wallets', cleanCash: 0 }),
                        },
                        {
                          label: isAr ? 'جاري (Bank)' : 'Checking',
                          val: `$${state.bank.checking.toLocaleString()}`,
                          color: 'text-sky-300',
                          step: '$250K',
                          onMinus: () => onAction({ kind: 'add_cash', checking: -250000 }),
                          onPlus: () => onAction({ kind: 'add_cash', checking: 250000 }),
                          onZero: () => onAction({ kind: 'set_wallets', checking: 0 }),
                        },
                        {
                          label: isAr ? 'أوفشور' : 'Offshore',
                          val: `$${state.bank.offshore.toLocaleString()}`,
                          color: 'text-teal-300',
                          step: '$100K',
                          onMinus: () => onAction({ kind: 'add_cash', offshore: -100000 }),
                          onPlus: () => onAction({ kind: 'add_cash', offshore: 100000 }),
                          onZero: () => onAction({ kind: 'set_wallets', offshore: 0 }),
                        },
                        {
                          label: isAr ? 'الدين (Debt)' : 'Debt',
                          val: `$${state.debt.toLocaleString()}`,
                          color: 'text-rose-300',
                          step: '$10K',
                          onMinus: () => onAction({ kind: 'add_cash', debt: -10000 }),
                          onPlus: () => onAction({ kind: 'add_cash', debt: 10000 }),
                          onZero: () => onAction({ kind: 'set_wallets', debt: 0 }),
                        },
                        {
                          label: isAr ? 'سلائف' : 'Precursors',
                          val: `${state.precursors ?? 0}`,
                          color: 'text-purple-300',
                          step: '50',
                          onMinus: () => onAction({ kind: 'add_cash', precursors: -50 }),
                          onPlus: () => onAction({ kind: 'add_cash', precursors: 50 }),
                          onZero: () => onAction({ kind: 'set_wallets', precursors: 0 }),
                        },
                        {
                          label: isAr ? 'سمعة (RP)' : 'Rep (RP)',
                          val: `${normalizeReputationState(state.reputation).rp.toLocaleString()}`,
                          color: 'text-indigo-300',
                          step: '500',
                          onMinus: () => onAction({ kind: 'add_rp', amount: -500 }),
                          onPlus: () => onAction({ kind: 'add_rp', amount: 500 }),
                          onZero: () => onAction({ kind: 'add_rp', amount: -999999 }),
                        },
                      ].map((row) => (
                        <div
                          key={row.label}
                          className="flex items-center justify-between gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5"
                        >
                          <div className="min-w-0">
                            <span className="text-zinc-400 font-sans text-[10px] block leading-none">
                              {row.label}
                            </span>
                            <span className={`font-bold ${row.color}`}>{row.val}</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={!canControl}
                              onClick={row.onZero}
                              title="Set to 0"
                              className="px-1.5 py-1 rounded bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 text-zinc-400 border border-zinc-700 font-bold cursor-pointer text-[10px]"
                            >
                              0
                            </button>
                            <button
                              type="button"
                              disabled={!canControl}
                              onClick={row.onMinus}
                              className="px-2 py-1 rounded bg-rose-600/20 hover:bg-rose-600/35 disabled:opacity-30 text-rose-300 border border-rose-500/35 font-bold cursor-pointer"
                            >
                              -{row.step}
                            </button>
                            <button
                              type="button"
                              disabled={!canControl}
                              onClick={row.onPlus}
                              className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-30 text-emerald-300 border border-emerald-500/35 font-bold cursor-pointer"
                            >
                              +{row.step}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Sliders + Precision (- / +) Steppers */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-3">
                    <div className="font-bold text-amber-300">
                      {isAr ? 'التحكم اللحظي بالخصائص (- / + و Sliders)' : 'Live Stat Steppers (- / +) & Sliders'}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between font-mono">
                        <span>Heat</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!canControl}
                            onClick={() => onAction({ kind: 'set_stats', heat: Math.max(0, Math.round(state.heat) - 10) })}
                            className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-rose-300 font-bold cursor-pointer"
                          >
                            -10
                          </button>
                          <span className="text-rose-400 w-10 text-center">{Math.round(state.heat)}%</span>
                          <button
                            type="button"
                            disabled={!canControl}
                            onClick={() => onAction({ kind: 'set_stats', heat: Math.min(100, Math.round(state.heat) + 10) })}
                            className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-emerald-300 font-bold cursor-pointer"
                          >
                            +10
                          </button>
                        </div>
                      </div>
                      <input
                        disabled={!canControl}
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(state.heat)}
                        onChange={(e) =>
                          onAction({ kind: 'set_stats', heat: Number(e.target.value) })
                        }
                        className="w-full accent-rose-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between font-mono">
                        <span>{isAr ? 'الشك المالي (Suspicion)' : 'Audit Suspicion'}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!canControl}
                            onClick={() => onAction({ kind: 'set_stats', suspicion: Math.max(0, Math.round(state.suspicion) - 10) })}
                            className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-rose-300 font-bold cursor-pointer"
                          >
                            -10
                          </button>
                          <span className="text-purple-400 w-10 text-center">{Math.round(state.suspicion)}%</span>
                          <button
                            type="button"
                            disabled={!canControl}
                            onClick={() => onAction({ kind: 'set_stats', suspicion: Math.min(100, Math.round(state.suspicion) + 10) })}
                            className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-emerald-300 font-bold cursor-pointer"
                          >
                            +10
                          </button>
                        </div>
                      </div>
                      <input
                        disabled={!canControl}
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(state.suspicion)}
                        onChange={(e) =>
                          onAction({ kind: 'set_stats', suspicion: Number(e.target.value) })
                        }
                        className="w-full accent-purple-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between font-mono">
                        <span>{isAr ? 'ولاء العصابة (Loyalty)' : 'Gang Loyalty'}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!canControl}
                            onClick={() => onAction({ kind: 'set_stats', loyalty: Math.max(0, state.gang.loyalty - 10) })}
                            className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-rose-300 font-bold cursor-pointer"
                          >
                            -10
                          </button>
                          <span className="text-sky-400 w-10 text-center">{state.gang.loyalty}%</span>
                          <button
                            type="button"
                            disabled={!canControl}
                            onClick={() => onAction({ kind: 'set_stats', loyalty: Math.min(100, state.gang.loyalty + 10) })}
                            className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-emerald-300 font-bold cursor-pointer"
                          >
                            +10
                          </button>
                        </div>
                      </div>
                      <input
                        disabled={!canControl}
                        type="range"
                        min={0}
                        max={100}
                        value={state.gang.loyalty}
                        onChange={(e) =>
                          onAction({ kind: 'set_stats', loyalty: Number(e.target.value) })
                        }
                        className="w-full accent-sky-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between font-mono">
                          <span>Front Lv</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={!canControl || state.frontLevel <= 0}
                              onClick={() => onAction({ kind: 'set_stats', frontLevel: state.frontLevel - 1 })}
                              className="w-5 h-5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-rose-300 font-bold cursor-pointer"
                            >
                              -
                            </button>
                            <span className="text-emerald-400">{state.frontLevel + 1}/6</span>
                            <button
                              type="button"
                              disabled={!canControl || state.frontLevel >= 5}
                              onClick={() => onAction({ kind: 'set_stats', frontLevel: state.frontLevel + 1 })}
                              className="w-5 h-5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-emerald-300 font-bold cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <input
                          disabled={!canControl}
                          type="range"
                          min={0}
                          max={5}
                          value={state.frontLevel}
                          onChange={(e) =>
                            onAction({ kind: 'set_stats', frontLevel: Number(e.target.value) })
                          }
                          className="w-full accent-emerald-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between font-mono">
                          <span>Cargo Lv</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={!canControl || state.cargoLevel <= 0}
                              onClick={() => onAction({ kind: 'set_stats', cargoLevel: state.cargoLevel - 1 })}
                              className="w-5 h-5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-rose-300 font-bold cursor-pointer"
                            >
                              -
                            </button>
                            <span className="text-amber-400">{state.cargoLevel + 1}/6</span>
                            <button
                              type="button"
                              disabled={!canControl || state.cargoLevel >= 5}
                              onClick={() => onAction({ kind: 'set_stats', cargoLevel: state.cargoLevel + 1 })}
                              className="w-5 h-5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-emerald-300 font-bold cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <input
                          disabled={!canControl}
                          type="range"
                          min={0}
                          max={5}
                          value={state.cargoLevel}
                          onChange={(e) =>
                            onAction({ kind: 'set_stats', cargoLevel: Number(e.target.value) })
                          }
                          className="w-full accent-amber-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Instant Teleport */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
                    <div className="font-bold text-sky-300 flex items-center gap-1.5">
                      <Plane className="w-3.5 h-3.5" />
                      {isAr ? 'انتقال فوري لأي مدينة (Teleport)' : 'Instant Teleport (0d, 0 Customs)'}
                    </div>
                    <div className="flex gap-2">
                      <select
                        value={teleportCity}
                        onChange={(e) => setTeleportCity(e.target.value)}
                        className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-100"
                      >
                        {CITIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {isAr ? c.nameAr : c.nameEn}
                          </option>
                        ))}
                      </select>
                      <button
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'teleport', cityId: teleportCity })}
                        className="bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'انتقال' : 'Go'}
                      </button>
                    </div>
                  </div>

                  {/* Cargo Spawner */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
                    <div className="font-bold text-emerald-300">
                      {isAr ? 'مولّد البضاعة والنقاء (Cargo Spawner)' : 'Cargo & Purity Spawner'}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <select
                        value={spawnItem}
                        onChange={(e) => setSpawnItem(e.target.value)}
                        className="col-span-2 sm:col-span-1 min-h-[40px] sm:min-h-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-sm sm:text-xs text-zinc-100"
                      >
                        {COMMODITIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {isAr ? c.nameAr : c.nameEn}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={spawnQty}
                        onChange={(e) => setSpawnQty(Math.max(1, Number(e.target.value) || 1))}
                        className="min-h-[40px] sm:min-h-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 font-mono text-base sm:text-xs text-zinc-100"
                        placeholder="Qty"
                      />
                      <input
                        type="number"
                        step={0.05}
                        min={0.5}
                        max={1.5}
                        value={spawnPurity}
                        onChange={(e) => setSpawnPurity(Number(e.target.value) || 1)}
                        className="min-h-[40px] sm:min-h-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 font-mono text-base sm:text-xs text-zinc-100"
                        placeholder="Purity"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() =>
                          onAction({
                            kind: 'spawn_cargo',
                            commodityId: spawnItem,
                            qty: spawnQty,
                            purity: spawnPurity,
                          })
                        }
                        className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? `+ إضافة (${spawnQty})` : `+ Add (${spawnQty})`}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl || !(state.inventory[spawnItem]?.qty > 0)}
                        onClick={() =>
                          onAction({
                            kind: 'remove_cargo',
                            commodityId: spawnItem,
                            qty: spawnQty,
                          })
                        }
                        className="flex-1 bg-rose-600/25 hover:bg-rose-600/40 disabled:opacity-30 text-rose-200 border border-rose-500/40 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? `- سحب (${spawnQty})` : `- Remove (${spawnQty})`}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'clear_cargo' })}
                        className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-rose-300 px-3 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'تفريغ' : 'Clear'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* === TAB 2: TIME MACHINE & CRISIS DIRECTOR === */}
              {tab === 'time' && (
                <div className="space-y-4">
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2.5">
                    <div className="font-bold text-sky-300">
                      {isAr ? 'آلة الزمن والمحاكاة السريعة' : 'Time Machine & Fast-Forward'}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
                      {[1, 7, 30].map((d) => (
                        <button
                          key={d}
                          disabled={!canControl}
                          onClick={() => onAction({ kind: 'fast_forward', days: d })}
                          className="bg-sky-600/20 hover:bg-sky-600/35 disabled:opacity-30 text-sky-300 border border-sky-500/30 py-2 rounded-lg font-bold cursor-pointer"
                        >
                          +{d}d
                        </button>
                      ))}
                      <button
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'jump_election_eve' })}
                        className="bg-amber-600/20 hover:bg-amber-600/35 disabled:opacity-30 text-amber-300 border border-amber-500/30 py-2 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'قبل الانتخابات' : 'Election Eve'}
                      </button>
                    </div>

                    {isOnline && onForceNextTurn && (
                      <button
                        disabled={!canControl}
                        onClick={onForceNextTurn}
                        className="w-full bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-30 text-white py-2 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr
                          ? 'فرض إنهاء الدور للغرفة فورًا (Force Next Turn)'
                          : 'Force Next Room Turn Immediately'}
                      </button>
                    )}
                  </div>

                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2.5">
                    <div className="font-bold text-rose-400 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4" />
                      {isAr ? 'مخرج الأزمات والمداهمات الفورية' : 'Instant Crisis & Raid Director'}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'trigger_raid', agency: 'police' })}
                        className="bg-amber-950/60 hover:bg-amber-900/60 disabled:opacity-30 text-amber-300 border border-amber-500/40 py-2 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'مداهمة شرطة' : 'Police Raid'}
                      </button>
                      <button
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'trigger_raid', agency: 'fbi' })}
                        className="bg-rose-950/60 hover:bg-rose-900/60 disabled:opacity-30 text-rose-300 border border-rose-500/40 py-2 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'مداهمة FBI' : 'FBI Raid'}
                      </button>
                      <button
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'trigger_trial', agency: 'police' })}
                        className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-amber-200 py-2 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'حجز قسم الشرطة' : 'Police Custody'}
                      </button>
                      <button
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'trigger_trial', agency: 'fbi' })}
                        className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-rose-200 py-2 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'محاكمة FBI' : 'FBI Federal Trial'}
                      </button>
                      <button
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'trigger_audit' })}
                        className="bg-purple-950/60 hover:bg-purple-900/60 disabled:opacity-30 text-purple-300 border border-purple-500/40 py-2 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'تفتيش ضريبي' : 'Financial Audit'}
                      </button>
                      <button
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'trigger_election_now' })}
                        className="bg-sky-950/60 hover:bg-sky-900/60 disabled:opacity-30 text-sky-300 border border-sky-500/40 py-2 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'انتخابات الآن' : 'Election Now'}
                      </button>
                    </div>
                    <button
                      disabled={!canControl}
                      onClick={() => onAction({ kind: 'clear_crises' })}
                      className="w-full bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-30 text-emerald-300 border border-emerald-500/30 py-1.5 rounded-lg font-bold cursor-pointer"
                    >
                      {isAr ? 'تصفير أي مداهمة/محاكمة/خسارة' : 'Clear Active Raid / Trial / Game Over'}
                    </button>
                  </div>
                </div>
              )}

              {/* === TAB 3: MARKET & DROUGHT DIRECTOR === */}
              {tab === 'market' && (
                <div className="space-y-4">
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-3">
                    <div className="font-bold text-amber-300">
                      {isAr
                        ? `التحكم المباشر بسوق ${CITY_MAP[state.cityId]?.nameAr}`
                        : `Direct Market Control — ${CITY_MAP[state.cityId]?.nameEn}`}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={marketItem}
                        onChange={(e) => setMarketItem(e.target.value)}
                        className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-100"
                      >
                        {COMMODITIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {isAr ? c.nameAr : c.nameEn}
                          </option>
                        ))}
                      </select>

                      <select
                        value={marketStatus}
                        onChange={(e) => setMarketStatus(e.target.value as MarketItemStatus)}
                        className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-100"
                      >
                        <option value="normal">Normal</option>
                        <option value="surplus">Surplus</option>
                        <option value="shortage">Shortage</option>
                        <option value="crackdown">Crackdown</option>
                      </select>
                    </div>

                    <label className="block space-y-1">
                      <div className="flex justify-between font-mono">
                        <span>{isAr ? 'مؤشر العطش (Thirst)' : 'Drought Thirst'}</span>
                        <span className="text-amber-300">{marketThirst}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={marketThirst}
                        onChange={(e) => setMarketThirst(Number(e.target.value))}
                        className="w-full accent-amber-500"
                      />
                    </label>

                    <label className="block space-y-1">
                      <div className="flex justify-between font-mono">
                        <span>{isAr ? 'التشبّع (Saturation)' : 'Saturation'}</span>
                        <span className="text-sky-300">{marketSat.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-0.6}
                        max={0.6}
                        step={0.05}
                        value={marketSat}
                        onChange={(e) => setMarketSat(Number(e.target.value))}
                        className="w-full accent-sky-500"
                      />
                    </label>

                    <button
                      disabled={!canControl}
                      onClick={() =>
                        onAction({
                          kind: 'set_market_item',
                          commodityId: marketItem,
                          status: marketStatus,
                          thirst: marketThirst,
                          saturation: marketSat,
                        })
                      }
                      className="w-full bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 font-bold py-2 rounded-lg cursor-pointer"
                    >
                      {isAr ? 'تطبيق على السوق فورًا' : 'Apply Market Override'}
                    </button>

                    <button
                      disabled={!canControl}
                      onClick={() => onAction({ kind: 'clear_route_heat' })}
                      className="w-full bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-200 py-1.5 rounded-lg font-semibold cursor-pointer"
                    >
                      {isAr ? 'تصفير حرارة كل المسارات (Route Heat)' : 'Reset All Route Heat'}
                    </button>
                  </div>
                </div>
              )}

              {/* === TAB 4: EMPIRE, GANG & COUNCIL === */}
              {tab === 'empire' && (
                <div className="space-y-4">
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2.5">
                    <div className="font-bold text-emerald-300">
                      {isAr ? 'توليد المنشآت الإنتاجية فورًا' : 'Instant Production Asset Spawner'}
                    </div>
                    <div className="flex gap-2">
                      <select
                        value={assetType}
                        onChange={(e) => setAssetType(e.target.value as AssetTypeId)}
                        className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-zinc-100"
                      >
                        {ASSET_BLUEPRINTS.map((bp) => (
                          <option key={bp.id} value={bp.id}>
                            {isAr ? bp.nameAr : bp.nameEn}
                          </option>
                        ))}
                      </select>
                      <select
                        value={assetTier}
                        onChange={(e) => setAssetTier(Number(e.target.value))}
                        className="min-h-[40px] sm:min-h-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 font-mono text-base sm:text-xs text-zinc-100"
                      >
                        {[1, 2, 3, 4].map((t) => (
                          <option key={t} value={t}>
                            Tier {t}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() =>
                          onAction({ kind: 'spawn_asset', typeId: assetType, tier: assetTier })
                        }
                        className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? '+ بناء فوري' : '+ Spawn Asset'}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl || (state.assets?.length ?? 0) === 0}
                        onClick={() => onAction({ kind: 'remove_last_asset' })}
                        className="bg-rose-600/25 hover:bg-rose-600/40 disabled:opacity-30 text-rose-200 border border-rose-500/40 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? '- حذف آخر مصنع' : '- Remove Last'}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl || (state.assets?.length ?? 0) === 0}
                        onClick={() => onAction({ kind: 'fill_assets_storage' })}
                        className="bg-sky-600/25 hover:bg-sky-600/40 disabled:opacity-30 text-sky-200 border border-sky-500/40 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'ملء المخازن' : 'Fill Storage'}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl || (state.assets?.length ?? 0) === 0}
                        onClick={() => onAction({ kind: 'adjust_assets_heat', delta: -25 })}
                        className="bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-30 text-emerald-300 border border-emerald-500/35 py-1.5 rounded-lg font-bold cursor-pointer font-mono"
                      >
                        {isAr ? '-25% حرارة' : '-25% Heat'}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl || (state.assets?.length ?? 0) === 0}
                        onClick={() => onAction({ kind: 'adjust_assets_heat', delta: 25 })}
                        className="bg-rose-600/25 hover:bg-rose-600/40 disabled:opacity-30 text-rose-200 border border-rose-500/40 py-1.5 rounded-lg font-bold cursor-pointer font-mono"
                      >
                        {isAr ? '+25% حرارة' : '+25% Heat'}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl || (state.assets?.length ?? 0) === 0}
                        onClick={() => onAction({ kind: 'clear_assets' })}
                        className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-rose-300 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'حذف الكل' : 'Clear Assets'}
                      </button>
                    </div>
                  </div>

                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2.5">
                    <div className="font-bold text-amber-300 flex items-center gap-1.5">
                      <Crown className="w-4 h-4" />
                      {isAr ? 'العصابة ومجلس العرّاب (- / +)' : 'Gang & Godfather Council (- / +)'}
                    </div>
                    {(() => {
                      const ng = normalizeGangState(state.gang);
                      return (
                        <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                          {[
                            {
                              label: isAr ? 'مخزن سلاح' : 'Armory',
                              val: `Lv.${ng.armoryLevel + 1}`,
                              onMinus: () => onAction({ kind: 'adjust_gang', armoryDelta: -1 }),
                              onPlus: () => onAction({ kind: 'adjust_gang', armoryDelta: 1 }),
                            },
                            {
                              label: isAr ? 'مخزن ذخيرة' : 'Ammo Depot',
                              val: `Lv.${ng.ammoDepotLevel + 1}`,
                              onMinus: () => onAction({ kind: 'adjust_gang', ammoDepotDelta: -1 }),
                              onPlus: () => onAction({ kind: 'adjust_gang', ammoDepotDelta: 1 }),
                            },
                            {
                              label: isAr ? 'عقيدة قتال' : 'Combat Doc',
                              val: `T${ng.enforcerTier}/4`,
                              onMinus: () => onAction({ kind: 'adjust_gang', enforcerTierDelta: -1 }),
                              onPlus: () => onAction({ kind: 'adjust_gang', enforcerTierDelta: 1 }),
                            },
                            {
                              label: isAr ? 'عقيدة توزيع' : 'Runner Doc',
                              val: `T${ng.runnerTier}/4`,
                              onMinus: () => onAction({ kind: 'adjust_gang', runnerTierDelta: -1 }),
                              onPlus: () => onAction({ kind: 'adjust_gang', runnerTierDelta: 1 }),
                            },
                            {
                              label: isAr ? 'مقاتلون R1' : 'Soldiers',
                              val: `×${ng.combatUnits.soldiers}`,
                              onMinus: () => onAction({ kind: 'adjust_gang', combatRank: { id: 'soldiers', delta: -2 } }),
                              onPlus: () => onAction({ kind: 'adjust_gang', combatRank: { id: 'soldiers', delta: 2 } }),
                            },
                            {
                              label: isAr ? 'قوات خاصة R4' : 'SpecOps',
                              val: `×${ng.combatUnits.specops}`,
                              onMinus: () => onAction({ kind: 'adjust_gang', combatRank: { id: 'specops', delta: -1 } }),
                              onPlus: () => onAction({ kind: 'adjust_gang', combatRank: { id: 'specops', delta: 1 } }),
                            },
                            {
                              label: isAr ? 'موزّعون R1' : 'Mules',
                              val: `×${ng.runnerUnits.mules}`,
                              onMinus: () => onAction({ kind: 'adjust_gang', runnerRank: { id: 'mules', delta: -2 } }),
                              onPlus: () => onAction({ kind: 'adjust_gang', runnerRank: { id: 'mules', delta: 2 } }),
                            },
                            {
                              label: isAr ? 'كابو R4' : 'Capos',
                              val: `×${ng.runnerUnits.capos}`,
                              onMinus: () => onAction({ kind: 'adjust_gang', runnerRank: { id: 'capos', delta: -1 } }),
                              onPlus: () => onAction({ kind: 'adjust_gang', runnerRank: { id: 'capos', delta: 1 } }),
                            },
                          ].map((g) => (
                            <div
                              key={g.label}
                              className="flex items-center justify-between gap-1 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1"
                            >
                              <span className="text-zinc-300 truncate font-sans text-[10px]">
                                {g.label}: <strong className="font-mono text-amber-300">{g.val}</strong>
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={!canControl}
                                  onClick={g.onMinus}
                                  className="w-6 h-6 rounded bg-rose-600/20 hover:bg-rose-600/35 disabled:opacity-30 text-rose-300 border border-rose-500/30 font-bold cursor-pointer"
                                >
                                  -
                                </button>
                                <button
                                  type="button"
                                  disabled={!canControl}
                                  onClick={g.onPlus}
                                  className="w-6 h-6 rounded bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-30 text-emerald-300 border border-emerald-500/30 font-bold cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'max_gang_gear' })}
                        className="bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 font-bold py-2 rounded-lg cursor-pointer"
                      >
                        {isAr ? '+ أقصى عصابة وسلاح' : '+ Max Gang & Gear'}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'reset_gang_gear' })}
                        className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-rose-300 font-bold py-2 rounded-lg cursor-pointer"
                      >
                        {isAr ? '- تصفير العصابة' : '- Reset Gang'}
                      </button>
                      <button
                        disabled={!canControl}
                        onClick={() =>
                          onAction({
                            kind: 'become_godfather',
                            actorId: myActorId,
                            actorName: myActorName,
                          })
                        }
                        className="bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-30 text-white font-bold py-2 rounded-lg cursor-pointer"
                      >
                        {isAr ? 'تنصيب كعرّاب' : 'Become Godfather'}
                      </button>
                      <button
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'reset_decree_cooldown' })}
                        className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-200 font-bold py-2 rounded-lg cursor-pointer"
                      >
                        {isAr ? 'تصفير Cooldown' : 'Reset Decree CD'}
                      </button>
                    </div>
                  </div>

                  {/* Black Ledger 2.0 Quick Lab Controls */}
                  <div className="bg-zinc-900 border border-rose-500/35 rounded-xl p-3 space-y-2.5">
                    <div className="font-bold text-rose-300 flex items-center justify-between">
                      <span>{isAr ? 'أدوات اختبار Black Ledger 2.0' : 'Black Ledger 2.0 Lab Controls'}</span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {state.gameMode === 'domination' ? 'CARTEL WAR' : 'TYCOON'} • Legit {state.council.legitimacy ?? 75}%
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() =>
                          onAction({
                            kind: 'set_game_mode',
                            gameMode: state.gameMode === 'domination' ? 'tycoon' : 'domination',
                          })
                        }
                        className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-rose-500/40 text-rose-200 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {state.gameMode === 'domination'
                          ? isAr ? 'تحويل ← Tycoon' : 'Switch → Tycoon'
                          : isAr ? 'تحويل ← Cartel War' : 'Switch → Cartel War'}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'boost_local_monopoly', commodityId: 'cocaine', delta: 40 })}
                        className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-amber-500/40 text-amber-200 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? '+40% احتكار محلي' : '+40% Local Share'}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'set_council_legitimacy', legitimacy: 15 })}
                        className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-fuchsia-500/40 text-fuchsia-200 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'شرعية 15% (انقلاب)' : 'Legit 15% (Coup)'}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl || state.rivals.length === 0}
                        onClick={() => onAction({ kind: 'spawn_war_ultimatum' })}
                        className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-rose-500/40 text-rose-300 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'توليد إنذار حرب' : 'Spawn Ultimatum'}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'clear_warfare_cooldowns' })}
                        className="col-span-2 sm:col-span-2 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-emerald-500/40 text-emerald-300 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'تصفير انتظار الغارات والعقوبات' : 'Clear Raid CD & Sanctions'}
                      </button>
                    </div>
                  </div>

                  {/* 3-Pillar Quick Lab Controls */}
                  <div className="bg-zinc-900 border border-amber-500/35 rounded-xl p-3 space-y-2.5">
                    <div className="font-bold text-amber-300 flex items-center justify-between">
                      <span>{isAr ? 'تحكم المحاور الثلاثة (Wanted / Mafia / Bulk)' : '3-Pillar Lab Controls (Wanted / Mafia / Bulk)'}</span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {wantedStarsLive}★ • {underworldScoreLive > 0 ? `+${underworldScoreLive}` : underworldScoreLive}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'set_wanted', points: 0, identified: false, clearCooldowns: true })}
                        className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-emerald-500/40 text-emerald-300 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
                      >
                        0★ Ghost
                      </button>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'set_wanted', points: 700, identified: true, clearCooldowns: true })}
                        className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-amber-500/40 text-amber-300 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
                      >
                        3★ FBI (700)
                      </button>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'set_wanted', points: 2150, identified: true, clearCooldowns: true })}
                        className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-rose-500/40 text-rose-300 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
                      >
                        5★ Interpol (2150)
                      </button>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'set_underworld_rep', score: -1350, clearCooldowns: true })}
                        className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-rose-500/40 text-rose-300 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        Infamous (-1350)
                      </button>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'set_underworld_rep', score: 0, clearCooldowns: true })}
                        className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-zinc-700 text-zinc-200 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        Unmarked (0)
                      </button>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'set_underworld_rep', score: 1350, clearCooldowns: true })}
                        className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-emerald-500/40 text-emerald-300 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        Untouchable (+1350)
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'spawn_kompromat', agency: 'fbi', tier: 3 })}
                        className="bg-amber-600/20 hover:bg-amber-600/35 disabled:opacity-30 border border-amber-500/45 text-amber-200 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? '+ ملف ابتزاز FBI T3' : '+ Spawn FBI T3 File'}
                      </button>
                      <button
                        type="button"
                        disabled={!canControl}
                        onClick={() => onAction({ kind: 'refresh_bulk_tenders' })}
                        className="bg-fuchsia-600/20 hover:bg-fuchsia-600/35 disabled:opacity-30 border border-fuchsia-500/45 text-fuchsia-200 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        {isAr ? 'توليد حاويات كارتيل' : 'Spawn Bulk Tenders'}
                      </button>
                    </div>
                  </div>

                  {/* Simulation Presets */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
                    <div className="font-bold text-fuchsia-300 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      {isAr ? 'قوالب سيناريوهات جاهزة (Presets)' : 'One-Click Simulation Presets'}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'bankrupt_recovery', ar: 'حافة الإفلاس', en: 'Bankrupt Recovery' },
                          { id: 'mid_cartel', ar: 'إمبراطورية المصانع', en: 'Mid-Game Cartel' },
                          { id: 'fbi_most_wanted', ar: 'المطلوب رقم 1 (FBI)', en: 'FBI Most Wanted' },
                          { id: 'endgame_tycoon', ar: 'الملياردير (Endgame)', en: 'Endgame Tycoon' },
                        ] as { id: SandboxPresetId; ar: string; en: string }[]
                      ).map((pr) => (
                        <button
                          key={pr.id}
                          disabled={!canControl}
                          onClick={() => onAction({ kind: 'apply_preset', presetId: pr.id })}
                          className="bg-zinc-950 hover:bg-zinc-800 disabled:opacity-30 border border-zinc-700 text-zinc-100 py-2 px-2.5 rounded-lg font-semibold cursor-pointer text-start"
                        >
                          {isAr ? pr.ar : pr.en}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* === TAB 5: LIVE MATH X-RAY & A/B SNAPSHOTS === */}
              {tab === 'lab' && xray && (
                <div className="space-y-4">
                  {/* Live Math X-Ray */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2">
                    <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                      <Activity className="w-4 h-4" />
                      {isAr ? 'كاشف أرقام المحرك (Live Math X-Ray)' : 'Live Engine Math X-Ray'}
                    </div>

                    <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                      <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2">
                        <div className="text-zinc-500">
                          {isAr ? 'صافي التدفق اليومي' : 'Net Daily Cashflow'}
                        </div>
                        <div
                          className={`font-bold ${
                            xray.netDailyCashflow >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {xray.netDailyCashflow === 0
                            ? '$0/d'
                            : xray.netDailyCashflow > 0
                            ? `+$${xray.netDailyCashflow.toLocaleString()}/d`
                            : `-$${Math.abs(xray.netDailyCashflow).toLocaleString()}/d`}
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          {xray.dailyFrontIncome > 0
                            ? `+$${xray.dailyFrontIncome.toLocaleString()}`
                            : '$0'}{' '}
                          /{' '}
                          {xray.dailyUpkeepTotal > 0
                            ? `-$${xray.dailyUpkeepTotal.toLocaleString()}`
                            : '$0'}
                        </div>
                      </div>

                      <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2">
                        <div className="text-zinc-500">
                          {isAr ? 'احتمال المداهمة الليلة' : 'Raid Odds Tonight'}
                        </div>
                        <div
                          className={`font-bold ${
                            xray.tonightRaidProbPct > 0 ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {xray.tonightRaidProbPct}%
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          Cool: -{xray.dailyHeatDecay}/d • Floor: {xray.heatFloor}%
                        </div>
                      </div>

                      <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2">
                        <div className="text-zinc-500">
                          {isAr ? 'القوة النارية والهروب' : 'Firepower & Escape'}
                        </div>
                        <div className="font-bold text-sky-300">
                          FP: {xray.activeFirepower}
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          Esc: Pol {xray.escapePolicePct}% / FBI {xray.escapeFbiPct}%
                        </div>
                      </div>

                      <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2">
                        <div className="text-zinc-500">
                          {isAr ? 'المطلوبية والسمعة' : 'Wanted & Underworld'}
                        </div>
                        <div className="font-bold text-amber-300">
                          {xray.wantedStars}★ ({xray.wantedPoints} WP) • {xray.underworldScore > 0 ? `+${xray.underworldScore}` : xray.underworldScore}
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          {xray.wantedIdentified ? 'ID' : 'GHOST'} • Escort: {xray.convoyEscortFp} FP
                        </div>
                      </div>
                    </div>

                    {xray.thirstHotspots.length > 0 && (
                      <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2 text-[11px]">
                        <div className="text-amber-300 font-bold mb-1">
                          {isAr ? 'بؤر العطش العالمية' : 'Global Thirst Hotspots'}
                        </div>
                        <div className="flex flex-wrap gap-1.5 font-mono">
                          {xray.thirstHotspots.map((h, i) => (
                            <span
                              key={i}
                              className="bg-amber-500/15 text-amber-200 border border-amber-500/30 px-1.5 py-0.5 rounded"
                            >
                              {CITY_MAP[h.cityId]?.nameEn}: {COMMODITY_MAP[h.commodityId]?.nameEn}{' '}
                              {h.thirst}%
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* A/B State Snapshots */}
                  {!isOnline && (
                    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2.5">
                      <div className="font-bold text-sky-300 flex items-center gap-1.5">
                        <Camera className="w-4 h-4" />
                        {isAr ? 'لقطات المقارنة A/B (State Snapshots)' : 'A/B State Snapshots'}
                      </div>
                      <div className="space-y-1.5">
                        {['1', '2', '3'].map((slot) => {
                          const snap = snapshots[slot];
                          return (
                            <div
                              key={slot}
                              className="flex items-center justify-between gap-2 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2"
                            >
                              <div className="font-mono text-[11px]">
                                <span className="font-bold text-zinc-200">#{slot}</span>{' '}
                                <span className="text-zinc-500">
                                  {snap
                                    ? `D${snap.day} • ${CITY_MAP[snap.cityId]?.nameEn || snap.cityId}`
                                    : isAr
                                    ? 'فارغ'
                                    : 'Empty'}
                                </span>
                              </div>
                              <div className="flex gap-1.5">
                                <button
                                  onClick={() => saveSnap(slot)}
                                  className="px-2 py-1 rounded bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 font-bold cursor-pointer"
                                >
                                  {isAr ? 'حفظ' : 'Save'}
                                </button>
                                <button
                                  disabled={!snap}
                                  onClick={() => restoreSnap(slot)}
                                  className="flex items-center gap-1 px-2 py-1 rounded bg-emerald-600/25 hover:bg-emerald-600/40 disabled:opacity-30 text-emerald-200 font-bold cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  {isAr ? 'استرجاع' : 'Load'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* JSON Export / Import */}
                      <div className="pt-2 border-t border-zinc-800 space-y-2">
                        <div className="flex gap-2">
                          <button
                            onClick={handleExportJson}
                            className="flex-1 flex items-center justify-center gap-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 py-1.5 rounded-lg font-semibold cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {isAr ? 'تصدير JSON' : 'Export JSON'}
                          </button>
                          <button
                            disabled={!jsonBox.trim()}
                            onClick={handleImportJson}
                            className="flex-1 flex items-center justify-center gap-1 bg-fuchsia-600/30 hover:bg-fuchsia-600/50 disabled:opacity-30 text-fuchsia-200 border border-fuchsia-500/40 py-1.5 rounded-lg font-semibold cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            {isAr ? 'استيراد JSON' : 'Import JSON'}
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={jsonBox}
                          onChange={(e) => setJsonBox(e.target.value)}
                          placeholder={
                            isAr ? 'الصق JSON هنا للاستيراد...' : 'Paste GameState JSON here...'
                          }
                          className="w-full bg-zinc-950 border border-zinc-700 rounded-lg p-2 font-mono text-[10px] text-zinc-300"
                        />
                        {jsonMsg && (
                          <div
                            className={`text-[11px] font-semibold ${
                              jsonMsg.isError ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {jsonMsg.text}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};