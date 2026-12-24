import type { Session } from '@/shared/definitions';

import { getBackgroundActions } from '@/backend/backgroundActions';
import { openSessionInCurrentWindow, openSessionInNewWindow } from '@/backend/utils/openingActions';
import { changeSessionStatus, getOpenSessions, saveOpenSessions } from '@/backend/utils/trackingActions';

const { fetchSessions, updateSession } = getBackgroundActions();

export const handleSessionClose = async (windowId: number) => {
  try {
    const sessions = await fetchSessions();
    const session = sessions.find((s: Session) => s.windowId === windowId);

    if (session) {
      await Promise.all([
        updateSession(session.sessionId, { windowId: undefined, isOpen: false }),
        changeSessionStatus(session.sessionId, 'closed'),
      ]);
    }
  } catch (error) {
    console.error('Error handling window close:', error);
  }
};

export const isSessionWindow = (window: chrome.windows.Window, lastActive: Session[]): Session | null => {
  if (!window || !window.tabs || window.tabs.length === 0) return null;

  const firstTabUrl = window.tabs[0]?.url;
  const suspectSessions = lastActive.filter((session) => session.tabs?.[0]?.url === firstTabUrl);

  if (!suspectSessions.length) {
    return null;
  }

  const lazyPagePrefix = `chrome-extension://${chrome.runtime.id}/lazy.html`;

  for (const session of suspectSessions) {
    if (!session) continue;

    // Both only have one tab
    if (!window.tabs[1] && !session.tabs[1]) {
      return session;
    }

    // Second tab is lazy-loaded or matched
    if (
      window.tabs[1] &&
      session.tabs[1] &&
      (window.tabs[1].url?.startsWith(lazyPagePrefix) || session.tabs[1].url === window.tabs[1].url)
    ) {
      return session;
    }
  }

  return null;
};

export const handleSessionRecovery = async () => {
  const openSessions = await getOpenSessions();

  if (!openSessions.length) {
    await chrome.storage.local.set({ recoveryComplete: true });
    return;
  }

  const sessions = await fetchSessions();
  const lastActive = sessions.filter((s: Session) => openSessions.includes(s.sessionId));

  if (!lastActive.length) {
    await chrome.storage.local.set({ recoveryComplete: true });
    return;
  }

  await reAttachSessions(lastActive);
  await chrome.storage.local.set({ recoveryComplete: true });
};

const reAttachSessions = async (lastActive: Session[]) => {
  const openSessions = new Set<string>();
  let remaining = [...lastActive];

  const windows = await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] });
  const currentWindow = windows.find((w) => w.focused) || windows[0];

  const matchingSession = currentWindow ? isSessionWindow(currentWindow, remaining) : null;

  if (matchingSession && currentWindow?.id) {
    await openSessionInCurrentWindow(matchingSession, currentWindow.id);
    openSessions.add(matchingSession.sessionId);
    remaining = remaining.filter((s) => s.sessionId !== matchingSession.sessionId);

    for (const session of remaining) {
      await openSessionInNewWindow(session, false);
      openSessions.add(session.sessionId);
    }
  } else {
    const firstTabUrl = currentWindow?.tabs?.[0]?.url;
    const newTabEmpty =
      currentWindow?.id !== undefined &&
      currentWindow.tabs?.length === 1 &&
      (firstTabUrl === 'chrome://newtab/' || firstTabUrl === 'about:blank');

    if (newTabEmpty && remaining.length > 0) {
      await openSessionInCurrentWindow(remaining[0], currentWindow.id!);
      openSessions.add(remaining[0].sessionId);
      remaining = remaining.slice(1);
    }

    for (const session of remaining) {
      await openSessionInNewWindow(session, false);
      openSessions.add(session.sessionId);
    }
  }

  await saveOpenSessions(Array.from(openSessions));
};
