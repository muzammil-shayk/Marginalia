import test from 'node:test';
import assert from 'node:assert/strict';
import { createReadingAudio, type AudioCtx } from './engine';
import type { Variant } from './catalog';

/** Records what the engine asks of Web Audio. Loads resolve at once unless held. */
function fake() {
  const sources: any[] = [];
  const loads: string[] = [];
  const held = new Map<string, { resolve: () => void; reject: () => void }>();
  const holding = new Set<string>();
  const log = { contexts: 0, suspends: 0, resumes: 0 };
  const ctx = {
    currentTime: 0,
    destination: {},
    createBufferSource() {
      const s: any = {
        buffer: null, loop: false, loopStart: 0, loopEnd: 0, playbackRate: { value: 1 }, onended: null,
        startedAt: null, offset: undefined, stoppedAt: null, gain: null, disconnected: false,
        connect(g: any) { s.gain = g.gain; },
        disconnect() { s.disconnected = true; },
        start(t = 0, offset?: number) { s.startedAt = t; s.offset = offset; },
        stop(t = 0) { s.stoppedAt = t; }
      };
      sources.push(s);
      return s;
    },
    createGain() {
      // As in a real context: scheduling does not change `value` until audio has rendered.
      const gain = {
        value: 1,
        ramps: [] as [number, number][],
        from: [] as number[],
        cancelScheduledValues() {},
        setValueAtTime(v: number) { gain.from.push(v); },
        linearRampToValueAtTime(v: number, t: number) { gain.ramps.push([v, t]); }
      };
      return { gain, connect() {}, disconnect() {} };
    },
    resume: async () => { log.resumes++; },
    suspend: async () => { log.suspends++; }
  };
  let clock = 0;
  const audio = createReadingAudio({
    createContext: () => { log.contexts++; return ctx as unknown as AudioCtx; },
    now: () => clock,
    loadSound: (v: Variant) => {
      loads.push(v.id);
      const buffer = { id: v.id } as unknown as AudioBuffer;
      if (!holding.has(v.id)) return Promise.resolve(buffer);
      return new Promise<AudioBuffer>((resolve, reject) => {
        held.set(v.id, { resolve: () => resolve(buffer), reject: () => reject(new Error('gone')) });
      });
    }
  });
  const settle = () => new Promise<void>((r) => setImmediate(r));
  /** Sources started and not told to stop. */
  const sounding = () => sources.filter((s) => s.stoppedAt === null).map((s) => s.buffer.id);
  return {
    audio, ctx, sources, loads, log, sounding, settle,
    hold: (...ids: string[]) => ids.forEach((id) => holding.add(id)),
    release: async (id: string, how: 'resolve' | 'reject' = 'resolve') => { held.get(id)![how](); await settle(); },
    tick: (ms: number) => { clock += ms; }
  };
}
const end = (s: any) => s.onended?.();

test('nothing sounds, loads or is created until the reader presses play', async () => {
  const f = fake();
  f.audio.load({ pageTurnSound: true, ambience: { normal: { kind: 'rain', volume: 1 }, focus: { kind: 'pink', volume: 1 } } });
  f.audio.setMode('focus');
  f.audio.setVolume(0.7);
  f.audio.setVariant('rain', 'rain-3');
  f.audio.setVariant('pageTurn', 'turn-2');
  f.audio.setMode('normal');
  f.audio.stop();
  await f.settle();
  assert.equal(f.log.contexts, 0);
  assert.deepEqual(f.loads, []);
  assert.equal(f.audio.getState().playing, null);
});

test('play loads the chosen variant, loops it inside its padding and fades in over 300 ms', async () => {
  const f = fake();
  f.hold('rain-1');
  f.audio.start('rain');
  assert.equal(f.audio.getState().loading, 'rain');
  assert.equal(f.audio.getState().playing, null);
  await f.release('rain-1');
  const [s] = f.sources;
  assert.deepEqual([s.loop, s.loopStart, s.loopEnd, s.offset], [true, 0.5, 48.5, 0.5]);
  assert.equal(s.gain.from.at(-1), 0, 'up from silence');
  assert.deepEqual(s.gain.ramps, [[0.4, 0.3]]);
  assert.deepEqual([f.audio.getState().playing, f.audio.getState().loading], ['rain', null]);
});

test('noise loops the whole buffer', async () => {
  const f = fake();
  f.audio.start('brown');
  await f.settle();
  assert.deepEqual([f.sources[0].loop, f.sources[0].loopStart, f.sources[0].loopEnd, f.sources[0].offset], [true, 0, 0, 0]);
});

test('stop fades out, then frees the source and suspends the context', async () => {
  const f = fake();
  f.audio.start('white');
  await f.settle();
  f.ctx.currentTime = 5;
  f.audio.stop();
  const [s] = f.sources;
  assert.deepEqual(s.gain.ramps.at(-1), [0, 5.3]);
  assert.ok(s.stoppedAt >= 5.3, 'not cut before the fade ends');
  assert.equal(f.log.suspends, 0, 'still fading');
  end(s);
  assert.equal(s.disconnected, true);
  assert.equal(f.log.suspends, 1);
  assert.equal(f.audio.getState().playing, null);
  assert.deepEqual(f.audio.getState().ambience.normal, { kind: 'white', volume: 0.4 }, 'choice kept');
});

test('stop while a sound is still loading: it never starts, and the context sleeps', async () => {
  const f = fake();
  f.hold('fan-1');
  f.audio.start('fan');
  f.audio.stop();
  await f.release('fan-1');
  assert.equal(f.sources.length, 0);
  assert.equal(f.audio.getState().loading, null);
  assert.equal(f.log.suspends, 1);
});

test('changing the sound crosses over; pressing play twice does not stack', async () => {
  const f = fake();
  f.audio.start('white');
  f.audio.start('white');
  await f.settle();
  f.audio.start('white');
  await f.settle();
  assert.equal(f.sources.length, 1);
  assert.deepEqual(f.loads, ['white-2']);
  f.audio.start('pink');
  await f.settle();
  assert.deepEqual(f.sounding(), ['pink-2']);
  assert.deepEqual(f.sources[0].gain.ramps.at(-1), [0, 0.3]);
  f.hold('fan-1');
  f.audio.start('fan');
  const before = f.log.resumes;
  await f.release('fan-1');
  assert.ok(f.log.resumes > before, 'woken again: the context may have slept while loading');
  end(f.sources[0]);
  assert.equal(f.log.suspends, 0, 'the new sound is still playing');
});

test('quick choices: only the last asked for ever plays', async () => {
  const f = fake();
  f.hold('rain-1', 'fan-1', 'stream-1');
  f.audio.start('rain');
  f.audio.start('fan');
  f.audio.start('stream');
  await f.release('stream-1');
  await f.release('rain-1');
  await f.release('fan-1');
  assert.deepEqual(f.sounding(), ['stream-1']);
  assert.equal(f.sources.length, 1);
  assert.equal(f.audio.getState().playing, 'stream');
});

test('going back to what is playing cancels the one still loading', async () => {
  const f = fake();
  f.audio.start('pink');
  await f.settle();
  f.hold('rain-1');
  f.audio.start('rain');
  f.audio.start('pink');
  await f.release('rain-1');
  assert.deepEqual(f.sounding(), ['pink-2']);
  assert.deepEqual([f.audio.getState().playing, f.audio.getState().loading], ['pink', null]);
  assert.equal(f.audio.getState().ambience.normal!.kind, 'pink');
});

test('changing the variant of what plays crosses over; of another kind, only remembers', async () => {
  const f = fake();
  f.audio.start('rain');
  await f.settle();
  f.audio.setVariant('brown', 'brown-2');
  f.audio.setVariant('rain', 'rain-4');
  await f.settle();
  assert.deepEqual(f.loads, ['rain-1', 'rain-4']);
  assert.deepEqual(f.sounding(), ['rain-4']);
  assert.deepEqual(f.sources[0].gain.ramps.at(-1), [0, 0.3]);
  assert.equal(f.audio.getState().soundVariants.brown, 'brown-2');
  f.audio.setVariant('rain', 'pink-1');
  assert.equal(f.audio.getState().soundVariants.rain, 'rain-4', 'not a rain');
});

test('volume is clamped, applied to what plays, and kept for the mode', async () => {
  const f = fake();
  f.audio.start('rain');
  await f.settle();
  f.audio.setVolume(3);
  assert.equal(f.sources[0].gain.ramps.at(-1)[0], 1);
  f.audio.setVolume(NaN);
  assert.deepEqual(f.audio.getState().ambience.normal, { kind: 'rain', volume: 1 });
});

test('each mode remembers its own choice and volume', async () => {
  const f = fake();
  f.audio.start('pink');
  f.audio.setVolume(0.2);
  f.audio.setMode('focus');
  f.audio.start('rain');
  f.audio.setVolume(0.8);
  await f.settle();
  f.audio.setMode('normal');
  await f.settle();
  assert.equal(f.audio.getState().playing, 'pink', 'follows the mode while playing');
  assert.equal(f.sources.at(-1).gain.ramps.at(-1)[0], 0.2);
  assert.deepEqual(f.audio.getState().ambience, { normal: { kind: 'pink', volume: 0.2 }, focus: { kind: 'rain', volume: 0.8 } });
});

test('a mode with no choice yet keeps what is playing', async () => {
  const f = fake();
  f.audio.start('brown');
  await f.settle();
  f.audio.setMode('focus');
  await f.settle();
  assert.equal(f.audio.getState().playing, 'brown');
  assert.equal(f.sources.length, 1);
});

test('a mode with no volume of its own goes on at the other mode\'s, never louder', async () => {
  const f = fake();
  f.audio.start('brown');
  f.audio.setVolume(0.1);
  f.audio.setMode('focus');
  f.audio.start('fan');
  await f.settle();
  assert.equal(f.sources.at(-1).gain.ramps.at(-1)[0], 0.1);
  assert.deepEqual(f.audio.getState().ambience.focus, { kind: 'fan', volume: 0.1 });
});

test('a failed load says so and crashes nothing; the old sound goes on; a retry works', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const f = fake();
  f.audio.start('pink');
  await f.settle();
  f.hold('rain-1');
  f.audio.start('rain');
  await f.release('rain-1', 'reject');
  assert.deepEqual(f.audio.getState().failed, { kind: 'rain', id: 'rain-1' });
  assert.deepEqual([f.audio.getState().playing, f.audio.getState().loading], ['pink', null]);
  assert.deepEqual(f.sounding(), ['pink-2']);
  f.audio.start('rain');
  assert.equal(f.audio.getState().failed, null);
  await f.release('rain-1');
  assert.deepEqual(f.sounding(), ['rain-1']);
});

test('a failed load with nothing else playing lets the context sleep', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const f = fake();
  f.hold('fan-1');
  f.audio.start('fan');
  await f.release('fan-1', 'reject');
  assert.equal(f.audio.getState().playing, null);
  assert.equal(f.log.suspends, 1);
});

test('preview plays a short try that stops by itself and remembers nothing', async () => {
  const f = fake();
  const before = f.audio.getState();
  f.audio.preview('rain', 'rain-2');
  assert.deepEqual(f.audio.getState().preview, { kind: 'rain', id: 'rain-2' });
  await f.settle();
  const [s] = f.sources;
  assert.equal(s.offset, 0.5);
  assert.equal(s.stoppedAt, 4, 'stop is scheduled at the start');
  assert.deepEqual(s.gain.ramps, [[0.4, 0.3], [0, 4]]);
  end(s);
  assert.deepEqual(f.audio.getState(), before);
  assert.equal(f.log.suspends, 1);
});

test('preview over a background lowers it, then brings it back', async () => {
  const f = fake();
  f.audio.start('pink');
  await f.settle();
  f.audio.preview('rain', 'rain-3');
  await f.settle();
  const [bg, p] = f.sources;
  assert.equal(bg.gain.ramps.at(-1)[0], 0);
  assert.equal(f.audio.getState().playing, 'pink');
  end(p);
  assert.equal(bg.gain.ramps.at(-1)[0], 0.4);
  assert.equal(f.audio.getState().preview, null);
});

test('quick previews: one at a time, the last one', async () => {
  const f = fake();
  f.hold('rain-1', 'rain-2');
  f.audio.preview('rain', 'rain-1');
  f.audio.preview('rain', 'rain-2');
  await f.release('rain-2');
  await f.release('rain-1');
  assert.equal(f.sources.length, 1);
  f.audio.preview('rain', 'rain-3');
  await f.settle();
  assert.ok(f.sources[0].stoppedAt < 1, 'the earlier try is cut short');
  end(f.sources[0]);
  assert.deepEqual(f.audio.getState().preview, { kind: 'rain', id: 'rain-3' });
});

test('play, stop or volume end a preview', async () => {
  for (const act of ['start', 'stop', 'setVolume'] as const) {
    const f = fake();
    f.audio.preview('fan', 'fan-1');
    await f.settle();
    if (act === 'start') f.audio.start('pink');
    else if (act === 'stop') f.audio.stop();
    else f.audio.setVolume(0.5);
    assert.equal(f.audio.getState().preview, null, act);
    assert.ok(f.sources[0].stoppedAt < 1, act);
  }
});

test('a failed preview restores the background and says so', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const f = fake();
  f.audio.start('pink');
  await f.settle();
  f.hold('rain-4');
  f.audio.preview('rain', 'rain-4');
  await f.release('rain-4', 'reject');
  assert.equal(f.sources[0].gain.ramps.at(-1)[0], 0.4);
  assert.equal(f.audio.getState().preview, null);
  assert.deepEqual(f.audio.getState().failed, { kind: 'rain', id: 'rain-4' });
});

test('page-turn preview plays once, over the background, even with turn sound off', async () => {
  const f = fake();
  f.audio.setPageTurnSound(false);
  f.audio.start('pink');
  await f.settle();
  const ramps = f.sources[0].gain.ramps.length;
  f.audio.preview('pageTurn', 'turn-3');
  await f.settle();
  assert.equal(f.sources[1].loop, false);
  assert.equal(f.sources[1].buffer.id, 'turn-3');
  assert.equal(f.sources[0].gain.ramps.length, ramps, 'background untouched');
  end(f.sources[1]);
  assert.equal(f.audio.getState().preview, null);
});

test('page turn plays the chosen one once, loading it only the first time', async () => {
  const f = fake();
  f.audio.setVariant('pageTurn', 'turn-5');
  f.audio.playPageTurn();
  await f.settle();
  const [s] = f.sources;
  assert.deepEqual([s.loop, s.buffer.id], [false, 'turn-5']);
  assert.ok(s.playbackRate.value >= 0.93 && s.playbackRate.value <= 1.07);
  end(s);
  assert.equal(f.log.suspends, 1);
  f.tick(1000);
  f.audio.playPageTurn();
  assert.equal(f.sources.length, 2, 'no wait once loaded');
  assert.deepEqual(f.loads, ['turn-5']);
  f.audio.setVariant('pageTurn', 'turn-6');
  f.tick(1000);
  f.audio.playPageTurn();
  await f.settle();
  assert.equal(f.sources[2].buffer.id, 'turn-6');
});

test('a failed page turn is reported and tried again next time', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const f = fake();
  f.hold('turn-1');
  f.audio.playPageTurn();
  await f.release('turn-1', 'reject');
  assert.deepEqual(f.audio.getState().failed, { kind: 'pageTurn', id: 'turn-1' });
  f.tick(1000);
  f.audio.playPageTurn();
  await f.release('turn-1');
  assert.equal(f.sources.length, 1);
});

test('page turn respects its own setting', async () => {
  const f = fake();
  f.audio.setPageTurnSound(false);
  f.audio.playPageTurn();
  await f.settle();
  assert.equal(f.log.contexts, 0);
  assert.equal(f.audio.getState().pageTurnSound, false);
});

test('fast repeated turns are quieter, and never pile up', async () => {
  const f = fake();
  f.audio.playPageTurn();
  await f.settle();
  f.tick(50);
  f.audio.playPageTurn();
  assert.equal(f.sources.length, 1, 'too close to the last one');
  f.tick(200);
  f.audio.playPageTurn();
  assert.ok(f.sources[1].gain.value < f.sources[0].gain.value);
  f.tick(1000);
  f.audio.playPageTurn();
  assert.equal(f.sources[2].gain.value, f.sources[0].gain.value);
});

test('subscribers hear changes until they leave; loading the same prefs is silent', async () => {
  const f = fake();
  const seen: (string | null)[] = [];
  const leave = f.audio.subscribe((s) => seen.push(s.playing));
  f.audio.start('white');
  await f.settle();
  const count = seen.length;
  f.audio.load({ pageTurnSound: true, ambience: { normal: { kind: 'white', volume: 0.4 } } });
  assert.equal(seen.length, count);
  f.audio.stop();
  assert.equal(seen.at(-1), null);
  leave();
  f.audio.start('pink');
  assert.equal(seen.length, count + 1);
});

test('a machine with no audio leaves the app working', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const audio = createReadingAudio({ createContext: () => { throw new Error('no device'); } });
  audio.start('rain');
  audio.preview('rain', 'rain-2');
  audio.playPageTurn();
  assert.deepEqual([audio.getState().playing, audio.getState().loading, audio.getState().preview], [null, null, null]);
  assert.deepEqual(audio.getState().failed, { kind: 'rain', id: 'rain-2' }, 'and says so');
});

test('a background that arrives during a preview ends the preview, so two never play', async () => {
  const f = fake();
  f.hold('rain-1');
  f.audio.start('rain');
  f.audio.preview('fan', 'fan-1');
  await f.settle();
  await f.release('rain-1');
  assert.deepEqual(f.sounding(), ['rain-1']);
  assert.equal(f.audio.getState().preview, null);
});

test('nothing may be saved until the stored choices are loaded', () => {
  const f = fake();
  f.audio.setVolume(0.9);
  assert.equal(f.audio.isLoaded(), false);
  const saved: unknown[] = [];
  f.audio.subscribe((s) => f.audio.isLoaded() && saved.push(s.ambience));
  f.audio.load({ ambience: { normal: { kind: 'fan', volume: 0.2 } } });
  assert.deepEqual(saved, [{ normal: { kind: 'fan', volume: 0.2 } }]);
});

test('setting the volume before any sound is chosen marks none as last played', () => {
  const f = fake();
  f.audio.setVolume(0.7);
  assert.deepEqual(f.audio.getState().ambience, { normal: { volume: 0.7 } });
});

test('picking another version during a try switches the try at once, even while loading', async () => {
  const f = fake();
  f.audio.setVariant('rain', 'rain-2');
  await f.settle();
  assert.deepEqual(f.loads, [], 'not being tried: nothing starts');

  f.audio.preview('rain', 'rain-2');
  await f.settle();
  f.audio.setVariant('fan', 'fan-1');
  assert.deepEqual(f.loads, ['rain-2'], 'another sound: the try is left alone');
  f.audio.setVariant('rain', 'rain-3');
  assert.deepEqual(f.audio.getState().preview, { kind: 'rain', id: 'rain-3' });
  assert.deepEqual(f.sounding(), [], 'the old one stops without waiting for the new one');
  await f.settle();
  assert.deepEqual(f.sources.map((s) => s.buffer.id), ['rain-2', 'rain-3']);

  f.hold('rain-4', 'rain-1');
  f.audio.setVariant('rain', 'rain-4');
  f.audio.setVariant('rain', 'rain-1');
  await f.release('rain-1');
  await f.release('rain-4');
  assert.deepEqual(f.sources.map((s) => s.buffer.id), ['rain-2', 'rain-3', 'rain-1']);
  assert.deepEqual(f.audio.getState().preview, { kind: 'rain', id: 'rain-1' });
});
