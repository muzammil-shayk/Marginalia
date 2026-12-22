/**
 * The app's sound: a background for reading and the turn of a page.
 *
 * Nothing exists until the reader acts: the one AudioContext is made on the first play, preview or
 * page turn, and sleeps whenever nothing is sounding. Loading preferences never starts anything.
 * A sound is fetched (or computed) when first asked for, and only what plays stays in memory.
 *
 * For the interface: `load(settings)` when settings arrive, `subscribe` to save `ambience`,
 * `soundVariants` and `pageTurnSound` back into them, `setMode` as focus mode comes and goes,
 * `stop()` when the book closes (and when the library is switched). A hidden window keeps playing.
 */
import type { AmbientSound, ReadingMode, UserSettings, VariantKind } from '../types';
import { LOOP_PAD, variantById, type SoundGroup, type Variant } from './catalog';
import { loadSound as load, type LoadContext } from './loader';
import { audioSettings, clampVolume, DEFAULT_VARIANTS, volumeOf, type AudioPrefs } from './settings';

export type AudioCtx = LoadContext & Pick<AudioContext, 'currentTime' | 'destination' | 'createBufferSource' | 'createGain' | 'resume' | 'suspend'>;

export interface AudioState extends AudioPrefs {
  /** The background that is sounding. */
  playing: AmbientSound | null;
  /** The background asked for and not ready yet. */
  loading: AmbientSound | null;
  preview: { kind: SoundGroup; id: string } | null;
  /** The last sound that would not load; cleared by the next play or preview. */
  failed: { kind: SoundGroup; id: string } | null;
  mode: ReadingMode;
}

const FADE = 0.3;
const PREVIEW_SECONDS = 4;
/** The default background volume, so the two sit as they did on the listening page. */
const TURN_LEVEL = 0.4;
/** Turns closer than the first are silent; closer than the second, quieter (a held arrow key). */
const TURN_SKIP_MS = 120;
const TURN_QUIET_MS = 500;

export function createReadingAudio({
  createContext = (): AudioCtx => new AudioContext(),
  now = () => performance.now(),
  loadSound = load as (variant: Variant, context: AudioCtx) => Promise<AudioBuffer>
} = {}) {
  let ctx: AudioCtx | null = null;
  let sounding = 0;
  let voice: { id: string; kind: AmbientSound; source: AudioBufferSourceNode; gain: AudioParam } | null = null;
  // Each request is its own object: a load that finishes after being replaced is dropped.
  let wanted: { id: string; kind: AmbientSound } | null = null;
  let tryout: { source?: AudioBufferSourceNode; gain?: AudioParam } | null = null;
  let turn: { id: string; buffer?: AudioBuffer } | null = null;
  let lastTurn = -Infinity;
  let state: AudioState = {
    playing: null, loading: null, preview: null, failed: null, mode: 'normal',
    pageTurnSound: true, ambience: {}, soundVariants: { ...DEFAULT_VARIANTS }
  };
  const listeners = new Set<(state: AudioState) => void>();
  let loaded = false;

  const set = (change: Partial<AudioState>) => {
    const next = { ...state, ...change };
    if (JSON.stringify(next) === JSON.stringify(state)) return;
    state = next;
    listeners.forEach((listener) => listener(state));
  };
  const volumeNow = () => volumeOf(state.ambience, state.mode);
  const choose = (kind: AmbientSound | undefined, volume: number) => ({ ...state.ambience, [state.mode]: { ...(kind && { kind }), volume } });
  const variantOf = (kind: SoundGroup) => variantById(state.soundVariants[kind as VariantKind] ?? `${kind}-1`)!;

  /** The context, awake; null on a machine that cannot make one. */
  const wake = (): AudioCtx | null => {
    try {
      ctx ??= createContext();
    } catch (error) {
      console.warn('[Marginalia] No audio:', error);
      return null;
    }
    void ctx.resume().catch(() => {});
    return ctx;
  };
  const rest = () => {
    if (sounding === 0) void ctx?.suspend().catch(() => {});
  };

  const ramp = (gain: AudioParam, to: number, seconds: number) => {
    const t = ctx!.currentTime;
    const from = gain.value;
    gain.cancelScheduledValues(t);
    gain.setValueAtTime(from, t);
    gain.linearRampToValueAtTime(to, t + seconds);
  };
  const fade = (source: AudioBufferSourceNode, gain: AudioParam) => {
    ramp(gain, 0, FADE);
    source.stop(ctx!.currentTime + FADE + 0.02);
  };

  /** A started source for `variant`; a background loops and begins silent. */
  const begin = (variant: Variant, buffer: AudioBuffer, level: number, ended?: () => void) => {
    const context = ctx!;
    void context.resume().catch(() => {});
    const node = context.createBufferSource();
    const out = context.createGain();
    node.buffer = buffer;
    node.connect(out);
    out.connect(context.destination);
    // The setter, not setValueAtTime: ramp() reads `value` before anything has rendered.
    out.gain.value = level;
    sounding++;
    node.onended = () => {
      node.disconnect();
      out.disconnect();
      sounding--;
      ended?.();
      rest();
    };
    let offset = 0;
    if (variant.kind !== 'pageTurn') {
      node.loop = true;
      if (variant.loopSeconds) {
        offset = node.loopStart = LOOP_PAD;
        node.loopEnd = LOOP_PAD + variant.loopSeconds;
      }
    }
    node.start(context.currentTime, offset);
    return { source: node, gain: out.gain };
  };

  const report = (variant: Variant, error: unknown) => {
    console.warn('[Marginalia] Sound did not load:', variant.id, error);
    set({ failed: { kind: variant.kind, id: variant.id } });
    rest();
  };

  const cancelPreview = () => {
    if (!tryout) return;
    const { source, gain } = tryout;
    tryout = null;
    if (source) fade(source, gain!);
    if (voice) ramp(voice.gain, volumeNow(), FADE);
    set({ preview: null });
  };

  const fadeOut = () => {
    if (voice) fade(voice.source, voice.gain);
    voice = null;
  };

  /** Plays `kind`, in its chosen version, at the current mode's volume. Only ever called for the reader. */
  const start = (kind: AmbientSound) => {
    const context = wake();
    const variant = variantOf(kind);
    if (!context) return set({ failed: { kind, id: variant.id } });
    cancelPreview();
    const volume = volumeNow();
    set({ ambience: choose(kind, volume), failed: null });
    if (voice?.id === variant.id) {
      wanted = null;
      ramp(voice.gain, volume, FADE);
      set({ loading: null });
      return;
    }
    if (wanted?.id === variant.id) return;
    const mine = (wanted = { id: variant.id, kind });
    set({ loading: kind });
    loadSound(variant, context).then(
      (buffer) => {
        if (wanted !== mine) return rest();
        wanted = null;
        cancelPreview();
        fadeOut();
        const made = begin(variant, buffer, 0);
        ramp(made.gain, volumeNow(), FADE);
        voice = { id: variant.id, kind, ...made };
        set({ playing: kind, loading: null });
      },
      (error) => {
        if (wanted !== mine) return rest();
        wanted = null;
        set({ loading: null });
        report(variant, error);
      }
    );
  };

  return {
    start,
    stop() {
      wanted = null;
      cancelPreview();
      fadeOut();
      set({ playing: null, loading: null });
    },
    /** A short try for Settings. It stops by itself and changes nothing that is remembered. */
    preview(kind: SoundGroup, id: string) {
      const variant = variantById(id);
      if (variant?.kind !== kind) return;
      const context = wake();
      if (!context) return set({ failed: { kind, id } });
      cancelPreview();
      const mine: NonNullable<typeof tryout> = (tryout = {});
      set({ preview: { kind, id }, failed: null });
      // A background steps aside for another; a page turn is heard over it.
      if (kind !== 'pageTurn' && voice) ramp(voice.gain, 0, FADE);
      const done = () => {
        if (tryout !== mine) return;
        tryout = null;
        if (voice) ramp(voice.gain, volumeNow(), FADE);
        set({ preview: null });
      };
      loadSound(variant, context).then(
        (buffer) => {
          if (tryout !== mine) return rest();
          const turning = kind === 'pageTurn';
          const made = begin(variant, buffer, turning ? TURN_LEVEL : 0, done);
          Object.assign(mine, made);
          if (turning) return;
          const end = context.currentTime + PREVIEW_SECONDS;
          const volume = volumeNow();
          ramp(made.gain, volume, FADE);
          made.gain.setValueAtTime(volume, end - FADE);
          made.gain.linearRampToValueAtTime(0, end);
          made.source.stop(end);
        },
        (error) => {
          if (tryout !== mine) return rest();
          done();
          report(variant, error);
        }
      );
    },
    setVariant(kind: SoundGroup, id: string) {
      if (!(kind in state.soundVariants) || variantById(id)?.kind !== kind) return;
      set({ soundVariants: { ...state.soundVariants, [kind]: id } });
      // What is sounding (or about to) crosses over to the new version.
      if (kind !== 'pageTurn' && (wanted?.kind ?? voice?.kind) === kind) start(kind as AmbientSound);
      // Otherwise a try of this sound starts over with it.
      else if (state.preview?.kind === kind) this.preview(kind, id);
    },
    setVolume(value: number) {
      if (!Number.isFinite(value)) return;
      const volume = clampVolume(value);
      cancelPreview();
      if (voice) ramp(voice.gain, volume, 0.05);
      // With no sound chosen yet, only the volume is kept: none is marked as last played.
      set({ ambience: choose(state.ambience[state.mode]?.kind ?? wanted?.kind ?? voice?.kind, volume) });
    },
    /** A sound already playing follows the new mode's choice; a silent app stays silent. */
    setMode(mode: ReadingMode) {
      set({ mode });
      const current = wanted?.kind ?? voice?.kind;
      const choice = state.ambience[mode];
      if (!current || !choice) return;
      cancelPreview();
      if (choice.kind && choice.kind !== current) start(choice.kind);
      else if (voice) ramp(voice.gain, choice.volume, FADE);
    },
    setPageTurnSound(on: boolean) {
      set({ pageTurnSound: on });
    },
    /** Until this is true the engine holds defaults, which must not be saved. */
    isLoaded: () => loaded,
    load(settings: Partial<UserSettings>) {
      loaded = true;
      set(audioSettings(settings));
      // A sound started before the settings arrived takes the stored volume.
      if (voice) ramp(voice.gain, volumeNow(), FADE);
    },
    playPageTurn() {
      if (!state.pageTurnSound) return;
      const at = now();
      const since = at - lastTurn;
      if (since < TURN_SKIP_MS) return;
      const context = wake();
      if (!context) return;
      lastTurn = at;
      const variant = variantOf('pageTurn');
      const level = since < TURN_QUIET_MS ? TURN_LEVEL * 0.4 : TURN_LEVEL;
      const play = (buffer: AudioBuffer) => {
        // No two leaves sound quite the same.
        begin(variant, buffer, level).source.playbackRate.value = 0.93 + Math.random() * 0.14;
      };
      if (turn?.id === variant.id) {
        if (turn.buffer) play(turn.buffer);
        return;
      }
      const mine: NonNullable<typeof turn> = (turn = { id: variant.id });
      loadSound(variant, context).then(
        (buffer) => {
          if (turn !== mine) return rest();
          mine.buffer = buffer;
          if (state.failed?.kind === 'pageTurn') set({ failed: null });
          if (state.pageTurnSound) play(buffer);
          else rest();
        },
        (error) => {
          if (turn === mine) turn = null;
          report(variant, error);
        }
      );
    },
    getState: () => state,
    subscribe(listener: (state: AudioState) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}

export const readingAudio = createReadingAudio();
/** Call once as a leaf starts to turn in the 2-page view. */
export const playPageTurn = () => readingAudio.playPageTurn();
