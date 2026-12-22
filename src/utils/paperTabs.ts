/**
 * Paper tabs: which marks stand out of a page's edge, and where. Shared by the PDF pages, the text
 * reader and the open book on the shelf's desk (drawn by `ui/PaperTabs`). Pure, so it is tested.
 *
 * Every mark filed under a theme, marked as terminology, or holding words gets a tab. Black-outs
 * never do, nor do plain strokes and shapes filed under nothing: they are corrections, not places.
 */

import { annotationBounds, isBlackout, type Annotation } from '../components/pdf/annotationModel';
import { WORDS_HIDDEN } from '../components/pdf/export/redaction';
import { isAreaHighlight } from './areaMark';
import { plural } from './plural';

export interface TabTheme {
  name: string;
  color: string;
  /** Which of the flag cuts it wears (`ui/ThemeFlag`). */
  cut: number | 'term';
}

/** What names and colours the tabs, and what a mark's `page` counts. */
export interface TabLook {
  themes: { id: string; name: string; color: string }[];
  terminologyColor: string;
  unit: 'Page' | 'Paragraph';
}

export interface PaperTab {
  /** From the top of the edge, in px. */
  y: number;
  marks: Annotation[];
  /** On pages not in view: it stands out half as far. */
  far?: true;
  /** The marks there was no room for, as "+N". */
  more?: true;
}

export const hasTab = (a: Annotation): boolean =>
  !isBlackout(a) && Boolean(a.themeIds?.length || a.isTerminology || a.quote?.trim() || a.wordsHidden || a.text?.trim() || isAreaHighlight(a));

/** The marks that get a tab, in reading order. */
export const tabMarks = (marks: Annotation[]): Annotation[] =>
  marks.filter(hasTab).sort((a, b) => a.page - b.page || (annotationBounds(a)?.y ?? 0) - (annotationBounds(b)?.y ?? 0));

/** Everything a mark is filed under, main theme first; its own colour when that is nothing. */
export function tabThemes(a: Annotation, look: TabLook): TabTheme[] {
  const out: TabTheme[] = a.isTerminology ? [{ name: 'Terminology', color: look.terminologyColor, cut: 'term' }] : [];
  for (const id of a.themeIds ?? []) {
    const at = look.themes.findIndex((t) => t.id === id);
    out.push(at < 0 ? { name: 'Untitled', color: '#9a9a9a', cut: 0 } : { name: look.themes[at].name, color: look.themes[at].color, cut: at });
  }
  return out.length ? out : [{ name: 'Untagged', color: a.color, cut: 0 }];
}

const mainKey = (a: Annotation) => (a.isTerminology ? 'term' : (a.themeIds?.[0] ?? ''));

/** Marks by their main theme, in the order each theme is first met. */
export function byMainTheme(marks: Annotation[]): Annotation[][] {
  const groups = new Map<string, Annotation[]>();
  for (const a of marks) groups.set(mainKey(a), [...(groups.get(mainKey(a)) ?? []), a]);
  return [...groups.values()];
}

/** One group per mark; more than `max`, and neighbours under the same main theme share one. */
export function mergeRuns(marks: Annotation[], max: number): Annotation[][] {
  if (marks.length <= max) return marks.map((a) => [a]);
  const runs: Annotation[][] = [];
  for (const a of marks) {
    const last = runs[runs.length - 1];
    if (last && mainKey(last[0]) === mainKey(a)) last.push(a);
    else runs.push([a]);
  }
  return runs;
}

/** How many tabs `h` tall fit an edge `H` tall. */
const room = (H: number, h: number, gap: number) => Math.max(1, Math.floor((H + gap) / (h + gap)));

/** One tab per mark, each at its line; sharing when the page holds more of them than fit. */
export const lineTabs = (marks: Annotation[], yOf: (a: Annotation) => number, H: number, h: number, gap = 4): PaperTab[] =>
  mergeRuns(marks, room(H, h, gap)).map((run) => ({ y: yOf(run[0]), marks: run }));

/** Small pages: one tab per theme, down from the top corner. */
export const themeTabs = (marks: Annotation[], step = 16): PaperTab[] => byMainTheme(marks).map((run, i) => ({ y: 14 + i * step, marks: run }));

/**
 * The open book's marks on pages before (`left`) or after the pair, spread evenly down the edge
 * beside the `near` tabs of the page itself: at most 12, the ones furthest off gathered in a "+N".
 */
export function farTabs(marks: Annotation[], left: boolean, near: number, H: number, h: number): PaperTab[] {
  const cap = Math.max(1, Math.min(12, Math.floor(H / (h + 5)) - near - 1));
  const runs = mergeRuns(marks, cap);
  const over = runs.length - cap + 1;
  const tabs: Omit<PaperTab, 'y'>[] =
    runs.length <= cap
      ? runs.map((run) => ({ marks: run }))
      : left
        ? [{ marks: runs.slice(0, over).flat(), more: true }, ...runs.slice(over).map((run) => ({ marks: run }))]
        : [...runs.slice(0, cap - 1).map((run) => ({ marks: run })), { marks: runs.slice(cap - 1).flat(), more: true }];
  return tabs.map((t, i) => ({ ...t, far: true, y: ((i + 0.5) * H) / tabs.length - h / 2 }));
}

/** Tabs in order and apart, each as near its line as it can be; those past the last slot become "+N". */
export function placeTabs(tabs: PaperTab[], H: number, h: number, gap = 4): PaperTab[] {
  const cap = room(H, h, gap);
  const sorted = [...tabs].sort((a, b) => a.y - b.y);
  const slots = (sorted.length > cap ? sorted.slice(0, cap - 1) : sorted).map((t) => ({ ...t }));
  if (sorted.length > cap) slots.push({ y: H, marks: sorted.slice(cap - 1).flatMap((t) => t.marks), more: true });
  let floor = 0;
  for (const s of slots) {
    s.y = Math.max(floor, s.y);
    floor = s.y + h + gap;
  }
  let ceil = H - h;
  for (let i = slots.length - 1; i >= 0; i--) {
    slots[i].y = Math.max(0, Math.min(ceil, slots[i].y));
    ceil = slots[i].y - h - gap;
  }
  return slots;
}

const KINDS: Partial<Record<Annotation['kind'], string>> = { ink: 'Pen stroke', rect: 'Rectangle', ellipse: 'Ellipse', arrow: 'Arrow', line: 'Line', bracket: 'Bracket', note: 'Note', text: 'Text box' };

/** The words a mark stands for: the passage, else what the reader wrote, else what it is. */
export const tabWords = (a: Annotation): string =>
  (a.quote?.trim() || a.text?.trim() || (a.wordsHidden && WORDS_HIDDEN) || (isAreaHighlight(a) ? 'Area highlight' : (KINDS[a.kind] ?? 'Mark'))).replace(/\s+/g, ' ');

/** The first `n` words, with an ellipsis when there were more. */
export function firstWords(text: string, n: number): string {
  const words = text.split(' ');
  return words.length > n ? `${words.slice(0, n).join(' ').replace(/[,;:.]$/, '')}…` : text;
}

/** "Page 4", "Page 4, 2 marks", "Pages 4–9, 3 marks". */
export function tabWhere(marks: Annotation[], unit: TabLook['unit']): string {
  const from = marks[0].page;
  const to = marks[marks.length - 1].page;
  return `${from === to ? `${unit} ${from}` : `${unit}s ${from}–${to}`}${marks.length > 1 ? `, ${plural(marks.length, 'mark')}` : ''}`;
}

/** Everything the marks behind one tab are filed under, no theme twice. */
export function tabThemesOf(marks: Annotation[], look: TabLook): TabTheme[] {
  const seen = new Map<string, TabTheme>();
  for (const t of marks.flatMap((a) => tabThemes(a, look))) if (!seen.has(t.name)) seen.set(t.name, t);
  return [...seen.values()];
}
