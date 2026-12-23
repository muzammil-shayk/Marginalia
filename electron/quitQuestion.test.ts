/**
 * Run with: npx tsx --test electron/quitQuestion.test.ts
 *
 * The real main.cjs with a fake Electron whose quit and close behave like the real ones: when the
 * reader is asked "Close anyway?", and that the app can always be closed. No window, no server.
 */

import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'events';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const SERVER = path.join(path.dirname(require.resolve('./main.cjs')), '..', 'dist', 'server.cjs');

/** Runs whatever is due, without waiting for real time. */
async function pass(t: TestContext, ms = 0) {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  if (!ms) return;
  t.mock.timers.tick(ms);
  await pass(t);
}

/** Starts the app. `page`: how its window answers "save everything"; `answer`: the button pressed when asked. */
async function launch(t: TestContext, platform: 'darwin' | 'win32') {
  const userData = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-quit-test-')));
  const state = { page: 'saved' as 'saved' | 'unsaved' | 'silent', answer: 0, asked: 0, quit: false, installs: 0 };
  const handlers = new Map<string, () => Promise<unknown>>();
  const ipcMain = Object.assign(new EventEmitter(), { handle: (name: string, fn: () => Promise<unknown>) => handlers.set(name, fn) });
  const windows: FakeWindow[] = [];

  class FakeWindow extends EventEmitter {
    crashed = false;
    webContents = Object.assign(new EventEmitter(), {
      isDestroyed: () => !windows.includes(this),
      isCrashed: () => this.crashed,
      setWindowOpenHandler() {},
      send: (_channel: string, id: number) => {
        if (state.page !== 'silent') setImmediate(() => ipcMain.emit('marginalia:flush-pending-saves-done', {}, id, state.page === 'saved'));
      }
    });
    constructor() {
      super();
      windows.push(this);
    }
    static getAllWindows = () => windows;
    loadURL() {
      ipcMain.emit('marginalia:flush-ready', { sender: this.webContents });
    }
    isDestroyed = () => !windows.includes(this);
    isMinimized = () => false;
    show() {}
    close() {
      const event = { prevented: false, preventDefault() { this.prevented = true; } };
      this.emit('close', event);
      if (event.prevented) return;
      windows.splice(windows.indexOf(this), 1);
      this.emit('closed');
      if (!windows.length && !app.quitting) app.emit('window-all-closed');
    }
  }

  const app = Object.assign(new EventEmitter(), {
    quitting: false,
    isPackaged: false,
    getPath: () => userData,
    getVersion: () => '0',
    requestSingleInstanceLock: () => true,
    whenReady: async () => {},
    exit() {},
    quit() {
      const event = { prevented: false, preventDefault() { this.prevented = true; } };
      app.emit('before-quit', event);
      if (event.prevented) return;
      app.quitting = true;
      for (const win of [...windows]) win.close();
      app.quitting = false;
      state.quit = windows.length === 0; // a window that stays open cancels the quit
    }
  });
  // Windows: the installer starts first, then the app is told to quit.
  const autoUpdater = Object.assign(new EventEmitter(), { quitAndInstall: () => (state.installs++, app.quit()) });
  const dialog = { showErrorBox() {}, showMessageBox: async () => (state.asked++, { response: state.answer }) };

  const env = { ...process.env };
  const crashEvents = ['uncaughtException', 'unhandledRejection'] as const;
  const listeners = crashEvents.map((event) => process.listeners(event as 'uncaughtException'));
  const stubs = { electron: { app, ipcMain, dialog, shell: {}, BrowserWindow: FakeWindow }, 'electron-updater': { autoUpdater } };
  for (const [name, exports] of Object.entries(stubs)) require.cache[require.resolve(name)] = { exports } as NodeJS.Module;
  const nodeFs = require('fs');
  const Module = require('module');
  const [realExists, realLoad] = [nodeFs.existsSync, Module._load];
  t.mock.method(nodeFs, 'existsSync', (file: string) => file === SERVER || (!file.includes('icon') && realExists(file)));
  t.mock.method(Module, '_load', function (this: unknown, name: string, ...rest: unknown[]) {
    return name === SERVER ? { setHtmlToPdfRenderer() {}, setAiEnabled() {}, startServer: async () => 1234 } : realLoad.call(this, name, ...rest);
  });
  const realPlatform = process.platform;
  Object.defineProperty(process, 'platform', { value: platform });
  t.after(async () => {
    Object.defineProperty(process, 'platform', { value: realPlatform });
    for (const name of [...Object.keys(stubs), './main.cjs']) delete require.cache[require.resolve(name)];
    crashEvents.forEach((event, i) => {
      for (const l of process.listeners(event as 'uncaughtException')) if (!listeners[i].includes(l)) process.off(event, l);
    });
    process.env = env;
    await fs.rm(userData, { recursive: true, force: true });
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  delete require.cache[require.resolve('./main.cjs')];
  require('./main.cjs');
  await pass(t);
  assert.equal(windows.length, 1);
  return { state, app, windows, autoUpdater, update: () => handlers.get('marginalia:updater-quit-and-install')!() };
}

for (const platform of ['darwin', 'win32'] as const) {
  test(`${platform}: with everything saved, quitting and closing the window ask nothing`, async (t) => {
    const { state, app } = await launch(t, platform);
    app.quit();
    await pass(t);
    assert.deepEqual([state.quit, state.asked], [true, 0]);
  });

  test(`${platform}: a quit with unsaved marks asks once; Keep open leaves the app open, a later quit asks only if still needed`, async (t) => {
    const { state, app, windows } = await launch(t, platform);
    state.page = 'unsaved';
    app.quit();
    await pass(t);
    assert.deepEqual([state.quit, state.asked, windows.length], [false, 1, 1]);
    state.answer = 1;
    app.quit();
    await pass(t);
    assert.deepEqual([state.quit, state.asked], [true, 2]);
  });

  test(`${platform}: after Keep open, marks saved meanwhile let the next quit through without a word`, async (t) => {
    const { state, app } = await launch(t, platform);
    state.page = 'unsaved';
    app.quit();
    await pass(t);
    state.page = 'saved';
    app.quit();
    await pass(t);
    assert.deepEqual([state.quit, state.asked], [true, 1]);
  });

  test(`${platform}: closing the window asks once, also when that ends the app`, async (t) => {
    const { state, windows } = await launch(t, platform);
    state.page = 'unsaved';
    windows[0].close();
    await pass(t);
    assert.deepEqual([windows.length, state.asked], [1, 1]);
    state.answer = 1;
    windows[0].close();
    await pass(t);
    assert.deepEqual([windows.length, state.asked, state.quit], [0, 2, platform === 'win32']);
  });

  test(`${platform}: closing the window and quitting at once is one question`, async (t) => {
    const { state, app, windows } = await launch(t, platform);
    Object.assign(state, { page: 'unsaved', answer: 1 });
    windows[0].close();
    app.quit();
    await pass(t);
    assert.deepEqual([state.quit, state.asked], [true, 1]);
  });

  test(`${platform}: a window close still waiting when the quit is agreed to does not ask again`, async (t) => {
    const { state, app, windows } = await launch(t, platform);
    Object.assign(state, { page: 'silent', answer: 1 });
    app.quit();
    await pass(t, 1000);
    windows[0].close();
    windows[0].close = () => {}; // a hung page takes its time to go
    await pass(t, 2000);
    assert.equal(state.asked, 1);
    await pass(t, 1000);
    assert.equal(state.asked, 1);
  });

  test(`${platform}: a window that does not answer is waited for, then asked about, and can be closed`, async (t) => {
    const { state, app } = await launch(t, platform);
    Object.assign(state, { page: 'silent', answer: 1 });
    app.quit();
    await pass(t, 2999);
    assert.deepEqual([state.quit, state.asked], [false, 0]);
    await pass(t, 1);
    assert.deepEqual([state.quit, state.asked], [true, 1]);
  });

  test(`${platform}: a crashed window closes at once, with nothing left to ask about`, async (t) => {
    const { state, app, windows } = await launch(t, platform);
    state.page = 'silent';
    windows[0].crashed = true;
    app.quit();
    await pass(t);
    assert.deepEqual([state.quit, state.asked], [true, 0]);
  });

  test(`${platform}: Restart now asks before the installer starts, and not again while it quits`, async (t) => {
    const { state, update } = await launch(t, platform);
    state.page = 'unsaved';
    const kept = update();
    await pass(t);
    assert.deepEqual([await kept, state.installs, state.asked, state.quit], [false, 0, 1, false]);
    state.answer = 1;
    const agreed = update();
    await pass(t);
    assert.deepEqual([await agreed, state.installs, state.asked, state.quit], [true, 1, 2, true]);
  });

  test(`${platform}: an update that could not be installed does not silence the next quit`, async (t) => {
    const { state, app, update, autoUpdater } = await launch(t, platform);
    autoUpdater.quitAndInstall = () => autoUpdater.emit('error', new Error('No update filepath provided'));
    void update();
    await pass(t);
    state.page = 'unsaved';
    app.quit();
    await pass(t);
    assert.deepEqual([state.quit, state.asked], [false, 1]);
  });
}
