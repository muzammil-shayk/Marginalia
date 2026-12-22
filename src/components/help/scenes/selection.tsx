/** Darwin naming his idea. The same two words are picked up three times, and each choice from the menu does something else to them. */
import React from 'react';
import { Highlighter } from '../../icons';
import { hue, SelMenu, Sweep } from '../parts';
import { closePop, fill, letGo, openPop, placePop, q, qq, setPop, soft, type Clock, type Pointer, type Scene } from '../stage';

const words = (el: HTMLElement) => q(el, '[data-name=words]');
const layer = (el: HTMLElement, id: string) => q(el, `[data-layer="${id}"]`);

/** Drag across the words, then let the menu open above them. */
async function pick(el: HTMLElement, t: Clock, ptr: Pointer, ms: number) {
  const w = words(el);
  await ptr.move(500, w, 0, 0.6);
  ptr.show(true, 'text');
  await t.run(ms, (e) => {
    fill([w], e);
    ptr.at(w, e, 0.6);
  }, soft);
  void openPop(t, q(el, '.hc-pop'));
  ptr.show(true);
  await t.wait(250);
}
async function choose(el: HTMLElement, t: Clock, ptr: Pointer, act: string, then: string) {
  const button = q(el, `[data-act="${act}"]`);
  await ptr.move(650, button);
  await ptr.press(button);
  void closePop(t, q(el, '.hc-pop'));
  void letGo(t, [words(el)]);
  await t.run(260, (e) => (layer(el, then).style.opacity = String(e)));
  await t.wait(750);
}

export const selection: Scene = {
  id: 'selection',
  covers: ['popover', 'terminology'],
  name: 'The selection menu',
  what: 'Select any words and a menu opens beside them, so you can mark, react or write a note without going to the toolbar.',
  how: (
    <>
      <Highlighter />
      Drag across the words, pick a theme if you like, then choose what to do with them.
    </>
  ),
  more: [
    'Highlight, underline, strike out, react with a question mark, an asterisk or an exclamation mark, write a sticky note, or copy the quote with its reference.',
    'The tag button marks a term or a piece of jargon, always in the terminology colour set in Settings, and My Margins Tracker lists your terms by book.',
    'Marks add up: choosing something new never removes what is already there.'
  ],
  alt: 'The words “Natural Selection” are selected three times, and each time the menu opens above them. The first choice underlines them, the second puts an exclamation mark beside them, and the tag button marks them as a term in blue.',
  height: 350,
  View: () => (
    <>
      <div className="hc-desk">
        <div className="hc-darwin">
          <p>I have called this principle, by which</p>
          <p>each slight variation, if useful,</p>
          <p>is preserved, by the term of</p>
          <p>
            <span className="hc-stamp" data-layer="!" style={hue('ask')}>
              !
            </span>
            <span className="hc-words">
              <span data-layer="terminology" className="hc-term" style={hue('term')} />
              <span data-layer="underline" className="hc-under" style={hue('ask')} />
              <Sweep t="ask" as="select" name="words">
                Natural Selection
              </Sweep>
            </span>
            , in order to mark
          </p>
          <p>its relation to man’s power of selection.</p>
        </div>
      </div>
      <SelMenu />
    </>
  ),
  fit(el) {
    placePop(el, q(el, '.hc-pop'), words(el), { above: true, dx: -14 });
  },
  set(el, done) {
    fill([words(el)], 0);
    qq(el, '[data-layer]').forEach((x) => (x.style.opacity = String(+done)));
    setPop(q(el, '.hc-pop'), false);
    qq(el, '.hc-chip').forEach((c) => c.removeAttribute('data-active'));
    this.fit!(el);
  },
  async play(el, t, ptr) {
    const theme = q(el, '[data-theme=ask]');
    ptr.at(q(el, '.hc-darwin'), 0.6, 0.95);
    ptr.show(true);
    await t.wait(800);
    await pick(el, t, ptr, 900);
    await ptr.move(500, theme);
    await ptr.press(theme);
    theme.setAttribute('data-active', '');
    await t.wait(150);
    await choose(el, t, ptr, 'underline', 'underline');
    await pick(el, t, ptr, 550);
    await choose(el, t, ptr, '!', '!');
    await pick(el, t, ptr, 550);
    await choose(el, t, ptr, 'terminology', 'terminology');
    await ptr.move(700, words(el), 1.5, 2.6);
    ptr.show(false);
  }
};
