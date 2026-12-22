/** The same word twice: every place it stands in one play, then everywhere in the library. */
import React from 'react';
import { ChevronDown, ChevronUp, FileText, Search } from '../../icons';
import { MOD } from '../shortcutList';
import { Flag, Key, type ThemeId } from '../parts';
import { keyAway, openPop, outCubic, pressKey, q, qq, setPop, type, type Scene } from '../stage';

const WORD = 'moon';
const Hit = () => <span className="hc-hit">{WORD}</span>;
/** `at` splits the quote round the word. */
const RESULTS: { head: string; rows: { t?: ThemeId; at: [string, string]; from: string }[] }[] = [
  {
    head: 'Marks',
    rows: [
      { t: 'like', at: ['And then the ', ', like to a silver bow'], from: 'A Midsummer Night’s Dream' },
      { t: 'ask', at: ['With how sad steps, O ', ', thou climb’st the skies'], from: 'Astrophil and Stella' }
    ]
  },
  {
    head: 'In the text',
    rows: [
      { at: ['On the hill-top above me sat the rising ', ''], from: 'Jane Eyre' },
      { at: ['The ', ' was full and broad in the dark blue starless sky'], from: 'The Woman in White' }
    ]
  }
];
const hits = (el: HTMLElement) => qq(el, '.hc-dream .hc-hit');
/** Which match Find stands on; -1 for none yet, null for no search. */
function current(el: HTMLElement, i: number | null) {
  hits(el).forEach((h, k) => {
    h.toggleAttribute('data-on', i !== null);
    h.toggleAttribute('data-now', k === i);
  });
  q(el, '[data-found]').textContent = i === null || i < 0 ? '' : `${i + 1} of ${hits(el).length}`;
}
const findBar = (el: HTMLElement, e: number) => {
  const bar = q(el, '.hc-findbar');
  bar.style.opacity = String(e);
  bar.style.transform = `translateY(${-100 * (1 - e)}%)`;
};
const row = (r: HTMLElement, e: number) => {
  r.style.opacity = String(e);
  r.style.transform = `translateY(${8 * (1 - e)}px)`;
};

export const find: Scene = {
  id: 'find',
  covers: ['find', 'search'],
  name: 'Find and search',
  what: 'Find a word in the book you are reading, or look for it across every book, mark and note you have.',
  how: (
    <>
      <Search />
      Press <kbd>{MOD}F</kbd> to find words in the open book. Choose Search in the sidebar to look everywhere.
    </>
  ),
  more: [
    <>
      <kbd>Enter</kbd> goes to the next match, <kbd>Shift</kbd> <kbd>Enter</kbd> to the one before, and <kbd>Esc</kbd> closes Find.
    </>,
    'Find can match capitals, accents or whole words only.',
    'Search looks through every document, and every mark, note, theme and term. Click a result to open its book.',
    'A scanned page can be searched once its text has been read.'
  ],
  alt: 'In A Midsummer Night’s Dream, Find opens and “moon” is typed. Its three places on the page light up, and Enter steps from the first to the third. Then Search opens, the same word is typed, and it lists two marks and two more books that have it.',
  height: 480,
  View: () => (
    <>
      <div className="hc-bar">
        <span className="hc-title title-hand">A Midsummer Night’s Dream</span>
        <Key k={`${MOD}F`} name="find" />
        <Key k="Enter" />
        <span className="hc-pill" data-open="">
          <Search />
          Search
        </span>
      </div>
      <div className="hc-desk">
        <div className="hc-dream">
          <b>Theseus</b>
          <p>Now, fair Hippolyta, our nuptial hour</p>
          <p>Draws on apace; four happy days bring in</p>
          <p>
            Another <Hit />; but, O, methinks, how slow
          </p>
          <p>
            This old <Hit /> wanes!
          </p>
          <b>Hippolyta</b>
          <p>Four days will quickly steep themselves in night;</p>
          <p>Four nights will quickly dream away the time;</p>
          <p>
            And then the <Hit />, like to a silver bow
          </p>
          <p>New-bent in heaven, shall behold the night</p>
          <p>Of our solemnities.</p>
        </div>
        <div className="hc-findbar">
          <span>
            <Search />
            <span data-type="find" />
            <i />
            <small data-found="" />
          </span>
          <ChevronUp />
          <ChevronDown />
        </div>
        <div className="hc-dim" />
      </div>
      <div className="hc-pop hc-search">
        <div className="hc-query">
          <Search />
          <span data-type="search" />
          <i />
          <em>Search marks, themes, terminology and text…</em>
        </div>
        {RESULTS.map((g) => (
          <section key={g.head}>
            <h5 data-result="">
              {g.head} · {g.rows.length}
            </h5>
            {g.rows.map((r) => (
              <div key={r.from} className="hc-result" data-result="">
                {r.t ? <Flag t={r.t} /> : <FileText />}
                <span>
                  {r.at[0]}
                  <strong>{WORD}</strong>
                  {r.at[1]}
                </span>
                <small>{r.from}</small>
              </div>
            ))}
          </section>
        ))}
      </div>
    </>
  ),
  set(el, done) {
    qq(el, '.hc-key').forEach(keyAway);
    q(el, '[data-open]').toggleAttribute('data-active', done);
    q(el, '[data-type=find]').textContent = '';
    q(el, '[data-type=search]').textContent = done ? WORD : '';
    current(el, done ? 2 : null);
    findBar(el, 0);
    q(el, '.hc-dim').style.opacity = String(+done);
    setPop(q(el, '.hc-search'), done);
    qq(el, '[data-result]').forEach((r) => row(r, +done));
  },
  async play(el, t, ptr) {
    const [open, pop] = [q(el, '[data-open]'), q(el, '.hc-search')];
    const [findKey, enter] = [q(el, '[data-key=find]'), q(el, '[data-key=Enter]')];
    await t.wait(1000);
    await pressKey(t, findKey);
    await t.run(280, (e) => findBar(el, e), outCubic);
    keyAway(findKey);
    await t.wait(250);
    await type(t, q(el, '[data-type=find]'), WORD, 130);
    current(el, 0);
    await t.wait(900);
    for (const i of [1, 2]) {
      await pressKey(t, enter);
      current(el, i);
      await t.wait(650);
    }
    keyAway(enter);
    await t.wait(350);
    ptr.at(q(el, '.hc-dream'), 0.9, 0.8);
    ptr.show(true);
    await t.wait(250);
    await ptr.move(700, open);
    await ptr.press(open);
    open.setAttribute('data-active', '');
    void t.run(250, (e) => findBar(el, 1 - e));
    void t.run(250, (e) => (q(el, '.hc-dim').style.opacity = String(e)));
    void openPop(t, pop);
    ptr.show(false);
    await t.wait(500);
    await type(t, q(el, '[data-type=search]'), WORD, 130);
    await t.wait(200);
    await Promise.all(
      qq(el, '[data-result]').map(async (r, i) => {
        await t.wait(1 + i * 110);
        await t.run(340, (e) => row(r, e), outCubic);
      })
    );
  }
};
