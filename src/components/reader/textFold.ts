/** The text reader's page as `paperFold.ts` folds it: its paragraphs, folds and tabs on screen now. */

import { snapshotPage } from '../pageTurn';
import type { StagePart, StageTab, StageView } from '../paperFold';
import { nearWindow } from '../pdf/workspace/pageInView';
import type { CollapseSegment } from '../../utils/collapse';

/** All that lies down the page, in order. */
const PARTS = '#reader-title-block, .collapse-bar, .collapse-fold, [id^="reader-para-"]:not([id^="reader-para-text-"])';

const copyOf = (el: HTMLElement) => {
  const copy = snapshotPage(el);
  copy.style.margin = '0';
  return copy;
};

/** `main`: the page. `segments`: what it is collapsed to, or null for the whole document. */
export function textView(main: HTMLElement, segments: CollapseSegment[] | null, win: { top: number; bottom: number }): StageView {
  const els = main.querySelectorAll<HTMLElement>(PARTS);
  const [from, to] = nearWindow(els.length, (i) => els[i].getBoundingClientRect().top, win);
  const sheet = main.getBoundingClientRect();
  const parts = Array.from(els)
    .slice(from, to)
    .map((el): StagePart => {
      const { top, height, left, width } = el.getBoundingClientRect();
      const box = { top, height, left, width, make: () => copyOf(el) };
      if (el.id === 'reader-title-block') return { ...box, id: 'title', order: -2 };
      if (el.className.includes('collapse-bar')) return { ...box, id: 'bar', order: -1 };
      if (el.dataset.from) return { ...box, id: `fold${el.dataset.from}`, order: Number(el.dataset.from) - 0.5 };
      const idx = Number(el.id.slice('reader-para-'.length));
      // The sheet folds from edge to edge, not only its words.
      const make = () => {
        const across = document.createElement('div');
        across.style.cssText = `padding:0 ${sheet.right - left - width}px 0 ${left - sheet.left}px;`;
        across.append(copyOf(el));
        return across;
      };
      return { id: `para${idx}`, order: idx, paper: 'sheet', top, height, left: sheet.left, width: sheet.width, make };
    });
  // The page's own foot, which comes up with the last of it.
  const foot = parseFloat(getComputedStyle(main).paddingBottom);
  parts.push({ id: 'foot', order: Infinity, top: sheet.bottom - foot, height: foot, left: sheet.left, width: sheet.width });
  const tabs = Array.from(main.parentElement?.querySelectorAll<HTMLElement>('.edge-tab') ?? []).flatMap((el): StageTab[] => {
    const r = el.getBoundingClientRect();
    if (r.bottom < win.top || r.top > win.bottom) return [];
    const make = () => {
      const copy = el.cloneNode(true) as HTMLElement;
      copy.style.cssText += `;left:0;right:auto;top:0;width:${r.width}px;`;
      return copy;
    };
    return [{ id: `tab ${el.getAttribute('aria-label')}`, left: r.left, top: r.top, make }];
  });
  return {
    scrolled: window.scrollY,
    parts,
    tabs,
    boxes: [{ from: -2, to: Infinity, className: 'reading-sheet', left: sheet.left, width: sheet.width, above: parts[0].id === 'title' ? parts[0].top - sheet.top : 60 }],
    has: (id) => {
      if (id === 'title' || id === 'foot') return true;
      const n = Number(id.replace(/^\D+/, ''));
      if (id.startsWith('para')) return !segments || segments.some((s) => s.kind === 'show' && s.from <= n && n <= s.to);
      return !!segments && (id === 'bar' || segments.some((s) => s.kind === 'fold' && s.from === n));
    }
  };
}
