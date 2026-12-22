/** One short book, seen a page at a time, open in twos, and laid out whole. */
import React from 'react';
import { Key } from '../parts';
import { clamp01, keyAway, mix, pressKey, q, qq, type Clock, type Scene } from '../stage';

/** `lit` is the bright side; `edge` how far the shadow bulges over it, from -1 (all bright) to 1. */
const NIGHTS: { name: string; says: string; lit?: 'right' | 'left'; edge?: number }[] = [
  { name: 'New Moon', says: 'It keeps close to the Sun all day, and its dark side faces us. There is nothing to see.' },
  { name: 'Waxing crescent', says: 'A thin curve, low in the west after sunset. It goes down soon after the Sun.', lit: 'right', edge: 0.62 },
  { name: 'First quarter', says: 'Half the face is bright. It stands highest at about sunset, and sets near midnight.', lit: 'right', edge: 0 },
  { name: 'Waxing gibbous', says: 'More than half is bright. Look for it in the east during the afternoon.', lit: 'right', edge: -0.6 },
  { name: 'Full Moon', says: 'The whole face is bright. It rises as the Sun sets, and is up all night long.', lit: 'right', edge: -1 },
  { name: 'Last quarter', says: 'The other half is bright now. It rises near midnight and is still up in the morning.', lit: 'left', edge: 0 }
];
const Moon: React.FC<{ n: number }> = ({ n }) => {
  const { lit, edge = 0 } = NIGHTS[n - 1];
  const side = lit === 'left' ? -1 : 1;
  return (
    <svg viewBox="0 0 220 180" aria-hidden>
      <rect width="220" height="180" fill="#20242f" />
      <circle cx="110" cy="90" r="56" fill="#353a48" />
      {lit && <path fill="#efe6cf" d={`M110 34A56 56 0 0 ${side > 0 ? 1 : 0} 110 146A${Math.abs(edge) * 56} 56 0 0 ${edge * side > 0 ? 0 : 1} 110 34`} />}
    </svg>
  );
};

/** A page is drawn once at this size and scaled into place. */
const [PW, PH] = [300, 390];
type Mode = 1 | 2 | 4 | 6;
const GRID: Record<Mode, [cols: number, rows: number]> = { 1: [1, 1], 2: [2, 1], 4: [2, 2], 6: [3, 2] };
/** Which pages each view shows, first to last. In twos the book opens at 1 and is turned to 3. */
const FIRST: Record<Mode, number> = { 1: 1, 2: 3, 4: 3, 6: 1 };

/** As the app fits them: as large as the pages can be with all of them whole. */
function place(el: HTMLElement, mode: Mode, i: number): [x: number, y: number, s: number] {
  const { clientWidth: w, clientHeight: h } = q(el, '.hc-desk');
  const [cols, rows] = GRID[mode];
  const gap = mode === 2 ? 0 : 16;
  const s = Math.min((w - 36 - (cols - 1) * gap) / cols / PW, (h - 32 - (rows - 1) * gap) / rows / PH);
  const x = (w - cols * PW * s - (cols - 1) * gap) / 2 + (i % cols) * (PW * s + gap);
  const y = (h - rows * PH * s - (rows - 1) * gap) / 2 + Math.floor(i / cols) * (PH * s + gap);
  // Whole pixels, so the words do not shift when a page comes to rest.
  return [Math.round(x), Math.round(y), s];
}
const paper = (el: HTMLElement, n: number) => q(el, `[data-n="${n}"]`);
const put = (p: HTMLElement, [x, y, s]: [number, number, number], turn = '') => {
  p.style.transform = `translate(${x}px, ${y}px) scale(${s})${turn}`;
};
const shows = (mode: Mode, n: number, first: number) => n >= first && n < first + mode;
const setMode = (el: HTMLElement, mode: Mode) => qq(el, '[data-mode]').forEach((b) => b.toggleAttribute('data-on', b.dataset.mode === String(mode)));

/** One view, still: `first` is its first page. */
function lay(el: HTMLElement, mode: Mode, first = FIRST[mode]) {
  Object.assign(el.dataset, { view: mode, first });
  qq(el, '.hc-leafp').forEach((p, i) => {
    const n = i + 1;
    p.style.opacity = String(+shows(mode, n, first));
    p.style.zIndex = '';
    p.style.setProperty('--lift', '0');
    p.toggleAttribute('data-bound', mode === 2);
    if (shows(mode, n, first)) put(p, place(el, mode, n - first));
  });
}
/** From one view to the next. A page in both keeps its place in your eye; the others come and go where they lie. */
async function change(el: HTMLElement, t: Clock, to: Mode, firstTo = FIRST[to]) {
  const from = Number(el.dataset.view) as Mode;
  const first = Number(el.dataset.first);
  setMode(el, to);
  qq(el, '.hc-leafp').forEach((p) => p.toggleAttribute('data-bound', to === 2));
  await t.run(680, (e) => {
    qq(el, '.hc-leafp').forEach((p, i) => {
      const n = i + 1;
      const [was, will] = [shows(from, n, first), shows(to, n, firstTo)];
      if (was && will) {
        const [a, b] = [place(el, from, n - first), place(el, to, n - firstTo)];
        put(p, [mix(a[0], b[0], e), mix(a[1], b[1], e), mix(a[2], b[2], e)]);
        p.style.zIndex = '1';
      } else if (will) {
        put(p, place(el, to, n - firstTo));
        p.style.opacity = String(clamp01(e * 2 - 1));
      } else if (was) p.style.opacity = String(1 - clamp01(e * 2));
    });
  });
  lay(el, to, firstTo);
}
/** Page 2 lifts and comes down as page 3; page 4 was lying under it. */
async function turn(el: HTMLElement, t: Clock) {
  const [one, two, three, four] = [1, 2, 3, 4].map((n) => paper(el, n));
  one.style.zIndex = four.style.zIndex = '0';
  two.style.zIndex = three.style.zIndex = '2';
  const pose = (e: number) => {
    const [left, right] = [place(el, 2, 0), place(el, 2, 1)];
    put(one, left);
    put(four, right);
    put(two, right, ` rotateY(${-180 * Math.min(e, 0.5)}deg)`);
    put(three, left, ` translateX(${PW}px) rotateY(${180 * (1 - Math.max(e, 0.5))}deg) translateX(${-PW}px)`);
    two.style.opacity = String(+(e < 0.5));
    three.style.opacity = String(+(e >= 0.5));
    for (const p of [two, three]) p.style.setProperty('--lift', String(Math.sin(Math.PI * e)));
  };
  pose(0);
  four.style.opacity = '1';
  await t.run(950, pose);
  lay(el, 2, 3);
}

export const pages: Scene = {
  id: 'pages',
  covers: ['spread', 'pdfgrid', 'tool-more'],
  name: 'Pages at a time',
  what: 'See one page to read closely, two like an open book, or four or six to find your way.',
  how: (
    <>
      Choose 1, 2, 4 or 6 pages above a PDF (under View in a narrow window). With two open, turn with <kbd>←</kbd> <kbd>→</kbd>, the arrows at the edges, or a sideways swipe.
    </>
  ),
  more: [
    'With four or six pages in view, click one to open it at reading size.',
    'Fit page shows the whole page, or all the pages in view, in the window.',
    'Text, EPUB and DOCX books open one page or two.',
    'The toolbar also zooms in and out, and fits the page to the width. The ··· menu above a PDF inserts or deletes a page.'
  ],
  alt: 'A short book about the Moon is shown one page at a time, then as two facing pages, and one page is turned. Then four pages show at once, then all six, so the whole cycle of the Moon can be seen together. Page 5, the Full Moon, is clicked and opens at reading size.',
  height: 480,
  View: () => (
    <>
      <div className="hc-bar">
        <span className="hc-title title-hand">The Moon, Night by Night</span>
        <Key k="→" name="right" />
        <span className="hc-pagemode">
          {[1, 2, 4, 6].map((n) => (
            <span key={n} className="hc-opt" data-mode={n}>
              {n}
            </span>
          ))}
        </span>
      </div>
      <div className="hc-desk hc-pdf hc-table2">
        {NIGHTS.map((night, i) => (
          <div key={night.name} className="hc-leafp" data-n={i + 1} data-side={i % 2 ? 'right' : 'left'}>
            <Moon n={i + 1} />
            <h4>{night.name}</h4>
            <p>{night.says}</p>
            <small>{i + 1}</small>
          </div>
        ))}
      </div>
    </>
  ),
  fit(el) {
    lay(el, Number(el.dataset.view ?? 1) as Mode, Number(el.dataset.first ?? 1));
  },
  set(el, done) {
    keyAway(q(el, '.hc-key'));
    qq(el, '[data-over]').forEach((p) => p.removeAttribute('data-over'));
    const mode = done ? 6 : 1;
    setMode(el, mode);
    lay(el, mode);
  },
  async play(el, t, ptr) {
    const button = (n: Mode) => q(el, `[data-mode="${n}"]`);
    const cap = q(el, '.hc-key');
    const pick = async (n: Mode, first?: number) => {
      await ptr.move(520, button(n));
      await ptr.press(button(n));
      await change(el, t, n, first);
    };
    ptr.at(q(el, '.hc-desk'), 0.86, 0.6);
    ptr.show(true);
    await t.wait(1200);
    await pick(2, 1);
    await t.wait(500);
    await pressKey(t, cap);
    await turn(el, t);
    keyAway(cap);
    await t.wait(700);
    await pick(4);
    await t.wait(900);
    await pick(6);
    await t.wait(1300);
    const full = paper(el, 5);
    await ptr.move(750, full, 0.6, 0.55);
    full.setAttribute('data-over', '');
    await t.wait(350);
    await ptr.press();
    full.removeAttribute('data-over');
    ptr.show(false);
    await change(el, t, 1, 5);
  }
};
