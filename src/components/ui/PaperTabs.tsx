/**
 * Paper tabs down one edge of a page or book (which and where: `utils/paperTabs`). Resting on one
 * names its themes, its page and its first words; choosing it opens that mark; "+N" lists the rest.
 * One Tab stop per edge, the arrow keys move along it.
 */

import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Annotation } from '../pdf/annotationModel';
import { farTabs, firstWords, lineTabs, placeTabs, tabThemes, tabThemesOf, tabWhere, tabWords, type PaperTab, type TabLook } from '../../utils/paperTabs';
import { plural } from '../../utils/plural';
import { appRoot } from './Dialog';
import { PopMenu } from './PopMenu';
import { ThemeFlag } from './ThemeFlag';

/** A mark in a list of tabs: flag, themes, page and words. */
const TabRow: React.FC<{ mark: Annotation; look: TabLook; onOpen: (mark: Annotation) => void; inMenu?: boolean }> = ({ mark, look, onOpen, inMenu }) => {
  const themes = tabThemes(mark, look);
  return (
    <button type="button" role={inMenu ? 'menuitem' : undefined} className="tab-row" onClick={() => onOpen(mark)}>
      <ThemeFlag color={themes[0].color} cut={themes[0].cut} />
      <span>{themes.map((t) => t.name).join(', ')}</span>
      <span>
        {look.unit === 'Page' ? 'p.' : 'para.'} {mark.page}
      </span>
      <span lang="">{tabWords(mark)}</span>
    </button>
  );
};

/** Marks as rows of tabs, in the order given: behind a "+N", or wherever a book's tabs are listed. */
export const TabList: React.FC<{ marks: Annotation[]; look: TabLook; onOpen: (mark: Annotation) => void; inMenu?: boolean }> = ({ marks, ...rest }) =>
  marks.map((m) => <TabRow key={m.id} mark={m} {...rest} />);

const Tip: React.FC<{ el: HTMLElement; side: 'l' | 'r'; tab: PaperTab; look: TabLook }> = ({ el, side, tab, look }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tip = ref.current!;
    const r = el.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    // Beyond the tab, away from the page; back over the page when the window ends first.
    const right = side === 'r' && r.right + 4 + width <= window.innerWidth - 8;
    const left = right ? r.right + 4 : side === 'l' && r.left - width - 4 < 8 ? r.right + 4 : r.left - width - 4;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, Math.min(r.top + r.height / 2 - height / 2, window.innerHeight - height - 8))}px`;
  });
  return createPortal(
    <div ref={ref} role="tooltip" className="tab-tip">
      {tab.more ? (
        plural(tab.marks.length, 'more mark')
      ) : (
        <>
          {tabThemesOf(tab.marks, look).map((t) => (
            <b key={t.name}>
              <ThemeFlag color={t.color} cut={t.cut} />
              {t.name}
            </b>
          ))}
          <span>{tabWhere(tab.marks, look.unit)}</span>
          <em lang="">{firstWords(tabWords(tab.marks[0]), 9)}</em>
        </>
      )}
    </div>,
    appRoot()
  );
};

/** The mark opened from the keyboard: its tab may be redrawn on another edge, and focus goes with it. */
let followed: string | null = null;

export interface PaperTabsProps {
  /** Unplaced: they are kept in order and apart here. */
  tabs: PaperTab[];
  look: TabLook;
  /** The edge's height, a tab's height, and how far it stands out. */
  H: number;
  h: number;
  out: number;
  side?: 'l' | 'r';
  label: string;
  /** The mark just opened: its tab stands out a little further. */
  lit?: string | null;
  onOpen: (mark: Annotation) => void;
  style?: React.CSSProperties;
}

export const PaperTabs: React.FC<PaperTabsProps> = memo(function PaperTabs({ tabs, look, H, h, out, side = 'r', label, lit, onOpen, style }) {
  const placed = useMemo(() => placeTabs(tabs, H, h), [tabs, H, h]);
  const [stop, setStop] = useState(0);
  const [tip, setTip] = useState<{ el: HTMLElement; at: number } | null>(null);
  const [more, setMore] = useState<{ el: HTMLElement; slot: number } | null>(null);
  const timer = useRef(0);
  const show = (el: HTMLElement, at: number, wait: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setTip({ el, at }), wait);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setTip(null);
  };
  useLayoutEffect(() => () => window.clearTimeout(timer.current), []);
  const edge = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!followed || document.activeElement !== document.body) return;
    const i = placed.findIndex((t) => t.marks.some((m) => m.id === followed));
    if (i < 0) return;
    followed = null;
    setStop(i);
    edge.current?.querySelectorAll<HTMLElement>('.edge-tab')[i]?.focus({ preventScroll: true });
  }, [placed]);
  if (!placed.length) return null;
  const at = Math.min(stop, placed.length - 1);

  return (
    <div
      ref={edge}
      className="edge"
      role="group"
      aria-label={label}
      style={style}
      onKeyDown={(e) => {
        const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        const all = [...e.currentTarget.querySelectorAll<HTMLElement>('.edge-tab')];
        const from = all.indexOf(e.target as HTMLElement);
        if (!step || from < 0) return;
        // Not a page turn.
        e.preventDefault();
        e.stopPropagation();
        document.documentElement.dataset.input = 'keyboard';
        const to = (from + step + all.length) % all.length;
        setStop(to);
        all[to].focus({ preventScroll: true });
        all[to].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }}
    >
      {placed.map((tab, i) => {
        const [first] = tab.marks;
        const { color, cut } = tabThemes(first, look)[0];
        const name = tab.more
          ? plural(tab.marks.length, 'more mark')
          : `${tabThemesOf(tab.marks, look).map((t) => t.name).join(' and ')}, ${tabWhere(tab.marks, look.unit).toLowerCase()}: ${firstWords(tabWords(first), 7)}`;
        return (
          <button
            key={`${tab.more ? 'more' : ''}${first.id}`}
            type="button"
            className="edge-tab"
            data-side={side}
            data-cut={tab.more ? undefined : cut === 'term' ? cut : cut % 5}
            data-more={tab.more}
            data-lit={(lit && tab.marks.some((m) => m.id === lit)) || undefined}
            data-open={(tab.more && more?.slot === i) || undefined}
            tabIndex={i === at ? 0 : -1}
            aria-label={name}
            aria-haspopup={tab.more ? 'menu' : undefined}
            style={{ top: tab.y, '--h': `${h}px`, '--out': `${tab.more ? Math.max(out, 26) : tab.far ? Math.round(out / 2) : out}px`, '--c': color } as React.CSSProperties}
            // A press must not move the text selection or start a drawing on the page behind.
            onPointerDown={(e) => {
              e.stopPropagation();
              hide();
            }}
            onPointerEnter={(e) => e.pointerType !== 'touch' && show(e.currentTarget, i, 40)}
            onPointerLeave={hide}
            onFocus={(e) => {
              setStop(i);
              if (document.documentElement.dataset.input === 'keyboard') show(e.currentTarget, i, 0);
            }}
            onBlur={hide}
            onClick={(e) => {
              e.stopPropagation();
              hide();
              if (tab.more) setMore(more ? null : { el: e.currentTarget, slot: i });
              else {
                followed = e.detail === 0 ? first.id : null;
                onOpen(first);
              }
            }}
          >
            <i />
            {tab.more && <b>+{tab.marks.length}</b>}
          </button>
        );
      })}
      {tip && placed[tip.at] && !more && <Tip el={tip.el} side={side} tab={placed[tip.at]} look={look} />}
      {more && placed[more.slot]?.more && (
        <PopMenu anchor={more} label="More marks" onClose={() => setMore(null)}>
          <div className="pop-head">{plural(placed[more.slot].marks.length, 'more mark')}</div>
          <TabList
            marks={placed[more.slot].marks}
            look={look}
            inMenu
            onOpen={(a) => {
              setMore(null);
              onOpen(a);
            }}
          />
        </PopMenu>
      )}
    </div>
  );
});

/**
 * An open book's two edges: the pair's own tabs level with their lines, those of the pages before and
 * after standing out less. It goes beside the book, not in it, so a turning leaf never carries them;
 * inside `.book-edges` they slip in under the pages while one turns.
 */
export const BookEdges: React.FC<
  Pick<PaperTabsProps, 'look' | 'lit' | 'onOpen'> & {
    /** In reading order. */
    marks: Annotation[];
    /** Where a mark is: its page, and how far down it, 0 to 1. */
    at: (mark: Annotation) => { page: number; y: number };
    /** The left page's number, and the boxes of the pages open. */
    first: number;
    boxes: { top: number; height: number }[];
  }
> = ({ marks, at, first, boxes, ...rest }) => {
  const sides = useMemo(
    () =>
      boxes.map(({ height: H }, i) => {
        const near = lineTabs(marks.filter((a) => at(a).page === first + i), (a) => at(a).y * H - 2, H, 16);
        return [...near, ...farTabs(marks.filter((a) => (i ? at(a).page > first + 1 : at(a).page < first)), i === 0, near.length, H, 16)];
      }),
    [marks, at, first, boxes]
  );
  return boxes.map((box, i) => (
    <PaperTabs
      key={i}
      tabs={sides[i]}
      H={box.height}
      h={16}
      out={20}
      side={i ? 'r' : 'l'}
      label={i ? `Tabs on page ${first + 1} and after` : `Tabs on page ${first} and before`}
      style={{ top: box.top, bottom: 'auto', height: box.height, '--tuck': i ? '-30px' : '30px' } as React.CSSProperties}
      {...rest}
    />
  ));
};
