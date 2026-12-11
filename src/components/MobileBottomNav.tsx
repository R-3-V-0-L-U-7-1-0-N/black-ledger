import {
  FastForward,
  FlaskConical,
  Plane,
  Radio,
  SkipForward,
  X,
} from 'lucide-react';
import { GameState, Lang } from '../engine/types';
import { MpRoomState } from '../hooks/useMultiplayer';
import { ChatMessage, LeaderboardEntry, PagerPanel } from './PagerPanel';
import { NAV_TABS, TabId } from './navTabs';
import { OverlayPortal } from './ui/OverlayPortal';
import { DifficultyLevel } from '../engine/types';

export interface MobilePagerMpProps {
  code: string;
  difficulty: DifficultyLevel;
  mySocketId: string;
  hostPlayerId: string;
  adminPlayerIds: string[];
  isLocked: boolean;
  hasPassword: boolean;
  myReady: boolean;
  myLockedTurn?: boolean;
  myPendingCity: string | null;
  leaderboard: LeaderboardEntry[];
  chatMessages: ChatMessage[];
  onToggleReady: () => void;
  onSendChat: (text: string) => void;
  onLeaveRoom: () => void;
  onToggleRoomLock?: () => void;
  onSetRoomPassword?: (password: string) => void;
  onKickPlayer?: (targetPlayerId: string) => void;
  onPromoteAdmin?: (targetPlayerId: string) => void;
  onDemoteAdmin?: (targetPlayerId: string) => void;
  onTransferHost?: (targetPlayerId: string) => void;
}

interface MobileBottomNavProps {
  state: GameState;
  lang: Lang;
  tab: TabId;
  mpRoom: MpRoomState | null;
  pagerMpProps: MobilePagerMpProps | null;
  sandboxEnabled: boolean;
  isTurnBlocked: boolean;
  autoEndDay: boolean;
  autoEndDaysTarget: number;
  autoDaysRemaining: number | null;
  readyCount: number;
  activeCount: number;
  unreadPagerDot: boolean;
  mobilePagerOpen: boolean;
  onSelectTab: (nextTab: TabId, scrollTop?: boolean) => void;
  onOpenSandbox: () => void;
  onOpenMobilePager: () => void;
  onCloseMobilePager: () => void;
  onAdvanceDay: () => void;
  onAdvanceWeek: () => void;
  onToggleReady: () => void;
  onToggleAutoEndDay: () => void;
  onChangeAutoEndDaysTarget: (next: number) => void;
}

export function MobileBottomNav({
  state,
  lang,
  tab,
  mpRoom,
  pagerMpProps,
  sandboxEnabled,
  isTurnBlocked,
  autoEndDay,
  autoEndDaysTarget,
  autoDaysRemaining,
  readyCount,
  activeCount,
  unreadPagerDot,
  mobilePagerOpen,
  onSelectTab,
  onOpenSandbox,
  onOpenMobilePager,
  onCloseMobilePager,
  onAdvanceDay,
  onAdvanceWeek,
  onToggleReady,
  onToggleAutoEndDay,
  onChangeAutoEndDaysTarget,
}: MobileBottomNavProps) {
  const isAr = lang === 'ar';

  return (
    <>
      {/* ================= PHONE FIXED BOTTOM DOCK (< 1024px) ================= */}
      <div
        data-mobile-dock="true"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#0a0a0e]/95 backdrop-blur-xl border-t border-amber-500/15 pb-safe shadow-[0_-8px_32px_rgba(0,0,0,0.75)]"
      >
        {/* Thumb Quick Action Strip: (Lab Console) + Pager/Chat + Turn Controls */}
        <div className="px-2.5 pt-2 pb-1.5 flex items-center gap-1.5 border-b border-zinc-900">
          {sandboxEnabled && (
            <button
              type="button"
              onClick={onOpenSandbox}
              aria-label={isAr ? 'فتح لوحة المختبر' : 'Open Lab Console'}
              className="min-h-[40px] px-2.5 rounded-xl bg-fuchsia-600 active:bg-fuchsia-500 border border-fuchsia-400/70 text-white text-xs font-black flex items-center justify-center gap-1 shrink-0 cursor-pointer shadow-sm"
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              <span>{isAr ? 'المختبر' : 'Lab'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenMobilePager}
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
              onClick={onAdvanceWeek}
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
              onClick={onToggleReady}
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
              onClick={onAdvanceDay}
              className="flex-[1.3] min-h-[44px] px-3 rounded-xl bg-emerald-500 active:bg-emerald-400 active:scale-[0.98] disabled:opacity-35 text-zinc-950 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow transition"
            >
              <SkipForward className="w-4 h-4 shrink-0 rtl:scale-x-[-1]" />
              <span>{isAr ? 'اليوم التالي' : '+1 Day'}</span>
            </button>
          )}
        </div>

        {/* 7-Tab Fixed Bottom Navigation */}
        <nav aria-label={isAr ? 'التنقل الرئيسي' : 'Primary navigation'} className="grid grid-cols-7">
          {NAV_TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-tour={`nav-${t.id}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(t.id, true)}
                className={`relative min-h-[52px] py-1.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition ${
                  active ? 'text-amber-300' : 'text-zinc-400 active:text-zinc-100'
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
        <OverlayPortal>
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          role="dialog"
          aria-modal="true"
          aria-label={isAr ? 'البيجر والاتصالات' : 'Pager and Comms'}
          className="lg:hidden fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-end bl-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobilePager();
          }}
        >
          <div className="bg-zinc-950 border-t border-zinc-800 rounded-t-3xl w-full max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl pb-safe bl-sheet-in">
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="w-10 h-1 rounded-full bg-white/20" />
            </div>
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
                onClick={onCloseMobilePager}
                className="w-11 h-11 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3">
              <PagerPanel
                mode="sheet"
                state={state}
                lang={lang}
                autoEndDay={autoEndDay}
                autoEndDaysTarget={autoEndDaysTarget}
                autoDaysRemaining={autoDaysRemaining}
                onToggleAutoEndDay={onToggleAutoEndDay}
                onChangeAutoEndDaysTarget={onChangeAutoEndDaysTarget}
                onAdvanceDay={onAdvanceDay}
                onAdvanceWeek={onAdvanceWeek}
                mp={pagerMpProps}
              />
            </div>
          </div>
        </div>
        </OverlayPortal>
      )}
    </>
  );
}
