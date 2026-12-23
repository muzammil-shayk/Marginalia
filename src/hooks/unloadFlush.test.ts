/**
 * Run with: npx tsx --test src/hooks/unloadFlush.test.ts
 *
 * Quitting, closing or reloading inside the 700 ms autosave window used to lose the last edits.
 * On `beforeunload` every pending save is sent as a keepalive request (it outlives the page);
 * when they are too big for the browser's keepalive budget, the unload is cancelled once and the
 * saves run normally instead.
 */

import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createDebouncedSaver, type DebouncedSaver } from './debouncedSaver';
import { switchLibrary } from './librarySwitch';
import * as flush from './unloadFlush';
import { flushAllPending, handleBeforeUnload, registerUnloadFlush, UnloadRequest } from './unloadFlush';

function fakeEvent() {
  return {
    prevented: false,
    returnValue: undefined as unknown,
    preventDefault() {
      this.prevented = true;
    }
  };
}

const toRequest = (id: string) => (marks: string) => ({ url: `/api/documents/${id}/annotations`, body: marks });

test('on unload a small pending save goes out as a keepalive request and the unload proceeds', () => {
  const writes: string[] = [];
  const saver = createDebouncedSaver({ save: async (v: string) => (writes.push(v), true), delayMs: 700 });
  const off = registerUnloadFlush(saver, toRequest('doc-a'));
  try {
    saver.schedule('{"annotations":[1]}');
    const sent: UnloadRequest[] = [];
    const event = fakeEvent();
    const cancelled = handleBeforeUnload(event, (r) => sent.push(r));
    assert.equal(cancelled, false);
    assert.equal(event.prevented, false);
    assert.deepEqual(sent, [{ url: '/api/documents/doc-a/annotations', body: '{"annotations":[1]}' }]);
    assert.equal(saver.pending(), null, 'sent value is no longer pending');
  } finally {
    off();
  }
});

test('nothing pending means nothing is sent and the unload proceeds', () => {
  const saver = createDebouncedSaver<string>({ save: async () => true, delayMs: 700 });
  const off = registerUnloadFlush(saver, toRequest('doc-a'));
  try {
    const sent: UnloadRequest[] = [];
    assert.equal(handleBeforeUnload(fakeEvent(), (r) => sent.push(r)), false);
    assert.deepEqual(sent, []);
  } finally {
    off();
  }
});

test('pending saves over the keepalive budget cancel the unload and are saved normally', async () => {
  const writes: string[] = [];
  const saver = createDebouncedSaver({ save: async (v: string) => (writes.push(v), true), delayMs: 700 });
  const off = registerUnloadFlush(saver, toRequest('doc-big'));
  try {
    const big = 'x'.repeat(70_000);
    saver.schedule(big);
    const sent: UnloadRequest[] = [];
    const event = fakeEvent();
    assert.equal(handleBeforeUnload(event, (r) => sent.push(r)), true);
    assert.equal(event.prevented, true);
    assert.deepEqual(sent, []);
    await flushAllPending();
    assert.deepEqual(writes, [big]);
  } finally {
    off();
  }
});

test('a paused saver (mid page operation) sends nothing on unload', () => {
  const saver = createDebouncedSaver<string>({ save: async () => true, delayMs: 700 });
  const off = registerUnloadFlush(saver, toRequest('doc-a'));
  try {
    saver.pause();
    saver.schedule('pre-shift marks');
    const sent: UnloadRequest[] = [];
    assert.equal(handleBeforeUnload(fakeEvent(), (r) => sent.push(r)), false);
    assert.deepEqual(sent, []);
  } finally {
    off();
  }
});

test('flushAllPending writes every registered saver and reports success', async () => {
  const writes: string[] = [];
  const a = createDebouncedSaver({ save: async (v: string) => (writes.push(v), true), delayMs: 700 });
  const b = createDebouncedSaver({ save: async (v: string) => (writes.push(v), true), delayMs: 700 });
  const offA = registerUnloadFlush(a, toRequest('a'));
  const offB = registerUnloadFlush(b, toRequest('b'));
  try {
    a.schedule('pdf marks');
    b.schedule('text notes');
    assert.equal(await flushAllPending(), true);
    assert.deepEqual(writes.sort(), ['pdf marks', 'text notes']);
  } finally {
    offA();
    offB();
  }
});

test('an unregistered saver is left alone', async () => {
  const writes: string[] = [];
  const saver = createDebouncedSaver({ save: async (v: string) => (writes.push(v), true), delayMs: 700 });
  registerUnloadFlush(saver, toRequest('a'))();
  saver.schedule('x');
  await flushAllPending();
  assert.deepEqual(writes, []);
});

test('second call lets the unload through: a save that keeps failing cannot block closing forever', async () => {
  const saver = createDebouncedSaver<string>({ save: async () => false, delayMs: 700 });
  const off = registerUnloadFlush(saver, toRequest('doc-failing'));
  try {
    saver.schedule('y'.repeat(70_000));
    handleBeforeUnload(fakeEvent(), () => {}); // may cancel (at most once per page lifetime)
    await flushAllPending(); // fails
    saver.schedule('y'.repeat(70_001)); // still too big for keepalive, still unsaved
    const second = fakeEvent();
    assert.equal(handleBeforeUnload(second, () => {}), false);
    assert.equal(second.prevented, false);
  } finally {
    off();
  }
});

// Closing a book whose last save fails: the marks stay in line instead of going with the book.

/** A document's marks on a disk that can refuse, and the savers that write them. */
function book(t: TestContext, id: string) {
  const disk = { marks: 'old', refuses: false };
  const visit = () => {
    const saver = createDebouncedSaver<string>({
      save: async (marks) => {
        if (disk.refuses) return false;
        disk.marks = marks;
        return true;
      },
      delayMs: 60_000
    });
    t.after(() => saver.cancel());
    return { saver, unregister: registerUnloadFlush(saver, toRequest(id)) };
  };
  return { disk, visit };
}

test('marks that could not be saved on closing the book are kept: the quit saves them', async (t) => {
  const { disk, visit } = book(t, 'closed-1');
  const { saver, unregister } = visit();
  saver.schedule('new mark');
  disk.refuses = true;
  assert.equal(await flush.leaveDocument('closed-1', saver, unregister), false);
  assert.equal(await flushAllPending(), false);
  disk.refuses = false;
  assert.equal(await flushAllPending(), true);
  assert.equal(disk.marks, 'new mark');
});

test('opening the book again first saves the marks its last visit left, and says when it cannot', async (t) => {
  const { disk, visit } = book(t, 'closed-2');
  const first = visit();
  first.saver.schedule('new mark');
  disk.refuses = true;
  await flush.leaveDocument('closed-2', first.saver, first.unregister);
  assert.equal(await flush.finishLastVisit('closed-2'), false);
  // That visit read nothing, so closing it has nothing to save. It must not forget the first one's marks.
  const second = visit();
  await flush.leaveDocument('closed-2', second.saver, second.unregister);
  disk.refuses = false;
  assert.equal(await flush.finishLastVisit('closed-2'), true);
  assert.equal(disk.marks, 'new mark');
});

test('opening the book again waits for a save of its last visit that is still under way', async (t) => {
  let land!: (ok: boolean) => void;
  t.after(() => land(true)); // a failure here must not leave the later flushes waiting
  const saver = createDebouncedSaver<string>({ save: () => new Promise((resolve) => (land = resolve)), delayMs: 60_000 });
  saver.schedule('new mark');
  void flush.leaveDocument('closed-3', saver, registerUnloadFlush(saver, toRequest('closed-3')));
  let opened = false;
  const opening = flush.finishLastVisit('closed-3').then((ok) => (opened = ok));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(opened, false);
  land(true);
  assert.equal(await opening, true);
  assert.equal(await flush.finishLastVisit('never-opened'), true);
});

test('the reader is told once when closing a book could not save its marks, and not when it could', async (t) => {
  const { disk, visit } = book(t, 'closed-4');
  let told = 0;
  t.after(flush.onMarksUnsaved(() => told++));
  const { saver, unregister } = visit();
  saver.schedule('new mark');
  disk.refuses = true;
  await flush.leaveDocument('closed-4', saver, unregister);
  assert.equal(told, 1);
  disk.refuses = false;
  await flush.finishLastVisit('closed-4');
  const next = visit();
  next.saver.schedule('newer mark');
  await flush.leaveDocument('closed-4', next.saver, next.unregister);
  assert.equal(told, 1);
});

test('marks a page change left with old page numbers (a paused save) are not kept after closing', async (t) => {
  const { disk, visit } = book(t, 'closed-5');
  const { saver, unregister } = visit();
  saver.pause();
  saver.schedule('old page numbers');
  await flush.leaveDocument('closed-5', saver, unregister);
  assert.equal(await flush.finishLastVisit('closed-5'), true);
  assert.equal(await flushAllPending(), true);
  assert.equal(disk.marks, 'old');
});

// Settings: registered like the mark savers, under every hold of a library switch.

type Settings = { name: string };

function settingsSetUp(t: TestContext) {
  const saved: Settings[] = [];
  const saver = createDebouncedSaver<Settings>({ save: async (s) => saved.push(s) > 0, delayMs: 60_000 });
  t.after(flush.registerSettingsSaver(saver));
  t.after(() => saver.cancel());
  const unload = () => {
    const sent: UnloadRequest[] = [];
    const event = fakeEvent();
    handleBeforeUnload(event, (r) => sent.push(r));
    return sent;
  };
  const change = (name: string, read = true) => flush.scheduleSettings(saver, { name }, read);
  const sentFor = (name: string) => ({ url: '/api/settings', body: JSON.stringify({ settings: { name } }) });
  return { saved, saver, unload, change, sentFor };
}

const switchTo = (saver: DebouncedSaver<Settings>, during: () => void, readOk = true) =>
  switchLibrary<Settings, { changed: boolean }>({
    settings: saver,
    change: async () => (during(), { changed: true }),
    closeOld: () => {},
    read: async () => (readOk ? { ok: true, settings: null } : { ok: false }),
    adopt: () => {},
    wait: async () => {}
  });

test('a settings change still waiting is sent on close and reload, and saved by the quit flush', async (t) => {
  const w = settingsSetUp(t);
  w.change('new theme');
  assert.deepEqual(w.unload(), [w.sentFor('new theme')]);
  w.change('quitting');
  assert.equal(await flushAllPending(), true);
  assert.deepEqual(w.saved, [{ name: 'quitting' }]);
});

test('settings: nothing is sent before they were read at launch', async (t) => {
  const w = settingsSetUp(t);
  w.change('defaults', false);
  assert.deepEqual([w.unload(), await flushAllPending(), w.saved], [[], true, []]);
  w.change('read');
  assert.deepEqual(w.unload(), [w.sentFor('read')]);
});

test('settings: nothing is sent while the library switches, nor into the new library afterwards', async (t) => {
  const w = settingsSetUp(t);
  let during: UnloadRequest[] | null = null;
  await switchTo(w.saver, () => {
    w.change('old library');
    during = w.unload();
  });
  assert.deepEqual([during, w.unload(), w.saved], [[], [], []]);
  w.change('new library');
  assert.deepEqual(w.unload(), [w.sentFor('new library')]);
});

test('settings: nothing is sent after they could not be read', async (t) => {
  const w = settingsSetUp(t);
  await switchTo(w.saver, () => {}, false);
  w.change('blind');
  assert.deepEqual([w.unload(), await flushAllPending(), w.saved], [[], false, []]);
});

test('marks are sent before settings, and settings that do not fit beside them never hold marks back', async (t) => {
  const w = settingsSetUp(t);
  const marks = createDebouncedSaver({ save: async (_: string) => true, delayMs: 60_000 });
  t.after(registerUnloadFlush(marks, toRequest('a')));
  marks.schedule('m');
  w.change('s');
  assert.deepEqual(w.unload().map((r) => r.url), ['/api/documents/a/annotations', '/api/settings']);

  const big = 'm'.repeat(50_000);
  marks.schedule(big);
  w.saver.schedule({ name: 's'.repeat(20_000) });
  const sent: UnloadRequest[] = [];
  const event = fakeEvent();
  // The first cancelled unload of this file may already be spent; either way the marks go at once.
  handleBeforeUnload(event, (r) => sent.push(r));
  assert.equal(sent[0].body, big);
});

test('settings too big for the unload budget are saved at once, not after the delay', async (t) => {
  const w = settingsSetUp(t);
  w.change('x'.repeat(40_000));
  assert.equal(w.saver.pending(), null);
  await w.saver.flush();
  assert.equal(w.saved.length, 1);
});
