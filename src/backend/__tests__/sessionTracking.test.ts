import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, Tab } from '@/shared/definitions';
import {
  getSessionStorageKey,
  SHADOW_OPEN_SESSIONS_KEY,
  SHADOW_SESSION_INDEX_KEY,
  SHADOW_SESSIONS_KEY,
} from '@/shared/constants';

type StorageStore = Record<string, unknown>;

function createChromeMock() {
  const store: StorageStore = {};
  const tabsByWindow = new Map<number, chrome.tabs.Tab[]>();
  const groupsByWindow = new Map<number, chrome.tabGroups.TabGroup[]>();
  let nextTabId = 500;
  let nextGroupId = 900;

  const chromeMock = {
    runtime: {
      id: 'test-extension-id',
      getURL: (path: string) => `chrome-extension://test-extension-id/${path}`,
    },
    storage: {
      local: {
        get: vi.fn(async (keys?: string | string[] | null) => {
          if (!keys) return { ...store };
          const keyList = Array.isArray(keys) ? keys : [keys];
          const out: StorageStore = {};
          for (const k of keyList) {
            if (k in store) out[k] = structuredClone(store[k]);
          }
          return out;
        }),
        set: vi.fn(async (items: StorageStore) => {
          for (const [k, v] of Object.entries(items)) {
            store[k] = structuredClone(v);
          }
        }),
        remove: vi.fn(async (keys: string | string[]) => {
          const keyList = Array.isArray(keys) ? keys : [keys];
          for (const k of keyList) {
            delete store[k];
          }
        }),
      },
    },
    tabs: {
      query: vi.fn(async ({ windowId }: { windowId: number }) => {
        return structuredClone(tabsByWindow.get(windowId) || []);
      }),
      get: vi.fn(async (tabId: number) => {
        for (const tabs of tabsByWindow.values()) {
          const found = tabs.find((t) => t.id === tabId);
          if (found) return structuredClone(found);
        }
        throw new Error(`No tab with id: ${tabId}`);
      }),
      create: vi.fn(async (opts: chrome.tabs.CreateProperties) => {
        const winId = opts.windowId ?? 1;
        const tab: chrome.tabs.Tab = {
          id: nextTabId++,
          index: opts.index ?? 0,
          windowId: winId,
          url: opts.url,
          title: 'Lazy Tab',
          pinned: Boolean(opts.pinned),
          active: Boolean(opts.active),
          highlighted: false,
          incognito: false,
          selected: false,
          discarded: false,
          autoDiscardable: true,
          groupId: -1,
          frozen: false,
        };
        const existing = tabsByWindow.get(winId) || [];
        existing.push(tab);
        tabsByWindow.set(winId, existing);
        return structuredClone(tab);
      }),
      update: vi.fn(async (tabId: number, props: chrome.tabs.UpdateProperties) => {
        for (const [winId, tabs] of tabsByWindow.entries()) {
          const idx = tabs.findIndex((t) => t.id === tabId);
          if (idx !== -1) {
            tabs[idx] = { ...tabs[idx], ...props };
            tabsByWindow.set(winId, tabs);
            return structuredClone(tabs[idx]);
          }
        }
        return undefined;
      }),
      remove: vi.fn(async (tabIds: number | number[]) => {
        const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
        for (const [winId, tabs] of tabsByWindow.entries()) {
          tabsByWindow.set(
            winId,
            tabs.filter((t) => !ids.includes(t.id!))
          );
        }
      }),
      group: vi.fn(async ({ tabIds, createProperties }: { tabIds: number[]; createProperties?: { windowId?: number } }) => {
        const winId = createProperties?.windowId ?? 1;
        const groupId = nextGroupId++;
        const groups = groupsByWindow.get(winId) || [];
        groups.push({ id: groupId, windowId: winId, collapsed: false, title: '', color: 'grey', shared: false });
        groupsByWindow.set(winId, groups);

        const tabs = tabsByWindow.get(winId) || [];
        for (const t of tabs) {
          if (tabIds.includes(t.id!)) t.groupId = groupId;
        }
        return groupId;
      }),
    },
    tabGroups: {
      query: vi.fn(async ({ windowId }: { windowId: number }) => {
        return structuredClone(groupsByWindow.get(windowId) || []);
      }),
      update: vi.fn(async (groupId: number, props: chrome.tabGroups.UpdateProperties) => {
        for (const [winId, groups] of groupsByWindow.entries()) {
          const idx = groups.findIndex((g) => g.id === groupId);
          if (idx !== -1) {
            groups[idx] = { ...groups[idx], ...props };
            groupsByWindow.set(winId, groups);
            return structuredClone(groups[idx]);
          }
        }
        return undefined;
      }),
    },
    windows: {
      create: vi.fn(async ({ url, focused }: { url?: string; focused?: boolean }) => {
        const winId = 777;
        const firstTab: chrome.tabs.Tab = {
          id: nextTabId++,
          index: 0,
          windowId: winId,
          url,
          title: 'First',
          pinned: false,
          active: true,
          highlighted: true,
          incognito: false,
          selected: true,
          discarded: false,
          autoDiscardable: true,
          groupId: -1,
          frozen: false,
        };
        tabsByWindow.set(winId, [firstTab]);
        return {
          id: winId,
          focused: Boolean(focused),
          alwaysOnTop: false,
          incognito: false,
          tabs: [structuredClone(firstTab)],
        } as chrome.windows.Window;
      }),
    },
  };

  return { chromeMock, store, tabsByWindow, groupsByWindow };
}

const makeTab = (overrides: Partial<Tab> = {}): Tab => ({
  id: 1,
  title: 'Page 1',
  url: 'https://example.com/reading/1.html',
  index: 0,
  favIconUrl: '',
  groupId: -1,
  windowId: 10,
  uuid: 'uuid-1',
  pinned: false,
  ...overrides,
});

const makeSession = (overrides: Partial<Session> = {}): Session => ({
  sessionId: 'sess-1',
  name: 'Reading',
  windowId: 10,
  isOpen: true,
  tabs: [makeTab()],
  groups: [],
  ...overrides,
});

describe('Shadow Session Manager backend', () => {
  let env: ReturnType<typeof createChromeMock>;

  beforeEach(() => {
    vi.resetModules();
    vi.useRealTimers();
    env = createChromeMock();
    (globalThis as unknown as { chrome: unknown }).chrome = env.chromeMock;
  });

  it('migrates legacy SHADOW_SESSIONS_KEY array to split index + per-session keys', async () => {
    const legacySession = makeSession({ sessionId: 'legacy-1' });
    env.store[SHADOW_SESSIONS_KEY] = [legacySession];

    const { getBackgroundActions } = await import('@/backend/backgroundActions');
    const { fetchSessions, getSession } = getBackgroundActions();

    const sessions = await fetchSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].sessionId).toBe('legacy-1');
    expect(env.store[SHADOW_SESSION_INDEX_KEY]).toEqual(['legacy-1']);
    expect(env.store[getSessionStorageKey('legacy-1')]).toEqual(legacySession);
    expect(env.store[SHADOW_SESSIONS_KEY]).toBeUndefined();

    const single = await getSession('legacy-1');
    expect(single?.name).toBe('Reading');
  });

  it('preserves saved tabs when window is closing (cancelPendingSync + markWindowClosing + handleSessionClose)', async () => {
    vi.useFakeTimers();
    const session = makeSession({
      sessionId: 'sess-close',
      windowId: 10,
      tabs: [
        makeTab({ id: 101, index: 0, url: 'https://a.com', uuid: 'u1' }),
        makeTab({ id: 102, index: 1, url: 'https://b.com', uuid: 'u2' }),
      ],
    });
    env.store[SHADOW_SESSION_INDEX_KEY] = ['sess-close'];
    env.store[getSessionStorageKey('sess-close')] = session;
    env.store[SHADOW_OPEN_SESSIONS_KEY] = ['sess-close'];

    const { startTracking, stopTracking } = await import('@/backend/utils/trackingActions');
    const { debouncedSync, markWindowClosing, cancelPendingSync } = await import('@/backend/utils/tabManager');
    const { handleSessionClose } = await import('@/backend/utils/sessionManager');
    const { getBackgroundActions } = await import('@/backend/backgroundActions');

    await startTracking(10);
    // Simulate a tab removal scheduling debouncedSync right before window closes
    env.tabsByWindow.set(10, []);
    debouncedSync(10);

    // Window close fires: mark closing, cancel pending sync, stop tracking, close session
    markWindowClosing(10);
    cancelPendingSync(10);
    await stopTracking(10);
    await handleSessionClose(10);

    await vi.advanceTimersByTimeAsync(1000);

    const saved = await getBackgroundActions().getSession('sess-close');
    expect(saved?.tabs).toHaveLength(2);
    expect(saved?.isOpen).toBe(false);
    expect(saved?.windowId).toBeUndefined();
    expect(env.store[SHADOW_OPEN_SESSIONS_KEY]).toEqual([]);
  });

  it('updates tab URL on navigation while preserving uuid', async () => {
    const session = makeSession({
      sessionId: 'sess-nav',
      windowId: 20,
      tabs: [makeTab({ id: 201, windowId: 20, url: 'https://example.com/reading/1.html', uuid: 'keep-uuid' })],
    });
    env.store[SHADOW_SESSION_INDEX_KEY] = ['sess-nav'];
    env.store[getSessionStorageKey('sess-nav')] = session;

    const { startTracking } = await import('@/backend/utils/trackingActions');
    const { handleTabUpdate } = await import('@/backend/utils/tabManager');
    const { getBackgroundActions } = await import('@/backend/backgroundActions');

    await startTracking(20);
    await handleTabUpdate({
      id: 201,
      windowId: 20,
      index: 0,
      url: 'https://example.com/reading/2.html',
      title: 'Page 2',
      groupId: -1,
      pinned: false,
      active: true,
      highlighted: false,
      incognito: false,
      selected: true,
      discarded: false,
      autoDiscardable: true,
      frozen: false,
    });

    const updated = await getBackgroundActions().getSession('sess-nav');
    expect(updated?.tabs[0].url).toBe('https://example.com/reading/2.html');
    expect(updated?.tabs[0].title).toBe('Page 2');
    expect(updated?.tabs[0].uuid).toBe('keep-uuid');
  });

  it('syncs tab positions and group colors via debouncedSync', async () => {
    vi.useFakeTimers();
    const session = makeSession({
      sessionId: 'sess-sync',
      windowId: 30,
      tabs: [
        makeTab({ id: 301, windowId: 30, index: 0, url: 'https://a.com', uuid: 'u-a' }),
        makeTab({ id: 302, windowId: 30, index: 1, url: 'https://b.com', uuid: 'u-b' }),
      ],
    });
    env.store[SHADOW_SESSION_INDEX_KEY] = ['sess-sync'];
    env.store[getSessionStorageKey('sess-sync')] = session;

    env.groupsByWindow.set(30, [
      { id: 55, windowId: 30, title: 'Docs', collapsed: false, color: 'cyan', shared: false },
    ]);
    env.tabsByWindow.set(30, [
      {
        id: 302,
        windowId: 30,
        index: 0,
        url: 'https://b.com',
        title: 'B',
        groupId: 55,
        pinned: false,
        active: true,
        highlighted: false,
        incognito: false,
        selected: true,
        discarded: false,
        autoDiscardable: true,
        frozen: false,
      },
      {
        id: 301,
        windowId: 30,
        index: 1,
        url: 'https://a.com',
        title: 'A',
        groupId: -1,
        pinned: false,
        active: false,
        highlighted: false,
        incognito: false,
        selected: false,
        discarded: false,
        autoDiscardable: true,
        frozen: false,
      },
    ]);

    const { startTracking } = await import('@/backend/utils/trackingActions');
    const { debouncedSync } = await import('@/backend/utils/tabManager');
    const { getBackgroundActions } = await import('@/backend/backgroundActions');

    await startTracking(30);
    debouncedSync(30, 100);
    await vi.advanceTimersByTimeAsync(150);

    const updated = await getBackgroundActions().getSession('sess-sync');
    expect(updated?.tabs.map((t) => t.id)).toEqual([302, 301]);
    expect(updated?.tabs[0].uuid).toBe('u-b');
    expect(updated?.tabs[0].groupTitle).toBe('Docs');
    expect(updated?.groups).toEqual([{ id: 55, title: 'Docs', collapsed: false, color: 'cyan' }]);
  });

  it('restores group title, collapsed state, and color when opening a session', async () => {
    const session = makeSession({
      sessionId: 'sess-open',
      windowId: -1,
      isOpen: false,
      tabs: [
        makeTab({ id: 1, index: 0, url: 'https://first.com', uuid: 'u1', groupId: 10 }),
        makeTab({ id: 2, index: 1, url: 'https://second.com', uuid: 'u2', groupId: 10 }),
      ],
      groups: [{ id: 10, title: 'Work', collapsed: true, color: 'purple' }],
    });
    env.store[SHADOW_SESSION_INDEX_KEY] = ['sess-open'];
    env.store[getSessionStorageKey('sess-open')] = session;
    env.store[SHADOW_OPEN_SESSIONS_KEY] = [];

    const { openSessionInNewWindow } = await import('@/backend/utils/openingActions');
    const opened = await openSessionInNewWindow(session, true);

    expect(opened?.isOpen).toBe(true);
    expect(opened?.windowId).toBe(777);
    expect(opened?.groups).toHaveLength(1);
    expect(opened?.groups[0].title).toBe('Work');
    expect(opened?.groups[0].collapsed).toBe(true);
    expect(opened?.groups[0].color).toBe('purple');
  });

  it('scopes handleGroupDetach to only the matching window session', async () => {
    const s1 = makeSession({
      sessionId: 's1',
      windowId: 11,
      groups: [{ id: 99, title: 'G1', collapsed: false, color: 'blue' }],
    });
    const s2 = makeSession({
      sessionId: 's2',
      windowId: 22,
      groups: [{ id: 99, title: 'G2', collapsed: false, color: 'red' }],
    });
    env.store[SHADOW_SESSION_INDEX_KEY] = ['s1', 's2'];
    env.store[getSessionStorageKey('s1')] = s1;
    env.store[getSessionStorageKey('s2')] = s2;

    const { startTracking } = await import('@/backend/utils/trackingActions');
    const { handleGroupDetach } = await import('@/backend/utils/tabManager');
    const { getBackgroundActions } = await import('@/backend/backgroundActions');

    await startTracking(11);
    await handleGroupDetach({ id: 99, windowId: 11, collapsed: false, title: 'G1', color: 'blue', shared: false });

    const after1 = await getBackgroundActions().getSession('s1');
    const after2 = await getBackgroundActions().getSession('s2');
    expect(after1?.groups).toEqual([]);
    expect(after2?.groups).toHaveLength(1);
  });
});
