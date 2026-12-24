export interface Group {
  id: number;
  title: string;
  collapsed: boolean;
  color?: chrome.tabGroups.TabGroup['color'];
}

export interface Tab {
  id: number;
  title: string;
  url: string;
  index: number;
  favIconUrl?: string;
  groupId: number;
  groupTitle?: string;
  windowId?: number;
  uuid: string;
  pinned: boolean;
}

export interface Session {
  sessionId: string;
  name?: string;
  tabs: Tab[];
  windowId: number;
  groups: Group[];
  isOpen?: boolean;
}

export interface WindowDef {
  id: number;
  name?: string;
  tabs?: Tab[];
  groups?: Group[];
}

export interface Setting {
  skipDeleteConfirm: boolean;
}

export interface ExportedSessionData {
  sessions: Session[];
}

export interface Backup {
  id: string;
  timestamp: string;
  sessions: Session[]
}

export interface BackupMetadata {
  backups: Backup[]
}