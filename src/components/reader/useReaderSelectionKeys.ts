/**
 * Reading the live selection into a passage (and marking it at once when a tool is armed), and the
 * reader's keyboard shortcuts (moved verbatim from ReaderScreen).
 */

import React, { useEffect, useRef } from 'react';
import { UserSettings } from '../../types';
import {
  rangesFromSelectionParts,
  selectionParagraphParts,
  selectionState
} from '../../utils/textFormatting';
import { inputKindOf, selectionTrigger, type InputKind } from '../../utils/selectionTrigger';
import { escapeConsumes, isTypingTarget, resolveWorkspaceKey } from '../pdf/workspaceKeys';
import { PARA_TEXT_ID_PREFIX } from './readerParts';
import { pickTheme } from '../../utils/markThemes';
import type { ReaderSelection, ReaderThemes } from './readerState';
import type { PlainTextAnnotations } from '../../hooks/usePlainTextAnnotations';
import type { ReaderMarkViews } from './useReaderMarkViews';
import type { ReaderMarking } from './useReaderMarking';

export interface UseReaderSelectionKeysDeps {
  settings: UserSettings;
  textRef: React.RefObject<HTMLElement | null>;
  annotations: Pick<PlainTextAnnotations, 'clearSelection' | 'deleteMarks' | 'marks' | 'redo' | 'selectedIds' | 'undo' | 'updateMarks'>;
  marking: Pick<ReaderMarking, 'applyMark' | 'createNoteForSelection' | 'dropSelection' | 'handleToolTap'>;
  views: Pick<ReaderMarkViews, 'editorOpen'>;
  themes: Pick<ReaderThemes, 'setActiveThemeId' | 'toggleActiveTheme'>;
  selection: Pick<ReaderSelection, 'pendingSelection' | 'selectionAnchor' | 'setPendingSelection' | 'setSelectionAnchor' | 'setTool' | 'tool'>;
}

export function useReaderSelectionKeys(deps: UseReaderSelectionKeysDeps) {
  const { settings, textRef } = deps;
  const { clearSelection, deleteMarks, marks, redo, selectedIds, undo, updateMarks } = deps.annotations;
  const { applyMark, createNoteForSelection, dropSelection, handleToolTap } = deps.marking;
  const { editorOpen } = deps.views;
  const { setActiveThemeId, toggleActiveTheme } = deps.themes;
  const { pendingSelection, selectionAnchor, setPendingSelection, setSelectionAnchor, setTool, tool } = deps.selection;

  /**
   * Reads the live selection, the same rules as the PDF workspace: the menu acts on exactly this
   * passage. A mouse or pen release reads it at once, and an armed tool marks it; after touch
   * (long-press, selection handles: no mouseup, often no pointerup) or keyboard selection it is
   * read once the selection settles, and an armed tool waits for a tap. See `selectionTrigger`.
   *
   * Listening once, through a ref: these change as the marks and settings load, and listening anew
   * then dropped a selection released at that moment, so its menu never opened.
   */
  const latest = useRef({ tool, applyMark, dropSelection });
  latest.current = { tool, applyMark, dropSelection };
  useEffect(() => {
    const sync = (applyArmedTool: boolean) => {
      const { tool, applyMark, dropSelection } = latest.current;
      // Typing a new theme's name in the selection menu moves the browser's selection; the passage stays.
      if ((document.activeElement as HTMLElement | null)?.closest('[data-keep-selection]')) return;
      const sel = window.getSelection();
      const state =
        sel && !sel.isCollapsed && textRef.current
          ? selectionState(sel.toString().trim(), rangesFromSelectionParts(selectionParagraphParts(textRef.current, PARA_TEXT_ID_PREFIX)))
          : null;
      if (!state) {
        if (!sel?.toString().trim()) {
          setPendingSelection(null);
          setSelectionAnchor(null);
        }
        return;
      }
      // An armed tool marks the passage at once, so only the new mark's toolbar shows, not the menu too.
      if (applyArmedTool && tool !== 'select') {
        applyMark(tool, state.ranges);
        dropSelection();
        return;
      }
      setPendingSelection(state.ranges);
      const rect = sel!.rangeCount ? sel!.getRangeAt(0).getBoundingClientRect() : null;
      if (rect && rect.width + rect.height > 0) setSelectionAnchor({ left: rect.left, top: rect.top, bottom: rect.bottom });
    };

    let last: InputKind | null = null;
    let timer: number | undefined;
    const run = (event: 'pointerup' | 'selectionchange') => {
      const t = selectionTrigger(last, event);
      if (t.mode === 'ignore') return;
      window.clearTimeout(timer);
      if (t.mode === 'now') {
        const apply = t.applyArmedTool;
        timer = window.setTimeout(() => sync(apply), 0);
        return;
      }
      timer = window.setTimeout(() => {
        const node = window.getSelection()?.anchorNode;
        if (node && !textRef.current?.contains(node)) return;
        sync(false);
      }, t.delayMs);
    };
    const onPointerDown = (e: PointerEvent) => {
      last = inputKindOf(e.pointerType);
    };
    const onPointerUp = (e: PointerEvent) => {
      last = inputKindOf(e.pointerType);
      run('pointerup');
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTypingTarget(e.target)) last = 'key';
    };
    const onSelectionChange = () => run('selectionchange');
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, []);

  /**
   * Keyboard shortcuts, the PDF workspace's (`workspaceKeys.ts`): Escape, undo/redo, Delete,
   * H U S pick a tool (acting on selected text), N writes a note about the selection, V puts the
   * tool down, 1–9 choose a theme (or re-file the selected mark). Never while typing or in a dialog.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editorOpen || e.defaultPrevented || (e.repeat && !/^(z|y)$/i.test(e.key))) return;
      if (isTypingTarget(e.target)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const action = resolveWorkspaceKey(e);
      if (!action) return;
      const hasSelection = Boolean(selectionAnchor && pendingSelection?.length);
      switch (action.type) {
        case 'escape':
          if (escapeConsumes({ tool, markSelected: selectedIds.length > 0, textSelected: hasSelection })) e.preventDefault();
          setTool('select');
          clearSelection();
          setSelectionAnchor(null);
          return;
        case 'undo':
          e.preventDefault();
          undo();
          return;
        case 'redo':
          e.preventDefault();
          redo();
          return;
        case 'delete':
          if (selectedIds.length === 0) return;
          e.preventDefault();
          deleteMarks(selectedIds);
          return;
        case 'tool': {
          const t = action.tool;
          if (t === 'note') {
            if (!hasSelection) return;
            e.preventDefault();
            createNoteForSelection();
            return;
          }
          if (t !== 'select' && t !== 'highlight' && t !== 'underline' && t !== 'strikeout') return;
          e.preventDefault();
          handleToolTap(t);
          return;
        }
        case 'theme': {
          const theme = settings.activeThemes[action.index];
          if (!theme) return;
          e.preventDefault();
          // On selected marks a number toggles that theme on them; over a selection it toggles
          // the theme for the marks about to be made; otherwise it picks the one theme.
          if (!hasSelection && selectedIds.length) {
            const first = marks.find((m) => m.id === selectedIds[0]);
            updateMarks(selectedIds, pickTheme(first?.themeIds ?? [], theme.id, theme.color, settings.activeThemes));
          } else if (hasSelection) toggleActiveTheme(theme.id);
          else setActiveThemeId(theme.id);
          return;
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [
    editorOpen,
    tool,
    selectionAnchor,
    pendingSelection,
    selectedIds,
    clearSelection,
    undo,
    redo,
    deleteMarks,
    updateMarks,
    createNoteForSelection,
    handleToolTap,
    settings.activeThemes,
    marks,
    toggleActiveTheme,
    setActiveThemeId
  ]);

  return {  };
}
