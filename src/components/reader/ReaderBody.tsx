/**
 * The reader's body: the text column (reading, excerpt board or export tab) and the marks panel beside
 * it (moved verbatim from ReaderScreen).
 */

import React, { useLayoutEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, X, Download, Board as BoardIcon } from '../icons';
import { ExcerptBoard } from '../ExcerptBoard';
import { TextSpread } from '../TextSpread';
import { ArchivePanel, archiveRows } from '../MarksArchive';
import { linkMarks } from '../../utils/markLinks';
import { UserSettings } from '../../types';
import type { PlainTextAnnotations } from '../../hooks/usePlainTextAnnotations';
import { NotesList } from '../pdf/NotesList';
import { plural } from '../../utils/plural';
import { lineTabs, tabMarks, type PaperTab, type TabLook } from '../../utils/paperTabs';
import { PaperTabs, type PaperTabsProps } from '../ui/PaperTabs';
import type { Annotation } from '../pdf/annotationModel';
import { tabVariants, MARGIN_CARDS_PX, MARGIN_PINS_PX, PARA_TEXT_ID_PREFIX } from './readerParts';
import { pickTheme } from '../../utils/markThemes';
import type { CollapseSegment } from '../../utils/collapse';
import type { ReaderDoc, ReaderPanels, ReaderPoetry, ReaderRefs, ReaderSelection } from './readerState';
import type { ReaderMarkViews } from './useReaderMarkViews';
import type { ReaderMarking } from './useReaderMarking';
import type { ReaderMarkUi } from './useReaderMarkUi';
import type { ReaderLayout } from './useReaderLayout';
import type { ReaderExtras } from './useReaderExtras';
import { iconBtn } from './readerParts';

/** A mark's words in the text; a whole-paragraph note's paragraph. */
const wordsOf = (root: HTMLElement, a: Annotation) => root.querySelector(`[data-mark-ids~="${a.id}"]`) ?? root.querySelector(`#${PARA_TEXT_ID_PREFIX}${a.page - 1}`);

/** The scrolling page's tabs, level with their words wherever the text puts them. */
const SheetTabs: React.FC<Pick<PaperTabsProps, 'look' | 'lit' | 'onOpen'> & { marks: Annotation[]; flow: HTMLElement | null; folded: CollapseSegment[] | null }> = ({ marks, flow, folded, ...rest }) => {
  const [at, setAt] = useState<{ H: number; tabs: PaperTab[] }>({ H: 0, tabs: [] });
  useLayoutEffect(() => {
    const sheet = flow?.closest('main');
    if (!flow || !sheet) return setAt({ H: 0, tabs: [] });
    const measure = () => {
      const top = sheet.getBoundingClientRect().top;
      const found = marks.flatMap((a) => {
        const r = wordsOf(flow, a)?.getClientRects()[0];
        return r ? [{ a, y: r.top - top + r.height / 2 - 9 }] : [];
      });
      const ys = new Map(found.map((f) => [f.a, f.y]));
      setAt({ H: sheet.offsetHeight, tabs: lineTabs(found.map((f) => f.a), (a) => ys.get(a)!, sheet.offsetHeight, 18) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(sheet);
    return () => observer.disconnect();
    // Folded or opened, the tabs move in the same frame as their words.
  }, [marks, flow, folded]);
  return <PaperTabs tabs={at.tabs} H={at.H} h={18} out={24} label="Tabs, down the page" {...rest} />;
};

export interface ReaderBodyProps {
  settings: UserSettings;
  isDark: boolean;
  focusMode: boolean;
  reduceMotion: boolean | null;
  annotations: PlainTextAnnotations;
  page: { titleBlock: React.JSX.Element; paragraphNodes: React.JSX.Element[]; folded: CollapseSegment[] | null };
  doc: Pick<ReaderDoc, 'displayTitle'>;
  poetryView: Pick<ReaderPoetry, 'poetry'>;
  panels: Pick<ReaderPanels, 'activeControlTab' | 'handleSwitchTab' | 'isPanelOpen' | 'setIsPanelOpen' | 'selectedThemeFilter' | 'setSelectedThemeFilter' | 'slideDirection'>;
  selection: Pick<ReaderSelection, 'hoveredId' | 'setHoveredId' | 'setSelectionAnchor'>;
  refs: Pick<ReaderRefs, 'spreadHandle' | 'textRef'>;
  markViews: Pick<ReaderMarkViews, 'views'>;
  marking: Pick<ReaderMarking, 'deleteMark' | 'startEditing'>;
  markUi: Pick<ReaderMarkUi, 'openMark' | 'scrollToMark' | 'scrollToMarkRef'>;
  layout: Pick<ReaderLayout, 'bodyRef' | 'flow' | 'marginMode' | 'setFlow' | 'spreadOn' | 'spreadStartId'>;
  extras: Pick<ReaderExtras, 'archive' | 'boardItems' | 'exportEntries' | 'exportable' | 'runExport'>;
}

export const ReaderBody: React.FC<ReaderBodyProps> = ({ settings, isDark, focusMode, reduceMotion, annotations, page, doc, poetryView, panels, selection, refs, markViews, marking, markUi, layout, extras }) => {
  const { displayTitle } = doc;
  const panelDark = isDark || focusMode;
  const { poetry } = poetryView;
  const { activeControlTab, handleSwitchTab, isPanelOpen, setIsPanelOpen, selectedThemeFilter, setSelectedThemeFilter, slideDirection } = panels;
  const { hoveredId, setHoveredId, setSelectionAnchor } = selection;
  const { spreadHandle, textRef } = refs;
  const { views } = markViews;
  const { deleteMark, startEditing } = marking;
  const { openMark, scrollToMark, scrollToMarkRef } = markUi;
  const { bodyRef, flow, marginMode, setFlow, spreadOn, spreadStartId } = layout;
  const { archive, boardItems, exportEntries, exportable, runExport } = extras;
  const { clearSelection, marks, select, updateMarks } = annotations;
  const { titleBlock, paragraphNodes } = page;
  const tabbed = useMemo(() => tabMarks(views), [views]);
  const look = useMemo<TabLook>(() => ({ themes: settings.activeThemes, terminologyColor: settings.terminologyColor, unit: 'Paragraph' }), [settings.activeThemes, settings.terminologyColor]);
  const tabs = { marks: tabbed, look, lit: hoveredId, onOpen: openMark };
  return (
  <>
      {/* Body: the text column, and the notes panel beside it (an overlay on a narrow window). */}
      <div ref={bodyRef} className="flex-1 flex w-full overflow-x-clip">
        {/* data-zoom-target: where the shelf's Read zoom lands page one (see zoomIntoReader in Bookshelf). */}
        {/* The room beside the page is for its tabs. */}
        <div className="relative flex-1 min-w-0 pl-0 pr-[30px] md:pl-8 md:pr-8">
          <div
            className="relative isolate mx-auto"
            style={{ maxWidth: spreadOn ? undefined : `calc(44rem + ${marginMode === 'cards' ? MARGIN_CARDS_PX : marginMode === 'pins' ? MARGIN_PINS_PX : 0}px)` }}
          >
            {!spreadOn && <SheetTabs flow={flow} folded={page.folded} {...tabs} />}
            <main
              ref={textRef}
              data-zoom-target
              data-annotation-surface
              tabIndex={-1}
              className={`outline-none space-y-6 ${spreadOn ? 'pt-5' : `reading-sheet py-9 ${poetry.on ? 'pl-14 pr-9' : 'px-5 md:px-9'}`}`}
              onClick={(e) => {
                if (e.target === e.currentTarget) clearSelection();
              }}
            >
              <AnimatePresence mode="wait" custom={slideDirection}>
                {activeControlTab === 'notes' && (
                  <motion.div
                    key="notes-tab"
                    custom={slideDirection}
                    variants={tabVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-6"
                  >
                    {spreadOn ? (
                      <TextSpread
                        ref={spreadHandle}
                        tabs={{ ...tabs, find: wordsOf }}
                        flowRef={setFlow}
                        reduced={Boolean(reduceMotion)}
                        initialElement={() => (spreadStartId.current ? document.getElementById(spreadStartId.current) : null)}
                        onTurn={() => {
                          clearSelection();
                          setSelectionAnchor(null);
                        }}
                        onSettle={(el) => {
                          spreadStartId.current = el?.id || null;
                        }}
                      >
                        {titleBlock}
                        {paragraphNodes}
                      </TextSpread>
                    ) : (
                      <>
                        {titleBlock}
                        <div
                          ref={setFlow}
                          className="relative space-y-6"
                          style={{ marginRight: marginMode === 'cards' ? MARGIN_CARDS_PX : marginMode === 'pins' ? MARGIN_PINS_PX : 0 }}
                        >
                          {paragraphNodes}
                        </div>
                      </>
                    )}
                  </motion.div>
                )}

                {activeControlTab === 'board' && (
                  <motion.div
                    key="board-tab"
                    custom={slideDirection}
                    variants={tabVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="py-2 space-y-4"
                  >
                    <div className="flex items-center justify-between border-b pb-3 border-stone-200 dark:border-stone-800">
                      <div className="flex items-center gap-2">
                        <BoardIcon className="w-5 h-5 text-gold" />
                        <h3 className="title-hand text-[26px] text-stone-900 dark:text-paper">Excerpt board</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSwitchTab('notes')}
                        className="text-[12px] font-medium text-muted hover:text-stone-800 dark:hover:text-stone-200 flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back to Reading</span>
                      </button>
                    </div>
                    <ExcerptBoard
                      items={boardItems}
                      marks={marks}
                      isDark={isDark}
                      onPlace={(id, at) => updateMarks([id], { board: at })}
                      onLink={(a, b) => annotations.commit((prev) => linkMarks(prev, a, b))}
                      onJump={(id) => {
                        select([id]);
                        handleSwitchTab('notes');
                        // The text tab mounts on the next frames; the navigator's retry does the same.
                        let tries = 0;
                        const go = () => !scrollToMarkRef.current(id) && ++tries < 20 && window.setTimeout(go, 60);
                        window.setTimeout(go, 260);
                      }}
                    />
                  </motion.div>
                )}

                {activeControlTab === 'export' && (
                  <motion.div
                    key="export-tab"
                    custom={slideDirection}
                    variants={tabVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="py-2 space-y-5"
                  >
                    <div className="flex items-center justify-between border-b pb-3 border-stone-200 dark:border-stone-800">
                      <div className="flex items-center gap-2">
                        <Download className="w-5 h-5 text-gold" />
                        <h3 className="title-hand text-[26px] text-stone-900 dark:text-paper">Export Annotations</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSwitchTab('notes')}
                        className="text-[12px] font-medium text-muted hover:text-stone-800 dark:hover:text-stone-200 flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back to Reading</span>
                      </button>
                    </div>

                    <div className="space-y-4">
                      <div className="p-4 rounded-2xl bg-stone-100 dark:bg-stone-800/60 flex items-center justify-between">
                        <div>
                          <h4 className="title-hand text-[21px] text-stone-900 dark:text-paper">{displayTitle}</h4>
                          <p className="text-[12px] text-muted">
                            {exportable.length} of {exportEntries.length} marks and notes match the filter below
                          </p>
                        </div>
                        <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-accent text-on-accent">
                          {plural(exportable.length, 'Mark')}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {[{ id: 'All', name: 'All' }, ...settings.activeThemes].map((theme) => (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => setSelectedThemeFilter(theme.id)}
                            aria-pressed={selectedThemeFilter === theme.id}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                              selectedThemeFilter === theme.id
                                ? 'bg-accent text-on-accent shadow-xs'
                                : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200'
                            }`}
                          >
                            {theme.name}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {(
                          [
                            { format: 'pdf', title: 'Download PDF', sub: 'Printable document' },
                            { format: 'markdown', title: 'Markdown (.md)', sub: 'For Obsidian / Notion' },
                            { format: 'txt', title: 'Plain Text (.txt)', sub: 'Universal text file' }
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.format}
                            type="button"
                            disabled={exportable.length === 0}
                            onClick={() => runExport(opt.format)}
                            className="p-4 rounded-2xl border border-stone-200 dark:border-stone-700 hover:border-gold dark:hover:border-gold text-left space-y-2 transition-all cursor-pointer group disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-stone-200 dark:disabled:hover:border-stone-700"
                          >
                            <Download className="w-5 h-5 text-gold group-hover:scale-110 transition-transform" />
                            <div>
                              <div className="font-bold text-[13px]">{opt.title}</div>
                              <div className="text-[11px] text-muted">{opt.sub}</div>
                            </div>
                          </button>
                        ))}
                      </div>

                      <div className="space-y-2 pt-2">
                        <h4 className="caps caps-sm text-muted">Every mark, for keeping</h4>
                        <ArchivePanel rows={archiveRows(archive, marks.length)} />
                      </div>
                    </div>
                  </motion.div>
                )}

              </AnimatePresence>
            </main>
          </div>
        </div>

        {/* The marks panel: every mark grouped by theme, with search and kind filters. Docked
            beside the text on a wide window (sticky under the header), an overlay on a narrow one. */}
        <aside
          aria-label="Marks"
          className={`on-room flex-col min-h-0 border-l z-50 max-md:fixed max-md:inset-y-0 max-md:right-0 max-md:w-full max-md:max-w-sm max-md:shadow-2xl md:sticky md:top-[92px] md:self-start md:h-[calc(100dvh-92px)] md:w-80 md:shrink-0 ${
            isPanelOpen ? 'flex motion-safe:animate-[panel-in_200ms_var(--ease-out)]' : 'hidden'
          } ${panelDark ? 'bg-night-1 border-stone-800' : 'bg-white border-stone-200'}`}
        >
          <div className={`shrink-0 flex items-center justify-between px-3 py-2 border-b ${panelDark ? 'border-stone-800' : 'border-stone-100'}`}>
            <h2 className="title-hand text-[24px] text-stone-900 dark:text-paper">
              {plural(views.length, 'mark')}
            </h2>
            <button type="button" onClick={() => setIsPanelOpen(false)} aria-label="Hide marks panel" className={iconBtn}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <NotesList
            annotations={views}
            settings={settings}
            isDark={panelDark}
            hoveredId={hoveredId}
            onHover={setHoveredId}
            onSelect={(a) => {
              select([a.id]);
              scrollToMark(a.id);
            }}
            onRetag={(id, themeId, color) => updateMarks([id], pickTheme(views.find((v) => v.id === id)?.themeIds ?? [], themeId, color, settings.activeThemes))}
            onDelete={deleteMark}
            onEdit={(id) => startEditing(id)}
            locationLabel={(a) => `Paragraph ${a.page}`}
          />
        </aside>
      </div>
  </>
  );
};
