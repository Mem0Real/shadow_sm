import { useSetAtom } from 'jotai';

import type { Setting } from '@/shared/definitions';
import { settingsAtom } from '@/frontend/utils/atoms';
import { SHADOW_SETTINGS_KEY } from '@/shared/constants';

export const useSettingActions = () => {
  const setSettingsStorage = useSetAtom(settingsAtom);

  const getSettings = async (): Promise<Setting> => {
    const result = await chrome.storage.local.get(SHADOW_SETTINGS_KEY);
    const settings: Setting = (result[SHADOW_SETTINGS_KEY] as Setting | undefined) || { skipDeleteConfirm: false };
    setSettingsStorage(settings);
    return settings;
  };

  const saveSettings = async (settings: Setting) => {
    await chrome.storage.local.set({ [SHADOW_SETTINGS_KEY]: settings });
    setSettingsStorage(settings);
  };

  const setSkipConfirm = async (value: boolean) => {
    const settings = await getSettings();
    const updated: Setting = { ...settings, skipDeleteConfirm: Boolean(value) };
    await saveSettings(updated);
    return { success: true };
  };

  return { getSettings, saveSettings, setSkipConfirm };
};
