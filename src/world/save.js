// 像素小镇的存档
//
// 用自己的键，和主游戏的 neighbor-town-mvp-state-v2 互不读写。
// 读到坏数据或旧形状时回退到默认状态，不抛错。
//
// 版本迁移：每次给 world state 增加新字段时，把 WORLD_VERSION 加一，并在
// MIGRATIONS 末尾追加一条 { from: 旧版本, migrate(saved, base) }。迁移链按
// from 升序执行，把旧档逐级补齐到当前版本，避免旧档因为缺字段被整个丢弃。

import { createWorldState, WORLD_STATE_VERSION } from './sim.js';

export const WORLD_STORAGE_KEY = 'neighbor-town-world-state-v1';
export const WORLD_VERSION = WORLD_STATE_VERSION;

const storage = () => (typeof localStorage === 'undefined' ? null : localStorage);

// 校验并补齐一个存档的字段形状。base 是最新版本的新档，提供所有默认值。
function normalize(saved, base) {
  return {
    ...base,
    ...saved,
    bag: { ...base.bag, ...(saved.bag || {}) },
    plots: base.plots.map((plot, i) => ({ ...plot, ...(saved.plots?.[i] || {}) })),
    greenhouse: base.greenhouse.map((plot, i) => ({ ...plot, ...(saved.greenhouse?.[i] || {}) })),
    orchard: saved.orchard && typeof saved.orchard === 'object' ? saved.orchard : base.orchard,
    ranch: saved.ranch && typeof saved.ranch === 'object' ? saved.ranch : base.ranch,
    apiary: saved.apiary && typeof saved.apiary === 'object' ? saved.apiary : base.apiary,
    springDay: typeof saved.springDay === 'string' ? saved.springDay : base.springDay,
    picnicDay: typeof saved.picnicDay === 'string' ? saved.picnicDay : base.picnicDay,
    quarryDay: typeof saved.quarryDay === 'string' ? saved.quarryDay : base.quarryDay,
    campDay: typeof saved.campDay === 'string' ? saved.campDay : base.campDay,
    secretDay: typeof saved.secretDay === 'string' ? saved.secretDay : base.secretDay,
    flowerDay: typeof saved.flowerDay === 'string' ? saved.flowerDay : base.flowerDay,
    shore: saved.shore && typeof saved.shore === 'object' ? saved.shore : base.shore,
    pet: {
      active: typeof saved.pet?.active === 'string' ? saved.pet.active : null,
      bond: saved.pet?.bond && typeof saved.pet.bond === 'object' ? { ...saved.pet.bond } : {},
      day: typeof saved.pet?.day === 'string' ? saved.pet.day : '',
    },
    cafeServed: Array.isArray(saved.cafeServed) ? saved.cafeServed : [],
    forageCount: Number.isFinite(saved.forageCount) ? saved.forageCount : base.forageCount,
    forageDay: typeof saved.forageDay === 'string' ? saved.forageDay : base.forageDay,
    boardDone: Boolean(saved.boardDone),
    boardDay: typeof saved.boardDay === 'string' ? saved.boardDay : base.boardDay,
    bonusDay: typeof saved.bonusDay === 'string' ? saved.bonusDay : base.bonusDay,
    wishDay: typeof saved.wishDay === 'string' ? saved.wishDay : base.wishDay,
    friends: saved.friends && typeof saved.friends === 'object' ? saved.friends : base.friends,
    stats: { ...base.stats, ...(saved.stats && typeof saved.stats === 'object' ? saved.stats : {}) },
  };
}

// 有序迁移链：索引 i 的迁移把存档从 from 升到 from + 1。
const MIGRATIONS = [
  // v1 → v2：加入宠物跟随字段（旧档没有宠物，补空即可）。
  { from: 1, migrate(saved) {
    if (!saved.pet) saved.pet = { active: null, bond: {}, day: '' };
    return saved;
  } },
];

/**
 * 把一个存档对象迁移到当前版本。
 * 无版本号的旧档按 1 处理；版本超前或损坏时返回 null（由 loadWorld 回退新档）。
 */
export function migrateWorldState(saved, base = createWorldState(Date.now())) {
  if (!saved || typeof saved !== 'object') return null;
  let version = Number.isFinite(saved.version) ? saved.version : 1;
  if (version < 1 || version > WORLD_VERSION) return null;
  const migrated = { ...saved };
  for (const step of MIGRATIONS) {
    if (version !== step.from) continue;
    Object.assign(migrated, step.migrate(migrated, base));
    version += 1;
  }
  if (version !== WORLD_VERSION) return null;
  return { ...normalize(migrated, base), version: WORLD_VERSION };
}

export function loadWorld(now = Date.now()) {
  const base = createWorldState(now);
  const store = storage();
  if (!store) return base;
  try {
    const saved = JSON.parse(store.getItem(WORLD_STORAGE_KEY));
    return migrateWorldState(saved, base) || base;
  } catch (error) {
    console.warn('像素小镇存档读不出来，用新档', error);
    return base;
  }
}

export function saveWorld(state) {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(WORLD_STORAGE_KEY, JSON.stringify({ ...state, version: WORLD_VERSION }));
  } catch (error) {
    console.warn('像素小镇存档写失败', error);
  }
}
