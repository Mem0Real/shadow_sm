import { useAtomValue, useSetAtom } from 'jotai';
import { searchQueryAtom, selectedWindowAtom, windowsAtom } from '@/frontend/utils/atoms';
import { useMemo, useState } from 'react';
import { WindowItem } from '@/frontend/components/WindowItem';
import { getHelpers } from '@/shared/helpers';
import { getTabActions } from '@/frontend/utils/tabActions';
import type { WindowDef } from '@/shared/definitions';
import { useWindowActions } from '@/frontend/utils/windowActions';

export const Windows = () => {
  const [hovering, setHovering] = useState<number>(-1);
  const [editingWindowId, setEditingWindowId] = useState<number | null>(null);

  const windows = useAtomValue(windowsAtom);
  const setActiveWindow = useSetAtom(selectedWindowAtom);
  const searchQuery = useAtomValue(searchQueryAtom);

  const { focusWindow, generateTitle } = getHelpers();
  const { checkTabsValidity } = getTabActions();
  const { selectWindow, saveWindow } = useWindowActions();

  const filteredWindows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return windows;
    return windows.filter(
      (w) =>
        w.name?.toLowerCase().includes(q) ||
        w.tabs?.some((t) => t.title?.toLowerCase().includes(q) || t.url?.toLowerCase().includes(q))
    );
  }, [windows, searchQuery]);

  const hasValidWindows = useMemo(() => {
    return filteredWindows.some(checkTabsValidity);
  }, [filteredWindows, checkTabsValidity]);

  const handleOpen = async (windowId: number) => {
    window.close();
    await focusWindow(windowId);
  };

  const handleUpdate = async (win: WindowDef) => {
    try {
      await selectWindow(win);
    } catch (error) {
      console.log('Error showing tabs: ', error);
    }
  };

  const saveTitle = async (title: string, win: WindowDef, force?: boolean) => {
    const updatedWindow = { ...win };
    const newName = title === '' ? generateTitle(updatedWindow, '', title, force) : title;
    updatedWindow.name = newName;

    try {
      await saveWindow(updatedWindow);
    } catch (error) {
      console.log('Saving title encountered a problem', error);
    }
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, newName: string, currentWindow: WindowDef) => {
    if (e.key === 'Enter') {
      void saveTitle(newName, currentWindow, true);
      setEditingWindowId(null);
      window.getSelection()?.removeAllRanges();
    } else if (e.key === 'Escape') {
      setEditingWindowId(null);
      setActiveWindow(currentWindow);
      window.getSelection()?.removeAllRanges();
    }
  };

  return (
    <div className='flex flex-col gap-2'>
      <div className='sticky top-0 bg-[#1e1e1e] z-3 border-b border-neutral-800'>
        <h2 className='px-3 py-2 text-base font-normal text-neutral-300 font-sansation'>Unsaved Windows</h2>
      </div>

      <div className='flex flex-col gap-1 ps-1'>
        {filteredWindows.length !== 0 && hasValidWindows ? (
          filteredWindows.map((win) => (
            <WindowItem
              key={win.id}
              currentWindow={win}
              editingWindowId={editingWindowId}
              setEditingWindowId={setEditingWindowId}
              hovering={hovering}
              setHovering={setHovering}
              handleOpen={handleOpen}
              handleUpdate={handleUpdate}
              onInputKeyDown={onInputKeyDown}
              saveTitle={saveTitle}
            />
          ))
        ) : (
          <p className='ps-4 text-sm font-sansation font-light text-neutral-500 tracking-wide italic cursor-default'>
            No valid windows
          </p>
        )}
      </div>
    </div>
  );
};
