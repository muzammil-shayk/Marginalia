/**
 * Run with: npx tsx --test src/components/pdf/notesFilter.test.ts
 *
 * Searching the marks panel never finds words under a black-out; the mark stays listed.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Annotation } from './annotationModel';
import { shownMarks } from './export/redaction';
import { visibleNotes } from './notesFilter';
import { preview } from './InstanceNavigator';

const mark = (extra: Partial<Annotation>): Annotation => ({ id: 'm', page: 1, kind: 'highlight', color: '#000', themeIds: [], createdAt: '', ...extra });
const over = mark({ id: 'h', rects: [{ x: 0.2, y: 0.2, w: 0.1, h: 0.02 }], quote: 'the crimson letter', text: 'my note' });
const black = mark({ id: 'b', kind: 'rect', filled: true, blackout: true, box: { x: 0.1, y: 0.19, w: 0.5, h: 0.04 } });
const ids = (marks: Annotation[], q: string) => visibleNotes(shownMarks(marks), q, null).map((a) => a.id);

test('blacked-out words are not matched, the note on them is, and removing the black-out brings them back', () => {
  assert.deepEqual(ids([over, black], 'crimson'), []);
  assert.deepEqual(ids([over, black], 'my note'), ['h']);
  assert.deepEqual(ids([over, black], '').sort(), ['b', 'h']);
  assert.deepEqual(ids([over], 'crimson'), ['h']);
});

test('the mark navigator names a covered mark without its words', () => {
  const [covered] = shownMarks([{ ...over, text: undefined }, black]);
  assert.equal(preview(covered), 'Hidden by a black-out');
  assert.equal(preview(over), 'the crimson letter');
});
