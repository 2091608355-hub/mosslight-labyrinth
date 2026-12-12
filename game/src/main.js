// Mosslight Labyrinth — game state, input and the main loop.
//
// The run is a descent through three seeded depths. Each depth hides three
// tide-runes; the exit gate only opens once all three are in hand. The
// survey map inks in every corridor the lantern has seen, wisps drift
// toward the light, and the whole run is timed and step-counted.

import { makeRng, seedFromText } from "./rng.js";
import { carveMaze, cellAt, dirByName, distanceField, openNeighbours, pickFarCells, shortestPath, deadEnds } from "./maze.js";
import { Soundscape } from "./audio.js";
import { drawBoard, drawMinimap, PALETTES } from "./render.js";

const DEPTHS = [
  { cols: 21, rows: 15, wisps: 2, gems: 8, loopChance: 0.07 },
  { cols: 27, rows: 19, wisps: 3, gems: 11, loopChance: 0.06 },
  { cols: 33, rows: 23, wisps: 4, gems: 14, loopChance: 0.05 },
];
const ROMAN = ["I", "II", "III"];
const RUNE_NAMES = ["the Rune of Tides", "the Rune of Bells", "the Rune of Embers"];

const $ = (id) => document.getElementById(id);
const board = $("board");
const boardCtx = board.getContext("2d");
const minimapCtx = $("minimap").getContext("2d");
const sounds = new Soundscape();

const params = new URLSearchParams(location.search);
const baseSeed = params.get("seed") ? seedFromText(params.get("seed")) : 20261212;

const game = {
  phase: "title", // title | playing | paused | depth-done | won | lost
  levelIndex: 0,
  depth: null,
  player: null,
  wisps: [],
  runes: [],
  gems: [],
  exit: null,
  explored: new Set(),
  visited: new Set(),
  particles: [],
  hintPath: null,
  hintUntil: 0,
  runesHeld: 0,
  gemsHeld: 0,
  hearts: 3,
  steps: 0,
  score: 0,
  elapsedMs: 0,
  penaltyMs: 0,
  stamina: 1,
  geo: null,
  toastTimer: 0,
};

let heldDirs = [];
let clickPath = [];
let lastFrame = performance.now();

function formatTime(ms) {
  const total = Math.max(0, ms) / 1000;
  const minutes = Math.floor(total / 60);
  const seconds = total - minutes * 60;
  return `${minutes}:${seconds.toFixed(1).padStart(4, "0")}`;
}

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(game.toastTimer);
  game.toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function burst(cellX, cellY, colour, count = 18) {
  if (!game.geo) return;
  const x = game.geo.originX + (cellX + 0.5) * game.geo.cell;
  const y = game.geo.originY + (cellY + 0.5) * game.geo.cell;
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.4 + Math.random() * 1.6;
    game.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.7,
      size: 1.6 + Math.random() * 2.6,
      colour,
      life: 1,
    });
  }
}

function buildDepth(levelIndex) {
  const spec = DEPTHS[levelIndex];
  const rng = makeRng(baseSeed + levelIndex * 7919);
  const depth = carveMaze(spec.cols, spec.rows, rng, spec.loopChance);
  const start = cellAt(depth, 0, depth.rows - 1);
  const prizes = pickFarCells(depth, start, 4, rng, Math.floor(spec.cols / 3));
  const exit = prizes[0];
  const runes = prizes.slice(1, 4).map((cell) => ({ x: cell.x, y: cell.y, taken: false }));

  const takenCells = new Set([start, exit, ...runes].map((c) => c.y * depth.cols + c.x));
  const gemSpots = rng.shuffle(deadEnds(depth).concat(depth.cells))
    .filter((c) => !takenCells.has(c.y * depth.cols + c.x))
    .slice(0, spec.gems);
  const gems = gemSpots.map((cell) => ({ x: cell.x, y: cell.y, taken: false }));

  const dist = distanceField(depth, start);
  const wispSpawns = rng.shuffle(depth.cells.filter((c) => dist[c.y * depth.cols + c.x] > 12))
    .slice(0, spec.wisps);
  const wisps = wispSpawns.map((cell, i) => ({
    x: cell.x, y: cell.y, px: cell.x, py: cell.y,
    fromX: cell.x, fromY: cell.y, toX: cell.x, toY: cell.y,
    progress: 1, speed: 2.1 + levelIndex * 0.35 + i * 0.18,
    phase: rng.range(0, Math.PI * 2), rng: makeRng(baseSeed + 104729 + i * 31 + levelIndex),
  }));

  game.levelIndex = levelIndex;
  game.depth = depth;
  game.exit = { x: exit.x, y: exit.y };
  game.runes = runes;
  game.gems = gems;
  game.wisps = wisps;
  game.runesHeld = 0;
  game.explored = new Set();
  game.visited = new Set();
  game.hintPath = null;
  game.particles = [];
  game.player = {
    x: start.x, y: start.y, px: start.x, py: start.y,
    fromX: start.x, fromY: start.y, toX: start.x, toY: start.y,
    progress: 1, moving: false, facing: { x: 1, y: 0 },
    invulnerableUntil: 0,
  };
  clickPath = [];
  revealAround(start.x, start.y);
  $("seed-line").textContent = `seed ${baseSeed} · depth ${ROMAN[levelIndex]} of III`;
  updateHud();
  updateObjectives();
}

function revealAround(cx, cy) {
  const radius = 3;
  for (let y = cy - radius; y <= cy + radius; y += 1) {
    for (let x = cx - radius; x <= cx + radius; x += 1) {
      const cell = cellAt(game.depth, x, y);
      if (!cell) continue;
      if (Math.abs(x - cx) + Math.abs(y - cy) <= radius + 1) {
        game.explored.add(y * game.depth.cols + x);
      }
    }
  }
  game.visited.add(cy * game.depth.cols + cx);
}

function surveyedPercent() {
  return Math.round((100 * game.explored.size) / game.depth.cells.length);
}

function updateHud() {
  $("hud-depth").textContent = ROMAN[game.levelIndex];
  $("hud-time").textContent = formatTime(game.elapsedMs + game.penaltyMs);
  $("hud-steps").textContent = String(game.steps);
  $("hud-runes").textContent = "◆".repeat(game.runesHeld) + "◇".repeat(3 - game.runesHeld);
  $("hud-gems").textContent = String(game.gemsHeld);
  $("hud-hearts").textContent = "♥".repeat(Math.max(0, game.hearts)) + "♡".repeat(Math.max(0, 3 - game.hearts));
  $("hud-score").textContent = String(game.score);
  $("survey-line").textContent = `Surveyed ${surveyedPercent()}% of this depth · ${PALETTES[game.levelIndex].name}`;
  $("stamina-fill").style.width = `${Math.round(game.stamina * 100)}%`;
}

function updateObjectives() {
  $("obj-runes").classList.toggle("done", game.runesHeld >= 3);
  $("obj-runes").textContent = game.runesHeld >= 3
    ? "All three tide-runes gathered"
    : `Gather the three tide-runes (${game.runesHeld}/3)`;
  $("obj-exit").classList.toggle("done", false);
  $("obj-exit").textContent = game.runesHeld >= 3
    ? "The exit gate stands open — reach it!"
    : "Reach the glowing exit gate (sealed until the runes are gathered)";
  $("obj-gems").textContent = `Pocket gems for score (${game.gemsHeld} so far)`;
}

function showOverlay({ kicker, title, body, button, best = "" }) {
  $("overlay-kicker").textContent = kicker;
  $("overlay-title").textContent = title;
  $("overlay-body").textContent = body;
  $("overlay-button").textContent = button;
  $("overlay-best").textContent = best;
  $("overlay").classList.remove("hidden");
}

function hideOverlay() {
  $("overlay").classList.add("hidden");
}

function bestLine() {
  try {
    const best = localStorage.getItem("mosslight-best");
    return best ? `Your fastest full descent: ${formatTime(Number(best))}` : "";
  } catch {
    return "";
  }
}

function startRun() {
  sounds.wake();
  game.hearts = 3;
  game.steps = 0;
  game.score = 0;
  game.gemsHeld = 0;
  game.elapsedMs = 0;
  game.penaltyMs = 0;
  game.stamina = 1;
  buildDepth(0);
  game.phase = "playing";
  hideOverlay();
  toast("Depth I — find the three tide-runes");
}

function depthComplete() {
  const timeBonus = Math.max(0, 600 - Math.floor((game.elapsedMs + game.penaltyMs) / 1000));
  game.score += 500 + timeBonus + surveyedPercent() * 2;
  if (game.levelIndex >= DEPTHS.length - 1) {
    game.phase = "won";
    sounds.fanfare();
    const total = game.elapsedMs + game.penaltyMs;
    try {
      const prev = Number(localStorage.getItem("mosslight-best") || Infinity);
      if (total < prev) localStorage.setItem("mosslight-best", String(Math.round(total)));
    } catch { /* private mode: no record kept */ }
    showOverlay({
      kicker: "The way out, charted at last",
      title: "You escaped the Mosslight Labyrinth",
      body: `Three depths charted in ${formatTime(total)} over ${game.steps} steps, `
        + `${game.gemsHeld} gems pocketed and ${game.hearts} heart${game.hearts === 1 ? "" : "s"} to spare. `
        + `Final score ${game.score}. The map you inked will guide the next cartographer down.`,
      button: "Descend again",
      best: bestLine(),
    });
  } else {
    game.phase = "depth-done";
    sounds.descend();
    showOverlay({
      kicker: `Depth ${ROMAN[game.levelIndex]} charted · ${surveyedPercent()}% surveyed`,
      title: `${PALETTES[game.levelIndex].name} — cleared`,
      body: `The gate sighs open and the stair winds down. Time so far ${formatTime(game.elapsedMs + game.penaltyMs)}, `
        + `${game.steps} steps, score ${game.score}. Depth ${ROMAN[game.levelIndex + 1]} is larger, `
        + `and more wisps drift in its dark.`,
      button: `Descend to Depth ${ROMAN[game.levelIndex + 1]}`,
    });
  }
  updateHud();
}

function loseRun() {
  game.phase = "lost";
  sounds.hurt();
  showOverlay({
    kicker: "The lantern gutters out",
    title: "The wisps found you",
    body: `Your map ends at Depth ${ROMAN[game.levelIndex]}, ${surveyedPercent()}% surveyed, `
      + `after ${formatTime(game.elapsedMs + game.penaltyMs)} and ${game.steps} steps. `
      + `Score ${game.score}. Shake off the cold and try the descent again.`,
    button: "Try again",
    best: bestLine(),
  });
}

function onEnterCell(x, y) {
  revealAround(x, y);
  for (const [i, rune] of game.runes.entries()) {
    if (!rune.taken && rune.x === x && rune.y === y) {
      rune.taken = true;
      game.runesHeld += 1;
      game.score += 300;
      sounds.rune(game.runesHeld);
      burst(x, y, "#57d9c5", 26);
      if (game.runesHeld >= 3) {
        sounds.gateOpen();
        toast("All three runes — the exit gate stands open!");
        game.hintPath = shortestPath(game.depth, cellAt(game.depth, x, y), cellAt(game.depth, game.exit.x, game.exit.y));
        game.hintUntil = performance.now() + 5000;
      } else {
        toast(`${RUNE_NAMES[i]} gathered (${game.runesHeld}/3)`);
      }
      updateObjectives();
    }
  }
  for (const gem of game.gems) {
    if (!gem.taken && gem.x === x && gem.y === y) {
      gem.taken = true;
      game.gemsHeld += 1;
      game.score += 75;
      sounds.gem();
      burst(x, y, "#7ee0ff", 12);
      updateObjectives();
    }
  }
  if (x === game.exit.x && y === game.exit.y) {
    if (game.runesHeld >= 3) {
      depthComplete();
    } else {
      toast(`The gate is sealed — ${3 - game.runesHeld} rune${game.runesHeld === 2 ? "" : "s"} still missing`);
      sounds.bump();
    }
  }
  updateHud();
}

function tryStep(dirName) {
  const player = game.player;
  const dir = dirByName(dirName);
  if (!dir || player.progress < 1) return false;
  const here = cellAt(game.depth, player.x, player.y);
  player.facing = { x: dir.dx, y: dir.dy };
  if (here.walls[dir.wall]) {
    sounds.bump();
    return false;
  }
  player.fromX = player.x;
  player.fromY = player.y;
  player.x += dir.dx;
  player.y += dir.dy;
  player.toX = player.x;
  player.toY = player.y;
  player.progress = 0;
  player.moving = true;
  game.steps += 1;
  return true;
}

function wispChooseStep(wisp) {
  const here = cellAt(game.depth, wisp.x, wisp.y);
  const options = openNeighbours(game.depth, here);
  if (options.length === 0) return;
  const distToPlayer = distanceField(game.depth, cellAt(game.depth, game.player.x, game.player.y));
  const myDist = distToPlayer[wisp.y * game.depth.cols + wisp.x];
  let choice;
  if (myDist >= 0 && myDist <= 8 && wisp.rng.next() < 0.82) {
    // Hunt: step to whichever neighbour is closest to the lantern.
    choice = options.reduce((best, opt) => {
      const d = distToPlayer[opt.cell.y * game.depth.cols + opt.cell.x];
      const bd = distToPlayer[best.cell.y * game.depth.cols + best.cell.x];
      return d < bd ? opt : best;
    }, options[0]);
  } else {
    const forward = options.filter((opt) => !(opt.cell.x === wisp.fromX && opt.cell.y === wisp.fromY));
    choice = (forward.length ? forward : options)[wisp.rng.int((forward.length ? forward : options).length)];
  }
  wisp.fromX = wisp.x;
  wisp.fromY = wisp.y;
  wisp.x = choice.cell.x;
  wisp.y = choice.cell.y;
  wisp.toX = wisp.x;
  wisp.toY = wisp.y;
  wisp.progress = 0;
}

function catchCheck(now) {
  const player = game.player;
  if (now < player.invulnerableUntil) return;
  for (const wisp of game.wisps) {
    const dx = wisp.px - player.px;
    const dy = wisp.py - player.py;
    if (dx * dx + dy * dy < 0.32) {
      game.hearts -= 1;
      sounds.hurt();
      burst(player.x, player.y, "#ff8fa3", 24);
      updateHud();
      if (game.hearts <= 0) {
        loseRun();
        return;
      }
      toast(`A wisp brushed your lantern — ${game.hearts} heart${game.hearts === 1 ? "" : "s"} left`);
      const start = cellAt(game.depth, 0, game.depth.rows - 1);
      player.x = start.x; player.y = start.y;
      player.px = start.x; player.py = start.y;
      player.fromX = start.x; player.fromY = start.y;
      player.toX = start.x; player.toY = start.y;
      player.progress = 1;
      player.moving = false;
      player.invulnerableUntil = now + 2500;
      clickPath = [];
      revealAround(start.x, start.y);
      return;
    }
  }
}

function requestHint() {
  if (game.phase !== "playing") return;
  const from = cellAt(game.depth, game.player.x, game.player.y);
  const targets = game.runesHeld >= 3
    ? [{ x: game.exit.x, y: game.exit.y }]
    : game.runes.filter((r) => !r.taken);
  let best = null;
  for (const target of targets) {
    const path = shortestPath(game.depth, from, cellAt(game.depth, target.x, target.y));
    if (path && (!best || path.length < best.length)) best = path;
  }
  if (best) {
    game.hintPath = best;
    game.hintUntil = performance.now() + 6000;
    game.penaltyMs += 10000;
    sounds.hint();
    toast("A golden thread (+10s on the clock)");
    updateHud();
  }
}

function togglePause() {
  if (game.phase === "playing") {
    game.phase = "paused";
    showOverlay({
      kicker: "The lantern rests",
      title: "Paused",
      body: `Depth ${ROMAN[game.levelIndex]} · ${formatTime(game.elapsedMs + game.penaltyMs)} · `
        + `${game.steps} steps · ${game.runesHeld}/3 runes · surveyed ${surveyedPercent()}%.`,
      button: "Keep walking",
    });
  } else if (game.phase === "paused") {
    game.phase = "playing";
    hideOverlay();
  }
}

function restartDepth() {
  if (!["playing", "paused"].includes(game.phase)) return;
  game.penaltyMs += 15000;
  buildDepth(game.levelIndex);
  game.phase = "playing";
  hideOverlay();
  toast("Depth restarted (+15s on the clock)");
}

function update(dtMs, now) {
  // Particles drift in every phase so overlays sit over a living board.
  for (const p of game.particles) {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.02;
    p.life -= dtMs / 900;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  if (game.phase !== "playing") return;

  game.elapsedMs += dtMs;
  if (game.hintPath && now > game.hintUntil) game.hintPath = null;

  const player = game.player;
  const sprinting = keysDown.has("shift") && game.stamina > 0.02 && player.moving;
  game.stamina = Math.min(1, Math.max(0, game.stamina + (sprinting ? -dtMs / 2600 : dtMs / 4200)));

  if (player.progress < 1) {
    const speed = sprinting ? 8.6 : 5.6; // cells per second
    player.progress = Math.min(1, player.progress + (dtMs / 1000) * speed);
    player.px = player.fromX + (player.toX - player.fromX) * player.progress;
    player.py = player.fromY + (player.toY - player.fromY) * player.progress;
    if (player.progress >= 1) {
      player.moving = false;
      sounds.step(sprinting);
      onEnterCell(player.x, player.y);
      if (game.phase !== "playing") return;
    }
  }
  if (player.progress >= 1) {
    if (clickPath.length > 0) {
      const next = clickPath[0];
      const dx = next.x - player.x;
      const dy = next.y - player.y;
      const dirName = dx === 1 ? "right" : dx === -1 ? "left" : dy === 1 ? "down" : dy === -1 ? "up" : null;
      if (dirName && tryStep(dirName)) clickPath.shift();
      else clickPath = [];
    } else if (heldDirs.length > 0) {
      tryStep(heldDirs[heldDirs.length - 1]);
    }
  }

  for (const wisp of game.wisps) {
    if (wisp.progress < 1) {
      wisp.progress = Math.min(1, wisp.progress + (dtMs / 1000) * wisp.speed);
      wisp.px = wisp.fromX + (wisp.toX - wisp.fromX) * wisp.progress;
      wisp.py = wisp.fromY + (wisp.toY - wisp.fromY) * wisp.progress;
    } else {
      wispChooseStep(wisp);
    }
  }
  catchCheck(now);
  updateHud();
}

function frame(now) {
  const dtMs = Math.min(80, now - lastFrame);
  lastFrame = now;
  update(dtMs, now);
  drawBoard(boardCtx, game, now);
  drawMinimap(minimapCtx, game);
  requestAnimationFrame(frame);
}

// ---- input ---------------------------------------------------------------

const keysDown = new Set();
const KEY_DIRS = {
  arrowup: "up", w: "up",
  arrowdown: "down", s: "down",
  arrowleft: "left", a: "left",
  arrowright: "right", d: "right",
};

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (KEY_DIRS[key]) {
    event.preventDefault();
    sounds.wake();
    clickPath = [];
    if (!heldDirs.includes(KEY_DIRS[key])) heldDirs.push(KEY_DIRS[key]);
  }
  keysDown.add(key);
  if (key === "h") requestHint();
  if (key === "p" || key === "escape") togglePause();
  if (key === "r") restartDepth();
  if (key === "m") toggleSound();
  if ((key === " " || key === "enter") && game.phase !== "playing") {
    event.preventDefault();
    overlayAction();
  }
});

window.addEventListener("keyup", (event) => {
  const key = event.key.toLowerCase();
  keysDown.delete(key);
  if (KEY_DIRS[key]) heldDirs = heldDirs.filter((d) => d !== KEY_DIRS[key]);
});

board.addEventListener("click", (event) => {
  if (game.phase !== "playing" || !game.geo) return;
  sounds.wake();
  const rect = board.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / rect.width) * board.width;
  const py = ((event.clientY - rect.top) / rect.height) * board.height;
  const cellX = Math.floor((px - game.geo.originX) / game.geo.cell);
  const cellY = Math.floor((py - game.geo.originY) / game.geo.cell);
  const target = cellAt(game.depth, cellX, cellY);
  if (!target) return;
  const path = shortestPath(game.depth, cellAt(game.depth, game.player.x, game.player.y), target);
  if (path && path.length > 1) {
    clickPath = path.slice(1);
    toast(`Walking to ${cellX + 1}, ${cellY + 1} — ${clickPath.length} steps`);
  }
});

function toggleSound() {
  sounds.wake();
  const on = sounds.toggle();
  $("btn-sound").textContent = `Sound: ${on ? "on" : "off"}`;
}

function overlayAction() {
  sounds.wake();
  if (game.phase === "title" || game.phase === "won" || game.phase === "lost") startRun();
  else if (game.phase === "depth-done") {
    buildDepth(game.levelIndex + 1);
    game.phase = "playing";
    hideOverlay();
    toast(`Depth ${ROMAN[game.levelIndex]} — ${PALETTES[game.levelIndex].name}`);
  } else if (game.phase === "paused") togglePause();
}

$("overlay-button").addEventListener("click", overlayAction);
$("btn-hint").addEventListener("click", requestHint);
$("btn-pause").addEventListener("click", togglePause);
$("btn-restart").addEventListener("click", restartDepth);
$("btn-sound").addEventListener("click", toggleSound);

for (const button of document.querySelectorAll("#dpad button")) {
  const dir = button.dataset.dir;
  const press = (event) => {
    event.preventDefault();
    sounds.wake();
    clickPath = [];
    if (!heldDirs.includes(dir)) heldDirs.push(dir);
  };
  const release = () => { heldDirs = heldDirs.filter((d) => d !== dir); };
  button.addEventListener("pointerdown", press);
  button.addEventListener("pointerup", release);
  button.addEventListener("pointerleave", release);
}

// Boot onto the title board: Depth I is already carved behind the card so
// the first thing a visitor sees is the labyrinth itself.
buildDepth(0);
$("overlay-best").textContent = bestLine();
requestAnimationFrame(frame);
