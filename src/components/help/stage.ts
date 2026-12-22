/**
 * What every demo on the Help page shares: a clock that only runs while its stage is on screen, a
 * mouse pointer that aims at real elements, and a few eases. Nothing here knows what a demo shows:
 * each scene in `scenes/` is written for its own feature. The framing never moves.
 *
 * A scene's `View` is static markup, drawn once. `set` and `play` then work on the DOM directly, so
 * a frame costs a few style writes and no React render.
 */
import type React from 'react';

export type Ease = (t: number) => number;
export const linear: Ease = (t) => t;
export const inOut: Ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
export const outCubic: Ease = (t) => 1 - (1 - t) ** 3;
export const soft: Ease = (t) => (1 - Math.cos(Math.PI * t)) / 2;
export const mix = (a: number, b: number, e: number) => a + (b - a) * e;
export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export interface Clock {
  /** Calls `fn` with 0 to 1 (eased) over `ms`. Resolves at the end; never, once the clock is stopped. */
  run: (ms: number, fn: (e: number) => void, ease?: Ease) => Promise<void>;
  wait: (ms: number) => Promise<void>;
  /** Off, time stands still: the demo is out of view. */
  on: boolean;
  /** Leaves every waiting step behind for good. */
  stop: () => void;
}

export function createClock(): Clock {
  interface Job { t: number; ms: number; fn: (e: number) => void; ease: Ease; done: () => void }
  let on = false;
  let raf = 0;
  let last = 0;
  let jobs: Job[] = [];
  const wake = () => {
    if (!on || raf || !jobs.length) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };
  const tick = (now: number) => {
    // A long gap (a hidden tab, a busy moment) counts as one short frame: nothing is skipped.
    const dt = Math.min(50, Math.max(0, now - last));
    last = now;
    for (const job of [...jobs]) {
      if (!jobs.includes(job)) continue;
      job.t += dt;
      const p = Math.min(1, job.t / job.ms);
      job.fn(job.ease(p));
      if (p === 1) {
        jobs = jobs.filter((j) => j !== job);
        job.done();
      }
    }
    raf = 0;
    wake();
  };
  const run: Clock['run'] = (ms, fn, ease = inOut) =>
    new Promise((done) => {
      jobs.push({ t: 0, ms, fn, ease, done });
      wake();
    });
  return {
    run,
    wait: (ms) => run(ms, () => {}),
    get on() {
      return on;
    },
    set on(v) {
      on = v;
      if (v) wake();
      else {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    stop: () => {
      jobs = [];
    }
  };
}

export const q = <T extends Element = HTMLElement>(el: Element, sel: string) => el.querySelector<T>(sel)!;
export const qq = <T extends Element = HTMLElement>(el: Element, sel: string) => [...el.querySelectorAll<T>(sel)];

/** Where a point of `el` sits inside `root`, in px; `fx` and `fy` go from 0 to 1 across it. */
export function spotIn(root: Element, el: Element, fx = 0.5, fy = 0.5): [number, number] {
  const s = root.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return [r.left - s.left - root.clientLeft + r.width * fx, r.top - s.top - root.clientTop + r.height * fy];
}

type Spot = [el: Element, fx?: number, fy?: number];
export interface Pointer {
  at: (...s: Spot) => void;
  /** To the same spot again, after the stage changed size. */
  refit: () => void;
  show: (on: boolean, shape?: 'arrow' | 'text' | 'cross') => void;
  move: (ms: number, ...s: Spot) => Promise<void>;
  /** A click: the pointer dips, and the button under it shows pressed. */
  press: (target?: Element) => Promise<void>;
}

export function createPointer(root: HTMLElement, clock: Clock): Pointer {
  const el = q(root, '.hc-ptr');
  let spot: Spot | null = null;
  let now: [number, number] = [0, 0];
  const draw = (x: number, y: number) => {
    now = [x, y];
    el.style.transform = `translate(${x}px, ${y}px)`;
  };
  const at: Pointer['at'] = (...s) => {
    spot = s;
    draw(...spotIn(root, ...s));
  };
  return {
    at,
    refit: () => {
      if (spot?.[0].isConnected) at(...spot);
    },
    show: (on, shape = 'arrow') => {
      el.toggleAttribute('data-on', on);
      if (on) el.dataset.shape = shape;
    },
    move: (ms, ...s) => {
      const [x, y] = now;
      spot = s;
      return clock.run(ms, (e) => {
        const [a, b] = spotIn(root, ...s);
        draw(x + (a - x) * e, y + (b - y) * e);
      });
    },
    press: async (target) => {
      el.setAttribute('data-down', '');
      target?.setAttribute('data-down', '');
      await clock.wait(150);
      el.removeAttribute('data-down');
      target?.removeAttribute('data-down');
    }
  };
}

export interface Scene {
  id: string;
  /** The entries of the old screenshot guide this card stands in for. */
  covers: string[];
  name: string;
  /** One sentence: what it does and why you would want it. */
  what: string;
  /** One line: how to do it. */
  how: React.ReactNode;
  /** The rest of what the feature does, a line each, under "More". */
  more?: React.ReactNode[];
  /** What happens in the demo, for someone who cannot see it. */
  alt: string;
  /** Stage height in px. */
  height: number;
  View: React.FC;
  /** The settled picture before (`false`) and after (`true`): also the reduced-motion version. */
  set: (el: HTMLElement, done: boolean) => void;
  /** Places what is measured from the text; also called when the stage changes size. */
  fit?: (el: HTMLElement) => void;
  play: (el: HTMLElement, t: Clock, ptr: Pointer) => Promise<void>;
}

/** Runs the scenes on a page: each plays once when most of it is in view, one at a time, and waits while it is not. */
export function createPlayer(still: boolean) {
  interface Demo { scene: Scene; root: HTMLElement; clock: Clock; ptr: Pointer; seen: boolean; ready: boolean; played: boolean; busy: boolean }
  const demos = new Map<Element, Demo>();
  // The one demo allowed to move: two scenes moving side by side would pull the eye about.
  let current: Demo | null = null;
  /** In a deck, the card in front, which alone may play; `null` while the cards change places. */
  let front: Element | null | undefined;
  const only = (d: Demo) => {
    current = d;
    demos.forEach((x) => x !== d && (x.clock.on = false));
    d.clock.on = d.seen;
  };
  /** The current demo while it can move; else one that was held part way; else the next not yet played. */
  const next = () => {
    if (front === null) return demos.forEach((d) => (d.clock.on = false));
    if (current?.busy && current.seen) return only(current);
    const all = [...demos.values()];
    const held = all.find((d) => d.busy && d.seen);
    if (held) return only(held);
    for (const [stage, d] of demos) if (d.ready && !d.played && (front === undefined || front === stage)) return play(stage);
    demos.forEach((d) => (d.clock.on = false));
  };
  const seen = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const d = demos.get(e.target);
        if (!d) continue;
        d.seen = e.intersectionRatio >= 0.33;
        d.ready = e.intersectionRatio >= 0.66;
      }
      next();
    },
    { threshold: [0, 0.33, 0.66] }
  );
  const size = new ResizeObserver((entries) => {
    for (const e of entries) {
      const d = demos.get(e.target);
      d?.scene.fit?.(d.root);
      d?.ptr.refit();
    }
  });
  const play = (stage: Element) => {
    const d = demos.get(stage);
    if (!d) return;
    d.played = true;
    d.clock.stop();
    d.ptr.show(false);
    // A click cut short would otherwise stay pressed in.
    qq(d.root, '[data-down]').forEach((x) => x.removeAttribute('data-down'));
    d.scene.set(d.root, false);
    d.busy = true;
    only(d);
    void d.scene.play(d.root, d.clock, d.ptr).then(() => {
      d.busy = false;
      next();
    });
  };
  return {
    add(stage: HTMLElement, scene: Scene) {
      const root = q(stage, '.hc-scene');
      const clock = createClock();
      demos.set(stage, { scene, root, clock, ptr: createPointer(root, clock), seen: false, ready: false, played: false, busy: false });
      scene.set(root, still);
      size.observe(stage);
      if (!still) seen.observe(stage);
    },
    play,
    /** The card in front of a deck: it plays once it has settled there. The others go back to their first picture. */
    lead(stage: Element, settled: boolean) {
      front = settled ? stage : null;
      demos.forEach((d, s) => {
        if (s === stage || !d.played) return;
        d.played = d.busy = false;
        d.clock.stop();
        d.ptr.show(false);
        qq(d.root, '[data-down]').forEach((x) => x.removeAttribute('data-down'));
        d.scene.set(d.root, false);
      });
      next();
    },
    show(stage: Element, done: boolean) {
      const d = demos.get(stage);
      d?.scene.set(d.root, done);
    },
    /** Fonts arriving late move the words the scenes are measured from. */
    refit: () => demos.forEach((d) => d.scene.fit?.(d.root)),
    stop() {
      seen.disconnect();
      size.disconnect();
      demos.forEach((d) => {
        d.clock.on = false;
        d.clock.stop();
      });
      demos.clear();
    }
  };
}

/* ── Small moves several scenes make ── */

/** A drag across words: the pointer runs along each line as its colour (`--p`) fills. */
export async function sweep(t: Clock, ptr: Pointer, lines: HTMLElement[], msPerLine = 900) {
  for (const [i, line] of lines.entries()) {
    if (i) await ptr.move(240, line, 0, 0.6);
    await t.run(
      msPerLine,
      (e) => {
        line.style.setProperty('--p', String(e));
        ptr.at(line, e, 0.6);
      },
      soft
    );
  }
}
export const fill = (els: HTMLElement[], p: number) =>
  els.forEach((s) => {
    s.style.setProperty('--p', String(p));
    s.style.removeProperty('--held');
  });
/** A selection lets go: it fades where it is, as the mark made from it comes in. */
export async function letGo(t: Clock, els: HTMLElement[], ms = 240) {
  await t.run(ms, (e) => els.forEach((s) => s.style.setProperty('--held', String(1 - e))));
  fill(els, 0);
}

/** Writes `text` into `el`, a letter at a time. */
export const type = (t: Clock, el: HTMLElement, text: string, msPerLetter = 55) =>
  t.run(text.length * msPerLetter, (e) => (el.textContent = text.slice(0, Math.round(e * text.length))), linear);

/** A key pressed: its cap shows, goes down, and comes up. It stays in view until `keyAway`. */
export async function pressKey(t: Clock, cap: HTMLElement) {
  cap.setAttribute('data-on', '');
  await t.wait(500);
  cap.setAttribute('data-down', '');
  await t.wait(160);
  cap.removeAttribute('data-down');
}
export const keyAway = (cap: HTMLElement) => {
  cap.removeAttribute('data-on');
  cap.removeAttribute('data-down');
};

/**
 * A menu opens or closes. The demo's clock drives its opacity, not a CSS transition: a transition can
 * start again, or drop its layer for a frame, beside a page that is still turning.
 */
export function openPop(t: Clock, pop: HTMLElement) {
  pop.style.opacity = '0';
  pop.setAttribute('data-on', '');
  return t.run(150, (e) => (pop.style.opacity = String(e)), outCubic);
}
export async function closePop(t: Clock, pop: HTMLElement) {
  await t.run(150, (e) => (pop.style.opacity = String(1 - e)), outCubic);
  pop.removeAttribute('data-on');
}
/** At once, with no fade: for a scene's settled pictures. */
export function setPop(pop: HTMLElement, on: boolean) {
  pop.style.opacity = '';
  pop.toggleAttribute('data-on', on);
}

/** Lights one tool of the scene's toolbar, as the app does for the tool in hand. */
export const setTool = (el: HTMLElement, id: string) =>
  qq(el, '.hc-bar [data-tool]').forEach((b) => b.toggleAttribute('data-active', b.dataset.tool === id));

/** Opens a menu beside `anchor`, inside the scene. */
export function placePop(root: HTMLElement, pop: HTMLElement, anchor: Element, { above = false, dx = 24, gap = 12, end = false } = {}) {
  const [x, y] = spotIn(root, anchor, end ? 1 : 0, above ? 0 : 1);
  pop.style.left = `${Math.round(Math.max(12, Math.min(x + dx - (end ? pop.offsetWidth : 0), root.clientWidth - pop.offsetWidth - 12)))}px`;
  pop.style.top = `${Math.round(above ? y - pop.offsetHeight - gap : y + gap)}px`;
}
