import React from 'react';
import { X, Feedback, Folder, FolderPlus, Search } from './icons';
import { NAV, isCurrent, type NavItem } from './navItems';
import type { Library } from '../hooks/useLibrary';
import { openFeedback } from './Feedback';
import { Screen, TransitionType } from '../types';
import { AnimatePresence, motion } from 'motion/react';
import logo from '../assets/images/marginalia-logo.png';

interface SidebarDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (screen: Screen, transition?: TransitionType) => void;
  isDark?: boolean;
  currentScreen: Screen;
  currentFolderId?: string | null;
  onOpenFolder: (id: string) => void;
  onOpenSearch: () => void;
  library: Library;
}

export const SidebarDrawer: React.FC<SidebarDrawerProps> = ({
  isOpen,
  onClose,
  onNavigate,
  isDark = false,
  currentScreen,
  currentFolderId,
  onOpenFolder,
  onOpenSearch,
  library
}) => {
  const line = (key: string, Icon: React.ElementType, label: string, current: boolean, act: () => void) => (
    <button
      key={key}
      type="button"
      className="nav-item"
      aria-current={current ? 'page' : undefined}
      onClick={() => {
        onClose();
        act();
      }}
    >
      <Icon />
      <span>{label}</span>
    </button>
  );
  const link = (item: NavItem) => line(item.screen, item.icon, item.label, isCurrent(item, currentScreen), () => onNavigate(item.screen, item.transition));
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
          />

          {/* Drawer Panel */}
          <motion.div 
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
            className={`relative z-10 w-72 max-w-[80vw] h-full overflow-y-auto p-6 flex flex-col justify-between gap-6 shadow-2xl border-r ${
              isDark ? 'bg-night-1 border-stone-800 text-paper' : 'bg-paper border-stone-200 text-stone-900'
            }`}
          >
            <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-stone-200 dark:border-stone-800">
            <h2>
              <img src={logo} alt="Marginalia" className="block h-auto w-auto max-h-16 max-w-full shrink-0 dark:box-content dark:max-w-[calc(100%-1rem)] dark:bg-paper dark:rounded-2xl dark:p-2" />
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="p-1 rounded-lg text-muted hover:text-stone-600 dark:hover:text-stone-200"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-0.5 text-[14px]" aria-label="Main">
            {link(NAV.home)}
            {library.folders.map((f) =>
              line(f.id, Folder, f.name, currentScreen === 'folder' && currentFolderId === f.id, () => onOpenFolder(f.id))
            )}
            {line('new-folder', FolderPlus, 'New folder…', false, () => library.setOverlay({ kind: 'newFolder' }))}
            {link(NAV.tracker)}
            {line('search', Search, 'Search', false, onOpenSearch)}
            {link(NAV.upload)}
            {link(NAV.settings)}
            {link(NAV.help)}
            {line('feedback', Feedback, 'Send feedback', false, openFeedback)}
          </nav>
        </div>

        {/* Footer info */}
        <div className="pt-4 border-t border-stone-200 dark:border-stone-800 text-[11px] text-muted space-y-1 font-spine">
          <p className="text-[14px] text-gold">Marginalia</p>
          <p>Mindful reading, kept in the margins</p>
          <p className="italic pt-1">
            For close readers,
            <br />
            Built with care by Shama Iqbal Hussain.
          </p>
        </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
