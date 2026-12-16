// 俯视像素小镇渲染
//
// 地面与场景物件全部用整数像素绘制，地图使用正交方格，摄像机跟随玩家。
// 路面、水面按邻居做描边（autotile 式），草地散布花草，画面更精致。

import { TILE_W, TILE_H } from './iso.js';
import { MAP_SIZE, getGround, BUILDINGS, SPOTS, LAMPS, PROPS, ORCHARD_TREES, RANCH_ANIMALS, APIARY_HIVES, SHORE_TIDEPOOLS, FARM_PLOTS, GREENHOUSE_PLOTS } from './map.js';
import { greenhouseCrops } from '../config/greenhouse.js';
import { orchardFruits, ranchAnimals } from '../config/world.js';
import { allCrops, growthStage, orchardReady, ranchReady, apiaryReady, shoreReady } from './sim.js';
import { atlasReady, drawSprite } from './atlas.js';

const COLORS = {
  grass: ['#79b45f', '#84bd69', '#71a957'],
  path: ['#d3b57e', '#dcbf88', '#c7a870'],
  plaza: ['#cfc6a4', '#dbd2ad', '#c4ba96'],
  water: ['#5aa6c4', '#69b3ce', '#4f97b6'],
  sand: ['#e4cd93', '#eed79f', '#d8bd80'],
  farm: ['#8a5c40', '#996749', '#7c5039'],
  greenhouse: ['#cfe8d1', '#dcf0db', '#c2ddc7'],
  pasture: ['#93c96a', '#9fd473', '#88bf60'],
  orchard: ['#a9c873', '#b4d17d', '#9fbd69'],
  picnic: ['#b9d98a', '#c3e194', '#aecd80'],
  quarry: ['#8d8275', '#9c9182', '#7e7468'],
  camp: ['#b58f6a', '#c49a74', '#a8825f'],
  secret: ['#5f6f8a', '#6b7c98', '#53627c'],
  flower: ['#a8d07c', '#b6da88', '#9cc570'],
  observatory: ['#8999a0', '#96a5aa', '#7d8e95'],
  rock: ['#7c8683', '#8e9892', '#6f7a76'],
  forest: ['#3f7548', '#4a8150', '#376a44'],
  wall: ['#586359', '#66705f', '#4c5750'],
};

const SEASON_GRASS = {
  spring_bloom: ['#84c96f', '#90d079', '#79bd66'],
  summer_cool: ['#67ac59', '#73b863', '#5da151'],
  autumn_harvest: ['#a6bb62', '#b3c56f', '#98ad56'],
  winter_feast: ['#cadbcf', '#d6e5da', '#bfd2c6'],
  new_year: ['#b7c98f', '#c2d29a', '#abbd83'],
};

const FLOWERS = ['#f2d06b', '#ef8fb0', '#d7e0f0', '#f0a35a'];

function hash(tx, ty, salt = 0) {
  const value = Math.sin(tx * 127.1 + ty * 311.7 + salt * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function tileCenter(tx, ty) {
  return { x: (tx + 0.5) * TILE_W, y: (ty + 0.5) * TILE_H };
}

const isPath = (tx, ty) => {
  const g = getGround(tx, ty);
  return g === 'path' || g === 'plaza';
};
const isWater = (tx, ty) => getGround(tx, ty) === 'water';
const isSpringWater = (tx, ty) => getGround(tx, ty) === 'springWater';

function tileRect(ctx, x, y, color, inset = 0) {
  ctx.fillStyle = color;
  ctx.fillRect(x + inset, y + inset, TILE_W - inset * 2, TILE_H - inset * 2);
}

// 沿着「和邻居不同」的边描一条内边，autotile 的观感来源。
function drawInnerEdges(ctx, x, y, tx, ty, same, color, w) {
  ctx.fillStyle = color;
  if (!same(tx, ty - 1)) ctx.fillRect(x, y, TILE_W, w);
  if (!same(tx, ty + 1)) ctx.fillRect(x, y + TILE_H - w, TILE_W, w);
  if (!same(tx - 1, ty)) ctx.fillRect(x, y, w, TILE_H);
  if (!same(tx + 1, ty)) ctx.fillRect(x + TILE_W - w, y, w, TILE_H);
}

function drawGrass(ctx, x, y, tx, ty, colors) {
  tileRect(ctx, x, y, colors[(tx * 2 + ty) % colors.length]);
  // 轻微的斑驳，让大片草地不至于死板。
  if (hash(tx, ty, 1) > 0.62) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(x, y, TILE_W, TILE_H);
  }
  const detail = hash(tx, ty);
  if (detail > 0.4) {
    ctx.fillStyle = detail > 0.78 ? '#a6d275' : '#5f9f5a';
    const bx = x + 6 + Math.floor(hash(tx, ty, 2) * 26);
    const by = y + 9 + Math.floor(hash(tx, ty, 3) * 22);
    ctx.fillRect(bx, by, 2, 4);
    ctx.fillRect(bx + 3, by + 1, 2, 3);
  }
  if (detail > 0.88) {
    const petal = FLOWERS[Math.floor(hash(tx, ty, 5) * FLOWERS.length)];
    const fx = x + 10 + Math.floor(hash(tx, ty, 6) * 18);
    const fy = y + 10 + Math.floor(hash(tx, ty, 7) * 18);
    ctx.fillStyle = petal;
    ctx.fillRect(fx, fy - 2, 2, 2);
    ctx.fillRect(fx - 2, fy, 2, 2);
    ctx.fillRect(fx + 2, fy, 2, 2);
    ctx.fillRect(fx, fy + 2, 2, 2);
    ctx.fillStyle = '#fff4c9';
    ctx.fillRect(fx, fy, 2, 2);
  }
}

function drawPath(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.path[(tx + ty) % 3]);
  // 和草地相接的边压深一档，像是被踩出来的路肩。
  drawInnerEdges(ctx, x, y, tx, ty, isPath, 'rgba(150, 116, 70, 0.5)', 3);
  ctx.fillStyle = 'rgba(255, 246, 214, 0.28)';
  ctx.fillRect(x + 3, y + 3, TILE_W - 6, 1);
  ctx.fillStyle = '#b89468';
  const pebbleX = x + 7 + Math.floor(hash(tx, ty, 4) * 24);
  const pebbleY = y + 9 + Math.floor(hash(tx, ty, 5) * 22);
  ctx.fillRect(pebbleX, pebbleY, 3, 2);
  if (hash(tx, ty, 6) > 0.5) ctx.fillRect(x + 26, y + 10 + Math.floor(hash(tx, ty, 7) * 18), 2, 2);
}
function drawPlaza(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.plaza[(tx * 3 + ty) % 3]);
  ctx.strokeStyle = 'rgba(120, 108, 82, 0.3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 2.5, y + 2.5, TILE_W - 5, TILE_H - 5);
  ctx.fillStyle = 'rgba(250, 242, 210, 0.4)';
  ctx.fillRect(x + 4, y + 4, TILE_W - 8, 2);
  ctx.fillRect(x + 4, y + 4, 2, TILE_H - 8);
  if ((tx + ty) % 4 === 0) {
    ctx.fillStyle = '#a79d7c';
    ctx.fillRect(x + 28, y + 27, 3, 3);
  }
}

function drawWater(ctx, x, y, tx, ty, now) {
  tileRect(ctx, x, y, COLORS.water[(tx + ty) % 3]);
  const phase = Math.floor(now / 700 + tx * 2 + ty) % 3;
  ctx.fillStyle = 'rgba(206, 240, 228, 0.5)';
  ctx.fillRect(x + 5 + phase * 5, y + 9 + (ty % 3) * 8, 11, 2);
  ctx.fillRect(x + 23 - phase * 3, y + 26 - (tx % 3) * 4, 8, 1);
  // 岸边泛白的浪花，只画在挨着陆地的一侧。
  drawInnerEdges(ctx, x, y, tx, ty, isWater, 'rgba(224, 245, 240, 0.55)', 3);
  // 偶尔一片睡莲，点缀湖面。
  if (hash(tx, ty, 12) > 0.82 && isWater(tx, ty - 1) && isWater(tx, ty + 1)) {
    const lx = x + 12 + Math.floor(hash(tx, ty, 13) * 12);
    const ly = y + 14 + Math.floor(hash(tx, ty, 14) * 10);
    ctx.fillStyle = '#5aa15a';
    ctx.fillRect(lx, ly, 8, 6);
    ctx.fillStyle = '#6fb56a';
    ctx.fillRect(lx + 1, ly + 1, 3, 2);
    if (hash(tx, ty, 15) > 0.5) {
      ctx.fillStyle = '#f2a6c4';
      ctx.fillRect(lx + 3, ly - 2, 3, 3);
    }
  }
}

function drawSpringWater(ctx, x, y, tx, ty, now) {
  tileRect(ctx, x, y, ['#78b7ad', '#83c2b5', '#6eaa9f'][(tx + ty) % 3]);
  drawInnerEdges(ctx, x, y, tx, ty, isSpringWater, 'rgba(221, 239, 208, 0.75)', 3);
  const phase = Math.floor(now / 620 + tx + ty) % 3;
  ctx.fillStyle = 'rgba(227, 247, 224, 0.55)';
  ctx.fillRect(x + 7 + phase * 5, y + 12 + (ty % 3) * 6, 10, 2);
  ctx.fillRect(x + 22 - phase * 3, y + 29 - (tx % 3) * 4, 7, 2);

  if (isSpringWater(tx, ty - 1) || hash(tx, ty, 82) < 0.48) return;
  const drift = Math.floor(now / 800 + hash(tx, ty, 83) * 5) % 5;
  ctx.fillStyle = `rgba(248, 255, 231, ${0.28 + hash(tx, ty, 84) * 0.22})`;
  ctx.fillRect(x + 9 + drift, y + 4, 2, 5);
  ctx.fillRect(x + 12 + drift, y, 2, 5);
  ctx.fillRect(x + 15 + drift, y - 4, 2, 5);
}

function drawSand(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.sand[(tx + ty) % 3]);
  ctx.fillStyle = 'rgba(154, 126, 74, 0.28)';
  ctx.fillRect(x + 8 + Math.floor(hash(tx, ty, 3) * 20), y + 12, 3, 2);
  ctx.fillRect(x + 12, y + 30 - (tx % 3) * 3, 2, 2);
}

function drawFarm(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.farm[(tx + ty) % 3]);
  ctx.fillStyle = 'rgba(55, 34, 27, 0.35)';
  for (let row = 0; row < 4; row += 1) {
    ctx.fillRect(x + 4, y + 5 + row * 9, TILE_W - 8, 2);
  }
  ctx.fillStyle = 'rgba(214, 162, 104, 0.45)';
  ctx.fillRect(x + 5, y + 7, TILE_W - 10, 2);
}

function drawGreenhouseFloor(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.greenhouse[(tx + ty) % 3]);
  ctx.fillStyle = 'rgba(87, 143, 105, 0.34)';
  ctx.fillRect(x + 2, y + 3, TILE_W - 4, 2);
  ctx.fillRect(x + 2, y + TILE_H - 5, TILE_W - 4, 2);
  ctx.fillRect(x + 3, y + 5, 2, TILE_H - 10);
  ctx.fillRect(x + TILE_W - 5, y + 5, 2, TILE_H - 10);
}

// 牧场草甸：比普通草地更明亮的修剪草皮，带成排的短草纹与偶尔的三叶草。
function drawPasture(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.pasture[(tx * 2 + ty) % 3]);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fillRect(x, y + 12, TILE_W, 2);
  ctx.fillRect(x, y + 28, TILE_W, 2);
  ctx.fillStyle = 'rgba(74, 132, 74, 0.35)';
  for (let i = 0; i < 3; i += 1) {
    const gx = x + 6 + i * 12 + Math.floor(hash(tx, ty, 60 + i) * 4);
    const gy = y + 20 + Math.floor(hash(tx, ty, 63 + i) * 12);
    ctx.fillRect(gx, gy, 2, 4);
    ctx.fillRect(gx + 2, gy + 1, 2, 3);
  }
  if (hash(tx, ty, 66) > 0.82) {
    ctx.fillStyle = '#e7f0c0';
    const cx = x + 12 + Math.floor(hash(tx, ty, 67) * 14);
    const cy = y + 10 + Math.floor(hash(tx, ty, 68) * 16);
    ctx.fillRect(cx, cy, 2, 2);
    ctx.fillRect(cx + 3, cy, 2, 2);
    ctx.fillRect(cx + 1, cy + 3, 2, 2);
  }
}

function drawOrchardFloor(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.orchard[(tx + ty) % COLORS.orchard.length]);
  ctx.fillStyle = 'rgba(94, 113, 56, 0.28)';
  ctx.fillRect(x + 3, y + 8, TILE_W - 6, 2);
  ctx.fillRect(x + 3, y + TILE_H - 10, TILE_W - 6, 2);
  ctx.fillStyle = 'rgba(235, 229, 155, 0.45)';
  if ((tx + ty) % 2 === 0) ctx.fillRect(x + 9, y + 18, 3, 3);
}

// 采石场：碎石坡上散着浅色石屑与凿痕。
function drawQuarryFloor(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.quarry[(tx + ty) % COLORS.quarry.length]);
  const v = hash(tx, ty, 81);
  ctx.fillStyle = 'rgba(224, 216, 200, 0.42)';
  ctx.fillRect(x + 5 + v * 8, y + 8, 5, 3);
  ctx.fillStyle = 'rgba(70, 62, 54, 0.3)';
  ctx.fillRect(x + 18, y + 20 + (v > 0.5 ? 2 : 0), 6, 2);
}

// 营地：踩实的土色地面，带几道篝火边的暖光条纹。
function drawCampFloor(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.camp[(tx + ty) % COLORS.camp.length]);
  ctx.fillStyle = 'rgba(120, 78, 40, 0.22)';
  ctx.fillRect(x + 4, y + 12, TILE_W - 8, 2);
  ctx.fillRect(x + 8, y + 22, TILE_W - 16, 2);
}

// 秘境林间空地：偏蓝的暮色草地，点缀会发光的微光点。
function drawSecretFloor(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.secret[(tx + ty) % COLORS.secret.length]);
  const v = hash(tx, ty, 91);
  ctx.fillStyle = 'rgba(180, 220, 255, 0.35)';
  ctx.fillRect(x + 7 + v * 10, y + 14, 3, 3);
  if (v > 0.5) {
    ctx.fillStyle = 'rgba(255, 238, 170, 0.5)';
    ctx.fillRect(x + 20, y + 7, 2, 2);
  }
}

// 花田：一行行花垄，每格按位置换花色，远看就是一畦一畦的花。
function drawFlowerFloor(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.flower[(tx + ty) % COLORS.flower.length]);
  // 花垄的浅沟
  ctx.fillStyle = 'rgba(78, 107, 60, 0.25)';
  ctx.fillRect(x + 2, y + 14, TILE_W - 4, 2);
  // 每格三丛小花，花色按格子与丛序错开
  for (let i = 0; i < 3; i += 1) {
    const r = hash(tx + i * 3, ty, 31 + i);
    const fx = x + 5 + i * 9 + Math.floor(r * 3);
    const fy = y + 7 + (i % 2) * 10 + Math.floor(hash(tx, ty + i, 41) * 3);
    ctx.fillStyle = '#4f8347';
    ctx.fillRect(fx, fy + 3, 2, 4);
    ctx.fillStyle = FLOWERS[(i + tx + ty) % FLOWERS.length];
    ctx.fillRect(fx - 1, fy, 4, 4);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(fx, fy + 1, 2, 2);
  }
}

// 野餐草坪：比草地更明亮，带一点修剪过的条纹与小花。
function drawPicnicFloor(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.picnic[(tx + ty) % COLORS.picnic.length]);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
  if (ty % 2 === 0) ctx.fillRect(x + 2, y + 6, TILE_W - 4, 9);
  ctx.fillStyle = FLOWERS[Math.floor(hash(tx, ty, 71) * FLOWERS.length)];
  if (hash(tx, ty, 72) > 0.62) ctx.fillRect(x + 8, y + 22, 3, 3);
}

function drawObservatoryFloor(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.observatory[(tx + ty) % 3]);
  ctx.fillStyle = 'rgba(45, 59, 68, 0.42)';
  ctx.fillRect(x + 2, y + 2, TILE_W - 4, 2);
  ctx.fillRect(x + 2, y + TILE_H - 4, TILE_W - 4, 2);
  ctx.fillRect(x + 2, y + 4, 2, TILE_H - 8);
  ctx.fillRect(x + TILE_W - 4, y + 4, 2, TILE_H - 8);
  ctx.fillStyle = 'rgba(228, 237, 226, 0.46)';
  ctx.fillRect(x + 6, y + 7, 9, 2);
  if ((tx + ty) % 3 === 0) {
    ctx.fillStyle = '#d5d6bc';
    ctx.fillRect(x + 27, y + 25, 3, 2);
  }
}

function drawRock(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.rock[(tx + ty) % 3]);
  const ox = 5 + Math.floor(hash(tx, ty, 8) * 13);
  const oy = 7 + Math.floor(hash(tx, ty, 9) * 10);
  ctx.fillStyle = '#9ba49a';
  ctx.fillRect(x + ox, y + oy, 19, 12);
  ctx.fillRect(x + ox + 4, y + oy - 4, 12, 4);
  ctx.fillStyle = '#505d59';
  ctx.fillRect(x + ox + 2, y + oy + 9, 16, 3);
  ctx.fillStyle = '#b2b49a';
  ctx.fillRect(x + ox + 5, y + oy + 2, 5, 2);
}

function drawForestFloor(ctx, x, y, tx, ty) {
  tileRect(ctx, x, y, COLORS.forest[(tx + ty) % 3]);
  ctx.fillStyle = 'rgba(30, 60, 40, 0.35)';
  ctx.fillRect(x + 3, y + 34, TILE_W - 6, 3);
}

// 地面类型 + 坐标 → 图集里的贴图名（草地/农田按位置换个变体）。
function groundSprite(ground, tx, ty) {
  if (ground === 'grass' || ground === 'forest') {
    const r = hash(tx, ty);
    return r > 0.9 ? 'grass2' : r > 0.72 ? 'grass1' : 'grass0';
  }
  if (ground === 'path') return 'path';
  if (ground === 'plaza') return 'plaza';
  if (ground === 'water') return 'water';
  if (ground === 'springWater') return null;
  if (ground === 'sand') return 'sand';
  if (ground === 'farm') return (tx + ty) % 2 ? 'farm0' : 'farm1';
  if (ground === 'greenhouse') return 'green';
  if (ground === 'pasture') return 'pasture';
  if (ground === 'orchard' || ground === 'picnic' || ground === 'quarry' || ground === 'camp' || ground === 'secret' || ground === 'flower') return null;
  if (ground === 'observatory') return 'observatory';
  if (ground === 'rock') return 'rock';
  if (ground === 'wall') return 'wall';
  return 'grass0';
}

function drawTile(ctx, ground, x, y, tx, ty, grass, now) {
  if (atlasReady() && drawSprite(ctx, groundSprite(ground, tx, ty), x, y)) return;
  if (ground === 'grass') drawGrass(ctx, x, y, tx, ty, grass);
  else if (ground === 'path') drawPath(ctx, x, y, tx, ty);
  else if (ground === 'plaza') drawPlaza(ctx, x, y, tx, ty);
  else if (ground === 'water') drawWater(ctx, x, y, tx, ty, now);
  else if (ground === 'springWater') drawSpringWater(ctx, x, y, tx, ty, now);
  else if (ground === 'sand') drawSand(ctx, x, y, tx, ty);
  else if (ground === 'farm') drawFarm(ctx, x, y, tx, ty);
  else if (ground === 'greenhouse') drawGreenhouseFloor(ctx, x, y, tx, ty);
  else if (ground === 'pasture') drawPasture(ctx, x, y, tx, ty);
  else if (ground === 'orchard') drawOrchardFloor(ctx, x, y, tx, ty);
  else if (ground === 'picnic') drawPicnicFloor(ctx, x, y, tx, ty);
  else if (ground === 'quarry') drawQuarryFloor(ctx, x, y, tx, ty);
  else if (ground === 'camp') drawCampFloor(ctx, x, y, tx, ty);
  else if (ground === 'secret') drawSecretFloor(ctx, x, y, tx, ty);
  else if (ground === 'flower') drawFlowerFloor(ctx, x, y, tx, ty);
  else if (ground === 'observatory') drawObservatoryFloor(ctx, x, y, tx, ty);
  else if (ground === 'rock') drawRock(ctx, x, y, tx, ty);
  else if (ground === 'forest') drawForestFloor(ctx, x, y, tx, ty);
  else if (ground === 'wall') drawRock(ctx, x, y, tx, ty);
  else drawGrass(ctx, x, y, tx, ty, grass);
}
function drawTree(ctx, x, y, tx, ty) {
  const v = Math.floor(hash(tx, ty, 10) * 3);
  const sway = Math.floor(hash(tx, ty, 16) * 3) - 1;
  // 落地的软阴影。
  ctx.fillStyle = 'rgba(26, 44, 32, 0.26)';
  ctx.fillRect(x + 9, y + 32, 24, 6);
  ctx.fillRect(x + 12, y + 36, 18, 2);
  // 树干。
  ctx.fillStyle = '#6b4a33';
  ctx.fillRect(x + 17, y + 22, 6, 14);
  ctx.fillStyle = '#553a2a';
  ctx.fillRect(x + 17, y + 22, 2, 14);
  // 分三层叠出圆润的树冠（仍是像素方块，只是层次更多）。
  const dark = ['#2f6b42', '#356f3c', '#2c6047'][v];
  const mid = ['#3f854f', '#458a4a', '#3c7d55'][v];
  const light = ['#5aa564', '#61ab5d', '#57a06a'][v];
  const cx = x + 8 + sway;
  const cy = y + 2;
  ctx.fillStyle = dark;
  ctx.fillRect(cx + 3, cy + 6, 22, 18);
  ctx.fillRect(cx + 7, cy + 2, 14, 24);
  ctx.fillRect(cx, cy + 10, 28, 10);
  ctx.fillStyle = mid;
  ctx.fillRect(cx + 6, cy + 5, 16, 12);
  ctx.fillRect(cx + 2, cy + 11, 10, 7);
  ctx.fillRect(cx + 17, cy + 12, 8, 6);
  ctx.fillStyle = light;
  ctx.fillRect(cx + 8, cy + 4, 8, 5);
  ctx.fillRect(cx + 5, cy + 9, 5, 4);
  if ((tx + ty) % 3 === 0) {
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(cx + 20, cy + 8, 3, 3);
    ctx.fillRect(cx + 6, cy + 18, 3, 3);
  }
}

function drawBuilding(ctx, building, cameraX, cameraY) {
  const x = Math.round(building.tx * TILE_W + cameraX);
  const y = Math.round(building.ty * TILE_H + cameraY);
  const width = building.w * TILE_W;
  const height = building.h * TILE_H;
  const depth = 12;

  ctx.fillStyle = 'rgba(37, 49, 37, 0.25)';
  ctx.fillRect(x + 7, y + 11, width, height + depth);
  ctx.fillStyle = '#594b3d';
  ctx.fillRect(x + 3, y + 4, width - 6, height + depth);
  ctx.fillStyle = building.color;
  ctx.fillRect(x + 6, y + 8, width - 12, height + 2);

  // Facade and doorway face the south edge of the map.
  ctx.fillStyle = building.trim;
  ctx.fillRect(x + 7, y + height - 15, width - 14, 3);
  ctx.fillStyle = '#58453b';
  ctx.fillRect(x + width / 2 - 8, y + height - 18, 16, 20);
  ctx.fillStyle = '#f0c96f';
  ctx.fillRect(x + width / 2 + 3, y + height - 9, 2, 2);
  ctx.fillStyle = '#f4d68f';
  ctx.fillRect(x + 14, y + height - 14, 12, 10);
  ctx.fillRect(x + width - 26, y + height - 14, 12, 10);
  ctx.fillStyle = '#6c8f8a';
  ctx.fillRect(x + 16, y + height - 12, 8, 6);
  ctx.fillRect(x + width - 24, y + height - 12, 8, 6);
  ctx.fillStyle = '#f7e6af';
  ctx.fillRect(x + 19, y + height - 12, 2, 6);
  ctx.fillRect(x + width - 21, y + height - 12, 2, 6);

  // Roof field with clean pixel shingle rows and a bright ridge.
  const roofX = x + 3;
  const roofY = y + 2;
  const roofW = width - 6;
  const roofH = height - 18;
  ctx.fillStyle = building.roof;
  ctx.fillRect(roofX, roofY, roofW, roofH);
  ctx.fillStyle = 'rgba(32, 37, 38, 0.22)';
  ctx.fillRect(roofX, roofY + roofH - 5, roofW, 5);
  for (let row = 0; row < Math.floor(roofH / 10); row += 1) {
    const rowY = roofY + 7 + row * 10;
    ctx.fillStyle = row % 2 ? 'rgba(255, 229, 174, 0.12)' : 'rgba(48, 40, 37, 0.12)';
    ctx.fillRect(roofX + 4, rowY, roofW - 8, 2);
    const offset = row % 2 ? 11 : 24;
    for (let sx = roofX + offset; sx < roofX + roofW; sx += 28) {
      ctx.fillRect(sx, rowY - 2, 2, 7);
    }
  }
  ctx.fillStyle = building.trim;
  ctx.fillRect(roofX + 5, roofY + 5, roofW - 10, 3);
  ctx.fillStyle = 'rgba(38, 37, 35, 0.78)';
  ctx.fillRect(x + 5, y - 18, width - 10, 16);
  ctx.fillStyle = '#fff0ca';
  ctx.font = 'bold 11px Microsoft YaHei, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(building.name, x + width / 2, y - 10, width - 16);
}
function drawPerson(ctx, cx, cy, color, marker, name = '', facing = 'down') {
  const x = Math.round(cx);
  const y = Math.round(cy);
  ctx.fillStyle = 'rgba(27, 43, 35, 0.3)';
  ctx.fillRect(x - 10, y + 10, 20, 5);
  ctx.fillStyle = '#4c463e';
  ctx.fillRect(x - 6, y + 6, 5, 5);
  ctx.fillRect(x + 2, y + 6, 5, 5);
  ctx.fillStyle = '#f0c49a';
  ctx.fillRect(x - 6, y - 11, 12, 14);
  ctx.fillStyle = color;
  ctx.fillRect(x - 10, y - 3, 20, 15);
  ctx.fillStyle = '#fff0c7';
  ctx.fillRect(x - 11, y - 1, 3, 9);
  ctx.fillRect(x + 8, y - 1, 3, 9);
  ctx.fillStyle = '#49372f';
  ctx.fillRect(x - 7, y - 14, 14, 5);
  ctx.fillRect(x - 6, y - 17, 11, 4);
  // 眼睛 / 后脑随朝向变化，让人物"转身"：上=背对（无脸），左右=侧脸，下=正脸。
  if (facing === 'up') {
    ctx.fillStyle = '#49372f';
    ctx.fillRect(x - 6, y - 11, 12, 8);
  } else if (facing === 'left') {
    ctx.fillStyle = '#49372f';
    ctx.fillRect(x + 2, y - 11, 4, 9);
    ctx.fillStyle = '#3d302b';
    ctx.fillRect(x - 5, y - 7, 2, 2);
  } else if (facing === 'right') {
    ctx.fillStyle = '#49372f';
    ctx.fillRect(x - 6, y - 11, 4, 9);
    ctx.fillStyle = '#3d302b';
    ctx.fillRect(x + 3, y - 7, 2, 2);
  } else {
    ctx.fillStyle = '#3d302b';
    ctx.fillRect(x - 3, y - 7, 2, 2);
    ctx.fillRect(x + 3, y - 7, 2, 2);
  }
  if (marker) {
    ctx.font = '12px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(marker, x, y - 23);
  }
  if (name) {
    ctx.font = '10px Microsoft YaHei, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelWidth = Math.max(34, ctx.measureText(name).width + 8);
    ctx.fillStyle = 'rgba(31, 48, 39, 0.78)';
    ctx.fillRect(x - labelWidth / 2, y - 38, labelWidth, 14);
    ctx.fillStyle = '#fff5d9';
    ctx.fillText(name, x, y - 31);
  }
}

// 图集就绪时用 Kenney 的小人贴图；画影子并把贴图脚底对齐格中心。
// 朝左时水平翻转贴图，简单地表现转身（上/下/右用原图）。
function drawActorSprite(ctx, cx, cy, kind, facing = 'down') {
  const x = Math.round(cx);
  const y = Math.round(cy);
  ctx.fillStyle = 'rgba(27, 43, 35, 0.3)';
  ctx.fillRect(x - 10, y + 8, 20, 5);
  const name = kind === 'player' ? 'player' : 'npc';
  if (facing === 'left') {
    ctx.save();
    ctx.translate(x, 0);
    ctx.scale(-1, 1);
    const ok = drawSprite(ctx, name, -20, y - 30, 40);
    ctx.restore();
    return ok;
  }
  return drawSprite(ctx, name, x - 20, y - 30, 40);
}

// 邻居头顶的表情与名牌，和程序化小人共用一套样式。
function drawActorLabel(ctx, cx, cy, marker, name) {
  const x = Math.round(cx);
  const y = Math.round(cy);
  if (marker) {
    ctx.font = '12px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(marker, x, y - 34);
  }
  if (name) {
    ctx.font = '10px Microsoft YaHei, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelWidth = Math.max(34, ctx.measureText(name).width + 8);
    ctx.fillStyle = 'rgba(31, 48, 39, 0.78)';
    ctx.fillRect(x - labelWidth / 2, y - 50, labelWidth, 14);
    ctx.fillStyle = '#fff5d9';
    ctx.fillText(name, x, y - 43);
  }
}

function drawSpot(ctx, spot, x, y, now) {
  if (spot.kind === 'mine') {
    drawMineEntrance(ctx, x, y, now);
    return;
  }
  if (spot.kind === 'fish') {
    drawFishingPier(ctx, x, y, now, spot.name);
    return;
  }
  if (spot.kind === 'picnic') {
    drawPicnicSpot(ctx, x, y, now, spot.name);
    return;
  }
  if (spot.kind === 'quarry') {
    drawQuarrySpot(ctx, x, y, now, spot.name);
    return;
  }
  if (spot.kind === 'camp') {
    drawCampSpot(ctx, x, y, now, spot.name);
    return;
  }
  if (spot.kind === 'secret') {
    drawSecretSpot(ctx, x, y, now, spot.name);
    return;
  }
  if (spot.kind === 'flower') {
    drawFlowerSpot(ctx, x, y, now, spot.name);
    return;
  }
  const pulse = Math.floor(now / 450 + spot.tx + spot.ty) % 2;
  ctx.fillStyle = 'rgba(42, 55, 43, 0.25)';
  ctx.fillRect(x - 12, y + 9, 24, 5);
  ctx.fillStyle = pulse ? '#fff2c3' : '#f5dc9c';
  ctx.fillRect(x - 12, y - 18, 24, 24);
  ctx.fillStyle = '#735b3e';
  ctx.fillRect(x - 12, y - 18, 24, 3);
  ctx.fillRect(x - 12, y + 3, 24, 3);
  ctx.fillRect(x - 12, y - 18, 3, 24);
  ctx.fillRect(x + 9, y - 18, 3, 24);
  ctx.font = '15px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spot.icon, x, y - 6);
  ctx.font = '10px Microsoft YaHei, sans-serif';
  const labelWidth = Math.max(40, ctx.measureText(spot.name).width + 10);
  ctx.fillStyle = 'rgba(39, 54, 44, 0.82)';
  ctx.fillRect(x - labelWidth / 2, y - 35, labelWidth, 13);
  ctx.fillStyle = '#fff7df';
  ctx.fillText(spot.name, x, y - 28);
}

// 地标通用标题牌，供几个新区域复用。
function spotLabel(ctx, x, y, name, icon) {
  ctx.font = '15px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(icon, x, y - 25);
  ctx.font = '10px Microsoft YaHei, sans-serif';
  const w = Math.max(50, ctx.measureText(name).width + 10);
  ctx.fillStyle = 'rgba(39, 54, 44, 0.84)';
  ctx.fillRect(x - w / 2, y - 41, w, 14);
  ctx.fillStyle = '#fff7df';
  ctx.fillText(name, x, y - 34);
}

// 采石场：凿开的岩面与靠在一旁的镐子。
function drawQuarrySpot(ctx, x, y, now, name) {
  const pulse = Math.floor(now / 620) % 2;
  ctx.fillStyle = 'rgba(40, 38, 34, 0.32)';
  ctx.fillRect(x - 20, y + 9, 40, 5);
  ctx.fillStyle = '#6f6a61';
  ctx.fillRect(x - 17, y - 12, 34, 22);
  ctx.fillStyle = '#9a9285';
  ctx.fillRect(x - 13, y - 15, 26, 5);
  ctx.fillStyle = '#514c46';
  ctx.fillRect(x - 10, y - 4, 7, 8);
  ctx.fillRect(x + 3, y + 1, 8, 5);
  ctx.fillStyle = pulse ? '#e8d6a8' : '#cbb98e';
  ctx.fillRect(x - 2, y - 7, 4, 4);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(x + 13, y - 13, 2, 18);
  ctx.fillStyle = '#bfc4c2';
  ctx.fillRect(x + 9, y - 14, 9, 3);
  spotLabel(ctx, x, y, name, '🪨');
}

// 溪畔营地：帐篷旁一堆会跳动的篝火，夜里更亮。
function drawCampSpot(ctx, x, y, now, name) {
  const t = now / 150;
  const flicker = Math.floor(t) % 3;
  ctx.fillStyle = 'rgba(40, 38, 34, 0.34)';
  ctx.fillRect(x - 19, y + 9, 38, 5);
  // 帐篷
  ctx.fillStyle = '#c9744f';
  ctx.beginPath();
  ctx.moveTo(x - 17, y + 8);
  ctx.lineTo(x - 6, y - 14);
  ctx.lineTo(x + 3, y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7d4531';
  ctx.beginPath();
  ctx.moveTo(x - 6, y - 14);
  ctx.lineTo(x - 1, y + 8);
  ctx.lineTo(x + 3, y + 8);
  ctx.closePath();
  ctx.fill();
  // 柴堆
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(x + 6, y + 3, 11, 3);
  ctx.fillRect(x + 8, y + 6, 11, 3);
  // 火焰
  ctx.fillStyle = '#e8663c';
  ctx.fillRect(x + 8, y - 3 - flicker, 7, 9 + flicker);
  ctx.fillStyle = '#ffc95f';
  ctx.fillRect(x + 10, y - 1 - flicker, 3, 6);
  // 暖光晕
  ctx.fillStyle = 'rgba(255, 190, 90, 0.16)';
  ctx.beginPath();
  ctx.arc(x + 11, y + 2, 13 + flicker, 0, Math.PI * 2);
  ctx.fill();
  spotLabel(ctx, x, y, name, '🏕️');
}

// 林间秘境：一小片发光的蘑菇圈与漂浮光点。
function drawSecretSpot(ctx, x, y, now, name) {
  const glow = Math.floor(now / 380 + 3) % 2;
  ctx.fillStyle = 'rgba(30, 38, 60, 0.34)';
  ctx.fillRect(x - 18, y + 9, 36, 5);
  ctx.fillStyle = '#6fbfae';
  ctx.fillRect(x - 11, y + 3, 9, 6);
  ctx.fillStyle = '#a7e2d4';
  ctx.fillRect(x - 12, y, 11, 4);
  ctx.fillStyle = '#c98fd0';
  ctx.fillRect(x + 3, y + 1, 8, 8);
  ctx.fillStyle = '#e7b7e8';
  ctx.fillRect(x + 2, y - 2, 10, 4);
  ctx.fillStyle = glow ? '#fff3a8' : '#cfe8ff';
  ctx.fillRect(x - 3, y - 9, 3, 3);
  ctx.fillRect(x + 14, y - 5, 2, 2);
  spotLabel(ctx, x, y, name, '✨');
}

// 花田：一束扎好的花和洒在周围的小花瓣，随风轻轻摆动。
function drawFlowerSpot(ctx, x, y, now, name) {
  const sway = Math.round(Math.sin(now / 600) * 1.5);
  ctx.fillStyle = 'rgba(60, 74, 44, 0.26)';
  ctx.fillRect(x - 16, y + 9, 32, 5);
  // 花束的茎与包扎
  ctx.fillStyle = '#4f8347';
  ctx.fillRect(x - 6 + sway, y - 6, 2, 12);
  ctx.fillRect(x, y - 8, 2, 14);
  ctx.fillRect(x + 6 + sway, y - 6, 2, 12);
  ctx.fillStyle = '#e0b878';
  ctx.fillRect(x - 6, y + 2, 13, 4);
  // 三朵花
  const blooms = [
    [-6 + sway, y - 10, '#ef8fb0'],
    [0, y - 13, '#f2d06b'],
    [6 + sway, y - 10, '#d7a6ef'],
  ];
  for (const [bx, by, color] of blooms) {
    ctx.fillStyle = color;
    ctx.fillRect(bx - 3, by - 2, 6, 5);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(bx - 1, by, 2, 2);
  }
  // 飘落的小花瓣
  for (let i = 0; i < 3; i += 1) {
    const t = now / 900 + i * 2.1;
    ctx.fillStyle = FLOWERS[(i + 1) % FLOWERS.length];
    ctx.fillRect(x + Math.round(Math.cos(t) * 17), y + Math.round(Math.sin(t * 1.4) * 6) - 4, 2, 2);
  }
  spotLabel(ctx, x, y, name, '🌼');
}

function drawPicnicSpot(ctx, x, y, now, name) {
  const pulse = Math.floor(now / 520) % 2;
  ctx.fillStyle = 'rgba(42, 55, 43, 0.22)';
  ctx.fillRect(x - 17, y + 9, 34, 5);
  // 一张红白格野餐布上摆着篮子与热茶。
  drawPicnicMat(ctx, x - 2, y);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(x + 5, y - 5, 8, 6);
  ctx.fillStyle = '#6f4526';
  ctx.fillRect(x + 6, y - 8, 6, 3);
  ctx.fillStyle = pulse ? '#f7d77e' : '#e8bd63';
  ctx.fillRect(x - 8, y - 5, 4, 4);
  ctx.font = '15px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🧺', x, y - 24);
  ctx.font = '10px Microsoft YaHei, sans-serif';
  const labelWidth = Math.max(52, ctx.measureText(name).width + 10);
  ctx.fillStyle = 'rgba(39, 54, 44, 0.84)';
  ctx.fillRect(x - labelWidth / 2, y - 40, labelWidth, 14);
  ctx.fillStyle = '#fff7df';
  ctx.fillText(name, x, y - 33);
}

function drawFishingPier(ctx, x, y, now, name) {
  const pulse = Math.floor(now / 520) % 2;
  ctx.fillStyle = 'rgba(30, 42, 38, 0.3)';
  ctx.fillRect(x - 20, y + 9, 40, 5);
  ctx.fillStyle = '#8b5a38';
  ctx.fillRect(x - 18, y - 17, 36, 25);
  ctx.fillStyle = '#b77a48';
  ctx.fillRect(x - 15, y - 14, 30, 4);
  ctx.fillRect(x - 15, y - 5, 30, 4);
  ctx.fillStyle = '#67432d';
  ctx.fillRect(x - 18, y - 17, 4, 25);
  ctx.fillRect(x + 14, y - 17, 4, 25);
  ctx.strokeStyle = '#d6c08a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 8, y - 14);
  ctx.lineTo(x + 16, y - 27);
  ctx.lineTo(x + 22, y - 29);
  ctx.stroke();
  ctx.fillStyle = pulse ? '#f7db78' : '#eabf5e';
  ctx.fillRect(x + 20, y - 30, 4, 4);
  ctx.font = '10px Microsoft YaHei, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const labelWidth = Math.max(56, ctx.measureText(name).width + 10);
  ctx.fillStyle = 'rgba(39, 54, 44, 0.84)';
  ctx.fillRect(x - labelWidth / 2, y - 45, labelWidth, 14);
  ctx.fillStyle = '#fff7df';
  ctx.fillText(name, x, y - 38);
}

function drawMineEntrance(ctx, x, y, now) {
  const pulse = Math.floor(now / 500) % 2;
  ctx.fillStyle = 'rgba(30, 36, 34, 0.34)';
  ctx.fillRect(x - 22, y + 10, 44, 6);
  ctx.fillStyle = '#4d5554';
  ctx.fillRect(x - 22, y - 26, 44, 34);
  ctx.fillStyle = '#707773';
  ctx.fillRect(x - 17, y - 22, 34, 5);
  ctx.fillStyle = '#26302f';
  ctx.fillRect(x - 14, y - 17, 28, 25);
  ctx.fillStyle = '#111a1b';
  ctx.fillRect(x - 9, y - 11, 18, 19);
  ctx.fillStyle = pulse ? '#e8b85d' : '#c39145';
  ctx.fillRect(x - 4, y - 4, 8, 6);
  ctx.fillStyle = '#d5a95e';
  ctx.fillRect(x - 25, y - 23, 4, 18);
  ctx.fillRect(x + 21, y - 23, 4, 18);
  ctx.font = '16px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⛏️', x, y - 35);
  ctx.font = '10px Microsoft YaHei, sans-serif';
  const label = '后山矿洞';
  const labelWidth = 56;
  ctx.fillStyle = 'rgba(39, 54, 44, 0.86)';
  ctx.fillRect(x - labelWidth / 2, y - 51, labelWidth, 14);
  ctx.fillStyle = '#fff7df';
  ctx.fillText(label, x, y - 44);
}

function drawCrop(ctx, cx, cy, stage, icon, watered = false) {  if (stage <= 0) return;
  const x = Math.round(cx);
  const y = Math.round(cy);
  ctx.fillStyle = 'rgba(34, 43, 31, 0.26)';
  ctx.fillRect(x - 11, y + 8, 22, 4);
  if (watered) {
    ctx.fillStyle = '#72b7bf';
    ctx.fillRect(x + 10, y + 8, 5, 3);
  }
  ctx.fillStyle = '#356e44';
  const size = stage === 1 ? 5 : stage === 2 ? 8 : stage === 3 ? 11 : 13;
  ctx.fillRect(x - 2, y - size + 7, 4, size);
  if (stage >= 2) {
    ctx.fillRect(x - 8, y - size + 8, 7, 4);
    ctx.fillRect(x + 2, y - size + 3, 7, 4);
  }
  if (stage >= 3) {
    ctx.fillStyle = '#5c9a52';
    ctx.fillRect(x - 11, y - 6, 7, 4);
    ctx.fillRect(x + 4, y - 10, 8, 4);
  }
  if (stage === 4) {
    ctx.fillStyle = '#f1c953';
    ctx.fillRect(x - 3, y - size - 3, 6, 6);
    ctx.font = '13px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, x, y - size - 7);
  }
}
// 邻居头顶的小红心，好感越高越多（最多 5 颗）。
function drawHearts(ctx, cx, cy, hearts) {
  const n = Math.max(0, Math.min(5, hearts));
  if (!n) return;
  const x = Math.round(cx);
  const y = Math.round(cy) - 56;
  ctx.font = '9px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ff5a7a';
  ctx.fillText('❤'.repeat(n), x, y);
}

// 地图装饰物：都以格中心 (cx, cy) 为基准画一小段像素，先垫一层落地阴影。
function propShadow(ctx, x, y, w) {
  ctx.fillStyle = 'rgba(30, 42, 32, 0.22)';
  ctx.fillRect(x - w / 2, y + 8, w, 4);
}

// 野餐垫：红白格子的方布，四角压着一小块，放在草坪上休息用。
// 跟随玩家的小宠物：一只会随走动轻轻跳动的像素小动物。
function drawWorldPet(ctx, x, y, pet, now, facing = 'down') {
  const bob = Math.round(Math.sin(now / 220) * 2);
  const py = y + bob;
  ctx.fillStyle = 'rgba(30, 40, 32, 0.24)';
  ctx.fillRect(x - 8, y + 10, 16, 4);
  // 身体与头
  ctx.fillStyle = pet.color;
  ctx.fillRect(x - 7, py - 4, 14, 12);
  ctx.fillRect(x - 5, py - 11, 10, 9);
  // 耳朵（按宠物种类换形状）
  ctx.fillStyle = pet.color;
  if (pet.id === 'bunny') {
    ctx.fillRect(x - 5, py - 18, 3, 8);
    ctx.fillRect(x + 2, py - 18, 3, 8);
  } else if (pet.id === 'cat') {
    ctx.fillRect(x - 6, py - 14, 3, 4);
    ctx.fillRect(x + 3, py - 14, 3, 4);
  } else {
    ctx.fillRect(x - 6, py - 14, 4, 4);
    ctx.fillRect(x + 2, py - 14, 4, 4);
  }
  // 眼睛朝移动方向偏一点
  const ex = facing === 'left' ? x - 3 : facing === 'right' ? x + 2 : x - 1;
  ctx.fillStyle = '#2b2420';
  ctx.fillRect(ex, py - 8, 2, 2);
  ctx.fillRect(ex + 4, py - 8, 2, 2);
  ctx.fillStyle = '#3a2b24';
  ctx.fillRect(x - 1, py - 5, 2, 2);
  // 亲密高时头顶冒一颗心
  if (pet.bond >= 50 && Math.floor(now / 700) % 2 === 0) {
    ctx.fillStyle = '#ef8fa8';
    ctx.fillRect(x - 4, py - 24, 3, 3);
    ctx.fillRect(x + 1, py - 24, 3, 3);
    ctx.fillRect(x - 2, py - 21, 3, 3);
  }
}

function drawPicnicMat(ctx, x, y) {
  propShadow(ctx, x, y, 26);
  ctx.fillStyle = '#f4e7c8';
  ctx.fillRect(x - 13, y - 8, 26, 18);
  ctx.fillStyle = '#c9635a';
  for (let i = 0; i < 5; i += 1) {
    if (i % 2 === 0) ctx.fillRect(x - 13 + i * 6, y - 8, 3, 18);
    ctx.fillRect(x - 13, y - 8 + i * 4, 26, i % 2 === 0 ? 2 : 1);
  }
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(x + 6, y - 4, 6, 5);
  ctx.fillStyle = '#e8c15c';
  ctx.fillRect(x + 7, y - 5, 4, 2);
}

// 遮阳伞：一根立杆撑起彩条纹伞面，给野餐的人遮阴。
function drawParasol(ctx, x, y) {
  propShadow(ctx, x, y, 30);
  ctx.fillStyle = '#8a6a45';
  ctx.fillRect(x - 1, y - 14, 3, 20);
  ctx.fillStyle = '#d96b62';
  ctx.fillRect(x - 14, y - 18, 28, 5);
  ctx.fillStyle = '#f3e3c0';
  ctx.fillRect(x - 9, y - 22, 18, 4);
  ctx.fillStyle = '#e8c15c';
  ctx.fillRect(x - 4, y - 25, 8, 3);
}

function drawBench(ctx, x, y) {
  propShadow(ctx, x, y, 26);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(x - 12, y - 2, 24, 5);
  ctx.fillStyle = '#a06c40';
  ctx.fillRect(x - 12, y - 2, 24, 2);
  ctx.fillStyle = '#6f4526';
  ctx.fillRect(x - 12, y - 9, 24, 3);
  ctx.fillRect(x - 11, y + 3, 3, 6);
  ctx.fillRect(x + 8, y + 3, 3, 6);
}

function drawFlowerbed(ctx, x, y, tx, ty) {
  propShadow(ctx, x, y, 24);
  ctx.fillStyle = '#5a3c28';
  ctx.fillRect(x - 12, y - 2, 24, 9);
  ctx.fillStyle = '#3f7d43';
  ctx.fillRect(x - 12, y - 4, 24, 3);
  for (let i = 0; i < 5; i += 1) {
    const fx = x - 9 + i * 5;
    const fy = y + 1 + ((i % 2) ? 2 : 0);
    ctx.fillStyle = FLOWERS[Math.floor(hash(tx + i, ty, 50) * FLOWERS.length)];
    ctx.fillRect(fx, fy - 4, 3, 3);
    ctx.fillStyle = '#fff4c9';
    ctx.fillRect(fx + 1, fy - 3, 1, 1);
  }
}

function drawShrub(ctx, x, y, tx, ty) {
  propShadow(ctx, x, y, 20);
  ctx.fillStyle = '#2f6b42';
  ctx.fillRect(x - 9, y - 6, 18, 12);
  ctx.fillStyle = '#3f854f';
  ctx.fillRect(x - 7, y - 9, 12, 8);
  ctx.fillStyle = '#5aa564';
  ctx.fillRect(x - 4, y - 8, 6, 4);
  if ((tx + ty) % 2 === 0) {
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(x + 2, y - 2, 2, 2);
    ctx.fillStyle = '#ef8fb0';
    ctx.fillRect(x - 6, y, 2, 2);
  }
}

function drawBarrel(ctx, x, y) {
  propShadow(ctx, x, y, 16);
  ctx.fillStyle = '#9a6b3c';
  ctx.fillRect(x - 7, y - 12, 14, 18);
  ctx.fillStyle = '#7c5330';
  ctx.fillRect(x - 7, y - 12, 3, 18);
  ctx.fillStyle = '#c9a15e';
  ctx.fillRect(x - 5, y - 12, 8, 18);
  ctx.fillStyle = '#5e3f24';
  ctx.fillRect(x - 7, y - 8, 14, 2);
  ctx.fillRect(x - 7, y + 2, 14, 2);
  ctx.fillStyle = '#b98a4f';
  ctx.fillRect(x - 6, y - 12, 12, 2);
}

function drawCrate(ctx, x, y) {
  propShadow(ctx, x, y, 18);
  ctx.fillStyle = '#b98a54';
  ctx.fillRect(x - 8, y - 10, 16, 16);
  ctx.fillStyle = '#8a6238';
  ctx.fillRect(x - 8, y - 10, 16, 2);
  ctx.fillRect(x - 8, y + 4, 16, 2);
  ctx.fillRect(x - 8, y - 10, 2, 16);
  ctx.fillRect(x + 6, y - 10, 2, 16);
  ctx.strokeStyle = '#8a6238';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - 7, y - 9); ctx.lineTo(x + 7, y + 5);
  ctx.moveTo(x + 7, y - 9); ctx.lineTo(x - 7, y + 5);
  ctx.stroke();
}

function drawSignpost(ctx, x, y) {
  propShadow(ctx, x, y, 12);
  ctx.fillStyle = '#6f4a2c';
  ctx.fillRect(x - 2, y - 16, 4, 22);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(x - 2, y - 16, 2, 22);
  ctx.fillStyle = '#c79a5b';
  ctx.fillRect(x - 11, y - 15, 14, 5);
  ctx.fillRect(x - 3, y - 8, 13, 5);
  ctx.fillStyle = '#7c5330';
  ctx.fillRect(x - 11, y - 15, 14, 1);
  ctx.fillRect(x - 3, y - 8, 13, 1);
}

function drawPot(ctx, x, y) {
  propShadow(ctx, x, y, 14);
  ctx.fillStyle = '#3f854f';
  ctx.fillRect(x - 5, y - 10, 10, 6);
  ctx.fillStyle = '#5aa564';
  ctx.fillRect(x - 3, y - 12, 5, 4);
  ctx.fillStyle = '#ef8fb0';
  ctx.fillRect(x - 4, y - 11, 2, 2);
  ctx.fillStyle = '#f2d06b';
  ctx.fillRect(x + 1, y - 9, 2, 2);
  ctx.fillStyle = '#b5613a';
  ctx.fillRect(x - 6, y - 4, 12, 8);
  ctx.fillStyle = '#c9784c';
  ctx.fillRect(x - 6, y - 4, 12, 2);
}

function drawScarecrow(ctx, x, y) {
  propShadow(ctx, x, y, 16);
  ctx.fillStyle = '#7c5330';
  ctx.fillRect(x - 1, y - 18, 3, 24);
  ctx.fillRect(x - 9, y - 10, 18, 3);
  ctx.fillStyle = '#d9c07a';
  ctx.fillRect(x - 6, y - 16, 12, 10);
  ctx.fillStyle = '#b79a52';
  ctx.fillRect(x - 6, y - 7, 12, 4);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(x - 7, y - 18, 14, 3);
  ctx.fillRect(x - 4, y - 22, 8, 5);
  ctx.fillStyle = '#3d302b';
  ctx.fillRect(x - 3, y - 14, 2, 2);
  ctx.fillRect(x + 2, y - 14, 2, 2);
}

function drawTelescope(ctx, x, y) {
  propShadow(ctx, x, y, 22);
  ctx.fillStyle = '#4d5960';
  ctx.fillRect(x - 2, y - 1, 4, 13);
  ctx.fillRect(x - 9, y + 9, 18, 3);
  ctx.fillRect(x - 7, y + 2, 3, 9);
  ctx.fillRect(x + 4, y + 2, 3, 9);
  ctx.fillStyle = '#9ba8a8';
  ctx.fillRect(x - 8, y - 15, 17, 6);
  ctx.fillRect(x + 5, y - 17, 5, 10);
  ctx.fillStyle = '#d1b86c';
  ctx.fillRect(x - 8, y - 15, 3, 6);
  ctx.fillStyle = '#496d7a';
  ctx.fillRect(x + 7, y - 15, 2, 6);
}

function drawProp(ctx, prop, x, y) {
  switch (prop.type) {
    case 'bench': return drawBench(ctx, x, y);
    case 'flowerbed': return drawFlowerbed(ctx, x, y, prop.tx, prop.ty);
    case 'shrub': return drawShrub(ctx, x, y, prop.tx, prop.ty);
    case 'barrel': return drawBarrel(ctx, x, y);
    case 'crate': return drawCrate(ctx, x, y);
    case 'signpost': return drawSignpost(ctx, x, y);
    case 'pot': return drawPot(ctx, x, y);
    case 'scarecrow': return drawScarecrow(ctx, x, y);
    case 'fence': return drawFence(ctx, x, y);
    case 'haystack': return drawHaystack(ctx, x, y);
    case 'telescope': return drawTelescope(ctx, x, y);
    case 'picnicMat': return drawPicnicMat(ctx, x, y);
    case 'parasol': return drawParasol(ctx, x, y);
    default: return undefined;
  }
}

// 牧场木栅栏：两根立柱夹两道横木，纯装饰。
function drawFence(ctx, x, y) {
  propShadow(ctx, x, y, 26);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(x - 12, y - 12, 3, 18);
  ctx.fillRect(x + 9, y - 12, 3, 18);
  ctx.fillStyle = '#a06c40';
  ctx.fillRect(x - 12, y - 12, 3, 3);
  ctx.fillRect(x + 9, y - 12, 3, 3);
  ctx.fillStyle = '#9a6b3c';
  ctx.fillRect(x - 12, y - 8, 24, 3);
  ctx.fillRect(x - 12, y - 1, 24, 3);
}

// 干草堆：金黄的圆润草垛，牧场里的饲料。
function drawHaystack(ctx, x, y) {
  propShadow(ctx, x, y, 24);
  ctx.fillStyle = '#d9b45a';
  ctx.fillRect(x - 11, y - 4, 22, 10);
  ctx.fillRect(x - 8, y - 9, 16, 6);
  ctx.fillRect(x - 4, y - 13, 8, 5);
  ctx.fillStyle = '#e9cd77';
  ctx.fillRect(x - 8, y - 3, 16, 3);
  ctx.fillStyle = '#b78f3f';
  ctx.fillRect(x - 11, y + 3, 22, 3);
  ctx.fillStyle = 'rgba(120, 90, 40, 0.35)';
  ctx.fillRect(x - 6, y - 8, 2, 12);
  ctx.fillRect(x + 3, y - 6, 2, 10);
}

// 装饰路灯：白天是灰蓝灯柱，夜里灯头亮起暖黄（灯光的光晕另在夜间光层叠加）。
function drawLamp(ctx, cx, cy, lit) {
  const x = Math.round(cx);
  const y = Math.round(cy);
  ctx.fillStyle = 'rgba(30, 40, 34, 0.22)';
  ctx.fillRect(x - 4, y + 8, 10, 4);
  ctx.fillStyle = '#4a5560';
  ctx.fillRect(x - 2, y - 18, 4, 26);
  ctx.fillStyle = '#5c6874';
  ctx.fillRect(x - 2, y - 18, 2, 26);
  ctx.fillStyle = '#3c4650';
  ctx.fillRect(x - 4, y - 26, 8, 3);
  ctx.fillStyle = lit ? '#ffe6a0' : '#8a94a0';
  ctx.fillRect(x - 5, y - 24, 10, 8);
  ctx.fillStyle = lit ? '#fff6d5' : '#aab4c0';
  ctx.fillRect(x - 3, y - 22, 6, 4);
}

// 夜晚：店铺窗口透出的暖黄灯光（在夜色滤镜之上用叠加混合绘制）。
function drawWindowGlow(ctx, building, cameraX, cameraY, amt) {
  const x = Math.round(building.tx * TILE_W + cameraX);
  const y = Math.round(building.ty * TILE_H + cameraY);
  const width = building.w * TILE_W;
  const height = building.h * TILE_H;
  ctx.fillStyle = `rgba(255, 210, 120, ${0.55 * amt})`;
  ctx.fillRect(x + 14, y + height - 14, 12, 10);
  ctx.fillRect(x + width - 26, y + height - 14, 12, 10);
  ctx.fillStyle = `rgba(255, 226, 150, ${0.3 * amt})`;
  ctx.fillRect(x + width / 2 - 6, y + height - 16, 12, 16);
}

// 灯柱下的暖色光池。
function drawLampGlow(ctx, cx, cy, amt) {
  const px = cx;
  const py = cy - 20;
  const r = 36;
  const grad = ctx.createRadialGradient(px, py, 2, px, py, r);
  grad.addColorStop(0, `rgba(255, 224, 150, ${0.5 * amt})`);
  grad.addColorStop(1, 'rgba(255, 224, 150, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(px - r, py - r, r * 2, r * 2);
}

// 萤火林里飘动的萤火，夜色越浓越亮。
function drawFireflies(ctx, tx, ty, x, y, t, amt) {
  const base = hash(tx, ty, 20);
  if (base < 0.55) return;
  const count = base > 0.85 ? 3 : base > 0.7 ? 2 : 1;
  for (let i = 0; i < count; i += 1) {
    const ph = hash(tx, ty, 21 + i);
    const twinkle = 0.4 + 0.6 * Math.sin(t / 600 + ph * 6.283);
    if (twinkle <= 0) continue;
    const fx = x + 6 + hash(tx, ty, 30 + i) * 28 + Math.sin(t / 900 + ph * 6.283) * 4;
    const fy = y + 6 + hash(tx, ty, 40 + i) * 26 + Math.cos(t / 1100 + ph * 6.283) * 4;
    const alpha = amt * twinkle;
    ctx.fillStyle = `rgba(198, 240, 120, ${0.3 * alpha})`;
    ctx.fillRect(Math.round(fx) - 1, Math.round(fy) - 1, 4, 4);
    ctx.fillStyle = `rgba(230, 255, 150, ${0.9 * alpha})`;
    ctx.fillRect(Math.round(fx), Math.round(fy), 2, 2);
  }
}

const FRUIT_DOT = {
  apple: '#e8523f', pear: '#c6d75a', orange: '#f0972f', peach: '#f2a6b8', cherry: '#c0324b',
};

// 果园的果树：结果时挂满彩色果子并在顶上标一个果子图标，摘过后只剩树冠。
function drawFruitTree(ctx, cx, cy, tx, ty, fruitKey, ready) {
  const x = Math.round(cx) - 20;
  const y = Math.round(cy) - 26;
  ctx.fillStyle = 'rgba(26, 44, 32, 0.24)';
  ctx.fillRect(x + 10, y + 32, 22, 6);
  ctx.fillRect(x + 13, y + 36, 16, 2);
  ctx.fillStyle = '#6b4a33';
  ctx.fillRect(x + 17, y + 24, 6, 14);
  ctx.fillStyle = '#553a2a';
  ctx.fillRect(x + 17, y + 24, 2, 14);
  const cxx = x + 8;
  const cyy = y + 2;
  ctx.fillStyle = '#2f6b42';
  ctx.fillRect(cxx + 3, cyy + 6, 22, 18);
  ctx.fillRect(cxx + 7, cyy + 2, 14, 24);
  ctx.fillRect(cxx, cyy + 10, 28, 10);
  ctx.fillStyle = '#3f854f';
  ctx.fillRect(cxx + 6, cyy + 5, 16, 12);
  ctx.fillStyle = '#5aa564';
  ctx.fillRect(cxx + 8, cyy + 4, 8, 5);
  if (ready) {
    const dot = FRUIT_DOT[fruitKey] || '#e8523f';
    const spots = [[6, 12], [18, 10], [12, 18], [22, 16], [4, 18], [15, 6]];
    for (const [ox, oy] of spots) {
      ctx.fillStyle = dot;
      ctx.fillRect(cxx + ox, cyy + oy, 4, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(cxx + ox + 1, cyy + oy, 1, 1);
    }
    const fruit = orchardFruits[fruitKey];
    if (fruit) {
      ctx.font = '13px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fruit.icon, Math.round(cx), y - 4);
    }
  }
}

// 牧场动物：站在草甸上的小动物用 emoji 表示，脚下垫一小块土色底座。
// 今天还没照料时，头顶浮起对应的畜产品图标（提示可收取），照料过则安静吃草。
function drawAnimal(ctx, cx, cy, animalKey, ready, now) {
  const info = ranchAnimals[animalKey];
  if (!info) return;
  const x = Math.round(cx);
  const y = Math.round(cy);
  ctx.fillStyle = 'rgba(30, 42, 32, 0.24)';
  ctx.fillRect(x - 10, y + 8, 20, 5);
  // 一小撮草料底座，让动物像踩在草地上。
  ctx.fillStyle = '#6fae52';
  ctx.fillRect(x - 8, y + 6, 16, 3);
  ctx.font = '20px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(info.icon, x, y - 2);
  if (ready) {
    const bob = Math.round(Math.sin(now / 500 + x) * 2);
    ctx.font = '13px serif';
    ctx.fillText(info.productIcon, x + 12, y - 16 + bob);
  }
}

// 蜂场蜂箱：草黄的层叠蜂巢箱，白天有蜜蜂绕飞；今天可收蜜时头顶浮出蜜罐。
function drawHive(ctx, cx, cy, ready, now) {
  const x = Math.round(cx);
  const y = Math.round(cy);
  ctx.fillStyle = 'rgba(30, 42, 32, 0.24)';
  ctx.fillRect(x - 9, y + 8, 18, 4);
  // 箱身：三层带缝的木箱。
  ctx.fillStyle = '#d7a24b';
  ctx.fillRect(x - 8, y - 12, 16, 20);
  ctx.fillStyle = '#b9822f';
  ctx.fillRect(x - 8, y - 6, 16, 2);
  ctx.fillRect(x - 8, y, 16, 2);
  ctx.fillRect(x - 8, y + 6, 16, 2);
  ctx.fillStyle = '#e9be6d';
  ctx.fillRect(x - 8, y - 12, 16, 2);
  // 顶盖。
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(x - 10, y - 15, 20, 4);
  // 入口小口。
  ctx.fillStyle = '#5e3f24';
  ctx.fillRect(x - 2, y + 2, 4, 4);
  // 绕飞的蜜蜂（两只，白天更活跃）。
  for (let i = 0; i < 2; i += 1) {
    const t = now / 420 + i * 3.14 + x;
    const bx = x + Math.round(Math.cos(t) * 12);
    const by = y - 6 + Math.round(Math.sin(t * 1.3) * 8);
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(bx, by, 2, 2);
    ctx.fillStyle = '#3d302b';
    ctx.fillRect(bx, by, 1, 2);
  }
  if (ready) {
    const bob = Math.round(Math.sin(now / 500 + x) * 2);
    ctx.font = '13px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🍯', x, y - 22 + bob);
  }
}

function drawTidepool(ctx, cx, cy, ready, now) {
  const x = Math.round(cx);
  const y = Math.round(cy);
  ctx.fillStyle = 'rgba(48, 65, 62, 0.3)';
  ctx.fillRect(x - 13, y + 7, 26, 5);
  ctx.fillStyle = ready ? '#e8d6a6' : '#c8c0a2';
  ctx.fillRect(x - 12, y - 4, 24, 10);
  ctx.fillRect(x - 9, y - 7, 18, 3);
  ctx.fillStyle = ready ? '#f5e8bf' : '#d8d0b4';
  ctx.fillRect(x - 8, y - 3, 16, 5);
  ctx.fillStyle = '#74aeb2';
  ctx.fillRect(x - 7, y + 2, 14, 2);
  if (!ready) return;

  ctx.font = '15px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🐚', x, y - 11);
  const sparkle = Math.floor(now / 360 + x) % 2;
  ctx.fillStyle = sparkle ? '#fff2a8' : '#ffffff';
  ctx.fillRect(x + 9, y - 16, 2, 2);
  ctx.fillRect(x + 11, y - 18, 2, 2);
}

// 静态地面烘焙：整张地图的地面画进一张离屏画布，每帧只需一次贴图，
// 省掉上千个逐格 fillRect / drawImage。季节换草色会重烘一次，
// 图集从「未就绪」变「就绪」也会重烘（两种画法不同）。
// 水面（含温泉水）有波纹动画，不能烘焙，每帧只重画看得见的那些格。
let groundCache = null;

function ensureGroundCanvas(seasonId) {
  const key = `${seasonId}:${atlasReady() ? 'atlas' : 'proc'}`;
  if (groundCache && groundCache.key === key) return groundCache.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = MAP_SIZE * TILE_W;
  canvas.height = MAP_SIZE * TILE_H;
  const gctx = canvas.getContext('2d');
  gctx.imageSmoothingEnabled = false;
  const grass = SEASON_GRASS[seasonId] || COLORS.grass;
  for (let ty = 0; ty < MAP_SIZE; ty += 1) {
    for (let tx = 0; tx < MAP_SIZE; tx += 1) {
      const ground = getGround(tx, ty);
      if (ground === 'water' || ground === 'springWater') continue;
      drawTile(gctx, ground, tx * TILE_W, ty * TILE_H, tx, ty, grass, 0);
    }
  }
  groundCache = { canvas, key };
  return canvas;
}

/** 画一整帧。 */
export function renderFrame(ctx, view) {
  const { width, height, player, npcs, world, seasonId, now, weather, pet } = view;
  const cameraOffsetY = view.cameraY ?? 34;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#3c5a48';
  ctx.fillRect(0, 0, width, height);

  const cameraX = Math.round(width / 2 - (player.rx + 0.5) * TILE_W);
  const cameraY = Math.round(height / 2 - (player.ry + 0.5) * TILE_H + cameraOffsetY);
  const grass = SEASON_GRASS[seasonId] || COLORS.grass;
  const minX = Math.max(0, Math.floor(-cameraX / TILE_W) - 1);
  const maxX = Math.min(MAP_SIZE - 1, Math.ceil((width - cameraX) / TILE_W) + 1);
  const minY = Math.max(0, Math.floor(-cameraY / TILE_H) - 1);
  const maxY = Math.min(MAP_SIZE - 1, Math.ceil((height - cameraY) / TILE_H) + 1);

  // 静态地面整张贴上去；带波纹动画的水面只重画看得见的格子。
  ctx.drawImage(ensureGroundCanvas(seasonId), cameraX, cameraY);
  for (let ty = minY; ty <= maxY; ty += 1) {
    for (let tx = minX; tx <= maxX; tx += 1) {
      const ground = getGround(tx, ty);
      if (ground !== 'water' && ground !== 'springWater') continue;
      const x = Math.round(tx * TILE_W + cameraX);
      const y = Math.round(ty * TILE_H + cameraY);
      drawTile(ctx, ground, x, y, tx, ty, grass, now);
    }
  }

  // Dense forest tiles become tree canopies; drawn top-to-bottom so近处压住远处。
  for (let ty = minY; ty <= maxY; ty += 1) {
    for (let tx = minX; tx <= maxX; tx += 1) {
      if (getGround(tx, ty) !== 'forest') continue;
      const x = tx * TILE_W + cameraX;
      const y = ty * TILE_H + cameraY;
      if (atlasReady()) {
        const r = hash(tx, ty, 10);
        const name = r > 0.86 ? 'bush' : `tree${Math.floor(hash(tx, ty, 11) * 3) % 3}`;
        // 轻微的落地阴影，让树站在地上。
        ctx.fillStyle = 'rgba(26, 44, 32, 0.22)';
        ctx.fillRect(x + 9, y + 30, 22, 6);
        drawSprite(ctx, name, x, y);
      } else {
        drawTree(ctx, x, y, tx, ty);
      }
    }
  }

  for (const building of BUILDINGS) drawBuilding(ctx, building, cameraX, cameraY);

  const crops = allCrops();
  world.plots.forEach((plot, i) => {
    const spot = FARM_PLOTS[i];
    if (!spot) return;
    const crop = crops.find((item) => item.id === plot.cropId);
    const pos = tileCenter(spot.tx, spot.ty);
    const watered = plot.watered || weather?.id === 'rainy';
    drawCrop(ctx, pos.x + cameraX, pos.y + cameraY, growthStage(plot, crop, now, weather), crop ? crop.icon : '', watered);
  });
  world.greenhouse.forEach((plot, i) => {
    const spot = GREENHOUSE_PLOTS[i];
    const crop = greenhouseCrops.find((item) => item.id === plot.cropId);
    if (!spot || !crop) return;
    const stage = now - plot.plantedAt >= Math.min(crop.growTime * 1000, 600000) ? 4 : 2;
    const pos = tileCenter(spot.tx, spot.ty);
    drawCrop(ctx, pos.x + cameraX, pos.y + cameraY, stage, crop.icon);
  });

  // 果园：结果的果树画在地面上，摘过的今天只剩树冠。
  ORCHARD_TREES.forEach((tree, i) => {
    const pos = tileCenter(tree.tx, tree.ty);
    const x = pos.x + cameraX;
    const y = pos.y + cameraY;
    if (x < -TILE_W * 2 || y < -TILE_H * 2 || x > width + TILE_W * 2 || y > height + TILE_H * 2) return;
    drawFruitTree(ctx, x, y, tree.tx, tree.ty, tree.fruit, orchardReady(world, i, now));
  });

  // 牧场：动物站在草甸上，今天可照料时头顶浮出畜产品图标。
  RANCH_ANIMALS.forEach((beast, i) => {
    const pos = tileCenter(beast.tx, beast.ty);
    const x = pos.x + cameraX;
    const y = pos.y + cameraY;
    if (x < -TILE_W * 2 || y < -TILE_H * 2 || x > width + TILE_W * 2 || y > height + TILE_H * 2) return;
    drawAnimal(ctx, x, y, beast.animal, ranchReady(world, i, now), now);
  });

  // 蜂场：林间空地的蜂箱，今天可收蜜时头顶浮出蜜罐。
  APIARY_HIVES.forEach((hive, i) => {
    const pos = tileCenter(hive.tx, hive.ty);
    const x = pos.x + cameraX;
    const y = pos.y + cameraY;
    if (x < -TILE_W * 2 || y < -TILE_H * 2 || x > width + TILE_W * 2 || y > height + TILE_H * 2) return;
    drawHive(ctx, x, y, apiaryReady(world, i, now), now);
  });

  SHORE_TIDEPOOLS.forEach((pool, i) => {
    const pos = tileCenter(pool.tx, pool.ty);
    const x = pos.x + cameraX;
    const y = pos.y + cameraY;
    if (x < -TILE_W * 2 || y < -TILE_H * 2 || x > width + TILE_W * 2 || y > height + TILE_H * 2) return;
    drawTidepool(ctx, x, y, shoreReady(world, i, now), now);
  });

  for (const spot of SPOTS) {
    const pos = tileCenter(spot.tx, spot.ty);
    const x = pos.x + cameraX;
    const y = pos.y + cameraY;
    if (x < -TILE_W || y < -TILE_H || x > width + TILE_W || y > height + TILE_H) continue;
    drawSpot(ctx, spot, x, y, now);
  }

  // 地图装饰物（花圃、长椅、木桶、路牌……），画在角色之前当作街景。
  for (const prop of PROPS) {
    const pos = tileCenter(prop.tx, prop.ty);
    const px = pos.x + cameraX;
    const py = pos.y + cameraY;
    if (px < -TILE_W || py < -TILE_H || px > width + TILE_W || py > height + TILE_H) continue;
    drawProp(ctx, prop, Math.round(px), Math.round(py));
  }

  // 装饰路灯（灯柱），画在角色之前，让角色可以从灯前走过。
  const lampsLit = (view.hour ?? 12) < 6.5 || (view.hour ?? 12) > 18;
  for (const lamp of LAMPS) {
    const pos = tileCenter(lamp.tx, lamp.ty);
    const lx = pos.x + cameraX;
    const ly = pos.y + cameraY;
    if (lx < -TILE_W || ly < -TILE_H || lx > width + TILE_W || ly > height + TILE_H) continue;
    drawLamp(ctx, lx, ly, lampsLit);
  }

  // 玩家与邻居都用插值坐标，按 y 排序保证前后遮挡自然。
  const actors = [
    ...npcs.map((npc) => ({
      rx: npc.rx ?? npc.tx, ry: npc.ry ?? npc.ty, kind: 'npc', avatar: npc.avatar, name: npc.name, hearts: npc.hearts || 0, facing: npc.facing || 'down',
    })),
    { rx: player.rx, ry: player.ry, kind: 'player', facing: player.facing || 'down' },
  ];
  actors.sort((a, b) => a.ry - b.ry);
  for (const actor of actors) {
    const x = (actor.rx + 0.5) * TILE_W + cameraX;
    const y = (actor.ry + 0.5) * TILE_H + cameraY;
    if (x < -TILE_W || y < -TILE_H || x > width + TILE_W || y > height + TILE_H) continue;
    if (atlasReady() && drawActorSprite(ctx, x, y, actor.kind, actor.facing)) {
      if (actor.kind !== 'player') drawActorLabel(ctx, x, y, actor.avatar, actor.name);
    } else if (actor.kind === 'player') {
      drawPerson(ctx, x, y, '#4f83bd', '', '', actor.facing);
    } else {
      drawPerson(ctx, x, y, '#cf716d', actor.avatar, actor.name, actor.facing);
    }
    if (actor.kind === 'npc' && actor.hearts > 0) drawHearts(ctx, x, y, actor.hearts);
  }

  // 宠物跟在玩家斜后方，和角色同一套坐标与遮挡关系。
  if (pet) {
    const px = (player.rx + 0.72) * TILE_W + cameraX;
    const py = (player.ry + 0.62) * TILE_H + cameraY;
    drawWorldPet(ctx, px, py, pet, now, player.facing);
  }

  // 昼夜滤镜：午夜最暗、正午最亮（view.hour 是 0~24 的游戏小时）。
  const hour = view.hour ?? 12;
  const nightAmt = Math.max(0, Math.cos((hour / 24) * Math.PI * 2));
  if (nightAmt > 0.02) {
    ctx.fillStyle = `rgba(18, 28, 54, ${nightAmt * 0.42})`;
    ctx.fillRect(0, 0, width, height);
  }

  // 夜色下的灯火与萤火：用叠加混合让暖光"透"出黑暗。
  if (nightAmt > 0.12) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const building of BUILDINGS) drawWindowGlow(ctx, building, cameraX, cameraY, nightAmt);
    for (const lamp of LAMPS) {
      const pos = tileCenter(lamp.tx, lamp.ty);
      drawLampGlow(ctx, pos.x + cameraX, pos.y + cameraY, nightAmt);
    }
    for (let ty = minY; ty <= maxY; ty += 1) {
      for (let tx = minX; tx <= maxX; tx += 1) {
        if (getGround(tx, ty) !== 'forest') continue;
        drawFireflies(ctx, tx, ty, tx * TILE_W + cameraX, ty * TILE_H + cameraY, now, nightAmt);
      }
    }
    ctx.restore();
  }

  // 雨天：一层冷色 + 稀疏斜向短雨丝，向下飘落、循环平滑。
  if (weather?.id === 'rainy') {
    ctx.fillStyle = 'rgba(120, 150, 190, 0.10)';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(205, 222, 240, 0.30)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const drops = Math.round((width * height) / 12000); // 密度随屏幕大小自适应
    const spanX = width + 40;
    const spanY = height + 40;
    for (let i = 0; i < drops; i += 1) {
      const speed = 0.6 + (i % 4) * 0.18;            // 每滴稍有快慢，避免整齐成排
      const x = ((i * 149.3 + now * 0.03) % spanX) - 20;
      const y = ((i * 91.7 + now * (0.55 * speed)) % spanY) - 20;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3, y + 11);                     // 短促的斜线，像一段雨丝
    }
    ctx.stroke();
  }

  // 冬季：柔和的落雪，斜斜飘下。
  if (seasonId === 'winter_feast') {
    ctx.fillStyle = 'rgba(228, 238, 255, 0.06)';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    for (let i = 0; i < 70; i += 1) {
      const sx = ((i * 137.5 + now / 42 + Math.sin(now / 700 + i) * 14) % (width + 20)) - 10;
      const sy = ((i * 89.3 + now / 24) % (height + 20)) - 10;
      const size = i % 3 === 0 ? 2 : 1;
      ctx.fillRect(Math.round(sx), Math.round(sy), size, size);
    }
  }

  // 轻微的暗角，把视线收拢到小镇中心。
  const vignette = ctx.createRadialGradient(
    width / 2, height / 2, Math.min(width, height) * 0.35,
    width / 2, height / 2, Math.max(width, height) * 0.72,
  );
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(20, 24, 20, 0.28)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

