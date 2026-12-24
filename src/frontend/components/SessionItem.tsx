import type { Session } from '@/shared/definitions';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useEffect, useRef, useState } from 'react';
import { PenLineIcon, Trash } from 'lucide-react';
import { useAtomValue } from 'jotai';
import { selectedSessionAtom } from '@/frontend/utils/atoms';

interface SessionItemProps {
  currentSession: Session;
  editingSessionId: string | null;
  setEditingSessionId: (id: string | null) => void;
  hovering: string;
  setHovering: (id: string) => void;
  onInputKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, newName: string, currentSession: Session) => void;
  saveTitle: (title: string, session: Session) => void;
  onActivate: (session: Session) => void;
  onDelete: (session: Session) => void;
  onDoubleClick: (e: React.MouseEvent) => void;
}

export const SessionItem = ({
  currentSession,
  editingSessionId,
  setEditingSessionId,
  setHovering,
  onInputKeyDown,
  saveTitle,
  onActivate,
  onDelete,
  onDoubleClick,
}: SessionItemProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [titleValue, setTitleValue] = useState(currentSession.name || '');

  const isEditing = editingSessionId === currentSession.sessionId;

  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: currentSession.sessionId,
  });

  const activeSession = useAtomValue(selectedSessionAtom);
  const isActive = activeSession?.sessionId === currentSession.sessionId;
  const isLiveOpen = Boolean(currentSession.isOpen || (currentSession.windowId && currentSession.windowId > 0));

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const handleEdit = () => {
    if (!isEditing) {
      setEditingSessionId(currentSession.sessionId);
    }
    setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
  };

  useEffect(() => {
    if (!isEditing) {
      setTitleValue(currentSession.name || '');
    }
  }, [currentSession.name, isEditing]);

  return (
    <div
      ref={setNodeRef}
      style={style}
      role='button'
      tabIndex={0}
      className={`relative group w-full overflow-hidden gap-1 text-sm text-neutral-300 ps-3 py-2 rounded-md flex items-center justify-between hover:bg-neutral-800/50 transition-colors outline-none ${
        isActive ? 'bg-neutral-800' : 'bg-transparent'
      } ${isDragging ? 'cursor-grabbing' : isEditing ? 'cursor-text' : 'cursor-pointer select-none'}`}
      onClick={(e) => {
        onActivate(currentSession);
        e.stopPropagation();
      }}
      onDoubleClick={onDoubleClick}
      onMouseEnter={() => setHovering(currentSession.sessionId)}
      onMouseLeave={() => setHovering('')}
      onMouseDown={(e) => {
        if (!isEditing && e.detail > 1) {
          e.preventDefault();
        }
      }}
    >
      <span className='flex-1 min-w-0 flex items-center gap-2'>
        <svg
          {...listeners}
          className={`w-4 h-4 shrink-0 text-neutral-500 group-hover:text-neutral-300 transition-colors ${
            !isDragging && 'hover:cursor-grab'
          }`}
          fill='none'
          stroke='currentColor'
          strokeWidth='2'
          viewBox='0 0 24 24'
        >
          <path strokeLinecap='round' strokeLinejoin='round' d='M4 6h16M4 12h16M4 18h16' />
        </svg>
        {isActive && <span className='absolute left-0 top-0 bottom-0 w-1 bg-blue-500 rounded-r' />}
        {isLiveOpen && (
          <span
            className='w-1.5 h-1.5 rounded-full bg-emerald-400/85 shrink-0'
            title='Open & syncing'
            aria-label='Open and syncing'
          />
        )}
        <input
          ref={inputRef}
          tabIndex={isEditing ? 0 : -1}
          className={`flex-1 min-w-0 w-full truncate font-sansation text-sm tracking-wider outline-none bg-transparent ${
            isEditing ? 'editing text-neutral-100 px-1 rounded' : 'text-neutral-300 pointer-events-none'
          } ${isDragging ? 'cursor-grabbing' : isEditing ? 'cursor-text' : 'cursor-pointer select-none'}`}
          value={titleValue}
          readOnly={!isEditing}
          onFocus={(e) => {
            if (!isEditing) e.currentTarget.blur();
          }}
          onClick={(e) => {
            if (isEditing) e.stopPropagation();
          }}
          onChange={(e) => setTitleValue(e.target.value)}
          onBlur={(e) => {
            if (isEditing) {
              saveTitle(e.target.value, currentSession);
              setEditingSessionId(null);
            }
          }}
          onKeyDown={(e) => {
            if (isEditing) e.stopPropagation();
            if (e.key === 'Escape') {
              setTitleValue(currentSession.name || '');
            }
            onInputKeyDown(e, titleValue, currentSession);
          }}
        />
      </span>

      <div className={`${isEditing ? 'flex' : 'hidden group-hover:flex'} items-center gap-0 pe-2 shrink-0`}>
        <button
          type='button'
          className={`text-blue-600 hover:text-blue-400 px-1 transition-colors duration-300 ${
            isDragging ? 'cursor-grabbing' : 'cursor-pointer'
          }`}
          onClick={(e) => {
            handleEdit();
            e.stopPropagation();
          }}
        >
          <PenLineIcon size={18} strokeWidth={1} />
        </button>
        <button
          type='button'
          className={`text-rose-700 hover:text-rose-500 px-1 transition-colors duration-300 ${
            isDragging ? 'cursor-grabbing' : 'cursor-pointer'
          }`}
          onClick={(e) => {
            onDelete(currentSession);
            e.stopPropagation();
          }}
        >
          <Trash size={18} strokeWidth={1} />
        </button>
      </div>
    </div>
  );
};
