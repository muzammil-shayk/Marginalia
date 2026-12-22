import { useSyncExternalStore } from 'react';
import { readingAudio } from './engine';

/** The app's sound as it is now: what plays, loads or failed, and what is chosen. */
export const useReadingAudio = () => useSyncExternalStore(readingAudio.subscribe, readingAudio.getState);
