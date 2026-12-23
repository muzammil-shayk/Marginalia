import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldAt, foldPlan, type FoldPart, type FoldView } from './foldPlan';

const win = { top: 0, bottom: 800 };
const para = (i: number, top: number, height: number): FoldPart => ({ id: `p${i}`, order: i, top, height, paper: 'sheet' });
const row = (i: number, top: number): FoldPart => ({ id: `f${i}`, order: i - 0.5, top, height: 28 });
/** Paragraph 1 and 5 are marked; the rest is one screen and a half long. */
const whole: FoldView = { has: (id) => id[0] === 'p', parts: [para(0, -50, 100), para(1, 74, 100), para(2, 198, 300), para(3, 522, 400), para(4, 946, 100), para(5, 1070, 100)] };
const shut: FoldView = { has: (id) => ['p1', 'p5', 'f0', 'f2'].includes(id), parts: [row(0, 22), para(1, 74, 100), row(2, 198), para(5, 250, 100)] };

/** Every part's top at the start and the end is where its view has it. */
const check = (before: FoldView, after: FoldView) => {
  const plan = foldPlan(before, after, win);
  [before, after].forEach((view, s) => {
    const { y, flat } = foldAt(plan, plan.groups.map(() => s));
    plan.items.forEach((item, i) => {
      const real = view.parts.find((p) => p.id === item.parts[0].id);
      if (item.on[s]) assert.ok(Math.abs(y[i] - Math.max(real!.top, item.kind === 'paper' ? win.top : -Infinity)) < 1e-6, `${item.parts[0].id} in view ${s}: ${y[i]}`);
      else if (item.kind === 'kept') assert.ok(y[i] >= win.bottom || y[i] + item.height[s] <= win.top, `${item.parts[0].id} is out of sight in view ${s}: ${y[i]}`);
    });
    plan.groups.forEach((g, n) => assert.ok(Math.abs(flat[n] - (g.flat === s ? 1 : 0)) < 1e-9));
  });
  return plan;
};

test('both ends of a fold are the two views, folding or opening', () => {
  check(whole, shut);
  check(shut, whole);
});

test('only the paper on screen folds, one sheet per stretch', () => {
  const plan = check(whole, shut);
  const paper = plan.items.filter((i) => i.kind === 'paper');
  assert.deepEqual(paper.map((i) => i.parts.map((p) => p.id)), [['p0'], ['p2', 'p3']]);
  assert.deepEqual(paper.map((i) => [i.top, i.height[0]]), [[0, 50], [198, 602]]);
});

test('what is below a fold only ever moves up, and up to it', () => {
  const plan = check(whole, shut);
  const at = plan.items.findIndex((i) => i.parts[0].id === 'p5');
  let last = Infinity;
  for (let u = 0; u <= 1; u += 0.05) {
    const y = foldAt(plan, plan.groups.map(() => u)).y[at];
    assert.ok(y <= last + 1e-9);
    last = y;
  }
});

test('opening one fold leaves the rest of the collapsed view alone', () => {
  const opened: FoldView = { has: (id) => id !== 'f2' && id !== 'p0', parts: [row(0, 22), para(1, 74, 100), para(2, 198, 300), para(3, 522, 400)] };
  const plan = check(shut, opened);
  assert.deepEqual(plan.groups.map((g) => g.moves), [false, false, true, false]);
});

test('a view with nothing kept, and one that jumps past everything on screen', () => {
  check(whole, { has: (id) => id === 'f0', parts: [row(0, 40)] });
  check({ has: whole.has, parts: [para(2, -100, 1200)] }, { has: (id) => ['p5', 'f2'].includes(id), parts: [row(2, 10), para(5, 62, 100)] });
  // From below the marked part: it comes in from above.
  check({ has: whole.has, parts: [para(6, -100, 1200)] }, { has: (id) => ['p5', 'f6'].includes(id), parts: [para(5, 12, 100), row(6, 136)] });
});
