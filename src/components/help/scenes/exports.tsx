/** Three marks from far apart in one book are set, one after another, on a finished page. */
import React from 'react';
import { Download } from '../../icons';
import { hue, THEMES, type ThemeId } from '../parts';
import { closePop, openPop, outCubic, placePop, q, qq, setPop, type Clock, type Scene } from '../stage';

const BOOK = 'A Vindication of the Rights of Woman';
/** In the order of the book. `[before, marked, after]`. */
const MARKS: { page: number; t: ThemeId; text: [string, string, string] }[] = [
  { page: 52, t: 'key', text: ['… ', 'Strengthen the female mind by enlarging it, and there will be an end to blind obedience', '; but as blind obedience is ever sought for by power…'] },
  { page: 134, t: 'key', text: ['', 'I do not wish them to have power over men; but over themselves.', ' It is not empire, but equality, they should contend for…'] },
  { page: 293, t: 'ask', text: ['It is vain to expect virtue from women till they are, ', 'in some degree, independent of men', '; nay, it is vain to expect that strength of natural affection…'] }
];
const mark = (el: HTMLElement, i: number) => qq(el, '.hc-strip')[i];
const parts = (el: HTMLElement) => qq(el, '.hc-book-page [data-set]');
const line = (x: HTMLElement, e: number) => {
  x.style.opacity = String(e);
  x.style.setProperty('--wipe', `${100 * (1 - e)}%`);
};
const sheet = (el: HTMLElement, e: number) => {
  const s = q(el, '.hc-book-page');
  s.style.transform = `translateY(${104 * (1 - e)}%)`;
};
/** The heading, then each theme with its quotations: every line is wiped on, as its own mark lights. */
async function write(el: HTMLElement, t: Clock) {
  for (const x of parts(el)) {
    const from = x.dataset.set ? mark(el, Number(x.dataset.set)) : null;
    from?.setAttribute('data-lit', '');
    await t.run(from ? 760 : 380, (e) => line(x, e));
    await t.wait(from ? 260 : 60);
    from?.removeAttribute('data-lit');
  }
}

export const exports_: Scene = {
  id: 'export',
  covers: ['export'],
  name: 'Export',
  what: 'Turn the marks scattered through a book into a page of quotations, sorted by theme and already cited, ready for an essay.',
  how: (
    <>
      <Download />
      Choose Export above the page, then Commonplace book, and save it as Markdown or text, or copy it.
    </>
  ),
  more: [
    'Export PDF saves a copy of the PDF with your marks in it, as annotations other PDF readers can show.',
    'Full record saves every mark with its place, theme, colour, note and dates, as Markdown or JSON.',
    'Your notes are written under the quotations they belong to.',
    'In TXT, EPUB and DOCX books, the Export tab can save all your marks or just one theme.'
  ],
  alt: 'Three pieces of A Vindication of the Rights of Woman, from pages 52, 134 and 293, each with a passage marked. Export is opened and the Commonplace book is chosen. A clean page slides up, and one at a time the three quotations are written on it under the themes Key Concepts and Questions, each with its title and page number.',
  height: 490,
  View: () => (
    <>
      <div className="hc-bar">
        <span className="hc-title title-hand">{BOOK}</span>
        <span className="hc-pill" data-open="">
          <Download />
          Export
        </span>
      </div>
      <div className="hc-desk">
        <div className="hc-strips">
          {MARKS.map((m) => (
            <div key={m.page} className="hc-strip" style={hue(m.t)}>
              <small>{m.page}</small>
              <p>
                {m.text[0]}
                <span className="hc-mk">{m.text[1]}</span>
                {m.text[2]}
              </p>
            </div>
          ))}
        </div>
        <div className="hc-book-page">
          <h4 data-set="">
            Commonplace book
            <span>{BOOK}</span>
          </h4>
          {(['key', 'ask'] as const).map((t) => (
            <section key={t}>
              <h5 data-set="">{THEMES[t].name}</h5>
              {MARKS.map(
                (m, i) =>
                  m.t === t && (
                    <p key={m.page} data-set={i}>
                      "{m.text[1]}"{' '}
                      <span>
                        ({BOOK}, p.&nbsp;{m.page})
                      </span>
                    </p>
                  )
              )}
            </section>
          ))}
        </div>
      </div>
      <div className="hc-pop hc-exportmenu">
        <div>
          <b>Export PDF</b>
          <small>With your marks in it</small>
        </div>
        <div data-book="">
          <b>Commonplace book</b>
          <small>Your marks by theme, each quoted with its page</small>
          <span>
            <span className="hc-pill" data-save="">
              Save .md
            </span>
            <span className="hc-pill">Save .txt</span>
            <span className="hc-pill">Copy</span>
          </span>
        </div>
      </div>
    </>
  ),
  fit(el) {
    placePop(el, q(el, '.hc-pop'), q(el, '[data-open]'), { end: true, dx: 0, gap: 8 });
  },
  set(el, done) {
    q(el, '[data-open]').removeAttribute('data-active');
    qq(el, '.hc-strip').forEach((s) => s.removeAttribute('data-lit'));
    setPop(q(el, '.hc-pop'), false);
    sheet(el, +done);
    parts(el).forEach((x) => line(x, +done));
    this.fit!(el);
  },
  async play(el, t, ptr) {
    const [open, save, pop] = [q(el, '[data-open]'), q(el, '[data-save]'), q(el, '.hc-pop')];
    ptr.at(q(el, '.hc-desk'), 0.78, 0.7);
    ptr.show(true);
    await t.wait(1300);
    await ptr.move(700, open);
    await ptr.press(open);
    open.setAttribute('data-active', '');
    void openPop(t, pop);
    await t.wait(700);
    await ptr.move(600, save);
    await ptr.press(save);
    void closePop(t, pop);
    open.removeAttribute('data-active');
    ptr.show(false);
    await t.wait(200);
    await t.run(900, (e) => sheet(el, e), outCubic);
    await t.wait(150);
    await write(el, t);
  }
};
