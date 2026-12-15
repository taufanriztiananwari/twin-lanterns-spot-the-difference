// Twin Lanterns — submission entry point.
//
// Rewritten in the post-opening session on 15 December 2026, after the
// make.fun spot-the-difference bounty opened at 11:00 WIB that day.
//
// What it does, in order:
//   1. Stage a copy of game/ and screenshots/ under the output directory.
//   2. Ask the vendored make.fun library to build dossier.json from that
//      staged tree, subject to the bounty's caps.
//   3. Report a refused dossier (DossierError) as a clean failure instead
//      of a stack trace; anything unexpected still throws.
//
// vendor/makefun-game.ts is imported exactly as supplied by the official
// kit and is never modified here.
//
// Run it with Node 22 (standard library only), for example:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Without MAKEFUN_OUTPUT_DIR the output directory defaults to /output,
// which is where the make.fun runner expects the dossier to land.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

/** Directory containing this file (the repository root). */
const ROOT = fileURLToPath(new URL('.', import.meta.url));

/**
 * Caps for this bounty, as published in the kit's gate configuration.
 * Written as multiples so the sizes are easy to audit at a glance:
 * 160 KiB of dossier text, at most four screenshots of 256 KiB each,
 * and a game tree of at most 993 entries / 48 MiB with 1000-byte paths.
 */
const CAPS: DossierCaps = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

/** Copy one source tree from the repo into the staged output tree. */
function stageTree(name: 'game' | 'screenshots', outputDir: string): void {
  const destination = join(outputDir, name);
  mkdirSync(destination, { recursive: true });
  const source = join(ROOT, name);
  if (existsSync(source)) {
    cpSync(source, destination, { recursive: true });
  }
}

function main(): void {
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

  mkdirSync(outputDir, { recursive: true });
  stageTree('game', outputDir);
  stageTree('screenshots', outputDir);

  const dossierPath = join(outputDir, 'dossier.json');
  try {
    writeFileSync(dossierPath, buildDossier(outputDir, CAPS));
  } catch (error) {
    if (error instanceof DossierError) {
      console.error(`dossier refused: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
  console.log(`dossier.json written to ${dossierPath}`);
}

main();
