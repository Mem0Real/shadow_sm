import { createRequestHandler } from '@/backend/requestHandler';
import { SHADOW_CONTEXT_KEY, PREPARE_FOR_EDITING } from '../shared/constants';
import {
  cancelPendingSync,
  debouncedSync,
  groupDebouncedSync,
  handleGroupDetach,
  handleGroupUpdate,
  handleTabActivate,
  handleTabCreate,
  handleTabUpdate,
  isWindowClosing,
  markWindowClosing,
} from '@/backend/utils/tabManager';
import { isIgnored, isTracking, stopTracking } from '@/backend/utils/trackingActions';
import { handleCommand, sendToFront } from '@/backend/utils/sendToFrontend';
import { getNextMidnight } from '@/backend/utils/backgroundHelpers';
import { getBackgroundActions } from '@/backend/backgroundActions';
import { createBackup } from '@/frontend/utils/sessionBackup';
import { createContextMenu, initializeStorage } from '@/backend/utils/installActions';
import { handleSessionClose, handleSessionRecovery } from '@/backend/utils/sessionManager';

const { handleMessage } = createRequestHandler();
const { fetchSessions } = getBackgroundActions();

const tabUpdateTimers = new Map<number, ReturnType<typeof setTimeout>>();
const tabActivateTimers = new Map<number, ReturnType<typeof setTimeout>>();
const groupUpdateTimers = new Map<number, ReturnType<typeof setTimeout>>();
const groupDetachTimers = new Map<number, ReturnType<typeof setTimeout>>();

const schedulePerKey = <T>(
  map: Map<number, ReturnType<typeof setTimeout>>,
  key: number,
  delay: number,
  fn: (arg: T) => void | Promise<void>,
  arg: T
) => {
  const existing = map.get(key);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    map.delete(key);
    void fn(arg);
  }, delay);
  map.set(key, timer);
};

const handlePageOnClick = async (tab?: chrome.tabs.Tab) => {
  if (!tab?.windowId) return;
  await chrome.action.openPopup({ windowId: tab.windowId }).catch(() => {});
  setTimeout(() => sendToFront({ message: PREPARE_FOR_EDITING }), 150);
};

// On new install / update
chrome.runtime.onInstalled.addListener(async () => {
  createContextMenu();
  await initializeStorage();
});

// On browser startup
chrome.runtime.onStartup.addListener(async () => {
  try {
    await chrome.storage.local.set({ recoveryComplete: false });
    await handleSessionRecovery();
    await chrome.storage.local.set({ recoveryComplete: true });

    chrome.alarms.create('daily-backup', {
      when: getNextMidnight(),
      periodInMinutes: 1440,
    });
  } catch (error) {
    console.error('Recovery failed: ', error);
    await chrome.storage.local.set({ recoveryComplete: true });
  }
});

// Handle alarms
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'daily-backup') {
    try {
      const sessions = await fetchSessions();
      await createBackup(sessions);
    } catch (error) {
      console.error('Error creating daily backup:', error);
    }
  }
});

// Context menu
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === SHADOW_CONTEXT_KEY) {
    void handlePageOnClick(tab);
  }
});

chrome.commands.onCommand.addListener(handleCommand);

// Message handler
chrome.runtime.onMessage.addListener((request, _, sendResponse) => {
  void handleMessage(request, sendResponse);
  return true;
});

// Window removal: mark closing and cancel any pending tab/group sync immediately
chrome.windows.onRemoved.addListener(async (windowId) => {
  markWindowClosing(windowId);
  cancelPendingSync(windowId);

  if (!(await isTracking(windowId))) return;

  await stopTracking(windowId);
  await handleSessionClose(windowId);
});

chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  if (isWindowClosing(windowId) || isIgnored(windowId)) return;
  if (!(await isTracking(windowId))) return;

  schedulePerKey(tabActivateTimers, windowId, 600, ({ tId, wId }) => handleTabActivate(tId, wId), {
    tId: tabId,
    wId: windowId,
  });
});

chrome.tabs.onCreated.addListener(async (tab) => {
  if (!tab.windowId || isWindowClosing(tab.windowId) || isIgnored(tab.windowId)) return;
  if (!(await isTracking(tab.windowId))) return;

  await handleTabCreate(tab);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!tab.windowId || isWindowClosing(tab.windowId) || isIgnored(tab.windowId)) return;
  if (!(await isTracking(tab.windowId))) return;

  if (
    changeInfo.url !== undefined ||
    changeInfo.status === 'loading' ||
    changeInfo.status === 'complete' ||
    changeInfo.title !== undefined ||
    changeInfo.pinned !== undefined
  ) {
    schedulePerKey(tabUpdateTimers, tabId, 150, handleTabUpdate, tab);
    return;
  }

  if (changeInfo.groupId !== undefined) {
    schedulePerKey(groupUpdateTimers, tab.windowId, 300, handleGroupUpdate, tab);
  }
});

chrome.tabs.onRemoved.addListener(async (tabId, { windowId, isWindowClosing: windowClosing }) => {
  // When a window is closed, Chrome fires onRemoved for each tab with isWindowClosing: true.
  // Never sync/remove tabs from the saved session when the whole window is closing!
  if (windowClosing || isWindowClosing(windowId)) {
    markWindowClosing(windowId);
    cancelPendingSync(windowId);
    const pendingTabTimer = tabUpdateTimers.get(tabId);
    if (pendingTabTimer) {
      clearTimeout(pendingTabTimer);
      tabUpdateTimers.delete(tabId);
    }
    return;
  }

  if (!(await isTracking(windowId))) return;
  if (isIgnored(windowId)) return;

  debouncedSync(windowId);
});

chrome.tabs.onMoved.addListener(async (_, { windowId }) => {
  if (isWindowClosing(windowId) || isIgnored(windowId)) return;
  if (!(await isTracking(windowId))) return;

  debouncedSync(windowId);
});

chrome.tabs.onAttached.addListener(async (_, { newWindowId }) => {
  if (isWindowClosing(newWindowId) || isIgnored(newWindowId)) return;
  if (!(await isTracking(newWindowId))) return;

  debouncedSync(newWindowId);
});

chrome.tabs.onDetached.addListener(async (_, { oldWindowId }) => {
  if (isWindowClosing(oldWindowId) || isIgnored(oldWindowId)) return;
  if (!(await isTracking(oldWindowId))) return;

  debouncedSync(oldWindowId);
});

// Tab Groups
chrome.tabGroups.onUpdated.addListener(async (group) => {
  if (isWindowClosing(group.windowId) || isIgnored(group.windowId)) return;
  if (!(await isTracking(group.windowId))) return;

  groupDebouncedSync(group.windowId);
});

chrome.tabGroups.onMoved.addListener(async (group) => {
  if (isWindowClosing(group.windowId) || isIgnored(group.windowId)) return;
  if (!(await isTracking(group.windowId))) return;

  groupDebouncedSync(group.windowId);
});

chrome.tabGroups.onRemoved.addListener(async (group) => {
  if (isWindowClosing(group.windowId) || isIgnored(group.windowId)) return;
  if (!(await isTracking(group.windowId))) return;

  schedulePerKey(groupDetachTimers, group.id, 300, handleGroupDetach, group);
});
