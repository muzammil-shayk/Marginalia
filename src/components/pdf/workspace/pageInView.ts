/**
 * Which page the reader is on: the one rule behind the toolbar, the scroll pill, the saved place
 * and progress. It works from where the pages really are, so mixed heights, rows of two or three
 * and pages not drawn yet all count right. Several pages in view: the first of the top visible row.
 * (The book view does not scroll between pairs: there it is the open pair's left page.)
 */

/** A page's box, in the same coordinates as the view. Listed in reading order. */
export interface PageRect {
  page: number;
  top: number;
  bottom: number;
}

/** Pages side by side share a top (the rows are top-aligned). A row is known by its first page. */
function rows(boxes: PageRect[]) {
  const out: (PageRect & { last: number })[] = [];
  for (const b of boxes) {
    const row = out[out.length - 1];
    if (row && Math.abs(b.top - row.top) < 2) {
      row.bottom = Math.max(row.bottom, b.bottom);
      row.last = b.page;
    } else out.push({ ...b, last: b.page });
  }
  return out;
}

/** How much of a row shows, and whether that counts: half of it, or half the window for a tall one. */
const seen = (r: PageRect, view: { top: number; bottom: number }) => Math.min(r.bottom, view.bottom) - Math.max(r.top, view.top);
const halfSeen = (r: PageRect, view: { top: number; bottom: number }) =>
  seen(r, view) > 0 && seen(r, view) >= Math.min(r.bottom - r.top, view.bottom - view.top) / 2;

/**
 * The top visible row: the first showing at least half of itself (or half the window, for a page
 * taller than it). `atEnd` (scrolled as far as it goes): the last row, which small pages can
 * never bring to the top.
 */
export function pageInView(boxes: PageRect[], view: { top: number; bottom: number }, atEnd = false): number | null {
  if (view.bottom <= view.top) return null;
  const all = rows(boxes);
  const last = all[all.length - 1];
  if (atEnd && last && seen(last, view) > 0) return last.page;
  // Two part-rows and a gap can leave neither at half: then whichever shows most.
  const best = all.find((r) => halfSeen(r, view)) ?? all.reduce<PageRect | null>((a, r) => (seen(r, view) > (a ? seen(a, view) : 0) ? r : a), null);
  return best?.page ?? null;
}

/** The first page of the row holding `page`; `page` itself when it is not laid out. */
export function rowStart(boxes: PageRect[], page: number): number {
  const own = boxes.find((b) => b.page === page);
  return own ? boxes.find((b) => Math.abs(b.top - own.top) < 2)!.page : page;
}

/** Previous / next: the first page of the row before or after `page`'s; null at the ends. */
export function stepRow(boxes: PageRect[], page: number, dir: 1 | -1): number | null {
  const starts = rows(boxes).map((r) => r.page);
  const at = rowStart(boxes, page);
  const to = dir === 1 ? starts.find((p) => p > at) : [...starts].reverse().find((p) => p < at);
  return to ?? null;
}

/** The left page of the book's pair holding `page`. */
export const pairStart = (page: number): number => Math.floor((page - 1) / 2) * 2 + 1;

/**
 * Whether a jump to `page` will land: it and every page above it have their real size (until then
 * they are placeholders, and resize under the scroll).
 */
export function sizedUpTo(root: ParentNode, page: number): boolean {
  const els = Array.from(root.querySelectorAll<HTMLElement>('[data-page-number]'));
  const at = els.findIndex((el) => Number(el.dataset.pageNumber) === page);
  return at >= 0 && els.slice(0, at + 1).every((el) => el.dataset.pageSized === 'true');
}

/**
 * The page to count as read: the last of the shown page's row. Scrolled to the bottom (or nothing
 * to scroll), the last page of the lowest row on screen, so a finished book reaches 100%. Never
 * further mid-book: the library keeps the furthest point it was ever told.
 */
export function progressPage(boxes: PageRect[], view: { top: number; bottom: number }, shown: number, atBottom: boolean): number {
  const all = rows(boxes);
  const row = atBottom ? [...all].reverse().find((r) => halfSeen(r, view)) : all.find((r) => r.page === rowStart(boxes, shown));
  return Math.max(shown, row?.last ?? shown);
}

/** After a zoom: how far below its (new) top the page sits above the window, keeping it shown. */
export const keptDepth = (fy: number, pageHeight: number, viewHeight: number): number =>
  Math.max(0, Math.min(fy * pageHeight, pageHeight - Math.min(pageHeight, viewHeight) / 2));

/** A jump's page, and where the scroller was meant to end up. */
export interface Held {
  page: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Whether the window is still where a jump put it. A page that cannot reach the top (near the end,
 * or a short strip) stays the page shown until the reader moves.
 */
export const stillThere = (held: Held | null, at: { scrollTop: number; clientWidth: number; clientHeight: number }): boolean =>
  !!held && Math.abs(at.scrollTop - held.top) < 2 && at.clientWidth === held.width && at.clientHeight === held.height;

/** Two rows of the widest grid: enough either side of the window for whole rows. */
const AROUND = 6;

/**
 * The pages worth measuring, as `[from, to)`: those in the window and a few either side, found by
 * halving (tops only grow down a book), so a scroll costs the same in a book of any length.
 */
export function nearWindow(count: number, topAt: (i: number) => number, view: { top: number; bottom: number }): [number, number] {
  const firstBelow = (y: number) => {
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (topAt(mid) > y) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
  return [Math.max(0, firstBelow(view.top) - AROUND - 1), Math.min(count, firstBelow(view.bottom) + AROUND)];
}
