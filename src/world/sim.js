// 像素小镇的玩法规则
//
// 全部是纯函数：吃进状态，返回新状态与一条给玩家看的消息。
// 时间由调用方传入（now，毫秒），测试里可以随意拨动。
// 数值全部读 src/config，这里不另定价格。

import { crops } from '../config/crops.js';
import { getCurrentSeasonalEvent, getAllSeasonalCrops } from '../config/seasons.js';
import { greenhouseCrops, GREENHOUSE_PLOTS } from '../config/greenhouse.js';
import { craftingRecipes } from '../config/crafting.js';
import { dishes } from '../config/dishes.js';
import { mineLoot, pickaxes, oreValues, getPickaxe, isMaxPick } from '../config/mine.js';
import { cafeGuests, CAFE_GUESTS_PER_DAY, getCafePrice } from '../config/cafe.js';
import { FARM_PLOTS, ORCHARD_TREES, RANCH_ANIMALS, APIARY_HIVES, SHORE_TIDEPOOLS } from './map.js';
import {
  FORAGE_LIMIT_PER_DAY, boardRequests, forageLoot, orchardFruits, ranchAnimals, apiaryHoney, APIARY_YIELD, shoreFinds,
  PICNIC_RESTORE, PICNIC_FRIEND_POINTS, QUARRY_YIELD, QUARRY_STONE,
  CAMP_RESTORE, CAMP_NIGHT_START, CAMP_NIGHT_END, secretFinds, flowerFinds,
  friendFlowerGifts, GIFT_BOND, GIFT_FAVORITE_BOND, GIFT_MILESTONES,
} from '../config/world.js';
import { defaultFriends } from '../config/npcs.js';
import { worldPets, PET_BOND_PER_DAY, PET_BOND_MAX, petStageLine } from '../config/petsWorld.js';

// 鱼类表与 src/systems/fishing.js 的 fishes 一致。
// 不直接 import 那个文件：它会把整个 systems 层拖进来。
const FISHES = [
  { id: 1, name: '小鲫鱼', icon: '🐟', weight: 40, sellPrice: 8 },
  { id: 2, name: '胖鲤鱼', icon: '🐠', weight: 25, sellPrice: 15 },
  { id: 3, name: '小龙虾', icon: '🦞', weight: 15, sellPrice: 25 },
  { id: 4, name: '河豚', icon: '🐡', weight: 10, sellPrice: 40 },
  { id: 5, name: '黄金锦鲤', icon: '✨', weight: 4, sellPrice: 120, lucky: true },
  { id: 6, name: '旧靴子', icon: '🥾', weight: 6, sellPrice: 1 },
];

const FREE_CASTS_PER_DAY = 5;
const BAIT_PRICE = 5;
// 生长超过 10 分钟的作物，在像素版里封顶到 10 分钟，否则一茬要等一小时。
const MAX_GROW_MS = 10 * 60 * 1000;
const STARTING_COIN = 200;

// 世界存档结构版本：新增字段时加一，并在 world/save.js 的迁移链里补一条。
export const WORLD_STATE_VERSION = 2;
// 每天首次进入小镇领的登录金币，给日常玩法一点稳定的现金流。
const DAILY_BONUS = 60;

export const FISH_TABLE = FISHES;
export const DAILY_LIMITS = {
  fish: FREE_CASTS_PER_DAY,
  forage: FORAGE_LIMIT_PER_DAY,
};

// 天气按日期固定：晴 / 多云 / 雨。雨天让作物长得更快，田地视作自动湿润。
const WEATHERS = [
  { id: 'sunny', name: '晴天', icon: '☀️', growth: 1, note: '阳光正好' },
  { id: 'cloudy', name: '多云', icon: '⛅', growth: 1, note: '云层不厚，和平常一样' },
  { id: 'rainy', name: '雨天', icon: '🌧️', growth: 0.72, note: '雨水浇灌，作物长得更快，田地自动湿润' },
];

/** 今天的天气，按日期固定，刷新不变。 */
export function weatherOf(now) {
  const day = dayKey(now);
  let seed = 0;
  for (const ch of day) seed = (seed * 31 + ch.charCodeAt(0)) % 1000;
  // 让晴天多一点：晴、多云、晴、雨 四选一。
  return [WEATHERS[0], WEATHERS[1], WEATHERS[0], WEATHERS[2]][seed % 4];
}

// 一天的毫秒数，用于天气预报按日推进。
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** 从今天起连续 n 天的天气预报（按日期固定，供风车坡瞭望台展示）。 */
export function forecast(now, days = 3) {
  const list = [];
  for (let i = 0; i < days; i += 1) {
    const w = weatherOf(now + i * ONE_DAY_MS);
    list.push({ offset: i, id: w.id, name: w.name, icon: w.icon, note: w.note });
  }
  return list;
}

/** 山顶观星台的环境描述，只读取时刻、季节和天气，不写入存档。 */
export function skyViewOf(hour, seasonId, weather) {
  const seasonLine = {
    spring_bloom: '春日星图清亮，远处花田还留着淡淡香气。',
    summer_cool: '夏夜的银河横过山顶，湖面映着细碎星光。',
    autumn_harvest: '秋夜空气清透，星星像麦芒一样闪烁。',
    winter_feast: '冬夜星光格外清晰，屋顶的灯火暖暖地亮着。',
    new_year: '新年的灯火与星光交叠，山下传来隐约的欢声。',
  };
  if (weather?.id === 'rainy') {
    return { phase: 'cloudy', text: '雨云遮住了星空，望远镜里只映着一层柔和的水光。' };
  }
  if (weather?.id === 'cloudy') {
    return { phase: 'cloudy', text: '云层间偶尔露出几颗星，今晚的天空显得格外安静。' };
  }
  if (hour < 5 || hour >= 20) {
    return { phase: 'night', text: seasonLine[seasonId] || '夜空铺满星光，小镇在山脚下安静入眠。' };
  }
  if (hour < 7) return { phase: 'dawn', text: '天边刚刚泛白，最后几颗星还挂在晨光里。' };
  if (hour < 18) return { phase: 'day', text: '白日里看不见星星，望远镜正对着远处的云与山脊。' };
  return { phase: 'dusk', text: '夕阳落到山后，第一颗星正慢慢亮起来。' };
}

export function createWorldState(now = Date.now()) {
  return {
    version: WORLD_STATE_VERSION,
    coin: STARTING_COIN,
    bag: {},
    plots: FARM_PLOTS.map(() => ({ cropId: 0, plantedAt: 0, watered: false })),
    greenhouse: Array.from({ length: GREENHOUSE_PLOTS }, () => ({ cropId: 0, plantedAt: 0, day: '' })),
    orchard: {},
    ranch: {},
    apiary: {},
    springDay: '',
    picnicDay: '',
    quarryDay: '',
    campDay: '',
    secretDay: '',
    flowerDay: '',
    pet: { active: null, bond: {}, day: '' },
    shore: {},
    crafting: null,
    pickLevel: 1,
    stamina: pickaxes[0].maxStamina,
    staminaDay: dayKey(now),
    fishCasts: 0,
    fishDay: dayKey(now),
    cafeServed: [],
    cafeDay: dayKey(now),
    forageCount: 0,
    forageDay: dayKey(now),
    boardDone: false,
    boardDay: dayKey(now),
    bonusDay: '',
    wishDay: '',
    friends: {},
    stats: {
      casts: 0, digs: 0, harvests: 0, served: 0, foraged: 0, crafted: 0, cooked: 0, talks: 0, wishes: 0, fruits: 0, ranch: 0, honey: 0, shore: 0, coinEarned: 0,
    },
  };
}

/** 累加一个终身统计（用于成就）。缺字段时兜底成 0。 */
function bump(state, key, amount = 1) {
  if (!state.stats) state.stats = {};
  state.stats[key] = (state.stats[key] || 0) + amount;
}

export function dayKey(now) {
  const date = new Date(now);
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** 当前季节限定作物 + 基础作物，作为种子铺（只展示当前活动开放的） */
export function seedList() {
  const event = getCurrentSeasonalEvent();
  const seasonal = event ? event.seasonal.crops : [];
  return [...crops, ...seasonal];
}

// 查询用的全量作物表：基础作物 + 所有季节限定作物 + 温室作物。
// 种子铺（seedList）只给当前活动的作物；但已经种下/已经收进背包的
// 限定作物，在活动结束后也必须能收获、能卖、能显示，所以查表不限当前活动。
export function allCrops() {
  return [...crops, ...getAllSeasonalCrops(), ...greenhouseCrops];
}

function findCrop(id) {
  return allCrops().find((c) => c.id === id);
}

function growMs(crop) {
  return Math.min(crop.growTime * 1000, MAX_GROW_MS);
}

/** 0 空地，1 种子，2 幼苗，3 生长，4 成熟。weather 可选，雨天生长更快。 */
export function growthStage(plot, crop, now, weather = null) {
  if (!plot.cropId) return 0;
  const elapsed = now - plot.plantedAt;
  const total = growMs(crop) * (weather?.growth ?? 1);
  if (elapsed >= total) return 4;
  if (elapsed >= total * 0.66) return 3;
  if (elapsed >= total * 0.33) return 2;
  return 1;
}

function clone(state) {
  return {
    ...state,
    bag: { ...state.bag },
    plots: state.plots.map((p) => ({ ...p })),
    greenhouse: state.greenhouse.map((p) => ({ ...p })),
    orchard: { ...(state.orchard || {}) },
    ranch: { ...(state.ranch || {}) },
    apiary: { ...(state.apiary || {}) },
    shore: { ...(state.shore || {}) },
    pet: { ...(state.pet || { active: null, bond: {}, day: '' }), bond: { ...(state.pet?.bond || {}) } },
    crafting: state.crafting ? { ...state.crafting } : null,
    cafeServed: [...state.cafeServed],
    friends: { ...(state.friends || {}) },
    stats: { ...(state.stats || {}) },
  };
}

function count(state, key) {
  return state.bag[key] || 0;
}

function add(state, key, amount) {
  state.bag[key] = count(state, key) + amount;
}

function take(state, key, amount) {
  if (count(state, key) < amount) return false;
  state.bag[key] -= amount;
  if (state.bag[key] <= 0) delete state.bag[key];
  return true;
}

function fail(state, message) {
  return { ok: false, message, state };
}

function rollDaily(state, now) {
  const day = dayKey(now);
  if (state.staminaDay !== day) {
    state.stamina = getPickaxe(state.pickLevel).maxStamina;
    state.staminaDay = day;
  }
  if (state.fishDay !== day) {
    state.fishCasts = 0;
    state.fishDay = day;
  }
  if (state.cafeDay !== day) {
    state.cafeServed = [];
    state.cafeDay = day;
  }
  if (state.forageDay !== day) {
    state.forageCount = 0;
    state.forageDay = day;
  }
  if (state.boardDay !== day) {
    state.boardDone = false;
    state.boardDay = day;
  }
}

// ---------- 种田 ----------

export function plantSeed(state, plotIndex, cropId, now) {
  const next = clone(state);
  const plot = next.plots[plotIndex];
  const crop = seedList().find((c) => c.id === cropId);
  if (!plot) return fail(state, '没有这块田');
  if (!crop) return fail(state, '没有这种种子');
  if (plot.cropId) return fail(state, '这块田已经种了东西');
  if (next.coin < crop.seedPrice) return fail(state, '金币不够买种子');
  next.coin -= crop.seedPrice;
  plot.cropId = crop.id;
  plot.plantedAt = now;
  plot.watered = false;
  return { ok: true, message: `种下了${crop.name}`, state: next };
}

export function waterPlot(state, plotIndex) {
  const next = clone(state);
  const plot = next.plots[plotIndex];
  if (!plot || !plot.cropId) return fail(state, '这里还没播种');
  if (plot.watered) return fail(state, '已经浇过水了');
  plot.watered = true;
  return { ok: true, message: '浇过水了', state: next };
}

export function harvestPlot(state, plotIndex, now, weather = null) {
  const next = clone(state);
  const plot = next.plots[plotIndex];
  const crop = plot && findCrop(plot.cropId);
  if (!plot || !plot.cropId || !crop) return fail(state, '这里没有作物');
  if (growthStage(plot, crop, now, weather) < 4) return fail(state, '还没成熟');
  // 雨天视作已浇水，收成拉满。
  const watered = plot.watered || weather?.id === 'rainy';
  const amount = watered ? crop.harvestCount : Math.max(1, crop.harvestCount - 1);
  add(next, `crop_${crop.id}`, amount);
  bump(next, 'harvests');
  plot.cropId = 0;
  plot.plantedAt = 0;
  plot.watered = false;
  return { ok: true, message: `收获${crop.name}×${amount}`, state: next };
}

export function sellCrop(state, cropId, amount) {
  const next = clone(state);
  const crop = findCrop(cropId);
  if (!crop) return fail(state, '没有这种作物');
  const key = `crop_${crop.id}`;
  if (!take(next, key, amount)) return fail(state, '背包里不够');
  const earned = crop.sellPrice * amount;
  next.coin += earned;
  bump(next, 'coinEarned', earned);
  return { ok: true, message: `卖掉${crop.name}，+${earned} 金币`, state: next };
}

// ---------- 温室 ----------

export function plantGreenhouse(state, plotIndex, cropId, now) {
  const next = clone(state);
  const plot = next.greenhouse[plotIndex];
  const crop = greenhouseCrops.find((c) => c.id === cropId);
  if (!plot) return fail(state, '没有这块温室');
  if (!crop) return fail(state, '温室里不种这个');
  if (plot.cropId) return fail(state, '这块温室已经种了');
  if (plot.day === dayKey(now)) return fail(state, '这块温室今天已经种过一轮');
  plot.cropId = crop.id;
  plot.plantedAt = now;
  plot.day = dayKey(now);
  return { ok: true, message: `温室种下了${crop.name}`, state: next };
}

export function harvestGreenhouse(state, plotIndex, now) {
  const next = clone(state);
  const plot = next.greenhouse[plotIndex];
  const crop = plot && greenhouseCrops.find((c) => c.id === plot.cropId);
  if (!plot || !crop) return fail(state, '温室里没有作物');
  if (now - plot.plantedAt < growMs(crop)) return fail(state, '还没成熟');
  add(next, `crop_${crop.id}`, crop.harvestCount);
  bump(next, 'harvests');
  plot.cropId = 0;
  plot.plantedAt = 0;
  return { ok: true, message: `收获${crop.name}×${crop.harvestCount}`, state: next };
}

// ---------- 加工与料理 ----------

export function startCraft(state, recipeId, now) {
  const next = clone(state);
  const recipe = craftingRecipes.find((r) => r.id === recipeId);
  if (!recipe) return fail(state, '没有这个配方');
  if (next.crafting) return fail(state, '加工坊正忙着');
  for (const req of recipe.requires) {
    if (count(next, req.item) < req.count) return fail(state, '原料不够');
  }
  for (const req of recipe.requires) take(next, req.item, req.count);
  next.crafting = { recipeId: recipe.id, readyAt: now + recipe.time * 1000 };
  return { ok: true, message: `开始制作${recipe.name}`, state: next };
}

export function collectCraft(state, now) {
  const next = clone(state);
  if (!next.crafting) return fail(state, '加工坊是空的');
  if (now < next.crafting.readyAt) return fail(state, '还在加工');
  const recipe = craftingRecipes.find((r) => r.id === next.crafting.recipeId);
  add(next, recipe.result.key, recipe.result.count);
  bump(next, 'crafted');
  next.crafting = null;
  return { ok: true, message: `${recipe.name}做好了`, state: next };
}

export function cookDish(state, dishId) {
  const next = clone(state);
  const dish = dishes.find((d) => d.id === dishId);
  if (!dish) return fail(state, '没有这道菜');
  for (const req of dish.requires) {
    if (count(next, req.item) < req.count) return fail(state, '食材不够');
  }
  for (const req of dish.requires) take(next, req.item, req.count);
  add(next, `dish_${dish.id}`, 1);
  bump(next, 'cooked');
  return { ok: true, message: `做出了${dish.name}`, state: next };
}

// ---------- 钓鱼 ----------

function weightedPick(list, luck) {
  const weighted = list.map((item) => ({
    ...item,
    weight: item.lucky ? item.weight * luck : item.weight,
  }));
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return list[list.length - 1];
}

export function castLine(state, now, quality = 1) {
  const next = clone(state);
  rollDaily(next, now);
  if (next.fishCasts >= FREE_CASTS_PER_DAY) {
    if (next.coin < BAIT_PRICE) return fail(state, '免费次数用完了，买鱼饵的金币也不够');
    next.coin -= BAIT_PRICE;
  }
  next.fishCasts += 1;
  bump(next, 'casts');
  // quality 来自钓鱼小游戏：命中越准，稀有鱼（lucky）权重越高。
  const fish = weightedPick(FISHES, Math.max(1, quality));
  add(next, `fish_${fish.id}`, 1);
  const left = Math.max(0, FREE_CASTS_PER_DAY - next.fishCasts);
  const tail = left > 0 ? `（今日免费剩 ${left} 次）` : '（免费次数已用完，之后每次 5 金币鱼饵）';
  return { ok: true, message: `钓上了${fish.name}${tail}`, state: next };
}

export function sellFish(state, fishId, amount) {
  const next = clone(state);
  const fish = FISHES.find((f) => f.id === fishId);
  if (!fish) return fail(state, '没有这种鱼');
  if (!take(next, `fish_${fish.id}`, amount)) return fail(state, '背包里不够');
  const earned = fish.sellPrice * amount;
  next.coin += earned;
  bump(next, 'coinEarned', earned);
  return { ok: true, message: `卖掉${fish.name}，+${earned} 金币`, state: next };
}

// ---------- 湖岸潮池 ----------

export function shoreReady(state, index, now) {
  return state.shore?.[index] !== dayKey(now);
}

/** 每处潮池每天拾取一次，按权重获得湖岸小物。 */
export function collectShoreFind(state, index, now) {
  if (!SHORE_TIDEPOOLS[index]) return fail(state, '这里没有潮池');
  const day = dayKey(now);
  if (!shoreReady(state, index, now)) return fail(state, '这个潮池今天已经找过了，明天再来');
  const next = clone(state);
  let roll = Math.random() * shoreFinds.reduce((sum, item) => sum + item.weight, 0);
  let drop = shoreFinds[shoreFinds.length - 1];
  for (const item of shoreFinds) {
    roll -= item.weight;
    if (roll <= 0) {
      drop = item;
      break;
    }
  }
  const amount = drop.min + Math.floor(Math.random() * (drop.max - drop.min + 1));
  next.shore[index] = day;
  add(next, drop.key, amount);
  bump(next, 'shore');
  return { ok: true, message: `在湖岸潮池找到${drop.icon}${drop.name}×${amount}`, state: next };
}

export function sellShoreFind(state, key, amount) {
  const next = clone(state);
  const item = shoreFinds.find((entry) => entry.key === key);
  if (!item) return fail(state, '这件东西不能在货摊出售');
  if (!take(next, key, amount)) return fail(state, '背包里不够');
  const earned = item.sellPrice * amount;
  next.coin += earned;
  bump(next, 'coinEarned', earned);
  return { ok: true, message: `卖掉${item.name}，+${earned} 金币`, state: next };
}

// ---------- 萤火林与公告栏 ----------

function stableHash(text) {
  let value = 0;
  for (const ch of text) value = (value * 33 + ch.charCodeAt(0)) % 997;
  return value;
}

/** 今天公告栏上的唯一委托，日期固定，刷新页面也不会换单。 */
export function boardRequestOf(now) {
  return boardRequests[stableHash(dayKey(now)) % boardRequests.length];
}

export function forageForest(state, now) {
  const next = clone(state);
  rollDaily(next, now);
  if (next.forageCount >= FORAGE_LIMIT_PER_DAY) return fail(state, '今天的萤火林已经采得差不多了');
  next.forageCount += 1;
  const total = forageLoot.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * total;
  let drop = forageLoot[forageLoot.length - 1];
  for (const item of forageLoot) {
    roll -= item.weight;
    if (roll <= 0) {
      drop = item;
      break;
    }
  }
  const amount = drop.min + Math.floor(Math.random() * (drop.max - drop.min + 1));
  add(next, drop.key, amount);
  bump(next, 'foraged');
  const left = Math.max(0, FORAGE_LIMIT_PER_DAY - next.forageCount);
  const tail = left > 0 ? `（今日还能采 ${left} 次）` : '（今天的萤火林采完了）';
  return { ok: true, message: `在萤火林找到${drop.name}×${amount}${tail}`, state: next };
}

export function completeBoardRequest(state, now) {
  const next = clone(state);
  rollDaily(next, now);
  const request = boardRequestOf(now);
  if (next.boardDone) return fail(state, '今天的公告栏委托已经完成了');
  if (!take(next, request.item, request.count)) {
    return fail(state, `还缺${request.name}需要的材料`);
  }
  next.coin += request.reward;
  next.boardDone = true;
  bump(next, 'coinEarned', request.reward);
  return { ok: true, message: `完成${request.name}，获得${request.reward}金币`, state: next };
}

export function sellForage(state, key, amount) {
  const next = clone(state);
  const item = forageLoot.find((entry) => entry.key === key)
    || secretFinds.find((entry) => entry.key === key);
  if (!item) return fail(state, '这件东西不能在货摊出售');
  if (!take(next, key, amount)) return fail(state, '背包里不够');
  const earned = item.sellPrice * amount;
  next.coin += earned;
  bump(next, 'coinEarned', earned);
  return { ok: true, message: `卖掉${item.name}，+${earned}金币`, state: next };
}

// ---------- 矿洞 ----------

export function digMine(state, now) {
  const next = clone(state);
  rollDaily(next, now);
  const pick = getPickaxe(next.pickLevel);
  if (next.stamina <= 0) return fail(state, '今天的体力用完了');
  next.stamina -= 1;
  bump(next, 'digs');
  const pool = mineLoot.filter((item) => item.minPick <= pick.level);
  const drop = weightedPick(pool, 1 + next.pickLevel * 0.25);
  const amount = drop.min + Math.floor(Math.random() * (drop.max - drop.min + 1));
  if (drop.key === 'coin') { next.coin += amount; bump(next, 'coinEarned', amount); }
  else add(next, drop.key, amount);
  return { ok: true, message: `挖到${drop.name}×${amount}（体力剩 ${next.stamina}）`, state: next };
}

/** 温泉每天可恢复一次，最多恢复 3 点体力，不会超过镐子的上限。 */
export function soakHotSpring(state, now) {
  const day = dayKey(now);
  if (state.springDay === day) return fail(state, '今天已经泡过温泉了，明天再来');
  const next = clone(state);
  rollDaily(next, now);
  if (next.stamina >= getPickaxe(next.pickLevel).maxStamina) return fail(state, '体力充足时不需要泡温泉');
  const restored = Math.min(3, getPickaxe(next.pickLevel).maxStamina - next.stamina);
  next.stamina += restored;
  next.springDay = day;
  return { ok: true, message: `泡过温泉，恢复 ${restored} 点体力（剩余 ${next.stamina}）`, state: next };
}

/** 今天在野餐草坪偶遇的邻居，按日期固定，刷新页面也不会换人。 */
export function picnicFriendOf(now) {
  return defaultFriends[stableHash(dayKey(now)) % defaultFriends.length];
}

/**
 * 野餐草坪：每天一次，恢复少量体力，并按日期固定偶遇一位邻居加好感。
 * 与温泉分开记录，所以同一天既能泡温泉也能野餐。
 */
export function havePicnic(state, now) {
  const day = dayKey(now);
  if (state.picnicDay === day) return fail(state, '今天已经野餐过了，明天再来');
  const next = clone(state);
  rollDaily(next, now);
  const restored = Math.min(PICNIC_RESTORE, Math.max(0, getPickaxe(next.pickLevel).maxStamina - next.stamina));
  next.stamina += restored;
  next.picnicDay = day;
  bump(next, 'picnics');

  const friend = picnicFriendOf(now);
  if (!next.friends) next.friends = {};
  const rec = { ...(next.friends[friend.id] || { points: 0, day: '' }) };
  const gained = Math.min(PICNIC_FRIEND_POINTS, FRIEND_MAX - rec.points);
  rec.points = Math.min(FRIEND_MAX, rec.points + PICNIC_FRIEND_POINTS);
  next.friends[friend.id] = rec;
  if (gained > 0) bump(next, 'talks');

  return {
    ok: true,
    message: `在野餐草坪休息，恢复 ${restored} 点体力；偶遇${friend.name}，好感 +${gained}`,
    state: next,
  };
}

/** 采石场的石料在货摊出售（铜矿仍走矿石出售链路）。 */
export function sellQuarry(state, key, amount) {
  if (key !== QUARRY_STONE.key) return fail(state, '这不是采石场的石料');
  const next = clone(state);
  if (!take(next, key, amount)) return fail(state, '背包里不够');
  const earned = QUARRY_STONE.sellPrice * amount;
  next.coin += earned;
  bump(next, 'coinEarned', earned);
  return { ok: true, message: `卖掉${QUARRY_STONE.name}，+${earned} 金币`, state: next };
}

/** 北坡采石场：每天一次，主产石料，小概率带出可升级镐子的铜矿。 */
export function quarryStone(state, now) {
  const day = dayKey(now);
  if (state.quarryDay === day) return fail(state, '今天的采石面已经敲过了，明天再来');
  const next = clone(state);
  rollDaily(next, now);
  const amount = QUARRY_YIELD.stoneMin
    + Math.floor(Math.random() * (QUARRY_YIELD.stoneMax - QUARRY_YIELD.stoneMin + 1));
  add(next, QUARRY_STONE.key, amount);
  bump(next, 'quarry');
  let extra = '';
  if (Math.random() < QUARRY_YIELD.copperChance) {
    add(next, 'ore_copper', 1);
    extra = '，还捡到 1 块铜矿';
  }
  next.quarryDay = day;
  return { ok: true, message: `在北坡采到石头×${amount}${extra}`, state: next };
}

/** 溪畔营地是否入夜（18:00—次日 5:00，按游戏内小时）。 */
export function isCampNight(hour) {
  const h = ((hour % 24) + 24) % 24;
  return h >= CAMP_NIGHT_START || h < CAMP_NIGHT_END;
}

/**
 * 营地烤火：每晚一次，恢复体力。白天生火不安全，直接劝退。
 * hour 由调用方传入游戏内小时（0—24），sim 保持纯函数便于测试。
 */
export function campByFire(state, now, hour) {
  const day = dayKey(now);
  if (!isCampNight(hour)) return fail(state, '天还亮着，等入夜再来烤火吧');
  if (state.campDay === day) return fail(state, '今晚已经烤过火了，明晚再来');
  const next = clone(state);
  rollDaily(next, now);
  const restored = Math.min(CAMP_RESTORE, Math.max(0, getPickaxe(next.pickLevel).maxStamina - next.stamina));
  next.stamina += restored;
  next.campDay = day;
  bump(next, 'camps');
  return {
    ok: true,
    message: restored > 0
      ? `在溪畔烤火，恢复 ${restored} 点体力（剩余 ${next.stamina}）`
      : '在溪畔烤了火，暖洋洋的，体力已经满了',
    state: next,
  };
}

/** 林间秘境：每天一次，按权重采到一件稀有林间物件，日期固定不重复刷。 */
export function forageSecret(state, now) {
  const day = dayKey(now);
  if (state.secretDay === day) return fail(state, '秘境今天已经逛过了，明天再来');
  const next = clone(state);
  rollDaily(next, now);
  const total = secretFinds.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * total;
  let drop = secretFinds[secretFinds.length - 1];
  for (const item of secretFinds) {
    roll -= item.weight;
    if (roll <= 0) {
      drop = item;
      break;
    }
  }
  const amount = drop.min + Math.floor(Math.random() * (drop.max - drop.min + 1));
  add(next, drop.key, amount);
  bump(next, 'secrets');
  next.secretDay = day;
  return { ok: true, message: `在林间秘境找到${drop.name}×${amount}`, state: next };
}

/** 采花：每天一束，按权重出一到两三种花，日期决定品种不刷同一个。 */
export function pickFlower(state, now) {
  const day = dayKey(now);
  if (state.flowerDay === day) return fail(state, '今天的花田已经采过了，明天再来');
  const next = clone(state);
  rollDaily(next, now);
  const total = flowerFinds.reduce((sum, item) => sum + item.weight, 0);
  // 每天固定两束（按日期确定性挑两朵），避免随机波动太大，也保证刷新不变。
  const picked = [];
  for (let round = 0; round < 2; round += 1) {
    let roll = (stableHash(`${day}:${round}`) + round * 37) % total;
    let drop = flowerFinds[flowerFinds.length - 1];
    for (const item of flowerFinds) {
      roll -= item.weight;
      if (roll < 0) {
        drop = item;
        break;
      }
    }
    picked.push(drop);
  }
  const summary = new Map();
  for (const drop of picked) {
    const amount = drop.min + Math.floor(Math.random() * (drop.max - drop.min + 1));
    add(next, drop.key, amount);
    summary.set(drop, (summary.get(drop) || 0) + amount);
  }
  bump(next, 'flowers');
  next.flowerDay = day;
  const text = [...summary.entries()].map(([drop, amount]) => `${drop.name}×${amount}`).join('、');
  return { ok: true, message: `在花田采到${text}`, state: next };
}

/** 花田采来的花在货摊出售。 */
export function sellFlower(state, key, amount) {
  const item = flowerFinds.find((entry) => entry.key === key);
  if (!item) return fail(state, '这个不能在货摊出售');
  const next = clone(state);
  if (!take(next, key, amount)) return fail(state, '背包里不够');
  const earned = item.sellPrice * amount;
  next.coin += earned;
  bump(next, 'coinEarned', earned);
  return { ok: true, message: `卖掉${item.name}，+${earned}金币`, state: next };
}

/** 领取宠物配置信息（UI 用），不带状态。 */
export function worldPetInfo(id) {
  return worldPets.find((pet) => pet.id === id) || null;
}

/** 领养宠物：花钱买下并立即设为跟随。已领养的不能再买。 */
export function adoptWorldPet(state, petId) {
  const pet = worldPets.find((entry) => entry.id === petId);
  if (!pet) return fail(state, '没有这只宠物');
  const owned = state.pet?.bond || {};
  if (owned[petId] != null) return fail(state, `${pet.name}已经跟着你了`);
  if (state.coin < pet.price) return fail(state, `金币不够，领养${pet.name}要 ${pet.price} 金币`);
  const next = clone(state);
  next.coin -= pet.price;
  if (!next.pet) next.pet = { active: null, bond: {}, day: '' };
  next.pet.bond[petId] = 0;
  next.pet.active = petId;
  bump(next, 'petsAdopted');
  return { ok: true, message: `领养了${pet.name}！${pet.hello}`, state: next };
}

/** 切换当前跟随的宠物。 */
export function setActiveWorldPet(state, petId) {
  if (petId !== null && !(state.pet?.bond || {})[petId] && (state.pet?.bond || {})[petId] !== 0) {
    return fail(state, '你还没有领养这只宠物');
  }
  const next = clone(state);
  next.pet.active = petId;
  if (petId === null) return { ok: true, message: '让宠物先去旁边玩一会儿', state: next };
  const pet = worldPets.find((entry) => entry.id === petId);
  return { ok: true, message: `${pet.name}跑到了你脚边`, state: next };
}

/** 抚摸当前宠物：每天一次，涨亲密并说一句随亲密变化的话。 */
export function petWorldPet(state, now) {
  const id = state.pet?.active;
  const pet = worldPets.find((entry) => entry.id === id);
  if (!pet) return fail(state, '先去宠物角领养一只宠物吧');
  const day = dayKey(now);
  if (state.pet.day === day) return fail(state, `今天已经陪${pet.name}玩过了，明天再来`);
  const next = clone(state);
  const bond = Math.min(PET_BOND_MAX, (next.pet.bond[id] || 0) + PET_BOND_PER_DAY);
  next.pet.bond[id] = bond;
  next.pet.day = day;
  bump(next, 'petsPetted');
  return {
    ok: true,
    message: `${pet.name}：${petStageLine(pet, bond)}（亲密 ${bond}/${PET_BOND_MAX}）`,
    state: next,
  };
}

/** 当前宠物的展示信息（渲染/面板共用）。 */
export function activeWorldPet(state) {
  const id = state.pet?.active;
  const pet = worldPets.find((entry) => entry.id === id);
  return pet ? { ...pet, bond: state.pet.bond[id] || 0 } : null;
}

export function upgradePick(state) {
  const next = clone(state);
  if (isMaxPick(next.pickLevel)) return fail(state, '镐子已经满级');
  const target = pickaxes[next.pickLevel];
  const cost = target.upgrade;
  if (next.coin < (cost.coin || 0)) return fail(state, '金币不够升级镐子');
  for (const [key, amount] of Object.entries(cost)) {
    if (key !== 'coin' && count(next, key) < amount) return fail(state, '升级材料不够');
  }
  next.coin -= cost.coin || 0;
  for (const [key, amount] of Object.entries(cost)) {
    if (key !== 'coin') take(next, key, amount);
  }
  next.pickLevel += 1;
  return { ok: true, message: `镐子升级为${target.name}`, state: next };
}

export function sellOre(state, key, amount) {
  const next = clone(state);
  const price = oreValues[key];
  if (!price) return fail(state, '这个不能卖');
  if (!take(next, key, amount)) return fail(state, '背包里不够');
  const earned = price * amount;
  next.coin += earned;
  bump(next, 'coinEarned', earned);
  return { ok: true, message: `卖掉矿石，+${earned} 金币`, state: next };
}

// ---------- 咖啡馆 ----------

/** 今天上门的客人，按日期固定，不随刷新变化 */
export function todaysGuests(now) {
  const day = dayKey(now);
  let seed = 0;
  for (const ch of day) seed = (seed * 33 + ch.charCodeAt(0)) % 997;
  const pool = [...cafeGuests];
  const picked = [];
  for (let i = 0; i < CAFE_GUESTS_PER_DAY && pool.length; i += 1) {
    const index = (seed + i * 7) % pool.length;
    picked.push(pool.splice(index, 1)[0]);
  }
  return picked.map((guest, i) => ({
    ...guest,
    dish: dishes[(seed + i) % dishes.length],
  }));
}

export function serveGuest(state, guestId, now) {
  const next = clone(state);
  rollDaily(next, now);
  const guest = todaysGuests(now).find((g) => g.id === guestId);
  if (!guest) return fail(state, '今天没有这位客人');
  if (next.cafeServed.includes(guestId)) return fail(state, '这位客人已经接待过了');
  if (!take(next, `dish_${guest.dish.id}`, 1)) return fail(state, `客人想要${guest.dish.name}`);
  const price = getCafePrice(guest.dish);
  next.coin += price;
  next.cafeServed.push(guestId);
  bump(next, 'served');
  bump(next, 'coinEarned', price);
  return { ok: true, message: `${guest.name}付了 ${price} 金币`, state: next };
}

// ---------- 果园 ----------

/** 这棵果树今天是否还能摘（按现实日期，隔天自动恢复）。 */
export function orchardReady(state, index, now) {
  return (state.orchard?.[index]) !== dayKey(now);
}

/** 摘一棵果树：每棵每天一次，给固定数量的果子。 */
export function harvestOrchard(state, index, now) {
  const tree = ORCHARD_TREES[index];
  if (!tree) return fail(state, '这里没有果树');
  const fruit = orchardFruits[tree.fruit];
  if (!fruit) return fail(state, '这棵树不结果');
  const day = dayKey(now);
  if (state.orchard?.[index] === day) return fail(state, `这棵${fruit.name}树今天已经摘过了，明天再来`);
  const next = clone(state);
  next.orchard[index] = day;
  add(next, `fruit_${tree.fruit}`, fruit.count);
  bump(next, 'fruits', fruit.count);
  return { ok: true, message: `摘下${fruit.icon}${fruit.name}×${fruit.count}`, state: next };
}

export function sellFruit(state, key, amount) {
  const next = clone(state);
  const fruit = orchardFruits[key.replace('fruit_', '')];
  if (!fruit) return fail(state, '这个不能卖');
  if (!take(next, key, amount)) return fail(state, '背包里不够');
  const earned = fruit.sellPrice * amount;
  next.coin += earned;
  bump(next, 'coinEarned', earned);
  return { ok: true, message: `卖掉${fruit.name}，+${earned} 金币`, state: next };
}

// ---------- 牧场 ----------

/** 这只动物今天是否还能照料（按现实日期，隔天自动恢复）。 */
export function ranchReady(state, index, now) {
  return (state.ranch?.[index]) !== dayKey(now);
}

/** 照料一只动物：每头每天一次，收取固定数量的畜产品。 */
export function careAnimal(state, index, now) {
  const beast = RANCH_ANIMALS[index];
  if (!beast) return fail(state, '这里没有动物');
  const info = ranchAnimals[beast.animal];
  if (!info) return fail(state, '这只动物照料不出什么');
  const day = dayKey(now);
  if (state.ranch?.[index] === day) return fail(state, `今天已经照料过这只${info.name}了，明天再来`);
  const next = clone(state);
  next.ranch[index] = day;
  add(next, `ranch_${info.product}`, info.count);
  bump(next, 'ranch');
  return { ok: true, message: `照料${info.icon}${info.name}，收取${info.productIcon}${info.productName}×${info.count}`, state: next };
}

export function sellRanch(state, key, amount) {
  const next = clone(state);
  const product = key.replace('ranch_', '');
  const info = Object.values(ranchAnimals).find((a) => a.product === product);
  if (!info) return fail(state, '这个不能卖');
  if (!take(next, key, amount)) return fail(state, '背包里不够');
  const earned = info.sellPrice * amount;
  next.coin += earned;
  bump(next, 'coinEarned', earned);
  return { ok: true, message: `卖掉${info.productName}，+${earned} 金币`, state: next };
}

// ---------- 蜂场 ----------

/** 这个蜂箱今天是否还能收蜜（按现实日期，隔天自动恢复）。 */
export function apiaryReady(state, index, now) {
  return (state.apiary?.[index]) !== dayKey(now);
}

/** 收一个蜂箱：每箱每天一次，给 min~max 罐蜂蜜，偶尔额外一份蜂王浆。 */
export function collectHoney(state, index, now) {
  const hive = APIARY_HIVES[index];
  if (!hive) return fail(state, '这里没有蜂箱');
  const day = dayKey(now);
  if (state.apiary?.[index] === day) return fail(state, '这个蜂箱今天已经收过蜜了，明天再来');
  const next = clone(state);
  next.apiary[index] = day;
  const span = APIARY_YIELD.max - APIARY_YIELD.min + 1;
  const honey = APIARY_YIELD.min + Math.floor(Math.random() * span);
  add(next, 'apiary_honey', honey);
  bump(next, 'honey', honey);
  let extra = '';
  if (Math.random() < APIARY_YIELD.rareChance) {
    add(next, 'apiary_jelly', 1);
    extra = `，还意外收获${apiaryHoney.jelly.icon}${apiaryHoney.jelly.name}×1`;
  }
  return { ok: true, message: `收取${apiaryHoney.honey.icon}${apiaryHoney.honey.name}×${honey}${extra}`, state: next };
}

export function sellHoney(state, key, amount) {
  const next = clone(state);
  const info = apiaryHoney[key.replace('apiary_', '')];
  if (!info) return fail(state, '这个不能卖');
  if (!take(next, key, amount)) return fail(state, '背包里不够');
  const earned = info.sellPrice * amount;
  next.coin += earned;
  bump(next, 'coinEarned', earned);
  return { ok: true, message: `卖掉${info.name}，+${earned} 金币`, state: next };
}

// ---------- 背包展示 ----------

/** 背包/物品目录：key → { name, icon, sell, sellKind, sellId } */
function buildCatalog() {
  const catalog = new Map();
  for (const crop of allCrops()) {
    catalog.set(`crop_${crop.id}`, { name: crop.name, icon: crop.icon, sell: crop.sellPrice, sellKind: 'crop', sellId: crop.id });
  }
  for (const fish of FISHES) {
    catalog.set(`fish_${fish.id}`, { name: fish.name, icon: fish.icon, sell: fish.sellPrice, sellKind: 'fish', sellId: fish.id });
  }
  for (const item of forageLoot) {
    catalog.set(item.key, { name: item.name, icon: item.icon, sell: item.sellPrice, sellKind: 'forage', sellId: item.key });
  }
  for (const item of secretFinds) {
    catalog.set(item.key, { name: item.name, icon: item.icon, sell: item.sellPrice, sellKind: 'forage', sellId: item.key });
  }
  for (const item of flowerFinds) {
    catalog.set(item.key, { name: item.name, icon: item.icon, sell: item.sellPrice, sellKind: 'flower', sellId: item.key });
  }
  catalog.set(QUARRY_STONE.key, {
    name: QUARRY_STONE.name, icon: QUARRY_STONE.icon, sell: QUARRY_STONE.sellPrice,
    sellKind: 'quarry', sellId: QUARRY_STONE.key,
  });
  for (const item of shoreFinds) {
    catalog.set(item.key, { name: item.name, icon: item.icon, sell: item.sellPrice, sellKind: 'shore', sellId: item.key });
  }
  for (const [key, fruit] of Object.entries(orchardFruits)) {
    catalog.set(`fruit_${key}`, { name: fruit.name, icon: fruit.icon, sell: fruit.sellPrice, sellKind: 'fruit', sellId: `fruit_${key}` });
  }
  for (const info of Object.values(ranchAnimals)) {
    catalog.set(`ranch_${info.product}`, { name: info.productName, icon: info.productIcon, sell: info.sellPrice, sellKind: 'ranch', sellId: `ranch_${info.product}` });
  }
  for (const [key, info] of Object.entries(apiaryHoney)) {
    catalog.set(`apiary_${key}`, { name: info.name, icon: info.icon, sell: info.sellPrice, sellKind: 'apiary', sellId: `apiary_${key}` });
  }
  for (const [key, price] of Object.entries(oreValues)) {
    const loot = mineLoot.find((item) => item.key === key);
    catalog.set(key, { name: loot ? loot.name : key, icon: '💎', sell: price, sellKind: 'ore', sellId: key });
  }
  for (const recipe of craftingRecipes) {
    catalog.set(recipe.result.key, { name: recipe.name, icon: recipe.icon, sell: 0 });
  }
  for (const dish of dishes) {
    catalog.set(`dish_${dish.id}`, { name: dish.name, icon: dish.icon, sell: 0 });
  }
  return catalog;
}

/** 某个物品 key 的「图标+名字」，找不到就回退成 key。 */
export function itemLabel(key) {
  const entry = buildCatalog().get(key);
  return entry ? `${entry.icon}${entry.name}` : key;
}

/** 背包里每项的名字、图标与可卖价格（0 表示不单卖） */
export function describeBag(state) {
  const catalog = buildCatalog();
  return Object.entries(state.bag)
    .filter(([, amount]) => amount > 0)
    .map(([key, amount]) => ({ key, amount, ...(catalog.get(key) || { name: key, icon: '📦', sell: 0 }) }));
}

// ---------- 邻居好感度 ----------

const FRIEND_MAX = 100;

/** 某位邻居的好感是否已满（UI 据此提前提示，避免玩家白送花）。 */
export function friendBondFull(state, npcId) {
  return (state.friends?.[npcId]?.points || 0) >= FRIEND_MAX;
}

/**
 * 邻居互动面板里「送花区」的不可点提示：有阻挡原因就返回文案，能送花返回空串。
 * 优先级：好感满 > 今天已送过 > 背包没花。
 */
export function giftBlockNote(state, npcId, hasFlowers, now) {
  const friend = defaultFriends.find((entry) => entry.id === npcId);
  const name = friend?.name || '这位邻居';
  const keep = hasFlowers ? '花还在背包里，留着或去货摊卖掉吧' : '';
  if (friendBondFull(state, npcId)) {
    return `💐 和${name}的好感已经满啦，TA 暂时不收花了${keep ? `（${keep}）` : ''}`;
  }
  const rec = state.friends?.[npcId] || {};
  if (rec.giftDay === dayKey(now)) {
    return `🌼 今天已经给${name}送过花了，明天再来吧${keep ? `（${keep}）` : ''}`;
  }
  if (!hasFlowers) return '🌸 背包里还没有花，去农田旁的花田采几朵吧';
  return '';
}

/** 和邻居聊天：每位邻居每天首次聊天 +5 好感（封顶 100）。 */
export function talkFriend(state, npcId, now) {
  const next = clone(state);
  if (!next.friends) next.friends = {};
  const rec = { ...(next.friends[npcId] || { points: 0, day: '' }) };
  const day = dayKey(now);
  let gained = 0;
  if (rec.day !== day) {
    gained = Math.min(5, FRIEND_MAX - rec.points);
    rec.points = Math.min(FRIEND_MAX, rec.points + 5);
    rec.day = day;
    if (gained > 0) bump(next, 'talks');
  }
  next.friends[npcId] = rec;
  return { ok: true, gained, points: rec.points, state: next };
}

/**
 * 给邻居送一朵花：消耗背包里的一朵花，每天每位邻居只收一次。
 * 送中邻居喜欢的花（friendFlowerGifts）好感加得更多；好感已满时不收花。
 */
export function giftFlower(state, npcId, flowerKey, now) {
  const friend = defaultFriends.find((entry) => entry.id === npcId);
  if (!friend) return fail(state, '没有这位邻居');
  const flower = flowerFinds.find((entry) => entry.key === flowerKey);
  if (!flower) return fail(state, '这朵花不能送人');
  const next = clone(state);
  if (!next.friends) next.friends = {};
  const rec = { ...(next.friends[npcId] || { points: 0, day: '' }) };
  const day = dayKey(now);
  if (rec.points >= FRIEND_MAX) {
    return fail(state, `${friend.name}和你的好感已经满啦，花还在背包里，留着或去货摊卖掉吧`);
  }
  if (rec.giftDay === day) return fail(state, `${friend.name}今天已经收过你的花了，明天再送吧`);
  if (!take(next, flowerKey, 1)) return fail(state, `背包里没有${flower.name}`);

  const favorite = friendFlowerGifts[npcId] === flowerKey;
  const gained = Math.min(favorite ? GIFT_FAVORITE_BOND : GIFT_BOND, FRIEND_MAX - rec.points);
  rec.points = Math.min(FRIEND_MAX, rec.points + (favorite ? GIFT_FAVORITE_BOND : GIFT_BOND));
  rec.giftDay = day;
  rec.gifts = (rec.gifts || 0) + 1;
  next.friends[npcId] = rec;
  if (gained > 0) bump(next, 'gifts');

  const line = favorite
    ? `${friend.name}收到${flower.icon}${flower.name}眼睛一亮：「这正是我最喜欢的花！」好感 +${gained}`
    : `${friend.name}笑着收下了${flower.icon}${flower.name}，好感 +${gained}`;
  const totalGifts = next.stats?.gifts || 0;
  const milestone = GIFT_MILESTONES.includes(totalGifts) ? totalGifts : 0;
  return { ok: true, message: line, gained, favorite, milestone, state: next };
}

/**
 * 送花排行榜：收到花最多的邻居排前面（同数按好感高者在前），
 * 只给收到过花的邻居「上榜」。返回按名次排好的数组，不写状态。
 */
export function giftLeaderboard(state) {
  const friends = state.friends || {};
  return defaultFriends
    .map((friend) => {
      const rec = friends[friend.id] || {};
      return {
        id: friend.id,
        name: friend.name,
        avatar: friend.avatar,
        gifts: rec.gifts || 0,
        points: rec.points || 0,
      };
    })
    .filter((entry) => entry.gifts > 0)
    .sort((a, b) => b.gifts - a.gifts || b.points - a.points);
}

/** 好感度 → 0~5 颗心 */
export function friendHearts(points) {
  return Math.max(0, Math.min(5, Math.floor((points || 0) / 20)));
}

// ---------- 每日登录奖励 ----------

/** 每天首次进入小镇领登录金币；已领过返回 ok:false。 */
export function claimDailyBonus(state, now) {
  const day = dayKey(now);
  if (state.bonusDay === day) return { ok: false, message: '', state };
  const next = clone(state);
  next.bonusDay = day;
  next.coin += DAILY_BONUS;
  bump(next, 'coinEarned', DAILY_BONUS);
  const w = weatherOf(now);
  return { ok: true, message: `今天${w.icon}${w.name} · 登录奖励 +${DAILY_BONUS} 金币`, state: next };
}

// ---------- 许愿喷泉 ----------

// 广场中央的喷泉每天可以许一次愿，换一份温柔的小礼物。当天的礼物由
// 日期决定（刷新页面不变），不惩罚缺席，纯粹是每天进城的一个小仪式。
const WISH_GIFTS = [
  { coin: 30, note: '水面泛起金光，你在池底捡到 30 金币' },
  { item: 'forage_berry', count: 2, note: '一只小鸟衔来 2 颗野莓放在池边' },
  { item: 'forage_herb', count: 2, note: '晚风送来 2 束清香的香草' },
  { coin: 22, note: '喷泉低声回应了你的心愿，+22 金币' },
  { item: 'forage_mushroom', count: 1, note: '池底悄悄浮上 1 朵林地蘑菇' },
  { coin: 40, note: '硬币叮当落水，回响里多了 40 金币的好运' },
];

/** 今天喷泉给的礼物（按日期固定，供 UI 预告与许愿共用）。 */
export function wishGiftOf(now) {
  return WISH_GIFTS[stableHash(`wish:${dayKey(now)}`) % WISH_GIFTS.length];
}

/** 每天首次在喷泉许愿领取小礼物；已许过返回 ok:false。 */
export function makeWish(state, now) {
  const day = dayKey(now);
  if (state.wishDay === day) return fail(state, '今天已经许过愿了，明天再来吧');
  const next = clone(state);
  next.wishDay = day;
  const gift = wishGiftOf(now);
  if (gift.coin) {
    next.coin += gift.coin;
    bump(next, 'coinEarned', gift.coin);
  }
  if (gift.item) add(next, gift.item, gift.count);
  bump(next, 'wishes');
  return { ok: true, message: `🌟 ${gift.note}`, state: next };
}

// ---------- 每日剩余额度（HUD / 提示用） ----------

export function dailyRemaining(state, now) {
  const day = dayKey(now);
  const fishUsed = state.fishDay === day ? state.fishCasts : 0;
  const forageUsed = state.forageDay === day ? state.forageCount : 0;
  const stamina = state.staminaDay === day ? state.stamina : getPickaxe(state.pickLevel).maxStamina;
  return {
    fish: Math.max(0, FREE_CASTS_PER_DAY - fishUsed),
    forage: Math.max(0, FORAGE_LIMIT_PER_DAY - forageUsed),
    stamina,
    boardDone: state.boardDay === day ? state.boardDone : false,
    wished: state.wishDay === day,
    orchard: ORCHARD_TREES.filter((_, i) => (state.orchard?.[i]) !== day).length,
    ranch: RANCH_ANIMALS.filter((_, i) => (state.ranch?.[i]) !== day).length,
    apiary: APIARY_HIVES.filter((_, i) => (state.apiary?.[i]) !== day).length,
    shore: SHORE_TIDEPOOLS.filter((_, i) => state.shore?.[i] !== day).length,
    spring: state.springDay === day || stamina >= getPickaxe(state.pickLevel).maxStamina ? 0 : 1,
    picnic: state.picnicDay === day ? 0 : 1,
    quarry: state.quarryDay === day ? 0 : 1,
    camp: state.campDay === day ? 0 : 1,
    secret: state.secretDay === day ? 0 : 1,
    flower: state.flowerDay === day ? 0 : 1,
    pet: state.pet?.active && state.pet.day !== day ? 1 : 0,
  };
}

/** 今天的日常是不是都做完了（用来提示"明天再来"）。 */
export function allDailiesDone(state, now) {
  const r = dailyRemaining(state, now);
  const day = dayKey(now);
  const guests = todaysGuests(now);
  const servedAll = state.cafeDay === day
    ? guests.every((g) => state.cafeServed.includes(g.id))
    : false;
  return r.fish === 0 && r.forage === 0 && r.stamina === 0 && r.boardDone && servedAll;
}

// ---------- 成就 ----------

/** 依据终身统计与当前进度算出成就列表（纯展示，不写状态）。 */
export function achievementsOf(state) {
  const s = state.stats || {};
  const topFriend = Math.max(0, ...Object.values(state.friends || {}).map((f) => f.points || 0));
  const defs = [
    { id: 'harvest', icon: '🌾', name: '农忙好手', goal: 20, value: s.harvests || 0, desc: '收获作物 20 次' },
    { id: 'cast', icon: '🎣', name: '钓鱼达人', goal: 20, value: s.casts || 0, desc: '抛竿 20 次' },
    { id: 'dig', icon: '⛏️', name: '矿洞常客', goal: 30, value: s.digs || 0, desc: '下矿 30 次' },
    { id: 'cook', icon: '🍳', name: '料理新星', goal: 5, value: s.cooked || 0, desc: '做出 5 道菜' },
    { id: 'serve', icon: '☕', name: '金牌接待', goal: 10, value: s.served || 0, desc: '招待 10 位客人' },
    { id: 'coin', icon: '💰', name: '小镇富翁', goal: 2000, value: s.coinEarned || 0, desc: '累计赚 2000 金币' },
    { id: 'pick', icon: '🔨', name: '镐子行家', goal: 3, value: state.pickLevel || 1, desc: '把镐子升到 3 级' },
    { id: 'friend', icon: '💞', name: '知心好友', goal: FRIEND_MAX, value: topFriend, desc: '把一位邻居处到满好感' },
    { id: 'wish', icon: '🌟', name: '心愿收集', goal: 15, value: s.wishes || 0, desc: '在喷泉许愿 15 次' },
    { id: 'orchard', icon: '🍎', name: '果园丰收', goal: 30, value: s.fruits || 0, desc: '从果园摘到 30 个水果' },
    { id: 'ranch', icon: '🐄', name: '牧场之友', goal: 40, value: s.ranch || 0, desc: '照料牧场动物 40 次' },
    { id: 'honey', icon: '🍯', name: '甜蜜守望', goal: 30, value: s.honey || 0, desc: '从蜂场收取 30 罐蜂蜜' },
    { id: 'shore', icon: '🐚', name: '海岸寻宝', goal: 30, value: s.shore || 0, desc: '在湖岸潮池搜寻 30 次' },
    { id: 'picnic', icon: '🧺', name: '野餐时光', goal: 15, value: s.picnics || 0, desc: '在野餐草坪休息 15 次' },
    { id: 'quarry', icon: '🪨', name: '采石能手', goal: 20, value: s.quarry || 0, desc: '在北坡采石 20 次' },
    { id: 'camp', icon: '🏕️', name: '篝火夜话', goal: 10, value: s.camps || 0, desc: '在溪畔营地烤火 10 晚' },
    { id: 'secret', icon: '✨', name: '秘境寻踪', goal: 20, value: s.secrets || 0, desc: '探访林间秘境 20 次' },
    { id: 'pet', icon: '🐾', name: '贴心玩伴', goal: 30, value: s.petsPetted || 0, desc: '陪宠物玩耍 30 次' },
    { id: 'flower', icon: '🌼', name: '花田采手', goal: 20, value: s.flowers || 0, desc: '在花田采花 20 次' },
    { id: 'gift', icon: '💐', name: '送花使者', goal: 15, value: s.gifts || 0, desc: '给邻居送花 15 次' },
  ];
  return defs.map((d) => ({ ...d, done: d.value >= d.goal }));
}
