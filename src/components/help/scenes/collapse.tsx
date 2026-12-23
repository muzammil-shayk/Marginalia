/** A whole chapter, one key. What was not marked folds shut like paper. */
import React from 'react';
import { ChevronDown, ChevronUp, CollapseIcon, Maximize2, Search } from '../../icons';
import { plural } from '../../../utils/plural';
import { hue, Key, Tab, type ThemeId } from '../parts';
import { clamp01, keyAway, pressKey, q, qq, soft, type Scene } from '../stage';

/** A paragraph; a marked one is [before, marked words, after, theme]. */
const WALDEN: ([string] | [string, string, string, ThemeId])[] = [
  ['When first I took up my abode in the woods, that is, began to spend my nights as well as days there, which, by accident, was on Independence Day, or the fourth of July, 1845, my house was not finished for winter, but was merely a defence against the rain.'],
  ['Every morning was a cheerful invitation to make my life of equal simplicity, and I may say innocence, with Nature herself. I got up early and bathed in the pond; that was a religious exercise, and one of the best things which I did.'],
  ['I went to the woods because ', 'I wished to live deliberately', ', to front only the essential facts of life, and see if I could not learn what it had to teach.', 'key'],
  ['Still we live meanly, like ants; though the fable tells us that we were long ago changed into men; like pygmies we fight with cranes; it is error upon error, and clout upon clout.'],
  ['', 'Simplicity, simplicity, simplicity!', ' I say, let your affairs be as two or three, and not a hundred or a thousand.', 'ask'],
  ['Why should we live with such hurry and waste of life? We are determined to be starved before we are hungry. Men say that a stitch in time saves nine, and so they take a thousand stitches today to save nine tomorrow.'],
  ['For my part, I could easily do without the post-office. I think that there are very few important communications made through it.'],
  ['To speak critically, I never received more than one or two letters in my life that were worth the postage.'],
  ['', 'Time is but the stream I go a-fishing in.', ' I drink at it; but while I drink I see the sandy bottom and detect how shallow it is.', 'like']
];
type Block = { kept: [string, string, string, ThemeId] } | { run: string[] };
const BLOCKS = WALDEN.reduce<Block[]>((out, p) => {
  const last = out.at(-1);
  if (p.length === 4) out.push({ kept: p });
  else if (last && 'run' in last) last.run.push(p[0]);
  else out.push({ run: [p[0]] });
  return out;
}, []);

/** One stretch of paper, folded by `e`: 0 lies flat, 1 is shut. Two halves meet in a crease that sinks away from you.
 * The same fold as the reader's own (`paperFold.ts`), only slower. */
function fold(run: HTMLElement, e: number) {
  const flat = q(run, '.hc-flat');
  const crease = q(run, '.hc-crease');
  // Grows as the paper shrinks, so what is below only ever moves up.
  const open = Math.cos((e * Math.PI) / 2);
  crease.style.height = `${40 * (1 - open)}px`;
  crease.style.opacity = String(clamp01((0.4 - open) / 0.4));
  let pleat = run.querySelector<HTMLElement>('.hc-pleat');
  if (e <= 0 || e >= 1) {
    pleat?.remove();
    flat.hidden = e >= 1;
    return;
  }
  if (!pleat) {
    flat.hidden = false;
    const h = flat.offsetHeight;
    pleat = document.createElement('div');
    pleat.className = 'hc-pleat';
    pleat.dataset.h = String(h);
    pleat.style.setProperty('--half', `${h / 2}px`);
    for (let i = 0; i < 2; i++) {
      const half = document.createElement('div');
      half.append(flat.cloneNode(true));
      pleat.append(half);
    }
    flat.after(pleat);
    flat.hidden = true;
  }
  pleat.style.height = `${Number(pleat.dataset.h) * open}px`;
  (pleat.children[0] as HTMLElement).style.transform = `rotateX(${-e * 90}deg)`;
  (pleat.children[1] as HTMLElement).style.transform = `rotateX(${e * 90}deg)`;
  pleat.style.setProperty('--shade', String(e));
}
/** The fold the demo opens again at the end. */
const OPENED = 1;

export const collapse: Scene = {
  id: 'collapse',
  covers: ['tool-collapse'],
  name: 'Collapse to marks',
  what: 'Fold away everything you did not mark, so a long chapter becomes the passages you kept.',
  how: (
    <>
      <CollapseIcon />
      Press <kbd>C</kbd> or choose Collapse to marks above the page. Click a fold to open it.
    </>
  ),
  more: ['Fold round one theme only, notes or terminology. In TXT, EPUB and DOCX books, also round what Find has found.', 'Keep a little context around each mark, from none to three paragraphs.', 'Open any fold, or read on from it.'],
  alt: 'A chapter of nine paragraphs, three of them marked. After the C key is pressed, the unmarked paragraphs fold shut and the three marked passages come together on one screen. Then one fold is clicked and its paragraph opens again.',
  height: 500,
  View: () => (
    <>
      <div className="hc-bar">
        <span className="hc-title title-hand">Walden</span>
        <Key k="C" />
        <span className="hc-tool">
          <Search />
        </span>
        <span className="hc-tool" data-ic="collapse">
          <CollapseIcon />
        </span>
        <span className="hc-tool">
          <Maximize2 />
        </span>
      </div>
      <div className="hc-desk">
        <div className="hc-chapter">
          {BLOCKS.map((b, i) =>
            'kept' in b ? (
              <div key={i} className="hc-kept">
                <div className="hc-edge">
                  <Tab t={b.kept[3]} out={22} />
                </div>
                <p>
                  {b.kept[0]}
                  <span className="hc-mk" style={hue(b.kept[3])}>
                    {b.kept[1]}
                  </span>
                  {b.kept[2]}
                </p>
              </div>
            ) : (
              <div key={i} className="hc-run">
                <div className="hc-crease">
                  <div className="hc-fold collapse-fold">
                    <span className="collapse-fold-rule" />
                    <span className="hc-open collapse-fold-btn">
                      <ChevronDown className="w-3.5 h-3.5" />
                      {plural(b.run.length, 'paragraph')} hidden
                    </span>
                    <span className="collapse-fold-read">
                      <ChevronUp className="w-3 h-3" />
                      Read from here
                    </span>
                    <span className="collapse-fold-rule" />
                  </div>
                </div>
                <div className="hc-flat">
                  {b.run.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </>
  ),
  set(el, done) {
    q(el, '[data-ic=collapse]').toggleAttribute('data-active', done);
    keyAway(q(el, '.hc-key'));
    qq(el, '.hc-run').forEach((r, i) => fold(r, done && i !== OPENED ? 1 : 0));
  },
  async play(el, t, ptr) {
    const runs = qq(el, '.hc-run');
    const cap = q(el, '.hc-key');
    await t.wait(1300);
    await pressKey(t, cap);
    q(el, '[data-ic=collapse]').setAttribute('data-active', '');
    await Promise.all(
      runs.map(async (r, i) => {
        await t.wait(1 + i * 260);
        await t.run(1250, (e) => fold(r, e), soft);
      })
    );
    keyAway(cap);
    await t.wait(1300);
    const open = q(runs[OPENED], '.hc-open');
    ptr.at(open, 1.6, 3.4);
    ptr.show(true);
    await t.wait(250);
    await ptr.move(650, open, 0.6, 0.6);
    await ptr.press(open);
    ptr.show(false);
    await t.run(1000, (e) => fold(runs[OPENED], 1 - e), soft);
  }
};
