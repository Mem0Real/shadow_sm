import { getTabActions } from '@/frontend/utils/tabActions';
import { selectedWindowAtom } from '@/frontend/utils/atoms';
import type { WindowDef } from '@/shared/definitions';
import { getHelpers } from '@/shared/helpers';
import { useAtomValue } from 'jotai';
import { Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Tooltip } from 'react-tooltip';

interface WindowItemProps {
  currentWindow: WindowDef;
  editingWindowId: number | null;
  setEditingWindowId: (id: number | null) => void;
  hovering: number;
  setHovering: (id: number) => void;
  handleOpen: (windowId: number) => void;
  handleUpdate: (window: WindowDef) => void;
  onInputKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, newName: string, currentWindow: WindowDef) => void;
  saveTitle: (title: string, window: WindowDef, force?: boolean) => void;
}

export const WindowItem = ({
  currentWindow,
  setEditingWindowId,
  editingWindowId,
  hovering,
  setHovering,
  handleOpen,
  handleUpdate,
  onInputKeyDown,
  saveTitle,
}: WindowItemProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const isEditing = editingWindowId === currentWindow.id;

  const { checkTabsValidity } = getTabActions();
  const { isValidTab } = getHelpers();

  const getDefaultTitle = () => {
    const tabs = currentWindow.tabs?.filter(isValidTab);
    return tabs?.[0]?.title || '';
  };

  const [titleValue, setTitleValue] = useState(getDefaultTitle);

  const activeWindow = useAtomValue(selectedWindowAtom);
  const isActive = activeWindow?.id === currentWindow.id;

  useEffect(() => {
    if (!isEditing) {
      const tabs = currentWindow.tabs?.filter(isValidTab);
      setTitleValue(tabs?.[0]?.title || '');
    }
  }, [currentWindow.tabs, isEditing, isValidTab]);

  const validWindow = checkTabsValidity(currentWindow);
  if (!validWindow) return null;

  const handleCreate = () => {
    if (!isEditing) {
      setEditingWindowId(currentWindow.id);
    }
    setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.classList.add('editing');
      inputRef.current?.select();
    }, 0);
  };

  return (
    <div
      role='button'
      tabIndex={0}
      className={`relative w-full text-sm font-base text-neutral-300 ps-3 py-2 rounded-md flex items-center justify-between hover:bg-neutral-800/50 transition-colors cursor-pointer ${
        isActive ? 'bg-neutral-800' : 'bg-transparent'
      }`}
      onClick={() => handleUpdate(currentWindow)}
      onDoubleClick={(e) => {
        handleOpen(currentWindow.id);
        e.stopPropagation();
      }}
      onMouseOver={() => setHovering(currentWindow.id)}
      onMouseOut={() => setHovering(-1)}
    >
      <span className='flex items-center gap-2'>
        {isActive && <span className='absolute left-0 top-0 bottom-0 w-1 bg-blue-500 rounded-r' />}
        <input
          ref={inputRef}
          className={`truncate max-w-96 font-sansation text-sm tracking-wider outline-none bg-transparent ${
            isEditing ? 'text-neutral-200' : 'text-neutral-400'
          } ${isEditing ? 'cursor-text' : 'cursor-pointer'}`}
          value={titleValue}
          readOnly={!isEditing}
          onChange={(e) => setTitleValue(e.target.value)}
          onBlur={(e) => {
            if (isEditing) {
              saveTitle(e.target.value, currentWindow);
              setEditingWindowId(null);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setTitleValue(getDefaultTitle());
            }
            onInputKeyDown(e, titleValue, currentWindow);
          }}
        />
      </span>

      {hovering === currentWindow.id && (
        <button
          type='button'
          className='absolute right-4 z-5 hover:cursor-pointer text-[#5d942e] hover:text-[#77b93d]'
          onClick={(e) => {
            handleCreate();
            e.preventDefault();
            e.stopPropagation();
          }}
          data-tooltip-id='add'
          data-tooltip-content='Save Window'
          data-tooltip-delay-show={500}
        >
          <Plus size={22} aria-hidden='true' />

          <Tooltip
            id='add'
            place='bottom-start'
            className='!bg-[#3a3a3a] !text-white !rounded-lg !font-sansation !text-[13px] !mt-2 tracking-wider z-50'
          />
        </button>
      )}
    </div>
  );
};
