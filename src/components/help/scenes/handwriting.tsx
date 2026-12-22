/** Writing in a margin by hand: a squiggle under a phrase, a thought beside it, and a curve that joins them. */
import React from 'react';
import { inkArrowHead, inkArrowShaft, pointsToPolyline, type FractionPoint } from '../../pdf/annotationModel';
import { PenLine } from '../../icons';
import { Bar, hue } from '../parts';
import { inOut, q, qq, setTool, spotIn, type, type Scene } from '../stage';

const NOTE = ['like a lamp', 'seen through fog'];
const WEIGHT = 0.0028;
type Point = FractionPoint;

/** The two strokes, from where the words and the note stand on the page, in fractions of it. */
function strokes(el: HTMLElement): { squiggle: Point[]; arrow: Point[]; w: number; h: number } {
  const page = q(el, '.hc-woolf');
  const [w, h] = [page.clientWidth, page.clientHeight];
  const [x0, y] = spotIn(page, q(el, '[data-name=halo]'), 0, 1.02);
  const x1 = spotIn(page, q(el, '[data-name=halo]'), 1, 1)[0];
  const n = 70;
  const squiggle = Array.from({ length: n + 1 }, (_, i) => {
    const k = i / n;
    return { x: (x0 + (x1 - x0) * k) / w, y: (y + 2 + Math.sin(k * Math.PI * 11) * (3.1 - k * 0.7) - k * 1.5) / h };
  });
  // From under the note, down through the margin and in to the end of the phrase.
  const [ax, ay] = spotIn(page, q(el, '.hc-write'), 0.42, 1.06);
  const [bx, by] = [x1 + 13, y - 6];
  const [cx, cy] = [ax - 6, by + 34];
  const arrow = Array.from({ length: 61 }, (_, i) => {
    const k = i / 60;
    const u = 1 - k;
    return { x: (u * u * ax + 2 * u * k * cx + k * k * bx) / w, y: (u * u * ay + 2 * u * k * cy + k * k * by) / h };
  });
  return { squiggle, arrow, w, h };
}
const upTo = (pts: Point[], e: number) => pts.slice(0, Math.max(2, Math.round(e * (pts.length - 1)) + 1));
function draw(el: HTMLElement, squiggle: number, arrow: number) {
  const s = strokes(el);
  q(el, '[data-ink=squiggle]').setAttribute('points', squiggle ? pointsToPolyline(upTo(s.squiggle, squiggle)) : '');
  const pts = upTo(s.arrow, arrow);
  q(el, '[data-ink=arrow]').setAttribute('points', arrow ? pointsToPolyline(inkArrowShaft(pts, WEIGHT)) : '');
  // The same head the app draws, turning with the line until the pen lifts.
  q(el, '[data-ink=head]').setAttribute('points', (arrow && inkArrowHead(pts, WEIGHT * 1.5, s.w, s.h)) || '');
  el.dataset.squiggle = String(squiggle);
  el.dataset.arrow = String(arrow);
}

export const handwriting: Scene = {
  id: 'handwriting',
  covers: ['tool-pen', 'tool-inkarrow', 'tool-text'],
  name: 'Pen, arrow and text box',
  what: 'Write on a PDF the way you would on paper, so a thought sits beside the words that started it.',
  how: (
    <>
      <PenLine />
      Press <kbd>P</kbd> for the pen; Freehand arrow is beside it. Text box is next to Note in the toolbar.
    </>
  ),
  more: [
    'Pen and Freehand arrow have a colour, a thickness, and solid, dashed or dotted lines.',
    'Freehand arrow follows any curve you draw, round the text in the way. The arrowhead lands where you lift the pen, pointing the way the line was heading.',
    'Text box: drag out a box and type. Pick Hand for handwriting, or set size, bold, italic, alignment and colour. Select the box later to change any of them.'
  ],
  alt: 'On a page of Virginia Woolf, a squiggle is drawn by hand under “a luminous halo”. A box is dragged out in the margin and “like a lamp seen through fog” is written in it in handwriting. Then a curved arrow is drawn from the note to the words, and its head lands where the pen lifts.',
  height: 370,
  View: () => (
    <>
      <Bar tools={['select', 'ink', 'inkArrow', 'text']}>
        <span className="hc-opts">
          <span className="hc-opt">Sans</span>
          <span className="hc-opt" data-on="">
            Hand
          </span>
        </span>
      </Bar>
      <div className="hc-desk hc-pdf">
        <div className="hc-woolf">
          <div>
            <small>Virginia Woolf, Modern Fiction</small>
            <p>Life is not a series</p>
            <p>of gig lamps symmetrically</p>
            <p>
              arranged; life is <span data-name="halo">a luminous halo</span>,
            </p>
            <p>a semi-transparent envelope</p>
            <p>surrounding us from the beginning</p>
            <p>of consciousness to the end.</p>
          </div>
          <div className="hc-write">
            <span />
          </div>
          <svg className="hc-draw" viewBox="0 0 100 100" preserveAspectRatio="none" style={hue('ask')}>
            <polyline data-ink="squiggle" stroke="#bc4749" strokeWidth="2.6" />
            <polyline data-ink="arrow" stroke="#5e60ce" strokeWidth="2.4" />
            <polygon data-ink="head" fill="#5e60ce" />
          </svg>
        </div>
      </div>
    </>
  ),
  /** The box goes in the margin: right of the longest line, level with the first. */
  fit(el) {
    const page = q(el, '.hc-woolf');
    const right = Math.max(...qq(el, '.hc-woolf p').map((p) => spotIn(page, p, 1, 0)[0]));
    const box = q(el, '.hc-write');
    const size = parseFloat(getComputedStyle(box).fontSize);
    box.style.left = `${Math.min(right + 34, page.clientWidth - size * 7.6 - 10)}px`;
    box.style.top = `${Math.round(size * 2.4)}px`;
    if (el.dataset.squiggle) draw(el, Number(el.dataset.squiggle), Number(el.dataset.arrow));
  },
  set(el, done) {
    const box = q(el, '.hc-write');
    const size = parseFloat(getComputedStyle(box).fontSize);
    setTool(el, 'select');
    q(el, '.hc-opts').removeAttribute('data-on');
    box.removeAttribute('data-open');
    box.style.width = `${size * 7.6}px`;
    box.style.height = `${size * 2.75}px`;
    q(box, 'span').textContent = done ? NOTE.join('\n') : '';
    this.fit!(el);
    draw(el, +done, +done);
  },
  async play(el, t, ptr) {
    const page = q(el, '.hc-woolf');
    const box = q(el, '.hc-write');
    const [w, h] = [box.offsetWidth, box.offsetHeight];
    const along = (pts: Point[], e: number) => {
      const p = upTo(pts, e).at(-1)!;
      ptr.at(page, p.x, p.y);
    };
    const pen = strokes(el);
    ptr.at(page, 0.5, 0.86);
    ptr.show(true);
    await t.wait(700);
    await ptr.move(650, q(el, '[data-tool=ink]'));
    await ptr.press(q(el, '[data-tool=ink]'));
    setTool(el, 'ink');
    await ptr.move(650, page, pen.squiggle[0].x, pen.squiggle[0].y);
    ptr.show(true, 'cross');
    await t.wait(200);
    await t.run(1500, (e) => {
      draw(el, e, 0);
      along(pen.squiggle, e);
    }, inOut);
    await t.wait(400);
    ptr.show(true);
    await ptr.move(700, q(el, '[data-tool=text]'));
    await ptr.press(q(el, '[data-tool=text]'));
    setTool(el, 'text');
    q(el, '.hc-opts').setAttribute('data-on', '');
    box.style.width = box.style.height = '0px';
    await ptr.move(600, box, 0, 0);
    ptr.show(true, 'cross');
    box.setAttribute('data-open', '');
    await t.run(700, (e) => {
      box.style.width = `${w * e}px`;
      box.style.height = `${h * e}px`;
      ptr.at(box, 1, 1);
    });
    ptr.show(false);
    await t.wait(200);
    await type(t, q(box, 'span'), NOTE.join('\n'), 62);
    await t.wait(350);
    box.removeAttribute('data-open');
    q(el, '.hc-opts').removeAttribute('data-on');
    const arrow = strokes(el).arrow;
    ptr.at(box, 0.8, 0.5);
    ptr.show(true);
    await ptr.move(650, q(el, '[data-tool=inkArrow]'));
    await ptr.press(q(el, '[data-tool=inkArrow]'));
    setTool(el, 'inkArrow');
    await ptr.move(650, page, arrow[0].x, arrow[0].y);
    ptr.show(true, 'cross');
    await t.wait(200);
    await t.run(1500, (e) => {
      draw(el, 1, e);
      along(arrow, e);
    }, inOut);
    await t.wait(250);
    ptr.show(false);
  }
};
