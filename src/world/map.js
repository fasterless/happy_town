// 小镇地图
//
// 40×40 的俯视地图。字符只描述地面，建筑与可互动地标登记在下面，
// 这样寻路、渲染和玩法仍然可以各自复用同一份地图数据。

export const MAP_SIZE = 40;

const TILES = {
  '.': 'grass',
  ',': 'path',
  '~': 'water',
  'h': 'springWater',
  '#': 'wall',
  'f': 'farm',
  'g': 'greenhouse',
  's': 'sand',
  'm': 'rock',
  't': 'forest',
  'p': 'plaza',
  'a': 'pasture',
  'o': 'observatory',
  'q': 'orchard',
  'k': 'picnic',
  'c': 'quarry',
  'v': 'camp',
  'w': 'secret',
  'b': 'flower',
};

function makeMap() {
  const grid = Array.from({ length: MAP_SIZE }, () => Array(MAP_SIZE).fill('.'));
  const fill = (tx0, ty0, tx1, ty1, char) => {
    for (let ty = ty0; ty <= ty1; ty += 1) {
      for (let tx = tx0; tx <= tx1; tx += 1) grid[ty][tx] = char;
    }
  };
  const line = (tx0, ty0, tx1, ty1, char) => {
    if (tx0 === tx1) {
      for (let ty = ty0; ty <= ty1; ty += 1) grid[ty][tx0] = char;
    } else {
      for (let tx = tx0; tx <= tx1; tx += 1) grid[ty0][tx] = char;
    }
  };

  // Stone boundary keeps the village silhouette clear.
  for (let i = 0; i < MAP_SIZE; i += 1) {
    grid[0][i] = '#';
    grid[MAP_SIZE - 1][i] = '#';
    grid[i][0] = '#';
    grid[i][MAP_SIZE - 1] = '#';
  }

  // Northern ridges and mine approach.
  fill(2, 2, 10, 4, 'm');
  fill(19, 2, 23, 4, 'm');
  // A recessed cave mouth anchors the mine entrance at the end of the north path.
  fill(10, 2, 14, 3, 'm');
  fill(11, 4, 13, 4, 'm');
  // 北部山脊东段的采石场：把一段荒岩整理成有明显作业面的碎石坡。
  fill(19, 2, 23, 4, 'c');
  // 山顶观景台：石阶从山脊南侧接入主路。
  fill(5, 2, 10, 4, 'o');
  grid[4][7] = ',';
  line(1, 5, 11, 5, ',');
  line(11, 5, 12, 5, ',');
  line(18, 5, 24, 5, ',');

  // East lake with a sandy shore.
  fill(22, 11, 27, 18, '~');
  fill(21, 10, 28, 10, 's');
  fill(21, 19, 28, 19, 's');
  fill(21, 11, 21, 18, 's');
  fill(28, 11, 28, 18, 's');

  // Firefly grove with a few walkable clearings.
  fill(26, 2, 30, 9, 't');
  fill(28, 11, 30, 20, 't');
  grid[8][27] = '.';
  grid[9][28] = '.';
  grid[12][29] = '.';
  grid[16][28] = '.';

  // Farm and greenhouse: exactly 12 and 6 usable plots.
  fill(3, 22, 8, 23, 'f');
  fill(25, 22, 27, 23, 'g');

  // 地图向南、向东扩大后的新区域：
  //   · 东侧一整片密林，框住扩大后的地图边界（留几处林间空地）。
  //   · 南边一片被林地环抱的牧场草甸（'a'=pasture），畜舍与动物在下面登记。
  // 这些填充放在主干道之前，稍后的道路会覆盖穿过草甸的那两列，露出通往牧场的路。
  fill(31, 2, 38, 24, 't');
  grid[6][34] = '.';
  grid[10][36] = '.';
  grid[15][33] = '.';
  grid[20][35] = '.';
  // 东侧密林里辟出一小片草地空地，用作林间蜂场（蜂箱与地标登记在下面）。
  fill(32, 10, 36, 14, '.');
  fill(1, 33, 4, 38, 't');
  fill(27, 33, 38, 38, 't');
  fill(5, 33, 26, 38, 'a');

  // 湖东南侧的林间温泉：清出一块浴场空地，池水单独标记以便绘制蒸汽。
  fill(31, 25, 38, 32, 't');
  fill(32, 25, 37, 32, '.');
  fill(34, 26, 37, 28, 'h');

  // A dedicated orchard sits beside the south lane, with clear rows for the fruit trees.
  fill(23, 25, 30, 29, 'q');

  // A flower field tucked between the farm and the greenhouse lane.
  fill(9, 22, 14, 23, 'b');

  // A fireside camp on the grass strip east of the bathhouse lane (keep the x31 road intact).
  fill(32, 29, 32, 31, 'v');
  fill(30, 31, 30, 31, 'v');

  // A hidden glade deep in the eastern forest, tucked between the apiary and the shore path.
  fill(34, 20, 35, 21, 'w');

  // A picnic lawn on the quiet west side of the square; blankets and benches are props below.
  fill(2, 17, 9, 19, 'k');

  // Main roads, central square and neighborhood branches.
  line(15, 1, 15, 38, ',');
  line(16, 1, 16, 38, ',');
  line(1, 15, 30, 15, ',');
  line(1, 16, 30, 16, ',');
  fill(11, 12, 20, 19, 'p');
  line(1, 9, 30, 9, ',');
  line(9, 21, 20, 21, ',');
  line(9, 24, 20, 24, ',');
  line(10, 5, 10, 9, ',');
  line(24, 5, 24, 10, ',');
  line(20, 20, 20, 24, ',');
  line(21, 20, 21, 24, ',');
  line(21, 24, 31, 24, ',');
  line(31, 24, 31, 32, ',');
  line(31, 32, 35, 32, ',');

  // A small civic garden grows out of the south road, giving the lower village
  // a second gathering space instead of leaving the whole area as open grass.
  fill(9, 26, 16, 30, 'p');
  line(12, 24, 12, 30, ',');
  line(9, 30, 16, 30, ',');
  line(1, 27, 7, 27, ',');
  line(7, 27, 7, 30, ',');
  line(17, 30, 22, 30, ',');

  // A quiet orchard lane links the garden to the eastern bathhouse path.
  line(22, 24, 22, 30, ',');
  line(22, 30, 31, 30, ',');

  // Paved forecourts tie the shop fronts into the street grid.
  fill(2, 6, 5, 8, 'p');
  fill(2, 10, 5, 12, 'p');
  fill(2, 14, 5, 16, 'p');
  fill(11, 6, 14, 8, 'p');
  fill(17, 6, 20, 8, 'p');
  fill(23, 6, 26, 8, 'p');
  fill(27, 6, 29, 8, 'p');

  return grid.map((row) => row.join(''));
}

export const ROWS = makeMap();

const PATH_CHARS = new Set([',', 'p']);

function groundAt(tx, ty) {
  const row = ROWS[ty] || '';
  const ch = row[tx] || '#';
  if (PATH_CHARS.has(ch)) return ch === 'p' ? 'plaza' : 'path';
  return TILES[ch] || 'grass';
}

/** Unwalkable: outside the map, lake water, and building footprints. */
export function isBlocked(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= MAP_SIZE || ty >= MAP_SIZE) return true;
  const ground = groundAt(tx, ty);
  if (ground === 'wall' || ground === 'water' || ground === 'springWater') return true;
  return BUILDINGS.some((building) => (
    tx >= building.tx
    && tx < building.tx + building.w
    && ty >= building.ty
    && ty < building.ty + building.h
  ));
}

export const BUILDINGS = [
  { id: 'bakery', name: '面包店', tx: 2, ty: 6, w: 4, h: 3, color: '#d58a52', roof: '#b65345', trim: '#f6cf8b' },
  { id: 'florist', name: '花店', tx: 2, ty: 10, w: 4, h: 3, color: '#db8bb2', roof: '#934e80', trim: '#f5c7df' },
  { id: 'workshop', name: '木工坊', tx: 2, ty: 14, w: 4, h: 3, color: '#b98861', roof: '#654b42', trim: '#e5bd77' },
  { id: 'cafe', name: '咖啡馆', tx: 11, ty: 6, w: 4, h: 3, color: '#d7b892', roof: '#7b523c', trim: '#f4d6a3' },
  { id: 'craft', name: '加工坊', tx: 17, ty: 6, w: 4, h: 3, color: '#dbc88e', roof: '#896d3f', trim: '#f6e5b6' },
  { id: 'kitchen', name: '料理铺', tx: 23, ty: 6, w: 4, h: 3, color: '#e1a282', roof: '#a55142', trim: '#ffdbb0' },
  { id: 'forestCabin', name: '林间小屋', tx: 27, ty: 6, w: 3, h: 3, color: '#a77b55', roof: '#5a4639', trim: '#e5bb73' },
  { id: 'barn', name: '畜舍', tx: 8, ty: 33, w: 5, h: 3, color: '#c98f5a', roof: '#7a4a2c', trim: '#f0cd8b' },
  { id: 'library', name: '小镇图书馆', tx: 3, ty: 27, w: 4, h: 3, color: '#a8b9c9', roof: '#536b85', trim: '#e4d3a3' },
  { id: 'communityHall', name: '社区会堂', tx: 18, ty: 27, w: 4, h: 3, color: '#d0a67f', roof: '#78534a', trim: '#f1d29c' },
  { id: 'bathhouse', name: '林间温泉', tx: 33, ty: 29, w: 4, h: 3, color: '#b8c9ad', roof: '#527e78', trim: '#e1d59f' },
];

// 交互点：走到相邻格按键触发。
export const SPOTS = [
  { id: 'stall', name: '货摊', kind: 'sell', tx: 14, ty: 28, icon: '🧺' },
  { id: 'libraryStall', name: '图书馆书摊', kind: 'sell', tx: 4, ty: 30, icon: '📚' },
  { id: 'fountain', name: '许愿喷泉', kind: 'wish', tx: 13, ty: 15, icon: '⛲' },
  { id: 'noticeBoard', name: '公告栏', kind: 'board', tx: 18, ty: 12, icon: '📌' },
  { id: 'hallBoard', name: '社区公告栏', kind: 'board', tx: 19, ty: 30, icon: '📌' },
  { id: 'picnicLawn', name: '野餐草坪', kind: 'picnic', tx: 5, ty: 18, icon: '🧺' },
  { id: 'quarry', name: '北坡采石场', kind: 'quarry', tx: 21, ty: 3, icon: '🪨' },
  { id: 'camp', name: '溪畔营地', kind: 'camp', tx: 32, ty: 30, icon: '🏕️' },
  { id: 'secretGrove', name: '林间秘境', kind: 'secret', tx: 35, ty: 20, icon: '✨' },
  { id: 'petCorner', name: '宠物角', kind: 'pet', tx: 12, ty: 20, icon: '🐾' },
  { id: 'flowerField', name: '花田', kind: 'flower', tx: 11, ty: 22, icon: '🌼' },
  { id: 'pier', name: '湖畔', kind: 'fish', tx: 21, ty: 15, icon: '🎣' },
  { id: 'eastPier', name: '东岸钓鱼台', kind: 'fish', tx: 27, ty: 19, icon: '🎣' },
  { id: 'mine', name: '后山矿洞', kind: 'mine', tx: 12, ty: 4, icon: '⛏️' },
  { id: 'observatory', name: '山顶观星台', kind: 'observatory', tx: 6, ty: 3, icon: '🔭' },
  { id: 'lookout', name: '风车坡', kind: 'lookout', tx: 25, ty: 4, icon: '🌬️' },
  { id: 'forestEdge', name: '萤火林', kind: 'forage', tx: 29, ty: 17, icon: '🌿' },
  { id: 'ranch', name: '牧场', kind: 'ranch', tx: 10, ty: 36, icon: '🐄' },
  { id: 'apiary', name: '林间蜂场', kind: 'apiary', tx: 34, ty: 12, icon: '🍯' },
  { id: 'hotSpring', name: '林间温泉', kind: 'spring', tx: 35, ty: 32, icon: '♨️' },
  { id: 'cafeDoor', name: '咖啡馆', kind: 'cafe', tx: 13, ty: 9, icon: '☕' },
  { id: 'craftDoor', name: '加工坊', kind: 'craft', tx: 19, ty: 9, icon: '🥖' },
  { id: 'kitchenDoor', name: '料理铺', kind: 'cook', tx: 25, ty: 9, icon: '🍳' },
  { id: 'bakeryDoor', name: '面包店', kind: 'npc', tx: 6, ty: 8, npc: 'npc_baker', icon: '🍞' },
  { id: 'floristDoor', name: '花店', kind: 'npc', tx: 6, ty: 12, npc: 'npc_florist', icon: '🌷' },
  { id: 'workshopDoor', name: '木工坊', kind: 'npc', tx: 6, ty: 16, npc: 'npc_carpenter', icon: '🪑' },
];

function collect(ground) {
  const plots = [];
  for (let ty = 0; ty < MAP_SIZE; ty += 1) {
    for (let tx = 0; tx < MAP_SIZE; tx += 1) {
      if (groundAt(tx, ty) === ground) plots.push({ tx, ty });
    }
  }
  return plots;
}

export const FARM_PLOTS = collect('farm').slice(0, 12);
export const GREENHOUSE_PLOTS = collect('greenhouse').slice(0, 6);

/** 整张地面，渲染时逐格取。 */
export function getGround(tx, ty) {
  return groundAt(tx, ty);
}

// 南边果园的果树：每棵一个固定果子类型，走到相邻格可每天摘一次。
// 树本身不阻挡寻路（与农田一致，站上/靠近都能摘），渲染时画成结果的果树。
export const ORCHARD_TREES = [
  { tx: 23, ty: 26, fruit: 'apple' },
  { tx: 26, ty: 26, fruit: 'pear' },
  { tx: 29, ty: 26, fruit: 'orange' },
  { tx: 24, ty: 28, fruit: 'peach' },
  { tx: 27, ty: 28, fruit: 'cherry' },
  { tx: 22, ty: 29, fruit: 'apple' },
];

// 南边牧场的动物：每头一个固定种类，走到相邻格（或在畜舍前）每天照料一次。
// 动物本身不阻挡寻路（和果树一致），渲染时画成站在草甸上的小动物。
// 数值（产品、售价、数量）在 src/config/world.js 的 ranchAnimals。
export const RANCH_ANIMALS = [
  { tx: 6, ty: 37, animal: 'cow' },
  { tx: 11, ty: 38, animal: 'sheep' },
  { tx: 19, ty: 35, animal: 'chicken' },
  { tx: 23, ty: 37, animal: 'goat' },
];

// 东侧林间空地的蜂箱：每个每天可收一次蜂蜜（偶尔蜂王浆）。
// 不阻挡寻路，站到相邻格或在蜂场地标前收蜜；数值在 src/config/world.js。
export const APIARY_HIVES = [
  { tx: 32, ty: 11 },
  { tx: 36, ty: 11 },
  { tx: 33, ty: 13 },
  { tx: 35, ty: 13 },
];

// 湖畔浅滩的三个潮池：每天各可拾取一次，物件本身不阻挡寻路。
export const SHORE_TIDEPOOLS = [
  { tx: 22, ty: 19 },
  { tx: 24, ty: 19 },
  { tx: 26, ty: 19 },
];

/** 玩家出生点：广场南边的主路上，进城就能看见店铺。 */
export const SPAWN = { tx: 15, ty: 22 };

// 地图装饰物：纯渲染、不参与寻路与阻挡，用来把小镇点缀得更有生活气息。
// type 决定外观（见 renderer.js 的 drawProp），tx/ty 是所在格；都放在草地上。
export const PROPS = [
  // 南边主路两侧的小公园：长椅、花圃、灌木、路牌
  { type: 'signpost', tx: 13, ty: 25 }, { type: 'signpost', tx: 17, ty: 25 },
  { type: 'flowerbed', tx: 10, ty: 25 }, { type: 'bench', tx: 11, ty: 26 }, { type: 'shrub', tx: 9, ty: 27 },
  { type: 'flowerbed', tx: 12, ty: 27 },
  { type: 'flowerbed', tx: 20, ty: 25 }, { type: 'bench', tx: 19, ty: 26 }, { type: 'shrub', tx: 23, ty: 27 },
  { type: 'flowerbed', tx: 17, ty: 27 },
  { type: 'shrub', tx: 8, ty: 29 }, { type: 'flowerbed', tx: 22, ty: 29 },
  { type: 'shrub', tx: 5, ty: 30 }, { type: 'shrub', tx: 25, ty: 30 },
  // 农田旁的农家小院：稻草人、木箱、木桶、花圃
  { type: 'scarecrow', tx: 8, ty: 24 }, { type: 'crate', tx: 2, ty: 22 }, { type: 'barrel', tx: 2, ty: 24 },
  { type: 'flowerbed', tx: 3, ty: 25 }, { type: 'shrub', tx: 7, ty: 25 },
  // 温室旁的花架与灌木
  { type: 'pot', tx: 23, ty: 22 }, { type: 'pot', tx: 27, ty: 24 }, { type: 'shrub', tx: 28, ty: 25 },
  { type: 'signpost', tx: 17, ty: 28 },
  // 西边店铺门口的盆栽
  { type: 'pot', tx: 8, ty: 7 }, { type: 'pot', tx: 8, ty: 11 }, { type: 'pot', tx: 8, ty: 14 },
  // 北边加工区的木桶木箱
  { type: 'barrel', tx: 10, ty: 10 }, { type: 'barrel', tx: 17, ty: 10 }, { type: 'crate', tx: 18, ty: 10 },
  // 南边牧场：草甸北缘的木栅栏（中间 15/16 两列留出通往牧场的路口）、干草与饲料桶
  { type: 'fence', tx: 5, ty: 32 }, { type: 'fence', tx: 8, ty: 32 }, { type: 'fence', tx: 11, ty: 32 },
  { type: 'fence', tx: 20, ty: 32 }, { type: 'fence', tx: 23, ty: 32 }, { type: 'fence', tx: 26, ty: 32 },
  { type: 'haystack', tx: 14, ty: 37 }, { type: 'barrel', tx: 7, ty: 34 }, { type: 'crate', tx: 22, ty: 34 },
  // 山顶观星台：入口路牌与望远镜。
  { type: 'signpost', tx: 5, ty: 3 },
  { type: 'telescope', tx: 9, ty: 3 },
  // South garden paths and the two new civic buildings.
  { type: 'bench', tx: 10, ty: 26 }, { type: 'bench', tx: 15, ty: 28 },
  { type: 'flowerbed', tx: 9, ty: 28 }, { type: 'flowerbed', tx: 13, ty: 27 },
  { type: 'shrub', tx: 10, ty: 29 }, { type: 'shrub', tx: 15, ty: 30 },
  { type: 'signpost', tx: 8, ty: 27 }, { type: 'pot', tx: 2, ty: 30 },
  { type: 'bench', tx: 8, ty: 30 }, { type: 'flowerbed', tx: 17, ty: 30 },
  { type: 'shrub', tx: 22, ty: 31 }, { type: 'pot', tx: 24, ty: 30 },
  // 野餐草坪：野餐垫、遮阳伞、长椅与花圃，把西侧空地布置成休息区。
  { type: 'picnicMat', tx: 3, ty: 18 }, { type: 'picnicMat', tx: 7, ty: 17 },
  { type: 'parasol', tx: 8, ty: 19 },
  { type: 'bench', tx: 4, ty: 19 }, { type: 'bench', tx: 9, ty: 17 },
  { type: 'flowerbed', tx: 2, ty: 19 }, { type: 'flowerbed', tx: 9, ty: 18 },
  // 北坡采石场：矿车、木箱与路牌，点缀在采石面周围（避开交互点 21,3）。
  { type: 'crate', tx: 20, ty: 4 }, { type: 'barrel', tx: 23, ty: 4 }, { type: 'signpost', tx: 19, ty: 4 },
  // 溪畔营地：帐篷造型的木箱与长椅；秘境入口放一盆花和一盏灯似的花圃。
  { type: 'crate', tx: 30, ty: 30 }, { type: 'bench', tx: 32, ty: 28 },
  { type: 'shrub', tx: 34, ty: 19 }, { type: 'flowerbed', tx: 35, ty: 21 },
  // Small clearings make the forest edge feel inhabited without blocking it.
  { type: 'shrub', tx: 32, ty: 6 }, { type: 'shrub', tx: 37, ty: 8 },
  { type: 'flowerbed', tx: 32, ty: 16 }, { type: 'signpost', tx: 36, ty: 20 },
  { type: 'bench', tx: 30, ty: 22 }, { type: 'pot', tx: 29, ty: 24 },
  // 农田旁的花田：路牌、花圃与长椅（避开交互点 11,22）。
  { type: 'signpost', tx: 9, ty: 22 }, { type: 'bench', tx: 14, ty: 22 },
  { type: 'flowerbed', tx: 10, ty: 23 }, { type: 'pot', tx: 13, ty: 23 },
];

// 装饰路灯：只用于渲染，夜里会亮起暖黄的灯光，不参与寻路与阻挡。
export const LAMPS = [
  { tx: 11, ty: 12 }, { tx: 20, ty: 12 }, { tx: 11, ty: 19 }, { tx: 20, ty: 19 },
  { tx: 9, ty: 9 }, { tx: 22, ty: 9 }, { tx: 15, ty: 25 }, { tx: 16, ty: 25 },
];

/** 与某格相邻（含自身）。 */
export function isAdjacent(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by) <= 1;
}
