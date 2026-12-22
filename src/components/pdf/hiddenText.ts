/**
 * Which words of a page lie under a black-out, worked out from where the page's text sits. A
 * black-out holds only its shape (Words, Box and Freehand alike), never the words, so this is the
 * one place that knows them: Find and the text layer in the open PDF, and library search and motif
 * tracing over the stored text (`services/shownText.ts`).
 *
 * pdf.js gives a line's place and width, not each letter's, so letters are placed by the widths of
 * a like typeface stretched to the line (as its text layer does), and a word touched anywhere is
 * hidden whole. In doubt, more is hidden, never less. Pure, so it is tested.
 */

import type { OcrWord } from '../../utils/ocrWords';
import type { Annotation, FractionRect } from './annotationModel';
import { coverRects, overlaps } from './export/redaction';

/** A page's text, and the box of each character in page fractions (null for spaces). */
export interface PageGlyphs {
  text: string;
  boxes: (FractionRect | null)[];
}

/** `start` and `end` (exclusive) in a text. */
export type TextRange = [number, number];

/** The part of a pdf.js text item that is read. */
interface TextItem {
  str: string;
  dir?: string;
  width: number;
  height: number;
  transform: number[];
  fontName: string;
  hasEOL: boolean;
}

/** Letter widths from space to ~, in hundredths of the type size: Helvetica and Times. */
const SANS = '28 28 36 56 56 89 67 19 33 33 39 58 28 33 28 28 56 56 56 56 56 56 56 56 56 56 28 28 58 58 58 56 102 67 67 72 72 67 61 78 72 28 50 67 56 83 72 78 67 78 72 67 61 72 67 94 67 67 61 28 28 28 47 56 33 56 56 50 56 56 28 56 56 22 22 50 22 83 56 56 56 56 33 50 28 56 50 72 50 50 50 33 26 33 58'.split(' ').map(Number);
const SERIF = '25 33 41 50 50 83 78 18 33 33 50 56 25 33 25 28 50 50 50 50 50 50 50 50 50 50 28 28 56 56 56 44 92 72 67 67 72 61 56 72 72 33 39 72 61 89 72 72 56 72 67 56 61 72 72 94 72 72 61 33 28 33 47 50 33 44 50 44 50 44 33 50 50 28 28 50 28 78 50 50 50 50 33 39 28 50 50 72 50 50 44 48 20 48 54'.split(' ').map(Number);

/** The characters' box, from the baseline up to about the height of an x: a neighbouring line's black-out never reaches it. */
const BAND = [0.05, 0.55];
/** Room for the guessed letter places, in type sizes; less than a space, so a neighbour is not caught. */
const PAD = 0.1;

/** A pdf.js page's text as Find reads it (a line end is a space) with its characters' boxes. `view` is the page's viewport. */
export function pageGlyphs(items: readonly object[], styles: Record<string, { fontFamily?: string }>, view: { width: number; height: number; transform: number[] }): PageGlyphs {
  const [a, b, c, d, e, f] = view.transform;
  let text = '';
  const boxes: (FractionRect | null)[] = [];
  for (const raw of items) {
    if (!('str' in raw)) continue;
    const it = raw as TextItem;
    const t = it.transform;
    const size = it.height || Math.hypot(t[2], t[3]) || 1;
    const along = Math.hypot(t[0], t[1]) || 1;
    const up = Math.hypot(t[2], t[3]) || 1;
    const family = styles[it.fontName]?.fontFamily ?? '';
    const table = family === 'monospace' ? null : family === 'serif' ? SERIF : SANS;
    const widths = Array.from({ length: it.str.length }, (_, i) => table?.[it.str.charCodeAt(i) - 32] ?? 50);
    const scale = it.width / (widths.reduce((n, w) => n + w, 0) || 1);
    let at = 0;
    for (let i = 0; i < it.str.length; i++) {
      const w = widths[i] * scale;
      const from = (it.dir === 'rtl' ? it.width - at - w : at) - PAD * size;
      at += w;
      if (!it.str[i].trim()) {
        boxes.push(null);
        continue;
      }
      const xs: number[] = [];
      const ys: number[] = [];
      for (const s of [from, from + w + 2 * PAD * size])
        for (const r of BAND) {
          const x = t[4] + (t[0] / along) * s + (t[2] / up) * r * size;
          const y = t[5] + (t[1] / along) * s + (t[3] / up) * r * size;
          xs.push((a * x + c * y + e) / view.width);
          ys.push((b * x + d * y + f) / view.height);
        }
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      boxes.push({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y });
    }
    text += it.str;
    if (it.hasEOL) {
      text += ' ';
      boxes.push(null);
    }
  }
  return { text, boxes };
}

/** The same for a page read by OCR (`ocrPageText`): each word has its own box, taken a little smaller. */
export function ocrGlyphs(words: readonly OcrWord[]): PageGlyphs {
  let text = '';
  const boxes: (FractionRect | null)[] = [];
  for (const w of words) {
    const box = { x: w.x + w.w * 0.05, y: w.y + w.h * 0.2, w: w.w * 0.9, h: w.h * 0.6 };
    text += `${w.text} `;
    for (let i = 0; i < w.text.length; i++) boxes.push(box);
    boxes.push(null);
  }
  return { text, boxes };
}

/** The runs of whole words under the page's black-outs. `aspect` is the page's width over its height. */
export function hiddenRanges(page: PageGlyphs, blackouts: readonly Annotation[], aspect: number): TextRange[] {
  const covers = blackouts.flatMap((b) => coverRects(b, aspect));
  const out: TextRange[] = [];
  if (!covers.length) return out;
  for (const m of page.text.matchAll(/\S+/g)) {
    const start = m.index;
    const end = start + m[0].length;
    if (!page.boxes.slice(start, end).some((box) => box && covers.some((r) => overlaps(box, r)))) continue;
    const last = out[out.length - 1];
    if (last && !page.text.slice(last[1], start).trim()) last[1] = end;
    else out.push([start, end]);
  }
  return out;
}

/** What stands for a hidden character, so offsets into the text stay true. */
const HIDDEN_CHAR = '█';

/** The text with the ranges blanked out, as long as it was and with its paragraph breaks. */
export function maskRanges(text: string, ranges: readonly TextRange[]): string {
  let out = '';
  let at = 0;
  for (const [start, end] of ranges) {
    if (end <= at) continue;
    out += text.slice(at, start) + text.slice(Math.max(at, start), end).replace(/[^\n]/g, HIDDEN_CHAR);
    at = end;
  }
  return out + text.slice(at);
}

/** A snippet of a masked text, for reading. */
export const tidyHidden = (snippet: string): string => snippet.replace(/█(?:\s*█)*/g, '[hidden]');

interface Folded {
  text: string;
  /** Where each folded character stands in the original. */
  at: number[];
}

/** Letters and digits only, in one form: the stored text and the page differ in spacing, bullets and ligatures. */
function fold(text: string): Folded {
  const cache = new Map<string, string>();
  let out = '';
  const at: number[] = [];
  let i = 0;
  for (const ch of text) {
    let piece = cache.get(ch);
    if (piece === undefined) cache.set(ch, (piece = ch.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')));
    out += piece;
    for (let k = 0; k < piece.length; k++) at.push(i);
    i += ch.length;
  }
  return { text: out, at };
}

function everyIndex(text: string, needle: string): number[] {
  const out: number[] = [];
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + 1)) out.push(i);
  return out;
}

/** How many letters around a hidden run must agree when its whole page does not. */
const CONTEXT = [40, 15];

/**
 * Where the hidden runs of some pages stand in a document's stored text, which holds no page
 * numbers (empty pages are left out, and pages may have been added or removed since). A page is
 * found by its own words: as a whole paragraph (how a PDF is stored), else anywhere in the text (a
 * web page printed to PDF), else by the words around each run. Null when a run cannot be placed.
 */
export function hiddenInStored(stored: string, pages: readonly { text: string; ranges: readonly TextRange[] }[]): TextRange[] | null {
  const hiding = pages.filter((p) => p.ranges.length);
  if (!hiding.length) return [];
  const all = fold(stored);
  /** Folded paragraphs: their text and where they start in `all`. */
  const units: { text: string; from: number }[] = [];
  let from = 0;
  for (const unit of stored.split('\n\n')) {
    const text = fold(unit).text;
    units.push({ text, from });
    from += text.length;
  }
  const out: TextRange[] = [];
  const hide = (start: number, end: number) => {
    let a = all.at[start];
    let b = all.at[end - 1] + 1;
    while (a > 0 && /\S/.test(stored[a - 1])) a--;
    while (b < stored.length && /\S/.test(stored[b])) b++;
    out.push([a, b]);
  };
  for (const { text, ranges } of hiding) {
    const page = fold(text);
    const whole = units.filter((u) => u.text === page.text).map((u) => u.from);
    const starts = whole.length ? whole : page.text ? everyIndex(all.text, page.text) : [];
    for (const [a, b] of ranges) {
      const start = page.at.findIndex((i) => i >= a);
      if (start === -1 || page.at[start] >= b) continue; // signs only: nothing to read
      let end = start;
      while (end < page.at.length && page.at[end] < b) end++;
      if (starts.length) {
        for (const s of starts) hide(s + start, s + end);
        continue;
      }
      let placed = false;
      for (const n of CONTEXT) {
        const lead = Math.max(0, start - n);
        const found = everyIndex(all.text, page.text.slice(lead, end + n));
        for (const s of found) hide(s + start - lead, s + end - lead);
        placed = found.length > 0;
        if (placed) break;
      }
      if (!placed) return null;
    }
  }
  return out.sort((x, y) => x[0] - y[0]);
}

/** The stored text without the hidden words, or '' when they cannot be placed in it. */
export function textWithoutHidden(stored: string, pages: readonly { text: string; ranges: readonly TextRange[] }[]): string {
  const ranges = hiddenInStored(stored, pages);
  return ranges ? maskRanges(stored, ranges) : '';
}
