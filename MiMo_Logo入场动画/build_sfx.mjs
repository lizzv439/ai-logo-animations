import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — 小米 MiMo (Xiaomi MiMo) 6 秒三幕定制 48kHz 立体声音效合成器
 * 音色性格：精致硬件工业美学与现代电声律动（小米橙光核轻鸣 + 精密标尺展开 + 45° 充能冲峰 + M-I-M-O 七笔左->右空间声像精密连击 + 裂环 O 磁吸橙芒定音 + Gmaj9 温暖通透现代和弦）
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

let seed = 690011;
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

// 1) 精密硬件风声扫掠
function addTechWhoosh(startSec, durSec, X, Y, peakGain = 0.17, baseHz = 260, sweepHz = 2700, panStart = -0.5, panEnd = 0.5) {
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
    hpL += 0.025 * (lpL - hpL);
    hpR += 0.025 * (lpR - hpR);

    subPhase += (2 * Math.PI * (76 + 118 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.22 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, ((lpL - hpL) * 0.90 + body) * env * peakGain * gL,
                         ((lpR - hpR) * 0.90 + body) * env * peakGain * gR);
  }
}

// 2) 清脆精密触控滴答/拨弹 (Precision Tactile Pluck)
function addTactilePluck(timeSec, freq, gain = 0.078, decayRate = 12.0, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.45 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.0025) * Math.exp(-t * decayRate);
    const s = (Math.sin(2 * Math.PI * freq * t) * 0.70 +
               Math.sin(2 * Math.PI * freq * 2.0 * t) * 0.22 * Math.exp(-t * 22) +
               Math.sin(2 * Math.PI * freq * 3.0 * t) * 0.08 * Math.exp(-t * 36)) * env;
    addSample(start + i, s * gL, s * gR);
  }
}

// 3) 45° 电路充能冲峰上升音 (AE 90/0)
function addChargeRiser(startSec, durSec, peakGain = 0.16) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 90, 0);
    const freq = 68 + 205 * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(u, 1.25) * Math.min(1, (1 - u) / 0.05);
    const pan = -0.15 - 0.45 * p; // 向左侧 M1 起笔点高速汇聚！
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    const s = (Math.sin(ph) * 0.74 + Math.sin(ph * 2) * 0.26) * env * peakGain;
    addSample(start + i, s * gL, s * gR);
  }
}

// 4) 紧凑现代低频定音脉冲
function addImpactSub(timeSec, gain = 0.21, f0 = 148, f1 = 46, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.28 * SR);
  const gL = Math.cos((pan + 1) * Math.PI / 4);
  const gR = Math.sin((pan + 1) * Math.PI / 4);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t * 32);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 14);
    const s = Math.sin(ph) * env * gain;
    addSample(start + i, s * gL, s * gR);
  }
}

// 5) 温暖通透 Gmaj9 现代智能旗舰和弦 (3.38s -> 5.92s)
function addMiMoChord(startSec, durSec = 2.54) {
  const notes = [
    { f:  98.00, a: 0.054, delay: 0.000, pan: -0.10 }, // G2 温暖稳健根音
    { f: 196.00, a: 0.052, delay: 0.014, pan:  0.12 }, // G3
    { f: 246.94, a: 0.044, delay: 0.030, pan: -0.22 }, // B3 明亮大三度
    { f: 293.66, a: 0.040, delay: 0.048, pan:  0.22 }, // D4
    { f: 369.99, a: 0.036, delay: 0.068, pan: -0.14 }, // F#4 (maj7 科技光感)
    { f: 440.00, a: 0.030, delay: 0.090, pan:  0.14 }, // A4 (9th 阳光生机)
    { f: 587.33, a: 0.020, delay: 0.114, pan:  0.00 }, // D5 清澈顶光
  ];
  for (const n of notes) {
    const s0 = Math.floor((startSec + n.delay) * SR);
    const len = Math.floor((durSec - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.032);
      const decay = Math.exp(-t * 1.32);
      const tailCut = i > len - SR * 0.36 ? Math.max(0, (len - i) / (SR * 0.36)) : 1;
      const env = atk * decay * tailCut;
      const wL = Math.sin(2 * Math.PI * (n.f - 0.22) * t) + 0.17 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.4);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.22) * t) + 0.17 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.4);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 Xiaomi MiMo 6.00s 三幕剧时间轴 =====
// Act 1A: 橙核点亮 + 水平精密标尺展开 (0.08s -> 1.15s)
addTactilePluck(0.08, 783.99, 0.075, 5.5, 0.00);
addTechWhoosh(0.10, 0.72, 0, 100, 0.13, 300, 2200, 0.00, 0.45);
addTactilePluck(0.46, 1174.66, 0.055, 7.5, -0.35);

// Act 1B: 45° 充能脉冲直逼 M1 起笔点 (1.50s -> 2.24s)
addChargeRiser(1.50, 0.74, 0.16);
addTechWhoosh(1.54, 0.70, 90, 0, 0.17, 260, 2600, -0.10, -0.58);

// Act 2: M -> I -> M -> O 自左向右立体声像精密七连构筑！(2.22s -> 3.42s)
addImpactSub(2.22, 0.20, 148, 48, -0.55);
addTechWhoosh(2.22, 0.60, 12, 100, 0.16, 280, 2600, -0.60, -0.35); // M1 折臂
addTactilePluck(2.40, 587.33, 0.068, 12.0, -0.56);                  // M1 断笔竖柱锁扣
addTactilePluck(2.46, 783.99, 0.072, 11.0, -0.14);                  // I 居中竖柱
addTechWhoosh(2.56, 0.62, 12, 100, 0.16, 320, 2700, -0.05,  0.22); // M2 折臂
addTactilePluck(2.74, 987.77, 0.068, 12.0,  0.04);                  // M2 断笔竖柱锁扣
addTechWhoosh(2.82, 0.72, 16, 100, 0.17, 380, 2900,  0.28,  0.58); // 裂环 O 双弧旋锁！

// Act 3: 3.38s 裂环 O 橙芒定音 + Gmaj9 温暖现代旗舰和弦 + 3.84s 下沉让位与 45° 拉丝高光
addImpactSub(3.38, 0.21, 134, 44, 0.45);
addTactilePluck(3.38, 1567.98, 0.095, 4.8, 0.45);
addMiMoChord(3.38, 2.54);
addTechWhoosh(3.84, 0.88, 58, 100, 0.082, 400, 1750, -0.20, 0.20);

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
console.log(`Generated Xiaomi MiMo 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
