/**
 * Runs every end-to-end suite in turn, even after one fails, so a single flake does not hide the
 * others' results. Exits 1 if any suite failed. Expects a fresh `npm run build`.
 *
 *   npm run build && node scripts/run-e2e.cjs            (all)
 *   node scripts/run-e2e.cjs marking find                (only these)
 *   node scripts/run-e2e.cjs -views                      (all but these)
 */

const { spawnSync } = require('child_process');
const path = require('path');

// Outside Electron, require('electron') is the path to its binary.
const ELECTRON = require('electron');
const SUITES = [
  [ELECTRON, 'e2e-marking.cjs'],
  [ELECTRON, 'e2e-views.cjs'],
  [ELECTRON, 'e2e-blackout.cjs'],
  [ELECTRON, 'e2e-collapse.cjs'],
  [ELECTRON, 'e2e-ocr.cjs'],
  [ELECTRON, 'e2e-find.cjs'],
  [ELECTRON, 'e2e-inkarrow.cjs'],
  [ELECTRON, 'e2e-focus.cjs'],
  [ELECTRON, 'e2e-ocr-ui.cjs'],
  [ELECTRON, 'e2e-ocr-auto.cjs'],
  [ELECTRON, 'e2e-nomap.cjs'],
  [process.execPath, 'e2e-first-run.cjs']
];

const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith('-'));
const skip = args.filter((a) => a.startsWith('-')).map((a) => a.slice(1));
const short = (file) => file.slice('e2e-'.length, -'.cjs'.length);
// A typo must not turn into a green run of nothing.
const unknown = [...only, ...skip].filter((a) => !SUITES.some(([, file]) => short(file) === a));
if (unknown.length) {
  console.error(`e2e: no such suite: ${unknown.join(', ')}`);
  process.exit(1);
}
const picked = SUITES.filter(([, file]) => (!only.length || only.includes(short(file))) && !skip.includes(short(file)));

const failed = picked.filter(([bin, file]) => {
  console.log(`\n== ${file}`);
  const { status, error } = spawnSync(bin, [path.join(__dirname, file)], { stdio: 'inherit' });
  if (error) console.error(error);
  return status !== 0;
}).map(([, file]) => file);

console.log(failed.length ? `\ne2e: ${failed.length} of ${picked.length} suites failed: ${failed.join(', ')}` : `\ne2e: all ${picked.length} suites passed`);
process.exit(failed.length ? 1 : 0);
