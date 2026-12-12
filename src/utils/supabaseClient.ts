import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;

function readEnvString(key: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY'): string {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  const raw = env?.[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

export function isSupabaseConfigured(): boolean {
  const url = readEnvString('VITE_SUPABASE_URL');
  const anonKey = readEnvString('VITE_SUPABASE_ANON_KEY');
  return Boolean(url && anonKey && /^https?:\/\//i.test(url));
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (cachedClient) return cachedClient;

  const url = readEnvString('VITE_SUPABASE_URL');
  const anonKey = readEnvString('VITE_SUPABASE_ANON_KEY');

  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'black_ledger_supabase_auth_v1',
    },
  });

  return cachedClient;
}
