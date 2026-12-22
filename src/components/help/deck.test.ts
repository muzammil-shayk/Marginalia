/** Run with: npx tsx --test src/components/help/deck.test.ts */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardAt, cardPose, nearestPos, releaseTarget, wrapOffset } from './deck';

test('the deck loops both ways, and goes the short way round', () => {
  assert.deepEqual([0, 1, 2].map((i) => wrapOffset(i, 0, 3)), [0, 1, -1]);
  assert.deepEqual([0, 1, 2].map((i) => wrapOffset(i, 2, 3)), [1, -1, 0]);
  assert.deepEqual([-1, 0.4, 0.6, 3, 7].map((p) => cardAt(p, 3)), [2, 0, 1, 0, 1]);
  assert.equal(nearestPos(2, 0, 3), -1);
  assert.equal(nearestPos(0, 5, 3), 6);
});

test('the front card is whole; the side cards are mirrored, smaller, shaded and under it', () => {
  const [front, right, left] = [cardPose(0, 3), cardPose(1, 3), cardPose(-1, 3)];
  assert.deepEqual([front.x, front.scale, front.rotate, front.shade], [0, 1, 0, 0]);
  assert.ok(right.x === 1 && left.x === -1 && right.rotate === -left.rotate);
  assert.ok(right.scale < 1 && right.shade > 0 && right.zIndex < front.zIndex);
});

test('nothing jumps through a whole turn of the deck, not even the card that changes sides', () => {
  for (let pos = 0; pos < 3; pos += 0.02) {
    const [a, b] = [pos, pos + 0.02].map((p) => cardPose(wrapOffset(0, p, 3), 3));
    assert.ok(Math.abs(a.x - b.x) < 0.05 && Math.abs(a.scale - b.scale) < 0.01 && Math.abs(a.shade - b.shade) < 0.02, `at ${pos}`);
  }
});

test('a short drag goes back, a longer one or a quick flick moves on', () => {
  assert.deepEqual([releaseTarget(4, 4.1, 0), releaseTarget(4, 4.3, 0), releaseTarget(4, 3.7, 0)], [4, 5, 3]);
  assert.deepEqual([releaseTarget(4, 4.05, 1.2), releaseTarget(4, 3.95, -1.2), releaseTarget(4, 5, 0)], [5, 3, 5]);
});
