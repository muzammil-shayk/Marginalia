/** One file carries a poem and its marks to someone else. Then a day's marks are lost, and an earlier copy brings them back. */
import React from 'react';
import { Check, FileText, History, Student } from '../../icons';
import { hue, Tab, type ThemeId } from '../parts';
import { clamp01, closePop, mix, openPop, outCubic, placePop, q, qq, setPop, spotIn, type Scene } from '../stage';

const POEM: { words: [string, string?, string?]; t?: ThemeId }[] = [
  { words: ['That kept so many warm.'] },
  { words: ['I’ve heard it in ', 'the chillest land', ','], t: 'like' },
  { words: ['And on ', 'the strangest sea', ';'], t: 'key' },
  { words: ['Yet, never, in extremity,'] },
  { words: ['It asked ', 'a crumb of me', '.'], t: 'ask' }
];
const COUNT = 3;
const BACKUPS = [
  { when: 'Today, 09:12', marks: 1 },
  { when: 'Yesterday, 16:05', marks: COUNT },
  { when: 'Yesterday, 11:40', marks: 2 }
];
const Window: React.FC<{ who: 'teacher' | 'student'; name: string; button: React.ReactNode }> = ({ who, name, button }) => (
  <div className="hc-window" data-who={who}>
    <div className="hc-winbar">
      <b>{name}</b>
      <span className="hc-pill" data-button="">
        {button}
      </span>
    </div>
    <div className="hc-winpage">
      <div className="hc-hope">
        <small>Emily Dickinson, “Hope”</small>
        {POEM.map(({ words: [a, b, c], t }) => (
          <p key={a}>
            {t && <Tab t={t} out={14} />}
            {a}
            {b && (
              <span className="hc-full" style={hue(t!)}>
                {b}
              </span>
            )}
            {c}
          </p>
        ))}
      </div>
    </div>
    <p className="hc-said" />
  </div>
);
const win = (el: HTMLElement, who: 'teacher' | 'student') => q(el, `[data-who=${who}]`);
/** The student's marks and their tabs, each 0 to 1. */
function mark(el: HTMLElement, i: number, e: number) {
  const w = win(el, 'student');
  qq(w, '.hc-full')[i].style.setProperty('--a', String(e));
  qq(w, '.hc-tab')[i].style.transform = `translateX(${-24 * (1 - e)}px)`;
}
const LOST = 'Next day: all marks erased by mistake.';
const BACK = `Restored ${COUNT} marks from Yesterday, 16:05.`;
const says = (el: HTMLElement, who: 'teacher' | 'student', text: string, e = 1) => {
  const p = q(win(el, who), '.hc-said');
  p.textContent = text;
  p.style.opacity = String(e);
};
const page = (el: HTMLElement, e: number) => {
  const p = q(win(el, 'student'), '.hc-hope');
  p.style.opacity = String(e);
  q(el, '.hc-drop').style.opacity = String(1 - clamp01(e * 2));
};
/** The pack on its way, `e` from the teacher's button to the student's empty window. */
function carry(el: HTMLElement, e: number) {
  const file = q(el, '.hc-packfile');
  const [w, h] = [file.offsetWidth / 2, file.offsetHeight / 2];
  const [x1, y1] = spotIn(el, q(win(el, 'teacher'), '.hc-winpage'), 0.5, 0.45);
  const [x2, y2] = spotIn(el, q(win(el, 'student'), '.hc-winpage'), 0.5, 0.45);
  file.style.transform = `translate(${mix(x1, x2, e) - w}px, ${mix(y1, y2, e) - h}px)`;
}

export const packs: Scene = {
  id: 'packs',
  covers: ['classpack', 'archive'],
  name: 'Class packs and backups',
  what: 'Hand someone a reading with your marks already in it, and bring back an earlier copy of your marks if something goes wrong.',
  how: (
    <>
      <Student />
      Choose Export, then Save class pack. It opens from Add Document. For an earlier copy of your marks, choose Export, then Restore marks.
    </>
  ),
  more: [
    'A class pack is one file, for a USB stick or a shared folder. It needs no account and no internet, and the reader’s own marks go on top.',
    'The last five copies of each document’s marks are kept, and your marks of the moment are saved as one more before an old copy comes back.',
    'Import marks (JSON) adds the marks from a file you exported.',
    'If words are blacked out, the class pack carries a copy with those words removed.'
  ],
  alt: 'Two windows side by side. The teacher’s shows a poem by Emily Dickinson with three marks; Save class pack is pressed and one file moves across to the student’s empty window, where the poem opens with the same three marks. Later the student’s marks are gone. Restore marks lists earlier copies; yesterday’s, with three marks, is chosen, and the marks come back.',
  height: 420,
  View: () => (
    <>
      <div className="hc-desk">
        <div className="hc-windows">
          <Window who="teacher" name="Teacher" button="Save class pack" />
          <Window
            who="student"
            name="Student"
            button={
              <>
                <History />
                Restore marks…
              </>
            }
          />
        </div>
      </div>
      <span className="hc-drop">Add Document</span>
      <div className="hc-packfile">
        <FileText />
        <span>
          Hope<small>.marginalia-class</small>
        </span>
      </div>
      <div className="hc-pop hc-backups">
        <h4 className="title-hand">Restore marks</h4>
        {BACKUPS.map((b, i) => (
          <div key={b.when} className="hc-row" data-backup={i}>
            <span>{b.when}</span>
            <small>
              {b.marks} {b.marks === 1 ? 'mark' : 'marks'}
            </small>
            <Check weight="bold" />
          </div>
        ))}
        <p>
          <span className="hc-do" data-restore="">
            Restore
          </span>
        </p>
      </div>
    </>
  ),
  fit(el) {
    const [x, y] = spotIn(el, q(win(el, 'student'), '.hc-winpage'), 0.5, 0.45);
    const drop = q(el, '.hc-drop');
    drop.style.transform = `translate(${Math.round(x - drop.offsetWidth / 2)}px, ${Math.round(y - drop.offsetHeight / 2)}px)`;
    placePop(el, q(el, '.hc-pop'), q(win(el, 'student'), '[data-button]'), { end: true, dx: 0, gap: 8 });
  },
  set(el, done) {
    setPop(q(el, '.hc-pop'), false);
    qq(el, '[data-backup]').forEach((b) => b.removeAttribute('data-active'));
    qq(el, '[data-over]').forEach((b) => b.removeAttribute('data-over'));
    q(win(el, 'student'), '[data-button]').style.opacity = String(+done);
    q(el, '.hc-packfile').style.opacity = '0';
    page(el, +done);
    for (let i = 0; i < COUNT; i++) mark(el, i, +done);
    says(el, 'teacher', 'Class pack saved.', +done);
    says(el, 'student', BACK, +done);
    this.fit!(el);
  },
  async play(el, t, ptr) {
    const [save, restore] = [q(win(el, 'teacher'), '[data-button]'), q(win(el, 'student'), '[data-button]')];
    const file = q(el, '.hc-packfile');
    ptr.at(q(win(el, 'teacher'), '.hc-winpage'), 0.7, 0.85);
    ptr.show(true);
    await t.wait(1100);
    await ptr.move(650, save);
    await ptr.press(save);
    ptr.show(false);
    carry(el, 0);
    await t.run(300, (e) => {
      file.style.opacity = String(e);
      says(el, 'teacher', 'Class pack saved.', e);
      carry(el, 0);
    }, outCubic);
    await t.wait(450);
    await t.run(1100, (e) => carry(el, e));
    await t.wait(250);
    await t.run(480, (e) => {
      file.style.opacity = String(1 - clamp01(e * 1.6));
      page(el, clamp01(e * 1.6 - 0.6));
    });
    for (let i = 0; i < COUNT; i++) {
      void t.run(420, (e) => mark(el, i, e), outCubic);
      await t.wait(190);
    }
    await t.wait(1500);

    await t.run(400, (e) => {
      for (let i = 0; i < COUNT; i++) mark(el, i, 1 - e);
      restore.style.opacity = String(e);
      says(el, 'student', LOST, e);
    });
    await t.wait(1300);
    const row = q(el, '[data-backup="1"]');
    const button = q(el, '[data-restore]');
    ptr.at(q(win(el, 'student'), '.hc-winpage'), 0.5, 0.9);
    ptr.show(true);
    await t.wait(200);
    await ptr.move(600, restore);
    await ptr.press(restore);
    void openPop(t, q(el, '.hc-pop'));
    await t.wait(700);
    await ptr.move(520, row, 0.4, 0.55);
    row.setAttribute('data-over', '');
    await t.wait(150);
    await ptr.press();
    row.removeAttribute('data-over');
    row.setAttribute('data-active', '');
    await t.wait(350);
    await ptr.move(480, button);
    await ptr.press(button);
    void closePop(t, q(el, '.hc-pop'));
    ptr.show(false);
    await t.run(160, (e) => says(el, 'student', LOST, 1 - e));
    for (let i = 0; i < COUNT; i++) {
      void t.run(420, (e) => mark(el, i, e), outCubic);
      await t.wait(190);
    }
    await t.run(300, (e) => says(el, 'student', BACK, e));
  }
};
