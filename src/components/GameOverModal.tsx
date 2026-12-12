import { GripHorizontal } from 'lucide-react';
import { getNetWorth } from '../engine/market';
import { getReputationEffects } from '../engine/reputation';
import { GameState, Lang } from '../engine/types';
import { useDraggable } from '../hooks/useDraggable';
import { formatMoney } from '../utils/format';
import { TITLE_MAP } from '../data/profileCatalog';
import { PlayerProfileState } from '../utils/profileManager';
import { ProfileAvatar } from './ProfileAvatar';
import { RankEmblem } from './RankEmblem';
import { OverlayPortal } from './ui/OverlayPortal';

interface GameOverModalProps {
  state: GameState;
  lang: Lang;
  myActorId: string;
  isOnline: boolean;
  profile?: PlayerProfileState;
  pureIronman?: boolean;
  onContinueEndless: () => void;
  onRestartOrLeave: () => void;
  onReturnToMainMenu?: () => void;
}

export function GameOverModal({
  state,
  lang,
  myActorId,
  isOnline,
  profile,
  pureIronman = false,
  onContinueEndless,
  onRestartOrLeave,
  onReturnToMainMenu,
}: GameOverModalProps) {
  const { setTargetRef, dragHandleProps, dragStyle } = useDraggable({
    enabled: Boolean(state.gameOver),
    resetKey: Boolean(state.gameOver),
  });

  if (!state.gameOver) return null;
  const isAr = lang === 'ar';
  const rfx = getReputationEffects(state, myActorId);

  return (
    <OverlayPortal>
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-modal-title"
      className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4"
    >
      <div
        ref={setTargetRef}
        style={dragStyle}
        className="bg-zinc-950 border border-zinc-700 rounded-2xl max-w-md w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
      >
        <div
          {...dragHandleProps}
          title={isAr ? 'اسحب لتحريك النافذة (نقر مزدوج للتوسيط)' : 'Drag to move (double-click to recenter)'}
          className="hidden md:flex items-center justify-center gap-1.5 py-1.5 bg-zinc-900/70 border-b border-white/[0.06] text-[10px] font-mono text-zinc-400 hover:text-zinc-200 cursor-grab active:cursor-grabbing select-none"
        >
          <GripHorizontal className="w-3.5 h-3.5" />
          <span>{isAr ? 'اسحب للتحريك' : 'Drag to move'}</span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-6 text-center space-y-4">
          <h2
            id="gameover-modal-title"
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
          {profile && (
            <div className="flex items-center justify-center gap-3 rounded-xl bg-zinc-900/80 border border-amber-500/25 px-3 py-2.5">
              <ProfileAvatar avatarId={profile.avatarId} frameId={profile.frameId} size="sm" />
              <div className="text-start min-w-0">
                <div className="font-display font-bold text-sm text-zinc-100 truncate">
                  {profile.characterName}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="text-amber-300 font-semibold">
                    {isAr
                      ? (TITLE_MAP[profile.titleId] || TITLE_MAP.street_dealer).labelAr
                      : (TITLE_MAP[profile.titleId] || TITLE_MAP.street_dealer).labelEn}
                  </span>
                  {!isOnline && pureIronman && state.victory && (
                    <span className="font-mono px-1.5 py-0.5 rounded bg-emerald-950 border border-emerald-500/50 text-emerald-300 font-bold">
                      PURE IRONMAN
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-1">
            <div className="font-mono text-lg text-sky-300 font-bold">
              {isAr ? 'صافي الثروة النهائي:' : 'Final Net Worth:'}{' '}
              {formatMoney(getNetWorth(state, myActorId))}
            </div>
            <div className="text-xs font-mono text-amber-300 flex items-center justify-center gap-1.5">
              <RankEmblem rank={rfx.rank} isSnitch={rfx.isSnitch} size={16} />
              <span>
                {isAr
                  ? `الرتبة النهائية: R${rfx.rank} ${rfx.rankConfig.nameAr} (${rfx.rp.toLocaleString('en-US')} RP)`
                  : `Final Rank: R${rfx.rank} ${rfx.rankConfig.nameEn} (${rfx.rp.toLocaleString('en-US')} RP)`}
              </span>
            </div>
          </div>
          {!isOnline && state.victory && (
            <button
              type="button"
              onClick={onContinueEndless}
              className="w-full min-h-[44px] bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/50 py-2 rounded-xl font-bold cursor-pointer"
            >
              {isAr
                ? 'مواصلة اللعب الحر (Continue Endless)'
                : 'Continue Playing (Free Endless)'}
            </button>
          )}
          <button
            type="button"
            onClick={onRestartOrLeave}
            className="w-full min-h-[46px] bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 rounded-xl font-bold cursor-pointer"
          >
            {isOnline
              ? isAr
                ? 'مغادرة الغرفة والعودة للعب الفردي'
                : 'Leave Room & Return to Solo'
              : isAr
              ? 'ابدأ جولة جديدة'
              : 'Start New Run'}
          </button>
          {!isOnline && onReturnToMainMenu && (
            <button
              type="button"
              onClick={onReturnToMainMenu}
              className="w-full min-h-[42px] bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 py-2 rounded-xl font-bold cursor-pointer"
            >
              {isAr ? 'العودة إلى القائمة الرئيسية' : 'Return to Main Menu'}
            </button>
          )}
        </div>
      </div>
    </div>
    </OverlayPortal>
  );
}

interface NewGameConfirmModalProps {
  open: boolean;
  localState: GameState;
  lang: Lang;
  onOpenSaveManager: () => void;
  onCancel: () => void;
  onConfirmDiscard: () => void;
}

export function NewGameConfirmModal({
  open,
  localState,
  lang,
  onOpenSaveManager,
  onCancel,
  onConfirmDiscard,
}: NewGameConfirmModalProps) {
  const { setTargetRef, dragHandleProps, dragStyle } = useDraggable({
    enabled: open,
    resetKey: open,
  });

  if (!open) return null;
  const isAr = lang === 'ar';

  return (
    <OverlayPortal>
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="newgame-confirm-title"
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={setTargetRef}
        style={dragStyle}
        className="bg-zinc-950 border-t sm:border border-amber-500/50 rounded-t-3xl sm:rounded-2xl max-w-md w-full max-h-[88dvh] flex flex-col overflow-hidden text-xs shadow-2xl"
      >
        <div
          {...dragHandleProps}
          title={isAr ? 'اسحب لتحريك النافذة (نقر مزدوج للتوسيط)' : 'Drag to move (double-click to recenter)'}
          className="hidden md:flex items-center justify-center gap-1.5 py-1.5 bg-zinc-900/70 border-b border-white/[0.06] text-[10px] font-mono text-zinc-400 hover:text-zinc-200 cursor-grab active:cursor-grabbing select-none"
        >
          <GripHorizontal className="w-3.5 h-3.5" />
          <span>{isAr ? 'اسحب للتحريك' : 'Drag to move'}</span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6 pb-safe-modal space-y-4">
          <h2 id="newgame-confirm-title" className="font-black text-sm text-amber-300">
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
              onClick={onOpenSaveManager}
              className="w-full min-h-[42px] bg-sky-600/25 hover:bg-sky-600/35 text-sky-200 border border-sky-500/45 rounded-xl font-bold cursor-pointer"
            >
              {isAr ? 'فتح نافذة الحفظ أولاً' : 'Open Save Manager First'}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[42px] bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl font-bold cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={onConfirmDiscard}
                className="min-h-[42px] bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-black cursor-pointer"
              >
                {isAr ? 'تجاهل والبدء' : 'Discard & Start'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    </OverlayPortal>
  );
}
