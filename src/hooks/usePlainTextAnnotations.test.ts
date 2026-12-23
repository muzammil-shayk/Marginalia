/**
 * Run with: npx tsx --test src/hooks/usePlainTextAnnotations.test.ts
 *
 * Leaving a text document: the pending edit is written, then a mark backup of the visit is
 * checkpointed, exactly like the PDF workspace.
 */

import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createTextAnnotationSession } from './textAnnotationSession';
import { flushAllPending, onMarksUnsaved } from './unloadFlush';
import { closeTextSession, visitText } from './usePlainTextAnnotations';

function setup(saveOk = true) {
  const events: string[] = [];
  const results: boolean[] = [];
  const session = createTextAnnotationSession({
    load: async () => ({ annotations: [] }),
    save: async () => {
      events.push('save');
      return saveOk;
    },
    onResult: (ok) => results.push(ok),
    delayMs: 60_000
  });
  return { session, events, results };
}

test('closing a text session writes the pending edit, then checkpoints a backup', async () => {
  const { session, events } = setup();
  await session.load();
  session.addMarks([{ paraIdx: 0, start: 0, end: 5 }], { kind: 'highlight', color: '#f00', themeIds: [] }, ['Alpha beta.']);
  await closeTextSession(session, async () => {
    events.push('checkpoint');
    return true;
  });
  assert.deepEqual(events, ['save', 'checkpoint']);
});

test('no checkpoint when the last save failed', async () => {
  const { session, events } = setup(false);
  await session.load();
  session.addMarks([{ paraIdx: 0, start: 0, end: 5 }], { kind: 'highlight', color: '#f00', themeIds: [] }, ['Alpha beta.']);
  await closeTextSession(session, async () => {
    events.push('checkpoint');
    return true;
  });
  assert.deepEqual(events, ['save']);
});

test('the caller hears that a save failed, so the reader can be told', async () => {
  const { session, results } = setup(false);
  await session.load();
  session.addMarks([{ paraIdx: 0, start: 0, end: 5 }], { kind: 'highlight', color: '#f00', themeIds: [] }, ['Alpha beta.']);
  await session.saver.flush();
  assert.deepEqual(results, [false]);
});

/** The server of one stored text, which can refuse to save, and how often the reader was told. */
function textServer(t: TestContext) {
  const server = { stored: [] as { id: string }[], refuses: false, saves: 0, told: 0 };
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      server.saves++;
      if (server.refuses) return new Response('', { status: 500 });
      server.stored = JSON.parse(String(init.body)).annotations;
    }
    return Response.json(url.endsWith('/checkpoint') ? { kept: true } : { annotations: server.stored });
  });
  t.after(onMarksUnsaved(() => server.told++));
  return server;
}
const markIn = (visit: ReturnType<typeof visitText>, paraIdx: number) =>
  visit.session.addMarks([{ paraIdx, start: 0, end: 5 }], { kind: 'highlight', color: '#f00', themeIds: [] }, ['Alpha beta.', 'Gamma delta.']);

test('closing a text whose marks cannot be saved tries once and tells the reader once', async (t) => {
  const server = textServer(t);
  const visit = visitText('text-1');
  await visit.session.load();
  markIn(visit, 0);
  server.refuses = true;
  await visit.leave();
  assert.deepEqual([server.saves, server.told], [1, 1]);
  server.refuses = false;
  assert.equal(await flushAllPending(), true);
  assert.equal(server.stored.length, 1);
});

test('that text opened again shows the marks, takes more, and saves them all once it can', async (t) => {
  const server = textServer(t);
  const first = visitText('text-2');
  await first.session.load();
  markIn(first, 0);
  server.refuses = true;
  await first.leave();

  const again = visitText('text-2');
  await again.session.load();
  assert.deepEqual([again.session.getState().isLoaded, again.session.getState().marks.length], [true, 1]);
  markIn(again, 1);
  again.session.undo();
  again.session.redo();
  assert.equal(again.session.getState().marks.length, 2);
  server.refuses = false;
  await again.leave();
  assert.equal(server.stored.length, 2);
});

test('a save that fails while the text is open tells the reader', async (t) => {
  const server = textServer(t);
  const visit = visitText('text-3');
  await visit.session.load();
  markIn(visit, 0);
  server.refuses = true;
  await visit.session.saver.flush();
  assert.equal(server.told, 1);
  server.refuses = false;
  await visit.leave();
});
