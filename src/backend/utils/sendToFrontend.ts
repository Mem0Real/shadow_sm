import { DIRECT_CREATE_SESSION, PREPARE_FOR_EDITING, REVALIDATE } from '@/shared/constants';
import type { Session } from '@/shared/definitions';

export const handleCommand = async (command: string) => {
  switch (command) {
    case 'save_session': {
      const [activeWindow] = await chrome.windows.getAll({ populate: false, windowTypes: ['normal'] });
      if (!activeWindow || activeWindow.state === 'minimized') return;

      await chrome.action.openPopup().catch(() => {});

      setTimeout(() => {
        chrome.runtime.sendMessage({ message: DIRECT_CREATE_SESSION }).catch(() => {});
      }, 200);

      break;
    }
  }
};

export const sendToFront = async ({ message, sessions }: { message: string; sessions?: Session[] }) => {
  switch (message) {
    case REVALIDATE:
      chrome.runtime.sendMessage({ message, sessions }).catch(() => {});
      break;
    case PREPARE_FOR_EDITING:
      chrome.runtime.sendMessage({ message }).catch(() => {});
      break;
  }
};
