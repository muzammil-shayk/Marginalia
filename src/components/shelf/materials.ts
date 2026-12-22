/**
 * The shelf's materials: small tiling textures of cloth, leather, paper and wood. They are drawn once,
 * as translucent light and dark, so one tile sits on any colour, and handed to CSS as `--weave`,
 * `--leather`, `--paper`, `--wood-tex` and `--stile` on the root.
 */

/** Smooth noise that repeats every `px` by `py` cells, so a tile has no seam. */
function noise(px: number, py: number, seed: number) {
  const cells = new Float32Array(px * py);
  for (let i = 0; i < cells.length; i++) {
    const s = Math.sin((i % px) * 127.1 + Math.floor(i / px) * 311.7 + seed * 74.7) * 43758.5453;
    cells[i] = s - Math.floor(s);
  }
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = ease(x - i);
    const v = ease(y - j);
    const [x0, x1, y0, y1] = [i % px, (i + 1) % px, (j % py) * px, ((j + 1) % py) * px];
    return (cells[y0 + x0] * (1 - u) + cells[y0 + x1] * u) * (1 - v) + (cells[y1 + x0] * (1 - u) + cells[y1 + x1] * u) * v - 0.5;
  };
}

/** `at` answers how much lighter (above 0) or darker each pixel is. */
function texture(name: string, w: number, h: number, at: (x: number, y: number) => number) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.createImageData(w, h);
  const px = new Uint32Array(img.data.buffer);
  for (let i = 0; i < px.length; i++) {
    const v = at(i % w, Math.floor(i / w));
    // Little-endian ABGR, as every machine the app runs on stores it.
    px[i] = (Math.min(255, Math.abs(v) * 255) << 24) | (v > 0 ? 0xffffff : 0);
  }
  ctx.putImageData(img, 0, 0);
  canvas.toBlob((blob) => blob && document.documentElement.style.setProperty(`--${name}`, `url(${URL.createObjectURL(blob)})`));
}

let made = false;
export function makeMaterials() {
  if (made) return;
  made = true;
  const pores = noise(48, 48, 1);
  const folds = noise(24, 24, 2);
  const hide = (x: number, y: number) => pores(x / 4, y / 4) + folds(x / 8, y / 8) * 0.7;
  texture('leather', 192, 192, (x, y) => (hide(x + 1, y + 1) - hide(x, y)) * 0.75);

  const slub = noise(8, 64, 3);
  const warp = noise(64, 8, 4);
  texture('weave', 192, 192, (x, y) => ((x + (y >> 2) * 2) % 4 < 2 ? 0.05 : -0.07) + (y % 4 < 2 ? 0.04 : -0.06) + slub(x / 24, y / 3) * 0.16 + warp(x / 3, y / 24) * 0.12);

  const tooth = noise(128, 128, 5);
  texture('paper', 256, 256, (x, y) => tooth(x / 2, y / 2) * 0.05);

  const broad = noise(5, 90, 9);
  const mid = noise(9, 26, 10);
  const fine = noise(40, 256, 11);
  const wander = noise(4, 5, 12);
  const grain = (x: number, y: number) => {
    const yy = y + wander(x / 256, y / 51.2) * 14 + 256;
    return broad(x / 204.8, yy / 2.8445) * 0.18 + mid(x / 113.8, yy / 9.846) * 0.24 + fine(x / 25.6, yy) * 0.14;
  };
  texture('wood-tex', 1024, 256, grain);
  texture('stile', 256, 1024, (x, y) => grain(y, x));
}
