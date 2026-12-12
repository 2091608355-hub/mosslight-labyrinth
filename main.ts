// Hands the entry in: copies game/ and screenshots/ from this repository
// to the output directory and writes dossier.json beside them, built by
// the kit's own library so the gate's rebuild matches byte for byte.
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

// Fail loudly here rather than at the gate: the page must exist and the
// screenshot folder must hold the 3 or 4 captures the rules ask for.
const indexPath = join(here, "game", "index.html");
if (!existsSync(indexPath)) {
  throw new Error(`missing game/index.html at ${indexPath}`);
}
const shots = readdirSync(join(here, "screenshots"))
  .filter((name) => /\.(png|jpe?g)$/i.test(name) && !name.startsWith("."))
  .sort();
if (shots.length < 3 || shots.length > 4) {
  throw new Error(`screenshots/ must hold 3 or 4 images, found ${shots.length}: ${shots.join(", ")}`);
}

mkdirSync(outDir, { recursive: true });
cpSync(join(here, "game"), join(outDir, "game"), { recursive: true });
cpSync(join(here, "screenshots"), join(outDir, "screenshots"), { recursive: true });

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outDir, "dossier.json"), dossier);
console.log(`mosslight-labyrinth: wrote game/, screenshots/ and dossier.json (${dossier.length} bytes) to ${outDir}`);
