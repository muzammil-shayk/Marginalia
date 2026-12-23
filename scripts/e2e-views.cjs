/**
 * End-to-end checks of page turns and views in the PDF workspace, in the real app (Electron + the
 * built server), on a throwaway library in the temp folder — never the reader's own.
 *
 *   npm run test:e2e        (builds first, then runs this after e2e-marking.cjs)
 *
 * 1. Book view: a page turn's overlay is gone within about 600 ms, and the new pages are painted.
 * 2. Six pages in view: clicking a page opens it at reading size, one page in view.
 * 3. Fit page: the whole page fits the window, width and height.
 * 4. A book saved at a big zoom opens fitted to a small window.
 * 5. Text reader spread: a fold turn is gone within about 700 ms; key repeat moves one spread per press.
 * 6. The page number in 1, 2, 4 and 6 page views, and Keep reading landing on the saved page.
 * 7. The saved page survives failed answers, page edits, collapsing, quick presses and closing mid-turn.
 * 8. By hand: a finger swiped sideways turns the text spread and the PDF book, pans a page zoomed wider
 *    than the window (as a sideways wheel does) until a new swipe starts at its edge, which turns, and
 *    moves the shelf; so does a sideways wheel. Up and down, neither turns. On a Mac the finger checks are skipped.
 * Also in book view: quick turns never skip a pair, a turn asked for during another starts within
 * about 350 ms, a turning leaf is never painted over by the old page's marks, and two quick
 * presses onto a cold pair never start the leaf on unpainted pages.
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

async function samplePdf(pages) {
  const { PDFDocument, StandardFonts } = require(path.join(ROOT, 'node_modules', 'pdf-lib'));
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([420, 595]);
    page.drawText(`Page ${i}: the lone and level sands stretch far away`, { x: 40, y: 520, size: 14, font });
  }
  return Buffer.from(await doc.save());
}

async function main() {
  const store = fs.mkdtempSync(path.join(os.tmpdir(), 'marginalia-e2e-views-'));
  Object.assign(process.env, { MARGINALIA_STORE_DIR: store, MARGINALIA_EMBEDDED: '1', NODE_ENV: 'production', PORT: '0' });
  const server = require(path.join(ROOT, 'dist', 'server.cjs'));
  const port = await server.startServer({ staticRoot: path.join(ROOT, 'dist') });
  const base = `http://127.0.0.1:${port}`;
  const api = async (p, method = 'GET', body) => {
    const res = await fetch(`${base}/api${p}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return res.json();
  };
  const version = /CURRENT_APP_VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'src', 'data', 'changelog.ts'), 'utf8'))[1];
  await api('/settings', 'PUT', { settings: { name: 'Reader', lastSeenVersion: version, activeThemes: [{ id: 'love', name: 'Love', color: '#b5527a' }] } });
  const pdf = await api('/documents', 'POST', { title: 'Sands', text: 'Page 1', format: 'PDF', filename: 'sands.pdf' });
  await fetch(`${base}/api/documents/${pdf.id}/original?filename=sands.pdf`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: await samplePdf(8) });
  // Page 3: a highlight on the half nearest the gutter and a sticky note, for the turn's mark check.
  await fetch(`${base}/api/documents/${pdf.id}/annotations`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      annotations: [
        { id: 'h3', page: 3, kind: 'highlight', rects: [{ x: 0.5, y: 0.3, w: 0.4, h: 0.05 }], quote: 'sands', color: '#b5527a', themeIds: ['love'], themeId: 'love', createdAt: new Date().toISOString() },
        { id: 'n3', page: 3, kind: 'note', box: { x: 0.55, y: 0.5, w: 0.3, h: 0.15 }, text: 'sticky', noteStyle: 'sticky', color: '#b5527a', themeIds: ['love'], themeId: 'love', createdAt: new Date().toISOString() }
      ]
    })
  });

  // E2E_WIDTH=1024 reproduces Windows CI, where the toolbar folds its views and zoom behind the View button.
  const win = new BrowserWindow({ width: Number(process.env.E2E_WIDTH) || 1366, height: 768, show: false, webPreferences: { offscreen: true } });
  const js = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
  /** Polls the page until every selector matches, up to `ms`; true if they all did. */
  const waitFor = (selectors, ms = 20000) =>
    js(`
      const all = ${JSON.stringify(selectors)};
      for (const t0 = performance.now(); performance.now() - t0 < ${ms}; await new Promise((r) => setTimeout(r, 100)))
        if (all.every((s) => document.querySelector(s))) return true;
      return false;
    `);
  // The toolbar's views sit inline, or behind the View button when the window is narrow.
  const TOOLBAR = '[role="radiogroup"][aria-label="Pages in view"], [aria-label^="View:"]';
  const open = async () => {
    const session = { currentScreen: 'workspace', analysisDoc: { title: pdf.title, text: '', format: 'PDF', docId: pdf.id }, uploadedLibrary: [], documentNotes: {}, documentFormats: {} };
    await win.loadURL(base);
    await js(`sessionStorage.setItem('marginalia_session', ${JSON.stringify(JSON.stringify(session))}); return true;`);
    await win.loadURL(base);
    // Slow runners (Windows CI) take longer than any fixed wait; a missing toolbar shows up in press().
    await waitFor([TOOLBAR, '[data-page-number][data-painted]']);
  };
  /**
   * Clicks a toolbar button by its label's start; what is not in the bar is behind View (narrow windows) or in the More menu.
   * Retries for ~8 s: the toolbar may mount late, and it folds or unfolds as its width settles.
   */
  const press = (label, role = '') =>
    js(`
      const sel = 'button${role ? `[role="${role}"]` : ''}';
      const find = () => [...document.querySelectorAll(sel)].find((x) => (x.getAttribute('aria-label') || x.textContent.trim()).startsWith(${JSON.stringify(label)}));
      const folds = () => [...document.querySelectorAll('[aria-label^="View:"], [aria-label="More"]')];
      let b = find();
      for (let i = 0, t0 = performance.now(); !b && performance.now() - t0 < 8000; i++, b = find()) {
        // Toggles: opened in turn, and only when shut.
        const fold = folds()[i % (folds().length || 1)];
        if (fold && fold.getAttribute('aria-expanded') !== 'true') fold.click();
        await new Promise((r) => setTimeout(r, 200));
      }
      if (!b) throw new Error('no button ' + ${JSON.stringify(label)} + ' ' + JSON.stringify({ buttons: document.querySelectorAll(sel).length, folds: folds().map((f) => [f.getAttribute('aria-label'), f.getAttribute('aria-expanded')]), innerWidth }));
      b.click();
      await new Promise((r) => setTimeout(r, 150));
      // Closed the way a click elsewhere closes it.
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      return true;
    `);
  const view = (label) => press(label, 'radio');

  await open();

  // 1. Book view and a turn.
  await view('2 pages');
  await sleep(2500);
  /** Presses → and times the turn overlay from when it appears to when it is gone. */
  const timeTurn = () =>
    js(`
    const t0 = performance.now();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    let started = 0;
    while (performance.now() - t0 < 6000) {
      await new Promise((r) => setTimeout(r, 20));
      const overlay = document.querySelector('.page-turn');
      if (overlay && !started) started = performance.now();
      if (started && !overlay) break;
    }
    const gone = performance.now();
    const shown = [...document.querySelectorAll('.spread-book [data-page-number]:not([data-offstage])')];
    return { overlayMs: started ? Math.round(gone - started) : -1, pages: shown.map((p) => p.dataset.pageNumber), painted: shown.every((p) => p.dataset.painted) };
  `);
  const turn = await timeTurn();
  check('Book: the turn overlay is gone within about 600 ms', turn.overlayMs >= 0 && turn.overlayMs <= 700, `${turn.overlayMs} ms`);
  check('Book: the turn lands on pages 3–4, already painted', turn.pages.join() === '3,4' && turn.painted, JSON.stringify(turn));

  // The same on a CPU slowed 4× (where the overlay used to stay about 3.5 s).
  await sleep(1500);
  win.webContents.debugger.attach('1.3');
  await win.webContents.debugger.sendCommand('Emulation.setCPUThrottlingRate', { rate: 4 });
  const slow = await timeTurn();
  await win.webContents.debugger.sendCommand('Emulation.setCPUThrottlingRate', { rate: 1 });
  win.webContents.debugger.detach();
  check('Book, CPU slowed 4×: the overlay is still gone within about a second', slow.overlayMs >= 0 && slow.overlayMs <= 1100 && slow.pages.join() === '5,6', JSON.stringify(slow));
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); return true;`);
  await sleep(1500);

  /** Presses → after each gap (ms); returns the open pair's first page each time it changes, and when each key and overlay came. */
  const turnRun = (gaps) =>
    js(`
    const t0 = performance.now();
    const firsts = [];
    const keys = [];
    const overlays = [];
    const first = () => document.querySelector('.spread-book [data-page-number]:not([data-offstage])')?.dataset.pageNumber;
    const note = () => {
      const f = Number(first());
      if (f && firsts[firsts.length - 1] !== f) firsts.push(f);
      const o = document.querySelector('.page-turn');
      if (o && !o.dataset.seen) {
        o.dataset.seen = '1';
        overlays.push(Math.round(performance.now() - t0));
      }
    };
    const obs = new MutationObserver(note);
    obs.observe(document.querySelector('.spread-book').parentElement, { subtree: true, childList: true, attributes: true });
    note();
    for (const g of ${JSON.stringify(gaps)}) {
      await new Promise((r) => setTimeout(r, g));
      keys.push(Math.round(performance.now() - t0));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    }
    await new Promise((r) => setTimeout(r, 2500));
    obs.disconnect();
    return { firsts, keys, overlays };
  `);
  const backToStart = async () => {
    for (let i = 0; i < 4; i++) {
      await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); return true;`);
      await sleep(1300);
    }
  };

  // 1b. A press while a turn waits for its pages, then another: one pair at a time, never a jump of two.
  await backToStart();
  const quick = await turnRun([0, 590, 60]);
  const steps = quick.firsts.slice(1).map((f, i) => f - quick.firsts[i]);
  check('Book: quick turns move one pair at a time, never skipping one', steps.length >= 2 && steps.every((d) => d === 2), JSON.stringify(quick));

  // 1c. A press during a turn starts the next turn promptly (the next pages are drawn at once).
  await backToStart();
  const during = await turnRun([0, 300]);
  const lag = during.overlays[1] - during.keys[1];
  check('Book: a turn asked for during another starts within about 350 ms', during.overlays.length === 2 && lag <= 350, JSON.stringify({ ...during, lag }));

  // 1d. Turning on from pages 3–4: the leaf is never painted over by page 3's highlight or note.
  await backToStart();
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); return true;`);
  await sleep(2000);
  /** Where the highlight and the note sit on page 3, in window px. */
  const spots = await js(`
    const r = document.querySelector('[data-page-number="3"]').getBoundingClientRect();
    const at = (fx, fy, dx = 0) => ({ x: Math.round(r.left + fx * r.width + dx), y: Math.round(r.top + fy * r.height) });
    // Two in the highlight, two on the note's 5 px coloured left edge.
    return [at(0.6, 0.325), at(0.8, 0.325), at(0.55, 0.55, 2), at(0.55, 0.6, 2)];
  `);
  /** How many of the spots show the mark colour (pink: red well above green). */
  const pinkAt = async () => {
    // An offscreen window can hand back its last painted frame after a compositor-only change
    // (a turn built ahead and just shown): ask for a fresh paint first.
    win.webContents.invalidate();
    await sleep(60);
    const img = await win.webContents.capturePage();
    const { width } = img.getSize();
    const scale = width / (await js('return innerWidth;'));
    const bmp = img.toBitmap();
    return spots.filter(({ x, y }) => {
      const i = (Math.round(y * scale) * width + Math.round(x * scale)) * 4;
      return bmp[i + 2] - bmp[i + 1] > 25;
    }).length;
  };
  const before = await pinkAt();
  // The leaf is held at 80% of its swing (it covers the left page) while the window is captured.
  const held = await js(`
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    for (const t0 = performance.now(); !document.querySelector('.page-turn') && performance.now() - t0 < 2000; ) await new Promise((r) => setTimeout(r, 5));
    const root = document.querySelector('.page-turn');
    if (!root) return false;
    for (const a of document.getAnimations()) if (root.contains(a.effect?.target)) { a.pause(); a.currentTime = 0.8 * a.effect.getTiming().duration; }
    // Two frames, so the window holds the paused leaf before it is captured.
    for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r));
    return true;
  `);
  const during2 = await pinkAt();
  const stillTurning = await js(`return Boolean(document.querySelector('.page-turn'));`);
  check('Book: page 3’s highlight and note are under the turning leaf, not painted over it', before === 4 && held && stillTurning && during2 === 0, JSON.stringify({ before, held, stillTurning, during: during2 }));
  await sleep(1500);

  // 1e. A cold pair and two presses at once (well under 50 ms apart): the second press (asking again) must still never
  // start the leaf onto pages that have not painted. Pressed the moment a turn lands, before its
  // neighbours draw, on a CPU slowed 4x so they paint slowly.
  await backToStart();
  win.webContents.debugger.attach('1.3');
  await win.webContents.debugger.sendCommand('Emulation.setCPUThrottlingRate', { rate: 4 });
  const cold = await js(`
    const key = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    key();
    for (const t0 = performance.now(); !document.querySelector('.page-turn') && performance.now() - t0 < 3000; ) await sleep(2);
    for (const t0 = performance.now(); document.querySelector('.page-turn') && performance.now() - t0 < 3000; ) await sleep(2);
    const painted = (n) => Boolean(document.querySelector('[data-page-number="' + n + '"][data-painted]'));
    const coldBefore = !painted(5) || !painted(6);
    // Back to back: the first press has no time to paint its pages before the second arrives.
    key();
    const t1 = performance.now();
    key();
    let atLeaf = null;
    for (const t0 = performance.now(); performance.now() - t0 < 3000; await sleep(2)) {
      const o = document.querySelector('.page-turn');
      if (o) { atLeaf = { p5: painted(5), p6: painted(6), waitedMs: Math.round(performance.now() - t1) }; break; }
    }
    await sleep(1500);
    const shown = [...document.querySelectorAll('.spread-book [data-page-number]:not([data-offstage])')].map((p) => p.dataset.pageNumber);
    return { coldBefore, atLeaf, shown };
  `);
  await win.webContents.debugger.sendCommand('Emulation.setCPUThrottlingRate', { rate: 1 });
  win.webContents.debugger.detach();
  const leafOnPainted = cold.atLeaf && ((cold.atLeaf.p5 && cold.atLeaf.p6) || cold.atLeaf.waitedMs >= 240);
  check('Book: two quick presses onto a cold pair never start the leaf on unpainted pages', Boolean(cold.coldBefore && leafOnPainted && cold.shown.join() === '5,6'), JSON.stringify(cold));
  await sleep(1000);

  // 2. Six pages, then a click opens one at reading size.
  await view('6 pages');
  await sleep(2000);
  const grid = await js(`return document.querySelectorAll('button[aria-label^="Open page "]').length;`);
  check('Six pages: every page in the grid is a button to open it', grid === 8, String(grid));
  await js(`document.querySelector('button[aria-label="Open page 5 at reading size"]').click(); return true;`);
  await sleep(1500);
  const opened = await js(`
    const pageWord = document.querySelector('[data-page-number="5"]');
    const area = document.querySelector('[data-page-number="5"]').closest('.overflow-auto, .overflow-y-auto') || document.scrollingElement;
    const r = document.querySelector('[data-page-number="5"]').getBoundingClientRect();
    const a = area.getBoundingClientRect();
    return { single: !document.querySelector('.spread-book') && !pageWord.closest('.grid'), top: Math.round(r.top - a.top), width: Math.round(r.width), areaWidth: Math.round(a.width) };
  `);
  check('Six pages: clicking page 5 opens it at reading size, at the top of the window', opened.single && Math.abs(opened.top) < 60 && opened.width > opened.areaWidth * 0.8, JSON.stringify(opened));

  // 3. Fit page.
  await press('Fit page');
  await sleep(1200);
  const fit = await js(`
    const p = document.querySelector('[data-page-number="5"]').getBoundingClientRect();
    const a = (document.querySelector('[data-page-number="5"]').closest('.overflow-auto, .overflow-y-auto') || document.scrollingElement).getBoundingClientRect();
    return { pageH: Math.round(p.height), areaH: Math.round(a.height), pageW: Math.round(p.width), areaW: Math.round(a.width) };
  `);
  check('Fit page: the whole page fits the window', fit.pageH <= fit.areaH && fit.pageW <= fit.areaW && fit.pageH > fit.areaH * 0.7, JSON.stringify(fit));

  // 4. A book saved at 300% opens fitted to this window.
  await api(`/documents/${pdf.id}/reading-state`, 'PUT', { readingState: { scale: 3, page: 1, viewMode: 'spread' } });
  await js(`localStorage.clear(); return true;`);
  await open();
  await sleep(1500);
  const book = await js(`
    const b = document.querySelector('.spread-book');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, sidebarRight: Math.round(document.querySelector('#desktop-sidebar-nav')?.getBoundingClientRect().right ?? 0) };
  `);
  check('A book saved at a big zoom opens inside a small window, clear of the sidebar', Boolean(book) && book.left >= book.sidebarRight && book.right <= book.vw && book.bottom <= book.vh, JSON.stringify(book));

  // 5. The text reader's spread: a fold turn is gone within about 700 ms, and a held → (key
  // repeat, a press every 40 ms) moves exactly one spread per press.
  await api('/settings', 'PUT', { settings: { name: 'Reader', lastSeenVersion: version, readerSpread: true, activeThemes: [{ id: 'love', name: 'Love', color: '#b5527a' }] } });
  const paras = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1}. I met a traveller from an antique land who said: two vast and trunkless legs of stone stand in the desert.`);
  const txt = await api('/documents', 'POST', { title: 'Traveller', text: paras.join('\n\n'), format: 'TXT' });
  const readerSession = { currentScreen: 'reader', analysisDoc: { title: txt.title, text: '', format: 'TXT', docId: txt.id }, uploadedLibrary: [], documentNotes: {}, documentFormats: {} };
  await win.loadURL(base);
  await js(`sessionStorage.setItem('marginalia_session', ${JSON.stringify(JSON.stringify(readerSession))}); return true;`);
  await win.loadURL(base);
  await waitFor(['.spread-book > .spread-folio']);
  await sleep(1500);
  const folio = `return document.querySelector('.spread-book > .spread-folio')?.textContent;`;
  const textTurn = await js(`
    const t0 = performance.now();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    let started = 0;
    while (performance.now() - t0 < 3000) {
      await new Promise((r) => setTimeout(r, 10));
      const o = document.querySelector('.page-turn');
      if (o && !started) started = performance.now();
      if (started && !o) break;
    }
    return { overlayMs: started ? Math.round(performance.now() - started) : -1, folio: document.querySelector('.spread-book > .spread-folio')?.textContent };
  `);
  check('Text spread: a fold turn is gone within about 700 ms and lands on pages 3–4', textTurn.overlayMs >= 0 && textTurn.overlayMs <= 700 && textTurn.folio === '3', JSON.stringify(textTurn));
  await sleep(1000);
  const repeat = await js(`
    for (let i = 0; i < 4; i++) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, repeat: i > 0 }));
      await new Promise((r) => setTimeout(r, 40));
    }
    await new Promise((r) => setTimeout(r, 1500));
    ${folio}
  `);
  check('Text spread: key repeat moves one spread per press (four presses: pages 3–4 to 11–12)', repeat === '11', `left folio ${repeat}`);
  // 5b. The tab grows from 97% as it opens. Measured on screen, the book's height then set its own
  // top, and at some sizes the two chased each other until React gave up and the page went blank.
  const grown = await js(`
    const book = () => document.querySelector('.spread-book');
    const tab = book().closest('.book-edges').parentElement.parentElement;
    for (let s = 0.97; s < 1 && book(); s += 0.00003) {
      tab.style.transform = 'scale(' + s + ')';
      window.dispatchEvent(new Event('resize'));
      await new Promise((r) => setTimeout(r, 0));
    }
    return { open: Boolean(book()), at: tab.style.transform };
  `);
  check('Text spread: it stays open at every size its opening animation passes through', grown.open, JSON.stringify(grown));

  // --- page number ---
  // 6. The page number (scroll pill and saved place) in 1, 2, 4 and 6 page views.
  const long = await api('/documents', 'POST', { title: 'Long', text: 'Page 1', format: 'PDF', filename: 'long.pdf' });
  await fetch(`${base}/api/documents/${long.id}/original?filename=long.pdf`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: await samplePdf(24) });
  const longSession = { currentScreen: 'workspace', analysisDoc: { title: long.title, text: '', format: 'PDF', docId: long.id }, uploadedLibrary: [], documentNotes: {}, documentFormats: {} };
  const openLong = async (session) => {
    await win.loadURL(base);
    await js(`localStorage.clear(); sessionStorage.setItem('marginalia_session', ${JSON.stringify(JSON.stringify(session))}); return true;`);
    await win.loadURL(base);
  };
  const savedPage = async () => (await api(`/documents/${long.id}/reading-state`)).readingState?.page;
  /** Scrolls page `n` to the top; returns what the scroll pill says and the page saved after. */
  const showPage = async (n) => {
    const pill = await js(`
      // From the top, so there is a scroll to show the pill.
      document.querySelector('[data-page-number="1"]').scrollIntoView({ block: 'start' });
      await new Promise((r) => setTimeout(r, 1200));
      document.querySelector('[data-page-number="${n}"]').scrollIntoView({ block: 'start' });
      await new Promise((r) => setTimeout(r, 300));
      return [...document.querySelectorAll('div.fixed[aria-hidden]')].map((e) => e.textContent).find((t) => t.endsWith('/ 24')) ?? null;
    `);
    await sleep(1500);
    return { pill, saved: await savedPage() };
  };
  await openLong(longSession);
  await waitFor([TOOLBAR, '[data-page-number="24"][data-page-sized="true"]']);
  await sleep(2000);
  // Nothing is saved for a book opened at the usual 125% and not touched (a narrow window), so the zoom is read off the page.
  const openingScale = (await api(`/documents/${long.id}/reading-state`)).readingState?.scale ?? (await js(`return document.querySelector('[data-page-number="1"]').getBoundingClientRect().width / 420;`));
  for (const [label, scrollTo, first] of [['1 page', 9, 9], ['4 pages', 10, 9], ['6 pages', 11, 10]]) {
    await view(label);
    await sleep(2000);
    const got = await showPage(scrollTo);
    check(`Page number, ${label}: the pill and the saved place say the first page of the top row`, got.pill === `${first} / 24` && got.saved === first, JSON.stringify(got));
    await press('Next page');
    const step = label === '1 page' ? 1 : label === '4 pages' ? 2 : 3;
    let next = await savedPage();
    // A slow computer takes longer to scroll and save.
    for (const t0 = Date.now(); next !== first + step && Date.now() - t0 < 8000; next = await savedPage()) await sleep(200);
    check(`Page number, ${label}: Next page moves one row`, next === first + step, `saved ${next}, expected ${first + step}`);
  }
  // In the book the number is the open pair's left page (6 pages left us on 13, the pair 13–14).
  await view('2 pages');
  await sleep(2500);
  await press('Next page');
  await sleep(2000);
  const inBook = await js(`return [...document.querySelectorAll('.spread-book [data-page-number]:not([data-offstage])')].map((p) => Number(p.dataset.pageNumber));`);
  const bookSaved = await savedPage();
  check('Page number, 2 pages: the saved place is the left page of the open pair', inBook[0] === 15 && bookSaved === 15, JSON.stringify({ inBook, saved: bookSaved }));
  // Keep reading lands on the saved page, at the saved zoom.
  // Set while the book is shut (an open one writes its own place back), then as after a relaunch.
  await openLong({ ...longSession, currentScreen: 'home', analysisDoc: { ...longSession.analysisDoc, text: 'x' } });
  await api(`/documents/${long.id}/reading-state`, 'PUT', { readingState: { scale: 0.9, page: 8, viewMode: 'single' } });
  await js(`localStorage.clear(); return true;`);
  await win.loadURL(base);
  await js(`
    const find = () => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Keep reading'));
    for (const t0 = performance.now(); !find() && performance.now() - t0 < 8000; ) await new Promise((r) => setTimeout(r, 100));
    find().click();
    return true;
  `);
  await sleep(5000);
  const resumed = (await api(`/documents/${long.id}/reading-state`)).readingState;
  check('Keep reading opens on the saved page at the saved zoom', resumed.page === 8 && resumed.scale === 0.9, JSON.stringify(resumed));
  // A plain open (not Resume) after a relaunch leaves the saved page alone, even when the saved
  // zoom is the one the book would open at anyway (nothing then changes to trigger a second save).
  for (const scale of [0.9, openingScale]) {
    await openLong({ ...longSession, currentScreen: 'home' });
    await api(`/documents/${long.id}/reading-state`, 'PUT', { readingState: { scale, page: 13, viewMode: 'single' } });
    await js(`localStorage.clear(); sessionStorage.setItem('marginalia_session', ${JSON.stringify(JSON.stringify(longSession))}); return true;`);
    await win.loadURL(base);
    await sleep(5000);
    check(`A plain open keeps the saved page (saved zoom ${scale.toFixed(2)})`, (await savedPage()) === 13, `saved ${await savedPage()}`);
  }
  // Zoom, fit and view switches keep the page shown; grouping views show the row holding it.
  /** A fresh book of `pages` pages opened in `viewMode`, its pages sized. */
  const openBook = async (pages, viewMode = 'single', annotations = []) => {
    const doc = await api('/documents', 'POST', { title: `Book ${pages} ${viewMode}`, text: 'Page 1', format: 'PDF', filename: 'b.pdf' });
    await fetch(`${base}/api/documents/${doc.id}/original?filename=b.pdf`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: await samplePdf(pages) });
    if (annotations.length) await api(`/documents/${doc.id}/annotations`, 'PUT', { annotations });
    await api(`/documents/${doc.id}/reading-state`, 'PUT', { readingState: { scale: 0.8, page: 1, viewMode } });
    await openLong({ ...longSession, currentScreen: 'home' });
    await js(`localStorage.clear(); sessionStorage.setItem('marginalia_session', ${JSON.stringify(JSON.stringify({ ...longSession, analysisDoc: { ...longSession.analysisDoc, title: doc.title, docId: doc.id } }))}); return true;`);
    await win.loadURL(base);
    await waitFor([TOOLBAR, '[data-page-number="1"][data-page-sized="true"]']);
    await sleep(2000);
    return doc.id;
  };
  const stateOf = async (id) => (await api(`/documents/${id}/reading-state`)).readingState;
  const scrollToPage = (n) => js(`document.querySelector('[data-page-number="${n}"]').scrollIntoView({ block: 'start' }); return true;`);

  const kept = await openBook(24);
  await view('4 pages');
  await sleep(2000);
  await scrollToPage(11);
  await sleep(1500);
  const trail = [(await stateOf(kept)).page];
  const after = async (act) => {
    await act();
    await sleep(2500);
    trail.push((await stateOf(kept)).page);
  };
  await after(() => press('Zoom in'));
  await after(() => press('Fit page'));
  await after(() => view('1 page'));
  await after(() => press('Zoom in'));
  await after(() => view('2 pages'));
  await after(() => view('1 page'));
  await after(() => view('6 pages'));
  check('Zoom, fit and view switches keep the page (11; in six pages, its row from 10)', trail.join() === '11,11,11,11,11,11,11,10', trail.join());

  // Progress reaches 100% at the end of a book in every view, and no further than the row before it.
  const percent = async (id) => {
    const list = await api('/documents');
    return (Array.isArray(list) ? list : list.documents).find((d) => d.id === id)?.progressPercent;
  };
  for (const [label, viewMode] of [['1 page', 'single'], ['4 pages', 'grid4'], ['6 pages', 'grid6'], ['2 pages', 'spread']]) {
    const id = await openBook(8, viewMode);
    const early = await percent(id);
    if (viewMode === 'spread') for (let i = 0; i < 3; i++) { await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); return true;`); await sleep(1300); }
    else await js(`const s = document.querySelector('[data-annotation-surface]'); s.scrollTop = s.scrollHeight; return true;`);
    await sleep(3000);
    const done = await percent(id);
    check(`Progress, ${label}: 100% at the end of the book, not before`, done === 100 && !(early >= 100), JSON.stringify({ early, done }));
  }

  // A mark picked in the list is scrolled to in the grid views too (their cells are positioned).
  for (const viewMode of ['grid4', 'grid6']) {
    const hit = { id: 'g19', page: 19, kind: 'highlight', rects: [{ x: 0.2, y: 0.3, w: 0.4, h: 0.05 }], quote: 'q', color: '#b5527a', themeIds: ['love'], themeId: 'love', createdAt: new Date().toISOString() };
    const id = await openBook(24, viewMode, [hit]);
    await js(`document.querySelector('[title="Go to this mark"]').click(); return true;`);
    await sleep(3000);
    const at = await js(`
      const a = document.querySelector('[data-annotation-surface]').getBoundingClientRect();
      const p = document.querySelector('[data-page-number="19"]').getBoundingClientRect();
      return { markTop: Math.round(p.top + 0.3 * p.height - a.top), height: Math.round(a.height) };
    `);
    const saved = (await stateOf(id)).page;
    check(`Mark list, ${viewMode}: "Go to this mark" scrolls to the mark`, at.markTop >= 0 && at.markTop < at.height && saved > 1, JSON.stringify({ ...at, saved }));
  }

  // Collapsed to marks, Next and Previous go to the neighbouring marked page.
  const mark = (page) => ({ id: `c${page}`, page, kind: 'highlight', rects: [{ x: 0.2, y: 0.3, w: 0.4, h: 0.05 }], quote: 'q', color: '#b5527a', themeIds: ['love'], themeId: 'love', createdAt: new Date().toISOString() });
  const marked = await openBook(24, 'single', [3, 9, 20].map(mark));
  await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true })); return true;`);
  await sleep(3000);
  // On going in, the next marked page is the one shown; the place stays until the reader moves.
  const toolbarPage = await js(`return Number(document.querySelector('.page-nav input').value);`);
  const visits = [toolbarPage, (await stateOf(marked)).page];
  for (const button of ['Next page', 'Next page', 'Previous page', 'Previous page']) {
    await press(button);
    await sleep(2000);
    visits.push((await stateOf(marked)).page);
  }
  check('Collapsed to marks: Next and Previous step through the marked pages', visits.join() === '3,1,9,20,9,3', visits.join());
  // --- restore ---
  // While a restore waits, nothing but the reader may change the page shown or saved.
  /** A shut book of 60 pages, its place saved as given; `sized: false` pages keep a restore waiting its full 3 s. */
  const shutBook = async (readingState, annotations = []) => {
    const doc = await api('/documents', 'POST', { title: `Restore ${readingState.viewMode} ${readingState.page}`, text: 'Page 1', format: 'PDF', filename: 'r.pdf' });
    await fetch(`${base}/api/documents/${doc.id}/original?filename=r.pdf`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: await samplePdf(60) });
    if (annotations.length) await api(`/documents/${doc.id}/annotations`, 'PUT', { annotations });
    await openLong({ ...longSession, currentScreen: 'home', analysisDoc: { ...longSession.analysisDoc, text: 'x', title: doc.title, docId: doc.id } });
    await api(`/documents/${doc.id}/reading-state`, 'PUT', { readingState: { scale: 0.8, ...readingState } });
    return doc.id;
  };
  const savedIn = async (id) => (await api(`/documents/${id}/reading-state`)).readingState.page;
  /** Keep reading. `stall`: that page is said to be unsized for 2.5 s, as on a slow computer. */
  const resume = (stall = 0, before = '') =>
    js(`
      ${before}
      if (${stall}) {
        const slow = new MutationObserver(() => document.querySelectorAll('[data-page-number="${stall}"][data-page-sized="true"]').forEach((el) => { el.dataset.pageSized = 'false'; }));
        slow.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-page-sized'] });
        setTimeout(() => slow.disconnect(), 2500);
      }
      const find = () => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Keep reading'));
      for (const t0 = performance.now(); !find() && performance.now() - t0 < 8000; ) await new Promise((r) => setTimeout(r, 50));
      find().click();
      for (const t0 = performance.now(); !document.querySelector('[data-page-number]') && performance.now() - t0 < 8000; ) await new Promise((r) => setTimeout(r, 20));
      return true;
    `);
  const closeBook = () => js(`document.querySelector('[aria-label="Back to My Collections"]').click(); return true;`);
  /** The page nearest the top of the window (in the book, the left page). */
  const pageOnScreen = () =>
    js(`
      const top = document.querySelector('[data-annotation-surface]').getBoundingClientRect().top;
      return Number([...document.querySelectorAll('[data-page-number]:not([data-offstage])')].map((p) => [Math.abs(p.getBoundingClientRect().top - top), p.dataset.pageNumber]).sort((a, b) => a[0] - b[0])[0][1]);
    `);
  /** Every page number the server held over the next `ms`. */
  const savesDuring = async (id, ms) => {
    const seen = new Set();
    for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(60)) seen.add(await savedIn(id));
    return [...seen].join();
  };

  for (const viewMode of ['single', 'spread', 'grid4', 'grid6']) {
    const id = await shutBook({ page: 31, viewMode });
    // In the book the pages before the pair are its hidden neighbours, 29 and 30.
    const stall = viewMode === 'spread' ? 29 : 1;
    await resume(stall);
    await sleep(1000);
    const early = await savedIn(id);
    const number = await js(`return document.querySelector('.page-nav input').value;`);
    const seen = await savesDuring(id, 4000);
    check(`Resume, ${viewMode}: the saved page is never another one while the pages settle`, early === 31 && number === '31' && seen === '31' && (await pageOnScreen()) === 31, JSON.stringify({ early, number, seen, shown: await pageOnScreen() }));
    await openLong({ ...longSession, currentScreen: 'home', analysisDoc: { ...longSession.analysisDoc, text: 'x', title: 'Restore', docId: id } });
    await js(`localStorage.clear(); return true;`);
    await resume(stall);
    await sleep(1500);
    await closeBook();
    await sleep(1500);
    check(`Resume, ${viewMode}: closing before it settles keeps the saved page`, (await savedIn(id)) === 31, `saved ${await savedIn(id)}`);
  }

  // The saved place itself arrives late (1.5 s): the page the book opens on is not saved over it.
  const late = await shutBook({ page: 31, viewMode: 'single' });
  await resume(0, `const real = window.fetch; window.fetch = async (u, o) => { if (String(u).endsWith('/reading-state') && !o) await new Promise((r) => setTimeout(r, 1500)); return real(u, o); };`);
  const lateSeen = await savesDuring(late, 4500);
  check('Resume: a late answer from the library does not cost the saved page', lateSeen === '31' && (await pageOnScreen()) === 31, JSON.stringify({ lateSeen, shown: await pageOnScreen() }));

  // What the reader does during the wait wins over the restore.
  const key = (k) => `document.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true }));`;
  const whileWaiting = async (name, viewMode, stall, act, expected, annotations = [], scale = 0.8) => {
    const id = await shutBook({ page: 31, viewMode, scale }, annotations);
    await resume(stall);
    await sleep(600);
    await act();
    await sleep(5000);
    const got = await savedIn(id);
    check(`Resume, ${name}`, got === expected && (await pageOnScreen()) === expected, JSON.stringify({ saved: got, shown: await pageOnScreen(), expected }));
  };
  await whileWaiting('a page turn during the wait stays', 'spread', 29, () => js(`${key('ArrowRight')} return true;`), 33);
  await whileWaiting('Next page during the wait stays', 'single', 1, () => press('Next page'), 32);
  await whileWaiting('a page opened from the grid during the wait stays', 'grid4', 1, () => js(`document.querySelector('[aria-label="Open page 2 at reading size"]').click(); return true;`), 2);
  // A pinch, and a flick up with nothing above, are not a move.
  const wheel = (o) => js(`document.querySelector('[data-annotation-surface]').dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 600, clientY: 400, ...${JSON.stringify(o)} })); return true;`);
  await whileWaiting('a pinch during the wait keeps the saved page', 'single', 1, () => wheel({ deltaY: -10, ctrlKey: true }), 31);
  await whileWaiting('a flick up at the very top keeps the saved page', 'single', 1, () => wheel({ deltaY: -10 }), 31);
  const hit = (page) => ({ id: `r${page}`, page, kind: 'highlight', rects: [{ x: 0.2, y: 0.05, w: 0.4, h: 0.05 }], quote: 'q', color: '#b5527a', themeIds: ['love'], themeId: 'love', createdAt: new Date().toISOString() });
  await whileWaiting('a mark picked in the notes list during the wait stays', 'single', 1, () => js(`document.querySelector('[title="Go to this mark"]').click(); return true;`), 3, [hit(3)]);
  // Whether page 2's words are drawn yet decides how Find goes there: it scrolls the hit into sight (page 1 may
  // stay the page shown) or jumps to the page. Both are right; what counts is that the hit stays in sight,
  // and that the page shown is the one saved.
  for (const scale of [0.7, 1.5]) {
    const id = await shutBook({ page: 31, viewMode: 'single', scale });
    await resume(1);
    await sleep(600);
    await js(`
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true, ctrlKey: true, bubbles: true, cancelable: true }));
      const box = () => document.querySelector('input[aria-label^="Find"]');
      for (const t0 = performance.now(); !box() && performance.now() - t0 < 1000; ) await new Promise((r) => setTimeout(r, 20));
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box(), 'Page 2:');
      box().dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    `);
    await sleep(5000);
    const hitAt = await js(`
      const range = [...(CSS.highlights.get('find-current') ?? [])][0];
      if (!range) return null;
      const r = range.getBoundingClientRect(), view = document.querySelector('[data-annotation-surface]').getBoundingClientRect();
      return { page: Number(range.startContainer.parentElement.closest('[data-page-number]')?.dataset.pageNumber), inSight: r.height > 0 && r.top >= view.top && r.bottom <= view.bottom };
    `);
    const [saved, shown] = [await savedIn(id), await pageOnScreen()];
    check(`Resume, a Find hit during the wait stays (zoom ${scale})`, hitAt?.page === 2 && hitAt.inSight && saved === shown && shown <= 2, JSON.stringify({ hit: hitAt, saved, shown }));
  }

  const beyond = await shutBook({ page: 99, viewMode: 'single' });
  await resume();
  await sleep(4000);
  const last = await savedIn(beyond);
  check('Resume: a saved page past the end opens the last page', last === 60, `saved ${last}`);

  // A move, then straight out: it is saved.
  /** Scrolls to page `n` and returns once the app has seen it (its own quick copy says so), well before the 0.7 s save. */
  const moveTo = (id, n) => js(`
    document.querySelector('[data-page-number="${n}"]').scrollIntoView({ block: 'start' });
    for (const t0 = performance.now(); JSON.parse(localStorage.getItem('marginalia_docstate_${id}')).page !== ${n} && performance.now() - t0 < 5000; ) await new Promise((r) => setTimeout(r, 10));
    return true;
  `);
  const hurried = await shutBook({ page: 31, viewMode: 'single' });
  await resume();
  await sleep(3000);
  await moveTo(hurried, 20);
  await closeBook();
  // At once: sooner than the usual 0.7 s after a move.
  await sleep(300);
  check('A move just before closing the book is saved', (await savedIn(hurried)) === 20, `saved ${await savedIn(hurried)}`);
  // The same with the window itself closing.
  await resume();
  await sleep(3000);
  await moveTo(hurried, 40);
  await win.loadURL(base);
  await sleep(1000);
  check('A move just before the window closes is saved', (await savedIn(hurried)) === 40, `saved ${await savedIn(hurried)}`);

  // Narrower than two readable pages the book becomes scrolling pairs, and back: same place.
  const width = Number(process.env.E2E_WIDTH) || 1366;
  const bend = await shutBook({ page: 13, viewMode: 'spread' });
  await resume();
  await sleep(3000);
  const bends = [];
  for (const w of [680, 480, width]) {
    await win.setSize(w, 768);
    await sleep(2500);
    bends.push(await savedIn(bend), await pageOnScreen());
  }
  check('2 pages: a narrower window and back keeps the page', bends.join() === '13,13,13,13,13,13', bends.join());

  // Collapsed to marks and back.
  const fold = () => js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true })); return true;`);
  const folded = await shutBook({ page: 30, viewMode: 'single' }, [5, 30, 50].map(hit));
  await resume();
  await sleep(3000);
  await fold();
  await sleep(2500);
  const inside = await savedIn(folded);
  await fold();
  await sleep(2500);
  check('Collapse to marks and back keeps the page', inside === 30 && (await savedIn(folded)) === 30 && (await pageOnScreen()) === 30, JSON.stringify({ inside, saved: await savedIn(folded), shown: await pageOnScreen() }));
  // Enough strips that they scroll.
  const foldedBook = await shutBook({ page: 5, viewMode: 'spread' }, [5, 8, 12, 16, 20, 24, 30, 40, 50].map(hit));
  await resume();
  await sleep(3000);
  await fold();
  await sleep(2500);
  await js(`const s = document.querySelector('[data-annotation-surface]'); s.scrollTop = s.scrollHeight; return true;`);
  await sleep(1500);
  const read = [await savedIn(foldedBook)];
  await fold();
  await sleep(2500);
  read.push(await savedIn(foldedBook), await pageOnScreen());
  check('2 pages, collapsed: the strip scrolled to is where the book opens again', read.join() === '49,49,49', read.join());
  // --- lost place ---
  // What used to put another page over the saved one.
  const VIEWS = ['single', 'spread', 'grid4', 'grid6'];
  /** Changes how the library answers the open book's "where was the reader?": `answer(ask, n)`, the nth time asked. */
  const placeAnswers = (answer) => `const real = window.fetch; let asked = 0; window.fetch = (u, o) => (String(u).endsWith('/reading-state') && !o?.method && document.querySelector('[data-annotation-surface]') ? (${answer})(() => real(u, o), ++asked) : real(u, o));`;
  const noAnswer = `Promise.resolve(new Response('{}', { status: 500 }))`;
  const landed = async (name, id, expected, seen) => {
    const got = { saved: await savedIn(id), shown: await pageOnScreen(), seen };
    check(name, got.saved === expected && got.shown === expected && (seen === undefined || seen === String(expected)), JSON.stringify({ ...got, expected }));
  };
  const clickNow = (label) => `[...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '').startsWith('${label}')).click();`;

  for (const viewMode of VIEWS) {
    const id = await shutBook({ page: 31, viewMode });
    await resume(0, placeAnswers(`(ask, n) => (n === 1 ? ${noAnswer} : ask())`));
    await landed(`Lost place, ${viewMode}: one failed answer from the library does not cost the saved page`, id, 31, await savesDuring(id, 5000));
  }
  for (const [how, answer] of [['never comes', '() => new Promise(() => {})'], ['always fails', `() => ${noAnswer}`]]) {
    const id = await shutBook({ page: 31, viewMode: 'single' });
    await resume(0, placeAnswers(answer));
    const untouched = await savesDuring(id, 3000);
    await press('Next page');
    await sleep(2000);
    const moved = await savedIn(id);
    check(`Lost place: an answer that ${how} saves nothing until the reader moves, then the move`, untouched === '31' && moved === 2, JSON.stringify({ untouched, moved }));
  }
  const early = await shutBook({ page: 31, viewMode: 'single' });
  await resume(0, placeAnswers('async (ask) => { await new Promise((r) => setTimeout(r, 2500)); return ask(); }'));
  await sleep(800);
  await press('Next page');
  await sleep(5000);
  await landed('Lost place: a move made before a late answer stays', early, 2);

  // Deleting and inserting a page: the book is loaded again, and opens at the page that took its place.
  // Not the page the book opened on, so the place itself changes.
  // `slow`: the changed PDF takes that long to arrive, longer than a landing waits.
  for (const [viewMode, page, expected, slow = 0] of [['single', 32, 32], ['spread', 32, 31], ['grid4', 33, 33], ['grid6', 34, 34], ['single', 32, 32, 4000]]) {
    const id = await shutBook({ page: 31, viewMode });
    await resume();
    await sleep(3000);
    await js(`
      const real = window.fetch;
      window.fetch = async (u, o) => { if (String(u?.url ?? u).includes('/original')) await new Promise((r) => setTimeout(r, ${slow})); return real(u, o); };
      const page = document.querySelector('[data-page-number="${page}"]');
      page.querySelector('[aria-label="Delete page ${page}"]').click();
      await new Promise((r) => setTimeout(r, 200));
      [...page.querySelectorAll('button')].find((b) => b.textContent === 'Delete').click();
      return true;
    `);
    const seen = (await savesDuring(id, 5000 + slow)).split(',').filter((n) => n !== '31' || expected === 31).join();
    await landed(`Lost place, ${viewMode}: deleting page ${page} stays there${slow ? ' (slow to load again)' : ''}`, id, expected, seen);
  }
  for (const [viewMode, expected] of [['single', 32], ['spread', 31], ['grid4', 31], ['grid6', 31]]) {
    const id = await shutBook({ page: 31, viewMode });
    await resume();
    await sleep(3000);
    await press('Insert or delete a page');
    await js(`const insert = () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Insert');
      for (const t0 = performance.now(); !insert() && performance.now() - t0 < 3000; ) await new Promise((r) => setTimeout(r, 50));
      insert().click(); return true;`);
    const seen = (await savesDuring(id, 5000)).split(',').filter((n) => n !== '31' || expected === 31).join();
    await landed(`Lost place, ${viewMode}: inserting a page after 31 stays there`, id, expected, seen);
  }

  // Collapsed from a page without marks: the next marked page is shown, the place is not moved.
  const shownNumber = () => js(`
    const top = document.querySelector('[data-annotation-surface]').getBoundingClientRect().top;
    const s = [...document.querySelectorAll('[data-collapse-page]')].map((p) => [Math.abs(p.getBoundingClientRect().top - top), p.dataset.collapsePage]).sort((a, b) => a[0] - b[0])[0];
    return Number(s?.[1]);
  `);
  const strips = [5, 8, 12, 16, 24, 31, 40, 44, 48, 52, 56, 60].map(hit);
  for (const [viewMode, from] of [['single', 20], ['spread', 19], ['grid4', 19], ['grid6', 19]]) {
    const id = await shutBook({ page: from, viewMode }, strips);
    await resume();
    await sleep(3000);
    await fold();
    const inFold = await savesDuring(id, 2500);
    const next = await shownNumber();
    await fold();
    const out = await savesDuring(id, 3000);
    check(`Lost place, ${viewMode}: collapsing from a page without marks and back keeps it`, inFold === String(from) && next === 24 && out === String(from) && (await pageOnScreen()) === from, JSON.stringify({ inFold, next, out, shown: await pageOnScreen() }));
  }
  // Few strips, so the one landed on cannot reach the top; opening the notes panel then moves things about.
  const panelled = await shutBook({ page: 20, viewMode: 'single' }, [5, 31, 50].map(hit));
  await resume();
  await sleep(3000);
  await fold();
  await sleep(2000);
  await press('Show marks panel');
  const withPanel = await savesDuring(panelled, 2500);
  check('Lost place: opening the marks panel while collapsed does not move the place', withPanel === '20', withPanel);
  const readOn = await shutBook({ page: 20, viewMode: 'single' }, strips);
  await resume();
  await sleep(3000);
  await fold();
  await sleep(2000);
  await press('Next page');
  await sleep(2000);
  const inStrips = await savedIn(readOn);
  await fold();
  await sleep(3000);
  check('Lost place: a move made while collapsed is kept', inStrips === 31 && (await savedIn(readOn)) === 31 && (await pageOnScreen()) === 31, JSON.stringify({ inStrips, saved: await savedIn(readOn), shown: await pageOnScreen() }));
  // "Open page" on the strip landed on: chosen by the reader, though the number does not change.
  const chosen = await shutBook({ page: 20, viewMode: 'single' }, strips);
  await resume();
  await sleep(3000);
  await fold();
  await sleep(2000);
  await js(`document.querySelector('[data-collapse-page="24"] .collapse-fold-read').click(); return true;`);
  await sleep(3000);
  await landed('Lost place: a page opened from its strip is the new place', chosen, 24);

  // Quick presses: each one a row further, however far the last one's scroll has got.
  for (const [viewMode, expected] of [['single', 34], ['grid4', 37], ['grid6', 40]]) {
    for (const gap of [60, 90, 120]) {
      const id = await shutBook({ page: 31, viewMode });
      await resume();
      await sleep(3000);
      await press('Next page');
      await sleep(1500);
      await press('Previous page');
      await sleep(1500);
      await js(`
        for (let i = 0; i < 3; i++) { ${clickNow('Next page')} await new Promise((r) => setTimeout(r, ${gap})); }
        return true;
      `);
      await sleep(2500);
      await landed(`Lost place, ${viewMode}: three Next presses ${gap} ms apart move three rows`, id, expected);
    }
  }

  // The keyboard scrolls during the wait: that is a move too.
  const keyed = await shutBook({ page: 31, viewMode: 'single' });
  await resume(1);
  await sleep(600);
  await js(`document.querySelector('[data-page-number="1"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); document.querySelector('[data-annotation-surface]').focus(); return true;`);
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'PageDown' });
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'PageDown' });
  await sleep(5000);
  const keyedAt = { saved: await savedIn(keyed), shown: await pageOnScreen() };
  check('Lost place: Page Down during the wait stays', keyedAt.saved === keyedAt.shown && keyedAt.shown < 5, JSON.stringify(keyedAt));

  // Closing while the leaf is still turning: the page it turns to is saved.
  const turned = await shutBook({ page: 31, viewMode: 'spread' });
  await resume();
  await sleep(3000);
  await js(`${key('ArrowRight')} await new Promise((r) => setTimeout(r, 150)); ${clickNow('Back to My Collections')} return true;`);
  await sleep(1000);
  check('Lost place: closing during a page turn saves the page turned to', (await savedIn(turned)) === 33, `saved ${await savedIn(turned)}`);

  // The window closing writes its last page just after the new one has read the old: it is not written back.
  const raced = await shutBook({ page: 31, viewMode: 'single' });
  await resume();
  await api(`/documents/${raced}/reading-state`, 'PUT', { readingState: { scale: 0.8, page: 40, viewMode: 'single' } });
  await sleep(4000);
  check('Lost place: a restored page the reader has not moved from is never saved', (await savedIn(raced)) === 40, `saved ${await savedIn(raced)}`);

  // A page takes its size in the very frame the reader scrolls: still the reader's move.
  const same = await shutBook({ page: 31, viewMode: 'single' });
  await resume();
  await sleep(3000);
  await js(`
    document.querySelector('[data-page-number="32"]').scrollIntoView({ block: 'start' });
    document.querySelector('[data-page-number="60"]').style.height = '700px';
    return true;
  `);
  await sleep(2000);
  await landed('Lost place: a move in the same frame as a resize is saved', same, 32);
  // --- end lost place ---
  // --- end page number ---

  // 8. Real touches and wheels over the DevTools protocol: made-up pointer events skip the browser's own panning.
  win.webContents.debugger.attach('1.3');
  const cdp = (method, params) => win.webContents.debugger.sendCommand(method, params);
  // On GitHub's Mac, Electron died without an error as this section began; touch emulation is the suspect (unproven).
  const touch = process.platform !== 'darwin';
  if (touch) await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
  else console.log('SKIP  By hand: the finger checks are skipped on macOS; the wheel checks run');
  const mid = (selector) => js(`const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round((Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2) };`);
  const finger = async ({ x, y }, dx, dy) => {
    if (!touch) return;
    await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) await cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(x + (dx * i) / 8), y: Math.round(y + (dy * i) / 8) }] });
    await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(1500);
  };
  const wheelBy = async ({ x, y }, deltaX, deltaY) => {
    // On a clock, as a trackpad sends them; long enough for two turns, were the leftover to count.
    const sent = [];
    for (let i = 0; i < 12; i++) {
      sent.push(cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX, deltaY }));
      await sleep(16);
    }
    await Promise.all(sent);
    await sleep(1500);
  };
  const enter = async (session, ready) => {
    await win.loadURL(base);
    await js(`sessionStorage.setItem('marginalia_session', ${JSON.stringify(JSON.stringify(session))}); return true;`);
    await win.loadURL(base);
    await waitFor(ready);
    await sleep(2500);
  };
  /** Left page after each: finger left, finger right, finger up, wheel sideways, wheel down. */
  const byHand = async (selector, left) => {
    const at = await mid(selector);
    const seen = [];
    for (const move of [() => finger(at, -200, 10), () => finger(at, 200, -10), () => finger(at, 5, -150), () => wheelBy(at, 20, 2), () => wheelBy(at, 2, 20)]) {
      await move();
      seen.push(await js(left));
    }
    return seen.join();
  };

  await enter(readerSession, ['.spread-book > .spread-folio']);
  const textHand = await byHand('.spread-book', folio);
  check('By hand: the text spread turns with a finger and a sideways wheel, never up or down', textHand === (touch ? '3,1,1,3,3' : '1,1,1,3,3'), textHand);

  await api(`/documents/${pdf.id}/reading-state`, 'PUT', { readingState: { scale: 1, page: 1, viewMode: 'spread' } });
  await enter({ currentScreen: 'workspace', analysisDoc: { title: pdf.title, text: '', format: 'PDF', docId: pdf.id }, uploadedLibrary: [], documentNotes: {}, documentFormats: {} }, ['.spread-book [data-page-number][data-painted]']);
  const leftPage = `return document.querySelector('.spread-book [data-page-number]:not([data-offstage])')?.dataset.pageNumber;`;
  const pdfHand = await byHand('.spread-book', leftPage);
  check('By hand: the PDF book turns with a finger and a sideways wheel, never up or down', pdfHand === (touch ? '3,1,1,3,3' : '1,1,1,3,3'), pdfHand);
  const area = await mid('[data-annotation-surface]');
  for (let i = 0; i < 6; i++) await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', ...area, deltaX: 0, deltaY: -30, modifiers: 2 });
  await sleep(2000);
  const across = `return Math.round(document.querySelector('[data-annotation-surface]').scrollLeft);`;
  if (touch) {
    const panFrom = await js(across);
    await finger(area, -200, 10);
    const panned = (await js(across)) - panFrom;
    check('By hand: zoomed in wider than the window, a finger pans the page and does not turn it', panned > 100 && (await js(leftPage)) === '3', `panned ${panned} px, page ${await js(leftPage)}`);
  }
  // Swipes the way reading goes until one turns: [page, how far from the left edge, room left to the right] after each.
  const where = `const s = document.querySelector('[data-annotation-surface]'); return [Number(document.querySelector('.spread-book [data-page-number]:not([data-offstage])').dataset.pageNumber), Math.round(s.scrollLeft), Math.round(s.scrollWidth - s.clientWidth - s.scrollLeft)];`;
  const toEdge = async (swipe, page) => {
    const seen = [await js(where)];
    while (seen.length < 20 && seen.at(-1)[0] === page) {
      await swipe();
      seen.push(await js(where));
    }
    return seen;
  };
  /** Every swipe but the last pans, the one before it stops at the edge, and the last turns to `page` at its other edge. */
  const turnsAtEdge = (seen, page, side) => seen.length > 2 && seen.at(-2)[3 - side] <= 2 && seen.at(-1)[0] === page && seen.at(-1)[side] <= 2 && seen.at(-1)[3 - side] > 100;
  const start = (left) => js(`document.querySelector('[data-annotation-surface]').scrollLeft = ${left}; return true;`);
  await start(0);
  const wheelOn = await toEdge(() => wheelBy(area, 40, 2), 3);
  check('By hand: zoomed in wider than the window, a sideways wheel pans to the edge; the next one turns, to the new left edge', turnsAtEdge(wheelOn, 5, 1), JSON.stringify(wheelOn));
  const wheelBack = await toEdge(() => wheelBy(area, -40, 2), 5);
  check('By hand: at the left edge a sideways wheel turns back, to the right edge', wheelBack.length === 2 && wheelBack[1][0] === 3 && wheelBack[1][2] <= 2, JSON.stringify(wheelBack));
  if (touch) {
    await start(0);
    const fingerOn = await toEdge(() => finger(area, -400, 10), 3);
    check('By hand: zoomed in wider than the window, a finger pans to the edge; the next one turns, to the new left edge', turnsAtEdge(fingerOn, 5, 1), JSON.stringify(fingerOn));
    const fingerBack = await toEdge(() => finger(area, 400, 10), 5);
    check('By hand: at the left edge a finger turns back, to the right edge', fingerBack.at(-1)[0] === 3 && fingerBack.at(-1)[2] <= 2 && fingerBack.slice(0, -1).every((s) => s[1] <= 2), JSON.stringify(fingerBack));
  }

  for (let i = 0; i < 40; i++) await api('/documents', 'POST', { title: `Shelved ${i}`, text: 'One line.', format: 'TXT' });
  await enter({ currentScreen: 'home', uploadedLibrary: [], documentNotes: {}, documentFormats: {} }, ['.shelf .slot']);
  const along = `return Math.round(document.querySelector('.shelf').scrollLeft);`;
  const shelfAt = await mid('.shelf');
  await wheelBy(shelfAt, 20, 2);
  const wheeled = await js(along);
  await finger(shelfAt, -200, 10);
  const fingered = (await js(along)) - wheeled;
  check('By hand: the shelf moves with a sideways wheel and with a finger', wheeled > 100 && (!touch || fingered > 100), `wheel ${wheeled} px, finger ${fingered} px`);
  win.webContents.debugger.detach();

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
