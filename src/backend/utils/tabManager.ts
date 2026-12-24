import type { Group, Session, Tab } from '@/shared/definitions';

import { getBackgroundActions, withSessionLock } from '@/backend/backgroundActions';
import { extractLazyTabs, extractTab } from '@/backend/utils/backgroundHelpers';
import { isIgnored, isTracking } from '@/backend/utils/trackingActions';
import { getHelpers } from '@/shared/helpers';
import { getSessionStorageKey } from '@/shared/constants';

const { fetchSessions, replaceSession } = getBackgroundActions();
const { generateProperTab, isValidTab } = getHelpers();

const syncDelays = new Map<number, ReturnType<typeof setTimeout>>();
const closingWindows = new Set<number>();

export const markWindowClosing = (windowId: number) => {
  closingWindows.add(windowId);
  setTimeout(() => closingWindows.delete(windowId), 3000);
};

export const isWindowClosing = (windowId: number): boolean => {
  return closingWindows.has(windowId);
};

export const cancelPendingSync = (windowId: number) => {
  const existing = syncDelays.get(windowId);
  if (existing) {
    clearTimeout(existing);
    syncDelays.delete(windowId);
  }
};

const mergeSessionTabs = (
  chromeTabs: chrome.tabs.Tab[],
  existingTabs: Tab[],
  groups: chrome.tabGroups.TabGroup[]
): Tab[] => {
  const existingById = new Map(existingTabs.map((t) => [t.id, t]));
  const extractedTabs = extractLazyTabs(chromeTabs);

  return extractedTabs.map((tab: Tab, index: number) => {
    const prev = existingById.get(tab.id);
    const group = groups.find((g) => g.id === tab.groupId);
    return {
      ...tab,
      index,
      uuid: prev?.uuid || tab.uuid,
      groupTitle: group?.title || '',
    };
  });
};

export const handleTabCreate = async (rawTab: chrome.tabs.Tab) => {
  if (!rawTab.id || !rawTab.windowId || !isValidTab(rawTab)) return;
  if (isWindowClosing(rawTab.windowId) || isIgnored(rawTab.windowId)) return;
  if (!(await isTracking(rawTab.windowId))) return;

  const tab = extractTab(rawTab);

  await withSessionLock(async () => {
    const sessions = await fetchSessions();
    const session = sessions.find((s: Session) => s.windowId === tab.windowId);
    if (!session) return;

    const existing = session.tabs || [];
    const alreadyExists = existing.some((t: Tab) => t.id === tab.id || t.uuid === tab.uuid);
    if (alreadyExists) return;

    const updatedSession: Session = {
      ...session,
      tabs: [
        ...existing,
        {
          ...tab,
          uuid: tab.uuid || crypto.randomUUID(),
        },
      ],
    };

    await chrome.storage.local.set({ [getSessionStorageKey(session.sessionId)]: updatedSession });
  });
};

export const handleTabUpdate = async (rawTab: chrome.tabs.Tab) => {
  if (!rawTab.id || !rawTab.windowId) return;
  if (isWindowClosing(rawTab.windowId) || isIgnored(rawTab.windowId)) return;
  if (!(await isTracking(rawTab.windowId))) return;

  const tab = await generateProperTab(rawTab);

  await withSessionLock(async () => {
    const sessions = await fetchSessions();
    const session = sessions.find((s: Session) => s.windowId === tab.windowId);
    if (!session) return;

    const previousTab = session.tabs.find((t: Tab) => t.id === tab.id || t.uuid === tab.uuid);
    const mergedTab: Tab = {
      ...tab,
      uuid: previousTab?.uuid || tab.uuid,
    };

    const updatedTabs = previousTab
      ? session.tabs.map((t: Tab) => (t.id === tab.id || t.uuid === tab.uuid ? mergedTab : t))
      : [...session.tabs, mergedTab];

    await chrome.storage.local.set({
      [getSessionStorageKey(session.sessionId)]: { ...session, tabs: updatedTabs },
    });
  });
};

export const handleTabActivate = async (tabId: number, windowId: number) => {
  try {
    if (isWindowClosing(windowId) || !(await isTracking(windowId))) return;

    const tabs = await chrome.tabs.query({ windowId, active: true });
    if (!tabs.length || tabs[0].id !== tabId) {
      return;
    }

    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return;

    const lazyPagePrefix = `chrome-extension://${chrome.runtime.id}/lazy.html`;

    if (tab.url && tab.url.startsWith(lazyPagePrefix)) {
      const url = new URL(tab.url);
      const hash = url.hash.substring(1);
      const params = new URLSearchParams(hash);

      const encodedRealUrl = params.get('url');
      const encodedUUID = params.get('uuid');

      if (encodedRealUrl) {
        const realUrl = decodeURIComponent(encodedRealUrl);
        const uuid = encodedUUID ? decodeURIComponent(encodedUUID) : undefined;

        try {
          const preUpdateTab = await chrome.tabs.get(tabId);
          if (!preUpdateTab || preUpdateTab.url !== tab.url) {
            return;
          }

          const activeTab = await chrome.tabs.update(tabId, { url: realUrl });
          if (!activeTab) return;

          const sessions = await fetchSessions();
          const currentSession = sessions.find((s: Session) => s.windowId === windowId);
          if (!currentSession) return;

          const storedTabEquivalent = currentSession.tabs.find(
            (t: Tab) => (uuid && t.uuid === uuid) || t.id === tabId
          );
          if (!storedTabEquivalent) return;

          const updatedTab: Tab = {
            ...storedTabEquivalent,
            id: activeTab.id!,
            url: realUrl,
          };

          const updatedTabs = currentSession.tabs.map((t: Tab) =>
            t.uuid === storedTabEquivalent.uuid ? updatedTab : t
          );

          await replaceSession({
            ...currentSession,
            tabs: updatedTabs,
          });
        } catch (updateError: unknown) {
          const msg = updateError instanceof Error ? updateError.message : '';
          if (!msg.includes('No tab with id')) {
            console.error('Error updating tab:', updateError);
          }
        }
      }
    }
  } catch (getError: unknown) {
    const msg = getError instanceof Error ? getError.message : '';
    if (!msg.includes('No tab with id')) {
      console.error('Error in activation handler:', getError);
    }
  }
};

const syncWindowSession = async (windowId: number) => {
  if (isWindowClosing(windowId) || isIgnored(windowId) || !(await isTracking(windowId))) {
    return;
  }

  let chromeTabs: chrome.tabs.Tab[];
  let liveGroups: chrome.tabGroups.TabGroup[];

  try {
    [chromeTabs, liveGroups] = await Promise.all([
      chrome.tabs.query({ windowId }),
      chrome.tabGroups.query({ windowId }),
    ]);
  } catch (queryError: unknown) {
    const msg = queryError instanceof Error ? queryError.message : '';
    if (msg.includes('No tab with id') || msg.includes('Invalid window') || msg.includes('No window with id')) {
      return;
    }
    throw queryError;
  }

  if (!chromeTabs || chromeTabs.length === 0) return;

  if (isWindowClosing(windowId) || isIgnored(windowId) || !(await isTracking(windowId))) {
    return;
  }

  const sessions = await fetchSessions();
  const currentSession = sessions.find((s: Session) => s.windowId === windowId);
  if (!currentSession) return;

  const updatedTabs = mergeSessionTabs(chromeTabs, currentSession.tabs, liveGroups);
  const updatedGroups: Group[] = liveGroups.map((g) => ({
    id: g.id,
    title: g.title || '',
    collapsed: g.collapsed,
    color: g.color,
  }));

  if (
    JSON.stringify(currentSession.tabs) !== JSON.stringify(updatedTabs) ||
    JSON.stringify(currentSession.groups) !== JSON.stringify(updatedGroups)
  ) {
    await replaceSession({
      ...currentSession,
      tabs: updatedTabs,
      groups: updatedGroups,
    });
  }
};

export const debouncedSync = (windowId: number, delay = 300) => {
  if (isWindowClosing(windowId) || isIgnored(windowId)) return;

  cancelPendingSync(windowId);

  const timeout = setTimeout(async () => {
    syncDelays.delete(windowId);
    try {
      await syncWindowSession(windowId);
    } catch (error) {
      console.error(`Error syncing session for window ${windowId}:`, error);
    }
  }, delay);

  syncDelays.set(windowId, timeout);
};

export const groupDebouncedSync = (windowId: number) => {
  debouncedSync(windowId, 500);
};

export const handleGroupUpdate = async (tab: chrome.tabs.Tab) => {
  if (!tab.windowId || isWindowClosing(tab.windowId) || isIgnored(tab.windowId)) return;
  if (!(await isTracking(tab.windowId))) return;

  try {
    const sessions = await fetchSessions();
    const currentSession = sessions.find((s: Session) => s.windowId === tab.windowId);
    if (!currentSession) return;

    const currentTab = currentSession.tabs.find((t: Tab) => t.id === tab.id);
    if (!currentTab || tab.groupId !== currentTab.groupId) {
      groupDebouncedSync(tab.windowId);
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';
    if (!msg.includes('No tab with id')) {
      console.error('Error in handleGroupUpdate:', error);
    }
  }
};

export const handleGroupDetach = async (group: chrome.tabGroups.TabGroup) => {
  if (isWindowClosing(group.windowId) || isIgnored(group.windowId)) return;
  if (!(await isTracking(group.windowId))) return;

  await withSessionLock(async () => {
    const sessions = await fetchSessions();
    const session = sessions.find((s: Session) => s.windowId === group.windowId);
    if (!session) return;

    const updatedGroups = session.groups.filter((g) => g.id !== group.id);
    if (updatedGroups.length === session.groups.length) return;

    await chrome.storage.local.set({
      [getSessionStorageKey(session.sessionId)]: { ...session, groups: updatedGroups },
    });
  });
};
