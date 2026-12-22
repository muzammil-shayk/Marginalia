/** Three quotes leave the page they were marked on and are set out as an argument. */
import React from 'react';
import { ArrowUpRight, Board, Link2, X } from '../../icons';
import { Bar, hue, type ThemeId } from '../parts';
import { clamp01, mix, outCubic, q, qq, setTool, spotIn, type Clock, type Pointer, type Scene } from '../stage';

const QUOTES: { id: string; t: ThemeId; words: string }[] = [
  { id: 'adam', t: 'key', words: 'I ought to be thy Adam' },
  { id: 'bliss', t: 'like', words: 'Everywhere I see bliss, from which I alone am irrevocably excluded' },
  { id: 'fiend', t: 'ask', words: 'misery made me a fiend' }
];
const Marked: React.FC<{ id: string; children: React.ReactNode }> = ({ id, children }) => (
  <span className="hc-mk" data-mark={id} style={hue(QUOTES.find((x) => x.id === id)!.t)}>
    {children}
  </span>
);

type Place = 'page' | 'tray' | 'board';
const card = (el: HTMLElement, id: string) => q(el, `[data-card=${id}]`);
/** Where a card lies: over its words on the page, waiting in the tray, or set out on the board. */
function spot(el: HTMLElement, id: string, place: Place): [number, number] {
  const desk = q(el, '.hc-desk');
  const cards = qq(el, '[data-card]');
  const i = cards.findIndex((c) => c.dataset.card === id);
  const wide = cards[i].offsetWidth;
  if (place === 'page') {
    const [x, y] = spotIn(desk, q(el, `[data-mark=${id}]`), 0, 0);
    return [x - 16, y - 8];
  }
  if (place === 'tray') return [14, 42 + cards.slice(0, i).reduce((sum, c) => sum + c.offsetHeight + 10, 0)];
  const left = wide + 28;
  const gap = (desk.clientWidth - left - wide * 2) / 3;
  return [
    [left + gap, 40],
    [left + gap * 2 + wide, 40],
    [left + gap, 244]
  ][i] as [number, number];
}
function put(el: HTMLElement, id: string, [x, y]: [number, number]) {
  card(el, id).style.transform = `translate(${x}px, ${y}px)`;
}
const go = (el: HTMLElement, t: Clock, id: string, from: Place, to: Place, ms: number, each?: () => void) =>
  t.run(ms, (e) => {
    const [a, b] = [spot(el, id, from), spot(el, id, to)];
    put(el, id, [mix(a[0], b[0], e), mix(a[1], b[1], e)]);
    each?.();
  });
/** The line between two linked cards, drawn as far as `e`. */
function join(el: HTMLElement, e: number) {
  const mid = (id: string) => {
    const [x, y] = spot(el, id, 'board');
    return [x + card(el, id).offsetWidth / 2, y + card(el, id).offsetHeight / 2];
  };
  const [a, b] = [mid('fiend'), mid('bliss')];
  const line = q<SVGLineElement>(el, '.hc-join line');
  for (const [k, v] of Object.entries({ x1: a[0], y1: a[1], x2: mix(a[0], b[0], e), y2: mix(a[1], b[1], e) })) line.setAttribute(k, String(v));
  line.style.opacity = String(clamp01(e * 6));
}
const showBoard = (el: HTMLElement, e: number) => {
  q(el, '.hc-shelley').style.opacity = String(1 - clamp01(e * 1.6));
  q(el, '.hc-board').style.opacity = String(e);
};

async function drag(el: HTMLElement, t: Clock, ptr: Pointer, id: string) {
  const c = card(el, id);
  await ptr.move(520, c, 0.5, 0.35);
  await ptr.press();
  c.setAttribute('data-held', '');
  await go(el, t, id, 'tray', 'board', 780, () => ptr.at(c, 0.5, 0.35));
  c.removeAttribute('data-held');
  c.setAttribute('data-placed', '');
  await t.wait(200);
}

export const board: Scene = {
  id: 'board',
  covers: ['board'],
  name: 'Excerpt board',
  what: 'Lift the passages you marked off the page and set them side by side, to see how an argument fits together.',
  how: (
    <>
      <Board />
      Open the Excerpt board from the ··· menu above the text, then drag a passage from the tray, or click it to place it.
    </>
  ),
  more: [
    'Every passage you mark waits in the tray until you place it.',
    'Link one excerpt to another and a dashed line joins them.',
    'The arrow on an excerpt shows it in the text, at its own paragraph.',
    'For text, EPUB and DOCX books. The layout is saved with your marks.'
  ],
  alt: 'Three passages are marked on a page of Frankenstein. The Excerpt board opens: the page fades and the three quotes lift off it as cards. Two are dragged side by side, the third below them, and a dashed line is drawn from “misery made me a fiend” to “from which I alone am irrevocably excluded”.',
  height: 470,
  View: () => (
    <>
      <Bar tools={['select']}>
        <span className="hc-title title-hand">Frankenstein</span>
        <span className="hc-pill" data-open="">
          <Board />
          Excerpt board
        </span>
      </Bar>
      <div className="hc-desk">
        <div className="hc-shelley">
          <small>Mary Shelley, Frankenstein</small>
          <p>Remember that I am thy creature;</p>
          <p>
            <Marked id="adam">I ought to be thy Adam</Marked>, but I am rather
          </p>
          <p>the fallen angel, whom thou drivest from joy</p>
          <p>
            for no misdeed. <Marked id="bliss">Everywhere I see bliss,</Marked>
          </p>
          <p>
            <span className="hc-mk" style={hue('like')}>
              from which I alone am irrevocably excluded.
            </span>
          </p>
          <p>
            I was benevolent and good; <Marked id="fiend">misery made</Marked>
          </p>
          <p>
            <span className="hc-mk" style={hue('ask')}>
              me a fiend.
            </span>{' '}
            Make me happy, and I shall
          </p>
          <p>again be virtuous.</p>
        </div>
        <div className="hc-board">
          <b>Tray</b>
        </div>
        <svg className="hc-join">
          <line />
        </svg>
        {QUOTES.map((x) => (
          <div key={x.id} className="hc-excerpt" data-card={x.id} style={hue(x.t)}>
            <q>{x.words}</q>
            <span>
              <ArrowUpRight />
              <Link2 data-link="" />
              <X />
            </span>
          </div>
        ))}
      </div>
    </>
  ),
  fit(el) {
    for (const c of qq(el, '[data-card]')) put(el, c.dataset.card!, spot(el, c.dataset.card!, (c.dataset.place ?? 'page') as Place));
    if (el.dataset.joined) join(el, 1);
  },
  set(el, done) {
    setTool(el, 'select');
    q(el, '[data-open]').toggleAttribute('data-active', done);
    showBoard(el, +done);
    for (const c of qq(el, '[data-card]')) {
      c.dataset.place = done ? 'board' : 'page';
      c.style.opacity = String(+done);
      c.toggleAttribute('data-placed', done);
      c.removeAttribute('data-held');
      c.removeAttribute('data-from');
    }
    el.dataset.joined = done ? '1' : '';
    q(el, '.hc-join line').style.opacity = '0';
    this.fit!(el);
  },
  async play(el, t, ptr) {
    const open = q(el, '[data-open]');
    const all = QUOTES.map((x) => card(el, x.id));
    ptr.at(q(el, '.hc-shelley'), 0.72, 0.8);
    ptr.show(true);
    await t.wait(900);
    await ptr.move(700, open);
    await ptr.press(open);
    open.setAttribute('data-active', '');
    ptr.show(false);
    // First they come off the paper, each over its own words; then the page goes and they gather.
    await t.run(320, (e) => all.forEach((c) => (c.style.opacity = String(e))), outCubic);
    await t.wait(260);
    void t.run(700, (e) => showBoard(el, e));
    await Promise.all(
      QUOTES.map(async ({ id }, i) => {
        if (i) await t.wait(i * 130);
        await go(el, t, id, 'page', 'tray', 820);
        card(el, id).dataset.place = 'tray';
      })
    );
    await t.wait(350);
    ptr.at(q(el, '.hc-board'), 0.5, 0.7);
    ptr.show(true);
    for (const { id } of QUOTES) {
      await drag(el, t, ptr, id);
      card(el, id).dataset.place = 'board';
    }
    const from = card(el, 'fiend');
    const link = q(from, '[data-link]');
    await ptr.move(450, link);
    await ptr.press();
    from.setAttribute('data-from', '');
    await t.wait(300);
    await ptr.move(620, card(el, 'bliss'), 0.4, 0.5);
    await ptr.press();
    from.removeAttribute('data-from');
    await t.run(520, (e) => join(el, e));
    el.dataset.joined = '1';
    await t.wait(150);
    await ptr.move(500, q(el, '.hc-desk'), 0.93, 0.86);
    ptr.show(false);
  }
};
