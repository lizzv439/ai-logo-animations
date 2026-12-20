import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx_v2.mjs — 550W [MOSS] 黑红纯血工业版 6.00s 定制 48kHz 立体声音效合成器
 * 音色性格：去除所有轻快高音雷达滴答，全面转为冷峻厚重的重工业宇航钛金机械质感！
 *   - Act 1A (0.04s -> 1.16s): 重型朱红对开光圈低沉共振 + 钛金机械斜刃咬合 + 曜石双翼卡尺锁合
 *   - Act 1B (1.16s -> 2.08s): 猩红低频脉冲觉醒 + AE(88/0) 重型量子压迫蓄能冲峰
 *   - Act 2  (2.08s -> 3.66s): 峰速不断速激光矢量蚀刻 MOSS + Dm(add9) 史诗冷峻科幻铜管和弦
 *   - Act 3A (3.66s -> 4.58s): 180° 陀螺刚体高速翻转 (AE 80/94 宽立体声扫像) + 4.54s 磁吸重型快门锁死！
 *   - Act 3B (4.34s -> 6.00s): 双语铭文升起微光扫描 + 0.90s 深空余韵定格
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

let seed = 5509988;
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

// 1) 重型宇航机械伺服气旋 (Heavy Industrial Servo Whoosh)
function addServoWhoosh(startSec, durSec, X, Y, peakGain = 0.19, baseHz = 180, sweepHz = 2600, panStart = -0.45, panEnd = 0.45) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let lpL = 0, lpR = 0, hpL = 0, hpR = 0;
  let subPhase = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const rawV = Math.min(7.2, aeVel(u, X, Y));
    const vNorm = Math.pow(rawV / 7.2, 0.62);
    const fade = Math.min(1, u / 0.035) * Math.min(1, (1 - u) / 0.10);
    const env = vNorm * fade;

    const cutoff = Math.min(8200, baseHz + sweepHz * vNorm);
    const alpha = Math.min(0.86, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.020 * (lpL - hpL);
    hpR += 0.020 * (lpR - hpR);

    subPhase += (2 * Math.PI * (55 + 135 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.34 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(
      start + i,
      ((lpL - hpL) * 0.85 + body) * env * peakGain * gL,
      ((lpR - hpR) * 0.85 + body) * env * peakGain * gR
    );
  }
}

// 2) 重工业钛金机械卡榫咬合 (Low-Mid Machined Detent — replacing high blue radar beeps!)
function addHeavyDetent(timeSec, baseFreq = 420, gain = 0.14, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.18 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  let hp = 0, prev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const r = rand();
    hp = r - prev * 0.68;
    prev = r;
    const env = Math.min(1, t / 0.0018) * Math.exp(-t * 36);
    const sub = Math.sin(2 * Math.PI * (baseFreq * 0.25) * t) * Math.exp(-t * 22) * 0.55;
    const metal = (
      Math.sin(2 * Math.PI * baseFreq * t) * 0.42 +
      Math.sin(2 * Math.PI * baseFreq * 1.498 * t) * 0.26 * Math.exp(-t * 28) +
      hp * 0.38
    ) * env;
    addSample(start + i, (metal + sub * 0.35) * gL, (metal + sub * 0.35) * gR);
  }
}

// 3) 低温深空量子主机底噪共振 (Cold Monolith Drone Hum, 0.04s -> 2.15s)
function addMonolithDrone(startSec, durSec, gain = 0.075) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const t = i / SR;
    const env = Math.min(1, u / 0.18) * Math.min(1, (1 - u) / 0.08);
    // D2 (73.42Hz) + A2 (110Hz) cold brooding fifth
    const wL = Math.sin(2 * Math.PI * 73.25 * t) * 0.68 + Math.sin(2 * Math.PI * 110.0 * t) * 0.32;
    const wR = Math.sin(2 * Math.PI * 73.58 * t) * 0.68 + Math.sin(2 * Math.PI * 109.8 * t) * 0.32;
    addSample(start + i, wL * env * gain, wR * env * gain);
  }
}

// 4) 猩红重型蓄能冲峰 (AE 88/0 -> Peak at 2.06s)
function addQuantumRiser(startSec, durSec, peakGain = 0.21) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 88, 0);
    const freq = 55.0 + 245 * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(u, 1.25) * Math.min(1, (1 - u) / 0.045);
    const s = (Math.sin(ph) * 0.68 + Math.sin(ph * 2) * 0.23 + Math.sin(ph * 3) * 0.09) * env * peakGain;
    addSample(start + i, s, s);
  }
}

// 5) 激光矢量蚀刻 (Vector Trim-Path Etch)
function addLaserEtch(startSec, durSec, gain = 0.082, fStart = 1520, fEnd = 560, panStart = -0.25, panEnd = 0.55) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 12, 100);
    const vel = Math.min(5.0, aeVel(u, 12, 100)) / 5.0;
    const freq = fStart + (fEnd - fStart) * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(vel, 0.55) * Math.min(1, u / 0.03) * Math.min(1, (1 - u) / 0.14);
    const s = (Math.sin(ph) * 0.58 + Math.sin(ph * 2.01) * 0.24 + rand() * 0.18) * env * gain;
    const pan = panStart + (panEnd - panStart) * p;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, s * gL, s * gR);
  }
}

// 6) 宇航机械快门磁吸锁扣 + 深空低频定音冲击
function addShutterClick(timeSec, gain = 0.19) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.16 * SR);
  let hp = 0, prev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const r = rand();
    hp = r - prev * 0.72;
    prev = r;
    const env = Math.min(1, t / 0.0014) * Math.exp(-t * 42);
    const metal = (
      Math.sin(2 * Math.PI * 1174.66 * t) * 0.44 +
      Math.sin(2 * Math.PI * 2349.32 * t) * 0.28 * Math.exp(-t * 30) +
      hp * 0.46
    ) * env * gain;
    addSample(start + i, metal, metal);
  }
}

function addQuantumSub(timeSec, gain = 0.27, f0 = 136, f1 = 36, durSec = 0.48) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t * 24);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.005) * Math.exp(-t * 8.6);
    const s = (Math.sin(ph) * 0.84 + Math.sin(ph * 2) * 0.16 * Math.exp(-t * 15)) * env * gain;
    addSample(start + i, s, s);
  }
}

// 7) 史诗冷峻 Dm(add9) 量子铜管合成和弦（3.06s -> 5.92s）
function addMossAnthemChord(startSec, durSec = 2.86) {
  const notes = [
    { f:  73.42, a: 0.066, delay: 0.000, pan: -0.06 },
    { f: 146.83, a: 0.056, delay: 0.016, pan:  0.08 },
    { f: 220.00, a: 0.048, delay: 0.032, pan: -0.22 },
    { f: 261.63, a: 0.034, delay: 0.052, pan:  0.22 },
    { f: 329.63, a: 0.036, delay: 0.072, pan: -0.14 },
    { f: 440.00, a: 0.025, delay: 0.096, pan:  0.14 },
    { f: 587.33, a: 0.017, delay: 0.120, pan:  0.00 },
  ];
  for (const n of notes) {
    const s0 = Math.floor((startSec + n.delay) * SR);
    const len = Math.floor((durSec - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.055);
      const decay = Math.exp(-t * 0.96);
      const tailCut = i > len - SR * 0.44 ? Math.max(0, (len - i) / (SR * 0.44)) : 1;
      const env = atk * decay * tailCut;
      const wL = Math.sin(2 * Math.PI * (n.f - 0.22) * t) + 0.24 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 2.8);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.22) * t) + 0.24 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 2.8);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 550W [MOSS] 黑红纯血工业版 6.00s 三幕时间轴 =====
// Act 1A: 冷峻量子主机底音 + 重型朱红对开光圈展开 + 曜石双翼与猩红斜刃精密机械卡榫咬合
addMonolithDrone(0.04, 2.08, 0.072);
addQuantumSub(0.06, 0.20, 118, 38, 0.36);
addServoWhoosh(0.04, 0.86, 0, 100, 0.15, 160, 1750, -0.30, 0.30);
addHeavyDetent(0.24, 380, 0.13, -0.35); // 左曜石折翼展开卡榫
addHeavyDetent(0.38, 520, 0.15,  0.00); // 中央猩红斜刃切出！
addHeavyDetent(0.56, 440, 0.12,  0.35); // 右曜石双弧展开卡榫

// Act 1B: 1.12s 猩红脉冲触发 + 重型 AE(88/0) 机械旋聚冲峰至 2.06s
addQuantumSub(1.12, 0.18, 108, 38, 0.32);
addQuantumRiser(1.12, 0.94, 0.21);
addServoWhoosh(1.14, 0.92, 88, 0, 0.19, 190, 2900, -0.45, 0.45);

// Act 2: 2.06s 峰速接管 -> 矢量蚀刻绘出 MOSS (2.06s -> 3.16s)
addQuantumSub(2.06, 0.27, 144, 38, 0.46);
addShutterClick(2.06, 0.16);
addLaserEtch(2.06, 0.92, 0.084, 1520, 560, -0.25, 0.55);
addServoWhoosh(2.08, 0.94, 12, 100, 0.17, 240, 2400, -0.30, 0.48);

// 3.06s: MOSS 成型定格 + 史诗冷峻铜管和弦绽放
addQuantumSub(3.06, 0.18, 114, 38, 0.42);
addMossAnthemChord(3.06, 2.86);

// Act 3A: 3.66s -> 4.58s 传奇 180° 陀螺刚体翻转 (MOSS -> 550W) + 4.54s 磁吸重型快门锁死！
addHeavyDetent(3.66, 620, 0.11, -0.20);
addServoWhoosh(3.66, 0.92, 80, 94, 0.22, 220, 3400, -0.58, 0.58);
addShutterClick(4.54, 0.21);
addQuantumSub(4.54, 0.25, 132, 38, 0.46);

// Act 3B: 4.34s -> 5.10s 官方双语铭文微光升起
addServoWhoosh(4.34, 0.72, 14, 100, 0.075, 420, 1700, 0.20, -0.20);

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

const outWav = path.join(__dirname, 'sfx_track_v2.wav');
fs.writeFileSync(outWav, buf);
console.log(`Generated 550W [MOSS] v2 Obsidian-Crimson SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
