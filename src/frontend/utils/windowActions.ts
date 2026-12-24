import { extractTabs } from '@/backend/utils/backgroundHelpers';
import { useSessionActions } from '@/frontend/utils/sessionActions';
import { getTabActions } from '@/frontend/utils/tabActions';
import { revalidateAtom, selectedSessionAtom, selectedWindowAtom, windowsAtom } from '@/frontend/utils/atoms';
import { CREATE_SESSION, GET_WINDOWS } from '@/shared/constants';
import { getHelpers } from '@/shared/helpers';
import type { Session, Tab, WindowDef } from '@shared/definitions';
import { useSetAtom } from 'jotai';

export const useWindowActions = () => {
  const setWindowsStore = useSetAtom(windowsAtom);

  const setSelectedSession = useSetAtom(selectedSessionAtom);
  const setSelectedWindow = useSetAtom(selectedWindowAtom);
  const setRevalidate = useSetAtom(revalidateAtom);

  const { generateTitle, filterUnsavedWindows, isValidTab, prepareForEditing } = getHelpers();

  const { selectSession, fetchSessions } = useSessionActions();
  const { getEnrichedTabs } = getTabActions();

  const fetchWindows = async (sessions?: Session[]) => {
    const allWindows: WindowDef[] | undefined = await chrome.runtime.sendMessage({ action: GET_WINDOWS });
    if (!allWindows) return [];

    let sessionCache = sessions;
    if (!sessionCache || sessionCache.length === 0) {
      sessionCache = await fetchSessions();
    }

    return await filterUnsavedWindows(allWindows, sessionCache);
  };

  const grabWindows = async (sessions?: Session[]) => {
    const windows = await fetchWindows(sessions);
    setWindowsStore(windows);
    return windows;
  };

  const saveWindow = async (window: WindowDef) => {
    const { enrichedTabs, groups } = await getEnrichedTabs(window.id);

    const newSession: Session = {
      sessionId: crypto.randomUUID(),
      name: window.name,
      windowId: window.id,
      tabs: enrichedTabs,
      groups: groups.map((g) => ({
        id: g.id!,
        title: g.title || '',
        collapsed: g.collapsed,
        color: g.color,
      })),
    };

    try {
      await chrome.runtime.sendMessage({ action: CREATE_SESSION, newSession });

      setWindowsStore((prev) => prev.filter((w) => w.id !== window.id));

      selectSession(newSession);
      setRevalidate((prev) => !prev);
    } catch (error) {
      console.log('Error saving window: ', error);
    }
  };

  const selectWindow = async (window: WindowDef) => {
    const { enrichedTabs } = await getEnrichedTabs(window.id, window.tabs);

    const windowData: WindowDef = {
      id: window.id!,
      name: window.name || enrichedTabs[0]?.title || generateTitle(window) || '0_0',
      tabs: enrichedTabs,
    };

    setSelectedWindow(windowData);
    setSelectedSession(null);
  };

  const handleDirectSave = async () => {
    const window = await chrome.windows.getCurrent({ populate: true });
    if (!window || !window.tabs) return;

    const sessions = await fetchSessions();

    const existingSession = sessions.find((session: Session) => session.windowId === window.id);
    if (existingSession) {
      selectSession(existingSession);
      setTimeout(() => {
        prepareForEditing();
      }, 50);
      return;
    }

    const tabs: Tab[] = extractTabs(window.tabs).filter(isValidTab);
    const windowData: WindowDef = {
      id: window.id!,
      name: '',
      tabs,
    };

    await selectWindow(windowData);

    setTimeout(() => {
      prepareForEditing();
    }, 50);
  };

  const getActiveWindow = async (windows: WindowDef[]) => {
    const windowId = (await chrome.windows.getCurrent()).id;
    if (!windows || windowId === undefined) return undefined;
    return windows.find((window: WindowDef) => window.id === windowId);
  };

  const removeTabFromWindow = async (windowId: number, tabId: number) => {
    try {
      await chrome.tabs.remove(tabId);

      const { enrichedTabs } = await getEnrichedTabs(windowId);
      if (!enrichedTabs) return;

      setSelectedWindow((prev) => (prev ? { ...prev, tabs: enrichedTabs } : null));
    } catch (error) {
      console.error('Error removing tab from window:', error);
      throw new Error('Failed to remove tab');
    }
  };

  return {
    fetchWindows,
    selectWindow,
    saveWindow,
    grabWindows,
    handleDirectSave,
    getActiveWindow,
    removeTabFromWindow,
  };
};
