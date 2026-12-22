/** One mark in one stanza: it changes colour, goes, and comes back. Nothing else on the page moves. */
import React from 'react';
import { Undo2 } from '../../icons';
import { Bar, Flag, hue, Key, Sep, THEMES, ToolIcon } from '../parts';
import { closePop, keyAway, openPop, placePop, pressKey, q, qq, setPop, setTool, type Scene } from '../stage';
import { MOD, REDO } from '../shortcutList';

const CHIPS = ['key', 'ask', 'like'] as const;
/** The mark's two colours lie over each other: `ask` is how far it has changed, `a` how much of it is there. */
const look = (el: HTMLElement, ask: number, a: number) => {
  const [first, second] = qq(el, '.hc-coat');
  first.style.opacity = String((1 - ask) * a);
  second.style.opacity = String(ask * a);
};

export const undo: Scene = {
  id: 'undo',
  covers: ['tool-select', 'tool-erase', 'tool-undo'],
  name: 'Change your mind',
  what: 'Recolour a mark, rub it out or bring it back, so you can mark freely and decide later.',
  how: (
    <>
      <Undo2 />
      Click a mark to change it; <kbd>{MOD}Z</kbd> undoes. On a PDF, <kbd>E</kbd> then a click erases; in other books, select the mark and press <kbd>Delete</kbd>.
    </>
  ),
  more: [
    <>
      On a PDF, Select, the arrow (<kbd>V</kbd>), picks up any mark: recolour, restyle or link it, or drag it and its corners to move or resize it.
    </>,
    <>
      Redo with <kbd>{REDO}</kbd>, or use the two curved arrows. Undo takes back a mark, an edit or a delete.
    </>,
    <>
      <kbd>Delete</kbd> removes the selected mark.
    </>
  ],
  alt: 'A green mark on a line of Blake is clicked and turned violet from its menu. With the eraser it is clicked and disappears. Then undo is pressed and the violet mark is back.',
  height: 330,
  View: () => (
    <>
      <Bar tools={['select', 'highlight', 'erase']}>
        <Sep />
        <span className="hc-tool" data-tool="undo">
          <Undo2 />
        </span>
        <span className="hc-gap" />
        <Key k="E" />
        <Key k={`${MOD}Z`} name="undo" />
      </Bar>
      <div className="hc-desk">
        <div className="hc-blake">
          <p>To see a World in a Grain of Sand</p>
          <p>
            And a Heaven in a{' '}
            <span className="hc-words" data-name="mark">
              <span className="hc-coat" style={hue('key')} />
              <span className="hc-coat" style={hue('ask')} />
              <span className="hc-front">Wild Flower,</span>
            </span>
          </p>
          <p>Hold Infinity in the palm of your hand</p>
          <p>And Eternity in an hour.</p>
        </div>
      </div>
      <div className="hc-pop" data-pop="mark">
        <div className="hc-chips">
          {CHIPS.map((t) => (
            <span key={t} className="hc-chip" data-theme={t}>
              <Flag t={t} />
              {THEMES[t].name}
            </span>
          ))}
        </div>
      </div>
    </>
  ),
  fit(el) {
    placePop(el, q(el, '.hc-pop'), q(el, '[data-name=mark]'), { dx: -70 });
  },
  set(el, done) {
    setTool(el, 'select');
    qq(el, '.hc-key').forEach(keyAway);
    setPop(q(el, '.hc-pop'), false);
    q(el, '[data-name=mark]').removeAttribute('data-picked');
    qq(el, '.hc-chip').forEach((c) => c.toggleAttribute('data-active', c.dataset.theme === (done ? 'ask' : 'key')));
    look(el, +done, 1);
    this.fit!(el);
  },
  async play(el, t, ptr) {
    const mark = q(el, '[data-name=mark]');
    const pop = q(el, '.hc-pop');
    const chip = q(el, '[data-theme=ask]');
    const keys = { e: q(el, '[data-key=E]'), undo: q(el, '[data-key=undo]') };
    ptr.at(q(el, '.hc-blake'), 0.9, 0.95);
    ptr.show(true);
    await t.wait(800);
    await ptr.move(700, mark, 0.5, 0.6);
    await ptr.press();
    mark.setAttribute('data-picked', '');
    void openPop(t, pop);
    await t.wait(450);
    await ptr.move(500, chip);
    await ptr.press(chip);
    setTool(el, 'select');
    qq(el, '.hc-chip').forEach((c) => c.toggleAttribute('data-active', c === chip));
    await t.run(320, (e) => look(el, e, 1));
    await t.wait(800);
    void closePop(t, pop);
    mark.removeAttribute('data-picked');
    await t.wait(400);
    await pressKey(t, keys.e);
    setTool(el, 'erase');
    await ptr.move(500, mark, 0.6, 0.6);
    await ptr.press();
    keyAway(keys.e);
    await t.run(260, (e) => look(el, 1, 1 - e));
    await ptr.move(600, mark, 1.35, 3.4);
    await t.wait(700);
    await pressKey(t, keys.undo);
    await t.run(320, (e) => look(el, 1, e));
    ptr.show(false);
    await t.wait(500);
    keyAway(keys.undo);
  }
};
