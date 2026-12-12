import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  ChevronDown,
  DollarSign,
  EyeOff,
  Flag,
  Flame,
  FlaskConical,
  Globe,
  Home,
  GraduationCap,
  GripHorizontal,
  Lock,
  Menu,
  Package,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Skull,
  Sparkles,
  Star,
  Trophy,
  User,
  Wallet,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { DifficultyLevel, DurationMode, GameMode, GameState, Lang } from '../engine/types';
import { MODE_CONFIGS } from '../data/modes';
import { evaluateVictoryGoalStatus } from '../engine/victory';
import { SandboxPolicy } from '../engine/sandbox';
import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { DURATION_CONFIGS } from '../data/upgrades';
import { getCargoCapacity, getCargoUsed, getNetWorth } from '../engine/market';
import { isBankrupt } from '../engine/turnProcessor';
import { AlertCategory, AlertTargetRoute, AlertVisualTier, computeOperationalAlerts, getAlertVisualTier, getHeatAlertTier, isHeatApex } from '../engine/alerts';
import { LATEST_GAME_UPDATE } from '../data/updates';
import { getReputationEffects } from '../engine/reputation';
import { getPlayerWantedStars, normalizeWantedState } from '../engine/wanted';
import {
  getPlayerUnderworldAlignment,
  normalizeUnderworldRepState,
} from '../engine/underworld';
import { ProfileAvatar } from './ProfileAvatar';
import { RankEmblem } from './RankEmblem';
import { OverlayPortal } from './ui/OverlayPortal';
import { formatMoney } from '../utils/format';
import { useDraggable } from '../hooks/useDraggable';
import { subscribeNestedBack } from '../utils/nativeBridge';
import { UiTheme } from '../utils/themeManager';

interface Props {
  state: GameState;
  lang: Lang;
  myActorId?: string;
  sandboxEnabled?: boolean;
  sandboxPolicy?: SandboxPolicy;
  isOnline?: boolean;
  roomCode?: string;
  onToggleSandbox?: () => void;
  onOpenSandbox?: () => void;
  onOpenMultiplayer?: () => void;
  onChangeDifficulty?: (diff: DifficultyLevel) => void;
  onChangeGameMode?: (gameMode: GameMode) => void;
  onOpenVictoryModal?: () => void;
  tutorialActive?: boolean;
  tutorialCompletedCount?: number;
  onOpenTutorial?: () => void;
  uiTheme?: UiTheme;
  onToggleTheme?: () => void;
  onToggleLang: () => void;
  onOpenCodex: () => void;
  onOpenUpdates?: () => void;
  onOpenProfile?: () => void;
  onOpenMainMenu?: () => void;
  characterName?: string;
  profileAvatarId?: string;
  profileFrameId?: string;
  onOpenReputation: () => void;
  onOpenSaves: () => void;
  onOpenCargo: () => void;
  onOpenLedger: () => void;
  onOpenHeat: () => void;
  onOpenLaw?: () => void;
  onOpenMafia?: () => void;
  onNavigateAlert?: (route: AlertTargetRoute, subView?: string, focusEntityId?: string) => void;
  alertsMuted?: boolean;
  onToggleAlertsMuted?: () => void;
  dismissedAlertIds?: string[];
  onDismissAlert?: (id: string) => void;
  onRestoreDismissedAlerts?: () => void;
  rewindTargetDay?: number | null;
  rewindDepth?: number;
  onRewindDay?: () => void;
  onNewGame: (mode: DurationMode) => void;
  onPayDebt: (amount: number) => void;
  onSurrender: () => void;
}

function formatCompactMoney(amount: number): string {
  const neg = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) return `${neg}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${neg}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${neg}$${(abs / 1_000).toFixed(1)}K`;
  return `${neg}$${Math.round(abs).toLocaleString('en-US')}`;
}

export const TopBar: React.FC<Props> = React.memo(({
  state,
  lang,
  myActorId = 'player',
  sandboxEnabled = false,
  sandboxPolicy = 'open',
  isOnline = false,
  roomCode,
  onToggleSandbox,
  onOpenSandbox,
  onOpenMultiplayer,
  onChangeDifficulty,
  onChangeGameMode,
  onOpenVictoryModal,
  tutorialActive = false,
  tutorialCompletedCount = 0,
  onOpenTutorial,
  uiTheme = 'classic',
  onToggleTheme,
  onToggleLang,
  onOpenCodex,
  onOpenUpdates,
  onOpenProfile,
  onOpenMainMenu,
  characterName,
  profileAvatarId = 'noir_fedora',
  profileFrameId = 'obsidian_matte',
  onOpenReputation,
  onOpenSaves,
  onOpenCargo,
  onOpenLedger,
  onOpenHeat,
  onOpenLaw,
  onOpenMafia,
  onNavigateAlert,
  alertsMuted = false,
  onToggleAlertsMuted,
  dismissedAlertIds = [],
  onDismissAlert,
  onRestoreDismissedAlerts,
  rewindTargetDay = null,
  rewindDepth = 0,
  onRewindDay,
  onNewGame,
  onPayDebt,
  onSurrender,
}) => {
  const isAr = lang === 'ar';
  const city = CITY_MAP[state.cityId] || CITY_MAP.bronx;
  const netWorth = getNetWorth(state, myActorId);
  const isCrisis = Boolean(
    state.gameOver ||
      state.activeRaid ||
      state.activeTrial ||
      state.council?.electionPending
  );
  const cargoUsed = getCargoUsed(state.inventory);
  const cargoCap = getCargoCapacity(state);
  const repFx = getReputationEffects(state, myActorId);
  const layLowDays = state.heatOps?.layingLowDaysLeft ?? 0;
  const wantedState = normalizeWantedState(state.wanted);
  const wantedStars = getPlayerWantedStars(state);
  const uwState = normalizeUnderworldRepState(state.underworldRep);
  const uwAlign = getPlayerUnderworldAlignment(state);

  const totalCash = state.dirtyCash + state.cleanCash;
  const maxPayable = Math.floor(Math.min(state.debt, totalCash));

  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [customDebtAmt, setCustomDebtAmt] = useState<string>('');
  const [surrenderModalOpen, setSurrenderModalOpen] = useState(false);
  const debtDrag = useDraggable({ enabled: debtModalOpen, resetKey: debtModalOpen });
  const surrenderDrag = useDraggable({ enabled: surrenderModalOpen, resetKey: surrenderModalOpen });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertCatFilter, setAlertCatFilter] = useState<'all' | AlertCategory>('all');
  const [alertTierFilter, setAlertTierFilter] = useState<'all' | AlertVisualTier>('all');
  const allAlerts = computeOperationalAlerts(state, myActorId);
  const dismissedSet = new Set(dismissedAlertIds);
  const alerts = allAlerts.filter((a) => !dismissedSet.has(a.id));
  const hiddenAlertsCount = Math.max(0, allAlerts.length - alerts.length);
  const filteredAlerts = alerts.filter((a) => {
    if (alertCatFilter !== 'all' && a.category !== alertCatFilter) return false;
    if (alertTierFilter !== 'all' && getAlertVisualTier(a) !== alertTierFilter) return false;
    return true;
  });
  const goalStatus = evaluateVictoryGoalStatus(state, myActorId);
  const criticalAlertsCount = alerts.filter((a) => a.priority === 'critical').length;
  const dangerAlertsCount = alerts.filter((a) => a.severity === 'danger').length;

  const isDebtModalOpen = debtModalOpen && state.debt > 0;
  const isSurrenderModalOpen = surrenderModalOpen && !state.gameOver;

  useEffect(() => {
    if (!confirmRestart) return;
    const t = setTimeout(() => setConfirmRestart(false), 4000);
    return () => clearTimeout(t);
  }, [confirmRestart]);

  useEffect(() => {
    if (
      !isDebtModalOpen &&
      !isSurrenderModalOpen &&
      !mobileMenuOpen &&
      !desktopMenuOpen &&
      !alertsOpen
    )
      return;
    const closeAll = () => {
      setDebtModalOpen(false);
      setSurrenderModalOpen(false);
      setMobileMenuOpen(false);
      setDesktopMenuOpen(false);
      setConfirmRestart(false);
      setAlertsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAll();
    };
    window.addEventListener('keydown', onKey);
    const unsubBack = subscribeNestedBack(closeAll);
    return () => {
      window.removeEventListener('keydown', onKey);
      unsubBack();
    };
  }, [isDebtModalOpen, isSurrenderModalOpen, mobileMenuOpen, desktopMenuOpen, alertsOpen]);

  const openDebtModal = () => {
    if (state.debt <= 0 || maxPayable <= 0) return;
    const defaultAmt = Math.min(maxPayable, Math.max(1, Math.round(state.debt * 0.25)));
    setCustomDebtAmt(String(defaultAmt));
    setMobileMenuOpen(false);
    setDebtModalOpen(true);
  };

  const parsedAmount = Math.floor(
    Math.max(0, Math.min(maxPayable, Number(customDebtAmt) || 0))
  );

  const handleApplyPct = (pct: number) => {
    const target =
      pct === 100 ? state.debt : Math.max(1, Math.round((state.debt * pct) / 100));
    const capped = Math.min(maxPayable, target);
    setCustomDebtAmt(String(capped));
  };

  const handleConfirmPayDebt = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCrisis || parsedAmount <= 0) return;
    onPayDebt(parsedAmount);
    if (parsedAmount >= state.debt) {
      setDebtModalOpen(false);
    } else {
      const nextRemDebt = Math.max(0, state.debt - parsedAmount);
      const nextMax = Math.floor(
        Math.min(nextRemDebt, Math.max(0, totalCash - parsedAmount))
      );
      setCustomDebtAmt(
        String(Math.min(nextMax, Math.max(1, Math.round(nextRemDebt * 0.25))))
      );
    }
  };

  const remainingDebtPreview = Math.max(0, state.debt - parsedAmount);
  const dailyInterestSaved = Math.round(parsedAmount * (state.debtInterestRate || 0));

  const previewDirtyAfterDebt =
    state.dirtyCash >= parsedAmount ? state.dirtyCash - parsedAmount : 0;
  const previewCleanAfterDebt =
    state.dirtyCash >= parsedAmount
      ? state.cleanCash
      : Math.max(0, state.cleanCash - (parsedAmount - state.dirtyCash));
  const willTriggerBankruptcy =
    parsedAmount > 0 &&
    isBankrupt(
      {
        ...state,
        dirtyCash: previewDirtyAfterDebt,
        cleanCash: previewCleanAfterDebt,
        debt: remainingDebtPreview,
      },
      myActorId
    );

  // 4-Stage Semantic Heat Color Ladder: Calm (Neutral) -> Caution (Yellow) -> Danger (Orange) -> Critical (Red / Apex Pulsing Red)
  const heatTier = getHeatAlertTier(state.heat, state.difficulty || 'medium');
  const heatApex = isHeatApex(state.heat);
  const heatBadgeClass =
    heatTier === 'critical' && heatApex
      ? 'bg-red-950/95 border-red-400 text-red-50 ring-1 ring-red-500/60 animate-pulse shadow-[0_0_16px_rgba(239,68,68,0.35)]'
      : heatTier === 'critical'
      ? 'bg-rose-950/85 border-rose-500 text-rose-100 shadow-[0_0_12px_rgba(225,29,72,0.22)]'
      : heatTier === 'danger'
      ? 'bg-orange-950/75 border-orange-500/80 text-orange-200 shadow-[0_0_10px_rgba(249,115,22,0.18)]'
      : heatTier === 'caution'
      ? 'bg-yellow-950/60 border-yellow-400/65 text-yellow-200'
      : 'bg-white/[0.04] border-white/[0.1] text-zinc-300';

  return (
    <>
      <header className="bg-[#0a0a0e]/92 backdrop-blur-xl border-b border-amber-500/15 sticky top-0 z-30 pt-safe shadow-[0_8px_32px_rgba(0,0,0,0.55)]">
        {/* ================= PHONE SLIM HUD (< 1024px) ================= */}
        <div className="lg:hidden px-2.5 pt-2.5 pb-2 space-y-1.5">
          {/* Top Block: Clickable Boss Portrait Square (Avatar + Name) beside Status & Tactical Rows */}
          <div className="flex items-stretch gap-2">
            {onOpenProfile && (
              <button
                type="button"
                data-hud-profile-card="mobile"
                onClick={onOpenProfile}
                title={
                  isAr
                    ? `ملف الزعيم: ${characterName || 'The Boss'}`
                    : `Boss Profile: ${characterName || 'The Boss'}`
                }
                className="w-[56px] shrink-0 flex flex-col items-center justify-center gap-0.5 p-1 rounded-xl bg-zinc-900/95 hover:bg-zinc-800/95 active:scale-95 border border-amber-500/35 hover:border-amber-400/70 cursor-pointer transition"
              >
                <ProfileAvatar avatarId={profileAvatarId} frameId={profileFrameId} size="xs" />
                <span className="text-[9px] font-bold text-zinc-100 max-w-[48px] truncate leading-tight">
                  {characterName || 'The Boss'}
                </span>
              </button>
            )}
            <div className="flex-1 min-w-0 space-y-1.5">
          {/* Row 1: Rank, Day, Full City Name, Live Badges & Menu */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              {!onOpenProfile && (
                <span className="font-display font-extrabold text-xs tracking-[0.16em] bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-transparent shrink-0">
                  BL
                </span>
              )}
              <button
                type="button"
                onClick={onOpenReputation}
                title={isAr ? repFx.rankConfig.nameAr : repFx.rankConfig.nameEn}
                className={`inline-flex items-center gap-1 text-[10px] font-mono font-black border rounded-md px-1.5 py-0.5 shrink-0 cursor-pointer transition ${
                  repFx.isSnitch
                    ? 'bg-rose-950/80 text-rose-300 border-rose-500/70'
                    : repFx.rankConfig.badgeColor
                }`}
              >
                <RankEmblem rank={repFx.rank} isSnitch={repFx.isSnitch} size={13} />
                <span>{isAr ? `ر${repFx.rank}` : `R${repFx.rank}`}</span>
              </button>
              <span className="text-[11px] font-mono font-bold text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-md px-1.5 py-0.5 shrink-0">
                {isAr ? `ي${state.day}` : `D${state.day}`}
                {state.maxDays ? `/${state.maxDays}` : ''}
              </span>
              {!isOnline && (state.difficulty === 'hard' || state.difficulty === 'legendary') && (
                <span
                  title={
                    isAr
                      ? DIFFICULTY_CONFIGS[state.difficulty].descAr
                      : DIFFICULTY_CONFIGS[state.difficulty].descEn
                  }
                  className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded-md border shrink-0 ${
                    state.difficulty === 'legendary'
                      ? 'bg-rose-950/80 text-rose-300 border-rose-500/60'
                      : 'bg-amber-950/75 text-amber-300 border-amber-500/50'
                  }`}
                >
                  {state.difficulty === 'legendary' ? 'LEG' : 'HRD'}
                </span>
              )}
              <span className="text-xs font-bold text-zinc-100 truncate">
                {isAr ? city.nameAr : city.nameEn}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isOnline && (
                <span className="inline-flex items-center gap-1 text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
                  {roomCode || 'MP'}
                </span>
              )}
              {!isOnline && !tutorialActive && onRewindDay && rewindTargetDay !== null && (
                <button
                  type="button"
                  data-topbar-rewind="mobile"
                  onClick={onRewindDay}
                  title={
                    isAr
                      ? `العودة بالزمن إلى اليوم ${rewindTargetDay} (محفوظ ${rewindDepth} أيام)`
                      : `Rewind time to Day ${rewindTargetDay} (${rewindDepth}d saved)`
                  }
                  aria-label={
                    isAr
                      ? `العودة بالزمن إلى اليوم ${rewindTargetDay}`
                      : `Rewind to Day ${rewindTargetDay}`
                  }
                  className="inline-flex items-center gap-1 min-h-[36px] text-[10px] font-mono font-black px-2 py-1 rounded-lg bg-amber-500/20 active:bg-amber-500/40 text-amber-200 border border-amber-400/60 shrink-0 cursor-pointer transition active:scale-95"
                >
                  <RotateCcw className="w-3 h-3 text-amber-300 shrink-0" />
                  <span>{isAr ? `ي${rewindTargetDay}` : `D${rewindTargetDay}`}</span>
                </button>
              )}
              {onToggleTheme && (
                <button
                  type="button"
                  data-topbar-theme="mobile-pill"
                  onClick={onToggleTheme}
                  title={
                    uiTheme === 'neon'
                      ? isAr
                        ? 'التبديل للثيم الكلاسيكي (Classic Mafia Noir)'
                        : 'Switch to Classic Mafia Noir'
                      : isAr
                      ? 'تفعيل ثيم النيون (Synthwave Neon)'
                      : 'Switch to Synthwave Neon Theme'
                  }
                  aria-label={
                    uiTheme === 'neon'
                      ? isAr
                        ? 'الثيم: نيون — اضغط للتبديل للكلاسيكي'
                        : 'Theme: Neon — tap for Classic'
                      : isAr
                      ? 'الثيم: كلاسيكي — اضغط للتبديل للنيون'
                      : 'Theme: Classic — tap for Neon'
                  }
                  className={`inline-flex items-center justify-center min-h-[36px] min-w-[34px] px-1.5 py-1 rounded-lg border shrink-0 cursor-pointer transition active:scale-95 ${
                    uiTheme === 'neon'
                      ? 'bg-rose-950/70 border-rose-500/75 text-rose-200'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-300'
                  }`}
                >
                  <Zap
                    className={`w-3.5 h-3.5 ${
                      uiTheme === 'neon' ? 'text-rose-400' : 'text-amber-400'
                    }`}
                  />
                </button>
              )}
              {!isOnline && onOpenVictoryModal && (
                <button
                  type="button"
                  onClick={onOpenVictoryModal}
                  title={isAr ? 'أهداف الفوز وتخصيص الشروط' : 'Victory Goals & Custom Targets'}
                  className={`inline-flex items-center gap-1 text-[10px] font-mono font-bold px-1.5 py-1 rounded-md border shrink-0 cursor-pointer transition ${
                    state.gameMode === 'domination'
                      ? 'bg-rose-950/75 text-rose-200 border-rose-500/55'
                      : goalStatus.active
                      ? 'bg-amber-950/75 text-amber-200 border-amber-500/55'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-700'
                  }`}
                >
                  <Trophy className="w-3 h-3 text-amber-400 shrink-0" />
                  {goalStatus.active && <span>{goalStatus.progressPct}%</span>}
                </button>
              )}
              {sandboxEnabled && (
                <button
                  type="button"
                  onClick={() => onOpenSandbox?.()}
                  title={isAr ? 'فتح لوحة المختبر' : 'Open Lab Console'}
                  className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold px-1.5 py-1 rounded-md bg-fuchsia-600/30 active:bg-fuchsia-600/50 text-fuchsia-200 border border-fuchsia-400/50 shrink-0 cursor-pointer"
                >
                  <FlaskConical className="w-2.5 h-2.5 shrink-0" />
                  LAB
                </button>
              )}
              <button
                type="button"
                data-mobile-bell="true"
                aria-expanded={alertsOpen}
                onClick={() => setAlertsOpen((v) => !v)}
                aria-label={isAr ? `مركز الإشعارات (${alerts.length})` : `Alert Center (${alerts.length})`}
                className={`relative min-h-[36px] min-w-[36px] px-2 flex items-center justify-center gap-1 rounded-lg border cursor-pointer transition active:scale-95 ${
                  criticalAlertsCount > 0
                    ? 'bg-rose-950/90 border-rose-400 text-rose-100 ring-1 ring-rose-500/40'
                    : dangerAlertsCount > 0
                    ? 'bg-rose-950/80 border-rose-500/60 text-rose-200'
                    : alerts.length > 0
                    ? 'bg-amber-950/70 border-amber-500/50 text-amber-200'
                    : alertsOpen
                    ? 'bg-zinc-800 border-amber-400/60 text-amber-200 ring-1 ring-amber-400/40'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-300'
                }`}
              >
                <Bell className={`w-3.5 h-3.5 ${criticalAlertsCount > 0 || dangerAlertsCount > 0 ? 'animate-pulse' : ''}`} />
                {alerts.length > 0 && (
                  <span className="font-mono font-bold text-[11px]">{alerts.length}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label={isAr ? 'القائمة والإعدادات' : 'Menu & Settings'}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-zinc-900 hover:bg-zinc-800 active:scale-95 border border-zinc-700 text-zinc-200 cursor-pointer transition"
              >
                <Menu className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Row 2: Dedicated Tactical Security & Cargo Strip (Zero Overlap) */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-tour="topbar-heat"
              data-heat-tier={heatTier}
              onClick={onOpenHeat}
              title={isAr ? 'التبريد الميداني السريع (Heat)' : 'Quick Tactical Heat Ops'}
              className={`flex-1 min-w-0 min-h-[34px] flex items-center justify-center gap-1 border rounded-lg px-2 py-1 text-[11px] font-mono font-bold cursor-pointer transition active:scale-95 ${
                layLowDays > 0
                  ? 'bg-sky-950/75 border-sky-500/70 text-sky-200'
                  : heatBadgeClass
              }`}
            >
              {layLowDays > 0 ? (
                <EyeOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Flame className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{Math.round(state.heat)}%</span>
              {layLowDays > 0 && <span className="text-[9px] shrink-0">{layLowDays}d</span>}
            </button>

            {onOpenLaw && (
              <button
                type="button"
                data-tour="topbar-wanted"
                onClick={onOpenLaw}
                title={
                  isAr
                    ? `المطلوبية: ${wantedStars}★ (${wantedState.points} WP) — فتح قسم القانون`
                    : `Wanted: ${wantedStars}★ (${wantedState.points} WP) — Open Law Enforcement`
                }
                className={`flex-1 min-w-0 flex items-center justify-center gap-1 border rounded-lg px-2 py-1 text-[11px] font-mono font-bold cursor-pointer transition ${
                  wantedStars >= 3
                    ? 'bg-rose-950/80 border-rose-500/60 text-rose-200'
                    : wantedStars > 0
                    ? 'bg-amber-950/75 border-amber-500/55 text-amber-300'
                    : 'bg-zinc-900 border-zinc-700/80 text-zinc-300'
                }`}
              >
                <Star
                  className={`w-3.5 h-3.5 shrink-0 ${
                    wantedStars > 0 ? 'fill-amber-400 text-amber-400' : 'text-zinc-500'
                  }`}
                />
                <span className="truncate">{wantedStars}★</span>
              </button>
            )}

            {onOpenMafia && (
              <button
                type="button"
                data-tour="topbar-underworld"
                onClick={onOpenMafia}
                title={
                  isAr
                    ? `سمعة المافيا: ${uwAlign.nameAr} (${uwState.score} UP)`
                    : `Underworld Standing: ${uwAlign.nameEn} (${uwState.score} UP)`
                }
                className={`flex-1 min-w-0 flex items-center justify-center gap-1 border rounded-lg px-2 py-1 text-[11px] font-mono font-bold cursor-pointer transition ${
                  uwAlign.side === 'infamy'
                    ? 'bg-rose-950/75 border-rose-500/55 text-rose-300'
                    : uwAlign.side === 'honor'
                    ? 'bg-emerald-950/75 border-emerald-500/55 text-emerald-300'
                    : 'bg-zinc-900 border-zinc-700/80 text-zinc-300'
                }`}
              >
                {uwAlign.side === 'infamy' ? (
                  <Skull className="w-3.5 h-3.5 shrink-0" />
                ) : uwAlign.side === 'honor' ? (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Scale className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                )}
                <span className="truncate">
                  {uwState.score > 0 ? `+${uwState.score}` : uwState.score}
                </span>
              </button>
            )}

            {state.suspicion > 0 && (
              <div className="flex items-center justify-center gap-0.5 bg-purple-950/60 border border-purple-600/60 text-purple-300 rounded-lg px-2 py-1 text-[11px] font-mono font-bold shrink-0">
                <ShieldAlert className="w-3 h-3 shrink-0" />
                <span>{Math.round(state.suspicion)}%</span>
              </div>
            )}

            <button
              type="button"
              data-tour="topbar-cargo"
              onClick={onOpenCargo}
              title={isAr ? 'عرض بيان الشحنة والمخزون' : 'Open Cargo Manifest'}
              className="flex items-center justify-center gap-1 bg-zinc-900 active:bg-zinc-800 border border-zinc-700/80 text-zinc-200 rounded-lg px-2 py-1 text-[11px] font-mono font-bold cursor-pointer shrink-0"
            >
              <Package className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                {Math.round(cargoUsed * 10) / 10}/{cargoCap}
              </span>
            </button>
          </div>

            </div>
          </div>

          {/* Row 2: 3-Column Financial Ticker (Dirty | Clean | Debt/NetWorth) */}
          <div data-tour="topbar-telemetry" className="grid grid-cols-3 gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2 py-1 text-start min-w-0 cursor-pointer active:bg-zinc-800"
            >
              <span className="text-[9px] text-zinc-400 block leading-none mb-0.5">
                {isAr ? 'كاش قذر' : 'Dirty'}
              </span>
              <span className="font-mono font-bold text-amber-300 block truncate">
                {formatCompactMoney(state.dirtyCash)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2 py-1 text-start min-w-0 cursor-pointer active:bg-zinc-800"
            >
              <span className="text-[9px] text-zinc-400 block leading-none mb-0.5">
                {isAr ? 'كاش نضيف' : 'Clean'}
              </span>
              <span className="font-mono font-bold text-emerald-400 block truncate">
                {formatCompactMoney(state.cleanCash)}
              </span>
            </button>

            {state.debt > 0 ? (
              <button
                type="button"
                onClick={maxPayable > 0 ? openDebtModal : () => setMobileMenuOpen(true)}
                className={`rounded-lg px-2 py-1 text-start min-w-0 border transition cursor-pointer ${
                  maxPayable > 0
                    ? 'bg-rose-950/35 border-rose-500/45 active:bg-rose-900/40'
                    : 'bg-zinc-900/90 border-zinc-800'
                }`}
              >
                <div className="flex items-center justify-between gap-1 leading-none mb-0.5">
                  <span className="text-[9px] text-rose-300/80">
                    {isAr ? 'الدين' : 'Debt'}
                  </span>
                  {maxPayable > 0 && (
                    <span className="text-[9px] font-bold text-rose-200 bg-rose-500/30 px-1 rounded">
                      {isAr ? 'سداد' : 'Pay'}
                    </span>
                  )}
                </div>
                <span className="font-mono font-bold text-rose-400 block truncate">
                  {formatCompactMoney(state.debt)}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2 py-1 text-start min-w-0 cursor-pointer active:bg-zinc-800"
              >
                <span className="text-[9px] text-zinc-400 block leading-none mb-0.5">
                  {isAr ? 'الثروة' : 'Net Worth'}
                </span>
                <span className="font-mono font-bold text-sky-300 block truncate">
                  {formatCompactMoney(netWorth)}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* ================= DESKTOP 2-TIER COMMAND HEADER (>= 1024px) ================= */}
        <div className="hidden lg:block">
          <div className="max-w-7xl mx-auto px-3 xl:px-4 flex items-stretch gap-2.5">
            {onOpenProfile && (
              <button
                type="button"
                data-hud-profile-card="desktop"
                onClick={onOpenProfile}
                title={
                  isAr
                    ? `ملف الزعيم: ${characterName || 'The Boss'} — اضغط للتخصيص والإنجازات`
                    : `Boss Profile: ${characterName || 'The Boss'} — Click to customize & view career`
                }
                className="my-1.5 w-[70px] shrink-0 flex flex-col items-center justify-center gap-1 px-1.5 py-1.5 rounded-xl bg-zinc-900/95 hover:bg-zinc-800/90 active:scale-95 border border-amber-500/35 hover:border-amber-400/75 shadow-sm cursor-pointer transition"
              >
                <ProfileAvatar avatarId={profileAvatarId} frameId={profileFrameId} size="sm" />
                <span className="text-[10px] font-bold text-zinc-100 max-w-[60px] truncate leading-none">
                  {characterName || 'The Boss'}
                </span>
              </button>
            )}
            <div className="flex-1 min-w-0">
          {/* Tier 1: Single-Row Luxury Noir Bar — Identity (Start) | Unified Controls + Run Menu (End) */}
          <div className="py-2 flex items-center justify-between gap-2">
            {/* Start: Brand, Rank Crest, Persistent Day/City & Unobstructed Difficulty Badge (BL-03) */}
            <div className="flex items-center gap-1.5 xl:gap-2 min-w-0 shrink">
              <h1 className="font-display text-sm xl:text-base font-extrabold tracking-[0.12em] bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-transparent shrink-0">
                BLACK LEDGER
              </h1>

              <button
                type="button"
                onClick={onOpenReputation}
                title={
                  isAr
                    ? `${repFx.rankConfig.nameAr} — عرض تفاصيل السمعة والرتبة`
                    : `${repFx.rankConfig.nameEn} — Inspect Reputation & Rank Progress`
                }
                className={`inline-flex items-center gap-1 text-[11px] font-bold ps-1.5 pe-2 py-1 rounded-full border cursor-pointer transition hover:brightness-115 shrink-0 ${
                  repFx.isSnitch
                    ? 'bg-rose-950/80 text-rose-200 border-rose-500/65'
                    : repFx.rankConfig.badgeColor
                }`}
              >
                <RankEmblem rank={repFx.rank} isSnitch={repFx.isSnitch} size={15} />
                <span className="font-mono font-black">R{repFx.rank}</span>
                <span className="whitespace-nowrap hidden 2xl:inline">
                  {isAr ? repFx.rankConfig.nameAr : repFx.rankConfig.nameEn}
                </span>
                {repFx.isSnitch && (
                  <span className="font-mono text-[10px] text-rose-300">
                    • {isAr ? 'وشّاي' : 'SNITCH'}
                  </span>
                )}
              </button>

              <span className="h-4 w-px bg-zinc-800 shrink-0" />

              <p
                data-desktop-day-city="true"
                className="flex items-center gap-1 text-xs text-zinc-400 min-w-0"
              >
                <span className="font-mono text-zinc-200 font-semibold shrink-0 whitespace-nowrap">
                  {isAr ? `ي${state.day}` : `D${state.day}`}
                  {state.maxDays ? `/${state.maxDays}` : '/∞'}
                </span>
                <span className="shrink-0">•</span>
                <span className="text-zinc-100 font-semibold truncate max-w-[96px] xl:max-w-[130px]">
                  {isAr ? city.nameAr : city.nameEn}
                </span>
              </p>

              {!isOnline && (
                <button
                  type="button"
                  onClick={() => setDesktopMenuOpen((v) => !v)}
                  title={
                    isAr
                      ? `${DIFFICULTY_CONFIGS[state.difficulty || 'medium'].descAr} — اضغط لتعديل إعدادات الجولة`
                      : `${DIFFICULTY_CONFIGS[state.difficulty || 'medium'].descEn} — Click to open Run & Difficulty menu`
                  }
                  className={`text-[10px] font-mono font-black px-2 py-0.5 rounded-md border shrink-0 cursor-pointer transition hover:brightness-115 ${
                    state.difficulty === 'legendary'
                      ? 'bg-rose-950/75 text-rose-200 border-rose-500/55'
                      : state.difficulty === 'hard'
                      ? 'bg-amber-950/70 text-amber-200 border-amber-500/45'
                      : state.difficulty === 'easy'
                      ? 'bg-emerald-950/65 text-emerald-300 border-emerald-500/40'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-700'
                  }`}
                >
                  {state.difficulty === 'legendary'
                    ? isAr
                      ? 'أسطوري • IRONMAN'
                      : 'LEGENDARY • IRONMAN'
                    : isAr
                    ? DIFFICULTY_CONFIGS[state.difficulty || 'medium'].nameAr.split(' ')[0]
                    : DIFFICULTY_CONFIGS[state.difficulty || 'medium'].nameEn.toUpperCase()}
                </button>
              )}
            </div>

            {/* End: Sleek Single-Row Luxury Noir Action Strip (Zero Wrapping!) */}
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Active Sandbox Lab Pill (only shown in Tier 1 when Sandbox is ON) */}
              {!isOnline && sandboxEnabled && onOpenSandbox && onToggleSandbox && (
                <div className="inline-flex items-stretch rounded-lg border border-fuchsia-400/70 bg-fuchsia-600 overflow-hidden shadow-sm">
                  <button
                    type="button"
                    onClick={onOpenSandbox}
                    title={isAr ? 'فتح لوحة المختبر' : 'Open Lab Console'}
                    className="flex items-center gap-1 px-2 py-1.5 text-xs font-bold text-white hover:bg-fuchsia-500 cursor-pointer transition"
                  >
                    <FlaskConical className="w-3.5 h-3.5" />
                    <span>{isAr ? 'المختبر' : 'Lab'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleSandbox}
                    title={isAr ? 'إيقاف وضع المختبر' : 'Disable Sandbox Mode'}
                    aria-label={isAr ? 'إيقاف وضع المختبر' : 'Disable Sandbox Mode'}
                    className="px-1.5 py-1.5 border-s border-fuchsia-400/50 bg-fuchsia-700/80 hover:bg-rose-600 text-fuchsia-100 hover:text-white cursor-pointer transition flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {isOnline && sandboxEnabled && onOpenSandbox && (
                <button
                  type="button"
                  onClick={onOpenSandbox}
                  title={isAr ? 'فتح لوحة المختبر' : 'Open Sandbox Lab Console'}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-fuchsia-600 hover:bg-fuchsia-500 text-white border border-fuchsia-400 cursor-pointer transition shadow-sm"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span>{isAr ? 'المختبر' : 'Lab'}</span>
                  <span className="text-[10px] font-mono bg-black/30 px-1 rounded">
                    {sandboxPolicy === 'host_gm' ? 'GM' : 'OPEN'}
                  </span>
                </button>
              )}

              {/* Primary Workspace Tools — Calm Unified Luxury Noir Surface */}
              <div className="inline-flex items-center bg-zinc-900/90 border border-zinc-800 rounded-xl p-0.5 gap-0.5">
                <button
                  type="button"
                  data-tour="topbar-ledger"
                  onClick={onOpenLedger}
                  title={isAr ? 'السجل الأسود v3 — المستشار المالي والتحليل الاستراتيجي' : 'Black Ledger v3 — CFO & Strategy Dossier'}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 cursor-pointer transition"
                >
                  <ScrollText className="w-3.5 h-3.5 text-amber-400" />
                  <span>{isAr ? 'السجل' : 'Ledger'}</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenSaves}
                  title={isAr ? 'حفظ وتحميل الجولات' : 'Save & Load Runs'}
                  className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold text-zinc-200 hover:bg-zinc-800 cursor-pointer transition"
                >
                  <Save className="w-3.5 h-3.5 text-sky-400" />
                  <span>{isAr ? 'حفظ' : 'Saves'}</span>
                </button>

                {!isOnline && !tutorialActive && onRewindDay && (
                  <button
                    type="button"
                    data-topbar-rewind="desktop"
                    disabled={rewindTargetDay === null}
                    onClick={onRewindDay}
                    title={
                      rewindTargetDay !== null
                        ? isAr
                          ? `العودة بالزمن إلى اليوم ${rewindTargetDay} كأن اليوم ${state.day} لم يحدث (Ctrl+Z • محفوظ ${rewindDepth} أيام)`
                          : `Rewind time to Day ${rewindTargetDay} as if Day ${state.day} never happened (Ctrl+Z • ${rewindDepth}d saved)`
                        : isAr
                        ? 'تقدم يومًا واحدًا على الأقل لتفعيل العودة بالزمن'
                        : 'Advance at least 1 day to unlock Time Rewind'
                    }
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-bold transition ${
                      rewindTargetDay !== null
                        ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/45 cursor-pointer active:scale-95'
                        : 'text-zinc-500 opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>
                      {rewindTargetDay !== null
                        ? isAr
                          ? `تراجع ي${rewindTargetDay}`
                          : `Rewind D${rewindTargetDay}`
                        : isAr
                        ? 'تراجع'
                        : 'Rewind'}
                    </span>
                  </button>
                )}

                {onOpenTutorial && !isOnline && (
                  <button
                    type="button"
                    data-tour="topbar-tutorial"
                    onClick={onOpenTutorial}
                    title={
                      isAr
                        ? 'أكاديمية التدريب التفاعلي (5 فصول)'
                        : 'Interactive Command Academy (5 Chapters)'
                    }
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer transition ${
                      tutorialActive
                        ? 'bg-teal-600 text-white'
                        : 'text-zinc-200 hover:bg-zinc-800'
                    }`}
                  >
                    <GraduationCap className={`w-3.5 h-3.5 ${tutorialActive ? 'text-white' : 'text-teal-400'}`} />
                    <span>{isAr ? 'تدريب' : 'Academy'}</span>
                    {tutorialCompletedCount > 0 && (
                      <span className="font-mono text-[10px] text-teal-300 bg-black/30 px-1 rounded">
                        {tutorialCompletedCount}/5
                      </span>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenCodex}
                  title={isAr ? 'الدليل والموسوعة (16 فصلاً)' : 'Interactive Codex (16 Chapters)'}
                  className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold text-zinc-200 hover:bg-zinc-800 cursor-pointer transition"
                >
                  <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden 2xl:inline">{isAr ? 'الدليل' : 'Codex'}</span>
                </button>
              </div>

              {/* Mode & Victory Goals Cluster */}
              {!isOnline && (
                <div className="inline-flex items-center gap-1.5">
                  {onChangeGameMode && (
                    <select
                      data-tour="topbar-mode-selector"
                      aria-label={isAr ? 'نمط اللعب' : 'Game Mode'}
                      value={state.gameMode || 'tycoon'}
                      onChange={(e) => onChangeGameMode(e.target.value as GameMode)}
                      title={
                        isAr
                          ? 'تبديل نمط اللعب: اقتصادي (Tycoon) أو حروب الكارتيلات'
                          : 'Switch Game Mode: Syndicate Tycoon or Cartel War'
                      }
                      className={`border rounded-xl px-2.5 py-1.5 text-xs font-bold cursor-pointer transition ${
                        state.gameMode === 'domination'
                          ? 'bg-rose-950/60 text-rose-200 border-rose-500/45'
                          : 'bg-zinc-900/90 text-emerald-300 border-zinc-800 hover:border-emerald-500/45'
                      }`}
                    >
                      <option value="tycoon">
                        {isAr ? 'الوضع الاقتصادي' : 'Tycoon'}
                      </option>
                      <option value="domination">
                        {isAr ? 'حروب الكارتيلات ⚔' : 'Cartel War ⚔'}
                      </option>
                    </select>
                  )}

                  {onOpenVictoryModal && (
                    <button
                      type="button"
                      onClick={onOpenVictoryModal}
                      title={
                        goalStatus.active
                          ? isAr
                            ? goalStatus.detailAr
                            : goalStatus.detailEn
                          : isAr
                          ? 'تخصيص أهداف الفوز ومتابعة التقدّم'
                          : 'Customize Victory Goals & Progress'
                      }
                      className={`flex items-center gap-1.5 border rounded-xl px-2.5 py-1.5 text-xs font-bold cursor-pointer transition ${
                        state.gameMode === 'domination'
                          ? 'bg-rose-950/55 hover:bg-rose-900/60 text-rose-200 border-rose-500/45'
                          : goalStatus.active
                          ? 'bg-amber-950/55 hover:bg-amber-900/60 text-amber-200 border-amber-500/45'
                          : 'bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border-zinc-800'
                      }`}
                    >
                      <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="max-w-[110px] truncate">
                        {goalStatus.active
                          ? isAr
                            ? goalStatus.labelAr
                            : goalStatus.labelEn
                          : isAr
                          ? 'الأهداف'
                          : 'Goals'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Dual-Theme Toggle (Classic Mafia Noir <-> Synthwave Neon) */}
              {onToggleTheme && (
                <button
                  type="button"
                  data-topbar-theme="desktop"
                  onClick={onToggleTheme}
                  title={
                    uiTheme === 'neon'
                      ? isAr
                        ? 'العودة إلى الثيم الكلاسيكي (Classic Mafia Noir)'
                        : 'Switch to Classic Mafia Noir Theme'
                      : isAr
                      ? 'تفعيل ثيم Synthwave Neon الجذري'
                      : 'Activate Radical Synthwave Neon Theme'
                  }
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition ${
                    uiTheme === 'neon'
                      ? 'bg-rose-950/65 hover:bg-rose-900/65 text-rose-200 border-rose-500/70'
                      : 'bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border-zinc-800 hover:border-rose-500/50'
                  }`}
                >
                  <Zap
                    className={`w-3.5 h-3.5 shrink-0 ${
                      uiTheme === 'neon' ? 'text-rose-400' : 'text-amber-400'
                    }`}
                  />
                  <span>
                    {uiTheme === 'neon'
                      ? isAr
                        ? 'نيون'
                        : 'Neon'
                      : isAr
                      ? 'كلاسيك'
                      : 'Classic'}
                  </span>
                </button>
              )}

              {/* Language Toggle */}
              <button
                type="button"
                onClick={onToggleLang}
                title={isAr ? 'Switch to English' : 'التبديل للعربية'}
                className="flex items-center gap-1 bg-zinc-900/90 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 hover:border-zinc-700 px-2 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition"
              >
                <Globe className="w-3.5 h-3.5 text-zinc-400" />
                <span>{isAr ? 'EN' : 'عربي'}</span>
              </button>

              {/* Run Settings, Difficulty, Sandbox & Danger Actions Popover Trigger */}
              <button
                type="button"
                onClick={() => {
                  setDesktopMenuOpen((v) => !v);
                  setAlertsOpen(false);
                }}
                aria-expanded={desktopMenuOpen}
                aria-label={isAr ? 'إعدادات الجولة والمزيد' : 'Run Settings & More'}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition ${
                  desktopMenuOpen
                    ? 'bg-zinc-800 text-white border-zinc-600'
                    : 'bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <Menu className="w-3.5 h-3.5 text-zinc-400" />
                <span>{isAr ? 'الجولة' : 'Run'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
                    desktopMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Desktop Run, Difficulty, Sandbox & Safe Destructive Controls Popover */}
          {desktopMenuOpen && (
            <div className="relative max-w-7xl mx-auto px-4">
              <div
                className="fixed inset-0 z-30"
                onClick={() => {
                  setDesktopMenuOpen(false);
                  setConfirmRestart(false);
                }}
              />
              <div className="absolute end-4 top-1 z-40 w-[340px] bg-zinc-950/98 backdrop-blur-xl border border-zinc-700/80 rounded-2xl p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.85)] space-y-3 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-800/90">
                  <span className="font-black text-zinc-100 truncate">
                    {characterName
                      ? isAr
                        ? `${characterName} • إعدادات الجولة`
                        : `${characterName} • Run Controls`
                      : isAr
                      ? 'إعدادات الجولة والتحكم'
                      : 'Run Settings & Controls'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDesktopMenuOpen(false);
                      setConfirmRestart(false);
                    }}
                    className="p-1 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {(onOpenProfile || onOpenMainMenu) && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {onOpenProfile && (
                      <button
                        type="button"
                        data-topbar-profile="desktop"
                        onClick={() => {
                          setDesktopMenuOpen(false);
                          onOpenProfile();
                        }}
                        className="min-h-[36px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 font-bold cursor-pointer transition"
                      >
                        <User className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span className="truncate">{isAr ? 'ملف الزعيم' : 'Boss Profile'}</span>
                      </button>
                    )}
                    {onOpenMainMenu && !isOnline && (
                      <button
                        type="button"
                        data-topbar-main-menu="desktop"
                        onClick={() => {
                          setDesktopMenuOpen(false);
                          onOpenMainMenu();
                        }}
                        className="min-h-[36px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold cursor-pointer transition"
                      >
                        <Home className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span className="truncate">{isAr ? 'القائمة الرئيسية' : 'Main Menu'}</span>
                      </button>
                    )}
                  </div>
                )}

                {!isOnline && (
                  <>
                    {/* Difficulty Switcher (now directly accessible on Desktop!) */}
                    {onChangeDifficulty && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-zinc-400 flex items-center gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                          <span>{isAr ? 'مستوى الصعوبة (يبدأ جولة جديدة)' : 'Difficulty (Starts New Run)'}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(Object.keys(DIFFICULTY_CONFIGS) as DifficultyLevel[]).map((d) => {
                            const active = (state.difficulty || 'medium') === d;
                            return (
                              <button
                                key={d}
                                type="button"
                                onClick={() => {
                                  if (!active) onChangeDifficulty(d);
                                  setDesktopMenuOpen(false);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                                  active
                                    ? d === 'legendary'
                                      ? 'bg-rose-500/20 text-rose-200 border-rose-500/60'
                                      : 'bg-amber-500/20 text-amber-200 border-amber-500/60'
                                    : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-zinc-800'
                                }`}
                              >
                                {isAr ? DIFFICULTY_CONFIGS[d].nameAr : DIFFICULTY_CONFIGS[d].nameEn}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Run Duration Selector */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-zinc-400 block">
                        {isAr ? 'مدة الجولة (Duration):' : 'Run Duration:'}
                      </label>
                      <select
                        aria-label={isAr ? 'مدة الجولة' : 'Run duration'}
                        value={state.durationMode}
                        onChange={(e) => {
                          onNewGame(e.target.value as DurationMode);
                          setDesktopMenuOpen(false);
                        }}
                        className="w-full bg-zinc-900 text-zinc-100 border border-zinc-700 rounded-xl px-2.5 py-2 text-xs font-semibold cursor-pointer"
                      >
                        {(Object.keys(DURATION_CONFIGS) as DurationMode[]).map((m) => (
                          <option key={m} value={m}>
                            {isAr
                              ? `جولة: ${DURATION_CONFIGS[m].labelAr}`
                              : `Run: ${DURATION_CONFIGS[m].labelEn}`}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Sandbox Lab Toggle */}
                    {onToggleSandbox && (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleSandbox();
                          setDesktopMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          sandboxEnabled
                            ? 'bg-fuchsia-950/50 hover:bg-fuchsia-900/50 text-fuchsia-200 border-fuchsia-500/50'
                            : 'bg-zinc-900 hover:bg-zinc-800 text-fuchsia-300 border-zinc-800 hover:border-fuchsia-500/40'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <FlaskConical className="w-3.5 h-3.5" />
                          {sandboxEnabled
                            ? isAr
                              ? 'إيقاف وضع المختبر (Sandbox)'
                              : 'Disable Sandbox Lab'
                            : isAr
                            ? 'تفعيل وضع المختبر الحر (Sandbox)'
                            : 'Enable Sandbox Lab Mode'}
                        </span>
                        <span className="text-[10px] font-mono opacity-80">
                          {sandboxEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    )}
                  </>
                )}

                {onOpenUpdates && (
                  <button
                    type="button"
                    data-topbar-updates="desktop"
                    onClick={() => {
                      setDesktopMenuOpen(false);
                      onOpenUpdates();
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl border bg-amber-950/35 hover:bg-amber-900/45 text-amber-200 border-amber-500/40 text-xs font-bold cursor-pointer transition"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      <span>{isAr ? 'تحديثات اللعبة (Updates)' : 'Updates'}</span>
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200">
                      {LATEST_GAME_UPDATE.version}
                    </span>
                  </button>
                )}

                {/* Safe Danger Zone: 2-Step Restart + Surrender */}
                <div className="pt-2 border-t border-zinc-800/90 grid grid-cols-2 gap-2">
                  {!isOnline && (
                    <button
                      type="button"
                      onClick={() => {
                        if (confirmRestart) {
                          setConfirmRestart(false);
                          setDesktopMenuOpen(false);
                          onNewGame(state.durationMode);
                        } else {
                          setConfirmRestart(true);
                        }
                      }}
                      className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
                        confirmRestart
                          ? 'bg-amber-600 text-white border-amber-400'
                          : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-700'
                      }`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        {confirmRestart
                          ? isAr
                            ? 'تأكيد الإعادة؟'
                            : 'Confirm?'
                          : isAr
                          ? 'إعادة الجولة'
                          : 'Restart'}
                      </span>
                    </button>
                  )}

                  {!state.gameOver && (
                    <button
                      type="button"
                      onClick={() => {
                        setDesktopMenuOpen(false);
                        setConfirmRestart(false);
                        setSurrenderModalOpen(true);
                      }}
                      className={`${
                        isOnline ? 'col-span-2' : ''
                      } flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border bg-rose-950/55 hover:bg-rose-900/70 text-rose-200 border-rose-500/45 text-xs font-bold cursor-pointer transition`}
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>{isAr ? 'استسلام' : 'Give Up'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Tier 2: Slim Live Financial & Risk Telemetry Strip (Balanced Full-Width Single Row) */}
          <div data-tour="topbar-telemetry" className="border-t border-white/[0.06] bg-black/25 rounded-b-lg">
            <div className="py-1.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2.5 py-1 flex items-center gap-2">
                  <Wallet className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="text-zinc-400 text-[11px]">
                    {isAr ? 'قذر:' : 'Dirty:'}
                  </span>
                  <span className="font-mono font-bold text-amber-300">
                    ${state.dirtyCash.toLocaleString()}
                  </span>
                </div>

                <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2.5 py-1 flex items-center gap-1.5">
                  <span className="text-zinc-400 text-[11px]">
                    {isAr ? 'نضيف:' : 'Clean:'}
                  </span>
                  <span className="font-mono font-bold text-emerald-400">
                    ${state.cleanCash.toLocaleString()}
                  </span>
                </div>

                <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2.5 py-1 flex items-center gap-2">
                  <span className="text-zinc-400 text-[11px]">
                    {isAr ? 'الدين:' : 'Debt:'}
                  </span>
                  <span className="font-mono font-bold text-rose-400">
                    ${state.debt.toLocaleString()}
                  </span>
                  {state.debt > 0 && maxPayable > 0 && (
                    <button
                      type="button"
                      disabled={isCrisis}
                      onClick={openDebtModal}
                      className="text-[10px] font-bold bg-rose-500/20 hover:bg-rose-500/35 disabled:opacity-35 text-rose-300 px-2 py-0.5 rounded border border-rose-500/40 cursor-pointer transition"
                    >
                      {isAr ? 'سداد' : 'Pay'}
                    </button>
                  )}
                </div>

                <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2.5 py-1 flex items-center gap-1.5">
                  <span className="text-zinc-400 text-[11px]">
                    {isAr ? 'الثروة:' : 'Net Worth:'}
                  </span>
                  <span className="font-mono font-bold text-sky-300">
                    {formatMoney(netWorth)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-tour="topbar-cargo"
                  onClick={onOpenCargo}
                  title={isAr ? 'اضغط لعرض بيان الشحنة والمخزون' : 'Click to inspect Cargo Manifest'}
                  className="bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/80 hover:border-amber-500/50 rounded-lg px-2.5 py-1 flex items-center gap-1.5 cursor-pointer transition"
                >
                  <Package className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="text-zinc-400 text-[11px]">
                    {isAr ? 'الشحن:' : 'Cargo:'}
                  </span>
                  <span className="font-mono font-bold text-zinc-100">
                    {cargoUsed} / {cargoCap}
                  </span>
                </button>

                <button
                  type="button"
                  data-tour="topbar-heat"
                  data-heat-tier={heatTier}
                  onClick={onOpenHeat}
                  title={
                    isAr
                      ? 'التبريد الميداني وغرفة التمويه السريعة'
                      : 'Quick Tactical Heat & Counter-Surveillance'
                  }
                  className={`border rounded-lg px-2.5 py-1 flex items-center gap-1.5 cursor-pointer transition hover:brightness-115 ${
                    layLowDays > 0
                      ? 'bg-sky-950/75 border-sky-500/70 text-sky-200'
                      : heatBadgeClass
                  }`}
                >
                  {layLowDays > 0 ? (
                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Flame className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="text-[11px] opacity-85">{isAr ? 'حرارة' : 'Heat'}</span>
                  <span className="font-mono font-bold">{Math.round(state.heat)}%</span>
                  {layLowDays > 0 && (
                    <span className="text-[10px] font-mono bg-sky-500/25 px-1 rounded">
                      {isAr ? `مختبئ ${layLowDays}ي` : `DARK ${layLowDays}d`}
                    </span>
                  )}
                </button>

                {onOpenLaw && (
                  <button
                    type="button"
                    data-tour="topbar-wanted"
                    onClick={onOpenLaw}
                    title={
                      isAr
                        ? `المطلوبية المؤسسية: ${wantedStars}★ (${wantedState.points.toLocaleString()} WP) — فتح قسم الجهات القانونية`
                        : `Wanted Level: ${wantedStars}★ (${wantedState.points.toLocaleString()} WP) — Open Law Enforcement`
                    }
                    className={`border rounded-lg px-2.5 py-1 flex items-center gap-1.5 cursor-pointer transition hover:brightness-115 ${
                      wantedStars >= 3
                        ? 'bg-rose-950/70 border-rose-500/55 text-rose-200'
                        : wantedStars > 0
                        ? 'bg-amber-950/60 border-amber-500/50 text-amber-200'
                        : 'bg-zinc-900/90 border-zinc-700/80 text-zinc-300 hover:border-amber-500/45'
                    }`}
                  >
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`w-2.5 h-2.5 ${
                            n <= wantedStars
                              ? wantedStars >= 4
                                ? 'text-rose-400 fill-rose-400'
                                : 'text-amber-400 fill-amber-400'
                              : 'text-zinc-700'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono font-bold text-[11px]">
                      {wantedState.points > 0
                        ? `${wantedState.points} WP`
                        : wantedState.identified
                        ? '0 WP'
                        : isAr
                        ? 'شبح'
                        : 'GHOST'}
                    </span>
                  </button>
                )}

                {onOpenMafia && (
                  <button
                    type="button"
                    data-tour="topbar-underworld"
                    onClick={onOpenMafia}
                    title={
                      isAr
                        ? `سمعة عالم المافيا: ${uwAlign.nameAr} (${uwState.score} UP) — فتح قسم المافيا`
                        : `Underworld Reputation: ${uwAlign.nameEn} (${uwState.score} UP) — Open Mafia Hub`
                    }
                    className={`border rounded-lg px-2.5 py-1 flex items-center gap-1.5 cursor-pointer transition hover:brightness-115 ${
                      uwAlign.side === 'infamy'
                        ? 'bg-rose-950/65 border-rose-500/50 text-rose-200'
                        : uwAlign.side === 'honor'
                        ? 'bg-emerald-950/65 border-emerald-500/50 text-emerald-200'
                        : 'bg-zinc-900/90 border-zinc-700/80 text-zinc-300 hover:border-emerald-500/45'
                    }`}
                  >
                    {uwAlign.side === 'infamy' ? (
                      <Skull className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    ) : uwAlign.side === 'honor' ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <Scale className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                    <span className="text-[11px] font-bold">
                      {isAr ? uwAlign.shortAr : uwAlign.shortEn}
                    </span>
                    <span className="font-mono text-[10px] opacity-85">
                      {uwState.score > 0 ? `+${uwState.score}` : uwState.score}
                    </span>
                  </button>
                )}

                {state.suspicion > 0 && (
                  <div className="bg-purple-950/50 border border-purple-700/50 text-purple-300 rounded-lg px-2.5 py-1 flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-mono font-bold">{state.suspicion}%</span>
                  </div>
                )}

                <button
                  type="button"
                  data-desktop-bell="true"
                  aria-expanded={alertsOpen}
                  onClick={() => {
                    setAlertsOpen((v) => !v);
                    setDesktopMenuOpen(false);
                  }}
                  title={
                    isAr
                      ? `مركز الإشعارات والتنبيهات (${alerts.length})`
                      : `Operational Alert Center (${alerts.length})`
                  }
                  className={`border rounded-lg px-2.5 py-1 flex items-center gap-1.5 cursor-pointer transition hover:brightness-115 ${
                    dangerAlertsCount > 0
                      ? 'bg-rose-950/75 border-rose-500/60 text-rose-200'
                      : alerts.length > 0
                      ? 'bg-amber-950/65 border-amber-500/50 text-amber-200'
                      : alertsOpen
                      ? 'bg-zinc-800 border-amber-400/60 text-amber-200 ring-1 ring-amber-400/40'
                      : 'bg-zinc-900/90 border-zinc-800 text-zinc-300 hover:text-zinc-100'
                  }`}
                >
                  <Bell className={`w-3.5 h-3.5 shrink-0 ${dangerAlertsCount > 0 ? 'animate-pulse' : ''}`} />
                  <span className="font-mono font-bold text-[11px]">{alerts.length}</span>
                </button>
              </div>
            </div>
          </div>
            </div>
          </div>
        </div>

        {/* Upgraded Operational Alert & Notification Center Popover */}
        {alertsOpen && (
          <div data-alerts-popover="open" className="relative z-50 pointer-events-auto max-w-7xl mx-auto px-3 sm:px-4 pb-2.5">
            <div className="bg-zinc-950/98 border border-white/[0.12] rounded-2xl p-3 shadow-2xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                <div className="flex items-center gap-2 text-xs font-bold text-zinc-100">
                  <Bell className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    {isAr
                      ? `مركز الإشعارات والتنبيهات (${alerts.length})`
                      : `Operational Notification Center (${alerts.length})`}
                  </span>
                  {dangerAlertsCount > 0 && (
                    <span className="text-[10px] font-mono font-black bg-rose-500/20 text-rose-300 border border-rose-500/40 px-1.5 py-0.5 rounded">
                      {dangerAlertsCount} {isAr ? 'حرج' : 'CRITICAL'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {onToggleAlertsMuted && (
                    <button
                      type="button"
                      onClick={onToggleAlertsMuted}
                      className={`text-[10px] font-bold px-2 py-1 rounded-lg border cursor-pointer transition ${
                        alertsMuted
                          ? 'bg-zinc-900 border-zinc-700 text-zinc-400'
                          : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      {alertsMuted
                        ? isAr
                          ? 'المنبثقات: صامتة'
                          : 'Popups: Muted'
                        : isAr
                        ? 'المنبثقات: مفعّلة'
                        : 'Popups: Live'}
                    </button>
                  )}
                  {hiddenAlertsCount > 0 && onRestoreDismissedAlerts && (
                    <button
                      type="button"
                      onClick={onRestoreDismissedAlerts}
                      className="text-[10px] font-bold px-2 py-1 rounded-lg border bg-zinc-900 border-zinc-700 text-sky-300 hover:bg-zinc-800 cursor-pointer"
                    >
                      {isAr ? `إظهار المخفي (${hiddenAlertsCount})` : `Show Hidden (${hiddenAlertsCount})`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAlertsOpen(false)}
                    className="p-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 4-Tier Priority Color Filter Strip (Red • Orange • Yellow • Normal) */}
              <div data-alert-priority-strip="true" className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'all', ar: 'كل الأولويات', en: 'All Priorities', activeCls: 'bg-zinc-800 border-zinc-500 text-white' },
                    { id: 'red', ar: 'أحمر (حرج)', en: 'Red (Critical)', activeCls: 'bg-red-500/25 border-red-400/70 text-red-200' },
                    { id: 'orange', ar: 'برتقالي (مهم)', en: 'Orange (High)', activeCls: 'bg-orange-500/25 border-orange-400/70 text-orange-200' },
                    { id: 'yellow', ar: 'أصفر (تنبيه)', en: 'Yellow (Warn)', activeCls: 'bg-yellow-500/20 border-yellow-400/70 text-yellow-200' },
                    { id: 'normal', ar: 'عادي', en: 'Normal', activeCls: 'bg-sky-500/20 border-sky-400/60 text-sky-200' },
                  ] as const
                ).map((tier) => {
                  const cnt =
                    tier.id === 'all'
                      ? alerts.length
                      : alerts.filter((a) => getAlertVisualTier(a) === tier.id).length;
                  const active = alertTierFilter === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      data-alert-tier-filter={tier.id}
                      onClick={() => setAlertTierFilter(tier.id)}
                      className={`text-[10px] font-bold px-2 py-1 rounded-lg border transition cursor-pointer ${
                        active
                          ? tier.activeCls
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {isAr ? tier.ar : tier.en} ({cnt})
                    </button>
                  );
                })}
              </div>

              {/* Category Filter Strip */}
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'all', ar: 'الكل', en: 'All' },
                    { id: 'security', ar: 'أمن وHeat', en: 'Security' },
                    { id: 'finance', ar: 'مالية وبنك', en: 'Finance' },
                    { id: 'assets', ar: 'مصانع وشحن', en: 'Assets' },
                    { id: 'gang', ar: 'عصابة وسلاح', en: 'Gang' },
                    { id: 'mafia', ar: 'مافيا وحرب', en: 'Mafia' },
                    { id: 'market', ar: 'سوق وفرص', en: 'Market' },
                  ] as const
                ).map((cat) => {
                  const cnt =
                    cat.id === 'all'
                      ? alerts.length
                      : alerts.filter((a) => a.category === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setAlertCatFilter(cat.id)}
                      className={`text-[10px] font-bold px-2 py-1 rounded-lg border transition cursor-pointer ${
                        alertCatFilter === cat.id
                          ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {isAr ? cat.ar : cat.en} ({cnt})
                    </button>
                  );
                })}
              </div>

              {filteredAlerts.length === 0 ? (
                <div className="text-center py-4 text-xs text-zinc-500 bg-zinc-900/50 rounded-xl border border-dashed border-zinc-800">
                  {isAr
                    ? 'الأوضاع هادئة تمامًا — لا توجد تنبيهات نشطة في هذا التصنيف.'
                    : 'All clear — zero active operational alerts in this category.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-64 overflow-y-auto">
                  {filteredAlerts.map((al) => {
                    const vTier = getAlertVisualTier(al);
                    const isPopup = al.channel === 'popup';
                    return (
                    <div
                      key={al.id}
                      data-alert-card={al.id}
                      data-alert-visual-tier={vTier}
                      className={`rounded-xl border px-3 py-2.5 text-xs flex items-start justify-between gap-2 transition ${
                        vTier === 'red'
                          ? 'bg-red-950/75 border-red-400/75 text-red-50 ring-1 ring-red-500/35'
                          : vTier === 'orange'
                          ? 'bg-orange-950/55 border-orange-500/55 text-orange-100'
                          : vTier === 'yellow'
                          ? 'bg-yellow-950/45 border-yellow-400/50 text-yellow-100'
                          : 'bg-sky-950/35 border-sky-500/40 text-sky-100'
                      }`}
                    >
                      <button
                        type="button"
                        data-alert-jump={al.id}
                        onClick={() => {
                          setAlertsOpen(false);
                          onNavigateAlert?.(al.route, al.subView, al.focusEntityId);
                        }}
                        className="text-start flex-1 min-w-0 cursor-pointer hover:opacity-95 active:scale-[0.99] transition"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                          <span
                            className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded border leading-none ${
                              vTier === 'red'
                                ? 'bg-red-500 text-white border-red-300/60'
                                : vTier === 'orange'
                                ? 'bg-orange-500/30 text-orange-100 border-orange-400/55'
                                : vTier === 'yellow'
                                ? 'bg-yellow-500/25 text-yellow-100 border-yellow-400/55'
                                : 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                            }`}
                          >
                            {vTier === 'red'
                              ? isAr ? 'أحمر • حرج' : 'RED • CRIT'
                              : vTier === 'orange'
                              ? isAr ? 'برتقالي • مهم' : 'ORANGE'
                              : vTier === 'yellow'
                              ? isAr ? 'أصفر • تنبيه' : 'YELLOW'
                              : isAr ? 'عادي' : 'NORMAL'}
                          </span>
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-black/30 border border-white/10 opacity-80">
                            {isPopup ? (isAr ? 'منبثق' : 'POPUP') : isAr ? 'شريط' : 'WIRE'}
                          </span>
                          <span className="font-bold leading-snug">
                            {isAr ? al.titleAr : al.titleEn}
                          </span>
                        </div>
                        <div className="text-[11px] opacity-85 mt-0.5 leading-snug">
                          {isAr ? al.detailAr : al.detailEn}
                        </div>
                        <span className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-md bg-black/35 border border-white/15 text-[10px] font-bold">
                          {isAr ? al.actionAr || 'انتقل للحدث' : al.actionEn || 'Jump to Event'} →
                        </span>
                      </button>
                      {onDismissAlert && (
                        <button
                          type="button"
                          aria-label={isAr ? 'إخفاء التنبيه' : 'Dismiss alert'}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDismissAlert(al.id);
                          }}
                          className="w-8 h-8 rounded-lg bg-black/25 hover:bg-black/45 opacity-75 hover:opacity-100 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* ================= PHONE MENU & EXACT STATS DRAWER ================= */}
      {mobileMenuOpen && (
        <OverlayPortal>
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="lg:hidden fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-end bl-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="bg-zinc-950 border-t border-zinc-800 rounded-t-3xl w-full max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl pb-safe bl-sheet-in">
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="w-10 h-1 rounded-full bg-white/20" />
            </div>
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 shrink-0">
              <div>
                <h2 className="font-black text-sm tracking-wider text-emerald-400">
                  BLACK LEDGER
                </h2>
                <p className="text-[11px] text-zinc-400">
                  {isAr ? `اليوم ${state.day}` : `Day ${state.day}`}
                  {state.maxDays ? ` / ${state.maxDays}` : ' / ∞'} •{' '}
                  {isAr ? city.nameAr : city.nameEn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="w-9 h-9 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain p-4 space-y-4 text-xs">
              {/* Reputation & Rank Quick Card */}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenReputation();
                }}
                className="w-full flex items-center justify-between gap-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-xl p-3 text-start cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                      repFx.isSnitch
                        ? 'bg-rose-950/80 text-rose-300 border-rose-500/70'
                        : repFx.rankConfig.badgeColor
                    }`}
                  >
                    <RankEmblem rank={repFx.rank} isSnitch={repFx.isSnitch} size={24} />
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-zinc-100 truncate flex items-center gap-1.5">
                      <span className="font-mono text-xs opacity-80">R{repFx.rank}</span>
                      <span>{isAr ? repFx.rankConfig.nameAr : repFx.rankConfig.nameEn}</span>
                    </div>
                    <div className="text-[10px] font-mono text-zinc-400">
                      {repFx.rp.toLocaleString()} RP
                      {repFx.nextRankConfig
                        ? ` / ${repFx.nextRankConfig.minRp.toLocaleString()}`
                        : ' (MAX)'}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-bold text-emerald-400 shrink-0">
                  {isAr ? 'التفاصيل ←' : 'Details →'}
                </span>
              </button>

              {/* Exact Full Financial Summary */}
              <div className="grid grid-cols-2 gap-2 font-mono">
                <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
                  <div className="text-[10px] text-zinc-400">
                    {isAr ? 'صافي الثروة' : 'Net Worth'}
                  </div>
                  <div className="text-sm font-bold text-sky-300">
                    {formatMoney(netWorth)}
                  </div>
                </div>
                <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
                  <div className="text-[10px] text-zinc-400">
                    {isAr ? 'كاش قذر' : 'Dirty Cash'}
                  </div>
                  <div className="text-sm font-bold text-amber-300">
                    ${state.dirtyCash.toLocaleString()}
                  </div>
                </div>
                <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
                  <div className="text-[10px] text-zinc-400">
                    {isAr ? 'كاش نضيف' : 'Clean Cash'}
                  </div>
                  <div className="text-sm font-bold text-emerald-400">
                    ${state.cleanCash.toLocaleString()}
                  </div>
                </div>
                <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5 flex items-center justify-between gap-1">
                  <div className="min-w-0">
                    <div className="text-[10px] text-zinc-400">
                      {isAr ? 'الدين' : 'Debt'}
                    </div>
                    <div className="text-sm font-bold text-rose-400 truncate">
                      ${state.debt.toLocaleString()}
                    </div>
                  </div>
                  {state.debt > 0 && maxPayable > 0 && (
                    <button
                      type="button"
                      disabled={isCrisis}
                      onClick={openDebtModal}
                      className="px-2 py-1 rounded-lg bg-rose-500/25 disabled:opacity-35 text-rose-200 border border-rose-500/40 font-sans font-bold text-[11px] shrink-0 cursor-pointer"
                    >
                      {isAr ? 'سداد' : 'Pay'}
                    </button>
                  )}
                </div>
              </div>

              {/* Primary Phone Actions */}
              <div className="grid grid-cols-2 gap-2">
                {!isOnline && onOpenMultiplayer && (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    data-topbar-online="mobile"
                    title={isAr ? 'طور الأونلاين قادم قريبًا' : 'Online Multiplayer — Coming Soon'}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900/80 text-zinc-400 border border-zinc-800 font-bold opacity-60 cursor-not-allowed"
                  >
                    <Wifi className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    <span>{isAr ? 'أونلاين' : 'Online'}</span>
                    <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-400/35 text-purple-300">
                      {isAr ? 'قريبًا' : 'Soon'}
                    </span>
                    <Lock className="w-3 h-3 text-zinc-500 shrink-0" />
                  </button>
                )}

                {onOpenTutorial && !isOnline && (
                  <button
                    type="button"
                    data-tour="topbar-tutorial"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenTutorial();
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-teal-600/20 hover:bg-teal-600/30 text-teal-300 border border-teal-500/45 font-bold cursor-pointer"
                  >
                    <GraduationCap className="w-4 h-4" />
                    {isAr ? 'أكاديمية التدريب' : 'Academy'}
                  </button>
                )}

                <button
                  type="button"
                  data-tour="topbar-ledger"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenLedger();
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold cursor-pointer"
                >
                  <ScrollText className="w-4 h-4" />
                  {isAr ? 'السجل والمحاسبة' : 'Audit Ledger'}
                </button>

                {onOpenProfile && (
                  <button
                    type="button"
                    data-topbar-profile="mobile"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenProfile();
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/50 font-bold cursor-pointer"
                  >
                    <User className="w-4 h-4 text-amber-300" />
                    <span className="truncate">
                      {characterName
                        ? isAr
                          ? `البروفايل (${characterName})`
                          : `Profile (${characterName})`
                        : isAr
                        ? 'ملف الزعيم'
                        : 'Boss Profile'}
                    </span>
                  </button>
                )}

                {onOpenMainMenu && !isOnline && (
                  <button
                    type="button"
                    data-topbar-main-menu="mobile"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenMainMenu();
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-zinc-700 font-bold cursor-pointer"
                  >
                    <Home className="w-4 h-4 text-sky-400" />
                    <span>{isAr ? 'القائمة الرئيسية' : 'Main Menu'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenSaves();
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/40 font-bold cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {isAr ? 'الحفظ والتحميل' : 'Save & Load'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenCodex();
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 font-bold cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  {isAr ? 'الدليل (Codex)' : 'Codex Guide'}
                </button>

                {!isOnline && !tutorialActive && onRewindDay && (
                  <button
                    type="button"
                    data-topbar-rewind="mobile-menu"
                    disabled={rewindTargetDay === null}
                    onClick={() => {
                      if (rewindTargetDay === null) return;
                      setMobileMenuOpen(false);
                      onRewindDay();
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-35 text-amber-200 border border-amber-400/50 font-bold cursor-pointer disabled:cursor-not-allowed"
                  >
                    <RotateCcw className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>
                      {rewindTargetDay !== null
                        ? isAr
                          ? `تراجع ليوم ${rewindTargetDay}`
                          : `Rewind → D${rewindTargetDay}`
                        : isAr
                        ? 'تراجع يوم'
                        : 'Rewind -1d'}
                    </span>
                  </button>
                )}

                {onOpenUpdates && (
                  <button
                    type="button"
                    data-topbar-updates="mobile"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenUpdates();
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/45 font-bold cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{isAr ? 'التحديثات' : 'Updates'}</span>
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200">
                      {LATEST_GAME_UPDATE.version}
                    </span>
                  </button>
                )}

                {onToggleTheme && (
                  <button
                    type="button"
                    data-topbar-theme="mobile-menu"
                    onClick={() => {
                      onToggleTheme();
                    }}
                    className={`min-h-[44px] flex items-center justify-center gap-2 rounded-xl border font-bold cursor-pointer transition ${
                      uiTheme === 'neon'
                        ? 'bg-rose-950/65 hover:bg-rose-900/65 text-rose-100 border-rose-500/65'
                        : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-700'
                    }`}
                  >
                    <Zap
                      className={`w-4 h-4 ${
                        uiTheme === 'neon' ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    />
                    <span>
                      {uiTheme === 'neon'
                        ? isAr
                          ? 'الثيم: نيون (كلاسيك)'
                          : 'Theme: Neon → Classic'
                        : isAr
                        ? 'الثيم: كلاسيك (نيون)'
                        : 'Theme: Classic → Neon'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onToggleLang();
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 font-bold cursor-pointer"
                >
                  <Globe className="w-4 h-4" />
                  {isAr ? 'Switch to English' : 'التبديل للعربية'}
                </button>

                {!isOnline && onToggleSandbox && !sandboxEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleSandbox();
                      setMobileMenuOpen(false);
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border bg-zinc-900 text-fuchsia-300 border-fuchsia-500/40 font-bold cursor-pointer"
                  >
                    <FlaskConical className="w-4 h-4" />
                    {isAr ? 'تفعيل المختبر' : 'Enable Sandbox'}
                  </button>
                )}

                {sandboxEnabled && onOpenSandbox && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenSandbox();
                    }}
                    className={`${
                      isOnline ? 'col-span-2' : ''
                    } min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-fuchsia-600 active:bg-fuchsia-500 text-white border border-fuchsia-400 font-bold cursor-pointer`}
                  >
                    <FlaskConical className="w-4 h-4" />
                    {isAr ? 'لوحة المختبر' : 'Lab Console'}
                  </button>
                )}

                {!isOnline && sandboxEnabled && onToggleSandbox && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleSandbox();
                      setMobileMenuOpen(false);
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 active:bg-zinc-800 text-fuchsia-300 border border-fuchsia-500/40 font-bold cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    {isAr ? 'إيقاف المختبر' : 'Disable Sandbox'}
                  </button>
                )}
              </div>

              {/* Solo Difficulty & Duration Selectors */}
              {!isOnline && (
                <div className="space-y-3 bg-zinc-900/70 border border-zinc-800 rounded-xl p-3">
                  {onChangeDifficulty && (
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-zinc-300 flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                        {isAr ? 'مستوى الصعوبة' : 'Difficulty Level'}
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(Object.keys(DIFFICULTY_CONFIGS) as DifficultyLevel[]).map((d) => {
                          const active = (state.difficulty || 'medium') === d;
                          return (
                            <button
                              key={d}
                              type="button"
                              onClick={() => onChangeDifficulty(d)}
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition ${
                                active
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/60'
                                  : 'bg-zinc-950 text-zinc-400 border-zinc-800'
                              }`}
                            >
                              {isAr
                                ? DIFFICULTY_CONFIGS[d].nameAr
                                : DIFFICULTY_CONFIGS[d].nameEn}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {onChangeGameMode && (
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-zinc-300 block">
                        {isAr ? 'نمط اللعب (Game Mode):' : 'Game Mode:'}
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['tycoon', 'domination'] as GameMode[]).map((gm) => {
                          const active = (state.gameMode || 'tycoon') === gm;
                          const cfg = MODE_CONFIGS[gm];
                          return (
                            <button
                              key={gm}
                              type="button"
                              onClick={() => {
                                setMobileMenuOpen(false);
                                onChangeGameMode(gm);
                              }}
                              className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                                active
                                  ? gm === 'domination'
                                    ? 'bg-rose-600/25 border-rose-500 text-rose-200'
                                    : 'bg-emerald-600/25 border-emerald-500 text-emerald-200'
                                  : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                              }`}
                            >
                              {isAr ? (gm === 'domination' ? 'حروب الكارتيلات ⚔' : 'الوضع الاقتصادي') : cfg.nameEn.split('—')[0].trim()}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {onOpenVictoryModal && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenVictoryModal();
                      }}
                      className="w-full min-h-[42px] flex items-center justify-between gap-2 bg-amber-950/40 hover:bg-amber-900/50 border border-amber-500/45 text-amber-200 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                        {isAr ? 'تخصيص أهداف الفوز (Victory Goals)' : 'Customize Victory Goals'}
                      </span>
                      <span className="font-mono text-[11px]">
                        {goalStatus.active
                          ? isAr
                            ? goalStatus.labelAr
                            : goalStatus.labelEn
                          : isAr
                          ? 'مفتوح'
                          : 'Open'}
                      </span>
                    </button>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-zinc-300 block">
                      {isAr ? 'بدء جولة جديدة بمدة:' : 'Start New Run Duration:'}
                    </label>
                    <select
                      value={state.durationMode}
                      onChange={(e) => {
                        setMobileMenuOpen(false);
                        onNewGame(e.target.value as DurationMode);
                      }}
                      className="w-full min-h-[42px] bg-zinc-950 text-zinc-100 border border-zinc-700 rounded-xl px-3 py-2 text-sm cursor-pointer"
                    >
                      {(Object.keys(DURATION_CONFIGS) as DurationMode[]).map((m) => (
                        <option key={m} value={m}>
                          {isAr
                            ? `جولة: ${DURATION_CONFIGS[m].labelAr}`
                            : `Run: ${DURATION_CONFIGS[m].labelEn}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Danger Zone: Restart & Surrender */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNewGame(state.durationMode);
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 font-bold cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  {isAr ? 'إعادة الجولة' : 'Restart Run'}
                </button>

                {!state.gameOver && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setSurrenderModalOpen(true);
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-500/50 font-bold cursor-pointer"
                  >
                    <Flag className="w-4 h-4" />
                    {isAr ? 'استسلام' : 'Give Up'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
        </OverlayPortal>
      )}

      {/* Custom Debt Repayment Modal (Centered Floating Modal, Portaled to z-[70]) */}
      {isDebtModalOpen && (
        <OverlayPortal>
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDebtModalOpen(false);
          }}
        >
          <form
            ref={debtDrag.setTargetRef}
            style={debtDrag.dragStyle}
            onSubmit={handleConfirmPayDebt}
            className="bg-zinc-950 border border-rose-500/40 rounded-2xl max-w-md w-full max-h-[88dvh] overflow-y-auto overscroll-contain p-5 sm:p-6 space-y-4 shadow-2xl text-xs"
          >
            <div
              {...debtDrag.dragHandleProps}
              title={isAr ? 'اسحب لتحريك النافذة' : 'Drag to move (double-click to recenter)'}
              className="flex items-center justify-between md:cursor-grab md:active:cursor-grabbing md:select-none"
            >
              <div className="flex items-center gap-2">
                <GripHorizontal className="hidden md:block w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />
                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center">
                  <DollarSign className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-black text-sm text-zinc-100">
                    {isAr ? 'سداد الدين (مبلغ مخصّص)' : 'Custom Debt Repayment'}
                  </h2>
                  <p className="text-[11px] text-zinc-400 font-mono">
                    {isAr ? 'الفائدة اليومية:' : 'Daily Interest:'}{' '}
                    {(state.debtInterestRate * 100).toFixed(2)}%
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDebtModalOpen(false)}
                className="w-9 h-9 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Debt & Cash Overview */}
            <div className="grid grid-cols-2 gap-2 font-mono">
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
                <div className="text-[10px] text-zinc-400">
                  {isAr ? 'إجمالي الدين الحالي' : 'Current Debt'}
                </div>
                <div className="text-sm font-bold text-rose-400">
                  ${state.debt.toLocaleString()}
                </div>
              </div>
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2.5">
                <div className="text-[10px] text-zinc-400">
                  {isAr ? 'الكاش المتاح (قذر + نضيف)' : 'Available Cash'}
                </div>
                <div className="text-sm font-bold text-emerald-400">
                  ${totalCash.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Quick Percentage Buttons: 25% / 50% / 75% / 100% */}
            <div className="space-y-1.5">
              <div className="text-[11px] text-zinc-400 font-semibold">
                {isAr ? 'نسب سريعة من الدين:' : 'Quick Debt Percentages:'}
              </div>
              <div className="grid grid-cols-4 gap-2 font-mono">
                {[25, 50, 75, 100].map((pct) => {
                  const rawTarget =
                    pct === 100
                      ? state.debt
                      : Math.max(1, Math.round((state.debt * pct) / 100));
                  const effectiveTarget = Math.min(maxPayable, rawTarget);
                  const isActive = parsedAmount === effectiveTarget && effectiveTarget > 0;
                  return (
                    <button
                      key={pct}
                      type="button"
                      disabled={maxPayable <= 0}
                      onClick={() => handleApplyPct(pct)}
                      className={`min-h-[46px] py-2 px-1 rounded-xl border font-bold cursor-pointer transition text-center ${
                        isActive
                          ? 'bg-rose-600 text-white border-rose-400'
                          : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-700'
                      }`}
                    >
                      <div className="text-xs">{pct}%</div>
                      <div className="text-[9px] opacity-80 truncate">
                        {formatCompactMoney(effectiveTarget)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Amount Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <label className="text-zinc-300 font-semibold">
                  {isAr ? 'مبلغ السداد المخصّص ($):' : 'Custom Amount ($):'}
                </label>
                <span className="font-mono text-zinc-500">
                  {isAr ? 'الحد الأقصى:' : 'Max:'} ${maxPayable.toLocaleString()}
                </span>
              </div>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={maxPayable}
                step={1}
                value={customDebtAmt}
                onChange={(e) => setCustomDebtAmt(e.target.value)}
                placeholder="0"
                className="w-full min-h-[46px] bg-zinc-900 border border-zinc-700 focus:border-rose-500 focus:outline-none rounded-xl px-3 py-2.5 font-mono text-base font-bold text-zinc-100"
              />
            </div>

            {/* Live Repayment Preview */}
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3 space-y-1 font-mono text-[11px]">
              <div className="flex justify-between">
                <span className="text-zinc-400">
                  {isAr ? 'الدين المتبقي بعد السداد:' : 'Remaining Debt:'}
                </span>
                <span className="font-bold text-zinc-100">
                  ${remainingDebtPreview.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">
                  {isAr ? 'فائدة يومية موفَّرة:' : 'Daily Interest Saved:'}
                </span>
                <span className="font-bold text-emerald-400">
                  {dailyInterestSaved > 0 ? `+$${dailyInterestSaved.toLocaleString()}/d` : '$0/d'}
                </span>
              </div>
            </div>

            {willTriggerBankruptcy && (
              <div className="flex items-start gap-2 bg-rose-950/60 border border-rose-500/60 text-rose-200 rounded-xl p-3 text-[11px] leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  {isAr
                    ? 'تحذير إفلاس فوري (Legendary): دفع هذا المبلغ سيُفرغ كامل رصيدك بدون أصول قابلة للاسترداد وسيُنهي الجولة بالخسارة فورًا! اترك جزءًا من الكاش للتداول.'
                    : 'INSTANT BANKRUPTCY WARNING (Legendary): Paying this amount leaves $0 liquid cash with no recoverable assets and will end your run immediately! Keep cash to trade.'}
                </span>
              </div>
            )}

            <div className="flex gap-2 pb-1">
              <button
                type="button"
                onClick={() => setDebtModalOpen(false)}
                className="flex-1 min-h-[46px] py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={parsedAmount <= 0}
                className="flex-[2] min-h-[46px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white font-black font-mono cursor-pointer shadow"
              >
                {isAr
                  ? `تأكيد سداد $${parsedAmount.toLocaleString()}`
                  : `Pay $${parsedAmount.toLocaleString()}`}
              </button>
            </div>
          </form>
        </div>
        </OverlayPortal>
      )}

      {/* Surrender / Give Up Confirmation Modal (Centered Floating Modal, Portaled to z-[70]) */}
      {isSurrenderModalOpen && (
        <OverlayPortal>
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSurrenderModalOpen(false);
          }}
        >
          <div
            ref={surrenderDrag.setTargetRef}
            style={surrenderDrag.dragStyle}
            className="bg-zinc-950 border border-rose-500/50 rounded-2xl max-w-md w-full max-h-[88dvh] overflow-y-auto overscroll-contain p-5 sm:p-6 space-y-4 shadow-2xl text-xs"
          >
            <div
              {...surrenderDrag.dragHandleProps}
              title={isAr ? 'اسحب لتحريك النافذة' : 'Drag to move (double-click to recenter)'}
              className="flex items-center justify-between md:cursor-grab md:active:cursor-grabbing md:select-none"
            >
              <div className="flex items-center gap-2">
                <GripHorizontal className="hidden md:block w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />
                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center">
                  <Flag className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-black text-sm text-rose-300">
                    {isAr ? 'تأكيد الاستسلام' : 'Confirm Surrender'}
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    {isAr
                      ? `اليوم ${state.day} • صافي الثروة ${formatMoney(netWorth)}`
                      : `Day ${state.day} • Net Worth ${formatMoney(netWorth)}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label={isAr ? 'إغلاق' : 'Close'}
                onClick={() => setSurrenderModalOpen(false)}
                className="w-9 h-9 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-zinc-300 leading-relaxed">
              {isOnline
                ? isAr
                  ? 'هل أنت متأكد من الاستسلام؟ ستُعلن خسارتك وخروجك من المنافسة في هذه الغرفة فورًا دون إمكانية التراجع.'
                  : 'Are you sure you want to surrender? You will immediately forfeit and be eliminated from this online room.'
                : isAr
                ? 'هل أنت متأكد من الاستسلام؟ ستنتهي جولتك الحالية كخسارة فورًا ولن تتمكن من التراجع.'
                : 'Are you sure you want to give up? Your current run will end immediately as a defeat.'}
            </p>

            <div className="flex gap-2 pb-1">
              <button
                type="button"
                onClick={() => setSurrenderModalOpen(false)}
                className="flex-1 min-h-[46px] py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer"
              >
                {isAr ? 'تراجع' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSurrenderModalOpen(false);
                  onSurrender();
                }}
                className="flex-[1.5] min-h-[46px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black cursor-pointer shadow"
              >
                {isAr ? 'نعم، أستسلم' : 'Yes, Surrender'}
              </button>
            </div>
          </div>
        </div>
        </OverlayPortal>
      )}
    </>
  );
});
