/**
 * Collapse to marks, folded like paper: draws the way from one view of a document to the next (the
 * geometry is `utils/foldPlan.ts`; the views are read by `reader/textFold.ts` and
 * `pdf/workspace/pdfFold.ts`).
 *
 * The app switches to the new view at once, with its scroll and its page number final; this lays a
 * stage of copies over it that starts as the old view, ends as the new one, and is then taken away.
 * Everything moves by transform and opacity in the browser's own animations, so a page painting
 * underneath does not hold it up.
 */

import { foldAt, foldPlan, type FoldItem, type FoldPart, type FoldView } from '../utils/foldPlan';
import { waitFor } from './pageTurn';
import { COLLAPSE_HOTKEY } from './reader/useReaderCollapse';

/** One stretch folds in `FOLD_MS`; the ones below follow, `STAGGER_MS` apart, within `SPREAD_MS`. */
const FOLD_MS = 720;
const STAGGER_MS = 60;
const SPREAD_MS = 180;
const FADE_MS = 240;
/** The new view is not there yet (a long book measuring its pages): it is simply shown. */
const LATE_MS = 1500;
/** Keyframes a fold is drawn from; between them the browser fills in. */
const FRAMES = 40;

/** A part on screen. `make` gives a copy of it, as it looks now. */
export interface StagePart extends FoldPart {
  left: number;
  width: number;
  make?: () => HTMLElement;
}

/** A paper tab: it goes with the part it is level with. */
export interface StageTab {
  id: string;
  left: number;
  top: number;
  make: () => HTMLElement;
}

/** The sheet or page lying behind the parts from `from` to `to` (their `order`), drawn by its class. */
export interface StageBox {
  from: number;
  to: number;
  className: string;
  left: number;
  width: number;
  /** How far it reaches above its first part, when that part is on screen. */
  above: number;
  /** Gone in the other view (a page's own edge, once it is strips). */
  fades?: boolean;
}

export interface StageView extends FoldView<StagePart> {
  /** How far its scroller is scrolled. */
  scrolled: number;
  boxes: StageBox[];
  tabs: StageTab[];
  /** The tabs are gone in the other view. */
  tabsFade?: boolean;
  /** Not laid out down one column: a copy of how it really looks (placed as in `startFold`), which the parts come out of or go back into. */
  away?: () => HTMLElement;
}

export interface PaperFold {
  /** The new view is in place: folds to it, or fades where the two do not line up. */
  play: (next: StageView | null) => void;
  /** Waiting for `play`. */
  readonly waiting: boolean;
  /** Folding, and able to turn back. */
  readonly folding: boolean;
  /** Turns back to where it came from. The stage stays until `landed`. */
  reverse: () => void;
  landed: () => void;
  /** Done at once: the view underneath is what shows. */
  finish: () => void;
}

const div = (className: string, css = '') => {
  const el = document.createElement('div');
  el.className = className;
  el.style.cssText = css;
  return el;
};

/** Runs one step of a fold. Should it fail, the fold is done at once: the real view is already underneath. */
export function attemptFold<T>(fold: PaperFold | null, step: () => T): T | null {
  try {
    return step();
  } catch (err) {
    console.error('Paper fold failed', err);
    fold?.finish();
    return null;
  }
}

/** A second copy of a copy, its canvases included. */
function twin(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  const from = el.querySelectorAll('canvas');
  copy.querySelectorAll('canvas').forEach((c, i) => from[i].width && c.getContext('2d')?.drawImage(from[i], 0, 0));
  return copy;
}

/** A copy that follows its page if that is painted only later. */
export function liveCopy(page: HTMLElement, host: HTMLElement, copy: () => HTMLElement): HTMLElement {
  const fill = () => host.replaceChildren(copy());
  fill();
  if (!page.dataset.painted) waitFor(page, () => !!page.dataset.painted, LATE_MS, fill);
  return host;
}

/** How far a stretch is folded, 0 to 1, from how much of its height shows. */
const shutness = (flat: number) => Math.acos(Math.min(1, flat)) / (Math.PI / 2);

/**
 * `view`: the old view, or, where nothing in it can fold, a copy of it placed by its screen `left` and `top`.
 * `host`: a positioned element the stage goes into, over the real view. `win`: what of the screen the document has.
 */
export function startFold(o: { host: HTMLElement; win: { left: number; right: number; top: number; bottom: number }; view: StageView | HTMLElement }): PaperFold {
  const { host, win } = o;
  const stage = div('pleat-stage', `width:${win.right - win.left}px;height:${win.bottom - win.top}px;`);
  /** Over the window, wherever `host` has been scrolled to. */
  const seat = () => {
    const at = host.getBoundingClientRect();
    stage.style.left = `${win.left - at.left}px`;
    stage.style.top = `${win.top - at.top}px`;
  };
  seat();
  stage.inert = true;
  stage.setAttribute('aria-hidden', 'true');

  const old = o.view instanceof HTMLElement ? null : o.view;
  // The old view, as it is: it goes from the page with the next render.
  const still = div(old?.away ? 'pleat-still is-room' : 'pleat-still');
  const place = (el: HTMLElement, left: number, top: number, z: number, width?: number) => {
    el.style.cssText += `;position:absolute;left:${left - win.left}px;top:${top - win.top}px;z-index:${z};${width === undefined ? '' : `width:${width}px;`}`;
    return el;
  };
  const copies = new Map<string, HTMLElement>();
  const whole = old ? old.away?.() : (o.view as HTMLElement);
  if (whole) still.append(place(whole, parseFloat(whole.style.left), parseFloat(whole.style.top), 4));
  else
    for (const b of old!.boxes) {
      const inside = old!.parts.filter((p) => p.order >= b.from && p.order <= b.to);
      const last = inside[inside.length - 1];
      if (last) still.append(place(div(b.className, `height:${last.top + last.height - inside[0].top + b.above}px;`), b.left, inside[0].top - b.above, 1, b.width));
    }
  for (const p of old?.parts ?? []) {
    const el = p.make?.();
    if (!el) continue;
    copies.set(p.id, el);
    if (!old!.away) still.append(place(twin(el), p.left, p.top, 4, p.width));
  }
  for (const t of old?.tabs ?? []) {
    const el = t.make();
    copies.set(t.id, el);
    if (!old!.away) still.append(place(twin(el), t.left, t.top, 0));
  }
  stage.append(still);
  host.append(stage);

  let state: 'waiting' | 'folding' | 'fading' | 'done' = 'waiting';
  let down = true;
  let arrived = false;
  let runs: Animation[] = [];
  const finish = () => {
    if (state === 'done') return;
    state = 'done';
    window.clearTimeout(late);
    ended.abort();
    stage.remove();
  };
  const late = window.setTimeout(finish, LATE_MS);
  // Anything the reader does next has the page as it now is. C and its button turn the fold back.
  const ended = new AbortController();
  const own = { capture: true, signal: ended.signal } as const;
  for (const type of ['wheel', 'touchmove', 'resize'] as const) window.addEventListener(type, finish, { ...own, passive: true });
  window.addEventListener('pointerdown', (e) => !(e.target instanceof Element && e.target.closest(`[aria-keyshortcuts="${COLLAPSE_HOTKEY}"]`)) && finish(), own);
  window.addEventListener('keydown', (e) => !['c', 'C', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key) && finish(), own);

  const run = (el: Element, frames: Keyframe[], duration: number) => {
    const a = el.animate(frames, { duration, easing: 'linear', fill: 'both' });
    runs.push(a);
    return a;
  };
  /** Taken away once it has played and what is underneath is in place. */
  const end = () => {
    arrived = true;
    if (down) finish();
  };

  const play = (next: StageView | null) => {
    if (state !== 'waiting') return;
    window.clearTimeout(late);
    seat();
    if (!old || !next) {
      state = 'fading';
      run(stage, [{ opacity: 1, easing: 'ease-in-out' }, { opacity: 0 }], FADE_MS).onfinish = end;
      return;
    }
    state = 'folding';
    const plan = foldPlan<StagePart>(old, next, win);
    const moving = plan.groups.flatMap((g, i) => (g.moves ? [i] : []));
    const stagger = moving.length > 1 ? Math.min(STAGGER_MS, SPREAD_MS / (moving.length - 1)) : 0;
    const total = FOLD_MS + stagger * Math.max(0, moving.length - 1);
    const frames = Array.from({ length: FRAMES + 1 }, (_, f) => {
      const u = plan.groups.map((_, g) => {
        const t = Math.min(1, Math.max(0, ((f / FRAMES) * total - Math.max(0, moving.indexOf(g)) * stagger) / FOLD_MS));
        return (1 - Math.cos(Math.PI * t)) / 2;
      });
      return foldAt(plan, u);
    });
    // At rest a layer is on a whole pixel, its copy off it by as much as the real thing is: they then paint alike.
    // (Text settles on whole pixels of the scrolled page, and the scroll on the screen's.)
    const off = plan.items.map((item, i) => (item.on[1] ? frames[FRAMES].y[i] + next.scrolled : frames[0].y[i] + old.scrolled)).map((y) => y - Math.round(y));
    const rest = (y: number, { scrolled }: StageView) => Math.round(y + scrolled) - Math.round(scrolled * devicePixelRatio) / devicePixelRatio;
    /** Its height there, from pixel to pixel: no seam shows where it meets the next part. */
    const tall = ({ height, on }: FoldItem, i: number) => {
      const [y, h, v] = on[1] ? [frames[FRAMES].y[i], height[1], next] : [frames[0].y[i], height[0], old];
      return rest(y + h, v) - rest(y, v);
    };
    const each = (fn: (y: number, flat: number) => Keyframe, i: number) =>
      frames.map(({ y, flat }, f) => fn((!f ? rest(y[i], old) : f === FRAMES ? rest(y[i], next) : y[i] - off[i]) - Math.round(win.top), flat[plan.items[i].group]));

    const copyOf = (p: StagePart, first = true) => {
      const made = copies.get(p.id);
      return made ? (first ? made : twin(made)) : p.make?.();
    };
    /** The stretch of paper `i` as it lies flat, from its top on screen. */
    const flatPaper = (item: FoldItem<StagePart>, off: number, first: boolean) => {
      const all = div('pleat-ink');
      for (const p of item.parts) {
        const el = copyOf(p, first);
        if (!el) continue;
        el.style.cssText += `;position:absolute;left:${p.left - Math.round(item.parts[0].left)}px;top:${p.top - item.top + off}px;width:${p.width}px;`;
        all.append(el);
      }
      return all;
    };

    const view = document.createDocumentFragment();
    const layer = (z: number, left: number, width: number, className = '') => {
      const el = div(className, `position:absolute;top:0;left:${Math.round(left) - win.left}px;width:${width}px;z-index:${z};`);
      view.append(el);
      return el;
    };
    plan.items.forEach((item, i) => {
      const p = item.parts[0];
      if (item.kind !== 'paper') {
        const copy = copyOf(p);
        if (!copy) return;
        const el = layer(item.kind === 'row' ? 2 : 4, p.left, p.width, item.kind === 'kept' ? 'pleat-kept' : '');
        if (item.kind === 'kept' && p.paper?.startsWith('page')) {
          // A strip has its own shadow and corners; lying in its page (that view has page edges), it has neither.
          const [a, b] = [old, next].map((v) => (v.boxes.length ? 1 : 0));
          const lies = (flat: number) => a + (b - a) * (plan.groups[item.group].flat ? flat : 1 - flat);
          const [strip, lying] = [div('pleat-strip'), div('pleat-lying')];
          el.style.height = `${tall(item, i)}px`;
          el.append(strip, lying);
          run(strip, each((_, flat) => ({ opacity: 1 - lies(flat) }), i), total);
          run(lying, each((_, flat) => ({ opacity: lies(flat) }), i), total);
        }
        copy.style.cssText += `;position:relative;top:${off[i]}px;left:${p.left - Math.round(p.left)}px;`;
        el.append(copy);
        run(el, each((y) => ({ transform: `translate3d(0, ${y}px, 0)` }), i), total);
        // A row comes with the shut paper, or (a page's heading) with the open.
        const open = item.on[plan.groups[item.group].flat];
        if (item.kind === 'row' && item.on[0] !== item.on[1] && item.height[0] !== item.height[1])
          run(copy, each((_, flat) => ({ opacity: Math.min(1, Math.max(0, (open ? flat - 0.6 : 0.4 - flat) / 0.4)) }), i), total);
        return;
      }
      // Two halves meet in a crease that sinks away from you.
      const h = tall(item, i);
      // The text's sheet goes on either side of a fold; round a page there is only the room.
      const sheet = p.paper === 'sheet' ? 'pleat-sheet' : 'pleat-page';
      const top = Math.round(h / 2);
      const recess = layer(3, p.left, p.width, `pleat-recess ${sheet}`);
      recess.style.height = `${h}px`;
      recess.append(div('pleat-dark'));
      run(recess, each((y, flat) => ({ transform: `translate3d(0, ${y}px, 0) scaleY(${flat})` }), i), total);
      run(recess.firstElementChild!, each((_, flat) => ({ opacity: Math.min(1, (1 - flat) * 12) }), i), total);
      // Both are seen from straight in front of the crease.
      const crease = layer(3, p.left, p.width);
      crease.style.perspective = `${Math.max(900, h * 5)}px`;
      crease.style.perspectiveOrigin = '50% 0';
      run(crease, each((y, flat) => ({ transform: `translate3d(0, ${y + (h * flat) / 2}px, 0)` }), i), total);
      [top, h - top].forEach((half, n) => {
        const el = div(`pleat-half ${sheet}`, `height:${half}px;top:${n ? -half : 0}px;transform-origin:50% ${n ? 100 : 0}%;`);
        const ink = flatPaper(item, off[i], !n);
        if (n) ink.style.top = `${-top}px`;
        const shade = div(n ? 'pleat-shade is-lower' : 'pleat-shade');
        el.append(ink, shade);
        crease.append(el);
        // Its own end of the pleat stays put; the other meets its twin in the middle.
        const lean = (flat: number) => `translate3d(0, ${((n ? 1 : -1) * h * flat) / 2}px, 0) rotateX(${(n ? 90 : -90) * shutness(flat)}deg)`;
        run(el, each((_, flat) => ({ transform: lean(flat) }), i), total);
        run(shade, each((_, flat) => ({ opacity: shutness(flat) }), i), total);
        run(ink, each((_, flat) => ({ opacity: 1 - shutness(flat) ** 3 }), i), total);
      });
    });

    // Sheets and page edges, as long as what lies on them.
    for (const [s, v] of [old, next].entries())
      for (const b of v.boxes) {
        if (s && !b.fades) continue;
        const inside = plan.items.flatMap((item, i) => ((item.on[s] || !b.fades) && item.parts[0].order >= b.from && item.parts[0].order <= b.to ? [i] : []));
        if (!inside.length) continue;
        const [first, last] = [inside[0], inside[inside.length - 1]];
        const whole = plan.items[first].kind === 'kept' || plan.items[first].parts[0].top >= win.top;
        const above = whole ? b.above : 0;
        const el = layer(1, b.left, b.width, b.className);
        run(
          el,
          frames.map(({ y, flat }) => {
            const i = plan.items[last];
            const w = flat[i.group];
            const [a, z] = plan.groups[i.group].flat ? [i.height[1], i.height[0]] : i.height;
            return { transform: `translate3d(0, ${y[first] - above - win.top}px, 0)`, height: `${y[last] + z + (a - z) * w - y[first] + above}px`, ...(b.fades && { opacity: flat[plan.items[first].group] }) };
          }),
          total
        );
      }

    // Tabs, each with the part it is level with.
    const tabs = new Map<string, (StageTab | undefined)[]>();
    [old, next].forEach((v, s) => v.tabs.forEach((t) => (tabs.get(t.id) ?? tabs.set(t.id, []).get(t.id)!)[s] = t));
    for (const [id, both] of tabs) {
      const found = [0, 1].flatMap((s) => {
        const t = both[s];
        const v = s ? next : old;
        const p = t && v.parts.find((q) => q.paper && t.top + 9 >= q.top && t.top + 9 <= q.top + q.height);
        const i = p ? plan.items.findIndex((item) => item.parts.includes(p) || (item.kind === 'kept' && item.parts[0].id === p.id)) : -1;
        return i < 0 ? [] : [{ i, by: t!.top - Math.max(p!.top, plan.items[i].kind === 'paper' ? plan.items[i].top : -Infinity) }];
      });
      if (!found.length) continue;
      const { i } = found[0];
      const item = plan.items[i];
      const tab = both.find(Boolean)!;
      const el = layer(0, tab.left, 0);
      const copy = copies.get(id) ?? tab.make();
      copy.style.left = `${tab.left - Math.round(tab.left)}px`;
      el.append(copy);
      const goes = item.kind !== 'kept' || (both[0] ? old : next).tabsFade;
      const [a, b] = [found[0].by, (found[1] ?? found[0]).by];
      run(el, frames.map(({ y, flat }, f) => ({ transform: `translate3d(0, ${y[i] - win.top + a + (b - a) * (f / FRAMES)}px, 0)`, ...(goes && { opacity: flat[item.group] ** 4 }) })), total);
    }

    // A view of several columns: the old one gives way to the first pages in one, or they to the new one.
    if (old.away) run(still, [{ opacity: 1, easing: 'ease-in-out' }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], total);
    if (next.away) run(stage, [{ opacity: 1 }, { opacity: 1, offset: 0.7, easing: 'ease-in-out' }, { opacity: 0 }], total);
    if (!old.away) still.remove();
    stage.append(view);
    if (runs.length) runs[0].onfinish = end;
    else finish();
  };

  return {
    play,
    get waiting() {
      return state === 'waiting';
    },
    get folding() {
      return state === 'folding';
    },
    reverse: () => {
      down = arrived = false;
      runs.forEach((a) => a.updatePlaybackRate(-a.playbackRate));
    },
    landed: () => {
      seat();
      down = true;
      if (arrived) finish();
    },
    finish
  };
}
