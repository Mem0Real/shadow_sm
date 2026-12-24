import { MAX_BACKUPS, SHADOW_BACKUP_KEY } from '@/shared/constants';
import type { Session, Backup, BackupMetadata } from '@/shared/definitions';

export const createBackup = async (sessions: Session[]): Promise<Backup> => {
  const backup: Backup = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    sessions: sessions.map((session: Session) => ({
      ...session,
      windowId: -1,
    })),
  };

  // Load existing backups
  const result = await chrome.storage.local.get(SHADOW_BACKUP_KEY);
  const metadata: BackupMetadata = result[SHADOW_BACKUP_KEY] || { backups: [] };

  // Add new backup, sort by timestamp (newest first)
  metadata.backups.push(backup);
  metadata.backups.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  // Keep only the latest 10
  if (metadata.backups.length > MAX_BACKUPS) {
    metadata.backups = metadata.backups.slice(0, MAX_BACKUPS);
  }

  // Save to storage
  await chrome.storage.local.set({ [SHADOW_BACKUP_KEY]: metadata });
  return backup;
};

export const getBackups = async (): Promise<Backup[]> => {
  const result = await chrome.storage.local.get(SHADOW_BACKUP_KEY);
  const metadata: BackupMetadata = result[SHADOW_BACKUP_KEY] || { backups: [] };
  return metadata.backups;
};
