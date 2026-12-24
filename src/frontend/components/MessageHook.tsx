import { useEffect } from 'react';

import { useWindowActions } from '@/frontend/utils/windowActions';
import { DIRECT_CREATE_SESSION, PREPARE_FOR_EDITING, REVALIDATE } from '@/shared/constants';
import { useSetAtom } from 'jotai';
import { revalidateAtom, sessionsAtom } from '@/frontend/utils/atoms';
import { getHelpers } from '@/shared/helpers';
import type { Session } from '@/shared/definitions';

export const MessageHook = () => {
  const setRevalidate = useSetAtom(revalidateAtom);
  const setSessions = useSetAtom(sessionsAtom);

  const { handleDirectSave } = useWindowActions();
  const { prepareForEditing } = getHelpers();

  useEffect(() => {
    const messageListener = (request: { message?: string; sessions?: Session[] }) => {
      if (!request?.message) return;

      switch (request.message) {
        case DIRECT_CREATE_SESSION:
          void handleDirectSave();
          break;
        case REVALIDATE:
          if (request.sessions) {
            setSessions(request.sessions);
          } else {
            setRevalidate((prev) => !prev);
          }
          break;
        case PREPARE_FOR_EDITING:
          prepareForEditing();
          break;
        default:
          break;
      }
    };

    chrome.runtime.onMessage.addListener(messageListener);
    return () => {
      chrome.runtime.onMessage.removeListener(messageListener);
    };
  }, [handleDirectSave, prepareForEditing, setRevalidate, setSessions]);

  return null;
};
