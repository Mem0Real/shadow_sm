import {
  SHADOW_OPEN_SESSIONS_KEY,
  SHADOW_CONTEXT_KEY,
  SHADOW_SESSION_INDEX_KEY,
  SHADOW_SETTINGS_KEY,
  SHADOW_TRACKED_WINDOWS_KEY,
} from '@/shared/constants';

export const createContextMenu = () => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: SHADOW_CONTEXT_KEY,
      title: 'Save Window',
      contexts: ['page'],
    });
  });
};

export const initializeStorage = async () => {
  const [sessionIndex, openSessions, settings, trackedWindows] = await Promise.all([
    chrome.storage.local.get(SHADOW_SESSION_INDEX_KEY),
    chrome.storage.local.get(SHADOW_OPEN_SESSIONS_KEY),
    chrome.storage.local.get(SHADOW_SETTINGS_KEY),
    chrome.storage.local.get(SHADOW_TRACKED_WINDOWS_KEY),
  ]);

  if (!openSessions[SHADOW_OPEN_SESSIONS_KEY]) {
    await chrome.storage.local.set({ [SHADOW_OPEN_SESSIONS_KEY]: [] });
  }

  if (!sessionIndex[SHADOW_SESSION_INDEX_KEY]) {
    await chrome.storage.local.set({ [SHADOW_SESSION_INDEX_KEY]: [] });
  }

  if (!trackedWindows[SHADOW_TRACKED_WINDOWS_KEY]) {
    await chrome.storage.local.set({ [SHADOW_TRACKED_WINDOWS_KEY]: [] });
  }

  if (!settings[SHADOW_SETTINGS_KEY]) {
    await chrome.storage.local.set({ [SHADOW_SETTINGS_KEY]: { skipDeleteConfirm: false } });
  }
};
