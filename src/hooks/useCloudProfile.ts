import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  CloudAuthActionResult,
  CloudAuthProvider,
  CloudUsernameCheckResult,
  CloudUsernameClaimResult,
  checkUsernameAvailabilityCloud,
  claimUsernameCloud,
  deleteCloudAccount,
  detectCloudProvider,
  fetchCloudProfileBundle,
  mergeCloudWithLocalProfile,
  pushCloudProfile,
  signInWithOAuthProvider,
  signInWithUsernamePassword,
  signOutCloud,
  signUpWithUsernamePassword,
} from '../utils/cloudProfileService';
import { PlayerProfileState } from '../utils/profileManager';
import { getSupabaseClient, isSupabaseConfigured } from '../utils/supabaseClient';

export type CloudSyncStatus = 'offline' | 'idle' | 'syncing' | 'synced' | 'error';

export interface CloudProfileController {
  configured: boolean;
  userId: string | null;
  provider: CloudAuthProvider;
  isLinked: boolean;
  cloudUsername: string | null;
  syncStatus: CloudSyncStatus;
  lastSyncedAt: number | null;
  checkUsername: (candidate: string) => Promise<CloudUsernameCheckResult>;
  claimUsername: (newUsername: string) => Promise<CloudUsernameClaimResult>;
  signInWithGoogle: () => Promise<CloudAuthActionResult>;
  signInWithDiscord: () => Promise<CloudAuthActionResult>;
  signUpWithUsername: (username: string, password: string) => Promise<CloudAuthActionResult>;
  signInWithUsername: (username: string, password: string) => Promise<CloudAuthActionResult>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<boolean>;
  deleteAccount: () => Promise<{ ok: boolean; error?: string }>;
}

interface UseCloudProfileOptions {
  profile: PlayerProfileState;
  onUpdateProfile: (updater: (prev: PlayerProfileState) => PlayerProfileState) => void;
  onDeleteLocalProfile: () => void;
}

export function useCloudProfile({
  profile,
  onUpdateProfile,
  onDeleteLocalProfile,
}: UseCloudProfileOptions): CloudProfileController {
  const configured = isSupabaseConfigured();
  const [userId, setUserId] = useState<string | null>(null);
  const [provider, setProvider] = useState<CloudAuthProvider>('none');
  const [cloudUsername, setCloudUsername] = useState<string | null>(profile.username);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>(configured ? 'idle' : 'offline');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const profileRef = useRef<PlayerProfileState>(profile);
  const lastPushedSigRef = useRef<string>('');

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const hydrateFromSession = useCallback(
    async (session: Session | null) => {
      const user = session?.user ?? null;
      if (!user) {
        setUserId(null);
        setProvider('none');
        setCloudUsername(null);
        setSyncStatus(configured ? 'idle' : 'offline');
        return;
      }

      const detected = detectCloudProvider(user);
      setUserId(user.id);
      setProvider(detected);
      setSyncStatus('syncing');

      try {
        const { row, entitlements } = await fetchCloudProfileBundle(user.id);
        setCloudUsername(typeof row?.username === 'string' ? row.username : null);

        let mergedSnapshot: PlayerProfileState | null = null;
        onUpdateProfile((prev) => {
          const merged = mergeCloudWithLocalProfile(prev, row, entitlements, detected);
          mergedSnapshot = merged;
          return merged;
        });

        const toPush = mergedSnapshot || profileRef.current;
        const ok = await pushCloudProfile(user.id, toPush);
        if (ok) {
          lastPushedSigRef.current = `${user.id}:${toPush.syncVersion}:${toPush.updatedAt}`;
          setSyncStatus('synced');
          setLastSyncedAt(Date.now());
        } else {
          setSyncStatus('error');
        }
      } catch {
        setSyncStatus('error');
      }
    },
    [configured, onUpdateProfile]
  );

  // Initialize Supabase session listener
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      void hydrateFromSession(data.session ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      void hydrateFromSession(session ?? null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [hydrateFromSession]);

  // Debounced auto-sync when profile changes while authenticated
  useEffect(() => {
    if (!configured || !userId) return;
    const sig = `${userId}:${profile.syncVersion}:${profile.updatedAt}`;
    if (sig === lastPushedSigRef.current) return;

    const timer = window.setTimeout(() => {
      setSyncStatus('syncing');
      void pushCloudProfile(userId, profileRef.current).then((ok) => {
        if (ok) {
          lastPushedSigRef.current = sig;
          setSyncStatus('synced');
          setLastSyncedAt(Date.now());
        } else {
          setSyncStatus('error');
        }
      });
    }, 1400);

    return () => window.clearTimeout(timer);
  }, [configured, profile.syncVersion, profile.updatedAt, userId]);

  const checkUsername = useCallback(
    (candidate: string) => checkUsernameAvailabilityCloud(candidate),
    []
  );

  const claimUsername = useCallback(
    async (newUsername: string): Promise<CloudUsernameClaimResult> => {
      const res = await claimUsernameCloud(newUsername);
      if (res.ok && res.username) {
        const claimed = res.username;
        setCloudUsername(claimed);
        onUpdateProfile((prev) => ({
          ...prev,
          accountMode: 'linked',
          username: claimed,
          usernameChangedAt: Date.now(),
          updatedAt: Date.now(),
          syncVersion: prev.syncVersion + 1,
        }));
      }
      return res;
    },
    [onUpdateProfile]
  );

  const signInWithGoogle = useCallback(() => signInWithOAuthProvider('google'), []);
  const signInWithDiscord = useCallback(() => signInWithOAuthProvider('discord'), []);

  const signUpWithUsername = useCallback(
    async (username: string, password: string): Promise<CloudAuthActionResult> => {
      const res = await signUpWithUsernamePassword(username, password);
      if (res.ok && res.username) {
        setCloudUsername(res.username);
        onUpdateProfile((prev) => ({
          ...prev,
          accountMode: 'linked',
          authProvider: 'email',
          username: res.username || prev.username,
          usernameChangedAt: Date.now(),
          updatedAt: Date.now(),
          syncVersion: prev.syncVersion + 1,
        }));
      }
      return res;
    },
    [onUpdateProfile]
  );

  const signInWithUsername = useCallback(
    (username: string, password: string) => signInWithUsernamePassword(username, password),
    []
  );

  const signOut = useCallback(async () => {
    await signOutCloud();
    setUserId(null);
    setProvider('none');
    setCloudUsername(null);
    setSyncStatus(configured ? 'idle' : 'offline');
    onUpdateProfile((prev) => ({
      ...prev,
      accountMode: 'guest',
      authProvider: 'none',
      username: null,
      updatedAt: Date.now(),
    }));
  }, [configured, onUpdateProfile]);

  const syncNow = useCallback(async (): Promise<boolean> => {
    if (!userId) return false;
    setSyncStatus('syncing');
    const ok = await pushCloudProfile(userId, profileRef.current);
    setSyncStatus(ok ? 'synced' : 'error');
    if (ok) setLastSyncedAt(Date.now());
    return ok;
  }, [userId]);

  const deleteAccount = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const res = await deleteCloudAccount();
    if (!res.ok) return res;
    setUserId(null);
    setProvider('none');
    setCloudUsername(null);
    setSyncStatus(configured ? 'idle' : 'offline');
    onDeleteLocalProfile();
    return { ok: true };
  }, [configured, onDeleteLocalProfile]);

  const isLinked = provider === 'google' || provider === 'discord' || provider === 'username';

  return {
    configured,
    userId,
    provider,
    isLinked,
    cloudUsername,
    syncStatus,
    lastSyncedAt,
    checkUsername,
    claimUsername,
    signInWithGoogle,
    signInWithDiscord,
    signUpWithUsername,
    signInWithUsername,
    signOut,
    syncNow,
    deleteAccount,
  };
}
