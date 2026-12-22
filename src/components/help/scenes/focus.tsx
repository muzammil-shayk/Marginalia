/** Everything around the page steps back, and the tools come only when the pointer asks for them. */
import React from 'react';
import { Grip, Maximize2, Minimize2, SoundOff } from '../../icons';
import { Bar, Key, Sep, Sweep, ToolIcon, type ToolId } from '../parts';
import { fill, keyAway, mix, outCubic, pressKey, q, qq, setTool, sweep, type Scene } from '../stage';

const TOOLS: ToolId[] = ['highlight', 'underline', 'strikeout', 'note'];
const lines = (el: HTMLElement) => qq(el, '.hc-sweep');

/** 0 is the app as usual, 1 is the page alone. */
function calm(el: HTMLElement, e: number) {
  const [side, bar, exit] = [q(el, '.hc-rail'), q(el, '.hc-bar'), q(el, '.hc-exit')];
  side.style.transform = `translateX(${-100 * e}%)`;
  bar.style.transform = `translateY(${-100 * e}%)`;
  side.style.opacity = bar.style.opacity = String(1 - e);
  exit.style.opacity = String(e);
  q(el, '.hc-whale').style.transform = `translate(${mix(Math.round(side.offsetWidth / 2), 0, e)}px, ${mix(bar.offsetHeight, 0, e)}px)`;
  q(el, '.hc-hush').style.opacity = String(e);
}
function tools(el: HTMLElement, e: number) {
  const p = q(el, '.hc-palette');
  p.style.opacity = String(e);
  p.style.transform = `translate(${-10 * (1 - e)}px, -50%)`;
}

export const focus: Scene = {
  id: 'focus',
  covers: ['focus'],
  name: 'Focus mode',
  what: 'Leave nothing on the screen but the page, and bring your tools back only when you reach for them.',
  how: (
    <>
      <Maximize2 />
      Press <kbd>F</kbd> to read with the page alone, and <kbd>F</kbd> or <kbd>Esc</kbd> to come back. With a tool in hand, the first <kbd>Esc</kbd> only puts it down. Your tools are at the edge of the window.
    </>
  ),
  more: [
    <>
      <kbd>T</kbd> brings the tools in or puts them away.
    </>,
    'Drag the tools by their grip to either side of the window; they stay where you leave them.',
    'Selecting words still opens the selection menu, and everything you mark is kept.',
    'The speaker button plays rain, a fan, a stream or soft noise while you read. Move the pointer to the top of the window to reach it; focus mode keeps its own sound and volume.'
  ],
  alt: 'A page of Moby-Dick with a sidebar and a toolbar around it. After the F key is pressed they slide away and the page moves to the middle. The pointer goes to the left edge, where a small column of tools fades in; Highlight is chosen and used on “a damp, drizzly November in my soul”. Then the tools fade out and only the page is left.',
  height: 450,
  View: () => (
    <>
      <div className="hc-hush" />
      <div className="hc-whale">
        <small>Herman Melville, Moby-Dick</small>
        <p>Whenever I find myself growing grim about</p>
        <p>
          the mouth; whenever it is <Sweep t="like">a damp, drizzly</Sweep>
        </p>
        <p>
          <Sweep t="like">November in my soul</Sweep>; whenever I find
        </p>
        <p>myself involuntarily pausing before coffin</p>
        <p>warehouses, and bringing up the rear of</p>
        <p>every funeral I meet; then, I account it high</p>
        <p>time to get to sea as soon as I can.</p>
      </div>
      <Bar tools={['select', 'highlight', 'underline', 'note']}>
        <Sep />
        <span className="hc-title title-hand">Moby-Dick</span>
        <span className="hc-tool">
          <SoundOff />
        </span>
        <span className="hc-tool">
          <Maximize2 />
        </span>
      </Bar>
      <div className="hc-rail">
        {[62, 84, 70, 0, 78, 56, 88, 66].map((w, i) => (
          <i key={i} style={{ width: `${w}%` }} />
        ))}
      </div>
      <Key k="F" />
      <span className="hc-exit on-room">
        <Minimize2 />
      </span>
      <div className="hc-palette on-room">
        <Grip weight="bold" />
        {TOOLS.map((id) => (
          <span key={id} className="hc-tool" data-pick={id}>
            <ToolIcon id={id} />
          </span>
        ))}
      </div>
    </>
  ),
  fit(el) {
    calm(el, el.dataset.calm ? 1 : 0);
  },
  set(el, done) {
    el.dataset.calm = done ? '1' : '';
    setTool(el, 'select');
    keyAway(q(el, '.hc-key'));
    fill(lines(el), +done);
    q(el, '[data-pick=highlight]').removeAttribute('data-active');
    calm(el, +done);
    tools(el, 0);
  },
  async play(el, t, ptr) {
    const cap = q(el, '.hc-key');
    const pick = q(el, '[data-pick=highlight]');
    await t.wait(1100);
    await pressKey(t, cap);
    await t.run(950, (e) => calm(el, e));
    el.dataset.calm = '1';
    keyAway(cap);
    await t.wait(1400);
    ptr.at(q(el, '.hc-whale'), 0.24, 0.85);
    ptr.show(true);
    await t.wait(250);
    const reach = ptr.move(800, q(el, '.hc-palette'), 0.1, 0.62);
    await t.wait(560);
    void t.run(260, (e) => tools(el, e), outCubic);
    await reach;
    await t.wait(350);
    await ptr.move(380, pick);
    await ptr.press(pick);
    pick.setAttribute('data-active', '');
    await t.wait(350);
    const leaving = ptr.move(750, lines(el)[0], 0, 0.6);
    await t.wait(260);
    void t.run(300, (e) => tools(el, 1 - e));
    await leaving;
    ptr.show(true, 'text');
    await t.wait(200);
    await sweep(t, ptr, lines(el), 800);
    await t.wait(300);
    ptr.show(false);
  }
};
