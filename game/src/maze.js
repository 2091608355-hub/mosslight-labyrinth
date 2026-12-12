// Maze carving and pathfinding for the three depths.
//
// A depth is a grid of cells. Each cell knows which of its four walls stand.
// We carve with an iterative depth-first walk (the classic "recursive
// backtracker", unrolled so big depths cannot overflow the stack), then
// knock through a handful of extra walls so the labyrinth has loops to
// escape through instead of only dead ends.

export const DIRS = [
  { name: "up", dx: 0, dy: -1, wall: "n", opposite: "s" },
  { name: "right", dx: 1, dy: 0, wall: "e", opposite: "w" },
  { name: "down", dx: 0, dy: 1, wall: "s", opposite: "n" },
  { name: "left", dx: -1, dy: 0, wall: "w", opposite: "e" },
];

export function dirByName(name) {
  return DIRS.find((d) => d.name === name) || null;
}

function blankGrid(cols, rows) {
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, seen: false });
    }
  }
  return cells;
}

export function cellAt(depth, x, y) {
  if (x < 0 || y < 0 || x >= depth.cols || y >= depth.rows) return null;
  return depth.cells[y * depth.cols + x];
}

export function carveMaze(cols, rows, rng, loopChance) {
  const cells = blankGrid(cols, rows);
  const depth = { cols, rows, cells };
  const stack = [cells[0]];
  cells[0].seen = true;
  while (stack.length > 0) {
    const here = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const next = cellAt(depth, here.x + dir.dx, here.y + dir.dy);
      if (next && !next.seen) options.push({ dir, next });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { dir, next } = options[rng.int(options.length)];
    here.walls[dir.wall] = false;
    next.walls[dir.opposite] = false;
    next.seen = true;
    stack.push(next);
  }
  // Braid in some loops: a perfect maze is a tree, and a tree gives a wisp
  // nowhere to be dodged. Removing a few interior walls makes rings.
  for (const cell of cells) {
    for (const dir of [DIRS[1], DIRS[2]]) {
      const next = cellAt(depth, cell.x + dir.dx, cell.y + dir.dy);
      if (next && cell.walls[dir.wall] && rng.next() < loopChance) {
        cell.walls[dir.wall] = false;
        next.walls[dir.opposite] = false;
      }
    }
    cell.seen = false;
  }
  return depth;
}

export function openNeighbours(depth, cell) {
  const out = [];
  for (const dir of DIRS) {
    if (cell.walls[dir.wall]) continue;
    const next = cellAt(depth, cell.x + dir.dx, cell.y + dir.dy);
    if (next) out.push({ dir, cell: next });
  }
  return out;
}

// Breadth-first distances from one cell to everywhere reachable. The game
// uses this to place runes far from the entrance, to send wisps hunting,
// and to draw the golden hint thread.
export function distanceField(depth, start) {
  const dist = new Int32Array(depth.cols * depth.rows).fill(-1);
  const queue = [start];
  dist[start.y * depth.cols + start.x] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const here = queue[head];
    const d = dist[here.y * depth.cols + here.x];
    for (const { cell } of openNeighbours(depth, here)) {
      const idx = cell.y * depth.cols + cell.x;
      if (dist[idx] === -1) {
        dist[idx] = d + 1;
        queue.push(cell);
      }
    }
  }
  return dist;
}

export function shortestPath(depth, from, to) {
  if (from.x === to.x && from.y === to.y) return [from];
  const prev = new Map();
  const queue = [from];
  prev.set(from.y * depth.cols + from.x, null);
  for (let head = 0; head < queue.length; head += 1) {
    const here = queue[head];
    if (here.x === to.x && here.y === to.y) break;
    for (const { cell } of openNeighbours(depth, here)) {
      const idx = cell.y * depth.cols + cell.x;
      if (!prev.has(idx)) {
        prev.set(idx, here);
        queue.push(cell);
      }
    }
  }
  const targetIdx = to.y * depth.cols + to.x;
  if (!prev.has(targetIdx)) return null;
  const path = [];
  let cursor = to;
  while (cursor) {
    path.push(cursor);
    cursor = prev.get(cursor.y * depth.cols + cursor.x);
  }
  return path.reverse();
}

// Pick spread-out far cells for the runes and the exit gate: sort cells by
// distance from the entrance, then greedily keep ones that are also far
// from everything already chosen, so no two prizes huddle together.
export function pickFarCells(depth, start, count, rng, minApart) {
  const dist = distanceField(depth, start);
  const ranked = depth.cells
    .filter((c) => dist[c.y * depth.cols + c.x] > 6)
    .map((c) => ({ cell: c, d: dist[c.y * depth.cols + c.x] + rng.range(0, 6) }))
    .sort((a, b) => b.d - a.d);
  const chosen = [];
  for (const { cell } of ranked) {
    if (chosen.length >= count) break;
    const farEnough = chosen.every(
      (other) => Math.abs(other.x - cell.x) + Math.abs(other.y - cell.y) >= minApart,
    );
    if (farEnough) chosen.push(cell);
  }
  // Relax the spacing if the depth is too small to satisfy it.
  for (const { cell } of ranked) {
    if (chosen.length >= count) break;
    if (!chosen.includes(cell)) chosen.push(cell);
  }
  return chosen;
}

export function deadEnds(depth) {
  return depth.cells.filter((cell) => openNeighbours(depth, cell).length === 1);
}
