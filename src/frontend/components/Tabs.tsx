import type { Tab, Backup } from '@/shared/definitions';

import { useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { useAtomValue } from 'jotai';

import { selectedSessionAtom, selectedWindowAtom, sessionsAtom } from '@/frontend/utils/atoms';
import { useWindowActions } from '@/frontend/utils/windowActions';
import { useSessionActions } from '@/frontend/utils/sessionActions';
import { getHelpers, isValidTab } from '@/shared/helpers';
import { getTitle } from '@/backend/utils/backgroundHelpers';

import { DatabaseBackup, Download, FolderPenIcon, Maximize2, PanelBottomClose, Upload, X } from 'lucide-react';
import { Tooltip } from 'react-tooltip';
import { getBackups } from '@/frontend/utils/sessionBackup';
import { exportSessions, importSessions } from '@/frontend/utils/sessionImportExport';

const GROUP_COLOR_MAP: Record<string, string> = {
  grey: 'ring-neutral-400',
  blue: 'ring-blue-400',
  red: 'ring-rose-400',
  yellow: 'ring-amber-300',
  green: 'ring-emerald-400',
  pink: 'ring-pink-400',
  purple: 'ring-purple-400',
  cyan: 'ring-cyan-400',
  orange: 'ring-orange-400',
};

export const Tabs = ({ isFullTab = false }: { isFullTab?: boolean }) => {
  const sessions = useAtomValue(sessionsAtom);
  const activeWindow = useAtomValue(selectedWindowAtom);
  const activeSession = useAtomValue(selectedSessionAtom);

  const [tabs, setTabs] = useState<Tab[]>([]);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [showBackups, setShowBackups] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState(false);

  const [title, setTitle] = useState<string | undefined>('');
  const [importError, setImportError] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const lastSelectionKeyRef = useRef<string | null>(null);
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;

  const { saveWindow, removeTabFromWindow } = useWindowActions();
  const { openSession, renameSession, saveSessions, removeTabFromSession } = useSessionActions();
  const { generateTitle } = getHelpers();

  useEffect(() => {
    const selectedItem = activeWindow || activeSession || null;
    const selectionKey = activeWindow
      ? `win-${activeWindow.id}`
      : activeSession
        ? `sess-${activeSession.sessionId}`
        : null;

    if (lastSelectionKeyRef.current !== selectionKey) {
      setIsEditing(false);
      lastSelectionKeyRef.current = selectionKey;
    }

    if (!selectedItem || !selectedItem.tabs || selectedItem.tabs.length === 0) {
      setTabs([]);
      if (!isEditingRef.current) {
        setTitle(selectedItem?.name || '');
      }
      return;
    }

    let nextTabs: Tab[] | undefined;

    if (activeWindow) {
      nextTabs = activeWindow.tabs?.filter(isValidTab);
    } else if (activeSession) {
      nextTabs = activeSession.tabs
        ?.map((tab: Tab) => {
          const group = activeSession.groups?.find((g) => g.id === tab.groupId);
          return {
            ...tab,
            title: getTitle(tab.title),
            groupTitle: group ? group.title : undefined,
          };
        })
        .filter(isValidTab);
    }

    setTabs(nextTabs && nextTabs.length ? nextTabs : []);
    if (!isEditingRef.current) {
      setTitle(selectedItem.name || '');
    }
  }, [activeSession, activeWindow]);

  useEffect(() => {
    const loadBackups = async () => {
      const loadedBackups = await getBackups();
      setBackups(loadedBackups);
    };
    void loadBackups();
  }, []);

  const startTitleEditing = () => {
    setIsEditing(true);
    setTimeout(() => {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }, 0);
  };

  const saveTitle = async (force?: boolean) => {
    if (activeWindow) {
      const updatedWindow = { ...activeWindow };
      let newName: string | undefined;

      if (!title || title === '') {
        newName = generateTitle(updatedWindow, '', title, force);
        setTitle(newName);
      } else {
        newName = title;
      }

      updatedWindow.name = newName;

      try {
        await saveWindow(updatedWindow);
      } catch (error) {
        console.log('Error saving title: ', error);
      }
    } else if (activeSession) {
      let newName: string | undefined;

      if (!title || title === '') {
        newName = generateTitle({ ...activeSession }, 'session');
        setTitle(newName);
      } else {
        newName = title;
      }

      try {
        await renameSession(sessions, activeSession.sessionId, newName!);
      } catch (error) {
        console.log('Error saving title: ', error);
      }
    }
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      void saveTitle(true);
      setIsEditing(false);
      window.getSelection()?.removeAllRanges();
    } else if (e.key === 'Escape') {
      setTitle(activeSession?.name || activeWindow?.name || '');
      setIsEditing(false);
      window.getSelection()?.removeAllRanges();
    }
  };

  const handleOpenTab = async (e: React.MouseEvent, tab: Tab) => {
    const openWindow = (await chrome.windows.getAll()).find(
      (w) => w.id === activeSession?.windowId || w.id === activeWindow?.id
    );

    if (openWindow?.id) {
      await chrome.windows.update(openWindow.id, { focused: true });
      await chrome.tabs.update(tab.id, { active: true });
      return;
    }

    if (activeSession) {
      const newWindowId = await openSession(e, activeSession, sessions);
      if (!newWindowId) return;

      const windowTabs = await chrome.tabs.query({ windowId: newWindowId });
      const targetTab = windowTabs.find((t) => t.index === tab.index);
      if (targetTab?.id) {
        await chrome.tabs.update(targetTab.id, { active: true });
      }
    }
  };

  const handleExport = async () => {
    try {
      await exportSessions(sessions);
    } catch (error) {
      console.error('Export failed:', error);
      setImportError('Failed to export sessions');
    }
  };

  const handleImport = async (
    event: React.ChangeEvent<HTMLInputElement>,
    ref: React.RefObject<HTMLInputElement | null>
  ) => {
    const file = event.target.files?.[0];
    if (!file || !ref) return;

    try {
      await importSessions(file, sessions, saveSessions);
      setImportError(null);
    } catch (error) {
      console.error('Import failed:', error);
      setImportError((error as Error).message);
    } finally {
      if (ref.current) {
        ref.current.value = '';
      }
    }
  };

  const handleRestoreBackup = async (backup: Backup) => {
    try {
      await importSessions(
        new File([JSON.stringify({ sessions: backup.sessions })], 'backup.json', { type: 'application/json' }),
        sessions,
        saveSessions
      );
      setImportError(null);
      setShowBackups(false);
    } catch (error) {
      console.error('Restore backup failed:', error);
      setImportError((error as Error).message);
    }
  };

  const handleRemoveTab = async (tab: Tab) => {
    if (tab.pinned) {
      setRemoveError('Cannot remove pinned tabs');
      return;
    }

    try {
      if (activeSession) {
        await removeTabFromSession(activeSession, tab.id);
      } else if (activeWindow) {
        await removeTabFromWindow(activeWindow.id, tab.id);
      }

      setRemoveError(null);
    } catch (error) {
      console.error('Remove tab failed:', error);
      setRemoveError('Failed to remove tab');
    }
  };

  const triggerImport = () => {
    fileInputRef.current?.click();
  };

  const sortedTabs = useMemo(() => {
    return [...tabs].sort((a, b) => a.index - b.index);
  }, [tabs]);

  return (
    <div className='flex flex-col w-full h-full min-w-0 bg-[#121212] text-neutral-200'>
      <div
        className={`flex items-center w-full min-w-0 bg-[#1e1e1e] ${sortedTabs.length > 0 ? 'justify-between' : 'justify-end'}`}
      >
        {sortedTabs.length > 0 && (
          <div className='relative flex items-center gap-2 flex-1 min-w-0 bg-transparent px-4 hover:bg-[#2a2a2a]'>
            <FolderPenIcon
              size={20}
              className='shrink-0 cursor-pointer'
              aria-hidden='true'
              onClick={(e) => {
                e.preventDefault();
                startTitleEditing();
              }}
              data-tooltip-id='rename'
              data-tooltip-content={activeSession ? 'Rename Session' : 'Save Window'}
              data-opacity={1}
              data-tooltip-delay-show={500}
            />
            <input
              id='title'
              ref={titleInputRef}
              type='text'
              className={`flex-1 min-w-0 w-full text-lg font-extralight font-sansation px-2 py-2 outline-none transition-colors bg-transparent ${
                isEditing ? 'editing text-neutral-200 rounded' : 'text-neutral-400'
              }`}
              value={title ?? ''}
              readOnly={!isEditing}
              onClick={() => {
                if (!isEditing) startTitleEditing();
              }}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => {
                if (isEditing) {
                  void saveTitle();
                  setIsEditing(false);
                }
              }}
              onKeyDown={onInputKeyDown}
            />

            <Tooltip
              id='rename'
              place='bottom-start'
              opacity={1}
              className='!bg-[#3a3a3a] !text-neutral-200 !rounded-lg !font-sansation !text-sm !mt-2 tracking-wider z-50'
            />
          </div>
        )}

        <div className='flex gap-4 px-4 py-3 items-center shrink-0'>
          <button
            onClick={(e) => {
              e.preventDefault();
              triggerImport();
            }}
            className='font-thin text-sm text-neutral-400 hover:text-neutral-200 hover:cursor-pointer'
          >
            <Download
              size={20}
              data-tooltip-id='import'
              data-tooltip-content='Import Data'
              data-tooltip-offset={10}
              aria-hidden='true'
              className='border-none outline-0'
            />
          </button>

          <button
            onClick={(e) => {
              e.preventDefault();
              void handleExport();
            }}
            className='font-thin text-sm text-neutral-400 hover:text-neutral-200 hover:cursor-pointer'
          >
            <Upload
              size={19}
              data-tooltip-id='export'
              data-tooltip-content='Export Data'
              data-tooltip-offset={10}
              aria-hidden='true'
              className='border-none outline-0'
            />
          </button>

          <button
            className='font-thin text-sm text-neutral-400 hover:text-neutral-200 hover:cursor-pointer'
            onClick={(e) => {
              e.preventDefault();
              setShowBackups(!showBackups);
            }}
          >
            <DatabaseBackup
              size={19}
              data-tooltip-id='backups'
              data-tooltip-content={showBackups ? 'Hide Backups' : 'Show Backups'}
              data-tooltip-offset={10}
              aria-hidden='true'
              className='border-none outline-0'
            />
          </button>

          {!isFullTab && (
            <button
              className='font-thin text-sm text-neutral-400 hover:text-neutral-200 hover:cursor-pointer'
              onClick={(e) => {
                e.preventDefault();
                void chrome.tabs.create({ url: chrome.runtime.getURL('index.html?mode=tab') });
              }}
              aria-label='Open in full tab'
            >
              <Maximize2
                size={17}
                data-tooltip-id='expand'
                data-tooltip-content='Open in Full Tab'
                data-tooltip-offset={10}
                aria-hidden='true'
                className='border-none outline-0'
              />
            </button>
          )}

          <Tooltip
            id='import'
            place='bottom-end'
            className='!bg-[#3a3a3a] !text-neutral-200 !rounded-lg !font-sansation !text-sm !mt-4 tracking-wider z-50'
          />
          <Tooltip
            id='export'
            place='bottom-end'
            className='!bg-[#3a3a3a] !text-neutral-200 !rounded-lg !font-sansation !text-sm !mt-4 tracking-wider z-50'
          />
          <Tooltip
            id='backups'
            place='bottom-end'
            className='!bg-[#3a3a3a] !text-neutral-200 !rounded-lg !font-sansation !text-sm !mt-4 tracking-wider z-50'
          />
          <Tooltip
            id='expand'
            place='bottom-end'
            className='!bg-[#3a3a3a] !text-neutral-200 !rounded-lg !font-sansation !text-sm !mt-4 tracking-wider z-50'
          />
          <input
            type='file'
            accept='.json'
            ref={fileInputRef}
            className='hidden'
            inert
            onChange={(e) => void handleImport(e, fileInputRef)}
          />
        </div>
      </div>

      {showBackups && (
        <div className='p-3 bg-neutral-900'>
          <h3 className='text-lg font-medium'>Backups</h3>
          {backups.length === 0 ? (
            <p className='text-sm text-neutral-400'>No backups available</p>
          ) : (
            <ul className='mt-2 space-y-2'>
              {backups.map((backup) => (
                <li key={backup.id} className='flex justify-between items-center'>
                  <span className='text-sm'>{new Date(backup.timestamp).toLocaleString()}</span>
                  <button
                    className='font-thin text-sm text-neutral-400 hover:text-neutral-200 hover:cursor-pointer outline-0 border-none'
                    onClick={(e) => {
                      e.preventDefault();
                      void handleRestoreBackup(backup);
                    }}
                    aria-label={`Restore backup from ${new Date(backup.timestamp).toLocaleString()}`}
                    data-tooltip-id={`restore-${backup.id}`}
                    data-tooltip-content='Restore'
                  >
                    <PanelBottomClose size={19} aria-hidden='true' className='border-none outline-0' />
                    <span className='sr-only'>Restore</span>
                  </button>

                  <Tooltip
                    id={`restore-${backup.id}`}
                    place='bottom-end'
                    className='!bg-[#3a3a3a] !text-neutral-200 !rounded-lg !font-sansation !text-sm !mt-4 tracking-wider z-50'
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {importError && <div className='p-2 text-red-400 text-sm'>{importError}</div>}
      {removeError && <div className='p-2 text-red-400 text-sm'>{removeError}</div>}

      <div className='flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3'>
        {(() => {
          const elements: JSX.Element[] = [];
          let currentGroupId = -1;

          sortedTabs.forEach((tab) => {
            if (tab.groupId !== -1 && tab.groupId !== currentGroupId) {
              const group = activeSession?.groups?.find((g) => g.id === tab.groupId);
              const ringColorClass = (group?.color && GROUP_COLOR_MAP[group.color]) || 'ring-neutral-200';
              elements.push(
                <div key={`group-${tab.groupId}-${tab.id}`} className='ms-4 w-fit flex gap-2 items-center mt-2'>
                  <span className={`size-2 ring-2 ${ringColorClass} rounded-full`} />
                  <span className='px-4 py-1 font-medium text-base text-neutral-300 bg-neutral-800 rounded'>
                    {tab.groupTitle || '◣_◢'}
                  </span>
                </div>
              );
              currentGroupId = tab.groupId;
            } else if (tab.groupId === -1 && currentGroupId !== -1) {
              currentGroupId = -1;
            }

            elements.push(
              <div
                key={tab.id}
                className={`w-full min-w-0 flex items-center gap-3 px-3 py-2 text-sm hover:bg-neutral-800 rounded-lg group relative ${
                  tab.pinned ? 'font-bold' : ''
                }`}
              >
                <button
                  onDoubleClick={(e) => void handleOpenTab(e, tab)}
                  className='flex-1 min-w-0 text-left flex items-center gap-3'
                >
                  {tab.groupId === -1 ? (
                    <>
                      <span className='size-0.5 bg-neutral-500 rounded-full shrink-0' />
                      <span className='truncate font-sansation font-extralight text-sm'>{tab.title}</span>
                    </>
                  ) : (
                    <span className='flex-1 min-w-0 flex gap-2 items-center ps-8'>
                      <span className='size-0.5 bg-neutral-500 rounded-full shrink-0' />
                      <span className='truncate font-sansation font-extralight text-sm'>{tab.title}</span>
                    </span>
                  )}
                  {tab.pinned && <span className='text-xs text-neutral-400 shrink-0'>(Pinned)</span>}
                </button>
                <button
                  onClick={() => void handleRemoveTab(tab)}
                  className='opacity-0 group-hover:opacity-100 p-1 text-red-500 hover:text-red-400 cursor-pointer shrink-0'
                  aria-label={`Remove tab ${tab.title}`}
                  data-tooltip-id={`remove-${tab.id}`}
                  data-tooltip-content={activeSession ? 'Remove Tab' : activeWindow ? 'Close Tab' : ''}
                  data-tooltip-delay-show={500}
                  disabled={tab.pinned}
                >
                  <X size={18} aria-hidden='true' />
                </button>
                <Tooltip
                  id={`remove-${tab.id}`}
                  place='bottom-end'
                  className='!bg-[#3a3a3a] !text-neutral-200 !rounded-lg !font-sansation !text-sm !mt-2 tracking-wider z-50'
                />
              </div>
            );
          });

          return elements;
        })()}
      </div>
    </div>
  );
};
