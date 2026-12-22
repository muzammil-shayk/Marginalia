/**
 * The zoom that fits a view's whole set of pages in the window: one page, the two-page book, or
 * the 2×2 and 3×2 grids. Pure, so it is tested.
 */

import type { PdfViewMode } from '../../../utils/documentStorage';

/** The gap between a grid's pages (`gap-7`): room for a page's tabs. */
export const PAGE_GAP_PX = 28;
/** Kept clear beside the pages: 40px a side, where their tabs stand out (24px, and 6px more under the pointer). */
export const AREA_PAD_X = 80;
/** Beside the open book: on each side 16px of padding, a 28px turn button and 22px for the tabs. */
export const BOOK_PAD_X = 132;
/** Its top and bottom padding. */
export const AREA_PAD_Y = 40;

export function viewGrid(mode: PdfViewMode): { cols: number; rows: number } {
  if (mode === 'grid6') return { cols: 3, rows: 2 };
  if (mode === 'grid4') return { cols: 2, rows: 2 };
  if (mode === 'spread') return { cols: 2, rows: 1 };
  return { cols: 1, rows: 1 };
}

/**
 * The scale at which `mode`'s pages fit `area`. `page` is a page's size at scale 1.
 * `whole`: fit the height too (Fit page; always for the book and the grids). Without it one page
 * fits the width only (Fit width), as a single scrolling page reads best.
 */
export function fitScale(
  mode: PdfViewMode,
  page: { width: number; height: number },
  area: { width: number; height: number },
  whole = mode !== 'single'
): number {
  const { cols, rows } = viewGrid(mode);
  const across = (area.width - (mode === 'spread' ? BOOK_PAD_X : AREA_PAD_X) - (cols - 1) * PAGE_GAP_PX) / (cols * page.width);
  if (!whole) return across;
  const down = (area.height - AREA_PAD_Y - (rows - 1) * PAGE_GAP_PX) / (rows * page.height);
  return Math.min(across, down);
}

/**
 * The zoom a document first opens at (nothing remembered yet): `defaultZoom`, unless the page at
 * that zoom would be under half or over 2.5x the column's width (a tiny scan, an oversized page
 * box); then the width fit, kept between 0.5 and 3.
 */
export function openingZoom(pageWidth: number, columnWidth: number, defaultZoom: number): number {
  const fit = (columnWidth - AREA_PAD_X) / pageWidth;
  const atDefault = pageWidth * defaultZoom;
  const badFit = atDefault < columnWidth * 0.5 || atDefault > columnWidth * 2.5;
  return badFit ? Math.max(0.5, Math.min(3, fit)) : defaultZoom;
}
