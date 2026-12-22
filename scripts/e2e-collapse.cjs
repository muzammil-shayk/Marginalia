/**
 * End-to-end checks of Collapse to marks, in the real app (Electron + the built server), on a
 * throwaway library in the temp folder — never the reader's own.
 *
 *   npm run test:e2e        (builds first, then runs this with the other suites)
 *
 * PDF (pdf/workspace/PdfCollapsed.tsx):
 * 1. Going in from page 9 lands with page 9's strips at the top of the scroller, even though page
 *    2's strips above it only learn their size a moment later. Pages 10-12 carry tall marks so
 *    page 9 is not last and the scroller can always bring it to the top: no "bottomed out" escape.
 *    Scroll anchoring is off for this check, so the browser cannot hide an early landing.
 * 2. Clicking a mark in the second strip of a page puts its properties beside that strip, not
 *    where the mark would be on the page's first strip.
 * 3. With that mark selected, changing the context resizes the strips without a scroll; the
 *    properties follow the strip instead of staying where it was.
 * 4. A drag from the first strip of a page into the second marks only the words in sight, never
 *    the part of the page folded away between them.
 * 5. "Open page" on page 9 shows the whole document with page 9 at the top.
 * Text reader (reader/useReaderCollapse.ts):
 * 6. Collapsed to Find hits shows exactly the paragraphs Find matched (the baseline for 7).
 * 7. Collapsed to Find hits, then Find closed: the reader falls back to all marks instead of
 *    folding every paragraph away.
 * 8. A PDF with only margin notes, in the older record shape (themeId, no themeIds): a real click
 *    on the toolbar's Collapse button and a real C key press each fold it to the noted pages.
 * Exits 0 when every check passes, 1 otherwise, printing each result.
 */

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const W = 420;
const H = 595;
async function samplePdf(pages) {
  const { PDFDocument, StandardFonts } = require(path.join(ROOT, 'node_modules', 'pdf-lib'));
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([W, H]);
    for (let y = H - 50; y > 40; y -= 24) page.drawText(`Page ${i}, line at ${y}: the lone and level sands stretch far away`, { x: 30, y, size: 11, font });
  }
  return Buffer.from(await doc.save());
}

async function main() {
  const store = fs.mkdtempSync(path.join(os.tmpdir(), 'marginalia-e2e-collapse-'));
  Object.assign(process.env, { MARGINALIA_STORE_DIR: store, MARGINALIA_EMBEDDED: '1', NODE_ENV: 'production', PORT: '0' });
  const server = require(path.join(ROOT, 'dist', 'server.cjs'));
  const port = await server.startServer({ staticRoot: path.join(ROOT, 'dist') });
  const base = `http://127.0.0.1:${port}`;
  const api = async (p, method = 'GET', body) => {
    const res = await fetch(`${base}/api${p}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return res.json();
  };
  const putMarks = (id, annotations) =>
    fetch(`${base}/api/documents/${id}/annotations`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ annotations }) });
  const version = /CURRENT_APP_VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'src', 'data', 'changelog.ts'), 'utf8'))[1];
  await api('/settings', 'PUT', { settings: { name: 'Reader', lastSeenVersion: version, activeThemes: [{ id: 'love', name: 'Love', color: '#b5527a' }] } });

  // Page 2: a tall box near the top and a highlight near the bottom (two strips); page 9: one highlight;
  // pages 10-12: a tall box each, so there is room below page 9 to bring it to the top.
  const pdf = await api('/documents', 'POST', { title: 'Sands', text: 'Page 1', format: 'PDF', filename: 'sands.pdf' });
  await fetch(`${base}/api/documents/${pdf.id}/original?filename=sands.pdf`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: await samplePdf(12) });
  const mark = (id, page, extra) => ({ id, page, color: '#b5527a', themeIds: ['love'], themeId: 'love', createdAt: new Date().toISOString(), ...extra });
  await putMarks(pdf.id, [
    mark('box2', 2, { kind: 'rect', box: { x: 0.1, y: 0.1, w: 0.8, h: 0.4 } }),
    mark('low2', 2, { kind: 'highlight', rects: [{ x: 0.07, y: 0.86, w: 0.6, h: 0.025 }], quote: 'low on page two' }),
    mark('top9', 9, { kind: 'highlight', rects: [{ x: 0.07, y: 0.08, w: 0.6, h: 0.025 }], quote: 'top of page nine' }),
    ...[10, 11, 12].map((p) => mark(`box${p}`, p, { kind: 'rect', box: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } }))
  ]);

  const paras = Array.from({ length: 10 }, (_, i) => (i === 5 || i === 7 ? `Paragraph ${i} carries a lantern through the dark.` : `Paragraph ${i} says nothing much at all.`));
  const txt = await api('/documents', 'POST', { title: 'Lantern', text: paras.join('\n\n'), format: 'TXT' });
  await putMarks(txt.id, [{ id: 'm1', kind: 'highlight', anchor: { paragraphIndex: 1, start: 0, end: 9 }, quote: 'Paragraph', color: '#b5527a', themeId: 'love', themeIds: ['love'], createdAt: new Date().toISOString() }]);

  const win = new BrowserWindow({ width: Number(process.env.E2E_WIDTH) || 1280, height: 800, show: false, webPreferences: { offscreen: true } });
  const js = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
  const waitFor = (selector, ms = 20000) =>
    js(`
      for (const t0 = performance.now(); performance.now() - t0 < ${ms}; await new Promise((r) => setTimeout(r, 100)))
        if (document.querySelector(${JSON.stringify(selector)})) return true;
      return false;
    `);
  const open = async (screen, doc, format, ready) => {
    const session = { currentScreen: screen, analysisDoc: { title: doc.title, text: '', format, docId: doc.id }, uploadedLibrary: [], documentNotes: {}, documentFormats: {} };
    await win.loadURL(base);
    await js(`sessionStorage.setItem('marginalia_session', ${JSON.stringify(JSON.stringify(session))}); return true;`);
    await win.loadURL(base);
    if (!(await waitFor(ready))) throw new Error(`${screen} never showed ${ready}`);
  };
  const pressC = () => js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true })); return true;`);
  /** Where a page section (or a page) sits below the top of the PDF scroller, in px. */
  const offsetOf = (selector) =>
    js(`
      const root = document.querySelector('[data-annotation-surface]');
      const el = root?.querySelector(${JSON.stringify(selector)});
      if (!root || !el) return 'missing ' + ${JSON.stringify(selector)};
      return Math.round(el.getBoundingClientRect().top - root.getBoundingClientRect().top);
    `);

  // ── PDF ──
  await open('workspace', pdf, 'PDF', '[data-page-number="1"][data-painted]');
  await js(`document.querySelector('[data-page-number="9"]').scrollIntoView({ block: 'start' }); return true;`);
  await sleep(1200);

  // 1. In from page 9. Scroll anchoring is off so the browser cannot quietly correct an early
  //    landing; near the end of a document it cannot anyway (2.10.0 landed 929 px off there).
  let landed, room;
  try {
    await js(`document.querySelector('[data-annotation-surface]').style.overflowAnchor = 'none'; return true;`);
    await pressC();
    await sleep(1500);
    landed = await offsetOf('[data-collapse-page="9"]');
    room = await js(`const r = document.querySelector('[data-annotation-surface]'); return { top: Math.round(r.scrollTop), max: r.scrollHeight - r.clientHeight };`);
  } finally {
    await js(`document.querySelector('[data-annotation-surface]').style.overflowAnchor = ''; return true;`);
  }
  check(
    'PDF: going in from page 9 lands on page 9’s strips',
    typeof landed === 'number' && Math.abs(landed - 12) <= 24 && room.top < room.max - 2,
    JSON.stringify({ landed, ...room })
  );

  // 2. A mark in the second strip of page 2.
  await js(`document.querySelectorAll('[data-collapse-page="2"] .pdf-band')[1]?.scrollIntoView({ block: 'center' }); return true;`);
  await sleep(800);
  const props = await js(`
    const strips = [...document.querySelectorAll('[data-collapse-page="2"] .pdf-band')];
    if (strips.length !== 2) return { error: 'strips ' + strips.length };
    const strip = strips[1];
    const page = strip.querySelector('[data-page-number="2"]');
    if (!page) return { error: 'missing page in strip' };
    const box = page.getBoundingClientRect();
    const x = box.left + 0.2 * box.width, y = box.top + 0.8725 * box.height;
    page.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
    await new Promise((r) => setTimeout(r, 600));
    const bar = [...document.querySelectorAll('[role="toolbar"]')].find((t) => / mark properties$/.test(t.getAttribute('aria-label') || ''));
    if (!bar) return { error: 'missing properties toolbar' };
    const t = bar.getBoundingClientRect(), s = strip.getBoundingClientRect();
    // Distance from the toolbar to the strip holding the mark (0 when they touch or overlap).
    return { gap: Math.round(Math.max(0, t.top - s.bottom, s.top - t.bottom)), bar: Math.round(t.top), strip: [Math.round(s.top), Math.round(s.bottom)] };
  `);
  check('PDF: a mark in a page’s second strip gets its properties beside that strip', props && !props.error && props.gap <= 80, JSON.stringify(props));

  // 3. Context resizes the strips; the properties follow without any scroll.
  const followed = await js(`
    const root = document.querySelector('[data-annotation-surface]');
    const strip = () => document.querySelectorAll('[data-collapse-page="2"] .pdf-band')[1];
    const bar = () => [...document.querySelectorAll('[role="toolbar"]')].find((t) => / mark properties$/.test(t.getAttribute('aria-label') || ''));
    const radio = document.querySelector('[aria-labelledby="collapse-context-label"] [role="radio"]:nth-child(2)');
    if (!radio || !bar()) return { error: radio ? 'missing properties toolbar' : 'missing context radio' };
    root.style.overflowAnchor = 'none';
    // Where the mark (0.86 down page 2) is on screen, through the page copy in its strip.
    const markTop = () => {
      const p = strip()?.querySelector('[data-page-number="2"]')?.getBoundingClientRect();
      return p ? p.top + 0.86 * p.height : NaN;
    };
    const scrollTop = root.scrollTop, before = markTop(), barBefore = bar().getBoundingClientRect().top;
    try {
      radio.click();
      await new Promise((r) => setTimeout(r, 800));
    } finally {
      root.style.overflowAnchor = '';
    }
    const t = bar()?.getBoundingClientRect(), after = markTop();
    if (!t || Number.isNaN(after)) return { error: t ? 'strip gone' : 'properties toolbar gone' };
    // The toolbar keeps its place against the mark: it moves by as much as the mark did.
    return { moved: Math.round(after - before), barMoved: Math.round(t.top - barBefore), scrolled: root.scrollTop !== scrollTop };
  `);
  check(
    'PDF: when the strips resize, the properties follow the mark’s strip',
    followed && !followed.error && Math.abs(followed.moved) > 40 && !followed.scrolled && Math.abs(followed.barMoved - followed.moved) <= 4,
    JSON.stringify(followed)
  );
  await js(`document.querySelector('[aria-labelledby="collapse-context-label"] [role="radio"]')?.click(); return true;`);
  await sleep(600);
  await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true;`);
  await sleep(400);

  // 2b. A drag from the first strip into the second marks only the words in sight, never the
  //     part of the page folded away between them.
  const before = (await api(`/documents/${pdf.id}/annotations`)).annotations.length;
  // Where the two strips stand before the new mark widens them, as fractions of the page.
  const bands = await js(`return [...document.querySelectorAll('[data-collapse-page="2"] .pdf-band')].map((b) => [Number(b.dataset.bandTop), Number(b.dataset.bandBottom)]);`);
  const dragged = await js(`
    const strips = [...document.querySelectorAll('[data-collapse-page="2"] .pdf-band')];
    const inSight = (strip) => {
      const s = strip.getBoundingClientRect();
      return [...strip.querySelectorAll('.marginalia-text-layer span')].filter((n) => {
        const r = n.getBoundingClientRect();
        return n.textContent.trim() && r.top >= s.top && r.bottom <= s.bottom;
      });
    };
    const a = inSight(strips[0]).at(-1), b = inSight(strips[1])[0];
    if (!a || !b) return 'missing spans ' + Boolean(a) + Boolean(b);
    const r = document.createRange();
    r.setStart(a.firstChild, 0);
    r.setEnd(b.firstChild, b.firstChild.data.length);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    document.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }));
    document.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'mouse', bubbles: true }));
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 500));
    const menu = document.querySelector('[aria-label="Mark the selection"]');
    const hl = menu && [...menu.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') || '').startsWith('Highlight'));
    if (!hl) return 'missing highlight button';
    hl.click();
    return true;
  `);
  await sleep(1500);
  const made = (await api(`/documents/${pdf.id}/annotations`)).annotations.slice(before);
  // In sight: at least half the line's height shows in a strip. A strip's edge may cut a line, and how
  // much of it shows differs by a pixel between machines' fonts, so no line's place is written here.
  const inStrips = (r) => bands.some(([top, bottom]) => r.y + r.h / 2 >= top - 0.001 && r.y + r.h / 2 <= bottom + 0.001);
  const rects = made.flatMap((m) => m.rects ?? []);
  check(
    'PDF: a drag across two strips marks only the words in sight',
    dragged === true && bands.length === 2 && made.length > 0 && made.every((m) => m.page === 2) && rects.length > 0 && rects.every(inStrips),
    JSON.stringify({ dragged, bands, marks: made.length, rects: rects.map((r) => [+r.y.toFixed(3), +(r.y + r.h).toFixed(3)]) })
  );

  // 3. Open page 9.
  await js(`
    const b = document.querySelector('[data-collapse-page="9"] .collapse-fold-read');
    b.scrollIntoView({ block: 'center' }); b.click(); return true;
  `);
  await sleep(2500);
  const opened = await js(`return { collapsed: Boolean(document.querySelector('[data-collapse-page]')), pages: document.querySelectorAll('[data-page-number]').length };`);
  const at9 = await offsetOf('[data-page-number="9"]');
  check('PDF: “Open page” on page 9 shows the whole document at page 9', !opened.collapsed && opened.pages === 12 && typeof at9 === 'number' && Math.abs(at9 - 20) <= 40, JSON.stringify({ ...opened, at9 }));

  // ── Text reader ──
  await open('reader', txt, 'TXT', '#reader-para-text-0');
  await sleep(800);
  const summary = () => js(`return document.querySelector('[aria-label="Collapsed to marks"] [aria-live]')?.textContent?.trim() ?? 'missing summary';`);
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true, bubbles: true })); return true;`);
  await sleep(400);
  await js(`
    const input = document.querySelector('input[aria-label="Find in document"]');
    if (!input) throw new Error('missing find input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'lantern');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  `);
  await sleep(600);
  await pressC();
  await sleep(600);
  await js(`
    const chip = [...document.querySelectorAll('[aria-label="Collapse to"] button')].find((b) => b.textContent.includes('Find'));
    if (!chip) throw new Error('missing Find chip');
    chip.click(); return true;
  `);
  await sleep(500);
  const onFind = await summary();
  await js(`document.querySelector('button[aria-label="Close find"]').click(); return true;`);
  await sleep(600);
  const afterClose = await summary();
  const allOn = await js(`return [...document.querySelectorAll('[aria-label="Collapse to"] button')].find((b) => b.textContent.startsWith('All marks'))?.getAttribute('aria-pressed') ?? 'missing';`);
  check('Reader: collapsed to Find hits shows the two hits', /^Showing 2 of 10/.test(onFind), onFind);
  check('Reader: closing Find falls back to all marks, not an empty page', /^Showing 1 of 10/.test(afterClose) && allOn === 'true', JSON.stringify({ afterClose, allOn }));

  // 8. Margin notes only, older record shape; real mouse and keyboard.
  const notes = await api('/documents', 'POST', { title: 'Notes', text: 'Page 1', format: 'PDF', filename: 'notes.pdf' });
  await fetch(`${base}/api/documents/${notes.id}/original?filename=notes.pdf`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: await samplePdf(6) });
  const legacyNote = (id, page, box, extra = {}) => ({ id, page, kind: 'note', color: '#b5527a', themeId: 'love', box, text: `note ${id}`, noteStyle: 'sticky', createdAt: new Date().toISOString(), ...extra });
  await putMarks(notes.id, [
    legacyNote('n3', 3, { x: 0.85, y: 0.62, w: 0.15, h: 0.06 }, { anchorRects: [{ x: 0.07, y: 0.6, w: 0.5, h: 0.02 }] }),
    legacyNote('n5', 5, { x: 0.35, y: 0.33, w: 0.26, h: 0.11 })
  ]);
  await open('workspace', notes, 'PDF', '[data-page-number="1"][data-painted]');
  await sleep(800);
  const sections = () => js(`return [...document.querySelectorAll('[data-collapse-page]')].map((s) => s.dataset.collapsePage).join(',');`);
  const button = JSON.parse(await js(`const r = document.querySelector('[aria-label="Collapse to marks"]').getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) });`));
  const click = () => {
    for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, x: button.x, y: button.y, button: 'left', clickCount: 1 });
  };
  click();
  await sleep(1500);
  const byClick = await sections();
  click();
  await sleep(1000);
  const outAgain = await sections();
  await js(`document.activeElement?.blur(); return true;`);
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'C' });
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'C' });
  await sleep(1500);
  const byKey = await sections();
  check('PDF with margin notes: the toolbar button and the C key each fold it to the noted pages', byClick === '3,5' && outAgain === '' && byKey === '3,5', JSON.stringify({ byClick, outAgain, byKey }));

  win.destroy();
  fs.rmSync(store, { recursive: true, force: true });
  const failed = results.filter((ok) => !ok).length;
  console.log(failed ? `\n${failed} of ${results.length} checks failed` : `\nAll ${results.length} checks passed`);
  app.exit(failed ? 1 : 0);
}

app.whenReady().then(() =>
  main().catch((err) => {
    console.error(err);
    app.exit(1);
  })
);
