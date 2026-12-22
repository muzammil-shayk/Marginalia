/** Marks in three books: pick a theme and its marks come together; trace a word and the passages do. */
import React from 'react';
import { MotifPath } from '../../icons';
import { plural } from '../../../utils/plural';
import { Flag, hue, THEMES, type ThemeId } from '../parts';
import { clamp01, mix, outCubic, q, qq, spotIn, type, type Clock, type Scene } from '../stage';

/** Text, or a marked run. A `*` before a word is the traced one. */
type Run = string | { t: ThemeId; words: string };
const BOOKS: { title: string; runs: Run[] }[] = [
  { title: 'Moby-Dick', runs: ['Yes, as every one knows, ', { t: 'like', words: 'meditation and water are wedded for ever' }, '. … ', { t: 'ask', words: 'Why did the old Persians hold the *sea holy?' }] },
  { title: 'The Awakening', runs: [{ t: 'like', words: 'The voice of the *sea is seductive' }, '; never ceasing, whispering, clamoring, murmuring, ', { t: 'key', words: 'inviting the soul to wander' }, ' for a spell…'] },
  { title: 'Dover Beach', runs: [{ t: 'like', words: 'The *Sea of Faith' }, ' was once, too, at the full, and round earth’s shore ', { t: 'key', words: 'lay like the folds of a bright girdle furled' }, '.'] }
];
const THEME: ThemeId = 'like';
const WORD = 'sea';
/** What each of the two lists holds: the words, and the book they came from. */
const LISTS = {
  theme: BOOKS.map((b) => ({ from: b.title, words: b.runs.filter((r) => typeof r !== 'string' && r.t === THEME).map((r) => (r as { words: string }).words)[0] })),
  motif: BOOKS.map((b) => ({ from: b.title, words: b.runs.map((r) => (typeof r === 'string' ? r : r.words)).find((w) => w.includes('*'))! }))
};
type List = keyof typeof LISTS;
const Words: React.FC<{ children: string }> = ({ children }) => {
  const [before, rest] = children.split('*');
  if (rest === undefined) return <>{before}</>;
  const word = rest.split(' ')[0];
  return (
    <>
      {before}
      <span className="hc-traced">{word}</span>
      {rest.slice(word.length)}
    </>
  );
};

const rows = (el: HTMLElement, list: List) => qq(el, `[data-list=${list}] .hc-got`);
/** Where a row starts: on its own words, in its book. */
const source = (el: HTMLElement, list: List, i: number) => q(qq(el, '.hc-extract')[i], list === 'theme' ? `[data-t=${THEME}]` : '.hc-traced');
function bring(el: HTMLElement, list: List, i: number, e: number) {
  const row = rows(el, list)[i];
  const words = q(row, 'q');
  const [x, y] = spotIn(el, source(el, list, i), 0, 0);
  const [a, b] = spotIn(el, row, 0, 0);
  words.style.transform = `translate(${mix(x - a - words.offsetLeft, 0, e)}px, ${mix(y - b - words.offsetTop, 0, e)}px)`;
  words.style.opacity = String(clamp01(e * 5));
  q(row, 'small').style.opacity = String(clamp01(e * 4 - 3));
}
const list = (el: HTMLElement, name: List, e: number) => {
  q(el, `[data-list=${name}]`).style.opacity = String(e);
};
/** The marks that are not asked for go quiet, 0 to 1. */
const quiet = (el: HTMLElement, all: number, theme: number) =>
  qq(el, '.hc-extract [data-t]').forEach((m) => m.style.setProperty('--a', String(1 - 0.72 * (m.dataset.t === THEME ? theme : all))));
const trace = (el: HTMLElement, e: number) => qq(el, '.hc-extract .hc-traced').forEach((w) => w.style.setProperty('--a', String(e)));

async function gather(el: HTMLElement, t: Clock, name: List) {
  rows(el, name).forEach((_, i) => bring(el, name, i, 0));
  void t.run(300, (e) => list(el, name, e));
  await Promise.all(
    BOOKS.map(async (_, i) => {
      await t.wait(120 + i * 170);
      await t.run(900, (e) => bring(el, name, i, e));
    })
  );
}

export const marks: Scene = {
  id: 'marks',
  covers: ['markspanel', 'tracker', 'motif'],
  name: 'All your marks',
  what: 'Bring together what you marked in every book under one theme, or follow a single word through all of them.',
  how: (
    <>
      <MotifPath />
      Open My Margins Tracker from the sidebar and choose a theme, or choose Trace a motif and type the words to follow.
    </>
  ),
  more: [
    'Click a mark in the tracker to open its book there, or step through a book’s marks one after another. Terminologies have a list of their own.',
    'A motif looks in the text itself, so it finds passages you never marked. Give it several words, such as moon, crescent, lunar; plurals are found too.',
    'Save a motif to trace it again, or save what it found as a Markdown file.',
    'In an open book, the marks panel lists every mark in it by theme. Search it, or show only one kind, such as highlights.'
  ],
  alt: 'Passages from Moby-Dick, The Awakening and Dover Beach, each with marks in several colours. Metaphors is chosen, and the orange mark in each book lifts out into one list. Then the word “sea” is typed into Trace a motif: it lights up in all three books, and those passages gather in the list instead.',
  height: 470,
  View: () => (
    <>
      <div className="hc-bar hc-sources">
        {(['key', 'ask', 'like'] as const).map((t) => (
          <span key={t} className="hc-chip" data-theme={t}>
            <Flag t={t} />
            {THEMES[t].name}
          </span>
        ))}
        <span className="hc-gap" />
        <span className="hc-motif">
          <MotifPath />
          <span data-type="" />
          <i />
          <em>Trace a motif</em>
        </span>
      </div>
      <div className="hc-desk">
        <div className="hc-extracts">
          {BOOKS.map((b) => (
            <div key={b.title} className="hc-extract">
              <small>{b.title}</small>
              <p>
                {b.runs.map((r, i) =>
                  typeof r === 'string' ? (
                    r
                  ) : (
                    <span key={i} className="hc-full" data-t={r.t} style={hue(r.t)}>
                      <Words>{r.words}</Words>
                    </span>
                  )
                )}
              </p>
            </div>
          ))}
        </div>
        <div className="hc-lists">
          {(Object.keys(LISTS) as List[]).map((name) => (
            <div key={name} data-list={name} style={hue(THEME)}>
              <h4>
                {name === 'theme' ? <Flag t={THEME} /> : <MotifPath />}
                <b className="title-hand">{name === 'theme' ? THEMES[THEME].name : WORD}</b>
                <span>
                  {plural(LISTS[name].length, name === 'theme' ? 'mark' : 'passage')} in {plural(BOOKS.length, name === 'theme' ? 'book' : 'document')}
                </span>
              </h4>
              {LISTS[name].map((r) => (
                <div key={r.from} className="hc-got">
                  <q>
                    <Words>{r.words}</Words>
                  </q>
                  <small>{r.from}</small>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  ),
  set(el, done) {
    qq(el, '[data-theme]').forEach((c) => c.toggleAttribute('data-active', done && c.dataset.theme === THEME));
    q(el, '[data-type]').textContent = '';
    q(el, '.hc-motif').removeAttribute('data-active');
    quiet(el, +done, 0);
    trace(el, 0);
    list(el, 'theme', +done);
    list(el, 'motif', 0);
    BOOKS.forEach((_, i) => bring(el, 'theme', i, +done));
    BOOKS.forEach((_, i) => bring(el, 'motif', i, 0));
  },
  async play(el, t, ptr) {
    const chip = q(el, `[data-theme=${THEME}]`);
    const field = q(el, '.hc-motif');
    ptr.at(q(el, '.hc-lists'), 0.7, 0.3);
    ptr.show(true);
    await t.wait(1300);
    await ptr.move(700, chip);
    await ptr.press(chip);
    chip.setAttribute('data-active', '');
    void t.run(400, (e) => quiet(el, e, 0));
    await gather(el, t, 'theme');
    await t.wait(1700);
    await ptr.move(650, field, 0.4, 0.6);
    await ptr.press();
    field.setAttribute('data-active', '');
    ptr.show(false);
    await t.wait(250);
    await type(t, q(el, '[data-type]'), WORD, 160);
    await t.wait(300);
    chip.removeAttribute('data-active');
    await t.run(340, (e) => {
      list(el, 'theme', 1 - e);
      quiet(el, 1, e);
      trace(el, e);
    }, outCubic);
    await t.wait(250);
    await gather(el, t, 'motif');
  }
};
