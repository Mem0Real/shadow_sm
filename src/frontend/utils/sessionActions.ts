import { useAtom, useSetAtom } from 'jotai';
import type { Session, Tab } from '@/shared/definitions';

import { GET_SESSIONS, OPEN_WINDOW, REMOVE_SESSION, REPLACE_WINDOW, SAVE_SESSIONS } from '@/shared/constants';

import { revalidateAtom, selectedSessionAtom, selectedWindowAtom, sessionsAtom } from '@/frontend/utils/atoms';
import { getHelpers } from '@/shared/helpers';

export const useSessionActions = () => {
  const [sessionsStore, setSessionsStore] = useAtom(sessionsAtom);

  const setSelectedSession = useSetAtom(selectedSessionAtom);
  const setSelectedWindow = useSetAtom(selectedWindowAtom);
  const setRevalidate = useSetAtom(revalidateAtom);

  const { generateTitle, focusWindowIfOpen } = getHelpers();

  const fetchSessions = async (): Promise<Session[]> => {
    const allSessions: Session[] | undefined = await chrome.runtime.sendMessage({ action: GET_SESSIONS });
    if (!allSessions) return [];

    setSessionsStore(allSessions);
    return allSessions;
  };

  const saveSessions = async (sessions: Session[]) => {
    try {
      await chrome.runtime.sendMessage({ action: SAVE_SESSIONS, sessions });
      setSessionsStore(sessions);
    } catch (error) {
      console.log("Error sending 'Save Session' command: ", error);
    }
  };

  const removeSession = async (sessionId: string) => {
    try {
      const updatedSessions: Session[] = await chrome.runtime.sendMessage({ action: REMOVE_SESSION, sessionId });
      if (updatedSessions) {
        setSessionsStore(updatedSessions);
      }
    } catch (error) {
      console.log("Error sending 'Remove Session' command: ", error);
    }
  };

  const updateSession = async (sessions: Session[], sessionId: string, updates: Partial<Session>) => {
    const sessionIndex = sessions.findIndex((s: Session) => s.sessionId === sessionId?.toString());
    if (sessionIndex === -1) return null;

    const updatedSession: Session = {
      ...sessions[sessionIndex],
      ...updates,
    };

    const updatedSessions = [...sessions];
    updatedSessions[sessionIndex] = updatedSession;

    await saveSessions(updatedSessions);
    selectSession(updatedSession);
    return updatedSession;
  };

  const deleteSession = async (session: Session) => {
    await removeSession(session.sessionId);
    setSelectedSession(null);
    setRevalidate((prev) => !prev);
  };

  const renameSession = async (sessions: Session[], sessionId: string, newName: string) => {
    try {
      await updateSession(sessions, sessionId, { name: newName });
    } catch (error) {
      console.log('Error renaming session: ', error);
    }
  };

  const reorderSessions = async (sessions: Session[], order: string[]) => {
    const map = new Map(sessions.map((s: Session) => [s.sessionId, s]));
    const ordered = order.map((id: string) => map.get(id)).filter((s): s is Session => Boolean(s));

    if (ordered.length === sessions.length) {
      await saveSessions(ordered);
      return { success: true };
    }
    return { success: false, error: 'Order mismatch' };
  };

  const selectSession = (session: Session) => {
    setSelectedWindow(null);
    const displaySession = session.name ? session : { ...session, name: generateTitle({ ...session }, 'session') };
    setSelectedSession(displaySession);
  };

  const getActiveSession = async (sessions: Session[]) => {
    const windowId = (await chrome.windows.getCurrent()).id;
    if (!sessions || windowId === undefined) return undefined;
    return sessions.find((session: Session) => session.windowId === windowId);
  };

  const openSession = async (e: React.MouseEvent, session: Session | null | undefined, sessions: Session[]) => {
    if (!session) return;

    const windowId = (await chrome.windows.getCurrent()).id;

    if (session.windowId && session.windowId > 0) {
      const isWindowOpen = await focusWindowIfOpen(session.windowId);
      if (isWindowOpen) return session.windowId;
    }

    try {
      let loadedSession: Session | undefined;

      if (e.altKey) {
        const oldSession = await getActiveSession(sessions);

        const response = await chrome.runtime.sendMessage({
          action: REPLACE_WINDOW,
          session,
          windowId,
          oldSession,
        });

        loadedSession = response?.updatedSession;
      } else {
        loadedSession = await chrome.runtime.sendMessage({
          action: OPEN_WINDOW,
          session,
        });
      }

      if (!loadedSession) return;

      selectSession(loadedSession);
      return loadedSession.windowId;
    } catch (error) {
      console.error('Error opening session:', error);
    }
  };

  const removeTabFromSession = async (session: Session, tabId: number) => {
    try {
      const updatedTabs = session.tabs
        .filter((t: Tab) => t.id !== tabId)
        .map((tab: Tab, idx: number) => ({
          ...tab,
          index: idx,
        }));

      if (!updatedTabs.length) return;

      const groupIdsWithTabs = new Set(updatedTabs.map((tab) => tab.groupId));
      const updatedGroups = session.groups.filter((group) => groupIdsWithTabs.has(group.id));

      if (session.windowId && session.windowId > 0) {
        try {
          await chrome.tabs.remove(tabId);
        } catch (error) {
          console.log(`Tab ${tabId} may already be closed:`, error);
        }
      }

      await updateSession(sessionsStore, session.sessionId, { tabs: updatedTabs, groups: updatedGroups });
    } catch (error) {
      console.error('Error removing tab from session:', error);
      throw new Error('Failed to remove tab');
    }
  };

  return {
    fetchSessions,
    saveSessions,
    updateSession,
    deleteSession,
    renameSession,
    reorderSessions,
    selectSession,
    getActiveSession,
    openSession,
    removeTabFromSession,
  };
};
