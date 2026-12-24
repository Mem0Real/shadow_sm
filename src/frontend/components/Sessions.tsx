import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import type { Session } from '@shared/definitions';
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';

import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';

import { searchQueryAtom, selectedSessionAtom, sessionsAtom } from '@/frontend/utils/atoms';
import { useSessionActions } from '@/frontend/utils/sessionActions';
import { SessionItem } from '@/frontend/components/SessionItem';
import { useMemo, useState } from 'react';
import { getHelpers } from '@/shared/helpers';

export const Sessions = () => {
  const [hovering, setHovering] = useState('');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);

  const [sessions, setSessions] = useAtom(sessionsAtom);
  const setActiveSession = useSetAtom(selectedSessionAtom);
  const searchQuery = useAtomValue(searchQueryAtom);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.name?.toLowerCase().includes(q) ||
        s.tabs?.some((t) => t.title?.toLowerCase().includes(q) || t.url?.toLowerCase().includes(q))
    );
  }, [sessions, searchQuery]);

  const { generateTitle } = getHelpers();
  const { selectSession, deleteSession, openSession, saveSessions, renameSession } = useSessionActions();

  const sensors = useSensors(useSensor(PointerSensor));

  const handleActivate = async (session: Session) => {
    try {
      selectSession(session);
    } catch (error) {
      console.log('Error showing tabs: ', error);
    }
  };

  const handleDelete = async (session: Session) => {
    try {
      await deleteSession(session);
    } catch (error) {
      console.log(`Error removing session(${session.sessionId}): `, error);
    }
  };

  const handleDragStart = () => {
    document.body.classList.add('cursor-grabbing');
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = sessions.findIndex((s) => s.sessionId === active.id);
      const newIndex = sessions.findIndex((s) => s.sessionId === over.id);
      if (oldIndex !== -1 && newIndex !== -1) {
        const reordered = [...sessions];
        const [moved] = reordered.splice(oldIndex, 1);
        reordered.splice(newIndex, 0, moved);

        setSessions(reordered);
        await saveSessions(reordered);
      }
    }

    document.body.classList.remove('cursor-grabbing');
  };

  const saveTitle = async (title: string, session: Session) => {
    const newName = title === '' ? generateTitle({ ...session }, 'session') : title;

    try {
      await renameSession(sessions, session.sessionId, newName!);
    } catch (error) {
      console.log('Error renaming session: ', error);
    }
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, newName: string, currentSession: Session) => {
    if (e.key === 'Enter') {
      void saveTitle(newName, currentSession);
      setEditingSessionId(null);
      window.getSelection()?.removeAllRanges();
    } else if (e.key === 'Escape') {
      setEditingSessionId(null);
      setActiveSession(currentSession);
      window.getSelection()?.removeAllRanges();
    }
  };

  return (
    <div className='flex flex-col gap-2 pb-4'>
      <div className='sticky top-0 bg-[#1e1e1e] z-3 border-b border-neutral-800'>
        <h2 className='px-3 py-2 text-base font-normal font-sansation text-neutral-300'>Sessions</h2>
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        modifiers={[restrictToVerticalAxis]}
      >
        <SortableContext items={filteredSessions.map((s) => s.sessionId)} strategy={verticalListSortingStrategy}>
          <div className='flex flex-col gap-1 ps-1 custom-scrollbar space-y-1 cursor-pointer'>
            {filteredSessions.length ? (
              filteredSessions.map((session) => (
                <SessionItem
                  key={session.sessionId}
                  currentSession={session}
                  onActivate={handleActivate}
                  onDelete={handleDelete}
                  onDoubleClick={(e) => {
                    void openSession(e, session, sessions);
                    e.stopPropagation();
                  }}
                  editingSessionId={editingSessionId}
                  setEditingSessionId={setEditingSessionId}
                  hovering={hovering}
                  setHovering={setHovering}
                  onInputKeyDown={onInputKeyDown}
                  saveTitle={saveTitle}
                />
              ))
            ) : (
              <p className='ps-4 text-sm font-sansation font-light text-neutral-500 tracking-wide italic cursor-default'>
                No saved sessions
              </p>
            )}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
};
