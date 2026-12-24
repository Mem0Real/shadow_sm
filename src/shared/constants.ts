export const contextMenuId = crypto.randomUUID();
export const MAX_BACKUPS = 10;

// Data
export const SHADOW_SESSIONS_KEY = 'shadow_sessions_key';
export const SHADOW_SESSION_INDEX_KEY = 'shadow_session_index_key';
export const SESSION_KEY_PREFIX = 'shadow_session_';
export const getSessionStorageKey = (sessionId: string) => `${SESSION_KEY_PREFIX}${sessionId}`;
export const SHADOW_OPEN_SESSIONS_KEY = 'shadow_open_sessions_key';
export const SHADOW_TRACKED_WINDOWS_KEY = 'shadow_tracked_windows_key';
export const SHADOW_BACKUP_KEY = 'shadow_backup_key';
export const SHADOW_CONTEXT_KEY = 'shadow_context_key';
export const SHADOW_SETTINGS_KEY = 'shadow_settings_key';

// Storage Operations
export const GET_WINDOWS = 'get_windows';
export const GET_SESSIONS = 'get_sessions';
export const CREATE_SESSION = 'create_session';
export const SAVE_SESSIONS = 'save_sessions';
export const RENAME_SESSION = 'rename_session';
export const REMOVE_SESSION = 'remove_session';
export const GET_SETTINGS = 'get_settings';
export const SET_SETTINGS = 'set_settings';
export const DIRECT_CREATE_SESSION = 'direct_create_session';

// Actions
export const OPEN_WINDOW = 'open_window';
export const REPLACE_WINDOW = 'replace_window';
export const CREATE_LAZY_TAB = 'create_lazy_tab';
export const REORDER_SESSIONS = 'reorder_sessions';

// Request to Frontend
export const REVALIDATE = 'revalidate';
export const PREPARE_FOR_EDITING = 'prepare_for_editing';
