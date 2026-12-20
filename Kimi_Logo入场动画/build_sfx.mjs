import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — Kimi (Moonshot AI) 6 秒三幕定制 48kHz 立体声音效合成器
 * 音色性格：澄澈月光晶簇与建筑刀锋质感（新月星轨滑音 + 月晕空灵钟鸣 + 45°引力弹射 + 三笔锋锐切风 + 蓝滴清脆星落定音 + Emaj9 月辉暖和弦）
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

let seed = 178301;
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

// 1) 清冽空气刃扫风（适配 Kimi 极简月光星轨与三笔锐利切入）
function addAirBlade(startSec, durSec, X, Y, peakGain = 0.17, baseHz = 260, sweepHz = 2600, panStart = -0.4, panEnd = 0.4) {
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

    const cutoff = Math.min(7800, baseHz + sweepHz * vNorm);
    const alpha = Math.min(0.86, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.025 * (lpL - hpL);
    hpR += 0.025 * (lpR - hpR);

    subPhase += (2 * Math.PI * (76 + 118 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.20 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, ((lpL - hpL) * 0.92 + body) * env * peakGain * gL,
                         ((lpR - hpR) * 0.92 + body) * env * peakGain * gR);
  }
}

// 2) 空灵月光星晶钟鸣 (Moonshot Glass Bell)
function addMoonChime(timeSec, freq, gain = 0.095, decayRate = 4.2, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(1.25 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.005) * Math.exp(-t * decayRate);
    const s = (Math.sin(2 * Math.PI * freq * t) * 0.72 +
               Math.sin(2 * Math.PI * freq * 2.0 * t) * 0.20 * Math.exp(-t * 8.5) +
               Math.sin(2 * Math.PI * freq * 3.004 * t) * 0.08 * Math.exp(-t * 14.0)) * env;
    addSample(start + i, s * gL, s * gR);
  }
}

// 3) 45° 引力蓄能冲峰上升音 (AE 90/0)
function addChargeRiser(startSec, durSec, peakGain = 0.16) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 90, 0);
    const freq = 72 + 210 * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(u, 1.25) * Math.min(1, (1 - u) / 0.05);
    const s = (Math.sin(ph) * 0.74 + Math.sin(ph * 2) * 0.26) * env * peakGain;
    addSample(start + i, s, s);
  }
}

// 4) 紧凑建筑质感低频定音脉冲
function addImpactSub(timeSec, gain = 0.22, f0 = 152, f1 = 46) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.28 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t * 34);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 14.5);
    const s = Math.sin(ph) * env * gain;
    addSample(start + i, s, s);
  }
}

// 5) 蓝点落位标志性清澈水滴晶瞬态 (Signature Blue Droplet Ping)
function addDropletPing(timeSec, gain = 0.15) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.55 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    // 微妙向上滑频水滴质感 + E6 晶亮泛音
    const f = 1318.51 * (1 + 0.045 * Math.exp(-t * 42));
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * 6.8);
    const s = (Math.sin(ph) * 0.72 + Math.sin(ph * 2.0) * 0.24 * Math.exp(-t * 12) + Math.sin(2 * Math.PI * 1975.53 * t) * 0.18 * Math.exp(-t * 9)) * env * gain;
    addSample(start + i, s * 0.92, s * 1.08); // 微微偏右呼应右上蓝点方位！
  }
}

// 6) 澄澈广袤 Emaj9 月光空灵暖和弦（3.42s -> 5.92s）
function addMoonlightChord(startSec, durSec = 2.50) {
  const notes = [
    { f:  82.41, a: 0.052, delay: 0.000, pan: -0.10 }, // E2 深邃太空根音
    { f: 164.81, a: 0.050, delay: 0.015, pan:  0.12 }, // E3
    { f: 246.94, a: 0.044, delay: 0.032, pan: -0.22 }, // B3 纯五度月光空间感
    { f: 311.13, a: 0.038, delay: 0.052, pan:  0.22 }, // D#4 (maj7 清冷浪漫)
    { f: 369.99, a: 0.034, delay: 0.072, pan: -0.14 }, // F#4 (9th 舒展微光)
    { f: 493.88, a: 0.024, delay: 0.098, pan:  0.16 }, // B4
    { f: 659.25, a: 0.018, delay: 0.124, pan:  0.04 }, // E5 月辉顶音
  ];
  for (const n of notes) {
    const s0 = Math.floor((startSec + n.delay) * SR);
    const len = Math.floor((durSec - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.035);
      const decay = Math.exp(-t * 1.32);
      const tailCut = i > len - SR * 0.36 ? Math.max(0, (len - i) / (SR * 0.36)) : 1;
      const env = atk * decay * tailCut;
      const wL = Math.sin(2 * Math.PI * (n.f - 0.22) * t) + 0.16 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.2);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.22) * t) + 0.16 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.2);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 Kimi 6.00s 三幕剧时间轴 =====
// Act 1A: 蓝星月弧滑入 (0.08s) + 双重月晕空灵泛音 (0.58s)
addAirBlade(0.08, 0.78, 0, 100, 0.13, 300, 2200, -0.58, 0.00);
addMoonChime(0.58, 659.25, 0.075, 3.6, -0.08);
addMoonChime(0.68, 987.77, 0.052, 4.4,  0.14);

// Act 1B: 45° 蓝星弹射 (1.06s) + 双黑锋聚能冲峰 (1.56s -> 2.24s)
addAirBlade(1.06, 0.62, 0, 100, 0.14, 420, 2900, 0.00, 0.52);
addMoonChime(1.08, 1318.51, 0.055, 6.2, 0.32);
addChargeRiser(1.56, 0.68, 0.16);
addAirBlade(1.60, 0.64, 90, 0, 0.17, 260, 2600, -0.18, 0.18);

// Act 2: 三笔锋锐成 K (2.22s 竖柱 -> 2.44s 斜臂 -> 2.74s 弧尾) + 蓝点星落 (2.94s -> 3.42s)
addImpactSub(2.22, 0.22, 152, 48);
addAirBlade(2.22, 0.52, 12, 100, 0.19, 260, 2700, -0.32, -0.26); // 竖柱下劈
addAirBlade(2.44, 0.56, 14, 100, 0.19, 340, 3000,  0.38, -0.10); // -45° 斜臂斩入
addImpactSub(2.74, 0.16, 136, 52);
addAirBlade(2.74, 0.68, 18, 100, 0.18, 280, 2400, -0.05,  0.42); // 弧形下踢尾扫出
addAirBlade(2.94, 0.58, 14, 100, 0.13, 520, 2600,  0.54,  0.24); // 蓝滴沿 -45° 回落

// Act 3: 3.40s 蓝点清澈晶落定格 + Emaj9 月光和弦 + 3.84s 优雅上抬与扫光
addDropletPing(3.40, 0.16);
addImpactSub(3.42, 0.18, 124, 44);
addMoonlightChord(3.42, 2.50);
addAirBlade(3.84, 0.88, 58, 100, 0.080, 420, 1750, -0.16, 0.16);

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
console.log(`Generated Kimi 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
