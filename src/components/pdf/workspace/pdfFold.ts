/** The PDF workspace's pages as `paperFold.ts` folds them: pages cut at their marked bands, or the strips and folds. */

import { snapshotPage } from '../../pageTurn';
import { liveCopy, type StageBox, type StagePart, type StageTab, type StageView } from '../../paperFold';
import type { Band, CollapseSegment } from '../../../utils/collapse';
import { nearWindow } from './pageInView';

/** What the document collapses to: its strips and its folds. */
export interface FoldCuts {
  segments: CollapseSegment[];
  bands: Map<number, Band[]>;
}

const WHOLE: Band[] = [{ top: 0, bottom: 1 }];
/** Down the document: a page's own stretches first, then what stands before the next page. */
const orderOf = (page: number, down = 0) => page + down / 2;
const stripId = (page: number, b: Band) => `page ${page}: ${b.top}-${b.bottom}`;

const copyOf = (el: HTMLElement) => () => {
  const copy = snapshotPage(el);
  copy.style.margin = '0';
  return copy;
};

/** One stretch of a page, sharp: only that stretch's pixels are copied. */
function stretchOf(page: HTMLElement, b: Band): HTMLElement {
  const { width: w, height: h } = page.getBoundingClientRect();
  const all = document.createElement('div');
  all.style.cssText = `position:absolute;left:0;top:${-b.top * h}px;width:${w}px;height:${h}px;`;
  for (const child of page.children) {
    if (child instanceof HTMLCanvasElement) {
      const ratio = child.width / w;
      // Cut on a whole pixel, so that it falls on the screen's as the page does.
      const y = Math.floor(b.top * h);
      const from = Math.round(y * ratio);
      const rows = Math.min(child.height, Math.ceil(Math.ceil(b.bottom * h) * ratio)) - from;
      if (!page.dataset.painted || !child.width || rows <= 0) continue;
      const canvas = document.createElement('canvas');
      canvas.width = child.width;
      canvas.height = rows;
      canvas.style.cssText = `position:absolute;left:0;top:${y}px;width:${w}px;height:${rows / ratio}px;`;
      canvas.getContext('2d')?.drawImage(child, 0, -from);
      all.append(canvas);
    } else if (child instanceof HTMLElement && !child.matches('.marginalia-text-layer, .edge')) all.append(snapshotPage(child));
  }
  return all;
}

function stretch(page: HTMLElement, b: Band, height: number): HTMLElement {
  const box = document.createElement('div');
  box.style.cssText = `position:relative;overflow:hidden;height:${height}px;`;
  return liveCopy(page, box, () => stretchOf(page, b));
}

const win = (root: HTMLElement) => root.getBoundingClientRect();
const near = (els: NodeListOf<HTMLElement>, view: { top: number; bottom: number }) => {
  const [from, to] = nearWindow(els.length, (i) => els[i].getBoundingClientRect().top, view);
  return Array.from(els).slice(from, to);
};
const pagesIn = (root: HTMLElement) =>
  near(root.querySelectorAll<HTMLElement>('[data-page-number]:not([data-offstage])'), win(root)).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.bottom > win(root).top && r.top < win(root).bottom;
  });

/** Whether the pages lie down one column where the strips do, none of them wider than the window. */
const inOneColumn = (root: HTMLElement, single: boolean) => single && root.scrollWidth <= root.clientWidth;

/** The whole document: each page on screen, cut at the bands it collapses to. */
export function pagesView(root: HTMLElement, cuts: FoldCuts, single: boolean): StageView {
  const view = win(root);
  const parts: StagePart[] = [];
  const boxes: StageBox[] = [];
  const tabs: StageTab[] = [];
  const pages = pagesIn(root);
  const column = inOneColumn(root, single);
  // Two, four or six pages in view: as one column, from where the first of them begins.
  let top = pages.length ? Math.max(view.top, pages[0].getBoundingClientRect().top) : 0;
  for (const el of pages) {
    const r = el.getBoundingClientRect();
    const box = column ? r : { top, left: view.left + (root.clientWidth - r.width) / 2, width: r.width, height: r.height };
    top += r.height + 20;
    const n = Number(el.dataset.pageNumber);
    const cut = (b: Band, id: string) => {
      const height = (b.bottom - b.top) * box.height;
      parts.push({ id, order: orderOf(n, b.top), paper: `page ${n}`, top: box.top + b.top * box.height, height, left: box.left, width: box.width, make: () => stretch(el, b, height) });
    };
    let at = 0;
    for (const b of cuts.bands.get(n) ?? []) {
      if (b.top > at) cut({ top: at, bottom: b.top }, `page ${n} from ${at}`);
      cut(b, stripId(n, b));
      at = b.bottom;
    }
    if (at < 1) cut({ top: at, bottom: 1 }, `page ${n} from ${at}`);
    boxes.push({ from: orderOf(n), to: orderOf(n, 1), className: 'shadow-lg rounded-sm', left: box.left, width: box.width, above: 0, fades: true });
    if (!column) continue;
    for (const tab of el.querySelectorAll<HTMLElement>('.edge-tab')) {
      const t = tab.getBoundingClientRect();
      const make = () => {
        const copy = tab.cloneNode(true) as HTMLElement;
        copy.style.cssText += `;left:0;right:auto;top:0;width:${t.width}px;`;
        return copy;
      };
      if (t.bottom > view.top && t.top < view.bottom) tabs.push({ id: `tab ${n} ${tab.getAttribute('aria-label')}`, left: t.left, top: t.top, make });
    }
  }
  return {
    scrolled: root.scrollTop,
    parts,
    boxes,
    tabs,
    tabsFade: true,
    away: column ? undefined : () => awayCopy(root, pages),
    has: (id) => id.startsWith('page ') && (id.includes(': ') || !!parts.find((p) => p.id === id))
  };
}

/** Pages side by side as they look now: the open book with its edges, or each page. */
function awayCopy(root: HTMLElement, pages: HTMLElement[]): HTMLElement {
  const view = win(root);
  const all = document.createElement('div');
  all.style.cssText = `left:${view.left}px;top:${view.top}px;`;
  for (const el of pages) {
    const r = el.getBoundingClientRect();
    const box = document.createElement('div');
    box.className = 'shadow-lg rounded-sm isolate';
    box.style.cssText = `position:absolute;left:${r.left - view.left}px;top:${r.top - view.top}px;width:${r.width}px;height:${r.height}px;`;
    const edge = el.querySelector(':scope > .edge');
    if (edge) box.append(edge.cloneNode(true));
    const page = stretch(el, WHOLE[0], r.height);
    page.classList.add('pleat-page');
    box.append(page);
    all.append(box);
  }
  return all;
}

/** Collapsed: the strips, the rows over them and the folds on screen. */
export function stripsView(root: HTMLElement, cuts: FoldCuts): StageView {
  const parts: StagePart[] = [];
  const add = (el: HTMLElement, id: string, order: number, paper?: string, make = copyOf(el)) => {
    const { top, height, left, width } = el.getBoundingClientRect();
    parts.push({ id, order, paper, top, height, left, width, make });
  };
  const bar = root.querySelector<HTMLElement>('.collapse-bar');
  if (bar) add(bar.parentElement!, 'bar', -1);
  for (const fold of near(root.querySelectorAll<HTMLElement>('.collapse-fold'), win(root))) add(fold.parentElement!, `fold ${fold.dataset.from}`, Number(fold.dataset.from) + 0.7);
  for (const section of near(root.querySelectorAll<HTMLElement>('[data-collapse-page]'), win(root))) {
    const n = Number(section.dataset.collapsePage);
    let band: Band = { top: 0, bottom: 0 };
    for (const el of section.children as HTMLCollectionOf<HTMLElement>) {
      const page = el.querySelector<HTMLElement>('[data-page-number]');
      if (page && el.dataset.bandTop) {
        const b = (band = { top: Number(el.dataset.bandTop), bottom: Number(el.dataset.bandBottom) });
        add(el, stripId(n, b), orderOf(n, b.top), `page ${n}`, () => stretch(page, b, el.offsetHeight));
      } else if (el.matches('.pdf-band-gap')) add(el, `gap ${n} ${band.bottom}`, orderOf(n, band.bottom) - 1e-4);
      else add(el, `head ${n}`, n - 0.1);
    }
  }
  return {
    scrolled: root.scrollTop,
    parts,
    boxes: [],
    tabs: [],
    has: (id) => {
      const strip = /^page (\d+): (.*)$/.exec(id);
      if (strip) return !!cuts.bands.get(Number(strip[1]))?.some((b) => `${b.top}-${b.bottom}` === strip[2]);
      const [kind, n] = id.split(' ');
      if (kind === 'bar') return true;
      if (kind === 'fold') return cuts.segments.some((s) => s.kind === 'fold' && s.from === Number(n));
      return (kind === 'head' || kind === 'gap') && cuts.bands.has(Number(n));
    }
  };
}
