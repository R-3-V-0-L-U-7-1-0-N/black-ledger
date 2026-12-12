import type { User } from '@supabase/supabase-js';
import {
  AchievementUnlockRecord,
  HallOfFameEntry,
  LifetimeCareerStats,
  PlayerProfileState,
  hydrateProfile,
  validateUsername,
} from './profileManager';
import { getSupabaseClient } from './supabaseClient';

export const SHADOW_EMAIL_DOMAIN = 'auth.blackledger.invalid';

export type CloudAuthProvider = 'none' | 'guest' | 'google' | 'discord' | 'username';
export type PremiumVaultTier = 'mythic' | 'legendary' | 'rare';

export interface CloudUsernameCheckResult {
  available: boolean;
  normalized: string;
  code:
    | 'ok'
    | 'taken'
    | 'reserved'
    | 'premium_vault'
    | 'invalid_length'
    | 'invalid_format'
    | 'offline'
    | 'error';
  tier?: PremiumVaultTier | null;
  errorDetail?: string;
}

export interface CloudUsernameClaimResult {
  ok: boolean;
  username?: string;
  code:
    | 'claimed'
    | 'unchanged'
    | 'taken'
    | 'reserved'
    | 'premium_vault'
    | 'cooldown_active'
    | 'guest_not_allowed'
    | 'unauthenticated'
    | 'invalid_length'
    | 'invalid_format'
    | 'offline'
    | 'error';
  tier?: PremiumVaultTier | null;
  nextAllowedAt?: string | null;
}

export interface CloudAuthActionResult {
  ok: boolean;
  code?: string;
  messageAr: string;
  messageEn: string;
  username?: string;
}

export interface CloudProfileRow {
  id: string;
  profile_code?: string | null;
  guest_tag?: string | null;
  username?: string | null;
  username_changed_at?: string | null;
  character_name?: string | null;
  avatar_id?: string | null;
  title_id?: string | null;
  frame_id?: string | null;
  career?: Partial<LifetimeCareerStats> | null;
  unlocked_achievements?: Record<string, AchievementUnlockRecord> | null;
  hall_of_fame?: HallOfFameEntry[] | null;
  recorded_run_signatures?: string[] | null;
  preferences?: { autoResumeLastRun?: boolean } | null;
  sync_version?: number | null;
  updated_at?: string | null;
}

export function isDeleteConfirmationValid(input: string): boolean {
  return input.trim().toLowerCase() === 'delete';
}

export function detectCloudProvider(user: User | null): CloudAuthProvider {
  if (!user) return 'none';
  if (user.is_anonymous && !user.email) return 'guest';

  const identities = Array.isArray(user.identities) ? user.identities : [];
  if (identities.some((id) => id.provider === 'google')) return 'google';
  if (identities.some((id) => id.provider === 'discord')) return 'discord';

  const appProvider = typeof user.app_metadata?.provider === 'string' ? user.app_metadata.provider : '';
  if (appProvider === 'google') return 'google';
  if (appProvider === 'discord') return 'discord';

  if (typeof user.email === 'string' && user.email.endsWith(`@${SHADOW_EMAIL_DOMAIN}`)) {
    return 'username';
  }
  return user.email ? 'username' : 'guest';
}

function generateShadowEmail(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `bl_${hex}@${SHADOW_EMAIL_DOMAIN}`;
}

function getOAuthRedirectUrl(): string | undefined {
  if (typeof window === 'undefined' || !window.location?.origin) return undefined;
  return `${window.location.origin}${window.location.pathname}`;
}

export function mergeCloudWithLocalProfile(
  local: PlayerProfileState,
  cloudRow: CloudProfileRow | null,
  cloudEntitlements: string[],
  provider: CloudAuthProvider
): PlayerProfileState {
  const isLinked = provider === 'google' || provider === 'discord' || provider === 'username';
  const mergedEntitlements = Array.from(new Set([...local.entitlements, ...cloudEntitlements]));

  if (!cloudRow) {
    return {
      ...local,
      entitlements: mergedEntitlements,
    };
  }

  const cloudAchievements =
    cloudRow.unlocked_achievements && typeof cloudRow.unlocked_achievements === 'object'
      ? cloudRow.unlocked_achievements
      : {};
  const mergedAchievements: Record<string, AchievementUnlockRecord> = {
    ...cloudAchievements,
    ...local.unlockedAchievements,
  };

  const cloudCareer = cloudRow.career || {};
  const localCareer = local.career;
  const peakFromCloud =
    typeof cloudCareer.peakNetWorth === 'number' && cloudCareer.peakNetWorth > localCareer.peakNetWorth;

  const mergedCareer: LifetimeCareerStats = {
    runsPlayed: Math.max(localCareer.runsPlayed, Number(cloudCareer.runsPlayed || 0)),
    runsWon: Math.max(localCareer.runsWon, Number(cloudCareer.runsWon || 0)),
    pureIronmanRuns: Math.max(localCareer.pureIronmanRuns, Number(cloudCareer.pureIronmanRuns || 0)),
    peakNetWorth: Math.max(localCareer.peakNetWorth, Number(cloudCareer.peakNetWorth || 0)),
    peakNetWorthCityId: peakFromCloud
      ? String(cloudCareer.peakNetWorthCityId || localCareer.peakNetWorthCityId)
      : localCareer.peakNetWorthCityId,
    longestDaysSurvived: Math.max(
      localCareer.longestDaysSurvived,
      Number(cloudCareer.longestDaysSurvived || 1)
    ),
    highestRank: Math.max(localCareer.highestRank, Number(cloudCareer.highestRank || 1)),
    godfatherWins: Math.max(localCareer.godfatherWins, Number(cloudCareer.godfatherWins || 0)),
    careerXp: Math.max(localCareer.careerXp, Number(cloudCareer.careerXp || 0)),
  };

  const hofMap = new Map<string, HallOfFameEntry>();
  for (const entry of Array.isArray(cloudRow.hall_of_fame) ? cloudRow.hall_of_fame : []) {
    if (entry && typeof entry.id === 'string') hofMap.set(entry.id, entry);
  }
  for (const entry of local.hallOfFame) {
    if (entry && typeof entry.id === 'string') hofMap.set(entry.id, entry);
  }
  const mergedHof = Array.from(hofMap.values())
    .sort((a, b) => Number(b.victory) - Number(a.victory) || b.netWorth - a.netWorth || b.day - a.day)
    .slice(0, 10);

  const mergedSignatures = Array.from(
    new Set([
      ...(Array.isArray(cloudRow.recorded_run_signatures) ? cloudRow.recorded_run_signatures : []),
      ...local.recordedRunSignatures,
    ])
  ).slice(-30);

  const cloudSyncVer = typeof cloudRow.sync_version === 'number' ? cloudRow.sync_version : 1;
  const preferCloudCosmetics = cloudSyncVer > local.syncVersion;
  const cloudUsername = typeof cloudRow.username === 'string' ? cloudRow.username : null;

  return hydrateProfile({
    ...local,
    profileId:
      typeof cloudRow.profile_code === 'string' && cloudRow.profile_code.trim()
        ? cloudRow.profile_code
        : local.profileId,
    guestTag:
      typeof cloudRow.guest_tag === 'string' && cloudRow.guest_tag.trim()
        ? cloudRow.guest_tag
        : local.guestTag,
    accountMode: isLinked && cloudUsername ? 'linked' : local.accountMode,
    authProvider:
      provider === 'google' || provider === 'discord'
        ? 'google'
        : provider === 'username'
        ? 'email'
        : local.authProvider,
    username: cloudUsername ?? local.username,
    usernameChangedAt: cloudRow.username_changed_at
      ? Date.parse(cloudRow.username_changed_at) || local.usernameChangedAt
      : local.usernameChangedAt,
    characterName: preferCloudCosmetics && cloudRow.character_name ? cloudRow.character_name : local.characterName,
    avatarId: preferCloudCosmetics && cloudRow.avatar_id ? cloudRow.avatar_id : local.avatarId,
    titleId: preferCloudCosmetics && cloudRow.title_id ? cloudRow.title_id : local.titleId,
    frameId: preferCloudCosmetics && cloudRow.frame_id ? cloudRow.frame_id : local.frameId,
    entitlements: mergedEntitlements,
    unlockedAchievements: mergedAchievements,
    career: mergedCareer,
    hallOfFame: mergedHof,
    recordedRunSignatures: mergedSignatures,
    preferences: {
      autoResumeLastRun:
        preferCloudCosmetics && typeof cloudRow.preferences?.autoResumeLastRun === 'boolean'
          ? cloudRow.preferences.autoResumeLastRun
          : local.preferences.autoResumeLastRun,
    },
    syncVersion: Math.max(local.syncVersion, cloudSyncVer),
    updatedAt: Date.now(),
  });
}

export async function checkUsernameAvailabilityCloud(
  candidate: string
): Promise<CloudUsernameCheckResult> {
  const localCheck = validateUsername(candidate);
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      available: false,
      normalized: localCheck.normalized,
      code: 'offline',
    };
  }

  try {
    const { data, error } = await supabase.rpc('check_username_available', { candidate });
    if (error || !data || typeof data !== 'object') {
      return {
        available: false,
        normalized: localCheck.normalized,
        code: 'error',
        errorDetail: error?.message || 'RPC check_username_available failed',
      };
    }
    const payload = data as {
      available?: boolean;
      normalized?: string;
      code?: CloudUsernameCheckResult['code'];
      tier?: PremiumVaultTier | null;
    };
    return {
      available: Boolean(payload.available),
      normalized: payload.normalized || localCheck.normalized,
      code: payload.code || 'error',
      tier: payload.tier ?? null,
    };
  } catch {
    return { available: false, normalized: localCheck.normalized, code: 'error' };
  }
}

export async function claimUsernameCloud(newUsername: string): Promise<CloudUsernameClaimResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, code: 'offline' };
  }
  try {
    const { data, error } = await supabase.rpc('claim_username', { new_username: newUsername });
    if (error || !data || typeof data !== 'object') {
      return { ok: false, code: 'error' };
    }
    const payload = data as {
      ok?: boolean;
      username?: string;
      code?: CloudUsernameClaimResult['code'];
      tier?: PremiumVaultTier | null;
      next_allowed_at?: string | null;
    };
    return {
      ok: Boolean(payload.ok),
      username: payload.username,
      code: payload.code || 'error',
      tier: payload.tier ?? null,
      nextAllowedAt: payload.next_allowed_at ?? null,
    };
  } catch {
    return { ok: false, code: 'error' };
  }
}

export async function signInWithOAuthProvider(
  provider: 'google' | 'discord'
): Promise<CloudAuthActionResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      code: 'offline',
      messageAr: 'الربط السحابي غير مفعّل في هذه البيئة حاليًا.',
      messageEn: 'Cloud authentication is not configured in this environment.',
    };
  }

  const redirectTo = getOAuthRedirectUrl();
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const currentUser = sessionData.session?.user ?? null;

    // Upgrade anonymous Guest in-place when possible
    if (currentUser?.is_anonymous) {
      const { error: linkErr } = await supabase.auth.linkIdentity({
        provider,
        options: redirectTo ? { redirectTo } : undefined,
      });
      if (!linkErr) {
        return {
          ok: true,
          messageAr: `جارٍ تحويلك لربط حساب ${provider === 'google' ? 'Google' : 'Discord'}...`,
          messageEn: `Redirecting to link your ${provider === 'google' ? 'Google' : 'Discord'} account...`,
        };
      }
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: redirectTo ? { redirectTo } : undefined,
    });
    if (error) {
      return {
        ok: false,
        code: 'oauth_error',
        messageAr: `تعذر فتح تسجيل الدخول عبر ${provider === 'google' ? 'Google' : 'Discord'}: ${error.message}`,
        messageEn: `Failed to start ${provider === 'google' ? 'Google' : 'Discord'} sign-in: ${error.message}`,
      };
    }
    return {
      ok: true,
      messageAr: `جارٍ تحويلك لتسجيل الدخول عبر ${provider === 'google' ? 'Google' : 'Discord'}...`,
      messageEn: `Redirecting to ${provider === 'google' ? 'Google' : 'Discord'} sign-in...`,
    };
  } catch {
    return {
      ok: false,
      code: 'oauth_error',
      messageAr: 'حدث خطأ غير متوقع أثناء الاتصال بمزوّد الدخول.',
      messageEn: 'Unexpected error while contacting authentication provider.',
    };
  }
}

export async function signUpWithUsernamePassword(
  rawUsername: string,
  password: string
): Promise<CloudAuthActionResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      code: 'offline',
      messageAr: 'الربط السحابي غير مفعّل حاليًا.',
      messageEn: 'Cloud authentication is not configured.',
    };
  }

  if (password.length < 8) {
    return {
      ok: false,
      code: 'weak_password',
      messageAr: 'يجب أن تكون كلمة المرور 8 أحرف على الأقل.',
      messageEn: 'Password must be at least 8 characters long.',
    };
  }

  const availability = await checkUsernameAvailabilityCloud(rawUsername);
  if (!availability.available) {
    if (availability.code === 'premium_vault') {
      const tierLabel = (availability.tier || 'rare').toUpperCase();
      return {
        ok: false,
        code: 'premium_vault',
        messageAr: `المعرّف @${availability.normalized} ضمن خزنة المعرّفات النادرة (${tierLabel} Vault) — غير متاح للتسجيل المجاني.`,
        messageEn: `@${availability.normalized} is in the ${tierLabel} Premium Vault — unavailable for free signup.`,
      };
    }
    if (availability.code === 'taken') {
      return {
        ok: false,
        code: 'taken',
        messageAr: `المعرّف @${availability.normalized} محجوز بالفعل للاعب آخر.`,
        messageEn: `@${availability.normalized} is already taken by another boss.`,
      };
    }
    if (availability.code === 'reserved') {
      return {
        ok: false,
        code: 'reserved',
        messageAr: 'هذا المعرّف محجوز للنظام — اختر اسمًا آخر.',
        messageEn: 'This handle is reserved by the system — choose another.',
      };
    }
    return {
      ok: false,
      code: availability.code,
      messageAr: 'صيغة المعرّف غير صالحة (3-20 حرفًا إنجليزيًا صغيرًا أو أرقام أو _).',
      messageEn: 'Invalid handle format (3-20 lowercase letters, numbers, or _).',
    };
  }

  const shadowEmail = generateShadowEmail();
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const currentUser = sessionData.session?.user ?? null;

    if (currentUser?.is_anonymous) {
      const { error: upgradeErr } = await supabase.auth.updateUser({
        email: shadowEmail,
        password,
      });
      if (upgradeErr) {
        return {
          ok: false,
          code: 'upgrade_error',
          messageAr: `تعذر ترقية حساب الضيف: ${upgradeErr.message}`,
          messageEn: `Failed to upgrade Guest account: ${upgradeErr.message}`,
        };
      }
    } else {
      const { error: signUpErr } = await supabase.auth.signUp({
        email: shadowEmail,
        password,
      });
      if (signUpErr) {
        return {
          ok: false,
          code: 'signup_error',
          messageAr: `تعذر إنشاء الحساب: ${signUpErr.message}`,
          messageEn: `Account creation failed: ${signUpErr.message}`,
        };
      }
    }

    const claim = await claimUsernameCloud(availability.normalized);
    if (!claim.ok) {
      return {
        ok: false,
        code: claim.code,
        messageAr: 'تم إنشاء الحساب، لكن تعذر حجز المعرّف المطلوب — جرّب حجزه من خانة @Username.',
        messageEn: 'Account created, but claiming the handle failed — try claiming it below.',
      };
    }

    return {
      ok: true,
      username: claim.username || availability.normalized,
      messageAr: `تم إنشاء حسابك وحجز @${claim.username || availability.normalized} بنجاح!`,
      messageEn: `Account created and @${claim.username || availability.normalized} claimed!`,
    };
  } catch {
    return {
      ok: false,
      code: 'error',
      messageAr: 'حدث خطأ أثناء الاتصال بالسحابة. حاول مجددًا.',
      messageEn: 'Cloud connection error. Please try again.',
    };
  }
}

export async function signInWithUsernamePassword(
  rawUsername: string,
  password: string
): Promise<CloudAuthActionResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      code: 'offline',
      messageAr: 'الربط السحابي غير مفعّل حاليًا.',
      messageEn: 'Cloud authentication is not configured.',
    };
  }

  const normalized = rawUsername.trim().replace(/^@+/, '').toLowerCase();
  if (!normalized || !password) {
    return {
      ok: false,
      code: 'missing_credentials',
      messageAr: 'أدخل @Username وكلمة المرور.',
      messageEn: 'Enter both @Username and password.',
    };
  }

  try {
    const { data, error } = await supabase.rpc('resolve_username_login', {
      p_username: normalized,
    });

    if (error || !data || typeof data !== 'object') {
      return {
        ok: false,
        code: 'resolve_error',
        messageAr: `تعذر التحقق من المعرّف: ${error?.message || 'تحقق من إعدادات Supabase أو الاتصال'}`,
        messageEn: `Could not verify username: ${error?.message || 'check Supabase config or network'}`,
      };
    }

    const resolved = data as { ok?: boolean; login_email?: string; code?: string };
    if (!resolved.ok || !resolved.login_email) {
      if (resolved.code === 'oauth_only') {
        return {
          ok: false,
          code: 'oauth_only',
          messageAr: 'هذا المعرّف مربوط بحساب Google أو Discord — استخدم زر الدخول الخاص بهما.',
          messageEn: 'This handle is linked to Google or Discord — sign in using that provider.',
        };
      }
      return {
        ok: false,
        code: 'not_found',
        messageAr: 'المعرّف أو كلمة المرور غير صحيحة.',
        messageEn: 'Invalid @Username or password.',
      };
    }

    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: resolved.login_email,
      password,
    });
    if (signInErr) {
      return {
        ok: false,
        code: 'invalid_password',
        messageAr: 'المعرّف أو كلمة المرور غير صحيحة.',
        messageEn: 'Invalid @Username or password.',
      };
    }

    return {
      ok: true,
      username: normalized,
      messageAr: `مرحبًا بعودتك يا @${normalized}! جارٍ مزامنة ملفك السحابي...`,
      messageEn: `Welcome back, @${normalized}! Syncing your cloud profile...`,
    };
  } catch {
    return {
      ok: false,
      code: 'error',
      messageAr: 'حدث خطأ أثناء تسجيل الدخول. حاول مجددًا.',
      messageEn: 'Sign-in error. Please try again.',
    };
  }
}

export async function fetchCloudProfileBundle(userId: string): Promise<{
  row: CloudProfileRow | null;
  entitlements: string[];
}> {
  const supabase = getSupabaseClient();
  if (!supabase) return { row: null, entitlements: [] };

  const [profileRes, entRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase.from('user_entitlements').select('sku_id').eq('user_id', userId),
  ]);

  const row = (profileRes.data as CloudProfileRow | null) ?? null;
  const entitlements = Array.isArray(entRes.data)
    ? entRes.data
        .map((r) => (r && typeof r.sku_id === 'string' ? r.sku_id : ''))
        .filter(Boolean)
    : [];

  return { row, entitlements };
}

export async function pushCloudProfile(
  userId: string,
  profile: PlayerProfileState
): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) return false;

  try {
    // Note: username & username_changed_at are intentionally omitted (guarded by claim_username RPC trigger)
    const { error } = await supabase.from('profiles').upsert(
      {
        id: userId,
        profile_code: profile.profileId,
        guest_tag: profile.guestTag,
        character_name: profile.characterName,
        avatar_id: profile.avatarId,
        title_id: profile.titleId,
        frame_id: profile.frameId,
        career: profile.career,
        unlocked_achievements: profile.unlockedAchievements,
        hall_of_fame: profile.hallOfFame,
        recorded_run_signatures: profile.recordedRunSignatures,
        preferences: profile.preferences,
        sync_version: profile.syncVersion,
      },
      { onConflict: 'id' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function signOutCloud(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {
    // ignore signout error
  }
}

export async function deleteCloudAccount(): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: true };
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) return { ok: true };

    const { error } = await supabase.rpc('delete_my_account');
    if (error) {
      return { ok: false, error: error.message };
    }
    await supabase.auth.signOut();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'delete_failed' };
  }
}
