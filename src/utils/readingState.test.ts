import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchReadingState, retryReadingState } from './documentStorage';

const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});
/** Answers each request in turn, repeating the last; returns how many were made. */
const answers = (...list: (() => Response)[]) => {
  const asked = { times: 0 };
  globalThis.fetch = async () => list[Math.min(asked.times++, list.length - 1)]();
  return asked;
};
const place = { scale: 1, page: 31, viewMode: 'single' };
const saved = () => Response.json({ readingState: place });
const nothing = () => Response.json({});
const broken = () => new Response('{}', { status: 500 });
const cut = (): Response => {
  throw new TypeError('Failed to fetch');
};

test('a book with nothing saved answers null; a request that failed answers undefined', async () => {
  answers(nothing);
  assert.equal(await fetchReadingState('a'), null);
  for (const failure of [broken, cut, () => new Response('not json')]) {
    answers(failure);
    assert.equal(await fetchReadingState('a'), undefined);
  }
});

test('a failed read is asked again until the library answers', async () => {
  const asked = answers(broken, cut, saved);
  assert.deepEqual(await retryReadingState('a', () => false, [0, 0, 0]), place);
  assert.equal(asked.times, 3);
});

test('nothing saved is an answer: it is not asked again', async () => {
  const asked = answers(nothing);
  assert.equal(await retryReadingState('a', () => false, [0, 0]), null);
  assert.equal(asked.times, 1);
});

test('it gives up after the last wait, and at once when the book is closed', async () => {
  const asked = answers(broken);
  assert.equal(await retryReadingState('a', () => false, [0, 0]), undefined);
  assert.equal(asked.times, 3);
  asked.times = 0;
  assert.equal(await retryReadingState('a', () => true, [0, 0]), undefined);
  assert.equal(asked.times, 1);
});
