// Token radar: build the entry's output from the sealed snapshot.
//
// This is the entrypoint. It reads the frozen DefiLlama snapshot, ranks the whole pre-token
// universe with the radar-3 model in lib/model.ts (a Huber size curve over the live comparables,
// peer launch odds, a held-out backtest, bootstrap rank ranges and costed farm economics), and
// writes the ranked board, the dashboard data, the dashboard itself, the screenshots and the
// dossier the judge reads. Node 22, standard library only, no network, no clock: two runs
// write the same bytes.
//
// Run it outside the grader with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kit/input/snapshot.json

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const root = fileURLToPath(new URL('.', import.meta.url));

// Caps from the scorer (reference/gate.json): the text cap shapes the dossier,
// the screenshot caps refuse anything over them.
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = {
  max: 4,
  max_bytes: 524_288,
};
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

// Read a --name <value> (or --name=<value>) argument, or fall back.
function arg(name: string, fallback: string): string {
  const flag = `--${name}`;
  const at = process.argv.indexOf(flag);
  if (at >= 0 && at + 1 < process.argv.length) {
    return process.argv[at + 1]!;
  }
  const joined = process.argv.find((a) => a.startsWith(`${flag}=`));
  if (joined === undefined) return fallback;
  return joined.slice(flag.length + 1);
}

// Print an error and stop with the given code.
function fail(message: string, code = 1): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(code);
}

// Resolve the snapshot path: a file, or a directory holding snapshot.json.
function snapshotPath(): string {
  const given = arg('input', '/input');
  if (given.endsWith('.json')) return given;
  return join(given, 'snapshot.json');
}

const path = snapshotPath();
if (!existsSync(path)) {
  fail(
    `no snapshot at ${path}: pass --input <snapshot.json|directory> or mount the sealed /input`,
    2,
  );
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// Score the snapshot and refuse a board the gate would reject.
const snapshot = parseSnapshot(readFileSync(path, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  fail(`the model wrote a board the gate refuses: ${issue}`);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

// Copy one directory's regular files into `to`, skipping names that start with a dot.
function copyDir(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const source = join(from, name);
    if (!statSync(source).isFile()) continue;
    copyFileSync(source, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyDir(join(root, 'dashboard'), join(out, 'dashboard'));
const shots = copyDir(join(root, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3 || shots.length > 4) {
  fail(
    `screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: ` +
      'hand in 3 or 4, the board, a detail view and a filtered view',
  );
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    fail(
      `screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`,
    );
  }
  const size = statSync(join(root, 'screenshots', name)).size;
  if (size > SCREENSHOT_CAPS.max_bytes) {
    fail(`screenshots/${name} is ${size} bytes, past the ${SCREENSHOT_CAPS.max_bytes}-byte cap`);
  }
}

// The dossier goes last: the scorer rebuilds it from this /output and compares bytes.
const dossier = buildDossier(out, {
  text_max_bytes: TEXT_MAX_BYTES,
  screenshots: SCREENSHOT_CAPS,
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
});
writeFileSync(join(out, 'dossier.json'), dossier);
const dossierBytes = Buffer.byteLength(dossier);
if (dossierBytes > 1_572_864) {
  fail(`dossier.json is ${dossierBytes} bytes, past the 1.5 MiB cap: shrink the screenshots`);
}

const top = board[0]!;
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${radar.counts.live} live set aside, ` +
    `${radar.counts.excluded_products} wrapped/staked products set aside, ${board.length} pre-token rows ranked ` +
    `(watchlist ${radar.counts.watchlist}/${radar.counts.watchlist} covered)\n` +
    `token radar: curve log mcap = ${radar.curve.intercept} + ${radar.curve.slope} x log tvl over ${radar.curve.n} comparables; ` +
    `backtest median |log error| ${radar.validation.backtest.median_abs_log_error}, odds AUC ${radar.validation.odds.auc}\n` +
    `token radar: top of the board ${top.name} at $${top.implied_value_usd} (rank range ${top.rank_range[0]}-${top.rank_range[1]}, launch odds ${(top.launch_odds * 100).toFixed(1)}%)\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ` +
    `${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} ` +
    `(${shots.length} images) and ${join(out, 'dossier.json')} (${dossierBytes} bytes)\n`,
);
