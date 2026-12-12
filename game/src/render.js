// Painting the labyrinth. Everything is drawn with canvas shapes — stone,
// moss, lantern-light, runes and wisps — so the game ships no image files
// and every screenshot is the game's own code rendering itself.

export const PALETTES = [
  { name: "The Moss Galleries", floor: "#1d3a2c", floorAlt: "#234433", wall: "#0e241a", wallEdge: "#3f7a58", moss: "#4da36a", water: "#1c4a4d", glow: "#ffe9a8" },
  { name: "The Drowned Stacks", floor: "#1a3242", floorAlt: "#203d4f", wall: "#0d2030", wallEdge: "#3d7291", moss: "#3f9a8a", water: "#155e6b", glow: "#c9f2ff" },
  { name: "The Ember Vault", floor: "#3a2a20", floorAlt: "#463324", wall: "#241610", wallEdge: "#96603a", moss: "#8a7a3f", water: "#4d2c1c", glow: "#ffd9a0" },
];

function shadeHash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 974634211) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export function boardGeometry(game, width, height) {
  const pad = 26;
  const cell = Math.min((width - pad * 2) / game.depth.cols, (height - pad * 2) / game.depth.rows);
  const originX = (width - cell * game.depth.cols) / 2;
  const originY = (height - cell * game.depth.rows) / 2;
  return { cell, originX, originY, width, height };
}

function centre(geo, x, y) {
  return [geo.originX + (x + 0.5) * geo.cell, geo.originY + (y + 0.5) * geo.cell];
}

function drawFloor(ctx, game, geo, palette, now) {
  const { depth } = game;
  for (const cell of depth.cells) {
    const px = geo.originX + cell.x * geo.cell;
    const py = geo.originY + cell.y * geo.cell;
    const explored = game.explored.has(cell.y * depth.cols + cell.x);
    const checker = (cell.x + cell.y) % 2 === 0;
    ctx.fillStyle = checker ? palette.floor : palette.floorAlt;
    ctx.fillRect(px, py, geo.cell + 1, geo.cell + 1);
    const grain = shadeHash(cell.x, cell.y, game.levelIndex + 1);
    if (grain > 0.72) {
      ctx.fillStyle = palette.moss;
      ctx.globalAlpha = 0.16 + grain * 0.14;
      ctx.beginPath();
      ctx.ellipse(px + geo.cell * (0.25 + grain * 0.5), py + geo.cell * 0.72, geo.cell * 0.3, geo.cell * 0.16, grain, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (grain < 0.14) {
      const shimmer = 0.5 + 0.5 * Math.sin(now / 700 + cell.x * 1.7 + cell.y);
      ctx.fillStyle = palette.water;
      ctx.globalAlpha = 0.35 + shimmer * 0.25;
      ctx.beginPath();
      ctx.ellipse(px + geo.cell / 2, py + geo.cell * 0.62, geo.cell * 0.36, geo.cell * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (!explored) {
      ctx.fillStyle = "rgba(3, 10, 8, 0.62)";
      ctx.fillRect(px, py, geo.cell + 1, geo.cell + 1);
    }
  }
}

function drawWalls(ctx, game, geo, palette) {
  const { depth } = game;
  ctx.lineCap = "round";
  for (const cell of depth.cells) {
    const px = geo.originX + cell.x * geo.cell;
    const py = geo.originY + cell.y * geo.cell;
    const s = geo.cell;
    const segments = [];
    if (cell.walls.n) segments.push([px, py, px + s, py]);
    if (cell.walls.w) segments.push([px, py, px, py + s]);
    if (cell.x === depth.cols - 1 && cell.walls.e) segments.push([px + s, py, px + s, py + s]);
    if (cell.y === depth.rows - 1 && cell.walls.s) segments.push([px, py + s, px + s, py + s]);
    for (const [x1, y1, x2, y2] of segments) {
      ctx.strokeStyle = palette.wall;
      ctx.lineWidth = Math.max(5, s * 0.24);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = palette.wallEdge;
      ctx.lineWidth = Math.max(1.6, s * 0.07);
      ctx.beginPath(); ctx.moveTo(x1, y1 - 1); ctx.lineTo(x2, y2 - 1); ctx.stroke();
    }
    if (shadeHash(cell.x, cell.y, 77) > 0.9) {
      ctx.fillStyle = palette.moss;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(px + s * 0.14, py + s * 0.14, s * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

const RUNE_GLYPHS = ["ᚱ", "ᚦ", "ᛟ"];

function drawRune(ctx, x, y, size, glyph, now, taken) {
  if (taken) return;
  const bob = Math.sin(now / 420 + x) * size * 0.08;
  const pulse = 0.75 + 0.25 * Math.sin(now / 300 + y);
  const halo = ctx.createRadialGradient(x, y + bob, 1, x, y + bob, size * 1.15);
  halo.addColorStop(0, `rgba(87, 217, 197, ${0.55 * pulse})`);
  halo.addColorStop(1, "rgba(87, 217, 197, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(x, y + bob, size * 1.15, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = "#57d9c5";
  ctx.lineWidth = 2;
  ctx.strokeRect(-size * 0.42, -size * 0.42, size * 0.84, size * 0.84);
  ctx.restore();
  ctx.fillStyle = "#d9fff4";
  ctx.font = `bold ${Math.round(size * 0.72)}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(glyph, x, y + bob + 1);
}

function drawGem(ctx, x, y, size, now, seed) {
  const bob = Math.sin(now / 500 + seed * 2.1) * size * 0.07;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.fillStyle = "#7ee0ff";
  ctx.strokeStyle = "#e6fbff";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.42);
  ctx.lineTo(size * 0.3, -size * 0.08);
  ctx.lineTo(0, size * 0.46);
  ctx.lineTo(-size * 0.3, -size * 0.08);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.42);
  ctx.lineTo(size * 0.3, -size * 0.08);
  ctx.lineTo(-size * 0.3, -size * 0.08);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawExitGate(ctx, game, geo, now) {
  const [x, y] = centre(geo, game.exit.x, game.exit.y);
  const s = geo.cell;
  const open = game.runesHeld >= 3;
  const pulse = 0.7 + 0.3 * Math.sin(now / 260);
  const halo = ctx.createRadialGradient(x, y, 2, x, y, s * 1.7);
  halo.addColorStop(0, open ? `rgba(242, 193, 78, ${0.65 * pulse})` : "rgba(150, 160, 170, 0.35)");
  halo.addColorStop(1, "rgba(242, 193, 78, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(x, y, s * 1.7, 0, Math.PI * 2); ctx.fill();
  // Stone arch with two pillars and a lintel.
  ctx.fillStyle = open ? "#8a6a2f" : "#4c5a58";
  ctx.fillRect(x - s * 0.42, y - s * 0.1, s * 0.18, s * 0.52);
  ctx.fillRect(x + s * 0.24, y - s * 0.1, s * 0.18, s * 0.52);
  ctx.beginPath();
  ctx.arc(x, y - s * 0.08, s * 0.42, Math.PI, 0);
  ctx.lineTo(x + s * 0.42, y - s * 0.08);
  ctx.lineTo(x + s * 0.24, y - s * 0.08);
  ctx.arc(x, y - s * 0.08, s * 0.24, 0, Math.PI, true);
  ctx.closePath(); ctx.fill();
  // The doorway itself: dark when sealed, a spill of daylight when open.
  const door = ctx.createLinearGradient(x, y - s * 0.34, x, y + s * 0.42);
  if (open) {
    door.addColorStop(0, "#fff3c4");
    door.addColorStop(1, "#f2c14e");
  } else {
    door.addColorStop(0, "#22302c");
    door.addColorStop(1, "#0c1714");
  }
  ctx.fillStyle = door;
  ctx.beginPath();
  ctx.arc(x, y - s * 0.08, s * 0.24, Math.PI, 0);
  ctx.lineTo(x + s * 0.24, y + s * 0.42);
  ctx.lineTo(x - s * 0.24, y + s * 0.42);
  ctx.closePath(); ctx.fill();
  if (!open) {
    ctx.strokeStyle = "#9fb4ac";
    ctx.lineWidth = 2;
    for (const off of [-0.14, 0, 0.14]) {
      ctx.beginPath();
      ctx.moveTo(x + s * off, y - s * 0.28);
      ctx.lineTo(x + s * off, y + s * 0.42);
      ctx.stroke();
    }
  }
  ctx.fillStyle = open ? "#ffe9a8" : "#a9bfa4";
  ctx.font = `bold ${Math.max(10, Math.round(s * 0.34))}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.fillText(open ? "EXIT" : `${game.runesHeld}/3`, x, y - s * 0.62);
}

function drawHintThread(ctx, game, geo, now) {
  if (!game.hintPath || game.hintPath.length < 2) return;
  ctx.save();
  ctx.strokeStyle = "rgba(242, 193, 78, 0.9)";
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 7]);
  ctx.lineDashOffset = -now / 40;
  ctx.beginPath();
  game.hintPath.forEach((cell, i) => {
    const [x, y] = centre(geo, cell.x, cell.y);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.restore();
}

function drawWisp(ctx, wisp, geo, now) {
  const [x, y] = centre(geo, wisp.px, wisp.py);
  const s = geo.cell;
  const flicker = 0.8 + 0.2 * Math.sin(now / 130 + wisp.phase * 9);
  const halo = ctx.createRadialGradient(x, y, 1, x, y, s * 0.95);
  halo.addColorStop(0, `rgba(207, 216, 255, ${0.75 * flicker})`);
  halo.addColorStop(0.45, "rgba(150, 170, 255, 0.28)");
  halo.addColorStop(1, "rgba(150, 170, 255, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(x, y, s * 0.95, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#eef1ff";
  ctx.beginPath();
  ctx.ellipse(x, y - s * 0.05, s * 0.2, s * 0.27, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - s * 0.18, y + s * 0.16);
  ctx.quadraticCurveTo(x, y + s * (0.42 + 0.08 * Math.sin(now / 160 + wisp.phase)), x + s * 0.18, y + s * 0.16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#2b3566";
  ctx.beginPath(); ctx.arc(x - s * 0.08, y - s * 0.1, s * 0.045, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + s * 0.08, y - s * 0.1, s * 0.045, 0, Math.PI * 2); ctx.fill();
}

function drawCartographer(ctx, game, geo, now) {
  const [x, y] = centre(geo, game.player.px, game.player.py);
  const s = geo.cell;
  const bob = game.player.moving ? Math.abs(Math.sin(now / 90)) * s * 0.06 : 0;
  const hurtFlash = game.player.invulnerableUntil > now && Math.floor(now / 110) % 2 === 0;
  ctx.save();
  if (hurtFlash) ctx.globalAlpha = 0.45;
  // Cloak
  ctx.fillStyle = "#b5522f";
  ctx.beginPath();
  ctx.moveTo(x, y - s * 0.42 - bob);
  ctx.quadraticCurveTo(x + s * 0.34, y - s * 0.1, x + s * 0.3, y + s * 0.4);
  ctx.quadraticCurveTo(x, y + s * 0.28, x - s * 0.3, y + s * 0.4);
  ctx.quadraticCurveTo(x - s * 0.34, y - s * 0.1, x, y - s * 0.42 - bob);
  ctx.fill();
  // Hood and face
  ctx.fillStyle = "#8a3d22";
  ctx.beginPath(); ctx.arc(x, y - s * 0.3 - bob, s * 0.24, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#f2c9a0";
  ctx.beginPath(); ctx.arc(x, y - s * 0.26 - bob, s * 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#33302a";
  const look = game.player.facing;
  ctx.beginPath(); ctx.arc(x - s * 0.06 + look.x * s * 0.05, y - s * 0.27 - bob + look.y * s * 0.04, s * 0.03, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + s * 0.06 + look.x * s * 0.05, y - s * 0.27 - bob + look.y * s * 0.04, s * 0.03, 0, Math.PI * 2); ctx.fill();
  // Rolled map under one arm
  ctx.save();
  ctx.translate(x - s * 0.3, y + s * 0.08);
  ctx.rotate(0.7);
  ctx.fillStyle = "#e8d9ae";
  ctx.fillRect(-s * 0.07, -s * 0.26, s * 0.14, s * 0.52);
  ctx.fillStyle = "#b5522f";
  ctx.fillRect(-s * 0.07, -s * 0.04, s * 0.14, s * 0.08);
  ctx.restore();
  // Lantern in the other hand
  const lx = x + s * 0.36;
  const ly = y + s * 0.16 + Math.sin(now / 300) * s * 0.03;
  ctx.strokeStyle = "#5a4632";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + s * 0.2, y); ctx.lineTo(lx, ly - s * 0.14); ctx.stroke();
  ctx.fillStyle = "#3a2c1c";
  ctx.fillRect(lx - s * 0.11, ly - s * 0.14, s * 0.22, s * 0.3);
  ctx.fillStyle = "#ffe9a8";
  ctx.fillRect(lx - s * 0.07, ly - s * 0.09, s * 0.14, s * 0.2);
  ctx.restore();
}

function drawLanternLight(ctx, game, geo, palette, now) {
  const [x, y] = centre(geo, game.player.px, game.player.py);
  const radius = geo.cell * (4.6 + 0.18 * Math.sin(now / 240));
  const dark = ctx.createRadialGradient(x, y, geo.cell * 0.6, x, y, radius * 1.9);
  dark.addColorStop(0, "rgba(2, 8, 6, 0)");
  dark.addColorStop(0.55, "rgba(2, 8, 6, 0.18)");
  dark.addColorStop(1, "rgba(2, 8, 6, 0.66)");
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, geo.width, geo.height);
  const warm = ctx.createRadialGradient(x, y, 1, x, y, radius);
  warm.addColorStop(0, "rgba(255, 214, 130, 0.20)");
  warm.addColorStop(1, "rgba(255, 214, 130, 0)");
  ctx.fillStyle = warm;
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  void palette;
}

function drawParticles(ctx, game) {
  for (const p of game.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawBoard(ctx, game, now) {
  const palette = PALETTES[game.levelIndex % PALETTES.length];
  const geo = boardGeometry(game, ctx.canvas.width, ctx.canvas.height);
  game.geo = geo;
  const backdrop = ctx.createLinearGradient(0, 0, 0, geo.height);
  backdrop.addColorStop(0, "#0a1d15");
  backdrop.addColorStop(1, "#050f0b");
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, geo.width, geo.height);
  // Fireflies drifting over the stone.
  for (let i = 0; i < 42; i += 1) {
    const fx = (shadeHash(i, 3, 5) * geo.width + Math.sin(now / 1600 + i) * 22 + geo.width) % geo.width;
    const fy = (shadeHash(i, 9, 6) * geo.height + Math.cos(now / 1900 + i * 1.3) * 16 + geo.height) % geo.height;
    ctx.globalAlpha = 0.12 + 0.2 * (0.5 + 0.5 * Math.sin(now / 500 + i * 2.4));
    ctx.fillStyle = palette.glow;
    ctx.beginPath(); ctx.arc(fx, fy, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawFloor(ctx, game, geo, palette, now);
  drawHintThread(ctx, game, geo, now);
  for (const gem of game.gems) {
    if (gem.taken) continue;
    const [x, y] = centre(geo, gem.x, gem.y);
    drawGem(ctx, x, y, geo.cell * 0.8, now, gem.x * 3 + gem.y);
  }
  game.runes.forEach((rune, i) => {
    const [x, y] = centre(geo, rune.x, rune.y);
    drawRune(ctx, x, y, geo.cell * 0.92, RUNE_GLYPHS[i % RUNE_GLYPHS.length], now, rune.taken);
  });
  drawExitGate(ctx, game, geo, now);
  drawWalls(ctx, game, geo, palette);
  for (const wisp of game.wisps) drawWisp(ctx, wisp, geo, now);
  drawCartographer(ctx, game, geo, now);
  drawLanternLight(ctx, game, geo, palette, now);
  drawParticles(ctx, game);

  // Depth banner in the corner of the board itself, so screenshots carry it.
  ctx.fillStyle = "rgba(5, 15, 11, 0.72)";
  const label = `Depth ${["I", "II", "III"][game.levelIndex]} · ${palette.name}`;
  ctx.font = "italic 15px Georgia, serif";
  const w = ctx.measureText(label).width + 24;
  ctx.beginPath();
  ctx.roundRect(12, geo.height - 40, w, 28, 8);
  ctx.fill();
  ctx.fillStyle = "#e9f2e4";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 24, geo.height - 25);
}

export function drawMinimap(ctx, game) {
  const { depth } = game;
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.fillStyle = "#081510";
  ctx.fillRect(0, 0, width, height);
  const cell = Math.min(width / depth.cols, height / depth.rows);
  const ox = (width - cell * depth.cols) / 2;
  const oy = (height - cell * depth.rows) / 2;
  for (const c of depth.cells) {
    const idx = c.y * depth.cols + c.x;
    if (!game.explored.has(idx)) continue;
    const px = ox + c.x * cell;
    const py = oy + c.y * cell;
    ctx.fillStyle = game.visited.has(idx) ? "#cdbd8f" : "#5d735f";
    ctx.fillRect(px, py, cell, cell);
    ctx.strokeStyle = "#0d2018";
    ctx.lineWidth = Math.max(1, cell * 0.22);
    ctx.beginPath();
    if (c.walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
    if (c.walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
    if (c.walls.e) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
    if (c.walls.s) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
    ctx.stroke();
  }
  const dot = (x, y, colour, r) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const rune of game.runes) {
    if (!rune.taken && game.explored.has(rune.y * depth.cols + rune.x)) dot(rune.x, rune.y, "#57d9c5", cell * 0.34);
  }
  if (game.explored.has(game.exit.y * depth.cols + game.exit.x)) dot(game.exit.x, game.exit.y, "#f2c14e", cell * 0.4);
  for (const wisp of game.wisps) {
    if (game.explored.has(Math.round(wisp.py) * depth.cols + Math.round(wisp.px))) {
      dot(wisp.px, wisp.py, "#cfd8ff", cell * 0.3);
    }
  }
  dot(game.player.px, game.player.py, "#fff3c4", cell * 0.42);
  ctx.strokeStyle = "#b5522f";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(ox + (game.player.px + 0.5) * cell, oy + (game.player.py + 0.5) * cell, cell * 0.42, 0, Math.PI * 2);
  ctx.stroke();
}
