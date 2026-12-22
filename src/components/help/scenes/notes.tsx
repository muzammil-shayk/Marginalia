/** A thought about one line of Jane Eyre: written, settled level with that line, and out of the way when it is not wanted. */
import React from 'react';
import { MoreHorizontal, StickyNote } from '../../icons';
import { Bar, Flag, hue, Key, SelMenu, Sweep, type ThemeId } from '../parts';
import { closePop, fill, keyAway, letGo, openPop, outCubic, placePop, pressKey, q, qq, setPop, spotIn, sweep, type, type Scene } from '../stage';

const NOTE = 'Will: her choice, and what comes next.';
const Slip: React.FC<{ on: string; t: ThemeId; children: string }> = ({ on, t, children }) => (
  <div className="hc-slip" data-on-line={on} style={hue(t)}>
    {children}
  </div>
);
const slip = (el: HTMLElement, id: string) => q(el, `[data-on-line=${id}]`);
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
    'Choose Notes in the margin in the ··· menu to hide or show them. Hidden notes are kept, and still exported.',
    <>
      On a PDF, press <kbd>N</kbd> and click where the note goes. It comes in three styles, coloured by its theme.
    </>,
    'In a TXT, EPUB or DOCX book, + adds a note on the paragraph you are reading, with a title and a quote if you like.'
  ],
  alt: 'The words “an independent will” in Jane Eyre are selected and a note is written about them. After Enter, it settles in the margin level with its line. Pointing at the note lights up its words. Notes in the margin is chosen in the ··· menu, which hides them, and chosen again, which brings them back.',
  height: 372,
  View: () => (
    <>
      <Bar tools={[]}>
        <span className="hc-title title-hand">Jane Eyre</span>
        <span className="hc-gap" />
        <Key k="Enter" />
        <span className="hc-tool" data-more="">
          <MoreHorizontal />
        </span>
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
      <div className="hc-pop" data-pop="more">
        <div className="hc-row" data-margin="">
          <StickyNote />
          Notes in the margin
          <small />
        </div>
      </div>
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
    placePop(el, q(el, '[data-pop=more]'), q(el, '[data-more]'), { dx: 0, gap: 6, end: true });
  },
  set(el, done) {
    qq(el, '.hc-pop').forEach((p) => setPop(p, false));
    keyAway(q(el, '.hc-key'));
    q(el, '[data-type]').textContent = '';
    q(el, '[data-margin] small').textContent = 'On';
    fill([q(el, '[data-name=sel]')], 0);
    q(el, '[data-line=will]').style.setProperty('--a', String(+done));
    qq(el, '.hc-slip').forEach((s) => s.removeAttribute('data-lit'));
    show(slip(el, 'bird'), 1);
    show(slip(el, 'will'), +done);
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
    await t.wait(600);
    keyAway(cap);
    // Pointing at the note lights the words it is about.
    ptr.at(mine, 0.2, 1.7);
    ptr.show(true);
    await ptr.move(550, mine, 0.4, 0.6);
    mine.setAttribute('data-lit', '');
    await t.run(200, (e) => line.style.setProperty('--a', String(1 + e * 0.9)));
    await t.wait(1000);
    const [more, menuMore, row] = [q(el, '[data-more]'), q(el, '[data-pop=more]'), q(el, '[data-margin]')];
    const all = qq(el, '.hc-slip');
    /** Opens the menu and chooses Notes in the margin: `on` is what it then says. */
    const toggle = async (on: boolean) => {
      await ptr.press(more);
      void openPop(t, menuMore);
      await t.wait(250);
      await ptr.move(500, row, 0.4, 0.6);
      row.setAttribute('data-over', '');
      await t.wait(350);
      await ptr.press();
      row.removeAttribute('data-over');
      void closePop(t, menuMore).then(() => (q(row, 'small').textContent = on ? 'On' : 'Off'));
      await t.run(260, (e) => all.forEach((s) => show(s, on ? e : 1 - e)));
    };
    const leaving = ptr.move(850, more);
    await t.wait(180);
    mine.removeAttribute('data-lit');
    await t.run(200, (e) => line.style.setProperty('--a', String(1.9 - e * 0.9)));
    await leaving;
    await toggle(false);
    await t.wait(900);
    await ptr.move(500, more);
    await toggle(true);
    await t.wait(400);
    ptr.show(false);
  }
};
