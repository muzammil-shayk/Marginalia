import type { Variant } from './catalog';
import { makeNoise, NOISE_RATE } from './noise';

export type LoadContext = Pick<BaseAudioContext, 'createBuffer' | 'decodeAudioData'>;

/** One sound, ready to play. Nothing is kept here: the engine holds only what it is playing. */
export async function loadSound(variant: Variant, context: LoadContext): Promise<AudioBuffer> {
  if (variant.noise) {
    // Noise takes a moment to compute: let the interface draw first.
    await new Promise((resolve) => setTimeout(resolve));
    const samples = makeNoise(variant.noise.colour, variant.noise.soft);
    const buffer = context.createBuffer(1, samples.length, NOISE_RATE);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    return buffer;
  }
  const response = await fetch(variant.file!);
  if (!response.ok) throw new Error(`${variant.id}: ${response.status}`);
  return context.decodeAudioData(await response.arrayBuffer());
}
