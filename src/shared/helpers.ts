import { extractLazyTab, extractLazyTabs, extractTab, getTitle } from '@/backend/utils/backgroundHelpers';
import type { Session, Tab, WindowDef } from './definitions';

export const isValidTab = (tab: Tab | chrome.tabs.Tab) => {
  return Boolean(tab.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('about:'));
};

export const getHelpers = () => {

  const generateTitle = (entity: WindowDef | Session, type?: string, name?: string, force?: boolean) => {
    if (name) {
      entity.name = name;
      return name;
    }

    if (type === 'session') {
      entity.name = '◺_◿';
      return entity.name;
    } else if (force) {
      entity.name = '0_0';
      return entity.name;
    }

    const tabs = entity.tabs?.filter(isValidTab);

    if (tabs && tabs[0]?.title) {
      return tabs[0].title;
    }
  };

  const convertToWindow = (session: Session): WindowDef => {
    return {
      id: Number(session.sessionId),
      name: session.name,
      tabs: extractLazyTabs(session.tabs!),
    };
  };

  const filterUnsavedWindows = async (windows: WindowDef[], sessions: Session[]) => {
    const sessionWindowIds = new Set(sessions.map((session) => session.windowId).filter(Boolean));
    return windows.filter((window) => !sessionWindowIds.has(window.id));
  };

  const prepareForEditing = () => {
    const input = document.querySelector('#title') as HTMLInputElement;

    if (input) {
      input.focus();
      input.click();
      input.classList.add('editing');
    }
  };

  const focusWindow = async (windowId: number) => {
    if (!windowId) return;
    await chrome.windows.update(windowId, { focused: true });
  };

  const focusWindowIfOpen = async (windowId: number) => {
    if (!windowId || windowId < 0) return false;

    try {
      const isWindowOpened = await chrome.windows.get(windowId);
      if (isWindowOpened) {
        await chrome.windows.update(windowId, { focused: true });
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const updateSessionWindowId = (sessions: Session[], targetSessionId: string, newWindowId: number) => {
    return sessions.map((session) => {
      return session.sessionId === targetSessionId ? { ...session, windowId: newWindowId } : session;
    });
  };

  const removeTabs = async (tabs: Tab[] | chrome.tabs.Tab[]) => {
    const tabsToRemove = tabs
      .slice(1)
      .map((tab) => tab.id)
      .filter((id): id is number => id !== undefined);

    if (tabsToRemove.length > 0) {
      await chrome.tabs.remove(tabsToRemove);
    }
  };

  const getFaviconUrl = (realUrl: string) => {
    const url = new URL(chrome.runtime.getURL('_favicon/'));
    url.searchParams.set('pageUrl', realUrl);
    url.searchParams.set('size', '32');
    return url.toString();
  };

  const createLazyTab = async (windowId: number, tab: Tab) => {
    const { url, uuid, index, pinned } = tab;
    let { title } = tab;

    const extensionId = chrome.runtime.id;
    const encodedUrl = encodeURIComponent(url);

    if (!title) title = getTitle(url);
    const faviconUrl = getFaviconUrl(url);

    const placeholderUrl = `chrome-extension://${extensionId}/lazy.html#url=${encodedUrl}&title=${encodeURIComponent(
      title
    )}&faviconUrl=${encodeURIComponent(faviconUrl)}&uuid=${encodeURIComponent(uuid)}`;

    const lazyTab = await chrome.tabs.create({ windowId, url: placeholderUrl, active: false, index, pinned });
    if (!lazyTab) return null;

    return lazyTab;
  };

  const createEncodedTabs = async (sessionTabs: Tab[], windowId: number): Promise<Tab[]> => {
    const tabs: Tab[] = [];

    for (const tab of sessionTabs.slice(1)) {
      const createdTab = await createLazyTab(windowId, tab);
      if (!createdTab) continue;

      const tabData: Tab = {
        ...extractTab(tab),
        id: createdTab.id!,
        windowId,
      };

      tabs.push(tabData);
    }

    return tabs;
  };

  const generateProperTab = async (tab: chrome.tabs.Tab | Tab) => {
    const groups = await chrome.tabGroups.query({ windowId: tab.windowId });
    const group = groups.find((g) => g.id === tab.groupId);

    const tabData = extractLazyTab(tab);

    const enrichedTab: Tab = {
      ...tabData,
      groupTitle: group ? group.title : '',
      uuid: 'uuid' in tab ? tab.uuid : crypto.randomUUID(),
    };

    return enrichedTab;
  };

  const arraysEqual = (arr1: Record<string, unknown>[], arr2: Record<string, unknown>[]) => {
    if (arr1.length !== arr2.length) {
      return false;
    }

    for (let i = 0; i < arr1.length; i++) {
      const obj1 = arr1[i];
      const obj2 = arr2[i];

      for (const key in obj1) {
        if (obj1[key] !== obj2[key]) {
          return false;
        }
      }
      for (const key in obj2) {
        if (!(key in obj1)) {
          return false;
        }
      }
    }
    return true;
  };

  return {
    getTitle,
    isValidTab,
    convertToWindow,
    generateTitle,
    filterUnsavedWindows,
    prepareForEditing,
    focusWindow,
    focusWindowIfOpen,
    updateSessionWindowId,
    removeTabs,
    createEncodedTabs,
    createLazyTab,
    arraysEqual,
    generateProperTab,
  };
};
