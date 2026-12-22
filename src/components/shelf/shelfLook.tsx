/**
 * How a book looks: its binding and size, the title fitted to its spine, and its first page.
 */

import React, { useEffect, useState } from 'react';
import { BLANK_PAGE, documentThumbnail } from '../../utils/documentThumbnail';
import { fetchDocumentText, type StoredDocumentMeta } from '../../utils/documentStorage';

export const formatBytes = (bytes: number) =>
  !bytes ? '—' : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/** Page one's paragraphs. A verbatim paste (a poem) keeps its line breaks and stanza gaps as one
    pre-wrap block; other text is one paragraph per line, whitespace collapsed. */
export function pageParagraphs(text: string, layout?: 'verbatim'): string[] {
  // A page shows ~15 lines of ~45 characters; 1200 is plenty.
  const head = text.slice(0, 1200).replace(/\r\n?/g, '\n');
  if (layout === 'verbatim') return [head.replace(/^\s*\n/, '').trimEnd()].filter(Boolean);
  return head
    .split('\n')
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/* The opening paragraphs of a document without a rendered page, set as its page one. One local read
   per book and edit (no network, no AI), kept for the session; a failed read is not kept. */
const openings = new Map<string, Promise<string[] | null>>();

export function openingParagraphs(doc: StoredDocumentMeta): Promise<string[] | null> {
  const key = `${doc.id}:${doc.updatedAt}`;
  let work = openings.get(key);
  if (!work) {
    work = fetchDocumentText(doc.id).then((text) => {
      const paras = text == null ? null : pageParagraphs(text, doc.layout);
      if (!paras?.length) openings.delete(key);
      return paras?.length ? paras : null;
    });
    openings.set(key, work);
  }
  return work;
}

/** Page one: the rendered first page (PDF, printed HTML), else the document's opening lines set in serif. */
export const DocumentCover: React.FC<{ doc: StoredDocumentMeta; className?: string }> = ({ doc, className = '' }) => {
  const [src, setSrc] = useState<string | null>(null);
  const [paras, setParas] = useState<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    setParas(null);
    void documentThumbnail(doc).then((dataUrl) => {
      if (cancelled || dataUrl === BLANK_PAGE) return;
      setSrc(dataUrl);
      if (!dataUrl) void openingParagraphs(doc).then((p) => !cancelled && setParas(p));
    });
    return () => {
      cancelled = true;
    };
  }, [doc.id, doc.updatedAt, doc.format, doc.originalBytes]);

  return (
    <div className={`shelf-page ${className}`}>
      {src ? (
        <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover object-top bg-white select-none pointer-events-none" />
      ) : (
        paras && (
          <div className="shelf-page-text" data-verbatim={doc.layout === 'verbatim' || undefined}>
            {paras.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        )
      )}
      {!src && paras && <span className="shelf-page-folio">1</span>}
    </div>
  );
};

/** Titles in gold leaf, dark ink or pale ink. */
const GOLD = '#e6c67e';
const INK = '#201a12';
const PALE = '#efe8d8';
const [OX, NAVY, FOREST, MUSTARD, BONE, COAL, TAN, TEAL, PLUM, SLATE] = ['#5c1a1e', '#1b2a49', '#1d4030', '#b98a2c', '#d3cab8', '#2b2b2d', '#74442a', '#1c464b', '#452338', '#414e5a'];

/**
 * How books are bound: full leather with raised bands and a title label, plain cloth stamped with its
 * title, cloth with a paper label (`quarter`), and a printed jacket. `cover` is the board's colour, `ink`
 * the title's, `second` the label or the jacket's band.
 */
export const BINDINGS = [
  { kind: 'jacket', cover: MUSTARD, ink: INK, second: OX },
  { kind: 'leather', cover: OX, ink: GOLD, second: '#1d1512' },
  { kind: 'quarter', cover: SLATE, ink: INK, second: BONE },
  { kind: 'cloth', cover: NAVY, ink: PALE, second: NAVY },
  { kind: 'leather', cover: COAL, ink: GOLD, second: OX },
  { kind: 'cloth', cover: '#7a1d22', ink: GOLD, second: OX },
  { kind: 'quarter', cover: FOREST, ink: INK, second: BONE },
  { kind: 'jacket', cover: TEAL, ink: PALE, second: MUSTARD },
  { kind: 'leather', cover: TAN, ink: '#f6dc9e', second: '#2a1710' },
  { kind: 'cloth', cover: NAVY, ink: GOLD, second: NAVY },
  { kind: 'quarter', cover: '#50552f', ink: INK, second: BONE },
  { kind: 'cloth', cover: BONE, ink: '#4d1518', second: BONE },
  { kind: 'leather', cover: '#16353c', ink: GOLD, second: COAL },
  { kind: 'jacket', cover: BONE, ink: INK, second: FOREST },
  { kind: 'cloth', cover: PLUM, ink: GOLD, second: PLUM },
  { kind: 'leather', cover: FOREST, ink: GOLD, second: OX },
  { kind: 'cloth', cover: COAL, ink: PALE, second: COAL },
  { kind: 'quarter', cover: OX, ink: INK, second: BONE },
  { kind: 'jacket', cover: SLATE, ink: PALE, second: BONE },
  { kind: 'cloth', cover: MUSTARD, ink: INK, second: MUSTARD }
] as const;
/** What a title is printed on: its label, else the cover. */
export const titleGround = (b: (typeof BINDINGS)[number]) => (b.kind === 'leather' || b.kind === 'quarter' ? b.second : b.cover);

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export type Look = ReturnType<typeof spineLook>;
/** A board's width over its height, the same as a page of the open book. */
export const DEPTH = 0.68;

/** Fixed per book, from its id and length. `k` scales the whole book with the shelf. */
export function spineLook(doc: Pick<StoredDocumentMeta, 'id' | 'wordCount'>, k = 1) {
  const h = hash(doc.id);
  // Thicker for longer books: about 42px for an essay, 76px for a long novel.
  const width = Math.round(k * Math.min(76, 36 + Math.sqrt(Math.max(0, doc.wordCount)) / 6.5));
  // 232 to 288: the shelf keeps room over the tallest for its tabs and for leaning out.
  const height = Math.round(k * (232 + ((h >>> 8) % 15) * 4));
  return { ...BINDINGS[h % BINDINGS.length], h, k, width, height };
}

/** How large the shelf is drawn: it grows with the window, once the open page under it (`page`) and all else (`rest`) have their height. */
export const shelfScale = (windowHeight: number, rest: number, page: number) =>
  Math.max(0.86, Math.min(1.3, Math.floor(Math.min((windowHeight - 34) / 766, (windowHeight - rest - page) / 352) * 50) / 50));

/** "N% completed", or nothing for a book never opened (`progressPercent` null). */
export const progressLabel = (doc: { progressPercent?: number | null }) =>
  typeof doc.progressPercent === 'number' ? `${Math.round(doc.progressPercent)}% completed` : '';

export const clothVars = (look: Look) => ({ '--cloth': look.cover, '--ink': look.ink, '--second': look.second }) as React.CSSProperties;

export const monthLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });

/* ── Spine titles ──────────────────────────────────────────────────────────
   Measured on a canvas: the largest size, from `max` down to 7px, at which the title wraps into the
   columns its place has room for (1, 2, or 3 when 40px or thicker), lines balanced; failing that, the
   smallest size with the last column cut at a word and "…". */
let measureCtx: CanvasRenderingContext2D | null = null;

export function fitSpineTitle(title: string, breadth: number, length: number, family: string, max = Math.min(16, breadth * 0.52), tracking = 0) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const ctx = measureCtx;
  if (!ctx || length <= 0) return null;
  let size = Math.max(7, max);
  const width = (text: string) => ctx.measureText(text).width + text.length * tracking * size;
  const columnsFor = () => Math.max(1, Math.min(breadth >= 40 ? 3 : 2, Math.floor((breadth - 4) / (size * 1.08))));
  const words = title.trim().split(/\s+/).filter(Boolean);
  const wrap = (max: number) => {
    const out: string[] = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && width(next) > max) {
        out.push(line);
        line = w;
      } else line = next;
    }
    if (line) out.push(line);
    return out;
  };
  // Narrowest measure that still needs no more columns, so two columns come out even.
  const balance = (n: number) => {
    let lo = 0;
    let hi = length;
    while (hi - lo > 1) {
      const mid = (lo + hi) / 2;
      if (wrap(mid).length <= n) hi = mid;
      else lo = mid;
    }
    return wrap(hi);
  };

  for (; size >= 7; size -= 0.5) {
    ctx.font = `600 ${size}px ${family}`;
    const n = columnsFor();
    const lines = wrap(length);
    if (lines.length <= n && lines.every((l) => width(l) <= length)) {
      return { size, lines: lines.length > 1 ? balance(lines.length) : lines };
    }
  }

  size = 7;
  ctx.font = `600 7px ${family}`;
  const n = columnsFor();
  const clip = (text: string) => {
    if (width(text) <= length) return text;
    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (width(`${text.slice(0, mid).trimEnd()}…`) <= length) lo = mid;
      else hi = mid - 1;
    }
    return `${text.slice(0, lo).trimEnd()}…`;
  };
  const all = wrap(length);
  const lines = all.slice(0, n);
  if (all.length > n) {
    const last = lines[n - 1].split(' ');
    while (last.length > 1 && width(`${last.join(' ')} …`) > length) last.pop();
    lines[n - 1] =
      last.length > 1 || width(`${last[0]} …`) <= length ? `${last.join(' ').replace(/[\s,;:–—-]+$/, '')} …` : last[0];
  }
  return { size: 7, lines: lines.map(clip) };
}

/** One word per line, across the spine: the size that fits, or null when the words are too long to read that way. */
export function fitLabel(title: string, breadth: number, height: number, family: string, max: number): { size: number; lines: string[] } | null {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return null;
  const ctx = measureCtx;
  const lines = title.trim().split(/\s+/);
  ctx.font = `600 100px ${family}`;
  const size = Math.min(max, (breadth * 100) / Math.max(...lines.map((w) => ctx.measureText(w).width)), height / (lines.length * 1.12));
  return size >= 9.5 ? { size, lines } : null;
}
