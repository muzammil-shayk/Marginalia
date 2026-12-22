import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dialogKey, pushLayer, returnFocusTarget } from './useDialogFocus';

const el = (connected: boolean, tagName = 'BUTTON') => ({ isConnected: connected, tagName }) as unknown as HTMLElement;

test('returnFocusTarget: a connected opener gets focus back', () => {
  const opener = el(true);
  assert.equal(returnFocusTarget(opener, 'x', () => el(true), () => el(true)), opener);
});

test('returnFocusTarget: a re-mounted twin (same aria-label) beats the fallback', () => {
  const twin = el(true);
  const seen: string[] = [];
  const got = returnFocusTarget(el(false), 'Write a comment on this mark', (s) => (seen.push(s), twin), () => el(true));
  assert.equal(got, twin);
  assert.deepEqual(seen, ['[aria-label="Write a comment on this mark"]']);
});

test('returnFocusTarget: no opener label or twin falls back; body is never the target', () => {
  const fb = el(true);
  assert.equal(returnFocusTarget(el(false), null, () => el(true), () => fb), fb);
  assert.equal(returnFocusTarget(el(false), 'Gone', () => null, () => fb), fb);
  assert.equal(returnFocusTarget(el(true, 'BODY'), null, () => null, () => fb), fb);
});

test('returnFocusTarget: quotes in a label are escaped for the selector', () => {
  let seen = '';
  returnFocusTarget(el(false), 'Note on "x"', (s) => ((seen = s), null));
  assert.equal(seen, '[aria-label="Note on \\"x\\""]');
});

const node = (...kids: HTMLElement[]) => {
  const self = { contains: (x: unknown) => x === self || kids.includes(x as HTMLElement) } as unknown as HTMLElement;
  return self;
};
const layer = (log: string[], name: string, opener: HTMLElement, kids: HTMLElement[] = [], top = false) => {
  const box = node(...kids);
  return { el: () => box, node: box, opener, openerLabel: null, top, key: () => log.push(name) };
};
const press = () => dialogKey({ key: 'Escape' } as KeyboardEvent);

test('dialog stack: only the topmost dialog gets the key, and it goes back down in order', () => {
  const log: string[] = [];
  const first = pushLayer(layer(log, 'a', el(true)));
  const second = pushLayer(layer(log, 'b', el(true)));
  press();
  assert.equal(second(), true, 'the closed one was on top');
  press();
  first();
  press();
  assert.deepEqual(log, ['b', 'a']);
});

test('dialog stack: the update prompt stays on top of a dialog that opens after it', () => {
  const log: string[] = [];
  const page = el(true);
  const later = el(true);
  const prompt = pushLayer(layer(log, 'prompt', page, [later], true));
  const late = layer(log, 'late', later);
  const off = pushLayer(late);
  press();
  assert.deepEqual(log, ['prompt']);
  assert.equal(late.opener, page, 'the dialog underneath returns to the page, not to the prompt');
  prompt();
  press();
  off();
  assert.deepEqual(log, ['prompt', 'late']);
});

test('dialog stack: a dialog closed from underneath hands its opener to the one above', () => {
  const page = el(true);
  const inside = el(true);
  const under = pushLayer(layer([], 'under', page, [inside]));
  const above = layer([], 'above', inside);
  const off = pushLayer(above);
  assert.equal(under(), false, 'not on top: focus stays where it is');
  assert.equal(above.opener, page);
  off();
});
