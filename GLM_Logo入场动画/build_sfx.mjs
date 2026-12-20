import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — GLM / Z.ai (智谱) 6 秒三幕定制 48kHz 立体声音效合成器
 * 音色性格：瑞士精密建筑机械与电蓝激光质感（53.62° 激光校准切音 + 精密坐标微滴答 + 三刃蓄势冲峰 + 主脊重斩 + 双翼对称磁吸锁扣 + 双缝电蓝火花 + Cmaj9 建筑宏大暖和弦）
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SR = 48000;
const DURATION = 6.00;
const TOTAL_SAMPLES = Math.ceil(SR * DURATION);
const L = new Float32Array(TOTAL_SAMPLES);
const R = new Float32Array(TOTAL_SAMPLES);

function addSample(idx, l, r) {
  if (idx >= 0 && idx < TOTAL_SAMPLES) {
    L[idx] += l;
    R[idx] += r;
  }
}

let seed = 385901;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 4294967296) * 2 - 1;
}

function bezCoord(u, p1, p2) {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}
function evalAE(t, X, Y) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const x1 = X / 100, x2 = 1 - Y / 100;
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) {
    const mid = 0.5 * (lo + hi);
    if (bezCoord(mid, x1, x2) < t) lo = mid; else hi = mid;
  }
  return bezCoord(0.5 * (lo + hi), 0, 1);
}
function aeVel(t, X, Y) {
  const e = 0.004;
  return (evalAE(Math.min(1, t + e), X, Y) - evalAE(Math.max(0, t - e), X, Y)) / (2 * e);
}

// 1) 精密建筑高速切风
function addPrecisionWhoosh(startSec, durSec, X, Y, peakGain = 0.18, baseHz = 240, sweepHz = 2800, panStart = 0.45, panEnd = -0.45) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let lpL = 0, lpR = 0, hpL = 0, hpR = 0;
  let subPhase = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const rawV = Math.min(7.0, aeVel(u, X, Y));
    const vNorm = Math.pow(rawV / 7.0, 0.65);
    const fade = Math.min(1, u / 0.04) * Math.min(1, (1 - u) / 0.12);
    const env = vNorm * fade;

    const cutoff = Math.min(8200, baseHz + sweepHz * vNorm);
    const alpha = Math.min(0.86, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.024 * (lpL - hpL);
    hpR += 0.024 * (lpR - hpR);

    subPhase += (2 * Math.PI * (72 + 110 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.24 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, ((lpL - hpL) * 0.90 + body) * env * peakGain * gL,
                         ((lpR - hpR) * 0.90 + body) * env * peakGain * gR);
  }
}

// 2) 精密制图坐标刻度微滴答 (Architectural Micro-Tick)
function addDraftTick(timeSec, freq = 1760, gain = 0.052, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.08 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.0015) * Math.exp(-t * 62);
    const s = (Math.sin(2 * Math.PI * freq * t) * 0.65 +
               Math.sin(2 * Math.PI * freq * 1.5 * t) * 0.35) * env;
    addSample(start + i, s * gL, s * gR);
  }
}

// 3) 三刃压聚冲峰上升音 (AE 88/0)
function addPrismRiser(startSec, durSec, peakGain = 0.17) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 88, 0);
    const freq = 65.41 + 196 * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(u, 1.25) * Math.min(1, (1 - u) / 0.05);
    const s = (Math.sin(ph) * 0.72 + Math.sin(ph * 2) * 0.22 + Math.sin(ph * 3) * 0.06) * env * peakGain;
    addSample(start + i, s, s);
  }
}

// 4) 建筑重低频冲击与双翼磁吸机械卡扣
function addMonolithSub(timeSec, gain = 0.24, f0 = 148, f1 = 42) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.32 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t * 32);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 12.5);
    const s = Math.sin(ph) * env * gain;
    addSample(start + i, s, s);
  }
}

function addMagneticLock(timeSec, gain = 0.14) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.18 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.0018) * Math.exp(-t * 36);
    const click = (Math.sin(2 * Math.PI * 1046.5 * t) * 0.45 +
                   Math.sin(2 * Math.PI * 1567.98 * t) * 0.35 +
                   Math.sin(2 * Math.PI * 2637.02 * t) * 0.20 * Math.exp(-t * 24)) * env * gain;
    addSample(start + i, click, click);
  }
}

// 5) 宏阔理性 Cmaj9 现代建筑弦乐合成和弦 (3.32s -> 5.92s)
function addArchitecturalChord(startSec, durSec = 2.60) {
  const notes = [
    { f:  65.41, a: 0.056, delay: 0.000, pan: -0.08 }, // C2 深沉建筑根基
    { f: 130.81, a: 0.054, delay: 0.014, pan:  0.10 }, // C3
    { f: 196.00, a: 0.046, delay: 0.030, pan: -0.22 }, // G3 纯五度稳固架构
    { f: 246.94, a: 0.040, delay: 0.048, pan:  0.22 }, // B3 (maj7 未来科技澄明)
    { f: 293.66, a: 0.036, delay: 0.068, pan: -0.14 }, // D4 (9th 空间张力)
    { f: 392.00, a: 0.028, delay: 0.090, pan:  0.14 }, // G4
    { f: 523.25, a: 0.020, delay: 0.114, pan:  0.00 }, // C5 极净顶光
  ];
  for (const n of notes) {
    const s0 = Math.floor((startSec + n.delay) * SR);
    const len = Math.floor((durSec - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.032);
      const decay = Math.exp(-t * 1.28);
      const tailCut = i > len - SR * 0.36 ? Math.max(0, (len - i) / (SR * 0.36)) : 1;
      const env = atk * decay * tailCut;
      const wL = Math.sin(2 * Math.PI * (n.f - 0.20) * t) + 0.18 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.5);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.20) * t) + 0.18 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.5);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 GLM 6.00s 三幕剧时间轴 =====
// Act 1A: 53.62° 电蓝激光瞬间切过 (0.08s) + 精密建筑标尺四点微刻度 (0.38s -> 0.72s)
addPrecisionWhoosh(0.08, 0.56, 0, 100, 0.15, 420, 3200, 0.55, -0.55);
addDraftTick(0.38, 1567.98, 0.048, -0.35);
addDraftTick(0.48, 1975.53, 0.046,  0.35);
addDraftTick(0.58, 2093.00, 0.044, -0.25);
addDraftTick(0.68, 2637.02, 0.042,  0.25);

// Act 1B: 三平行光刃展开 (0.94s) -> 向入口压聚冲峰 (1.54s -> 2.24s)
addPrecisionWhoosh(0.94, 0.50, 0, 100, 0.11, 280, 1900, -0.25, 0.25);
addPrismRiser(1.54, 0.70, 0.17);
addPrecisionWhoosh(1.58, 0.66, 88, 0, 0.18, 260, 2700, 0.30, -0.10);

// Act 2: 中央 53.62° 主脊重斩 (2.22s) + 上下双翼对称高速飞入锁合 (2.52s) + 双负空间缝隙电蓝闪脉 (3.16s)
addMonolithSub(2.22, 0.24, 150, 44);
addPrecisionWhoosh(2.22, 0.78, 12, 100, 0.21, 240, 2900, 0.48, -0.48); // 主脊斜切
addPrecisionWhoosh(2.40, 0.74, 16, 100, 0.18, 340, 2600, -0.50, 0.50); // 双翼夹击
addMagneticLock(3.16, 0.16);                                           // 双负空间电蓝脉冲定音！
addMonolithSub(3.18, 0.20, 134, 42);

// Act 3: 3.30s 宏阔理性 Cmaj9 暖和弦 + 3.84s 钛金高光与上抬微风
addArchitecturalChord(3.26, 2.66);
addPrecisionWhoosh(3.84, 0.88, 58, 100, 0.082, 380, 1750, -0.18, 0.18);

function softClip(x) {
  return Math.tanh(x * 1.12) * 0.94;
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
  const sl = Math.max(-1, Math.min(1, softClip(L[i])));
  const sr = Math.max(-1, Math.min(1, softClip(R[i])));
  buf.writeInt16LE(Math.round(sl * 32767), offset);
  buf.writeInt16LE(Math.round(sr * 32767), offset + 2);
  offset += 4;
}

const outWav = path.join(__dirname, 'sfx_track.wav');
fs.writeFileSync(outWav, buf);
console.log(`Generated GLM 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
