/** One book is taken down and opened on the desk; another is dragged in among the books of a folder. */
import React from 'react';
import { Folder } from '../../icons';
import { vars } from '../parts';
import { inOut, mix, outCubic, q, qq, spotIn, type Scene } from '../stage';

/** Cloth, stamping (title and bands), thickness and height of each book, as the shelf draws them. */
const BOOKS: Record<string, { title: string; cloth: string; ink: string; w: number; h: number }> = {
  dracula: { title: 'Dracula', cloth: '#5c1a1e', ink: '#e6c67e', w: 40, h: 158 },
  frank: { title: 'Frankenstein', cloth: '#1d4030', ink: '#e6c67e', w: 42, h: 146 },
  walden: { title: 'Walden', cloth: '#1c464b', ink: '#efe8d8', w: 36, h: 168 },
  emma: { title: 'Emma', cloth: '#d3cab8', ink: '#4d1518', w: 42, h: 152 },
  usher: { title: 'The House of Usher', cloth: '#2b2b2d', ink: '#e6c67e', w: 30, h: 162 },
  prelude: { title: 'The Prelude', cloth: '#452338', ink: '#e6c67e', w: 34, h: 146 },
  dubliners: { title: 'Dubliners', cloth: '#1b2a49', ink: '#efe8d8', w: 32, h: 158 },
  nature: { title: 'Nature', cloth: '#b98a2c', ink: '#201a12', w: 26, h: 142 },
  persuasion: { title: 'Persuasion', cloth: '#414e5a', ink: '#efe8d8', w: 38, h: 160 },
  middle: { title: 'Middlemarch', cloth: '#74442a', ink: '#f6dc9e', w: 48, h: 166 }
};
const Spine: React.FC<{ id: string }> = ({ id }) => {
  const b = BOOKS[id];
  return (
    <span className="hc-spine" style={vars({ '--cloth': b.cloth, '--band': b.ink, '--ink': b.ink, width: `${b.w}px`, height: `${b.h}px` })}>
      <b>{b.title}</b>
    </span>
  );
};
/** A book's place on the plank; the space closes and opens with it. */
const Slot: React.FC<{ id: string }> = ({ id }) => (
  <span className="hc-slot" data-slot={id}>
    <Spine id={id} />
  </span>
);
const slot = (el: HTMLElement, id: string) => q(el, `[data-slot=${id}]`);
const spineOf = (el: HTMLElement, id: string) => q(slot(el, id), '.hc-spine');
const width = (s: HTMLElement, id: string, e: number) => {
  s.style.width = `${(BOOKS[id].w + 2) * e}px`;
};

/** The desk opens below and the shelf makes room for it. */
function desk(el: HTMLElement, e: number) {
  q(el, '.hc-room').style.transform = `translateY(${112 * (1 - e)}px)`;
  const d = q(el, '.hc-table');
  d.style.opacity = String(e);
  d.style.transform = `translateY(${40 * (1 - e)}px)`;
}
/** Walden on its way: `e` from its gap on the shelf to the desk, turning from its spine to its cover. */
function fly(el: HTMLElement, e: number) {
  const book = q(el, '.hc-fly');
  const [x1, y1] = spotIn(el, slot(el, 'walden'), 1, 1);
  const [x2, y2] = spotIn(el, q(el, '.hc-stand'), 0.5, 0);
  const turn = inOut(Math.min(1, Math.max(0, (e - 0.12) / 0.8)));
  const up = 20 * Math.max(0, 1 - e * 2.4);
  book.style.transform = `translate(${mix(x1 - 2, x2, e)}px, ${mix(y1 - BOOKS.walden.h, y2, e) - up}px)`;
  q(book, '.hc-box').style.transform = `rotateY(${-90 * turn}deg)`;
  q(book, '.hc-side').style.visibility = turn < 0.99 ? '' : 'hidden';
}
/** The cover opens, and shows its inside once it is past upright. */
function cover(el: HTMLElement, e: number) {
  const c = q(el, '.hc-cover');
  c.style.transform = `rotateY(${90 - 180 * e}deg)`;
  c.toggleAttribute('data-inside', e > 0.5);
  q(el, '.hc-leafs').style.setProperty('--shade', String(1 - e));
}
const note = (el: HTMLElement, e: number) => {
  const n = q(el, '.hc-note');
  n.style.opacity = String(e);
  n.style.transform = `translateX(${14 * (1 - e)}px)`;
};
const count = (el: HTMLElement, n: number) => (q(el, '[data-count]').textContent = String(n));

export const shelf: Scene = {
  id: 'shelf',
  covers: ['shelf'],
  name: 'Your shelf',
  what: 'Everything you add stands on one shelf. Take a book down to open it, and keep the ones that belong together in a folder.',
  how: (
    <>
      <Folder />
      Click a spine to open the book on the desk, then choose Read. Drag a spine onto a folder’s books to put it there.
    </>
  ),
  more: [
    'The desk shows how far you have read and lists the book’s tabs. Click a tab to open the book there, or pick a theme and choose Step through.',
    'Add to folder on the desk, or a right-click on a spine, does the same as dragging. New folder is in the sidebar.',
    'Click the plate under a group to open that folder on a page of its own.',
    'Paper tabs standing out of the top of a book mean it has marks in it, in their theme colours.'
  ],
  alt: 'Books stand on a shelf, two of them together over a plate that reads Gothic. Walden leaves the shelf, turns and opens on the desk below, beside its title and a Read button. Then The House of Usher is dragged in among the Gothic books: they make room, and the plate’s number goes from 2 to 3.',
  height: 500,
  View: () => (
    <>
      <div className="hc-room">
        <div className="hc-plank">
          <div className="hc-group">
            <Slot id="dracula" />
            <Slot id="frank" />
            <span className="hc-slot" data-new="" />
            <span className="hc-plate">
              <Folder />
              Gothic <i data-count="">2</i>
            </span>
          </div>
          <Slot id="walden" />
          <Slot id="emma" />
          <Slot id="usher" />
          <Slot id="prelude" />
          <Slot id="dubliners" />
          <Slot id="nature" />
          <Slot id="middle" />
          <Slot id="persuasion" />
        </div>
      </div>
      <div className="hc-table">
        <div className="hc-stand" />
        <div className="hc-note">
          <h4 className="title-hand">Walden</h4>
          <p>EPUB · 42% completed</p>
          <div>
            <span className="hc-do">Read</span>
            <span className="hc-pill">
              <Folder />
              Add to folder
            </span>
          </div>
        </div>
      </div>
      <div className="hc-fly" style={vars({ '--cloth': BOOKS.walden.cloth, '--band': BOOKS.walden.ink, '--ink': BOOKS.walden.ink })}>
        <div className="hc-box">
          <div className="hc-side">
            <Spine id="walden" />
          </div>
          <div className="hc-leafs">
            <small>Walden</small>
            <p>I went to the woods because I wished to live deliberately.</p>
          </div>
          <div className="hc-cover">
            <b>Walden</b>
          </div>
        </div>
      </div>
      <div className="hc-carried">
        <Spine id="usher" />
      </div>
    </>
  ),
  fit(el) {
    if (el.dataset.open) fly(el, 1);
    if (el.dataset.moved) {
      const [x, y] = spotIn(el, q(el, '[data-new]'), 0, 1);
      q(el, '.hc-carried').style.transform = `translate(${x}px, ${y - BOOKS.usher.h}px)`;
    }
  },
  set(el, done) {
    qq(el, '.hc-spine').forEach((s) => s.removeAttribute('data-lifted'));
    q(el, '.hc-group').removeAttribute('data-drop');
    desk(el, +done);
    note(el, +done);
    for (const id of Object.keys(BOOKS)) width(slot(el, id), id, id === 'usher' && done ? 0 : 1);
    width(q(el, '[data-new]'), 'usher', +done);
    spineOf(el, 'walden').style.visibility = done ? 'hidden' : '';
    spineOf(el, 'usher').style.visibility = done ? 'hidden' : '';
    q(el, '.hc-fly').hidden = !done;
    q(el, '.hc-carried').hidden = !done;
    q(el, '.hc-carried').removeAttribute('data-held');
    el.dataset.open = el.dataset.moved = done ? '1' : '';
    cover(el, +done);
    count(el, done ? 3 : 2);
    this.fit!(el);
  },
  async play(el, t, ptr) {
    const walden = spineOf(el, 'walden');
    const usher = spineOf(el, 'usher');
    const group = q(el, '.hc-group');
    ptr.at(q(el, '.hc-room'), 0.86, 1.3);
    ptr.show(true);
    await t.wait(800);
    await ptr.move(800, walden, 0.5, 0.45);
    walden.setAttribute('data-lifted', '');
    await t.wait(420);
    await ptr.press();
    q(el, '.hc-fly').hidden = false;
    fly(el, 0);
    walden.style.visibility = 'hidden';
    walden.removeAttribute('data-lifted');
    ptr.show(false);
    await Promise.all([t.run(900, (e) => desk(el, e)), t.run(1250, (e) => fly(el, e))]);
    el.dataset.open = '1';
    void t.run(700, (e) => note(el, e), outCubic);
    await t.run(1000, (e) => cover(el, e));
    await t.wait(1100);

    ptr.at(q(el, '.hc-table'), 0.8, 0.4);
    ptr.show(true);
    await ptr.move(800, usher, 0.5, 0.5);
    usher.setAttribute('data-lifted', '');
    await t.wait(350);
    await ptr.press();
    // The one in the hand is a copy; its own place stays until it is put down.
    const carried = q(el, '.hc-carried');
    const lift = (dx: number, dy: number) => {
      const [x, y] = spotIn(el, slot(el, 'usher'), 0, 1);
      carried.style.transform = `translate(${x + dx}px, ${y - BOOKS.usher.h + dy}px)`;
      ptr.at(carried, 0.5, 0.45);
    };
    carried.hidden = false;
    carried.setAttribute('data-held', '');
    lift(0, -20);
    usher.style.visibility = 'hidden';
    usher.removeAttribute('data-lifted');
    const [from] = spotIn(el, slot(el, 'usher'), 0);
    const [to] = spotIn(el, q(el, '[data-new]'), 0);
    await t.run(1050, (e) => {
      lift((to - 26 - from) * e, -20 - 22 * Math.sin(Math.PI * Math.min(1, e * 0.75)));
      group.toggleAttribute('data-drop', e > 0.62);
    });
    await t.wait(450);
    await ptr.press();
    group.removeAttribute('data-drop');
    carried.removeAttribute('data-held');
    const [x, y] = spotIn(el, carried, 0, 0);
    const spot = q(el, '[data-new]');
    void ptr.move(700, q(el, '.hc-table'), 0.86, 0.75);
    await t.run(620, (e) => {
      width(slot(el, 'usher'), 'usher', 1 - e);
      width(spot, 'usher', e);
      const [a, b] = spotIn(el, spot, 0, 1);
      carried.style.transform = `translate(${mix(x, a, e)}px, ${mix(y, b - BOOKS.usher.h, e)}px)`;
    });
    el.dataset.moved = '1';
    count(el, 3);
    await t.wait(500);
    ptr.show(false);
  }
};
