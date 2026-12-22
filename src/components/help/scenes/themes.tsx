/** A theme made on the spot, then a second one on the same words: two tabs on the page's edge. */
import React from 'react';
import { Check, Palette } from '../../icons';
import { ExtraDot, hue, SelMenu, Sweep, Tab, THEMES, type ThemeId } from '../parts';
import { closePop, fill, letGo, openPop, outCubic, placePop, q, qq, setPop, spotIn, sweep, type, type Clock, type Pointer, type Scene } from '../stage';

const SWATCHES = ['#e06d53', '#2d6a4f', '#3b5a70', THEMES.new.color, '#bc4749'];
const Labelled: React.FC<{ t: ThemeId }> = ({ t }) => (
  <div className="hc-named" data-tab={t}>
    <Tab t={t} />
    <span>{THEMES[t].name}</span>
  </div>
);
const lines = (el: HTMLElement) => qq(el, '[data-name=sel]');
const paint = (el: HTMLElement, v: number) => qq(el, '.hc-full').forEach((m) => m.style.setProperty('--a', String(v)));
const active = (el: HTMLElement, id: ThemeId, on = true) => q(el, `[data-theme=${id}]`).toggleAttribute('data-active', on);

async function select(el: HTMLElement, t: Clock, ptr: Pointer, ms: number) {
  await ptr.move(650, lines(el)[0], 0, 0.6);
  ptr.show(true, 'text');
  await t.wait(150);
  await sweep(t, ptr, lines(el), ms);
  void openPop(t, q(el, '.hc-pop'));
  ptr.show(true);
  await t.wait(350);
}
async function mark(el: HTMLElement, t: Clock, ptr: Pointer) {
  const button = q(el, '[data-act=highlight]');
  await ptr.move(600, button);
  await ptr.press(button);
  void closePop(t, q(el, '.hc-pop'));
}
async function tab(el: HTMLElement, t: Clock, id: ThemeId) {
  const n = q(el, `[data-tab=${id}]`);
  await t.run(520, (e) => n.style.setProperty('--in', `${-46 * (1 - e)}px`), outCubic);
  n.setAttribute('data-lit', '');
}

export const themes: Scene = {
  id: 'themes',
  covers: ['tagging', 'overlap', 'thememanager'],
  name: 'Themes',
  what: 'File each mark under an idea of your own, and let one passage belong to more than one, so you can follow every idea through the book.',
  how: (
    <>
      <Palette />
      Press <kbd>1</kbd> to <kbd>9</kbd>, or click the theme in the toolbar, to choose what new marks go under. New theme in the selection menu makes one.
    </>
  ),
  more: [
    'New marks take the colour of the theme you picked.',
    'Turn on several themes in the selection menu, or mark the same words again under another one. The mark keeps its first colour, with a small dot for every extra theme.',
    'Create, rename, recolour and delete themes in Settings.'
  ],
  alt: 'Two lines of Emerson are selected. A new theme named Solitude is typed into the selection menu, given a plum colour and used to highlight them, and its tab slides out of the page’s edge. The same lines are selected again and Questions is added: a small dot appears before the mark, and a second tab slides out beside the first.',
  height: 384,
  View: () => (
    <>
      <div className="hc-desk">
        <div className="hc-emerson">
          <Labelled t="new" />
          <Labelled t="ask" />
          <div className="hc-sheet">
            <small>Ralph Waldo Emerson, Nature</small>
            <p>
              <ExtraDot t="ask" />
              <span className="hc-full" style={hue('new')}>
                <Sweep t="new" as="select" name="sel">
                  But if a man would be alone,
                </Sweep>
              </span>
            </p>
            <p>
              <span className="hc-full" style={hue('new')}>
                <Sweep t="new" as="select" name="sel">
                  let him look at the stars.
                </Sweep>
              </span>
            </p>
            <p>The rays that come from those</p>
            <p>heavenly worlds will separate</p>
            <p>between him and what he touches.</p>
          </div>
        </div>
      </div>
      <SelMenu themes={['key', 'ask', 'like', 'new']}>
        <div className="hc-make">
          <span className="hc-input">
            <span data-type />
            <i />
            <em>New theme name</em>
          </span>
          {SWATCHES.map((c) => (
            <span key={c} className="hc-swatch" data-swatch={c} style={{ '--c': c } as React.CSSProperties} />
          ))}
          <span className="hc-tool" data-create>
            <Check weight="bold" />
          </span>
        </div>
      </SelMenu>
    </>
  ),
  fit(el) {
    const page = q(el, '.hc-emerson');
    const [a, b] = lines(el);
    placePop(el, q(el, '.hc-pop'), b, { dx: 0 });
    q(el, '[data-tab=new]').style.top = `${Math.round(spotIn(page, a)[1] - 9)}px`;
    q(el, '[data-tab=ask]').style.top = `${Math.round(spotIn(page, a)[1] + 13)}px`;
  },
  set(el, done) {
    const pop = q(el, '.hc-pop');
    setPop(pop, false);
    pop.removeAttribute('data-making');
    q(el, '[data-theme=new]').hidden = !done;
    q(el, '[data-type]').textContent = '';
    qq(el, '[data-active]').forEach((x) => x.removeAttribute('data-active'));
    active(el, 'key', !done);
    fill(lines(el), 0);
    paint(el, +done);
    q(el, '.hc-dot').style.setProperty('--s', String(+done));
    qq(el, '[data-tab]').forEach((n) => {
      n.style.setProperty('--in', done ? '0px' : '-46px');
      n.toggleAttribute('data-lit', done);
    });
    this.fit!(el);
  },
  async play(el, t, ptr) {
    const pop = q(el, '.hc-pop');
    const make = q(el, '[data-act=new]');
    const swatch = q(el, `[data-swatch="${THEMES.new.color}"]`);
    const create = q(el, '[data-create]');
    ptr.at(q(el, '.hc-sheet'), 0.7, 0.8);
    ptr.show(true);
    await t.wait(700);
    await select(el, t, ptr, 750);
    await ptr.move(600, make);
    await ptr.press(make);
    pop.setAttribute('data-making', '');
    await t.wait(250);
    await type(t, q(el, '[data-type]'), THEMES.new.name, 80);
    await ptr.move(450, swatch);
    await ptr.press();
    swatch.setAttribute('data-active', '');
    await t.wait(150);
    await ptr.move(400, create);
    await ptr.press(create);
    pop.removeAttribute('data-making');
    q(el, '[data-theme=new]').hidden = false;
    active(el, 'key', false);
    active(el, 'new');
    await t.wait(500);
    await mark(el, t, ptr);
    void letGo(t, lines(el));
    await t.run(240, (e) => paint(el, e));
    await tab(el, t, 'new');
    await t.wait(900);
    await select(el, t, ptr, 450);
    await ptr.move(500, q(el, '[data-theme=ask]'));
    await ptr.press(q(el, '[data-theme=ask]'));
    active(el, 'ask');
    await t.wait(250);
    await mark(el, t, ptr);
    void letGo(t, lines(el));
    ptr.show(false);
    await t.run(320, (e) => q(el, '.hc-dot').style.setProperty('--s', String(e)), outCubic);
    await tab(el, t, 'ask');
  }
};
