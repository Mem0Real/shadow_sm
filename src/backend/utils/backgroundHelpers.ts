import type { Tab } from '@/shared/definitions';

export const getTitle = (rawTitle: string | undefined) => {
  if (!rawTitle || !rawTitle.trim().length) return '(◣_◢)';

  const words = rawTitle.trim().split(/\s+/);
  const title = words.slice(0, 9).join(' ');
  if (words.length > 9) {
    return title.charAt(0).toUpperCase() + title.slice(1);
  } else if (rawTitle.length > 50) {
    return title.charAt(0).toUpperCase() + title.slice(1, 50) + '...';
  } else {
    return rawTitle;
  }
};

export const extractTab = (tab: chrome.tabs.Tab | Tab, uuid?: string): Tab => {
  return {
    id: tab.id!,
    title: getTitle(tab.title),
    url: tab.url || '',
    index: tab.index!,
    favIconUrl: tab.favIconUrl || '',
    groupId: tab.groupId ?? -1,
    windowId: tab.windowId || 0,
    uuid: ('uuid' in tab && tab.uuid) || uuid || crypto.randomUUID(),
    pinned: tab.pinned || false,
  };
};

export const extractTabs = (tabs: chrome.tabs.Tab[] | Tab[]) => {
  const tabsArray: Tab[] = [];

  tabs.forEach((tab) => {
    tabsArray.push(extractTab(tab));
  });

  return tabsArray;
};

export const extractLazyTab = (tab: Tab | chrome.tabs.Tab): Tab => {
  try {
    const lazyPagePrefix = `chrome-extension://${chrome.runtime.id}/lazy.html`;

    if (tab.url && tab.url.startsWith(lazyPagePrefix)) {
      const lazyTab = extractTab(tab);

      const url = new URL(lazyTab.url);
      const hash = url.hash.substring(1);
      const params = new URLSearchParams(hash);

      const encodedRealUrl = params.get('url');
      const encodedUUID = params.get('uuid');

      if (encodedRealUrl) {
        const realUrl = decodeURIComponent(encodedRealUrl);
        const uuid = encodedUUID ? decodeURIComponent(encodedUUID) : lazyTab.uuid;

        lazyTab.url = realUrl;
        lazyTab.favIconUrl = params.get('faviconUrl') || '';
        lazyTab.title = params.get('title') || getTitle(realUrl);
        lazyTab.uuid = uuid;

        return lazyTab;
      }
      return lazyTab;
    }
    return extractTab(tab);
  } catch (error) {
    console.error('Error extracting lazytab:', error);
    return extractTab(tab);
  }
};

export const extractLazyTabs = (tabs: Tab[] | chrome.tabs.Tab[]) => {
  const tempTab: Tab[] = [];

  tabs.forEach((tab) => {
    tempTab.push(extractLazyTab(tab));
  });

  return tempTab;
};

// Helper to schedule at midnight
export const getNextMidnight = (): number => {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  return midnight.getTime();
};

export const debounce = <T extends (...args: never[]) => void>(fn: T, delay: number) => {
  let timeout: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), delay);
  };
};
