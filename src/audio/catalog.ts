/**
 * The sounds the reader chose by ear (design-preview/sounds.html). Recordings are files the app
 * serves itself, fetched when first played; noise is made in code.
 */
import type { AmbientSound } from '../types';
import type { NoiseColour } from './noise';

export type SoundGroup = AmbientSound | 'pageTurn';

export interface Variant {
  id: string;
  kind: SoundGroup;
  name: string;
  /** A recording's address. */
  file?: string;
  /**
   * A looped recording's length in seconds. The file repeats LOOP_PAD of the loop at both ends, so
   * MP3 encoder padding never reaches the loop points.
   */
  loopSeconds?: number;
  noise?: { colour: NoiseColour; soft: boolean };
}

export const LOOP_PAD = 0.5;

const loop = (kind: AmbientSound, id: string, name: string, file: string, loopSeconds: number): Variant =>
  ({ id, kind, name, file, loopSeconds });
const noise = (colour: NoiseColour): Variant[] => [
  { id: `${colour}-1`, kind: colour, name: 'Full', noise: { colour, soft: false } },
  { id: `${colour}-2`, kind: colour, name: 'Softer', noise: { colour, soft: true } }
];
const turn = (id: string, name: string, file: string): Variant => ({ id, kind: 'pageTurn', name, file });

// Each address is written out in full so the build can find the file and ship it.
export const SOUNDS: readonly { kind: SoundGroup; name: string; variants: readonly Variant[] }[] = [
  {
    kind: 'rain',
    name: 'Rain',
    variants: [
      loop('rain', 'rain-1', 'On leaves', new URL('../assets/audio/rain-1.mp3', import.meta.url).href, 48),
      loop('rain', 'rain-2', 'On a window', new URL('../assets/audio/rain-2.mp3', import.meta.url).href, 48),
      loop('rain', 'rain-3', 'On roof tiles', new URL('../assets/audio/rain-3.mp3', import.meta.url).href, 48),
      loop('rain', 'rain-4', 'Heavier', new URL('../assets/audio/rain-4.mp3', import.meta.url).href, 48)
    ]
  },
  { kind: 'fan', name: 'Fan', variants: [loop('fan', 'fan-1', 'Room fan', new URL('../assets/audio/fan-1.mp3', import.meta.url).href, 40)] },
  {
    kind: 'stream',
    name: 'Stream',
    variants: [loop('stream', 'stream-1', 'Quiet river', new URL('../assets/audio/stream-1.mp3', import.meta.url).href, 27.81235827664399)]
  },
  { kind: 'white', name: 'White noise', variants: noise('white') },
  { kind: 'pink', name: 'Pink noise', variants: noise('pink') },
  { kind: 'brown', name: 'Brown noise', variants: noise('brown') },
  {
    kind: 'pageTurn',
    name: 'Page turn',
    variants: [
      turn('turn-1', 'Close', new URL('../assets/audio/turn-1.mp3', import.meta.url).href),
      turn('turn-2', 'Quiet', new URL('../assets/audio/turn-2.mp3', import.meta.url).href),
      turn('turn-3', 'Crisp', new URL('../assets/audio/turn-3.mp3', import.meta.url).href),
      turn('turn-4', 'Slow', new URL('../assets/audio/turn-4.mp3', import.meta.url).href),
      turn('turn-5', 'Soft', new URL('../assets/audio/turn-5.mp3', import.meta.url).href),
      turn('turn-6', 'Brisk', new URL('../assets/audio/turn-6.mp3', import.meta.url).href)
    ]
  }
];

const BY_ID = new Map(SOUNDS.flatMap((s) => s.variants).map((v) => [v.id, v]));
export const variantById = (id: unknown): Variant | undefined => BY_ID.get(id as string);
