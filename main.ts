// CIRRUS — the hand-in program (Node 22, standard library only).
//
// The game is game/: plain static files a desktop browser loads with no build step and no network
// request (game/index.html and its ES modules, all drawing done with canvas 2D). This program copies
// game/ and screenshots/ beside it into the output directory and writes dossier.json, the summary the
// judge reads, with the kit's vendored library. Nothing here reads the network, the clock or the git
// history of the repository: two runs write the same bytes.
//
// Play it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: only text_max_bytes shapes the dossier's text; the rest refuse what the gate
// would refuse (more than 4 screenshots or one over 256 KiB, more than 993 entries under game/, more
// than 48 MiB of game files, a path under game/ over 1000 bytes).
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
