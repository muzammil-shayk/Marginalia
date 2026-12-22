/**
 * Run with: npx tsx --test src/components/pdf/hiddenText.test.ts
 *
 * Which characters of a page lie under a black-out, and how a book's stored text is shown without
 * them. The page is 400 x 500 pt in a typewriter face (every letter 6 pt wide at 10 pt).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hiddenRanges, maskRanges, ocrGlyphs, pageGlyphs, textWithoutHidden, tidyHidden } from './hiddenText';
import type { Annotation } from './annotationModel';

const VIEW = { width: 400, height: 500, transform: [1, 0, 0, -1, 0, 500] };
const STYLES = { f: { fontFamily: 'monospace' } };
/** A line of text whose baseline is `y` pt from the top, starting 40 pt from the left. */
const line = (str: string, y: number, extra: object = {}) => ({ str, width: str.length * 6, height: 10, transform: [10, 0, 0, 10, 40, 500 - y], fontName: 'f', hasEOL: true, ...extra });
const ITEMS = [line('the old secret letter', 100), line('a secret garden', 112)];
const mark = (extra: Partial<Annotation>): Annotation => ({ id: 'b', page: 1, kind: 'rect', color: '#000', themeIds: [], filled: true, blackout: true, createdAt: '', ...extra });
/** A black box over letters `from` to `to` of a line. */
const over = (from: number, to: number, y: number) => mark({ box: { x: (40 + from * 6) / 400, y: (y - 8) / 500, w: ((to - from) * 6) / 400, h: 10 / 500 } });

const hidden = (marks: Annotation[], items: object[] = ITEMS, view = VIEW) => {
  const g = pageGlyphs(items, STYLES, view);
  return hiddenRanges(g, marks, view.width / view.height).map(([a, b]) => g.text.slice(a, b));
};

test('a box hides the word under it and nothing on the line above, below or beside', () => {
  assert.deepEqual(hidden([over(8, 14, 100)]), ['secret']);
  assert.deepEqual(hidden([over(2, 8, 112)]), ['secret']);
  assert.deepEqual(hidden([]), []);
});

test('a word partly under the box is hidden whole, and neighbours under one box are one run', () => {
  assert.deepEqual(hidden([over(6, 10, 100)]), ['old secret']);
});

test('one word in two pieces of the page is one word', () => {
  assert.deepEqual(hidden([over(0, 2, 100)], [line('sec', 100, { hasEOL: false }), { ...line('ret plan', 100), transform: [10, 0, 0, 10, 58, 400] }]), ['secret']);
});

test('a freehand black-out hides what its thick stroke covers, not only its middle line', () => {
  // Drawn 7 pt above the baseline, 12 pt thick: it reaches 1 pt above the baseline.
  const pen = mark({ kind: 'ink', filled: undefined, weight: 12 / 400, points: [{ x: 90 / 400, y: 91 / 500 }, { x: 122 / 400, y: 91 / 500 }] });
  assert.deepEqual(hidden([pen]), ['secret']);
  // A slanted stroke does not hide everything in the rectangle around it.
  const slant = mark({ kind: 'ink', filled: undefined, weight: 4 / 400, points: [{ x: 40 / 400, y: 97 / 500 }, { x: 60 / 400, y: 97 / 500 }, { x: 150 / 400, y: 300 / 500 }] });
  assert.deepEqual(hidden([slant]).includes('garden'), false);
});

test('a page shown turned is measured as the reader sees it', () => {
  // Quarter turn: a point (x, y) of the page is seen at (y, x).
  const turned = { width: 500, height: 400, transform: [0, 1, 1, 0, 0, 0] };
  const box = mark({ box: { x: 398 / 500, y: 88 / 400, w: 10 / 500, h: 36 / 400 } });
  assert.deepEqual(hidden([box], ITEMS, turned), ['secret']);
});

test('words read off a scan are hidden by their own boxes', () => {
  const words = [
    { text: 'plain', x: 0.1, y: 0.1, w: 0.1, h: 0.02, line: 0 },
    { text: 'secret', x: 0.21, y: 0.1, w: 0.1, h: 0.02, line: 0 }
  ];
  const g = ocrGlyphs(words);
  assert.equal(g.text, 'plain secret ');
  assert.deepEqual(hiddenRanges(g, [mark({ box: { x: 0.208, y: 0.098, w: 0.104, h: 0.024 } })], 1).map(([a, b]) => g.text.slice(a, b)), ['secret']);
});

test('a masked text keeps its length and paragraph breaks; a snippet names the gap', () => {
  assert.equal(maskRanges('ab cd\n\nef', [[3, 8]]), 'ab ██\n\n█f');
  assert.equal(tidyHidden('the ███ ██ garden'), 'the [hidden] garden');
});

const page = (text: string, word: string) => ({ text, ranges: [[text.indexOf(word), text.indexOf(word) + word.length]] as [number, number][] });

test('the stored text loses the words on that page only, whatever its spacing', () => {
  const stored = 'A secret start.\n\nThe  old secret letter.\n\nOne more secret.';
  const shown = textWithoutHidden(stored, [page('The old secret letter.', 'secret')]);
  assert.equal(shown, 'A secret start.\n\nThe  old ██████ letter.\n\nOne more secret.');
});

test('a one-word page hides that page, not the same word in the rest of the book', () => {
  assert.equal(textWithoutHidden('Secret\n\nThe secret garden.', [page('Secret', 'Secret')]), '██████\n\nThe secret garden.');
});

test('a page that is not a paragraph of the stored text (an imported web page) is found inside it', () => {
  const stored = 'First words here.\n\nThen the old secret letter came.\n\nAnother secret.';
  assert.equal(
    textWithoutHidden(stored, [page('words here. Then the old secret letter', 'secret')]),
    'First words here.\n\nThen the old ██████ letter came.\n\nAnother secret.'
  );
});

test('a page that differs from the stored text is matched by the words around the black-out', () => {
  const stored = 'Alpha beta gamma delta epsilon the old secret letter came by the morning post today.\n\nAnother secret.';
  const seen = '1. Alpha beta 2. gamma delta epsilon the old secret letter came by the morning post today. 3.';
  assert.equal(textWithoutHidden(stored, [page(seen, 'secret')]), stored.replace('secret letter', '██████ letter'));
});

test('hidden words that cannot be placed withhold the whole text', () => {
  assert.equal(textWithoutHidden('Nothing alike.', [page('The old secret letter', 'secret')]), '');
});

test('punctuation fixed to a hidden word goes with it, and nothing hidden changes nothing', () => {
  assert.equal(textWithoutHidden('Say "secret!" now', [page('Say "secret!" now', '"secret!"')]), 'Say █████████ now');
  assert.equal(textWithoutHidden('All plain.', [{ text: 'All plain.', ranges: [] }]), 'All plain.');
});
