import { TutorialChapterId, TutorialProgress } from './types';

export const TUTORIAL_STORAGE_KEY = 'black_ledger_tutorial_v1';

const VALID_CHAPTERS = new Set<TutorialChapterId>([
  'beginner',
  'operator',
  'syndicate',
  'master',
  'sovereign',
]);

export function createDefaultTutorialProgress(): TutorialProgress {
  return {
    completedStepIds: [],
    completedChapterIds: [],
    dismissedIntroBadge: false,
  };
}

export function readTutorialProgress(): TutorialProgress {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultTutorialProgress();
  }
  try {
    const raw = window.localStorage.getItem(TUTORIAL_STORAGE_KEY);
    if (!raw) return createDefaultTutorialProgress();
    const parsed = JSON.parse(raw) as Partial<TutorialProgress>;
    const completedStepIds = Array.isArray(parsed.completedStepIds)
      ? Array.from(
          new Set(
            parsed.completedStepIds.filter(
              (s): s is string => typeof s === 'string' && s.length > 0
            )
          )
        )
      : [];
    const completedChapterIds = Array.isArray(parsed.completedChapterIds)
      ? Array.from(
          new Set(
            parsed.completedChapterIds.filter((c): c is TutorialChapterId =>
              VALID_CHAPTERS.has(c as TutorialChapterId)
            )
          )
        )
      : [];
    const lastChapterId =
      parsed.lastChapterId && VALID_CHAPTERS.has(parsed.lastChapterId)
        ? parsed.lastChapterId
        : undefined;
    return {
      completedStepIds,
      completedChapterIds,
      ...(lastChapterId ? { lastChapterId } : {}),
      dismissedIntroBadge: Boolean(parsed.dismissedIntroBadge),
    };
  } catch {
    return createDefaultTutorialProgress();
  }
}

export function writeTutorialProgress(progress: TutorialProgress): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota / privacy mode errors gracefully
  }
}

export function markTutorialStepDone(
  progress: TutorialProgress,
  stepId: string
): TutorialProgress {
  if (progress.completedStepIds.includes(stepId)) return progress;
  const next: TutorialProgress = {
    ...progress,
    completedStepIds: [...progress.completedStepIds, stepId],
  };
  writeTutorialProgress(next);
  return next;
}

export function markTutorialChapterDone(
  progress: TutorialProgress,
  chapterId: TutorialChapterId,
  allChapterStepIds: string[]
): TutorialProgress {
  const stepSet = new Set([...progress.completedStepIds, ...allChapterStepIds]);
  const chapSet = new Set([...progress.completedChapterIds, chapterId]);
  const next: TutorialProgress = {
    ...progress,
    completedStepIds: Array.from(stepSet),
    completedChapterIds: Array.from(chapSet),
    lastChapterId: chapterId,
  };
  writeTutorialProgress(next);
  return next;
}

export function resetTutorialProgress(): TutorialProgress {
  const fresh = createDefaultTutorialProgress();
  writeTutorialProgress(fresh);
  return fresh;
}
