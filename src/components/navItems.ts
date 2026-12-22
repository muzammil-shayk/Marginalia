/** Where the app's navigation goes: the sidebar, the phone's drawer and its bottom bar share this list. */

import { BookMarked, BookOpen, FilePlus2, Question, Settings } from './icons';
import type { Screen, TransitionType } from '../types';

export interface NavItem {
  screen: Screen;
  label: string;
  icon: React.ElementType;
  transition: TransitionType;
}

export const NAV = {
  home: { screen: 'home', label: 'My Collections', icon: BookOpen, transition: 'push_back' },
  tracker: { screen: 'tracker', label: 'My Margins Tracker', icon: BookMarked, transition: 'push' },
  upload: { screen: 'upload', label: 'Add Document', icon: FilePlus2, transition: 'push' },
  settings: { screen: 'settings', label: 'Settings', icon: Settings, transition: 'push' },
  help: { screen: 'help', label: 'Help', icon: Question, transition: 'push' }
} satisfies Record<string, NavItem>;

/** The item for a screen. A book being read still belongs to My Collections. */
export const isCurrent = (item: NavItem, screen: Screen) =>
  item.screen === screen || (item.screen === 'home' && (screen === 'reader' || screen === 'workspace'));
