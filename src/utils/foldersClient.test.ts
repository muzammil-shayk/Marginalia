/**
 * Run with: npx tsx --test src/utils/foldersClient.test.ts
 *
 * Client calls for folders. A list that could not be read answers null (not "no folders"), and a
 * name the store refuses comes back with the reason to show.
 */

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createFolder, deleteFolder, fetchFolders, moveDocumentToFolder, renameFolder, restoreFolder } from './documentStorage';

const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));
const calls: { url: string; method?: string; body?: unknown }[] = [];
function fakeFetch(status: number, body: unknown) {
  calls.length = 0;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method, body: init?.body && JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
}
const down = () => (globalThis.fetch = (async () => { throw new Error('down'); }) as typeof fetch);
const folder = { id: 'f1', name: 'Gothic', createdAt: '2026-12-22T10:00:00.000Z' };

test('fetchFolders answers the list, or null when it could not be read', async () => {
  fakeFetch(200, { folders: [folder] });
  assert.deepEqual(await fetchFolders(), [folder]);
  assert.equal(calls[0].url, '/api/folders');
  fakeFetch(500, { error: 'x' });
  assert.equal(await fetchFolders(), null);
  down();
  assert.equal(await fetchFolders(), null);
});

test('createFolder and renameFolder answer the folder, or the reason it was refused', async () => {
  fakeFetch(200, folder);
  assert.deepEqual(await createFolder('Gothic'), folder);
  assert.deepEqual(calls[0], { url: '/api/folders', method: 'POST', body: { name: 'Gothic' } });
  assert.deepEqual(await renameFolder('f1', 'Horror'), folder);
  assert.deepEqual(calls[1], { url: '/api/folders/f1', method: 'PATCH', body: { name: 'Horror' } });
  fakeFetch(409, { error: 'You already have a folder called “Gothic”.' });
  assert.deepEqual(await createFolder('Gothic'), { error: 'You already have a folder called “Gothic”.' });
  assert.deepEqual(await renameFolder('f1', 'Gothic'), { error: 'You already have a folder called “Gothic”.' });
  down();
  assert.deepEqual(await createFolder('Gothic'), { error: 'The folder could not be saved on this device.' });
});

test('a saved folder whose answer cannot be read is an error, never a folder without an id', async () => {
  const failed = { error: 'The folder could not be saved on this device.' };
  for (const text of ['<html>', '', 'null', '{}', '{"id":7}']) {
    globalThis.fetch = (async () => new Response(text, { status: 200 })) as typeof fetch;
    assert.deepEqual(await createFolder('Gothic'), failed, text);
    assert.deepEqual(await renameFolder('f1', 'Gothic'), failed, text);
  }
});

test('deleteFolder answers whether it went; restoreFolder brings the folder back', async () => {
  fakeFetch(200, { deleted: true });
  assert.equal(await deleteFolder('f1'), true);
  assert.deepEqual(calls[0], { url: '/api/folders/f1', method: 'DELETE', body: undefined });
  fakeFetch(200, folder);
  assert.deepEqual(await restoreFolder('f1'), folder);
  assert.deepEqual(calls[0], { url: '/api/folders/f1/restore', method: 'POST', body: undefined });
  fakeFetch(404, { error: 'That folder no longer exists.' });
  assert.equal(await deleteFolder('f1'), false);
  assert.equal(await restoreFolder('f1'), null);
  down();
  assert.equal(await deleteFolder('f1'), false);
  assert.equal(await restoreFolder('f1'), null);
});

test('moveDocumentToFolder sends the folder, or null for the loose shelf, and answers the updated document', async () => {
  fakeFetch(200, { id: 'd1', folderId: 'f1' });
  assert.deepEqual(await moveDocumentToFolder('d1', 'f1'), { id: 'd1', folderId: 'f1' });
  assert.deepEqual(calls[0], { url: '/api/documents/d1', method: 'PATCH', body: { folderId: 'f1' } });
  await moveDocumentToFolder('d1', null);
  assert.deepEqual(calls[1].body, { folderId: null });
  fakeFetch(404, { error: 'That folder no longer exists.' });
  assert.equal(await moveDocumentToFolder('d1', 'f1'), null);
  down();
  assert.equal(await moveDocumentToFolder('d1', 'f1'), null);
});
