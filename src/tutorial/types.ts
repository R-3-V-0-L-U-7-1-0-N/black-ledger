import { GameState } from '../engine/types';

export type TutorialChapterId = 'beginner' | 'operator' | 'syndicate' | 'master' | 'sovereign';

export type TutorialTabId =
  | 'market'
  | 'travel'
  | 'assets'
  | 'bank'
  | 'gang'
  | 'council'
  | 'law';

export type TutorialModalId =
  | 'ledger'
  | 'heat'
  | 'cargo'
  | 'raid'
  | 'trial'
  | 'election'
  | null;

export interface TutorialUiSnapshot {
  activeTab: TutorialTabId;
  openModal: TutorialModalId;
}

export interface TutorialStep {
  id: string;
  chapterId: TutorialChapterId;
  /** 'info' steps advance via Next button; 'action' steps auto-advance when isCompleted returns true (and always allow Skip). */
  mode: 'info' | 'action';
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  proTipAr?: string;
  proTipEn?: string;
  actionPromptAr?: string;
  actionPromptEn?: string;
  /** Matches [data-tour="<target>"] in the DOM. */
  target: string;
  /** If user is on a different tab, overlay automatically highlights nav-<requiredTab> first. */
  requiredTab?: TutorialTabId;
  /** If user needs a modal open first, overlay automatically highlights the opener button first. */
  requiredModal?: Exclude<TutorialModalId, null>;
  /** Optional one-time state injector when entering this step (e.g. spawning a safe guided Police Raid). */
  onEnterState?: (state: GameState) => GameState;
  /** Live completion check for 'action' steps. */
  isCompleted?: (
    state: GameState,
    baseline: GameState,
    ui: TutorialUiSnapshot
  ) => boolean;
}

export interface TutorialChapter {
  id: TutorialChapterId;
  level: 1 | 2 | 3 | 4 | 5;
  badgeAr: string;
  badgeEn: string;
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  briefingAr: string;
  briefingEn: string;
  masteryTakeawaysAr: string[];
  masteryTakeawaysEn: string[];
  accentColor: 'emerald' | 'sky' | 'amber' | 'fuchsia' | 'rose';
  createPreset: () => GameState;
  steps: TutorialStep[];
}

export interface TutorialProgress {
  completedStepIds: string[];
  completedChapterIds: TutorialChapterId[];
  lastChapterId?: TutorialChapterId;
  dismissedIntroBadge?: boolean;
}
