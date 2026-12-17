// 像素小镇入口
//
// 把地图、输入、模拟和画面接在一起。玩法规则都在 sim.js，
// 这里只负责「玩家走过去、按键、看到结果」。
//
// 控制方式：
//   · 手机：点击地面 → 自动寻路走到那格（点击到达）。
//   · 电脑：鼠标点地走过去，或用方向键 / WASD 直接走；E/空格互动。
// 移动逐格插值、摄像机平滑跟随，避免瞬移带来的眩晕。

import { screenToTile, TILE_W, TILE_H } from './iso.js';
import { isBlocked, isAdjacent, SPOTS, FARM_PLOTS, GREENHOUSE_PLOTS, ORCHARD_TREES, RANCH_ANIMALS, APIARY_HIVES, SHORE_TIDEPOOLS, SPAWN, MAP_SIZE } from './map.js';
import { findPath } from './pathfind.js';
import { renderFrame } from './renderer.js';
import { drawTerrain, drawMarkers } from './minimap.js';
import { createInput } from './input.js';
import { startLoop } from './loop.js';
import { playTone, getVolume, isMuted, setMuted, setVolume } from './audio.js';
import { createNpcs, stepNpcs, nearbyNpc, dialogueOf } from './npc.js';
import { loadWorld, saveWorld } from './save.js';
import { getCurrentSeasonalEvent } from '../config/seasons.js';
import { greenhouseCrops } from '../config/greenhouse.js';
import { craftingRecipes } from '../config/crafting.js';
import { dishes } from '../config/dishes.js';
import { ranchAnimals, friendFlowerGifts, GIFT_BOND, GIFT_FAVORITE_BOND } from '../config/world.js';
import { worldPets } from '../config/petsWorld.js';
import {
  seedList,
  allCrops,
  growthStage,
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
  sellFish,
  digMine,
  upgradePick,
  sellOre,
  serveGuest,
  todaysGuests,
  boardRequestOf,
  forageForest,
  completeBoardRequest,
  sellForage,
  sellShoreFind,
  describeBag,
  itemLabel,
  weatherOf,
  claimDailyBonus,
  talkFriend,
  giftFlower,
  giftLeaderboard,
  friendBondFull,
  friendHearts,
  dailyRemaining,
  allDailiesDone,
  achievementsOf,
  makeWish,
  forecast,
  skyViewOf,
  harvestOrchard,
  sellFruit,
  careAnimal,
  sellRanch,
  collectHoney,
  sellHoney,
  soakHotSpring,
  collectShoreFind,
  havePicnic,
  quarryStone,
  sellQuarry,
  campByFire,
  forageSecret,
  pickFlower,
  sellFlower,
  adoptWorldPet,
  setActiveWorldPet,
  petWorldPet,
  activeWorldPet,
} from './sim.js';
import { createMineDungeon, dungeonTile, isDungeonWalkable, DUNGEON_WIDTH, DUNGEON_HEIGHT } from './mineDungeon.js';
// 每格移动耗时（毫秒）。原来 180 偏快容易眩晕，放慢到 240 更从容。
const MOVE_MS = 240;
// 镜头竖直偏移，让玩家略靠画面下方，看得见前方的路（渲染与点击换算共用）。
const CAMERA_Y = 34;
// 一整个游戏昼夜等于多少现实毫秒（24 分钟 = 一天，约 1 现实分钟 / 游戏小时）。
const DAY_LEN_MS = 24 * 60 * 1000;

const canvas = document.getElementById('worldCanvas');
const ctx = canvas.getContext('2d');
const hudCoin = document.getElementById('hudCoin');
const hudSeason = document.getElementById('hudSeason');
const hudClock = document.getElementById('hudClock');
const hudDaily = document.getElementById('hudDaily');
const worldHud = document.querySelector('.world-hud');
const toast = document.getElementById('worldToast');
const panel = document.getElementById('actionPanel');
const dialogue = document.getElementById('dialogue');
const bagPanel = document.getElementById('bagPanel');
const actionHint = document.getElementById('actionHint');
const mineDungeonOverlay = document.getElementById('mineDungeonOverlay');
const mineDungeonTitle = document.getElementById('mineDungeonTitle');
const mineDungeonInfo = document.getElementById('mineDungeonInfo');
const mineDungeonGrid = document.getElementById('mineDungeonGrid');
const mineDungeonActions = document.getElementById('mineDungeonActions');
const giftMilestoneOverlay = document.getElementById('giftMilestoneOverlay');
const milestoneTitle = document.getElementById('milestoneTitle');
const milestoneText = document.getElementById('milestoneText');
const milestoneClose = document.getElementById('milestoneClose');
let mineDungeon = null;

// 昼夜时钟从早上 8:00 起步，之后按现实时间推进（DAY_LEN_MS 一整天）。
const startDayMs = (8 / 24) * DAY_LEN_MS;

const state = {
  world: loadWorld(Date.now()),
  player: { tx: SPAWN.tx, ty: SPAWN.ty },
  render: { x: SPAWN.tx, y: SPAWN.ty },
  facing: 'down',
  anim: null,
  npcs: createNpcs(),
  path: [],
  clock: Date.now(),
  dayMs: startDayMs,
  fishing: null,
};

// 当前游戏小时（0~24，含小数），供 HUD 与昼夜滤镜共用。
function gameHour() {
  return (state.dayMs / DAY_LEN_MS) * 24;
}

// 今天天气按现实日期固定，和每日额度的刷新边界一致。
function currentWeather() {
  return weatherOf(Date.now());
}

// 现实日期的 day key，用来判断喷泉今天是否已许愿（与 sim 内 dayKey 一致）。
function dayKeyToday() {
  const d = new Date();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

let toastTimer = 0;
let saveTimer = 0;
let doneHintShown = false;

function say(message) {
  if (!message) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 3000);
}

function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveWorld(state.world), 1000);
}

function apply(result, sound) {
  state.world = result.state;
  say(result.message);
  if (result.ok && sound) playTone(sound);
  saveSoon();
  renderHud();
  // 日常都清空后温柔提示一次"明天再来"。
  if (!doneHintShown && allDailiesDone(state.world, Date.now())) {
    doneHintShown = true;
    setTimeout(() => say('今天的日常都做完啦，明天再来看看小镇吧～'), 1400);
  }
}
function renderHud() {
  const event = getCurrentSeasonalEvent();
  const weather = currentWeather();
  hudCoin.textContent = `${state.world.coin} 金币`;
  const season = event ? `${event.icon} ${event.name}` : '🌱 平常日子';
  hudSeason.textContent = `${season} · ${weather.icon}${weather.name}`;
  const hour = Math.floor(gameHour());
  const minute = Math.floor((gameHour() - hour) * 60);
  hudClock.textContent = `${`${hour}`.padStart(2, '0')}:${`${minute}`.padStart(2, '0')}`;
  if (hudDaily) {
    const r = dailyRemaining(state.world, Date.now());
    const petInfo = activeWorldPet(state.world);
    const petIcon = petInfo ? ` ${petInfo.icon}${r.pet}` : '';
    hudDaily.textContent = `🎣${r.fish} 🌿${r.forage} 🐚${r.shore} 🍎${r.orchard} 🐄${r.ranch} 🍯${r.apiary} ⛏️${r.stamina} ♨️${r.spring} 🧺${r.picnic} 🪨${r.quarry} 🔥${r.camp} ✨${r.secret} 🌼${r.flower}${petIcon}${r.boardDone ? '' : ' 📌'}${r.wished ? '' : ' 🌟'}`;
    hudDaily.title = `今日剩余：钓鱼 ${r.fish} 次、采集 ${r.forage} 次、湖岸寻宝 ${r.shore} 处、果园 ${r.orchard} 棵、牧场 ${r.ranch} 只、蜂场 ${r.apiary} 箱、体力 ${r.stamina}、温泉 ${r.spring} 次、野餐 ${r.picnic} 次、采石 ${r.quarry} 次、烤火 ${r.camp} 次、秘境 ${r.secret} 次、花田 ${r.flower} 次${petInfo ? `、抚摸宠物 ${r.pet} 次` : ''}${r.boardDone ? '，公告栏已完成' : '，公告栏待完成'}${r.wished ? '，喷泉已许愿' : '，喷泉可许愿'}`;
  }
  syncHudHeight();
}

// 顶栏高度写进 CSS 变量，小地图/背包等浮层据此避让；换行变高时也能跟上。
let lastHudH = 0;
function syncHudHeight() {
  if (!worldHud) return;
  const h = Math.round(worldHud.getBoundingClientRect().height);
  if (h && h !== lastHudH) {
    lastHudH = h;
    document.documentElement.style.setProperty('--hud-h', `${h}px`);
  }
}

function resize() {
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  syncHudHeight();
}
window.addEventListener('resize', resize);
resize();

const input = createInput(canvas);

// ---- 小地图 / 全图预览 ----
const miniCanvas = document.getElementById('minimap');
const miniCtx = miniCanvas.getContext('2d');
const bigCanvas = document.getElementById('bigMap');
const bigCtx = bigCanvas.getContext('2d');
const mapOverlay = document.getElementById('mapOverlay');
let mapOpen = false;
let bigView = 0; // 放大预览画布的边长（CSS px）
let bigTile = 12; // 放大预览每格像素
let bigFit = 12; // 恰好容纳整张地图的每格像素（缩放下限）
const bigPan = { x: 0, y: 0 };

function scaleCanvas(cvs, context, cssSize) {
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  cvs.width = Math.round(cssSize * dpr);
  cvs.height = Math.round(cssSize * dpr);
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.imageSmoothingEnabled = false;
}

// 概览的静态地形层（地面/建筑/地标）画进离屏画布缓存起来，
// 每帧只需贴一次图再画动态点，省掉每帧 1600+ 个色块。
// key 变化（尺寸 / 缩放档位）时重画一次。
function buildTerrainCache(sourceCtx, draw) {
  const off = document.createElement('canvas');
  off.width = sourceCtx.canvas.width;
  off.height = sourceCtx.canvas.height;
  const octx = off.getContext('2d');
  octx.setTransform(sourceCtx.getTransform());
  octx.imageSmoothingEnabled = false;
  draw(octx);
  return off;
}

let miniTerrain = null; // { canvas } 小地图地形缓存（画布尺寸变了就重建）

function renderMinimap() {
  const css = miniCanvas.clientWidth || 128;
  if (miniCanvas._css !== css) {
    miniCanvas._css = css;
    scaleCanvas(miniCanvas, miniCtx, css);
    miniTerrain = null;
  }
  if (!miniTerrain) {
    miniTerrain = { canvas: buildTerrainCache(miniCtx, (octx) => drawTerrain(octx, { tile: css / MAP_SIZE })) };
  }
  const tile = css / MAP_SIZE;
  const vw = window.innerWidth / TILE_W;
  const vh = window.innerHeight / TILE_H;
  const viewport = {
    x: state.render.x + 0.5 - vw / 2,
    y: state.render.y + 0.5 - vh / 2,
    w: vw,
    h: vh,
  };
  miniCtx.clearRect(0, 0, css, css);
  miniCtx.drawImage(miniTerrain.canvas, 0, 0, css, css);
  drawMarkers(miniCtx, {
    tile,
    player: { rx: state.render.x, ry: state.render.y },
    npcs: state.npcs,
    viewport,
    now: state.clock,
  });
}

function clampPan() {
  const content = MAP_SIZE * bigTile;
  if (content <= bigView) {
    bigPan.x = (bigView - content) / 2;
    bigPan.y = (bigView - content) / 2;
  } else {
    bigPan.x = Math.min(0, Math.max(bigView - content, bigPan.x));
    bigPan.y = Math.min(0, Math.max(bigView - content, bigPan.y));
  }
}

let bigTerrain = null; // { tile, canvas } 全图预览地形缓存（缩放档位变了就重建）

function renderBigMap() {
  bigCtx.clearRect(0, 0, bigView, bigView);
  clampPan();
  if (!bigTerrain || bigTerrain.tile !== bigTile) {
    bigTerrain = {
      tile: bigTile,
      canvas: buildTerrainCache(bigCtx, (octx) => drawTerrain(octx, { tile: bigTile, showLabels: bigTile >= 11 })),
    };
  }
  const content = MAP_SIZE * bigTile;
  bigCtx.drawImage(bigTerrain.canvas, bigPan.x, bigPan.y, content, content);
  drawMarkers(bigCtx, {
    tile: bigTile,
    ox: bigPan.x,
    oy: bigPan.y,
    player: { rx: state.render.x, ry: state.render.y },
    npcs: state.npcs,
    now: state.clock,
  });
}

function openMap() {
  bigView = Math.round(Math.min(window.innerWidth * 0.9, window.innerHeight * 0.78, 640));
  bigFit = Math.max(6, Math.floor(bigView / MAP_SIZE));
  bigView = bigFit * MAP_SIZE; // 让画布正好放下整张图
  bigTile = bigFit;
  bigCanvas.style.width = `${bigView}px`;
  bigCanvas.style.height = `${bigView}px`;
  scaleCanvas(bigCanvas, bigCtx, bigView);
  bigTerrain = null; // 画布尺寸变了，地形缓存重建
  bigPan.x = 0;
  bigPan.y = 0;
  mapOverlay.hidden = false;
  mapOpen = true;
}

function closeMap() {
  mapOverlay.hidden = true;
  mapOpen = false;
}

// 以 (cx, cy) 为焦点缩放，保持该点对应的地图位置不动。
function zoomBig(factor, cx, cy) {
  const next = Math.max(bigFit, Math.min(bigFit * 4, bigTile * factor));
  if (next === bigTile) return;
  const wx = (cx - bigPan.x) / bigTile;
  const wy = (cy - bigPan.y) / bigTile;
  bigTile = next;
  bigPan.x = cx - wx * bigTile;
  bigPan.y = cy - wy * bigTile;
  clampPan();
}

miniCanvas.addEventListener('click', openMap);
document.getElementById('mapClose').addEventListener('click', closeMap);
mapOverlay.addEventListener('pointerdown', (event) => {
  if (event.target === mapOverlay) closeMap();
});
document.getElementById('mapZoomIn').addEventListener('click', () => zoomBig(1.4, bigView / 2, bigView / 2));
document.getElementById('mapZoomOut').addEventListener('click', () => zoomBig(1 / 1.4, bigView / 2, bigView / 2));
bigCanvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  const rect = bigCanvas.getBoundingClientRect();
  zoomBig(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX - rect.left, event.clientY - rect.top);
}, { passive: false });

let dragging = null;
bigCanvas.addEventListener('pointerdown', (event) => {
  dragging = { x: event.clientX, y: event.clientY };
  bigCanvas.setPointerCapture(event.pointerId);
});
bigCanvas.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  bigPan.x += event.clientX - dragging.x;
  bigPan.y += event.clientY - dragging.y;
  dragging = { x: event.clientX, y: event.clientY };
  clampPan();
});
const endDrag = () => {
  dragging = null;
};
bigCanvas.addEventListener('pointerup', endDrag);
bigCanvas.addEventListener('pointercancel', endDrag);

// 摄像机左上角在屏幕里的偏移，和渲染保持一致，点击换算才不会偏。
function cameraFor(rx, ry, width, height) {
  return {
    x: Math.round(width / 2 - (rx + 0.5) * TILE_W),
    y: Math.round(height / 2 - (ry + 0.5) * TILE_H + CAMERA_Y),
  };
}

// 玩家当前的插值位置（格坐标，可能是小数）。
function renderPos() {
  if (!state.anim) return { x: state.player.tx, y: state.player.ty };
  const p = Math.min(1, (state.clock - state.anim.startAt) / MOVE_MS);
  return {
    x: state.anim.fromX + (state.player.tx - state.anim.fromX) * p,
    y: state.anim.fromY + (state.player.ty - state.anim.fromY) * p,
  };
}

// 由移动增量得出朝向名（供渲染画出转身）。
function dirName(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  if (dy !== 0) return dy < 0 ? 'up' : 'down';
  return null;
}

// 迈出一步：记录起点开始插值，逻辑坐标立刻落到目标格；撞墙则取消寻路。
function commitMove(nx, ny) {
  // 无论能否走过去，都先转向目标方向——推向墙也会转身面对它。
  const face = dirName(nx - state.player.tx, ny - state.player.ty);
  if (face) state.facing = face;
  if (isBlocked(nx, ny)) {
    state.path = [];
    return;
  }
  state.anim = { fromX: state.player.tx, fromY: state.player.ty, startAt: state.clock };
  state.player.tx = nx;
  state.player.ty = ny;
  // 走动就收起临时面板与对话，避免"隔空操作"离得老远的店铺/农田。
  panel.hidden = true;
  dialogue.hidden = true;
}

// 邻居也做平滑跟随：指数逼近各自的目标格；同时带上好感度心数供渲染。
function easeNpcs(npcs, dt) {
  const k = 1 - Math.exp(-dt / 130);
  const friends = state.world.friends || {};
  return npcs.map((npc) => {
    const rx = npc.rx ?? npc.tx;
    const ry = npc.ry ?? npc.ty;
    return {
      ...npc,
      rx: rx + (npc.tx - rx) * k,
      ry: ry + (npc.ty - ry) * k,
      hearts: friendHearts(friends[npc.id]?.points),
    };
  });
}

function update(dt) {
  state.clock += dt;
  state.dayMs = (state.dayMs + dt) % DAY_LEN_MS;
  // 邻居沿路巡逻但不穿墙（把 isBlocked 传进去）。
  state.npcs = easeNpcs(stepNpcs(state.npcs, dt, 900, isBlocked), dt);

  // 一步走完就解锁，允许迈下一步。
  if (state.anim && state.clock - state.anim.startAt >= MOVE_MS) state.anim = null;
  state.render = renderPos();

  // 点击（手机点、电脑鼠标点）都换成一次寻路。钓鱼小游戏进行时不接受移动。
  for (const tap of input.consumeTaps()) {
    if (state.fishing) break;
    const cam = cameraFor(state.render.x, state.render.y, window.innerWidth, window.innerHeight);
    const tile = screenToTile(tap.x - cam.x, tap.y - cam.y);
    state.path = findPath(state.player, tile, isBlocked);
  }

  // 没有正在走的动画时才决定下一步：键盘 / 手机滑杆优先于寻路。
  if (!state.anim && !state.fishing) {
    const dir = input.direction() || input.stickDir();
    if (dir) {
      state.path = [];
      commitMove(state.player.tx + dir[0], state.player.ty + dir[1]);
    } else if (state.path.length) {
      const step = state.path.shift();
      commitMove(step.tx, step.ty);
    }
  }

  updateActionHint();
}

function render() {
  const event = getCurrentSeasonalEvent();
  renderFrame(ctx, {
    width: window.innerWidth,
    height: window.innerHeight,
    player: { rx: state.render.x, ry: state.render.y, facing: state.facing },
    npcs: state.npcs,
    world: state.world,
    pet: activeWorldPet(state.world),
    seasonId: event ? event.id : '',
    now: state.clock,
    hour: gameHour(),
    weather: currentWeather(),
    cameraY: CAMERA_Y,
  });
  renderHud();
  renderMinimap();
  if (mapOpen) renderBigMap();
}
function nearestSpot() {
  const { tx, ty } = state.player;
  return SPOTS.find((spot) => isAdjacent(tx, ty, spot.tx, spot.ty)) || null;
}

function nearestPlot(plots) {
  const { tx, ty } = state.player;
  let best = -1;
  let bestDist = Infinity;
  plots.forEach((plot, i) => {
    const dist = Math.abs(plot.tx - tx) + Math.abs(plot.ty - ty);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  });
  return bestDist <= 1 ? best : -1;
}

// 相邻（含脚下）的果树下标，没有就返回 -1。
function nearestOrchard() {
  const { tx, ty } = state.player;
  let best = -1;
  let bestDist = Infinity;
  ORCHARD_TREES.forEach((tree, i) => {
    const dist = Math.abs(tree.tx - tx) + Math.abs(tree.ty - ty);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  });
  return bestDist <= 1 ? best : -1;
}

// 相邻（含脚下）的牧场动物下标，没有就返回 -1。
function nearestAnimal() {
  const { tx, ty } = state.player;
  let best = -1;
  let bestDist = Infinity;
  RANCH_ANIMALS.forEach((beast, i) => {
    const dist = Math.abs(beast.tx - tx) + Math.abs(beast.ty - ty);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  });
  return bestDist <= 1 ? best : -1;
}

// 相邻（含脚下）的蜂箱下标，没有就返回 -1。
function nearestHive() {
  const { tx, ty } = state.player;
  let best = -1;
  let bestDist = Infinity;
  APIARY_HIVES.forEach((hive, i) => {
    const dist = Math.abs(hive.tx - tx) + Math.abs(hive.ty - ty);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  });
  return bestDist <= 1 ? best : -1;
}

function nearestShorePool() {
  const { tx, ty } = state.player;
  let best = -1;
  let bestDist = Infinity;
  SHORE_TIDEPOOLS.forEach((pool, i) => {
    const dist = Math.abs(pool.tx - tx) + Math.abs(pool.ty - ty);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  });
  return bestDist <= 1 ? best : -1;
}

function openPanel(title, buttons) {
  panel.hidden = false;
  panel.innerHTML = '';
  const heading = document.createElement('h3');
  heading.textContent = title;
  panel.appendChild(heading);
  for (const button of buttons) {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = button.label;
    el.addEventListener('click', () => {
      button.run();
      playTone('click');
    });
    panel.appendChild(el);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '关闭';
  close.addEventListener('click', () => {
    panel.hidden = true;
  });
  panel.appendChild(close);
}

// 触屏设备用「行动」按钮，桌面提示按 E。
const isTouch = window.matchMedia('(pointer: coarse)').matches;

// 附近能做的第一件事及其坐标（用于行动提示）。优先级和 interact 保持一致。
function nearbyAction() {
  const i = nearestPlot(FARM_PLOTS);
  if (i >= 0) return { label: '耕种 / 收获', ...FARM_PLOTS[i] };
  const g = nearestPlot(GREENHOUSE_PLOTS);
  if (g >= 0) return { label: '温室', ...GREENHOUSE_PLOTS[g] };
  const tree = nearestOrchard();
  if (tree >= 0) return { label: '果园摘果', ...ORCHARD_TREES[tree] };
  const beast = nearestAnimal();
  if (beast >= 0) return { label: '照料动物', ...RANCH_ANIMALS[beast] };
  const hive = nearestHive();
  if (hive >= 0) return { label: '收取蜂蜜', ...APIARY_HIVES[hive] };
  const pool = nearestShorePool();
  if (pool >= 0) return { label: '湖岸拾贝', ...SHORE_TIDEPOOLS[pool] };
  const spot = nearestSpot();
  if (spot && spot.kind !== 'npc') return { label: spot.name, tx: spot.tx, ty: spot.ty };
  const npc = nearbyNpc(state.npcs, state.player.tx, state.player.ty);
  if (npc) return { label: `和 ${npc.name} 互动`, tx: npc.tx, ty: npc.ty };
  if (spot && spot.kind === 'npc') return { label: spot.name, tx: spot.tx, ty: spot.ty };
  return null;
}

// 从玩家指向目标的简易箭头；同格时不显示。
function directionArrow(action) {
  if (!action || action.tx == null) return '';
  const dx = action.tx - state.player.tx;
  const dy = action.ty - state.player.ty;
  if (dx === 0 && dy === 0) return '';
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? '→' : '←';
  return dy > 0 ? '↓' : '↑';
}

function updateActionHint() {
  if (!actionHint) return;
  if (state.fishing || !panel.hidden || !dialogue.hidden) {
    actionHint.hidden = true;
    return;
  }
  const action = nearbyAction();
  if (!action) {
    actionHint.hidden = true;
    return;
  }
  const arrow = directionArrow(action);
  actionHint.hidden = false;
  actionHint.textContent = `${isTouch ? '点「行动」' : '按 E'}：${arrow ? `${arrow} ` : ''}${action.label}`;
}

function openWish() {
  if (state.world.wishDay === dayKeyToday()) {
    say('今天已经许过愿了，明天再来吧');
    return undefined;
  }
  openPanel('许愿喷泉 ⛲', [
    {
      label: '投一枚硬币许个愿 🌟',
      run: () => { apply(makeWish(state.world, Date.now()), 'coin'); panel.hidden = true; },
    },
  ]);
  return undefined;
}

function openLookout() {
  const days = forecast(Date.now(), 3);
  const labels = ['今天', '明天', '后天'];
  panel.hidden = false;
  panel.innerHTML = '';
  const heading = document.createElement('h3');
  heading.textContent = '风车坡 · 天气瞭望台';
  panel.appendChild(heading);
  days.forEach((d, i) => {
    const row = document.createElement('div');
    row.className = 'ach-row';
    row.innerHTML = `<b>${labels[i] || `${i} 天后`} ${d.icon} ${d.name}</b><small>${d.note}</small>`;
    panel.appendChild(row);
  });
  const tip = document.createElement('div');
  tip.className = 'ach-row';
  tip.innerHTML = '<small>🌱 雨天作物长得更快、还免浇水，可以照着预报安排播种。</small>';
  panel.appendChild(tip);
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '关闭';
  close.addEventListener('click', () => { panel.hidden = true; });
  panel.appendChild(close);
}

// 牧场畜舍：列出四只动物，今天还没照料的可一键收取畜产品。
function openRanch() {
  const day = dayKeyToday();
  const buttons = RANCH_ANIMALS.map((beast, i) => {
    const info = ranchAnimals[beast.animal];
    const ready = (state.world.ranch?.[i]) !== day;
    return {
      label: ready
        ? `${info.icon} ${info.name} — 照料收取 ${info.productIcon}${info.productName}`
        : `${info.icon} ${info.name}（今天已照料）`,
      run: () => { apply(careAnimal(state.world, i, Date.now()), 'harvest'); openRanch(); },
    };
  });
  openPanel('牧场 · 畜舍 🐄', buttons);
}

// 林间蜂场：列出蜂箱，今天还没收的可一键收蜜（偶尔出蜂王浆）。
function openApiary() {
  const day = dayKeyToday();
  const buttons = APIARY_HIVES.map((hive, i) => {
    const ready = (state.world.apiary?.[i]) !== day;
    return {
      label: ready ? `🍯 ${i + 1} 号蜂箱 — 收取蜂蜜` : `🍯 ${i + 1} 号蜂箱（今天已收）`,
      run: () => { apply(collectHoney(state.world, i, Date.now()), 'harvest'); openApiary(); },
    };
  });
  openPanel('林间蜂场 🍯', buttons);
}

// 宠物角：列出可领养的宠物与已领养的跟随状态，抚摸当天一次。
function openPetCorner() {
  const day = dayKeyToday();
  const bond = state.world.pet?.bond || {};
  const active = state.world.pet?.active;
  const buttons = [];
  for (const pet of worldPets) {
    const owned = bond[pet.id] != null;
    if (!owned) {
      buttons.push({
        label: `${pet.icon} 领养 ${pet.name}（${pet.price} 金币）`,
        run: () => { apply(adoptWorldPet(state.world, pet.id), 'coin'); openPetCorner(); },
      });
    } else {
      const isActive = active === pet.id;
      buttons.push({
        label: isActive ? `✅ ${pet.name} 正跟着你（亲密 ${bond[pet.id]}）` : `🐾 让 ${pet.name} 跟随（亲密 ${bond[pet.id]}）`,
        run: () => { apply(setActiveWorldPet(state.world, pet.id), 'click'); openPetCorner(); },
      });
    }
  }
  if (active) {
    buttons.push({
      label: state.world.pet.day === day ? '今天已经陪宠物玩过了' : '💕 抚摸当前宠物（每天一次）',
      run: () => { apply(petWorldPet(state.world, Date.now()), 'harvest'); openPetCorner(); },
    });
    buttons.push({
      label: '让宠物先去旁边玩',
      run: () => { apply(setActiveWorldPet(state.world, null), 'click'); openPetCorner(); },
    });
  }
  openPanel('宠物角 🐾', buttons);
}

function runSpot(spot) {
  if (spot.kind === 'sell') return openStall(spot.name);
  if (spot.kind === 'board') return openBoard(spot.name);
  if (spot.kind === 'forage') return apply(forageForest(state.world, Date.now()), 'harvest');
  if (spot.kind === 'lookout') return openLookout();
  if (spot.kind === 'observatory') {
    const event = getCurrentSeasonalEvent();
    const view = skyViewOf(gameHour(), event?.id || '', currentWeather());
    return say(`🔭 ${view.text}`);
  }
  if (spot.kind === 'fish') return openFishing();
  if (spot.kind === 'mine') return openMine();
  if (spot.kind === 'craft') return openCraft();
  if (spot.kind === 'cook') return openKitchen();
  if (spot.kind === 'cafe') return openCafe();
  if (spot.kind === 'wish') return openWish();
  if (spot.kind === 'ranch') return openRanch();
  if (spot.kind === 'apiary') return openApiary();
  if (spot.kind === 'spring') return apply(soakHotSpring(state.world, Date.now()), 'harvest');
  if (spot.kind === 'picnic') return apply(havePicnic(state.world, Date.now()), 'harvest');
  if (spot.kind === 'quarry') return apply(quarryStone(state.world, Date.now()), 'click');
  if (spot.kind === 'camp') return apply(campByFire(state.world, Date.now(), gameHour()), 'harvest');
  if (spot.kind === 'secret') return apply(forageSecret(state.world, Date.now()), 'harvest');
  if (spot.kind === 'flower') return apply(pickFlower(state.world, Date.now()), 'harvest');
  if (spot.kind === 'pet') return openPetCorner();
  if (spot.kind === 'talk') say('喷泉的水声很安静，广场上什么都不用做。');
  return undefined;
}

function talkTo(npc) {
  const res = talkFriend(state.world, npc.id, Date.now());
  state.world = res.state;
  saveSoon();
  if (res.gained > 0) playTone('coin');
  const hearts = friendHearts(res.points);
  const heartStr = hearts > 0 ? '❤'.repeat(hearts) : '♡';
  const gain = res.gained > 0 ? `（好感 +${res.gained}）` : '';
  dialogue.hidden = false;
  dialogue.textContent = `${npc.avatar} ${npc.name} ${heartStr}${gain}：${dialogueOf(npc.id, Date.now(), res.points)}`;
}

// 邻居互动面板：聊天（每日首次 +5）或送一朵花（每日一朵，喜欢的花好感更多）。
function openNeighbor(npc) {
  const rec = state.world.friends?.[npc.id] || { points: 0, day: '' };
  const hearts = friendHearts(rec.points || 0);
  const heartStr = hearts > 0 ? '❤'.repeat(hearts) : '♡';
  const day = dayKeyToday();
  const buttons = [{
    label: rec.day === day ? '💬 聊聊天（今天已经聊过啦）' : '💬 聊聊天（好感 +5）',
    run: () => { panel.hidden = true; talkTo(npc); },
  }];
  const flowers = describeBag(state.world).filter((item) => item.key.startsWith('flower_'));
  if (friendBondFull(state.world, npc.id)) {
    // 好感已满：直接换成提示，不再摆送花按钮让人白点、误以为花被吞了。
    buttons.push({
      label: `💐 和${npc.name}的好感已经满啦，TA 暂时不收花了`,
      run: () => { panel.hidden = true; say(`${npc.name}的好感已经满啦，花还在背包里，留着或去货摊卖掉吧`); },
    });
  } else {
    for (const item of flowers) {
      const favorite = friendFlowerGifts[npc.id] === item.key;
      const gain = favorite ? GIFT_FAVORITE_BOND : GIFT_BOND;
      const gifted = rec.giftDay === day;
      buttons.push({
        label: `${item.icon} 送一朵${item.name}${favorite ? '（TA 最喜欢）' : ''} — 好感 +${gain}${gifted ? '（今天已送过）' : ''}`,
        run: () => {
          const res = giftFlower(state.world, npc.id, item.key, Date.now());
          apply(res, 'coin');
          if (res.ok && res.milestone) {
            panel.hidden = true;
            showGiftMilestone(npc, res.milestone);
          } else {
            openNeighbor(npc);
          }
        },
      });
    }
    if (!flowers.length) {
      buttons.push({
        label: '🌸 背包里还没有花（去农田旁的花田采几朵吧）',
        run: () => { panel.hidden = true; say('去农田旁的花田采些花，再送给邻居吧'); },
      });
    }
  }
  buttons.push({
    label: '💐 看看送花排行榜',
    run: () => openGiftBoard(),
  });
  openPanel(`${npc.avatar} ${npc.name} ${heartStr}`, buttons);
}

// 送花里程碑弹窗：某位邻居累计收到的花到达阈值时弹一次（里程碑在 sim 里判定）。
function showGiftMilestone(npc, milestone) {
  if (!giftMilestoneOverlay) return;
  if (milestoneTitle) milestoneTitle.textContent = `💐 累计送出 ${milestone} 朵花啦！`;
  const flavor = milestone >= 20
    ? '花海都装进了这一方小镇，大家都把你的名字记在了心里最暖的地方。'
    : milestone >= 10
      ? '小镇的窗台快摆不下了，大家说过年要把这份热闹分给整条街。'
      : milestone >= 5
        ? `花瓶里换上了新水，${npc.name}说你的眼光总是刚刚好。`
        : '这一小束花被好好收着，成了今天最开心的小事。';
  if (milestoneText) milestoneText.textContent = `${npc.avatar} ${npc.name} 刚刚收下了你的花。\n${flavor}`;
  giftMilestoneOverlay.hidden = false;
  panel.hidden = true;
  playTone('harvest');
}

function closeGiftMilestone() {
  if (giftMilestoneOverlay) giftMilestoneOverlay.hidden = true;
}

function interact() {
  // 钓鱼小游戏进行中：行动键 = 收杆。
  if (state.fishing) return lockFishing();
  dialogue.hidden = true;

  // 1) 脚下的农田 / 温室最优先，免得路过的邻居抢了互动。
  const plotIndex = nearestPlot(FARM_PLOTS);
  if (plotIndex >= 0) return openFarm(plotIndex);
  const greenIndex = nearestPlot(GREENHOUSE_PLOTS);
  if (greenIndex >= 0) return openGreenhouse(greenIndex);
  const treeIndex = nearestOrchard();
  if (treeIndex >= 0) return apply(harvestOrchard(state.world, treeIndex, Date.now()), 'harvest');
  const animalIndex = nearestAnimal();
  if (animalIndex >= 0) return apply(careAnimal(state.world, animalIndex, Date.now()), 'harvest');
  const hiveIndex = nearestHive();
  if (hiveIndex >= 0) return apply(collectHoney(state.world, hiveIndex, Date.now()), 'harvest');
  const shoreIndex = nearestShorePool();
  if (shoreIndex >= 0) return apply(collectShoreFind(state.world, shoreIndex, Date.now()), 'harvest');

  // 2) 功能地标（货摊、钓鱼、矿洞……），店门口点先跳过。
  const spot = nearestSpot();
  if (spot && spot.kind !== 'npc') return runSpot(spot);

  // 3) 正在镇上走动的邻居：互动面板（聊天 / 送花）。
  const npc = nearbyNpc(state.npcs, state.player.tx, state.player.ty);
  if (npc) return openNeighbor(npc);

  // 4) 店门口：主人多半在外面逛。
  if (spot && spot.kind === 'npc') {
    const friend = state.npcs.find((n) => n.id === spot.npc);
    say(friend ? `${friend.name}这会儿在镇上走动，去找找` : '门关着');
    return undefined;
  }
  say('附近没有可以做的事');
  return undefined;
}

// ---- 钓鱼小游戏：来回滑动的指针，越靠中心，稀有鱼几率越高 ----
const fishOverlay = document.getElementById('fishingOverlay');
const fishMarker = document.getElementById('fishMarker');

function openFishing() {
  const r = dailyRemaining(state.world, Date.now());
  if (r.fish <= 0 && state.world.coin < 5) {
    say('免费次数用完了，买鱼饵的金币也不够');
    return;
  }
  if (!fishOverlay || !fishMarker) {
    apply(castLine(state.world, Date.now(), 1), 'harvest');
    return;
  }
  fishOverlay.hidden = false;
  const fishing = { pos: 0, dir: 1, last: performance.now(), raf: 0 };
  state.fishing = fishing;
  const step = (t) => {
    if (state.fishing !== fishing) return;
    const dt = Math.min(48, t - fishing.last);
    fishing.last = t;
    fishing.pos += fishing.dir * (dt / 1100);
    if (fishing.pos >= 1) { fishing.pos = 1; fishing.dir = -1; }
    if (fishing.pos <= 0) { fishing.pos = 0; fishing.dir = 1; }
    fishMarker.style.left = `${fishing.pos * 100}%`;
    fishing.raf = requestAnimationFrame(step);
  };
  fishing.raf = requestAnimationFrame(step);
}

function cancelFishing() {
  if (!state.fishing) return;
  cancelAnimationFrame(state.fishing.raf);
  state.fishing = null;
  if (fishOverlay) fishOverlay.hidden = true;
}

function lockFishing() {
  const fishing = state.fishing;
  if (!fishing) return;
  cancelAnimationFrame(fishing.raf);
  state.fishing = null;
  if (fishOverlay) fishOverlay.hidden = true;
  const dist = Math.abs(fishing.pos - 0.5);
  let quality = 1;
  let grade = '';
  if (dist <= 0.06) { quality = 2.8; grade = '完美命中！'; }
  else if (dist <= 0.16) { quality = 1.8; grade = '不错的手感！'; }
  const result = castLine(state.world, Date.now(), quality);
  state.world = result.state;
  if (result.ok) playTone('harvest');
  saveSoon();
  renderHud();
  say(`${grade}${result.message}`);
}
function openFarm(index) {
  const plot = state.world.plots[index];
  const weather = currentWeather();
  const crop = allCrops().find((c) => c.id === plot.cropId);
  if (crop && growthStage(plot, crop, state.clock, weather) >= 4) {
    apply(harvestPlot(state.world, index, state.clock, weather), 'harvest');
    panel.hidden = true;
    return;
  }
  if (crop) {
    const rain = weather.id === 'rainy';
    openPanel(`${crop.icon} ${crop.name}`, [
      {
        label: rain ? '雨天自动浇水，静待成熟' : (plot.watered ? '已经浇过水' : '浇水（收成更好）'),
        run: () => apply(waterPlot(state.world, index)),
      },
    ]);
    return;
  }
  openPanel('播种', seedList().map((c) => ({
    label: `${c.icon} ${c.name}（种子 ${c.seedPrice} 金币）`,
    run: () => apply(plantSeed(state.world, index, c.id, state.clock), 'plant'),
  })));
}

function openGreenhouse(index) {
  const plot = state.world.greenhouse[index];
  const crop = greenhouseCrops.find((c) => c.id === plot.cropId);
  if (crop) {
    apply(harvestGreenhouse(state.world, index, state.clock), 'harvest');
    return;
  }
  openPanel('温室播种', greenhouseCrops.map((c) => ({
    label: `${c.icon} ${c.name}`,
    run: () => apply(plantGreenhouse(state.world, index, c.id, state.clock), 'plant'),
  })));
}

function openBoard(title = '公告栏') {
  const request = boardRequestOf(state.clock);
  const amount = state.world.bag[request.item] || 0;
  openPanel(`${title} · ${request.name}`, [
    {
      label: `${request.icon} ${request.text}（${amount}/${request.count}）`,
      run: () => apply(completeBoardRequest(state.world, state.clock), 'coin'),
    },
  ]);
}

function sellItem(item, amount) {
  const kind = item.sellKind;
  const result = kind === 'crop'
    ? sellCrop(state.world, item.sellId, amount)
    : kind === 'fish'
      ? sellFish(state.world, item.sellId, amount)
      : kind === 'forage'
        ? sellForage(state.world, item.sellId, amount)
        : kind === 'shore'
          ? sellShoreFind(state.world, item.sellId, amount)
          : kind === 'fruit'
            ? sellFruit(state.world, item.sellId, amount)
            : kind === 'ranch'
              ? sellRanch(state.world, item.sellId, amount)
              : kind === 'apiary'
                ? sellHoney(state.world, item.sellId, amount)
                : kind === 'quarry'
                  ? sellQuarry(state.world, item.sellId, amount)
                  : kind === 'flower'
                    ? sellFlower(state.world, item.sellId, amount)
                    : sellOre(state.world, item.sellId, amount);
  apply(result, 'coin');
  openStall(stallTitle); // 卖完按当前摊位标题刷新数量
}

let stallTitle = '货摊';
function openStall(title = '货摊') {
  stallTitle = title;
  const items = describeBag(state.world).filter((item) => item.sell > 0);
  if (!items.length) {
    say('没有可以卖的东西');
    panel.hidden = true;
    return;
  }
  const buttons = [];
  for (const item of items) {
    buttons.push({
      label: `${item.icon} ${item.name}×${item.amount}（每个 ${item.sell}）— 卖 1`,
      run: () => sellItem(item, 1),
    });
    if (item.amount > 1) {
      buttons.push({ label: `↳ 全卖（+${item.sell * item.amount}）`, run: () => sellItem(item, item.amount) });
    }
  }
  openPanel(stallTitle, buttons);
}

function closeMineDungeon() {
  if (mineDungeonOverlay) mineDungeonOverlay.hidden = true;
  mineDungeon = null;
}

function dungeonButton(label, run, disabled = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.disabled = disabled;
  button.addEventListener('click', run);
  return button;
}

function renderMineDungeon() {
  if (!mineDungeon || !mineDungeonGrid) return;
  const floor = mineDungeon.floors[mineDungeon.floor - 1];
  mineDungeonTitle.textContent = `后山矿洞 · 第 ${mineDungeon.floor} 层`;
  mineDungeonInfo.textContent = `随机布局  ·  体力 ${state.world.stamina}  ·  挖矿脉，走楼梯深入或返回`;
  mineDungeonGrid.innerHTML = '';
  mineDungeonGrid.style.gridTemplateColumns = `repeat(${DUNGEON_WIDTH}, 1fr)`;
  for (let y = 0; y < DUNGEON_HEIGHT; y += 1) {
    for (let x = 0; x < DUNGEON_WIDTH; x += 1) {
      const tile = floor[y][x];
      const button = dungeonButton('', () => moveMineDungeon(x, y));
      const tileClass = tile === '#' ? 'wall' : tile;
      button.className = `mine-tile mine-tile-${tileClass}`;
      button.setAttribute('aria-label', tile === '#' ? '岩壁' : '矿洞通道');
      if (mineDungeon.player.x === x && mineDungeon.player.y === y) {
        button.classList.add('mine-tile-player');
        button.textContent = '🧑‍🌾';
      } else if (tile === 'ore') button.textContent = '💎';
      else if (tile === 'up') button.textContent = '🔼';
      else if (tile === 'down') button.textContent = '🔽';
      else if (tile === 'exit') button.textContent = '🚪';
      button.disabled = tile === '#' || Math.abs(x - mineDungeon.player.x) + Math.abs(y - mineDungeon.player.y) > 1;
      mineDungeonGrid.appendChild(button);
    }
  }
  mineDungeonActions.innerHTML = '';
  const current = dungeonTile(mineDungeon);
  if (current === 'ore') mineDungeonActions.appendChild(dungeonButton('⛏️ 挖掘这里的矿脉', mineDungeonDig));
  if (current === 'up') {
    const label = mineDungeon.floor === 1 ? '🔼 离开矿洞' : '🔼 回到上一层';
    mineDungeonActions.appendChild(dungeonButton(label, () => changeMineFloor(-1)));
  }
  if (current === 'down') mineDungeonActions.appendChild(dungeonButton('🔽 下到下一层', () => changeMineFloor(1)));
  if (current === 'exit') mineDungeonActions.appendChild(dungeonButton('🚪 走出矿洞', closeMineDungeon));
  mineDungeonActions.appendChild(dungeonButton('返回矿口', closeMineDungeon));
}

function moveMineDungeon(x, y) {
  if (!mineDungeon || !isDungeonWalkable(mineDungeon, x, y)) return;
  if (Math.abs(x - mineDungeon.player.x) + Math.abs(y - mineDungeon.player.y) > 1) return;
  mineDungeon.player = { x, y };
  renderMineDungeon();
}

function changeMineFloor(delta) {
  if (!mineDungeon) return;
  const next = mineDungeon.floor + delta;
  if (next < 1) {
    closeMineDungeon();
    return;
  }
  mineDungeon.floor = Math.max(1, Math.min(3, next));
  mineDungeon.player = { x: 1, y: 1 };
  renderMineDungeon();
}

function mineDungeonDig() {
  if (!mineDungeon || dungeonTile(mineDungeon) !== 'ore') return;
  const result = digMine(state.world, Date.now());
  if (!result.ok) {
    apply(result, 'click');
    renderMineDungeon();
    return;
  }
  apply(result, 'harvest');
  mineDungeon.floors[mineDungeon.floor - 1][mineDungeon.player.y][mineDungeon.player.x] = '.';
  renderMineDungeon();
}

function openMineDungeon() {
  mineDungeon = createMineDungeon(Date.now() + Math.floor(Math.random() * 100000));
  panel.hidden = true;
  mineDungeonOverlay.hidden = false;
  renderMineDungeon();
}

function openMine() {
  openPanel(`矿洞 · 体力 ${state.world.stamina}`, [
    { label: '🗺️ 进入随机矿洞（3层）', run: openMineDungeon },
    { label: '⛏️ 在入口挖一块', run: () => apply(digMine(state.world, Date.now()), 'click') },
    { label: '🔧 升级镐子', run: () => apply(upgradePick(state.world), 'coin') },
  ]);
}
function openCraft() {
  const job = state.world.crafting;
  if (job && state.clock >= job.readyAt) {
    apply(collectCraft(state.world, state.clock), 'harvest');
    return;
  }
  openPanel(job ? '加工中…' : '加工坊', craftingRecipes.map((recipe) => ({
    label: `${recipe.icon} ${recipe.name}`,
    run: () => apply(startCraft(state.world, recipe.id, state.clock), 'plant'),
  })));
}

function haveIngredients(dish) {
  return dish.requires.every((req) => (state.world.bag[req.item] || 0) >= req.count);
}

function ingredientText(dish) {
  return dish.requires.map((req) => `${itemLabel(req.item)}×${req.count}`).join('、');
}

function openKitchen() {
  openPanel('料理铺', dishes.map((dish) => ({
    label: `${dish.icon} ${dish.name} — 需要 ${ingredientText(dish)}${haveIngredients(dish) ? '（可做）' : '（缺料）'}`,
    run: () => apply(cookDish(state.world, dish.id), 'plant'),
  })));
}

function openCafe() {
  const guests = todaysGuests(Date.now());
  openPanel('今天的客人', guests.map((guest) => {
    const served = state.world.cafeServed.includes(guest.id);
    const dish = guest.dish;
    const haveDish = (state.world.bag[`dish_${dish.id}`] || 0) > 0;
    let label;
    if (served) {
      label = `${guest.icon} ${guest.name}（已接待）`;
    } else if (haveDish) {
      label = `${guest.icon} ${guest.name} 想要 ${dish.icon}${dish.name}（可上菜）`;
    } else {
      label = `${guest.icon} ${guest.name} 想要 ${dish.icon}${dish.name} — 去料理铺做：${ingredientText(dish)}`;
    }
    return { label, run: () => apply(serveGuest(state.world, guest.id, Date.now()), 'coin') };
  }));
}

function openAchievements() {
  const list = achievementsOf(state.world);
  panel.hidden = false;
  panel.innerHTML = '';
  const heading = document.createElement('h3');
  const doneCount = list.filter((a) => a.done).length;
  heading.textContent = `成就（${doneCount}/${list.length}）`;
  panel.appendChild(heading);
  for (const a of list) {
    const row = document.createElement('div');
    row.className = 'ach-row';
    const shown = Math.min(a.value, a.goal);
    row.innerHTML = `<b>${a.done ? '✅' : a.icon} ${a.name}</b><small>${a.desc}（${shown}/${a.goal}）</small>`;
    panel.appendChild(row);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '关闭';
  close.addEventListener('click', () => { panel.hidden = true; });
  panel.appendChild(close);
}

// 送花排行榜：按收到的花数排名，只列收到过花的邻居；头像/名字来自配置，用 textContent 渲染。
function openGiftBoard() {
  const rows = giftLeaderboard(state.world);
  panel.hidden = false;
  panel.innerHTML = '';
  const heading = document.createElement('h3');
  heading.textContent = '送花排行榜 💐';
  panel.appendChild(heading);
  if (!rows.length) {
    const empty = document.createElement('div');
    empty.className = 'ach-row';
    empty.innerHTML = '<b>还没有邻居收到花</b><small>去花田采些花，送给邻居吧</small>';
    panel.appendChild(empty);
  }
  rows.forEach((row, index) => {
    const item = document.createElement('div');
    item.className = 'ach-row';
    const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}.`;
    const title = document.createElement('b');
    title.textContent = `${medal} ${row.avatar} ${row.name} — 收到 ${row.gifts} 朵花`;
    const sub = document.createElement('small');
    sub.textContent = `好感 ${row.points}/100`;
    item.appendChild(title);
    item.appendChild(sub);
    panel.appendChild(item);
  });
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '关闭';
  close.addEventListener('click', () => { panel.hidden = true; });
  panel.appendChild(close);
}

function toggleBag() {
  if (!bagPanel.hidden) {
    bagPanel.hidden = true;
    return;
  }
  const items = describeBag(state.world);
  bagPanel.hidden = false;
  const list = items.length
    ? items.map((item) => `<p>${item.icon} ${item.name} ×${item.amount}</p>`).join('')
    : '<p>背包是空的</p>';
  bagPanel.innerHTML = `${list}<button type="button" id="bagClose">关闭</button>`;
  const close = document.getElementById('bagClose');
  if (close) close.addEventListener('click', () => { bagPanel.hidden = true; });
}

// ---- 帮助 / 新手引导 ----
const helpOverlay = document.getElementById('helpOverlay');
function openHelp() { if (helpOverlay) helpOverlay.hidden = false; }
function closeHelp() { if (helpOverlay) helpOverlay.hidden = true; }

const helpButton = document.getElementById('helpButton');
if (helpButton) helpButton.addEventListener('click', openHelp);
const helpCloseBtn = document.getElementById('helpClose');
if (helpCloseBtn) helpCloseBtn.addEventListener('click', closeHelp);
if (helpOverlay) {
  helpOverlay.addEventListener('pointerdown', (event) => {
    if (event.target === helpOverlay) closeHelp();
  });
}

const achButton = document.getElementById('achButton');
if (achButton) achButton.addEventListener('click', openAchievements);
const giftBoardButton = document.getElementById('giftBoardButton');
if (giftBoardButton) giftBoardButton.addEventListener('click', openGiftBoard);

// ---- 音效开关：静音 → 低 → 中 → 高 四档循环 ----
const soundButton = document.getElementById('soundButton');
const SOUND_LEVELS = [0, 0.3, 0.6, 1];
function cycleSound() {
  const current = isMuted() ? 0 : getVolume();
  let idx = SOUND_LEVELS.findIndex((v) => Math.abs(v - current) < 0.05);
  if (idx < 0) idx = 2;
  const next = SOUND_LEVELS[(idx + 1) % SOUND_LEVELS.length];
  setVolume(next);
  setMuted(next === 0);
  if (soundButton) {
    soundButton.textContent = next === 0 ? '🔇' : next <= 0.3 ? '🔈' : next <= 0.6 ? '🔉' : '🔊';
    soundButton.title = `音效（N）：${next === 0 ? '静音' : `音量 ${Math.round(next * 100)}%`}`;
  }
  playTone('click');
}
if (soundButton) {
  setVolume(getVolume());
  setMuted(isMuted());
  soundButton.textContent = isMuted() || getVolume() <= 0 ? '🔇' : getVolume() <= 0.3 ? '🔈' : getVolume() <= 0.6 ? '🔉' : '🔊';
  soundButton.addEventListener('click', cycleSound);
}

// 点对话框任意处即可收起（手机上没有 Esc）。
dialogue.addEventListener('click', () => { dialogue.hidden = true; });

// 送花里程碑弹窗：按钮或点遮罩关闭。
if (milestoneClose) milestoneClose.addEventListener('click', closeGiftMilestone);
if (giftMilestoneOverlay) {
  giftMilestoneOverlay.addEventListener('pointerdown', (event) => {
    if (event.target === giftMilestoneOverlay) closeGiftMilestone();
  });
}

// 钓鱼小游戏：点浮层任意处收杆。
if (fishOverlay) {
  fishOverlay.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    lockFishing();
  });
}

// 随机矿洞浮层：点遮罩关闭，和钓鱼/帮助浮层保持一致。
if (mineDungeonOverlay) {
  mineDungeonOverlay.addEventListener('pointerdown', (event) => {
    if (event.target === mineDungeonOverlay) closeMineDungeon();
  });
}

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    cancelFishing();
    closeMineDungeon();
    panel.hidden = true;
    dialogue.hidden = true;
    bagPanel.hidden = true;
    closeHelp();
    closeMap();
    closeGiftMilestone();
    return;
  }
  // 矿洞打开时吞掉其余快捷键，避免后台小镇被交互。
  if (mineDungeon) return;
  if (event.key === 'e' || event.key === 'E' || event.key === ' ') {
    event.preventDefault();
    interact();
  }
  if (event.key === 'n' || event.key === 'N') cycleSound();
  if (event.key === 'b' || event.key === 'B') toggleBag();
  if (event.key === 'c' || event.key === 'C') openAchievements();
  if (event.key === 'g' || event.key === 'G') openGiftBoard();
  if (event.key === 'h' || event.key === 'H' || event.key === '?') openHelp();
  if (event.key === 'm' || event.key === 'M') {
    if (mapOpen) closeMap();
    else openMap();
  }
});

document.getElementById('interactButton').addEventListener('click', interact);
document.getElementById('bagButton').addEventListener('click', toggleBag);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveWorld(state.world);
});
window.addEventListener('beforeunload', () => saveWorld(state.world));

// 每天首次进入领登录奖励，并顺带告诉玩家今天的天气。
const bonus = claimDailyBonus(state.world, Date.now());
if (bonus.ok) {
  state.world = bonus.state;
  saveSoon();
  setTimeout(() => say(bonus.message), 400);
}

// 首次进入自动弹一次操作说明。
try {
  if (!localStorage.getItem('world-help-seen')) {
    openHelp();
    localStorage.setItem('world-help-seen', '1');
  }
} catch (error) {
  // 隐私模式下 localStorage 不可用，忽略即可。
}

renderHud();
syncHudHeight();
startLoop(update, render);

