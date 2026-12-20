import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — ByteDance Seed 6 秒三幕定制 48kHz 立体声音效合成器
 * 音色性格：清透海洋光谱琉璃与现代电声律动（光种萌发泛音 + 四色光谱色散清脆琶音 + 错相蓄势冲峰 + 四柱空间错位拔升四连击 + 琉璃折射闪掠 + Dmaj9 澄明开阔和弦）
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

let seed = 325814;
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

// 1) 清澄空间棱镜扫风
function addPrismWhoosh(startSec, durSec, X, Y, peakGain = 0.17, baseHz = 280, sweepHz = 2600, panStart = -0.45, panEnd = 0.45) {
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

    const cutoff = Math.min(8000, baseHz + sweepHz * vNorm);
    const alpha = Math.min(0.86, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.025 * (lpL - hpL);
    hpR += 0.025 * (lpR - hpR);

    subPhase += (2 * Math.PI * (78 + 120 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.22 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, ((lpL - hpL) * 0.90 + body) * env * peakGain * gL,
                         ((lpR - hpR) * 0.90 + body) * env * peakGain * gR);
  }
}

// 2) 清脆水晶棱柱音柱敲击 (Crystal Marimba / Prism Pluck)
function addPrismNote(timeSec, freq, gain = 0.09, decayRate = 7.5, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.85 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * decayRate);
    const s = (Math.sin(2 * Math.PI * freq * t) * 0.72 +
               Math.sin(2 * Math.PI * freq * 2.0 * t) * 0.20 * Math.exp(-t * 14) +
               Math.sin(2 * Math.PI * freq * 4.0 * t) * 0.08 * Math.exp(-t * 26)) * env;
    addSample(start + i, s * gL, s * gR);
  }
}

// 3) 错相聚能冲峰上升音 (AE 88/0)
function addChargeRiser(startSec, durSec, peakGain = 0.16) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 88, 0);
    const freq = 73.42 + 220 * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(u, 1.2) * Math.min(1, (1 - u) / 0.06);
    const s = (Math.sin(ph) * 0.76 + Math.sin(ph * 2) * 0.24) * env * peakGain;
    addSample(start + i, s, s);
  }
}

// 4) 立体低频柱体落位脉冲
function addBarSub(timeSec, gain = 0.18, f0 = 144, f1 = 48, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.26 * SR);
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

// 5) 澄明生机 Dmaj9 海洋光谱大调暖和弦 (3.34s -> 5.92s)
function addSeedHorizonChord(startSec, durSec = 2.58) {
  const notes = [
    { f:  73.42, a: 0.054, delay: 0.000, pan: -0.12 }, // D2 稳健大地根音
    { f: 146.83, a: 0.052, delay: 0.015, pan:  0.12 }, // D3
    { f: 220.00, a: 0.044, delay: 0.032, pan: -0.24 }, // A3 纯五度清澈通透
    { f: 277.18, a: 0.040, delay: 0.050, pan:  0.22 }, // C#4 (maj7 未来清亮科技感)
    { f: 329.63, a: 0.036, delay: 0.070, pan: -0.14 }, // E4 (9th 生机盎然)
    { f: 440.00, a: 0.028, delay: 0.094, pan:  0.16 }, // A4
    { f: 587.33, a: 0.020, delay: 0.118, pan:  0.00 }, // D5 清透日光高音
  ];
  for (const n of notes) {
    const s0 = Math.floor((startSec + n.delay) * SR);
    const len = Math.floor((durSec - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.032);
      const decay = Math.exp(-t * 1.30);
      const tailCut = i > len - SR * 0.36 ? Math.max(0, (len - i) / (SR * 0.36)) : 1;
      const env = atk * decay * tailCut;
      const wL = Math.sin(2 * Math.PI * (n.f - 0.22) * t) + 0.17 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.2);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.22) * t) + 0.17 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.2);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 ByteDance Seed 6.00s 三幕剧时间轴 =====
// Act 1A: 光种萌发升起 (0.08s) + 13.75° 空间基准泛音 (0.44s)
addPrismWhoosh(0.08, 0.68, 0, 100, 0.12, 320, 2000, 0.00, 0.00);
addPrismNote(0.44, 587.33, 0.075, 4.2, 0.00);

// Act 1B: 光种四色光谱色散展开 (0.94s -> 1.44s) — 4 道自左向右空间声像清晰展开！
addPrismNote(0.94,  587.33, 0.062, 7.2, -0.55); // Bar 1 深钴蓝
addPrismNote(1.01,  739.99, 0.062, 7.2, -0.18); // Bar 2 电光蓝
addPrismNote(1.08,  880.00, 0.062, 7.2,  0.18); // Bar 3 活青色
addPrismNote(1.15, 1174.66, 0.066, 6.2,  0.55); // Bar 4 薄荷青

// 错相聚能冲峰 (1.54s -> 2.24s)
addChargeRiser(1.54, 0.70, 0.16);
addPrismWhoosh(1.56, 0.68, 88, 0, 0.16, 260, 2500, -0.25, 0.25);

// Act 2: 四色 3D 透视棱柱自左向右错相拔升四连击 (2.22s / 2.34s / 2.46s / 2.58s)!
addBarSub(2.22, 0.19, 138, 46, -0.52);
addPrismWhoosh(2.22, 0.56, 14, 100, 0.15, 260, 2400, -0.55, -0.42);
addPrismNote(2.22, 293.66, 0.082, 5.2, -0.52);

addBarSub(2.34, 0.16, 148, 52, -0.18);
addPrismWhoosh(2.34, 0.56, 14, 100, 0.14, 340, 2600, -0.20, -0.14);
addPrismNote(2.34, 440.00, 0.078, 5.5, -0.18);

addBarSub(2.46, 0.16, 156, 56,  0.18);
addPrismWhoosh(2.46, 0.56, 14, 100, 0.14, 420, 2800,  0.16,  0.22);
addPrismNote(2.46, 554.37, 0.078, 5.5,  0.18);

addBarSub(2.58, 0.21, 142, 44,  0.52);
addPrismWhoosh(2.58, 0.68, 18, 100, 0.17, 460, 3000,  0.48,  0.55);
addPrismNote(2.58, 659.25, 0.084, 4.6,  0.52);

// Act 3: 3.34s 水晶折射横掠 + 澄明 Dmaj9 海洋光谱暖和弦 + 3.84s 优雅上抬微风
addPrismWhoosh(3.34, 0.58, 0, 100, 0.11, 680, 2800, -0.58, 0.58);
addBarSub(3.36, 0.18, 128, 44, 0.00);
addSeedHorizonChord(3.34, 2.58);
addPrismWhoosh(3.84, 0.88, 58, 100, 0.080, 400, 1700, -0.18, 0.18);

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
console.log(`Generated ByteDance Seed 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
