import test from 'node:test';
import assert from 'node:assert/strict';
import { fft, makeNoise, NOISE_RATE } from './noise';

/** Power per bin of the whole 10 s loop. */
const power = (x: Float32Array) => {
  const [re, im] = fft(Float64Array.from(x), new Float64Array(x.length));
  return Array.from({ length: x.length / 2 }, (_, k) => re[k] ** 2 + im[k] ** 2);
};
const band = (p: number[], lo: number, hi: number) => {
  let sum = 0;
  for (let k = lo * 10; k < hi * 10; k++) sum += p[k];
  return sum / ((hi - lo) * 10);
};
/** A-weighted level in dBFS, from the standard curve. */
function aLevel(x: Float32Array): number {
  const p = power(x);
  let sum = 0;
  p.forEach((v, k) => {
    const f2 = (k / 10) ** 2;
    const a = (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)) * 10 ** 0.1;
    sum += (k ? 2 : 1) * v * a * a;
  });
  return 10 * Math.log10(sum / x.length ** 2);
}

test('fft agrees with the plain sum for mixed radices', () => {
  const x = Array.from({ length: 30 }, (_, i) => Math.sin(i * i));
  const [re, im] = fft(Float64Array.from(x), new Float64Array(30));
  for (let k = 0; k < 30; k++) {
    let r = 0, m = 0;
    x.forEach((v, n) => { r += v * Math.cos((2 * Math.PI * k * n) / 30); m -= v * Math.sin((2 * Math.PI * k * n) / 30); });
    assert.ok(Math.abs(re[k] - r) < 1e-9 && Math.abs(im[k] - m) < 1e-9, `bin ${k}`);
  }
});

/** dB per octave of level between 200-400 Hz and 3.2-6.4 kHz. */
const SLOPE = { white: 0, pink: -3, brown: -6 };
const CUT = { white: 5000, pink: 3000, brown: 400 };

for (const kind of ['white', 'pink', 'brown'] as const) {
  const plain = makeNoise(kind, false), soft = makeNoise(kind, true);

  test(`${kind}: 10 s, -30.4 dBA like the listening page (both versions), no clipping, clean seam`, () => {
    for (const x of [plain, soft]) {
      assert.equal(x.length, 10 * NOISE_RATE);
      assert.ok(x.every((v) => Math.abs(v) < 0.75), 'soft ceiling');
      assert.ok(Math.abs(aLevel(x) + 30.4) < 0.25, `level ${aLevel(x)}`);
      const steps = Float32Array.from({ length: x.length - 1 }, (_, i) => Math.abs(x[i + 1] - x[i])).sort();
      assert.ok(Math.abs(x[0] - x[x.length - 1]) <= steps[Math.floor(steps.length * 0.999)], 'seam step');
    }
  });

  test(`${kind}: its slope, and the softer one has the treble rolled off`, () => {
    const p = power(plain), q = power(soft);
    const slope = (10 * Math.log10(band(p, 3200, 6400) / band(p, 200, 400))) / 4;
    assert.ok(Math.abs(slope - SLOPE[kind]) < 0.8, `slope ${slope}`);
    // Relative to low down, where the roll-off has not begun; 1/(1+(f/cut)^2) in power.
    const tilt = (x: number[]) => 10 * Math.log10(band(x, 8000, 9000) / band(x, 40, 60));
    const want = -10 * Math.log10(1 + (8500 / CUT[kind]) ** 2);
    assert.ok(Math.abs(tilt(q) - tilt(p) - want) < 1, `${tilt(q) - tilt(p)} for ${want}`);
  });
}

test('the same samples every time, as the listening page had', () => {
  assert.deepEqual(makeNoise('pink', true).subarray(0, 100), makeNoise('pink', true).subarray(0, 100));
});
