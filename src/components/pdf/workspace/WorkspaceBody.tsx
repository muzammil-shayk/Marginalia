/**
 * The PDF workspace's body: the pages (single, book, spread or grid) and the marks panel beside them
 * (moved verbatim from PdfWorkspace).
 */

import React, { useMemo } from 'react';
import { Loader2, FileWarning, ChevronLeft, ChevronRight } from '../../icons';
import { UserSettings } from '../../../types';
import type { Annotation, PdfTool, StrokeStyle } from '../annotationModel';
import { PdfPage } from '../PdfPage';
import { NotesList } from '../NotesList';
import type { WorkspaceMarks, WorkspaceSelection, WorkspaceStatus, WorkspaceView } from './workspaceState';
import type { PdfToolStyles } from './usePdfToolStyles';
import type { MarkMutations } from './useMarkMutations';
import type { MarkGeometry } from './useMarkGeometry';
import type { PdfNavigation } from './usePdfNavigation';
import type { WorkspaceExtras } from './useWorkspaceExtras';
import type { PageEdits } from './usePageEdits';
import { PdfCollapsed, type PdfCollapse } from './PdfCollapsed';
import { pairStart } from './pageInView';
import { BookTabs, PageTabs } from './PageTabs';
import type { TabLook } from '../../../utils/paperTabs';

const NO_MARKS: Annotation[] = [];

/** What the page itself acts as: Black it out's mode stands in for the mask tool. */
export interface PageTools {
  tool: PdfTool;
  toolStrokeStyles: Record<string, StrokeStyle>;
  toolWeights: Record<string, number>;
}

export interface WorkspaceBodyProps {
  settings: UserSettings;
  isDark: boolean;
  focusMode: boolean;
  styles: Pick<PdfToolStyles, 'activeColor' | 'activeThemeIds' | 'bracketSide' | 'noteStyle' | 'textAlign' | 'textBold' | 'textFont' | 'textItalic' | 'textSize'>;
  pageTools: Pick<PageTools, 'tool' | 'toolStrokeStyles' | 'toolWeights'>;
  marks: Pick<WorkspaceMarks, 'shown'>;
  mutations: Pick<MarkMutations, 'createAnnotation' | 'deleteAnnotation' | 'retagAnnotation' | 'startEditing' | 'updateAnnotation'>;
  geometry: Pick<MarkGeometry, 'byPage' | 'drawnByPage'>;
  selection: Pick<WorkspaceSelection, 'hoveredId' | 'setHoveredId' | 'selectedId' | 'setSelectedId'>;
  view: Pick<WorkspaceView, 'currentPage' | 'pageCount' | 'pdf' | 'scale' | 'scrollRef' | 'viewMode'>;
  status: Pick<WorkspaceStatus, 'isPanelOpen' | 'loadError'>;
  nav: Pick<PdfNavigation, 'openPage' | 'bookOn' | 'bookEl' | 'holdBook' | 'goToPage'>;
  extras: Pick<WorkspaceExtras, 'openMark' | 'scrollToAnnotation'>;
  pageEdits: Pick<PageEdits, 'handleDeletePage'>;
  collapse: PdfCollapse;
}

export const WorkspaceBody: React.FC<WorkspaceBodyProps> = ({ settings, isDark, focusMode, styles, pageTools, marks, mutations, geometry, selection, view, status, nav, extras, pageEdits, collapse }) => {
  const { activeColor, activeThemeIds, bracketSide, noteStyle, textAlign, textBold, textFont, textItalic, textSize } = styles;
  const { tool, toolStrokeStyles, toolWeights } = pageTools;
  const { shown: annotations } = marks;
  const { createAnnotation, deleteAnnotation, retagAnnotation, startEditing, updateAnnotation } = mutations;
  const { byPage, drawnByPage } = geometry;
  const { hoveredId, setHoveredId, selectedId, setSelectedId } = selection;
  const { currentPage, pageCount, pdf, scale, scrollRef, viewMode } = view;
  const { isPanelOpen, loadError } = status;
  const { openPage, bookOn, bookEl, holdBook, goToPage } = nav;
  const { openMark, scrollToAnnotation } = extras;
  const { handleDeletePage } = pageEdits;
  const look = useMemo<TabLook>(() => ({ themes: settings.activeThemes, terminologyColor: settings.terminologyColor, unit: 'Page' }), [settings.activeThemes, settings.terminologyColor]);
  return (
  <>
      <div className="relative flex-1 flex min-h-0 min-w-0">
        <div
          ref={scrollRef}
          data-annotation-surface
          className="flex-1 min-w-0 min-h-0 overflow-auto px-4 py-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedId(null);
          }}
        >
          {loadError ? (
            <div className="on-room h-full flex flex-col items-center justify-center gap-3 text-center px-6">
              <FileWarning className="w-8 h-8 text-gold" />
              <p className="text-[13px] text-stone-600 dark:text-stone-400 max-w-sm">{loadError}</p>
            </div>
          ) : !pdf ? (
            <div className="on-room h-full flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-6 h-6 animate-spin text-gold" />
              <p className="text-[12px] text-muted">Opening document…</p>
            </div>
          ) : (() => {
            const pageNumbers = Array.from({ length: pageCount }, (_, i) => i + 1);
            const tabs = { look, lit: hoveredId, onOpen: openMark };
            const edgeOf = (n: number, view: 'page' | 'pair' | 'grid') => (H: number) => <PageTabs annotations={byPage.get(n) ?? NO_MARKS} page={n} H={H} view={view} {...tabs} />;
            const renderPage = (pageNumber: number, edge?: 'page' | 'pair' | 'grid', offstage = false) => (
              <PdfPage
                key={pageNumber}
                offstage={offstage}
                edge={edge && edgeOf(pageNumber, edge)}
                lowRes={viewMode === 'grid4' || viewMode === 'grid6'}
                pdf={pdf}
                pageNumber={pageNumber}
                scale={scale}
                annotations={drawnByPage.get(pageNumber) || []}
                tool={tool}
                activeColor={activeColor}
                activeThemeIds={activeThemeIds}
                themes={settings.activeThemes}
                terminologyColor={settings.terminologyColor}
                toolWeight={toolWeights[tool]}
                toolStrokeStyle={toolStrokeStyles[tool]}
                toolNoteStyle={noteStyle}
                toolBracketSide={bracketSide}
                toolTextSize={textSize}
                toolTextAlign={textAlign}
                toolTextFont={textFont}
                toolTextBold={textBold}
                toolTextItalic={textItalic}
                isDark={isDark}
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={setSelectedId}
                onCreate={createAnnotation}
                onDelete={deleteAnnotation}
                onEdit={startEditing}
                onUpdate={updateAnnotation}
                onHover={setHoveredId}
                onDeletePage={pageCount > 1 ? () => void handleDeletePage(pageNumber) : undefined}
              />
            );

            // Collapsed to marks: strips of the marked pages, whatever the view (PdfCollapsed.tsx).
            if (collapse.on) {
              return <PdfCollapsed collapse={collapse} pdf={pdf} scale={scale} renderPage={(n) => renderPage(n)} settings={settings} />;
            }

            // Spread groups pages two to a row, like an open book — everything else about a page
            // (its own AnnotationLayer, its own coordinate space) is unaffected by how it's laid
            // out among its neighbours, so this is purely a container change.
            if (bookOn) {
              const first = pairStart(currentPage);
              const pair = [first, first + 1].filter((n) => n <= pageCount);
              // The pairs either side, drawn ahead and kept offstage in the same parent, so a turn
              // shows finished pages and React keeps each page (and its canvas) as it moves into view.
              const near = [first - 2, first - 1, first + 2, first + 3].filter((n) => n >= 1 && n <= pageCount);
              return (
                <div className="flex items-center justify-center gap-[22px] min-h-full w-max min-w-full">
                  <button
                    type="button"
                    data-inline
                    className="spread-edge"
                    onClick={() => goToPage(first - 2)}
                    disabled={first <= 1}
                    aria-label="Previous pages (Left arrow)"
                    title="Previous pages (←)"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <div className="book-edges relative isolate">
                  <BookTabs annotations={annotations} first={first} pageCount={pageCount} book={bookEl} scale={scale} {...tabs} />
                  <div ref={holdBook} className="spread-book relative flex items-start" style={{ marginInline: 0 }}>
                    {[...near.filter((n) => n < first), ...pair, ...near.filter((n) => n > first)].map((n) => renderPage(n, undefined, !pair.includes(n)))}
                    {pair.length === 2 && <div className="spread-gutter" aria-hidden />}
                  </div>
                  </div>
                  <button
                    type="button"
                    data-inline
                    className="spread-edge"
                    onClick={() => goToPage(first + 2)}
                    disabled={first + 2 > pageCount}
                    aria-label="Next pages (Right arrow)"
                    title="Next pages (→)"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              );
            }

            // Four or six pages in view: a grid of two or three columns, every page still its own
            // annotation surface; scrolling moves on through the document.
            if (viewMode === 'grid4' || viewMode === 'grid6') {
              return (
                <div className={`grid gap-7 justify-center items-start w-max min-w-full px-6 ${viewMode === 'grid6' ? 'grid-cols-[repeat(3,max-content)]' : 'grid-cols-[repeat(2,max-content)]'}`}>
                  {pageNumbers.map((n) => (
                    // An overview: clicking a page opens it at reading size, one page in view.
                    <div key={n} className="relative isolate">
                      {renderPage(n, 'grid')}
                      <button
                        type="button"
                        onClick={() => openPage(n)}
                        aria-label={`Open page ${n} at reading size`}
                        title={`Open page ${n}`}
                        className="absolute inset-0 z-30 rounded-sm cursor-zoom-in hover:ring-2 hover:ring-gold/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                      />
                    </div>
                  ))}
                </div>
              );
            }

            if (viewMode === 'spread') {
              const pairs: number[][] = [];
              for (let i = 0; i < pageNumbers.length; i += 2) pairs.push(pageNumbers.slice(i, i + 2));
              return (
                <div className="space-y-5 isolate">
                  {pairs.map((pair) => (
                    <div key={pair[0]} className="flex flex-wrap items-start justify-center gap-5">
                      {pair.map((n) => renderPage(n, 'pair'))}
                    </div>
                  ))}
                </div>
              );
            }

            return <div className="space-y-5 isolate w-max min-w-full px-6">{pageNumbers.map((n) => renderPage(n, 'page'))}</div>;
          })()}
        </div>

        {/* The marks panel stays mounted while hidden, so closing and reopening it is cheap. */}
        <div
          // Docked beside the pages on a wide window; an overlay once the window is too narrow
          // to give it a column. It used to be `hidden md:flex`, which left both toggles in the
          // header doing visibly nothing on a small window.
          className={`on-room flex-col min-h-0 border-l z-30 max-md:fixed max-md:inset-y-0 max-md:right-0 max-md:w-full max-md:max-w-sm max-md:shadow-2xl md:w-80 md:shrink-0 ${
            isPanelOpen ? 'flex' : 'hidden'
          } ${isDark || focusMode ? 'bg-night-1 border-stone-800' : 'bg-white border-stone-200'}`}
        >
          <div
            className="min-h-0 flex-1 flex flex-col motion-safe:animate-[panel-in_200ms_var(--ease-out)]"
          >
            <NotesList
              annotations={annotations}
              settings={settings}
              isDark={isDark || focusMode}
              hoveredId={hoveredId}
              onHover={setHoveredId}
              onSelect={(a) => {
                setSelectedId(a.id);
                scrollToAnnotation(a);
              }}
              onRetag={retagAnnotation}
              onDelete={deleteAnnotation}
              onEdit={startEditing}
            />
          </div>
        </div>
      </div>
  </>
  );
};
