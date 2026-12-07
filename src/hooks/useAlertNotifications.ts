import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActiveAlertToast } from '../components/AlertToastStack';
import { TabId } from '../components/navTabs';
import {
  ALERT_PRIORITY_RANK,
  computeOperationalAlerts,
  diffNewToastAlerts,
  getAlertToastDurationMs,
} from '../engine/alerts';
import { getReputationEffects } from '../engine/reputation';
import { GameState } from '../engine/types';
import { getPlayerUnderworldAlignment } from '../engine/underworld';
import { getPlayerWantedStars } from '../engine/wanted';
import { SFX } from '../utils/sound';

const ALERTS_MUTED_KEY = 'black_ledger_alerts_muted_v1';
const MILESTONE_TOAST_MS = 3800;

export interface TacticalMilestoneToast {
  id: number;
  tone: 'rose' | 'emerald' | 'amber' | 'fuchsia';
  icon: 'star' | 'skull' | 'shield' | 'crown' | 'zap';
  titleAr: string;
  titleEn: string;
  subAr: string;
  subEn: string;
  targetTab?: TabId;
}

export function useAlertNotifications(state: GameState, myActorId: string) {
  const [alertsMuted, setAlertsMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ALERTS_MUTED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);
  const [alertToasts, setAlertToasts] = useState<ActiveAlertToast[]>([]);
  const prevAlertBaselineRef = useRef<{ seed: number; ids: Set<string> } | null>(null);
  const lastAlertPopupDayRef = useRef<Record<string, number>>({});
  const alertToastTimersRef = useRef<Map<string, number>>(new Map());

  const [tacticalToast, setTacticalToast] = useState<TacticalMilestoneToast | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const prevMilestoneRef = useRef<{
    seed: number;
    stars: number;
    uwTier: string;
    rank: number;
    bulkDone: number;
  } | null>(null);

  const liveOperationalAlerts = useMemo(
    () => computeOperationalAlerts(state, myActorId),
    [state, myActorId]
  );

  const activeDismissedAlertIds = useMemo(() => {
    if (dismissedAlertIds.length === 0) return dismissedAlertIds;
    const curIds = new Set(liveOperationalAlerts.map((a) => a.id));
    return dismissedAlertIds.filter((id) => curIds.has(id));
  }, [dismissedAlertIds, liveOperationalAlerts]);

  const dismissAlert = useCallback((id: string) => {
    setDismissedAlertIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const restoreDismissedAlerts = useCallback(() => {
    setDismissedAlertIds([]);
  }, []);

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
        localStorage.setItem(ALERTS_MUTED_KEY, next ? '1' : '0');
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
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  // Operational alerts popup channel (anti-spam 2d cooldown, max 2 per tick)
  useEffect(() => {
    const curIds = new Set(liveOperationalAlerts.map((a) => a.id));
    const base = prevAlertBaselineRef.current;
    if (!base || base.seed !== state.seed) {
      prevAlertBaselineRef.current = { seed: state.seed, ids: curIds };
      lastAlertPopupDayRef.current = {};
      return;
    }

    const newlyTriggered = diffNewToastAlerts(base.ids, liveOperationalAlerts, {
      currentDay: state.day,
      lastShownDayById: lastAlertPopupDayRef.current,
      cooldownDays: 2,
    });
    prevAlertBaselineRef.current = { seed: state.seed, ids: curIds };

    if (alertsMuted || state.gameOver || newlyTriggered.length === 0) return;

    const batch = newlyTriggered.slice(0, 2);
    for (const al of batch) {
      lastAlertPopupDayRef.current[al.id] = state.day;
    }
    if (
      batch.some(
        (a) => a.priority === 'critical' || a.priority === 'high' || a.severity === 'danger'
      )
    ) {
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

  const pushTacticalToast = useCallback((payload: Omit<TacticalMilestoneToast, 'id'>) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const showId = window.setTimeout(() => {
      setTacticalToast({ id: Date.now(), ...payload });
      toastTimerRef.current = window.setTimeout(() => {
        setTacticalToast(null);
        toastTimerRef.current = null;
      }, MILESTONE_TOAST_MS);
    }, 0);
    toastTimerRef.current = showId;
  }, []);

  const dismissTacticalToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setTacticalToast(null);
  }, []);

  const liveWantedStars = getPlayerWantedStars(state);
  const liveUwAlign = getPlayerUnderworldAlignment(state);
  const liveRepRank = state.reputation?.rank ?? 1;
  const liveBulkDone = state.bulkMarket?.completedCount ?? 0;

  useEffect(() => {
    const prev = prevMilestoneRef.current;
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
        subAr: up ? 'اضغط لمراجعة قسم الجهات القانونية' : 'اضغط لمتابعة ملفك القانوني',
        subEn: up ? 'Tap to open Law Enforcement Dossier' : 'Tap to view Law Enforcement Dossier',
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
    state,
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
  ]);

  return {
    liveOperationalAlerts,
    alertsMuted,
    toggleAlertsMuted,
    activeDismissedAlertIds,
    dismissAlert,
    restoreDismissedAlerts,
    alertToasts,
    dismissAlertToast,
    tacticalToast,
    dismissTacticalToast,
  };
}
