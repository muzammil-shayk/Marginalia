import assert from 'node:assert/strict';
import test from 'node:test';
import type { Annotation } from '../components/pdf/annotationModel';

test("a cover's name follows page one's black-outs, and no other mark", async () => {
  // pdf.js needs a DOM matrix the moment it loads; nothing here draws.
  (globalThis as { DOMMatrix?: unknown }).DOMMatrix ??= class {};
  const { cacheKey, firstPageBlackouts } = await import('./documentThumbnail');
  const mark = (m: object) => ({ id: 'a', page: 1, color: '#000000', ...m }) as unknown as Annotation;
  const box = mark({ kind: 'rect', filled: true, blackout: true, box: { x: 0.1, y: 0.1, w: 0.3, h: 0.05 } });
  const pen = mark({ kind: 'ink', blackout: true, weight: 0.03, points: [{ x: 0.1, y: 0.5 }, { x: 0.6, y: 0.5 }] });
  const key = (...marks: Annotation[]) => cacheKey('doc', 'monday', firstPageBlackouts(marks));

  assert.deepEqual(firstPageBlackouts([box, mark({ kind: 'highlight' }), { ...pen, page: 2 }]), [box]);
  assert.equal(key(), key(mark({ kind: 'highlight' }), { ...box, page: 2 }));
  // Added, moved, thickened and taken away: each is another picture.
  const names = [key(), key(box), key({ ...box, box: { x: 0.2, y: 0.1, w: 0.3, h: 0.05 } }), key(box, pen), key(box, { ...pen, weight: 0.05 })];
  assert.equal(new Set(names).size, names.length);
});
