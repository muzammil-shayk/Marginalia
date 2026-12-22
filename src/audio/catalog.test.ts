import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { SOUNDS, variantById } from './catalog';
import { CREDITS } from './credits';
import { loadSound } from './loader';

const all = SOUNDS.flatMap((s) => s.variants);

test('the eighteen approved sounds, grouped, with plain names', () => {
  assert.deepEqual(SOUNDS.map((s) => [s.kind, s.variants.map((v) => v.id).join()]), [
    ['rain', 'rain-1,rain-2,rain-3,rain-4'], ['fan', 'fan-1'], ['stream', 'stream-1'],
    ['white', 'white-1,white-2'], ['pink', 'pink-1,pink-2'], ['brown', 'brown-1,brown-2'],
    ['pageTurn', 'turn-1,turn-2,turn-3,turn-4,turn-5,turn-6']
  ]);
  assert.ok(SOUNDS.every((s) => s.name && s.variants.every((v) => v.name)));
});

test('every recording has its file and a credit; the noises have neither', () => {
  const recordings = all.filter((v) => v.file);
  assert.equal(recordings.length, 12);
  for (const v of recordings) assert.ok(statSync(new URL(v.file!)).size > 5000, v.id);
  assert.deepEqual(CREDITS.map((c) => c.id), recordings.map((v) => v.id));
  assert.ok(CREDITS.every((c) => c.title && c.author && c.url.startsWith('https://freesound.org/')));
});

const context = () => {
  const made: any[] = [];
  return {
    made,
    decodeAudioData: async (data: ArrayBuffer) => ({ decoded: data.byteLength }),
    createBuffer: (channels: number, length: number, rate: number) => {
      const b = { channels, length, rate, copyToChannel() {} };
      made.push(b);
      return b;
    }
  } as any;
};

test('a recording is fetched and decoded; noise is made in code and fetches nothing', async (t) => {
  const asked: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    asked.push(url);
    return new Response(new Uint8Array(8));
  });
  assert.deepEqual(await loadSound(variantById('rain-2')!, context()), { decoded: 8 });
  assert.match(asked[0], /rain-2\.mp3$/);
  const ctx = context();
  await loadSound(variantById('brown-2')!, ctx);
  assert.equal(asked.length, 1);
  assert.deepEqual([ctx.made[0].length, ctx.made[0].rate], [441000, 44100]);
});

test('a missing file is an error, not silence decoded from an error page', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('nope', { status: 404 }));
  await assert.rejects(loadSound(variantById('fan-1')!, context()), /404/);
});
