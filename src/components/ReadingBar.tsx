/**
 * The parts the PDF workspace and the text reader build their two bars from: the head (the book, its
 * views and its menus) and the tool row's buttons.
 */

import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, ChevronDown, CollapseIcon, Loader2, Maximize2, Minimize2, MoreHorizontal, Redo2, Search, Undo2 } from './icons';
import { HoverTooltip } from './HoverTooltip';
import { FOCUS_HOTKEY } from './FocusMode';
import { FIND_SHORTCUT, type DocumentFind } from './FindBar';
import { COLLAPSE_HOTKEY } from './reader/useReaderCollapse';
import { ThemeQuickCreate } from './pdf/SelectionPopover';
import { TOOL_HOTKEYS, themeShortcut, withShortcut } from './pdf/workspaceKeys';
import { useDismiss } from './pdf/useDismiss';
import { SoundControl } from './SoundControl';
import { appRoot, Dialog } from './ui/Dialog';
import { PopMenu, popClass } from './ui/PopMenu';
import { ThemeFlag } from './ui/ThemeFlag';
import type { ThemeStore } from './themeStore';
import type { UserSettings } from '../types';
import { plural } from '../utils/plural';

const IS_APPLE = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
/** macOS draws the window's own buttons over the page in the desktop app. */
const LIGHTS = IS_APPLE && /electron/i.test(navigator.userAgent);

/** A press must not clear the text the reader has selected: they may be about to mark it. */
const keepSelection = (e: React.MouseEvent) => e.preventDefault();

/** Below these widths of the tool row the view controls fold into one button, then labels go. */
export function useBarWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(Infinity);
  useLayoutEffect(() => {
    const row = ref.current!;
    const measure = () => setWidth(row.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, []);
  // 24: the row's own side padding.
  return { ref, folded: width <= 1134, tight: width <= 954 };
}

/** An icon button with its name on hover. `aria-pressed` and the rest pass through. */
export const BarButton: React.FC<{ tip: string; icon: React.ElementType } & React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ tip, icon: Icon, ...rest }) => (
  <HoverTooltip label={tip}>
    <button type="button" className="icon-btn" aria-label={tip} {...rest}>
      <Icon weight={rest['aria-pressed'] === true ? 'fill' : 'regular'} />
    </button>
  </HoverTooltip>
);

export const ToolButton: React.FC<{ id: string; label: string; hint: string; icon: React.ElementType; active: boolean; acts?: boolean; onTap: () => void }> = ({
  id,
  label,
  hint,
  icon,
  active,
  acts,
  onTap
}) => {
  const key = TOOL_HOTKEYS[id as keyof typeof TOOL_HOTKEYS];
  return (
    <BarButton
      icon={icon}
      tip={withShortcut(acts ? `${label} the selected text` : hint, key)}
      aria-label={withShortcut(label, key)}
      aria-keyshortcuts={key}
      aria-pressed={active}
      data-mark-tool
      data-acts={acts || undefined}
      onMouseDown={keepSelection}
      onClick={onTap}
    />
  );
};

export const UndoRedo: React.FC<{ canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void }> = ({ canUndo, canRedo, undo, redo }) => (
  <>
    <BarButton icon={Undo2} tip={`Undo (${IS_APPLE ? '⌘' : 'Ctrl+'}Z)`} aria-label="Undo" disabled={!canUndo} onMouseDown={keepSelection} onClick={undo} />
    <BarButton icon={Redo2} tip={`Redo (${IS_APPLE ? '⇧⌘' : 'Ctrl+Shift+'}Z)`} aria-label="Redo" disabled={!canRedo} onMouseDown={keepSelection} onClick={redo} />
  </>
);

/** A button and its menu (`ui/PopMenu`): rows are `.pop-row` menu items. */
export const BarMenu: React.FC<{
  label: string;
  tip?: string;
  className?: string;
  button: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
}> = ({ label, tip, className = 'btn plain', button, children }) => {
  const [anchor, setAnchor] = useState<{ el: HTMLElement } | null>(null);
  const close = () => setAnchor(null);
  const opener = (
    <button
      type="button"
      className={className}
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={Boolean(anchor)}
      data-open={anchor ? '' : undefined}
      onMouseDown={keepSelection}
      onClick={(e) => setAnchor(anchor ? null : { el: e.currentTarget })}
    >
      {button}
    </button>
  );
  return (
    <>
      {tip ? <HoverTooltip label={tip}>{opener}</HoverTooltip> : opener}
      {anchor && (
        <PopMenu anchor={anchor} label={label} onClose={close}>
          <div onMouseDown={keepSelection}>{children(close)}</div>
        </PopMenu>
      )}
    </>
  );
};

/** A button and a panel of controls that stays open while they are used. */
export const BarPanel: React.FC<{
  label: string;
  tip?: string;
  panelLabel: string;
  button: React.ReactNode;
  width: number;
  className?: string;
  disabled?: boolean;
  /** Asks for the panel from outside, once. */
  forceOpen?: boolean;
  onForceHandled?: () => void;
  onOpenChange?: (open: boolean) => void;
  children: (close: () => void) => React.ReactNode;
}> = ({ label, tip, panelLabel, button, width, className = 'btn plain', disabled, forceOpen, onForceHandled, onOpenChange, children }) => {
  const [asked, setOpen] = useState(false);
  const open = asked && !disabled;
  const ref = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const report = useRef(onOpenChange);
  report.current = onOpenChange;
  const wasOpen = useRef(false);
  const close = () => {
    if (panelRef.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true });
    setOpen(false);
  };
  useDismiss(panelRef, open, close, '[data-panel-opener][aria-expanded="true"]');
  useLayoutEffect(() => {
    if (!forceOpen) return;
    setOpen(true);
    onForceHandled?.();
  }, [forceOpen, onForceHandled]);
  useLayoutEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  useLayoutEffect(() => {
    if (open !== wasOpen.current) report.current?.(open);
    wasOpen.current = open;
    if (!open) return;
    const place = () => {
      const panel = panelRef.current!;
      const a = ref.current!.getBoundingClientRect();
      panel.style.left = `${Math.max(8, Math.min(a.left, window.innerWidth - panel.offsetWidth - 8))}px`;
      panel.style.top = `${a.bottom + 6}px`;
      panel.style.maxHeight = `${window.innerHeight - a.bottom - 16}px`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);
  const opener = (
    <button
      ref={ref}
      type="button"
      className={className}
      disabled={disabled}
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-panel-opener
      onMouseDown={keepSelection}
      onClick={(e) => {
        if (open) return close();
        setOpen(true);
        // Opened from the keyboard: on to its first control.
        if (e.detail === 0) requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>('button, input')?.focus());
      }}
    >
      {button}
    </button>
  );
  return (
    <>
      {tip ? <HoverTooltip label={tip}>{opener}</HoverTooltip> : opener}
      {open &&
        createPortal(
          <div ref={panelRef} role="dialog" aria-label={panelLabel} data-bar-panel className={popClass(ref.current)} style={{ width, maxWidth: 'calc(100vw - 16px)' }}>
            {children(close)}
          </div>,
          appRoot()
        )}
    </>
  );
};

/** The theme new marks go under: the bar's flag and name, and the list behind it. */
export const ThemeButton: React.FC<{
  themes: UserSettings['activeThemes'];
  activeIds: string[];
  onPick: (id: string | null, color?: string) => void;
  store?: ThemeStore;
  isDark: boolean;
}> = ({ themes, activeIds, onPick, store, isDark }) => {
  const [making, setMaking] = useState<{ range: Range | null } | null>(null);
  const at = themes.findIndex((t) => t.id === activeIds[0]);
  const names = activeIds.map((id) => themes.find((t) => t.id === id)?.name).filter(Boolean);
  const now = names.join(' + ') || 'Untagged';
  const none = <span aria-hidden="true" className="tool-swatch" style={{ '--c': 'var(--muted)' } as React.CSSProperties} />;
  return (
    <>
      <BarMenu
        label={`Theme for new marks: ${now}`}
        tip="New marks go under this theme"
        className="btn plain tool-theme"
        button={
          <>
            {at < 0 ? none : <ThemeFlag color={themes[at].color} cut={at} />}
            <span>{now}</span>
          </>
        }
      >
        {(close) => (
          <>
            <div className="pop-head">New marks go under</div>
            {themes.map((theme, i) => (
              <button
                key={theme.id}
                type="button"
                role="menuitemradio"
                aria-checked={activeIds.includes(theme.id)}
                aria-keyshortcuts={themeShortcut(i)}
                className="pop-row"
                onClick={() => {
                  close();
                  onPick(theme.id, theme.color);
                }}
              >
                <ThemeFlag color={theme.color} cut={i} />
                <span>{theme.name}</span>
                {themeShortcut(i) && <small>{themeShortcut(i)}</small>}
              </button>
            ))}
            <button
              type="button"
              role="menuitemradio"
              aria-checked={!names.length}
              className="pop-row"
              onClick={() => {
                close();
                onPick(null);
              }}
            >
              {none}
              <span>Untagged</span>
            </button>
            {store && (
              <>
                <hr />
                <button
                  type="button"
                  role="menuitem"
                  className="pop-row"
                  onClick={() => {
                    const sel = window.getSelection();
                    close();
                    setMaking({ range: sel?.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0).cloneRange() : null });
                  }}
                >
                  <span>New theme…</span>
                </button>
              </>
            )}
          </>
        )}
      </BarMenu>
      {making && store && (
        <Dialog title="New theme" onClose={() => setMaking(null)}>
          <div className="mt-3">
            <ThemeQuickCreate
              themes={themes}
              isDark={isDark}
              selection={making.range}
              onCreate={store.create}
              onDone={(id) => {
                setMaking(null);
                if (id) onPick(id);
              }}
            />
          </div>
        </Dialog>
      )}
    </>
  );
};

export const Caret = () => <ChevronDown aria-hidden className="car" weight="bold" />;

export interface ReadingHeadProps {
  title: string;
  backId?: string;
  onBack: () => void;
  saveState?: string;
  find: Pick<DocumentFind, 'open' | 'openFind' | 'close'>;
  collapse: { on: boolean; toggle: () => void };
  /** Find and Collapse need the text itself on screen (not the export or the excerpt board). */
  textAway?: boolean;
  focusMode: boolean;
  onToggleFocus?: () => void;
  marks: { count: number; open: boolean; toggle: () => void };
  /** Export, in whatever form the document has it. */
  exporter: React.ReactNode;
  /** Something running that the reader may want to stop. */
  busy?: React.ReactNode;
  menu: (close: () => void) => React.ReactNode;
}

export const ReadingHead: React.FC<ReadingHeadProps> = ({ title, backId, onBack, saveState, find, collapse, textAway, focusMode, onToggleFocus, marks, exporter, busy, menu }) => (
  // `app-drag`: the desktop window has no title bar, so it is moved by this one.
  <header className="r-head app-drag" data-lights={LIGHTS || undefined}>
    <BarButton icon={ArrowLeft} tip="Back to My Collections" id={backId} onClick={onBack} />
    <h1 className="r-title title-hand" title={title}>
      {title}
    </h1>
    {(saveState === 'saving' || saveState === 'saved') && (
      <span className="r-saved">
        {saveState === 'saving' ? <Loader2 aria-hidden className="motion-safe:animate-spin" /> : <Check aria-hidden />}
        {saveState === 'saving' ? 'Saving…' : 'Saved'}
      </span>
    )}
    {busy}
    <BarButton
      icon={Search}
      tip={`Find in document (${FIND_SHORTCUT})`}
      aria-label="Find in document"
      aria-keyshortcuts={IS_APPLE ? 'Meta+F' : 'Control+F'}
      aria-pressed={find.open}
      disabled={textAway}
      onClick={find.open ? find.close : find.openFind}
    />
    <BarButton
      icon={CollapseIcon}
      tip={collapse.on ? `Show everything (${COLLAPSE_HOTKEY})` : `Collapse to marks (${COLLAPSE_HOTKEY})`}
      aria-label="Collapse to marks"
      aria-keyshortcuts={COLLAPSE_HOTKEY}
      aria-pressed={collapse.on}
      disabled={textAway}
      onClick={collapse.toggle}
    />
    <SoundControl />
    {onToggleFocus && (
      <BarButton
        icon={focusMode ? Minimize2 : Maximize2}
        tip={focusMode ? `Leave focus mode (${FOCUS_HOTKEY} or Esc)` : `Focus mode (${FOCUS_HOTKEY})`}
        aria-label={focusMode ? `Leave focus mode (${FOCUS_HOTKEY})` : `Focus mode (${FOCUS_HOTKEY})`}
        aria-keyshortcuts={FOCUS_HOTKEY}
        aria-pressed={focusMode}
        onClick={onToggleFocus}
      />
    )}
    <span aria-hidden className="r-sep" />
    <button type="button" className="btn plain" aria-pressed={marks.open} aria-label={`${marks.open ? 'Hide' : 'Show'} marks panel, ${plural(marks.count, 'mark')}`} onClick={marks.toggle}>
      Marks <span className="n">{marks.count.toLocaleString()}</span>
    </button>
    {exporter}
    <BarMenu label="More" tip="More" className="icon-btn" button={<MoreHorizontal weight="bold" />}>
      {menu}
    </BarMenu>
  </header>
);
