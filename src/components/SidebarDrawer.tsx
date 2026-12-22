import React from 'react';
import { X, Feedback, Folder, FolderPlus, Search } from './icons';
import { NAV, isCurrent, type NavItem } from './navItems';
import type { Library } from '../hooks/useLibrary';
import { openFeedback } from './Feedback';
import { SideCredit } from './DesktopNav';
import { Screen, TransitionType } from '../types';
import { AnimatePresence, motion } from 'motion/react';
import logo from '../assets/images/marginalia-logo.png';

interface SidebarDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (screen: Screen, transition?: TransitionType) => void;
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
  currentScreen,
  currentFolderId,
  onOpenFolder,
  onOpenSearch,
  library
}) => {
  const line = (key: string, Icon: React.ElementType, label: string, current: boolean, act: () => void, className = '') => (
    <button
      key={key}
      type="button"
      className={`nav-item ${className}`}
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
  const link = (item: NavItem, className?: string) => line(item.screen, item.icon, item.label, isCurrent(item, currentScreen), () => onNavigate(item.screen, item.transition), className);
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
            className="drawer"
          >
            <div className="drawer-brand">
              <div>
                <img src={logo} alt="Marginalia" />
                <p>Personal Atelier for Margins</p>
              </div>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close menu">
                <X />
              </button>
            </div>

            <nav className="drawer-nav" aria-label="Main">
              {link(NAV.upload, 'nav-add')}
              {line('search', Search, 'Search', false, onOpenSearch)}
              <hr />
              {link(NAV.home)}
              {link(NAV.tracker)}
              <h3>Folders</h3>
              {library.folders.map((f) =>
                line(f.id, Folder, f.name, currentScreen === 'folder' && currentFolderId === f.id, () => onOpenFolder(f.id))
              )}
              {line('new-folder', FolderPlus, 'New folder…', false, () => library.setOverlay({ kind: 'newFolder' }))}
              <hr />
              {link(NAV.settings)}
              {link(NAV.help)}
              {line('feedback', Feedback, 'Send feedback', false, openFeedback)}
            </nav>

            <SideCredit />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
