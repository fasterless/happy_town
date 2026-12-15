import { describe, it, expect } from 'vitest';
import {
  createMineDungeon,
  dungeonTile,
  isDungeonWalkable,
  DUNGEON_WIDTH,
  DUNGEON_HEIGHT,
} from '../src/world/mineDungeon.js';

const SEEDS = [1, 42, 2026, 987654321];

function flat(floor) {
  return floor.flat();
}

function reachableTiles(floor) {
  const seen = new Set(['1,1']);
  const queue = [{ x: 1, y: 1 }];
  while (queue.length) {
    const cell = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cell.x + dx;
      const y = cell.y + dy;
      const k = `${x},${y}`;
      if (x > 0 && y > 0 && x < DUNGEON_WIDTH - 1 && y < DUNGEON_HEIGHT - 1
        && floor[y][x] !== '#' && !seen.has(k)) {
        seen.add(k);
        queue.push({ x, y });
      }
    }
  }
  return seen;
}

describe('随机矿洞', () => {
  it('每次进入生成三层，玩家从第一层入口出发', () => {
    for (const seed of SEEDS) {
      const dungeon = createMineDungeon(seed);
      expect(dungeon.floor).toBe(1);
      expect(dungeon.player).toEqual({ x: 1, y: 1 });
      expect(dungeon.floors).toHaveLength(3);
      for (const floor of dungeon.floors) {
        expect(floor).toHaveLength(DUNGEON_HEIGHT);
        expect(floor.every((row) => row.length === DUNGEON_WIDTH)).toBe(true);
      }
    }
  });

  it('同一 seed 布局一致，不同 seed 布局不同', () => {
    expect(createMineDungeon(42).floors).toEqual(createMineDungeon(42).floors);
    expect(createMineDungeon(42).floors).not.toEqual(createMineDungeon(43).floors);
  });

  it('每层入口可上行、最远通道是楼梯或出口，矿脉数量按层递增', () => {
    for (const seed of SEEDS) {
      const { floors } = createMineDungeon(seed);
      floors.forEach((floor, index) => {
        expect(floor[1][1]).toBe('up');
        const tiles = flat(floor);
        expect(tiles).toContain(index === 2 ? 'exit' : 'down');
        expect(tiles.filter((tile) => tile === 'ore')).toHaveLength(5 + (index + 1) * 2);
      });
    }
  });

  it('所有非岩壁格子都能从入口走到（含楼梯与矿脉）', () => {
    for (const seed of SEEDS) {
      for (const floor of createMineDungeon(seed).floors) {
        const reached = reachableTiles(floor);
        for (let y = 1; y < DUNGEON_HEIGHT - 1; y += 1) {
          for (let x = 1; x < DUNGEON_WIDTH - 1; x += 1) {
            if (floor[y][x] !== '#') expect(reached.has(`${x},${y}`)).toBe(true);
          }
        }
      }
    }
  });

  it('地图外圈始终是岩壁，越界不可行走', () => {
    const dungeon = createMineDungeon(7);
    const floor = dungeon.floors[0];
    for (let x = 0; x < DUNGEON_WIDTH; x += 1) {
      expect(floor[0][x]).toBe('#');
      expect(floor[DUNGEON_HEIGHT - 1][x]).toBe('#');
    }
    for (let y = 0; y < DUNGEON_HEIGHT; y += 1) {
      expect(floor[y][0]).toBe('#');
      expect(floor[y][DUNGEON_WIDTH - 1]).toBe('#');
    }
    expect(isDungeonWalkable(dungeon, -1, 1)).toBe(false);
    expect(isDungeonWalkable(dungeon, 1, -1)).toBe(false);
    expect(isDungeonWalkable(dungeon, DUNGEON_WIDTH, 1)).toBe(false);
    expect(isDungeonWalkable(dungeon, 1, DUNGEON_HEIGHT)).toBe(false);
    expect(isDungeonWalkable(dungeon, 0, 0)).toBe(false);
    expect(isDungeonWalkable(dungeon, 1, 1)).toBe(true);
  });

  it('dungeonTile 返回玩家当前所在格', () => {
    const dungeon = createMineDungeon(2026);
    expect(dungeonTile(dungeon)).toBe('up');
    const floor = dungeon.floors[0];
    let ore = null;
    for (let y = 1; y < DUNGEON_HEIGHT - 1 && !ore; y += 1) {
      for (let x = 1; x < DUNGEON_WIDTH - 1; x += 1) {
        if (floor[y][x] === 'ore') {
          ore = { x, y };
          break;
        }
      }
    }
    expect(ore).toBeTruthy();
    dungeon.player = ore;
    expect(dungeonTile(dungeon)).toBe('ore');
    expect(isDungeonWalkable(dungeon, ore.x, ore.y)).toBe(true);
  });
});
