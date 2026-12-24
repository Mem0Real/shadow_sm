import { atom } from 'jotai';

export const ignoreChangeAtom = atom<boolean>(false);
export const sessionWindowIdsAtom = atom<number[]>([]);
