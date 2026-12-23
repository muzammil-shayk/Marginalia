/**
 * The PDF workspace's two bars and the Find bar (inside focus mode's sliding chrome), focus mode's exit
 * and its floating tools.
 */

import React, { useState } from 'react';
import { FocusChrome, FocusExit } from '../../FocusMode';
import { FilePlus2, Redo2, ScanText, Settings, StickyNote, Undo2 } from '../../icons';
import { HoverTooltip } from '../../HoverTooltip';
import { ReadingHead } from '../../ReadingBar';
import { plural } from '../../../utils/plural';
import type { ThemeStore } from '../../themeStore';
import { ExportMenu } from '../toolbar/toolbarMenus';
import type { PdfCollapse } from './PdfCollapsed';
import { FindBar } from '../../FindBar';
import { Screen, TransitionType, UserSettings } from '../../../types';
import { PdfToolbar, TOOL_GROUPS } from '../PdfToolbar';
import { FindScanNote, OcrDocumentMenu } from '../OcrControls';
import { FocusPalette, type PaletteTool } from '../../FocusPalette';
import type { PaletteSpot } from '../../paletteSpot';
import { TOOL_HOTKEYS } from '../workspaceKeys';
import type { PdfTool } from '../annotationModel';
import { archiveRows } from '../../MarksArchive';
import { classPackHasBlackouts } from '../../../utils/classPack';
import type { WorkspaceMarks, WorkspaceSelection, WorkspaceStatus, WorkspaceView } from './workspaceState';
import type { PdfToolStyles } from './usePdfToolStyles';
import type { TextMarking } from './useTextMarking';
import type { PdfNavigation } from './usePdfNavigation';
import type { WorkspaceExtras } from './useWorkspaceExtras';
import type { PageEdits } from './usePageEdits';

export interface WorkspaceToolbarProps {
  docId: string;
  documentTitle: string;
  onNavigate: (screen: Screen, transition?: TransitionType) => void;
  themeStore?: ThemeStore;
  settings: UserSettings;
  isDark: boolean;
  focusMode: boolean;
  onToggleFocus: (() => void) | undefined;
  onFocusPaletteChange?: (spot: PaletteSpot) => void;
  zoomTouchedRef: React.RefObject<boolean>;
  styles: Pick<PdfToolStyles, 'maskMode' | 'setMaskMode' | 'activeThemeIds' | 'setActiveThemeId' | 'setToolColor' | 'bracketSide' | 'noteStyle' | 'textAlign' | 'textBold' | 'textFont' | 'textItalic' | 'textSize' | 'tool' | 'toolColors' | 'toolStrokeStyles' | 'toolWeights'>;
  marking: Pick<TextMarking, 'handleBracketSideChange' | 'handleNoteStyleChange' | 'handleTextAlignChange' | 'handleTextBoldChange' | 'handleTextFontChange' | 'handleTextItalicChange' | 'handleTextSizeChange' | 'handleToolColorChange' | 'handleToolStrokeStyleChange' | 'handleToolTap' | 'handleToolWeightChange'>;
  marks: Pick<WorkspaceMarks, 'annotations' | 'canUndo' | 'canRedo' | 'undo' | 'redo'>;
  selection: Pick<WorkspaceSelection, 'openSubmenuFor' | 'setOpenSubmenuFor' | 'submenuClosedAt' | 'pendingSelection' | 'selectedId' | 'setSelectedId'>;
  view: Pick<WorkspaceView, 'currentPage' | 'pageCount' | 'scale' | 'setScale' | 'setShowNotes' | 'showNotes' | 'viewMode'>;
  status: Pick<WorkspaceStatus, 'isExporting' | 'isPanelOpen' | 'saveState' | 'setIsPanelOpen'>;
  nav: Pick<PdfNavigation, 'fitPage' | 'fitWidth' | 'goToPage' | 'stepPage' | 'handleViewModeChange'>;
  extras: Pick<WorkspaceExtras, 'archive' | 'find' | 'handleExport' | 'unreadScans'>;
  pageEdits: Pick<PageEdits, 'isDeletingPage' | 'isInsertingPage' | 'setInsertPageMenuOpen'>;
  collapse: Pick<PdfCollapse, 'on' | 'toggle'>;
}

/** Focus mode's floating tools (FocusPalette): the marking and drawing tools, grouped as on the toolbar. */
const PALETTE_TOOLS: PdfTool[][] = [['select', 'highlight', 'underline'], ['ink', 'inkArrow', 'arrow', 'rect', 'ellipse', 'note'], ['erase']];
const TOOL_BY_ID = new Map(TOOL_GROUPS.flat().map((t) => [t.id, t]));

export const WorkspaceToolbar: React.FC<WorkspaceToolbarProps> = ({ docId, documentTitle, onNavigate, themeStore, settings, isDark, focusMode, onToggleFocus, onFocusPaletteChange, zoomTouchedRef, styles, marking, marks, selection, view, status, nav, extras, pageEdits, collapse }) => {
  const { maskMode, setMaskMode, activeThemeIds, setActiveThemeId, setToolColor, bracketSide, noteStyle, textAlign, textBold, textFont, textItalic, textSize, tool, toolColors, toolStrokeStyles, toolWeights } = styles;
  const { handleBracketSideChange, handleNoteStyleChange, handleTextAlignChange, handleTextBoldChange, handleTextFontChange, handleTextItalicChange, handleTextSizeChange, handleToolColorChange, handleToolStrokeStyleChange, handleToolTap, handleToolWeightChange } = marking;
  const { annotations, canUndo, canRedo, undo, redo } = marks;
  const { openSubmenuFor, setOpenSubmenuFor, submenuClosedAt, pendingSelection, selectedId, setSelectedId } = selection;
  const { currentPage, pageCount, scale, setScale, setShowNotes, showNotes, viewMode } = view;
  const { isExporting, isPanelOpen, saveState, setIsPanelOpen } = status;
  const { fitPage, fitWidth, goToPage, stepPage, handleViewModeChange } = nav;
  const { archive, find, handleExport } = extras;
  const { isDeletingPage, isInsertingPage, setInsertPageMenuOpen } = pageEdits;
  const [scansOpen, setScansOpen] = useState(false);
  const hidden = showNotes ? 0 : annotations.filter((a) => a.kind === 'note').length;
  return (
  <>
      <FocusChrome focus={focusMode} selecting={Boolean(pendingSelection?.length || selectedId)}>
      <ReadingHead
        title={documentTitle}
        onBack={() => onNavigate('home', 'push_back')}
        saveState={saveState}
        find={find}
        collapse={collapse}
        focusMode={focusMode}
        onToggleFocus={onToggleFocus}
        marks={{ count: annotations.length, open: isPanelOpen, toggle: () => setIsPanelOpen(!isPanelOpen) }}
        exporter={<ExportMenu onExport={() => void handleExport()} isExporting={isExporting} rows={archiveRows(archive, annotations.length, classPackHasBlackouts(annotations))} />}
        busy={
          <>
            {hidden > 0 && (
              <HoverTooltip label="Show the notes in the margin again">
                <button type="button" className="btn" aria-label={`${plural(hidden, 'note')} hidden. Show the notes again`} onClick={() => setShowNotes(true)}>
                  <StickyNote aria-hidden />
                  {plural(hidden, 'note')} hidden
                </button>
              </HoverTooltip>
            )}
            <OcrDocumentMenu docId={docId} isDark={isDark || focusMode} open={scansOpen} setOpen={setScansOpen} />
          </>
        }
        menu={(close) => (
          <>
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={showNotes}
              className="pop-row"
              onClick={() => {
                close();
                if (showNotes && annotations.some((a) => a.id === selectedId && a.kind === 'note')) setSelectedId(null);
                setShowNotes(!showNotes);
              }}
            >
              <StickyNote />
              <span>Notes in the margin</span>
              <small>{showNotes ? 'On' : 'Off'}</small>
            </button>
            <button type="button" role="menuitem" className="pop-row" onClick={() => { close(); setInsertPageMenuOpen(true); }}>
              <FilePlus2 />
              <span>Insert or delete a page…</span>
            </button>
            <button type="button" role="menuitem" className="pop-row" onClick={() => { close(); setScansOpen(true); }}>
              <ScanText />
              <span>Make scanned pages selectable…</span>
            </button>
            <hr />
            <button type="button" role="menuitem" className="pop-row" onClick={() => { close(); onNavigate('settings', 'push'); }}>
              <Settings />
              <span>Settings</span>
            </button>
          </>
        )}
      />
      <PdfToolbar
        tool={tool}
        onToolChange={handleToolTap}
        hasSelection={Boolean(pendingSelection?.length)}
        settings={settings}
        activeThemeIds={activeThemeIds}
        themeStore={themeStore}
        onThemeChange={setActiveThemeId}
        toolColors={toolColors}
        onToolColorChange={handleToolColorChange}
        onToolColorPick={setToolColor}
        toolWeights={toolWeights}
        onToolWeightChange={handleToolWeightChange}
        toolStrokeStyles={toolStrokeStyles}
        onToolStrokeStyleChange={handleToolStrokeStyleChange}
        noteStyle={noteStyle}
        onNoteStyleChange={handleNoteStyleChange}
        bracketSide={bracketSide}
        maskMode={maskMode}
        onMaskModeChange={setMaskMode}
        onBracketSideChange={handleBracketSideChange}
        textSize={textSize}
        onTextSizeChange={handleTextSizeChange}
        textAlign={textAlign}
        onTextAlignChange={handleTextAlignChange}
        textFont={textFont}
        onTextFontChange={handleTextFontChange}
        textBold={textBold}
        onTextBoldChange={handleTextBoldChange}
        textItalic={textItalic}
        onTextItalicChange={handleTextItalicChange}
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo && !isInsertingPage && !isDeletingPage}
        canRedo={canRedo && !isInsertingPage && !isDeletingPage}
        openSubmenuFor={openSubmenuFor}
        onSubmenuOpened={() => setOpenSubmenuFor(null)}
        onSubmenuOpenChange={(id, open) => {
          if (!open) submenuClosedAt.current = { tool: id, at: performance.now() };
        }}
        scale={scale}
        onScaleChange={(next) => {
          zoomTouchedRef.current = true;
          setScale(next);
        }}
        onFitWidth={() => void fitWidth()}
        onFitPage={() => void fitPage()}
        currentPage={currentPage}
        pageCount={pageCount}
        onStepPage={stepPage}
        onGoToPage={goToPage}
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
        isDark={isDark || focusMode}
      />
      {find.open && (
        <div className="r-find">
          <FindBar find={find} note={<FindScanNote docId={docId} unread={extras.unreadScans} hits={find.hits.length} pages={view.pageCount} query={find.query} />} />
        </div>
      )}
      </FocusChrome>
      {focusMode && onToggleFocus && <FocusExit onExit={onToggleFocus} />}
      {focusMode && (
        <FocusPalette
          spot={settings.focusPalette}
          onSpotChange={(spot) => onFocusPaletteChange?.(spot)}
          groups={[
            ...PALETTE_TOOLS.map((ids) =>
              ids.map((id): PaletteTool => {
                const t = TOOL_BY_ID.get(id)!;
                return { id, label: t.label, icon: t.icon, hotkey: TOOL_HOTKEYS[id], active: tool === id, color: id === 'select' || id === 'erase' ? undefined : toolColors[id], onClick: () => {
                    handleToolTap(id);
                    // Arming a tool opens its options under the toolbar's chip; in focus mode that chip is out of sight.
                    setOpenSubmenuFor(null);
                  } };
              })
            ),
            [
              { id: 'undo', label: 'Undo', icon: Undo2, disabled: !canUndo, onClick: undo },
              { id: 'redo', label: 'Redo', icon: Redo2, disabled: !canRedo, onClick: redo }
            ]
          ]}
        />
      )}
  </>
  );
};
