/**
 * End-to-end checks of selecting text and making marks, in the real app (Electron + the built
 * server), on a throwaway library in the temp folder — never the reader's own.
 *
 *   npm run test:e2e        (builds first)
 *
 * 1. PDF: a selection that starts over the sidebar saves only the page's own words as its quote.
 * 2. PDF: the same words are not marked twice under the same theme; turning on a second theme in
 *    the selection menu and marking them again files the same mark under both, shown with a dot.
 *    A theme picked in the bar with Select in hand colours the next mark; one colour set by hand stays.
 * 3. Text reader: a selection becomes a highlight with its words and the active theme, and
 *    re-marking it under a second theme adds that theme to it. The menu opens even when the reader
 *    changes at the moment of release.
 * Exits 0 when every check passes, 1 otherwise, printing each result.
 */

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openSession } = require('./e2e-session.cjs');

const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

async function samplePdf() {
  const { PDFDocument, StandardFonts } = require(path.join(ROOT, 'node_modules', 'pdf-lib'));
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const page = doc.addPage([420, 595]);
  page.drawText('I met a traveller from an antique land', { x: 40, y: 520, size: 14, font });
  page.drawText('Who said: Two vast and trunkless legs of stone', { x: 40, y: 496, size: 14, font });
  page.drawText('Nothing beside remains', { x: 40, y: 472, size: 14, font });
  return Buffer.from(await doc.save());
}

async function main() {
  const store = fs.mkdtempSync(path.join(os.tmpdir(), 'marginalia-e2e-'));
  Object.assign(process.env, { MARGINALIA_STORE_DIR: store, MARGINALIA_EMBEDDED: '1', NODE_ENV: 'production', PORT: '0' });
  const server = require(path.join(ROOT, 'dist', 'server.cjs'));
  const port = await server.startServer({ staticRoot: path.join(ROOT, 'dist') });
  const base = `http://127.0.0.1:${port}`;
  const api = async (p, method = 'GET', body) => {
    const res = await fetch(`${base}/api${p}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return res.json();
  };
  const version = /CURRENT_APP_VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'src', 'data', 'changelog.ts'), 'utf8'))[1];
  await api('/settings', 'PUT', {
    settings: {
      name: 'Reader',
      lastSeenVersion: version,
      activeThemes: [
        { id: 'love', name: 'Love', color: '#b5527a' },
        { id: 'ruin', name: 'Ruin', color: '#3f6fb5' }
      ]
    }
  });
  const pdf = await api('/documents', 'POST', { title: 'Ozymandias', text: 'I met a traveller', format: 'PDF', filename: 'ozymandias.pdf' });
  await fetch(`${base}/api/documents/${pdf.id}/original?filename=ozymandias.pdf`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: await samplePdf() });
  const txt = await api('/documents', 'POST', { title: 'Sonnet', text: 'Look on my works, ye Mighty, and despair!\nNothing beside remains.', format: 'TXT', layout: 'verbatim' });

  // E2E_WIDTH=1024 matches the Windows runner, whose offscreen window is clamped to 1024 wide.
  const win = new BrowserWindow({ width: Number(process.env.E2E_WIDTH) || 1280, height: 800, show: false, webPreferences: { offscreen: true } });
  const js = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
  /** Polls the page until `selector` matches, up to `ms`; true if it did. */
  const waitFor = (selector, ms = 20000) =>
    js(`
      for (const t0 = performance.now(); performance.now() - t0 < ${ms}; await new Promise((r) => setTimeout(r, 100)))
        if (document.querySelector(${JSON.stringify(selector)})) return true;
      return false;
    `);
  /** Opens a document and waits (not a fixed sleep: slow runners need longer) for `ready`. */
  const open = async (screen, doc, format, ready) => {
    const session = { currentScreen: screen, analysisDoc: { title: doc.title, text: '', format, docId: doc.id }, uploadedLibrary: [], documentNotes: {}, documentFormats: {} };
    await openSession(win, base, session);
    if (!(await waitFor(ready))) throw new Error(`${screen} never showed ${ready}: ${await js(`return JSON.stringify({ layers: document.querySelectorAll('.marginalia-text-layer').length, spans: document.querySelectorAll('.marginalia-text-layer span').length, painted: document.querySelectorAll('[data-page-number][data-painted]').length, pages: document.querySelectorAll('[data-page-number]').length, innerWidth, innerHeight });`)}`);
  };
  const marksOf = async (id) => (await api(`/documents/${id}/annotations`)).annotations;
  /** Polls the saved marks until `ok`, 10 s at most (autosave is slow on a slow machine); returns the last read either way. */
  const marksWhen = async (id, ok) => {
    for (const t0 = Date.now(); ; await sleep(100)) {
      const m = await marksOf(id);
      if (ok(m) || Date.now() - t0 > 10000) return m;
    }
  };
  /**
   * Selects from (startSel, offset) to the end of `word` in the text under endSel, as a mouse drag
   * ends. Polls up to 20 s for the word: pdf.js fills the text layer after the page paints, so the
   * layer can exist (and even hold spans) before this word is in it on a slow runner.
   */
  const select = (startSel, endSel, word) => js(`
    const find = () => {
      const end = document.querySelector(${JSON.stringify(endSel)});
      if (!end) return null;
      const walker = document.createTreeWalker(end, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.data.includes(${JSON.stringify(word)})) return n;
      return null;
    };
    let node = find();
    for (const t0 = performance.now(); !node && performance.now() - t0 < 20000; node = find()) await new Promise((r) => setTimeout(r, 100));
    if (!node) {
      const end = document.querySelector(${JSON.stringify(endSel)});
      throw new Error('word not found: ' + JSON.stringify({ word: ${JSON.stringify(word)}, under: ${JSON.stringify(endSel)}, found: Boolean(end), spans: end ? end.querySelectorAll('span').length : 0, text: end ? end.textContent.slice(0, 120) : null, painted: document.querySelectorAll('[data-page-number][data-painted]').length, pages: document.querySelectorAll('[data-page-number]').length, innerWidth, innerHeight }));
    }
    const r = document.createRange();
    const start = ${startSel ? `document.querySelector(${JSON.stringify(startSel)})` : 'null'};
    if (start) r.setStartBefore(start); else r.setStart(node, node.data.indexOf(${JSON.stringify(word)}));
    r.setEnd(node, node.data.indexOf(${JSON.stringify(word)}) + ${word.length});
    getSelection().removeAllRanges(); getSelection().addRange(r);
    document.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }));
    document.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'mouse', bubbles: true }));
    // A real mouse release sends both; the PDF workspace listens for mouseup.
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    return getSelection().toString().length;
  `);
  /** Clicks a button of the selection menu, which a slow machine may take a while to open (10 s at most). */
  const menuButton = async (label) => {
    const ms = await js(`
      const menu = () => document.querySelector('[aria-label="Mark the selection"]');
      const t0 = performance.now();
      while (!menu() && performance.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 20));
      if (!menu()) throw new Error('selection menu did not open in 10 s');
      const took = Math.round(performance.now() - t0);
      // Settled: opened by the selection, and not shut again.
      await new Promise((r) => setTimeout(r, 400));
      if (!menu()) throw new Error('selection menu shut again');
      const b = [...menu().querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') || '').startsWith(${JSON.stringify(label)}));
      if (!b) throw new Error('no menu button ' + ${JSON.stringify(label)});
      b.click(); return took;
    `);
    console.log(`      selection menu open after ${ms} ms`);
  };

  // 1. PDF selection begun over the sidebar.
  // The layer div is mounted empty; its spans come after the page paints.
  await open('workspace', pdf, 'PDF', '[data-page-number="1"][data-painted] .marginalia-text-layer span');
  await select('#desktop-sidebar-nav', '.marginalia-text-layer', 'antique land');
  await menuButton('Highlight');
  let marks = await marksWhen(pdf.id, (m) => m.length >= 1);
  const q = marks[0]?.quote ?? '';
  check('PDF: a selection begun over the sidebar quotes only the page, under the active theme', marks.length === 1 && JSON.stringify(marks[0].themeIds) === '["love"]' && q.endsWith('antique land') && !/SEARCH|Marginalia|COLLECTIONS|THEME/.test(q), JSON.stringify(q));

  // 2. Same words: again under the same theme (refused), then with a second theme on (added to the mark).
  await select(null, '.marginalia-text-layer', 'trunkless legs');
  await menuButton('Highlight');
  const legsOf = (all) => all.filter((m) => (m.quote || '').endsWith('trunkless legs'));
  const afterFirst = (await marksWhen(pdf.id, (m) => legsOf(m).length >= 1)).length;
  await select(null, '.marginalia-text-layer', 'trunkless legs');
  await menuButton('Highlight');
  await sleep(2500); // fixed: proves a second mark does NOT appear
  marks = await marksOf(pdf.id);
  check('PDF: the same words are not marked twice under the same theme', legsOf(marks).length === 1 && marks.length === afterFirst, JSON.stringify({ legs: legsOf(marks).length, before: afterFirst, after: marks.length }));
  await select(null, '.marginalia-text-layer', 'trunkless legs');
  await menuButton('Theme: Ruin');
  await menuButton('Highlight');
  marks = await marksWhen(pdf.id, (all) => legsOf(all).some((m) => m.themeIds?.length === 2));
  const legs = legsOf(marks);
  check('PDF: marking the same words with a second theme on files the one mark under both', legs.length === 1 && JSON.stringify(legs[0].themeIds) === '["love","ruin"]', JSON.stringify(legs.map((m) => m.themeIds)));
  // On disk the older single themeId is kept too (the main theme), for older versions of the app.
  const disk = JSON.parse(fs.readFileSync(path.join(store, 'documents', `${pdf.id}.json`), 'utf8')).annotations.find((m) => m.id === legs[0]?.id);
  check('PDF: on disk the mark also keeps its main theme as themeId, for older versions', disk?.themeId === 'love' && JSON.stringify(disk?.themeIds) === '["love","ruin"]', JSON.stringify(disk && { themeId: disk.themeId, themeIds: disk.themeIds }));
  const dots = await js(`return document.querySelectorAll('[aria-label="Also filed under Ruin"]').length;`);
  check('PDF: a mark under two themes shows a dot for its second theme', dots === 1, String(dots));

  // The bar's theme buttons with Select in hand: the mark is filed under the theme and wears its colour.
  const bar = (label) => js(`
    const b = document.querySelector('.r-tools button[aria-label^=${JSON.stringify(label)}]');
    if (!b) throw new Error('no bar button ' + ${JSON.stringify(label)});
    b.click(); await new Promise((r) => setTimeout(r, 300)); return true;
  `);
  const barMark = async (word, ...labels) => {
    await select(null, '.marginalia-text-layer', word);
    await sleep(400);
    for (const label of labels) await bar(label);
    const m = (await marksWhen(pdf.id, (all) => all.some((x) => x.quote === word))).find((x) => x.quote === word);
    return m && [m.color, ...m.themeIds].join(' ');
  };
  await open('workspace', pdf, 'PDF', '[data-page-number="1"][data-painted] .marginalia-text-layer span');
  const ruin = await barMark('stone', 'Theme: Ruin', 'Highlight');
  const love = await barMark('Who said', 'Theme: Ruin', 'Theme: Love', 'Underline');
  await select(null, '.marginalia-text-layer', 'vast');
  await menuButton('Theme: Ruin');
  const both = await barMark('vast', 'Highlight');
  // A colour of the reader's own under Style, with no theme picked after it, is kept.
  await bar('Highlight');
  await js(`document.querySelector('[data-bar-panel] button[aria-label$="#dc2626"]').click(); return true;`);
  await js(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return true;`);
  await bar('Select');
  const own = await barMark('Two', 'Theme: Untagged', 'Highlight');
  const got = JSON.stringify({ ruin, love, both, own });
  check('PDF: a theme picked in the bar with Select in hand colours the mark; two themes take the first; a colour set by hand stays', got === JSON.stringify({ ruin: '#3f6fb5 ruin', love: '#b5527a love', both: '#b5527a love ruin', own: '#dc2626' }), got);

  // A theme picked in the bar never repaints the mark just made, and Black it out takes no theme colour.
  await bar('Theme: Love');
  await bar('Highlight');
  await select(null, '.marginalia-text-layer', 'Nothing');
  await marksWhen(pdf.id, (all) => all.some((x) => x.quote === 'Nothing'));
  await bar('Theme: Ruin');
  await sleep(1500);
  const held = (await marksOf(pdf.id)).find((x) => x.quote === 'Nothing');
  const heldGot = JSON.stringify(held && [held.color, ...held.themeIds]);
  check('PDF: a theme picked in the bar leaves the selected mark its colour and theme', heldGot === '["#b5527a","love"]', heldGot);
  await bar('Black it out');
  const swatch = () => js(`return document.querySelector('.r-tools .tool-swatch:not(.untagged)').style.getPropertyValue('--c');`);
  await bar('Theme: Love');
  const clicked = await swatch();
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: '2', code: 'Digit2', bubbles: true })); await new Promise((r) => setTimeout(r, 300)); return true;`);
  const keyed = await swatch();
  check('PDF: picking a theme (bar or number key) leaves Black it out its colour', clicked === '#000000' && keyed === '#000000', JSON.stringify({ clicked, keyed }));

  // 3. Text reader.
  await open('reader', txt, 'TXT', '#reader-para-text-0');
  await select(null, '#reader-para-text-0', 'Mighty');
  await menuButton('Highlight');
  const tm = await marksWhen(txt.id, (m) => m.length >= 1);
  check('Reader: a selection becomes a highlight with its words and theme', tm.length === 1 && tm[0].quote === 'Mighty' && JSON.stringify(tm[0].themeIds) === '["love"]' && tm[0].kind === 'highlight', JSON.stringify(tm[0] && { quote: tm[0].quote, themeIds: tm[0].themeIds }));
  await select(null, '#reader-para-text-0', 'Mighty');
  await menuButton('Theme: Ruin');
  await menuButton('Highlight');
  const tm2 = await marksWhen(txt.id, (m) => m[0]?.themeIds?.length === 2);
  const readerDots = await js(`return document.querySelectorAll('#reader-para-text-0 [aria-label="Also filed under Ruin"]').length;`);
  check('Reader: re-marking under a second theme adds it to the same mark, with a dot', tm2.length === 1 && JSON.stringify(tm2[0].themeIds) === '["love","ruin"]' && readerDots === 1, JSON.stringify({ themeIds: tm2.map((m) => m.themeIds), readerDots }));

  // The reader changes in the moment the mouse is released, as it does while marks and settings load.
  const opened = await js(`
    if (document.querySelector('[aria-label="Mark the selection"]')) return 'open already';
    const words = document.createTreeWalker(document.querySelector('#reader-para-text-0'), NodeFilter.SHOW_TEXT);
    while (words.nextNode() && !words.currentNode.data.includes('works'));
    getSelection().selectAllChildren(words.currentNode.parentNode);
    // Its selectionchange first, so that the release alone opens the menu.
    await new Promise((r) => setTimeout(r, 100));
    document.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }));
    document.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'mouse', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '2', code: 'Digit2', bubbles: true }));
    const t0 = performance.now();
    while (!document.querySelector('[aria-label="Mark the selection"]') && performance.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 20));
    return document.querySelector('[aria-label="Mark the selection"]') ? Math.round(performance.now() - t0) : null;
  `);
  check('Reader: the selection menu opens though the theme changes as the mouse is released', typeof opened === 'number', `${opened} ms`);

  win.destroy();
  fs.rmSync(store, { recursive: true, force: true });
  const failed = results.filter((ok) => !ok).length;
  console.log(failed ? `${failed} of ${results.length} failed` : `all ${results.length} passed`);
  app.exit(failed ? 1 : 0);
}

app.disableHardwareAcceleration();
app.whenReady().then(main).catch((err) => {
  console.error('e2e failed:', err);
  app.exit(1);
});
