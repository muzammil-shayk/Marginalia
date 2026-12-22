/**
 * A stored document's text as it may be shown and searched: without the words under its black-outs.
 *
 * The stored text holds no positions, so the pages with a black-out (only those) are read from the
 * original PDF, once: where the hidden words stand is kept in memory until the black-outs or the
 * file change. Nothing is written. A book that cannot be read, or whose hidden words cannot be
 * placed in its text, shows no text at all while it holds a black-out.
 */

import path from 'path';
import { getOriginal, type StoredDocument } from './documentStore';
import { asPdfMarks } from '../components/pdf/annotationModel';
import { blackoutsByPage } from '../components/pdf/export/redaction';
import { hiddenInStored, hiddenRanges, maskRanges, pageGlyphs, type TextRange } from '../components/pdf/hiddenText';

const known = new Map<string, { key: string; ranges: Promise<TextRange[] | null> }>();

async function readHidden(doc: StoredDocument, blackouts: ReturnType<typeof blackoutsByPage>, original: typeof getOriginal): Promise<TextRange[] | null> {
  const file = await original(doc.id);
  if (!file || path.extname(file.filename).toLowerCase() !== '.pdf') return null;
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: new Uint8Array(file.buffer), verbosity: 0 });
  try {
    const pdf = await task.promise;
    const pages: { text: string; ranges: TextRange[] }[] = [];
    for (const [n, marks] of blackouts) {
      if (n < 1 || n > pdf.numPages) continue;
      const page = await pdf.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const glyphs = pageGlyphs(content.items, content.styles, view);
      pages.push({ text: glyphs.text, ranges: hiddenRanges(glyphs, marks, view.width / view.height) });
    }
    return hiddenInStored(doc.text, pages);
  } finally {
    await task.destroy();
  }
}

/** `doc.text` with every word under a black-out blanked out (`tidyHidden` a snippet of it before showing). */
export async function shownText(doc: StoredDocument, original: typeof getOriginal = getOriginal): Promise<string> {
  const blackouts = blackoutsByPage(asPdfMarks(doc.annotations).filter((a) => typeof a.page === 'number'));
  if (!blackouts.size) return doc.text;
  const shapes = [...blackouts.values()].flat().map((b) => [b.page, b.box, b.rects, b.points, b.weight, b.from, b.to]);
  const key = JSON.stringify([doc.originalBytes, doc.text.length, shapes]);
  let entry = known.get(doc.id);
  if (entry?.key !== key) {
    const ranges = readHidden(doc, blackouts, original).catch((error) => {
      console.warn(`Black-outs of ${doc.id} could not be read; its text is left out of search:`, error);
      return null;
    });
    known.set(doc.id, (entry = { key, ranges }));
  }
  const ranges = await entry.ranges;
  return ranges ? maskRanges(doc.text, ranges) : '';
}
