/**
 * The shelf's flight and the zoom into the reader: timings inside the recorded 1.25-1.5 s window, the
 * flight's ends exactly on the shelf and the desk, and no overshoot in the zoom.
 *
 * Run with: npx tsx --test src/components/shelf/shelfMotion.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLIGHT_MS, flightFrames, SHELVE_RATE, zoomFrame, ZOOM_FADE_BACK, ZOOM_HANDOFF, ZOOM_PUSH } from './shelfMotion';

const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test('opening and shelving each take 1.25-1.5 s', () => {
  for (const ms of [FLIGHT_MS, FLIGHT_MS / SHELVE_RATE]) assert.ok(ms >= 1250 && ms <= 1500, String(ms));
});

test('a flight starts in its place on the shelf and lands centred on the page at the page\u2019s size', () => {
  const frames = flightFrames({ from: { x: 120, y: 200 }, to: { x: 500, y: 600 }, scale: 1.2 }, 40, 250);
  assert.match(String(frames[0].transform), /^translate\(100px,75px\).*scale3d\(1,1,1\)$/);
  assert.match(String(frames[2].transform), /^translate\(480px,475px\).*rotateY\(-90deg\) scale3d\(1\.2,1\.2,1\.2\)$/);
  assert.equal(frames[3].transform, frames[2].transform);
});

test('the zoom into the reader lasts about 1–1.4 s and starts after the room fades back', () => {
  const total = ZOOM_PUSH + ZOOM_HANDOFF;
  assert.ok(total >= 1 && total <= 1.4, String(total));
  assert.ok(ZOOM_FADE_BACK < ZOOM_PUSH);
});

test('zoom frames: the desk crop at 0, the reader page exactly at 1, edges one way between', () => {
  const start = { from: { x: 500, y: 600 }, full: { w: 300, h: 420 }, crop: { x: 20, bottom: 40 }, bw: 744, ratio: 1.4, s0: 300 / 744 };
  const reader = { x: 800, y: 168, w: 744 };
  const a = zoomFrame(0, reader, start);
  assert.equal(a.x, 500);
  assert.equal(a.y, 600);
  assert.ok(close(a.clipX, 20 / start.s0) && close(a.clipBottom, 40 / start.s0));
  assert.equal(a.shadow, 1);
  const b = zoomFrame(1, reader, start);
  assert.equal(b.x, 800);
  assert.equal(b.y, 168 + (744 * 1.4) / 2);
  assert.equal(b.s, 1);
  assert.equal(b.clipX, 0);
  assert.equal(b.clipBottom, 0);
  assert.equal(b.shadow, 0);
  assert.equal(b.gutter, 0);
  let prev = a;
  for (let i = 1; i <= 100; i++) {
    const z = zoomFrame(i / 100, reader, start);
    assert.ok(z.x >= prev.x && z.s >= prev.s && z.clipX <= prev.clipX, `frame ${i}`);
    assert.ok(z.x <= reader.x && z.s <= 1 + 1e-12, `overshoot at ${i}`);
    prev = z;
  }
});
