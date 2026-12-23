/**
 * The text reader's two bars (inside focus mode's sliding chrome): the book, its views and menus, then
 * the text tools; with the Find bar, the poetry panel and a trace's name under them.
 */

import React from 'react';
import { Board as BoardIcon, Feather, MousePointer2, Plus, Settings as SettingsIcon, StickyNote as StickyNoteIcon } from '../icons';
import { type ReaderCollapse } from './useReaderCollapse';
import { PoetryPanel } from '../PoetryView';
import { FindBar } from '../FindBar';
import { FocusChrome, FocusExit } from '../FocusMode';
import { ReadingHead, ThemePicker, ToolButton, UndoRedo, themePickerWidth, useBarWidth } from '../ReadingBar';
import type { Screen, TransitionType, UserSettings } from '../../types';
import { HoverTooltip } from '../HoverTooltip';
import { TEXT_TOOLS } from './readerParts';
import type { ReaderDoc, ReaderPanels, ReaderPoetry, ReaderRefs, ReaderSelection, ReaderThemes } from './readerState';
import type { ReaderMarkViews } from './useReaderMarkViews';
import type { ReaderMarking } from './useReaderMarking';
import type { ReaderLayout } from './useReaderLayout';
import type { ReaderExtras } from './useReaderExtras';
import type { PlainTextAnnotations } from '../../hooks/usePlainTextAnnotations';

export interface ReaderControlBarProps {
  settings: UserSettings;
  onNavigate: (screen: Screen, transition?: TransitionType) => void;
  isDark: boolean;
  focusMode: boolean;
  onToggleFocus: (() => void) | undefined;
  annotations: Pick<PlainTextAnnotations, 'canRedo' | 'canUndo' | 'redo' | 'undo' | 'selectedIds'>;
  doc: Pick<ReaderDoc, 'displayTitle' | 'docId'>;
  themes: Pick<ReaderThemes, 'activeThemeIds' | 'setActiveThemeId' | 'themeStore'>;
  panels: Pick<ReaderPanels, 'activeControlTab' | 'activeParagraphIndex' | 'handleSwitchTab' | 'isPanelOpen' | 'setIsPanelOpen' | 'setShowInlineNotes' | 'showInlineNotes'>;
  poetryView: Pick<ReaderPoetry, 'addProsodyThemes' | 'missingProsody' | 'poem' | 'poetry' | 'poetryOpen' | 'setPoetry' | 'setPoetryOpen'>;
  selection: Pick<ReaderSelection, 'pendingSelection' | 'tool'>;
  refs: Pick<ReaderRefs, 'controlBarRef'>;
  markViews: Pick<ReaderMarkViews, 'views'>;
  marking: Pick<ReaderMarking, 'createParagraphNote' | 'handleToolTap'>;
  layout: Pick<ReaderLayout, 'spreadFits' | 'spreadOn' | 'spreadPref' | 'toggleSpread'>;
  extras: Pick<ReaderExtras, 'activeJump' | 'setActiveJump' | 'find'>;
  collapse: Pick<ReaderCollapse, 'on' | 'toggle'>;
}

export const ReaderControlBar: React.FC<ReaderControlBarProps> = ({ settings, onNavigate, isDark, focusMode, onToggleFocus, annotations, doc, themes, panels, poetryView, selection, refs, markViews, marking, layout, extras, collapse }) => {
  const { canRedo, canUndo, redo, undo, selectedIds } = annotations;
  const { displayTitle, docId } = doc;
  const { activeThemeIds, setActiveThemeId, themeStore } = themes;
  const { activeControlTab, activeParagraphIndex, handleSwitchTab, isPanelOpen, setIsPanelOpen, setShowInlineNotes, showInlineNotes } = panels;
  const { addProsodyThemes, missingProsody, poem, poetry, poetryOpen, setPoetry, setPoetryOpen } = poetryView;
  const { pendingSelection, tool } = selection;
  const { createParagraphNote, handleToolTap } = marking;
  const { spreadFits, spreadPref, toggleSpread } = layout;
  const { activeJump, setActiveJump, find } = extras;
  const acts = Boolean(pendingSelection?.length);
  const row = (close: () => void, act: () => void) => ({ type: 'button' as const, className: 'pop-row', onClick: () => (close(), act()) });
  const { ref: barRef, width } = useBarWidth();
  // The tools, undo and the page views take 350; the themes sit between them, or below when there are too many.
  const oneRow = width >= 350 + themePickerWidth(settings.activeThemes.length);
  const picker = <ThemePicker themes={settings.activeThemes} activeIds={activeThemeIds} store={themeStore} isDark={isDark || focusMode} onPick={(id) => setActiveThemeId(id)} />;
  return (
  <>
      <FocusChrome focus={focusMode} selecting={Boolean(acts || selectedIds.length)}>
      {/* Stays at the top of the window, so the tools stay in reach down a long document. */}
      <div ref={refs.controlBarRef} className="sticky top-0 z-40 w-full max-w-full">
        <ReadingHead
          title={displayTitle}
          backId="reader-back-library-btn"
          onBack={() => onNavigate('home', 'push_back')}
          find={find}
          collapse={collapse}
          textAway={activeControlTab !== 'notes'}
          focusMode={focusMode}
          onToggleFocus={onToggleFocus}
          marks={{ count: markViews.views.length, open: isPanelOpen, toggle: () => setIsPanelOpen((open) => !open) }}
          exporter={
            <button id="reader-bar-export-btn" type="button" className="btn" aria-pressed={activeControlTab === 'export'} onClick={() => handleSwitchTab(activeControlTab === 'export' ? 'notes' : 'export')}>
              Export
            </button>
          }
          menu={(close) => (
            <>
              <button
                role="menuitem"
                {...row(close, () => {
                  handleSwitchTab('notes');
                  createParagraphNote(activeParagraphIndex ?? 0);
                })}
              >
                <Plus />
                <span>Add a note to this paragraph</span>
              </button>
              <button
                role="menuitemcheckbox"
                aria-checked={showInlineNotes}
                {...row(close, () => {
                  if (activeControlTab === 'notes') setShowInlineNotes((shown) => !shown);
                  else {
                    setShowInlineNotes(true);
                    handleSwitchTab('notes');
                  }
                })}
              >
                <StickyNoteIcon />
                <span>Notes in the margin</span>
                <small>{showInlineNotes ? 'On' : 'Off'}</small>
              </button>
              {docId && (
                <button role="menuitem" {...row(close, () => setPoetryOpen((o) => !o))}>
                  <Feather />
                  <span>Poetry view…</span>
                  <small>{poetry.on ? 'On' : 'Off'}</small>
                </button>
              )}
              <hr />
              <button role="menuitemcheckbox" aria-checked={activeControlTab === 'board'} {...row(close, () => handleSwitchTab(activeControlTab === 'board' ? 'notes' : 'board'))}>
                <BoardIcon />
                <span>Excerpt board</span>
              </button>
              <button id="reader-top-settings-btn" role="menuitem" {...row(close, () => onNavigate('settings', 'push'))}>
                <SettingsIcon />
                <span>Settings</span>
              </button>
            </>
          )}
        />
        <div ref={barRef} className="r-tools" role="group" aria-label="Marking tools and view">
          <div className="r-row">
            <ToolButton id="select" label="Select" hint="Select text and marks" icon={MousePointer2} active={tool === 'select'} onTap={() => tool !== 'select' && handleToolTap('select')} />
            {TEXT_TOOLS.map(({ id, label, icon }) => (
              <ToolButton key={id} id={id} label={label} hint={`Select text to ${id === 'terminology' ? 'mark it as terminology' : `${label.toLowerCase()} it`}`} icon={icon} active={tool === id} acts={acts} onTap={() => handleToolTap(id)} />
            ))}
            <span aria-hidden className="r-sep" />
            <UndoRedo canUndo={canUndo} canRedo={canRedo} undo={undo} redo={redo} />
            {oneRow && (
              <>
                <span aria-hidden className="r-sep" />
                {picker}
              </>
            )}
            <span className="r-gap" />
            <span className="seg max-md:hidden" role="radiogroup" aria-label="Pages in view">
              <HoverTooltip label="1 page (scroll)">
                <button type="button" role="radio" aria-checked={!spreadPref} aria-label="1 page (scroll)" onClick={() => spreadPref && toggleSpread()}>
                  1
                </button>
              </HoverTooltip>
              <HoverTooltip label={spreadPref && !spreadFits ? 'Two-page spread (window too narrow, showing one page)' : 'Two-page spread (← → turn pages)'}>
                <button type="button" role="radio" aria-checked={spreadPref} aria-label="Two-page spread" onClick={() => !spreadPref && toggleSpread()}>
                  2
                </button>
              </HoverTooltip>
            </span>
          </div>
          {!oneRow && <div className="r-row themes">{picker}</div>}
        </div>
        {find.open && (
          <div className="r-find">
            <FindBar find={find} />
          </div>
        )}
        <PoetryPanel
          open={poetryOpen}
          prefs={poetry}
          analysis={poem}
          isDark={isDark || focusMode}
          onChange={setPoetry}
          onClose={() => setPoetryOpen(false)}
          onAddProsodyThemes={themeStore && missingProsody.length ? addProsodyThemes : undefined}
        />
        {activeJump && (
          <div role="status" className="r-find flex items-center gap-2 text-[12.5px]">
            <span className="w-2.5 h-2.5 rounded-full bg-violet-500/60 shrink-0" />
            <span className="text-muted truncate">
              Tracing <strong className="text-[var(--text)]">{activeJump.label ?? activeJump.terms?.join(', ')}</strong>, painted in the text
            </span>
            <button type="button" onClick={() => setActiveJump(null)} className="btn small ml-auto">
              Clear
            </button>
          </div>
        )}
      </div>
      </FocusChrome>
      {focusMode && onToggleFocus && <FocusExit onExit={onToggleFocus} />}
  </>
  );
};
