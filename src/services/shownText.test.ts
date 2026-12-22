/**
 * Run with: npx tsx --test src/services/shownText.test.ts
 *
 * Library search and motif tracing over the real server app, on a temp store with made-up PDFs:
 * words under a black-out are neither found nor quoted, the same words elsewhere still are.
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { PDFDocument, StandardFonts, type PDFFont } from 'pdf-lib';

let base = '';
let root = '';
let close: () => void = () => {};
let store: typeof import('./documentStore');
let shown: typeof import('./shownText');

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-shown-text-'));
  process.env.MARGINALIA_EMBEDDED = '1';
  process.env.NODE_ENV = 'production';
  const server = await import('../../server');
  store = await import('./documentStore');
  shown = await import('./shownText');
  store.setStoreDirectory(root);
  const listening = server.app.listen(0, '127.0.0.1');
  await new Promise((r) => listening.once('listening', r));
  base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}/api`;
  close = () => listening.close();
});

after(async () => {
  close();
  await fs.rm(root, { recursive: true, force: true });
});

const W = 400;
const H = 500;
const SIZE = 14;
const Y = 100;
const LINES = ['The quiet garden hides a crimson letter under stones.', '', 'Nobody found the crimson letter again, though Mercury rose.'];
let font: PDFFont;

/** A stored PDF of one line per page (an empty line is a page with no text), filed as an import files it. */
async function book(title: string, lines = LINES): Promise<string> {
  const pdf = await PDFDocument.create();
  font = await pdf.embedFont(StandardFonts.TimesRoman);
  for (const l of lines) {
    const page = pdf.addPage([W, H]);
    if (l) page.drawText(l, { x: 20, y: H - Y, size: SIZE, font });
  }
  const meta = await store.saveDocument({ title, text: lines.filter(Boolean).join('\n\n'), format: 'PDF', filename: `${title}.pdf` });
  await store.attachOriginal(meta.id, Buffer.from(await pdf.save()), `${title}.pdf`);
  return meta.id;
}

/** Where `words` sit on their line, in page fractions, as a selection of them would be. */
function place(l: string, words: string) {
  const x = 20 + font.widthOfTextAtSize(l.slice(0, l.indexOf(words)), SIZE);
  return { x: x / W, y: (Y - 11) / H, w: font.widthOfTextAtSize(words, SIZE) / W, h: SIZE / H };
}
const box = (page: number, words: string, extra: object = { blackout: true }) => ({ id: `b${page}`, page, kind: 'rect', filled: true, color: '#000000', box: place(LINES[page - 1], words), ...extra });
const mark = (id: string, annotations: { id: string }[]) => store.updateDocument(id, { annotations });

type Hit = { kind: string; id: string; snippet: string; matches: number };
const search = async (q: string, id: string): Promise<Hit[]> =>
  ((await (await fetch(`${base}/documents/search?q=${encodeURIComponent(q)}`)).json()).results as Hit[]).filter((r) => r.id === id);
const trace = async (term: string, id: string) =>
  (await (await fetch(`${base}/motifs/trace`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ terms: [term], docIds: [id] }) })).json()).results as { hits: { paragraphIndex: number; snippet: string }[] }[];

test('blacked-out words are not found, the same words elsewhere are, and removing it brings them back', async () => {
  const id = await book('Search');
  assert.equal((await search('crimson letter', id))[0].matches, 2);
  await mark(id, [box(1, 'crimson letter')]);
  const [hit] = await search('crimson letter', id);
  assert.equal(hit.matches, 1);
  assert.match(hit.snippet, /Nobody found the crimson letter/);
  await mark(id, [box(1, 'crimson letter'), box(3, 'crimson letter')]);
  assert.deepEqual(await search('crimson', id), []);
  await mark(id, []);
  assert.equal((await search('crimson letter', id))[0].matches, 2);
});

test('a phrase running over the edge of a black-out is not found; the words beside it are, without the hidden ones', async () => {
  const id = await book('Edge');
  await mark(id, [box(1, 'crimson letter')]);
  assert.deepEqual(await search('hides a crimson', id), []);
  assert.deepEqual(await search('letter under stones', id), []);
  const [hit] = await search('quiet garden', id);
  assert.match(hit.snippet, /The quiet garden hides a \[hidden\] under stones/);
});

test('a title match quotes the opening without the hidden words', async () => {
  const id = await book('Zephyrine');
  await mark(id, [box(1, 'crimson letter')]);
  const [hit] = await search('zephyrine', id);
  assert.match(hit.snippet, /hides a \[hidden\] under/);
});

test('a freehand black-out and a Mask box from before 2.9.0 hide their words too', async () => {
  const id = await book('Freehand');
  const at = place(LINES[2], 'Mercury');
  const y = at.y + at.h / 2;
  await mark(id, [{ id: 'p', page: 3, kind: 'ink', blackout: true, color: '#000000', weight: 0.03, points: [{ x: at.x, y }, { x: at.x + at.w, y }] } as { id: string }]);
  assert.deepEqual(await search('mercury', id), []);
  assert.equal((await search('nobody found', id)).length, 1);
  await mark(id, [box(3, 'Mercury', {})]);
  assert.deepEqual(await search('mercury', id), []);
});

test('a page added in front moves the black-out with its page, not onto other words', async () => {
  const id = await book('Pages');
  await mark(id, [box(3, 'crimson letter')]);
  const { insertBlankPages } = await import('./pdfPages');
  await store.editPdfPages(id, (input) => insertBlankPages(input, { placement: 'before', anchorPage: 1, height: 'full' }));
  const [hit] = await search('crimson letter', id);
  assert.equal(hit.matches, 1);
  assert.match(hit.snippet, /The quiet garden hides a crimson letter/);
});

test('a motif is traced without the hidden words', async () => {
  const id = await book('Motif');
  await mark(id, [box(1, 'crimson letter')]);
  const [result] = await trace('crimson', id);
  assert.deepEqual(result.hits.map((h) => h.paragraphIndex), [1]);
  assert.match((await trace('garden', id))[0].hits[0].snippet, /hides a \[hidden\] under/);
});

test('a PDF that cannot be read shows none of its text while it holds a black-out', async () => {
  const meta = await store.saveDocument({ title: 'Broken', text: 'The amber word.', format: 'PDF', filename: 'broken.pdf' });
  await store.attachOriginal(meta.id, Buffer.from('not a pdf'), 'broken.pdf');
  assert.equal((await search('amber', meta.id)).length, 1);
  await mark(meta.id, [box(1, 'garden')]);
  assert.deepEqual(await search('amber', meta.id), []);
});

test('the PDF is read once, not on every search', async () => {
  const id = await book('Once');
  await mark(id, [box(1, 'crimson letter')]);
  const doc = (await store.getDocument(id))!;
  const first = await shown.shownText(doc);
  let reads = 0;
  const again = await shown.shownText(doc, async () => {
    reads++;
    return null;
  });
  assert.equal(reads, 0);
  assert.equal(again, first);
});
