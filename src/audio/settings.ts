import type { AmbienceChoice, ReadingMode, UserSettings, VariantKind } from '../types';
import { variantById } from './catalog';

export const DEFAULT_VOLUME = 0.4;
export const SOUND_KINDS = ['rain', 'fan', 'stream', 'white', 'pink', 'brown'] as const;
export const DEFAULT_VARIANTS: Record<VariantKind, string> = {
  rain: 'rain-1', white: 'white-2', pink: 'pink-2', brown: 'brown-2', pageTurn: 'turn-1'
};

export type AudioPrefs = Required<Pick<UserSettings, 'pageTurnSound' | 'ambience'>> & {
  soundVariants: Record<VariantKind, string>;
};

export const clampVolume = (v: number) => Math.min(1, Math.max(0, v));

/** How loud `mode` plays: its own volume, or the other mode's while it has none. */
export const volumeOf = (ambience: AudioPrefs['ambience'], mode: ReadingMode) =>
  (ambience[mode] ?? ambience.normal ?? ambience.focus)?.volume ?? DEFAULT_VOLUME;

/** The sound preferences in a stored settings object, which may be old or hand-edited. */
export function audioSettings(stored: unknown): AudioPrefs {
  const { pageTurnSound, ambience, soundVariants } = (stored ?? {}) as { pageTurnSound?: unknown; ambience?: any; soundVariants?: any };
  const variants = { ...DEFAULT_VARIANTS };
  for (const kind of Object.keys(variants) as VariantKind[]) {
    const variant = variantById(soundVariants?.[kind]);
    if (variant?.kind === kind) variants[kind] = variant.id;
  }
  const out: AudioPrefs['ambience'] = {};
  for (const mode of ['normal', 'focus'] as ReadingMode[]) {
    const c = ambience?.[mode] as AmbienceChoice | undefined;
    if (!c || (c.kind === undefined ? !Number.isFinite(c.volume) : !SOUND_KINDS.includes(c.kind))) continue;
    out[mode] = { ...(c.kind && { kind: c.kind }), volume: Number.isFinite(c.volume) ? clampVolume(c.volume) : DEFAULT_VOLUME };
  }
  return { pageTurnSound: pageTurnSound !== false, ambience: out, soundVariants: variants };
}
