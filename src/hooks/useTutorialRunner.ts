import { Dispatch, SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TabId } from '../components/navTabs';
import { GameState } from '../engine/types';
import { TUTORIAL_CHAPTERS, TUTORIAL_CHAPTER_MAP } from '../tutorial/curriculum';
import {
  markTutorialChapterDone,
  markTutorialStepDone,
  readTutorialProgress,
  resetTutorialProgress,
} from '../tutorial/storage';
import {
  TutorialChapterId,
  TutorialModalId,
  TutorialProgress,
  TutorialUiSnapshot,
} from '../tutorial/types';
import { SFX } from '../utils/sound';

interface UseTutorialRunnerOptions {
  localState: GameState;
  setLocalState: Dispatch<SetStateAction<GameState>>;
  isOnline: boolean;
  tab: TabId;
  setTab: Dispatch<SetStateAction<TabId>>;
  activeOpenModal: TutorialModalId;
  sandboxEverUsed: boolean;
  setSandboxEverUsed: Dispatch<SetStateAction<boolean>>;
  localSandbox: boolean;
  setLocalSandbox: Dispatch<SetStateAction<boolean>>;
  stopAutoEndDay: () => void;
  closeAllModalsForTutorial: () => void;
  closeHeatModal: () => void;
}

export function useTutorialRunner({
  localState,
  setLocalState,
  isOnline,
  tab,
  setTab,
  activeOpenModal,
  sandboxEverUsed,
  setSandboxEverUsed,
  localSandbox,
  setLocalSandbox,
  stopAutoEndDay,
  closeAllModalsForTutorial,
  closeHeatModal,
}: UseTutorialRunnerOptions) {
  const [tutorialHubOpen, setTutorialHubOpen] = useState(false);
  const [tutorialChapterId, setTutorialChapterId] = useState<TutorialChapterId | null>(null);
  const [tutorialStepIdx, setTutorialStepIdx] = useState<number>(0);
  const [tutorialPhase, setTutorialPhase] = useState<'briefing' | 'active' | 'summary'>('briefing');
  const [tutorialProgress, setTutorialProgress] = useState<TutorialProgress>(() =>
    readTutorialProgress()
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

  // Ref-backed snapshot so startTutorialChapter stays stable across everyday state ticks
  const latestRunSnapRef = useRef({
    localState,
    sandboxEverUsed,
    localSandbox,
    tab,
  });
  useEffect(() => {
    latestRunSnapRef.current = { localState, sandboxEverUsed, localSandbox, tab };
  }, [localState, sandboxEverUsed, localSandbox, tab]);

  const activeTutorialChapter = tutorialChapterId ? TUTORIAL_CHAPTER_MAP[tutorialChapterId] : null;
  const activeTutorialStep =
    activeTutorialChapter && tutorialPhase === 'active'
      ? activeTutorialChapter.steps[tutorialStepIdx] ?? null
      : null;

  const tutorialUiSnapshot: TutorialUiSnapshot = useMemo(
    () => ({
      activeTab: tab,
      openModal: activeOpenModal,
    }),
    [tab, activeOpenModal]
  );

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
    closeAllModalsForTutorial();
  }, [closeAllModalsForTutorial, setLocalSandbox, setLocalState, setSandboxEverUsed, setTab]);

  const startTutorialChapter = useCallback(
    (chapterId: TutorialChapterId) => {
      if (isOnline) return;
      const chapter = TUTORIAL_CHAPTER_MAP[chapterId];
      if (!chapter) return;
      stopAutoEndDay();
      if (!savedRealRunRef.current) {
        const snap = latestRunSnapRef.current;
        savedRealRunRef.current = {
          state: snap.localState,
          sandboxEverUsed: snap.sandboxEverUsed,
          localSandbox: snap.localSandbox,
          tab: snap.tab,
        };
      }
      const preset = chapter.createPreset();
      tutorialRunNonceRef.current += 1;
      tutorialEnteredStepKeyRef.current = '';
      tutorialBaselineRef.current = preset;
      setLocalSandbox(false);
      closeAllModalsForTutorial();
      setLocalState(preset);
      setTab('market');
      setTutorialChapterId(chapterId);
      setTutorialStepIdx(0);
      setTutorialPhase('briefing');
    },
    [closeAllModalsForTutorial, isOnline, setLocalSandbox, setLocalState, setTab, stopAutoEndDay]
  );

  // Auto-exit tutorial safely if player joins an online room
  useEffect(() => {
    if (isOnline && tutorialChapterId !== null) {
      const timer = window.setTimeout(exitTutorialMode, 0);
      return () => window.clearTimeout(timer);
    }
  }, [isOnline, tutorialChapterId, exitTutorialMode]);

  // Run one-time step setup (onEnterState + baseline capture) whenever active tutorial step changes
  useEffect(() => {
    if (
      !activeTutorialChapter ||
      tutorialPhase !== 'active' ||
      !activeTutorialStep ||
      isOnline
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
  }, [activeTutorialChapter, tutorialPhase, activeTutorialStep, isOnline, localState, setLocalState]);

  // Live action completion observer (auto-advances when player completes mission)
  useEffect(() => {
    if (
      !activeTutorialChapter ||
      tutorialPhase !== 'active' ||
      !activeTutorialStep ||
      activeTutorialStep.mode !== 'action' ||
      !activeTutorialStep.isCompleted ||
      isOnline
    ) {
      return;
    }
    const stepKey = `${tutorialRunNonceRef.current}:${activeTutorialChapter.id}:${activeTutorialStep.id}`;
    if (tutorialEnteredStepKeyRef.current !== stepKey) return;
    const baseline = tutorialBaselineRef.current ?? localState;

    if (
      activeTutorialStep.isCompleted(localState, baseline, {
        activeTab: tab,
        openModal: activeOpenModal,
      })
    ) {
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
          if (nextStep?.onEnterState) closeHeatModal();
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
    isOnline,
    closeHeatModal,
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
      if (nextStep?.onEnterState) closeHeatModal();
      setTutorialStepIdx((idx) => idx + 1);
    }
  }, [activeTutorialChapter, activeTutorialStep, tutorialStepIdx, closeHeatModal]);

  const handleTutorialPrevStep = useCallback(() => {
    setTutorialStepIdx((idx) => Math.max(0, idx - 1));
  }, []);

  const handleTutorialSkipStep = useCallback(() => {
    if (!activeTutorialChapter) return;
    if (tutorialStepIdx >= activeTutorialChapter.steps.length - 1) {
      setTutorialPhase('summary');
    } else {
      const nextStep = activeTutorialChapter.steps[tutorialStepIdx + 1];
      if (nextStep?.onEnterState) closeHeatModal();
      setTutorialStepIdx((idx) => idx + 1);
    }
  }, [activeTutorialChapter, tutorialStepIdx, closeHeatModal]);

  const handleResetTutorialProgress = useCallback(() => {
    setTutorialProgress(resetTutorialProgress());
  }, []);

  const nextTutorialChapterId: TutorialChapterId | null = useMemo(() => {
    if (!activeTutorialChapter) return null;
    const idx = TUTORIAL_CHAPTERS.findIndex((c) => c.id === activeTutorialChapter.id);
    return idx >= 0 && idx + 1 < TUTORIAL_CHAPTERS.length
      ? TUTORIAL_CHAPTERS[idx + 1].id
      : null;
  }, [activeTutorialChapter]);

  return {
    tutorialHubOpen,
    setTutorialHubOpen,
    tutorialChapterId,
    tutorialStepIdx,
    tutorialPhase,
    setTutorialPhase,
    tutorialProgress,
    activeTutorialChapter,
    tutorialUiSnapshot,
    nextTutorialChapterId,
    startTutorialChapter,
    exitTutorialMode,
    handleTutorialNextStep,
    handleTutorialPrevStep,
    handleTutorialSkipStep,
    handleResetTutorialProgress,
  };
}
