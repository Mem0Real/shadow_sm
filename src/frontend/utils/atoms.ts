import { atom } from 'jotai';
import type { Setting, Session, WindowDef, Tab } from '@shared/definitions';

export const windowsAtom = atom<WindowDef[]>([]);
export const sessionsAtom = atom<Session[]>([]);
export const selectedSessionAtom = atom<Session | null>();
export const selectedWindowAtom = atom<WindowDef | null>();

export const currentTabsAtom = atom<Tab[] | null>();
export const settingsAtom = atom<Setting>({ skipDeleteConfirm: false });

export const revalidateAtom = atom<boolean>(false);
export const revalidateWindowsAtom = atom<boolean>(false);
export const revalidateSessionsAtom = atom<boolean>(false);
export const searchQueryAtom = atom<string>('');
