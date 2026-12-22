import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lastWords } from './lastWords';
import type { Annotation } from './documentStorage';

const mark = (o: object) => ({ id: 'x', page: 1, rects: [], color: '#000', ...o }) as unknown as Annotation;

test('the newest note and the newest passage are found, whatever order they are stored in', () => {
  const words = lastWords([
    mark({ id: 'a', kind: 'highlight', quote: 'second  passage', createdAt: '2026-02-01', text: 'my\nlatest note' }),
    mark({ id: 'b', kind: 'highlight', quote: 'first passage', createdAt: '2026-01-01', text: 'an older note' }),
    mark({ id: 'c', kind: 'highlight', quote: 'a term', isTerminology: true, createdAt: '2026-03-01' })
  ]);
  assert.deepEqual(words, { note: 'my latest note', highlight: 'second passage' });
});

test('nothing is made up: no words, or only a teacher\'s, give nothing', () => {
  assert.deepEqual(lastWords([]), { note: undefined, highlight: undefined });
  assert.equal(lastWords([mark({ kind: 'note', text: 'from the class', fromClassPack: true })]).note, undefined);
});

test('words under a black-out are never quoted back', () => {
  const rects = [{ x: 0.1, y: 0.1, w: 0.3, h: 0.02 }];
  const words = lastWords([
    mark({ id: 'h', kind: 'highlight', quote: 'SECRET NAME', rects }),
    mark({ id: 'k', kind: 'rect', blackout: true, quote: 'SECRET NAME', rects })
  ]);
  assert.ok(!words.highlight);
  assert.ok(!words.note);
});
