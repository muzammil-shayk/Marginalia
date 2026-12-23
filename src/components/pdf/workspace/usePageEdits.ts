/**
 * Inserting and deleting pages: each runs as a page operation (pending saves flushed, autosave
 * paused, marks renumbered on the server, then reloaded) (moved verbatim from PdfWorkspace).
 */

import { useState, useEffect, useCallback } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Annotation, asPdfMarks } from '../annotationModel';
import { runPageOperation, type DebouncedSaver } from '../../../hooks/debouncedSaver';
import {
  deletePage,
  fetchAnnotations,
  insertPage,
  PageInsertHeight,
  PageInsertPlacement
} from '../../../utils/documentStorage';
import type { PdfNavigation } from './usePdfNavigation';
import type { WorkspaceMarks, WorkspaceStatus, WorkspaceView } from './workspaceState';

export interface UsePageEditsDeps {
  docId: string;
  nav: Pick<PdfNavigation, 'holdStill' | 'isHome' | 'landOn'>;
  saver: DebouncedSaver<Annotation[]>;
  marks: Pick<WorkspaceMarks, 'pageOpBusyRef' | 'resetAnnotations'>;
  view: Pick<WorkspaceView, 'currentPage' | 'pageCount' | 'pdf'>;
  status: Pick<WorkspaceStatus, 'isLoaded' | 'setFailure' | 'setFileVersion'>;
}

export function usePageEdits(deps: UsePageEditsDeps) {
  const { docId, saver } = deps;
  const { holdStill, isHome, landOn } = deps.nav;
  const { pageOpBusyRef, resetAnnotations } = deps.marks;
  const { currentPage, pageCount, pdf } = deps.view;
  const { isLoaded, setFailure, setFileVersion } = deps.status;

  // ── Insert page ──
  const [insertPageMenuOpen, setInsertPageMenuOpen] = useState(false);
  const [insertPlacement, setInsertPlacement] = useState<PageInsertPlacement>('after');
  const [insertHeight, setInsertHeight] = useState<PageInsertHeight>('full');
  const [isInsertingPage, setIsInsertingPage] = useState(false);
  /** Where to open the changed PDF, set once an insert or delete succeeds; applied by the effect
   *  below when that PDF is in. Until then the old one (`old`) is still open, and then none is. */
  const [pendingPageJump, setPendingPageJump] = useState<{ page: number; old: PDFDocumentProxy | null } | null>(null);
  const jumpInto = useCallback(
    (page: number) => {
      holdStill();
      setPendingPageJump({ page, old: pdf });
    },
    [holdStill, pdf]
  );

  useEffect(() => {
    if (!pendingPageJump || !pdf || pdf === pendingPageJump.old) return;
    const page = Math.min(pendingPageJump.page, pageCount);
    setPendingPageJump(null);
    landOn(page, 0, isHome(page));
  }, [pendingPageJump, pdf, pageCount, isHome, landOn]);

  /** Re-reads the marks the server just renumbered. */
  const reloadMarks = useCallback(async () => {
    const stored = await fetchAnnotations(docId);
    return stored ? asPdfMarks(stored.annotations) : null;
  }, [docId]);

  const handleInsertPage = useCallback(async () => {
    if (pageOpBusyRef.current) return;
    pageOpBusyRef.current = true;
    setIsInsertingPage(true);
    try {
      // Saves pending marks first, pauses the autosave while the server renumbers, then `reset`s
      // (not commits) the re-read marks: Undo must not put old page numbers onto the changed PDF.
      const outcome = await runPageOperation({
        saver,
        loaded: isLoaded,
        operate: () => insertPage(docId, insertPlacement, insertHeight, currentPage),
        reload: reloadMarks,
        reset: resetAnnotations
      });
      if (outcome.status === 'unread') {
        setFailure('The marks of this document are not loaded yet, so the page was not added. Try again in a moment.');
        return;
      }
      if (outcome.status === 'unsaved') {
        setFailure('Your latest marks could not be saved, so the page was not added. Try again once the Saved tick returns.');
        return;
      }
      if (outcome.status === 'failed') {
        setFailure('Could not add the page. The document was left unchanged.');
        return;
      }
      setFileVersion((v) => v + 1);
      if (!outcome.reloaded) setFailure('The page was added, but this document\'s marks could not be re-read. Reopen it before marking anything else. Nothing more is saved until you do.');
      setInsertPageMenuOpen(false);
      if (outcome.result.insertedPages.length) jumpInto(outcome.result.insertedPages[0]);
    } finally {
      pageOpBusyRef.current = false;
      setIsInsertingPage(false);
    }
  }, [docId, insertPlacement, insertHeight, currentPage, isLoaded, jumpInto, resetAnnotations, saver, reloadMarks]);

  /** Guards against a double-fire while a delete is in flight — the corner button's own inline
   *  confirm (see PdfPage.tsx) is the only confirmation now; there is no modal step above it. */
  const [isDeletingPage, setIsDeletingPage] = useState(false);

  const handleDeletePage = useCallback(
    async (pageNumber: number) => {
      if (isDeletingPage || pageOpBusyRef.current) return;
      pageOpBusyRef.current = true;
      setIsDeletingPage(true);
      try {
        // See `handleInsertPage`.
        const outcome = await runPageOperation({
          saver,
          loaded: isLoaded,
          operate: () => deletePage(docId, pageNumber),
          reload: reloadMarks,
          reset: resetAnnotations
        });
        if (outcome.status === 'unread') {
          setFailure(`The marks of this document are not loaded yet, so page ${pageNumber} was not deleted. Try again in a moment.`);
          return;
        }
        if (outcome.status === 'unsaved') {
          setFailure(`Your latest marks could not be saved, so page ${pageNumber} was not deleted. Try again once the Saved tick returns.`);
          return;
        }
        if (outcome.status === 'failed') {
          setFailure(`Could not delete page ${pageNumber}. The document was left unchanged.`);
          return;
        }
        setFileVersion((v) => v + 1);
        if (!outcome.reloaded) setFailure('The page was deleted, but this document\'s marks could not be re-read. Reopen it before marking anything else. Nothing more is saved until you do.');
        // The page that took the deleted one's place, or the new last page if it was the last one.
        jumpInto(Math.min(pageNumber, outcome.result.pageCount));
      } finally {
        pageOpBusyRef.current = false;
        setIsDeletingPage(false);
      }
    },
    [docId, isDeletingPage, isLoaded, jumpInto, resetAnnotations, saver, reloadMarks]
  );

  return { handleDeletePage, handleInsertPage, insertHeight, insertPageMenuOpen, insertPlacement, isDeletingPage, isInsertingPage, setInsertHeight, setInsertPageMenuOpen, setInsertPlacement };
}

export type PageEdits = ReturnType<typeof usePageEdits>;
