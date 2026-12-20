import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — ChatGPT 6 秒三幕大片定制 48kHz 立体声音效合成器
 * Act 1 (0.00-2.24s): 思考黑点落入 + 呼吸感知 + 1变6分裂 + 6节点螺旋加速冲峰
 * Act 2 (2.24-3.85s): 峰速破壳衔接 + 6瓣切线涡旋编织 + 锁合重感
 * Act 3 (3.85-6.00s): 陶瓷扫光上抬 + Dmaj9 晶振和弦开阔落幕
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

let seed = 882609;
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

// 柔和低频水滴落点（思考黑点出现）
function addSoftDrop(timeSec, gain = 0.16, f0 = 180, f1 = 68) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.24 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t * 28);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.006) * Math.exp(-t * 15);
    const s = Math.sin(ph) * env * gain;
    addSample(start + i, s, s);
  }
}

// 雷达感知极淡高音脉冲
function addRadarPing(timeSec, freq = 880, gain = 0.032) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.45 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.02) * Math.exp(-t * 7.5);
    const s = Math.sin(2 * Math.PI * freq * t) * env * gain;
    addSample(start + i, s, s);
  }
}

// 速度曲线耦合气声扫频
function addVelocityWhoosh(startSec, durSec, X, Y, peakGain = 0.18, baseHz = 240, sweepHz = 2200, panStart = -0.35, panEnd = 0.35) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let lpL = 0, lpR = 0, hpL = 0, hpR = 0;
  let subPhase = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const rawV = Math.min(7.0, aeVel(u, X, Y));
    const vNorm = Math.pow(rawV / 7.0, 0.68);
    const fade = Math.min(1, u / 0.05) * Math.min(1, (1 - u) / 0.10);
    const env = vNorm * fade;

    const cutoff = Math.min(6800, baseHz + sweepHz * vNorm);
    const alpha = Math.min(0.84, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.018 * (lpL - hpL);
    hpR += 0.018 * (lpR - hpR);

    subPhase += (2 * Math.PI * (82 + 115 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.22 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, ((lpL - hpL) * 0.90 + body) * env * peakGain * gL,
                         ((lpR - hpR) * 0.90 + body) * env * peakGain * gR);
  }
}

// 螺旋坍缩上升蓄能低音（严格遵循 AE 100/0 冲峰！）
function addCollapseRiser(startSec, durSec, peakGain = 0.17) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 100, 0);
    const freq = 62 + 175 * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(u, 1.3) * Math.min(1, (1 - u) / 0.06);
    const s = (Math.sin(ph) * 0.78 + Math.sin(ph * 2) * 0.22) * env * peakGain;
    addSample(start + i, s, s);
  }
}

function addPrecisionTick(timeSec, gain = 0.075, freq = 1480, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.036 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.0015) * Math.exp(-t * 175);
    const s = (Math.sin(2 * Math.PI * freq * t) * 0.72 + Math.sin(2 * Math.PI * freq * 1.498 * t) * 0.28) * env;
    addSample(start + i, s * gL, s * gR);
  }
}

function addSoftThump(timeSec, gain = 0.22, startHz = 148, endHz = 46) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.28 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = endHz + (startHz - endHz) * Math.exp(-t * 32);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.005) * Math.exp(-t * 14);
    const airClick = Math.sin(2 * Math.PI * 1680 * t) * Math.exp(-t * 240) * 0.11;
    const s = (Math.sin(ph) + airClick) * env * gain;
    addSample(start + i, s, s);
  }
}

function addWarmGlassChord(startSec, durSec = 2.25) {
  const notes = [
    { f: 293.66, a: 0.068, delay: 0.000, pan: -0.18 }, // D4
    { f: 440.00, a: 0.054, delay: 0.018, pan:  0.16 }, // A4
    { f: 554.37, a: 0.044, delay: 0.036, pan: -0.24 }, // C#5
    { f: 659.25, a: 0.038, delay: 0.054, pan:  0.22 }, // E5
    { f: 739.99, a: 0.026, delay: 0.074, pan:  0.00 }, // F#5
    { f: 1174.66,a: 0.014, delay: 0.096, pan:  0.10 }, // D6
  ];
  for (const n of notes) {
    const s0 = Math.floor((startSec + n.delay) * SR);
    const len = Math.floor((durSec - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.030);
      const decay = Math.exp(-t * 1.45);
      const tailCut = i > len - SR * 0.30 ? Math.max(0, (len - i) / (SR * 0.30)) : 1;
      const env = atk * decay * tailCut;
      const wL = Math.sin(2 * Math.PI * (n.f - 0.20) * t) + 0.14 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.2);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.20) * t) + 0.14 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.2);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 6.00s 三幕剧时间轴 =====
// Act 1A: 思考黑点落入 + 双重感知脉冲 (0.08s -> 0.96s)
addSoftDrop(0.08, 0.16, 175, 64);
addRadarPing(0.36, 739.99, 0.026);
addRadarPing(0.60, 880.00, 0.022);

// Act 1B: 1变6分裂展开 + 6条推理连线轻响 (0.96s -> 1.64s)
addVelocityWhoosh(0.96, 0.64, 0, 100, 0.14, 280, 1800, -0.25, 0.25);
for (let k = 0; k < 6; k++) {
  addPrecisionTick(1.12 + k * 0.038, 0.034, 1046 + k * 85, -0.35 + (k / 5) * 0.70);
}

// Act 1C -> Act 2 峰速无缝切入 (1.64s -> 2.28s 落体加速冲峰 -> 2.26s 破壳引爆!)
addCollapseRiser(1.64, 0.65, 0.16);
addVelocityWhoosh(1.66, 0.64, 100, 0, 0.20, 260, 2600, -0.38, 0.0);
addSoftThump(2.26, 0.23, 165, 48); // 峰速交接点破壳重感！

// Act 2: 6 瓣涡旋切线墨锋编织 (2.26s -> 3.80s)
addVelocityWhoosh(2.26, 1.56, 22, 100, 0.21, 240, 2300, 0.0, 0.38);
addVelocityWhoosh(2.44, 1.18, 86, 94,  0.14, 440, 2800, 0.28, -0.26);
for (let k = 0; k < 6; k++) {
  addPrecisionTick(2.44 + k * 0.026, 0.044, 1360 + k * 95, -0.30 + (k / 5) * 0.60);
}

// Act 3: 3.62s 精准锁合 + 3.96s 上抬扫光 + 下方 ChatGPT 落定余韵 (直抵 5.90s!)
addSoftThump(3.62, 0.21, 134, 46);
addWarmGlassChord(3.62, 2.28);
addVelocityWhoosh(3.96, 0.86, 58, 100, 0.088, 380, 1550, -0.10, 0.10);

function softClip(x) {
  return Math.tanh(x * 1.14) * 0.94;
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
console.log(`Generated ChatGPT 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
