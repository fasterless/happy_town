// 音效
//
// 四个短音，用 WebAudio 现合成，不加载音频文件。
// 浏览器要求用户有过一次操作才允许出声，所以首次调用前是静音的。
// 音量与静音偏好存在 localStorage，刷新后依然生效。

const RECIPES = {
  plant: [220, 330],
  harvest: [523, 784],
  coin: [1319, 1760],
  click: [880],
};

const VOLUME_KEY = 'world-sound-volume';
const MUTE_KEY = 'world-sound-muted';

let context = null;
let volume = 0.6;
let muted = false;

function storage() {
  return typeof localStorage === 'undefined' ? null : localStorage;
}

// 模块加载时读回偏好；坏数据直接忽略，保持默认值。
try {
  const store = storage();
  if (store) {
    const savedVolume = Number(store.getItem(VOLUME_KEY));
    if (Number.isFinite(savedVolume)) volume = Math.max(0, Math.min(1, savedVolume));
    muted = store.getItem(MUTE_KEY) === '1';
  }
} catch {
  // localStorage 不可用时静默降级为默认音量。
}

function ctx() {
  if (context) return context;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  context = new AudioCtx();
  return context;
}

/** 当前音量（0—1）。 */
export function getVolume() {
  return volume;
}

/** 是否已静音。 */
export function isMuted() {
  return muted;
}

/** 设置音量并持久化；0 等价于静音。 */
export function setVolume(value) {
  volume = Math.max(0, Math.min(1, Number(value) || 0));
  try { storage()?.setItem(VOLUME_KEY, String(volume)); } catch { /* 忽略写入失败 */ }
}

/** 开关静音并持久化，返回新的静音状态。 */
export function setMuted(value) {
  muted = Boolean(value);
  try { storage()?.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* 忽略写入失败 */ }
  return muted;
}

export function playTone(name) {
  if (muted || volume <= 0) return;
  const notes = RECIPES[name];
  const audio = ctx();
  if (!notes || !audio) return;
  notes.forEach((freq, i) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = freq;
    osc.type = 'triangle';
    const peak = 0.15 * volume;
    gain.gain.setValueAtTime(peak, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(audio.currentTime + i * 0.07);
    osc.stop(audio.currentTime + 0.2 + i * 0.07);
  });
}
