/**
 * Run with: npx tsx --test src/hooks/usePlainTextAnnotations.test.ts
 *
 * Leaving a text document: the pending edit is written, then a mark backup of the visit is
 * checkpointed, exactly like the PDF workspace.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTextAnnotationSession } from './textAnnotationSession';
import { finishLastVisit, flushAllPending, leaveDocument, registerUnloadFlush } from './unloadFlush';
import { closeTextSession } from './usePlainTextAnnotations';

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

test('marks a text document could not save on closing are saved by the quit flush', async () => {
  let refuses = true;
  const written: unknown[][] = [];
  const session = createTextAnnotationSession({
    load: async () => ({ annotations: [] }),
    save: async (entries) => !refuses && written.push(entries) > 0,
    delayMs: 60_000
  });
  await session.load();
  session.addMarks([{ paraIdx: 0, start: 0, end: 5 }], { kind: 'highlight', color: '#f00', themeIds: [] }, ['Alpha beta.']);
  const unregister = registerUnloadFlush(session.saver, () => ({ url: '', body: '' }));
  await closeTextSession(session, async () => true, () => leaveDocument('text-1', session.saver, unregister));
  assert.equal(await finishLastVisit('text-1'), false);
  refuses = false;
  assert.equal(await flushAllPending(), true);
  assert.equal(written.length, 1);
});
