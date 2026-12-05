// Token Radar: the entry point that turns the sealed snapshot into the submission bundle.
//
//   node main.ts [--input <snapshot.json or the directory holding it>] [--output <directory>]
//
// The pipeline, in order:
//   1. read the snapshot (default /input/snapshot.json) and parse it through lib/model.ts
//   2. score every protocol with the one uniform model and rank the pre-token board
//   3. refuse to write anything when the board fails the gate, and exit 1
//   4. write board.json and the dashboard's data.js into the output directory
//   5. copy dashboard/ and screenshots/ beside them
//   6. write dossier.json from the output directory with the vendor dossier builder
//
// Only the Node standard library is used. The only files this program reads besides the snapshot
// are the dashboard and the screenshots that ship with this repository.

import { cpSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

/** The dossier's text cap: the judge reads at most this many bytes of dashboard source. */
const TEXT_CAP_BYTES = 65_536;
/** At most four screenshots in the dossier, each at most 512 KiB. */
const SHOT_LIMIT = { max: 4, max_bytes: 524_288 };
/** At most 400 dashboard files, 4 MiB in all. */
const DASH_LIMIT = { max_files: 400, max_bytes: 4 * 1024 * 1024 };

const FALLBACK_INPUT = '/input/snapshot.json';
const FALLBACK_OUTPUT = '/output';

/** This repository's own directory: dashboard/ and screenshots/ live beside this file. */
const REPO_DIR = dirname(fileURLToPath(import.meta.url));

/** The value after a `--name value` flag, or null when the flag is absent. */
function flag(argv: string[], name: string): string | null {
  const at = argv.indexOf(name);
  if (at < 0 || at + 1 >= argv.length) return null;
  return argv[at + 1]!;
}

/** The snapshot file for an --input value: the file itself, or snapshot.json inside a directory. */
function snapshotPath(input: string): string {
  if (statSync(input).isDirectory()) return join(input, 'snapshot.json');
  return input;
}

/** Where the output goes: --output first, then MAKEFUN_OUTPUT_DIR, then /output. */
function outputDir(argv: string[]): string {
  return flag(argv, '--output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? FALLBACK_OUTPUT;
}

/** Stop with a message on stderr and a failing exit code. */
function refuse(message: string): never {
  console.error(`token-radar: ${message}`);
  process.exit(1);
}

/** One summary line: what was written, and how big it is. */
function wrote(label: string, path: string, bytes: number): void {
  console.log(`${label}: ${path} (${bytes.toLocaleString('en-US')} bytes)`);
}

/** Run the whole pipeline and print the summary. */
function main(): void {
  const argv = process.argv.slice(2);
  const input = flag(argv, '--input') ?? FALLBACK_INPUT;
  const out = outputDir(argv);

  const snapshot = parseSnapshot(readFileSync(snapshotPath(input), 'utf8'));
  const { board, radar } = buildRadar(snapshot);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) refuse(`board rejected: ${issue}`);

  mkdirSync(out, { recursive: true });
  const boardPath = join(out, 'board.json');
  const boardText = `${JSON.stringify({ rows: board })}\n`;
  writeFileSync(boardPath, boardText);
  const dataPath = join(out, 'data.js');
  const dataText = dataScript(radar);
  writeFileSync(dataPath, dataText);
  cpSync(join(REPO_DIR, 'dashboard'), join(out, 'dashboard'), { recursive: true });
  cpSync(join(REPO_DIR, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  const dossier = buildDossier(out, {
    text_max_bytes: TEXT_CAP_BYTES,
    screenshots: SHOT_LIMIT,
    dashboard: DASH_LIMIT,
  });
  const dossierPath = join(out, 'dossier.json');
  writeFileSync(dossierPath, dossier);

  console.log(
    `token-radar: ${board.length} rows from snapshot ${snapshot.as_of} ` +
      `(${snapshot.watchlist.length} watchlist + ${radar.early_size} early; ${radar.live_size} live-token set aside)`,
  );
  wrote('board.json', boardPath, Buffer.byteLength(boardText, 'utf8'));
  wrote('data.js', dataPath, Buffer.byteLength(dataText, 'utf8'));
  console.log(`dashboard: copied ${join(REPO_DIR, 'dashboard')} to ${join(out, 'dashboard')}`);
  console.log(`screenshots: copied ${join(REPO_DIR, 'screenshots')} to ${join(out, 'screenshots')}`);
  wrote('dossier.json', dossierPath, dossier.length);
  console.log(`output: ${out}`);
}

try {
  main();
} catch (err) {
  refuse(err instanceof Error ? err.message : String(err));
}
