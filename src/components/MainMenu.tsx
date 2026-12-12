import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Globe,
  GraduationCap,
  Lock,
  Play,
  Plus,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { PROFILE_ACHIEVEMENTS } from '../data/profileCatalog';
import { LATEST_GAME_UPDATE } from '../data/updates';
import { DURATION_CONFIGS } from '../data/upgrades';
import { getNetWorth } from '../engine/market';
import { getReputationEffects } from '../engine/reputation';
import {
  DifficultyLevel,
  DurationMode,
  GameMode,
  GameState,
  Lang,
} from '../engine/types';
import { formatMoney } from '../utils/format';
import {
  PlayerProfileState,
  computeCareerLevel,
  getDisplayHandle,
} from '../utils/profileManager';
import { UiTheme } from '../utils/themeManager';
import { ProfileAvatar } from './ProfileAvatar';
import { RankEmblem } from './RankEmblem';

export interface MainMenuProps {
  localState: GameState;
  lang: Lang;
  uiTheme: UiTheme;
  profile: PlayerProfileState;
  tutorialCompletedCount: number;
  hasActiveCampaign: boolean;
  onContinueRun: () => void;
  onStartNewEmpire: (
    mode: DurationMode,
    difficulty: DifficultyLevel,
    gameMode: GameMode,
    characterName?: string
  ) => void;
  onOpenSaves: () => void;
  onOpenMultiplayer: () => void;
  onOpenAcademy: () => void;
  onOpenProfile: (initialTab?: 'identity' | 'career' | 'achievements' | 'account') => void;
  onOpenCodex: () => void;
  onOpenUpdates: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
  onToggleAutoResume: () => void;
}

const DURATION_LIST: DurationMode[] = ['30d', '90d', '180d', '1y', '5y', '10y', 'endless'];
const DIFFICULTY_LIST: DifficultyLevel[] = ['easy', 'medium', 'hard', 'legendary'];

export const MainMenu: React.FC<MainMenuProps> = ({
  localState,
  lang,
  uiTheme,
  profile,
  tutorialCompletedCount,
  hasActiveCampaign,
  onContinueRun,
  onStartNewEmpire,
  onOpenSaves,
  onOpenAcademy,
  onOpenProfile,
  onOpenCodex,
  onOpenUpdates,
  onToggleTheme,
  onToggleLang,
  onToggleAutoResume,
}) => {
  const isAr = lang === 'ar';
  const [wizardOpen, setWizardOpen] = useState(false);
  const [newMode, setNewMode] = useState<GameMode>(localState.gameMode || 'tycoon');
  const [newDiff, setNewDiff] = useState<DifficultyLevel>(localState.difficulty || 'medium');
  const [newDur, setNewDur] = useState<DurationMode>(localState.durationMode || '90d');
  const [draftName, setDraftName] = useState<string>(profile.characterName);

  const city = CITY_MAP[localState.cityId] || CITY_MAP.bronx;
  const repFx = getReputationEffects(localState, 'player');
  const netWorth = getNetWorth(localState, 'player');
  const diffCfg = DIFFICULTY_CONFIGS[localState.difficulty || 'medium'];
  const careerLvl = computeCareerLevel(profile.career.careerXp);
  const unlockedCount = Object.keys(profile.unlockedAchievements).length;
  const totalAch = PROFILE_ACHIEVEMENTS.length;
  const academyRecommended = tutorialCompletedCount < 5;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (wizardOpen) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.tagName === 'BUTTON')) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        onContinueRun();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onContinueRun, wizardOpen]);

  return (
    <div
      data-main-menu="true"
      className="relative z-10 min-h-screen flex flex-col justify-between px-4 sm:px-6 lg:px-8 pt-[calc(1.25rem+env(safe-area-inset-top,0px))] sm:pt-[calc(1.75rem+env(safe-area-inset-top,0px))] pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]"
    >
      {/* Top Utility Bar: Single Clean Non-Cluttered Row on Both PC & Mobile */}
      <div className="max-w-3xl w-full mx-auto flex items-center justify-between gap-2 pb-3.5 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/35 text-amber-300 truncate">
            REVOLUTION GAMES
          </span>
          <span className="text-[11px] font-mono text-zinc-400 shrink-0">
            {LATEST_GAME_UPDATE.version}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-menu-theme-toggle="true"
            onClick={onToggleTheme}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl border text-xs font-bold cursor-pointer transition ${
              uiTheme === 'neon'
                ? 'bg-rose-950/65 hover:bg-rose-900/65 text-rose-200 border-rose-500/70'
                : 'bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 border-zinc-700'
            }`}
          >
            <Zap className={`w-3.5 h-3.5 shrink-0 ${uiTheme === 'neon' ? 'text-rose-400' : 'text-amber-400'}`} />
            <span className="hidden sm:inline">
              {uiTheme === 'neon'
                ? isAr
                  ? 'نيون'
                  : 'Obsidian Neon'
                : isAr
                ? 'كلاسيك'
                : 'Classic Noir'}
            </span>
            <span className="sm:hidden">
              {uiTheme === 'neon' ? (isAr ? 'نيون' : 'Neon') : isAr ? 'كلاسيك' : 'Classic'}
            </span>
          </button>

          <button
            type="button"
            data-menu-lang-toggle="true"
            onClick={onToggleLang}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer transition"
          >
            <Globe className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span>{isAr ? 'EN' : 'عربي'}</span>
          </button>
        </div>
      </div>

      {/* Centered Clean AAA Title Menu */}
      <main className="max-w-2xl w-full mx-auto my-auto py-6 sm:py-8 space-y-5">
        {/* Game Title Header */}
        <div className="space-y-2 text-center sm:text-start">
          <div className="text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.26em] text-amber-400/90">
            {isAr ? 'استراتيجية العالم السفلي والاقتصاد المظلم' : 'UNDERWORLD CARTEL & FINANCIAL STRATEGY'}
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-black tracking-[0.14em] bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-transparent">
            BLACK LEDGER
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-xl mx-auto sm:mx-0">
            {isAr
              ? 'ابنِ إمبراطوريتك المالية من الصفر، غسّل أموالك بذكاء، ناور الشرطة والـ FBI، وتصدّر مجلس العرّاب.'
              : 'Build a dark financial empire from scratch, launder clean capital, outmaneuver Police & FBI, and claim the Godfather Chair.'}
          </p>
        </div>

        {/* Primary Hero CTA: 1-Tap Continue / Play */}
        <button
          type="button"
          data-menu-continue="true"
          onClick={onContinueRun}
          className="w-full text-start rounded-2xl border border-emerald-500/55 bg-gradient-to-r from-emerald-950/75 via-emerald-900/45 to-zinc-950/90 hover:from-emerald-900/80 hover:border-emerald-400 p-4 sm:p-5 shadow-[0_12px_36px_rgba(16,185,129,0.16)] cursor-pointer transition active:scale-[0.99] group"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/55 text-emerald-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                <Play className="w-6 h-6 fill-current" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display font-black text-base sm:text-lg text-white">
                    {localState.gameOver && !localState.victory
                      ? isAr
                        ? 'ابدأ جولة جديدة'
                        : 'START NEW RUN'
                      : localState.gameOver && localState.victory
                      ? isAr
                        ? 'عرض ملخص النصر'
                        : 'VIEW VICTORY SUMMARY'
                      : hasActiveCampaign
                      ? isAr
                        ? 'متابعة الجولة'
                        : 'CONTINUE RUN'
                      : isAr
                      ? 'ابدأ اللعب الآن'
                      : 'PLAY CAMPAIGN'}
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-black/40 border border-emerald-400/35 text-emerald-200">
                    {localState.gameMode === 'domination'
                      ? isAr
                        ? 'حروب الكارتيلات'
                        : 'Cartel War'
                      : isAr
                      ? 'اقتصادي'
                      : 'Tycoon'}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-zinc-300">
                  <span>
                    {isAr ? `ي${localState.day}` : `D${localState.day}`}
                    {localState.maxDays ? `/${localState.maxDays}` : '/∞'}
                  </span>
                  <span>•</span>
                  <span>{isAr ? city.nameAr : city.nameEn}</span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <RankEmblem rank={repFx.rank} isSnitch={repFx.isSnitch} size={13} />
                    R{repFx.rank}
                  </span>
                  <span>•</span>
                  <span className="text-sky-300 font-bold">{formatMoney(netWorth)}</span>
                  <span>•</span>
                  <span className="text-zinc-400">
                    {isAr ? diffCfg.nameAr.split(' ')[0] : diffCfg.nameEn}
                  </span>
                </div>
              </div>
            </div>
            <kbd className="hidden sm:inline-flex text-[10px] font-mono px-2 py-1 rounded-lg bg-black/40 border border-white/10 text-zinc-300 shrink-0">
              Enter
            </kbd>
          </div>
        </button>

        {/* Clean Menu Action Stack */}
        <div className="space-y-2.5">
          {/* New Empire + Inline Setup Wizard */}
          <div className="rounded-2xl border border-white/[0.09] bl-card-elev overflow-hidden">
            <button
              type="button"
              data-menu-new-empire="true"
              onClick={() => {
                setDraftName(profile.characterName);
                setWizardOpen((v) => !v);
              }}
              aria-expanded={wizardOpen}
              className="w-full min-h-[54px] flex items-center justify-between gap-3 px-4 py-3 text-start hover:bg-white/[0.04] cursor-pointer transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 flex items-center justify-center shrink-0">
                  <Plus className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-zinc-100">
                    {isAr ? 'إمبراطورية جديدة (New Empire)' : 'New Empire'}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {isAr
                      ? 'اختر النمط والصعوبة والمدة واسم شخصيتك كبداية جديدة'
                      : 'Configure mode, difficulty, duration & Dealer name'}
                  </div>
                </div>
              </div>
              {wizardOpen ? (
                <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
              )}
            </button>

            {wizardOpen && (
              <div
                data-new-empire-wizard="true"
                className="px-4 pb-4 pt-2 border-t border-white/[0.07] bg-black/25 space-y-3 text-xs"
              >
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-zinc-300">
                    {isAr ? 'اسم الشخصية (تاجر / زعيم الكارتيل)' : 'Character Name (Dealer / Drug Lord)'}
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder={isAr ? 'مثال: الدون فيتو / الشبح' : 'e.g. Don Vito / The Ghost'}
                    className="w-full min-h-[40px] rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-zinc-400">
                    {isAr ? 'نمط اللعب' : 'Game Mode'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNewMode('tycoon')}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl border font-bold cursor-pointer transition ${
                        newMode === 'tycoon'
                          ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-200'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {isAr ? 'الوضع الاقتصادي (Tycoon)' : 'Syndicate Tycoon'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewMode('domination')}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl border font-bold cursor-pointer transition ${
                        newMode === 'domination'
                          ? 'bg-rose-500/20 border-rose-400/65 text-rose-200'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {isAr ? 'حروب الكارتيلات ⚔' : 'Cartel War ⚔'}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-zinc-400">
                    {isAr ? 'مستوى الصعوبة' : 'Difficulty'}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {DIFFICULTY_LIST.map((d) => {
                      const cfg = DIFFICULTY_CONFIGS[d];
                      const active = newDiff === d;
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setNewDiff(d)}
                          className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                            active
                              ? d === 'legendary'
                                ? 'bg-rose-600/30 border-rose-400 text-rose-100'
                                : 'bg-amber-500/20 border-amber-400 text-amber-100'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {isAr ? cfg.nameAr.split(' ')[0] : cfg.nameEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-zinc-400">
                    {isAr ? 'مدة الحملة' : 'Campaign Duration'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {DURATION_LIST.map((dur) => {
                      const cfg = DURATION_CONFIGS[dur];
                      const active = newDur === dur;
                      return (
                        <button
                          key={dur}
                          type="button"
                          onClick={() => setNewDur(dur)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold cursor-pointer transition ${
                            active
                              ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {isAr ? cfg.labelAr : cfg.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  data-menu-launch-new="true"
                  onClick={() => {
                    setWizardOpen(false);
                    onStartNewEmpire(newDur, newDiff, newMode, draftName);
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs cursor-pointer transition"
                >
                  {isAr ? 'انطلاق الإمبراطورية الجديدة' : 'Launch New Empire'}
                </button>
              </div>
            )}
          </div>

          {/* Load Save + Online Syndicate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              data-menu-load-saves="true"
              onClick={onOpenSaves}
              className="min-h-[54px] flex items-center gap-3 px-4 py-3 rounded-2xl border border-white/[0.09] bl-card-elev hover:border-sky-500/45 text-start cursor-pointer transition"
            >
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/35 text-sky-300 flex items-center justify-center shrink-0">
                <FolderOpen className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-sm text-zinc-100">
                  {isAr ? 'خزنة الحفظ' : 'Load Save Vault'}
                </div>
                <div className="text-[11px] text-zinc-400 truncate">
                  {isAr ? '5 خانات + استيراد .blsave' : '5 Slots + .blsave Import'}
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled
              aria-disabled="true"
              data-menu-online="true"
              title={isAr ? 'طور الأونلاين قادم قريبًا' : 'Online Syndicate — Coming Soon'}
              className="min-h-[54px] flex items-center justify-between gap-2.5 px-4 py-3 rounded-2xl border border-white/[0.07] bg-zinc-950/75 text-start opacity-60 cursor-not-allowed"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-500 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-sm text-zinc-300 truncate">
                      {isAr ? 'نقابة الأونلاين' : 'Online Syndicate'}
                    </span>
                    <span className="text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-400/35 text-purple-300 shrink-0">
                      {isAr ? 'قريبًا' : 'Soon'}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-500 truncate">
                    {isAr ? 'غرف جماعية وتحديات حية' : 'Multiplayer Rooms & Trade'}
                  </div>
                </div>
              </div>
              <Lock className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            </button>
          </div>

          {/* Dedicated Profile Button (clean menu entry — opens Boss Profile Modal!) */}
          <button
            type="button"
            data-menu-open-profile="true"
            onClick={() => onOpenProfile('identity')}
            className="w-full min-h-[54px] flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-amber-500/30 bl-card-elev hover:border-amber-400/65 text-start cursor-pointer transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <ProfileAvatar avatarId={profile.avatarId} frameId={profile.frameId} size="sm" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-zinc-100">
                    {isAr ? 'ملف الزعيم (Profile)' : 'Boss Profile'}
                  </span>
                  <span className="text-[10px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 rounded">
                    Lv.{careerLvl.level}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400 truncate">
                  {profile.characterName} • {getDisplayHandle(profile)} • {unlockedCount}/{totalAch}{' '}
                  {isAr ? 'إنجاز' : 'achievements'}
                </div>
              </div>
            </div>
            <span className="text-[10px] font-mono font-bold text-amber-300 shrink-0">
              {isAr ? 'فتح ←' : 'Open →'}
            </span>
          </button>

          {/* Command Academy */}
          <button
            type="button"
            data-menu-academy="true"
            onClick={onOpenAcademy}
            className="w-full min-h-[54px] flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-teal-500/35 bl-card-elev hover:border-teal-400/65 text-start cursor-pointer transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-500/35 text-teal-300 flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-zinc-100">
                    {isAr ? 'أكاديمية التدريب (Command Academy)' : 'Command Academy'}
                  </span>
                  {academyRecommended && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-500/20 border border-teal-400/50 text-teal-200">
                      {isAr ? 'موصى به' : 'RECOMMENDED'}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-zinc-400 truncate">
                  {isAr
                    ? `تدريب تفاعلي معزول من 5 فصول • التقدم ${tutorialCompletedCount}/5`
                    : `5 isolated interactive chapters • Progress ${tutorialCompletedCount}/5`}
                </div>
              </div>
            </div>
            <span className="font-mono text-xs font-bold text-teal-300 shrink-0">
              {tutorialCompletedCount}/5
            </span>
          </button>

          {/* Bottom Utility Row: Codex, Updates & Auto-Resume */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              data-menu-codex="true"
              onClick={onOpenCodex}
              className="min-h-[42px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-200 cursor-pointer transition"
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
              <span>{isAr ? 'الدليل (16 فصل)' : 'Codex (16 Ch.)'}</span>
            </button>

            <button
              type="button"
              data-menu-updates="true"
              onClick={onOpenUpdates}
              className="min-h-[42px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-200 cursor-pointer transition"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>{isAr ? 'التحديثات' : 'Updates'}</span>
            </button>

            <button
              type="button"
              data-menu-auto-resume="true"
              onClick={onToggleAutoResume}
              className={`col-span-2 sm:col-span-1 min-h-[42px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                profile.preferences.autoResumeLastRun
                  ? 'bg-emerald-950/50 border-emerald-500/45 text-emerald-200'
                  : 'bg-zinc-900/90 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span>
                {isAr
                  ? `دخول تلقائي: ${profile.preferences.autoResumeLastRun ? 'مفعّل' : 'إيقاف'}`
                  : `Auto-Resume: ${profile.preferences.autoResumeLastRun ? 'ON' : 'OFF'}`}
              </span>
            </button>
          </div>
        </div>
      </main>

      <footer className="max-w-3xl w-full mx-auto pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-500">
        <span>
          {isAr
            ? `معرّف الملف: ${profile.profileId} • حفظ محلي فوري`
            : `Profile ID: ${profile.profileId} • Local-First & Cloud-Ready`}
        </span>
        <span>
          {isAr ? 'PC • Android • Web • حقوق Revolution Games' : 'PC • Android • Web • Revolution Games'}
        </span>
      </footer>
    </div>
  );
};
