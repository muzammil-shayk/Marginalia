/**
 * One rendered page: the canvas pdf.js paints, the transparent text layer that makes it
 * selectable, and the overlay annotations are drawn into.
 *
 * All three are stacked in one relatively positioned box of exactly the page's size, which is
 * what lets annotations be positioned in percentages — the box IS the coordinate space the
 * fractions in `annotationModel` are relative to.
 *
 * Pages render lazily. A long document rendered eagerly would allocate a full-resolution canvas
 * per page and exhaust memory well before the reader scrolled near the end, so a page paints only
 * when it is close to the viewport and releases its canvas once it is far away again.
 */

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { TextLayer } from 'pdfjs-dist';
import { pageHasText } from './textMarking';
import { Trash2 } from '../icons';
import {
  Annotation,
  BracketSide,
  NoteStyle,
  PdfTool,
  StrokeStyle,
  TextAlign,
  TextFont,
  isBlackout,
  isTextAnchored
} from './annotationModel';
import { AnnotationLayer, TextMarkLayer } from './AnnotationLayer';
import { DRAW_NOW_EVENT, TURN_MS } from '../pageTurn';
import { pageImageKey, pageImages } from './pageImageCache';

/** One key per loaded PDF (a page edit loads a new one), for the page image cache. */
const docKeys = new WeakMap<object, string>();
let nextDocKey = 0;
const docKeyOf = (pdf: object) => docKeys.get(pdf) ?? (docKeys.set(pdf, `pdf${++nextDocKey}`), docKeys.get(pdf)!);
import './pdfTextLayer.css';
import { ocrStore } from './ocr/usePageOcr';
import { hideWords } from './hiddenLayer';
import { hiddenRanges, ocrGlyphs, pageGlyphs } from './hiddenText';
import { fillOcrLayer, selectBetween, type PagePoint } from './ocr/ocrLayer';
import { OcrPageStatus } from './OcrControls';
import { trackDrag } from './ocr/trackDrag';
import { readsOnSelect } from './ocrView';
import type { OcrWord } from '../../utils/ocrWords';

interface PdfPageProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  annotations: Annotation[];
  tool: PdfTool;
  activeColor: string;
  activeThemeIds: string[];
  /** The reader's themes, for the dots on a mark under several. */
  themes?: { id: string; name: string; color: string }[];
  /** Live colour for `isTerminology` marks — see `TextMarkLayer`. */
  terminologyColor: string;
  toolWeight?: number;
  toolStrokeStyle?: StrokeStyle;
  toolNoteStyle?: NoteStyle;
  toolBracketSide?: BracketSide;
  toolTextSize?: number;
  toolTextAlign?: TextAlign;
  toolTextFont?: TextFont;
  toolTextBold?: boolean;
  toolTextItalic?: boolean;
  isDark: boolean;
  selectedId: string | null;
  hoveredId: string | null;
  onSelect: (id: string | null) => void;
  onCreate: (annotation: Annotation) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string) => void;
  onUpdate: (id: string, patch: Partial<Annotation>) => void;
  onHover: (id: string | null) => void;
  /** Removes this page from the document entirely. Absent when the document has only one page
   *  left — a PDF can't go to zero pages, so there is nothing this button could do there. */
  onDeletePage?: () => void;
  /**
   * Book view's neighbouring pages (2.8.0): drawn now, kept out of sight and out of reach, so a
   * page turn lands on finished pages. Drawing them only once the turn began held the turn up
   * on the main thread, and the leaf carrying the old pages' marks stayed on screen 1–2 s.
   */
  offstage?: boolean;
  /** The page's tabs, drawn behind its edge once its height is known. An ancestor must be `isolate`. */
  edge?: (height: number) => React.ReactNode;
  /** Four or six pages in view: drawn at screen resolution, not the device's, for speed. */
  lowRes?: boolean;
}

const NO_WORDS: OcrWord[] = [];

export const PdfPage: React.FC<PdfPageProps> = ({
  pdf,
  pageNumber,
  scale,
  annotations,
  tool,
  activeColor,
  activeThemeIds,
  themes,
  terminologyColor,
  toolWeight,
  toolStrokeStyle,
  toolNoteStyle,
  toolBracketSide,
  toolTextSize,
  toolTextAlign,
  toolTextFont,
  toolTextBold,
  toolTextItalic,
  isDark,
  selectedId,
  hoveredId,
  onSelect,
  onCreate,
  onDelete,
  onEdit,
  onUpdate,
  onHover,
  onDeletePage,
  offstage = false,
  edge,
  lowRes = false
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const textLayerInstanceRef = useRef<TextLayer | null>(null);

  const [isNear, setIsNear] = useState(pageNumber <= 2);
  const [size, setSize] = useState<{ width: number; height: number; scale: number } | null>(null);
  const [isRendered, setIsRendered] = useState(false);
  /**
   * The canvas shows this page (painted by pdf.js, or from the page image cache). Marks are drawn
   * only from then on: before, new marks floated over a blank "Page N" placeholder.
   */
  const [painted, setPainted] = useState(false);
  /**
   * Whether pdf.js found any text on this page (null until it has looked). A scanned page is a
   * picture with nothing to select, so Black it out's Words mode draws a box there instead of
   * doing nothing.
   */
  const [hasText, setHasText] = useState<boolean | null>(null);

  // A scanned page the reader had read by OCR (ocr/usePageOcr.ts): its words, as a text layer.
  const docId = ocrStore.docIdOf(pdf);
  const ocrWords = useSyncExternalStore(ocrStore.subscribe, () => (docId ? ocrStore.page(docId, pageNumber).words : NO_WORDS));
  const ocrWordsRef = useRef(ocrWords);
  ocrWordsRef.current = ocrWords;
  // Words under this page's black-outs are taken out of its text layer (hiddenLayer.ts).
  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;
  /** The drawn page's text and size, read only when it has a black-out. */
  const textRef = useRef<{ content: Awaited<ReturnType<PDFPageProxy['getTextContent']>>; view: ReturnType<PDFPageProxy['getViewport']> } | null>(null);
  /** What the layer hides now, so marks that change nothing here leave it (and a selection in it) alone. */
  const hiddenNow = useRef('[]');
  const hideBlackedOut = useCallback((refilled: boolean) => {
    const layer = textLayerRef.current;
    if (!layer || !textRef.current) return;
    if (refilled) hiddenNow.current = '[]';
    const { content, view } = textRef.current;
    const blackouts = annotationsRef.current.filter(isBlackout);
    if (!blackouts.length && hiddenNow.current === '[]') return;
    const glyphs = layer.querySelector('[data-ocr]') ? ocrGlyphs(ocrWordsRef.current) : pageGlyphs(content.items, content.styles, view);
    const ranges = hiddenRanges(glyphs, blackouts, view.width / view.height);
    const key = JSON.stringify(ranges);
    if (key === hiddenNow.current) return;
    hiddenNow.current = key;
    hideWords(layer, glyphs.text, ranges);
  }, []);
  /** A second tap to confirm, right where the first one was, rather than a separate dialog —
   *  removing a page is destructive (it takes any marks on it with it) but common enough while
   *  cleaning up an inserted page that a modal every time would be a tax on the common case. */
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // A wide margin decides whether the page renders at all. (Which page the reader is on is
  // measured by the workspace: workspace/pageInView.ts.)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const near = new IntersectionObserver(([e]) => setIsNear(e.isIntersecting), {
      rootMargin: '1200px 0px'
    });
    near.observe(el);
    return () => near.disconnect();
  }, [pageNumber]);

  // Establish the page's box before it has painted. Without this an unrendered page would be
  // zero-height, the scroll container would have no real length, and lazy rendering would never
  // trigger for anything past the first screen.
  useEffect(() => {
    let cancelled = false;
    pdf.getPage(pageNumber).then((page: PDFPageProxy) => {
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
      setSize({ width: viewport.width, height: viewport.height, scale });
    });
    return () => {
      cancelled = true;
    };
  }, [pdf, pageNumber, scale]);

  const renderPage = useCallback(async () => {
    const canvas = canvasRef.current;
    const textLayerDiv = textLayerRef.current;
    if (!canvas || !textLayerDiv) return;

    // A re-render at a new zoom can start while the previous one is still painting; the old task
    // must be cancelled or the two write to the same canvas and tear.
    renderTaskRef.current?.cancel();
    textLayerInstanceRef.current?.cancel();

    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale });

    // Paint at device resolution and scale back down with CSS, so text stays sharp on HiDPI
    // screens instead of being upscaled from a CSS-pixel-sized bitmap.
    const outputScale = lowRes ? 1 : window.devicePixelRatio || 1;
    const key = pageImageKey(docKeyOf(pdf), pageNumber, scale, outputScale);
    const cached = pageImages.get(key);
    if (!cached) setPainted(false);
    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;

    const context = canvas.getContext('2d');
    if (!context) return;

    if (cached) {
      // Seen before at this zoom: on screen at once, no pdf.js paint (seconds on a scanned page).
      context.drawImage(cached, 0, 0);
    } else {
      const task = page.render({
        canvasContext: context,
        viewport,
        transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined
      } as Parameters<PDFPageProxy['render']>[0]);
      renderTaskRef.current = task;

      try {
        await task.promise;
      } catch (err) {
        // Cancelling is the normal outcome of zooming or scrolling away mid-render, not a fault.
        if ((err as { name?: string } | null)?.name !== 'RenderingCancelledException') console.warn('PDF page render failed:', err);
        return;
      }
      // Kept for next time (a turn back, a scroll back). Off the critical path.
      if (typeof createImageBitmap === 'function') {
        void createImageBitmap(canvas)
          .then((bitmap) => pageImages.set(key, bitmap))
          .catch(() => undefined);
      }
    }
    setPainted(true);

    // The text layer is what makes the document selectable, and selection is what the highlight,
    // underline and strikeout tools are built from — so a failure here is reported rather than
    // swallowed, which would leave a page that looks fine but cannot be marked.
    try {
      textLayerDiv.replaceChildren();
      const textLayer = new TextLayer({
        textContentSource: await page.getTextContent().then((content) => {
          const has = pageHasText(content.items);
          setHasText(has);
          if (docId) ocrStore.reportText(docId, pageNumber, has);
          textRef.current = { content, view: viewport };
          return content;
        }),
        container: textLayerDiv,
        viewport
      });
      textLayerInstanceRef.current = textLayer;
      await textLayer.render();

      /*
        Append the `.endOfContent` element that stops the selection running away.

        This is the piece that was missing. pdf.js's CORE `TextLayer` does not create it — only
        the viewer's `TextLayerBuilder` does, after render — so the CSS rule for it had nothing to
        apply to and the fix was inert. Parked below the page it does nothing; while a drag is in
        progress the `selecting` class pulls it up to cover the layer, so the empty space between
        paragraphs belongs to a non-selectable element rather than resolving to whichever
        absolutely positioned span happens to be closest.
      */
      const endOfContent = document.createElement('div');
      endOfContent.className = 'endOfContent';
      textLayerDiv.append(endOfContent);
      // No text of its own but read by OCR: the OCR words are the text layer.
      if (!textLayerDiv.querySelector('span') && ocrWordsRef.current.length) {
        fillOcrLayer(textLayerDiv, ocrWordsRef.current, viewport.width, viewport.height);
      }
      hideBlackedOut(true);
    } catch (err) {
      // No text layer means nothing to select: Black it out's Words then draws a box, as on a scan.
      if ((err as { name?: string } | null)?.name !== 'AbortException') setHasText(false);
      console.error(`Text layer failed on page ${pageNumber}:`, err);
      (window as unknown as { __marginaliaTextLayerError?: string }).__marginaliaTextLayerError =
        String((err as Error)?.message || err);
    }

    setIsRendered(true);
  }, [pdf, pageNumber, scale, lowRes, docId, hideBlackedOut]);

  // OCR words that arrive once the page is drawn (the reader just had it read).
  useEffect(() => {
    const layer = textLayerRef.current;
    if (!isRendered || hasText !== false || !layer || !size || !ocrWords.length) return;
    fillOcrLayer(layer, ocrWords, size.width, size.height);
    hideBlackedOut(true);
  }, [isRendered, hasText, ocrWords, size, hideBlackedOut]);
  // A black-out made, moved or removed.
  useEffect(() => {
    if (isRendered) hideBlackedOut(false);
  }, [isRendered, annotations, hideBlackedOut]);

  // Offstage pages are always drawn (they sit out of view, where the observer never sees them).
  const shouldRender = isNear || offstage;
  useEffect(() => {
    if (!shouldRender || !size) return;
    // An offstage page waits out the page turn that brought it next door, so drawing it never
    // competes with the turn for the main thread.
    const wait = offstage && !isNear ? TURN_MS + 150 : 0;
    // Unless a turn is already waiting on this page (usePdfNavigation): then now.
    const el = containerRef.current;
    const draw = () => {
      el?.removeEventListener(DRAW_NOW_EVENT, draw);
      window.clearTimeout(timer);
      void renderPage();
    };
    const timer = window.setTimeout(draw, wait);
    if (wait) el?.addEventListener(DRAW_NOW_EVENT, draw);
    return () => {
      el?.removeEventListener(DRAW_NOW_EVENT, draw);
      window.clearTimeout(timer);
      renderTaskRef.current?.cancel();
      textLayerInstanceRef.current?.cancel();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldRender, size, renderPage]);

  // Clears the `selecting` state everywhere once the drag ends, wherever it ended.
  useEffect(() => {
    const clear = () =>
      document
        .querySelectorAll('.marginalia-text-layer.selecting')
        .forEach((el) => el.classList.remove('selecting'));
    document.addEventListener('pointerup', clear);
    window.addEventListener('blur', clear);
    return () => {
      document.removeEventListener('pointerup', clear);
      window.removeEventListener('blur', clear);
    };
  }, []);

  // Release the bitmap once well out of view. Each canvas is several megabytes at typical zoom,
  // so holding every visited page would grow without bound over a long document.
  useEffect(() => {
    if (shouldRender) return;
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    textLayerRef.current?.replaceChildren();
    textRef.current = null;
    setIsRendered(false);
    setPainted(false);
  }, [isNear]);

  // Text stays selectable unless a tool that needs the pointer for drawing is armed — including
  // under Select, which is the resting state.
  // 'mask' belongs here with the other drawing tools: it draws a stroke, so the text under it
  // should not be selectable while it is armed. It only escaped notice because the annotation
  // layer's drag capture happens to swallow the pointer first.
  // Black it out, Words, on a page with no text (a scan): there is nothing to select, so it draws a box.
  const pageTool: PdfTool = tool === 'maskWords' && hasText === false && !ocrWords.length ? 'mask' : tool;
  const selectable = !['ink', 'inkArrow', 'mask', 'maskPen', 'note', 'rect', 'ellipse', 'arrow', 'line', 'bracket', 'text'].includes(pageTool);

  // Selecting on a scanned page: read its words first (this page only, on this press), then make
  // the selection the drag would have made, so the armed tool or the selection menu takes it.
  const readOnSelect = (e: React.PointerEvent) => {
    const page = containerRef.current;
    if (!docId || offstage || !page || (e.target as Element).closest('.edge')) return;
    if (!readsOnSelect({ hasText, tool: pageTool, status: ocrStore.page(docId, pageNumber).status, button: e.button })) return;
    const box = page.getBoundingClientRect();
    const at = (x: number, y: number): PagePoint => ({ x: (x - box.left) / box.width, y: (y - box.top) / box.height });
    const from = at(e.clientX, e.clientY);
    trackDrag(window, at, (to) => {
      const dragged = Math.hypot((to.x - from.x) * box.width, (to.y - from.y) * box.height) > 4;
      void ocrStore.runPage(docId, pageNumber).then(() => {
        if (!dragged || ocrStore.page(docId, pageNumber).status !== 'done') return;
        // The words reach the layer on the next render: wait for them (a second at most).
        let tries = 0;
        const replay = () => {
          const layer = textLayerRef.current;
          if (layer?.querySelector('span[data-ocr]')) {
            if (selectBetween(page, layer, from, to)) document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
          } else if (++tries < 60) requestAnimationFrame(replay);
        };
        requestAnimationFrame(replay);
      });
    });
  };

  return (
    <div
      ref={containerRef}
      data-page-number={pageNumber}
      data-offstage={offstage || undefined}
      // Read by selection capture: a drag here is read by OCR, not reported as unreadable.
      data-no-text={hasText === false || undefined}
      // The book's page turn waits for this before it starts (usePdfNavigation).
      data-painted={painted || undefined}
      aria-hidden={offstage || undefined}
      inert={offstage || undefined}
      // False until pdf.js has reported this page's real size at this zoom. Until then the element still has
      // a height — a 60vh placeholder — so anything measuring it lands on a guess.
      data-page-sized={String(size?.scale === scale)}
      className={`group relative mx-auto shadow-lg rounded-sm ${isDark ? 'bg-stone-200' : 'bg-white'}`}
      onPointerDownCapture={readOnSelect}
      style={{
        width: size ? `${size.width}px` : '100%',
        height: size ? `${size.height}px` : '60vh',
        ...(offstage ? { position: 'absolute', left: '-200vw', top: 0, visibility: 'hidden', pointerEvents: 'none' } : {}),
        // The text layer's font sizing is expressed against this variable.
        ['--total-scale-factor' as never]: String(scale)
      }}
    >
      {edge && isNear && size && edge(size.height)}
      <canvas ref={canvasRef} className="block absolute inset-0" />

      {/* Delete this page — resting quietly out of the way until the reader is actually looking
          at this corner, the same "revealed on hover" rule the library shelf's own card actions
          follow, so a page at rest reads as a page rather than a row of controls. */}
      {onDeletePage && (
        <div className="absolute bottom-2 right-2 z-20">
          {confirmingDelete ? (
            <div
              className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg shadow-lg border text-[11px] ${
                isDark ? 'bg-night-4 border-stone-700 text-stone-200' : 'bg-white border-stone-200 text-stone-700'
              }`}
            >
              <span className="font-medium">Delete page {pageNumber}?</span>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="px-1.5 py-0.5 rounded text-muted hover:text-stone-800 dark:hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmingDelete(false);
                  onDeletePage();
                }}
                className="px-1.5 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              title={`Delete page ${pageNumber}`}
              aria-label={`Delete page ${pageNumber}`}
              className="p-1.5 rounded-lg bg-black/50 text-white opacity-0 group-hover:opacity-100 hover:bg-red-600 transition-all cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Below the text layer, deliberately — see `TextMarkLayer`. Hidden (not unmounted) until
          the page has painted, so marks never float over a blank page. */}
      <div style={{ display: 'contents', visibility: painted ? undefined : 'hidden' }}>
        <TextMarkLayer
          annotations={annotations}
          pageWidth={size?.width ?? 0}
          selectedId={selectedId}
          hoveredId={hoveredId}
          terminologyColor={terminologyColor}
          themes={themes}
        />
      </div>

      {/* Placeholder while a page is off-screen or mid-render, so scrolling a long document shows
          page-shaped space rather than a collapsing gap. */}
      {!painted && (
        <div className="absolute inset-0 flex items-center justify-center text-[11px] text-stone-600 select-none">
          Page {pageNumber}
        </div>
      )}

      {hasText === false && painted && !offstage && docId && <OcrPageStatus docId={docId} pageNumber={pageNumber} lowered={pageTool !== tool} />}
      {pageTool !== tool && painted && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 pointer-events-none rounded-full px-3 py-1 text-[11.5px] bg-ink/85 text-paper shadow-sm whitespace-nowrap">
          This page is a picture with no text, so drag a box to black it out.
        </div>
      )}

      {/*
        `selecting` is on for the duration of a drag, which is what raises `.endOfContent` over
        the layer. It is cleared from a document-level listener rather than this element's own
        pointerup, because a drag very often ends with the pointer outside the page it started on.
      */}
      <div
        ref={textLayerRef}
        className="marginalia-text-layer"
        data-selectable={String(selectable)}
        onMouseDown={(e) => e.currentTarget.classList.add('selecting')}
      />

      <div style={{ display: 'contents', visibility: painted ? undefined : 'hidden' }}>
      <AnnotationLayer
        pageNumber={pageNumber}
        pageRef={containerRef}
        pageWidth={size?.width ?? 0}
        pageHeight={size?.height ?? 0}
        annotations={annotations}
        tool={pageTool}
        activeColor={activeColor}
        activeThemeIds={activeThemeIds}
        toolWeight={toolWeight}
        toolStrokeStyle={toolStrokeStyle}
        toolNoteStyle={toolNoteStyle}
        toolBracketSide={toolBracketSide}
        toolTextSize={toolTextSize}
        toolTextAlign={toolTextAlign}
        toolTextFont={toolTextFont}
        toolTextBold={toolTextBold}
        toolTextItalic={toolTextItalic}
        selectedId={selectedId}
        hoveredId={hoveredId}
        onSelect={onSelect}
        onCreate={onCreate}
        onDelete={onDelete}
        onEdit={onEdit}
        onUpdate={onUpdate}
        onHover={onHover}
      />
      </div>
    </div>
  );
};
