import { getBackgroundActions } from '@/backend/backgroundActions';
import { extractLazyTabs } from '@/backend/utils/backgroundHelpers';
import { startTracking, setIgnored, changeSessionStatus } from '@/backend/utils/trackingActions';
import type { Group, Session, Tab } from '@/shared/definitions';
import { getHelpers } from '@/shared/helpers';

const { removeTabs, createEncodedTabs } = getHelpers();
const { replaceSession, getSession } = getBackgroundActions();

const restoreGroupsInWindow = async (
  windowId: number,
  tabs: Tab[],
  savedGroups: Group[]
): Promise<{ tabs: Tab[]; groups: Group[] }> => {
  if (!savedGroups || savedGroups.length === 0) {
    return { tabs, groups: [] };
  }

  let updatedTabs = [...tabs];
  const updatedGroups: Group[] = [];

  for (const savedGroup of savedGroups) {
    const tabIdsInGroup = updatedTabs
      .filter((tab) => tab.groupId === savedGroup.id && tab.id !== undefined)
      .map((tab) => tab.id);

    if (tabIdsInGroup.length === 0) continue;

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

      updatedGroups.push({
        id: newGroupId,
        title: savedGroup.title || '',
        collapsed: savedGroup.collapsed,
        color: savedGroup.color,
      });

      updatedTabs = updatedTabs.map((tab) =>
        tabIdsInGroup.includes(tab.id)
          ? { ...tab, groupId: newGroupId, groupTitle: savedGroup.title || '' }
          : tab
      );
    } catch (error) {
      console.error(`Error restoring group ${savedGroup.title}:`, error);
    }
  }

  return { tabs: updatedTabs, groups: updatedGroups };
};

export const openSessionInNewWindow = async (targetSession: Session, focused = true) => {
  const session = await getSession(targetSession.sessionId);
  if (!session || !session.tabs || session.tabs.length === 0) return;

  const sessionTabs = extractLazyTabs(session.tabs);

  const newWindow = await chrome.windows.create({ url: sessionTabs[0].url, focused });
  if (!newWindow || !newWindow.id || !newWindow.tabs?.length) return;

  const windowId = newWindow.id;
  setIgnored(windowId, true);

  try {
    const firstTabId = newWindow.tabs[0].id!;
    await chrome.tabs.update(firstTabId, { pinned: sessionTabs[0].pinned || false });

    const updatedFirstTab: Tab = {
      ...session.tabs[0],
      id: firstTabId,
      windowId,
    };

    const encodedTabs = await createEncodedTabs(sessionTabs, windowId);
    const allTabs = [updatedFirstTab, ...encodedTabs];

    const { tabs: groupedTabs, groups: restoredGroups } = await restoreGroupsInWindow(
      windowId,
      allTabs,
      session.groups || []
    );

    const updatedSession: Session = {
      ...session,
      windowId,
      isOpen: true,
      tabs: groupedTabs,
      groups: restoredGroups,
    };

    await Promise.all([changeSessionStatus(updatedSession.sessionId, 'opened'), replaceSession(updatedSession)]);
    await startTracking(windowId);

    return updatedSession;
  } finally {
    setIgnored(windowId, false);
  }
};

export const openSessionInCurrentWindow = async (session: Session, windowId: number, oldSession?: Session) => {
  const freshSession = (await getSession(session.sessionId)) || session;
  if (!freshSession.tabs || freshSession.tabs.length === 0) return;

  const tabs = await chrome.tabs.query({ windowId });
  if (tabs.length === 0) return;

  const sessionTabs = extractLazyTabs(freshSession.tabs);

  setIgnored(windowId, true);

  try {
    await removeTabs(tabs);

    let updatedOldSession = oldSession;
    if (oldSession && oldSession.sessionId !== freshSession.sessionId) {
      updatedOldSession = { ...oldSession, windowId: -1, isOpen: false };
      await Promise.all([
        replaceSession(updatedOldSession),
        changeSessionStatus(oldSession.sessionId, 'closed'),
      ]);
    }

    await chrome.tabs.update(tabs[0].id!, {
      url: sessionTabs[0].url,
      active: true,
      pinned: sessionTabs[0].pinned || false,
    });

    const updatedFirstTab: Tab = {
      ...freshSession.tabs[0],
      id: tabs[0].id!,
      windowId,
    };

    const encodedTabs = await createEncodedTabs(sessionTabs, windowId);
    const allTabs = [updatedFirstTab, ...encodedTabs];

    const { tabs: groupedTabs, groups: restoredGroups } = await restoreGroupsInWindow(
      windowId,
      allTabs,
      freshSession.groups || []
    );

    const updatedSession: Session = {
      ...freshSession,
      windowId,
      isOpen: true,
      tabs: groupedTabs,
      groups: restoredGroups,
    };

    await Promise.all([changeSessionStatus(updatedSession.sessionId, 'opened'), replaceSession(updatedSession)]);
    await startTracking(windowId);

    return { prevSession: updatedOldSession, updatedSession };
  } finally {
    setIgnored(windowId, false);
  }
};
