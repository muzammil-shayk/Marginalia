/**
 * Run with: npx tsx --test electron/storage.test.ts
 * Temp folders only; never the real library.
 */

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const storage = require('./storage.cjs');
type Move = { ok: boolean; moved?: number; opened?: boolean; notes?: string[]; message?: string };

/** Never the real Trash: what the app throws away is moved here, and `trashed` lists the folders. */
const BIN = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-fake-trash-'));
after(() => fs.rm(BIN, { recursive: true, force: true }));
const realRename = fs.rename;
let trashed: string[] = [];
const toBin = async (folder: string) => {
  const inBin = path.join(BIN, `${Math.random()}`);
  await realRename(folder, inBin);
  trashed.push(inBin);
};
/** `switchTo` is what the app does once the copy is complete: it remembers and opens the new folder. */
const tryMigrateLibrary = (from: string, to: string, switchTo: () => unknown = () => {}, trash = toBin): Promise<Move> => {
  trashed = [];
  return storage.tryMigrateLibrary(from, to, switchTo, trash);
};
const A = 'a'.repeat(32);

async function library(t: { after: (fn: () => Promise<void>) => void }) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-move-test-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const from = path.join(base, 'old');
  await fs.mkdir(path.join(from, 'documents'), { recursive: true });
  await fs.mkdir(path.join(from, 'originals'), { recursive: true });
  await fs.writeFile(path.join(from, 'documents', `${A}.json`), '{}');
  await fs.writeFile(path.join(from, 'originals', `${A}.pdf`), '%PDF');
  await fs.writeFile(path.join(from, 'settings.json'), '{"geminiApiKey":"k"}');
  return { base, from, to: path.join(base, 'new') };
}

test('moving the library takes settings.json along with the documents', async (t) => {
  const { from, to } = await library(t);
  const result = await tryMigrateLibrary(from, to);
  assert.deepEqual(result, { ok: true, moved: 3, notes: [] });
  assert.equal(await fs.readFile(path.join(to, 'settings.json'), 'utf-8'), '{"geminiApiKey":"k"}');
  await fs.access(path.join(to, 'documents', `${A}.json`));
  await fs.access(path.join(to, 'originals', `${A}.pdf`));
  await assert.rejects(fs.access(path.join(from, 'documents')));
});

test('a failed copy reports the error and leaves the old library intact', async (t) => {
  const { from, to } = await library(t);
  await fs.mkdir(to, { recursive: true });
  await fs.writeFile(path.join(to, 'documents'), 'a file where the folder should go');
  const result = await tryMigrateLibrary(from, to);
  assert.equal(result.ok, false);
  assert.match(result.message, /\S/);
  await fs.access(path.join(from, 'documents', `${A}.json`));
  await fs.access(path.join(from, 'originals', `${A}.pdf`));
});

test('moving the library takes the mark backups (backups/{id}/{ms}.json) along', async (t) => {
  const { from, to } = await library(t);
  await fs.mkdir(path.join(from, 'backups', A), { recursive: true });
  await fs.writeFile(path.join(from, 'backups', A, '1700000000000.json'), '{"annotations":[]}');
  const result = await tryMigrateLibrary(from, to);
  assert.deepEqual(result, { ok: true, moved: 4, notes: [] });
  assert.equal(await fs.readFile(path.join(to, 'backups', A, '1700000000000.json'), 'utf-8'), '{"annotations":[]}');
  await assert.rejects(fs.access(path.join(from, 'backups')));
});

test('moving the library takes the saved OCR of scanned pages (ocr/{id}/{page}.json) along', async (t) => {
  const { from, to } = await library(t);
  await fs.mkdir(path.join(from, 'ocr', A), { recursive: true });
  await fs.writeFile(path.join(from, 'ocr', A, '3.json'), '{"words":[]}');
  const result = await tryMigrateLibrary(from, to);
  assert.deepEqual(result, { ok: true, moved: 4, notes: [] });
  assert.equal(await fs.readFile(path.join(to, 'ocr', A, '3.json'), 'utf-8'), '{"words":[]}');
  await assert.rejects(fs.access(path.join(from, 'ocr')));
});

test('an identical file already in the new folder (an earlier, interrupted move) is fine', async (t) => {
  const { from, to } = await library(t);
  await fs.mkdir(path.join(to, 'documents'), { recursive: true });
  await fs.writeFile(path.join(to, 'documents', `${A}.json`), '{}');
  const result = await tryMigrateLibrary(from, to);
  assert.equal(result.ok, true);
  await fs.access(path.join(to, 'originals', `${A}.pdf`));
  await assert.rejects(fs.access(path.join(from, 'documents')));
});

test('a save to the old folder during the copy is carried over by the second pass', async (t) => {
  const { from, to } = await library(t);
  const realCopy = fs.copyFile;
  let saved = false;
  t.mock.method(fs, 'copyFile', async (src: string, dest: string, mode?: number) => {
    await realCopy(src, dest, mode);
    if (!saved && src.endsWith(`${A}.json`)) {
      saved = true;
      // The app autosaves while the move runs.
      await fs.writeFile(src, '{"annotations":[1]}');
      await fs.utimes(src, new Date(), new Date(Date.now() + 5000));
    }
  });
  const result = await tryMigrateLibrary(from, to);
  t.mock.restoreAll();
  assert.equal(result.ok, true);
  assert.equal(await fs.readFile(path.join(to, 'documents', `${A}.json`), 'utf-8'), '{"annotations":[1]}');
});

test('moving the library takes the folders (folders.json and its backup) along, and it can be moved back', async (t) => {
  const { from, to } = await library(t);
  await fs.writeFile(path.join(from, 'folders.json'), '{"folders":[],"books":{}}');
  await fs.writeFile(path.join(from, 'folders.json.bak'), '{"folders":[],"books":{"a":"b"}}');
  assert.deepEqual(await tryMigrateLibrary(from, to), { ok: true, moved: 5, notes: [] });
  assert.equal(await fs.readFile(path.join(to, 'folders.json'), 'utf-8'), '{"folders":[],"books":{}}');
  assert.equal(await fs.readFile(path.join(to, 'folders.json.bak'), 'utf-8'), '{"folders":[],"books":{"a":"b"}}');
  // Gone from the old folder: a copy left there would block the way back once the folders change.
  await assert.rejects(fs.access(path.join(from, 'folders.json')));
  await assert.rejects(fs.access(path.join(from, 'folders.json.bak')));
  await fs.writeFile(path.join(to, 'folders.json'), '{"folders":[],"books":{"c":"d"}}');
  assert.equal((await tryMigrateLibrary(to, from)).ok, true);
  assert.equal(await fs.readFile(path.join(from, 'folders.json'), 'utf-8'), '{"folders":[],"books":{"c":"d"}}');
});

// ── Realistic libraries: book ids are 32 random hex characters, so a shared id means a shared origin ──

const [DRACULA, EMMA, WALDEN] = ['d'.repeat(32), 'e'.repeat(32), 'f'.repeat(32)];
type Files = Record<string, string>;

/** The reader's library: two books with everything the app keeps beside them, settings and folders. */
const LIBRARY: Files = {
  [`documents/${DRACULA}.json`]: '{"title":"Dracula","annotations":[]}',
  [`documents/${DRACULA}.json.bak`]: '{"title":"Dracula"}',
  [`documents/${EMMA}.json`]: '{"title":"Emma"}',
  [`originals/${DRACULA}.pdf`]: '%PDF dracula',
  [`originals/${EMMA}.pdf`]: '%PDF emma',
  [`backups/${DRACULA}/1700000000000.json`]: '{"annotations":[]}',
  [`ocr/${DRACULA}/3.json`]: '{"words":[]}',
  'settings.json': '{"geminiApiKey":"k","theme":"light"}',
  'folders.json': '{"folders":[],"books":{}}',
  'folders.json.bak': '{"folders":[],"books":{"x":"y"}}'
};
const OTHER_LIBRARY: Files = {
  [`documents/${WALDEN}.json`]: '{"title":"Walden"}',
  [`originals/${WALDEN}.pdf`]: '%PDF walden',
  'settings.json': '{"theme":"someone else"}'
};

async function write(root: string, files: Files) {
  for (const [name, text] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await fs.writeFile(path.join(root, name), text);
  }
}
/** Every file under `root` with its text, named with `/` on Windows too, like the libraries here. */
async function read(root: string): Promise<Files> {
  const names = await fs.readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  const files = names.filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
  return Object.fromEntries(await Promise.all(files.map(async (f) => [path.relative(root, f).replaceAll(path.sep, '/'), await fs.readFile(f, 'utf-8')])));
}
const ASIDE = /^marginalia-(older-copy|old-library|unfinished-move)-[^/]+\//;
/** `read`, split into the library itself and what was set aside (without the dated folder name). */
async function split(root: string) {
  const all = Object.entries(await read(root));
  return {
    library: Object.fromEntries(all.filter(([n]) => !ASIDE.test(n))),
    aside: Object.fromEntries(all.filter(([n]) => ASIDE.test(n)).map(([n, text]) => [n.replace(ASIDE, ''), text]))
  };
}
async function places(t: { after: (fn: () => Promise<void>) => void }, files: Files, already: Files = {}) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-move-test-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const [here, there] = [path.join(base, 'here'), path.join(base, 'there')];
  await fs.mkdir(there);
  await write(here, files);
  await write(there, already);
  return { base, here, there };
}

test('the library moves away and back again and again, with changes in between, and leaves nothing behind', async (t) => {
  let { here, there } = await places(t, { ...LIBRARY, 'settings.json.bad-1700000000000': 'x', 'folders.json.corrupt-1700000000000': 'y' });
  const now = await read(here);
  for (let trip = 1; trip <= 4; trip++) {
    assert.deepEqual(await tryMigrateLibrary(here, there), { ok: true, moved: Object.keys(now).length, notes: [] }, `trip ${trip}`);
    assert.deepEqual(await read(there), now);
    assert.deepEqual(await fs.readdir(here), [], 'nothing is left in the old folder');
    assert.deepEqual(await Promise.all(trashed.map(read)), [now], 'the old copies are in the Trash, in one folder');
    [here, there] = [there, here];
    now['settings.json'] = `{"trip":${trip}}`;
    now['folders.json'] = `{"folders":[],"books":{"trip":"${trip}"}}`;
    now[`documents/${DRACULA}.json`] = `{"title":"Dracula","annotations":[${trip}]}`;
    await write(here, now);
  }
});

test('a reader stuck on the settings.json an earlier version left behind gets unstuck, and the current settings win', async (t) => {
  const { here, there } = await places(t, LIBRARY, { 'settings.json': '{"theme":"left behind"}' });
  const result = await tryMigrateLibrary(here, there);
  assert.equal(result.moved, Object.keys(LIBRARY).length);
  assert.match(String(result.notes), /files were already there.*marginalia-older-copy-.*Gemini key/s);
  assert.deepEqual(await split(there), { library: LIBRARY, aside: { 'settings.json': '{"theme":"left behind"}' } });
  assert.deepEqual(await fs.readdir(here), []);
});

test('a reader whose move back was already refused once, leaving old copies of the books there, gets unstuck too', async (t) => {
  // Since that refusal: Dracula was marked, its pages were edited (so its page text was dropped) and folders were made.
  const { [`ocr/${DRACULA}/3.json`]: _gone, ...rest } = LIBRARY;
  const now = { ...rest, [`documents/${DRACULA}.json`]: '{"title":"Dracula","annotations":[1]}', [`originals/${DRACULA}.pdf`]: '%PDF edited' };
  const { 'folders.json': _f, 'folders.json.bak': _b, ...copies } = LIBRARY;
  const { here, there } = await places(t, now, { ...copies, 'settings.json': '{"theme":"left behind"}' });
  const result = await tryMigrateLibrary(here, there);
  assert.equal(result.ok, true, result.message);
  const { library: moved, aside } = await split(there);
  assert.deepEqual(moved, now);
  assert.deepEqual(aside, {
    'settings.json': '{"theme":"left behind"}',
    [`documents/${DRACULA}.json`]: LIBRARY[`documents/${DRACULA}.json`],
    [`originals/${DRACULA}.pdf`]: LIBRARY[`originals/${DRACULA}.pdf`],
    [`ocr/${DRACULA}/3.json`]: LIBRARY[`ocr/${DRACULA}/3.json`]
  });
  const said = String(result.notes);
  assert.match(said, /^Another copy of some of your books was already there\./);
  assert.ok(said.includes(path.join(there, 'marginalia-older-copy-')), said);
  assert.deepEqual(await fs.readdir(here), []);
});

test('a book only the older copy has stays in the library: it is never hidden or lost', async (t) => {
  const { here, there } = await places(t, LIBRARY, { ...OTHER_LIBRARY, [`documents/${EMMA}.json`]: '{"title":"Emma, older"}' });
  const result = await tryMigrateLibrary(here, there);
  assert.match(String(result.notes), /1 book that was only in the new folder is now in your library too\./);
  const { library: moved, aside } = await split(there);
  assert.deepEqual(moved, { ...OTHER_LIBRARY, ...LIBRARY });
  assert.deepEqual(Object.keys(aside).sort(), [`documents/${EMMA}.json`, 'settings.json']);
});

test('a genuinely different library is refused before anything is copied, and neither library changes', async (t) => {
  const { 'settings.json': _s, ...books } = OTHER_LIBRARY;
  for (const extra of [{}, { 'settings.json': '{"someone":"else"}' }, { 'folders.json.bak': '{"someone":"else"}' }] as Files[]) {
    const other = { ...books, ...extra };
    const { here, there } = await places(t, LIBRARY, other);
    const copies = t.mock.method(fs, 'copyFile');
    const mkdirs = t.mock.method(fs, 'mkdir');
    const result = await tryMigrateLibrary(here, there, () => assert.fail('must not switch'));
    assert.equal(result.ok, false);
    assert.match(result.message ?? '', /another Marginalia library/i);
    assert.ok(result.message?.includes(`${there}\n`), 'on a reset the reader chose no folder, so it is named');
    assert.match(result.message ?? '', /choose that folder in Settings and pick “Use That Folder As It Is”/);
    assert.equal(copies.mock.callCount() + mkdirs.mock.callCount(), 0);
    t.mock.restoreAll();
    assert.deepEqual(await read(there), other);
    assert.deepEqual(await read(here), LIBRARY);
  }
});

test('settings and folders already there never become ours, even when we have none', async (t) => {
  const { 'settings.json': _s, 'folders.json': _f, 'folders.json.bak': _b, ...books } = LIBRARY;
  const { here, there } = await places(t, books, { [`documents/${EMMA}.json`]: LIBRARY[`documents/${EMMA}.json`], 'settings.json': 'x', 'folders.json': 'y' });
  assert.equal((await tryMigrateLibrary(here, there)).ok, true);
  assert.deepEqual(await split(there), { library: books, aside: { 'settings.json': 'x', 'folders.json': 'y' } });
});

test('the old library is still whole at the moment the app switches, and stays if the switch fails', async (t) => {
  const already = { 'settings.json': '{"theme":"left behind"}', 'my notes.txt': 'mine' };
  const { here, there } = await places(t, LIBRARY, already);
  const seen: Files[] = [];
  const result = await tryMigrateLibrary(here, there, async () => {
    seen.push(await read(here), (await split(there)).library);
    throw new Error('could not remember the folder');
  });
  assert.deepEqual(seen, [LIBRARY, { ...LIBRARY, 'my notes.txt': 'mine' }], 'both places are complete at the switch');
  assert.deepEqual(result, { ok: false, message: 'could not remember the folder' });
  assert.deepEqual(await read(here), LIBRARY);
  assert.deepEqual(await read(there), already, 'the new folder is as it was');
});

/** Flushing is slow and only matters for a power cut: the kill test goes without. */
const noFlush = Object.assign(new Error('no flushing'), { code: 'EPERM' });

test('a move cut off at any step leaves the library in use whole, and moving it again works', async (t) => {
  // One book is enough here: every file adds steps, and every step is a whole move.
  const small = Object.fromEntries(Object.entries(LIBRARY).filter(([name]) => !name.includes(EMMA) && !name.endsWith('.bak')));
  const steps = ['copyFile', 'rename', 'rm', 'rmdir', 'mkdir'] as const;
  for (const already of [{}, { ...small, 'settings.json': 'old', [`documents/${DRACULA}.json`]: 'old' }, { [`documents/${WALDEN}.json`]: '{"title":"Walden"}', [`documents/${DRACULA}.json`]: 'old' }] as Files[]) {
    let cut = true;
    let switched = 0;
    for (let at = 0; cut; at++) {
      const { base, here, there } = await places(t, small, already);
      let inUse = here;
      let count = 0;
      cut = false;
      const step = () => {
        if (count++ < at) return;
        cut = true;
        throw new Error('the app was killed'); // and so does every later step: the process is gone
      };
      for (const name of steps) {
        const real = fs[name] as (...args: unknown[]) => Promise<unknown>;
        t.mock.method(fs, name, async (...args: unknown[]) => {
          step();
          return real(...args);
        });
      }
      t.mock.method(fs, 'open', async () => { throw noFlush; });
      await tryMigrateLibrary(here, there, () => {
        step();
        inUse = there;
      }, (folder) => {
        step();
        return toBin(folder);
      });
      t.mock.reset();
      if (inUse === there) switched++;
      const label = `${Object.keys(already).length} files already there, cut at step ${at}`;
      const whole = await read(inUse);
      for (const [name, text] of Object.entries(small)) assert.equal(whole[name], text, `${label}: ${name}`);
      // What was in the new folder is still there somewhere: in place, or set aside.
      const texts = Object.values(await read(there));
      for (const text of Object.values(already)) assert.ok(texts.includes(text), `${label}: ${text}`);

      // The reader goes on working in the library the next launch opens, then moves it again.
      const now = { ...small, 'settings.json': '{"later":1}', [`documents/${DRACULA}.json`]: '{"later":1}' };
      await write(inUse, now);
      const other = inUse === here ? there : here;
      t.mock.method(fs, 'open', async () => { throw noFlush; });
      const again = await tryMigrateLibrary(inUse, other);
      t.mock.reset();
      assert.equal(again.ok, true, `${label}: ${again.message}`);
      const { library: moved } = await split(other);
      assert.deepEqual(moved, already[`documents/${WALDEN}.json`] ? { ...now, [`documents/${WALDEN}.json`]: '{"title":"Walden"}' } : now, label);
      await fs.rm(base, { recursive: true, force: true });
    }
    assert.ok(switched > 1, 'cuts after the switch were tried too');
  }
});

test('what an unfinished move left in the new folder is never opened or removed, and the reader is told', async (t) => {
  for (const name of ['marginalia-unfinished-move', 'marginalia-unfinished-move-2026-12-22T10-00-00-000Z']) {
    const left = { [`${name}/documents/${WALDEN}.json`]: 'half a copy', [`${name}/my thesis.docx`]: 'mine' };
    const { here, there } = await places(t, LIBRARY, left);
    const result = await tryMigrateLibrary(here, there);
    assert.match(String(result.notes), /cut off/);
    assert.ok(String(result.notes).includes(path.join(there, name)));
    assert.deepEqual(await read(there), { ...LIBRARY, ...left });
  }
});

test('a file another program puts in the new folder while ours are going in is not overwritten', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const realRename = fs.rename;
  t.mock.method(fs, 'rename', async (from: string, to: string) => {
    await realRename(from, to);
    if (to === path.join(there, 'documents', `${EMMA}.json`)) await fs.writeFile(path.join(there, 'settings.json'), 'theirs');
  });
  const result = await tryMigrateLibrary(here, there, () => assert.fail('must not switch'));
  t.mock.restoreAll();
  assert.match(result.message ?? '', /settings\.json/);
  assert.deepEqual(await read(there), { 'settings.json': 'theirs' });
  assert.deepEqual(await read(here), LIBRARY);
});

test('the same folder under another name is not a move: the only copy is kept', async (t) => {
  const { base, here } = await places(t, LIBRARY);
  await fs.symlink(here, path.join(base, 'alias'), 'junction');
  let switched = 0;
  assert.deepEqual(await tryMigrateLibrary(here, path.join(base, 'alias'), () => void switched++), { ok: true, moved: 0, notes: [] });
  assert.equal(switched, 1);
  assert.deepEqual(await read(here), LIBRARY);
});

test('a folder inside the library is refused, and nothing changes', async (t) => {
  const { base, here } = await places(t, LIBRARY);
  await fs.symlink(path.join(here, 'originals'), path.join(base, 'alias'), 'junction');
  await fs.mkdir(path.join(here, 'originals', '..deeper'));
  for (const inside of [path.join(here, 'originals'), path.join(here, 'originals', '..deeper'), path.join(base, 'alias', '..deeper')]) {
    const result = await tryMigrateLibrary(here, inside);
    assert.equal(result.ok, false);
    assert.match(result.message ?? '', /inside your library/);
    assert.deepEqual(await read(here), LIBRARY);
  }
});

test('files the system or a save in progress leaves in the folders neither block a move nor come along', async (t) => {
  const { here, there } = await places(t, { ...LIBRARY, 'documents/.DS_Store': 'a', 'documents/x.json.tmp': 'half' }, { 'documents/.DS_Store': 'b' });
  assert.equal((await tryMigrateLibrary(here, there)).ok, true);
  assert.deepEqual(await read(there), { ...LIBRARY, 'documents/.DS_Store': 'b' });
  assert.deepEqual(await read(here), { 'documents/.DS_Store': 'a', 'documents/x.json.tmp': 'half' });
});

test('every copy is flushed to the disk before the app switches, so a power cut cannot lose it', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const flushed = new Set<string>();
  const realOpen = fs.open;
  t.mock.method(fs, 'open', async (...args: Parameters<typeof fs.open>) => {
    const handle = await realOpen(...args);
    const sync = handle.sync.bind(handle);
    handle.sync = () => (flushed.add(path.basename(String(args[0]))), sync());
    return handle;
  });
  let before = 0;
  await tryMigrateLibrary(here, there, () => void (before = flushed.size));
  t.mock.restoreAll();
  assert.equal(before, new Set(Object.keys(LIBRARY).map((n) => path.basename(n))).size);
});

// ── No path may lose a book ──────────────────────────────────────────────────

test('a library that is in an unfinished move’s folder is refused, and stays whole', async (t) => {
  for (const name of ['marginalia-unfinished-move', 'marginalia-unfinished-move/deeper', 'marginalia-unfinished-move-2026-12-22']) {
    const { there } = await places(t, {});
    await write(path.join(there, name), LIBRARY);
    const result = await tryMigrateLibrary(path.join(there, name), there, () => assert.fail('must not switch'));
    assert.match(result.message ?? '', /unfinished move/);
    assert.deepEqual(await read(path.join(there, name)), LIBRARY);
  }
});

test('a library folder that is a link into the new folder is refused: its files are the only copy', async (t) => {
  for (const folder of ['documents', 'originals', 'backups', 'ocr']) {
    const { here, there } = await places(t, LIBRARY);
    await realRename(path.join(here, folder), path.join(there, folder));
    await fs.symlink(path.join(there, folder), path.join(here, folder), 'junction');
    const before = await read(there);
    const result = await tryMigrateLibrary(here, there, () => assert.fail('must not switch'));
    assert.match(result.message ?? '', /linked to it/);
    assert.deepEqual(await read(there), before);
    assert.deepEqual(trashed, []);
  }
});

test('a link into the new folder is refused for the folder of a single book too', async (t) => {
  for (const book of [`backups/${DRACULA}`, `ocr/${DRACULA}`]) {
    const { here, there } = await places(t, LIBRARY, { [`documents/${DRACULA}.json`]: LIBRARY[`documents/${DRACULA}.json`] });
    await fs.mkdir(path.dirname(path.join(there, book)), { recursive: true });
    await realRename(path.join(here, book), path.join(there, book));
    await fs.symlink(path.join(there, book), path.join(here, book), 'junction');
    const before = await read(there);
    const result = await tryMigrateLibrary(here, there, () => assert.fail('must not switch'));
    assert.match(result.message ?? '', /linked to it/);
    assert.deepEqual(await read(there), before);
  }
});

test('the same folder reached through two mounts is refused, whether it is the whole library, a part of it, or a place inside it', async (t) => {
  for (const part of ['', 'documents', 'inside']) {
    const { base, here, there } = await places(t, LIBRARY);
    let to = there;
    if (part === 'documents') {
      await realRename(path.join(here, part), path.join(there, part));
      await fs.symlink(path.join(there, part), path.join(here, part), 'junction');
    } else {
      to = path.join(base, 'alias');
      await fs.symlink(part ? path.join(here, 'documents') : here, to, 'junction');
    }
    const before = [await read(here), await read(there)];
    // Two mounts look like two folders: neither their real paths nor their inodes match.
    const realStat = fs.stat;
    let ino = 0;
    t.mock.method(fs, 'realpath', async (p: string) => path.resolve(p));
    t.mock.method(fs, 'stat', async (p: string, o: object) => Object.assign(await realStat(p, o), { ino: o ? BigInt(++ino) : ++ino }));
    const result = await tryMigrateLibrary(here, to, () => assert.fail('must not switch'));
    t.mock.restoreAll();
    assert.match(result.message ?? '', /linked to it/);
    assert.deepEqual([await read(here), await read(there)], before);
    const names = await fs.readdir(base, { recursive: true });
    assert.deepEqual(names.filter((n) => n.includes('unfinished')), [], 'the test folders are gone');
  }
});

test('a link in the new folder to one of our files is not a copy of it', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const record = path.join('documents', `${EMMA}.json`);
  await fs.mkdir(path.join(there, 'documents'));
  await fs.symlink(path.join(here, record), path.join(there, record));
  // As long as the path in the link, which is the size a link has.
  await fs.writeFile(path.join(here, record), 'x'.repeat((await fs.lstat(path.join(there, record))).size));
  assert.equal((await tryMigrateLibrary(here, there)).ok, true);
  assert.equal((await fs.lstat(path.join(there, record))).isFile(), true);
});

/** Saves in place, so that only the bytes tell: same size, same inode, and a clock of 2 s (FAT32). */
async function saveSameSecond(file: string, text: string) {
  const { mtime } = await fs.stat(file);
  await fs.writeFile(file, text);
  await fs.utimes(file, mtime, mtime);
}

test('a save the clock cannot show, made between the last copy and the switch, is carried over', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const record = `documents/${EMMA}.json`;
  const result = await tryMigrateLibrary(here, there, () => saveSameSecond(path.join(here, record), '{"title":"EMMA"}'));
  assert.deepEqual(result.notes, []);
  assert.deepEqual(await read(there), { ...LIBRARY, [record]: '{"title":"EMMA"}' });
});

test('a book added between the last copy and the switch is carried over', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const book = { [`documents/${WALDEN}.json`]: '{"title":"Walden"}', [`backups/${WALDEN}/1700000000001.json`]: '{}' };
  const result = await tryMigrateLibrary(here, there, () => write(here, book));
  assert.deepEqual(result.notes, []);
  assert.deepEqual(await read(there), { ...LIBRARY, ...book });
  assert.deepEqual(await fs.readdir(here), []);
});

test('when both places saved a book, both versions are kept, nothing is thrown away and the reader is told', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const record = `documents/${EMMA}.json`;
  const result = await tryMigrateLibrary(here, there, async () => {
    await saveSameSecond(path.join(here, record), '{"title":"EMMA"}');
    await saveSameSecond(path.join(there, record), '{"title":"eMMA"}');
  });
  assert.equal(result.ok, true);
  assert.equal((await read(there))[record], '{"title":"eMMA"}');
  assert.equal((await split(here)).aside[record], '{"title":"EMMA"}');
  assert.deepEqual(trashed, []);
  assert.match(String(result.notes), /saved while your library was moving/);
  assert.ok(String(result.notes).includes(path.join(here, 'marginalia-old-library-')));
});

test('a book deleted during the copy does not come back', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const realCopy = fs.copyFile;
  t.mock.method(fs, 'copyFile', async (source: string, target: string) => {
    await realCopy(source, target);
    if (source.endsWith('settings.json')) await fs.rm(path.join(here, 'documents', `${EMMA}.json`), { force: true });
  });
  assert.equal((await tryMigrateLibrary(here, there)).ok, true);
  t.mock.restoreAll();
  const { [`documents/${EMMA}.json`]: _gone, ...rest } = LIBRARY;
  assert.deepEqual(await read(there), rest);
});

test('only the files the app names itself move: the reader’s own stay where they are', async (t) => {
  const own: Files = {
    'taxes.pdf': '1',
    'documents/thesis.docx': '2',
    'documents/Letters/to mum.json': '3',
    [`documents/Letters/${DRACULA}.json`]: '4',
    [`documents/${DRACULA}.json copy`]: '5',
    'originals/scan.pdf': '6',
    'backups/phone/1.json': '7',
    [`backups/${DRACULA}/notes.txt`]: '8'
  };
  const { here, there } = await places(t, { ...LIBRARY, ...own });
  await fs.mkdir(path.join(here, 'documents', 'Empty'));
  assert.equal((await tryMigrateLibrary(here, there)).ok, true);
  assert.deepEqual(await read(there), LIBRARY);
  assert.deepEqual(await read(here), own);
  await fs.access(path.join(here, 'documents', 'Empty'));
});

test('every kind of file the app keeps for a book moves', async (t) => {
  const kinds: Files = Object.fromEntries(
    [`documents/${EMMA}.json.legacy`, `documents/${EMMA}.json.pre-themes`, `documents/${EMMA}.json.corrupt`, `documents/${EMMA}.json.corrupt-1700000000000`,
      `originals/${EMMA}.prev`, `originals/${EMMA}.next`, `originals/${EMMA}`, `originals/${EMMA}.EPUB`].map((n) => [n, n])
  );
  const { here, there } = await places(t, { ...LIBRARY, ...kinds });
  assert.equal((await tryMigrateLibrary(here, there)).ok, true);
  assert.deepEqual(await read(there), { ...LIBRARY, ...kinds });
});

test('the reader’s own Documents folder is not removed, even when the move empties it', async (t) => {
  const { base, here, there } = await places(t, {});
  await fs.mkdir(path.join(here, 'Documents'), { recursive: true });
  if (!(await fs.stat(path.join(here, 'documents')).catch(() => null))) return t.skip('this disk tells Documents from documents');
  assert.ok(base);
  await write(here, LIBRARY);
  assert.equal((await tryMigrateLibrary(here, there)).ok, true);
  assert.deepEqual(await read(there), LIBRARY);
  assert.deepEqual(await fs.readdir(here), ['Documents']);
});

const failing = (code: string) => Object.assign(new Error(`${code}: raw system text`), { code });

test('a copy the disk could not store fails the move; one it cannot flush does not', async (t) => {
  for (const [code, ok] of [['EIO', false], ['ENOSPC', false], ['EBADF', false], ['EPERM', true], ['EACCES', true], ['EINVAL', true], ['ENOTSUP', true], ['EROFS', true]] as const) {
    const { here, there } = await places(t, LIBRARY);
    t.mock.method(fs, 'open', async () => { throw failing(code); });
    const result = await tryMigrateLibrary(here, there);
    t.mock.restoreAll();
    assert.equal(result.ok, ok, code);
    if (!ok) assert.deepEqual([await read(here), await read(there)], [LIBRARY, {}], code);
  }
});

test('a copy that is shorter than the original fails the move', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const realCopy = fs.copyFile;
  t.mock.method(fs, 'copyFile', async (source: string, target: string) => {
    await realCopy(source, target);
    if (source.endsWith(`${EMMA}.pdf`)) await fs.truncate(target, 3);
  });
  const result = await tryMigrateLibrary(here, there, () => assert.fail('must not switch'));
  t.mock.restoreAll();
  assert.match(result.message ?? '', /completely/);
  assert.deepEqual([await read(here), await read(there)], [LIBRARY, {}]);
});

test('a file too big to read in one go (over 2 GiB) is compared like any other', async (t) => {
  const { here, there } = await places(t, LIBRARY, { [`originals/${EMMA}.pdf`]: LIBRARY[`originals/${EMMA}.pdf`] });
  t.mock.method(fs, 'readFile', async () => { throw failing('ERR_FS_FILE_TOO_LARGE'); });
  const result = await tryMigrateLibrary(here, there);
  t.mock.restoreAll();
  assert.equal(result.ok, true, result.message);
});

test('what went wrong is said in plain words', async (t) => {
  for (const [code, words] of [['EXDEV', /on another drive/], ['ENOTSUP', /cannot do something a move needs/], ['EOPNOTSUPP', /cannot do something a move needs/], ['ENOSPC', /not enough free space/], ['EACCES', /not have permission/], ['EROFS', /not have permission/], ['ENXIO', /could not be reached/]] as const) {
    const { here, there } = await places(t, LIBRARY);
    t.mock.method(fs, 'copyFile', async () => { throw failing(code); });
    const result = await tryMigrateLibrary(here, there);
    t.mock.restoreAll();
    assert.match(result.message ?? '', words);
    assert.doesNotMatch(result.message ?? '', /raw system text/);
  }
});

test('a library whose drive is gone, before or during the copy, is not mistaken for an empty one', async (t) => {
  const { base, here, there } = await places(t, LIBRARY);
  const missing = await tryMigrateLibrary(path.join(base, 'unplugged'), there, () => assert.fail('must not switch'));
  assert.match(missing.message ?? '', /could not be reached/);

  // The mount point is gone (macOS, Windows), or an empty folder on another disk is there instead (Linux).
  for (const emptyFolder of [false, true]) {
    const elsewhere = path.join(base, `unplugged ${emptyFolder}`);
    const { copyFile, readdir, stat } = fs;
    let copies = 0;
    t.mock.method(fs, 'copyFile', async (source: string, target: string) => (await copyFile(source, target), void copies++));
    t.mock.method(fs, 'readdir', async (dir: string, o: object) => {
      if (copies === Object.keys(LIBRARY).length && dir === path.join(here, 'documents')) {
        copies = 0;
        await realRename(here, elsewhere);
        if (emptyFolder) await fs.mkdir(here);
        t.mock.method(fs, 'stat', async (p: string) => Object.assign(await stat(p), p === here && { dev: -1 }));
      }
      return readdir(dir, o as never);
    });
    const result = await tryMigrateLibrary(here, there, () => assert.fail('must not switch'));
    t.mock.restoreAll();
    assert.match(result.message ?? '', /could not be reached/);
    assert.deepEqual(await read(elsewhere), LIBRARY);
    await fs.rm(here, { recursive: true, force: true });
    await realRename(elsewhere, here);
  }

  await realRename(path.join(here, 'documents'), path.join(base, 'on another drive'));
  await fs.symlink(path.join(base, 'unplugged'), path.join(here, 'documents'), 'junction');
  const linked = await tryMigrateLibrary(here, there, () => assert.fail('must not switch'));
  assert.match(linked.message ?? '', /could not be reached/);
});

test('a late save that cannot be carried over is not thrown away', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const record = `documents/${EMMA}.json`;
  const result = await tryMigrateLibrary(here, there, async () => {
    await saveSameSecond(path.join(here, record), '{"title":"EMMA"}');
    t.mock.method(fs, 'copyFile', async () => { throw failing('ENOSPC'); });
  });
  t.mock.restoreAll();
  assert.equal(result.ok, true);
  assert.deepEqual(trashed, []);
  assert.equal((await split(here)).aside[record], '{"title":"EMMA"}');
  assert.match(String(result.notes), /changes made while it was moving.*marginalia-old-library-/s);
});

test('without a Trash the old copies stay in one folder, the reader is told where, and later moves still work', async (t) => {
  const noTrash = [async () => { throw new Error('no trash here'); }, async () => {}]; // the second says it worked
  for (const trash of noTrash) {
    const { here, there } = await places(t, LIBRARY);
    const result = await tryMigrateLibrary(here, there, undefined, trash);
    const [old, ...more] = await fs.readdir(here);
    assert.deepEqual(more, []);
    assert.match(old, /^marginalia-old-library-/);
    assert.deepEqual(await read(path.join(here, old)), LIBRARY);
    assert.ok(String(result.notes).includes(path.join(here, old)), String(result.notes));
    for (const [from, to] of [[there, here], [here, there]]) {
      const again = await tryMigrateLibrary(from, to, undefined, trash);
      assert.equal(again.ok, true, again.message);
      assert.deepEqual((await split(to)).library, LIBRARY);
    }
  }
});

test('old copies that cannot be taken out of the old folder stay there, and the reader is told', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (from === path.join(here, 'originals', `${EMMA}.pdf`)) throw failing('EBUSY');
    return realRename(from, to);
  });
  const result = await tryMigrateLibrary(here, there);
  t.mock.restoreAll();
  assert.equal(result.ok, true);
  assert.deepEqual(await read(there), LIBRARY);
  assert.deepEqual(await read(here), { [`originals/${EMMA}.pdf`]: LIBRARY[`originals/${EMMA}.pdf`] });
  assert.match(String(result.notes), /could not be taken out/);
});

test('if what was set aside cannot be put back after a failed move, the reader is told where it is', async (t) => {
  const { here, there } = await places(t, LIBRARY, { 'settings.json': 'theirs' });
  t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (from.includes('marginalia-older-copy-')) throw failing('EBUSY');
    return realRename(from, to);
  });
  const result = await tryMigrateLibrary(here, there, () => { throw new Error('no switch'); });
  t.mock.restoreAll();
  assert.match(result.message ?? '', /no switch.*marginalia-older-copy-/s);
  assert.deepEqual((await split(there)).aside, { 'settings.json': 'theirs' });
});

test('any folder the app itself makes works as the place to move from or to', async (t) => {
  const when = '2026-12-22T10-00-00-000Z';
  for (const name of ['documents', 'originals', 'backups', 'ocr', 'marginalia-unfinished-move', ...['unfinished-move', 'older-copy', 'old-library'].map((n) => `marginalia-${n}-${when}`)]) {
    for (const direction of ['into', 'out of']) {
      const { there } = await places(t, {}, { 'my notes.txt': 'mine' });
      const inner = path.join(there, name);
      const [from, to] = direction === 'into' ? [there, inner] : [inner, there];
      await write(from, LIBRARY);
      let inUse = from;
      const result = await tryMigrateLibrary(from, to, () => void (inUse = to));
      const whole = await read(inUse);
      for (const [file, text] of Object.entries(LIBRARY)) assert.equal(whole[file], text, `${direction} ${name}: ${file}`);
      assert.equal(await fs.readFile(path.join(there, 'my notes.txt'), 'utf-8'), 'mine');
      const refused = direction === 'into' ? !name.startsWith('marginalia') : name.startsWith('marginalia-unfinished');
      assert.equal(result.ok, !refused, `${direction} ${name}: ${result.message}`);
      assert.equal(inUse, refused ? from : to);
    }
  }
});

// ── Back from an empty library ───────────────────────────────────────────────

test('from a library without books, the one already in the other folder is opened and neither changes', async (t) => {
  const nothing: Files = {};
  const changed = { 'settings.json': '{"theme":"new"}', 'folders.json': '{"folders":[{"id":"1"}],"books":{}}', 'folders.json.bak': `{"books":{"${WALDEN}":"1"}}` };
  for (const empty of [nothing, { 'settings.json': '{}' }, changed]) {
    const { here, there } = await places(t, empty, LIBRARY);
    await fs.mkdir(path.join(here, 'documents'), { recursive: true });
    let switched = 0;
    const result = await tryMigrateLibrary(here, there, () => void switched++);
    assert.deepEqual(result, { ok: true, moved: 0, opened: true, notes: [`Nothing was moved. The empty library you were using, with its settings, is still in:\n${here}`] });
    assert.equal(switched, 1);
    assert.deepEqual([await read(here), await read(there), trashed], [empty, LIBRARY, []]);
  }
});

test('opening the library already there still tells what earlier moves left in that folder', async (t) => {
  const [cutOff, old] = ['marginalia-unfinished-move-1', 'marginalia-old-library-1'];
  const { here, there } = await places(t, {}, { ...LIBRARY, [`${cutOff}/a.txt`]: 'x', [`${old}/b.txt`]: 'y' });
  await fs.mkdir(path.join(here, 'documents'), { recursive: true });
  const { opened, notes } = await tryMigrateLibrary(here, there);
  assert.deepEqual([opened, notes?.length], [true, 3]);
  assert.ok(notes![1].includes(path.join(there, cutOff)));
  assert.ok(notes![2].includes(path.join(there, old)));
});

test('a library whose records are missing or cannot be read is not taken for an empty one', async (t) => {
  const signs: Files[] = [
    { [`originals/${WALDEN}.pdf`]: '%PDF' },
    { [`backups/${WALDEN}/1.json`]: '{}' },
    { [`documents/${WALDEN}.json.corrupt`]: '?' },
    { 'folders.json': `{"folders":[],"books":{"${WALDEN}":"1"}}` }
  ];
  for (const files of signs) {
    const { here, there } = await places(t, files, LIBRARY);
    const result = await tryMigrateLibrary(here, there, () => assert.fail('must not switch'));
    assert.match(result.message ?? '', /another Marginalia library/i, Object.keys(files)[0]);
    assert.deepEqual([await read(here), await read(there)], [files, LIBRARY]);
  }

  for (const folder of ['documents', 'folders.json']) {
    const { here, there } = await places(t, { 'folders.json': '{}' }, LIBRARY);
    const { readdir, readFile } = fs;
    const refuse = (real: (...args: never[]) => unknown) => async (...args: unknown[]) => {
      if (args[0] === path.join(here, folder)) throw failing('EACCES');
      return real(...(args as never[]));
    };
    t.mock.method(fs, 'readdir', refuse(readdir as never) as never);
    t.mock.method(fs, 'readFile', refuse(readFile as never) as never);
    const result = await tryMigrateLibrary(here, there, () => assert.fail('must not switch'));
    t.mock.restoreAll();
    assert.match(result.message ?? '', /permission/, folder);
  }
});

test('a library whose drive goes while it is being looked at is not taken for an empty one', async (t) => {
  const { base, here, there } = await places(t, LIBRARY, OTHER_LIBRARY);
  const { readdir, stat } = fs;
  for (const emptyFolder of [false, true]) {
    let gone = false;
    t.mock.method(fs, 'readdir', async (dir: string, o: object) => {
      if (!gone && dir === path.join(here, 'documents')) {
        gone = true;
        await realRename(here, path.join(base, 'unplugged'));
        if (emptyFolder) await fs.mkdir(here);
        t.mock.method(fs, 'stat', async (p: string) => Object.assign(await stat(p), p === here && { dev: -1 }));
      }
      return readdir(dir, o as never);
    });
    const result = await tryMigrateLibrary(here, there, () => assert.fail('must not switch'));
    t.mock.restoreAll();
    assert.match(result.message ?? '', /could not be reached/);
    await fs.rm(here, { recursive: true, force: true });
    await realRename(path.join(base, 'unplugged'), here);
  }
});

// ── Before anything goes to the Trash ────────────────────────────────────────

test('the folder of a single book that is ours through a second path is refused: its files are the only copy', async (t) => {
  for (const book of [`backups/${DRACULA}`, `ocr/${DRACULA}`]) {
    const { here, there } = await places(t, LIBRARY, { [`documents/${DRACULA}.json`]: LIBRARY[`documents/${DRACULA}.json`] });
    // macOS shows its data volume twice, and neither path is a link to the other.
    const second = path.join('/System/Volumes/Data', await fs.realpath(here), book);
    if (!(await fs.stat(second).catch(() => null))) return t.skip('no second path to a folder on this system');
    await fs.mkdir(path.dirname(path.join(there, book)), { recursive: true });
    await fs.symlink(second, path.join(there, book));
    const result = await tryMigrateLibrary(here, there, () => assert.fail('must not switch'));
    assert.match(result.message ?? '', /linked to it/);
    assert.deepEqual(await read(here), LIBRARY);
    assert.deepEqual(trashed, []);
  }
});

test('the old copies stay when a file is missing or damaged in the new place', async (t) => {
  const file = `originals/${EMMA}.pdf`;
  for (const damage of ['missing', 'other bytes']) {
    const { here, there } = await places(t, LIBRARY);
    const placed = path.join(there, file);
    t.mock.method(fs, 'rename', async (from: string, to: string) => {
      await realRename(from, to);
      if (to === placed) await fs.utimes(to, 1700000000, 1700000000); // a time that can be set again exactly
    });
    const result = await tryMigrateLibrary(here, there, async () => {
      if (damage === 'missing') return fs.rm(placed);
      await fs.writeFile(placed, 'x'.repeat(LIBRARY[file].length));
      await fs.utimes(placed, 1700000000, 1700000000);
    });
    t.mock.restoreAll();
    assert.deepEqual(trashed, [], damage);
    assert.deepEqual((await split(here)).aside, LIBRARY, damage);
    assert.match(String(result.notes), /could not check.*marginalia-old-library-/s, damage);
  }
});

test('a save in the new place right after the switch is no reason to keep the old copies', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const result = await tryMigrateLibrary(here, there, () => write(there, { 'settings.json': '{"theme":"dark"}' }));
  assert.deepEqual(result.notes, []);
  assert.equal(trashed.length, 1);
  assert.equal((await read(there))['settings.json'], '{"theme":"dark"}');
});

test('a late save that arrives incomplete does not replace the good copy', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const record = `documents/${EMMA}.json`;
  const realCopy = fs.copyFile;
  const result = await tryMigrateLibrary(here, there, async () => {
    await write(here, { [record]: '{"title":"Emma","annotations":[1]}' });
    t.mock.method(fs, 'copyFile', async (source: string, target: string) => {
      await realCopy(source, target);
      await fs.truncate(target, 3);
    });
  });
  t.mock.restoreAll();
  assert.equal((await read(there))[record], LIBRARY[record]);
  assert.equal((await split(here)).aside[record], '{"title":"Emma","annotations":[1]}');
  assert.deepEqual(trashed, []);
  assert.match(String(result.notes), /could not check/);
});

test('a file saved in both places and another that could not be checked are both mentioned', async (t) => {
  const { here, there } = await places(t, LIBRARY);
  const record = `documents/${EMMA}.json`;
  const result = await tryMigrateLibrary(here, there, async () => {
    await write(here, { [record]: '{"title":"EMMA"}' });
    await write(there, { [record]: '{"title":"eMMA!"}' });
    await fs.rm(path.join(there, `originals/${DRACULA}.pdf`));
  });
  assert.equal(result.notes?.length, 2);
  assert.match(result.notes![0], /in the old place and in the new one/);
  assert.match(result.notes![1], /could not check/);
  assert.deepEqual(trashed, []);
});

test('an old library that a cut-off move never put in the Trash is mentioned by the next move into that folder', async (t) => {
  const left = { [`marginalia-old-library-2026-12-22T10-00-00-000Z/documents/${EMMA}.json`]: 'old copy' };
  const { here, there } = await places(t, LIBRARY, left);
  const result = await tryMigrateLibrary(here, there);
  assert.deepEqual(result.notes, [
    `An earlier move left old copies from your library in:\n${path.join(there, 'marginalia-old-library-2026-12-22T10-00-00-000Z')}\n` +
      'Check them before you delete them: they may hold changes your library does not.'
  ]);
  assert.deepEqual(await read(there), { ...LIBRARY, ...left });
});

test('the folder the library just moved out of is not called a leftover', async (t) => {
  const { there } = await places(t, {});
  const from = path.join(there, 'marginalia-old-library-2026-12-22T10-00-00-000Z');
  await write(from, LIBRARY);
  assert.deepEqual((await tryMigrateLibrary(from, there)).notes, []);
});
