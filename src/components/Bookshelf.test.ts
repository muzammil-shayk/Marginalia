/**
 * Run with: npx tsx --test src/components/Bookshelf.test.ts
 *
 * A spine title must fit inside its spine, never overflow. `fitSpineTitle` measures on a canvas;
 * here the canvas is stubbed with a fixed advance per character (half the font size), so every
 * returned line can be checked against the length it was given.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BINDINGS, shelfScale, spineLook, titleGround } from './shelf/shelfLook';

const ctx = {
  font: '600 10px serif',
  measureText(text: string) {
    const size = Number(/(\d+(?:\.\d+)?)px/.exec(this.font)![1]);
    return { width: text.length * size * 0.5 };
  },
};
(globalThis as { document?: unknown }).document = { createElement: () => ({ getContext: () => ctx }) };

const { fitSpineTitle } = await import('./Bookshelf');

const titles = [
  'Gilgamesh',
  'The Epic of Gilgamesh',
  'A very long title about the history of reading, marginalia and the people who wrote in books',
  'Supercalifragilisticexpialidociousness',
  'One',
];

test('no line is longer than the spine allows, and columns stay within the breadth', () => {
  for (const title of titles) {
    for (const breadth of [30, 34, 40, 52, 66]) {
      for (const length of [60, 120, 180, 240]) {
        const fit = fitSpineTitle(title, breadth, length, 'serif');
        assert.ok(fit, `${title} @ ${breadth}x${length}`);
        const advance = fit.size * 0.5;
        for (const line of fit.lines) {
          assert.ok(line.length * advance <= length, `"${line}" is ${line.length * advance}px, room ${length}px`);
        }
        assert.ok(fit.lines.length * fit.size * 1.08 <= breadth, `${fit.lines.length} columns at ${fit.size}px in ${breadth}px`);
      }
    }
  }
});

test('every binding keeps its title at 4.5:1 or more', async () => {
  const { contrast, parseHex } = await import('../utils/markFill');
  for (const b of BINDINGS) assert.ok(contrast(parseHex(b.ink)!, parseHex(titleGround(b))!) >= 4.5, `${b.kind} ${b.cover}`);
});

test('a book looks the same every time, and is never taller than the shelf allows', () => {
  for (let i = 0; i < 300; i++) {
    const doc = { id: `book-${i}`, wordCount: i * 900 };
    const look = spineLook(doc);
    assert.deepEqual(look, spineLook(doc));
    assert.ok(look.height >= 232 && look.height <= 288 && look.width >= 36 && look.width <= 76, JSON.stringify(look));
  }
});

test('progress reads "N% completed", and says nothing for a book never opened', async () => {
  const { progressLabel } = await import('./Bookshelf');
  assert.equal(progressLabel({ progressPercent: 42 }), '42% completed');
  assert.equal(progressLabel({ progressPercent: 0 }), '0% completed');
  assert.equal(progressLabel({ progressPercent: null }), '');
  assert.equal(progressLabel({}), '');
});

test('page one keeps a verbatim poem’s line breaks and stanza gaps; prose is one paragraph per line', async () => {
  const { pageParagraphs } = await import('./Bookshelf');
  const poem = '\n\nBecause I could not stop for Death –\n  He kindly stopped for me –\r\n\r\nWe slowly drove – He knew no haste\n';
  assert.deepEqual(pageParagraphs(poem, 'verbatim'), [
    'Because I could not stop for Death –\n  He kindly stopped for me –\n\nWe slowly drove – He knew no haste'
  ]);
  assert.deepEqual(pageParagraphs(poem), [
    'Because I could not stop for Death –',
    'He kindly stopped for me –',
    'We slowly drove – He knew no haste'
  ]);
  assert.deepEqual(pageParagraphs('   \n\n', 'verbatim'), []);
});

test('the shelf grows with the window, but leaves the open page its height', () => {
  assert.equal(shelfScale(800, 104, 336), 1);
  assert.ok(shelfScale(1200, 104, 336) === 1.3);
  assert.equal(shelfScale(600, 104, 336), 0.86);
});
