import { extractLazyTabs } from '@/backend/utils/backgroundHelpers';
import type { Session, Tab, WindowDef } from '@/shared/definitions';

import { getHelpers } from '@/shared/helpers';

export const getTabActions = () => {
  const { isValidTab } = getHelpers();

  const getEnrichedTabs = async (windowId: number, tabs?: Tab[] | chrome.tabs.Tab[] | undefined) => {
    if (!tabs || !tabs.length) tabs = await chrome.tabs.query({ windowId });
    const tabData = extractLazyTabs(tabs);

    const groups = await chrome.tabGroups.query({ windowId });

    const enrichedTabs = tabData.map((tab: Tab) => {
      const group = groups.find((g) => g.id === tab.groupId);
      return {
        ...tab,
        groupTitle: group?.title || '',
      };
    });

    return { enrichedTabs, groups };
  };

  const focusTab = async (tabId: number) => {
    await chrome.tabs.update(tabId, { active: true });
  };

  const waitForTab = async (tabId: number, retries = 10, delay = 300) => {
    for (let i = 0; i < retries; i++) {
      try {
        const tab = await chrome.tabs.get(tabId);
        if (tab) {
          return tab;
        }
      } catch {
        // Tab does not exist yet, wait and try again
      }
      await new Promise((res) => setTimeout(res, delay));
    }
    throw new Error('Tab not found after waiting');
  };

  const handleClose = async (tabId: number) => {
    await chrome.tabs.remove(tabId);
  };

  const extractRealUrlFromTab = (tab: chrome.tabs.Tab): string => {
    try {
      const lazyPagePrefix = `chrome-extension://${chrome.runtime.id}/lazy.html`;
      if (tab.url && tab.url.startsWith(lazyPagePrefix)) {
        const url = new URL(tab.url);
        const hash = url.hash.substring(1);
        const params = new URLSearchParams(hash);
        const encodedRealUrl = params.get('url');
        if (encodedRealUrl) {
          return decodeURIComponent(encodedRealUrl);
        }
      }
      return tab.url || '';
    } catch (error) {
      console.error('Error extracting real URL:', error);
      return tab.url || '';
    }
  };

  const extractUuidFromTab = (tab: chrome.tabs.Tab): string | undefined => {
    try {
      const lazyPagePrefix = `chrome-extension://${chrome.runtime.id}/lazy.html`;
      if (tab.url && tab.url.startsWith(lazyPagePrefix)) {
        const url = new URL(tab.url);
        const hash = url.hash.substring(1);
        const params = new URLSearchParams(hash);
        const encodedUUID = params.get('uuid');
        if (encodedUUID) {
          return decodeURIComponent(encodedUUID);
        }
      }
      return undefined;
    } catch (error) {
      console.error('Error extracting UUID:', error);
      return undefined;
    }
  };

  const restoreGrouping = async (session: Session, savedTabs: Tab[]) => {
    const { windowId, groups } = session;
    if (!groups || groups.length === 0 || !windowId) {
      return;
    }

    const newTabs = await chrome.tabs.query({ windowId });

    if (newTabs.length !== savedTabs.length) {
      console.warn('Tab count mismatch during group restoration', {
        newTabsCount: newTabs.length,
        savedTabsCount: savedTabs.length,
      });
      return;
    }

    const sortedSavedTabs = [...savedTabs].sort((a, b) => a.index - b.index);
    const sortedNewTabs = [...newTabs].sort((a, b) => a.index - b.index);

    const tabIdMap: Record<number, number> = {};
    sortedSavedTabs.forEach((savedTab, i) => {
      const newTab = sortedNewTabs[i];
      const newTabRealUrl = extractRealUrlFromTab(newTab);
      const newTabUuid = extractUuidFromTab(newTab);
      if (
        newTab &&
        (savedTab.uuid === newTabUuid || savedTab.url === newTabRealUrl || savedTab.index === newTab.index)
      ) {
        tabIdMap[savedTab.id] = newTab.id!;
      }
    });

    for (const savedGroup of groups) {
      const tabIdsInGroup = sortedSavedTabs
        .filter((tab) => tab.groupId === savedGroup.id)
        .map((tab) => tabIdMap[tab.id])
        .filter((id): id is number => id !== undefined);

      if (tabIdsInGroup.length > 0) {
        try {
          const nonEmptyTabIds = tabIdsInGroup as [number, ...number[]];
          const newGroupId = await chrome.tabs.group({
            tabIds: nonEmptyTabIds,
            createProperties: { windowId },
          });

          await chrome.tabGroups.update(newGroupId, {
            title: savedGroup.title || '',
            collapsed: savedGroup.collapsed,
            ...(savedGroup.color ? { color: savedGroup.color } : {}),
          });
        } catch (error) {
          console.error(`Error restoring group ${savedGroup.title}:`, error);
        }
      }
    }
  };

  const checkTabsValidity = (window: WindowDef | Session | null | undefined) => {
    if (!window) {
      return false;
    }

    const tabs = window.tabs?.filter(isValidTab);
    return Boolean(tabs && tabs.length > 0);
  };

  return {
    focusTab,
    waitForTab,
    handleClose,
    restoreGrouping,
    getEnrichedTabs,
    checkTabsValidity,
    extractUuidFromTab,
  };
};
