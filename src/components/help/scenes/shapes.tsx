/** The water cycle, marked up the way a student would before an exam: five shapes, five different jobs. */
import React from 'react';
import { bracketPath, inkArrowHead, type FractionRect } from '../../pdf/annotationModel';
import { Braces } from '../../icons';
import { Bar, THEMES } from '../parts';
import { inOut, q, qq, setTool, type Clock, type Pointer, type Scene } from '../stage';

/** The figure's own units; every shape is dragged from its first corner to its second in these. */
const W = 780;
const H = 380;
type Shape = 'arrow' | 'ellipse' | 'line' | 'bracket' | 'rect';
const DRAG: Record<Shape, [number, number, number, number]> = {
  arrow: [146, 268, 198, 138],
  ellipse: [168, 64, 318, 118],
  line: [24, 288, 470, 288],
  bracket: [520, 82, 546, 194],
  rect: [512, 252, 766, 338]
};
const COLOR: Record<Shape, string> = { arrow: '#bc4749', ellipse: THEMES.ask.color, line: THEMES.key.color, bracket: THEMES.like.color, rect: THEMES.key.color };

/** Each shape as the app draws it, `e` of the way through its drag. */
function draw(el: HTMLElement, id: Shape, e: number) {
  const node = q<SVGGElement>(el, `[data-g=${id}]`);
  const [x0, y0, x1, y1] = DRAG[id];
  const [x, y] = [x0 + (x1 - x0) * e, y0 + (y1 - y0) * e];
  const attrs = (n: Element, a: Record<string, string | number>) => Object.entries(a).forEach(([k, v]) => n.setAttribute(k, String(v)));
  node.style.visibility = e > 0.01 ? 'visible' : 'hidden';
  const shape = q<SVGElement>(node, '[data-shape]');
  if (id === 'rect') attrs(shape, { x: x0, y: y0, width: x - x0, height: y - y0 });
  if (id === 'ellipse') attrs(shape, { cx: (x0 + x) / 2, cy: (y0 + y) / 2, rx: (x - x0) / 2, ry: (y - y0) / 2 });
  if (id === 'line') attrs(shape, { x1: x0, y1: y0, x2: x, y2: y });
  if (id === 'arrow') {
    const len = Math.hypot(x - x0, y - y0) || 1;
    const cut = Math.min(9, len) / len;
    attrs(shape, { x1: x0, y1: y0, x2: x - (x - x0) * cut, y2: y - (y - y0) * cut });
    q(node, '[data-head]').setAttribute('points', headOf([x0 / W, y0 / H], [x / W, y / H]));
  }
  if (id === 'bracket') {
    const box: FractionRect = { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y - y0) / H };
    shape.setAttribute('d', bracketPath(box));
  }
}
/** The app works its arrowheads out in hundredths of the page; here they go back to the figure's units. */
const headOf = (a: [number, number], b: [number, number]) =>
  (inkArrowHead([{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }], 0.0045, W, H) || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p.split(',').map(Number))
    .map(([x, y]) => `${(x * W) / 100},${(y * H) / 100}`)
    .join(' ');

async function drag(el: HTMLElement, t: Clock, ptr: Pointer, id: Shape, ms: number) {
  const svg = q<SVGSVGElement>(el, '.hc-figure svg');
  const [x0, y0, x1, y1] = DRAG[id];
  // The figure is fitted inside its frame, so the pointer asks the drawing where its units fall.
  const at = (e: number): [number, number] => {
    const m = svg.getScreenCTM()!;
    const r = svg.getBoundingClientRect();
    return [(m.a * (x0 + (x1 - x0) * e) + m.e - r.left) / r.width, (m.d * (y0 + (y1 - y0) * e) + m.f - r.top) / r.height];
  };
  setTool(el, id);
  await ptr.move(600, svg, ...at(0));
  await t.wait(150);
  await t.run(ms, (e) => {
    draw(el, id, e);
    ptr.at(svg, ...at(e));
  }, inOut);
  await t.wait(420);
}

export const shapes: Scene = {
  id: 'shapes',
  covers: ['tool-rect', 'tool-ellipse', 'tool-arrow', 'tool-line', 'tool-bracket', 'pdftools'],
  name: 'Shapes',
  what: 'Point, ring, rule, gather or box: draw on a figure to show yourself how it works.',
  how: (
    <>
      <Braces />
      Pick a shape under More tools above a PDF and drag from where it starts to where it ends.
    </>
  ),
  more: [
    'Arrow runs from where you start to what it points at. Ellipse rings a word or a part. Rectangle boxes a passage.',
    'Line draws a straight rule, under a paragraph or down the margin.',
    'Bracket gathers lines with a brace, on the left or the right as set in its options.',
    'Every shape has its own colour, thickness, and solid, dashed or dotted line.'
  ],
  alt: 'A textbook figure of the water cycle is marked up. An arrow is drawn from the sea to the cloud, an ellipse rings the word Condensation, a dashed line carries the sea level across the hill, a bracket gathers the three stages, and a rectangle boxes the definition.',
  height: 430,
  View: () => (
    <>
      <Bar tools={['select', 'rect', 'ellipse', 'arrow', 'line', 'bracket']} />
      <div className="hc-desk hc-pdf">
        <div className="hc-figure">
          <svg viewBox={`0 0 ${W} ${H}`}>
            <g stroke="none">
              <path d="M24 288H300L262 350H24Z" fill="#a9c3cc" fillOpacity="0.6" />
              <path d="M262 350L300 288C330 262 346 226 372 200C386 186 398 188 408 204C430 238 446 262 470 274V350Z" fill="#c9c1a6" fillOpacity="0.75" />
              <path d="M150 118C122 118 114 84 146 78C146 50 190 38 208 58C226 30 282 34 290 60C324 50 352 78 334 100C330 114 318 118 304 118Z" fill="#e7e5df" />
            </g>
            <g fill="none" stroke="#5b5548" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M150 118C122 118 114 84 146 78C146 50 190 38 208 58C226 30 282 34 290 60C324 50 352 78 334 100C330 114 318 118 304 118Z" />
              <path d="M24 288H300L262 350H24Z" />
              <path d="M262 350L300 288C330 262 346 226 372 200C386 186 398 188 408 204C430 238 446 262 470 274V350Z" />
              <path d="M48 308q9-6 18 0t18 0M130 322q9-6 18 0t18 0M206 306q9-6 18 0t18 0M66 334q9-6 18 0t18 0" strokeOpacity="0.6" />
              <path d="M318 134l-8 20M340 130l-8 20M362 126l-8 20M330 162l-8 20M352 158l-8 20" strokeOpacity="0.75" />
            </g>
            <text x="243" y="96" textAnchor="middle">
              Condensation
            </text>
            <text x="38" y="212">
              Evaporation
            </text>
            <text x="376" y="142">
              Rain
            </text>
            <text x="66" y="372">
              Sea
            </text>
            <text x="352" y="372">
              Land
            </text>
            <text x="520" y="50" className="hc-figtitle">
              The water cycle
            </text>
            {['Evaporation', 'Condensation', 'Rain'].map((s, i) => (
              <text key={s} x="558" y={104 + i * 40}>
                {i + 1}. {s}
              </text>
            ))}
            {['The same water moves between', 'sea, sky and land, and none of', 'it is ever used up.'].map((s, i) => (
              <text key={s} x="526" y={278 + i * 24}>
                {s}
              </text>
            ))}
            <g data-g="arrow" style={{ '--c': COLOR.arrow } as React.CSSProperties}>
              <line data-shape="" />
              <polygon data-head="" />
            </g>
            <g data-g="ellipse" style={{ '--c': COLOR.ellipse } as React.CSSProperties}>
              <ellipse data-shape="" />
            </g>
            <g data-g="line" style={{ '--c': COLOR.line } as React.CSSProperties}>
              <line data-shape="" strokeDasharray="8 6" />
            </g>
            <g data-g="bracket" transform={`scale(${W / 100} ${H / 100})`} style={{ '--c': COLOR.bracket } as React.CSSProperties}>
              <path data-shape="" vectorEffect="non-scaling-stroke" />
            </g>
            <g data-g="rect" style={{ '--c': COLOR.rect } as React.CSSProperties}>
              <rect data-shape="" />
            </g>
          </svg>
        </div>
      </div>
    </>
  ),
  set(el, done) {
    setTool(el, 'select');
    (Object.keys(DRAG) as Shape[]).forEach((id) => draw(el, id, +done));
  },
  async play(el, t, ptr) {
    ptr.at(q(el, '.hc-figure'), 0.44, 0.72);
    ptr.show(true, 'cross');
    await t.wait(800);
    await drag(el, t, ptr, 'arrow', 800);
    await drag(el, t, ptr, 'ellipse', 850);
    await drag(el, t, ptr, 'line', 950);
    await drag(el, t, ptr, 'bracket', 800);
    await drag(el, t, ptr, 'rect', 850);
    ptr.show(false);
  }
};
