// Three-floor mine dungeon generator. Each visit receives a fresh layout.

export const DUNGEON_WIDTH = 15;
export const DUNGEON_HEIGHT = 11;

function random(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function key(x, y) {
  return `${x},${y}`;
}

// Fisher-Yates：seed 相同则布局完全一致，且每格被抽到的概率均匀。
function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function generateFloor(seed, floor) {
  const rand = random((seed + floor * 7919) >>> 0);
  const tiles = Array.from({ length: DUNGEON_HEIGHT }, () => Array(DUNGEON_WIDTH).fill('#'));
  const carve = (x, y) => {
    if (x > 0 && y > 0 && x < DUNGEON_WIDTH - 1 && y < DUNGEON_HEIGHT - 1) tiles[y][x] = '.';
  };

  let x = 1;
  let y = 1;
  carve(x, y);
  for (let i = 0; i < 100; i += 1) {
    const direction = Math.floor(rand() * 4);
    if (direction === 0) x += 1;
    if (direction === 1) x -= 1;
    if (direction === 2) y += 1;
    if (direction === 3) y -= 1;
    x = Math.max(1, Math.min(DUNGEON_WIDTH - 2, x));
    y = Math.max(1, Math.min(DUNGEON_HEIGHT - 2, y));
    carve(x, y);
    if (rand() > 0.6) carve(x + (rand() > 0.5 ? 1 : -1), y);
  }

  // Add a few rooms so every floor has wider chambers among the winding tunnels.
  for (let room = 0; room < 4; room += 1) {
    const rx = 1 + Math.floor(rand() * (DUNGEON_WIDTH - 5));
    const ry = 1 + Math.floor(rand() * (DUNGEON_HEIGHT - 4));
    const rw = 2 + Math.floor(rand() * 3);
    const rh = 2 + Math.floor(rand() * 2);
    for (let yy = ry; yy < Math.min(DUNGEON_HEIGHT - 1, ry + rh); yy += 1) {
      for (let xx = rx; xx < Math.min(DUNGEON_WIDTH - 1, rx + rw); xx += 1) carve(xx, yy);
    }
  }

  const floorCells = [];
  const seen = new Set([key(1, 1)]);
  const queue = [{ x: 1, y: 1 }];
  while (queue.length) {
    const cell = queue.shift();
    floorCells.push(cell);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { x: cell.x + dx, y: cell.y + dy };
      const nextKey = key(next.x, next.y);
      if (next.x > 0 && next.y > 0 && next.x < DUNGEON_WIDTH - 1 && next.y < DUNGEON_HEIGHT - 1
        && tiles[next.y][next.x] === '.' && !seen.has(nextKey)) {
        seen.add(nextKey);
        queue.push(next);
      }
    }
  }
  // 房间可能挖出入口到不了的孤立口袋，统一封回岩壁，保证每层全连通。
  for (let y = 1; y < DUNGEON_HEIGHT - 1; y += 1) {
    for (let x = 1; x < DUNGEON_WIDTH - 1; x += 1) {
      if (tiles[y][x] === '.' && !seen.has(key(x, y))) tiles[y][x] = '#';
    }
  }

  const distance = (cell) => Math.abs(cell.x - 1) + Math.abs(cell.y - 1);
  const exit = floorCells.reduce((best, cell) => (distance(cell) > distance(best) ? cell : best), floorCells[0]);
  tiles[1][1] = 'up';
  tiles[exit.y][exit.x] = floor === 3 ? 'exit' : 'down';

  const reserved = new Set([key(1, 1), key(exit.x, exit.y)]);
  const shuffled = shuffle([...floorCells], rand);
  const oreCount = 5 + floor * 2;
  for (const cell of shuffled) {
    if (reserved.has(key(cell.x, cell.y))) continue;
    tiles[cell.y][cell.x] = 'ore';
    reserved.add(key(cell.x, cell.y));
    if (reserved.size >= oreCount + 2) break;
  }
  return tiles;
}

export function createMineDungeon(seed = Date.now()) {
  return {
    seed,
    floor: 1,
    player: { x: 1, y: 1 },
    floors: [1, 2, 3].map((floor) => generateFloor(seed, floor)),
  };
}

export function dungeonTile(dungeon) {
  return dungeon.floors[dungeon.floor - 1][dungeon.player.y][dungeon.player.x];
}

export function isDungeonWalkable(dungeon, x, y) {
  if (x < 0 || y < 0 || x >= DUNGEON_WIDTH || y >= DUNGEON_HEIGHT) return false;
  return dungeon.floors[dungeon.floor - 1][y][x] !== '#';
}
