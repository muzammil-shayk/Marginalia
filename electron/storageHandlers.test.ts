/**
 * Run with: npx tsx --test electron/storageHandlers.test.ts
 *
 * The real main.cjs with a fake Electron: changing and resetting the library folder as Settings asks
 * for it. No window, no server, and only temp folders; never the real library.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const BOOK = `documents/${'d'.repeat(32)}.json`;

/** Loads main.cjs on an empty profile. `pick` is the folder the reader chooses, `dialogs` what they were shown. */
async function launch(t: { after: (fn: () => Promise<void>) => void }) {
  const userData = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-main-test-')));
  const env = { ...process.env };
  const crashEvents = ['uncaughtException', 'unhandledRejection'] as const;
  const listeners = crashEvents.map((event) => process.listeners(event as 'uncaughtException'));
  const dialogs: { message: string; detail: string }[] = [];
  const handlers = new Map<string, (...args: unknown[]) => Promise<Record<string, unknown>>>();
  const trash: string[] = [];
  const state = { userData, dialogs, pick: '', answer: 0, library: path.join(userData, 'library'), config: path.join(userData, 'config.json') };
  const fake = {
    app: { getPath: () => userData, getVersion: () => '0', isPackaged: false, requestSingleInstanceLock: () => false, quit() {}, exit() {}, on() {} },
    ipcMain: { handle: (name: string, fn: never) => handlers.set(name, fn), on() {} },
    dialog: {
      showOpenDialog: async () => ({ canceled: false, filePaths: [state.pick] }),
      showMessageBox: async (_window: unknown, box: { message: string; detail: string }) => (dialogs.push(box), { response: state.answer })
    },
    shell: { trashItem: async (folder: string) => (trash.push(folder), fs.rm(folder, { recursive: true })) },
    BrowserWindow: class {}
  };
  const stubs = { electron: fake, 'electron-updater': { autoUpdater: { on() {} } } };
  for (const [name, exports] of Object.entries(stubs)) require.cache[require.resolve(name)] = { exports } as NodeJS.Module;
  delete require.cache[require.resolve('./main.cjs')];
  require('./main.cjs');
  t.after(async () => {
    for (const name of [...Object.keys(stubs), './main.cjs']) delete require.cache[require.resolve(name)];
    crashEvents.forEach((event, i) => {
      for (const l of process.listeners(event as 'uncaughtException')) if (!listeners[i].includes(l)) process.off(event, l);
    });
    process.env = env;
    await fs.rm(userData, { recursive: true, force: true });
  });
  return {
    ...state,
    trash,
    /** `answer` is the button pressed in the question that follows: 0 moves, 1 uses the folder as it is. */
    choose: (folder: string, answer = 0) => (Object.assign(state, { pick: folder, answer }), handlers.get('marginalia:choose-storage-dir')!()),
    reset: () => handlers.get('marginalia:reset-storage-dir')!(),
    inUse: () => handlers.get('marginalia:storage-dir')!()
  };
}
const write = async (root: string, name: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(root, name)), { recursive: true });
  await fs.writeFile(path.join(root, name), text);
};
const read = (root: string, name: string) => fs.readFile(path.join(root, name), 'utf-8');

test('the library moves to a chosen folder and back to the default one after the settings changed', async (t) => {
  const app = await launch(t);
  const chosen = path.join(app.userData, 'chosen');
  await write(app.library, BOOK, '{"title":"Dracula"}');
  await write(app.library, 'settings.json', '{"theme":"light"}');

  assert.deepEqual(await app.choose(chosen), { changed: true, path: chosen, moved: 2 });
  assert.deepEqual([await app.inUse(), JSON.parse(await read(app.userData, 'config.json')).storeDir], [chosen, chosen]);
  await write(chosen, 'settings.json', '{"theme":"dark"}');

  assert.deepEqual(await app.reset(), { changed: true, path: app.library, moved: 2 });
  assert.deepEqual([await app.inUse(), JSON.parse(await read(app.userData, 'config.json')).storeDir], [app.library, undefined]);
  assert.equal(await read(app.library, 'settings.json'), '{"theme":"dark"}');
  assert.equal(await read(app.library, BOOK), '{"title":"Dracula"}');
  assert.deepEqual(await fs.readdir(chosen), []);
  assert.deepEqual(app.trash.map((f) => path.dirname(f)), [app.library, chosen], 'the old copies went to the Trash each time');
});

test('when the new folder cannot be remembered nothing moves: the next launch would open the old one', async (t) => {
  const app = await launch(t);
  const chosen = path.join(app.userData, 'chosen');
  await write(app.library, BOOK, '{"title":"Dracula"}');
  await fs.mkdir(app.config); // config.json cannot be read or replaced
  t.mock.method(console, 'error', () => {});

  assert.deepEqual(await app.choose(chosen), { changed: false, error: 'migration-failed' });
  assert.equal(await app.inUse(), app.library);
  assert.equal(await read(app.library, BOOK), '{"title":"Dracula"}');
  await assert.rejects(read(chosen, BOOK));
  const said = app.dialogs[app.dialogs.length - 1];
  assert.match(said.detail, /remember the new folder.*still using the previous folder/s);
});

test('the reader is told where another copy of their books was set aside, and nothing about its age', async (t) => {
  const app = await launch(t);
  const chosen = path.join(app.userData, 'chosen');
  await write(app.library, BOOK, '{"title":"Dracula","annotations":[1]}');
  await write(chosen, BOOK, '{"title":"Dracula"}');

  assert.deepEqual(await app.choose(chosen), { changed: true, path: chosen, moved: 1 });
  assert.equal(await read(chosen, BOOK), '{"title":"Dracula","annotations":[1]}');
  const [aside] = (await fs.readdir(chosen)).filter((n) => n.startsWith('marginalia-older-copy-'));
  assert.equal(await read(path.join(chosen, aside), BOOK), '{"title":"Dracula"}');
  const said = app.dialogs[app.dialogs.length - 1];
  assert.ok(said.detail.includes(path.join(chosen, aside)));
  assert.match(said.detail, /Check it before you delete it: it may hold marks these do not\./);
  assert.doesNotMatch(said.message + said.detail, /older copy\b(?!-)/);
});

test('a second move cannot start while one is running', async (t) => {
  const app = await launch(t);
  const chosen = path.join(app.userData, 'chosen');
  await write(app.library, BOOK, '{"title":"Dracula"}');
  const [first, second] = await Promise.all([app.choose(chosen), app.choose(path.join(app.userData, 'other'))]);
  assert.deepEqual([first.changed, second], [true, { changed: false, error: 'move-running' }]);
  assert.equal((await app.reset()).changed, true, 'and the next one can start');
});

test('after starting empty somewhere, a reset (or choosing the old folder) opens the reader’s own library again', async (t) => {
  const mine = '{"theme":"mine"}';
  for (const back of ['reset', 'choose and move']) {
    for (const settings of [null, '{}', '{"theme":"changed there"}']) {
      const app = await launch(t);
      const chosen = path.join(app.userData, 'chosen');
      await write(app.library, BOOK, '{"title":"Dracula"}');
      await write(app.library, 'settings.json', mine);
      assert.equal((await app.choose(chosen, 1)).changed, true);
      // What the app makes in a new library as soon as it opens it.
      await fs.mkdir(path.join(chosen, 'documents'), { recursive: true });
      if (settings) await write(chosen, 'settings.json', settings);

      const result = await (back === 'reset' ? app.reset() : app.choose(app.library));
      const label = `${back}, settings ${settings}`;
      assert.deepEqual(result, { changed: true, path: app.library, moved: 0 }, label);
      assert.deepEqual([await app.inUse(), JSON.parse(await read(app.userData, 'config.json')).storeDir], [app.library, undefined], label);
      assert.deepEqual([await read(app.library, BOOK), await read(app.library, 'settings.json')], ['{"title":"Dracula"}', mine], label);
      assert.equal(await read(chosen, 'settings.json').catch(() => null), settings, label);
      assert.deepEqual(app.trash, [], label);
      const said = app.dialogs[app.dialogs.length - 1];
      assert.equal(said.message, 'Marginalia opened the library that was already in that folder.', label);
      assert.ok(said.detail.includes(chosen), label);
    }
  }
});

test('a reset onto a library with other books is refused, and following the message opens that library', async (t) => {
  const app = await launch(t);
  const chosen = path.join(app.userData, 'chosen');
  await write(app.library, BOOK, '{"title":"Dracula"}');
  await app.choose(chosen, 1);
  const other = BOOK.replaceAll('d'.repeat(32), 'e'.repeat(32));
  await write(chosen, other, '{"title":"Emma"}');

  assert.deepEqual(await app.reset(), { changed: false, error: 'migration-failed' });
  assert.equal(await app.inUse(), chosen);
  assert.ok(app.dialogs[app.dialogs.length - 1].detail.includes(app.library));

  assert.equal((await app.choose(app.library, 1)).changed, true);
  assert.equal(await app.inUse(), app.library);
  const asked = app.dialogs[app.dialogs.length - 1] as unknown as { buttons: string[] };
  assert.equal(asked.buttons[1], 'Use That Folder As It Is', 'the button the message names');
  assert.deepEqual([await read(app.library, BOOK), await read(chosen, other)], ['{"title":"Dracula"}', '{"title":"Emma"}']);
});
