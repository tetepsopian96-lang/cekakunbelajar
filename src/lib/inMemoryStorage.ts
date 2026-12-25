import type { SupportedStorage } from '@supabase/supabase-js';

/**
 * Adapter penyimpanan sesi Auth berbasis JavaScript Map (RAM saja).
 * Tidak menyentuh localStorage, sessionStorage, IndexedDB, Cache API, maupun cookies.
 * Sesi admin otomatis hilang ketika halaman di-refresh atau tab ditutup.
 */
const memoryStore = new Map<string, string>();

export const inMemoryStorage: SupportedStorage = {
  getItem: (key: string): string | null => {
    return memoryStore.has(key) ? (memoryStore.get(key) ?? null) : null;
  },
  setItem: (key: string, value: string): void => {
    memoryStore.set(key, value);
  },
  removeItem: (key: string): void => {
    memoryStore.delete(key);
  },
};

export function clearInMemoryStorage(): void {
  memoryStore.clear();
}
