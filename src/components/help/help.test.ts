import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SCENES } from './scenes';
import { HOME_IDS } from './HomeTutorials';
import { findShortcuts, SHORTCUT_GROUPS } from './shortcutList';
import { createClock, createPlayer, type Scene } from './stage';

/** Every feature of the screenshot guide the cards replaced. */
const OLD_GUIDE_IDS = [
  'shelf', 'reader', 'spread', 'poetry', 'pdfgrid', 'focus', 'tool-select', 'tool-highlight', 'tool-area',
  'tool-underline', 'tool-strikeout', 'tool-pen', 'tool-inkarrow', 'blackout', 'tool-rect', 'tool-ellipse',
  'tool-arrow', 'tool-line', 'tool-bracket', 'tool-note', 'tool-text', 'tool-erase', 'tool-undo',
  'tool-more', 'tool-addnote', 'tool-collapse', 'tool-notes', 'popover', 'overlap', 'terminology', 'ocr',
  'pdftools', 'links', 'shortcuts', 'margin', 'board', 'tagging', 'tracker', 'thememanager', 'find',
  'search', 'markspanel', 'motif', 'export', 'archive', 'classpack'
];

/** Frames by hand: `frame(ms)` moves time on and runs what was waiting. */
function frames() {
  let now = 0;
  let next: ((t: number) => void)[] = [];
  const real = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame, now: performance.now };
  globalThis.requestAnimationFrame = (fn) => next.push(fn);
  globalThis.cancelAnimationFrame = (id) => void delete next[id - 1];
  performance.now = () => now;
  return {
    waiting: () => next.some(Boolean),
    async frame(ms: number) {
      now += ms;
      const fns = next;
      next = [];
      fns.forEach((fn) => fn?.(now));
      await new Promise((r) => setImmediate(r));
    },
    restore() {
      globalThis.requestAnimationFrame = real.raf;
      globalThis.cancelAnimationFrame = real.caf;
      performance.now = real.now;
    }
  };
}

test('the clock stands still out of view, carries on where it was, and leaves nothing behind when stopped', async () => {
  const f = frames();
  try {
    const t = createClock();
    let p = 0;
    let done = false;
    void t.run(100, (e) => (p = e), (x) => x).then(() => (done = true));
    assert.equal(f.waiting(), false, 'nothing runs before the stage is in view');
    t.on = true;
    await f.frame(40);
    assert.equal(p, 0.4);
    t.on = false;
    assert.equal(f.waiting(), false, 'paused: no frame is asked for');
    await f.frame(5000);
    assert.equal(p, 0.4);
    t.on = true;
    await f.frame(40);
    assert.equal(p, 0.8, 'it carries on from the same place');
    await f.frame(5000);
    assert.equal(p, 1);
    assert.ok(done);
    let after = false;
    void t.run(100, () => {}).then(() => (after = true));
    t.stop();
    await f.frame(5000);
    assert.equal(after, false);
    assert.equal(f.waiting(), false);
  } finally {
    f.restore();
  }
});

test('only one demo moves at a time, whether replayed or scrolled to, and a waiting one carries on after', async () => {
  const f = frames();
  const real = { io: globalThis.IntersectionObserver, ro: globalThis.ResizeObserver };
  let see: (entries: { target: unknown; intersectionRatio: number }[]) => void = () => {};
  globalThis.IntersectionObserver = class {
    constructor(cb: typeof see) {
      see = cb;
    }
    observe() {}
    disconnect() {}
  } as never;
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  } as never;
  try {
    const player = createPlayer(false);
    const moved = [0, 0, 0];
    const down = new Set<string>(['data-down']);
    const pressed = { removeAttribute: (n: string) => down.delete(n) };
    const stages = moved.map((_, i) => {
      const el = { style: {}, dataset: {}, toggleAttribute() {}, setAttribute() {}, removeAttribute() {} };
      const root = { querySelector: () => el, querySelectorAll: () => (i === 0 ? [pressed] : []) };
      const stage = { querySelector: () => root } as unknown as HTMLElement;
      const scene = { set() {}, play: (_: unknown, t: ReturnType<typeof createClock>) => t.run(100, () => void moved[i]++) };
      player.add(stage, scene as unknown as Scene);
      return stage;
    });
    /** One frame on; says which demos moved in it. */
    const frame = async () => {
      const was = [...moved];
      await f.frame(20);
      return moved.flatMap((n, i) => (n > was[i] ? [i] : []));
    };
    const all = async (n: number) => {
      const seen: number[][] = [];
      for (let i = 0; i < n; i++) seen.push(await frame());
      return seen;
    };
    see(stages.map((target) => ({ target, intersectionRatio: 1 })));
    assert.deepEqual(await frame(), [0]);
    player.play(stages[1]);
    assert.deepEqual(await frame(), [1], 'a replay holds the one that was moving');
    player.play(stages[0]);
    assert.equal(down.size, 0, 'a press cut short by Replay is let go');
    assert.deepEqual(await frame(), [0]);
    // Scrolled: the first leaves the view, so the next one waiting carries on.
    see([{ target: stages[0], intersectionRatio: 0 }]);
    assert.deepEqual(await frame(), [1]);
    see([{ target: stages[0], intersectionRatio: 1 }]);
    assert.deepEqual(await frame(), [1], 'coming back does not start a second one');
    const rest = await all(30);
    assert.ok(rest.every((m) => m.length <= 1), 'never two at once');
    assert.deepEqual([...new Set(rest.flat())], [1, 0, 2], 'each waiting demo gets its turn');
  } finally {
    globalThis.IntersectionObserver = real.io;
    globalThis.ResizeObserver = real.ro;
    f.restore();
  }
});

const text = (...nodes: React.ReactNode[]) =>
  renderToStaticMarkup(createElement(Fragment, null, ...nodes.map((n, i) => createElement('p', { key: i }, n))))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

test('each card is its own: one id, one name, a description for a screen reader and markup that renders', () => {
  assert.equal(new Set(SCENES.map((s) => s.id)).size, SCENES.length);
  assert.equal(new Set(SCENES.map((s) => s.name)).size, SCENES.length);
  assert.equal(new Set(SCENES.flatMap((s) => s.covers)).size, SCENES.flatMap((s) => s.covers).length, 'a feature has one card');
  for (const s of SCENES) {
    assert.ok(s.alt.length > 80, `${s.id} says what happens`);
    assert.ok(renderToStaticMarkup(createElement(s.View)).length > 200, s.id);
  }
});

/** What the old guide taught about each feature, by the words someone would look for. */
const TAUGHT: Record<string, string[]> = {
  highlight: ['H', 'tab'],
  edits: ['U', 'S', 'underline', 'strike out'],
  selection: ['highlight', 'underline', 'strike out', 'react', 'sticky note', 'tag button', 'terminology colour', 'Settings', 'My Margins Tracker'],
  themes: ['1', '9', 'theme in the toolbar', 'New theme', 'several themes', 'small dot', 'rename', 'recolour', 'delete', 'Settings'],
  scans: ['A', 'figure', 'table', 'scanned page', 'on your own computer', 'whole document', 'Find', 'English', 'clears what was read'],
  handwriting: ['P', 'thickness', 'dashed', 'dotted', 'Freehand arrow', 'Hand', 'size, bold, italic, alignment and colour'],
  shapes: ['Rectangle', 'Ellipse', 'Arrow', 'Line', 'Bracket', 'left or the right', 'thickness', 'dashed'],
  notes: ['N', 'Enter', 'Shift', 'new line', 'three styles', 'theme', 'level with its line', 'lights up its words', 'TXT, EPUB or DOCX', 'title', 'quote', 'hide', 'show'],
  blackout: ['Words', 'Box', 'Freehand', 'scanned page', 'Keep the text underneath', 'searched'],
  undo: ['V', 'E', 'Z', 'Redo', 'resize', 'Delete'],
  collapse: ['C'],
  links: ['Link'],
  board: ['excerpt'],
  shelf: ['spine', 'how far you have read', 'Read', 'folder', 'Drag', 'New folder'],
  pages: ['1', '2', '4', '6', 'arrows', 'swipe', 'Fit page', 'reading size', 'zooms', 'width', 'inserts', 'deletes', 'Text, EPUB and DOCX'],
  focus: ['F', 'T', 'Esc', 'grip', 'edge'],
  poetry: ['couplet', 'underlined', 'rhyme', 'metre'],
  find: ['Enter', 'Shift', 'Esc', 'Search', 'theme', 'note'],
  marks: ['My Margins Tracker', 'Terminologies', 'Trace a motif', 'Save', 'panel', 'kind'],
  export: ['Export PDF', 'Markdown', 'text', 'Commonplace book', 'JSON', 'cited'],
  packs: ['class pack', 'one file', 'no account', 'no internet', 'Add Document', 'last five copies', 'Restore', 'Import', 'JSON']
};
test('nothing the old guide taught about these features is lost', () => {
  for (const s of SCENES) {
    const said = text(s.name, s.what, s.how, ...(s.more ?? []));
    for (const word of TAUGHT[s.id]) assert.match(said, new RegExp(`\\b${word}\\b`, 'i'), `${s.id}: ${word}`);
  }
});

test('every feature of the old guide has a card, or is the shortcut list', () => {
  const covered = SCENES.flatMap((s) => s.covers);
  const old = OLD_GUIDE_IDS;
  assert.deepEqual(old.filter((id) => id !== 'shortcuts' && !covered.includes(id)), []);
  assert.deepEqual(covered.filter((id) => !old.includes(id)), [], 'and no card claims one that never was');
});

test('the cards on My Collections are cards of the tutorials page', () => {
  assert.equal(SCENES.filter((s) => HOME_IDS.includes(s.id)).length, 3);
});

test('a shortcut is found by its key, by what it does, and by another word for it', () => {
  const found = (query: string) => findShortcuts(query).flatMap((g) => g.rows.map((r) => r.does));
  assert.ok(found('h').some((d) => d.startsWith('Highlight')));
  assert.equal(found('h').length, 1, 'one letter looks for that key only');
  assert.ok(found('eraser').some((d) => d.startsWith('Erase')));
  assert.ok(found('search').some((d) => d.startsWith('Find words')));
  assert.deepEqual(found('zzzz'), []);
  assert.equal(found('').length, SHORTCUT_GROUPS.flatMap((g) => g.rows).length);
});
