/** A poem, read closely. The colour runs along the words; the tab comes out of the page's edge. */
import React from 'react';
import { Bar, Flag, Sep, Sweep, Tab, THEMES, ToolIcon } from '../parts';
import { fill, outCubic, q, qq, setTool, spotIn, sweep, type Scene } from '../stage';

const POEM = [
  '“Hope” is the thing with feathers',
  'That perches in the soul,',
  'And sings the tune without the words,',
  'And never stops at all,',
  '',
  'And sweetest in the gale is heard;',
  'And sore must be the storm',
  'That could abash the little bird',
  'That kept so many warm.'
];

export const highlight: Scene = {
  id: 'highlight',
  covers: ['tool-highlight', 'reader'],
  name: 'Highlight',
  what: 'Colour a passage and file it under a theme, so its tab on the page edge can bring you back.',
  how: (
    <>
      <ToolIcon id="highlight" />
      Choose Highlight in the toolbar or press <kbd>H</kbd>, then drag across the words.
    </>
  ),
  more: ['Works the same in PDF, TXT, EPUB and DOCX books, and in excerpts you paste.', 'The colour is the theme you are tagging with, so you can find the passage again by theme.'],
  alt: 'The first two lines of a poem are selected with the Highlight tool. Orange spreads across the words, and an orange tab slides out from the edge of the page beside them. Pointing at the tab names its theme, Metaphors, its page and its first words.',
  height: 470,
  View: () => (
    <>
      <Bar tools={['select', 'highlight', 'underline', 'note', 'ink', 'erase']}>
        <Sep />
        <span className="hc-theme">
          <Flag t="like" />
          {THEMES.like.name}
        </span>
      </Bar>
      <div className="hc-desk">
        <div className="hc-poem">
          <Tab t="like" />
          <div className="hc-sheet">
            <small>Emily Dickinson</small>
            {POEM.map((line, i) => (
              <p key={i}>{i < 2 ? <Sweep t="like">{line}</Sweep> : line || '\u00a0'}</p>
            ))}
          </div>
        </div>
      </div>
      <div className="hc-tip">
        <b>
          <Flag t="like" />
          {THEMES.like.name}
        </b>
        <span>Page 12</span>
        <em>“Hope” is the thing with feathers That perches in…</em>
      </div>
    </>
  ),
  set(el, done) {
    setTool(el, done ? 'highlight' : 'select');
    fill(qq(el, '.hc-sweep'), +done);
    const tab = q(el, '.hc-tab');
    tab.style.transform = done ? '' : 'translateX(-46px)';
    tab.toggleAttribute('data-lit', done);
    q(el, '.hc-tip').toggleAttribute('data-on', done);
    this.fit!(el);
  },
  /** The tab level with its line; the tab's name beside it, or below it when the stage is narrow. */
  fit(el) {
    const leaf = q(el, '.hc-poem');
    const tip = q(el, '.hc-tip');
    const y = spotIn(leaf, q(el, '.hc-sweep'))[1];
    q(el, '.hc-tab').style.top = `${Math.round(y - 9)}px`;
    const x = spotIn(el, leaf, 1, 0)[0] + 36;
    const mid = spotIn(el, leaf, 0, 0)[1] + y;
    const beside = x + tip.offsetWidth < el.clientWidth - 10;
    tip.style.left = `${Math.round(beside ? x : el.clientWidth - tip.offsetWidth - 10)}px`;
    tip.style.top = `${Math.round(beside ? mid - tip.offsetHeight / 2 : mid + 22)}px`;
  },
  async play(el, t, ptr) {
    const tool = q(el, '[data-tool=highlight]');
    const lines = qq(el, '.hc-sweep');
    const tab = q(el, '.hc-tab');
    ptr.at(q(el, '.hc-sheet'), 0.66, 0.62);
    ptr.show(true);
    await t.wait(700);
    await ptr.move(750, tool);
    await ptr.press(tool);
    setTool(el, 'highlight');
    await t.wait(350);
    await ptr.move(700, lines[0], 0, 0.55);
    ptr.show(true, 'text');
    await t.wait(300);
    await sweep(t, ptr, lines, 1200);
    await t.wait(250);
    await t.run(620, (e) => (tab.style.transform = `translateX(${-46 * (1 - e)}px)`), outCubic);
    ptr.show(true);
    await t.wait(350);
    await ptr.move(750, tab, 0.68, 0.8);
    tab.setAttribute('data-lit', '');
    q(el, '.hc-tip').setAttribute('data-on', '');
  }
};
