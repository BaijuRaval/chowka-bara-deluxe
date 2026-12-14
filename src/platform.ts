import { AppSettings, DEFAULT_RULES, DEFAULT_SETTINGS } from './engine/types';

const SETTINGS_KEY = 'chowka_bara_settings_v1';
const STATS_KEY = 'chowka_bara_stats_v1';

const memoryFallback = new Map<string, unknown>();

export interface LifetimeStats {
  matchesPlayed: number;
  matchesWon: number;
  totalCaptures: number;
  totalRolls: number;
}

export const DEFAULT_STATS: LifetimeStats = {
  matchesPlayed: 0,
  matchesWon: 0,
  totalCaptures: 0,
  totalRolls: 0,
};

async function storageGet<T>(key: string, fallback: T): Promise<T> {
  try {
    if (window.pillowfort?.storage?.get) {
      const val = await Promise.race([
        window.pillowfort.storage.get<T>(key, fallback),
        new Promise<T>((resolve) => setTimeout(() => resolve(fallback), 800)),
      ]);
      return val ?? fallback;
    }
  } catch {
    // ignore platform storage error
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // sandboxed iframe localStorage throws SecurityError
  }

  if (memoryFallback.has(key)) {
    return memoryFallback.get(key) as T;
  }
  return fallback;
}

async function storageSet(key: string, value: unknown): Promise<void> {
  memoryFallback.set(key, value);
  try {
    if (window.pillowfort?.storage?.set) {
      await window.pillowfort.storage.set(key, value);
      return;
    }
  } catch {
    // ignore
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

export async function loadSettings(): Promise<AppSettings> {
  const raw = await storageGet<Partial<AppSettings> | null>(SETTINGS_KEY, null);
  if (!raw || typeof raw !== 'object') {
    return structuredClone(DEFAULT_SETTINGS);
  }
  return {
    soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    musicEnabled: typeof raw.musicEnabled === 'boolean' ? raw.musicEnabled : DEFAULT_SETTINGS.musicEnabled,
    animationsEnabled:
      typeof raw.animationsEnabled === 'boolean'
        ? raw.animationsEnabled
        : DEFAULT_SETTINGS.animationsEnabled,
    showPathHints:
      typeof raw.showPathHints === 'boolean' ? raw.showPathHints : DEFAULT_SETTINGS.showPathHints,
    rules: {
      ...DEFAULT_RULES,
      ...(raw.rules && typeof raw.rules === 'object' ? raw.rules : {}),
    },
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await storageSet(SETTINGS_KEY, settings);
}

export async function loadStats(): Promise<LifetimeStats> {
  const raw = await storageGet<Partial<LifetimeStats> | null>(STATS_KEY, null);
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_STATS };
  }
  return {
    matchesPlayed: Number.isFinite(raw.matchesPlayed) ? Number(raw.matchesPlayed) : 0,
    matchesWon: Number.isFinite(raw.matchesWon) ? Number(raw.matchesWon) : 0,
    totalCaptures: Number.isFinite(raw.totalCaptures) ? Number(raw.totalCaptures) : 0,
    totalRolls: Number.isFinite(raw.totalRolls) ? Number(raw.totalRolls) : 0,
  };
}

export async function saveStats(stats: LifetimeStats): Promise<void> {
  await storageSet(STATS_KEY, stats);
}

export function vibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore
  }
}
