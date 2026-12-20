import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — 通义千问 Qwen 6 秒三幕定制 48kHz 立体声音效合成器
 * 音色性格：智识晶格与精密互锁质感（六边晶格展开泛音 + 三向 120° 旋流上升 + 三臂互锁清脆三连卡扣 + 六边回响钟鸣 + F#maj9 现代电蓝晶透和弦）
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

let seed = 820120;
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

function addVortexWhoosh(startSec, durSec, X, Y, peakGain = 0.18, baseHz = 260, sweepHz = 2700, panStart = -0.45, panEnd = 0.45) {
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

    subPhase += (2 * Math.PI * (76 + 124 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.22 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, ((lpL - hpL) * 0.90 + body) * env * peakGain * gL,
                         ((lpR - hpR) * 0.90 + body) * env * peakGain * gR);
  }
}

function addHexChime(timeSec, freq, gain = 0.085, decayRate = 5.5, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(1.0 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * decayRate);
    const s = (Math.sin(2 * Math.PI * freq * t) * 0.72 +
               Math.sin(2 * Math.PI * freq * 2.0 * t) * 0.20 * Math.exp(-t * 11) +
               Math.sin(2 * Math.PI * freq * 3.0 * t) * 0.08 * Math.exp(-t * 18)) * env;
    addSample(start + i, s * gL, s * gR);
  }
}

function addVortexRiser(startSec, durSec, peakGain = 0.17) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 90, 0);
    const freq = 69.30 + 208 * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(u, 1.25) * Math.min(1, (1 - u) / 0.05);
    const pan = Math.sin(u * Math.PI * 3.5) * 0.42 * (1 - p * 0.6); // 螺旋环绕感！
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    const s = (Math.sin(ph) * 0.74 + Math.sin(ph * 2) * 0.26) * env * peakGain;
    addSample(start + i, s * gL, s * gR);
  }
}

function addInterlockSub(timeSec, gain = 0.22, f0 = 154, f1 = 46) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.28 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t * 34);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 14);
    const s = Math.sin(ph) * env * gain;
    addSample(start + i, s, s);
  }
}

// 晶透华丽 F#maj9 (Gbmaj9) 智识电蓝和弦 (3.28s -> 5.92s)
function addQwenChord(startSec, durSec = 2.64) {
  const notes = [
    { f:  92.50, a: 0.054, delay: 0.000, pan: -0.10 }, // F#2
    { f: 185.00, a: 0.052, delay: 0.014, pan:  0.12 }, // F#3
    { f: 277.18, a: 0.044, delay: 0.030, pan: -0.22 }, // C#4
    { f: 349.23, a: 0.038, delay: 0.048, pan:  0.22 }, // F4 (maj7 明亮未来感)
    { f: 415.30, a: 0.034, delay: 0.068, pan: -0.14 }, // G#4 (9th 智识张力)
    { f: 554.37, a: 0.026, delay: 0.092, pan:  0.14 }, // C#5
    { f: 739.99, a: 0.018, delay: 0.118, pan:  0.00 }, // F#5 顶光泛音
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
      const wL = Math.sin(2 * Math.PI * (n.f - 0.24) * t) + 0.17 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.4);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.24) * t) + 0.17 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.4);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 Qwen 6.00s 三幕剧时间轴 =====
// Act 1A: 六边形晶格展开 (0.08s) + 3 轴泛音点触
addVortexWhoosh(0.08, 0.72, 0, 100, 0.13, 300, 2100, -0.35, 0.35);
addHexChime(0.24,  739.99, 0.065, 5.2, -0.25);
addHexChime(0.42, 1108.73, 0.058, 5.8,  0.25);

// Act 1B: 三向弧刃展开 + 120° 顺时针加速旋聚冲峰 (1.46s -> 2.24s)
addHexChime(0.96, 1479.98, 0.052, 6.8, 0.00);
addVortexRiser(1.46, 0.78, 0.17);
addVortexWhoosh(1.50, 0.74, 90, 0, 0.18, 280, 2900, -0.50, 0.50);

// Act 2: 三臂 120° 错峰互锁咬合 (2.22s / 2.26s / 2.30s -> 3.28s 锁合回响!)
addInterlockSub(2.22, 0.22, 154, 46);
addVortexWhoosh(2.22, 0.96, 14, 100, 0.20, 300, 2800, 0.48, -0.30);
addHexChime(2.22,  554.37, 0.072, 6.5,  0.00);
addHexChime(2.27,  739.99, 0.072, 6.5, -0.38);
addHexChime(2.32,  932.33, 0.072, 6.5,  0.38);

// Act 3: 3.28s 六边形晶核回响锁位 + F#maj9 和弦 + 3.84s 上抬与琉璃高光
addInterlockSub(3.28, 0.19, 132, 44);
addHexChime(3.28, 1479.98, 0.088, 3.8, 0.00);
addQwenChord(3.28, 2.64);
addVortexWhoosh(3.84, 0.88, 58, 100, 0.082, 420, 1750, -0.18, 0.18);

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
console.log(`Generated Qwen 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
