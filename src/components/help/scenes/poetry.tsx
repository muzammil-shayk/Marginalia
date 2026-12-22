/** A poem gets its line numbers, and the ends of its lines find their partners. */
import React from 'react';
import { Check, Feather } from '../../icons';
import { closePop, openPop, outCubic, q, qq, setPop, type Clock, type Scene } from '../stage';

/** [before the rhyme, the rhyme, after it], a couplet at a time. */
const POEM: [string, string, string][][] = [
  [
    ['In winter I get up at n', 'ight', ''],
    ['And dress by yellow candle-l', 'ight', '.'],
    ['In summer, quite the other w', 'ay', ','],
    ['I have to go to bed by d', 'ay', '.']
  ],
  [
    ['I have to go to bed and s', 'ee', ''],
    ['The birds still hopping on the tr', 'ee', ','],
    ['Or hear the grown-up people’s f', 'eet', ''],
    ['Still going past me in the str', 'eet', '.']
  ]
];
const PAIRS = 4;
const pair = (el: HTMLElement, i: number) => qq(el, `[data-pair="${i}"]`);
const numbers = (el: HTMLElement) => qq(el, '.hc-count');
const rhyme = (els: HTMLElement[], e: number, glow = 0) =>
  els.forEach((x) => {
    x.style.setProperty('--p', String(e));
    x.style.setProperty('--glow', String(glow));
  });
const numbering = (el: HTMLElement, lines: boolean) => qq(el, '[data-number]').forEach((b) => b.toggleAttribute('data-on', (b.dataset.number === 'lines') === lines));

/** Two line endings light together, then keep their underline. */
async function light(el: HTMLElement, t: Clock, i: number) {
  await t.run(420, (e) => rhyme(pair(el, i), e, e), outCubic);
  await t.wait(260);
  await t.run(420, (e) => rhyme(pair(el, i), 1, 1 - e));
}

export const poetry: Scene = {
  id: 'poetry',
  covers: ['poetry'],
  name: 'Poetry view',
  what: 'Number the lines of a poem so you can cite them, and see at a glance which lines rhyme.',
  how: (
    <>
      <Feather />
      Open Poetry view from the ··· menu above the text and turn on Read this as a poem.
    </>
  ),
  more: [
    'Number every line, or every couplet.',
    'Rhymes are found by how the last words of a verse are spelled, and only their endings are underlined.',
    'Write down the metre, and add Metre and Rhyme themes to mark them yourself.',
    'For text, EPUB and DOCX. Your settings are kept for each poem.'
  ],
  alt: 'Two verses of Robert Louis Stevenson’s Bed in Summer. In the Poetry view menu, Read this as a poem is turned on. Numbers 1 to 8 appear beside the lines, and then the line endings are underlined two at a time: night and light, way and day, see and tree, feet and street.',
  height: 430,
  View: () => {
    let n = 0;
    return (
      <>
        <div className="hc-bar">
          <span className="hc-title title-hand">Bed in Summer</span>
          <span className="hc-pill" data-open="">
            <Feather />
            Poetry view
          </span>
        </div>
        <div className="hc-desk">
          <div className="hc-verse">
            <small>Robert Louis Stevenson</small>
            {POEM.map((stanza, s) => (
              <div key={s}>
                {stanza.map(([before, end, after], i) => (
                  <p key={before}>
                    <span className="hc-count">{++n}</span>
                    {before}
                    <span className="hc-rhyme" data-pair={s * 2 + Math.floor(i / 2)}>
                      {end}
                    </span>
                    {after}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="hc-pop hc-poem-menu">
          <h4 className="title-hand">Poetry view</h4>
          <div>
            Read this as a poem
            <span className="hc-check">
              <Check weight="bold" />
            </span>
          </div>
          <div>
            Number
            <span className="hc-optrow">
              <span className="hc-opt" data-number="lines">
                Lines
              </span>
              <span className="hc-opt" data-number="couplets">
                Couplets
              </span>
            </span>
          </div>
        </div>
      </>
    );
  },
  set(el, done) {
    q(el, '[data-open]').toggleAttribute('data-active', done);
    q(el, '.hc-check').toggleAttribute('data-on', done);
    numbering(el, true);
    setPop(q(el, '.hc-pop'), false);
    numbers(el).forEach((x) => (x.style.opacity = String(+done)));
    rhyme(qq(el, '.hc-rhyme'), +done);
  },
  async play(el, t, ptr) {
    const [open, pop, check] = [q(el, '[data-open]'), q(el, '.hc-pop'), q(el, '.hc-check')];
    ptr.at(q(el, '.hc-verse'), 0.9, 0.7);
    ptr.show(true);
    await t.wait(1000);
    await ptr.move(700, open);
    await ptr.press(open);
    void openPop(t, pop);
    await t.wait(500);
    await ptr.move(500, check);
    await ptr.press();
    check.setAttribute('data-on', '');
    open.setAttribute('data-active', '');
    await Promise.all(
      numbers(el).map(async (x, i) => {
        await t.wait(1 + i * 55);
        await t.run(260, (e) => (x.style.opacity = String(e)), outCubic);
      })
    );
    await t.wait(250);
    ptr.show(false);
    void closePop(t, pop);
    await t.wait(500);
    for (let i = 0; i < PAIRS; i++) {
      void light(el, t, i);
      await t.wait(820);
    }
    await t.wait(400);
  }
};
