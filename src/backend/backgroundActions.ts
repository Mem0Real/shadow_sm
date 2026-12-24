import { changeSessionStatus, startTracking, stopTracking } from '@/backend/utils/trackingActions';
import {
  getSessionStorageKey,
  SHADOW_SESSION_INDEX_KEY,
  SHADOW_SESSIONS_KEY,
  SHADOW_SETTINGS_KEY,
} from '@/shared/constants';
import type { Session, Setting } from '@/shared/definitions';

// Serialize read-modify-write operations on session storage to prevent race conditions
let sessionLock: Promise<void> = Promise.resolve();

export const withSessionLock = async <T>(fn: () => Promise<T>): Promise<T> => {
  const prev = sessionLock;
  let release!: () => void;
  sessionLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
};

const migrateLegacySessionsIfNeeded = async (): Promise<string[]> => {
  const result = await chrome.storage.local.get([SHADOW_SESSION_INDEX_KEY, SHADOW_SESSIONS_KEY]);
  const existingIndex = result[SHADOW_SESSION_INDEX_KEY];

  if (Array.isArray(existingIndex)) {
    return existingIndex;
  }

  const legacySessions = result[SHADOW_SESSIONS_KEY];
  if (Array.isArray(legacySessions) && legacySessions.length > 0) {
    const validLegacy = (legacySessions as Session[]).filter((s) => s?.sessionId && s?.tabs?.length > 0);
    const index = validLegacy.map((s) => s.sessionId);
    const entries: Record<string, unknown> = { [SHADOW_SESSION_INDEX_KEY]: index };
    for (const session of validLegacy) {
      entries[getSessionStorageKey(session.sessionId)] = session;
    }
    await chrome.storage.local.set(entries);
    await chrome.storage.local.remove(SHADOW_SESSIONS_KEY);
    return index;
  }

  await chrome.storage.local.set({ [SHADOW_SESSION_INDEX_KEY]: [] });
  return [];
};

export const getBackgroundActions = () => {
  const fetchWindows = async () => {
    try {
      return await chrome.windows.getAll({ populate: true });
    } catch (error) {
      console.log('Error fetching windows: ', error);
      return [];
    }
  };

  const fetchSessionsRaw = async (): Promise<Session[]> => {
    const index = await migrateLegacySessionsIfNeeded();
    if (index.length === 0) return [];

    const keys = index.map(getSessionStorageKey);
    const stored = await chrome.storage.local.get(keys);

    const validSessions: Session[] = [];
    const validIndex: string[] = [];
    const invalidKeys: string[] = [];

    for (const id of index) {
      const key = getSessionStorageKey(id);
      const session = stored[key] as Session | undefined;
      if (session?.tabs && session.tabs.length > 0) {
        validSessions.push(session);
        validIndex.push(id);
      } else {
        invalidKeys.push(key);
      }
    }

    if (validIndex.length !== index.length) {
      await chrome.storage.local.set({ [SHADOW_SESSION_INDEX_KEY]: validIndex });
      if (invalidKeys.length > 0) {
        await chrome.storage.local.remove(invalidKeys);
      }
    }

    return validSessions;
  };

  const fetchSessions = async (): Promise<Session[]> => {
    try {
      return await fetchSessionsRaw();
    } catch (error) {
      console.log('Error fetching Sessions: ', error);
      return [];
    }
  };

  const saveSessions = async (sessions: Session[]) => {
    try {
      await withSessionLock(async () => {
        const prevIndex = await migrateLegacySessionsIfNeeded();
        const nextIndex = sessions.map((s) => s.sessionId);
        const nextSet = new Set(nextIndex);

        const entries: Record<string, unknown> = { [SHADOW_SESSION_INDEX_KEY]: nextIndex };
        for (const session of sessions) {
          entries[getSessionStorageKey(session.sessionId)] = session;
        }
        await chrome.storage.local.set(entries);

        const removedKeys = prevIndex.filter((id) => !nextSet.has(id)).map(getSessionStorageKey);
        if (removedKeys.length > 0) {
          await chrome.storage.local.remove(removedKeys);
        }
      });
    } catch (error) {
      console.log('Error saving session: ', error);
    }
  };

  const createSession = async (newSession: Session) => {
    try {
      await withSessionLock(async () => {
        const index = await migrateLegacySessionsIfNeeded();
        newSession.isOpen = true;
        const nextIndex = [newSession.sessionId, ...index.filter((id) => id !== newSession.sessionId)];

        await chrome.storage.local.set({
          [SHADOW_SESSION_INDEX_KEY]: nextIndex,
          [getSessionStorageKey(newSession.sessionId)]: newSession,
        });
      });

      await changeSessionStatus(newSession.sessionId, 'opened');
      await startTracking(newSession.windowId);
    } catch (error) {
      console.log('Error creating Session: ', error);
    }
  };

  const replaceSession = async (session: Session) => {
    try {
      await withSessionLock(async () => {
        const index = await migrateLegacySessionsIfNeeded();
        if (!index.includes(session.sessionId)) return;

        await chrome.storage.local.set({
          [getSessionStorageKey(session.sessionId)]: session,
        });
      });
    } catch (error) {
      console.log('Error updating session', error);
      throw error;
    }
  };

  const updateSession = async (sessionId: string, updates: Partial<Session>) => {
    try {
      await withSessionLock(async () => {
        const key = getSessionStorageKey(sessionId);
        const result = await chrome.storage.local.get(key);
        const existing = result[key] as Session | undefined;
        if (!existing) return;

        const updatedSession: Session = {
          ...existing,
          ...updates,
        };

        await chrome.storage.local.set({ [key]: updatedSession });
      });
    } catch (error) {
      console.log('Error updating session', error);
      throw error;
    }
  };

  const removeSession = async (sessionId: string): Promise<Session[]> => {
    let targetWindowId: number | undefined;
    const idStr = sessionId.toString();

    const updatedSessions = await withSessionLock(async () => {
      const index = await migrateLegacySessionsIfNeeded();
      const key = getSessionStorageKey(idStr);
      const targetRes = await chrome.storage.local.get(key);
      const target = targetRes[key] as Session | undefined;
      targetWindowId = target?.windowId;

      const nextIndex = index.filter((id) => id !== idStr);
      await chrome.storage.local.set({ [SHADOW_SESSION_INDEX_KEY]: nextIndex });
      await chrome.storage.local.remove(key);

      if (nextIndex.length === 0) return [];
      const remaining = await chrome.storage.local.get(nextIndex.map(getSessionStorageKey));
      return nextIndex
        .map((id) => remaining[getSessionStorageKey(id)] as Session | undefined)
        .filter((s): s is Session => Boolean(s?.tabs?.length));
    });

    if (targetWindowId && targetWindowId > 0) {
      await stopTracking(targetWindowId);
    }
    await changeSessionStatus(idStr, 'closed');

    return updatedSessions;
  };

  const getSettings = async (): Promise<Setting> => {
    try {
      const result = await chrome.storage.local.get(SHADOW_SETTINGS_KEY);
      const settings = result[SHADOW_SETTINGS_KEY] as Setting | undefined;
      return settings ?? { skipDeleteConfirm: false };
    } catch (error) {
      console.log('Error getting settings: ', error);
      return { skipDeleteConfirm: false };
    }
  };

  const setSettings = async (settings: Setting) => {
    try {
      await chrome.storage.local.set({ [SHADOW_SETTINGS_KEY]: settings });
    } catch (error) {
      console.log('Error saving settings: ', error);
    }
  };

  const getSession = async (sessionId: string): Promise<Session | null> => {
    await migrateLegacySessionsIfNeeded();
    const key = getSessionStorageKey(sessionId);
    const result = await chrome.storage.local.get(key);
    return (result[key] as Session | undefined) ?? null;
  };

  return {
    fetchWindows,
    fetchSessions,
    getSession,
    createSession,
    saveSessions,
    replaceSession,
    updateSession,
    removeSession,
    getSettings,
    setSettings,
  };
};
