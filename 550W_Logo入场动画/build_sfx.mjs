import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — 550W [MOSS] 官方波浪翻转双义体 Logo 6.00s 三幕定制 48kHz 立体声音效合成器
 * 音色性格：硬核宇航工业与深空压迫科幻质感
 *   - Act 1A (0.04s -> 1.18s): UEG 量子校准轴展开 + 精密雷达四连脉冲 + 量子正弦载波低频共振
 *   - Act 1B (1.18s -> 2.08s): 蓝转猩红 MOSS 觉醒警报提示 + AE(88/0) 压迫性冲峰上升
 *   - Act 2  (2.08s -> 3.66s): 峰速不断速接管 + 猩红斜刃与波浪线束激光蚀刻绘出 MOSS + Dsus2/Dm(add9) 史诗科幻铜管和弦
 *   - Act 3A (3.66s -> 4.58s): MOSS -> 550W 180° 陀螺精密伺服高速翻转 (AE 80/94 立体声扫像) + 4.54s 磁吸重型快门锁死！
 *   - Act 3B (4.34s -> 5.10s): 双语铭文升起微光扫描 + 5.10s -> 6.00s 宏阔冷峻余韵定格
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

let seed = 5502026;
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

// 1) 宇航机械伺服气旋 (Aerospace Servo Whoosh)
function addServoWhoosh(startSec, durSec, X, Y, peakGain = 0.18, baseHz = 220, sweepHz = 2800, panStart = -0.45, panEnd = 0.45) {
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

    const cutoff = Math.min(8600, baseHz + sweepHz * vNorm);
    const alpha = Math.min(0.86, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.022 * (lpL - hpL);
    hpR += 0.022 * (lpR - hpR);

    subPhase += (2 * Math.PI * (62 + 145 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.28 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(
      start + i,
      ((lpL - hpL) * 0.88 + body) * env * peakGain * gL,
      ((lpR - hpR) * 0.88 + body) * env * peakGain * gR
    );
  }
}

// 2) UEG 量子校准脉冲滴答 (Telemetry Radar Ping)
function addRadarTick(timeSec, freq = 1760, gain = 0.052, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.13 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.0015) * Math.exp(-t * 46);
    const s = (Math.sin(2 * Math.PI * freq * t) * 0.72 + Math.sin(2 * Math.PI * freq * 1.5 * t) * 0.28) * env;
    addSample(start + i, s * gL, s * gR);
  }
}

// 3) 猩红觉醒量子蓄能冲峰 (AE 88/0 -> Peak at 2.08s)
function addQuantumRiser(startSec, durSec, peakGain = 0.20) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 88, 0);
    const freq = 58.27 + 255 * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(u, 1.25) * Math.min(1, (1 - u) / 0.045);
    const s = (Math.sin(ph) * 0.68 + Math.sin(ph * 2) * 0.23 + Math.sin(ph * 3) * 0.09) * env * peakGain;
    addSample(start + i, s, s);
  }
}

// 4) 激光矢量绘线精密微嘶 (Vector Trim-Path Etch)
function addLaserEtch(startSec, durSec, gain = 0.085, fStart = 1800, fEnd = 680, panStart = -0.35, panEnd = 0.45) {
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
    const s = (Math.sin(ph) * 0.58 + Math.sin(ph * 2.01) * 0.26 + rand() * 0.16) * env * gain;
    const pan = panStart + (panEnd - panStart) * p;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, s * gL, s * gR);
  }
}

// 5) 宇航机械快门磁吸锁扣 + 深空低频定音冲击
function addShutterClick(timeSec, gain = 0.18) {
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
      Math.sin(2 * Math.PI * 1174.66 * t) * 0.45 +
      Math.sin(2 * Math.PI * 2349.32 * t) * 0.30 * Math.exp(-t * 30) +
      hp * 0.45
    ) * env * gain;
    addSample(start + i, metal, metal);
  }
}

function addQuantumSub(timeSec, gain = 0.26, f0 = 138, f1 = 38, durSec = 0.46) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t * 24);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.005) * Math.exp(-t * 8.8);
    const s = (Math.sin(ph) * 0.84 + Math.sin(ph * 2) * 0.16 * Math.exp(-t * 15)) * env * gain;
    addSample(start + i, s, s);
  }
}

// 6) 史诗冷峻 Dm(add9) / Dsus2 量子铜管合成和弦（3.06s MOSS 成型绽放 -> 5.92s 余韵收尾）
function addMossAnthemChord(startSec, durSec = 2.86) {
  const notes = [
    { f:  73.42, a: 0.064, delay: 0.000, pan: -0.06 }, // D2 量子底音
    { f: 146.83, a: 0.056, delay: 0.016, pan:  0.08 }, // D3
    { f: 220.00, a: 0.048, delay: 0.032, pan: -0.22 }, // A3 纯五度冷峻张力
    { f: 261.63, a: 0.034, delay: 0.052, pan:  0.22 }, // C4 科幻宿命七度
    { f: 329.63, a: 0.036, delay: 0.072, pan: -0.14 }, // E4 宏阔九度
    { f: 440.00, a: 0.025, delay: 0.096, pan:  0.14 }, // A4
    { f: 587.33, a: 0.017, delay: 0.120, pan:  0.00 }, // D5 高空冷辉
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

// ===== 毫秒级锁定 550W [MOSS] 官方波浪双义体 6.00s 三幕时间轴 =====
// Act 1A: UEG 量子校准网格展开 (0.04s) + 精密雷达四连脉冲
addServoWhoosh(0.04, 0.74, 0, 100, 0.12, 240, 1850, -0.35, 0.35);
addRadarTick(0.20, 1760.0, 0.052, -0.30);
addRadarTick(0.44, 2093.0, 0.048,  0.30);
addRadarTick(0.68, 2349.3, 0.046, -0.20);
addRadarTick(0.92, 1760.0, 0.044,  0.20);

// Act 1B: 1.18s 蓝转猩红觉醒警报 + AE(88/0) 蓄能冲峰直达 2.08s 最高速度
addRadarTick(1.22, 880.0, 0.078, 0.00);
addQuantumRiser(1.18, 0.90, 0.20);
addServoWhoosh(1.22, 0.86, 88, 0, 0.18, 210, 2950, -0.45, 0.45);

// Act 2: 2.08s 峰速接管 -> 猩红斜刃与波浪线束激光绘出 MOSS (2.08s -> 3.10s)
addQuantumSub(2.08, 0.27, 144, 38, 0.46);
addShutterClick(2.08, 0.15);
addLaserEtch(2.08, 0.92, 0.088, 1760, 620, -0.25, 0.55);
addServoWhoosh(2.10, 0.94, 12, 100, 0.17, 260, 2500, -0.30, 0.48);

// 3.06s: MOSS 成型反光 + 史诗深空和弦绽放
addQuantumSub(3.06, 0.18, 114, 38, 0.42);
addMossAnthemChord(3.06, 2.86);

// Act 3A: 3.66s -> 4.58s 传奇 180° 陀螺精密翻转 (MOSS -> 550W) + 4.54s 磁吸重型锁扣！
addRadarTick(3.64, 1318.5, 0.056, -0.18);
addServoWhoosh(3.66, 0.92, 80, 94, 0.22, 230, 3400, -0.58, 0.58);
addShutterClick(4.54, 0.20);
addQuantumSub(4.54, 0.24, 132, 40, 0.44);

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

const outWav = path.join(__dirname, 'sfx_track.wav');
fs.writeFileSync(outWav, buf);
console.log(`Generated 550W [MOSS] Ambigram 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
