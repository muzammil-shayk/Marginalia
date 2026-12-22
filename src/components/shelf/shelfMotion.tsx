/**
 * The shelf's motion: a book's flight between its place on the shelf and the desk, and the zoom from the
 * open book into the reader.
 */

import React, { useLayoutEffect, useRef } from 'react';
import type { StoredDocumentMeta } from '../../utils/documentStorage';
import { Book } from './ShelfBook';
import { DEPTH, type Look } from './shelfLook';

/* ── The flight ────────────────────────────────────────────────────────────
   The book is lifted out of its place, turns its cover to the reader on the way down, lands, and the
   cover swings open. Shelving plays the same flight backwards, a little faster. Both ways are eased, one
   way only: no spring, no overshoot. */
export const FLIGHT_MS = 1400;
export const SHELVE_RATE = 1.1;

export interface Point {
  x: number;
  y: number;
}
/** Both ends in the stage's coordinates, so the page may scroll meanwhile. `scale`: the open page's height over the book's. */
export interface Route {
  from: Point;
  to: Point;
  scale: number;
}

export function flightFrames({ from, to, scale }: Route, w: number, h: number): Keyframe[] {
  const d = h * DEPTH;
  const pose = (p: Point, z: number, rx: number, ry: number, s: number) =>
    `translate(${p.x - w / 2}px,${p.y - h / 2}px) perspective(1500px) translateZ(${z}px) rotateX(${rx}deg) rotateY(${ry}deg) scale3d(${s},${s},${s})`;
  const down = pose(to, (-w / 2) * scale, 0, -90, scale);
  return [
    { offset: 0, transform: pose(from, -d / 2, -4, 0, 1), easing: 'cubic-bezier(.45,0,.75,.6)' },
    { offset: 0.2, transform: pose({ x: from.x, y: from.y - 26 }, -d / 2 + 90, -7, -8, 1), easing: 'cubic-bezier(.3,.35,.2,1)' },
    { offset: 0.7, transform: down },
    { offset: 1, transform: down }
  ];
}
const COVER_FRAMES: Keyframe[] = [
  { transform: 'rotateY(90deg)' },
  { offset: 0.62, transform: 'rotateY(90deg)', easing: 'cubic-bezier(.6,0,.2,1)' },
  { transform: 'rotateY(-90deg)' }
];

export interface Flight {
  id: string;
  /** On its way back to the shelf. */
  back: boolean;
  /** Lies open on the desk, which draws it from then on; this one waits, hidden, for the way back. */
  landed: boolean;
}

export const FlyingBook: React.FC<{
  flight: Flight;
  doc: StoredDocumentMeta;
  look: Look;
  tabs: string;
  /** Measured when it leaves, either way: the shelf may have been scrolled since. */
  route: (id: string) => Route | null;
  onDone: (flight: Flight) => void;
}> = ({ flight, doc, look, tabs, route, onDone }) => {
  const book = useRef<HTMLDivElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const live = useRef({ flight, onDone });
  live.current = { flight, onDone };
  const runs = useRef<Animation[]>([]);
  const { back } = flight;

  useLayoutEffect(() => {
    const el = book.current!;
    const way = route(doc.id);
    if (!way) return live.current.onDone(live.current.flight);
    const frames = flightFrames(way, el.offsetWidth, el.offsetHeight);
    if (!runs.current.length) {
      const timing = { duration: FLIGHT_MS, fill: 'both' } as const;
      const fly = el.animate(frames, timing);
      fly.onfinish = () => live.current.onDone(live.current.flight);
      runs.current = [fly, cover.current!.animate(COVER_FRAMES, timing)];
      return;
    }
    (runs.current[0].effect as KeyframeEffect).setKeyframes(frames);
    for (const run of runs.current) {
      run.updatePlaybackRate(back ? -SHELVE_RATE : 1);
      run.play();
    }
    // Only a change of direction starts it again; everything else is read when it does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [back]);
  useLayoutEffect(
    () => () => {
      runs.current.forEach((run) => run.cancel());
      runs.current = [];
    },
    []
  );

  return (
    <div className="flyer" aria-hidden="true" style={{ visibility: flight.landed ? 'hidden' : undefined }}>
      <Book doc={doc} look={look} tabs={tabs} full bookRef={book} coverRef={cover} />
    </div>
  );
};

const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const mix = (a: number, b: number, e: number) => a + (b - a) * e;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Keyboard focus only: Chromium flags a clicked button `:focus-visible` after any later key (even
    Cmd alone), so the app's last input mode on <html> (set in App.tsx) has the final say. */
export const keyboardFocus = (el: Element) => el.matches(':focus-visible') && document.documentElement.dataset.input !== 'pointer';

/* ── Read: the camera pushes in on the desk's open book until page one is the reader's page ── */

/** Seconds: the room fades back, the page pushes in, the reader shows through. Total ~1.35 s. */
export const ZOOM_FADE_BACK = 0.5;
export const ZOOM_PUSH = 1.0;
export const ZOOM_HANDOFF = 0.35;
/** Give up waiting for the reader's first page after this long and show whatever is there. */
export const ZOOM_PATIENCE = 3;
let zooming = false;

type Box = { x: number; y: number; w: number };

/** The desk page's geometry the zoom starts from (see `zoomIntoReader`). */
export type ZoomStart = {
  /** The full page's centre at the desk pose. */
  from: { x: number; y: number };
  /** The whole page as printed, at desk scale. */
  full: { w: number; h: number };
  /** How much of the full page the desk's crop hides at the sides and the bottom. */
  crop: { x: number; bottom: number };
  /** The sheet's laid-out width; its height is `bw * ratio`. */
  bw: number;
  ratio: number;
  /** The sheet's scale at the desk. */
  s0: number;
};

/**
 * The sheet `e` (0 desk, 1 reader) of the way from the desk to `a`, the reader's page 1: its centre,
 * scale, crop and shadow. Centre and width mix linearly, so every edge moves one way only.
 */
export function zoomFrame(e: number, a: Box, z: ZoomStart) {
  const w = mix(z.full.w, a.w, e);
  const s = w / z.bw;
  const k = (1 - e) / z.s0;
  return {
    x: mix(z.from.x, a.x, e),
    y: mix(z.from.y, a.y + (a.w * z.ratio) / 2, e),
    s,
    clipX: z.crop.x * k,
    clipBottom: z.crop.bottom * k,
    radius: 3 / s,
    shadow: 1 - clamp01(e / 0.5),
    gutter: 1 - e
  };
}

/**
 * Where the reader's first page will be, and whether it has painted. The PDF viewer's page 1 counts
 * once pdf.js has finished it (its text layer closes with `.endOfContent`); the text reader marks its
 * reading column `data-zoom-target`. Either is null until the reader has mounted.
 */
export function readerPage(): { box: Box; painted: boolean } | null {
  const pdfPage = document.querySelector<HTMLElement>('[data-page-number="1"][data-page-sized="true"]');
  if (pdfPage) {
    const r = pdfPage.getBoundingClientRect();
    return { box: { x: r.left + r.width / 2, y: r.top, w: r.width }, painted: Boolean(pdfPage.querySelector('.endOfContent')) };
  }
  const column = document.querySelector<HTMLElement>('[data-zoom-target]');
  if (!column) return null;
  const r = column.getBoundingClientRect();
  return { box: { x: r.left + r.width / 2, y: r.top, w: r.width }, painted: true };
}

/**
 * Lifts the desk's page into a fixed overlay and pushes in on it while the room fades to the reader's
 * ground; `open` swaps the screen behind once nothing of Home shows. The page then settles exactly on
 * the reader's own first page and the overlay fades, so the two cross-dissolve. Imperative, on
 * document.body, because Home (and this shelf) unmounts halfway through. Transform, clip and opacity
 * only.
 */
export function zoomIntoReader(deskBook: HTMLElement, reduced: boolean, open: () => unknown) {
  if (zooming) return;
  const page = deskBook.querySelector<HTMLElement>('.shelf-page');
  if (!page) return void open();
  zooming = true;
  // Nothing on Home should take keys (a repeated Enter, Escape to shelve) while it fades away.
  (document.activeElement as HTMLElement | null)?.blur();

  const tokens = getComputedStyle(document.getElementById('app-container') ?? document.body);
  const ground = tokens.getPropertyValue('--reading-ground');

  const root = document.createElement('div');
  root.className = 'shelf-zoom';
  root.setAttribute('aria-hidden', 'true');
  // The page keeps the paper it has on the desk, which the theme sets on an element this layer is not inside.
  root.style.setProperty('--pp', getComputedStyle(page).getPropertyValue('--pp'));
  const backdrop = document.createElement('div');
  backdrop.className = 'shelf-zoom-ground';
  backdrop.style.background = ground;
  backdrop.style.opacity = '0';
  root.append(backdrop);

  // Desk geometry: the page's laid-out size and centre.
  const w0 = deskBook.offsetWidth;
  const h0 = deskBook.offsetHeight;
  const dr = deskBook.getBoundingClientRect();
  const desk = { x: dr.left + dr.width / 2, y: dr.top + dr.height / 2 };

  // The whole page as it is printed. A PDF's first page is shown on the desk cropped to the book's shape (cover, top);
  // here it is set uncropped at its own proportions and clipped back to the desk's crop, which opens out.
  const img = page.querySelector('img');
  const ratio = img?.naturalWidth ? img.naturalHeight / img.naturalWidth : h0 / w0;
  const cover = img?.naturalWidth ? Math.max(w0, h0 / ratio) : w0;
  const full = { w: cover, h: cover * ratio };
  const crop = { x: (full.w - w0) / 2, bottom: full.h - h0 };

  // Where the reader will put page one, until it can be measured. The PDF viewer opens a page at
  // 125% (A4 is 595pt wide) unless that is under half or over 2.5x its column, then fits it; the text
  // reader's page is at most 704px. Both sit centred in the content area, under their bars.
  const aside = document.querySelector('#app-container > aside');
  const left = aside && aside.getClientRects().length ? aside.getBoundingClientRect().right : 0;
  const area = window.innerWidth - left;
  const column = area - 32;
  const atZoom = 1.25 * 595;
  const guessW = img ? (atZoom < column * 0.5 || atZoom > column * 2.5 ? column - 48 : atZoom) : Math.min(704, area);
  const guess: Box = { x: left + Math.max(area / 2, 16 + guessW / 2), y: 112, w: guessW };

  // Built at its likely final size so text and image are drawn sharp, then scaled down to the desk.
  const bw = Math.max(w0, guessW);
  const bh = bw * ratio;
  const s0 = full.w / bw;

  const sheet = document.createElement('div');
  sheet.className = 'shelf-zoom-page';
  sheet.style.width = `${bw}px`;
  sheet.style.height = `${bh}px`;
  const shadow = document.createElement('div');
  shadow.className = 'shelf-zoom-shadow';
  // The desk's own cast, in the sheet's units, so the first frame matches; it fades as the page lifts.
  shadow.style.boxShadow = `0 ${18 / s0}px ${18 / s0}px rgb(0 0 0 / 0.28)`;
  const leaf = page.cloneNode(true) as HTMLElement;
  sheet.append(shadow, leaf);
  // A text page is set larger than the reader sets its lines, so the two would double-expose: it fades
  // into the reader's paper (the veil) while the reader's own page shows through.
  const textPage = !img;
  const veil = document.createElement('div');
  veil.className = 'shelf-zoom-veil';
  veil.style.background = tokens.getPropertyValue('--page');
  if (textPage) sheet.append(veil);
  if (!reduced) root.append(sheet);
  document.body.append(root);

  // The page's centre at the desk pose: the crop's centre sits (full.h - h0)/2 above the full page's.
  const from = { x: desk.x, y: desk.y + (full.h - h0) / 2 };

  deskBook.style.visibility = 'hidden';
  const started = performance.now();
  let opened = false;
  /** When the overlay starts to fade (s): a text page hands over as its veil closes, a PDF page once it has landed. */
  const handAt = textPage ? ZOOM_PUSH - 0.2 : ZOOM_PUSH;
  /** When the reader's page was first measured (s). */
  let metAt = -1;
  let readyAt = 0;
  let stable = 0;
  let prev: Box | null = null;
  let raf = 0;

  // The full page's box moves on straight lines (centre and width mixed linearly), so every edge
  // and the scale, travel one way only.
  const draw = (e: number, a: Box) => {
    const z = zoomFrame(e, a, { from, full, crop, bw, ratio, s0 });
    sheet.style.transform = `translate3d(${z.x - bw / 2}px, ${z.y - bh / 2}px, 0) scale(${z.s})`;
    sheet.style.clipPath = `inset(0 ${z.clipX}px ${z.clipBottom}px round ${z.radius}px)`;
    shadow.style.opacity = String(z.shadow);
    // The binding's curve belongs to the book on the desk, not to the reader's page.
    sheet.style.setProperty('--gutter', String(z.gutter));
  };

  const finish = () => {
    cancelAnimationFrame(raf);
    root.remove();
    deskBook.style.visibility = '';
    zooming = false;
    const t = document.querySelector<HTMLElement>('[data-zoom-target]');
    if (t) t.focus({ preventScroll: true });
  };

  const tick = (now: number) => {
    try {
      const t = (now - started) / 1000;
      const fadeBack = reduced ? 0.2 : ZOOM_FADE_BACK;
      backdrop.style.opacity = String(inOut(clamp01(t / fadeBack)));
      if (!opened && t >= fadeBack) {
        opened = true;
        void open();
      }

      // Once the reader's page is measured, the aim eases from the guess onto it, done as the push ends
      // (or in 0.3 s if it came late), and tracks it from then on.
      const seen = opened ? readerPage() : null;
      let aim = guess;
      let q = 0;
      if (seen) {
        if (metAt < 0) metAt = t;
        q = inOut(clamp01((t - metAt) / Math.max(0.3, handAt - metAt)));
        aim = { x: mix(guess.x, seen.box.x, q), y: mix(guess.y, seen.box.y, q), w: mix(guess.w, seen.box.w, q) };
        const still = prev && Math.abs(prev.x - seen.box.x) + Math.abs(prev.y - seen.box.y) + Math.abs(prev.w - seen.box.w) < 0.5;
        stable = still ? stable + 1 : 0;
        prev = seen.box;
      }
      const e = reduced ? 1 : inOut(clamp01(t / ZOOM_PUSH));
      if (!reduced) draw(e, aim);
      // ...and are already half gone as the push slows, before the reader shows.
      if (textPage && !readyAt) veil.style.opacity = String(0.5 * inOut(clamp01((e - 0.7) / 0.3)));

      // Hand over once the push is (all but) done and on the reader's page, which has painted and holds still.
      const due = reduced ? opened : t >= handAt;
      if (!readyAt && due && ((seen?.painted && (q === 1 || reduced) && stable >= 2) || t > ZOOM_PATIENCE)) readyAt = now;
      if (readyAt) {
        const f = clamp01((now - readyAt) / 1000 / (reduced ? 0.25 : ZOOM_HANDOFF));
        root.style.opacity = String(1 - inOut(f));
        // A text page's lines go to the ground at 1.6x the fade, so they sink under the reader's rising
        // lines instead of stacking on them, and some text is on screen in every frame.
        if (textPage) veil.style.opacity = String(Math.max(+veil.style.opacity, inOut(clamp01(f * 1.6))));
        if (f >= 1) return finish();
      }
      raf = requestAnimationFrame(tick);
    } catch {
      finish();
    }
  };
  if (!reduced) draw(0, guess);
  raf = requestAnimationFrame(tick);
}
