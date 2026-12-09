"use client";

const memoryDataCache = new Map<string, { value: unknown; updatedAt: number }>();

export function getClientCache<T>(key: string, maxAgeMs = 180_000): T | null {
  const mem = memoryDataCache.get(key);
  if (mem && Date.now() - mem.updatedAt < maxAgeMs) {
    return mem.value as T;
  }
  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(`shiv_cache_${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { value: T; updatedAt: number };
        if (Date.now() - parsed.updatedAt < maxAgeMs) {
          memoryDataCache.set(key, parsed);
          return parsed.value;
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  return null;
}

export function setClientCache<T>(key: string, value: T): void {
  const entry = { value, updatedAt: Date.now() };
  memoryDataCache.set(key, entry);
  if (typeof window !== "undefined") {
    try {
      sessionStorage.setItem(`shiv_cache_${key}`, JSON.stringify(entry));
    } catch {
      // ignore storage errors
    }
  }
}
