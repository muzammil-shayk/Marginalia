/**
 * The shelf's flight and the zoom into the reader: timings inside the recorded 1.25-1.5 s window, the
 * flight's ends exactly on the shelf and the desk, and no overshoot in either.
 *
 * Run with: npx tsx --test src/components/shelf/shelfMotion.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airborne, coverAt, descent, FLIGHT_MS, handOver, onShelf, poseAt, pulledOut, SHELVE_RATE, zoomFrame, ZOOM_FADE_BACK, ZOOM_HANDOFF, ZOOM_PUSH } from './shelfMotion';

const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test('opening and shelving each take 1.25-1.5 s', () => {
  for (const ms of [FLIGHT_MS, FLIGHT_MS / SHELVE_RATE]) assert.ok(ms >= 1250 && ms <= 1500, String(ms));
});

const [W, H] = [60, 280];
const eye = { x: 600, y: 20 };
const at = { x: 200, y: 210 };
const slot = { at, x: 200, y: 212, z: 34, rx: -6.5, ry: 0, rz: 0, s: 1, eye };
const FRAME = { left: 0, right: 1200, floor: 386 };
const desk = { x: 420, y: 600, z: -36, rx: 0, ry: -90, rz: 0, s: 1.2, eye: { x: 420, y: 600 } };
const route = { slot, out: pulledOut(slot, W, H, FRAME), desk, seen: true };

test('a flight starts exactly as the book stands on the shelf and ends closed on the desk\u2019s right page', () => {
  assert.deepEqual(poseAt(route, 0), { x: 200, y: 212, z: 34, rx: -6.5, ry: 0, rz: 0, s: 1, eye });
  assert.deepEqual(poseAt(route, FLIGHT_MS), desk);
  assert.equal(airborne(desk, W, H), 'translate(390px,460px) perspective(1500px) translate3d(0px,0px,-36px) rotateX(0deg) rotateY(-90deg) rotateZ(0deg) scale3d(1.2,1.2,1.2)');
  assert.match(onShelf(poseAt(route, 0), at, W, H), /translate3d\(0px,2px,34px\)/);
  assert.ok(close(coverAt(0), 90) && close(coverAt(FLIGHT_MS), -90));
  assert.ok(close(descent(0), 0) && close(descent(FLIGHT_MS), 1));
});

test('the flying book takes over only once it is clear of the books beside it, still spine first and inside the shelf', () => {
  const ms = handOver(route, H);
  const p = poseAt(route, ms);
  assert.ok(ms > 150 && ms < 450, String(ms));
  assert.ok(p.z >= H * 0.68, 'its back has passed their spines');
  assert.ok(Math.abs(p.ry) < 10, String(p.ry));
  const seen = (v: number, from: number, z: number) => from + ((v - from) * 1500) / (1500 - z);
  assert.ok(seen(p.y + H / 2, eye.y, p.z) <= FRAME.floor);
  // The first and the last book on the shelf are drawn in, so the case does not cut them off.
  for (const x of [32, 1168]) {
    const out = pulledOut({ ...slot, x }, W, H, FRAME);
    assert.ok(seen(out.x - W / 2, eye.x, out.z) >= FRAME.left && seen(out.x + W / 2, eye.x, out.z) <= FRAME.right, String(x));
  }
});

test('on the way it turns, grows, crosses and opens one way only, and never past the desk', () => {
  let was = poseAt(route, 0);
  for (let ms = 10; ms <= FLIGHT_MS; ms += 10) {
    const p = poseAt(route, ms);
    assert.ok(p.x >= was.x - 1e-9 && p.x <= desk.x + 1e-9, `x at ${ms}`);
    assert.ok(p.ry <= was.ry + 1e-9 && p.ry >= -90 - 1e-9, `turn at ${ms}`);
    assert.ok(p.s >= was.s - 1e-9 && p.y <= desk.y + 1e-9, `size and height at ${ms}`);
    assert.ok(coverAt(ms) <= coverAt(ms - 10) + 1e-9 && descent(ms) >= descent(ms - 10) - 1e-9, `cover and window at ${ms}`);
    was = p;
  }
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
