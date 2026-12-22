/** A page someone photographed: it is read as it comes into view, a chart gets a box, and a line of the picture is marked like words. After Playfair's atlas of 1786. */
import React from 'react';
import { ScanText } from '../../icons';
import { Bar, hue, Sweep } from '../parts';
import { fill, linear, q, qq, setTool, soft, sweep, type Scene } from '../stage';

/** Two trades over eighty years, as smooth curves; the ground between them is the balance. */
const OUT = 'M40 128C110 120 150 112 210 104S330 92 390 66 500 44 556 30';
const IN = 'M40 92C110 84 150 88 210 96S330 116 390 112 500 104 556 100';
const LINES = ['The advantage proposed by this method is not', 'that of a more accurate statement than by figures,', 'but to give a more simple and permanent idea', 'of the gradual progress and comparative amounts.'];

const area = (el: HTMLElement, w: number, h: number) => {
  const box = q(el, '.hc-area');
  box.style.width = `${w * 100}%`;
  box.style.height = `${h * 100}%`;
  box.hidden = !w;
};
const reading = (el: HTMLElement, p: number) => {
  q(el, '.hc-read').style.setProperty('--p', String(p));
  q(el, '.hc-read b').textContent = `${Math.round(p * 100)}%`;
};

export const scans: Scene = {
  id: 'scans',
  covers: ['tool-area', 'ocr'],
  name: 'Pictures and scans',
  what: 'Mark a chart or a photograph as easily as a sentence, and mark the words on a scanned page like any others.',
  how: (
    <>
      <ScanText />
      Press <kbd>A</kbd> and drag a box over a picture. On a scan, drag across a line as if it were text.
    </>
  ),
  more: [
    'Area highlight works on a figure, a table, or a whole scanned page with no text.',
    'Scanned pages are read on your own computer as you look at them, no drag needed. Make scanned pages selectable, in the ··· menu, reads the whole document at once.',
    'Once read, highlight, underline and Find work there too. Scans are read in English.',
    'Inserting or deleting a page clears what was read.'
  ],
  alt: 'A scanned page with a line chart above four lines of text. “Reading this page” counts up on its own. A box dragged over the chart tints it green. Then a drag along a line of the scan highlights its words, and another few words are selected like ordinary text.',
  height: 460,
  View: () => (
    <>
      <Bar tools={['select', 'highlight', 'area', 'underline']} />
      <div className="hc-desk hc-pdf">
        <div className="hc-scan">
          <div className="hc-print">
            <figure>
              <svg viewBox="0 0 580 176" preserveAspectRatio="none">
                <path d="M40 12h516M40 44h516M40 76h516M40 108h516M40 140h516M126 12v128M212 12v128M298 12v128M384 12v128M470 12v128" fill="none" stroke="#3a3226" strokeOpacity="0.2" />
                <path d="M40 12h516v128H40z" fill="none" stroke="#3a3226" strokeWidth="1.4" />
                <path d={`${OUT}L556 100C500 104 430 113 390 112C330 116 270 102 210 96C150 88 110 84 40 92Z`} fill="#3a3226" fillOpacity="0.08" />
                <path d={IN} fill="none" stroke="#a8553a" strokeWidth="2.4" />
                <path d={OUT} fill="none" stroke="#3a3226" strokeWidth="2.4" />
                <text x="392" y="38">Exports</text>
                <text x="478" y="124">Imports</text>
                {[1700, 1720, 1740, 1760, 1780].map((y, i) => (
                  <text key={y} x={40 + i * 118} y="162">
                    {y}
                  </text>
                ))}
              </svg>
              <div className="hc-area" style={hue('key')} />
            </figure>
            {LINES.map((l, i) => (
              <p key={l}>
                {i === 2 ? (
                  <>
                    but to give{' '}
                    <Sweep t="like" name="line">
                      a more simple and permanent idea
                    </Sweep>
                  </>
                ) : i === 3 ? (
                  <>
                    of the{' '}
                    <Sweep t="key" as="select" name="word">
                      gradual progress
                    </Sweep>{' '}
                    and comparative amounts.
                  </>
                ) : (
                  l
                )}
              </p>
            ))}
          </div>
          <div className="hc-read">
            Reading this page… <b>0%</b>
            <i />
          </div>
        </div>
      </div>
    </>
  ),
  set(el, done) {
    setTool(el, 'select');
    area(el, +done, +done);
    q(el, '.hc-area').toggleAttribute('data-made', done);
    q(el, '.hc-read').removeAttribute('data-on');
    reading(el, 0);
    fill(qq(el, '.hc-sweep'), +done);
  },
  async play(el, t, ptr) {
    const figure = q(el, 'figure');
    const [line, word] = [q(el, '[data-name=line]'), q(el, '[data-name=word]')];
    const tool = (id: string) => q(el, `[data-tool=${id}]`);
    ptr.at(figure, 0.5, 0.5);
    ptr.show(true);
    await t.wait(400);
    // As in the app: a scanned page in view is read without being asked.
    q(el, '.hc-read').setAttribute('data-on', '');
    await t.run(1300, (e) => reading(el, e), linear);
    q(el, '.hc-read').removeAttribute('data-on');
    await t.wait(300);
    await ptr.move(650, tool('area'));
    await ptr.press(tool('area'));
    setTool(el, 'area');
    await ptr.move(600, figure, 0, 0);
    ptr.show(true, 'cross');
    await t.wait(250);
    await t.run(1200, (e) => {
      area(el, e, e);
      ptr.at(figure, e, e);
    }, soft);
    q(el, '.hc-area').setAttribute('data-made', '');
    await t.wait(700);
    ptr.show(true);
    await ptr.move(800, tool('highlight'));
    await ptr.press(tool('highlight'));
    setTool(el, 'highlight');
    await ptr.move(800, line, 0, 0.6);
    ptr.show(true, 'text');
    await t.wait(200);
    await sweep(t, ptr, [line], 800);
    await t.wait(700);
    setTool(el, 'select');
    await ptr.move(600, word, 0, 0.6);
    await sweep(t, ptr, [word], 800);
    await t.wait(300);
    ptr.show(false);
  }
};
