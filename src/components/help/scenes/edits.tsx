/** An essay draft on its second pass: one line goes, one line stays. Two keys, two strokes. */
import React from 'react';
import { Bar, Key, Sweep, ToolIcon } from '../parts';
import { fill, keyAway, pressKey, q, qq, setTool, sweep, type Scene } from '../stage';

export const edits: Scene = {
  id: 'edits',
  covers: ['tool-underline', 'tool-strikeout'],
  name: 'Underline and strike out',
  what: 'Put a line under the words that matter and a line through the ones you doubt, so a draft shows what you think of it.',
  how: (
    <>
      <ToolIcon id="underline" />
      Press <kbd>U</kbd> to underline or <kbd>S</kbd> to strike out, then drag across the words.
    </>
  ),
  more: ['Both take the colour of the theme you are tagging with, or a colour of their own.', 'Strike out never deletes: the words stay readable under the line.'],
  alt: 'A page of an essay draft. After the S key is pressed, a drag strikes out the words “in many ways, arguably,”. After the U key is pressed, a drag underlines “a father who will not look at what he has made”.',
  height: 340,
  View: () => (
    <>
      <Bar tools={['select', 'highlight', 'underline', 'strikeout']}>
        <span className="hc-gap" />
        <Key k="S" />
        <Key k="U" />
      </Bar>
      <div className="hc-desk">
        <div className="hc-draft">
          <small>Essay, second draft</small>
          <p>Frankenstein is not the story of a monster.</p>
          <p>
            It is{' '}
            <Sweep t="like" as="strikeout">
              in many ways, arguably,
            </Sweep>{' '}
            the story of
          </p>
          <p>
            <Sweep t="ask" as="underline">
              a father who will not look
            </Sweep>
          </p>
          <p>
            <Sweep t="ask" as="underline">
              at what he has made
            </Sweep>
            .
          </p>
        </div>
      </div>
    </>
  ),
  set(el, done) {
    setTool(el, done ? 'underline' : 'select');
    qq(el, '.hc-key').forEach(keyAway);
    fill(qq(el, '.hc-sweep'), +done);
  },
  async play(el, t, ptr) {
    const [cut, ...keep] = qq(el, '.hc-sweep');
    const keys = { S: q(el, '[data-key=S]'), U: q(el, '[data-key=U]') };
    ptr.at(q(el, '.hc-draft'), 0.62, 0.86);
    ptr.show(true);
    await t.wait(900);
    await pressKey(t, keys.S);
    setTool(el, 'strikeout');
    await ptr.move(750, cut, 0, 0.6);
    ptr.show(true, 'text');
    keyAway(keys.S);
    await t.wait(200);
    await sweep(t, ptr, [cut], 1250);
    await t.wait(700);
    await pressKey(t, keys.U);
    setTool(el, 'underline');
    await ptr.move(700, keep[0], 0, 0.6);
    keyAway(keys.U);
    await t.wait(200);
    await sweep(t, ptr, keep, 1000);
    await t.wait(300);
    ptr.show(false);
  }
};
