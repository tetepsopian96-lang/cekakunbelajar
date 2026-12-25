import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { inMemoryStorage } from './inMemoryStorage';

export interface SupabaseEnvStatus {
  configured: boolean;
  hasUrl: boolean;
  hasAnonKey: boolean;
  urlValid: boolean;
  anonKeyValid: boolean;
  reason: string | null;
}

const rawUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

function isPlaceholderValue(value: string): boolean {
  const lower = value.toLowerCase();
  return (
    lower.includes('your-project-id') ||
    lower.includes('your-supabase-anon-key') ||
    lower.includes('my_supabase') ||
    lower === 'placeholder'
  );
}

function isValidSupabaseUrl(value: string): boolean {
  if (!value || isPlaceholderValue(value)) return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isValidAnonKey(value: string): boolean {
  if (!value || isPlaceholderValue(value)) return false;
  if (value.startsWith('sb_secret_')) return false;
  return value.length >= 20;
}

export function getSupabaseEnvStatus(): SupabaseEnvStatus {
  const hasUrl = rawUrl.length > 0 && !isPlaceholderValue(rawUrl);
  const hasAnonKey = rawAnonKey.length > 0 && !isPlaceholderValue(rawAnonKey);
  const urlValid = hasUrl && isValidSupabaseUrl(rawUrl);
  const isSecretKey = hasAnonKey && rawAnonKey.startsWith('sb_secret_');
  const anonKeyValid = hasAnonKey && isValidAnonKey(rawAnonKey);

  if (isSecretKey) {
    return {
      configured: false,
      hasUrl,
      hasAnonKey,
      urlValid,
      anonKeyValid: false,
      reason:
        'Terdeteksi kunci rahasia (sb_secret_). Wajib ganti dengan anon/publishable key (sb_publishable_... atau anon JWT).',
    };
  }
  if (!hasUrl && !hasAnonKey) {
    return {
      configured: false,
      hasUrl: false,
      hasAnonKey: false,
      urlValid: false,
      anonKeyValid: false,
      reason: 'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum diatur.',
    };
  }
  if (!hasUrl) {
    return {
      configured: false,
      hasUrl: false,
      hasAnonKey,
      urlValid: false,
      anonKeyValid,
      reason: 'VITE_SUPABASE_URL belum diatur.',
    };
  }
  if (!urlValid) {
    return {
      configured: false,
      hasUrl,
      hasAnonKey,
      urlValid: false,
      anonKeyValid,
      reason:
        'Format VITE_SUPABASE_URL tidak valid (bukan URL https://). Periksa nilai di panel Secrets atau file .env.',
    };
  }
  if (!hasAnonKey) {
    return {
      configured: false,
      hasUrl,
      hasAnonKey: false,
      urlValid: true,
      anonKeyValid: false,
      reason: 'VITE_SUPABASE_ANON_KEY belum diatur.',
    };
  }
  if (!anonKeyValid) {
    return {
      configured: false,
      hasUrl,
      hasAnonKey,
      urlValid: true,
      anonKeyValid: false,
      reason:
        'Nilai VITE_SUPABASE_ANON_KEY terlalu pendek atau tidak valid. Gunakan anon/publishable key lengkap dari Supabase.',
    };
  }

  return {
    configured: true,
    hasUrl: true,
    hasAnonKey: true,
    urlValid: true,
    anonKeyValid: true,
    reason: null,
  };
}

export const supabaseEnvStatus = getSupabaseEnvStatus();
export const isSupabaseConfigured = supabaseEnvStatus.configured;

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }
  if (!clientInstance) {
    clientInstance = createClient(rawUrl, rawAnonKey, {
      auth: {
        storage: inMemoryStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }
  return clientInstance;
}
