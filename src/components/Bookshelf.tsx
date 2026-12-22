/**
 * The library as a bookshelf.
 *
 * Every stored document stands on one shelf as a spine: thickness follows its length, colour and
 * height are fixed per book (hashed from its id, so a book keeps its look between visits), and a
 * ribbon peeks out of any book that carries marks. Pointing at a spine, or tabbing to it, lifts
 * it and writes its name above the shelf. Choosing it pulls it out of its slot (the gap stays), carries
 * it down to the desk and opens it at its first page; there it can be read, renamed, deleted, or put
 * back, and it travels back into its slot.
 *
 * The books of a folder stand together, with a plate on the plank that names the folder and opens it; the
 * loose books come after them. When sorted by recency, gold bookends divide the loose books by month. A
 * book can be dragged onto a folder's group, or out of it onto the loose ones; right-clicking one opens
 * its menu.
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight, Folder } from './icons';
import type { AnnotationFocus, ReaderJump, UserSettings } from '../types';
import type { Annotation } from './pdf/annotationModel';
import type { Library } from '../hooks/useLibrary';
import { type StoredDocumentMeta } from '../utils/documentStorage';
import type { ShelfGroup } from '../utils/library';
import { plural } from '../utils/plural';
import {
  Pose,
  Flight,
  DESK_TILT,
  SWAP_DELAY,
  SCROLL_KEYS,
  keyboardFocus,
  pageScroller,
  FlyingBook,
  zoomIntoReader
} from './shelf/shelfMotion';
import {
  DocumentCover,
  spineLook,
  stageScale,
  progressLabel,
  clothVars,
  monthLabel,
  ShelfItem,
  SpineFace,
  Doodle
} from './shelf/shelfLook';
import { DeskCard } from './shelf/DeskCard';
import { DeskEdge, useBookTabs } from './shelf/DeskTabs';
import { HoverTooltip } from './HoverTooltip';
import { bookDrop, startBookDrag } from './home/bookDrag';

interface BookshelfProps {
  /** Heading over the shelf, with the number of books; none in a folder, whose page is already named. */
  title?: string;
  /** What stands on the shelf, left to right (see `shelfGroups`). */
  groups: ShelfGroup[];
  /** Bookends by month between the loose books. */
  byMonth: boolean;
  settings: Pick<UserSettings, 'activeThemes' | 'terminologyColor'>;
  library: Library;
  onOpen: (doc: StoredDocumentMeta, focus?: AnnotationFocus, jump?: ReaderJump) => void;
  /** Opens a folder from its plate. Absent on a folder's own shelf, where loose books are its books. */
  onOpenFolder?: (id: string) => void;
}

/** A folder's narrowest group (its plate must stay readable), and the space after each group. */
const GROUP_MIN = 104;
const GROUP_GAP = 20;

const EXPO = [0.16, 1, 0.3, 1] as const;
/** Ease-in-out cubic, the flight's own curve: no overshoot. */
const IN_OUT = [0.65, 0, 0.35, 1] as const;
/** Seconds the desk takes to open: it is fully open as the book lands (pull + arc + land). */
const DESK_OPEN = 1.0;

export const Bookshelf: React.FC<BookshelfProps> = ({ title, groups, byMonth, settings, library, onOpen, onOpenFolder }) => {
  /** Every book in shelf order: what the arrow keys and Previous/Next walk along. */
  const docs = useMemo(() => groups.flatMap((g) => g.docs), [groups]);
  const reduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const deskRef = useRef<HTMLDivElement>(null);
  const deskBookRef = useRef<HTMLDivElement>(null);
  const readRef = useRef<HTMLButtonElement>(null);
  const spineRefs = useRef(new Map<string, HTMLButtonElement>());
  /** Where each book in the air was last drawn, so a new flight can start from there. */
  const poses = useRef(new Map<string, Pose>());
  const flightKey = useRef(0);
  /** Counts shelf scrolls and stage resizes, so a book in the air knows when to re-measure its target. */
  const layoutEpoch = useRef(0);
  const restTimer = useRef(0);
  /** Which desk button Previous/Next was pressed with, to focus again once the card remounts. */
  const refocus = useRef<'prev' | 'next' | null>(null);
  /** Stops the page scroll that follows a book, if one is running. */
  const stopPageScroll = useRef<(() => void) | null>(null);

  const [pointed, setPointed] = useState<string | null>(null);
  /** The caption's place in the band between the shelf's title and its arrows, and the pointed spine's centre. */
  const [caption, setCaption] = useState({ x: 0, left: 0, width: 0 });
  const headRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  /** The spine that has focus, by book: focus follows the book when it moves to another group. */
  const focused = useRef<string | null>(null);
  /** Which way the shelf has more books, when it does not fit. */
  const [more, setMore] = useState<{ left: boolean; right: boolean } | null>(null);
  /** Where the pointer arrow sits: just above the lifted book's top edge, never inside the caption band. */
  const [pointerTop, setPointerTop] = useState(0);
  /** The book whose details are on the desk. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** The book lying open on the desk (it has finished its flight). */
  const [landedId, setLandedId] = useState<string | null>(null);
  const [flights, setFlights] = useState<Flight[]>([]);
  /** 'swap' when Previous/Next changed the book on an open desk. */
  const [entry, setEntry] = useState<'enter' | 'swap'>('enter');
  const [stopId, setStopId] = useState<string | null>(null);
  const [k, setK] = useState(1);
  const look = useCallback((doc: StoredDocumentMeta) => spineLook(doc, k), [k]);

  const shelves = useMemo(
    () =>
      groups.map(({ folder, docs }) => {
        const items: ShelfItem[] = [];
        let lastMonth = '';
        for (const doc of docs) {
          const month = byMonth && !folder ? monthLabel(doc.updatedAt) : '';
          if (month !== lastMonth) items.push({ kind: 'bookend', key: `end-${(lastMonth = month)}`, label: month });
          items.push({ kind: 'book', doc });
        }
        return { folder, items };
      }),
    [groups, byMonth]
  );

  // The shelf's width at scale 1: spines, 2px gaps, bookends (30px + 3px margins), folder groups.
  const span = useMemo(
    () =>
      shelves.reduce((sum, { folder, items }) => {
        const width = items.reduce((w, it) => w + (it.kind === 'book' ? spineLook(it.doc).width : 36) + 2, 0);
        return sum + (folder ? Math.max(GROUP_MIN, width) + GROUP_GAP : width);
      }, -2),
    [shelves]
  );

  /** Fade whichever end of the shelf has more books beyond it (set directly: it changes on every scroll). */
  const markEdges = useCallback(() => {
    const row = scrollerRef.current;
    if (!row) return;
    const left = row.scrollLeft > 1;
    const right = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
    row.toggleAttribute('data-more-l', left);
    row.toggleAttribute('data-more-r', right);
    setMore((was) => (!left && !right ? null : was?.left === left && was.right === right ? was : { left, right }));
  }, []);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const row = scrollerRef.current;
    if (!stage || !row) return;
    const fit = () => {
      layoutEpoch.current++;
      const pad = parseFloat(getComputedStyle(row).paddingLeft) * 2;
      setK(stageScale(stage.clientWidth, pad, span, window.innerHeight));
      markEdges();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    ro.observe(row);
    window.addEventListener('resize', fit);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [markEdges, span]);

  const byId = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);
  const selected = selectedId ? byId.get(selectedId) ?? null : null;
  const tabs = useBookTabs(selected ?? undefined, settings);
  const selectedIndex = selected ? docs.findIndex((d) => d.id === selected.id) : -1;
  const flying = new Set(flights.map((f) => f.id));
  const isOut = (id: string) => id === selectedId || flying.has(id);
  const pointedDoc = pointed && !isOut(pointed) ? byId.get(pointed) ?? null : null;

  // A book that leaves the library (deleted, filtered out) leaves the desk too.
  useEffect(() => {
    if (selectedId && !byId.has(selectedId)) setSelectedId(null);
    if (pointed && !byId.has(pointed)) setPointed(null);
    if (landedId && !byId.has(landedId)) setLandedId(null);
    // A book deleted mid-flight takes its flight (and its last drawn pose) with it.
    setFlights((fs) => (fs.some((f) => !byId.has(f.id)) ? fs.filter((f) => byId.has(f.id)) : fs));
    for (const id of poses.current.keys()) if (!byId.has(id)) poses.current.delete(id);
  }, [byId, selectedId, pointed, landedId]);

  // Focus stays with the book: one that moved to another group is a new button there. A book that left the
  // shelf (deleted, moved out of this folder) hands it to the one that took its place.
  const order = useRef(docs);
  useLayoutEffect(() => {
    const was = order.current;
    order.current = docs;
    if (was === docs) return;
    const inHand = document.activeElement === document.body ? focused.current : null;
    if (inHand && byId.has(inHand)) return spineRefs.current.get(inHand)?.focus({ preventScroll: true });
    const gone = inHand ?? (selectedId && !byId.has(selectedId) && deskRef.current?.contains(document.activeElement) ? selectedId : null);
    const next = gone && docs[Math.min(was.findIndex((d) => d.id === gone), docs.length - 1)];
    if (next) focusSpine(next.id);
  }, [docs]);

  // "Look at it on the desk", from a book's menu here or in the list.
  const { deskRequest, setDeskRequest } = library;
  useEffect(() => {
    if (!deskRequest || !byId.has(deskRequest)) return;
    setDeskRequest(null);
    take(deskRequest);
  }, [deskRequest, byId]);

  // The one spine that takes Tab; the arrow keys move along the shelf from there.
  const tabStop = stopId && byId.has(stopId) ? stopId : docs[0]?.id ?? null;

  const placeCaption = useCallback((id: string) => {
    const el = spineRefs.current.get(id);
    const row = scrollerRef.current;
    const stage = stageRef.current;
    if (!el || !row || !stage) return;
    const box = stage.getBoundingClientRect();
    const x = el.getBoundingClientRect().left + el.offsetWidth / 2 - box.left;
    const from = (headRef.current?.offsetWidth ?? 0) + 24;
    const to = box.width - (toolsRef.current?.offsetWidth ?? 0) - 16;
    const width = Math.min(460, to - from);
    setCaption({ x, width, left: Math.max(from + width / 2, Math.min(x, to - width / 2)) });
    // The spine stands on the row's floor, 30px up (the plates' room). 20px lift, 26px of arrow, a little
    // air; never up into the caption band (it ends 54px down).
    setPointerTop(Math.max(56, row.offsetTop + row.clientHeight - 30 - el.offsetHeight - 52));
  }, []);

  const point = (id: string) => {
    window.clearTimeout(restTimer.current);
    setPointed(id);
    placeCaption(id);
  };

  /** Nothing under the pointer: back to rest, unless a spine holds visible keyboard focus. */
  const rest = () => {
    window.clearTimeout(restTimer.current);
    const el = document.activeElement;
    const id = [...spineRefs.current].find(([, s]) => s === el)?.[0];
    if (id && el && keyboardFocus(el)) point(id);
    else setPointed(null);
  };
  // The 2px gaps between spines would flicker the caption; a short grace lets the next spine take over.
  const restSoon = () => {
    window.clearTimeout(restTimer.current);
    restTimer.current = window.setTimeout(rest, 90);
  };
  useEffect(() => () => window.clearTimeout(restTimer.current), []);

  /* Poses in stage coordinates, so page scroll during a flight moves both ends together. */
  const centreOf = (el: Element) => {
    const r = el.getBoundingClientRect();
    const s = stageRef.current!.getBoundingClientRect();
    return { x: r.left + r.width / 2 - s.left, y: r.top + r.height / 2 - s.top };
  };
  const slotPose = (id: string): Pose | null => {
    const el = spineRefs.current.get(id);
    return el && stageRef.current ? { ...centreOf(el), s: 1, ry: 0, rz: 0, leaf: 0 } : null;
  };
  const deskPose = (id: string): Pose | null => {
    const el = deskBookRef.current;
    const doc = byId.get(id);
    if (!el || !doc || !stageRef.current) return null;
    return { ...centreOf(el), s: el.offsetHeight / look(doc).height, ry: -90, rz: DESK_TILT, leaf: 0 };
  };
  const target = (f: Flight) => (f.to === 'desk' ? deskPose(f.id) : slotPose(f.id));

  const fly = (id: string, to: Flight['to'], fast: boolean, delay = 0) => {
    const inAir = flying.has(id) ? poses.current.get(id) : undefined;
    const atDesk = to === 'shelf' && !inAir ? deskPose(id) : null;
    const from = inAir ?? (atDesk ? { ...atDesk, leaf: -180 } : slotPose(id));
    if (!from) return;
    const flight: Flight = { key: ++flightKey.current, id, to, from, fromSlot: !inAir && to === 'desk', fast, delay };
    setFlights((fs) => [...fs.filter((f) => f.id !== id), flight]);
  };

  const landed = (f: Flight) => {
    setFlights((fs) => fs.filter((x) => x.key !== f.key));
    if (f.to === 'desk') setLandedId(f.id);
  };

  /** Take a book off the shelf and lay it open on the desk. */
  const take = (id: string) => {
    if (id === selectedId) return;
    const prev = selectedId;
    setEntry(prev ? 'swap' : 'enter');
    if (!reduced) {
      // The static book hands over to the flight at the same pose; hide it now, since an exiting desk
      // keeps rendering its last props.
      if (prev) {
        fly(prev, 'shelf', true);
        if (deskBookRef.current) deskBookRef.current.style.visibility = 'hidden';
      }
      fly(id, 'desk', Boolean(prev), prev ? SWAP_DELAY : 0);
    }
    setSelectedId(id);
    setLandedId(reduced ? id : null);
  };

  /** Put the desk's book back in its slot. */
  const shelve = () => {
    const id = selectedId;
    if (!id) return;
    if (!reduced) {
      fly(id, 'shelf', false);
      if (deskBookRef.current) deskBookRef.current.style.visibility = 'hidden';
    }
    // Back up to the shelf while the book travels, so it is seen going into its slot.
    const slot = spineRefs.current.get(id);
    bringIntoView(slot?.closest('.shelf-unit') ?? slot, 1.1);
    setSelectedId(null);
    setLandedId(null);
    spineRefs.current.get(id)?.focus({ preventScroll: true });
  };

  /**
   * Ease the page so `el` sits in view with a 24px margin, below the phone's sticky header; an element
   * taller than the view aligns its top. Nothing happens if it is already in view. It runs on motion's
   * clock with the desk's own curve, so the scroll and the desk's height move as one; the reader's
   * wheel, touch, a scrolling key or a pointer press (scrollbar included) stops it.
   */
  const bringIntoView = (el: Element | null | undefined, seconds: number) => {
    stopPageScroll.current?.();
    if (!el) return;
    const scroller = pageScroller(el);
    const view = scroller === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const bar = document.querySelector('header');
    const barH = bar && bar.getClientRects().length && getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0;
    const top = view.top + barH + 24;
    const bottom = view.bottom - 24;
    const r = el.getBoundingClientRect();
    const by = r.height > bottom - top || r.top < top ? r.top - top : Math.max(0, r.bottom - bottom);
    if (Math.abs(by) < 1) return;
    const from = scroller.scrollTop;
    if (reduced) {
      scroller.scrollTop = from + by;
      return;
    }
    // Only input that arrives after the tween starts may stop it: the keydown or click that started it
    // is still bubbling to window when these listeners go on.
    const started = performance.now();
    const onKey = (e: KeyboardEvent) => {
      if (e.timeStamp >= started && SCROLL_KEYS.has(e.key)) stop();
    };
    const onPointer = (e: PointerEvent) => {
      if (e.timeStamp >= started) stop();
    };
    const stop = () => {
      controls.stop();
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
      stopPageScroll.current = null;
    };
    const controls = animate(from, from + by, {
      duration: seconds,
      ease: IN_OUT,
      onUpdate: (v) => {
        scroller.scrollTop = v;
      },
      onComplete: stop
    });
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    stopPageScroll.current = stop;
  };
  useEffect(() => () => stopPageScroll.current?.(), []);

  // Opening the desk: focus its Read button (the spine it came from is now a gap) and scroll with the
  // opening desk, so the book lands on screen. Previous/Next keeps the desk in view the same way.
  useEffect(() => {
    if (!selectedId) return;
    if (entry === 'enter') readRef.current?.focus({ preventScroll: true });
    bringIntoView(deskRef.current?.querySelector('.shelf-desk'), entry === 'enter' ? DESK_OPEN : 0.6);
    // Runs once per book and entry, not on every render (bringIntoView is recreated each render).
  }, [selectedId, entry]);

  const focusSpine = (id: string) => {
    setStopId(id);
    const el = spineRefs.current.get(id);
    el?.focus();
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  };

  const onShelfKey = (e: React.KeyboardEvent, id: string) => {
    const at = docs.findIndex((d) => d.id === id);
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = Math.min(docs.length - 1, at + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = Math.max(0, at - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = docs.length - 1;
    else if (e.key === 'Escape' && selectedId) {
      e.preventDefault();
      shelve();
      return;
    }
    if (next >= 0) {
      e.preventDefault();
      // A click or Escape-to-shelve leaves pointer mode on; arrow keys are keyboard use, so show the ring and caption.
      document.documentElement.dataset.input = 'keyboard';
      focusSpine(docs[next].id);
    }
  };

  const step = (by: 1 | -1) => {
    if (selectedIndex < 0 || docs.length === 0) return;
    const next = docs[(selectedIndex + by + docs.length) % docs.length];
    // Scroll the shelf sideways to its slot before measuring it, but never the page: the reader stays at the desk.
    const el = spineRefs.current.get(next.id);
    const row = scrollerRef.current;
    if (el && row) row.scrollLeft += el.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - el.offsetWidth) / 2;
    refocus.current = by === 1 ? 'next' : 'prev';
    take(next.id);
    setStopId(next.id);
  };

  // The desk card remounts per book (its fade is keyed on the id), which drops focus to the body;
  // put it back on the button that was pressed so Escape and the arrows keep working.
  useEffect(() => {
    const which = refocus.current;
    refocus.current = null;
    if (which) deskRef.current?.querySelector<HTMLButtonElement>(`[data-step="${which}"]`)?.focus({ preventScroll: true });
  }, [selectedId]);

  const selectedLook = selected ? look(selected) : null;

  const spine = (doc: StoredDocumentMeta) => {
    const bookLook = look(doc);
    const onDesk = doc.id === selectedId;
    return (
      <div key={doc.id} role="listitem" className="shelf-item">
        <button
          ref={(el) => {
            if (el) spineRefs.current.set(doc.id, el);
            else spineRefs.current.delete(doc.id);
          }}
          type="button"
          className="shelf-spine"
          draggable
          data-out={isOut(doc.id) || undefined}
          data-lifted={pointed === doc.id || undefined}
          tabIndex={doc.id === tabStop ? 0 : -1}
          aria-label={`${doc.title}, ${doc.format}, ${plural(doc.annotationCount, 'mark')}, ${plural(doc.wordCount, 'word')}`}
          aria-expanded={onDesk}
          aria-controls={selectedId ? 'shelf-desk' : undefined}
          onPointerEnter={() => point(doc.id)}
          onPointerLeave={restSoon}
          onFocus={(e) => {
            focused.current = doc.id;
            setStopId(doc.id);
            // A mouse click focuses the button too; only keyboard focus keeps a caption up.
            if (keyboardFocus(e.currentTarget)) point(doc.id);
          }}
          onBlur={() => {
            focused.current = null;
            setPointed((p) => (p === doc.id ? null : p));
          }}
          onKeyDown={(e) => onShelfKey(e, doc.id)}
          onClick={() => (onDesk ? shelve() : take(doc.id))}
          onContextMenu={(e) => {
            e.preventDefault();
            // Opened from the keyboard, it has no spot of its own and hangs from the spine.
            const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : undefined;
            library.setOverlay({ kind: 'bookMenu', docId: doc.id, anchor: { el: e.currentTarget, at } });
          }}
          onDragStart={(e) => {
            startBookDrag(e, doc.id);
            setPointed(null);
          }}
          style={{ width: bookLook.width, height: bookLook.height, ...clothVars(bookLook) }}
        >
          <SpineFace doc={doc} look={bookLook} />
        </button>
      </div>
    );
  };
  /** Opens a book from the desk: its page grows into the reader's, once it has landed. */
  const read = (doc: StoredDocumentMeta, focus?: AnnotationFocus, jump?: ReaderJump) => {
    const book = deskBookRef.current;
    if (book && landedId === doc.id) zoomIntoReader(book, Boolean(reduced), () => onOpen(doc, focus, jump));
    else onOpen(doc, focus, jump);
  };
  const readAt = (doc: StoredDocumentMeta, mark: Annotation) => read(doc, undefined, { paragraphIndex: mark.page - 1, markId: mark.id });
  const scrollShelf = (by: 1 | -1) => {
    const row = scrollerRef.current;
    row?.scrollBy({ left: by * row.clientWidth * 0.7, behavior: reduced ? 'auto' : 'smooth' });
  };

  return (
    <div ref={stageRef} className="shelf-stage" style={{ '--shelf-k': k } as React.CSSProperties}>
      {/* ── The shelf ── */}
      <div className="shelf-room">
        {title && (
          <div ref={headRef} className="shelf-stage-head sec-head">
            <h2 className="title-hand sec-title">{title}</h2>
            <span className="sec-count">{docs.length.toLocaleString()}</span>
          </div>
        )}
        {more && (
          <div ref={toolsRef} className="shelf-stage-tools">
            <HoverTooltip label="Back along the shelf">
              <button type="button" className="icon-btn" aria-label="Scroll the shelf left" disabled={!more.left} onClick={() => scrollShelf(-1)}>
                <ChevronLeft />
              </button>
            </HoverTooltip>
            <HoverTooltip label="Further along the shelf">
              <button type="button" className="icon-btn" aria-label="Scroll the shelf right" disabled={!more.right} onClick={() => scrollShelf(1)}>
                <ChevronRight />
              </button>
            </HoverTooltip>
          </div>
        )}
        {/* Hover / focus caption, in the band above the tallest book; the arrow points down to it. */}
        <div
          aria-hidden="true"
          className="shelf-caption"
          data-show={pointedDoc ? '' : undefined}
          style={{ left: caption.left, width: caption.width }}
        >
          {pointedDoc && (
            <>
              <p className="font-handwriting text-[26px] leading-tight truncate">{pointedDoc.title}</p>
              <p className="shelf-label truncate">
                {pointedDoc.format} · {plural(pointedDoc.annotationCount, 'mark')} ·{' '}
                {plural(pointedDoc.wordCount, 'word')}
                {progressLabel(pointedDoc) && ` · ${progressLabel(pointedDoc)}`}
              </p>
            </>
          )}
        </div>
        <Doodle
          viewBox="0 0 15 22"
          d="M7.5 1.5c-.6 5 .5 11 0 18M3.5 15.5c1.6 1.4 2.8 2.8 4 4.3 1.1-1.6 2.3-3 3.9-4.4"
          className="shelf-pointer"
          show={Boolean(pointedDoc)}
          style={{ left: caption.x - 7.5, top: pointerTop }}
        />

        {/* The shelf hugs its books (up to the stage width) and hangs centred, plank and all. */}
        <div className="shelf-unit">
        <div
          ref={scrollerRef}
          role="group"
          aria-label={`${plural(docs.length, 'book')} on the shelf. Arrow keys move along it.`}
          className="shelf-row no-scrollbar"
          onScroll={() => {
            layoutEpoch.current++;
            markEdges();
            if (pointed) placeCaption(pointed);
          }}
          onPointerLeave={rest}
        >
          {shelves.map(({ folder, items }) => (
            <div
              key={folder?.id ?? 'loose'}
              className="shelf-group"
              data-folder={folder?.id}
              {...(onOpenFolder && bookDrop((id) => void library.moveBook(id, folder?.id ?? null)))}
            >
              <div role="list" className="contents" aria-label={folder?.name ?? (shelves.length > 1 ? 'Books without a folder' : undefined)}>
                {items.map((item) =>
                  item.kind === 'book' ? (
                    spine(item.doc)
                  ) : (
                    <span key={item.key} aria-hidden="true" className="shelf-bookend">
                      {item.label}
                    </span>
                  )
                )}
              </div>
              {folder && (
                <button
                  type="button"
                  className="shelf-plate"
                  data-opens={folder.id}
                  title={`Open ${folder.name}`}
                  aria-label={`Open the folder ${folder.name}, ${plural(items.length, 'book')}`}
                  onClick={() => onOpenFolder?.(folder.id)}
                >
                  <Folder />
                  <span>{folder.name}</span>
                  <span>{items.length}</span>
                </button>
              )}
            </div>
          ))}
        </div>

        {/* The plank, with its two brackets. */}
        <div aria-hidden="true" className="shelf-plank">
          <span className="shelf-bracket left-[6%]" />
          <span className="shelf-bracket right-[6%] -scale-x-100" />
        </div>
        </div>
      </div>

      {/* ── Books in the air ── */}
      {flights.map((f) => {
        const doc = byId.get(f.id);
        return doc ? (
          <FlyingBook
            key={f.key}
            flight={f}
            doc={doc}
            look={look(doc)}
            target={target}
            poses={poses.current}
            layout={layoutEpoch}
            onDone={landed}
          />
        ) : null;
      })}

      {/* ── The desk ── */}
      <AnimatePresence initial={false}>
        {selected && selectedLook && (
          <motion.div
            key="desk"
            id="shelf-desk"
            // The desk's space opens with an eased height, so the page below slides rather than jumps
            // (a clip reveal left the page to snap). It finishes opening as the book lands
            // (pull 300 + arc 550 + land 150 = 1.0s); the desk's content is top-aligned and never
            // moves, so the flight's target holds still while the space grows.
            initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            // Shelving: the desk folds from the moment the cover has shut (0.3s), done at 1.4s with
            // the book; the slow start of the curve lets the book lift clear before the edge rises.
            exit={
              reduced
                ? { opacity: 0, transition: { duration: 0.25, ease: 'easeOut' } }
                : { height: 0, opacity: 0, transition: { duration: 1.1, ease: IN_OUT, delay: 0.3 } }
            }
            transition={
              reduced
                ? { height: { duration: 0 }, opacity: { duration: 0.25, ease: 'easeOut' } }
                : { height: { duration: DESK_OPEN, ease: IN_OUT }, opacity: { duration: 0.5, ease: 'easeOut' } }
            }
            className="overflow-hidden"
          >
            <div ref={deskRef} className="px-2 pt-3 pb-[62px]">
              <div className="shelf-desk mx-auto max-w-5xl">
                <div className="desk-grid">
                <div className="desk-cols">
                  {/* The book, lying open at its first page. */}
                  <div className="desk-stand">
                    <motion.div
                      key={selected.id}
                      initial={entry === 'swap' || reduced ? { opacity: 0 } : false}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.36, ease: 'easeOut' }}
                      className="shelf-desk-spread"
                      style={{ '--cloth': selectedLook.base } as React.CSSProperties}
                    >
                      <div
                        ref={deskBookRef}
                        className="shelf-desk-book"
                        style={{ visibility: landedId === selected.id ? undefined : 'hidden' }}
                      >
                        {landedId === selected.id && <DeskEdge tabs={tabs} onOpen={(mark) => readAt(selected, mark)} />}
                        <span className="contents" aria-hidden="true">
                          <DocumentCover doc={selected} className="rounded-[3px]" />
                          <span className="shelf-endpaper shelf-desk-endpaper" />
                        </span>
                        {/* The bookmark ribbon lies down the gutter as far as the reader has got;
                            mounted on landing so it unrolls once the book is open. */}
                        {landedId === selected.id && (selected.progressPercent ?? 0) > 0 && (
                          <span
                            aria-hidden="true"
                            className="shelf-bookmark"
                            style={{ '--read': `${selected.progressPercent}%` } as React.CSSProperties}
                          />
                        )}
                      </div>
                    </motion.div>
                  </div>

                  <motion.div
                    key={selected.id}
                    className="desk-note"
                    initial={reduced || entry === 'swap' ? { opacity: 0 } : { opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={
                      reduced || entry === 'swap' ? { duration: 0.36, ease: 'easeOut' } : { duration: 0.9, ease: EXPO, delay: 0.26 }
                    }
                  >
                    <DeskCard
                      doc={selected}
                      tabs={tabs}
                      folderName={library.folders.find((f) => f.id === selected.folderId)?.name}
                      folderMenuOpen={library.overlay?.kind === 'folderMenu' && library.overlay.docId === selected.id}
                      readRef={readRef}
                      onOpen={() => read(selected)}
                      onOpenMark={(mark) => readAt(selected, mark)}
                      onOpenFocused={(focus) => read(selected, focus)}
                      onFolderMenu={(el) =>
                        library.setOverlay(library.overlay ? null : { kind: 'folderMenu', docId: selected.id, anchor: { el } })
                      }
                      onRename={(name) => library.renameBook(selected.id, name)}
                      onDelete={() => library.setOverlay({ kind: 'deleteBook', docId: selected.id })}
                      onPrev={() => step(-1)}
                      onNext={() => step(1)}
                      onShelve={shelve}
                      canStep={docs.length > 1}
                    />
                  </motion.div>
                </div>
                </div>
                <span aria-hidden="true" className="shelf-desk-leg left-[4%]" />
                <span aria-hidden="true" className="shelf-desk-leg right-[4%]" />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};


// Used by Tutorial and the tests, which import them from here.
export { CLOTHS, fitSpineTitle, formatBytes, monogram, pageParagraphs, progressLabel } from './shelf/shelfLook';
