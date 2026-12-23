/**
 * The library's wall: a walnut case with a lamp, the shelf of books in it, and under it the open page
 * ("Where you stopped") beside the margins tracker.
 *
 * Every stored document stands on one shelf as a bound book. Binding, height and thickness are fixed per
 * book, and a paper tab stands out of it for each theme it is marked under. Pointing at a book, or tabbing
 * to it, leans it out while its neighbours make room, and draws a line to what was last written in it.
 * Choosing it flies it down to the desk, where it opens in the open page's place; from there it can be
 * read, renamed, filed, deleted or shelved.
 *
 * The books of a folder stand together over a brass plate that opens the folder; the loose ones come after
 * them, by month when sorted by recency. A book can be dragged onto a folder's group, or out of it onto the
 * loose ones; right-clicking one opens its menu.
 */

import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight } from './icons';
import type { AnnotationFocus, ReaderJump, UserSettings } from '../types';
import type { Annotation } from './pdf/annotationModel';
import type { Library } from '../hooks/useLibrary';
import { type StoredDocumentMeta } from '../utils/documentStorage';
import { readLastWords, type LastWords } from '../utils/lastWords';
import { marksUnder, type ShelfGroup } from '../utils/library';
import { plural } from '../utils/plural';
import { FlyingBook, keyboardFocus, pulledOut, travelWith, zoomIntoReader, type Flight, type Point, type Pose, type Route } from './shelf/shelfMotion';
import { clothVars, DocumentCover, monthLabel, shelfScale, spineLook, type Look } from './shelf/shelfLook';
import { makeMaterials } from './shelf/materials';
import { Book, bookTabs, TitlePage } from './shelf/ShelfBook';
import { DeskCard } from './shelf/DeskCard';
import { DeskEdge, useBookTabs } from './shelf/DeskTabs';
import { createWheelPush } from './swipeTurn';
import { HoverTooltip } from './HoverTooltip';
import { bookDrop, startBookDrag } from './home/bookDrag';

interface BookshelfProps {
  /** On the case, left: its heading. Right: what can be done to the shelf. */
  title: React.ReactNode;
  tools?: React.ReactNode;
  /** What stands on the shelf, left to right (see `shelfGroups`). */
  groups: ShelfGroup[];
  /** The loose books stand by month. */
  byMonth: boolean;
  settings: Pick<UserSettings, 'activeThemes' | 'terminologyColor'>;
  library: Library;
  onOpen: (doc: StoredDocumentMeta, focus?: AnnotationFocus, jump?: ReaderJump) => void;
  /** Opens a folder from its plate. Absent on a folder's own shelf, where loose books are its books. */
  onOpenFolder?: (id: string) => void;
  /** Why the shelf is bare, when it is. */
  blank?: React.ReactNode;
  /** The library as a list instead of the shelf. */
  list?: React.ReactNode;
  /** The theme (or `term`) whose books step forward, and whether it was chosen rather than pointed at. */
  theme: string | null;
  chosen: boolean;
  /** Under the shelf: the open page, which a book taken down replaces, and the tracker beside it. */
  stopped?: React.ReactNode;
  tracker?: React.ReactNode;
}

/** The open page's least height, and what the shelf leaves around itself: the case's top, its heading row, the gap below. */
const PAGE_MIN = 336;
const PAGE_MAX = 440;
const CASE = 18 + 62 + 12;
const TYPE = '600 16px "Literata Variable"';
/** Before the shelf knows what is in view, it draws this many books in full. */
const FIRST_NEAR = 36;

const Slot = memo<{
  doc: StoredDocumentMeta;
  look: Look;
  tabs: string;
  /** Near the visible part: drawn as a real book. Further off it is a plain spine, which costs next to nothing. */
  near: boolean;
  out: boolean;
  step: boolean;
  lean: boolean;
  stop: boolean;
  expanded: boolean;
}>(function Slot({ doc, look, tabs, near, out, step, lean, stop, expanded }) {
  const room = lean ? Math.round(look.height * Math.sin((4 * Math.PI) / 180)) : 0;
  return (
    <div
      role="listitem"
      className="slot"
      data-id={doc.id}
      data-out={out || undefined}
      data-step={step || undefined}
      style={{ paddingLeft: room, '--lean': lean ? '-4deg' : undefined } as React.CSSProperties}
    >
      {near ? (
        <>
          <i className="contact" />
          <Book doc={doc} look={look} tabs={tabs} />
        </>
      ) : (
        <i className="far-spine" style={{ width: look.width, height: look.height, ...clothVars(look) }} />
      )}
      <button
        type="button"
        className="slot-hit"
        draggable
        tabIndex={stop ? 0 : -1}
        aria-label={`${doc.title}, ${doc.format}, ${plural(doc.annotationCount, 'mark')}, ${plural(doc.wordCount, 'word')}`}
        aria-expanded={expanded}
      />
    </div>
  );
});

/** Where a book has got to, in a few words. */
const whereabouts = (d: StoredDocumentMeta) =>
  `${d.progressPercent == null ? 'Not started yet' : `${Math.round(d.progressPercent)}% read`}, ${d.annotationCount ? plural(d.annotationCount, 'mark') : 'no marks'}`;

export const Bookshelf: React.FC<BookshelfProps> = ({ title, tools, groups, byMonth, settings, library, onOpen, onOpenFolder, blank, list, theme, chosen, stopped, tracker }) => {
  /** Every book in shelf order: what the arrow keys and Previous/Next walk along. */
  const docs = useMemo(() => groups.flatMap((g) => g.docs), [groups]);
  const byId = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);
  const reduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const caseRef = useRef<HTMLDivElement>(null);
  const shelfRef = useRef<HTMLDivElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<HTMLDivElement>(null);
  const deskRef = useRef<HTMLDivElement>(null);
  const spreadRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const readRef = useRef<HTMLButtonElement>(null);

  /** The book on the desk, or on its way there. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [flights, setFlights] = useState<Flight[]>([]);
  const [stopId, setStopId] = useState<string | null>(null);
  /** The shelf's scale, and the height kept for the open page and the desk alike. */
  const [size, setSize] = useState({ k: 1, page: PAGE_MIN });
  const [near, setNear] = useState<Set<string> | null>(null);
  /** Which way the shelf has more books, when it does not fit. */
  const [more, setMore] = useState<{ left: boolean; right: boolean } | null>(null);
  const [typeReady, setTypeReady] = useState(() => document.fonts.check(TYPE));
  const shown = !list;

  useLayoutEffect(makeMaterials, []);
  // Titles are measured, so their typeface comes first.
  useEffect(() => {
    let live = true;
    void document.fonts
      .load(TYPE)
      .catch(() => {})
      .then(() => live && setTypeReady(true));
    return () => {
      live = false;
    };
  }, []);

  const looks = useMemo(() => new Map(docs.map((d) => [d.id, spineLook(d, size.k)])), [docs, size.k]);
  const { activeThemes, terminologyColor } = settings;
  const tabColors = useMemo(() => new Map(docs.map((d) => [d.id, bookTabs(d, { activeThemes, terminologyColor })])), [docs, activeThemes, terminologyColor]);
  const shelves = useMemo(
    () =>
      groups.map(({ folder, docs }) => {
        const runs: { label: string; docs: StoredDocumentMeta[] }[] = [];
        for (const doc of docs) {
          const label = byMonth && !folder ? monthLabel(doc.updatedAt) : '';
          if (runs[runs.length - 1]?.label !== label) runs.push({ label, docs: [] });
          runs[runs.length - 1].docs.push(doc);
        }
        return { folder, count: docs.length, runs };
      }),
    [groups, byMonth]
  );

  /* ── Size ── */
  const markEdges = useCallback(() => {
    const el = shelfRef.current;
    if (!el) return setMore(null);
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setMore((was) => (!left && !right ? null : was?.left === left && was.right === right ? was : { left, right }));
  }, []);
  useLayoutEffect(() => {
    const fit = () => {
      const above = caseRef.current!.getBoundingClientRect().top + window.scrollY;
      // On a narrow stage the note has a row of its own.
      const rest = above + CASE + (zoneRef.current!.offsetTop > 40 ? zoneRef.current!.offsetHeight : 0);
      const k = shelfScale(window.innerHeight, rest, PAGE_MIN);
      const page = Math.round(Math.max(PAGE_MIN, Math.min(PAGE_MAX, window.innerHeight - rest - 352 * k)));
      setSize((was) => (was.k === k && was.page === page ? was : { k, page }));
      markEdges();
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(stageRef.current!);
    window.addEventListener('resize', fit);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [markEdges]);
  useLayoutEffect(markEdges, [markEdges, shelves, size.k, shown, typeReady]);

  /* The books' shadows on the back of the case are one plane of its own behind them, not a part of each book:
     a deep plane among the books' many faces is cut up by them and pieces of it are drawn in front. */
  const [shades, setShades] = useState<{ id: string; x: number; w: number; h: number }[]>([]);
  useLayoutEffect(() => {
    const row = shelfRef.current?.querySelector('.row');
    if (!row) return;
    setShades(
      [...row.querySelectorAll<HTMLElement>('.slot')].map((slot) => {
        const { width: w, height: h } = looks.get(slot.dataset.id!)!;
        let x = slot.offsetWidth - w;
        for (let el: HTMLElement | null = slot; el && el !== row; el = el.offsetParent as HTMLElement | null) x += el.offsetLeft;
        return { id: slot.dataset.id!, x, w, h };
      })
    );
  }, [shelves, looks, typeReady, shown]);

  // Real books only in and around the visible part.
  useEffect(() => {
    const root = shelfRef.current;
    if (!root) return;
    const seen = new IntersectionObserver(
      (entries) =>
        setNear((was) => {
          const next = new Set(was);
          for (const e of entries) {
            const id = (e.target as HTMLElement).dataset.id!;
            if (e.isIntersecting) next.add(id);
            else next.delete(id);
          }
          return next;
        }),
      { root, rootMargin: '0px 50% 0px 50%' }
    );
    root.querySelectorAll('.slot').forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, [shelves, shown, typeReady]);

  /* ── Finding things on the stage ── */
  const slotOf = (id: string) => shelfRef.current?.querySelector<HTMLElement>(`.slot[data-id="${CSS.escape(id)}"]`) ?? null;
  const focusSlot = (id: string) => slotOf(id)?.querySelector('button')?.focus({ preventScroll: true });
  /** Brings a book into the visible part of the shelf, without moving the page. */
  const reveal = (id: string) => {
    const slot = slotOf(id);
    const view = shelfRef.current?.getBoundingClientRect();
    if (!slot || !view) return;
    const r = slot.getBoundingClientRect();
    const by = r.left < view.left + 60 ? r.left - view.left - 160 : r.right > view.right - 60 ? r.right - view.right + 160 : 0;
    if (by) shelfRef.current!.scrollLeft += by;
  };

  /* ── Pointing at a book: hover and keyboard focus share one state ── */
  const penRef = useRef<SVGPathElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState<{ doc: StoredDocumentMeta; words: LastWords | null } | null>(null);
  const pointed = useRef<string | null>(null);
  const leaving = useRef(0);
  const words = useRef(new Map<string, LastWords>());
  const asking = useRef<{ timer: number; stop: AbortController } | null>(null);

  const clear = useCallback(() => {
    window.clearTimeout(leaving.current);
    if (asking.current) {
      window.clearTimeout(asking.current.timer);
      asking.current.stop.abort();
      asking.current = null;
    }
    if (!pointed.current) return;
    pointed.current = null;
    shelfRef.current?.querySelectorAll<HTMLElement>('.slot').forEach((s) => {
      s.removeAttribute('data-on');
      s.style.removeProperty('--push');
    });
    penRef.current?.removeAttribute('data-on');
    noteRef.current?.removeAttribute('data-on');
  }, []);
  const clearSoon = () => {
    window.clearTimeout(leaving.current);
    leaving.current = window.setTimeout(clear, 90);
  };
  useEffect(() => {
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('blur', clear);
      clear();
    };
  }, [clear]);

  const point = (slot: HTMLElement) => {
    window.clearTimeout(leaving.current);
    const id = slot.dataset.id!;
    const doc = byId.get(id);
    if (!doc || slot.hasAttribute('data-out')) return clear();
    if (pointed.current === id) return;
    clear();
    pointed.current = id;
    slot.setAttribute('data-on', '');
    const all = [...shelfRef.current!.querySelectorAll<HTMLElement>('.slot')];
    const at = all.indexOf(slot);
    for (const [n, x] of [[-2, -3], [-1, -7], [1, 7], [2, 3]]) all[at + n]?.style.setProperty('--push', `${x}px`);
    const known = doc.annotationCount ? words.current.get(id) : {};
    setNote({ doc, words: known ?? null });
    if (known) return;
    // Asked for once the pointer rests on it, so sweeping along the shelf reads nothing.
    const stop = new AbortController();
    const timer = window.setTimeout(async () => {
      const read = await readLastWords(id, stop.signal);
      if (!read || stop.signal.aborted) return;
      words.current.set(id, read);
      setNote((was) => (was?.doc.id === id ? { doc, words: read } : was));
    }, 60);
    asking.current = { timer, stop };
  };

  /** Puts the note in its place over the shelf and draws the line to it. */
  useLayoutEffect(() => {
    const el = noteRef.current;
    const pen = penRef.current;
    const slot = pointed.current && slotOf(pointed.current);
    const look = pointed.current && looks.get(pointed.current);
    if (!note || !el || !pen || !slot || !look) return;
    const s = stageRef.current!.getBoundingClientRect();
    const zone = zoneRef.current!.getBoundingClientRect();
    const r = slot.getBoundingClientRect();
    el.style.maxWidth = `${Math.min(300, zone.width)}px`;
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const [left, right] = [zone.left - s.left, zone.right - s.left];
    const x = r.right - s.left - look.width / 2;
    const y = r.bottom - s.top - look.height * 1.03 - 26 * size.k;
    const nx = Math.max(left, Math.min(x + 60, right - w));
    const ny = zone.top - s.top + (zone.height - h) / 2;
    el.style.transform = `translate(${nx}px,${ny}px)`;
    const before = x < nx + w / 2;
    const ex = before ? nx - 10 : nx + w + 10;
    const ey = ny + 15;
    const lift = Math.min(y, ey) - (before && x > nx - 20 ? 0 : 10);
    // Under the heading or the tools the line keeps low, so it never crosses their words.
    const low = x < left || x > right;
    pen.setAttribute(
      'd',
      low
        ? `M${x} ${y} C${x} ${y - 13}, ${x + (ex - x) * 0.55} ${y - 15}, ${ex} ${ny + h - 9}`
        : `M${x} ${y} C${x - 3} ${y - (y - lift) * 0.55}, ${x + (ex - x) * 0.12} ${lift + 3}, ${x + (ex - x) * 0.45} ${lift + 1} S${ex - (ex - x) * 0.2} ${ey - 5}, ${ex} ${ey}`
    );
    pen.setAttribute('data-on', '');
    el.setAttribute('data-on', '');
    // Placed when the note changes; `looks` and the scale only change with the shelf, which clears it.
  }, [note]);
  useLayoutEffect(clear, [clear, shelves, size.k]);

  /* ── The lamp's light follows the pointer slowly, and stops when it arrives ── */
  const lightRef = useRef<HTMLDivElement>(null);
  const drift = useRef({ goal: 0, now: 0, frame: 0 });
  useEffect(() => () => cancelAnimationFrame(drift.current.frame), []);
  const follow = (e: React.PointerEvent) => {
    if (reduced || e.pointerType !== 'mouse') return;
    const d = drift.current;
    const s = stageRef.current!.getBoundingClientRect();
    d.goal = (e.clientX - s.left - s.width / 2) * 0.5;
    const move = () => {
      d.now += (d.goal - d.now) * 0.045;
      if (lightRef.current) lightRef.current.style.transform = `translateX(${d.now.toFixed(1)}px)`;
      d.frame = Math.abs(d.goal - d.now) > 0.3 ? requestAnimationFrame(move) : 0;
    };
    d.frame ||= requestAnimationFrame(move);
  };

  /* ── The desk ── */
  const selected = selectedId ? byId.get(selectedId) ?? null : null;
  const landed = selected !== null && (reduced || flights.some((f) => f.id === selected.id && f.landed));
  const tabs = useBookTabs(selected ?? undefined, settings);
  const away = new Set(flights.map((f) => f.id));
  if (selectedId) away.add(selectedId);

  const shelfBook = (id: string) => slotOf(id)?.querySelector<HTMLElement>('.book') ?? null;
  const route = (id: string): Route | null => {
    const page = pageRef.current?.parentElement;
    const look = looks.get(id);
    const shelf = shelfRef.current;
    const book = shelfBook(id);
    if (!look || !shelf || !book) return null;
    const stage = stageRef.current!.getBoundingClientRect();
    const local = (x: number, y: number): Point => ({ x: x - stage.left, y: y - stage.top });
    if (page) {
      const r = page.getBoundingClientRect();
      const spine = local(r.left, r.top + r.height / 2);
      const s = r.height / look.height;
      // The page itself, 3px in from the cover, lies in the plane of the desk's.
      deskEnd.current = { ...spine, z: (3 - look.width / 2) * s, rx: 0, ry: -90, rz: 0, s, eye: spine };
    }
    if (!deskEnd.current) return null;
    const view = shelf.getBoundingClientRect();
    const slot = book.parentElement!.getBoundingClientRect();
    const [ex, ey] = getComputedStyle(shelf).perspectiveOrigin.split(' ').map(parseFloat);
    const eye = local(view.left + ex, view.top + ey);
    const middle = slot.right - look.width / 2;
    // A place scrolled out of sight is just past the case's edge, not half a room away.
    const at = local(Math.max(view.left - 80, Math.min(view.right + 80, middle)), slot.bottom - look.height / 2);
    // How it stands there now (leaning, stepped forward, tipped out under the pointer), turned about its foot.
    const m = new DOMMatrix(getComputedStyle(book).transform);
    const c = m.transformPoint(new DOMPoint(look.width / 2, -look.height / 2));
    const deg = 180 / Math.PI;
    const stands = {
      at,
      x: at.x + c.x - look.width / 2,
      y: at.y + c.y + look.height / 2,
      z: c.z,
      rx: Math.atan2(-m.m32, m.m33) * deg,
      ry: 0,
      rz: Math.atan2(-m.m21, m.m11) * deg,
      s: 1,
      eye
    };
    const frame = { left: view.left - stage.left, right: view.right - stage.left, floor: view.bottom - stage.top };
    return { slot: stands, out: pulledOut(stands, look.width, look.height, frame), desk: deskEnd.current, seen: middle > view.left && middle < view.right };
  };
  /** Where the desk's page was last seen: a book on its way back leaves after the desk has been cleared. */
  const deskEnd = useRef<Pose | null>(null);

  /** The window goes along with the book that is being taken down, or put back: one at a time. */
  const stopTravel = useRef<(() => void) | null>(null);
  useEffect(() => () => stopTravel.current?.(), []);
  /** The scroll position with the desk in the middle of the window, or with the case at its top. */
  const deskScroll = () => {
    const r = spotRef.current!.getBoundingClientRect();
    // Taller than the window, it shows from its top.
    return window.scrollY + Math.min(r.top + r.height / 2 - window.innerHeight / 2, r.top - 16);
  };
  const caseScroll = () => Math.min(window.scrollY, window.scrollY + stageRef.current!.getBoundingClientRect().top - 80);
  const travel = ({ id, back }: Flight, run: Animation) => {
    if (back ? selectedId : id !== selectedId) return;
    stopTravel.current?.();
    stopTravel.current = travelWith(run, back, back ? caseScroll() : deskScroll());
  };

  const flightDone = ({ id, back }: Flight) =>
    setFlights((all) => (back ? all.filter((f) => f.id !== id) : all.map((f) => (f.id === id ? { ...f, landed: true } : f))));
  const sendBack = (all: Flight[]) => all.map((f) => (f.back ? f : { ...f, back: true, landed: false }));
  /** The desk keeps its last look while it fades out, so the page is hidden by hand as the book lifts off it. */
  const hidePage = () => {
    if (!reduced && spreadRef.current) spreadRef.current.style.visibility = 'hidden';
  };

  useLayoutEffect(() => {
    if (selectedId && spreadRef.current) spreadRef.current.style.visibility = '';
  }, [selectedId]);

  /** Take a book off the shelf and lay it open on the desk. */
  const take = (id: string) => {
    if (id === selectedId) return;
    clear();
    hidePage();
    if (!reduced)
      setFlights((all) => {
        const flight = { id, back: false, landed: false };
        return all.some((f) => f.id === id) ? sendBack(all).map((f) => (f.id === id ? flight : f)) : [...sendBack(all), flight];
      });
    setSelectedId(id);
  };

  /** Put the desk's book back in its place. */
  const shelve = () => {
    if (!selectedId) return;
    hidePage();
    // So it is seen going into its place.
    reveal(selectedId);
    setFlights(sendBack);
    setSelectedId(null);
    setStopId(selectedId);
    focusSlot(selectedId);
    if (reduced) window.scrollTo(0, caseScroll());
  };

  // A new book on the desk: its Read button takes the focus its spine had, and the desk comes into view.
  /** Which desk button Previous/Next was pressed with: the card is a new one for each book. */
  const refocus = useRef<'prev' | 'next' | null>(null);
  useEffect(() => {
    if (!selectedId) return;
    const step = refocus.current;
    refocus.current = null;
    (step ? deskRef.current?.querySelector<HTMLElement>(`[data-step="${step}"]`) : readRef.current)?.focus({ preventScroll: true });
    if (reduced) window.scrollTo(0, deskScroll());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // A book that leaves the library or the shelf (deleted, filtered out, the list shown) leaves the desk too.
  useEffect(() => {
    if (selectedId && (!shown || !byId.has(selectedId))) setSelectedId(null);
    setFlights((all) => (all.some((f) => !shown || !byId.has(f.id)) ? all.filter((f) => shown && byId.has(f.id)) : all));
  }, [byId, selectedId, shown]);

  // Focus stays with the book: one that moved to another group is a new button there. A book that left the
  // shelf (deleted, moved out of this folder) hands it to the one that took its place.
  const focused = useRef<string | null>(null);
  const order = useRef(docs);
  useLayoutEffect(() => {
    const was = order.current;
    order.current = docs;
    if (was === docs) return;
    const inHand = document.activeElement === document.body ? focused.current : null;
    if (inHand && byId.has(inHand)) return focusSlot(inHand);
    const gone = inHand ?? (selectedId && !byId.has(selectedId) && deskRef.current?.contains(document.activeElement) ? selectedId : null);
    const next = gone && docs[Math.min(was.findIndex((d) => d.id === gone), docs.length - 1)];
    if (next) moveTo(next.id);
  }, [docs]);

  // "Look at it on the desk", from a book's menu here or in the list.
  const { deskRequest, setDeskRequest } = library;
  useEffect(() => {
    if (!deskRequest || !shown || !byId.has(deskRequest)) return;
    setDeskRequest(null);
    reveal(deskRequest);
    take(deskRequest);
  }, [deskRequest, byId, shown]);

  // A sideways swipe the browser gave to the page instead still moves the shelf.
  useEffect(() => {
    const el = shelfRef.current;
    if (!el) return;
    const onWheel = createWheelPush(el);
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => el.removeEventListener('wheel', onWheel);
  }, [shown]);

  // A chosen theme brings its books forward; if none of them is in sight, the shelf goes to the first.
  useEffect(() => {
    const view = shelfRef.current?.getBoundingClientRect();
    if (!theme || !chosen || !view) return;
    const forward = [...shelfRef.current!.querySelectorAll<HTMLElement>('.slot[data-step]')];
    const seen = forward.some((el) => {
      const r = el.getBoundingClientRect();
      return r.right > view.left + 20 && r.left < view.right - 20;
    });
    if (!seen && forward[0]) shelfRef.current!.scrollBy({ left: forward[0].getBoundingClientRect().left - view.left - 120, behavior: reduced ? 'auto' : 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, chosen]);

  /* ── Keys ── */
  // The one book that takes Tab; the arrow keys move along the shelf from there.
  const tabStop = stopId && byId.has(stopId) ? stopId : docs[0]?.id ?? null;
  const moveTo = (id: string) => {
    setStopId(id);
    reveal(id);
    focusSlot(id);
  };
  const onShelfKey = (e: React.KeyboardEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.slot')?.dataset.id;
    if (e.key === 'Escape') {
      if (!selectedId) return clear();
      e.preventDefault();
      return shelve();
    }
    if (!id) return;
    const at = docs.findIndex((d) => d.id === id);
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: docs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    // A click or Escape-to-shelve leaves pointer mode on; arrow keys are keyboard use, so show the ring and the note.
    document.documentElement.dataset.input = 'keyboard';
    moveTo(docs[Math.max(0, Math.min(docs.length - 1, to))].id);
  };

  const step = (by: 1 | -1) => {
    const at = docs.findIndex((d) => d.id === selectedId);
    if (at < 0) return;
    const next = docs[(at + by + docs.length) % docs.length];
    reveal(next.id);
    refocus.current = by === 1 ? 'next' : 'prev';
    setStopId(next.id);
    take(next.id);
  };

  /** Opens a book from the desk: its page grows into the reader's, once it has landed. */
  const read = (doc: StoredDocumentMeta, focus?: AnnotationFocus, jump?: ReaderJump) => {
    if (pageRef.current && landed) zoomIntoReader(pageRef.current, Boolean(reduced), () => onOpen(doc, focus, jump));
    else onOpen(doc, focus, jump);
  };
  const readAt = (doc: StoredDocumentMeta, mark: Annotation) => read(doc, undefined, { paragraphIndex: mark.page - 1, markId: mark.id });

  const slotUnder = (e: React.SyntheticEvent) => (e.target as HTMLElement).closest<HTMLElement>('.slot');
  const selectedLook = selected ? looks.get(selected.id)! : null;
  let index = 0;

  return (
    <div
      ref={stageRef}
      className="shelf-stage"
      style={{ '--k': size.k, '--page-h': `${size.page}px` } as React.CSSProperties}
      onPointerMove={follow}
    >
      {/* ── The case ── */}
      <div ref={caseRef} className="case" data-slim={!shown || undefined}>
        <i className="lamp" aria-hidden="true" />
        <div className="case-back" aria-hidden="true">
          <div ref={lightRef} className="light" />
        </div>
        <div className="case-head">
          {title}
          <div ref={zoneRef} className="notezone" />
          <div className="case-tools">
            {tools}
            {shown && more && (
              <span className="case-arrows">
                {([['Back along the shelf', -1, more.left, ChevronLeft], ['Further along the shelf', 1, more.right, ChevronRight]] as const).map(([label, by, can, Icon]) => (
                  <HoverTooltip key={label} label={label}>
                    <button
                      type="button"
                      aria-label={label}
                      disabled={!can}
                      onClick={() => shelfRef.current!.scrollBy({ left: by * shelfRef.current!.clientWidth * 0.6, behavior: reduced ? 'auto' : 'smooth' })}
                    >
                      <Icon />
                    </button>
                  </HoverTooltip>
                ))}
              </span>
            )}
          </div>
        </div>
        {shown && (
          <div
            ref={shelfRef}
            className="shelf"
            role="group"
            aria-label={`${plural(docs.length, 'book')} on the shelf. Arrow keys move along it.`}
            onPointerOver={(e) => {
              const slot = slotUnder(e);
              if (slot) point(slot);
              else clearSoon();
            }}
            onPointerLeave={clearSoon}
            onScroll={() => {
              clear();
              markEdges();
              const el = document.activeElement;
              const slot = el?.closest<HTMLElement>('.slot');
              if (slot && shelfRef.current?.contains(slot) && keyboardFocus(el!)) point(slot);
            }}
            onFocus={(e) => {
              const slot = slotUnder(e);
              if (!slot) return;
              focused.current = slot.dataset.id!;
              setStopId(slot.dataset.id!);
              // A mouse click focuses the button too; only keyboard focus calls up the note.
              if (keyboardFocus(e.target)) point(slot);
            }}
            onBlur={() => {
              focused.current = null;
              clearSoon();
            }}
            onKeyDown={onShelfKey}
            onClick={(e) => {
              const id = slotUnder(e)?.dataset.id;
              // The gap a book left on the shelf is the way back into it.
              if (id === selectedId) shelve();
              else if (id) take(id);
            }}
            onContextMenu={(e) => {
              const slot = slotUnder(e);
              if (!slot) return;
              e.preventDefault();
              clear();
              // Opened from the keyboard, it has no spot of its own and hangs from the book.
              const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : undefined;
              library.setOverlay({ kind: 'bookMenu', docId: slot.dataset.id!, anchor: { el: slot.querySelector('button')!, at } });
            }}
            onDragStart={(e) => {
              const slot = slotUnder(e);
              if (!slot) return;
              startBookDrag(e, slot.dataset.id!);
              const spine = slot.querySelector('.spine');
              if (spine) e.dataTransfer.setDragImage(spine, 20, 40);
              clear();
            }}
          >
            <div className="shades" aria-hidden="true">
              {shades.map(({ id, x, w, h }) => {
                const doc = byId.get(id);
                const forward = away.has(id) || (theme !== null && doc && marksUnder(doc, theme) > 0);
                return doc && <i key={id} data-off={forward || undefined} style={{ left: x + 24, width: w - 24, height: h - 24 }} />;
              })}
            </div>
            <div className="row">
              <i className="board" aria-hidden="true" />
              <i className="edge-board" aria-hidden="true" />
              {typeReady &&
                shelves.map(({ folder, count, runs }) => (
                  <div
                    key={folder?.id ?? 'loose'}
                    className="group"
                    data-folder={folder?.id}
                    {...(onOpenFolder && bookDrop((id) => void library.moveBook(id, folder?.id ?? null)))}
                  >
                    {runs.map((run) => (
                      <div key={run.label} role="list" className="run" data-month={run.label || undefined} aria-label={folder?.name ?? (run.label || undefined)}>
                        {run.docs.map((doc, i) => {
                          const look = looks.get(doc.id)!;
                          return (
                            <Slot
                              key={doc.id}
                              doc={doc}
                              look={look}
                              tabs={tabColors.get(doc.id)!}
                              near={(near ? near.has(doc.id) : index++ < FIRST_NEAR) || away.has(doc.id)}
                              out={away.has(doc.id)}
                              step={theme !== null && marksUnder(doc, theme) > 0}
                              lean={i > 1 && i === run.docs.length - 1 && look.h % 3 === 0}
                              stop={doc.id === tabStop}
                              expanded={doc.id === selectedId}
                            />
                          );
                        })}
                        {run.label && (
                          <span className="month" aria-hidden="true">
                            {run.label}
                          </span>
                        )}
                      </div>
                    ))}
                    {folder && (
                      <button
                        type="button"
                        className="plate"
                        data-opens={folder.id}
                        title={`Open ${folder.name}`}
                        aria-label={`Open the folder ${folder.name}, ${plural(count, 'book')}`}
                        onClick={() => onOpenFolder?.(folder.id)}
                      >
                        <span>{folder.name}</span>
                        <span>{count}</span>
                      </button>
                    )}
                  </div>
                ))}
            </div>
            {blank && <div className="blank">{blank}</div>}
          </div>
        )}
      </div>

      {list}

      {/* ── Under the shelf ── */}
      {shown && stopped && (
        <div className="below">
          <div ref={spotRef} className="spot" data-open={selected ? '' : undefined}>
            <div className="stopped-place" inert={Boolean(selected)}>
              {stopped}
            </div>
            <AnimatePresence>
              {selected && selectedLook && (
                <motion.div
                  key="desk"
                  ref={deskRef}
                  className="desk"
                  data-landed={landed || undefined}
                  exit={{ opacity: 0, transition: { duration: 0.18 } }}
                  role="region"
                  aria-label="On the desk"
                >
                  <div ref={spreadRef} className={`spread ${selectedLook.kind}`} style={clothVars(selectedLook)}>
                    <div className="half" aria-hidden="true">
                      <TitlePage doc={selected} />
                    </div>
                    <div className="half">
                      {landed && <DeskEdge tabs={tabs} onOpen={(mark) => readAt(selected, mark)} />}
                      <div ref={pageRef} className="page right" aria-hidden="true">
                        <DocumentCover doc={selected} />
                      </div>
                    </div>
                  </div>
                  <DeskCard
                    key={selected.id}
                    doc={selected}
                    tabs={tabs}
                    folderName={library.folders.find((f) => f.id === selected.folderId)?.name}
                    folderMenuOpen={library.overlay?.kind === 'folderMenu' && library.overlay.docId === selected.id}
                    readRef={readRef}
                    onOpen={() => read(selected)}
                    onOpenMark={(mark) => readAt(selected, mark)}
                    onOpenFocused={(focus) => read(selected, focus)}
                    onFolderMenu={(el) => library.setOverlay(library.overlay ? null : { kind: 'folderMenu', docId: selected.id, anchor: { el } })}
                    onRename={(name) => library.renameBook(selected.id, name)}
                    onDelete={() => library.setOverlay({ kind: 'deleteBook', docId: selected.id })}
                    onPrev={() => step(-1)}
                    onNext={() => step(1)}
                    onShelve={shelve}
                    canStep={docs.length > 1}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          {tracker}
        </div>
      )}

      {/* ── Books in the air ── */}
      {flights.map((f) => {
        const doc = byId.get(f.id);
        const look = looks.get(f.id);
        return doc && look ? <FlyingBook key={f.id} flight={f} doc={doc} look={look} tabs={tabColors.get(f.id)!} route={route} shelfBook={shelfBook} onLeave={travel} onDone={flightDone} /> : null;
      })}

      {/* ── The hand-drawn line and its note ── */}
      <svg className="pen" aria-hidden="true">
        <path ref={penRef} pathLength="1" />
      </svg>
      <div ref={noteRef} className="shelf-note" aria-hidden="true">
        {note && (
          <>
            {note.words?.note ? <p>{note.words.note}</p> : note.words?.highlight ? <q>{note.words.highlight}</q> : <p>{note.doc.title}</p>}
            <small>
              {(note.words?.note || note.words?.highlight) && <b>{note.doc.title}</b>}
              <span>{whereabouts(note.doc)}</span>
            </small>
          </>
        )}
      </div>
    </div>
  );
};

// Used by the tests, which import them from here.
export { fitSpineTitle, formatBytes, pageParagraphs, progressLabel } from './shelf/shelfLook';
