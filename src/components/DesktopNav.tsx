import React from 'react';
import { Feedback, Folder, FolderPlus, PanelLeftOpen, Search } from './icons';
import { openFeedback } from './Feedback';
import { HoverTooltip } from './HoverTooltip';
import { NAV, isCurrent, type NavItem } from './navItems';
import { bookDrop } from './home/bookDrag';
import { folderCounts } from '../utils/library';
import type { Library } from '../hooks/useLibrary';
import { Screen, TransitionType } from '../types';
import logo from '../assets/images/marginalia-logo.png';

interface DesktopNavProps {
  currentScreen: Screen;
  /** The folder on screen, when `currentScreen` is 'folder'. */
  currentFolderId?: string | null;
  onNavigate: (screen: Screen, transition?: TransitionType) => void;
  onOpenFolder: (id: string) => void;
  library: Library;
  /** Icons only. App decides: the window's width and the reader, until the reader's own choice is saved. */
  rail: boolean;
  onToggleRail: () => void;
  onOpenSearch: () => void;
}

/** One line of the sidebar. In the rail its label shows beside it on hover and keyboard focus. */
const Item: React.FC<
  {
    icon: React.ElementType;
    label: string;
    rail: boolean;
    current?: boolean;
    count?: number;
  } & React.ButtonHTMLAttributes<HTMLButtonElement>
> = ({ icon: Icon, label, rail, current, count, ...button }) => {
  const el = (
    <button type="button" className="nav-item" aria-current={current ? 'page' : undefined} {...button}>
      <Icon />
      <span className={rail ? 'sr-only' : undefined}>{label}</span>
      {count !== undefined && !rail && <span className="count">{count.toLocaleString()}</span>}
    </button>
  );
  return rail ? (
    <HoverTooltip label={label} side="right" className="w-full">
      {el}
    </HoverTooltip>
  ) : (
    el
  );
};

/** Shama's credit. `hidden` keeps its height, so nothing above it moves. */
export const SideCredit: React.FC<{ hidden?: boolean }> = ({ hidden }) => (
  <div className="side-credit" aria-hidden={hidden || undefined}>
    <b>Marginalia • Annotator</b>
    <p>For close readers,</p>
    <p>
      Built with care by
      <br />
      Shama Iqbal Hussain.
    </p>
  </div>
);

export const DesktopNav: React.FC<DesktopNavProps> = ({
  currentScreen,
  currentFolderId,
  onNavigate,
  onOpenFolder,
  library,
  rail,
  onToggleRail,
  onOpenSearch
}) => {
  const { docs, folders, foldersFailed, status } = library;
  const counts = folderCounts(docs);
  const go = (item: NavItem) => () => {
    if (currentScreen !== item.screen) onNavigate(item.screen, item.transition);
  };
  const link = (item: NavItem) => ({ icon: item.icon, label: item.label, rail, current: isCurrent(item, currentScreen), onClick: go(item) });
  const toggleLabel = rail ? 'Expand sidebar' : 'Collapse sidebar';

  return (
    <aside id="desktop-sidebar-nav" className="side hidden md:flex" data-rail={rail || undefined}>
      {/* Also a drag handle: on macOS the window buttons sit in this corner, and the rest of the row is
          the only chrome the window has left to be moved by. */}
      <div className="app-drag side-brand">
        <button type="button" onClick={() => onNavigate('home', 'push_back')} aria-label="Marginalia, My Collections">
          {/* The wordmark does not fit the rail, so the app icon stands in for it. */}
          <img src={rail ? '/favicon.png' : logo} alt="" />
        </button>
        <p className={rail ? 'sr-only' : undefined}>Personal Atelier for Margins</p>
      </div>

      <nav className="side-nav" aria-label="Main">
        <Item {...link(NAV.upload)} className="nav-item nav-add" />
        <Item icon={Search} label="Search" rail={rail} onClick={onOpenSearch} />

        <hr />
        <Item {...link(NAV.home)} count={status === 'ready' ? docs.length : undefined} {...bookDrop((id) => void library.moveBook(id, null))} />
        <Item {...link(NAV.tracker)} />

        <div className="side-folders" data-empty={folders.length === 0 || undefined}>
          <div className="side-folders-head">
            {!rail && <span id="side-folders-label">Folders</span>}
            <HoverTooltip label="New folder" side="right">
              <button type="button" className="icon-btn small" aria-label="New folder" onClick={() => library.setOverlay({ kind: 'newFolder' })}>
                <FolderPlus />
              </button>
            </HoverTooltip>
          </div>
          {foldersFailed && !rail && (
            <p className="side-note">
              Your folders could not be read.{' '}
              <button type="button" onClick={() => void library.refresh()}>
                Try again
              </button>
            </p>
          )}
          {folders.length > 0 ? (
            <ul aria-label="Folders" className="space-y-0.5">
              {folders.map((f) => (
                <li key={f.id}>
                  <Item
                    icon={Folder}
                    label={f.name}
                    rail={rail}
                    current={currentScreen === 'folder' && currentFolderId === f.id}
                    count={counts.get(f.id) ?? 0}
                    onClick={() => onOpenFolder(f.id)}
                    {...bookDrop((id) => void library.moveBook(id, f.id))}
                  />
                </li>
              ))}
            </ul>
          ) : (
            !rail && !foldersFailed && status === 'ready' && <p className="side-note">Drag books into a folder to keep them together.</p>
          )}
        </div>

        <div className="flex-1 min-h-3" />
        <Item {...link(NAV.settings)} />
        <Item {...link(NAV.help)} />
        <Item icon={Feedback} label="Send feedback" rail={rail} onClick={openFeedback} />
      </nav>

      {/* The same height in both states: the credit below keeps its place while hidden in the rail. */}
      <div className="side-foot">
        <HoverTooltip label={toggleLabel} side="right">
          <button
            type="button"
            onClick={onToggleRail}
            aria-label={toggleLabel}
            aria-expanded={!rail}
            aria-controls="desktop-sidebar-nav"
            className="icon-btn"
          >
            <PanelLeftOpen />
          </button>
        </HoverTooltip>
      </div>
      <SideCredit hidden={rail} />
    </aside>
  );
};
