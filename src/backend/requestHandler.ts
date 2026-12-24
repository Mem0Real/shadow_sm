import { getBackgroundActions } from '@/backend/backgroundActions';
import { openSessionInCurrentWindow, openSessionInNewWindow } from '@/backend/utils/openingActions';
import type { Session, Setting } from '@/shared/definitions';

import {
  GET_WINDOWS,
  GET_SESSIONS,
  CREATE_SESSION,
  SAVE_SESSIONS,
  GET_SETTINGS,
  SET_SETTINGS,
  OPEN_WINDOW,
  REPLACE_WINDOW,
  REMOVE_SESSION,
} from '@shared/constants';

interface BackendRequest {
  action: string;
  newSession?: Session;
  sessions?: Session[];
  sessionId?: string;
  value?: Setting;
  session?: Session;
  windowId?: number;
  oldSession?: Session;
}

export const createRequestHandler = () => {
  const handleMessage = async (request: BackendRequest, sendResponse: (response?: unknown) => void): Promise<void> => {
    const { fetchWindows, fetchSessions, createSession, saveSessions, removeSession, getSettings, setSettings } =
      getBackgroundActions();

    try {
      switch (request.action) {
        case GET_WINDOWS:
          sendResponse(await fetchWindows());
          break;
        case GET_SESSIONS:
          sendResponse(await fetchSessions());
          break;
        case CREATE_SESSION:
          if (request.newSession) {
            sendResponse(await createSession(request.newSession));
          }
          break;
        case SAVE_SESSIONS:
          if (request.sessions) {
            sendResponse(await saveSessions(request.sessions));
          }
          break;
        case REMOVE_SESSION:
          if (request.sessionId) {
            sendResponse(await removeSession(request.sessionId));
          }
          break;
        case GET_SETTINGS: {
          const settings = await getSettings();
          sendResponse(settings.skipDeleteConfirm);
          break;
        }
        case SET_SETTINGS:
          if (request.value) {
            sendResponse(await setSettings(request.value));
          }
          break;
        case OPEN_WINDOW:
          if (request.session) {
            sendResponse(await openSessionInNewWindow(request.session));
          }
          break;
        case REPLACE_WINDOW:
          if (request.session && request.windowId !== undefined) {
            sendResponse(await openSessionInCurrentWindow(request.session, request.windowId, request.oldSession));
          }
          break;
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('Error handling message:', error);
      sendResponse({ success: false, error: message });
    }
  };

  return { handleMessage };
};
