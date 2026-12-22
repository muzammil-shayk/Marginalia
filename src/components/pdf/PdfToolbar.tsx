/**
 * The annotation toolbar: tools, their style, undo, the theme picker, paging, pages in view and zoom.
 *
 * The colour picker is the theme picker. Choosing "Questions" sets both the colour and the theme
 * every new mark is filed under, so colour-coding is a consequence of marking rather than a step
 * afterwards — this is the whole reason for owning the annotation model.
 *
 * Style opens the full set of options for the tool in hand — colour, thickness, dash pattern, and
 * whatever else its kind has. The same controls appear in the properties strip beside a
 * selected mark, so what is set BEFORE drawing and what is changed AFTER are never two different
 * vocabularies.
 */

import React, { useState } from 'react';
import {
  MousePointer2,
  Highlighter,
  Underline,
  Strikethrough,
  PenLine,
  PenArrow,
  StickyNote,
  Square,
  Circle,
  ArrowUpRight,
  Minus,
  Braces,
  Type,
  Tag,
  EyeOff,
  Eraser,
  ZoomIn,
  ZoomOut,
  FitWidth,
  FitPage,
  ChevronLeft,
  ChevronRight,
  AreaSelect
} from '../icons';
import {
  BracketSide,
  type MaskMode,
  NoteStyle,
  PdfTool,
  StrokeStyle,
  TextAlign,
  TextFont,
  isStroked,
  isTextAnchored
} from './annotationModel';
import { NEUTRAL_COLORS } from './StyleControls';
import { UserSettings } from '../../types';
import type { PdfViewMode } from '../../utils/documentStorage';
import { HoverTooltip } from '../HoverTooltip';
import { BarButton, BarMenu, BarPanel, Caret, ThemeButton, ToolButton, UndoRedo, useBarWidth } from '../ReadingBar';
import type { ThemeStore } from '../themeStore';
import { TOOL_HOTKEYS, withShortcut } from './workspaceKeys';
import { ToolStyle } from './toolbar/ToolStyle';

export { NEUTRAL_COLORS, WEIGHT_STEPS } from './StyleControls';


interface PdfToolbarProps {
  tool: PdfTool;
  onToolChange: (tool: PdfTool) => void;
  /** True while text is selected, so the text tools can advertise that they will act on it. */
  hasSelection: boolean;
  settings: UserSettings;
  activeThemeIds: string[];
  onThemeChange: (themeId: string | null) => void;
  themeStore?: ThemeStore;
  /** A colour per tool, so highlighting yellow and underlining red do not fight each other. */
  toolColors: Record<string, string>;
  onToolColorChange: (tool: string, color: string) => void;
  /** Stroke weight per tool, as a fraction of page width. */
  toolWeights: Record<string, number>;
  onToolWeightChange: (tool: string, weight: number) => void;
  /** Dash pattern per tool. */
  toolStrokeStyles: Record<string, StrokeStyle>;
  onToolStrokeStyleChange: (tool: string, style: StrokeStyle) => void;
  /** Fill style new sticky notes get. */
  noteStyle: NoteStyle;
  onNoteStyleChange: (style: NoteStyle) => void;
  /** Which way new brackets open. */
  bracketSide: BracketSide;
  onBracketSideChange: (side: BracketSide) => void;
  /** Black it out's mode: words, box or freehand. */
  maskMode?: MaskMode;
  onMaskModeChange?: (mode: MaskMode) => void;
  /** Type size and alignment new text boxes get. */
  textSize: number;
  onTextSizeChange: (size: number) => void;
  textAlign: TextAlign;
  onTextAlignChange: (align: TextAlign) => void;
  textFont: TextFont;
  onTextFontChange: (font: TextFont) => void;
  textBold: boolean;
  onTextBoldChange: (bold: boolean) => void;
  textItalic: boolean;
  onTextItalicChange: (italic: boolean) => void;
  /** Opens this tool's style submenu — set after applying a tool from the selection menu. */
  openSubmenuFor?: string | null;
  /** Tells the workspace which tool's options are on screen right now. */
  onSubmenuOpenChange?: (tool: string, open: boolean) => void;
  onSubmenuOpened?: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  scale: number;
  onScaleChange: (scale: number) => void;
  onFitWidth: () => void;
  /** Fit page: the whole page (or the book's pair, or the grid) in the window. */
  onFitPage?: () => void;
  currentPage: number;
  pageCount: number;
  onStepPage: (step: 1 | -1) => void;
  onGoToPage: (page: number) => void;
  viewMode: PdfViewMode;
  onViewModeChange: (mode: PdfViewMode) => void;
  isDark?: boolean;
}

export const TOOL_GROUPS: { id: PdfTool; label: string; icon: React.ElementType; hint: string }[][] = [
  [
    // Select: the resting state. Text is freely selectable, marks can be picked, nothing is
    // drawn. Returning to it is how you stop a drawing tool being armed.
    { id: 'select', label: 'Select', icon: MousePointer2, hint: 'Select text and marks, and drag marks around' },
    { id: 'highlight', label: 'Highlight', icon: Highlighter, hint: 'Select text to highlight it' },
    { id: 'area', label: 'Area highlight', icon: AreaSelect, hint: 'Drag a box over a figure, table or image to highlight that area' },
    { id: 'underline', label: 'Underline', icon: Underline, hint: 'Select text to underline it' },
    { id: 'strikeout', label: 'Strikeout', icon: Strikethrough, hint: 'Select text to strike it out' },
    {
      id: 'terminology',
      label: 'Terminology',
      icon: Tag,
      hint: 'Select a term to mark it as terminology — always in the colour set in Settings'
    }
  ],
  [
    { id: 'ink', label: 'Pen', icon: PenLine, hint: 'Draw freehand' },
    { id: 'inkArrow', label: 'Freehand arrow', icon: PenArrow, hint: 'Draw freehand; an arrowhead is added where you lift the pen' },
    { id: 'mask', label: 'Black it out', icon: EyeOff, hint: 'Black out words, a box or a freehand stroke (choose in its options)' },
    { id: 'rect', label: 'Rectangle', icon: Square, hint: 'Drag a rectangle' },
    { id: 'ellipse', label: 'Ellipse', icon: Circle, hint: 'Drag an ellipse' },
    { id: 'arrow', label: 'Arrow', icon: ArrowUpRight, hint: 'Drag to draw an arrow on the page' },
    { id: 'line', label: 'Line', icon: Minus, hint: 'Drag a line' },
    {
      id: 'bracket',
      label: 'Bracket',
      icon: Braces,
      hint: 'Drag down a margin to brace a passage — choose which way it opens below'
    }
  ],
  [
    { id: 'note', label: 'Note', icon: StickyNote, hint: 'Click to place a handwritten sticky note' },
    { id: 'text', label: 'Text box', icon: Type, hint: 'Drag a box, then type' },
    { id: 'erase', label: 'Erase', icon: Eraser, hint: 'Click a mark to delete it' }
  ]
];


/** The tools always in the row; the others are one press away under "More tools", grouped by what they do. */
const MAIN_TOOLS: PdfTool[] = ['select', 'highlight', 'underline', 'note', 'ink', 'erase'];
const EXTRA_TOOLS: [string, PdfTool[]][] = [
  ['Mark text', ['area', 'strikeout', 'terminology']],
  ['Draw', ['inkArrow', 'rect', 'ellipse', 'arrow', 'line', 'bracket']],
  ['Write', ['text']],
  ['Hide', ['mask']]
];
const TOOL_BY_ID = new Map(TOOL_GROUPS.flat().map((t) => [t.id, t]));

const VIEWS = [
  { mode: 'single', n: '1', label: '1 page' },
  { mode: 'spread', n: '2', label: '2 pages, as a book (← → or swipe to turn)' },
  { mode: 'grid4', n: '4', label: '4 pages (2×2)' },
  { mode: 'grid6', n: '6', label: '6 pages (3×2)' }
] as const;

/** Zoom stops, so the buttons step through predictable sizes rather than drifting by a factor. */
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5];

/** ‹ page of N ›: a number typed into the box and Enter goes there. */
const PageNav: React.FC<{ page: number; count: number; onStep: (step: 1 | -1) => void; onGoTo: (page: number) => void }> = ({ page, count, onStep, onGoTo }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const n = Math.round(Number(draft));
    if (draft?.trim() && Number.isFinite(n) && count) {
      const to = Math.max(1, Math.min(count, n));
      if (to !== page) onGoTo(to);
    }
    setDraft(null);
  };
  return (
    <span className="page-nav">
      <BarButton icon={ChevronLeft} tip="Previous page" disabled={page <= 1} onClick={() => onStep(-1)} />
      <input
        inputMode="numeric"
        aria-label={`Page, of ${count}`}
        value={draft ?? page}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            e.currentTarget.blur();
          }
          if (e.key === 'Escape') {
            e.stopPropagation();
            setDraft(null);
          }
        }}
      />
      <span>of {count || '—'}</span>
      <BarButton icon={ChevronRight} tip="Next page" disabled={page >= count} onClick={() => onStep(1)} />
    </span>
  );
};

export const PdfToolbar: React.FC<PdfToolbarProps> = (props) => {
  const { tool, onToolChange, hasSelection, settings, activeThemeIds, onThemeChange, themeStore, toolColors, onToolColorChange, toolWeights, onToolWeightChange, toolStrokeStyles, onToolStrokeStyleChange, openSubmenuFor, onSubmenuOpenChange, onSubmenuOpened } = props;
  const { onUndo, onRedo, canUndo, canRedo, scale, onScaleChange, onFitWidth, onFitPage, currentPage, pageCount, onStepPage, onGoToPage, viewMode, onViewModeChange, isDark = false } = props;
  const { ref, folded, tight } = useBarWidth();

  const stepZoom = (direction: 1 | -1) => {
    // Stepping out goes to the nearest step BELOW the current scale, stepping in to the nearest
    // ABOVE. Both used the first step at-or-above, so from a fit-to-width scale under the
    // smallest step — a wide scan often fits at 32% — pressing zoom OUT clamped to index 0 and
    // zoomed the reader in to 50%.
    if (direction === -1) {
      const below = [...ZOOM_STEPS].reverse().find((s) => s < scale - 0.001);
      onScaleChange(below ?? ZOOM_STEPS[0]);
      return;
    }
    const above = ZOOM_STEPS.find((s) => s > scale + 0.001);
    onScaleChange(above ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]);
  };

  // One of the other tools keeps a place in the row: the one last used.
  const [extra, setExtra] = useState<PdfTool>('area');
  if (tool !== extra && !MAIN_TOOLS.includes(tool)) setExtra(tool);

  // The tool whose options are asked for, which may be about to be armed; else the one in hand.
  const styled = (openSubmenuFor ?? tool) as PdfTool;
  const strokes = isStroked(styled as never);
  // Terminology has nothing to set here: its colour lives in Settings.
  const hasStyle = !['select', 'erase', 'terminology'].includes(styled);

  const views = (
    <span className="seg" role="radiogroup" aria-label="Pages in view">
      {VIEWS.map((o) => (
        <HoverTooltip key={o.mode} label={o.label}>
          <button type="button" role="radio" aria-checked={viewMode === o.mode} aria-label={o.label} onClick={() => onViewModeChange(o.mode)}>
            {o.n}
          </button>
        </HoverTooltip>
      ))}
    </span>
  );
  const zoom = (
    <span className="zoom">
      <BarButton icon={ZoomOut} tip="Zoom out" onClick={() => stepZoom(-1)} />
      <output>{Math.round(scale * 100)}%</output>
      <BarButton icon={ZoomIn} tip="Zoom in" onClick={() => stepZoom(1)} />
      <BarButton icon={FitWidth} tip="Fit to width" onClick={onFitWidth} />
      {onFitPage && <BarButton icon={FitPage} tip="Fit page" onClick={onFitPage} />}
    </span>
  );

  return (
    <div ref={ref} className="r-tools" role="group" aria-label="Marking tools and view" data-tight={tight || undefined}>
      {[...MAIN_TOOLS, extra].map((id) => {
        const { label, icon, hint } = TOOL_BY_ID.get(id)!;
        // A text tool with text already selected will act on that selection right now, so it says so.
        return <ToolButton key={id} id={id} label={label} hint={hint} icon={icon} active={tool === id} acts={hasSelection && isTextAnchored(id)} onTap={() => onToolChange(id)} />;
      })}
      <BarMenu
        label="More tools"
        button={
          <>
            <span>
              More<span className="wide-label"> tools</span>
            </span>
            <Caret />
          </>
        }
      >
        {(close) =>
          EXTRA_TOOLS.map(([head, ids]) => (
            <React.Fragment key={head}>
              <div className="pop-head">{head}</div>
              {ids.map((id) => {
                const { label, icon: Icon, hint } = TOOL_BY_ID.get(id)!;
                return (
                  <button
                    key={id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={tool === id}
                    aria-label={withShortcut(label, TOOL_HOTKEYS[id])}
                    aria-keyshortcuts={TOOL_HOTKEYS[id]}
                    title={hint}
                    data-mark-tool
                    className="pop-row"
                    onClick={() => {
                      close();
                      onToolChange(id);
                    }}
                  >
                    <Icon />
                    <span>{label}</span>
                    <small>{TOOL_HOTKEYS[id]}</small>
                  </button>
                );
              })}
            </React.Fragment>
          ))
        }
      </BarMenu>
      <span aria-hidden className="r-sep" />
      <ThemeButton
        themes={settings.activeThemes}
        activeIds={activeThemeIds}
        store={themeStore}
        isDark={isDark}
        onPick={(id, color) => {
          onThemeChange(id);
          if (color && tool !== 'erase' && tool !== 'select') onToolColorChange(tool, color);
        }}
      />
      <ToolStyle
        disabled={!hasStyle}
        color={toolColors[styled] ?? NEUTRAL_COLORS[0]}
        themes={settings.activeThemes}
        customColors={settings.customColors}
        onColorChange={(c, themeId) => {
          onToolColorChange(styled, c);
          // A theme's own swatch picks the theme too, so a mark never wears one theme's colour while filed under another.
          if (themeId) onThemeChange(themeId);
        }}
        label={TOOL_BY_ID.get(styled)?.label ?? ''}
        weight={toolWeights[styled]}
        onWeightChange={strokes ? (w) => onToolWeightChange(styled, w) : undefined}
        strokeStyle={toolStrokeStyles[styled]}
        onStrokeStyleChange={strokes ? (s) => onToolStrokeStyleChange(styled, s) : undefined}
        noteStyle={props.noteStyle}
        onNoteStyleChange={styled === 'note' ? props.onNoteStyleChange : undefined}
        bracketSide={props.bracketSide}
        onBracketSideChange={styled === 'bracket' ? props.onBracketSideChange : undefined}
        maskMode={props.maskMode}
        onMaskModeChange={styled === 'mask' ? props.onMaskModeChange : undefined}
        text={
          styled === 'text'
            ? {
                size: props.textSize,
                onSize: props.onTextSizeChange,
                align: props.textAlign,
                onAlign: props.onTextAlignChange,
                font: props.textFont,
                onFont: props.onTextFontChange,
                bold: props.textBold,
                onBold: props.onTextBoldChange,
                italic: props.textItalic,
                onItalic: props.onTextItalicChange
              }
            : undefined
        }
        forceOpen={Boolean(openSubmenuFor) && hasStyle}
        onOpenChange={(open) => onSubmenuOpenChange?.(styled, open)}
        onForceHandled={onSubmenuOpened}
      />
      <span aria-hidden className="r-sep" />
      <UndoRedo canUndo={canUndo} canRedo={canRedo} undo={onUndo} redo={onRedo} />
      <span className="r-gap" />
      <PageNav page={currentPage} count={pageCount} onStep={onStepPage} onGoTo={onGoToPage} />
      <span aria-hidden className="r-sep" />
      {folded ? (
        <BarPanel
          label="View: pages in view and zoom"
          panelLabel="Pages in view and zoom"
          width={232}
          className="btn"
          button={
            <>
              View
              <Caret />
            </>
          }
        >
          {() => (
            <>
              <div className="opt">
                <span>Pages in view</span>
                <div className="flex">{views}</div>
              </div>
              <div className="opt">
                <span>Zoom</span>
                <div className="flex">{zoom}</div>
              </div>
            </>
          )}
        </BarPanel>
      ) : (
        <>
          {views}
          {zoom}
        </>
      )}
    </div>
  );
};
