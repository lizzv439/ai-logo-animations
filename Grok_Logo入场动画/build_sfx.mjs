import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — Grok (xAI) 6 秒三幕定制 48kHz 立体声音效合成器
 * 音色性格：星际穿越式深空引力与相对论单色重工（奇点低频坍缩 + 视界引力嗡鸣 + -45° 相对论彗刃呼啸破空 + 双吸积弧磁吸闭环 + 深邃 A5/E5 宇宙史诗开放五度和弦）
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

let seed = 420420;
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

// 1) 相对论高速破空切风（极强方向感与低频推进力）
function addCosmicSlash(startSec, durSec, X, Y, peakGain = 0.21, baseHz = 200, sweepHz = 3400, panStart = 0.65, panEnd = -0.65) {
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

    const cutoff = Math.min(8600, baseHz + sweepHz * vNorm);
    const alpha = Math.min(0.86, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.022 * (lpL - hpL);
    hpR += 0.022 * (lpR - hpR);

    subPhase += (2 * Math.PI * (58 + 110 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.30 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, ((lpL - hpL) * 0.88 + body) * env * peakGain * gL,
                         ((lpR - hpR) * 0.88 + body) * env * peakGain * gR);
  }
}

// 2) 深空引力视界低频嗡鸣与脉冲
function addGravityPulse(timeSec, gain = 0.24, f0 = 128, f1 = 38, durSec = 0.42) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t * 22);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.006) * Math.exp(-t * 9.5);
    const s = (Math.sin(ph) * 0.82 + Math.sin(ph * 2) * 0.18 * Math.exp(-t * 16)) * env * gain;
    addSample(start + i, s, s);
  }
}

// 3) 相对论彗刃充能上升音 (AE 90/0)
function addRelativisticRiser(startSec, durSec, peakGain = 0.18) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 90, 0);
    const freq = 55.0 + 245 * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(u, 1.3) * Math.min(1, (1 - u) / 0.05);
    const pan = 0.62 * (1 - p * 0.6); // 自右上外太空呼啸逼近！
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    const s = (Math.sin(ph) * 0.72 + Math.sin(ph * 2) * 0.22 + Math.sin(ph * 3) * 0.06) * env * peakGain;
    addSample(start + i, s * gL, s * gR);
  }
}

// 4) 金属奇点高频微响 (Singularity Metallic Ping)
function addSingularityPing(timeSec, freq = 1318.5, gain = 0.095) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.65 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.002) * Math.exp(-t * 6.5);
    const s = (Math.sin(2 * Math.PI * freq * t) * 0.62 +
               Math.sin(2 * Math.PI * freq * 1.5 * t) * 0.26 * Math.exp(-t * 9) +
               Math.sin(2 * Math.PI * freq * 2.756 * t) * 0.12 * Math.exp(-t * 18)) * env * gain;
    addSample(start + i, s, s);
  }
}

// 5) 宏阔深空 Aadd9(no3) / 开放五度宇宙史诗铜管合成和弦（星际穿越般克制磅礴！3.30s -> 5.92s）
function addInterstellarChord(startSec, durSec = 2.62) {
  const notes = [
    { f:  55.00, a: 0.062, delay: 0.000, pan: -0.06 }, // A1 深邃黑洞极低根音
    { f: 110.00, a: 0.056, delay: 0.014, pan:  0.08 }, // A2
    { f: 164.81, a: 0.048, delay: 0.032, pan: -0.22 }, // E3 纯五度太空苍茫张力
    { f: 220.00, a: 0.042, delay: 0.050, pan:  0.22 }, // A3
    { f: 246.94, a: 0.036, delay: 0.072, pan: -0.16 }, // B3 (sus2 / 9th 浩瀚理性)
    { f: 329.63, a: 0.032, delay: 0.094, pan:  0.16 }, // E4
    { f: 493.88, a: 0.020, delay: 0.120, pan:  0.00 }, // B4 极简冷银高音
  ];
  for (const n of notes) {
    const s0 = Math.floor((startSec + n.delay) * SR);
    const len = Math.floor((durSec - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.042);
      const decay = Math.exp(-t * 1.18);
      const tailCut = i > len - SR * 0.38 ? Math.max(0, (len - i) / (SR * 0.38)) : 1;
      const env = atk * decay * tailCut;
      const wL = Math.sin(2 * Math.PI * (n.f - 0.18) * t) + 0.20 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 3.8);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.18) * t) + 0.20 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 3.8);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 Grok 6.00s 三幕剧时间轴 =====
// Act 1A: 奇点凝聚坍缩 + 黑洞事件视界展开 (0.08s -> 1.10s)
addGravityPulse(0.10, 0.18, 108, 42, 0.55);
addCosmicSlash(0.12, 0.78, 0, 100, 0.11, 220, 1600, -0.30, 0.30);

// Act 1B: -45° 瞄准激光锁定 + 相对论彗刃加速逼近 (1.10s -> 2.24s)
addSingularityPing(1.12, 1760.0, 0.055);
addRelativisticRiser(1.50, 0.74, 0.18);
addCosmicSlash(1.54, 0.70, 90, 0, 0.19, 260, 3200, 0.65, 0.15);

// Act 2: 2.22s 彗刃破空洞穿事件视界 -> 2.46s 双吸积弧对称高速合拢 -> 3.30s 引力震波定格!
addGravityPulse(2.22, 0.28, 146, 38, 0.44);
addCosmicSlash(2.22, 0.84, 10, 100, 0.23, 240, 3600, 0.60, -0.62); // 破空主斩！
addCosmicSlash(2.48, 0.88, 16, 100, 0.15, 320, 2200, -0.45, 0.45); // 双吸积弧合拢！

// Act 3: 3.30s 视界锁合震波 + 浩瀚深空开放五度和弦 + 3.84s 笃定上抬与液态铂银扫光
addGravityPulse(3.30, 0.22, 118, 38, 0.45);
addSingularityPing(3.30, 880.0, 0.085);
addInterstellarChord(3.30, 2.62);
addCosmicSlash(3.84, 0.88, 58, 100, 0.080, 360, 1700, -0.18, 0.18);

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
console.log(`Generated Grok 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
