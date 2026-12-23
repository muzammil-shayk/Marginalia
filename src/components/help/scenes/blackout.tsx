/** A letter is about to be sent out: the names go dark, and the copy that leaves has no names in it at all. */
import React from 'react';
import { Download, EyeOff, Search } from '../../icons';
import { Bar } from '../parts';
import { closePop, openPop, outCubic, q, qq, setPop, setTool, soft, type, type Scene } from '../stage';

const Secret: React.FC<{ children: string }> = ({ children }) => (
  <span className="hc-secret">
    {children}
    <i />
  </span>
);
const names = (el: HTMLElement) => qq(el, '.hc-file span');

export const blackout: Scene = {
  id: 'blackout',
  covers: ['blackout'],
  name: 'Black it out',
  what: 'Cover the names in a document before you share it, and take the words underneath out of the copy too.',
  how: (
    <>
      <EyeOff />
      Pick Black it out under More tools above a PDF, drag over the words, then export.
    </>
  ),
  more: [
    'Words covers the text you drag across, Box covers a rectangle, and Freehand covers whatever you draw over. On a scanned page, Words draws a box.',
    'If you choose “Keep the text underneath”, the names are hidden from view but can still be copied or searched in the file.',
    'Removing them turns those pages into pictures, so their other words can no longer be selected or searched. The other pages stay as they are, but the copy loses its bookmarks.',
    'Your own document keeps its words, hidden from search and copying in Marginalia. Only an exported copy can remove them.'
  ],
  alt: 'Three names in a letter are covered with black bars. On export, the app asks what to do with the words underneath, and “Remove the hidden text too” is chosen. In the exported copy, a search for Margaret finds no matches.',
  height: 384,
  View: () => (
    <>
      <Bar tools={['mask']}>
        <span className="hc-optrow">
          <span className="hc-opt" data-on="">
            Words
          </span>
          <span className="hc-opt">Box</span>
          <span className="hc-opt">Freehand</span>
        </span>
        <span className="hc-sep" />
        <span className="hc-file">
          <span>Letter.pdf</span>
          <span>Letter_redacted.pdf</span>
        </span>
        <span className="hc-searching">
          <span>
            <Search />
            <span data-type />
          </span>
          <b>No matches</b>
        </span>
        <span className="hc-tool" data-act="export">
          <Download />
        </span>
      </Bar>
      <div className="hc-desk hc-pdf">
        <div className="hc-letter">
          <p>
            To <Secret>Mrs. Saville</Secret>, England
          </p>
          <p>You will rejoice to hear that no disaster has</p>
          <p>accompanied the commencement of an enterprise…</p>
          <p>
            And now, dear <Secret>Margaret</Secret>, do I not deserve
          </p>
          <p>to accomplish some great purpose?</p>
          <p data-r="">
            Your affectionate brother, <Secret>R. Walton</Secret>
          </p>
        </div>
      </div>
      <div className="hc-pop hc-ask">
        <h4 className="title-hand">Some words are blacked out</h4>
        <p>The words are still in the PDF underneath: anyone with the file can copy them or search for them.</p>
        <div>
          <span className="hc-do">Keep the text underneath</span>
          <span className="hc-do" data-act="remove">
            Remove the hidden text too
          </span>
        </div>
      </div>
    </>
  ),
  set(el, done) {
    setTool(el, 'mask');
    qq(el, '.hc-secret i').forEach((b) => b.style.setProperty('--b', String(+done)));
    setPop(q(el, '.hc-pop'), false);
    names(el).forEach((n, i) => (n.style.opacity = String(+(done === !!i))));
    q(el, '.hc-searching').toggleAttribute('data-on', done);
    q(el, '.hc-searching b').toggleAttribute('data-on', done);
    q(el, '[data-type]').textContent = done ? 'Margaret' : '';
  },
  async play(el, t, ptr) {
    const out = q(el, '[data-act=export]');
    const remove = q(el, '[data-act=remove]');
    ptr.at(q(el, '.hc-letter'), 0.5, 0.85);
    ptr.show(true);
    await t.wait(800);
    for (const s of qq(el, '.hc-secret')) {
      await ptr.move(620, s, 0, 0.55);
      ptr.show(true, 'text');
      await t.wait(120);
      await t.run(620, (e) => {
        q(s, 'i').style.setProperty('--b', String(e));
        ptr.at(s, e, 0.55);
      }, soft);
      await t.wait(200);
    }
    ptr.show(true);
    await ptr.move(850, out);
    await ptr.press(out);
    void openPop(t, q(el, '.hc-pop'));
    await t.wait(1500);
    await ptr.move(750, remove, 0.6, 0.6);
    await t.wait(200);
    await ptr.press(remove);
    void closePop(t, q(el, '.hc-pop'));
    ptr.show(false);
    await t.wait(350);
    const [before, after] = names(el);
    await t.run(320, (e) => {
      before.style.opacity = String(1 - e);
      after.style.opacity = String(e);
    }, outCubic);
    await t.wait(500);
    q(el, '.hc-searching').setAttribute('data-on', '');
    await t.wait(400);
    await type(t, q(el, '[data-type]'), 'Margaret', 95);
    await t.wait(300);
    q(el, '.hc-searching b').setAttribute('data-on', '');
  }
};
