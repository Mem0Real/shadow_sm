import type { Session, Tab, Group, ExportedSessionData } from '@/shared/definitions';

export const exportSessions = async (sessions: Session[]): Promise<void> => {
  try {
    // Prepare export data
    const exportData: ExportedSessionData = {
      sessions: sessions.map((session) => ({
        ...session,
        windowId: -1,
      })),
    };

    // Create JSON blob
    const jsonString = JSON.stringify(exportData, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    // Trigger download
    const link = document.createElement('a');
    link.href = url;
    link.download = `sessions-${new Date().toISOString()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Error exporting sessions:', error);
    throw new Error('Failed to export sessions');
  }
};

export const importSessions = async (
  file: File,
  existingSessions: Session[],
  saveSessions: (sessions: Session[]) => Promise<void>
) => {
  try {
    const text = await file.text();
    const data: ExportedSessionData = JSON.parse(text);

    // Validate data
    if (!data.sessions || !Array.isArray(data.sessions)) {
      throw new Error('Invalid session data: missing sessions array');
    }

    const validSessions: Session[] = [];
    for (const session of data.sessions) {
      if (
        !session.sessionId ||
        !session.tabs ||
        !Array.isArray(session.tabs) ||
        !session.groups ||
        !Array.isArray(session.groups)
      ) {
        console.warn('Skipping invalid session:', session);
        continue;
      }

      console.log('Importing: ', session);

      // Validate tabs
      const validTabs = session.tabs.filter((tab): tab is Tab => {
        return (
          typeof tab.id === 'number' &&
          typeof tab.title === 'string' &&
          typeof tab.url === 'string' &&
          typeof tab.index === 'number' &&
          typeof tab.uuid === 'string' &&
          typeof tab.pinned === 'boolean' &&
          (typeof tab.groupId === 'number' || tab.groupId === undefined) &&
          (typeof tab.groupTitle === 'string' || tab.groupTitle === undefined)
        );
      });

      // Validate groups
      const validGroups = session.groups.filter((group): group is Group => {
        return (
          typeof group.id === 'number' &&
          typeof group.title === 'string' &&
          typeof group.collapsed === 'boolean' &&
          (group.color === undefined || typeof group.color === 'string')
        );
      });

      const newSession: Session = {
        ...session,
        sessionId: crypto.randomUUID(),
        tabs: validTabs,
        groups: validGroups,
        windowId: -1,
      };

      validSessions.push(newSession);
    }

    const totalSessions = [...existingSessions, ...validSessions];

    await saveSessions(totalSessions);
  } catch (error) {
    console.error('Error importing sessions:', error);
    throw new Error('Failed to import sessions: ' + (error as Error).message);
  }
};
