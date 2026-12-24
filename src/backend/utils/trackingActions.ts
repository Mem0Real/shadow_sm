import { SHADOW_OPEN_SESSIONS_KEY, SHADOW_TRACKED_WINDOWS_KEY } from '@/shared/constants';

let trackedWindowsCache: Set<number> | null = null;
let hydrationPromise: Promise<Set<number>> | null = null;
const ignoredWindows = new Set<number>();

// Serialize open-sessions storage updates to avoid read-modify-write races
let openSessionsLock: Promise<void> = Promise.resolve();
const withOpenSessionsLock = async <T>(fn: () => Promise<T>): Promise<T> => {
  const prev = openSessionsLock;
  let release!: () => void;
  openSessionsLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
};

const ensureHydrated = async (): Promise<Set<number>> => {
  if (trackedWindowsCache) return trackedWindowsCache;
  if (!hydrationPromise) {
    hydrationPromise = chrome.storage.local
      .get(SHADOW_TRACKED_WINDOWS_KEY)
      .then((result) => {
        const ids: number[] = Array.isArray(result[SHADOW_TRACKED_WINDOWS_KEY])
          ? result[SHADOW_TRACKED_WINDOWS_KEY]
          : [];
        trackedWindowsCache = new Set(ids);
        return trackedWindowsCache;
      })
      .finally(() => {
        hydrationPromise = null;
      });
  }
  return hydrationPromise;
};

const persistTrackedWindows = async (set: Set<number>): Promise<void> => {
  await chrome.storage.local.set({ [SHADOW_TRACKED_WINDOWS_KEY]: Array.from(set) });
};

export const getTracking = async (): Promise<number[]> => {
  const set = await ensureHydrated();
  return Array.from(set);
};

export const isTracking = async (windowId: number): Promise<boolean> => {
  if (!windowId || windowId < 0) return false;
  const set = await ensureHydrated();
  return set.has(windowId);
};

export const startTracking = async (windowId: number): Promise<void> => {
  if (!windowId || windowId < 0) return;
  const set = await ensureHydrated();
  if (!set.has(windowId)) {
    set.add(windowId);
    await persistTrackedWindows(set);
  }
};

export const stopTracking = async (windowId: number): Promise<void> => {
  if (!windowId || windowId < 0) return;
  const set = await ensureHydrated();
  if (set.delete(windowId)) {
    await persistTrackedWindows(set);
  }
};

export const isIgnored = (windowId?: number): boolean => {
  if (windowId === undefined) return ignoredWindows.size > 0;
  return ignoredWindows.has(windowId);
};

export const setIgnored = (windowId: number, value: boolean): void => {
  if (value) {
    ignoredWindows.add(windowId);
  } else {
    ignoredWindows.delete(windowId);
  }
};

export const getOpenSessions = async (): Promise<string[]> => {
  const result = await chrome.storage.local.get(SHADOW_OPEN_SESSIONS_KEY);
  const openSessions = result[SHADOW_OPEN_SESSIONS_KEY];
  return Array.isArray(openSessions) ? openSessions : [];
};

export const isSessionOpen = async (sessionId: string, openSessions?: string[]): Promise<boolean> => {
  const list = openSessions?.length ? openSessions : await getOpenSessions();
  return list.includes(sessionId);
};

export const saveOpenSessions = async (openSessions: string[]): Promise<void> => {
  await chrome.storage.local.set({ [SHADOW_OPEN_SESSIONS_KEY]: openSessions });
};

export const changeSessionStatus = async (sessionId: string, newStatus: 'opened' | 'closed'): Promise<void> => {
  await withOpenSessionsLock(async () => {
    const openSessions = await getOpenSessions();

    if (newStatus === 'opened') {
      if (!openSessions.includes(sessionId)) {
        await saveOpenSessions([...openSessions, sessionId]);
      }
    } else if (newStatus === 'closed') {
      const updatedOpenSessions = openSessions.filter((sId: string) => sId !== sessionId);
      if (updatedOpenSessions.length !== openSessions.length) {
        await saveOpenSessions(updatedOpenSessions);
      }
    }
  });
};
