import test from 'node:test';
import assert from 'node:assert/strict';
import type { Annotation } from '../components/pdf/annotationModel';
import { farTabs, firstWords, hasTab, lineTabs, mergeRuns, placeTabs, tabMarks, tabThemes, tabThemesOf, tabWhere, tabWords, themeTabs, type TabLook } from './paperTabs';

const look: TabLook = {
  themes: [
    { id: 'a', name: 'Grief', color: '#111111' },
    { id: 'b', name: 'Sea', color: '#222222' }
  ],
  terminologyColor: '#0ea5e9',
  unit: 'Page'
};
let n = 0;
const mark = (page: number, y: number, themeIds: string[] = ['a'], more: Partial<Annotation> = {}): Annotation =>
  ({ id: `m${++n}`, page, kind: 'highlight', color: '#333333', themeIds, rects: [{ x: 0, y, w: 0.1, h: 0.02 }], quote: 'some words', createdAt: '', ...more }) as Annotation;

test('a black-out and an untagged stroke get no tab; an untagged passage does', () => {
  assert.equal(hasTab(mark(1, 0, [], { blackout: true })), false);
  assert.equal(hasTab(mark(1, 0, [], { kind: 'ink', quote: undefined })), false);
  assert.equal(hasTab(mark(1, 0, ['a'], { kind: 'ink', quote: undefined })), true);
  assert.equal(hasTab(mark(1, 0, [])), true);
});

test('tabs run in reading order, whatever order the marks were made in', () => {
  const [late, early, first] = [mark(3, 0.1), mark(2, 0.8), mark(2, 0.2)];
  assert.deepEqual(tabMarks([late, early, first]), [first, early, late]);
});

test('every theme of a mark is named: terminology first, a deleted one as Untitled, none as Untagged', () => {
  assert.deepEqual(tabThemes(mark(1, 0, ['b', 'a']), look).map((t) => [t.name, t.cut]), [['Sea', 1], ['Grief', 0]]);
  assert.deepEqual(tabThemes(mark(1, 0, ['gone'], { isTerminology: true }), look).map((t) => t.name), ['Terminology', 'Untitled']);
  assert.deepEqual(tabThemes(mark(1, 0, []), look), [{ name: 'Untagged', color: '#333333', cut: 0 }]);
  assert.deepEqual(tabThemesOf([mark(1, 0, ['a']), mark(2, 0, ['a', 'b'])], look).map((t) => t.name), ['Grief', 'Sea']);
});

test('placed tabs keep their order, never overlap and stay on the edge', () => {
  const tabs = [10, 11, 12, 195, 196].map((y) => ({ y, marks: [mark(1, y)] }));
  const placed = placeTabs(tabs, 200, 18);
  assert.deepEqual(placed.map((t) => t.marks[0].id), tabs.map((t) => t.marks[0].id));
  placed.forEach((t, i) => i && assert.ok(t.y - placed[i - 1].y >= 22, `${t.y} after ${placed[i - 1].y}`));
  assert.ok(placed[0].y >= 0 && placed[4].y <= 182);
  assert.equal(placed[0].y, 10, 'one with room stays level with its line');
});

test('too many for the edge: the last slot holds the rest, and no mark is lost', () => {
  const tabs = Array.from({ length: 20 }, (_, i) => ({ y: i * 5, marks: [mark(1, i)] }));
  const placed = placeTabs(tabs, 100, 16);
  assert.equal(placed.length, 5);
  assert.equal(placed[4].more, true);
  assert.equal(placed.flatMap((t) => t.marks).length, 20);
});

test('neighbours share a tab only when the edge is too full, and only under one theme', () => {
  const marks = [mark(1, 0, ['a']), mark(1, 0.1, ['a']), mark(2, 0, ['b']), mark(3, 0, ['a'])];
  assert.equal(mergeRuns(marks, 4).length, 4);
  assert.deepEqual(mergeRuns(marks, 3).map((r) => r.length), [2, 1, 1]);
  assert.equal(lineTabs(marks, () => 0, 60, 16).length, 3);
  assert.deepEqual(themeTabs(marks).map((t) => [t.y, t.marks.length]), [[14, 3], [30, 1]]);
});

test('far tabs: the marks nearest the open pair are the ones shown', () => {
  const themes = ['a', 'b'];
  const marks = Array.from({ length: 40 }, (_, i) => mark(i + 1, 0, [themes[i % 2]]));
  const before = farTabs(marks, true, 0, 600, 16);
  const after = farTabs(marks, false, 0, 600, 16);
  assert.equal(before.length, 12);
  assert.equal(before[0].more, true);
  assert.equal(before[11].marks[0].page, 40);
  assert.equal(after[0].marks[0].page, 1);
  assert.equal(after[11].more, true);
  assert.equal(before.flatMap((t) => t.marks).length, 40);
  assert.deepEqual(farTabs([], true, 0, 600, 16), []);
});

test('what a tab says', () => {
  assert.equal(tabWhere([mark(4, 0)], 'Page'), 'Page 4');
  assert.equal(tabWhere([mark(4, 0), mark(9, 0)], 'Paragraph'), 'Paragraphs 4–9, 2 marks');
  assert.equal(firstWords('one two, three four', 2), 'one two…');
  assert.equal(firstWords('one two', 2), 'one two');
});

test('a mark whose words are blacked out keeps its tab and says so instead of the words', () => {
  const covered = mark(1, 0, [], { quote: undefined, wordsHidden: true });
  assert.equal(hasTab(covered), true);
  assert.equal(tabWords(covered), 'Hidden by a black-out');
  assert.equal(tabWords({ ...covered, text: 'my note' }), 'my note');
});
