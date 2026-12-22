/** Run with: npx tsx --test src/utils/library.test.ts */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { continueDocument, filterDocuments, folderCounts, shelfGroups } from './library';
import type { StoredDocumentMeta } from './documentStorage';

const doc = (id: string, over: Partial<StoredDocumentMeta> = {}) =>
  ({ id, title: id, format: 'PDF', wordCount: 0, annotationCount: 0, updatedAt: '2026-01-01', progressPercent: null, ...over }) as StoredDocumentMeta;
const folder = (id: string, name = id) => ({ id, name, createdAt: '2026-01-01' });
const ids = (docs: StoredDocumentMeta[]) => docs.map((d) => d.id).join(' ');

test('search, format and sort work together and leave the input alone', () => {
  const docs = [
    doc('a', { title: 'Book 10', updatedAt: '2026-01-03', wordCount: 5 }),
    doc('b', { title: 'book 9', updatedAt: '2026-02-01', annotationCount: 4 }),
    doc('c', { title: 'Moby', format: 'EPUB', updatedAt: '2026-01-20', wordCount: 9 })
  ];
  assert.equal(ids(filterDocuments(docs, {})), 'b c a');
  assert.equal(ids(filterDocuments(docs, { sort: 'title' })), 'b a c');
  assert.equal(ids(filterDocuments(docs, { sort: 'marks' })), 'b a c');
  assert.equal(ids(filterDocuments(docs, { sort: 'words' })), 'c a b');
  assert.equal(ids(filterDocuments(docs, { query: ' BOOK ', sort: 'title' })), 'b a');
  assert.equal(ids(filterDocuments(docs, { query: 'epub' })), 'c');
  assert.equal(ids(filterDocuments(docs, { format: 'pdf', query: 'moby' })), '');
  assert.equal(ids(docs), 'a b c');
});

test('folders stand first in their own order, then the loose books; no book is lost', () => {
  const docs = [doc('1', { folderId: 'g' }), doc('2'), doc('3', { folderId: 'd' }), doc('4', { folderId: 'g' }), doc('5', { folderId: 'gone' }), doc('6', { folderId: null })];
  const groups = shelfGroups(docs, [folder('d'), folder('empty'), folder('g')]);
  assert.deepEqual(groups.map((g) => [g.folder?.id ?? null, ids(g.docs)]), [['d', '3'], ['g', '1 4'], [null, '2 5 6']]);
  // Folders that could not be read: every book is loose.
  assert.deepEqual(shelfGroups(docs, []).map((g) => g.docs.length), [6]);
  assert.deepEqual(shelfGroups([], [folder('d')]), []);
});

test('two folders with one name stay two groups', () => {
  const groups = shelfGroups([doc('1', { folderId: 'x' }), doc('2', { folderId: 'y' })], [folder('x', 'Gothic'), folder('y', 'Gothic')]);
  assert.deepEqual(groups.map((g) => g.folder?.id), ['x', 'y']);
  assert.deepEqual([...folderCounts([doc('1', { folderId: 'x' }), doc('2', { folderId: 'x' }), doc('3')])], [['x', 2]]);
});

test('continue reading is the last opened book, else the newest part-read one, else nothing', () => {
  const docs = [doc('new', { updatedAt: '2026-03-01' }), doc('half', { progressPercent: 40, updatedAt: '2026-02-01' }), doc('old', { progressPercent: 10 }), doc('done', { progressPercent: 100, updatedAt: '2026-02-20' })];
  assert.equal(continueDocument(docs, 'done')?.id, 'done');
  assert.equal(continueDocument(docs, 'deleted')?.id, 'half');
  assert.equal(continueDocument([doc('new')])?.id, undefined);
});
