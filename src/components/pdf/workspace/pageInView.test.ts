import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keptDepth, nearWindow, pageInView, pairStart, progressPage, stillThere, rowStart, sizedUpTo, stepRow, type PageRect } from './pageInView';

/** Pages laid out `cols` to a row, 20 px apart, scrolled down by `scrollTop`. */
function layout(heights: number[], cols = 1, scrollTop = 0): PageRect[] {
  const boxes: PageRect[] = [];
  let top = -scrollTop;
  for (let i = 0; i < heights.length; i += cols) {
    const row = heights.slice(i, i + cols);
    row.forEach((h, j) => boxes.push({ page: i + j + 1, top, bottom: top + h }));
    top += Math.max(...row) + 20;
  }
  return boxes;
}
const view = { top: 0, bottom: 600 };
const short = [300, 300, 300, 300, 900, 900, 900, 900];

test('mixed heights: the page on screen, not a share of the scroll range', () => {
  // Page 5 (the first tall one) starts at 4 * 320.
  assert.equal(pageInView(layout(short, 1, 1280), view), 5);
});

test('a sliver of the page above does not count', () => {
  assert.equal(pageInView(layout(short, 1, 290), view), 2);
});

test('a page taller than the window stays until the next one takes over half of it', () => {
  // Page 5 ends at 2180 in the document.
  assert.equal(pageInView(layout(short, 1, 2180 - 320), view), 5);
  assert.equal(pageInView(layout(short, 1, 2180 - 280), view), 6);
});

test('several in a row: the first page of the top visible row', () => {
  assert.equal(pageInView(layout(Array(12).fill(280), 2), view), 1);
  assert.equal(pageInView(layout(Array(12).fill(280), 2, 300), view), 3);
  assert.equal(pageInView(layout(Array(12).fill(280), 3, 600), view), 7);
});

test('scrolled to the very end: the last row, which may never reach the top', () => {
  const boxes = layout(Array(8).fill(280), 1, 8 * 300 - 20 - 600);
  // Page 6 ends at the top edge; page 7 spans 20 to 300.
  assert.equal(pageInView(boxes, view), 7);
  assert.equal(pageInView(boxes, view, true), 8);
});

test('nothing measurable (no pages, hidden window): no answer', () => {
  assert.equal(pageInView([], view), null);
  assert.equal(pageInView(layout(short), { top: 0, bottom: 0 }), null);
});

test('rowStart: the first page sharing the row; a page not laid out stays itself', () => {
  const boxes = layout(Array(8).fill(280), 3);
  assert.equal(rowStart(boxes, 5), 4);
  assert.equal(rowStart(boxes, 4), 4);
  assert.equal(rowStart(boxes, 20), 20);
});

test('stepRow: previous and next move a whole row, and stop at the ends', () => {
  const boxes = layout(Array(8).fill(280), 3);
  assert.equal(stepRow(boxes, 1, 1), 4);
  assert.equal(stepRow(boxes, 4, 1), 7);
  assert.equal(stepRow(boxes, 7, 1), null);
  assert.equal(stepRow(boxes, 7, -1), 4);
  assert.equal(stepRow(boxes, 1, -1), null);
});

test('stepRow in collapsed view skips to the next page that is shown', () => {
  const boxes = layout([100, 100, 100]).map((b, i) => ({ ...b, page: [2, 9, 14][i] }));
  assert.equal(stepRow(boxes, 2, 1), 9);
  assert.equal(stepRow(boxes, 14, -1), 9);
  // The current page is itself hidden.
  assert.equal(stepRow(boxes, 5, 1), 9);
  assert.equal(stepRow(boxes, 5, -1), 2);
});

test('pairStart: the left page of the open book', () => {
  assert.deepEqual([1, 2, 3, 6].map(pairStart), [1, 1, 3, 5]);
});

test('sizedUpTo: a jump waits for its page and every page above it to have a real size', () => {
  const el = (page: number, sized: boolean) => ({ dataset: { pageNumber: String(page), pageSized: String(sized) } });
  const root = (els: unknown[]) => ({ querySelectorAll: () => els }) as unknown as ParentNode;
  assert.equal(sizedUpTo(root([el(1, true), el(2, false), el(3, true)]), 3), false);
  // Pages below the target may still be coming: they cannot move it.
  assert.equal(sizedUpTo(root([el(1, true), el(2, true), el(3, false)]), 2), true);
  assert.equal(sizedUpTo(root([]), 2), false);
  // The book draws only the pairs around the open one: a page not drawn is not ready.
  assert.equal(sizedUpTo(root([el(1, true), el(2, true)]), 13), false);
});

test('progress: mid-book it is the last page of the shown row, no further', () => {
  const boxes = layout(Array(12).fill(200), 3);
  assert.equal(progressPage(boxes, view, 1, false), 3);
  assert.equal(progressPage(boxes, view, 4, false), 6);
  // A single page view: the shown page itself.
  assert.equal(progressPage(layout(Array(8).fill(280)), view, 3, false), 3);
});

test('progress: at the bottom it is the last page on screen, so a finished book reaches 100%', () => {
  // Eight pages, three to a row, scrolled to the end: rows 4-6 and 7-8 show, the number says 7.
  assert.equal(progressPage(layout(Array(8).fill(280), 3, 280), view, 7, true), 8);
  // Everything fits and nothing scrolls: the number says 1, all of it is on screen.
  assert.equal(progressPage(layout(Array(6).fill(280), 3), view, 1, true), 6);
  // A row barely peeping in does not count.
  assert.equal(progressPage(layout(Array(9).fill(280), 3), view, 1, true), 6);
});

test('keptDepth: a zoom keeps the same spot of the page at the top of the window', () => {
  assert.equal(keptDepth(0.25, 2000, 600), 500);
  assert.equal(keptDepth(0, 2000, 600), 0);
  // Zoomed out so far that the spot would leave too little of the page to still count as shown.
  assert.equal(keptDepth(0.9, 400, 600), 200);
});

test('stillThere: a jump keeps its page only while the window has not moved or changed size', () => {
  const held = { page: 9, top: 500, width: 1000, height: 600 };
  const at = { scrollTop: 500.6, clientWidth: 1000, clientHeight: 600 };
  assert.equal(stillThere(held, at), true);
  assert.equal(stillThere(held, { ...at, scrollTop: 480 }), false);
  assert.equal(stillThere(held, { ...at, clientHeight: 700 }), false);
  assert.equal(stillThere(null, at), false);
});

test('nearWindow: a long book is measured only around the window, with the same answers', () => {
  const view2 = { top: 0, bottom: 600 };
  for (const cols of [1, 2, 3]) {
    for (const scrollTop of [0, 9000, 33333, 700 * 320]) {
      const all = layout(Array(700).fill(300), cols, Math.min(scrollTop, Math.ceil(700 / cols) * 320 - 620));
      let read = 0;
      const [from, to] = nearWindow(all.length, (i) => (read++, all[i].top), view2);
      const near = all.slice(from, to);
      assert.equal(pageInView(near, view2), pageInView(all, view2));
      const shown = pageInView(all, view2)!;
      assert.equal(progressPage(near, view2, shown, false), progressPage(all, view2, shown, false));
      assert.equal(progressPage(near, view2, shown, true), progressPage(all, view2, shown, true));
      assert.ok(read <= 24 && near.length <= 24, `read ${read}, measured ${near.length}`);
    }
  }
  assert.deepEqual(nearWindow(0, () => 0, view2), [0, 0]);
});
