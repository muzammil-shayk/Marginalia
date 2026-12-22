/** A thought about one line of Jane Eyre: written, settled level with that line, and out of the way when it is not wanted. */
import React from 'react';
import { StickyNote } from '../../icons';
import { Bar, Flag, hue, Key, SelMenu, Sweep, type ThemeId } from '../parts';
import { closePop, fill, keyAway, letGo, openPop, outCubic, placePop, pressKey, q, qq, setPop, spotIn, sweep, type, type Scene } from '../stage';

const NOTE = 'Will: her choice, and what comes next.';
const Slip: React.FC<{ on: string; t: ThemeId; children: string }> = ({ on, t, children }) => (
  <div className="hc-slip" data-on-line={on} style={hue(t)}>
    {children}
  </div>
);
const slip = (el: HTMLElement, id: string) => q(el, `[data-on-line=${id}]`);
const pill = (el: HTMLElement, notes: number) => (q(el, '.hc-pill b').textContent = `2 marks · ${notes} ${notes === 1 ? 'note' : 'notes'}`);
/** 1 is in its place, 0 is gone; a new note comes down to its line, hidden ones only fade. */
const show = (n: HTMLElement, a: number, drop = 0) => {
  n.style.opacity = String(a);
  n.style.transform = `translateY(${-drop * (1 - a)}px)`;
};

export const notes: Scene = {
  id: 'notes',
  covers: ['tool-note', 'tool-addnote', 'margin', 'tool-notes'],
  name: 'Notes in the margin',
  what: 'Write a thought beside the line that caused it, and find it there again when you come back.',
  how: (
    <>
      <StickyNote />
      Select words and choose the note button. <kbd>Enter</kbd> saves, <kbd>Shift</kbd> <kbd>Enter</kbd> starts a new line.
    </>
  ),
  more: [
    'A note sits in the margin level with its line, and pointing at it lights up its words.',
    // The next step gives PDFs "Show/hide margin notes": drop "In TXT, EPUB and DOCX books," then.
    'In TXT, EPUB and DOCX books, the pill in the toolbar counts your marks and notes. Click it to hide or show the margin notes.',
    <>
      On a PDF, press <kbd>N</kbd> and click where the note goes. It comes in three styles, coloured by its theme.
    </>,
    'In a TXT, EPUB or DOCX book, + adds a note on the paragraph you are reading, with a title and a quote if you like.'
  ],
  alt: 'The words “an independent will” in Jane Eyre are selected and a note is written about them. After Enter, it settles in the margin level with its line. Pointing at the note lights up its words. A click on the pill in the toolbar hides the margin notes, and another brings them back.',
  height: 372,
  View: () => (
    <>
      <Bar tools={[]}>
        <span className="hc-pill">
          <StickyNote />
          <b>2 marks · 1 note</b>
        </span>
        <span className="hc-gap" />
        <Key k="Enter" />
      </Bar>
      <div className="hc-desk">
        <div className="hc-eyre">
          <div>
            <p>
              “I am no{' '}
              <span className="hc-mk" data-line="bird" style={hue('like')}>
                bird; and no net
              </span>{' '}
              ensnares me;
            </p>
            <p>I am a free human being</p>
            <p>
              with{' '}
              <span className="hc-mk" data-line="will" style={hue('ask')}>
                <Sweep t="ask" as="select" name="sel">
                  an independent will
                </Sweep>
              </span>
              ,
            </p>
            <p>which I now exert to leave you.”</p>
            <p>Another effort set me at liberty,</p>
            <p>and I stood erect before him.</p>
          </div>
        </div>
        <Slip on="bird" t="like">
          He called her a wild, frantic bird.
        </Slip>
        <Slip on="will" t="ask">
          {NOTE}
        </Slip>
      </div>
      <SelMenu />
      <div className="hc-pop hc-writer" data-pop="write">
        <div className="title-hand">
          <Flag t="ask" />
          Comment
        </div>
        <q>an independent will</q>
        <p>
          <span data-type />
          <i />
        </p>
      </div>
    </>
  ),
  fit(el) {
    const desk = q(el, '.hc-desk');
    for (const id of ['bird', 'will']) slip(el, id).style.top = `${Math.round(spotIn(desk, q(el, `[data-line=${id}]`), 0, 0)[1] - 6)}px`;
    placePop(el, q(el, '[data-pop=select]'), q(el, '[data-line=will]'), { dx: -20 });
  },
  set(el, done) {
    qq(el, '.hc-pop').forEach((p) => setPop(p, false));
    keyAway(q(el, '.hc-key'));
    q(el, '[data-type]').textContent = '';
    q(el, '.hc-pill').setAttribute('data-active', '');
    fill([q(el, '[data-name=sel]')], 0);
    q(el, '[data-line=will]').style.setProperty('--a', String(+done));
    qq(el, '.hc-slip').forEach((s) => s.removeAttribute('data-lit'));
    show(slip(el, 'bird'), 1);
    show(slip(el, 'will'), +done);
    pill(el, done ? 2 : 1);
    this.fit!(el);
  },
  async play(el, t, ptr) {
    const [line, words, mine] = [q(el, '[data-line=will]'), q(el, '[data-name=sel]'), slip(el, 'will')];
    const [menu, writer] = [q(el, '[data-pop=select]'), q(el, '[data-pop=write]')];
    const button = q(el, '[data-act=note]');
    const cap = q(el, '.hc-key');
    ptr.at(q(el, '.hc-eyre > div'), 0.6, 1.25);
    ptr.show(true);
    await t.wait(700);
    await ptr.move(650, words, 0, 0.6);
    ptr.show(true, 'text');
    await t.wait(150);
    await sweep(t, ptr, [words], 850);
    void openPop(t, menu);
    ptr.show(true);
    await t.wait(300);
    await ptr.move(650, button);
    await ptr.press(button);
    void closePop(t, menu);
    void openPop(t, writer);
    ptr.show(false);
    await t.wait(400);
    await type(t, q(el, '[data-type]'), NOTE, 48);
    await t.wait(350);
    await pressKey(t, cap);
    void closePop(t, writer);
    void letGo(t, [words]);
    await t.run(240, (e) => line.style.setProperty('--a', String(e)));
    await t.run(520, (e) => show(mine, e, 16), outCubic);
    pill(el, 2);
    await t.wait(600);
    keyAway(cap);
    // Pointing at the note lights the words it is about.
    ptr.at(mine, 0.2, 1.7);
    ptr.show(true);
    await ptr.move(550, mine, 0.4, 0.6);
    mine.setAttribute('data-lit', '');
    await t.run(200, (e) => line.style.setProperty('--a', String(1 + e * 0.9)));
    await t.wait(1000);
    const toggle = q(el, '.hc-pill');
    const leaving = ptr.move(850, toggle);
    await t.wait(180);
    mine.removeAttribute('data-lit');
    await t.run(200, (e) => line.style.setProperty('--a', String(1.9 - e * 0.9)));
    await leaving;
    const all = qq(el, '.hc-slip');
    await ptr.press();
    toggle.removeAttribute('data-active');
    await t.run(260, (e) => all.forEach((s) => show(s, 1 - e)));
    await t.wait(1000);
    await ptr.press();
    toggle.setAttribute('data-active', '');
    await t.run(260, (e) => all.forEach((s) => show(s, e)));
    await t.wait(400);
    ptr.show(false);
  }
};
