import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Crown,
  Factory,
  FastForward,
  FlaskConical,
  Landmark,
  Plane,
  Radio,
  Scale,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SkipForward,
  Skull,
  Star,
  Users,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  AssetTypeId,
  AutoVoteMode,
  CartelPricingPolicy,
  CustomVictoryConfig,
  DifficultyLevel,
  DurationMode,
  ExpandedCouncilDecreeKind,
  ExpandedDecreePayload,
  FacilityRaidMode,
  GameMode,
  GameState,
  VictoryGoalId,
  InputContractType,
  Lang,
  ProductionMethod,
  WholesalePriceTier,
} from './engine/types';
import { DIFFICULTY_CONFIGS } from './data/difficulty';
import {
  advanceDays,
  appendLog,
  buyCommodity,
  checkBankruptcy,
  createInitialState,
  doStreetHustle,
  downgradeCargo,
  downgradeFront,
  dumpCargo,
  gangAction,
  launderMoney,
  payDebt,
  sellCommodity,
  surrenderGame,
  takeEmergencyLoan,
  upgradeCargo,
  upgradeFront,
} from './engine/turnProcessor';
import {
  castElectionVote,
  issueExpandedCouncilDecree,
  issueGodfatherDecree,
  lobbyRival,
  setAutoVoteMode,
} from './engine/council';
import {
  setVassalTributeRate,
  sponsorRisingCrew,
  voteOnMembershipPetition,
} from './engine/syndicates';
import { setCityCartelPolicy } from './engine/monopoly';
import { continueAfterVictory } from './engine/victory';
import {
  demandSyndicateCapitulation,
  executeStrongholdElimination,
  negotiateWarTruce,
  raidRivalFacility,
  respondToUltimatum,
} from './engine/warfare';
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
  downgradeOrCloseStashHouse,
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
  postWholesaleListing,
  sabotageRivalSupply,
  sellPrecursors,
  setCartelPolicy,
  toggleStashDrip,
  withdrawStashToCargo,
} from './engine/economy';
import { SandboxAction, applySandboxAction } from './engine/sandbox';
import { resolveRaidChoice, resolveTrialChoice } from './engine/combat';
import { getNetWorth } from './engine/market';
import { getReputationEffects } from './engine/reputation';
import {
  activateGoDark,
  breakCoverEarly,
  burnFederalDossier,
  executePreemptiveScapegoat,
} from './engine/heatOps';
import {
  buyLawPerk,
  executeBlackmailOfficial,
  executeDirectThreat,
  gatherAgencyIntel,
  getPlayerWantedStars,
} from './engine/wanted';
import {
  executeFamilyExtort,
  executeFamilyGift,
  getPlayerUnderworldAlignment,
  washUnderworldReputation,
} from './engine/underworld';
import { executeBulkTender, manualRefreshBulkTenders } from './engine/bulkMarket';
import {
  SaveEnvelope,
  readAutoSave,
  writeAutoSave,
} from './utils/saveManager';
import { CITY_MAP } from './data/cities';
import { SFX } from './utils/sound';
import { formatMoney } from './utils/format';
import { useMultiplayer } from './hooks/useMultiplayer';
import {
  dispatchNestedBackEvent,
  initNativeChrome,
  registerNativeBackHandler,
} from './utils/nativeBridge';
import { TopBar } from './components/TopBar';
import { ActiveAlertToast, AlertToastStack } from './components/AlertToastStack';
import { SyndicateWire } from './components/SyndicateWire';
import { ALERT_PRIORITY_RANK, AlertTargetRoute, computeOperationalAlerts, diffNewToastAlerts, getAlertToastDurationMs, getHeatAlertTier, isHeatApex } from './engine/alerts';
import { MarketTab } from './components/MarketTab';
import { PagerPanel } from './components/PagerPanel';
import { RankEmblem } from './components/RankEmblem';

// Code-split secondary tabs & modals for fast web & mobile PWA first paint
const TravelTab = lazy(() =>
  import('./components/TravelTab').then((m) => ({ default: m.TravelTab }))
);
const BankFrontTab = lazy(() =>
  import('./components/BankFrontTab').then((m) => ({ default: m.BankFrontTab }))
);
const GangTab = lazy(() =>
  import('./components/GangTab').then((m) => ({ default: m.GangTab }))
);
const CouncilTab = lazy(() =>
  import('./components/CouncilTab').then((m) => ({ default: m.CouncilTab }))
);
const LawEnforcementTab = lazy(() =>
  import('./components/LawEnforcementTab').then((m) => ({ default: m.LawEnforcementTab }))
);
const AssetsTab = lazy(() =>
  import('./components/AssetsTab').then((m) => ({ default: m.AssetsTab }))
);
const RaidModal = lazy(() =>
  import('./components/RaidModal').then((m) => ({ default: m.RaidModal }))
);
const TrialModal = lazy(() =>
  import('./components/TrialModal').then((m) => ({ default: m.TrialModal }))
);
const ElectionModal = lazy(() =>
  import('./components/ElectionModal').then((m) => ({ default: m.ElectionModal }))
);
const MultiplayerModal = lazy(() =>
  import('./components/MultiplayerModal').then((m) => ({
    default: m.MultiplayerModal,
  }))
);
const ReputationModal = lazy(() =>
  import('./components/ReputationModal').then((m) => ({
    default: m.ReputationModal,
  }))
);
const SaveLoadModal = lazy(() =>
  import('./components/SaveLoadModal').then((m) => ({ default: m.SaveLoadModal }))
);
const CargoModal = lazy(() =>
  import('./components/CargoModal').then((m) => ({ default: m.CargoModal }))
);
const LedgerModal = lazy(() =>
  import('./components/LedgerModal').then((m) => ({ default: m.LedgerModal }))
);
const HeatModal = lazy(() =>
  import('./components/HeatModal').then((m) => ({ default: m.HeatModal }))
);
const VictoryGoalModal = lazy(() =>
  import('./components/VictoryGoalModal').then((m) => ({ default: m.VictoryGoalModal }))
);

const CodexModal = lazy(() =>
  import('./components/CodexModal').then((m) => ({ default: m.CodexModal }))
);
const SandboxPanel = lazy(() =>
  import('./components/SandboxPanel').then((m) => ({ default: m.SandboxPanel }))
);
const TutorialHubModal = lazy(() =>
  import('./components/TutorialHubModal').then((m) => ({
    default: m.TutorialHubModal,
  }))
);
const TutorialOverlay = lazy(() =>
  import('./components/TutorialOverlay').then((m) => ({
    default: m.TutorialOverlay,
  }))
);
import {
  TUTORIAL_CHAPTERS,
  TUTORIAL_CHAPTER_MAP,
} from './tutorial/curriculum';
import {
  markTutorialChapterDone,
  markTutorialStepDone,
  readTutorialProgress,
  resetTutorialProgress,
} from './tutorial/storage';
import {
  TutorialChapterId,
  TutorialModalId,
  TutorialProgress,
  TutorialUiSnapshot,
} from './tutorial/types';

type TabId = 'market' | 'travel' | 'assets' | 'bank' | 'gang' | 'council' | 'law';

const NAV_TABS = [
  { id: 'market', icon: ShoppingBag, ar: 'السوق (20)', en: 'Market (20)', shortAr: 'السوق', shortEn: 'Market' },
  { id: 'travel', icon: Plane, ar: 'السفر (24)', en: 'Map (24)', shortAr: 'السفر', shortEn: 'Map' },
  { id: 'assets', icon: Factory, ar: 'الأصول', en: 'Assets', shortAr: 'الأصول', shortEn: 'Assets' },
  { id: 'bank', icon: Landmark, ar: 'البنك', en: 'Bank', shortAr: 'البنك', shortEn: 'Bank' },
  { id: 'gang', icon: Users, ar: 'العصابة', en: 'Gang', shortAr: 'العصابة', shortEn: 'Gang' },
  { id: 'council', icon: Crown, ar: 'المافيا', en: 'Mafia', shortAr: 'المافيا', shortEn: 'Mafia' },
  { id: 'law', icon: Scale, ar: 'القانون', en: 'Law', shortAr: 'القانون', shortEn: 'Law' },
] as const;

export default function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [tab, setTab] = useState<TabId>('market');
  const [codexOpen, setCodexOpen] = useState(false);
  const [repModalOpen, setRepModalOpen] = useState(false);
  const [savesModalOpen, setSavesModalOpen] = useState(false);
  const [cargoModalOpen, setCargoModalOpen] = useState(false);
  const [ledgerModalOpen, setLedgerModalOpen] = useState(false);
  const [heatModalOpen, setHeatModalOpen] = useState(false);
  const [victoryModalOpen, setVictoryModalOpen] = useState(false);
  const [pendingNewGame, setPendingNewGame] = useState<{
    mode: DurationMode;
    diff?: DifficultyLevel;
    gameMode?: GameMode;
    victoryGoal?: VictoryGoalId;
  } | null>(null);
  const [localSandbox, setLocalSandbox] = useState(false);
  const [sandboxEverUsed, setSandboxEverUsed] = useState<boolean>(() => {
    const auto = readAutoSave();
    return auto?.meta?.integrity === 'sandbox';
  });
  const [sandboxPanelOpen, setSandboxPanelOpen] = useState(false);
  const [alertsMuted, setAlertsMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('black_ledger_alerts_muted_v1') === '1';
    } catch {
      return false;
    }
  });
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);
  const [alertToasts, setAlertToasts] = useState<ActiveAlertToast[]>([]);
  const prevAlertBaselineRef = useRef<{ seed: number; ids: Set<string> } | null>(null);
  const lastAlertPopupDayRef = useRef<Record<string, number>>({});
  const alertToastTimersRef = useRef<Map<string, number>>(new Map());

  // Interactive Tutorial Mode (100% isolated from real Autosave & Online Multiplayer)
  const [tutorialHubOpen, setTutorialHubOpen] = useState(false);
  const [tutorialChapterId, setTutorialChapterId] =
    useState<TutorialChapterId | null>(null);
  const [tutorialStepIdx, setTutorialStepIdx] = useState<number>(0);
  const [tutorialPhase, setTutorialPhase] = useState<
    'briefing' | 'active' | 'summary'
  >('briefing');
  const [tutorialProgress, setTutorialProgress] = useState<TutorialProgress>(
    () => readTutorialProgress()
  );
  const savedRealRunRef = useRef<{
    state: GameState;
    sandboxEverUsed: boolean;
    localSandbox: boolean;
    tab: TabId;
  } | null>(null);
  const tutorialBaselineRef = useRef<GameState | null>(null);
  const tutorialEnteredStepKeyRef = useRef<string>('');
  const tutorialRunNonceRef = useRef<number>(0);

  // Double-press Back exit confirmation toast state
  const [exitPromptVisible, setExitPromptVisible] = useState(false);
  const exitPromptVisibleRef = useRef(false);
  const exitPromptTimerRef = useRef<number | null>(null);
  const nativeBackHandlerRef = useRef<() => boolean>(() => true);

  useEffect(() => {
    void initNativeChrome();
    const unregister = registerNativeBackHandler(() => nativeBackHandlerRef.current());
    return () => {
      unregister();
      if (exitPromptTimerRef.current !== null) {
        window.clearTimeout(exitPromptTimerRef.current);
      }
    };
  }, []);

  // Desktop Floating Smart Dock (appears smoothly on scroll past top tab bar)
  const [showFloatingDock, setShowFloatingDock] = useState(false);
  const desktopTabsRef = useRef<HTMLDivElement | null>(null);

  // Phone Pager / Comms Bottom Sheet
  const [mobilePagerOpen, setMobilePagerOpen] = useState(false);
  const [seenLogId, setSeenLogId] = useState<string | null>(null);
  const [seenChatId, setSeenChatId] = useState<string | null>(null);

  // Auto End Day state (0 = forever, N > 0 = N days)
  const [autoEndDay, setAutoEndDay] = useState(false);
  const [autoEndDaysTarget, setAutoEndDaysTarget] = useState<number>(0);
  const [autoDaysRemaining, setAutoDaysRemaining] = useState<number | null>(null);

  const autoEndDayRef = useRef<boolean>(false);
  const autoDaysRemainingRef = useRef<number | null>(null);

  const [localState, setLocalState] = useState<GameState>(() => {
    const auto = readAutoSave();
    if (auto?.state) return auto.state;
    return createInitialState('90d', undefined, 'medium');
  });

  useEffect(() => {
    if (tutorialChapterId !== null) return;
    writeAutoSave(localState, sandboxEverUsed);
  }, [localState, sandboxEverUsed, tutorialChapterId]);

  useEffect(() => {
    autoEndDayRef.current = autoEndDay;
  }, [autoEndDay]);

  useEffect(() => {
    autoDaysRemainingRef.current = autoDaysRemaining;
  }, [autoDaysRemaining]);

  const stopAutoEndDay = useCallback(() => {
    autoEndDayRef.current = false;
    autoDaysRemainingRef.current = null;
    setAutoEndDay(false);
    setAutoDaysRemaining(null);
  }, []);

  const updateAutoDaysRemaining = useCallback((next: number | null) => {
    autoDaysRemainingRef.current = next;
    setAutoDaysRemaining(next);
  }, []);

  const onLeaveCleanup = useCallback(() => {
    setSandboxPanelOpen(false);
    setMobilePagerOpen(false);
    stopAutoEndDay();
  }, [stopAutoEndDay]);

  const {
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
  } = useMultiplayer({
    autoEndDay,
    autoEndDayRef,
    autoDaysRemainingRef,
    onStopAutoEndDay: stopAutoEndDay,
    onUpdateAutoDaysRemaining: updateAutoDaysRemaining,
    onLeaveCleanup,
  });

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

  // Auto End Day — Solo Mode (stops cleanly upon any crisis/election instead of auto-resuming)
  useEffect(() => {
    if (!autoEndDay || mpRoom) return;
    if (
      localState.gameOver ||
      localState.activeRaid ||
      localState.activeTrial ||
      localState.council?.electionPending ||
      Boolean(localState.warfare?.pendingUltimatum)
    ) {
      const stopTimer = window.setTimeout(stopAutoEndDay, 0);
      return () => window.clearTimeout(stopTimer);
    }
    const timer = setInterval(() => {
      setLocalState((s) => {
        const next = advanceDays(s, 1);
        if (next.day > s.day && autoDaysRemainingRef.current !== null) {
          const nextLeft = autoDaysRemainingRef.current - 1;
          if (nextLeft <= 0) {
            queueMicrotask(() => stopAutoEndDay());
          } else {
            queueMicrotask(() => updateAutoDaysRemaining(nextLeft));
          }
        }
        return next;
      });
    }, 1500);
    return () => clearInterval(timer);
  }, [
    autoEndDay,
    mpRoom,
    localState.gameOver,
    localState.activeRaid,
    localState.activeTrial,
    localState.council?.electionPending,
    localState.warfare?.pendingUltimatum,
    stopAutoEndDay,
    updateAutoDaysRemaining,
  ]);

  const state = mpRoom ? mpRoom.state : localState;
  const isAr = lang === 'ar';
  const myActorId = mpRoom ? mpRoom.myPlayerId : 'player';
  const sandboxEnabled = mpRoom ? mpRoom.sandbox : localSandbox;
  const isHost = Boolean(mpRoom && mpRoom.hostPlayerId === mpRoom.myPlayerId);
  const isAdmin = Boolean(
    mpRoom && !isHost && (mpRoom.adminPlayerIds || []).includes(mpRoom.myPlayerId)
  );
  const isRoomManager = isHost || isAdmin;
  const canControlSandbox = mpRoom
    ? mpRoom.sandbox && (mpRoom.sandboxPolicy === 'open' || isRoomManager)
    : localSandbox;

  const isTurnBlocked =
    state.gameOver ||
    Boolean(state.activeRaid) ||
    Boolean(state.activeTrial) ||
    Boolean(state.council?.electionPending);

  // Stable modal close callbacks prevent child useEffects (e.g., MultiplayerModal pingServer / LedgerModal scroll) from resetting on unrelated renders
  const closeCodexModal = useCallback(() => setCodexOpen(false), []);
  const closeRepModal = useCallback(() => setRepModalOpen(false), []);
  const closeSavesModal = useCallback(() => setSavesModalOpen(false), []);
  const closeCargoModal = useCallback(() => setCargoModalOpen(false), []);
  const closeLedgerModal = useCallback(() => setLedgerModalOpen(false), []);
  const closeHeatModal = useCallback(() => setHeatModalOpen(false), []);
  const closeTutorialHub = useCallback(() => setTutorialHubOpen(false), []);
  const closeMpModal = useCallback(() => setMpModalOpen(false), [setMpModalOpen]);

  // Automatically hide non-crisis modals when a Raid or Trial is active so RaidModal/TrialModal is never obscured
  const hasActiveCrisisModal = Boolean(state.activeRaid) || Boolean(state.activeTrial);
  const showHeatModal = heatModalOpen && !hasActiveCrisisModal;
  const showCargoModal = cargoModalOpen && !hasActiveCrisisModal;
  const showRepModal = repModalOpen && !hasActiveCrisisModal;
  const showSavesModal = savesModalOpen && !hasActiveCrisisModal;

  const activeTutorialChapter = tutorialChapterId
    ? TUTORIAL_CHAPTER_MAP[tutorialChapterId]
    : null;
  const activeTutorialStep =
    activeTutorialChapter && tutorialPhase === 'active'
      ? activeTutorialChapter.steps[tutorialStepIdx] ?? null
      : null;

  const activeOpenModal: TutorialModalId = state.activeRaid
    ? 'raid'
    : state.activeTrial
    ? 'trial'
    : state.council?.electionPending
    ? 'election'
    : ledgerModalOpen
    ? 'ledger'
    : heatModalOpen
    ? 'heat'
    : cargoModalOpen
    ? 'cargo'
    : null;

  const tutorialUiSnapshot: TutorialUiSnapshot = {
    activeTab: tab,
    openModal: activeOpenModal,
  };

  const exitTutorialMode = useCallback(() => {
    if (savedRealRunRef.current) {
      const snap = savedRealRunRef.current;
      savedRealRunRef.current = null;
      setLocalState(snap.state);
      setSandboxEverUsed(snap.sandboxEverUsed);
      setLocalSandbox(snap.localSandbox);
      setTab(snap.tab);
    }
    tutorialBaselineRef.current = null;
    tutorialEnteredStepKeyRef.current = '';
    setTutorialChapterId(null);
    setTutorialStepIdx(0);
    setTutorialPhase('briefing');
    setLedgerModalOpen(false);
    setHeatModalOpen(false);
    setCargoModalOpen(false);
    setCodexOpen(false);
  }, []);

  const startTutorialChapter = useCallback(
    (chapterId: TutorialChapterId) => {
      if (mpRoom) return;
      const chapter = TUTORIAL_CHAPTER_MAP[chapterId];
      if (!chapter) return;
      stopAutoEndDay();
      if (!savedRealRunRef.current) {
        savedRealRunRef.current = {
          state: localState,
          sandboxEverUsed,
          localSandbox,
          tab,
        };
      }
      const preset = chapter.createPreset();
      tutorialRunNonceRef.current += 1;
      tutorialEnteredStepKeyRef.current = '';
      tutorialBaselineRef.current = preset;
      setLocalSandbox(false);
      setSandboxPanelOpen(false);
      setLedgerModalOpen(false);
      setHeatModalOpen(false);
      setCargoModalOpen(false);
      setCodexOpen(false);
      setSavesModalOpen(false);
      setRepModalOpen(false);
      setLocalState(preset);
      setTab('market');
      setTutorialChapterId(chapterId);
      setTutorialStepIdx(0);
      setTutorialPhase('briefing');
    },
    [mpRoom, stopAutoEndDay, localState, sandboxEverUsed, localSandbox, tab]
  );

  // Auto-exit tutorial safely if player somehow joins an online room
  useEffect(() => {
    if (mpRoom && tutorialChapterId !== null) {
      exitTutorialMode();
    }
  }, [mpRoom, tutorialChapterId, exitTutorialMode]);

  // Run one-time step setup (onEnterState + baseline capture) whenever active tutorial step changes
  useEffect(() => {
    if (
      !activeTutorialChapter ||
      tutorialPhase !== 'active' ||
      !activeTutorialStep ||
      mpRoom
    ) {
      return;
    }
    const stepKey = `${tutorialRunNonceRef.current}:${activeTutorialChapter.id}:${activeTutorialStep.id}`;
    if (tutorialEnteredStepKeyRef.current === stepKey) return;
    tutorialEnteredStepKeyRef.current = stepKey;

    if (activeTutorialStep.onEnterState) {
      setLocalState((prev) => {
        const next = activeTutorialStep.onEnterState!(prev);
        tutorialBaselineRef.current = next;
        return next;
      });
    } else {
      tutorialBaselineRef.current = localState;
    }
  }, [activeTutorialChapter, tutorialPhase, activeTutorialStep, mpRoom, localState]);

  // Live action completion observer for Tutorial Mode (auto-advances when player completes mission)
  useEffect(() => {
    if (
      !activeTutorialChapter ||
      tutorialPhase !== 'active' ||
      !activeTutorialStep ||
      activeTutorialStep.mode !== 'action' ||
      !activeTutorialStep.isCompleted ||
      mpRoom
    ) {
      return;
    }
    const stepKey = `${tutorialRunNonceRef.current}:${activeTutorialChapter.id}:${activeTutorialStep.id}`;
    if (tutorialEnteredStepKeyRef.current !== stepKey) return;
    const baseline = tutorialBaselineRef.current ?? localState;

    if (activeTutorialStep.isCompleted(localState, baseline, { activeTab: tab, openModal: activeOpenModal })) {
      const completedStepId = activeTutorialStep.id;
      const chapterId = activeTutorialChapter.id;
      const chapterStepIds = activeTutorialChapter.steps.map((s) => s.id);
      const isLast = tutorialStepIdx >= activeTutorialChapter.steps.length - 1;
      const advanceTimer = window.setTimeout(() => {
        SFX.pager();
        setTutorialProgress((prev) => {
          const withStep = markTutorialStepDone(prev, completedStepId);
          return isLast ? markTutorialChapterDone(withStep, chapterId, chapterStepIds) : withStep;
        });
        if (isLast) {
          setTutorialPhase('summary');
        } else {
          const nextStep = activeTutorialChapter.steps[tutorialStepIdx + 1];
          if (nextStep?.onEnterState) setHeatModalOpen(false);
          setTutorialStepIdx((idx) => idx + 1);
        }
      }, 0);
      return () => window.clearTimeout(advanceTimer);
    }
  }, [
    activeTutorialChapter,
    tutorialPhase,
    activeTutorialStep,
    tutorialStepIdx,
    localState,
    tab,
    activeOpenModal,
    mpRoom,
  ]);

  const handleTutorialNextStep = useCallback(() => {
    if (!activeTutorialChapter || !activeTutorialStep) return;
    SFX.pager();
    setTutorialProgress((prev) => markTutorialStepDone(prev, activeTutorialStep.id));
    if (tutorialStepIdx >= activeTutorialChapter.steps.length - 1) {
      setTutorialProgress((prev) =>
        markTutorialChapterDone(
          prev,
          activeTutorialChapter.id,
          activeTutorialChapter.steps.map((s) => s.id)
        )
      );
      setTutorialPhase('summary');
    } else {
      const nextStep = activeTutorialChapter.steps[tutorialStepIdx + 1];
      if (nextStep?.onEnterState) setHeatModalOpen(false);
      setTutorialStepIdx((idx) => idx + 1);
    }
  }, [activeTutorialChapter, activeTutorialStep, tutorialStepIdx]);

  const handleTutorialPrevStep = useCallback(() => {
    setTutorialStepIdx((idx) => Math.max(0, idx - 1));
  }, []);

  const handleTutorialSkipStep = useCallback(() => {
    if (!activeTutorialChapter) return;
    if (tutorialStepIdx >= activeTutorialChapter.steps.length - 1) {
      setTutorialPhase('summary');
    } else {
      const nextStep = activeTutorialChapter.steps[tutorialStepIdx + 1];
      if (nextStep?.onEnterState) setHeatModalOpen(false);
      setTutorialStepIdx((idx) => idx + 1);
    }
  }, [activeTutorialChapter, tutorialStepIdx]);

  const nextTutorialChapterId: TutorialChapterId | null = (() => {
    if (!activeTutorialChapter) return null;
    const idx = TUTORIAL_CHAPTERS.findIndex(
      (c) => c.id === activeTutorialChapter.id
    );
    return idx >= 0 && idx + 1 < TUTORIAL_CHAPTERS.length
      ? TUTORIAL_CHAPTERS[idx + 1].id
      : null;
  })();

  const handleSelectTab = useCallback((nextTab: TabId, scrollTop: boolean = false) => {
    setTab(nextTab);
    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, []);

  // Desktop Floating Smart Dock visibility listener (only shows once top tab bar scrolls out)
  useEffect(() => {
    const checkDock = () => {
      const el = desktopTabsRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setShowFloatingDock(rect.height > 0 && rect.bottom < 104);
    };
    window.addEventListener('scroll', checkDock, { passive: true });
    window.addEventListener('resize', checkDock, { passive: true });
    checkDock();
    return () => {
      window.removeEventListener('scroll', checkDock);
      window.removeEventListener('resize', checkDock);
    };
  }, []);

  // Desktop Keyboard Shortcuts 1-6 for instant tab switching (ignored while typing or in modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (
        codexOpen ||
        tutorialHubOpen ||
        repModalOpen ||
        savesModalOpen ||
        cargoModalOpen ||
        ledgerModalOpen ||
        heatModalOpen ||
        victoryModalOpen ||
        Boolean(pendingNewGame) ||
        mpModalOpen ||
        sandboxPanelOpen ||
        mobilePagerOpen ||
        state.gameOver ||
        Boolean(state.activeRaid) ||
        Boolean(state.activeTrial) ||
        Boolean(state.council?.electionPending)
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < NAV_TABS.length) {
        e.preventDefault();
        handleSelectTab(NAV_TABS[idx].id, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    codexOpen,
    tutorialHubOpen,
    repModalOpen,
    savesModalOpen,
    cargoModalOpen,
    ledgerModalOpen,
    heatModalOpen,
    victoryModalOpen,
    pendingNewGame,
    mpModalOpen,
    sandboxPanelOpen,
    mobilePagerOpen,
    state.gameOver,
    state.activeRaid,
    state.activeTrial,
    state.council?.electionPending,
    handleSelectTab,
  ]);

  // Track unread Pager / Chat notifications for phone dock badge (pure derived state)
  const latestLogId = state.pagerLog[0]?.id ?? '';
  const latestChatId =
    mpRoom && mpRoom.chatMessages.length > 0
      ? mpRoom.chatMessages[mpRoom.chatMessages.length - 1].id
      : '';

  const unreadPagerDot =
    !mobilePagerOpen &&
    ((Boolean(latestLogId) && seenLogId !== null && latestLogId !== seenLogId) ||
      (Boolean(latestChatId) && seenChatId !== null && latestChatId !== seenChatId));

  const openMobilePager = useCallback(() => {
    setSeenLogId(latestLogId);
    setSeenChatId(latestChatId);
    setMobilePagerOpen(true);
  }, [latestLogId, latestChatId]);

  const closeMobilePager = useCallback(() => {
    setSeenLogId(latestLogId);
    setSeenChatId(latestChatId);
    setMobilePagerOpen(false);
  }, [latestLogId, latestChatId]);

  useEffect(() => {
    if (!mobilePagerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMobilePager();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobilePagerOpen, closeMobilePager]);

  // Live Tactical Milestone Toast (Wanted Stars, 5x5 Mafia Titles, Rank Promotions, Bulk Contracts)
  const [tacticalToast, setTacticalToast] = useState<{
    id: number;
    tone: 'rose' | 'emerald' | 'amber' | 'fuchsia';
    icon: 'star' | 'skull' | 'shield' | 'crown' | 'zap';
    titleAr: string;
    titleEn: string;
    subAr: string;
    subEn: string;
    targetTab?: TabId;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const prevMilestoneRef = useRef<{
    seed: number;
    stars: number;
    uwTier: string;
    rank: number;
    bulkDone: number;
  } | null>(null);

  const liveWantedStars = getPlayerWantedStars(state);
  const liveUwAlign = getPlayerUnderworldAlignment(state);
  const liveRepRank = state.reputation?.rank ?? 1;
  const liveBulkDone = state.bulkMarket?.completedCount ?? 0;

  // Live Operational Alert Detector (pops crisp clickable notifications ONLY when new warnings/dangers emerge!)
  const liveOperationalAlerts = useMemo(
    () => computeOperationalAlerts(state, myActorId),
    [state, myActorId]
  );

  const dismissAlertToast = useCallback((toastKey: string) => {
    const timer = alertToastTimersRef.current.get(toastKey);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      alertToastTimersRef.current.delete(toastKey);
    }
    setAlertToasts((prev) => prev.filter((t) => t.toastKey !== toastKey));
  }, []);

  const toggleAlertsMuted = useCallback(() => {
    setAlertsMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('black_ledger_alerts_muted_v1', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      if (next) {
        for (const tm of alertToastTimersRef.current.values()) window.clearTimeout(tm);
        alertToastTimersRef.current.clear();
        setAlertToasts([]);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const timersMap = alertToastTimersRef.current;
    return () => {
      for (const tm of timersMap.values()) window.clearTimeout(tm);
      timersMap.clear();
    };
  }, []);

  const activeDismissedAlertIds = useMemo(() => {
    if (dismissedAlertIds.length === 0) return dismissedAlertIds;
    const curIds = new Set(liveOperationalAlerts.map((a) => a.id));
    return dismissedAlertIds.filter((id) => curIds.has(id));
  }, [dismissedAlertIds, liveOperationalAlerts]);

  useEffect(() => {
    const curIds = new Set(liveOperationalAlerts.map((a) => a.id));
    const base = prevAlertBaselineRef.current;
    if (!base || base.seed !== state.seed) {
      prevAlertBaselineRef.current = { seed: state.seed, ids: curIds };
      lastAlertPopupDayRef.current = {};
      return;
    }

    // Anti-spam 2-day cooldown per alert ID (escalating to a higher tier like heat_police -> heat_fbi -> heat_critical always fires immediately!)
    const newlyTriggered = diffNewToastAlerts(base.ids, liveOperationalAlerts, {
      currentDay: state.day,
      lastShownDayById: lastAlertPopupDayRef.current,
      cooldownDays: 2,
    });
    prevAlertBaselineRef.current = { seed: state.seed, ids: curIds };

    if (alertsMuted || state.gameOver || newlyTriggered.length === 0) return;

    // Priority-preemptive batch: max 2 crisp popups at once (zero spam!)
    const batch = newlyTriggered.slice(0, 2);
    for (const al of batch) {
      lastAlertPopupDayRef.current[al.id] = state.day;
    }
    if (batch.some((a) => a.priority === 'critical' || a.priority === 'high' || a.severity === 'danger')) {
      SFX.danger();
    } else {
      SFX.pager();
    }

    const nowTs = Date.now();
    const created: ActiveAlertToast[] = batch.map((al, idx) => ({
      toastKey: `${al.id}-${nowTs}-${idx}`,
      alert: al,
    }));

    const showTimer = window.setTimeout(() => {
      alertToastTimersRef.current.delete(`show-${nowTs}`);
      setAlertToasts((prev) => {
        const merged = [...created, ...prev];
        merged.sort(
          (a, b) =>
            ALERT_PRIORITY_RANK[a.alert.priority ?? 'medium'] -
            ALERT_PRIORITY_RANK[b.alert.priority ?? 'medium']
        );
        return merged.slice(0, 3);
      });
    }, 0);
    alertToastTimersRef.current.set(`show-${nowTs}`, showTimer);

    for (const item of created) {
      const durMs = getAlertToastDurationMs(item.alert.priority ?? 'medium');
      const tm = window.setTimeout(() => {
        alertToastTimersRef.current.delete(item.toastKey);
        setAlertToasts((prev) => prev.filter((t) => t.toastKey !== item.toastKey));
      }, durMs);
      alertToastTimersRef.current.set(item.toastKey, tm);
    }
  }, [liveOperationalAlerts, state.seed, state.day, state.gameOver, alertsMuted]);

  const handleNavigateAlert = useCallback(
    (route: AlertTargetRoute) => {
      if (route === 'heat_modal') {
        setHeatModalOpen(true);
        return;
      }
      if (route === 'ledger') {
        setLedgerModalOpen(true);
        return;
      }
      if (route === 'cargo') {
        setCargoModalOpen(true);
        return;
      }
      handleSelectTab(route, true);
    },
    [handleSelectTab]
  );

  const pushTacticalToast = useCallback(
    (payload: {
      tone: 'rose' | 'emerald' | 'amber' | 'fuchsia';
      icon: 'star' | 'skull' | 'shield' | 'crown' | 'zap';
      titleAr: string;
      titleEn: string;
      subAr: string;
      subEn: string;
      targetTab?: TabId;
    }) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setTacticalToast({ id: Date.now(), ...payload });
      toastTimerRef.current = window.setTimeout(() => {
        setTacticalToast(null);
        toastTimerRef.current = null;
      }, 3800);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const prev = prevMilestoneRef.current;
    // Silently seed baseline on first mount, new run, save load, or solo<->MP switch
    if (!prev || prev.seed !== state.seed) {
      prevMilestoneRef.current = {
        seed: state.seed,
        stars: liveWantedStars,
        uwTier: liveUwAlign.tier,
        rank: liveRepRank,
        bulkDone: liveBulkDone,
      };
      return;
    }

    if (liveWantedStars !== prev.stars) {
      const up = liveWantedStars > prev.stars;
      pushTacticalToast({
        tone: up ? 'rose' : 'emerald',
        icon: 'star',
        titleAr: up
          ? `تصاعد المطلوبية إلى ${liveWantedStars}★!`
          : `تراجعت مطلوبيتك إلى ${liveWantedStars}★`,
        titleEn: up
          ? `Wanted Escalated to ${liveWantedStars}★!`
          : `Wanted Reduced to ${liveWantedStars}★`,
        subAr: up
          ? 'اضغط لمراجعة قسم الجهات القانونية'
          : 'اضغط لمتابعة ملفك القانوني',
        subEn: up
          ? 'Tap to open Law Enforcement Dossier'
          : 'Tap to view Law Enforcement Dossier',
        targetTab: 'law',
      });
    } else if (liveUwAlign.tier !== prev.uwTier && liveUwAlign.tier !== 'neutral') {
      const isInf = liveUwAlign.side === 'infamy';
      pushTacticalToast({
        tone: isInf ? 'rose' : 'emerald',
        icon: isInf ? 'skull' : 'shield',
        titleAr: `لقب مافيا جديد: ${liveUwAlign.nameAr}`,
        titleEn: `New Mafia Title: ${liveUwAlign.nameEn}`,
        subAr: isInf
          ? `مسار الرهبة (${liveUwAlign.level}/5) • اضغط لفتح المافيا`
          : `مسار الشرف (${liveUwAlign.level}/5) • اضغط لفتح المافيا`,
        subEn: isInf
          ? `Infamy Tier ${liveUwAlign.level}/5 • Tap to open Mafia Hub`
          : `Honor Tier ${liveUwAlign.level}/5 • Tap to open Mafia Hub`,
        targetTab: 'council',
      });
    } else if (liveRepRank > prev.rank) {
      const rfx = getReputationEffects(state, myActorId);
      pushTacticalToast({
        tone: 'amber',
        icon: 'crown',
        titleAr: `ترقية رتبة النقابة: R${liveRepRank} ${rfx.rankConfig.nameAr}`,
        titleEn: `Syndicate Rank Up: R${liveRepRank} ${rfx.rankConfig.nameEn}`,
        subAr: 'ارتفعت مكانتك ونفوذك في العالم السفلي',
        subEn: 'Your syndicate prestige & influence grew',
      });
    } else if (liveBulkDone > prev.bulkDone) {
      pushTacticalToast({
        tone: 'fuchsia',
        icon: 'zap',
        titleAr: `تم تنفيذ عقد حاويات الكارتيل (#${liveBulkDone})`,
        titleEn: `Cartel Bulk Contract Completed (#${liveBulkDone})`,
        subAr: 'سُجّلت العملية في السجل الأسود',
        subEn: 'Logged in Black Ledger Analytics',
      });
    }

    prevMilestoneRef.current = {
      seed: state.seed,
      stars: liveWantedStars,
      uwTier: liveUwAlign.tier,
      rank: liveRepRank,
      bulkDone: liveBulkDone,
    };
  }, [
    state.seed,
    liveWantedStars,
    liveUwAlign.tier,
    liveUwAlign.side,
    liveUwAlign.level,
    liveUwAlign.nameAr,
    liveUwAlign.nameEn,
    liveRepRank,
    liveBulkDone,
    myActorId,
    pushTacticalToast,
    state,
  ]);

  const applyLocalWithBankruptcy = (updater: (s: GameState) => GameState) => {
    setLocalState((s) => checkBankruptcy(updater(s), 'player'));
  };

  const handleSurrender = () => {
    SFX.danger();
    stopAutoEndDay();
    if (mpRoom) {
      emitMp('surrender');
      return;
    }
    setLocalState((s) => surrenderGame(s));
  };

  const startFreshRun = (
    mode: DurationMode,
    diff?: DifficultyLevel,
    gameMode?: GameMode,
    victoryGoal?: VictoryGoalId
  ) => {
    if (mpRoom) handleLeaveRoom();
    const targetDiff = diff || localState.difficulty || 'medium';
    const targetGameMode = gameMode || localState.gameMode || 'tycoon';
    const targetGoal = victoryGoal || localState.victoryGoal || 'open';
    setLocalState(createInitialState(mode, undefined, targetDiff, targetGameMode, targetGoal));
    setSandboxEverUsed(localSandbox);
    setPendingNewGame(null);
    stopAutoEndDay();
    setTab('market');
  };

  const handleNewGame = (
    mode: DurationMode,
    diff?: DifficultyLevel,
    gameMode?: GameMode,
    victoryGoal?: VictoryGoalId
  ) => {
    if (!mpRoom && localState.day > 1 && !localState.gameOver) {
      setPendingNewGame({ mode, diff, gameMode, victoryGoal });
      return;
    }
    startFreshRun(mode, diff, gameMode, victoryGoal);
  };

  const handleChangeGameMode = (newGameMode: GameMode) => {
    if (mpRoom) return;
    if (newGameMode === (localState.gameMode || 'tycoon')) return;
    if (localState.day > 1 && !localState.gameOver) {
      setPendingNewGame({
        mode: localState.durationMode,
        diff: localState.difficulty,
        gameMode: newGameMode,
        victoryGoal: newGameMode === 'domination' ? 'open' : localState.victoryGoal,
      });
      return;
    }
    startFreshRun(localState.durationMode, localState.difficulty, newGameMode, newGameMode === 'domination' ? 'open' : localState.victoryGoal);
  };

  const handleApplyVictoryGoal = (newGoal: VictoryGoalId, custom?: CustomVictoryConfig) => {
    if (mpRoom) return;
    SFX.pager();
    setLocalState((s) => ({
      ...s,
      victoryGoal: newGoal,
      customVictory: newGoal === 'open' ? undefined : custom,
    }));
  };

  const handleLoadSave = (envelope: SaveEnvelope) => {
    SFX.pager();
    stopAutoEndDay();
    setLocalState(envelope.state);
    setSandboxEverUsed(envelope.meta.integrity === 'sandbox');
    if (envelope.meta.integrity !== 'sandbox') {
      setLocalSandbox(false);
      setSandboxPanelOpen(false);
    }
    setTab('market');
  };

  const handleChangeDifficulty = (newDiff: DifficultyLevel) => {
    if (mpRoom) return;
    if (newDiff === (localState.difficulty || 'medium')) return;
    if (localState.day > 1 && !localState.gameOver) {
      setPendingNewGame({ mode: localState.durationMode, diff: newDiff });
      return;
    }
    startFreshRun(localState.durationMode, newDiff);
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
      return checkBankruptcy(
        appendLog(res.nextState, res.logType, res.ar, res.en),
        'player'
      );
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
      return checkBankruptcy(
        appendLog(res.nextState, res.logType, res.ar, res.en),
        'player'
      );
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

  const pagerMpProps = mpRoom
    ? {
        code: mpRoom.code,
        difficulty: mpRoom.difficulty,
        mySocketId: mpRoom.myPlayerId,
        hostPlayerId: mpRoom.hostPlayerId,
        adminPlayerIds: mpRoom.adminPlayerIds || [],
        isLocked: Boolean(mpRoom.isLocked),
        hasPassword: Boolean(mpRoom.hasPassword),
        myReady: mpRoom.myReady,
        myLockedTurn: mpRoom.myInTransitOrCustody,
        myPendingCity: mpRoom.myPendingCity,
        leaderboard: mpRoom.leaderboard,
        chatMessages: mpRoom.chatMessages,
        onToggleReady: () => {
          SFX.pager();
          emitMp('toggle_ready');
        },
        onSendChat: handleSendChat,
        onLeaveRoom: handleLeaveRoom,
        onToggleRoomLock: () => {
          SFX.pager();
          emitMp('toggle_room_lock');
        },
        onSetRoomPassword: (password: string) => {
          SFX.pager();
          emitMp('set_room_password', { password });
        },
        onKickPlayer: (targetPlayerId: string) => {
          SFX.pager();
          emitMp('kick_player', { targetPlayerId });
        },
        onPromoteAdmin: (targetPlayerId: string) => {
          SFX.pager();
          emitMp('promote_admin', { targetPlayerId });
        },
        onDemoteAdmin: (targetPlayerId: string) => {
          SFX.pager();
          emitMp('demote_admin', { targetPlayerId });
        },
        onTransferHost: (targetPlayerId: string) => {
          SFX.pager();
          emitMp('transfer_host', { targetPlayerId });
        },
      }
    : null;

  useEffect(() => {
    nativeBackHandlerRef.current = () => {
    // 1. Let nested component modals/drawers (TopBar menu, Debt, BankTransfer) consume Back first
    if (dispatchNestedBackEvent()) return true;

    // 2. Close App-level modals in top-to-bottom visual priority
    if (victoryModalOpen) {
      setVictoryModalOpen(false);
      return true;
    }
    if (tutorialHubOpen) {
      setTutorialHubOpen(false);
      return true;
    }
    if (pendingNewGame) {
      setPendingNewGame(null);
      return true;
    }
    if (codexOpen) {
      setCodexOpen(false);
      return true;
    }
    if (sandboxPanelOpen) {
      setSandboxPanelOpen(false);
      return true;
    }
    if (ledgerModalOpen) {
      setLedgerModalOpen(false);
      return true;
    }
    if (heatModalOpen) {
      setHeatModalOpen(false);
      return true;
    }
    if (cargoModalOpen) {
      setCargoModalOpen(false);
      return true;
    }
    if (savesModalOpen) {
      setSavesModalOpen(false);
      return true;
    }
    if (repModalOpen) {
      setRepModalOpen(false);
      return true;
    }
    if (mpModalOpen) {
      setMpModalOpen(false);
      return true;
    }
    if (mobilePagerOpen) {
      closeMobilePager();
      return true;
    }

    // 3. Never exit abruptly during an active Raid, Trial, or Council Election
    if (state.activeRaid || state.activeTrial || state.council?.electionPending) {
      return true;
    }

    // 4. Return to home Market tab from secondary tabs
    if (tab !== 'market') {
      setTab('market');
      return true;
    }

    // 5. Double-press Back within 2.2s to exit cleanly
    if (exitPromptVisibleRef.current) {
      exitPromptVisibleRef.current = false;
      setExitPromptVisible(false);
      return false;
    }

    exitPromptVisibleRef.current = true;
    setExitPromptVisible(true);
    if (exitPromptTimerRef.current !== null) {
      window.clearTimeout(exitPromptTimerRef.current);
    }
    exitPromptTimerRef.current = window.setTimeout(() => {
      exitPromptVisibleRef.current = false;
      setExitPromptVisible(false);
      exitPromptTimerRef.current = null;
    }, 2200);
    return true;
    };
  });

  const readyCount = mpRoom
    ? mpRoom.leaderboard.filter((p) => !p.gameOver && p.ready).length
    : 0;
  const activeCount = mpRoom
    ? mpRoom.leaderboard.filter((p) => !p.gameOver).length
    : 0;

  const ambientHeatTier = getHeatAlertTier(state.heat, state.difficulty || 'medium');
  const ambientGlowClass =
    ambientHeatTier === 'critical' && isHeatApex(state.heat)
      ? 'from-red-600/24 via-rose-950/12 to-transparent'
      : ambientHeatTier === 'critical'
      ? 'from-rose-600/16 via-rose-950/8 to-transparent'
      : ambientHeatTier === 'danger'
      ? 'from-orange-500/14 via-orange-950/6 to-transparent'
      : ambientHeatTier === 'caution'
      ? 'from-yellow-500/10 via-transparent to-transparent'
      : 'from-amber-500/[0.03] via-transparent to-transparent';

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="relative min-h-screen bg-[var(--bl-surface-0)] text-zinc-100 selection:bg-amber-500/30 bl-noir-grain"
    >
      {/* Dynamic Noir Atmospheric Threat Vignette (peripheral Heat cue, zero pointer impact) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-x-0 top-0 h-56 z-0 bg-gradient-to-b ${ambientGlowClass} transition-opacity duration-500`}
      />
      <TopBar
        state={state}
        lang={lang}
        myActorId={myActorId}
        sandboxEnabled={sandboxEnabled}
        sandboxPolicy={mpRoom?.sandboxPolicy ?? 'open'}
        isOnline={Boolean(mpRoom)}
        roomCode={mpRoom?.code}
        onToggleSandbox={() => {
          const next = !localSandbox;
          setLocalSandbox(next);
          if (!next) setSandboxPanelOpen(false);
          else setSandboxEverUsed(true);
        }}
        onOpenSandbox={() => setSandboxPanelOpen(true)}
        onOpenMultiplayer={() => setMpModalOpen(true)}
        onChangeDifficulty={handleChangeDifficulty}
        onChangeGameMode={handleChangeGameMode}
        onOpenVictoryModal={() => setVictoryModalOpen(true)}
        onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
        tutorialActive={tutorialChapterId !== null}
        tutorialCompletedCount={tutorialProgress.completedChapterIds.length}
        onOpenTutorial={() => setTutorialHubOpen(true)}
        onOpenCodex={() => setCodexOpen(true)}
        onOpenReputation={() => setRepModalOpen(true)}
        onOpenSaves={() => setSavesModalOpen(true)}
        onOpenCargo={() => setCargoModalOpen(true)}
        onOpenLedger={() => setLedgerModalOpen(true)}
        onOpenHeat={() => setHeatModalOpen(true)}
        onOpenLaw={() => handleSelectTab('law', true)}
        onOpenMafia={() => handleSelectTab('council', true)}
        onNavigateAlert={handleNavigateAlert}
        alertsMuted={alertsMuted}
        onToggleAlertsMuted={toggleAlertsMuted}
        dismissedAlertIds={activeDismissedAlertIds}
        onDismissAlert={(id) =>
          setDismissedAlertIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
        }
        onRestoreDismissedAlerts={() => setDismissedAlertIds([])}
        onNewGame={(mode) => handleNewGame(mode)}
        onPayDebt={(amt) => {
          SFX.cash();
          if (mpRoom) emitMp('pay_debt', { amount: amt });
          else applyLocalWithBankruptcy((s) => payDebt(s, amt));
        }}
        onSurrender={handleSurrender}
      />

      {sandboxMismatchWarn && mpRoom && (
        <div className="max-w-7xl mx-auto px-3 lg:px-4 pt-3">
          <div className="flex items-center justify-between gap-2 bg-amber-950/60 border border-amber-500/50 text-amber-200 rounded-xl px-3.5 py-2.5 text-xs">
            <span>
              {isAr
                ? 'تنبيه: السيرفر المتصل به يعمل بنسخة قديمة لا تدعم Online Sandbox بعد. تأكد من رفع الكود وإعادة نشر Render (أو إعادة تشغيل السيرفر المحلي).'
                : 'Warning: Connected backend server is running an older build without Online Sandbox support. Push & redeploy Render (or restart your local server).'}
            </span>
            <button
              type="button"
              aria-label={isAr ? 'إغلاق التنبيه' : 'Dismiss warning'}
              onClick={() => setSandboxMismatchWarn(false)}
              className="text-amber-300 hover:text-white font-bold px-2 cursor-pointer"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace — generous bottom clearance on phones for Fixed Bottom Dock */}
      <main className="relative z-10 max-w-7xl mx-auto px-2.5 sm:px-4 pt-3 lg:pt-4 pb-36 lg:pb-20 grid grid-cols-1 lg:grid-cols-4 gap-4 items-start">
        <section className="lg:col-span-3 space-y-3 lg:space-y-3.5 min-w-0">
          {/* On-Screen Underworld Wire / Public News Dispatch (PC + Mobile, Zero Popup Spam) */}
          {!state.gameOver && (
            <SyndicateWire
              alerts={liveOperationalAlerts.filter(
                (a) => !activeDismissedAlertIds.includes(a.id)
              )}
              cityId={state.cityId}
              day={state.day}
              lang={lang}
              onNavigate={handleNavigateAlert}
            />
          )}

          {/* Desktop Top Tab Bar — Sculpted Luxury Noir Command Rail */}
          <div
            ref={desktopTabsRef}
            className="hidden lg:flex flex-wrap items-center justify-between gap-2 bl-card-elev border border-white/[0.08] p-1.5 rounded-2xl"
          >
            <div className="flex flex-wrap gap-1.5">
              {NAV_TABS.map((t, idx) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    data-tour={`nav-${t.id}`}
                    onClick={() => handleSelectTab(t.id, false)}
                    title={`${isAr ? t.ar : t.en} (${idx + 1})`}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition active:scale-[0.98] border ${
                      active
                        ? 'bg-gradient-to-b from-amber-500/20 to-amber-500/10 text-amber-200 border-amber-400/45 shadow-[0_0_20px_rgba(245,158,11,0.12)]'
                        : 'border-transparent text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-amber-300' : ''}`} />
                    <span>{isAr ? t.ar : t.en}</span>
                    <kbd
                      className={`text-[9px] font-mono px-1.5 py-0.5 rounded leading-none ${
                        active
                          ? 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                          : 'bg-black/40 text-zinc-500 border border-white/[0.07]'
                      }`}
                    >
                      {idx + 1}
                    </kbd>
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
                    className="bg-transparent text-xs font-bold text-zinc-200 rounded cursor-pointer"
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
                else applyLocalWithBankruptcy((s) => openOrUpgradeStashHouse(s));
              }}
              onDowngradeOrCloseStash={() => {
                SFX.cash();
                if (mpRoom) emitMp('stash_downgrade_close');
                else setLocalState((s) => downgradeOrCloseStashHouse(s));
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
              onSetCityCartelPolicy={
                mpRoom
                  ? undefined
                  : (cityId: string, policy: CartelPricingPolicy) => {
                      SFX.pager();
                      setLocalState((s) => setCityCartelPolicy(s, cityId, policy));
                    }
              }
              onBuyPrecursors={(drums) => {
                SFX.cash();
                if (mpRoom) emitMp('buy_precursors', { drums });
                else applyLocalWithBankruptcy((s) => buyPrecursors(s, drums));
              }}
              onSellPrecursors={(drums) => {
                SFX.cash();
                if (mpRoom) emitMp('sell_precursors', { drums });
                else setLocalState((s) => sellPrecursors(s, drums));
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
              onExecuteBulkTender={(tenderId, useEscort) => {
                SFX.cash();
                if (mpRoom) emitMp('bulk_execute', { tenderId, useEscort });
                else applyLocalWithBankruptcy((s) => executeBulkTender(s, tenderId, useEscort, 'player'));
              }}
              onRefreshBulkTenders={() => {
                SFX.pager();
                if (mpRoom) emitMp('bulk_refresh');
                else applyLocalWithBankruptcy((s) => manualRefreshBulkTenders(s));
              }}
              onOpenHeat={() => setHeatModalOpen(true)}
            />
          )}

          <Suspense
            fallback={
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-8 text-center text-xs font-mono text-zinc-400">
                {isAr ? 'جاري التحميل...' : 'Loading view...'}
              </div>
            }
          >
          {tab === 'travel' && (
            <TravelTab
              state={state}
              lang={lang}
              myActorId={myActorId}
              onTravel={handleTravel}
              onOpenHeat={() => setHeatModalOpen(true)}
            />
          )}

          {tab === 'assets' && (
            <AssetsTab
              state={state}
              lang={lang}
              myActorId={myActorId}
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
              onOpenHeat={() => setHeatModalOpen(true)}
            />
          )}

          {tab === 'bank' && (
            <BankFrontTab
              state={state}
              lang={lang}
              onLaunder={(amt) => {
                SFX.cash();
                if (mpRoom) emitMp('launder', { amount: amt });
                else applyLocalWithBankruptcy((s) => launderMoney(s, amt));
              }}
              onUpgradeFront={() => {
                SFX.cash();
                if (mpRoom) emitMp('upgrade_front');
                else applyLocalWithBankruptcy((s) => upgradeFront(s));
              }}
              onDowngradeFront={() => {
                SFX.cash();
                if (mpRoom) emitMp('downgrade_front');
                else setLocalState((s) => downgradeFront(s));
              }}
              onUpgradeCargo={() => {
                SFX.cash();
                if (mpRoom) emitMp('upgrade_cargo');
                else applyLocalWithBankruptcy((s) => upgradeCargo(s));
              }}
              onDowngradeCargo={() => {
                SFX.cash();
                if (mpRoom) emitMp('downgrade_cargo');
                else setLocalState((s) => downgradeCargo(s));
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
                  : applyLocalWithBankruptcy((s) => unlockOffshore(s))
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
              myActorId={myActorId}
              onAction={(act) => {
                SFX.cash();
                if (mpRoom) emitMp('gang', { action: act });
                else applyLocalWithBankruptcy((s) => gangAction(s, act));
              }}
            />
          )}

          {tab === 'council' && (
            <CouncilTab
              state={state}
              lang={lang}
              myActorId={myActorId}
              isOnline={Boolean(mpRoom)}
              onLobby={(rivalId) => {
                SFX.cash();
                if (mpRoom) emitMp('council_lobby', { rivalId });
                else applyLocalWithBankruptcy((s) => lobbyRival(s, rivalId));
              }}
              onDecree={(decree, targetRivalId) => {
                SFX.pager();
                if (mpRoom) emitMp('council_decree', { decree, targetRivalId });
                else applyLocalWithBankruptcy((s) => issueGodfatherDecree(s, decree, targetRivalId));
              }}
              onExpandedDecree={
                mpRoom
                  ? undefined
                  : (kind: ExpandedCouncilDecreeKind, payload: ExpandedDecreePayload) => {
                      SFX.pager();
                      applyLocalWithBankruptcy((s) =>
                        issueExpandedCouncilDecree(s, kind, payload, 'player')
                      );
                    }
              }
              onSabotage={(rivalId) => {
                SFX.danger();
                if (mpRoom) emitMp('council_sabotage', { rivalId });
                else applyLocalWithBankruptcy((s) => sabotageRivalSupply(s, rivalId));
              }}
              onSetAutoVoteMode={handleSetAutoVoteMode}
              onWashRep={(direction) => {
                SFX.cash();
                if (mpRoom) emitMp('mafia_wash_rep', { direction });
                else applyLocalWithBankruptcy((s) => washUnderworldReputation(s, direction));
              }}
              onFamilyGift={(rivalId) => {
                SFX.cash();
                if (mpRoom) emitMp('mafia_family_gift', { rivalId });
                else applyLocalWithBankruptcy((s) => executeFamilyGift(s, rivalId));
              }}
              onFamilyExtort={(rivalId) => {
                SFX.danger();
                if (mpRoom) emitMp('mafia_family_extort', { rivalId });
                else applyLocalWithBankruptcy((s) => executeFamilyExtort(s, rivalId));
              }}
              onSponsorCrew={
                mpRoom
                  ? undefined
                  : (crewId) => {
                      SFX.cash();
                      applyLocalWithBankruptcy((s) => sponsorRisingCrew(s, crewId, 'player'));
                    }
              }
              onSetVassalTribute={
                mpRoom
                  ? undefined
                  : (targetId, rate) => {
                      applyLocalWithBankruptcy((s) => setVassalTributeRate(s, targetId, rate, 'player'));
                    }
              }
              onVotePetition={
                mpRoom
                  ? undefined
                  : (vote) => {
                      SFX.pager();
                      applyLocalWithBankruptcy((s) => voteOnMembershipPetition(s, vote, 'player'));
                    }
              }
              onRaidFacility={
                mpRoom
                  ? undefined
                  : (targetRivalId: string, facilityId: string, mode: FacilityRaidMode) => {
                      SFX.danger();
                      applyLocalWithBankruptcy((s) =>
                        raidRivalFacility(s, targetRivalId, facilityId, mode, 'player')
                      );
                    }
              }
              onDemandCapitulation={
                mpRoom
                  ? undefined
                  : (targetRivalId: string) => {
                      SFX.cash();
                      applyLocalWithBankruptcy((s) =>
                        demandSyndicateCapitulation(s, targetRivalId, 'player')
                      );
                    }
              }
              onStrongholdEliminate={
                mpRoom
                  ? undefined
                  : (targetRivalId: string) => {
                      SFX.danger();
                      applyLocalWithBankruptcy((s) =>
                        executeStrongholdElimination(s, targetRivalId, 'player')
                      );
                    }
              }
              onNegotiateTruce={
                mpRoom
                  ? undefined
                  : (rivalId: string) => {
                      SFX.cash();
                      applyLocalWithBankruptcy((s) => negotiateWarTruce(s, rivalId, 'player'));
                    }
              }
              onRespondUltimatum={
                mpRoom
                  ? undefined
                  : (choice: 'pay' | 'defy') => {
                      SFX.pager();
                      applyLocalWithBankruptcy((s) => respondToUltimatum(s, choice, 'player'));
                    }
              }
            />
          )}

          {tab === 'law' && (
            <LawEnforcementTab
              state={state}
              lang={lang}
              myActorId={myActorId}
              onOpenHeat={() => setHeatModalOpen(true)}
              onBuyLawPerk={(perkId) => {
                SFX.cash();
                if (mpRoom) emitMp('law_buy_perk', { perkId });
                else applyLocalWithBankruptcy((s) => buyLawPerk(s, perkId));
              }}
              onGatherIntel={(agency) => {
                SFX.pager();
                if (mpRoom) emitMp('law_gather_intel', { agency });
                else applyLocalWithBankruptcy((s) => gatherAgencyIntel(s, agency));
              }}
              onBlackmail={(fileId, mode) => {
                SFX.pager();
                if (mpRoom) emitMp('law_blackmail', { fileId, mode });
                else applyLocalWithBankruptcy((s) => executeBlackmailOfficial(s, fileId, mode, 'player'));
              }}
              onDirectThreat={(agency) => {
                SFX.danger();
                if (mpRoom) emitMp('law_threat', { agency });
                else applyLocalWithBankruptcy((s) => executeDirectThreat(s, agency, 'player'));
              }}
            />
          )}
          </Suspense>
        </section>

        {/* Desktop Sidebar PagerPanel (direct grid child so lg:sticky tracks scroll cleanly) */}
        <PagerPanel
          mode="sidebar"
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
          mp={pagerMpProps}
        />
      </main>

      {/* ================= DESKTOP FLOATING SMART DOCK (>= 1024px, Scroll-Triggered) ================= */}
      <div
        aria-hidden={!showFloatingDock}
        className={`hidden lg:flex fixed bottom-5 left-1/2 -translate-x-1/2 z-30 items-center gap-1 bg-zinc-950/92 backdrop-blur-xl border border-zinc-700/80 rounded-2xl p-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.75)] transition-all duration-200 ${
          showFloatingDock && !isTurnBlocked
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
      >
        {NAV_TABS.map((t, idx) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              tabIndex={showFloatingDock && !isTurnBlocked ? 0 : -1}
              onClick={() => handleSelectTab(t.id, true)}
              title={`${isAr ? t.ar : t.en} [${idx + 1}]`}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                active
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-zinc-300 hover:bg-zinc-800/90 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="whitespace-nowrap">{isAr ? t.shortAr : t.shortEn}</span>
              <kbd
                className={`text-[9px] font-mono px-1 py-0.5 rounded leading-none ${
                  active
                    ? 'bg-black/25 text-emerald-100'
                    : 'bg-zinc-900 text-zinc-500 border border-zinc-800'
                }`}
              >
                {idx + 1}
              </kbd>
            </button>
          );
        })}

        <span className="h-5 w-px bg-zinc-800 mx-0.5" />

        <button
          type="button"
          tabIndex={showFloatingDock && !isTurnBlocked ? 0 : -1}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          title={isAr ? 'العودة لأعلى الصفحة' : 'Back to Top'}
          aria-label={isAr ? 'العودة لأعلى الصفحة' : 'Back to Top'}
          className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-emerald-400 border border-zinc-800 cursor-pointer transition"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* ================= PHONE FIXED BOTTOM DOCK (< 1024px) ================= */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#0a0a0e]/95 backdrop-blur-xl border-t border-amber-500/15 pb-safe shadow-[0_-8px_32px_rgba(0,0,0,0.75)]">
        {/* Thumb Quick Action Strip: (Lab Console) + Pager/Chat + Turn Controls */}
        <div className="px-2.5 pt-2 pb-1.5 flex items-center gap-1.5 border-b border-zinc-900">
          {sandboxEnabled && (
            <button
              type="button"
              onClick={() => setSandboxPanelOpen(true)}
              aria-label={isAr ? 'فتح لوحة المختبر' : 'Open Lab Console'}
              className="min-h-[40px] px-2.5 rounded-xl bg-fuchsia-600 active:bg-fuchsia-500 border border-fuchsia-400/70 text-white text-xs font-black flex items-center justify-center gap-1 shrink-0 cursor-pointer shadow-sm"
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              <span>{isAr ? 'المختبر' : 'Lab'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={openMobilePager}
            className="relative flex-1 min-w-0 min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 rounded-xl bg-zinc-900 active:bg-zinc-800 border border-zinc-700/80 text-zinc-200 text-xs font-bold cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">
              {mpRoom
                ? isAr
                  ? `البيجر • ${readyCount}/${activeCount}`
                  : `Comms • ${readyCount}/${activeCount}`
                : autoEndDay
                ? isAr
                  ? `تلقائي ${autoDaysRemaining !== null ? `(${autoDaysRemaining})` : '∞'}`
                  : `Auto ${autoDaysRemaining !== null ? `(${autoDaysRemaining})` : '∞'}`
                : isAr
                ? 'البيجر'
                : 'Pager'}
            </span>
            {unreadPagerDot && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-zinc-950 shrink-0" />
            )}
          </button>

          {!mpRoom && (
            <button
              type="button"
              disabled={isTurnBlocked}
              onClick={() => {
                SFX.pager();
                setLocalState((s) => advanceDays(s, 7));
              }}
              className="min-h-[40px] px-3 rounded-xl bg-zinc-900 active:bg-zinc-800 disabled:opacity-35 border border-zinc-700/80 text-zinc-200 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5 rtl:scale-x-[-1]" />
              <span>+7</span>
            </button>
          )}

          {mpRoom ? (
            <button
              type="button"
              disabled={isTurnBlocked || mpRoom.myInTransitOrCustody}
              onClick={() => {
                SFX.pager();
                emitMp('toggle_ready');
              }}
              className={`flex-[1.35] min-h-[40px] px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed ${
                mpRoom.myReady
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                  : 'bg-emerald-500 active:bg-emerald-400 text-zinc-950 shadow'
              }`}
            >
              {mpRoom.myPendingCity ? (
                <Plane className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <SkipForward className="w-3.5 h-3.5 shrink-0 rtl:scale-x-[-1]" />
              )}
              <span className="truncate">
                {mpRoom.myInTransitOrCustody
                  ? isAr
                    ? 'في الطريق / الحجز...'
                    : 'In Transit / Custody'
                  : mpRoom.myReady
                  ? isAr
                    ? 'جاهز ✓ (إلغاء)'
                    : 'Ready ✓ (Undo)'
                  : isAr
                  ? 'إنهاء اليوم'
                  : 'End Day'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              data-tour="pager-advance-day"
              disabled={isTurnBlocked}
              onClick={() => {
                SFX.pager();
                setLocalState((s) => advanceDays(s, 1));
              }}
              className="flex-[1.3] min-h-[44px] px-3 rounded-xl bg-emerald-500 active:bg-emerald-400 active:scale-[0.98] disabled:opacity-35 text-zinc-950 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow transition"
            >
              <SkipForward className="w-4 h-4 shrink-0 rtl:scale-x-[-1]" />
              <span>{isAr ? 'اليوم التالي' : '+1 Day'}</span>
            </button>
          )}
        </div>

        {/* 7-Tab Fixed Bottom Navigation */}
        <nav className="grid grid-cols-7">
          {NAV_TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-tour={`nav-${t.id}`}
                onClick={() => {
                  setTab(t.id);
                  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                }}
                className={`relative min-h-[52px] py-1.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition ${
                  active
                    ? 'text-amber-300'
                    : 'text-zinc-400 active:text-zinc-100'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-2.5 h-0.5 rounded-full bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.7)]" />
                )}
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-bold leading-none truncate max-w-full px-0.5">
                  {isAr ? t.shortAr : t.shortEn}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* ================= PHONE PAGER & COMMS BOTTOM SHEET ================= */}
      {mobilePagerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeMobilePager();
          }}
        >
          <div className="bg-zinc-950 border-t border-zinc-800 rounded-t-2xl w-full max-h-[86vh] flex flex-col shadow-2xl pb-safe">
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 shrink-0">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-emerald-400" />
                <h2 className="font-black text-sm text-zinc-100">
                  {mpRoom
                    ? isAr
                      ? 'البيجر، الشات واللاعبون'
                      : 'Pager, Chat & Players'
                    : isAr
                    ? 'البيجر والتحكم بالوقت'
                    : 'Pager & Time Controls'}
                </h2>
              </div>
              <button
                type="button"
                aria-label={isAr ? 'إغلاق' : 'Close'}
                onClick={closeMobilePager}
                className="w-9 h-9 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain p-3">
              <PagerPanel
                mode="sheet"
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
                mp={pagerMpProps}
              />
            </div>
          </div>
        </div>
      )}

      <Suspense
        fallback={
          sandboxPanelOpen ? (
            <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center text-xs font-mono text-fuchsia-300">
              {isAr ? 'جاري تحميل المختبر...' : 'Loading Sandbox Lab...'}
            </div>
          ) : null
        }
      >
        {sandboxEnabled && (
          <SandboxPanel
            state={state}
            lang={lang}
            enabled={sandboxEnabled}
            canControl={canControlSandbox}
            isOnline={Boolean(mpRoom)}
            isHost={isRoomManager}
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

      {Boolean(state.activeRaid) && (
        <Suspense fallback={null}>
          <RaidModal state={state} lang={lang} myActorId={myActorId} onChoice={handleRaidChoice} />
        </Suspense>
      )}
      {Boolean(state.activeTrial) && (
        <Suspense fallback={null}>
          <TrialModal state={state} lang={lang} onChoice={handleTrialChoice} />
        </Suspense>
      )}
      {Boolean(state.council?.electionPending) && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      <Suspense
        fallback={
          codexOpen ? (
            <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center text-xs font-mono text-emerald-300">
              {isAr ? 'جاري تحميل الموسوعة...' : 'Loading Codex...'}
            </div>
          ) : null
        }
      >
        {codexOpen && (
          <CodexModal open={codexOpen} lang={lang} onClose={closeCodexModal} />
        )}
      </Suspense>

      {showRepModal && (
        <Suspense fallback={null}>
          <ReputationModal
            open={showRepModal}
            state={state}
            lang={lang}
            myActorId={myActorId}
            onClose={closeRepModal}
          />
        </Suspense>
      )}

      {showSavesModal && (
        <Suspense fallback={null}>
          <SaveLoadModal
            open={showSavesModal}
            state={state}
            lang={lang}
            isOnline={Boolean(mpRoom)}
            sandboxUsed={sandboxEverUsed}
            onClose={closeSavesModal}
            onLoadSave={handleLoadSave}
          />
        </Suspense>
      )}

      {showCargoModal && (
        <Suspense fallback={null}>
          <CargoModal
            open={showCargoModal}
            state={state}
            lang={lang}
            onClose={closeCargoModal}
            onSell={(id, qty) => {
              SFX.cash();
              if (mpRoom) emitMp('sell', { id, qty });
              else setLocalState((s) => sellCommodity(s, id, qty));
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
            onDumpCargo={(id, qty) => {
              SFX.danger();
              if (mpRoom) emitMp('dump_cargo', { id, qty });
              else setLocalState((s) => dumpCargo(s, id, qty, 'player'));
            }}
          />
        </Suspense>
      )}

      {ledgerModalOpen && (
        <Suspense fallback={null}>
          <LedgerModal
            open={ledgerModalOpen}
            state={state}
            lang={lang}
            myActorId={myActorId}
            onClose={closeLedgerModal}
          />
        </Suspense>
      )}

      {victoryModalOpen && !mpRoom && (
        <Suspense fallback={null}>
          <VictoryGoalModal
            open={victoryModalOpen}
            state={state}
            lang={lang}
            myActorId={myActorId}
            onClose={() => setVictoryModalOpen(false)}
            onApply={handleApplyVictoryGoal}
          />
        </Suspense>
      )}

      {showHeatModal && (
        <Suspense fallback={null}>
          <HeatModal
            open={showHeatModal}
            state={state}
            lang={lang}
            myActorId={myActorId}
            onClose={closeHeatModal}
            onGoDark={() => {
              SFX.pager();
              if (mpRoom) emitMp('heat_go_dark');
              else setLocalState((s) => activateGoDark(s, 'player'));
            }}
            onBreakCover={() => {
              SFX.pager();
              if (mpRoom) emitMp('heat_break_cover');
              else setLocalState((s) => breakCoverEarly(s));
            }}
            onBurnDossier={() => {
              SFX.cash();
              if (mpRoom) emitMp('heat_burn_dossier');
              else applyLocalWithBankruptcy((s) => burnFederalDossier(s, 'player'));
            }}
            onScapegoat={() => {
              SFX.danger();
              if (mpRoom) emitMp('heat_scapegoat');
              else applyLocalWithBankruptcy((s) => executePreemptiveScapegoat(s, 'player'));
            }}
            onOpenLawSection={() => handleSelectTab('law', true)}
          />
        </Suspense>
      )}

      {pendingNewGame && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingNewGame(null);
          }}
        >
          <div className="bg-zinc-950 border-t sm:border border-amber-500/50 rounded-t-2xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 pb-safe-modal space-y-4 text-xs shadow-2xl">
            <h2 className="font-black text-sm text-amber-300">
              {isAr ? 'بدء جولة جديدة — تنبيه حفظ!' : 'Start New Run — Save Warning'}
            </h2>
            <p className="text-zinc-300 leading-relaxed">
              {isAr
                ? `جولتك الحالية وصلت إلى اليوم ${localState.day} بصافي ثروة ${formatMoney(getNetWorth(localState, 'player'))}. بدء جولة جديدة سيستبدل الحفظ التلقائي الحالي.`
                : `Your current run is on Day ${localState.day} with ${formatMoney(getNetWorth(localState, 'player'))} Net Worth. Starting a new run will overwrite your current Auto-Save.`}
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingNewGame(null);
                  setSavesModalOpen(true);
                }}
                className="w-full min-h-[42px] bg-sky-600/25 hover:bg-sky-600/35 text-sky-200 border border-sky-500/45 rounded-xl font-bold cursor-pointer"
              >
                {isAr ? 'فتح نافذة الحفظ أولاً' : 'Open Save Manager First'}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPendingNewGame(null)}
                  className="min-h-[42px] bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl font-bold cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => startFreshRun(pendingNewGame.mode, pendingNewGame.diff, pendingNewGame.gameMode, pendingNewGame.victoryGoal)}
                  className="min-h-[42px] bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-black cursor-pointer"
                >
                  {isAr ? 'تجاهل والبدء' : 'Discard & Start'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {tutorialHubOpen && (
        <Suspense fallback={null}>
          <TutorialHubModal
            open={tutorialHubOpen}
            lang={lang}
            isOnline={Boolean(mpRoom)}
            activeChapterId={tutorialChapterId}
            progress={tutorialProgress}
            onClose={closeTutorialHub}
            onStartChapter={startTutorialChapter}
            onExitTutorial={exitTutorialMode}
            onResetProgress={() => setTutorialProgress(resetTutorialProgress())}
          />
        </Suspense>
      )}

      {activeTutorialChapter && !mpRoom && (
        <Suspense fallback={null}>
          <TutorialOverlay
            chapter={activeTutorialChapter}
            stepIndex={tutorialStepIdx}
            phase={tutorialPhase}
            lang={lang}
            ui={tutorialUiSnapshot}
            nextChapterId={nextTutorialChapterId}
            onStartSteps={() => setTutorialPhase('active')}
            onNextStep={handleTutorialNextStep}
            onPrevStep={handleTutorialPrevStep}
            onSkipStep={handleTutorialSkipStep}
            onResetChapter={() => startTutorialChapter(activeTutorialChapter.id)}
            onStartNextChapter={startTutorialChapter}
            onOpenHub={() => setTutorialHubOpen(true)}
            onExitTutorial={exitTutorialMode}
          />
        </Suspense>
      )}

      {mpModalOpen && (
        <Suspense fallback={null}>
          <MultiplayerModal
            open={mpModalOpen}
            lang={lang}
            error={mpError}
            onClose={closeMpModal}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
          />
        </Suspense>
      )}

      {!state.gameOver && (
        <AlertToastStack
          toasts={alertToasts}
          lang={lang}
          offsetForMilestone={Boolean(tacticalToast)}
          onNavigate={handleNavigateAlert}
          onDismiss={dismissAlertToast}
          onMuteAll={toggleAlertsMuted}
        />
      )}

      {tacticalToast && !state.gameOver && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[126px] lg:top-24 inset-x-3 lg:inset-x-auto lg:end-5 z-[75] flex justify-center lg:justify-end pointer-events-none"
        >
          <div
            className={`bl-slide-up pointer-events-auto max-w-sm w-full lg:w-auto rounded-2xl border backdrop-blur-xl px-3.5 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.7)] flex items-center gap-3 ${
              tacticalToast.tone === 'rose'
                ? 'bg-rose-950/90 border-rose-500/50 text-rose-100'
                : tacticalToast.tone === 'emerald'
                ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-100'
                : tacticalToast.tone === 'fuchsia'
                ? 'bg-fuchsia-950/90 border-fuchsia-500/50 text-fuchsia-100'
                : 'bg-amber-950/90 border-amber-500/50 text-amber-100'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (tacticalToast.targetTab) {
                  handleSelectTab(tacticalToast.targetTab, true);
                }
                setTacticalToast(null);
              }}
              className="flex items-center gap-2.5 text-start min-w-0 flex-1 cursor-pointer"
            >
              <div className="w-8 h-8 rounded-xl bg-black/35 border border-white/15 flex items-center justify-center shrink-0">
                {tacticalToast.icon === 'star' ? (
                  <Star className="w-4 h-4 fill-current" />
                ) : tacticalToast.icon === 'skull' ? (
                  <Skull className="w-4 h-4" />
                ) : tacticalToast.icon === 'shield' ? (
                  <ShieldCheck className="w-4 h-4" />
                ) : tacticalToast.icon === 'zap' ? (
                  <Zap className="w-4 h-4" />
                ) : (
                  <Crown className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="font-black text-xs leading-snug truncate">
                  {isAr ? tacticalToast.titleAr : tacticalToast.titleEn}
                </div>
                <div className="text-[10px] opacity-80 truncate">
                  {isAr ? tacticalToast.subAr : tacticalToast.subEn}
                </div>
              </div>
            </button>
            <button
              type="button"
              aria-label={isAr ? 'إغلاق الإشعار' : 'Dismiss notification'}
              onClick={() => setTacticalToast(null)}
              className="w-6 h-6 rounded-lg bg-black/25 hover:bg-black/45 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {exitPromptVisible && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-28 lg:bottom-8 inset-x-0 z-[80] flex justify-center px-4 pointer-events-none"
        >
          <div className="bg-zinc-900/95 border border-zinc-700 text-zinc-100 text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl backdrop-blur-md">
            {isAr
              ? 'اضغط رجوع مرة أخرى للخروج من التطبيق'
              : 'Press Back again to exit Black Ledger'}
          </div>
        </div>
      )}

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
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-1">
              <div className="font-mono text-lg text-sky-300 font-bold">
                {isAr ? 'صافي الثروة النهائي:' : 'Final Net Worth:'}{' '}
                {formatMoney(getNetWorth(state, myActorId))}
              </div>
              <div className="text-xs font-mono text-amber-300 flex items-center justify-center gap-1.5">
                {(() => {
                  const rfx = getReputationEffects(state, myActorId);
                  return (
                    <>
                      <RankEmblem rank={rfx.rank} isSnitch={rfx.isSnitch} size={16} />
                      <span>
                        {isAr
                          ? `الرتبة النهائية: R${rfx.rank} ${rfx.rankConfig.nameAr} (${rfx.rp.toLocaleString()} RP)`
                          : `Final Rank: R${rfx.rank} ${rfx.rankConfig.nameEn} (${rfx.rp.toLocaleString()} RP)`}
                      </span>
                    </>
                  );
                })()}
              </div>
            </div>
            {!mpRoom && state.victory && (
              <button
                type="button"
                onClick={() => {
                  SFX.pager();
                  setLocalState((s) => continueAfterVictory(s));
                }}
                className="w-full min-h-[44px] bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/50 py-2 rounded-xl font-bold cursor-pointer"
              >
                {isAr
                  ? 'مواصلة اللعب الحر (Continue Endless)'
                  : 'Continue Playing (Free Endless)'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (mpRoom) {
                  handleLeaveRoom();
                } else {
                  handleNewGame(state.durationMode);
                }
              }}
              className="w-full min-h-[46px] bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 rounded-xl font-bold cursor-pointer"
            >
              {mpRoom
                ? isAr
                  ? 'مغادرة الغرفة والعودة للعب الفردي'
                  : 'Leave Room & Return to Solo'
                : isAr
                ? 'ابدأ جولة جديدة'
                : 'Start New Run'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
