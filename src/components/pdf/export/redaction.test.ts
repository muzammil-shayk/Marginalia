/**
 * Run with: npx tsx --test src/components/pdf/export/redaction.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blackoutsByPage, exportedNoteText, redactionScale, shownMarks, touchesBlackout } from './redaction';
import type { Annotation } from '../annotationModel';

const mark = (extra: Partial<Annotation>): Annotation => ({ id: 'm', page: 1, kind: 'highlight', color: '#000', themeIds: [], createdAt: '', ...extra });
const words = mark({ id: 'w', kind: 'rect', filled: true, blackout: true, box: { x: 0.1, y: 0.2, w: 0.5, h: 0.03 } });
const oldMask = mark({ id: 'o', kind: 'rect', filled: true, page: 2, box: { x: 0, y: 0, w: 0.1, h: 0.1 } });
const pen = mark({ id: 'p', kind: 'ink', blackout: true, page: 3, points: [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.1 }] });

test('black-outs are found by page: Words and Box, a Mask box from 2.8.0, and freehand', () => {
  const byPage = blackoutsByPage([words, oldMask, pen, mark({ id: 'h', rects: [{ x: 0, y: 0, w: 1, h: 0.1 }] }), mark({ id: 'r', kind: 'rect', box: { x: 0, y: 0, w: 1, h: 1 } })]);
  assert.deepEqual([...byPage].map(([p, list]) => [p, list.map((m) => m.id)]), [
    [1, ['w']],
    [2, ['o']],
    [3, ['p']]
  ]);
});

test('a highlight over blacked-out words loses its quote in a redacted export, keeps the reader’s own note', () => {
  const over = mark({ id: 'h', rects: [{ x: 0.2, y: 0.205, w: 0.1, h: 0.02 }], quote: 'the secret', text: 'my note' });
  const apart = mark({ id: 'a', rects: [{ x: 0.2, y: 0.6, w: 0.1, h: 0.02 }], quote: 'other words' });
  assert.equal(touchesBlackout(over, [words]), true);
  assert.equal(touchesBlackout(apart, [words]), false);
  assert.equal(exportedNoteText(over, [words], true), 'my note');
  assert.equal(exportedNoteText({ ...over, text: undefined }, [words], true), '');
  assert.equal(exportedNoteText(apart, [words], true), 'other words');
  // Without redaction nothing changes.
  assert.equal(exportedNoteText({ ...over, text: undefined }, [words], false), 'the secret');
});

test('the page picture is about 2400 px on its long side', () => {
  assert.equal(Math.round(redactionScale({ width: 595, height: 842 }) * 842), 2400);
  assert.equal(Math.round(redactionScale({ width: 842, height: 595 }) * 842), 2400);
});

test('a note or reaction written about blacked-out words touches the black-out, wherever it sits', () => {
  const note = mark({ id: 'n', kind: 'note', box: { x: 0.7, y: 0.8, w: 0.2, h: 0.1 }, anchorRects: [{ x: 0.2, y: 0.205, w: 0.1, h: 0.02 }], quote: 'the secret', text: 'mine' });
  assert.equal(touchesBlackout(note, [words]), true);
  assert.equal(touchesBlackout({ ...note, anchorRects: [{ x: 0.2, y: 0.6, w: 0.1, h: 0.02 }] }, [words]), false);
});

test('a freehand black-out covers the width of its stroke', () => {
  const thick = { ...pen, page: 1, weight: 0.04 };
  assert.equal(touchesBlackout(mark({ rects: [{ x: 0.15, y: 0.11, w: 0.1, h: 0.02 }], quote: 'q' }), [thick]), true);
  assert.equal(touchesBlackout(mark({ rects: [{ x: 0.15, y: 0.14, w: 0.1, h: 0.02 }], quote: 'q' }), [thick]), false);
});

test('marks are shown without words under a black-out, and with them again once it is gone', () => {
  const over = mark({ id: 'h', rects: [{ x: 0.2, y: 0.205, w: 0.1, h: 0.02 }], quote: 'the secret', text: 'my note' });
  const apart = mark({ id: 'a', rects: [{ x: 0.2, y: 0.6, w: 0.1, h: 0.02 }], quote: 'other words' });
  const shown = shownMarks([words, over, apart]);
  assert.deepEqual(shown.map((m) => [m.id, m.quote, m.text, m.wordsHidden]), [
    ['w', undefined, undefined, undefined],
    ['h', undefined, 'my note', true],
    ['a', 'other words', undefined, undefined]
  ]);
  assert.equal(over.quote, 'the secret', 'the stored mark is untouched');
  assert.equal(shown[2], apart);
  assert.deepEqual(shownMarks([over, apart]), [over, apart]);
});
