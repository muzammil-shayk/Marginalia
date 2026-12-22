/** Two moments of one novel, 170 pages apart, and one turn of the page between them: what the app's 2-page view does. */
import React from 'react';
import { ChevronLeft, ChevronRight, Link2, Quote, Trash2 } from '../../icons';
import { Bar, Flag, hue, Tab, type ThemeId } from '../parts';
import { closePop, inOut, openPop, outCubic, placePop, q, qq, setPop, setTool, spotIn, type Clock, type Scene } from '../stage';

const PAGES: Record<number, { text: string[]; before?: string; mark?: string; after?: string; theme?: ThemeId }> = {
  9: {
    text: [
      'Mr. Bingley had soon made himself acquainted with all the principal people in the room; he was lively and unreserved, danced every dance, was angry that the ball closed so early, and talked of giving one himself at Netherfield.',
      'Such amiable qualities must speak for themselves. What a contrast between him and his friend! Mr. Darcy danced only once with Mrs. Hurst and once with Miss Bingley, declined being introduced to any other lady, and spent the rest of the evening in walking about the room.'
    ]
  },
  10: {
    before: 'till catching her eye, he withdrew his own and coldly said: “',
    mark: 'She is tolerable, but not handsome enough to tempt me',
    after: '; I am in no humour at present to give consequence to young ladies who are slighted by other men.”',
    theme: 'ask',
    text: [
      'Mr. Bingley followed his advice. Mr. Darcy walked off; and Elizabeth remained with no very cordial feelings towards him. She told the story, however, with great spirit among her friends; for she had a lively, playful disposition, which delighted in anything ridiculous.',
      'The evening altogether passed off pleasantly to the whole family.'
    ]
  },
  179: {
    text: [
      'When they were gone, Elizabeth, as if intending to exasperate herself as much as possible against Mr. Darcy, chose for her employment the examination of all the letters which Jane had written to her since her being in Kent.',
      'She was suddenly roused by the sound of the door-bell, and her spirits were a little fluttered by the idea of its being Colonel Fitzwilliam himself, who had once before called late in the evening, and might now come to inquire particularly after her.'
    ]
  },
  180: {
    before: '“In vain have I struggled. It will not do. My feelings will not be repressed. ',
    mark: 'You must allow me to tell you how ardently I admire and love you.',
    after: '”',
    theme: 'key',
    text: [
      'Elizabeth’s astonishment was beyond expression. She stared, coloured, doubted, and was silent. This he considered sufficient encouragement; and the avowal of all that he felt, and had long felt for her, immediately followed.',
      'He spoke well; but there were feelings besides those of the heart to be detailed.'
    ]
  }
};
const Paper: React.FC<{ n: number }> = ({ n }) => {
  const p = PAGES[n];
  return (
    <div className="hc-paper" data-page={n} data-left={n % 2 ? '' : undefined}>
      <header>
        <b>{n}</b>Pride and Prejudice
      </header>
      <article>
        {p.mark && (
          <p data-cont>
            {p.before}
            <span className="hc-mk" style={hue(p.theme!)}>
              {p.mark}
            </span>
            {p.after}
          </p>
        )}
        {p.text.map((x) => (
          <p key={x}>{x}</p>
        ))}
      </article>
    </div>
  );
};
const Row: React.FC<{ n: number }> = ({ n }) => (
  <span className="hc-row" data-row={n}>
    <Flag t={PAGES[n].theme!} />
    <q>{PAGES[n].mark}</q>
    <small>p. {n}</small>
  </span>
);
/** The mark's menu: `part` picks what is under the quote. The quote and the first row keep their place from one to the next. */
const Menu: React.FC<{ n: number; to: number }> = ({ n, to }) => (
  <div className="hc-pop" data-pop="links" data-menu={n}>
    <div className="hc-quote">
      <Flag t={PAGES[n].theme!} />
      <q>{PAGES[n].mark}</q>
    </div>
    <div className="hc-acts" data-part="buttons">
      <span>
        <Quote />
        Copy quote
      </span>
      <span data-link>
        <Link2 />
        Link
      </span>
      <span>
        <Trash2 />
        Delete
      </span>
    </div>
    <div data-part="links">
      <hr />
      <div className="hc-head">
        <span>Link to</span>
        <span>
          <Link2 />
          Linked to
        </span>
      </div>
      <Row n={to} />
      <span className="hc-row" data-other>
        <Flag t="ask" />
        <q>I could easily forgive his pride</q>
        <small>p. 18</small>
      </span>
    </div>
  </div>
);

/** Page `n` open on the right, `n - 1` on the left. */
const open = (el: HTMLElement, n: number, sides = '.hc-leaf') =>
  qq(el, `${sides} .hc-paper`).forEach((p) => (p.hidden = ![n, n - 1].includes(Number(p.dataset.page))));
const markOn = (el: HTMLElement) => q(el, '.hc-leaf + .hc-leaf .hc-paper:not([hidden]) .hc-mk');
const setNumber = (el: HTMLElement, n: number) => (q(el, '.hc-pageno b').textContent = String(n));

function setTab(el: HTMLElement, n: number) {
  qq(el, '.hc-edge [data-for]').forEach((x) => (x.hidden = x.dataset.for !== String(n)));
  links.fit!(el);
}
const box = (el: HTMLElement, n: number) => q(el, `[data-menu="${n}"]`);
/** What a box says. Each mark has a box of its own; the second one never changes. */
function say(el: HTMLElement, n: number, part: 'buttons' | 'choose' | 'linked', t?: Clock) {
  const pop = box(el, n);
  const from = pop.offsetHeight;
  qq(pop, '[data-part]').forEach((p) => (p.hidden = (p.dataset.part === 'buttons') !== (part === 'buttons')));
  pop.dataset.state = part;
  pop.style.height = '';
  if (!t) return;
  const to = pop.offsetHeight;
  // It grows and shrinks from its lower edge; nothing in it jumps.
  pop.style.height = `${from}px`;
  void t.run(200, (e) => (pop.style.height = e === 1 ? '' : `${from + (to - from) * e}px`), outCubic);
}
/** One leaf: page 10 on its face, 179 on its back, 180 already lying underneath. */
async function turnTo(el: HTMLElement, t: Clock, n: number) {
  const leaf = q(el, '.hc-turn');
  const [face, back] = [...leaf.children] as HTMLElement[];
  const pose = (e: number) => {
    // Said outright: backface-visibility alone lets Firefox show the face, mirrored, through its own back.
    face.style.visibility = e < 0.5 ? '' : 'hidden';
    back.style.visibility = e < 0.5 ? 'hidden' : '';
    leaf.style.transform = `rotateY(${-180 * e}deg)`;
    leaf.style.setProperty('--lift', String(Math.sin(e * Math.PI)));
    if (e >= 0.5) setNumber(el, n);
  };
  pose(0);
  leaf.hidden = false;
  open(el, n, '.hc-leaf + .hc-leaf');
  await t.run(1000, pose);
  open(el, n);
  // The flat page is drawn a hair sharper than the turned one: no tick as it takes over.
  await t.run(140, (e) => (back.style.opacity = String(1 - e)));
  leaf.hidden = true;
  back.style.opacity = '';
}
const slideTab = (el: HTMLElement, t: Clock, ms: number, out: boolean) =>
  t.run(ms, (e) => q(el, '.hc-edge').style.setProperty('--in', `${-38 * (out ? 1 - e : e)}px`), out ? outCubic : inOut);

export const links: Scene = {
  id: 'links',
  covers: ['links'],
  name: 'Linked marks',
  what: 'Tie two passages together, however far apart, and go from one to the other in a click.',
  how: (
    <>
      <Link2 />
      Click a mark, choose Link, then pick the mark it belongs with.
    </>
  ),
  more: ['Click a linked mark in the menu to go straight to it, in either direction.', 'In the 1-page view the page glides to the other mark; with two pages open, one leaf turns.', 'A mark can have several links, and any of them can be undone.'],
  alt: 'In Pride and Prejudice, the mark “She is tolerable, but not handsome enough to tempt me” on page 10 is linked to “how ardently I admire and love you” on page 180. Clicking the link turns one page, straight from page 10 to page 180, where the second mark shows its link back to page 10.',
  height: 470,
  View: () => (
    <>
      <Bar tools={['select']}>
        <span className="hc-title title-hand">Pride and Prejudice</span>
        <span className="hc-pageno">
          <ChevronLeft />
          <b>10</b> of 417
          <ChevronRight />
        </span>
      </Bar>
      <div className="hc-desk">
        <div className="hc-book">
          <div className="hc-leaf">
            <Paper n={9} />
            <Paper n={179} />
          </div>
          <div className="hc-leaf">
            <div className="hc-edge">
              <span data-for="10">
                <Tab t="ask" />
              </span>
              <span data-for="180">
                <Tab t="key" />
              </span>
            </div>
            <div className="hc-block" />
            <Paper n={10} />
            <Paper n={180} />
          </div>
          <div className="hc-turn">
            <div>
              <Paper n={10} />
            </div>
            <div>
              <Paper n={179} />
            </div>
          </div>
        </div>
      </div>
      <Menu n={10} to={180} />
      <Menu n={180} to={10} />
    </>
  ),
  fit(el) {
    const mark = markOn(el);
    placePop(el, box(el, Number(q(el, '.hc-pageno b').textContent)), mark);
    q(el, '.hc-edge').style.setProperty('--y', `${Math.round(spotIn(q(el, '.hc-leaf + .hc-leaf'), mark, 0, 0)[1])}px`);
  },
  set(el, done) {
    const n = done ? 180 : 10;
    setTool(el, 'select');
    q(el, '.hc-turn').hidden = true;
    (q(el, '.hc-turn').lastElementChild as HTMLElement).style.opacity = '';
    q(el, '.hc-edge').style.setProperty('--in', '0px');
    qq(el, '[data-over]').forEach((r) => r.removeAttribute('data-over'));
    setNumber(el, n);
    open(el, n);
    setTab(el, n);
    say(el, 10, 'buttons');
    say(el, 180, 'linked');
    for (const m of [10, 180]) setPop(box(el, m), done && m === 180);
  },
  async play(el, t, ptr) {
    const link = q(el, '[data-menu="10"] [data-link]');
    const row = q(el, '[data-row="180"]');
    ptr.at(q(el, '.hc-desk'), 0.72, 0.5);
    ptr.show(true);
    await t.wait(1000);
    await ptr.move(700, markOn(el), 0.45, 0.75);
    await ptr.press();
    void openPop(t, box(el, 10));
    await t.wait(450);
    await ptr.move(500, link);
    await ptr.press(link);
    say(el, 10, 'choose', t);
    await t.wait(500);
    await ptr.move(500, row, 0.4, 0.6);
    row.setAttribute('data-over', '');
    await t.wait(350);
    await ptr.press(row);
    say(el, 10, 'linked', t);
    await t.wait(1200);
    await ptr.press(row);
    void closePop(t, box(el, 10));
    ptr.show(false);
    await slideTab(el, t, 260, false);
    await turnTo(el, t, 180);
    setTab(el, 180);
    await slideTab(el, t, 420, true);
    await t.wait(250);
    await openPop(t, box(el, 180));
  }
};
