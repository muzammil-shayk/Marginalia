/**
 * Run with: npx tsx --test src/services/storage/folders.test.ts
 *
 * Folders that group documents: `folders.json` beside the library. Whatever happens to that file,
 * every document stays listed and no document record is ever written by a folder change.
 * Every test works on its own temp store; the real library is never touched.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import os from 'os';
import path from 'path';
import { LocalDocumentBackend } from './localBackend';

async function tempStore(t: { after: (fn: () => Promise<void>) => void }) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-folders-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  let now = Date.parse('2026-12-22T10:00:00.000Z');
  return {
    root,
    file: path.join(root, 'folders.json'),
    backend: new LocalDocumentBackend(root, () => now),
    /** The next launch: nothing kept in memory. */
    reopen: () => new LocalDocumentBackend(root, () => now),
    wait: (ms: number) => (now += ms)
  };
}

const book = async (backend: LocalDocumentBackend, title: string) =>
  (await backend.saveDocument({ title, text: 'Some text', format: 'TXT' })).id;
const names = async (backend: LocalDocumentBackend) => (await backend.listFolders()).map((f) => f.name);
/** `{ title: folder name or null }`, as the shelf would group it. */
async function shelf(backend: LocalDocumentBackend) {
  const folders = new Map((await backend.listFolders()).map((f) => [f.id, f.name]));
  return Object.fromEntries((await backend.listDocuments()).map((d) => [d.title, d.folderId && (folders.get(d.folderId) ?? 'UNKNOWN')]));
}
const refused = (status: number, message: RegExp) => (err: { status?: number; message: string }) => {
  assert.equal(err.status, status);
  assert.match(err.message, message);
  return true;
};

// ── Create and rename ────────────────────────────────────────────────────────

test('a folder is created with a tidied name, listed oldest first, and is there on the next launch', async (t) => {
  const { backend, reopen } = await tempStore(t);
  const gothic = await backend.createFolder('  Gothic \n novels ');
  assert.match(gothic.id, /^[a-f0-9]{32}$/);
  assert.deepEqual(gothic, { id: gothic.id, name: 'Gothic novels', createdAt: '2026-12-22T10:00:00.000Z' });
  await backend.createFolder('Essays');
  assert.deepEqual(await names(reopen()), ['Gothic novels', 'Essays']);
  assert.deepEqual((await reopen().listFolders())[0], gothic);
});

test('an empty, missing or overlong name is refused and nothing is written', async (t) => {
  const { backend, file } = await tempStore(t);
  for (const bad of ['', '  \n ', undefined, null, 7, {}]) await assert.rejects(backend.createFolder(bad), refused(400, /name/i));
  await assert.rejects(backend.createFolder('x'.repeat(61)), refused(400, /60 characters/));
  assert.equal(existsSync(file), false);
  assert.equal((await backend.createFolder(` ${'x'.repeat(60)} `)).name.length, 60);
});

test('a name is stored composed, without control or text-direction characters, and emoji stay whole', async (t) => {
  const { backend } = await tempStore(t);
  const made = async (name: string) => (await backend.createFolder(name)).name;
  assert.equal(await made('Poe\u0301sie'), 'Po\u00e9sie');
  await assert.rejects(backend.createFolder('Po\u00e9sie'), refused(409, /already/));
  assert.equal(await made('\u202e Go\u0000th\u0085ic\u2066 \u200f\tnovels\u061c'), 'Gothic novels');
  assert.equal(await made('Naive\u200b\u0301'), 'Naiv\u00e9');
  assert.equal(await made('Bal\u200blads \u00adof\u00ad old'), 'Ballads of old');
  const family = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}';
  assert.equal(await made(family), family);
  assert.equal(await made('\u2764\ufe0f'), '\u2764\ufe0f');
});

test('a name with nothing to see is refused', async (t) => {
  const { backend, file } = await tempStore(t);
  for (const bad of ['\u200b', '\u200d', ' \u2060\ufeff ', '\u202e\u202c', '\u0000', '\u3164', '\u2800', '\ufe0f', '\u0301']) {
    await assert.rejects(backend.createFolder(bad), refused(400, /name/i), JSON.stringify(bad));
  }
  assert.equal(existsSync(file), false);
});

test('two folders cannot share a name, whatever its case', async (t) => {
  const { backend } = await tempStore(t);
  await backend.createFolder('Gothic');
  const essays = await backend.createFolder('Essays');
  await assert.rejects(backend.createFolder(' gothic '), refused(409, /already have a folder called “Gothic”/));
  await assert.rejects(backend.renameFolder(essays.id, 'GOTHIC'), refused(409, /already/));
  assert.deepEqual(await names(backend), ['Gothic', 'Essays']);
  const both = await Promise.allSettled([backend.createFolder('Poems'), backend.createFolder('Poems')]);
  assert.deepEqual(both.map((r) => r.status), ['fulfilled', 'rejected']);
});

test('a rename keeps the folder, its place and its books; its own name in another case is allowed', async (t) => {
  const { backend, reopen } = await tempStore(t);
  const gothic = await backend.createFolder('Gothic');
  await backend.createFolder('Essays');
  await backend.moveDocument(await book(backend, 'Dracula'), gothic.id);
  assert.deepEqual(await backend.renameFolder(gothic.id, 'GOTHIC'), { ...gothic, name: 'GOTHIC' });
  assert.deepEqual(await names(reopen()), ['GOTHIC', 'Essays']);
  assert.deepEqual(await shelf(reopen()), { Dracula: 'GOTHIC' });
  await assert.rejects(backend.renameFolder(gothic.id, '  '), refused(400, /name/i));
});

test('an unknown or unsafe folder id is a 404 everywhere', async (t) => {
  const { backend } = await tempStore(t);
  const id = await book(backend, 'Dracula');
  for (const bad of ['a'.repeat(32), '../../settings', '__proto__', '']) {
    await assert.rejects(backend.renameFolder(bad, 'New'), refused(404, /folder/i));
    await assert.rejects(backend.deleteFolder(bad), refused(404, /folder/i));
    await assert.rejects(backend.restoreFolder(bad), refused(404, /folder/i));
    await assert.rejects(backend.moveDocument(id, bad), refused(404, /folder/i));
  }
  assert.deepEqual(await shelf(backend), { Dracula: null });
});

// ── Moving books ─────────────────────────────────────────────────────────────

test('a book is moved in, between folders and out, and sits in one folder at a time', async (t) => {
  const { backend, reopen } = await tempStore(t);
  const [gothic, essays] = [await backend.createFolder('Gothic'), await backend.createFolder('Essays')];
  const id = await book(backend, 'Dracula');
  assert.deepEqual(await shelf(backend), { Dracula: null });
  assert.equal(await backend.moveDocument(id, gothic.id), true);
  assert.deepEqual(await shelf(reopen()), { Dracula: 'Gothic' });
  assert.equal(await backend.moveDocument(id, essays.id), true);
  assert.deepEqual(await shelf(reopen()), { Dracula: 'Essays' });
  assert.equal((await reopen().getListedDocument(id))?.folderId, essays.id);
  assert.equal(await backend.moveDocument(id, null), true);
  assert.deepEqual(await shelf(reopen()), { Dracula: null });
});

test('a move never writes the document record: order, marks, progress and place stay as they are', async (t) => {
  const { root, backend } = await tempStore(t);
  const folder = await backend.createFolder('Gothic');
  const id = await book(backend, 'Dracula');
  await backend.updateDocument(id, {
    annotations: [{ id: 'm1', page: 3 }],
    readingState: { scale: 1.5, page: 3, viewMode: 'spread' },
    readingProgress: { position: 3, total: 10 }
  });
  await new Promise((r) => setTimeout(r, 5));
  await book(backend, 'Newer');
  const docs = path.join(root, 'documents');
  const snapshot = async () =>
    Promise.all((await fs.readdir(docs)).sort().map(async (n) => [n, await fs.readFile(path.join(docs, n), 'utf-8'), (await fs.stat(path.join(docs, n))).mtimeMs]));
  const before = await snapshot();
  const { folderId: _, ...meta } = (await backend.getListedDocument(id))!;
  await backend.moveDocument(id, folder.id);
  await backend.moveDocument(id, null);
  await backend.moveDocument(id, folder.id);
  await backend.deleteFolder(folder.id);
  await backend.restoreFolder(folder.id);
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(await backend.getListedDocument(id), { ...meta, folderId: folder.id });
  assert.deepEqual((await backend.listDocuments()).map((d) => d.title), ['Newer', 'Dracula']);
});

test('moves fired together all land, and the last move of one book wins', async (t) => {
  const { backend, reopen } = await tempStore(t);
  const [gothic, essays] = [await backend.createFolder('Gothic'), await backend.createFolder('Essays')];
  const ids = await Promise.all(Array.from({ length: 12 }, (_, i) => book(backend, `Book ${i}`)));
  await Promise.all([
    ...ids.map((id, i) => backend.moveDocument(id, i % 2 ? gothic.id : essays.id)),
    backend.createFolder('Poems'),
    backend.moveDocument(ids[0], gothic.id)
  ]);
  const listed = await reopen().listDocuments();
  for (const [i, id] of ids.entries()) {
    assert.equal(listed.find((d) => d.id === id)?.folderId, i === 0 || i % 2 ? gothic.id : essays.id, `Book ${i}`);
  }
  assert.deepEqual(await names(reopen()), ['Gothic', 'Essays', 'Poems']);
});

test('moving a book that is gone answers false and files nothing', async (t) => {
  const { backend, file } = await tempStore(t);
  const folder = await backend.createFolder('Gothic');
  const before = await fs.readFile(file, 'utf-8');
  for (const id of ['b'.repeat(32), '../folders', '__proto__']) assert.equal(await backend.moveDocument(id, folder.id), false);
  assert.equal(await fs.readFile(file, 'utf-8'), before);
  assert.equal(await backend.getListedDocument('b'.repeat(32)), null);
});

// ── Delete and undo ──────────────────────────────────────────────────────────

test('deleting a folder returns its books to the loose shelf, and only its own', async (t) => {
  const { backend, reopen } = await tempStore(t);
  const [gothic, essays] = [await backend.createFolder('Gothic'), await backend.createFolder('Essays')];
  await backend.moveDocument(await book(backend, 'Dracula'), gothic.id);
  await backend.moveDocument(await book(backend, 'Walden'), essays.id);
  await backend.deleteFolder(gothic.id);
  assert.deepEqual(await names(reopen()), ['Essays']);
  assert.deepEqual(await shelf(reopen()), { Dracula: null, Walden: 'Essays' });
  assert.equal((await reopen().getListedDocument((await backend.listDocuments()).find((d) => d.title === 'Dracula')!.id))?.folderId, null);
  await assert.rejects(backend.deleteFolder(gothic.id), refused(404, /folder/i));
  await assert.rejects(backend.renameFolder(gothic.id, 'Back'), refused(404, /folder/i));
  await assert.rejects(backend.moveDocument((await backend.listDocuments())[0].id, gothic.id), refused(404, /folder/i));
});

test('undo brings the folder back in its place with its books, except those filed elsewhere since', async (t) => {
  const { backend, reopen } = await tempStore(t);
  const [gothic, essays] = [await backend.createFolder('Gothic'), await backend.createFolder('Essays')];
  const [dracula, carmilla] = [await book(backend, 'Dracula'), await book(backend, 'Carmilla')];
  await backend.moveDocument(dracula, gothic.id);
  await backend.moveDocument(carmilla, gothic.id);
  await backend.deleteFolder(gothic.id);
  await backend.moveDocument(carmilla, essays.id);
  assert.deepEqual(await reopen().restoreFolder(gothic.id), gothic);
  assert.deepEqual(await names(reopen()), ['Gothic', 'Essays']);
  assert.deepEqual(await shelf(reopen()), { Dracula: 'Gothic', Carmilla: 'Essays' });
  assert.deepEqual(await backend.restoreFolder(gothic.id), gothic, 'a second click changes nothing');
});

test('a deleted folder frees its name, and undo is never refused for it', async (t) => {
  const { backend } = await tempStore(t);
  const gothic = await backend.createFolder('Gothic');
  await backend.deleteFolder(gothic.id);
  await backend.createFolder('Gothic');
  await backend.restoreFolder(gothic.id);
  assert.deepEqual(await names(backend), ['Gothic', 'Gothic']);
});

test('a folder deleted more than a day ago is erased for good at the next delete', async (t) => {
  const { backend, file, wait } = await tempStore(t);
  const [old, recent, last] = [await backend.createFolder('Old secret'), await backend.createFolder('Recent'), await backend.createFolder('Last')];
  await backend.moveDocument(await book(backend, 'Dracula'), old.id);
  await backend.deleteFolder(old.id);
  wait(23 * 60 * 60 * 1000);
  await backend.deleteFolder(recent.id);
  assert.match(await fs.readFile(file, 'utf-8'), /Old secret/);
  wait(2 * 60 * 60 * 1000);
  await backend.deleteFolder(last.id);
  const raw = await fs.readFile(file, 'utf-8');
  assert.doesNotMatch(raw, new RegExp(`Old secret|${old.id}`));
  await assert.rejects(backend.restoreFolder(old.id), refused(404, /folder/i));
  assert.equal((await backend.restoreFolder(recent.id)).name, 'Recent');
  assert.deepEqual(await shelf(backend), { Dracula: null });
});

// ── Old, missing and damaged data ────────────────────────────────────────────

test('a library from before folders opens as it was: every book loose, and nothing written', async (t) => {
  const { backend, file } = await tempStore(t);
  await book(backend, 'Dracula');
  assert.deepEqual(await backend.listFolders(), []);
  assert.deepEqual(await shelf(backend), { Dracula: null });
  assert.equal(existsSync(file), false);
});

test('a folder change keeps the previous folders.json as .bak', async (t) => {
  const { backend, file } = await tempStore(t);
  await backend.createFolder('Gothic');
  const first = await fs.readFile(file, 'utf-8');
  await backend.createFolder('Essays');
  assert.equal(await fs.readFile(`${file}.bak`, 'utf-8'), first);
  assert.equal(existsSync(`${file}.tmp`), false);
});

test('a corrupt folders.json is set aside, never overwritten, and the backup answers', async (t) => {
  const { root, backend, reopen, file } = await tempStore(t);
  const gothic = await backend.createFolder('Gothic');
  await backend.moveDocument(await book(backend, 'Dracula'), gothic.id);
  await backend.createFolder('Essays');
  await fs.writeFile(file, '{"folders":[{"id');
  t.mock.method(console, 'error', () => {});
  assert.deepEqual(await shelf(reopen()), { Dracula: 'Gothic' });
  await reopen().createFolder('Poems');
  assert.deepEqual(await names(reopen()), ['Gothic', 'Poems']);
  assert.deepEqual(await shelf(reopen()), { Dracula: 'Gothic' });
  const [aside] = (await fs.readdir(root)).filter((n) => n.startsWith('folders.json.corrupt-'));
  assert.equal(await fs.readFile(path.join(root, aside), 'utf-8'), '{"folders":[{"id');
});

test('with folders.json and its backup both damaged every book is listed loose and folders can be made again', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const bad of ['', 'null', '[]', '{"folders":{}}', '{"folders":[],"books":[]}', '7']) {
    const { backend, reopen, file } = await tempStore(t);
    const gothic = await backend.createFolder('Gothic');
    await backend.moveDocument(await book(backend, 'Dracula'), gothic.id);
    await fs.writeFile(file, bad);
    await fs.writeFile(`${file}.bak`, bad);
    assert.deepEqual(await shelf(reopen()), { Dracula: null }, bad);
    const again = await reopen().createFolder('Again');
    await reopen().moveDocument((await reopen().listDocuments())[0].id, again.id);
    assert.deepEqual((await reopen().listFolders()).map((f) => f.id), [again.id], bad);
    assert.deepEqual(await shelf(reopen()), { Dracula: 'Again' }, bad);
  }
});

test('damaged entries are skipped, and a folderId whose folder is gone reads as loose', async (t) => {
  const { backend, file } = await tempStore(t);
  const [dracula, walden, emma] = [await book(backend, 'Dracula'), await book(backend, 'Walden'), await book(backend, 'Emma')];
  const good = { id: 'c'.repeat(32), name: 'Gothic', createdAt: '2026-12-01T00:00:00.000Z' };
  await fs.writeFile(file, JSON.stringify({
    folders: [null, 'x', { id: '../up', name: 'Up' }, { id: 'd'.repeat(32) }, good],
    books: { [dracula]: good.id, [walden]: 'e'.repeat(32), [emma]: { no: 1 } }
  }));
  assert.deepEqual(await backend.listFolders(), [good]);
  assert.deepEqual(await shelf(backend), { Dracula: 'Gothic', Walden: null, Emma: null });
});

test('a folders.json that is there but unreadable hides no book, and is never replaced', async (t) => {
  const { backend, reopen, file } = await tempStore(t);
  await book(backend, 'Dracula');
  await fs.mkdir(file); // reading it fails with EISDIR: not missing, not corrupt
  t.mock.method(console, 'error', () => {});
  assert.deepEqual((await reopen().listDocuments()).map((d) => [d.title, d.folderId]), [['Dracula', null]]);
  await assert.rejects(reopen().listFolders());
  await assert.rejects(reopen().createFolder('Gothic'));
  assert.equal((await fs.stat(file)).isDirectory(), true);
});

test('a damaged folders.json that cannot be set aside is left alone: books are listed loose, changes refused', async (t) => {
  const { root, backend, reopen, file } = await tempStore(t);
  const gothic = await backend.createFolder('Gothic');
  const id = await book(backend, 'Dracula');
  await backend.moveDocument(id, gothic.id);
  await fs.writeFile(file, '{"folders":[{"id');
  const before = (await fs.readdir(root)).sort();
  // A read-only library. The failure is made here, not with chmod, which Windows and root ignore.
  const readOnly = async () => {
    throw Object.assign(new Error('EROFS: read-only file system'), { code: 'EROFS' });
  };
  t.mock.method(fs, 'rename', readOnly);
  t.mock.method(console, 'error', () => {});
  assert.deepEqual((await reopen().listDocuments()).map((d) => [d.title, d.folderId]), [['Dracula', null]]);
  await assert.rejects(reopen().listFolders(), /EROFS/);
  await assert.rejects(reopen().createFolder('Essays'), /EROFS/);
  await assert.rejects(reopen().moveDocument(id, null), /EROFS/);
  t.mock.restoreAll();
  assert.equal(await fs.readFile(file, 'utf-8'), '{"folders":[{"id');
  assert.deepEqual((await fs.readdir(root)).sort(), before);
});

test('a failed write leaves the folders as they were', async (t) => {
  const { backend, reopen, file } = await tempStore(t);
  await backend.createFolder('Gothic');
  const before = await fs.readFile(file, 'utf-8');
  const realRename = fs.rename;
  t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (to === file) throw new Error('disk full');
    return realRename(from, to);
  });
  await assert.rejects(backend.createFolder('Essays'), /disk full/);
  t.mock.restoreAll();
  assert.equal(await fs.readFile(file, 'utf-8'), before);
  assert.deepEqual(await names(reopen()), ['Gothic']);
});

// ── Deleting a document ──────────────────────────────────────────────────────

test('deleting a document forgets where it was filed, and leaves the folder', async (t) => {
  const { backend, file } = await tempStore(t);
  const gothic = await backend.createFolder('Gothic');
  const [dracula, carmilla] = [await book(backend, 'Dracula'), await book(backend, 'Carmilla')];
  await backend.moveDocument(dracula, gothic.id);
  await backend.moveDocument(carmilla, gothic.id);
  assert.equal(await backend.deleteDocument(dracula), true);
  assert.doesNotMatch(await fs.readFile(file, 'utf-8'), new RegExp(dracula));
  assert.deepEqual(await shelf(backend), { Carmilla: 'Gothic' });
  assert.deepEqual(await names(backend), ['Gothic']);
});

test('deleting a document in a library without folders makes no folders.json', async (t) => {
  const { root, backend } = await tempStore(t);
  assert.equal(await backend.deleteDocument(await book(backend, 'Dracula')), true);
  assert.deepEqual((await fs.readdir(root)).filter((n) => n.startsWith('folders')), []);
});

test('a document is deleted even when the folder file cannot be read', async (t) => {
  const { backend, file } = await tempStore(t);
  const id = await book(backend, 'Dracula');
  await fs.mkdir(file);
  t.mock.method(console, 'error', () => {});
  assert.equal(await backend.deleteDocument(id), true);
  assert.deepEqual(await backend.listDocuments(), []);
});
