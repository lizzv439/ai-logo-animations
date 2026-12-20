import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRANDS } from './prepare_assets.mjs';

/**
 * build_master_audio.mjs — 60.00s AI 全家福大片 48kHz 立体声统一配乐 + 10 品牌原声混音母带引擎
 *
 * 精确节拍与画面对齐：133.333 BPM (每拍 0.450s, 每小节 1.800s)
 *   - 0.00s -> 1.80s (Bar 0):     开场蓄势鼓点 + 脉冲上扬 -> 1.80s (Beat 4) 爆点启动 #1 ChatGPT!
 *   - 1.80s -> 55.80s (Bars 1-30): 每 3 小节 (5.40s) 展示一个品牌，在每个 3 小节边界精准叠入定制转场高速扫风与下拍重低音！
 *                                  同时将 10 个品牌原始无损 sfx_track.wav 精确对齐至各品牌真实画面时间轴 (frame 4..327) 并做平滑边界淡入淡出与轻柔侧链融合！
 *   - 55.80s -> 60.00s (Finale):   第 31 小节下拍宏阔史诗大合成弦乐 + 晶亮琶音星瀑 -> 60.00s 完美收束余韵！
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootWorkspace = path.resolve(__dirname, '..');

const SR = 48000;
const DURATION = 60.00;
const TOTAL_SAMPLES = Math.round(SR * DURATION);
const L = new Float32Array(TOTAL_SAMPLES);
const R = new Float32Array(TOTAL_SAMPLES);

const BEAT = 0.45; // 133.333 BPM -> 1 bar = 1.80s, 3 bars = 5.40s!

let seed = 20260010;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 4294967296) * 2 - 1;
}

function addSample(idx, l, r) {
  if (idx >= 0 && idx < TOTAL_SAMPLES) {
    L[idx] += l;
    R[idx] += r;
  }
}

// 读取 16-bit 立体声 WAV PCM（各品牌原版 sfx_track.wav）
function readStereoWav(filePath) {
  const buf = fs.readFileSync(filePath);
  const dataIdx = buf.indexOf(Buffer.from('data'));
  const dataSize = buf.readUInt32LE(dataIdx + 4);
  const start = dataIdx + 8;
  const frames = Math.floor(dataSize / 4);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    left[i] = buf.readInt16LE(start + i * 4) / 32768;
    right[i] = buf.readInt16LE(start + i * 4 + 2) / 32768;
  }
  return { left, right, frames };
}

// 1) 现代电子电影质感紧凑底鼓 (Punchy Modern Tech Kick)
function addKick(timeSec, gain = 0.24) {
  const s0 = Math.floor(timeSec * SR);
  const len = Math.floor(0.24 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = 44 + 135 * Math.exp(-t * 38);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.0025) * Math.exp(-t * 15.5);
    const click = Math.sin(2 * Math.PI * 1800 * t) * Math.exp(-t * 160) * 0.16;
    const s = (Math.sin(ph) + click) * env * gain;
    addSample(s0 + i, s, s);
  }
}

// 2) 极简清脆 16 分音符律动沙锤/闭镲 (Crisp Modern Hi-Hat Pulse)
function addHat(timeSec, gain = 0.045, decay = 55, pan = 0) {
  const s0 = Math.floor(timeSec * SR);
  const len = Math.floor(0.08 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.001) * Math.exp(-t * decay);
    const r = rand();
    const hp = r - prev * 0.88;
    prev = r;
    addSample(s0 + i, hp * env * gL, hp * env * gR);
  }
}

// 3) 现代干净反拍电声响指/小军鼓质感 (Crisp Tech Rim/Clap)
function addRim(timeSec, gain = 0.085, pan = 0) {
  const s0 = Math.floor(timeSec * SR);
  const len = Math.floor(0.11 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.0015) * Math.exp(-t * 42);
    lp += 0.35 * (rand() - lp);
    const tone = Math.sin(2 * Math.PI * 640 * t) * Math.exp(-t * 58) * 0.45;
    const s = (lp * 0.72 + tone) * env;
    addSample(s0 + i, s * gL, s * gR);
  }
}

// 4) 模拟合成器驱动贝斯脉冲 (Warm Sub/Pluck Bass Pulse — C# minor / E major 现代电影调性)
function addBassPulse(timeSec, freq, durSec = 0.36, gain = 0.09) {
  const s0 = Math.floor(timeSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.min(1, t / 0.006) * Math.exp(-t * 6.5) * Math.min(1, (durSec - t) / 0.03);
    const s = (Math.sin(ph) * 0.78 + Math.sin(ph * 2) * 0.16 * Math.exp(-t * 14) + Math.sin(ph * 3) * 0.06 * Math.exp(-t * 22)) * env * gain;
    addSample(s0 + i, s, s);
  }
}

// 5) 高燃无缝转场峰速扫风 + 低频冲击 (Transition Whip Whoosh + Downbeat Impact)
function addTransitionWhip(peakSec, gain = 0.24, panStart = -0.55, panEnd = 0.55) {
  const dur = 0.54;
  const startSec = peakSec - 0.30; // 0.30s 上扬冲峰 -> peakSec 精确过零 -> 0.24s 爆发泄能
  const s0 = Math.floor(startSec * SR);
  const len = Math.floor(dur * SR);
  let lpL = 0, lpR = 0, hpL = 0, hpR = 0;
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const center = 0.30 / dur;
    const shape = u < center
      ? Math.pow(u / center, 2.2)
      : Math.pow(Math.max(0, 1 - (u - center) / (1 - center)), 1.7);
    const cutoff = Math.min(8800, 260 + 4800 * shape);
    const alpha = Math.min(0.86, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.022 * (lpL - hpL);
    hpR += 0.022 * (lpR - hpR);

    ph += (2 * Math.PI * (75 + 165 * shape)) / SR;
    const body = Math.sin(ph) * 0.24 * shape;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(s0 + i, ((lpL - hpL) * 0.88 + body) * shape * gain * gL,
                         ((lpR - hpR) * 0.88 + body) * shape * gain * gR);
  }
  // 转场顶点下拍重击！
  addKick(peakSec, 0.28);
}

// 6) 宏阔科技大片终幕星瀑琶音 + 史诗合成弦乐 Emaj9 齐鸣 (55.40s -> 59.95s)
function addFinaleAnthem(startSec) {
  // 10 颗星瀑清澈琶音（精确呼应 10 张品牌卡片对角浮现！）
  const arp = [329.63, 415.30, 493.88, 622.25, 659.25, 739.99, 830.61, 987.77, 1244.51, 1318.51];
  for (let k = 0; k < 10; k++) {
    const t0 = startSec + 0.26 + k * 0.072;
    const s0 = Math.floor(t0 * SR);
    const len = Math.floor(0.95 * SR);
    const pan = -0.58 + (k / 9) * 1.16;
    const gL = 0.068 * Math.cos((pan + 1) * Math.PI / 4);
    const gR = 0.068 * Math.sin((pan + 1) * Math.PI / 4);
    const f = arp[k];
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const env = Math.min(1, t / 0.004) * Math.exp(-t * 3.8);
      const s = (Math.sin(2 * Math.PI * f * t) * 0.72 + Math.sin(2 * Math.PI * f * 2 * t) * 0.22 * Math.exp(-t * 8)) * env;
      addSample(s0 + i, s * gL, s * gR);
    }
  }

  // 宏大 Emaj9 史诗大片收束和弦 (55.80s 下拍爆发，温暖延展至 59.92s 自然收零!)
  const chordStart = 55.80;
  const chordDur = 4.15;
  addKick(chordStart, 0.34);
  const notes = [
    { f:  82.41, a: 0.082, delay: 0.000, pan: -0.06 }, // E2 磅礴电影低音
    { f: 164.81, a: 0.070, delay: 0.012, pan:  0.08 }, // E3
    { f: 246.94, a: 0.056, delay: 0.025, pan: -0.24 }, // B3
    { f: 311.13, a: 0.048, delay: 0.040, pan:  0.24 }, // D#4 (maj7)
    { f: 369.99, a: 0.044, delay: 0.058, pan: -0.18 }, // F#4 (9th)
    { f: 415.30, a: 0.042, delay: 0.074, pan:  0.18 }, // G#4 (大三度辉煌明亮！)
    { f: 493.88, a: 0.034, delay: 0.095, pan: -0.10 }, // B4
    { f: 659.25, a: 0.028, delay: 0.118, pan:  0.10 }, // E5 辉煌顶光
    { f: 987.77, a: 0.014, delay: 0.148, pan:  0.00 }, // B5 空气泛音
  ];
  for (const n of notes) {
    const s0 = Math.floor((chordStart + n.delay) * SR);
    const len = Math.floor((chordDur - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.045);
      const decay = Math.exp(-t * 0.72);
      const tailCut = i > len - SR * 0.65 ? Math.max(0, (len - i) / (SR * 0.65)) : 1;
      const env = atk * decay * tailCut;
      const wL = Math.sin(2 * Math.PI * (n.f - 0.28) * t) + 0.22 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 2.2);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.28) * t) + 0.22 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 2.2);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

/* ============================================================================
 * A. 铺设统一高燃 133.33 BPM 现代电子驱动律动底层 (0.00s -> 55.80s)
 *    设计原则：干净、高级、富有 Apple/I/O 发布会动感，绝不喧宾夺主，留出中高频空间给 10 品牌原声！
 * ========================================================================== */
// 1) Opener 4 拍蓄能脉冲 (0.00s, 0.45s, 0.90s, 1.35s) + 1.80s 启动爆点
addKick(0.04, 0.22);
addHat(0.225, 0.04, 65, -0.25);
addKick(0.45, 0.24);
addHat(0.675, 0.045, 65, 0.25);
addKick(0.90, 0.26);
addRim(0.90, 0.09, 0.0);
addHat(1.125, 0.05, 60, -0.25);
addKick(1.35, 0.28);
addTransitionWhip(1.80, 0.25, -0.45, 0.45);

// 2) 10 个品牌段 (每段 3 小节 = 12 拍 = 5.40s, 共 120 拍: Beat 4 .. Beat 123)
//    每个品牌段内采用渐进式极简现代律动，随全片推进能量层层攀升！
const BASS_ROOTS = [
  82.41,  // ChatGPT (E2)
  92.50,  // Claude (F#2)
  98.00,  // Gemini (G2)
  82.41,  // Grok (E2)
  73.42,  // DeepSeek (D2)
  82.41,  // Qwen (E2)
  92.50,  // Kimi (F#2)
  98.00,  // GLM (G2)
  110.00, // MiniMax (A2)
  123.47, // ByteDance Seed (B2 — 终极属音冲向 55.80s E 大调高潮!)
];

for (let bIdx = 0; bIdx < 10; bIdx++) {
  const segStart = 1.80 + bIdx * 5.40;
  const energy = 0.72 + (bIdx / 9) * 0.28; // 从 72% 平滑攀升至 100% 高燃！
  const root = BASS_ROOTS[bIdx];

  for (let beat = 0; beat < 12; beat++) {
    const bt = segStart + beat * BEAT;
    // 主拍底鼓（避开最后第 11 拍尾端，留空给转场冲峰！）
    if (beat % 2 === 0 && beat < 11) {
      addKick(bt, 0.17 * energy);
    }
    // 驱动模拟贝斯（极克制低频托底，绝不和品牌和弦打架）
    if (beat === 0 || beat === 3 || beat === 6 || beat === 8 || beat === 10) {
      addBassPulse(bt, root, 0.34, 0.068 * energy);
    }
    // 反拍精致沙锤与极细科技感响指
    if (beat < 11) {
      addHat(bt + BEAT * 0.5, 0.036 * energy, 62, (beat % 2 === 0 ? -0.30 : 0.30));
      if (beat % 4 === 2) {
        addRim(bt, 0.062 * energy, (beat % 8 === 2 ? -0.18 : 0.18));
      }
    }
  }

  // 每个品牌结束后的高燃无缝转场扫风 + 下拍重击！(精准对齐画面转场中点)
  const nextBoundary = segStart + 5.40; // 7.20, 12.60, ..., 55.80s
  const dir = bIdx % 2 === 0 ? 1 : -1;
  if (bIdx < 9) {
    // 画面转场窗口在 [segStart + 5.00s .. segStart + 5.40s], 峰速点在 segStart + 5.20s，下拍锁定在 nextBoundary!
    addTransitionWhip(segStart + 5.24, 0.23, -0.55 * dir, 0.55 * dir);
  } else {
    // 最后一段 Seed -> 终幕 2×5 十强全家福星图冲峰！
    addTransitionWhip(55.80, 0.28, -0.60, 0.60);
  }
}

// 3) 终幕宏阔星瀑 + Emaj9 电影大片收尾和弦 (55.40s -> 60.00s)
addFinaleAnthem(55.40);

/* ============================================================================
 * B. 精准混入全部 10 支品牌原版无损 sfx_track.wav（保留每家独特的招牌声音灵魂！）
 *    时间轴精确映射：
 *      - Brand k 的画面 frame 28 位于全局帧 108 + k * 324 (即 1.80 + k * 5.40 秒)
 *      - 所以 Brand k 的本地 t=0 对应的全局时刻是: globalT0 = (1.80 + k * 5.40) - (28 / 60)
 *      - 截取本地 [0.067s .. 5.45s] (frames 4..327) 平滑混入，与画面每一记扫光/脉冲零毫秒误差同步！
 * ========================================================================== */
for (let k = 0; k < BRANDS.length; k++) {
  const b = BRANDS[k];
  const wavPath = path.join(rootWorkspace, b.dir, 'sfx_track.wav');
  if (!fs.existsSync(wavPath)) {
    console.warn('Missing brand wav:', wavPath);
    continue;
  }
  const wav = readStereoWav(wavPath);
  const globalOriginSec = (1.80 + k * 5.40) - (28 / 60);
  const srcStartSample = Math.floor((4 / 60) * SR);
  const srcEndSample = Math.min(wav.frames, Math.floor((327 / 60) * SR));
  const fadeInLen = Math.floor(0.18 * SR);
  const fadeOutLen = Math.floor(0.28 * SR);
  const sfxMixGain = 0.78; // 品牌招牌音效清晰主角化，与 133.33 BPM 律动完美平衡！

  for (let si = srcStartSample; si < srcEndSample; si++) {
    const localIdx = si - srcStartSample;
    const remain = srcEndSample - 1 - si;
    const fIn = Math.min(1, localIdx / fadeInLen);
    const fOut = Math.min(1, remain / fadeOutLen);
    const g = sfxMixGain * fIn * fOut;
    const dst = Math.floor(globalOriginSec * SR) + si;
    addSample(dst, wav.left[si] * g, wav.right[si] * g);
  }
  console.log(`Mixed original lossless SFX for [${k + 1}/10] ${b.name}`);
}

/* ============================================================================
 * C. 电影级暖感软限幅母带输出 (48kHz 16-bit Stereo WAV)
 * ========================================================================== */
function softLimit(x) {
  return Math.tanh(x * 1.15) * 0.94;
}

const numChannels = 2;
const bitsPerSample = 16;
const byteRate = SR * numChannels * (bitsPerSample / 8);
const blockAlign = numChannels * (bitsPerSample / 8);
const dataSize = TOTAL_SAMPLES * blockAlign;
const buf = Buffer.alloc(44 + dataSize);

buf.write('RIFF', 0);
buf.writeUInt32LE(36 + dataSize, 4);
buf.write('WAVE', 8);
buf.write('fmt ', 12);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);
buf.writeUInt16LE(numChannels, 22);
buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(byteRate, 28);
buf.writeUInt16LE(blockAlign, 32);
buf.writeUInt16LE(bitsPerSample, 34);
buf.write('data', 36);
buf.writeUInt32LE(dataSize, 40);

let offset = 44;
for (let i = 0; i < TOTAL_SAMPLES; i++) {
  // 末尾 0.08s 极干净归零防爆音
  const endCut = i > TOTAL_SAMPLES - Math.floor(0.08 * SR)
    ? Math.max(0, (TOTAL_SAMPLES - i) / (0.08 * SR))
    : 1;
  const sl = Math.max(-1, Math.min(1, softLimit(L[i]) * endCut));
  const sr = Math.max(-1, Math.min(1, softLimit(R[i]) * endCut));
  buf.writeInt16LE(Math.round(sl * 32767), offset);
  buf.writeInt16LE(Math.round(sr * 32767), offset + 2);
  offset += 4;
}

const outWav = path.join(__dirname, 'master_60s_audio.wav');
fs.writeFileSync(outWav, buf);
console.log(`Generated 60.00s Master Audio: ${outWav} (${(buf.length / (1024 * 1024)).toFixed(2)} MB)`);
