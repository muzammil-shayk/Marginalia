/**
 * Run with: npx tsx --test src/hooks/librarySwitch.test.ts
 *
 * Changing the library folder, on the real store and the real mover in throwaway folders: the window
 * must never write what it holds from the old library over the new one.
 */

import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { getSettings, saveClientSettings, setStoreDirectory } from '../services/documentStore';
import { createDebouncedSaver } from './debouncedSaver';
import { folderNotice, keptCopyNotice, readSettings, switchLibrary } from './librarySwitch';
import { registerUnloadFlush } from './unloadFlush';

const { tryMigrateLibrary } = createRequire(import.meta.url)('../../electron/storage.cjs') as {
  tryMigrateLibrary: (from: string, to: string, switchTo: () => void, trash: (folder: string) => Promise<void>) => Promise<{ ok: boolean; moved?: number }>;
};

type Settings = Record<string, unknown>;
const BOOK = '3b241101e2bb42558caf4136c566a962';
const THEIR_BOOK = '9f1c7a0de4b24c6b8d35120e7fa9b6c1';
const OURS: Settings = { name: 'Old', activeThemes: [{ id: 'old' }], motifs: ['old motif'], lastOpenedId: 'x' };
const THEIRS: Settings = { name: 'New', activeThemes: [{ id: 'mine' }], motifs: ['whale'] };

/** Two library folders and a window like App: it holds settings, and every change of them is saved a moment later. */
async function setUp(t: TestContext, { ours = OURS, theirs = THEIRS as Settings | null, oursHasBook = true } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-switch-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const [here, there] = [path.join(root, 'here'), path.join(root, 'there')];
  const put = async (dir: string, file: string, value: unknown) => {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), JSON.stringify(value));
  };
  await put(here, 'settings.json', ours);
  if (oursHasBook) await put(here, `documents/${BOOK}.json`, { id: BOOK });
  await fs.mkdir(there, { recursive: true });
  if (theirs) {
    await put(there, 'settings.json', theirs);
    await put(there, `documents/${THEIR_BOOK}.json`, { id: THEIR_BOOK });
  }
  setStoreDirectory(here);

  let saving = 0;
  const save = async (s: Settings) => {
    saving++;
    await saveClientSettings(s).finally(() => saving--);
    return true;
  };
  const saver = createDebouncedSaver<Settings>({ save, delayMs: 5 });
  /** Until every save that is going to happen has: a held one never does. */
  const settle = async () => {
    const giveUp = Date.now() + 5000;
    do {
      assert.ok(Date.now() < giveUp, 'a change was never saved');
      await new Promise((r) => setTimeout(r, 20));
    } while (saving || (saver.pending() && !saver.paused()));
  };
  const window = { settings: ours, closed: 0, adopted: 0 };
  const edit = (patch: Settings) => {
    window.settings = { ...window.settings, ...patch };
    saver.schedule(window.settings);
  };
  const run = (change: () => Promise<{ changed: boolean }>, more: Partial<Parameters<typeof switchLibrary<Settings, { changed: boolean }>>[0]> = {}) =>
    switchLibrary<Settings, { changed: boolean; error?: string; settingsUnread?: boolean }>({
      settings: saver,
      change,
      closeOld: () => void window.closed++,
      read: async () => ({ ok: true, settings: await getSettings() }),
      adopt: (settings) => {
        window.adopted++;
        if (settings) window.settings = settings;
      },
      wait: async () => {},
      ...more
    });
  const onDisk = async (dir: string) => JSON.parse(await fs.readFile(path.join(dir, 'settings.json'), 'utf-8')) as Settings;
  const startEmpty = async () => {
    setStoreDirectory(there);
    return { changed: true };
  };
  const move = async () => {
    const { ok } = await tryMigrateLibrary(here, there, () => setStoreDirectory(there), (f) => fs.rm(f, { recursive: true }));
    return { changed: ok };
  };
  return { here, there, saver, window, edit, run, onDisk, settle, startEmpty, move };
}

test('Start Empty onto a library: a later change keeps that library’s themes and motifs', async (t) => {
  const w = await setUp(t);
  assert.deepEqual(await w.run(w.startEmpty), { changed: true });
  w.edit({ lastOpenedId: 'y' });
  await w.settle();
  assert.deepEqual(await w.onDisk(w.there), { ...THEIRS, lastOpenedId: 'y' });
  assert.deepEqual(await w.onDisk(w.here), OURS);
  assert.deepEqual([w.window.closed, w.window.adopted], [1, 1]);
});

test('Reset or Move from an empty library onto another: a later change keeps that library’s themes and motifs', async (t) => {
  const w = await setUp(t, { oursHasBook: false });
  assert.deepEqual(await w.run(w.move), { changed: true });
  w.edit({ lastOpenedId: 'y' });
  await w.settle();
  assert.deepEqual(await w.onDisk(w.there), { ...THEIRS, lastOpenedId: 'y' });
});

test('Move of a library with books: its settings go along, with the change still waiting to be saved', async (t) => {
  const w = await setUp(t, { theirs: null });
  w.edit({ name: 'Just typed' });
  await w.run(w.move);
  w.edit({ lastOpenedId: 'y' });
  await w.settle();
  assert.deepEqual(await w.onDisk(w.there), { ...OURS, name: 'Just typed', lastOpenedId: 'y' });
});

test('a change waiting to be saved lands in the old library, before the switch', async (t) => {
  const w = await setUp(t);
  w.edit({ name: 'Just typed' });
  let atSwitch: unknown;
  await w.run(async () => {
    atSwitch = (await w.onDisk(w.here)).name;
    return w.startEmpty();
  });
  await w.settle();
  assert.equal(atSwitch, 'Just typed');
  assert.deepEqual(await w.onDisk(w.there), THEIRS);
  assert.equal(w.window.settings.name, 'New');
});

test('a change made while the folder changes is held, and never reaches the new library', async (t) => {
  const w = await setUp(t);
  await w.run(async () => {
    w.edit({ name: 'Meanwhile' });
    const result = await w.startEmpty();
    await w.settle();
    return result;
  });
  await w.settle();
  assert.deepEqual([(await w.onDisk(w.here)).name, await w.onDisk(w.there)], ['Old', THEIRS]);
});

test('a refused or cancelled switch loses nothing: held changes are saved where they belong', async (t) => {
  const w = await setUp(t);
  const refused = { changed: false, error: 'migration-failed' };
  assert.deepEqual(
    await w.run(async () => {
      w.edit({ name: 'Meanwhile' });
      return refused;
    }),
    refused
  );
  await w.settle();
  assert.equal((await w.onDisk(w.here)).name, 'Meanwhile');
  w.edit({ name: 'After' });
  await w.settle();
  assert.equal((await w.onDisk(w.here)).name, 'After');
  assert.deepEqual([w.window.closed, w.window.adopted], [0, 0]);
});

test('a switch that breaks off may have happened: the settings are read again before any save', async (t) => {
  const w = await setUp(t);
  await assert.rejects(
    w.run(async () => {
      await w.startEmpty();
      throw new Error('no answer');
    }),
    /no answer/
  );
  w.edit({ lastOpenedId: 'y' });
  await w.settle();
  assert.deepEqual(await w.onDisk(w.there), { ...THEIRS, lastOpenedId: 'y' });
});

test('a failed read is tried again', async (t) => {
  const w = await setUp(t);
  let reads = 0;
  await w.run(w.startEmpty, { read: async () => (++reads < 4 ? { ok: false } : { ok: true, settings: await getSettings() }) });
  assert.equal(reads, 4);
  assert.deepEqual(w.window.settings, THEIRS);
});

test('settings that cannot be read are never written over, also after a next switch that is refused', async (t) => {
  const w = await setUp(t);
  const blind = await w.run(w.startEmpty, { read: async () => ({ ok: false }) });
  assert.deepEqual(blind, { changed: true, settingsUnread: true });
  assert.deepEqual([w.window.closed, w.window.adopted], [1, 0]);
  w.edit({ name: 'Blind' });
  await w.run(async () => ({ changed: false }), { evenUnsaved: true });
  w.edit({ name: 'Blind again' });
  await w.settle();
  assert.deepEqual(await w.onDisk(w.there), THEIRS);
  // The next switch that can read ends the block.
  await w.run(w.startEmpty, { evenUnsaved: true });
  w.edit({ lastOpenedId: 'y' });
  await w.settle();
  assert.deepEqual(await w.onDisk(w.there), { ...THEIRS, lastOpenedId: 'y' });
});

test('a new folder without settings: the current ones stay, and are saved there with the next change', async (t) => {
  const w = await setUp(t, { theirs: null });
  await w.run(w.startEmpty);
  assert.deepEqual(w.window.settings, OURS);
  w.edit({ name: 'Next' });
  await w.settle();
  assert.deepEqual(await w.onDisk(w.there), { ...OURS, name: 'Next' });
});

test('marks still waiting land in the old library; ones that cannot be saved stop the switch once, then are dropped', async (t) => {
  const w = await setUp(t);
  const saved: string[] = [];
  let works = true;
  const marks = createDebouncedSaver<string>({ save: async (m) => works && saved.push(m) > 0, delayMs: 5 });
  t.after(registerUnloadFlush(marks, (body) => ({ url: '/marks', body })));
  marks.schedule('first');
  let atSwitch = 0;
  await w.run(async () => {
    atSwitch = saved.length;
    return { changed: false };
  });
  assert.equal(atSwitch, 1);

  works = false;
  marks.schedule('second');
  let asked = 0;
  const change = async () => (asked++, w.startEmpty());
  assert.deepEqual(await w.run(change), { changed: false, error: 'unsaved' });
  assert.deepEqual([asked, marks.pending()?.value], [0, 'second']);
  assert.deepEqual(await w.run(change, { evenUnsaved: true }), { changed: true });
  works = true;
  await marks.flush();
  assert.deepEqual([asked, saved], [1, ['first']]);
});

test('reading the settings at launch: tries again, gives up in the end, and stops when no longer wanted', async () => {
  let reads = 0;
  const failing = async () => (reads++, { ok: false as const });
  const wait = async () => {};
  assert.deepEqual([await readSettings(failing, { wait }), reads], [{ ok: false }, 20]);
  reads = 0;
  assert.deepEqual([await readSettings(failing, { wait, stopped: () => reads === 3 }), reads], [{ ok: false }, 3]);
  const third = async () => (++reads < 6 ? { ok: false as const } : { ok: true as const, settings: null });
  assert.deepEqual([await readSettings(third, { wait }), reads], [{ ok: true, settings: null }, 6]);
});

test('a kept copy of damaged settings is named in one line', async (t) => {
  let body: unknown = { settings: null, keptCopy: 'settings.json.bad-7' };
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(body)));
  assert.equal(
    await keptCopyNotice(),
    'The settings file in your library folder was damaged and could not be used. It is kept in that folder as settings.json.bad-7.'
  );
  body = { settings: {} };
  assert.equal(await keptCopyNotice(), null);
});

test('a folder change is a warning unless it simply worked', async () => {
  const done = () => 'Moved.';
  assert.deepEqual(await folderNotice(async () => ({ changed: true }), done), { text: 'Moved.', warn: false, reread: true });
  assert.deepEqual(await folderNotice(async () => ({ changed: false }), done), { text: null, warn: false, reread: false });
  assert.equal((await folderNotice(async () => ({ changed: false, error: 'unsaved' }), done)).warn, true);
  assert.match((await folderNotice(async () => ({ changed: false, error: 'move-running' }), done)).text ?? '', /already being changed/);
  assert.equal((await folderNotice(async () => ({ changed: true, error: 'config-save-failed' }), done)).warn, true);
  assert.equal((await folderNotice(async () => ({ changed: true, settingsUnread: true }), done)).warn, true);
});

test('a folder change that throws says so and reads the shown folder again', async () => {
  const notice = await folderNotice(async () => Promise.reject(new Error('bridge')), () => 'Moved.');
  assert.deepEqual(notice, {
    text: 'Something went wrong while changing the folder. The folder shown above is the one in use.',
    warn: true,
    reread: true
  });
});
