import { describe, it, expect, beforeEach } from 'vitest';
import { createWorldState, adoptWorldPet, setActiveWorldPet, petWorldPet, activeWorldPet, worldPetInfo, dailyRemaining, achievementsOf } from '../src/world/sim.js';
import { worldPets, petStageLine, PET_BOND_MAX } from '../src/config/petsWorld.js';
import { WORLD_STORAGE_KEY, WORLD_VERSION, loadWorld, saveWorld, migrateWorldState } from '../src/world/save.js';
import { getVolume, isMuted, setVolume, setMuted } from '../src/world/audio.js';

const NOW = new Date('2026-09-24T08:00:00').getTime();
const DAY = 24 * 60 * 60 * 1000;

// 每个用例前重置 localStorage，避免音效偏好与存档互相污染。
beforeEach(() => {
  const memory = new Map();
  globalThis.localStorage = {
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
  };
});

describe('宠物跟随', () => {
  it('三种宠物配置完整，亲密阶段台词随数值递进', () => {
    expect(worldPets).toHaveLength(3);
    for (const pet of worldPets) {
      expect(pet.id).toBeTruthy();
      expect(worldPetInfo(pet.id)).toBe(pet);
      expect(pet.stages.length).toBeGreaterThan(1);
      expect(petStageLine(pet, 0)).toBe(pet.stages[0].text);
      expect(petStageLine(pet, PET_BOND_MAX)).toBe(pet.stages[pet.stages.length - 1].text);
    }
  });

  it('金币不足不能领养，够钱领养后立即跟随并设为当前宠物', () => {
    const broke = createWorldState(NOW);
    broke.coin = 0;
    expect(adoptWorldPet(broke, 'shiba').ok).toBe(false);

    const state = createWorldState(NOW);
    const res = adoptWorldPet(state, 'shiba');
    expect(res.ok).toBe(true);
    expect(res.state.coin).toBe(state.coin - 120);
    expect(res.state.pet.active).toBe('shiba');
    expect(res.state.pet.bond.shiba).toBe(0);
    expect(activeWorldPet(res.state).id).toBe('shiba');
    expect(adoptWorldPet(res.state, 'shiba').ok).toBe(false);
  });

  it('每天抚摸一次涨亲密，隔天恢复，成长台词会变化', () => {
    let state = adoptWorldPet(createWorldState(NOW), 'shiba').state;
    expect(dailyRemaining(state, NOW).pet).toBe(1);
    const first = petWorldPet(state, NOW);
    expect(first.ok).toBe(true);
    expect(first.state.pet.bond.shiba).toBe(5);
    expect(dailyRemaining(first.state, NOW).pet).toBe(0);
    expect(petWorldPet(first.state, NOW).ok).toBe(false);

    state = first.state;
    for (let d = 1; d <= 10; d += 1) {
      state = petWorldPet(state, NOW + d * DAY).state;
    }
    expect(state.pet.bond.shiba).toBe(55);
    expect(petWorldPet(state, NOW + 11 * DAY).message).toContain(petStageLine(worldPets[0], 60));
  });

  it('没有宠物时不能抚摸；可切换跟随或取消', () => {
    const empty = createWorldState(NOW);
    expect(petWorldPet(empty, NOW).ok).toBe(false);
    expect(setActiveWorldPet(empty, 'cat').ok).toBe(false);

    empty.coin = 1000;
    let state = adoptWorldPet(empty, 'shiba').state;
    state = adoptWorldPet(state, 'cat').state;
    expect(state.coin).toBe(1000 - 120 - 180);
    expect(setActiveWorldPet(state, 'bunny').ok).toBe(false);
    const switched = setActiveWorldPet(state, 'cat');
    expect(switched.ok).toBe(true);
    expect(switched.state.pet.active).toBe('cat');
    const off = setActiveWorldPet(switched.state, null);
    expect(off.ok).toBe(true);
    expect(off.state.pet.active).toBe(null);
    expect(activeWorldPet(off.state)).toBe(null);
  });

  it('抚摸计入成就进度', () => {
    const state = petWorldPet(adoptWorldPet(createWorldState(NOW), 'shiba').state, NOW).state;
    const ach = achievementsOf(state).find((a) => a.id === 'pet');
    expect(ach).toBeTruthy();
    expect(ach.value).toBe(1);
  });
});

describe('世界存档迁移', () => {
  it('新档带当前版本号与空宠物字段', () => {
    const state = createWorldState(NOW);
    expect(state.version).toBe(WORLD_VERSION);
    expect(state.pet).toEqual({ active: null, bond: {}, day: '' });
  });

  it('v1 旧档迁移到 v2 后保留金币/背包并补上宠物字段', () => {
    const old = { version: 1, coin: 999, bag: { crop_1001: 3 }, plots: [] };
    const migrated = migrateWorldState(old, createWorldState(NOW));
    expect(migrated).not.toBeNull();
    expect(migrated.version).toBe(WORLD_VERSION);
    expect(migrated.coin).toBe(999);
    expect(migrated.bag.crop_1001).toBe(3);
    expect(migrated.plots).toHaveLength(12);
    expect(migrated.pet).toEqual({ active: null, bond: {}, day: '' });
  });

  it('无版本号的旧档按 v1 处理，坏档/超前版本回退新档', () => {
    const noVersion = migrateWorldState({ coin: 500 }, createWorldState(NOW));
    expect(noVersion).not.toBeNull();
    expect(noVersion.coin).toBe(500);
    expect(migrateWorldState(null)).toBeNull();
    expect(migrateWorldState({ version: 999 })).toBeNull();
  });

  it('读档走迁移链，存档写入带上当前版本号', () => {
    localStorage.setItem(WORLD_STORAGE_KEY, JSON.stringify({ version: 1, coin: 777, plots: [] }));
    const loaded = loadWorld(NOW);
    expect(loaded.coin).toBe(777);
    expect(loaded.version).toBe(WORLD_VERSION);
    expect(loaded.pet.active).toBe(null);

    saveWorld(loaded);
    expect(JSON.parse(localStorage.getItem(WORLD_STORAGE_KEY)).version).toBe(WORLD_VERSION);
    localStorage.removeItem(WORLD_STORAGE_KEY);
  });
});

describe('音效偏好', () => {
  it('音量裁剪到 0—1，静音开关与音量都能持久化读回', () => {
    setVolume(0.4);
    setMuted(false);
    expect(getVolume()).toBe(0.4);
    expect(isMuted()).toBe(false);
    expect(localStorage.getItem('world-sound-volume')).toBe('0.4');
    expect(localStorage.getItem('world-sound-muted')).toBe('0');

    setVolume(5);
    expect(getVolume()).toBe(1);
    setVolume(-3);
    expect(getVolume()).toBe(0);

    setMuted(true);
    expect(isMuted()).toBe(true);
    expect(localStorage.getItem('world-sound-muted')).toBe('1');
  });
});
