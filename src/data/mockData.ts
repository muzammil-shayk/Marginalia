import { UserSettings } from '../types';
import { DEFAULT_VARIANTS } from '../audio/settings';

/** Preferences a fresh installation starts with, before the user changes anything. */
export const initialSettings: UserSettings = {
  name: 'Reader',
  typography: 'Literata (Default)',
  fontSize: 18,
  darkMode: false,
  readerMode: false,
  activeThemes: [
    { id: '1', name: 'Key Concepts', color: '#52796f' },
    { id: '2', name: 'Questions', color: '#5e60ce' },
    { id: '3', name: 'Metaphors', color: '#d97706' }
  ],
  terminologyColor: '#0ea5e9',
  pageTurnSound: true,
  ambience: {},
  soundVariants: { ...DEFAULT_VARIANTS }
};
