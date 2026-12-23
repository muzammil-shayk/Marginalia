/**
 * Run with: npx tsx --test src/components/swipeTurn.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APPLE_REACH, createWheelPush, createWheelTurn, swipeStep, WHEEL_COOLDOWN_MS, WINDOWS_REACH } from './swipeTurn';

test('a quick sideways swipe turns: left is forward, right is back', () => {
  assert.equal(swipeStep(-120, 10, 200), 1);
  assert.equal(swipeStep(120, -10, 200), -1);
});

test('taps, short moves, slow drags and mostly-vertical moves do not turn', () => {
  assert.equal(swipeStep(-30, 0, 100), 0);
  // A clear sideways movement is more than 60 px.
  assert.equal(swipeStep(-59, 0, 100), 0);
  assert.equal(swipeStep(-61, 0, 100), 1);
  assert.equal(swipeStep(-200, 0, 1200), 0);
  assert.equal(swipeStep(-80, 70, 200), 0);
});

const wheelEvent = (deltaX: number, deltaY = 0, timeStamp = 0) => {
  const e = { ctrlKey: false, deltaX, deltaY, timeStamp, prevented: false, preventDefault: () => (e.prevented = true) };
  return e;
};

test('sideways trackpad scroll turns once past the threshold and swallows the scroll', () => {
  const steps: number[] = [];
  const w = createWheelTurn((s) => steps.push(s), () => false, APPLE_REACH);
  const a = wheelEvent(50);
  w(a);
  assert.equal(a.prevented, true);
  assert.deepEqual(steps, []);
  w(wheelEvent(50));
  assert.deepEqual(steps, [1]);
  // Momentum inside the cooldown is the same gesture.
  w(wheelEvent(200, 0, WHEEL_COOLDOWN_MS - 1));
  assert.deepEqual(steps, [1]);
});

test('while blocked (tool armed or text selected) the wheel is neither swallowed nor turns', () => {
  const steps: number[] = [];
  let blocked = true;
  const w = createWheelTurn((s) => steps.push(s), () => blocked, APPLE_REACH);
  const e = wheelEvent(-200);
  w(e);
  assert.equal(e.prevented, false);
  assert.deepEqual(steps, []);
  blocked = false;
  w(wheelEvent(-200));
  assert.deepEqual(steps, [-1]);
});

test('vertical scroll and pinch-zoom are left alone', () => {
  const w = createWheelTurn(() => assert.fail('no turn'), () => false);
  const v = wheelEvent(10, 50);
  w(v);
  assert.equal(v.prevented, false);
  const pinch = { ...wheelEvent(200), ctrlKey: true };
  w(pinch);
});

/** Streams of [deltaX, deltaY] as each device sends them, one event every `gap` ms, then `wait` ms of rest. */
type Stream = { events: [number, number][]; gap?: number; wait?: number };
const repeat = (n: number, e: [number, number]): [number, number][] => Array.from({ length: n }, () => e);
/** What is left after the fingers lift: each event a little shorter, whole pixels on Windows. */
const momentum = (from: number, keep: number): [number, number][] => {
  const events: [number, number][] = [];
  for (let v = from; v >= 1; v *= keep) events.push([Math.round(v), 0]);
  return events;
};
const turnsOf = (reach: typeof APPLE_REACH, ...streams: Stream[]) => {
  const steps: number[] = [];
  let t = 1000;
  const w = createWheelTurn((s) => steps.push(s), () => false, reach);
  for (const { events, gap = 16, wait = 0 } of streams) {
    for (const [x, y] of events) {
      w(wheelEvent(x, y, t));
      t += gap;
    }
    t += wait;
  }
  return steps;
};

test('Mac trackpad: a swipe and its momentum turn once, and so does the next swipe', () => {
  const swipe: Stream = { events: [...repeat(6, [14, 2]), ...momentum(30, 0.93)], wait: 400 };
  assert.deepEqual(turnsOf(APPLE_REACH, swipe), [1]);
  assert.deepEqual(turnsOf(APPLE_REACH, swipe, swipe), [1, 1]);
  assert.deepEqual(turnsOf(APPLE_REACH, { events: repeat(12, [6, 0]) }), [], 'under 90 px, as before');
});

test('Windows touchpad: a short swipe at 150% scale turns once, slanting or not', () => {
  // The swipe that counts 110 px at 100% scale counts 73 here.
  assert.deepEqual(turnsOf(WINDOWS_REACH, { events: repeat(12, [6, 0]) }), [1]);
  assert.deepEqual(turnsOf(WINDOWS_REACH, { events: [[0, 1], [1, 1], ...repeat(6, [6, 3]), [3, 3], [2, 4], ...repeat(6, [6, 2])] }), [1]);
  assert.deepEqual(turnsOf(WINDOWS_REACH, { events: repeat(12, [-6, 1]) }), [-1]);
});

test('Windows touchpad: a hard flick with a long run-out turns once; a second swipe turns again', () => {
  const flick: Stream = { events: [...repeat(5, [30, 1]), ...momentum(42, 0.96)], wait: 250 };
  assert.deepEqual(turnsOf(WINDOWS_REACH, flick), [1]);
  assert.deepEqual(turnsOf(WINDOWS_REACH, flick, flick), [1, 1]);
});

test('an older driver in whole notches turns on the first one, once per flick', () => {
  assert.deepEqual(turnsOf(WINDOWS_REACH, { events: [[100, 0]] }), [1]);
  assert.deepEqual(turnsOf(WINDOWS_REACH, { events: repeat(4, [100, 0]), gap: 60 }), [1]);
});

test('up/down never turns: a mouse wheel, or a scroll that drifts sideways', () => {
  for (const reach of [APPLE_REACH, WINDOWS_REACH]) {
    assert.deepEqual(turnsOf(reach, { events: repeat(10, [0, 100]), gap: 60 }), []);
    assert.deepEqual(turnsOf(reach, { events: Array.from({ length: 80 }, (_, i): [number, number] => (i % 4 ? [2, 12] : [5, 3])) }), []);
    // Straight from a scroll's momentum into a sideways swipe: that one does.
    assert.deepEqual(turnsOf(reach, { events: [...repeat(20, [0, 30]), ...repeat(12, [10, 1])] }), [1]);
  }
});

/**
 * Pages `MAX` px wider than the window, from `left`: what turned, and where the view is after each stream.
 * The browser scrolls every event the page left alone; `late`: also those it took, as in a gesture that has scrolled.
 */
const MAX = 300;
const wide = (reach: typeof APPLE_REACH, left: number, late: boolean, ...streams: Stream[]) => {
  const steps: number[] = [];
  const lefts: number[] = [];
  let t = 1000;
  let heldUntil = 0;
  const w = createWheelTurn(
    (s) => {
      steps.push(s);
      left = s === 1 ? 0 : MAX;
    },
    () => false,
    reach,
    { room: (s) => (s === 1 ? MAX - left : left) > 2, hold: (ms) => (heldUntil = t + ms) }
  );
  for (const { events, gap = 16, wait = 0 } of streams) {
    for (const [x, y] of events) {
      const e = wheelEvent(x, y, t);
      w(e);
      if ((late || !e.prevented) && t >= heldUntil) left = Math.min(MAX, Math.max(0, left + x));
      t += gap;
    }
    t += wait;
    lefts.push(left);
  }
  return { steps, lefts };
};

test('zoomed in: a swipe pans to the edge and stops; a new one there turns once, and its momentum moves nothing', () => {
  const forward: Stream = { events: [[-1, 0], ...repeat(6, [24, 1]), ...momentum(42, 0.95)], wait: 300 };
  const back: Stream = { events: forward.events.map(([x, y]) => [-x, y]), wait: 300 };
  for (const reach of [APPLE_REACH, WINDOWS_REACH])
    for (const late of [false, true]) {
      assert.deepEqual(wide(reach, 100, late, forward), { steps: [], lefts: [MAX] }, 'into the edge');
      assert.deepEqual(wide(reach, 100, late, forward, forward), { steps: [1], lefts: [MAX, 0] }, 'the next one');
      assert.deepEqual(wide(reach, 200, late, back, back), { steps: [-1], lefts: [0, MAX] }, 'the other way');
      assert.deepEqual(wide(reach, MAX, late, back), { steps: [], lefts: [0] }, 'back from the edge');
      assert.deepEqual(wide(reach, MAX - 1.5, late, forward).steps, [1], 'a fraction short of the edge is the edge');
      assert.deepEqual(wide(reach, MAX, late, forward, forward), { steps: [1], lefts: [0, MAX] }, 'after a turn it pans on');
    }
});

test('zoomed in: a stutter in the swipe that turned does not pan the new pages', () => {
  const stutter: Stream[] = [{ events: repeat(3, [40, 0]), wait: 230 }, { events: repeat(5, [40, 0]) }];
  for (const late of [false, true]) assert.deepEqual(wide(APPLE_REACH, MAX, late, ...stutter), { steps: [1], lefts: [0, 0] });
});

test('zoomed in: one gesture back from the edge and out again pans; up/down is left alone', () => {
  const there: Stream = { events: [...repeat(5, [-20, 0]), ...repeat(20, [20, 0])] };
  assert.deepEqual(wide(APPLE_REACH, MAX, false, there), { steps: [], lefts: [MAX] });
  assert.deepEqual(wide(WINDOWS_REACH, MAX, false, { events: repeat(10, [0, 100]) }), { steps: [], lefts: [MAX] });
});

/** A shelf the browser scrolls (`native`) or leaves alone, after `events`. */
const pushed = (events: [number, number][], native: boolean) => {
  const el = { scrollLeft: 0 };
  let t = 1000;
  const w = createWheelPush(el, () => t);
  for (const [x, y] of events) {
    w(wheelEvent(x, y));
    if (native) el.scrollLeft += x;
    t += 16;
  }
  return el.scrollLeft;
};

test('shelf: a sideways swipe the browser gave to the page moves it; one it scrolls itself is left alone', () => {
  const swipe = [[0, 1], ...repeat(20, [8, 1])] as [number, number][];
  assert.equal(pushed(swipe, true), 160, 'not twice as far');
  assert.ok(pushed(swipe, false) >= 100, `${pushed(swipe, false)}`);
  assert.equal(pushed(repeat(20, [2, 12]), false), 0, 'up/down stays the page\'s');
});
