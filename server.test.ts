/**
 * Run with: npx tsx --test server.test.ts
 *
 * The real server app on a temp store: security headers on every response, the inline original
 * served so it can never run as a page, mark colours checked on save, and per-route body limits
 * that actually apply.
 */

import { test, before, after, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { jsonErrorHandler } from './src/services/asyncRoutes';
import { createDebouncedSaver } from './src/hooks/debouncedSaver';
import { flushAllPending, leaveDocument, registerMarksSaver, takeKept } from './src/hooks/unloadFlush';
import { fetchAnnotations, saveAnnotations, type Annotation } from './src/utils/documentStorage';

let base = '';
let root = '';
let close: () => void = () => {};
let store: typeof import('./src/services/documentStore');

const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' data: blob:; " +
  "style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-server-'));
  process.env.MARGINALIA_EMBEDDED = '1';
  process.env.NODE_ENV = 'production';
  const server = await import('./server');
  store = await import('./src/services/documentStore');
  store.setStoreDirectory(root);
  server.app.use(jsonErrorHandler); // as startServer does, after every route
  const listening = server.app.listen(0, '127.0.0.1');
  await new Promise((r) => listening.once('listening', r));
  base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  close = () => listening.close();
});

after(async () => {
  close();
  await fs.rm(root, { recursive: true, force: true });
});

const json = (method: string, url: string, body: unknown) =>
  fetch(`${base}${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('every response carries the Content-Security-Policy', async () => {
  for (const url of ['/api/health', '/api/documents/nope', '/api/storage']) {
    const res = await fetch(`${base}${url}`);
    assert.equal(res.headers.get('content-security-policy'), CSP, url);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', url);
  }
});

test('the inline original is served sandboxed and never sniffed, so an HTML original cannot run as the app', async () => {
  const meta = await store.saveDocument({ title: 'Page', text: 'x', format: 'HTML', filename: 'page.html' });
  await store.attachOriginal(meta.id, Buffer.from('<script>alert(1)</script>'), 'page.html');
  const res = await fetch(`${base}/api/documents/${meta.id}/original?disposition=inline`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('content-security-policy'), 'sandbox');
});

test('PUT annotations stores a mark with a url() colour without that colour', async () => {
  const meta = await store.saveDocument({ title: 'Doc', text: 'words', format: 'PDF', filename: 'd.pdf' });
  const res = await json('PUT', `/api/documents/${meta.id}/annotations`, {
    annotations: [
      { id: 'a', kind: 'highlight', page: 1, color: 'url(https://example.com/beacon.png)', quote: 'q' },
      { id: 'b', kind: 'highlight', page: 1, color: '#ffd400' }
    ]
  });
  assert.equal(res.status, 200);
  const doc = await store.getDocument(meta.id);
  assert.deepEqual(doc!.annotations.map((a) => [a.id, a.color]), [['a', undefined], ['b', '#ffd400']]);
  assert.equal(doc!.annotations[0].quote, 'q');
});

test('per-route body limits apply: annotations stop at 25 MB, documents take 30 MB, HTML import takes 60 MB', async () => {
  const meta = await store.saveDocument({ title: 'Big', text: 'words', format: 'TXT' });
  const big = (mb: number) => 'x'.repeat(mb * 1024 * 1024);
  const marks = await json('PUT', `/api/documents/${meta.id}/annotations`, { annotations: [{ id: 'a', kind: 'note', page: 1, text: big(26) }] });
  assert.equal(marks.status, 413);
  const doc = await json('POST', '/api/documents', { title: 'Long', text: big(30), format: 'TXT' });
  assert.equal(doc.status, 200);
  // No renderer outside the desktop app: 501 means the 60 MB body was read, not refused.
  const html = await json('POST', '/api/documents/from-html', { title: 'H', text: 'words', html: big(60) });
  assert.equal(html.status, 501);
});

test('routes without a large limit refuse a body over the small default', async () => {
  const meta = await store.saveDocument({ title: 'Small', text: 'words', format: 'TXT' });
  const res = await json('PATCH', `/api/documents/${meta.id}`, { title: 'x'.repeat(6 * 1024 * 1024) });
  assert.equal(res.status, 413);
});

test('ordinary JSON routes still read their bodies', async () => {
  const meta = await store.saveDocument({ title: 'Plain', text: 'one\n\ntwo', format: 'TXT' });
  assert.equal((await json('PATCH', `/api/documents/${meta.id}`, { title: 'Renamed' })).status, 200);
  assert.equal((await json('PUT', `/api/documents/${meta.id}/progress`, { position: 1, total: 2 })).status, 200);
  assert.equal((await json('PUT', `/api/documents/${meta.id}/reading-state`, { readingState: { scale: 1, page: 1, viewMode: 'single' } })).status, 200);
  assert.equal((await json('PUT', '/api/settings', { settings: { name: 'Reader' } })).status, 200);
  assert.equal((await json('POST', '/api/motifs/trace', { terms: ['two'] })).status, 200);
  assert.equal((await store.getDocument(meta.id))!.title, 'Renamed');
});

test('OCR of a scanned page: saved per page, read back for the document, checked before it is written', async () => {
  const meta = await store.saveDocument({ title: 'Scan', text: '', format: 'PDF', filename: 'scan.pdf' });
  const page = { words: [{ text: 'شام', x: 0.5, y: 0.1, w: 0.1, h: 0.03, line: 0, rtl: true }], langs: 'eng+urd', createdAt: '2026-11-20T10:00:00.000Z' };
  const empty = await fetch(`${base}/api/documents/${meta.id}/ocr`);
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), { pages: {} });

  const saved = await json('PUT', `/api/documents/${meta.id}/ocr/4`, page);
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { saved: true });
  assert.deepEqual(await (await fetch(`${base}/api/documents/${meta.id}/ocr`)).json(), { pages: { 4: page } });

  const bad = await json('PUT', `/api/documents/${meta.id}/ocr/4`, { ...page, words: [{ ...page.words[0], x: 7 }] });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error, 'A valid OCR page is required.');
  const badPage = await json('PUT', `/api/documents/${meta.id}/ocr/0`, page);
  assert.equal(badPage.status, 404);
  assert.equal((await badPage.json()).error, 'Document or page not found.');
  const missing = await json('PUT', `/api/documents/${'b'.repeat(32)}/ocr/1`, page);
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, 'Document or page not found.');
  // The page was not overwritten by the refused writes.
  assert.deepEqual(await (await fetch(`${base}/api/documents/${meta.id}/ocr`)).json(), { pages: { 4: page } });
});

test('OCR page numbers above 100000 are refused with 400; 100000 itself is fine', async () => {
  const meta = await store.saveDocument({ title: 'Scan', text: 'x', format: 'PDF', filename: 'scan.pdf' });
  const page = { words: [], langs: 'eng+urd', createdAt: '2026-11-20T10:00:00.000Z' };
  const high = await json('PUT', `/api/documents/${meta.id}/ocr/100001`, page);
  assert.equal(high.status, 400);
  assert.equal((await high.json()).error, 'The page number is out of range.');
  const top = await json('PUT', `/api/documents/${meta.id}/ocr/100000`, page);
  assert.equal(top.status, 200);
});

test('an OCR page at the 20,000-word cap fits under its route body limit', async () => {
  const meta = await store.saveDocument({ title: 'Scan', text: 'x', format: 'PDF', filename: 'scan.pdf' });
  const words = Array.from({ length: 20000 }, (_, i) => ({ text: 'w'.repeat(200), x: 0.123456789, y: 0.123456789, w: 0.012345678, h: 0.012345678, line: i, rtl: true }));
  const body = { words, langs: 'eng+urd', createdAt: '2026-11-20T10:00:00.000Z' };
  assert.ok(JSON.stringify(body).length > 5 * 1024 * 1024, 'the fixture is past the 5 MB default');
  const res = await json('PUT', `/api/documents/${meta.id}/ocr/1`, body);
  assert.equal(res.status, 200);
});

test('records saved by the Urdu versions (2.7–2.11) still load, and their extra fields survive later saves', async () => {
  // Settings: the Urdu script choice and per-document poem prefs stay on disk through a save of something else.
  const old = { name: 'Reader', arabicScript: 'naskh', poetry: { [`${'c'.repeat(32)}`]: { on: true, numbering: 'couplets', prosody: true, metre: 'hazaj', radif: 'نکلے' } } };
  assert.equal((await json('PUT', '/api/settings', { settings: old })).status, 200);
  assert.equal((await json('PUT', '/api/settings', { settings: { name: 'Reader two' } })).status, 200);
  const settings = (await (await fetch(`${base}/api/settings`)).json()).settings;
  assert.equal(settings.name, 'Reader two');
  assert.equal(settings.arabicScript, 'naskh');
  assert.deepEqual(settings.poetry, old.poetry);

  // Marks on an Urdu book, with fields this version no longer writes: kept as they are.
  const meta = await store.saveDocument({ title: 'کلیات', text: 'دل ہی تو ہے', format: 'TXT', filename: 'urdu.txt' });
  const mark = { id: 'u', kind: 'highlight', page: 1, color: '#ffd400', quote: 'دل ہی تو ہے', rtl: true, scriptDirection: 'rtl' };
  assert.equal((await json('PUT', `/api/documents/${meta.id}/annotations`, { annotations: [mark] })).status, 200);
  const marks = (await (await fetch(`${base}/api/documents/${meta.id}/annotations`)).json()).annotations;
  assert.equal(marks.length, 1);
  assert.equal(marks[0].quote, 'دل ہی تو ہے');
  assert.equal(marks[0].rtl, true);
  assert.equal(marks[0].scriptDirection, 'rtl');

  // OCR pages read in Urdu ("urd", "eng+urd", right-to-left words) still load and are not refused.
  const ocr = { words: [{ text: 'شام', x: 0.5, y: 0.1, w: 0.1, h: 0.03, line: 0, rtl: true }], langs: 'urd', createdAt: '2026-11-22T10:00:00.000Z' };
  assert.equal((await json('PUT', `/api/documents/${meta.id}/ocr/1`, ocr)).status, 200);
  assert.deepEqual(await (await fetch(`${base}/api/documents/${meta.id}/ocr`)).json(), { pages: { 1: ocr } });
  const doc = await fetch(`${base}/api/documents/${meta.id}`);
  assert.equal(doc.status, 200);
  assert.equal((await doc.json()).title, 'کلیات');
});

test('folders over HTTP: create, list, rename, file a book, delete and undo', async () => {
  const meta = await store.saveDocument({ title: 'Dracula', text: 'words', format: 'TXT' });
  const listed = async () => (await (await fetch(`${base}/api/documents`)).json()).documents.find((d: { id: string }) => d.id === meta.id);
  const folders = async () => (await (await fetch(`${base}/api/folders`)).json()).folders;
  assert.deepEqual(await folders(), []);
  assert.equal((await listed()).folderId, null);

  const created = await json('POST', '/api/folders', { name: ' Gothic ' });
  assert.equal(created.status, 200);
  const folder = await created.json();
  assert.deepEqual(Object.keys(folder).sort(), ['createdAt', 'id', 'name']);
  assert.equal(folder.name, 'Gothic');
  assert.deepEqual(await folders(), [folder]);

  const moved = await json('PATCH', `/api/documents/${meta.id}`, { folderId: folder.id });
  assert.equal(moved.status, 200);
  assert.deepEqual(await moved.json(), { ...(await listed()), folderId: folder.id });
  assert.equal((await listed()).updatedAt, meta.updatedAt);

  const renamed = await json('PATCH', `/api/folders/${folder.id}`, { name: 'Horror' });
  assert.deepEqual([renamed.status, await renamed.json()], [200, { ...folder, name: 'Horror' }]);

  const deleted = await fetch(`${base}/api/folders/${folder.id}`, { method: 'DELETE' });
  assert.deepEqual([deleted.status, await deleted.json()], [200, { deleted: true }]);
  assert.deepEqual(await folders(), []);
  assert.equal((await listed()).folderId, null);

  const undone = await fetch(`${base}/api/folders/${folder.id}/restore`, { method: 'POST' });
  assert.deepEqual([undone.status, await undone.json()], [200, { ...folder, name: 'Horror' }]);
  assert.equal((await listed()).folderId, folder.id);

  assert.equal((await json('PATCH', `/api/documents/${meta.id}`, { folderId: null })).status, 200);
  assert.equal((await listed()).folderId, null);
});

test('PATCH a document: a rename alone keeps the folder, title and folder go together, and a bad part changes nothing', async () => {
  const meta = await store.saveDocument({ title: 'Emma', text: 'words', format: 'TXT' });
  const folder = await (await json('POST', '/api/folders', { name: 'Austen' })).json();
  const patch = async (body: unknown, id = meta.id) => {
    const res = await json('PATCH', `/api/documents/${id}`, body);
    return [res.status, await res.json()] as const;
  };
  const both = await patch({ title: 'Emma (1815)', folderId: folder.id });
  assert.deepEqual([both[0], both[1].title, both[1].folderId], [200, 'Emma (1815)', folder.id]);
  const renamed = await patch({ title: 'Emma' });
  assert.deepEqual([renamed[0], renamed[1].title, renamed[1].folderId], [200, 'Emma', folder.id]);

  assert.deepEqual(await patch({}), [400, { error: 'A title or a folder is required.' }]);
  assert.deepEqual(await patch({ title: ' ', folderId: null }), [400, { error: 'A non-empty title is required.' }]);
  for (const bad of [7, '', {}, ['x']]) assert.deepEqual(await patch({ title: 'No', folderId: bad }), [400, { error: 'folderId must be a folder id or null.' }]);
  for (const gone of ['a'.repeat(32), '../../settings']) {
    assert.deepEqual(await patch({ title: 'No', folderId: gone }), [404, { error: 'That folder no longer exists.' }]);
  }
  assert.deepEqual(await patch({ folderId: folder.id }, 'b'.repeat(32)), [404, { error: 'Document not found.' }]);
  assert.deepEqual(await patch({ title: 'No' }, 'b'.repeat(32)), [404, { error: 'Document not found.' }]);
  const doc = (await store.listDocuments()).find((d) => d.id === meta.id);
  assert.deepEqual([doc?.title, doc?.folderId], ['Emma', folder.id]);
});

test('folder requests that cannot be done answer with a clear reason', async () => {
  const folder = await (await json('POST', '/api/folders', { name: 'Poems' })).json();
  const answer = async (method: string, url: string, body?: unknown) => {
    const res = await json(method, url, body);
    return [res.status, (await res.json()).error];
  };
  assert.deepEqual(await answer('POST', '/api/folders', {}), [400, 'Give the folder a name.']);
  assert.deepEqual(await answer('POST', '/api/folders', { name: 'x'.repeat(61) }), [400, 'A folder name can have up to 60 characters.']);
  assert.deepEqual(await answer('POST', '/api/folders', { name: 'poems' }), [409, 'You already have a folder called “Poems”.']);
  assert.deepEqual(await answer('PATCH', `/api/folders/${folder.id}`, { name: '' }), [400, 'Give the folder a name.']);
  const none = `/api/folders/${'a'.repeat(32)}`;
  assert.deepEqual(await answer('PATCH', none, { name: 'New' }), [404, 'That folder no longer exists.']);
  assert.deepEqual(await answer('DELETE', none), [404, 'That folder no longer exists.']);
  assert.deepEqual(await answer('POST', `${none}/restore`), [404, 'That folder no longer exists.']);
  assert.deepEqual(await answer('DELETE', '/api/folders/..%2F..%2Fsettings'), [404, 'That folder no longer exists.']);
});

test('a disk failure on the folders answers 500 with a reason, not an empty list or a made folder', async (t) => {
  const file = path.join(root, 'folders.json');
  const saved = await fs.readFile(file).catch(() => null);
  await fs.rm(file, { force: true });
  await fs.mkdir(file); // reading it fails with EISDIR
  t.after(async () => {
    await fs.rm(file, { recursive: true });
    if (saved) await fs.writeFile(file, saved);
  });
  t.mock.method(console, 'error', () => {});
  const reason = { error: 'Something went wrong on this device. Please try again.' };
  for (const res of [await fetch(`${base}/api/folders`), await json('POST', '/api/folders', { name: 'New' })]) {
    assert.deepEqual([res.status, await res.json()], [500, reason]);
  }
});

test('a class pack says nothing of the folder a book is in, and opens on the loose shelf', async () => {
  const meta = await store.saveDocument({ title: 'Taught', text: 'words', format: 'TXT' });
  const folder = await (await json('POST', '/api/folders', { name: 'Year 9 set texts' })).json();
  await json('PATCH', `/api/documents/${meta.id}`, { folderId: folder.id });
  const pack = await (await fetch(`${base}/api/documents/${meta.id}/class-pack`)).text();
  assert.doesNotMatch(pack, new RegExp(`${folder.id}|Year 9`));
  const opened = await (await json('POST', '/api/class-packs', JSON.parse(pack))).json();
  assert.equal((await store.listDocuments()).find((d) => d.id === opened.meta.id)?.folderId, null);
});

test('settings that cannot be read are an error for the window, not "no settings"', async (t) => {
  const { fetchRemoteSettings } = await import('./src/utils/documentStorage');
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) => realFetch(`${base}${url}`, init));
  t.mock.method(console, 'error', () => {});
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-unreadable-'));
  t.after(async () => {
    store.setStoreDirectory(root);
    await fs.rm(dir, { recursive: true, force: true });
  });
  store.setStoreDirectory(dir);
  assert.deepEqual(await fetchRemoteSettings(), { ok: true, settings: null });
  await fs.mkdir(path.join(dir, 'settings.json'));
  assert.deepEqual(await fetchRemoteSettings(), { ok: false });
});

test('search still finds books and marks when the settings cannot be read', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-search-'));
  t.after(async () => {
    store.setStoreDirectory(root);
    await fs.rm(dir, { recursive: true, force: true });
  });
  t.mock.method(console, 'error', () => {});
  store.setStoreDirectory(dir);
  const meta = await store.saveDocument({ title: 'Walden', text: 'a quiet pond', format: 'TXT' });
  await json('PUT', `/api/documents/${meta.id}/annotations`, { annotations: [{ id: 'm', kind: 'highlight', page: 1, color: '#ffd400', quote: 'quiet pond' }] });
  await fs.mkdir(path.join(dir, 'settings.json'));
  const res = await fetch(`${base}/api/documents/search?q=pond`);
  assert.equal(res.status, 200);
  const { results } = (await res.json()) as { results: { kind: string }[] };
  assert.deepEqual(results.map((r) => r.kind), ['mark', 'document']);
});

/** Two libraries holding the same book. The first `method` call of the old one switches to the new one while it waits. */
async function switchDuring(t: import('node:test').TestContext, method: string) {
  const oldDir = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-old-'));
  const newDir = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-new-'));
  t.after(async () => {
    store.setStoreDirectory(root);
    for (const dir of [oldDir, newDir]) await fs.rm(dir, { recursive: true, force: true });
  });
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'log', () => {});
  store.setStoreDirectory(oldDir);
  const meta = await store.saveDocument({ title: 'Walden', text: 'a quiet pond', format: 'TXT' });
  await store.updateDocument(meta.id, { annotations: [{ id: 'a' }, { id: 'b' }] });
  await store.updateDocument(meta.id, { annotations: [{ id: 'a' }] }); // leaves a set to restore
  await fs.cp(oldDir, newDir, { recursive: true });
  const arm = () => {
    store.setStoreDirectory(oldDir);
    const backend = store.getBackend() as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
    const real = backend[method].bind(backend);
    backend[method] = async (...args) => {
      const result = await real(...args);
      store.setStoreDirectory(newDir);
      return result;
    };
  };
  const read = async (dir: string, id = meta.id) => {
    store.setStoreDirectory(dir);
    return store.getDocument(id);
  };
  const list = async (dir: string) => {
    store.setStoreDirectory(dir);
    return store.listDocuments();
  };
  const ids = async (dir: string) => (await read(dir))!.annotations.map((a) => a.id);
  return { id: meta.id, oldDir, newDir, arm, read, list, ids };
}

test('marks saved while the library changes go to the library they were read from', async (t) => {
  const lib = await switchDuring(t, 'getDocument');
  lib.arm();
  assert.equal((await json('PUT', `/api/documents/${lib.id}/annotations`, { annotations: [{ id: 'z' }] })).status, 200);
  assert.deepEqual(await lib.ids(lib.oldDir), ['z']);
  assert.deepEqual(await lib.ids(lib.newDir), ['a']);
});

test('a restore of marks stays in one library', async (t) => {
  const lib = await switchDuring(t, 'getDocument');
  lib.arm();
  assert.equal((await fetch(`${base}/api/documents/${lib.id}/annotations/restore`, { method: 'POST' })).status, 200);
  assert.deepEqual(await lib.ids(lib.oldDir), ['a', 'b']);
  assert.deepEqual(await lib.ids(lib.newDir), ['a']);
});

test('a move to a folder and a rename stay in one library', async (t) => {
  const lib = await switchDuring(t, 'moveDocument');
  lib.arm();
  const res = await json('PATCH', `/api/documents/${lib.id}`, { folderId: null, title: 'Renamed' });
  assert.equal((await res.json()).title, 'Renamed');
  assert.equal((await lib.read(lib.oldDir))!.title, 'Renamed');
  assert.equal((await lib.read(lib.newDir))!.title, 'Walden');
});

test('an HTML import puts the record and its file in one library', async (t) => {
  const { setHtmlToPdfRenderer } = await import('./server');
  setHtmlToPdfRenderer(async () => Buffer.from('%PDF-1.4'));
  const lib = await switchDuring(t, 'saveDocument');
  lib.arm();
  const res = await json('POST', '/api/documents/from-html', { title: 'Page', text: 'words', html: '<p>words</p>' });
  assert.equal(res.status, 200);
  const { id } = await res.json();
  assert.ok((await lib.read(lib.oldDir, id))!.originalBytes > 0);
  assert.equal((await lib.list(lib.newDir)).length, 1);
});

test('a class pack opens wholly in one library', async (t) => {
  const lib = await switchDuring(t, 'saveDocument');
  await store.updateDocument(lib.id, { annotations: [{ id: 'm', kind: 'highlight', page: 1, color: '#ffd400', quote: 'quiet pond' }] });
  const pack = await (await fetch(`${base}/api/documents/${lib.id}/class-pack`)).text();
  lib.arm();
  const res = await json('POST', '/api/class-packs', JSON.parse(pack));
  assert.equal(res.status, 200);
  const { meta } = await res.json();
  assert.equal((await lib.read(lib.oldDir, meta.id))!.annotations.length, 1);
  assert.equal((await lib.list(lib.newDir)).length, 1);
});

test('a restored mark backup answers with the marks of the library it was restored in', async (t) => {
  const lib = await switchDuring(t, 'restoreMarkBackup');
  store.setStoreDirectory(lib.oldDir);
  await store.checkpointMarkBackup(lib.id);
  const [backup] = await store.listMarkBackups(lib.id);
  await store.updateDocument(lib.id, { annotations: [{ id: 'later' }] });
  await fs.rm(path.join(lib.newDir, 'documents', `${lib.id}.json`));
  lib.arm();
  const res = await fetch(`${base}/api/documents/${lib.id}/backups/${backup.id}/restore`, { method: 'POST' });
  assert.deepEqual((await res.json()).annotations.map((a: { id: string }) => a.id), ['a']);
});

test('damaged settings are kept once and the window is told which copy', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-damaged-'));
  t.after(async () => {
    store.setStoreDirectory(root);
    await fs.rm(dir, { recursive: true, force: true });
  });
  t.mock.method(console, 'error', () => {});
  store.setStoreDirectory(dir);
  await fs.writeFile(path.join(dir, 'settings.json'), '{not json');
  const get = async () => (await fetch(`${base}/api/settings`)).json();
  const [first, second] = [await get(), await get()];
  const copies = (await fs.readdir(dir)).filter((n) => n.startsWith('settings.json.bad-'));
  assert.equal(copies.length, 1);
  assert.equal(await fs.readFile(path.join(dir, copies[0]), 'utf-8'), '{not json');
  assert.deepEqual([first.settings, first.keptCopy, second.keptCopy], [null, copies[0], copies[0]]);
  store.setStoreDirectory(root);
  assert.equal((await get()).keptCopy, undefined);
});

// A held file on Windows, from the disk to the window: the server's own store and the window's own save code.

/** A saved book with mark "old", its record's rename failing while `held()`, and the window's saver holding mark "new". */
async function heldBook(t: TestContext, held: () => boolean) {
  const meta = await store.saveDocument({ title: 'Held', text: 'words', format: 'PDF', filename: 'h.pdf' });
  await store.updateDocument(meta.id, { annotations: [{ id: 'old', page: 1 }] as never });
  const [realRename, realFetch] = [fs.rename, globalThis.fetch];
  t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (to.endsWith(`${meta.id}.json`) && held()) throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' });
    return realRename(from, to);
  });
  t.mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) => realFetch(url.startsWith('/') ? base + url : url, init));
  t.mock.method(console, 'error', () => {});
  const saver = createDebouncedSaver<Annotation[]>({ save: (marks) => saveAnnotations(meta.id, marks), delayMs: 60_000 });
  const unregister = registerMarksSaver(meta.id, saver);
  t.after(() => (saver.cancel(), unregister()));
  saver.schedule([{ id: 'old', page: 1 }, { id: 'new', page: 1 }] as never);
  const ids = async () => (await fetchAnnotations(meta.id))?.annotations.map((a) => a.id);
  return { id: meta.id, saver, unregister, ids };
}

test('a record held for good: the disk keeps the old marks, the window keeps the new ones past closing the book, and saves them later', async (t) => {
  let isHeld = true;
  const { id, saver, unregister, ids } = await heldBook(t, () => isHeld);
  assert.equal(await leaveDocument(id, saver, unregister), false);
  assert.deepEqual(await ids(), ['old']);
  assert.deepEqual(saver.pending()?.value.map((a) => a.id), ['old', 'new']);
  isHeld = false;
  assert.equal(await flushAllPending(), true); // what quitting runs
  assert.deepEqual(await ids(), ['old', 'new']);
});

test('a book closed and opened again while its save waits for the held record opens with the new marks', async (t) => {
  let tries = 0;
  const { id, saver, unregister, ids } = await heldBook(t, () => tries++ < 3);
  void leaveDocument(id, saver, unregister);
  const next = createDebouncedSaver<Annotation[]>({ save: async () => true, delayMs: 60_000 });
  assert.equal(await takeKept(id, next, () => true), null);
  assert.deepEqual(await ids(), ['old', 'new']);
});
