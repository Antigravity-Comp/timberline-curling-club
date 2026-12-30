// Timberline Curling Club — make.fun program/v1 hand-in entrypoint (Node 22 standard library).
// Copies static browser game files (game/) and browser-rendered screenshots (screenshots/)
// into /output (or MAKEFUN_OUTPUT_DIR locally) and writes /output/dossier.json deterministically
// via the unchanged kit library vendor/makefun-game.ts.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_ROOT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: {
    max: 4,
    max_bytes: 262144,
  },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

export function exportCurlingDossier(sourceRoot: string = REPO_ROOT, destinationRoot: string = OUTPUT_ROOT): void {
  mkdirSync(destinationRoot, { recursive: true });
  cpSync(join(sourceRoot, 'game'), join(destinationRoot, 'game'), { recursive: true });

  const targetShotsDir = join(destinationRoot, 'screenshots');
  mkdirSync(targetShotsDir, { recursive: true });
  const sourceShotsDir = join(sourceRoot, 'screenshots');
  if (existsSync(sourceShotsDir)) {
    cpSync(sourceShotsDir, targetShotsDir, { recursive: true });
  }

  const dossierBytes = buildDossier(destinationRoot, GATE_CAPS);
  writeFileSync(join(destinationRoot, 'dossier.json'), dossierBytes);
}

try {
  exportCurlingDossier();
} catch (error) {
  if (error instanceof DossierError) {
    console.error(`Timberline Curling Club dossier validation failed (${error.limit ?? 'input'}): ${error.message}`);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
