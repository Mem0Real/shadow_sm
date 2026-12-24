import { useEffect, useRef, useState } from 'react';
import { useAtom, useAtomValue } from 'jotai';

import type { Session } from '@/shared/definitions';

import { useSessionActions } from '@/frontend/utils/sessionActions';
import { useWindowActions } from '@/frontend/utils/windowActions';

import { SESSION_KEY_PREFIX, SHADOW_SESSION_INDEX_KEY, SHADOW_SESSIONS_KEY } from '@/shared/constants';
import {
  revalidateAtom,
  revalidateSessionsAtom,
  revalidateWindowsAtom,
  selectedSessionAtom,
  sessionsAtom,
} from '@/frontend/utils/atoms';

export const Revalidator = () => {
  const { grabWindows, getActiveWindow, selectWindow } = useWindowActions();
  const { fetchSessions, getActiveSession, selectSession } = useSessionActions();

  const [recoveryDone, setRecoveryDone] = useState(false);

  const revalidate = useAtomValue(revalidateAtom);
  const revalidateSessions = useAtomValue(revalidateSessionsAtom);
  const revalidateWindows = useAtomValue(revalidateWindowsAtom);

  const sessions = useAtomValue(sessionsAtom);
  const [selectedSession, setSelectedSession] = useAtom(selectedSessionAtom);
  const selectedSessionRef = useRef<Session | null | undefined>(selectedSession);
  selectedSessionRef.current = selectedSession;

  const isFirstSessionsRender = useRef(true);
  const isFirstWindowsRender = useRef(true);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const DEBOUNCE_DELAY = 300;

  useEffect(() => {
    const checkRecovery = async () => {
      if (sessionStorage.getItem('recoveryChecked') === 'true') {
        setRecoveryDone(true);
        return;
      }

      let status = (await chrome.storage.local.get('recoveryComplete')).recoveryComplete;

      let attempts = 0;
      while (status === false && attempts < 5) {
        await new Promise((res) => setTimeout(res, 200));
        status = (await chrome.storage.local.get('recoveryComplete')).recoveryComplete;
        attempts++;
      }

      sessionStorage.setItem('recoveryChecked', 'true');
      setRecoveryDone(true);
    };

    void checkRecovery();
  }, []);

  useEffect(() => {
    const loadAllData = async () => {
      const loadedSessions = await fetchSessions();
      const windows = await grabWindows(loadedSessions);

      const activeSession = await getActiveSession(loadedSessions);
      if (activeSession) {
        selectSession(activeSession);
        return;
      }

      const activeWindow = await getActiveWindow(windows || []);
      if (activeWindow) {
        await selectWindow(activeWindow);
      }
    };

    if (recoveryDone) {
      void loadAllData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revalidate, recoveryDone]);

  useEffect(() => {
    if (isFirstSessionsRender.current) {
      isFirstSessionsRender.current = false;
      return;
    }

    void fetchSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revalidateSessions]);

  useEffect(() => {
    if (isFirstWindowsRender.current) {
      isFirstWindowsRender.current = false;
      return;
    }

    void grabWindows(sessions);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revalidateWindows]);

  useEffect(() => {
    const handleStorageChange = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
      const hasSessionChange = Object.keys(changes).some(
        (key) =>
          key === SHADOW_SESSION_INDEX_KEY || key === SHADOW_SESSIONS_KEY || key.startsWith(SESSION_KEY_PREFIX)
      );

      if (area === 'local' && hasSessionChange) {
        if (debounceTimer.current) {
          clearTimeout(debounceTimer.current);
        }
        debounceTimer.current = setTimeout(async () => {
          const freshSessions = await fetchSessions();
          await grabWindows(freshSessions);

          const currentSelected = selectedSessionRef.current;
          if (currentSelected) {
            const updated = freshSessions.find((s) => s.sessionId === currentSelected.sessionId);
            if (updated) {
              setSelectedSession(updated);
            }
          }
        }, DEBOUNCE_DELAY);
      }
    };

    chrome.storage.onChanged.addListener(handleStorageChange);

    return () => {
      chrome.storage.onChanged.removeListener(handleStorageChange);
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
};
