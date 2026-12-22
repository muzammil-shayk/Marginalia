import test from 'node:test';
import assert from 'node:assert/strict';
import { audioSettings } from './settings';
import { initialSettings } from '../data/mockData';

const DEFAULTS = { rain: 'rain-1', white: 'white-2', pink: 'pink-2', brown: 'brown-2', pageTurn: 'turn-1' };

test('a settings file from before sound loads with page-turn on and nothing chosen', () => {
  assert.deepEqual(audioSettings({}), { pageTurnSound: true, ambience: {}, soundVariants: DEFAULTS });
  assert.deepEqual(audioSettings(undefined), { pageTurnSound: true, ambience: {}, soundVariants: DEFAULTS });
});

test('a new installation starts with the same', () => {
  assert.equal(initialSettings.pageTurnSound, true);
  assert.deepEqual(initialSettings.ambience, {});
  assert.deepEqual(initialSettings.soundVariants, DEFAULTS);
});

test('a saved choice is kept, per mode', () => {
  const saved = { pageTurnSound: false, ambience: { normal: { kind: 'pink', volume: 0.2 }, focus: { kind: 'fan', volume: 1 } }, soundVariants: { ...DEFAULTS, rain: 'rain-3', pageTurn: 'turn-6' } };
  assert.deepEqual(audioSettings(saved), saved);
});

test('bad values are dropped or clamped, never passed on', () => {
  const got = audioSettings({
    pageTurnSound: 'no',
    ambience: { normal: { kind: 'ocean', volume: 0.5 }, focus: { kind: 'brown', volume: 7 }, extra: {} }
  });
  assert.deepEqual(got, { pageTurnSound: true, ambience: { focus: { kind: 'brown', volume: 1 } }, soundVariants: DEFAULTS });
  assert.deepEqual(audioSettings({ ambience: { normal: { kind: 'white', volume: null } } }).ambience.normal, { kind: 'white', volume: 0.4 });
  assert.deepEqual(audioSettings({ ambience: 'rain' }).ambience, {});
});

test('an unknown or mismatched variant falls back to the default of its kind', () => {
  assert.deepEqual(audioSettings({ soundVariants: { rain: 'rain-9', white: 'pink-1', pink: 'pink-1', brown: 7, pageTurn: null, extra: 'x' } }).soundVariants,
    { ...DEFAULTS, pink: 'pink-1' });
  assert.deepEqual(audioSettings({ soundVariants: 'rain-2' }).soundVariants, DEFAULTS);
});
