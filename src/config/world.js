// 像素小镇专属配置
//
// 这里的资源不会污染主游戏的存档与物品表，只服务像素小镇自己的
// 探索循环：走到地图边角采集，再把成果交给公告栏或货摊。

export const FORAGE_LIMIT_PER_DAY = 3;

// 广场西侧野餐草坪：每天野餐一次，恢复少量体力，并按日期固定偶遇一位邻居。
// 数值只放这里，玩法在 sim.js，位置登记在 map.js 的 SPOTS。
export const PICNIC_RESTORE = 2;
export const PICNIC_FRIEND_POINTS = 2;

// 北坡采石场：每天一次，主产石料（独立 key，避免污染主游戏的矿石表），
// 小概率带出铜矿供镐子升级。石料在货摊出售，售价登记在这里。
export const QUARRY_YIELD = { stoneMin: 2, stoneMax: 4, copperChance: 0.35 };
export const QUARRY_STONE = { key: 'quarry_stone', name: '石料', icon: '🪨', sellPrice: 6 };

// 溪畔营地：只有入夜（18:00—次日 5:00）才能烤火，每晚一次，恢复 3 点体力。
export const CAMP_RESTORE = 3;
export const CAMP_NIGHT_START = 18;
export const CAMP_NIGHT_END = 5;

// 林间秘境：每天一次，采到稀有林间物件（背包 key 沿用 forage_ 前缀以便出售）。
// rare=true 的条目权重低、售价高，用于给东部森林一条值得跑一趟的收益线。
export const secretFinds = [
  { key: 'forage_moss', name: '荧光苔', icon: '🌿', weight: 46, min: 1, max: 2, sellPrice: 28 },
  { key: 'forage_amber', name: '林间琥珀', icon: '🟠', weight: 30, min: 1, max: 1, sellPrice: 52 },
  { key: 'forage_moonflower', name: '月光花', icon: '🌙', weight: 18, min: 1, max: 1, sellPrice: 88, rare: true },
  { key: 'forage_starlight', name: '星屑', icon: '✨', weight: 6, min: 1, max: 1, sellPrice: 160, rare: true },
];

// 农田与温室之间的花田：每天可采一束花，按权重出不同花种，可卖给货摊。
// 背包 key 为 flower_<key>，出售走后花园的 sellKind='flower'。
export const flowerFinds = [
  { key: 'flower_daisy', name: '雏菊', icon: '🌼', weight: 40, min: 1, max: 3, sellPrice: 14 },
  { key: 'flower_tulip', name: '郁金香', icon: '🌷', weight: 30, min: 1, max: 2, sellPrice: 22 },
  { key: 'flower_sunflower', name: '向日葵', icon: '🌻', weight: 20, min: 1, max: 2, sellPrice: 30 },
  { key: 'flower_lavender', name: '薰衣草', icon: '💜', weight: 10, min: 1, max: 1, sellPrice: 45 },
];

// 邻里送花：每位邻居各喜欢一种花，送对了好感更多；每天每位邻居只收一朵。
export const friendFlowerGifts = {
  npc_mayor: 'flower_sunflower',
  npc_baker: 'flower_daisy',
  npc_florist: 'flower_lavender',
  npc_carpenter: 'flower_tulip',
  npc_barista: 'flower_sunflower',
};
export const GIFT_BOND = 6;
export const GIFT_FAVORITE_BOND = 12;

// 送花里程碑：累计送出这么多朵花时弹一次窗提醒（整数步进，自然不重复）。
export const GIFT_MILESTONES = [3, 5, 10, 20];

export const forageLoot = [
  { key: 'forage_berry', name: '野莓', icon: '🫐', weight: 38, min: 1, max: 2, sellPrice: 14 },
  { key: 'forage_herb', name: '香草', icon: '🌿', weight: 30, min: 1, max: 2, sellPrice: 11 },
  { key: 'forage_mushroom', name: '林地蘑菇', icon: '🍄', weight: 20, min: 1, max: 1, sellPrice: 26 },
  { key: 'forage_wood', name: '干燥木材', icon: '🪵', weight: 12, min: 1, max: 2, sellPrice: 8 },
];

// 南边果园里的果树：每棵每天可摘一次，果子卖钱或交公告栏。
// 位置登记在 src/world/map.js 的 ORCHARD_TREES，这里只放果子的数值。
export const orchardFruits = {
  apple: { name: '苹果', icon: '🍎', sellPrice: 18, count: 2 },
  pear: { name: '梨子', icon: '🍐', sellPrice: 20, count: 2 },
  orange: { name: '橙子', icon: '🍊', sellPrice: 22, count: 2 },
  peach: { name: '桃子', icon: '🍑', sellPrice: 26, count: 1 },
  cherry: { name: '樱桃', icon: '🍒', sellPrice: 30, count: 3 },
};

// 南边牧场的动物：每头每天可照料一次，得到对应的畜产品，卖钱或交公告栏。
// 位置登记在 src/world/map.js 的 RANCH_ANIMALS，这里只放动物与产品的数值。
// 产品的背包 key 统一是 ranch_<product>（例如 ranch_milk）。
export const ranchAnimals = {
  cow: { name: '奶牛', icon: '🐄', product: 'milk', productName: '鲜牛奶', productIcon: '🥛', sellPrice: 26, count: 1 },
  sheep: { name: '绵羊', icon: '🐑', product: 'wool', productName: '羊毛', productIcon: '🧶', sellPrice: 32, count: 1 },
  chicken: { name: '母鸡', icon: '🐔', product: 'egg', productName: '鸡蛋', productIcon: '🥚', sellPrice: 15, count: 2 },
  goat: { name: '山羊', icon: '🐐', product: 'goatmilk', productName: '羊奶', productIcon: '🍼', sellPrice: 28, count: 1 },
};

// 东边林间空地的蜂场：每个蜂箱每天可收一次蜂蜜，偶尔还能收到珍贵的蜂王浆。
// 位置登记在 src/world/map.js 的 APIARY_HIVES；产品的背包 key 是 apiary_<product>。
export const apiaryHoney = {
  honey: { name: '森林蜂蜜', icon: '🍯', sellPrice: 24 },
  jelly: { name: '蜂王浆', icon: '🫙', sellPrice: 82 },
};
// 每次收蜜给 min~max 罐蜂蜜；有 rareChance 概率额外掉一份蜂王浆。
export const APIARY_YIELD = { min: 1, max: 2, rareChance: 0.18 };

// 湖岸潮池：每处每天可拾取一次，少见的月光珍珠有更高售价。
export const shoreFinds = [
  { key: 'shore_shell', name: '湖贝', icon: '🐚', weight: 48, min: 1, max: 2, sellPrice: 18 },
  { key: 'shore_glass', name: '海玻璃', icon: '🟢', weight: 32, min: 1, max: 2, sellPrice: 24 },
  { key: 'shore_driftwood', name: '湖岸浮木', icon: '🪵', weight: 15, min: 1, max: 1, sellPrice: 16 },
  { key: 'shore_pearl', name: '月光珍珠', icon: '🫧', weight: 5, min: 1, max: 1, sellPrice: 110 },
];

// 公告栏每天固定一张委托，刷新页面也不会改变当天的目标。
export const boardRequests = [
  { id: 'berry-basket', name: '野莓果篮', icon: '🧺', item: 'forage_berry', count: 3, reward: 90, text: '给咖啡馆送一篮新鲜野莓' },
  { id: 'herb-tea', name: '林间茶包', icon: '🍵', item: 'forage_herb', count: 4, reward: 105, text: '为花店准备几包清香香草' },
  { id: 'mushroom-supper', name: '蘑菇晚餐', icon: '🍄', item: 'forage_mushroom', count: 2, reward: 125, text: '帮料理铺找来林地蘑菇' },
  { id: 'lake-supply', name: '湖畔补给', icon: '🎣', item: 'fish_1', count: 3, reward: 95, text: '给湖边老周准备小鲫鱼' },
  { id: 'farm-basket', name: '农夫篮子', icon: '🌾', item: 'crop_1001', count: 5, reward: 85, text: '为南边农田的邻居送去小麦' },
  { id: 'mine-supplies', name: '矿工补给', icon: '⛏️', item: 'ore_copper', count: 3, reward: 115, text: '给后山矿工送去铜矿' },
  { id: 'fruit-basket', name: '鲜果拼盘', icon: '🍎', item: 'fruit_apple', count: 3, reward: 110, text: '给咖啡馆送一篮新鲜苹果' },
  { id: 'milk-run', name: '鲜奶配送', icon: '🥛', item: 'ranch_milk', count: 2, reward: 120, text: '给咖啡馆送去两瓶新鲜牛奶' },
  { id: 'wool-order', name: '羊毛订单', icon: '🧶', item: 'ranch_wool', count: 2, reward: 130, text: '为木工坊备两卷柔软羊毛' },
  { id: 'honey-jar', name: '蜂蜜罐', icon: '🍯', item: 'apiary_honey', count: 3, reward: 135, text: '给咖啡馆送三罐森林蜂蜜' },
  { id: 'shore-shell', name: '湖贝收藏', icon: '🐚', item: 'shore_shell', count: 1, reward: 105, text: '为湖畔长椅寻一枚完整的湖贝' },
];
