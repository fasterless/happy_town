import { describe, it, expect } from 'vitest';
import { tileToScreen, screenToTile, TILE_W, TILE_H } from '../src/world/iso.js';
import { findPath } from '../src/world/pathfind.js';
import { isBlocked, FARM_PLOTS, GREENHOUSE_PLOTS, ORCHARD_TREES, RANCH_ANIMALS, APIARY_HIVES, SHORE_TIDEPOOLS, SPAWN, ROWS, MAP_SIZE, SPOTS, BUILDINGS, PROPS, LAMPS } from '../src/world/map.js';
import {
  createWorldState,
  plantSeed,
  waterPlot,
  harvestPlot,
  sellCrop,
  plantGreenhouse,
  harvestGreenhouse,
  startCraft,
  collectCraft,
  cookDish,
  castLine,
  digMine,
  upgradePick,
  sellOre,
  serveGuest,
  todaysGuests,
  boardRequestOf,
  forageForest,
  completeBoardRequest,
  growthStage,
  allCrops,
  weatherOf,
  talkFriend,
  giftFlower,
  giftLeaderboard,
  friendBondFull,
  giftBlockNote,
  friendHearts,
  claimDailyBonus,
  dailyRemaining,
  achievementsOf,
  makeWish,
  wishGiftOf,
  forecast,
  skyViewOf,
  harvestOrchard,
  orchardReady,
  sellFruit,
  careAnimal,
  ranchReady,
  sellRanch,
  collectHoney,
  apiaryReady,
  sellHoney,
  soakHotSpring,
  havePicnic,
  picnicFriendOf,
  quarryStone,
  sellQuarry,
  campByFire,
  isCampNight,
  forageSecret,
  pickFlower,
  sellFlower,
  sellForage,
  collectShoreFind,
  shoreReady,
  sellShoreFind,
  describeBag,
} from '../src/world/sim.js';
import { loadWorld, WORLD_STORAGE_KEY } from '../src/world/save.js';
import { dialogueOf, stepNpcs, createNpcs } from '../src/world/npc.js';
import { mineLoot } from '../src/config/mine.js';
import { craftingRecipes } from '../src/config/crafting.js';
import { GIFT_MILESTONES } from '../src/config/world.js';

const NOW = new Date('2026-09-24T08:00:00').getTime();

describe('俯视坐标', () => {
  it('投影后再取整能回到原来的格子', () => {
    for (const [tx, ty] of [[0, 0], [3, 5], [14, 27], [31, 31]]) {
      const screen = tileToScreen(tx, ty);
      const back = screenToTile(screen.x, screen.y);
      expect(back).toEqual({ tx, ty });
    }
  });

  it('正交网格：右移一格偏一个瓦片宽，下移一格偏一个瓦片高', () => {
    const origin = tileToScreen(2, 2);
    const right = tileToScreen(3, 2);
    const down = tileToScreen(2, 3);
    expect(right.x - origin.x).toBe(TILE_W);
    expect(right.y - origin.y).toBe(0);
    expect(down.y - origin.y).toBe(TILE_H);
    expect(down.x - origin.x).toBe(0);
  });
});

describe('小镇地图', () => {
  it('每一行都和 MAP_SIZE 一样宽', () => {
    expect(ROWS).toHaveLength(MAP_SIZE);
    expect(ROWS.every((row) => row.length === MAP_SIZE)).toBe(true);
  });

  it('出生点、交互点与门口都是可以站上去的格子', () => {
    expect(isBlocked(SPAWN.tx, SPAWN.ty)).toBe(false);
    for (const spot of SPOTS) {
      const reachable = [
        [spot.tx, spot.ty],
        [spot.tx - 1, spot.ty],
        [spot.tx + 1, spot.ty],
        [spot.tx, spot.ty - 1],
        [spot.tx, spot.ty + 1],
      ].some(([tx, ty]) => !isBlocked(tx, ty));
      expect(reachable).toBe(true);
    }
  });

  it('每座建筑都能从出生点走到门前', () => {
    for (const building of BUILDINGS) {
      const front = { tx: building.tx, ty: building.ty + building.h };
      const path = findPath(SPAWN, front, isBlocked);
      expect(path.length).toBeGreaterThan(0);
    }
  });

  it('温泉小路可从出生点抵达，池水不可通行', () => {
    const spring = SPOTS.find((spot) => spot.kind === 'spring');
    expect(spring).toBeTruthy();
    expect(findPath(SPAWN, { tx: spring.tx, ty: spring.ty }, isBlocked).length).toBeGreaterThan(0);
    expect(isBlocked(35, 27)).toBe(true);
  });

  it('山顶观星台有专属石台并能从出生点抵达', () => {
    const observatory = SPOTS.find((spot) => spot.kind === 'observatory');
    expect(observatory).toBeTruthy();
    expect(findPath(SPAWN, observatory, isBlocked).length).toBeGreaterThan(0);
    expect(ROWS[3][6]).toBe('o');
    const observatoryProps = PROPS.filter((prop) => (prop.tx === 5 || prop.tx === 9) && prop.ty === 3);
    expect(observatoryProps.map((prop) => prop.type)).toEqual(['signpost', 'telescope']);
    expect(observatoryProps.every((prop) => !isBlocked(prop.tx, prop.ty))).toBe(true);
  });

  it('图书馆门前有可卖货的书摊，且能从出生点走到', () => {
    const library = BUILDINGS.find((building) => building.id === 'library');
    expect(library).toBeTruthy();
    const stall = SPOTS.find((spot) => spot.id === 'libraryStall');
    expect(stall).toBeTruthy();
    expect(stall.kind).toBe('sell');
    expect(stall.ty).toBe(library.ty + library.h);
    expect(stall.tx).toBeGreaterThanOrEqual(library.tx);
    expect(stall.tx).toBeLessThan(library.tx + library.w);
    expect(isBlocked(stall.tx, stall.ty)).toBe(false);
    expect(findPath(SPAWN, stall, isBlocked).length).toBeGreaterThan(0);
  });

  it('社区会堂门前有公告栏，且能从出生点走到', () => {
    const hall = BUILDINGS.find((building) => building.id === 'communityHall');
    expect(hall).toBeTruthy();
    const board = SPOTS.find((spot) => spot.id === 'hallBoard');
    expect(board).toBeTruthy();
    expect(board.kind).toBe('board');
    expect(board.ty).toBe(hall.ty + hall.h);
    expect(board.tx).toBeGreaterThanOrEqual(hall.tx);
    expect(board.tx).toBeLessThan(hall.tx + hall.w);
    expect(isBlocked(board.tx, board.ty)).toBe(false);
    expect(findPath(SPAWN, board, isBlocked).length).toBeGreaterThan(0);
  });

  it('野餐草坪铺满整块空地、交互点可从出生点走到，装饰不重叠', () => {
    const lawn = SPOTS.find((spot) => spot.id === 'picnicLawn');
    expect(lawn).toBeTruthy();
    expect(lawn.kind).toBe('picnic');
    for (let y = 17; y <= 19; y += 1) {
      for (let x = 2; x <= 9; x += 1) {
        expect(ROWS[y][x]).toBe('k');
        expect(isBlocked(x, y)).toBe(false);
      }
    }
    expect(findPath(SPAWN, lawn, isBlocked).length).toBeGreaterThan(0);
    const lawnProps = PROPS.filter((p) => p.tx >= 2 && p.tx <= 9 && p.ty >= 17 && p.ty <= 19);
    expect(lawnProps.length).toBeGreaterThan(0);
    const keys = lawnProps.map((p) => `${p.tx},${p.ty}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain(`${lawn.tx},${lawn.ty}`);
  });

  it('采石场/营地/秘境三处都铺了专属地面、地标可达且不压在装饰上', () => {
    const checks = [
      ['quarry', 'quarry', 21, 3, 19, 2, 23, 4],
      ['camp', 'camp', 32, 30, 32, 29, 32, 31],
      ['secretGrove', 'secret', 35, 20, 34, 20, 35, 21],
    ];
    const propKeys = new Set(PROPS.map((p) => `${p.tx},${p.ty}`));
    for (const [id, ground, sx, sy, x0, y0, x1, y1] of checks) {
      const spot = SPOTS.find((s) => s.id === id);
      expect(spot).toBeTruthy();
      expect(spot.tx).toBe(sx);
      expect(spot.ty).toBe(sy);
      expect(isBlocked(sx, sy)).toBe(false);
      expect(findPath(SPAWN, spot, isBlocked).length).toBeGreaterThan(0);
      expect(ROWS[y0][x0]).toBe(ground === 'quarry' ? 'c' : ground === 'camp' ? 'v' : 'w');
      expect(propKeys.has(`${sx},${sy}`)).toBe(false);
    }
  });

  it('湖岸潮池都能从出生点抵达且地面可行走', () => {
    expect(SHORE_TIDEPOOLS).toHaveLength(3);
    for (const pool of SHORE_TIDEPOOLS) {
      expect(isBlocked(pool.tx, pool.ty)).toBe(false);
      expect(findPath(SPAWN, pool, isBlocked).length).toBeGreaterThan(0);
    }
  });
});

describe('寻路', () => {
  it('能绕开一堵墙', () => {
    const wall = new Set(['1,0', '1,1', '1,2']);
    const blocked = (tx, ty) => wall.has(`${tx},${ty}`);
    const path = findPath({ tx: 0, ty: 1 }, { tx: 2, ty: 1 }, blocked);
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual({ tx: 2, ty: 1 });
    expect(path.every((step) => !blocked(step.tx, step.ty))).toBe(true);
  });

  it('终点被堵住时走不过去', () => {
    const path = findPath({ tx: 0, ty: 0 }, { tx: 1, ty: 0 }, (tx, ty) => tx === 1 && ty === 0);
    expect(path).toEqual([]);
  });

  it('小镇地图上从出生点走得到湖边', () => {
    const path = findPath(SPAWN, { tx: 14, ty: 15 }, isBlocked);
    expect(path.length).toBeGreaterThan(0);
    expect(isBlocked(SPAWN.tx, SPAWN.ty)).toBe(false);
  });
});

describe('种田', () => {
  it('播种扣金币，浇水后按时间成熟，收获进背包', () => {
    let state = createWorldState(NOW);
    const before = state.coin;
    let result = plantSeed(state, 0, 1001, NOW);
    expect(result.ok).toBe(true);
    state = result.state;
    expect(state.coin).toBe(before - 2);

    expect(growthStage(state.plots[0], { growTime: 30 }, NOW + 1000)).toBeLessThan(4);
    result = harvestPlot(state, 0, NOW + 1000);
    expect(result.ok).toBe(false);

    state = waterPlot(state, 0).state;
    result = harvestPlot(state, 0, NOW + 30000);
    expect(result.ok).toBe(true);
    expect(result.state.bag.crop_1001).toBe(2);

    result = sellCrop(result.state, 1001, 2);
    expect(result.ok).toBe(true);
    expect(result.state.coin).toBe(before - 2 + 4);
    expect(result.state.bag.crop_1001).toBeUndefined();
  });

  it('金币不够时种不了，不能重复播种', () => {
    const broke = createWorldState(NOW);
    broke.coin = 0;
    expect(plantSeed(broke, 0, 1001, NOW).ok).toBe(false);

    const planted = plantSeed(createWorldState(NOW), 0, 1001, NOW).state;
    expect(plantSeed(planted, 0, 1002, NOW).ok).toBe(false);
  });

  it('地图上正好有 12 块田和 6 块温室', () => {
    expect(FARM_PLOTS).toHaveLength(12);
    expect(GREENHOUSE_PLOTS).toHaveLength(6);
  });
});

describe('温室、加工、料理', () => {
  it('温室一天只能种一轮，成熟后收获', () => {
    let state = createWorldState(NOW);
    state = plantGreenhouse(state, 0, 1301, NOW).state;
    expect(plantGreenhouse(state, 0, 1301, NOW + 1000).ok).toBe(false);
    const harvested = harvestGreenhouse(state, 0, NOW + 10 * 60 * 1000);
    expect(harvested.ok).toBe(true);
    expect(harvested.state.bag.crop_1301).toBe(3);
  });

  it('加工消耗原料，到点才能取成品', () => {
    let state = createWorldState(NOW);
    state.bag.crop_1001 = 4;
    const recipe = craftingRecipes[0];
    state = startCraft(state, recipe.id, NOW).state;
    expect(state.bag.crop_1001).toBeUndefined();
    expect(collectCraft(state, NOW + 1000).ok).toBe(false);
    const done = collectCraft(state, NOW + recipe.time * 1000);
    expect(done.ok).toBe(true);
    expect(done.state.bag[recipe.result.key]).toBe(1);
  });

  it('食材够就能做出菜', () => {
    const state = createWorldState(NOW);
    state.bag.crop_1002 = 3;
    state.bag.crop_1006 = 2;
    const cooked = cookDish(state, 7001);
    expect(cooked.ok).toBe(true);
    expect(cooked.state.bag.dish_7001).toBe(1);
  });
});

describe('萤火林与公告栏', () => {
  it('采集每天最多三次，并把资源放进独立背包', () => {
    let state = createWorldState(NOW);
    for (let i = 0; i < 3; i += 1) {
      const result = forageForest(state, NOW);
      expect(result.ok).toBe(true);
      state = result.state;
    }
    expect(forageForest(state, NOW).ok).toBe(false);
    expect(Object.keys(state.bag).some((key) => key.startsWith('forage_'))).toBe(true);
  });

  it('公告栏当天固定一张委托，材料够时只能完成一次', () => {
    const request = boardRequestOf(NOW);
    let state = createWorldState(NOW);
    state.bag[request.item] = request.count;
    const result = completeBoardRequest(state, NOW);
    expect(result.ok).toBe(true);
    expect(result.state.coin).toBe(200 + request.reward);
    expect(completeBoardRequest(result.state, NOW).ok).toBe(false);
    expect(boardRequestOf(NOW)).toEqual(request);
  });
});

describe('钓鱼、矿洞、咖啡馆', () => {
  it('钓上来的都是已知的鱼', () => {
    let state = createWorldState(NOW);
    for (let i = 0; i < 12; i += 1) {
      const result = castLine(state, NOW);
      expect(result.ok).toBe(true);
      state = result.state;
    }
    const keys = Object.keys(state.bag);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((key) => /^fish_[1-6]$/.test(key))).toBe(true);
    expect(state.coin).toBeLessThan(200);
  });

  it('挖到的东西都在矿洞掉落表里', () => {
    const known = new Set(mineLoot.map((item) => item.key));
    let state = createWorldState(NOW);
    for (let i = 0; i < 10; i += 1) state = digMine(state, NOW).state;
    for (const key of Object.keys(state.bag)) expect(known.has(key)).toBe(true);
    expect(state.stamina).toBe(0);
    expect(digMine(state, NOW).ok).toBe(false);
  });

  it('材料不够升不了镐，够了就能升', () => {
    const state = createWorldState(NOW);
    expect(upgradePick(state).ok).toBe(false);
    state.coin = 500;
    state.bag.ore_copper = 15;
    const upgraded = upgradePick(state);
    expect(upgraded.ok).toBe(true);
    expect(upgraded.state.pickLevel).toBe(2);
    expect(upgraded.state.coin).toBe(0);
  });

  it('矿石按配置的价格卖出', () => {
    const state = createWorldState(NOW);
    state.bag.ore_copper = 2;
    const sold = sellOre(state, 'ore_copper', 2);
    expect(sold.ok).toBe(true);
    expect(sold.state.coin).toBe(200 + 24);
  });

  it('客人点的菜端上才给钱', () => {
    const guest = todaysGuests(NOW)[0];
    const state = createWorldState(NOW);
    expect(serveGuest(state, guest.id, NOW).ok).toBe(false);
    state.bag[`dish_${guest.dish.id}`] = 1;
    const served = serveGuest(state, guest.id, NOW);
    expect(served.ok).toBe(true);
    expect(served.state.coin).toBeGreaterThan(200);
    expect(serveGuest(served.state, guest.id, NOW).ok).toBe(false);
  });
});

describe('存档与邻居', () => {
  it('坏存档回退成新档，不抛错', () => {
    const memory = new Map();
    globalThis.localStorage = {
      getItem: (k) => (memory.has(k) ? memory.get(k) : null),
      setItem: (k, v) => memory.set(k, String(v)),
      removeItem: (k) => memory.delete(k),
    };
    localStorage.setItem(WORLD_STORAGE_KEY, '{不是json');
    const fresh = loadWorld(NOW);
    expect(fresh.coin).toBe(200);
    expect(fresh.plots).toHaveLength(12);

    localStorage.setItem(WORLD_STORAGE_KEY, JSON.stringify({ version: 1, coin: 999, plots: [] }));
    const kept = loadWorld(NOW);
    expect(kept.coin).toBe(999);
    expect(kept.plots).toHaveLength(12);
    expect(kept.springDay).toBe('');
    expect(kept.shore).toEqual({});
    localStorage.removeItem(WORLD_STORAGE_KEY);
  });

  it('邻居会走动，也有话说', () => {
    const npcs = createNpcs();
    const moved = stepNpcs(npcs, 5000, 900);
    const travelled = moved.some((npc, i) => npc.tx !== npcs[i].tx || npc.ty !== npcs[i].ty);
    expect(travelled).toBe(true);
    // 走动的邻居会朝移动方向转身。
    expect(moved.every((npc) => ['up', 'down', 'left', 'right'].includes(npc.facing))).toBe(true);
    expect(dialogueOf('npc_mayor', NOW).length).toBeGreaterThan(0);
  });
});

describe('季节作物不再卡死', () => {
  it('活动结束后种下的季节作物依然能收获与卖出', () => {
    // 直接把一株夏日限定作物（西瓜 1103）塞进田里，模拟"活动已结束"。
    let state = createWorldState(NOW);
    state.plots[0] = { cropId: 1103, plantedAt: NOW - 60 * 60 * 1000, watered: true };
    expect(allCrops().some((c) => c.id === 1103)).toBe(true);

    const harvested = harvestPlot(state, 0, NOW);
    expect(harvested.ok).toBe(true);
    expect(harvested.state.bag.crop_1103).toBeGreaterThan(0);
    state = harvested.state;

    const sold = sellCrop(state, 1103, state.bag.crop_1103);
    expect(sold.ok).toBe(true);
    expect(sold.state.coin).toBeGreaterThan(200);
  });
});

describe('天气 / 好感 / 登录奖励 / 额度', () => {
  it('天气按日期固定，刷新不变', () => {
    expect(weatherOf(NOW).id).toBe(weatherOf(NOW).id);
    expect(['sunny', 'cloudy', 'rainy']).toContain(weatherOf(NOW).id);
  });

  it('雨天让作物长得更快', () => {
    const plot = { cropId: 1001, plantedAt: NOW, watered: false };
    const crop = { growTime: 30 };
    const rainy = { id: 'rainy', growth: 0.72 };
    // 在同一时刻，雨天的进度阶段 >= 晴天。
    const t = NOW + 22 * 1000;
    expect(growthStage(plot, crop, t, rainy)).toBeGreaterThanOrEqual(growthStage(plot, crop, t));
  });

  it('每位邻居每天首次聊天 +5 好感，同一天不重复加', () => {
    let state = createWorldState(NOW);
    const first = talkFriend(state, 'npc_mayor', NOW);
    expect(first.gained).toBe(5);
    expect(first.points).toBe(5);
    state = first.state;
    const again = talkFriend(state, 'npc_mayor', NOW);
    expect(again.gained).toBe(0);
    expect(again.points).toBe(5);
    // 隔天再聊又能加。
    const nextDay = talkFriend(again.state, 'npc_mayor', NOW + 24 * 60 * 60 * 1000);
    expect(nextDay.gained).toBe(5);
    expect(friendHearts(20)).toBe(1);
    expect(friendHearts(100)).toBe(5);
  });

  it('每天首次进入领登录奖励，同一天只领一次', () => {
    const state = createWorldState(NOW);
    const claim = claimDailyBonus(state, NOW);
    expect(claim.ok).toBe(true);
    expect(claim.state.coin).toBe(260);
    expect(claimDailyBonus(claim.state, NOW).ok).toBe(false);
  });

  it('每日剩余额度随行为递减', () => {
    let state = createWorldState(NOW);
    expect(dailyRemaining(state, NOW).fish).toBe(5);
    state = castLine(state, NOW).state;
    expect(dailyRemaining(state, NOW).fish).toBe(4);
  });

  it('成就按统计推进', () => {
    const state = createWorldState(NOW);
    const list = achievementsOf(state);
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((a) => a.done === false)).toBe(true);
  });
});

describe('许愿喷泉', () => {
  it('每天可许一次愿并拿到礼物，同一天不重复', () => {
    const state = createWorldState(NOW);
    const first = makeWish(state, NOW);
    expect(first.ok).toBe(true);
    // 礼物要么给金币，要么给一件采集物，总之背包/金币会变多。
    const gotCoin = first.state.coin > state.coin;
    const gotItem = Object.keys(first.state.bag).length > 0;
    expect(gotCoin || gotItem).toBe(true);
    expect(typeof first.state.wishDay).toBe('string');
    expect(first.state.wishDay.length).toBeGreaterThan(0);
    expect(dailyRemaining(first.state, NOW).wished).toBe(true);
    const again = makeWish(first.state, NOW);
    expect(again.ok).toBe(false);
  });

  it('隔天可以再次许愿', () => {
    const state = makeWish(createWorldState(NOW), NOW).state;
    const nextDay = makeWish(state, NOW + 24 * 60 * 60 * 1000);
    expect(nextDay.ok).toBe(true);
  });

  it('当天的礼物按日期固定，刷新不变', () => {
    expect(wishGiftOf(NOW)).toEqual(wishGiftOf(NOW));
  });

  it('许愿计入成就进度', () => {
    const state = makeWish(createWorldState(NOW), NOW).state;
    const wishAch = achievementsOf(state).find((a) => a.id === 'wish');
    expect(wishAch).toBeTruthy();
    expect(wishAch.value).toBe(1);
  });
});

describe('天气瞭望台', () => {
  it('返回连续多天、按日期固定的预报', () => {
    const list = forecast(NOW, 3);
    expect(list).toHaveLength(3);
    expect(list.map((d) => d.offset)).toEqual([0, 1, 2]);
    expect(forecast(NOW, 3)).toEqual(forecast(NOW, 3));
  });

  it('第一天就是今天的天气', () => {
    const list = forecast(NOW, 2);
    expect(list[0].id).toBe(weatherOf(NOW).id);
    const tomorrow = weatherOf(NOW + 24 * 60 * 60 * 1000);
    expect(list[1].id).toBe(tomorrow.id);
  });
});

describe('山顶观星台', () => {
  it('描述随昼夜、天气和季节变化，且不依赖存档状态', () => {
    const clearNight = skyViewOf(22, 'summer_cool', { id: 'sunny' });
    const rainyNight = skyViewOf(22, 'summer_cool', { id: 'rainy' });
    const daytime = skyViewOf(12, 'summer_cool', { id: 'sunny' });
    expect(clearNight).toMatchObject({ phase: 'night' });
    expect(clearNight.text).toContain('银河');
    expect(rainyNight.text).toContain('雨云');
    expect(daytime).toMatchObject({ phase: 'day' });
    expect(daytime.text).not.toBe(clearNight.text);
    expect(skyViewOf(22, 'winter_feast', { id: 'sunny' }).text).toContain('冬夜');
  });
});

describe('地图装饰物', () => {
  it('都在地图内、站在可通行的地面上（不埋进建筑/墙/水/田里）', () => {
    expect(PROPS.length).toBeGreaterThan(0);
    for (const prop of PROPS) {
      expect(prop.tx).toBeGreaterThan(0);
      expect(prop.ty).toBeGreaterThan(0);
      expect(prop.tx).toBeLessThan(MAP_SIZE - 1);
      expect(prop.ty).toBeLessThan(MAP_SIZE - 1);
      expect(isBlocked(prop.tx, prop.ty)).toBe(false);
    }
  });

  it('不和交互点或路灯占用同一格', () => {
    const taken = new Set([
      ...SPOTS.map((s) => `${s.tx},${s.ty}`),
      ...LAMPS.map((l) => `${l.tx},${l.ty}`),
    ]);
    for (const prop of PROPS) {
      expect(taken.has(`${prop.tx},${prop.ty}`)).toBe(false);
    }
  });
});

describe('果园', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('果树都在地图内的可通行地面上', () => {
    expect(ORCHARD_TREES.length).toBeGreaterThan(0);
    for (const tree of ORCHARD_TREES) {
      expect(isBlocked(tree.tx, tree.ty)).toBe(false);
      expect(tree.fruit).toBeTruthy();
    }
  });

  it('每棵每天摘一次，摘到果子进背包，隔天恢复', () => {
    let state = createWorldState(NOW);
    expect(orchardReady(state, 0, NOW)).toBe(true);
    const res = harvestOrchard(state, 0, NOW);
    expect(res.ok).toBe(true);
    state = res.state;
    const fruitKeys = Object.keys(state.bag).filter((k) => k.startsWith('fruit_'));
    expect(fruitKeys.length).toBe(1);
    expect(state.bag[fruitKeys[0]]).toBeGreaterThan(0);
    // 同一天再摘失败
    expect(orchardReady(state, 0, NOW)).toBe(false);
    expect(harvestOrchard(state, 0, NOW).ok).toBe(false);
    // 隔天恢复
    expect(orchardReady(state, 0, NOW + DAY)).toBe(true);
    expect(harvestOrchard(state, 0, NOW + DAY).ok).toBe(true);
  });

  it('果子能在货摊卖钱', () => {
    let state = harvestOrchard(createWorldState(NOW), 0, NOW).state;
    const key = Object.keys(state.bag).find((k) => k.startsWith('fruit_'));
    const before = state.coin;
    const sold = sellFruit(state, key, state.bag[key]);
    expect(sold.ok).toBe(true);
    expect(sold.state.coin).toBeGreaterThan(before);
    // 背包里的果子也能被货摊目录识别（sellKind=fruit）
    const listed = describeBag(state).find((it) => it.key === key);
    expect(listed).toBeTruthy();
    expect(listed.sell).toBeGreaterThan(0);
  });
});

describe('牧场', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('动物都在地图内的可通行草甸上', () => {
    expect(RANCH_ANIMALS.length).toBeGreaterThan(0);
    for (const beast of RANCH_ANIMALS) {
      expect(isBlocked(beast.tx, beast.ty)).toBe(false);
      expect(beast.animal).toBeTruthy();
    }
  });

  it('每只每天照料一次，产品进背包，隔天恢复', () => {
    let state = createWorldState(NOW);
    expect(ranchReady(state, 0, NOW)).toBe(true);
    const res = careAnimal(state, 0, NOW);
    expect(res.ok).toBe(true);
    state = res.state;
    const productKeys = Object.keys(state.bag).filter((k) => k.startsWith('ranch_'));
    expect(productKeys.length).toBe(1);
    expect(state.bag[productKeys[0]]).toBeGreaterThan(0);
    // 同一天再照料失败
    expect(ranchReady(state, 0, NOW)).toBe(false);
    expect(careAnimal(state, 0, NOW).ok).toBe(false);
    // 隔天恢复
    expect(ranchReady(state, 0, NOW + DAY)).toBe(true);
    expect(careAnimal(state, 0, NOW + DAY).ok).toBe(true);
  });

  it('畜产品能在货摊卖钱，并计入成就与每日额度', () => {
    let state = careAnimal(createWorldState(NOW), 0, NOW).state;
    const key = Object.keys(state.bag).find((k) => k.startsWith('ranch_'));
    const before = state.coin;
    const sold = sellRanch(state, key, state.bag[key]);
    expect(sold.ok).toBe(true);
    expect(sold.state.coin).toBeGreaterThan(before);
    // 货摊目录识别（sellKind=ranch）
    const listed = describeBag(state).find((it) => it.key === key);
    expect(listed).toBeTruthy();
    expect(listed.sell).toBeGreaterThan(0);
    // 成就进度与每日剩余
    const ach = achievementsOf(state).find((a) => a.id === 'ranch');
    expect(ach).toBeTruthy();
    expect(ach.value).toBeGreaterThan(0);
    expect(dailyRemaining(state, NOW).ranch).toBe(RANCH_ANIMALS.length - 1);
  });
});

describe('湖岸浅滩', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('潮池可分别拾取、每天限一次并在隔天恢复', () => {
    let state = createWorldState(NOW);
    expect(dailyRemaining(state, NOW).shore).toBe(SHORE_TIDEPOOLS.length);
    expect(shoreReady(state, 0, NOW)).toBe(true);

    const first = collectShoreFind(state, 0, NOW);
    expect(first.ok).toBe(true);
    state = first.state;
    expect(shoreReady(state, 0, NOW)).toBe(false);
    expect(collectShoreFind(state, 0, NOW).ok).toBe(false);
    expect(shoreReady(state, 1, NOW)).toBe(true);
    expect(dailyRemaining(state, NOW).shore).toBe(SHORE_TIDEPOOLS.length - 1);
    expect(shoreReady(state, 0, NOW + DAY)).toBe(true);
  });

  it('潮池能掉落配置物品，拾取物可以出售并计入成就', () => {
    const oldRandom = Math.random;
    let state = createWorldState(NOW);
    try {
      Math.random = () => 0.99;
      state = collectShoreFind(state, 0, NOW).state;
      expect(state.bag.shore_pearl).toBe(1);
    } finally {
      Math.random = oldRandom;
    }

    const listed = describeBag(state).find((item) => item.key === 'shore_pearl');
    expect(listed).toMatchObject({ sell: 110, sellKind: 'shore' });
    const sold = sellShoreFind(state, 'shore_pearl', 1);
    expect(sold.ok).toBe(true);
    expect(sold.state.coin).toBe(310);
    expect(achievementsOf(state).find((item) => item.id === 'shore').value).toBe(1);
  });

  it('不存在的潮池或拾取物不能使用', () => {
    const state = createWorldState(NOW);
    expect(collectShoreFind(state, SHORE_TIDEPOOLS.length, NOW).ok).toBe(false);
    expect(sellShoreFind(state, 'shore_unknown', 1).ok).toBe(false);
  });
});

describe('林间温泉', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('每天泡一次恢复最多 3 点体力，体力满时不消耗次数', () => {
    let state = createWorldState(NOW);
    expect(soakHotSpring(state, NOW).ok).toBe(false);
    expect(dailyRemaining(state, NOW).spring).toBe(0);
    state = digMine(state, NOW).state;
    expect(dailyRemaining(state, NOW).spring).toBe(1);
    const first = soakHotSpring(state, NOW);
    expect(first.ok).toBe(true);
    expect(first.state.stamina).toBe(state.stamina + 1);
    expect(first.state.springDay).toBeTruthy();
    expect(dailyRemaining(first.state, NOW).spring).toBe(0);
    expect(soakHotSpring(first.state, NOW).ok).toBe(false);
  });

  it('体力耗尽后恢复 3 点，隔天可再次使用', () => {
    let state = createWorldState(NOW);
    for (let i = 0; i < 10; i += 1) state = digMine(state, NOW).state;
    const soaked = soakHotSpring(state, NOW);
    expect(soaked.ok).toBe(true);
    expect(soaked.state.stamina).toBe(3);

    const nextDay = NOW + DAY;
    for (let i = 0; i < 4; i += 1) state = digMine(state, nextDay).state;
    expect(state.stamina).toBe(6);
    const nextSoak = soakHotSpring(state, nextDay);
    expect(nextSoak.ok).toBe(true);
    expect(nextSoak.state.stamina).toBe(9);
  });
});

describe('蜂场', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('蜂箱都在地图内的可通行地面上', () => {
    expect(APIARY_HIVES.length).toBeGreaterThan(0);
    for (const hive of APIARY_HIVES) {
      expect(isBlocked(hive.tx, hive.ty)).toBe(false);
    }
  });

  it('每箱每天收一次蜜，蜂蜜进背包，隔天恢复', () => {
    let state = createWorldState(NOW);
    expect(apiaryReady(state, 0, NOW)).toBe(true);
    const res = collectHoney(state, 0, NOW);
    expect(res.ok).toBe(true);
    state = res.state;
    expect(state.bag.apiary_honey).toBeGreaterThan(0);
    // 同一天再收失败
    expect(apiaryReady(state, 0, NOW)).toBe(false);
    expect(collectHoney(state, 0, NOW).ok).toBe(false);
    // 隔天恢复
    expect(apiaryReady(state, 0, NOW + DAY)).toBe(true);
    expect(collectHoney(state, 0, NOW + DAY).ok).toBe(true);
  });

  it('蜂蜜能在货摊卖钱，并计入成就与每日额度', () => {
    const state = collectHoney(createWorldState(NOW), 0, NOW).state;
    const before = state.coin;
    const sold = sellHoney(state, 'apiary_honey', state.bag.apiary_honey);
    expect(sold.ok).toBe(true);
    expect(sold.state.coin).toBeGreaterThan(before);
    const listed = describeBag(state).find((it) => it.key === 'apiary_honey');
    expect(listed).toBeTruthy();
    expect(listed.sell).toBeGreaterThan(0);
    const ach = achievementsOf(state).find((a) => a.id === 'honey');
    expect(ach).toBeTruthy();
    expect(ach.value).toBeGreaterThan(0);
    expect(dailyRemaining(state, NOW).apiary).toBe(APIARY_HIVES.length - 1);
  });
});

describe('野餐草坪', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('每天一次、恢复体力并给固定邻居加好感，隔天恢复', () => {
    const friend = picnicFriendOf(NOW);
    expect(friend).toBeTruthy();
    expect(picnicFriendOf(NOW)).toBe(friend);

    let state = createWorldState(NOW);
    state = digMine(state, NOW).state;
    state = digMine(state, NOW).state;
    const staminaBefore = state.stamina;
    const pointsBefore = state.friends?.[friend.id]?.points || 0;
    expect(dailyRemaining(state, NOW).picnic).toBe(1);

    const res = havePicnic(state, NOW);
    expect(res.ok).toBe(true);
    expect(res.message).toContain(friend.name);
    expect(res.state.stamina).toBe(staminaBefore + 2);
    expect(res.state.friends[friend.id].points).toBe(pointsBefore + 2);
    expect(res.state.picnicDay).toBeTruthy();
    expect(dailyRemaining(res.state, NOW).picnic).toBe(0);
    expect(havePicnic(res.state, NOW).ok).toBe(false);
    expect(havePicnic(res.state, NOW + DAY).ok).toBe(true);
  });

  it('体力满时野餐不浪费恢复量，好感仍增加且不超过上限', () => {
    let state = createWorldState(NOW);
    const friend = picnicFriendOf(NOW);
    const full = state.stamina;
    const res = havePicnic(state, NOW);
    expect(res.ok).toBe(true);
    expect(res.state.stamina).toBe(full);
    expect(res.message).toContain('恢复 0 点体力');

    const nearMax = createWorldState(NOW);
    nearMax.friends = { [friend.id]: { points: 99, day: '' } };
    const capped = havePicnic(nearMax, NOW);
    expect(capped.state.friends[friend.id].points).toBe(100);
    expect(capped.message).toContain('好感 +1');
  });

  it('野餐计入成就进度，并在读档后保留日期', () => {
    const state = havePicnic(createWorldState(NOW), NOW).state;
    expect(achievementsOf(state).find((a) => a.id === 'picnic').value).toBe(1);

    const memory = new Map();
    globalThis.localStorage = {
      getItem: (k) => (memory.has(k) ? memory.get(k) : null),
      setItem: (k, v) => memory.set(k, String(v)),
      removeItem: (k) => memory.delete(k),
    };
    localStorage.setItem(WORLD_STORAGE_KEY, JSON.stringify(state));
    const loaded = loadWorld(NOW);
    expect(loaded.picnicDay).toBe(state.picnicDay);
    expect(dailyRemaining(loaded, NOW).picnic).toBe(0);
    localStorage.removeItem(WORLD_STORAGE_KEY);
  });
});

describe('北部采石场 / 溪畔营地 / 林间秘境', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('采石场每天一次，产出可售石头，偶尔带铜矿', () => {
    let state = createWorldState(NOW);
    expect(dailyRemaining(state, NOW).quarry).toBe(1);
    let copper = false;
    const oldRandom = Math.random;
    try {
      Math.random = () => 0.1; // 触发铜矿分支
      const res = quarryStone(state, NOW);
      expect(res.ok).toBe(true);
      expect(res.state.bag.quarry_stone).toBeGreaterThanOrEqual(2);
      expect(res.state.bag.ore_copper).toBe(1);
      copper = true;
      expect(dailyRemaining(res.state, NOW).quarry).toBe(0);
      expect(quarryStone(res.state, NOW).ok).toBe(false);
      state = res.state;
    } finally {
      Math.random = oldRandom;
    }
    expect(copper).toBe(true);
    expect(quarryStone(state, NOW + DAY).ok).toBe(true);
    const listed = describeBag(state).find((item) => item.key === 'quarry_stone');
    expect(listed).toMatchObject({ sellKind: 'quarry', sell: 6 });
    const sold = sellQuarry(state, 'quarry_stone', 1);
    expect(sold.ok).toBe(true);
    expect(sold.state.coin).toBe(206);
  });

  it('营地只在夜间开放，每晚一次并恢复体力', () => {
    expect(isCampNight(21)).toBe(true);
    expect(isCampNight(3)).toBe(true);
    expect(isCampNight(18)).toBe(true);
    expect(isCampNight(5)).toBe(false);
    expect(isCampNight(12)).toBe(false);

    let state = createWorldState(NOW);
    state = digMine(state, NOW).state;
    state = digMine(state, NOW).state;
    const before = state.stamina;
    expect(campByFire(state, NOW, 12).ok).toBe(false);
    const res = campByFire(state, NOW, 21);
    expect(res.ok).toBe(true);
    expect(res.state.stamina).toBe(Math.min(before + 3, 10));
    expect(dailyRemaining(res.state, NOW).camp).toBe(0);
    expect(campByFire(res.state, NOW + 60 * 1000, 21).ok).toBe(false);
    expect(campByFire(res.state, NOW + DAY, 21).ok).toBe(true);
  });

  it('秘境每天一次，采到的稀有物件能卖钱并计入成就', () => {
    let state = createWorldState(NOW);
    expect(dailyRemaining(state, NOW).secret).toBe(1);
    const oldRandom = Math.random;
    try {
      Math.random = () => 0.99; // 命中最后的星屑
      const res = forageSecret(state, NOW);
      expect(res.ok).toBe(true);
      expect(res.message).toContain('星屑');
      expect(res.state.bag.forage_starlight).toBe(1);
      state = res.state;
    } finally {
      Math.random = oldRandom;
    }
    expect(dailyRemaining(state, NOW).secret).toBe(0);
    expect(forageSecret(state, NOW).ok).toBe(false);
    expect(forageSecret(state, NOW + DAY).ok).toBe(true);

    const listed = describeBag(state).find((item) => item.key === 'forage_starlight');
    expect(listed).toMatchObject({ sellKind: 'forage', sell: 160 });
    const sold = sellForage(state, 'forage_starlight', 1);
    expect(sold.ok).toBe(true);
    expect(sold.state.coin).toBe(360);
    expect(achievementsOf(state).find((a) => a.id === 'secret').value).toBe(1);
  });

  it('旧存档缺三处新字段时也能安全回退', () => {
    const memory = new Map();
    globalThis.localStorage = {
      getItem: (k) => (memory.has(k) ? memory.get(k) : null),
      setItem: (k, v) => memory.set(k, String(v)),
      removeItem: (k) => memory.delete(k),
    };
    localStorage.setItem(WORLD_STORAGE_KEY, JSON.stringify({ version: 1, coin: 777, plots: [] }));
    const loaded = loadWorld(NOW);
    expect(loaded.coin).toBe(777);
    expect(loaded.quarryDay).toBe('');
    expect(loaded.campDay).toBe('');
    expect(loaded.secretDay).toBe('');
    localStorage.removeItem(WORLD_STORAGE_KEY);
  });
});

describe('花田', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('地图上有花田地形与可达地标，装饰不占交互点', () => {
    for (let y = 22; y <= 23; y += 1) {
      for (let x = 9; x <= 14; x += 1) {
        expect(ROWS[y][x]).toBe('b');
        expect(isBlocked(x, y)).toBe(false);
      }
    }
    const spot = SPOTS.find((s) => s.id === 'flowerField');
    expect(spot).toBeTruthy();
    expect(spot.kind).toBe('flower');
    expect(isBlocked(spot.tx, spot.ty)).toBe(false);
    expect(findPath(SPAWN, spot, isBlocked).length).toBeGreaterThan(0);
    expect(PROPS.some((p) => p.tx === spot.tx && p.ty === spot.ty)).toBe(false);
  });

  it('每天可采一次花，产出品种由日期固定，隔天恢复', () => {
    let state = createWorldState(NOW);
    expect(dailyRemaining(state, NOW).flower).toBe(1);
    const res = pickFlower(state, NOW);
    expect(res.ok).toBe(true);
    expect(res.state.flowerDay).toBeTruthy();
    state = res.state;
    expect(dailyRemaining(state, NOW).flower).toBe(0);
    expect(pickFlower(state, NOW).ok).toBe(false);
    const flowerKeys = Object.keys(state.bag).filter((k) => k.startsWith('flower_'));
    expect(flowerKeys.length).toBeGreaterThan(0);
    // 同一天从零状态采两次，品种一致（确定性）
    const again = pickFlower(createWorldState(NOW), NOW);
    expect(Object.keys(again.state.bag).filter((k) => k.startsWith('flower_')).sort())
      .toEqual(flowerKeys.sort());
    expect(pickFlower(createWorldState(NOW + DAY), NOW + DAY).ok).toBe(true);
  });

  it('花能在货摊卖掉并计入成就', () => {
    let state = pickFlower(createWorldState(NOW), NOW).state;
    const key = Object.keys(state.bag).find((k) => k.startsWith('flower_'));
    const item = describeBag(state).find((entry) => entry.key === key);
    expect(item).toBeTruthy();
    expect(item.sellKind).toBe('flower');
    expect(item.sell).toBeGreaterThan(0);
    const before = state.coin;
    const sold = sellFlower(state, key, 1);
    expect(sold.ok).toBe(true);
    expect(sold.state.coin).toBe(before + item.sell);
    expect(achievementsOf(state).find((a) => a.id === 'flower').value).toBe(1);
    expect(sellFlower(state, 'flower_unknown', 1).ok).toBe(false);
  });

  it('旧存档缺 flowerDay 字段时安全回退', () => {
    const memory = new Map();
    globalThis.localStorage = {
      getItem: (k) => (memory.has(k) ? memory.get(k) : null),
      setItem: (k, v) => memory.set(k, String(v)),
      removeItem: (k) => memory.delete(k),
    };
    localStorage.setItem(WORLD_STORAGE_KEY, JSON.stringify({ version: 1, coin: 555, plots: [] }));
    const loaded = loadWorld(NOW);
    expect(loaded.coin).toBe(555);
    expect(loaded.flowerDay).toBe('');
    localStorage.removeItem(WORLD_STORAGE_KEY);
  });
});

describe('邻里送花', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const fresh = () => {
    const state = createWorldState(NOW);
    // 每种花放一朵，方便测试送花与喜好。
    state.bag.flower_daisy = 1;
    state.bag.flower_sunflower = 1;
    state.bag.flower_lavender = 1;
    return state;
  };

  it('送花消耗背包里的花并按喜好加好感', () => {
    let state = fresh();
    // 镇长最喜欢向日葵：+12
    const fav = giftFlower(state, 'npc_mayor', 'flower_sunflower', NOW);
    expect(fav.ok).toBe(true);
    expect(fav.favorite).toBe(true);
    expect(fav.gained).toBe(12);
    expect(fav.state.friends.npc_mayor.points).toBe(12);
    expect(fav.state.bag.flower_sunflower).toBeUndefined();
    expect(fav.message).toContain('最喜欢');
    // 面包师喜欢雏菊；送郁金香不是最爱 +6
    state = fav.state;
    state.bag.flower_tulip = 1;
    const normal = giftFlower(state, 'npc_baker', 'flower_tulip', NOW);
    expect(normal.ok).toBe(true);
    expect(normal.favorite).toBe(false);
    expect(normal.gained).toBe(6);
    expect(normal.state.friends.npc_baker.points).toBe(6);
  });

  it('每天每位邻居只收一朵花，隔天恢复；背包没花不能送', () => {
    const state = fresh();
    const first = giftFlower(state, 'npc_florist', 'flower_lavender', NOW);
    expect(first.ok).toBe(true);
    expect(first.gained).toBe(12);
    const again = giftFlower(first.state, 'npc_florist', 'flower_lavender', NOW);
    expect(again.ok).toBe(false);
    expect(again.message).toContain('今天已经收过');

    // 隔天可再送（再给一朵薰衣草）
    const nextDay = { ...first.state, bag: { ...first.state.bag, flower_lavender: 1 } };
    const second = giftFlower(nextDay, 'npc_florist', 'flower_lavender', NOW + DAY);
    expect(second.ok).toBe(true);
    expect(second.state.friends.npc_florist.points).toBe(24);

    const empty = createWorldState(NOW);
    const noFlower = giftFlower(empty, 'npc_mayor', 'flower_daisy', NOW);
    expect(noFlower.ok).toBe(false);
    expect(noFlower.message).toContain('背包里没有');
  });

  it('未知花/未知邻居被拒绝，好感满时不消耗花，计入成就', () => {
    const state = fresh();
    expect(giftFlower(state, 'npc_unknown', 'flower_daisy', NOW).ok).toBe(false);
    expect(giftFlower(state, 'npc_mayor', 'not_a_flower', NOW).ok).toBe(false);

    const full = fresh();
    full.friends = { npc_mayor: { points: 100, day: '' } };
    const maxed = giftFlower(full, 'npc_mayor', 'flower_daisy', NOW);
    expect(maxed.ok).toBe(false);
    expect(maxed.message).toContain('满');
    expect(full.bag.flower_daisy).toBe(1);

    const sent = giftFlower(state, 'npc_mayor', 'flower_daisy', NOW).state;
    expect(achievementsOf(sent).find((a) => a.id === 'gift').value).toBe(1);
  });

  it('每日好友状态（day/giftDay）与聊天互不干扰', () => {
    let state = createWorldState(NOW);
    state.bag.flower_daisy = 1;
    state = talkFriend(state, 'npc_baker', NOW).state;
    state = giftFlower(state, 'npc_baker', 'flower_daisy', NOW).state;
    expect(state.friends.npc_baker.points).toBe(5 + 12);
    // 同一天再聊仍不加，但状态保留 giftDay
    const talkedAgain = talkFriend(state, 'npc_baker', NOW);
    expect(talkedAgain.gained).toBe(0);
    expect(talkedAgain.state.friends.npc_baker.points).toBe(17);
  });
});

describe('送花排行榜', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const fresh = () => createWorldState(NOW);

  it('还没人收到花时榜单为空', () => {
    expect(giftLeaderboard(fresh())).toEqual([]);
    const talked = talkFriend(fresh(), 'npc_mayor', NOW).state;
    expect(giftLeaderboard(talked)).toEqual([]);
  });

  it('收到过花的邻居按花数排名，同数按好感高者在前', () => {
    let state = fresh();
    // 面包师 2 朵（1 天 1 朵，第二天再送）；镇长 1 朵
    state = { ...state, bag: { ...state.bag, flower_daisy: 1 } };
    state = giftFlower(state, 'npc_baker', 'flower_daisy', NOW).state;
    state = { ...state, bag: { ...state.bag, flower_daisy: 1 } };
    state = giftFlower(state, 'npc_baker', 'flower_daisy', NOW + DAY).state;
    state = { ...state, bag: { ...state.bag, flower_sunflower: 1 } };
    state = giftFlower(state, 'npc_mayor', 'flower_sunflower', NOW).state;

    const board = giftLeaderboard(state);
    expect(board.map((r) => r.id)).toEqual(['npc_baker', 'npc_mayor']);
    expect(board[0]).toMatchObject({ gifts: 2, points: 24, name: '麦香面包师' });
    expect(board[1]).toMatchObject({ gifts: 1, points: 12, name: '林镇长' });
    // 未收到花的邻居不上榜
    expect(board.some((r) => r.id === 'npc_barista')).toBe(false);
  });

  it('同花数时好感高的排前面，旧存档缺花数按 0 处理', () => {
    let state = fresh();
    state = { ...state, bag: { ...state.bag, flower_daisy: 1 } };
    state = giftFlower(state, 'npc_baker', 'flower_daisy', NOW).state;
    state = { ...state, bag: { ...state.bag, flower_tulip: 1 } };
    state = giftFlower(state, 'npc_carpenter', 'flower_tulip', NOW).state;
    // 两位各 1 朵，但面包师好感 12 > 木工 6
    const board = giftLeaderboard(state);
    expect(board.map((r) => r.id)).toEqual(['npc_baker', 'npc_carpenter']);

    // 旧档 friends 只有 points/day，没有 gifts 字段：不会上榜也不报错
    const old = fresh();
    old.friends = { npc_mayor: { points: 30, day: '' } };
    expect(giftLeaderboard(old)).toEqual([]);
  });
});

describe('送花里程碑提醒', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('累计送花到达 3/5/10/20 朵时返回里程碑，其余时候为 0', () => {
    let state = createWorldState(NOW);
    const hits = [];
    // 五位邻居轮着送，好感不会先满，也能验证是累计计数。
    const ids = ['npc_mayor', 'npc_baker', 'npc_florist', 'npc_carpenter', 'npc_barista'];
    for (let i = 1; i <= 20; i += 1) {
      const day = NOW + i * DAY;
      state = { ...state, bag: { ...state.bag, flower_daisy: 1 } };
      const res = giftFlower(state, ids[i % 5], 'flower_daisy', day);
      expect(res.ok).toBe(true);
      if (GIFT_MILESTONES.includes(i)) {
        expect(res.milestone).toBe(i);
        hits.push(res.milestone);
      } else {
        expect(res.milestone).toBe(0);
      }
      state = res.state;
    }
    expect(GIFT_MILESTONES).toEqual([3, 5, 10, 20]);
    expect(hits).toEqual([3, 5, 10, 20]);
  });

  it('失败的送花（没花/已收过）不计入里程碑也不触发', () => {
    const state = createWorldState(NOW);
    const res = giftFlower(state, 'npc_mayor', 'flower_daisy', NOW);
    expect(res.ok).toBe(false);
    expect(res.milestone).toBeUndefined();
    expect(state.stats.gifts || 0).toBe(0);
  });
});

describe('好感满送花提示', () => {
  const fresh = () => {
    const state = createWorldState(NOW);
    state.bag.flower_daisy = 2;
    return state;
  };

  it('未满好感不提示已满，满了才提示；满时送花不扣花且文案说清花还在背包', () => {
    const state = fresh();
    expect(friendBondFull(state, 'npc_mayor')).toBe(false);
    const full = { ...state, friends: { npc_mayor: { points: 100, day: '' } } };
    expect(friendBondFull(full, 'npc_mayor')).toBe(true);

    const res = giftFlower(full, 'npc_mayor', 'flower_daisy', NOW);
    expect(res.ok).toBe(false);
    expect(full.bag.flower_daisy).toBe(2);
    expect(res.message).toContain('好感已经满啦');
    expect(res.message).toContain('花还在背包里');
  });

  it('接近满好感时送花只补到 100，之后送花被拦下', () => {
    let state = fresh();
    state.friends = { npc_mayor: { points: 96, day: '' } };
    const first = giftFlower(state, 'npc_mayor', 'flower_daisy', NOW);
    expect(first.ok).toBe(true);
    expect(first.gained).toBe(4);
    expect(first.state.friends.npc_mayor.points).toBe(100);
    expect(friendBondFull(first.state, 'npc_mayor')).toBe(true);

    state = { ...first.state, bag: { ...first.state.bag, flower_daisy: 1 } };
    const second = giftFlower(state, 'npc_mayor', 'flower_daisy', NOW + 24 * 60 * 60 * 1000);
    expect(second.ok).toBe(false);
    expect(second.state.bag.flower_daisy).toBe(1);
  });
});

describe('送花区不可点提示', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const withFlower = () => {
    const state = createWorldState(NOW);
    state.bag.flower_daisy = 1;
    return state;
  };

  it('能送花时没有提示，可以正常摆送花按钮', () => {
    expect(giftBlockNote(withFlower(), 'npc_mayor', true, NOW)).toBe('');
  });

  it('今天已送过时返回不可点提示，隔天恢复', () => {
    let state = withFlower();
    state = giftFlower(state, 'npc_mayor', 'flower_daisy', NOW).state;
    // 隔天再给一朵，验证提示只当天有效
    state = { ...state, bag: { ...state.bag, flower_daisy: 1 } };
    const note = giftBlockNote(state, 'npc_mayor', true, NOW);
    expect(note).toContain('今天已经给林镇长送过花');
    expect(note).toContain('花还在背包里');
    expect(giftBlockNote(state, 'npc_mayor', true, NOW + DAY)).toBe('');
  });

  it('好感满优先级高于今天已送过，背包没花也有提示', () => {
    const state = withFlower();
    state.friends = { npc_mayor: { points: 100, day: '', giftDay: '' } };
    expect(giftBlockNote(state, 'npc_mayor', true, NOW)).toContain('好感已经满啦');
    const noFlower = createWorldState(NOW);
    expect(giftBlockNote(noFlower, 'npc_mayor', false, NOW)).toContain('背包里还没有花');
  });
});
