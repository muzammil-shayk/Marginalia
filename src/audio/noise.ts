/**
 * White, pink and brown noise, sample for sample what was approved on the listening page: a seeded
 * 10 s loop, the softer version with its treble rolled off, both at -30.4 dBA with a soft ceiling.
 *
 * Each loop is filtered as if it were already going round (the filter runs over the input twice and
 * the second pass is kept), so its last sample leads into its first and no crossfade is needed.
 */
export type NoiseColour = 'white' | 'pink' | 'brown';

export const NOISE_RATE = 44100;
const LENGTH = 10 * NOISE_RATE;
/** The softer version's roll-off, Hz. */
const SOFT_CUT: Record<NoiseColour, number> = { white: 5000, pink: 3000, brown: 400 };
/** The page drew the three colours, in this order, from one random stream. */
const STREAM: NoiseColour[] = ['white', 'pink', 'brown'];

type Filter = (x: number) => number;

/** Discrete Fourier transform for any length, fast when its factors are small. */
export function fft(re: Float64Array, im: Float64Array): [Float64Array, Float64Array] {
  const size = re.length;
  const outRe = new Float64Array(size), outIm = new Float64Array(size);
  const cos = new Float64Array(size), sin = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / size);
    sin[i] = -Math.sin((2 * Math.PI * i) / size);
  }
  const work = (to: number, from: number, stride: number, n: number) => {
    if (n === 1) {
      outRe[to] = re[from];
      outIm[to] = im[from];
      return;
    }
    let p = 2;
    while (n % p) p++;
    const m = n / p;
    for (let r = 0; r < p; r++) work(to + r * m, from + r * stride, stride * p, m);
    const tr = new Float64Array(p), ti = new Float64Array(p);
    for (let k = 0; k < m; k++) {
      for (let r = 0; r < p; r++) {
        tr[r] = outRe[to + r * m + k];
        ti[r] = outIm[to + r * m + k];
      }
      for (let q = 0; q < p; q++) {
        const bin = k + q * m;
        let sr = tr[0], si = ti[0];
        for (let r = 1; r < p; r++) {
          const w = ((r * bin) % n) * (size / n);
          sr += tr[r] * cos[w] - ti[r] * sin[w];
          si += tr[r] * sin[w] + ti[r] * cos[w];
        }
        outRe[to + bin] = sr;
        outIm[to + bin] = si;
      }
    }
  };
  work(0, 0, 1, size);
  return [outRe, outIm];
}

function around(input: Float32Array, filter: Filter): Float32Array {
  for (const v of input) filter(v);
  return input.map(filter);
}

/** Paul Kellet's filter: -3 dB per octave. */
function pinkFilter(): Filter {
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  return (w) => {
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
    return out;
  };
}

function coloured(colour: NoiseColour): Float32Array {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = STREAM.indexOf(colour) * LENGTH; i > 0; i--) random();
  let white = Float32Array.from({ length: LENGTH }, () => random() * 2 - 1);
  const mean = white.reduce((a, v) => a + v, 0) / LENGTH;
  white = white.map((v) => v - mean);
  if (colour === 'white') return white;
  if (colour === 'pink') return around(white, pinkFilter());
  // Brown: a running sum, leaking below 20 Hz so it cannot wander off.
  const a = Math.exp((-2 * Math.PI * 20) / NOISE_RATE);
  let y = 0;
  return around(white, (v) => (y = a * y + v));
}

/** How much the ear makes of a frequency (the A-weighting curve). */
function aWeight(hz: number): number {
  const f2 = hz * hz;
  return ((12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2))) * 10 ** 0.1;
}

/** Above the knee a peak is eased towards the ceiling, so brown noise can be as loud as the rest. */
const limit = (v: number) => (Math.abs(v) > 0.4 ? Math.sign(v) * (0.4 + 0.35 * Math.tanh((Math.abs(v) - 0.4) / 0.35)) : v);

export function makeNoise(colour: NoiseColour, soft: boolean): Float32Array {
  const x = coloured(colour);
  const [re, im] = fft(Float64Array.from(x), new Float64Array(LENGTH));
  let weighted = 0;
  for (let k = 0; k < LENGTH; k++) {
    const hz = (Math.min(k, LENGTH - k) * NOISE_RATE) / LENGTH;
    if (soft) {
      const gain = 1 / Math.sqrt(1 + (hz / SOFT_CUT[colour]) ** 2);
      re[k] *= gain;
      im[k] *= gain;
    }
    weighted += (re[k] ** 2 + im[k] ** 2) * aWeight(hz) ** 2;
  }
  // Back to samples: the inverse is the forward transform of the conjugate, over the length.
  const samples = soft ? fft(re, im.map((v) => -v))[0].map((v) => v / LENGTH) : x;
  // -30.4, not -30: where the page's MP3 files (these and the recordings) actually decode.
  const level = 10 ** (-30.4 / 20) / (Math.sqrt(weighted) / LENGTH);
  return Float32Array.from(samples, (v) => limit(v * level));
}
