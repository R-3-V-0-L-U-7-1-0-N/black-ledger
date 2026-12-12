import React, { useRef, useState } from 'react';
import {
  Award,
  Check,
  Crown,
  Download,
  Lock,
  Mail,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
  User,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  AchievementCategory,
  PROFILE_ACHIEVEMENTS,
  PROFILE_AVATARS,
  PROFILE_FRAMES,
  PROFILE_TITLES,
  TITLE_MAP,
  isCosmeticUnlocked,
} from '../data/profileCatalog';
import { Lang } from '../engine/types';
import { formatMoney } from '../utils/format';
import {
  PlayerProfileState,
  computeCareerLevel,
  exportProfileJson,
  getDisplayHandle,
  importProfileJson,
  sanitizeCharacterName,
  validateUsername,
} from '../utils/profileManager';
import { ProfileAvatar } from './ProfileAvatar';
import { ModalShell } from './ui';

export type ProfileModalTab = 'identity' | 'career' | 'achievements' | 'account';

interface ProfileModalProps {
  open: boolean;
  lang: Lang;
  profile: PlayerProfileState;
  initialTab?: ProfileModalTab;
  onClose: () => void;
  onUpdateProfile: (updater: (prev: PlayerProfileState) => PlayerProfileState) => void;
  onDeleteLocalProfile: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  lang,
  profile,
  initialTab = 'identity',
  onClose,
  onUpdateProfile,
  onDeleteLocalProfile,
}) => {
  const isAr = lang === 'ar';
  const [activeTab, setActiveTab] = useState<ProfileModalTab>(initialTab);
  const [charNameInput, setCharNameInput] = useState(profile.characterName);
  const [nameSavedBanner, setNameSavedBanner] = useState(false);
  const [previewAvatarId, setPreviewAvatarId] = useState<string | null>(null);
  const [previewFrameId, setPreviewFrameId] = useState<string | null>(null);
  const [achFilter, setAchFilter] = useState<'all' | AchievementCategory>('all');
  const [usernameInput, setUsernameInput] = useState(profile.username || '');
  const [accountNotice, setAccountNotice] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const activeTitle = TITLE_MAP[profile.titleId] || TITLE_MAP.street_dealer;
  const careerLvl = computeCareerLevel(profile.career.careerXp);
  const unlockedCount = Object.keys(profile.unlockedAchievements).length;
  const usernameCheck = validateUsername(usernameInput);

  const displayedAvatarId = previewAvatarId || profile.avatarId;
  const displayedFrameId = previewFrameId || profile.frameId;

  const handleSaveCharacterName = () => {
    const clean = sanitizeCharacterName(charNameInput);
    setCharNameInput(clean);
    onUpdateProfile((prev) => ({
      ...prev,
      characterName: clean,
      updatedAt: Date.now(),
      syncVersion: prev.syncVersion + 1,
    }));
    setNameSavedBanner(true);
    setTimeout(() => setNameSavedBanner(false), 2000);
  };

  const handleExportProfile = () => {
    try {
      const content = exportProfileJson(profile);
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BlackLedger_Profile_${profile.profileId}.blprofile.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setAccountNotice(
        isAr
          ? 'تم تصدير ملف البروفايل (.blprofile.json) بنجاح.'
          : 'Exported portable profile (.blprofile.json) cleanly.'
      );
    } catch {
      setAccountNotice(isAr ? 'تعذر التصدير في هذا المتصفح.' : 'Export unavailable in this context.');
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const imported = importProfileJson(String(reader.result || ''));
      if (!imported) {
        setAccountNotice(
          isAr ? 'ملف البروفايل غير صالح أو تالف.' : 'Invalid or corrupted .blprofile file.'
        );
        return;
      }
      onUpdateProfile(() => imported);
      setCharNameInput(imported.characterName);
      setUsernameInput(imported.username || '');
      setAccountNotice(
        isAr ? 'تم استيراد البروفايل بنجاح!' : 'Profile imported & restored successfully!'
      );
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filteredAchievements =
    achFilter === 'all'
      ? PROFILE_ACHIEVEMENTS
      : PROFILE_ACHIEVEMENTS.filter((a) => a.category === achFilter);

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="xl"
      tone="gold"
      eyebrow={isAr ? 'ملف الزعيم // الهوية والسجل المهني' : 'BOSS PROFILE // IDENTITY & CAREER'}
      title={isAr ? `ملف الزعيم: ${profile.characterName}` : `Boss Profile: ${profile.characterName}`}
      subtitle={
        isAr
          ? `${getDisplayHandle(profile)} • المستوى ${careerLvl.level} • ${unlockedCount}/${PROFILE_ACHIEVEMENTS.length} إنجاز`
          : `${getDisplayHandle(profile)} • Career Lv.${careerLvl.level} • ${unlockedCount}/${PROFILE_ACHIEVEMENTS.length} Achievements`
      }
      icon={<User className="w-5 h-5" />}
      headerExtra={
        <div
          data-profile-tabs="true"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1 px-4 py-2 text-[11px] font-bold"
        >
          {(
            [
              { id: 'identity', ar: 'الهوية والمظهر', en: 'Identity & Cosmetics' },
              { id: 'career', ar: 'المسيرة والمشاهير', en: 'Career & Hall of Fame' },
              { id: 'achievements', ar: `الإنجازات (${unlockedCount}/${PROFILE_ACHIEVEMENTS.length})`, en: `Achievements (${unlockedCount}/${PROFILE_ACHIEVEMENTS.length})` },
              { id: 'account', ar: 'الحساب و @Username', en: 'Account & @Username' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id);
                setPreviewAvatarId(null);
                setPreviewFrameId(null);
              }}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border cursor-pointer transition ${
                activeTab === t.id
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-zinc-900/70 border-white/[0.06] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isAr ? t.ar : t.en}
            </button>
          ))}
        </div>
      }
    >
      {/* ==================== TAB 1: IDENTITY & COSMETICS ==================== */}
      {activeTab === 'identity' && (
        <div data-profile-panel="identity" className="space-y-5">
          <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/65 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <ProfileAvatar avatarId={displayedAvatarId} frameId={displayedFrameId} size="lg" />
              <div className="min-w-0 space-y-1">
                <div className="font-display font-black text-lg text-zinc-50 truncate">
                  {sanitizeCharacterName(charNameInput)}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${activeTitle.colorClass}`}>
                    {isAr ? activeTitle.labelAr : activeTitle.labelEn}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400">
                    {getDisplayHandle(profile)}
                  </span>
                </div>
                {(previewAvatarId || previewFrameId) && (
                  <div className="text-[10px] font-mono text-amber-300">
                    {isAr
                      ? 'وضع المعاينة لعنصر Premium (متاح عند إطلاق متجر PC & Android)'
                      : 'Live Previewing Premium Store Item (Available on PC & Android Store launch)'}
                  </div>
                )}
              </div>
            </div>

            <div className="w-full sm:w-72 space-y-1.5">
              <label
                htmlFor="bl-character-name-input"
                className="block text-[11px] font-bold text-zinc-300"
              >
                {isAr ? 'اسم شخصيتك كـ Dealer / Drug Lord' : 'Character Name (Dealer / Drug Lord)'}
              </label>
              <div className="flex gap-1.5">
                <input
                  id="bl-character-name-input"
                  data-profile-character-input="true"
                  type="text"
                  maxLength={24}
                  value={charNameInput}
                  onChange={(e) => setCharNameInput(e.target.value)}
                  className="flex-1 min-w-0 min-h-[38px] rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  data-profile-save-name="true"
                  onClick={handleSaveCharacterName}
                  className="min-h-[38px] px-3 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/50 text-emerald-200 font-bold text-xs cursor-pointer transition shrink-0"
                >
                  {nameSavedBanner ? <Check className="w-4 h-4" /> : isAr ? 'حفظ' : 'Save'}
                </button>
              </div>
              <div className="text-[10px] text-zinc-400">
                {isAr
                  ? 'يظهر تلقائيًا في القائمة، الأونلاين، وشاشة نهاية الجولة (قابل للتغيير بأي وقت).'
                  : 'Shown in Main Menu, Online Syndicate rooms & Run Summary (changeable anytime).'}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-xs uppercase tracking-wider text-zinc-300">
                {isAr ? 'صور البروفايل (Free • Earned • Premium)' : 'Profile Portraits (Free • Earned • Premium)'}
              </h3>
              <span className="text-[10px] font-mono text-zinc-400">
                {PROFILE_AVATARS.length} {isAr ? 'صورة' : 'portraits'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {PROFILE_AVATARS.map((av) => {
                const unlocked = isCosmeticUnlocked(av, profile.unlockedAchievements, profile.entitlements);
                const selected = profile.avatarId === av.id;
                const isPreviewing = previewAvatarId === av.id;
                return (
                  <button
                    key={av.id}
                    type="button"
                    data-avatar-option={av.id}
                    onClick={() => {
                      if (unlocked) {
                        setPreviewAvatarId(null);
                        onUpdateProfile((prev) => ({ ...prev, avatarId: av.id, updatedAt: Date.now() }));
                      } else if (av.tier === 'premium') {
                        setPreviewAvatarId((p) => (p === av.id ? null : av.id));
                      }
                    }}
                    className={`rounded-xl border p-2.5 flex flex-col items-center text-center gap-1.5 cursor-pointer transition ${
                      selected
                        ? 'bg-amber-500/15 border-amber-400/75'
                        : isPreviewing
                        ? 'bg-sky-500/15 border-sky-400/70'
                        : 'bg-zinc-900/70 border-white/[0.07] hover:border-white/25'
                    }`}
                  >
                    <ProfileAvatar avatarId={av.id} frameId={profile.frameId} size="md" />
                    <div className="font-bold text-[11px] text-zinc-100 leading-tight">
                      {isAr ? av.nameAr : av.nameEn}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-[9px] font-mono font-bold px-1.5 py-0.5 rounded ${
                        av.tier === 'premium'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-400/45'
                          : av.tier === 'earned' && !unlocked
                          ? 'bg-zinc-800 text-zinc-400'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {av.tier === 'premium' ? (
                        <>
                          <Crown className="w-2.5 h-2.5" />
                          {unlocked ? (isAr ? 'مملوك' : 'OWNED') : `PREMIUM • ${av.priceLabel}`}
                        </>
                      ) : av.tier === 'earned' && !unlocked ? (
                        <>
                          <Lock className="w-2.5 h-2.5" />
                          {isAr ? 'بالإنجاز' : 'EARNED'}
                        </>
                      ) : selected ? (
                        isAr ? 'مُفعّل' : 'ACTIVE'
                      ) : (
                        isAr ? 'مجاني' : 'FREE'
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h3 className="font-bold text-xs uppercase tracking-wider text-zinc-300">
                {isAr ? 'الألقاب (Titles)' : 'Boss Titles'}
              </h3>
              <div className="space-y-1.5">
                {PROFILE_TITLES.map((t) => {
                  const unlocked = isCosmeticUnlocked(t, profile.unlockedAchievements, profile.entitlements);
                  const selected = profile.titleId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        if (!unlocked) return;
                        onUpdateProfile((prev) => ({ ...prev, titleId: t.id, updatedAt: Date.now() }));
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-start transition ${
                        selected
                          ? 'bg-amber-500/15 border-amber-400/70'
                          : unlocked
                          ? 'bg-zinc-900/70 border-white/[0.07] hover:border-white/25 cursor-pointer'
                          : 'bg-zinc-950/60 border-white/[0.04] opacity-70 cursor-not-allowed'
                      }`}
                    >
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${t.colorClass}`}>
                        {isAr ? t.labelAr : t.labelEn}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400 inline-flex items-center gap-1">
                        {t.tier === 'premium' ? (
                          <>
                            <Crown className="w-3 h-3 text-amber-400" />
                            {unlocked ? (isAr ? 'مملوك' : 'Owned') : `IAP ${t.priceLabel}`}
                          </>
                        ) : !unlocked ? (
                          <>
                            <Lock className="w-3 h-3" />
                            {isAr ? 'مقفل بإنجاز' : 'Achievement'}
                          </>
                        ) : selected ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          isAr ? 'اختيار' : 'Equip'
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="font-bold text-xs uppercase tracking-wider text-zinc-300">
                {isAr ? 'إطارات الشارة (Frames)' : 'Portrait Frames'}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {PROFILE_FRAMES.map((fr) => {
                  const unlocked = isCosmeticUnlocked(fr, profile.unlockedAchievements, profile.entitlements);
                  const selected = profile.frameId === fr.id;
                  return (
                    <button
                      key={fr.id}
                      type="button"
                      onClick={() => {
                        if (unlocked) {
                          setPreviewFrameId(null);
                          onUpdateProfile((prev) => ({ ...prev, frameId: fr.id, updatedAt: Date.now() }));
                        } else if (fr.tier === 'premium') {
                          setPreviewFrameId((p) => (p === fr.id ? null : fr.id));
                        }
                      }}
                      className={`rounded-xl border p-3 flex flex-col items-center gap-1.5 cursor-pointer transition ${
                        selected
                          ? 'bg-amber-500/15 border-amber-400/70'
                          : 'bg-zinc-900/70 border-white/[0.07] hover:border-white/25'
                      }`}
                    >
                      <ProfileAvatar avatarId={profile.avatarId} frameId={fr.id} size="sm" />
                      <div className="font-bold text-[11px] text-zinc-100">
                        {isAr ? fr.nameAr : fr.nameEn}
                      </div>
                      <div className="text-[9px] font-mono text-zinc-400">
                        {fr.tier === 'premium'
                          ? unlocked
                            ? isAr ? 'مملوك' : 'OWNED'
                            : `PREMIUM • ${fr.priceLabel}`
                          : !unlocked
                          ? isAr ? 'مقفل بإنجاز' : 'EARNED'
                          : selected
                          ? isAr ? 'مُفعّل' : 'ACTIVE'
                          : isAr ? 'مجاني' : 'FREE'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: LIFETIME CAREER & HALL OF FAME ==================== */}
      {activeTab === 'career' && (
        <div data-profile-panel="career" className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-zinc-900/75 border border-white/[0.08] p-3">
              <div className="text-[10px] text-zinc-400">{isAr ? 'أعلى صافي ثروة' : 'All-Time Peak NW'}</div>
              <div className="font-mono font-black text-base text-sky-300 mt-0.5">
                {formatMoney(profile.career.peakNetWorth)}
              </div>
              <div className="text-[10px] text-zinc-500">
                {isAr
                  ? CITY_MAP[profile.career.peakNetWorthCityId]?.nameAr || 'البرونكس'
                  : CITY_MAP[profile.career.peakNetWorthCityId]?.nameEn || 'The Bronx'}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-900/75 border border-white/[0.08] p-3">
              <div className="text-[10px] text-zinc-400">{isAr ? 'أعلى رتبة ومدة بقاء' : 'Highest Rank & Streak'}</div>
              <div className="font-mono font-black text-base text-amber-300 mt-0.5">
                R{profile.career.highestRank} • {profile.career.longestDaysSurvived}d
              </div>
            </div>
            <div className="rounded-xl bg-zinc-900/75 border border-white/[0.08] p-3">
              <div className="text-[10px] text-zinc-400">{isAr ? 'الجولات المكتملة' : 'Runs / Victories'}</div>
              <div className="font-mono font-black text-base text-zinc-100 mt-0.5">
                {profile.career.runsPlayed} / {profile.career.runsWon}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-900/75 border border-white/[0.08] p-3">
              <div className="text-[10px] text-zinc-400">{isAr ? 'انتصارات أيرون مان صافي' : 'Pure Ironman Wins'}</div>
              <div className="font-mono font-black text-base text-emerald-400 mt-0.5">
                {profile.career.pureIronmanRuns}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-900/75 border border-white/[0.08] p-3">
              <div className="text-[10px] text-zinc-400">{isAr ? 'فوز بعرش العرّاب' : 'Godfather Terms'}</div>
              <div className="font-mono font-black text-base text-amber-200 mt-0.5">
                {profile.career.godfatherWins}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-900/75 border border-white/[0.08] p-3">
              <div className="text-[10px] text-zinc-400">{isAr ? 'المستوى والخبرة' : 'Career Level & XP'}</div>
              <div className="font-mono font-black text-base text-purple-300 mt-0.5">
                Lv.{careerLvl.level} ({profile.career.careerXp.toLocaleString('en-US')} XP)
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-xs uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-400" />
                <span>{isAr ? 'قاعة المشاهير (أفضل 10 جولات نظيفة)' : 'Hall of Fame (Top 10 Clean Runs)'}</span>
              </h3>
              <span className="text-[10px] text-zinc-500">
                {isAr ? 'جولات Sandbox معزولة تلقائيًا' : 'Sandbox runs excluded'}
              </span>
            </div>

            {profile.hallOfFame.length === 0 ? (
              <div className="rounded-xl border border-white/[0.07] bg-zinc-900/50 p-5 text-center text-zinc-400">
                {isAr
                  ? 'أنهِ أول جولة نظيفة (بدون Sandbox) ليتم تخليد اسمك وثروتك هنا في قاعة المشاهير!'
                  : 'Complete your first non-sandbox run to immortalize your empire in the Hall of Fame!'}
              </div>
            ) : (
              <div className="space-y-1.5">
                {profile.hallOfFame.map((run, idx) => (
                  <div
                    key={run.id}
                    className="rounded-xl border border-white/[0.08] bg-zinc-900/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono font-black text-amber-300 w-5">#{idx + 1}</span>
                      <div className="min-w-0">
                        <div className="font-bold text-zinc-100 flex items-center gap-1.5 flex-wrap">
                          <span>{run.characterName}</span>
                          <span
                            className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${
                              run.victory
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {run.victory ? (isAr ? 'نصر' : 'VICTORY') : isAr ? 'انتهت' : 'ENDED'}
                          </span>
                          {run.pureIronman && (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-950 border border-emerald-500/50 text-emerald-300">
                              PURE IRONMAN
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-zinc-400">
                          {isAr
                            ? `يوم ${run.day} • R${run.rank} • ${DIFFICULTY_CONFIGS[run.difficulty].nameAr.split(' ')[0]} • ${run.durationMode}`
                            : `Day ${run.day} • R${run.rank} • ${DIFFICULTY_CONFIGS[run.difficulty].nameEn} • ${run.durationMode}`}
                        </div>
                      </div>
                    </div>
                    <div className="font-mono font-black text-sm text-sky-300">
                      {formatMoney(run.netWorth)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: ACHIEVEMENTS ==================== */}
      {activeTab === 'achievements' && (
        <div data-profile-panel="achievements" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', ar: 'الكل', en: 'All' },
                  { id: 'economy', ar: 'الاقتصاد', en: 'Economy' },
                  { id: 'law', ar: 'القانون والشبح', en: 'Law & Ghost' },
                  { id: 'mafia', ar: 'المافيا', en: 'Mafia' },
                  { id: 'ironman', ar: 'أيرون مان', en: 'Ironman' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setAchFilter(cat.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                    achFilter === cat.id
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {isAr ? cat.ar : cat.en}
                </button>
              ))}
            </div>
            <span className="text-[10px] font-mono text-zinc-400">
              {isAr ? 'متوافق مع Steam & Google Play Games' : 'Steam & Google Play Games Ready'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {filteredAchievements.map((ach) => {
              const unlockRec = profile.unlockedAchievements[ach.id];
              const isUnlocked = Boolean(unlockRec);
              return (
                <div
                  key={ach.id}
                  data-achievement-id={ach.id}
                  className={`rounded-xl border p-3 flex items-start gap-3 ${
                    isUnlocked
                      ? 'bg-emerald-950/30 border-emerald-500/45'
                      : 'bg-zinc-900/60 border-white/[0.06] opacity-75'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                      isUnlocked
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-500'
                    }`}
                  >
                    {isUnlocked ? <Award className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-zinc-100 text-xs">
                        {isAr ? ach.titleAr : ach.titleEn}
                      </span>
                      <span className="font-mono text-[10px] text-amber-300 shrink-0">
                        +{ach.xpReward} XP
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-snug">
                      {isAr ? ach.descAr : ach.descEn}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: ACCOUNT, GUEST & UNIQUE @USERNAME ==================== */}
      {activeTab === 'account' && (
        <div data-profile-panel="account" className="space-y-4">
          <div className="rounded-2xl border border-sky-500/35 bg-sky-950/20 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-zinc-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-400" />
                <span>
                  {profile.accountMode === 'linked'
                    ? isAr
                      ? `حساب مربوط (${getDisplayHandle(profile)})`
                      : `Linked Account (${getDisplayHandle(profile)})`
                    : isAr
                    ? `وضع الضيف النشط (${getDisplayHandle(profile)})`
                    : `Active Guest Mode (${getDisplayHandle(profile)})`}
                </span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-black/40 border border-sky-500/35 text-sky-200">
                {profile.profileId}
              </span>
            </div>
            <p className="text-[11px] text-zinc-300 leading-relaxed">
              {isAr
                ? 'يمكنك اللعب فورًا كضيف (Guest) بكل المزايا الأساسية. عند تفعيل الربط السحابي بـ Google أو Email، يُرقّى نفس ملف الضيف مع حجز @Username فريد لحفظ إنجازاتك ومشترياتك عبر PC وAndroid.'
                : 'Play immediately as a Guest with zero signup wall. Upgrading via Google or Email promotes this exact Guest profile, reserves your globally unique @Username, and syncs career & purchases across PC and Android.'}
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/65 p-4 space-y-3">
            <div className="space-y-1">
              <label
                htmlFor="bl-unique-username-input"
                className="block text-xs font-bold text-zinc-200"
              >
                {isAr ? 'فحص وتجهيز المعرّف الفريد (@Username)' : 'Unique Handle Validator (@Username)'}
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-amber-300">@</span>
                <input
                  id="bl-unique-username-input"
                  data-profile-username-input="true"
                  type="text"
                  maxLength={20}
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="el_patron_99"
                  className="flex-1 min-h-[38px] rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-xs font-mono text-zinc-100"
                />
              </div>
              {usernameInput.trim().length > 0 && (
                <div
                  data-username-validation={usernameCheck.valid ? 'valid' : 'invalid'}
                  className={`text-[11px] font-mono ${
                    usernameCheck.valid ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {isAr ? usernameCheck.reasonAr : usernameCheck.reasonEn}
                  {usernameCheck.valid ? ` (@${usernameCheck.normalized})` : ''}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled
                className="min-h-[42px] flex items-center justify-center gap-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-400 font-bold text-xs opacity-75 cursor-not-allowed"
              >
                <Crown className="w-4 h-4 text-amber-400" />
                <span>
                  {isAr ? 'ربط بحساب Google (السحابة v3.1)' : 'Continue with Google (Cloud v3.1)'}
                </span>
              </button>
              <button
                type="button"
                disabled
                className="min-h-[42px] flex items-center justify-center gap-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-400 font-bold text-xs opacity-75 cursor-not-allowed"
              >
                <Mail className="w-4 h-4 text-sky-400" />
                <span>
                  {isAr ? 'تسجيل بـ Email OTP (السحابة v3.1)' : 'Sign in with Email OTP (Cloud v3.1)'}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/65 p-3.5 space-y-2">
              <div className="font-bold text-xs text-zinc-200">
                {isAr ? 'نسخ احتياطي محمول (.blprofile)' : 'Portable Profile Backup (.blprofile)'}
              </div>
              <p className="text-[11px] text-zinc-400">
                {isAr
                  ? 'انقل هويتك وإنجازاتك وقاعة المشاهير يدويًا بين الكمبيوتر والأندرويد الآن.'
                  : 'Transfer your Boss identity, Achievements & Hall of Fame between PC and Android today.'}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleExportProfile}
                  className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/45 text-sky-200 font-bold text-xs cursor-pointer transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تصدير' : 'Export'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/45 text-emerald-200 font-bold text-xs cursor-pointer transition"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isAr ? 'استيراد' : 'Import'}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.blprofile"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-rose-500/35 bg-rose-950/20 p-3.5 space-y-2">
              <div className="font-bold text-xs text-rose-200 flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span>{isAr ? 'حذف بيانات الحساب المحلي' : 'Delete Local Account Data'}</span>
              </div>
              <p className="text-[11px] text-zinc-400">
                {isAr
                  ? 'يمسح البروفايل المحلي والإنجازات وقاعة المشاهير فورًا (متوافق مع سياسة Google Play).'
                  : 'Permanently erases your local profile, achievements & Hall of Fame (Google Play compliant).'}
              </p>
              {confirmDelete ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    data-confirm-delete-profile="true"
                    onClick={() => {
                      setConfirmDelete(false);
                      onDeleteLocalProfile();
                      setCharNameInput('The Boss');
                      setUsernameInput('');
                      setAccountNotice(
                        isAr ? 'تم حذف بيانات البروفايل المحلي وإعادة تعيينه.' : 'Local profile data permanently deleted.'
                      );
                    }}
                    className="flex-1 min-h-[38px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs cursor-pointer"
                  >
                    {isAr ? 'تأكيد الحذف النهائي' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 min-h-[38px] rounded-xl bg-zinc-800 text-zinc-200 font-bold text-xs cursor-pointer"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-delete-profile-btn="true"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full min-h-[38px] rounded-xl bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/50 text-rose-200 font-bold text-xs cursor-pointer transition"
                >
                  {isAr ? 'حذف الحساب والبيانات' : 'Delete Account & Data'}
                </button>
              )}
            </div>
          </div>

          {accountNotice && (
            <div className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-amber-200 font-semibold">
              {accountNotice}
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
};
