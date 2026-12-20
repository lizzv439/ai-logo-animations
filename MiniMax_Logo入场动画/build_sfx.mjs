import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — MiniMax 6 秒三幕大片定制 48kHz 立体声音效合成器
 * 音色性格：现代多模态模拟合成器律动（立体声基线扫频 + 9段频谱柔和琶音 + 双波左->中->右疾驰 + 断口接力火花 + Amaj9 暖电钢和弦）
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

let seed = 216780;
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

// 1) 现代模拟合成器立体声扫频气声
function addSynthWhoosh(startSec, durSec, X, Y, peakGain = 0.18, baseHz = 240, sweepHz = 2500, panStart = -0.5, panEnd = 0.5) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let lpL = 0, lpR = 0, hpL = 0, hpR = 0;
  let subPhase = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const rawV = Math.min(7.0, aeVel(u, X, Y));
    const vNorm = Math.pow(rawV / 7.0, 0.65);
    const fade = Math.min(1, u / 0.05) * Math.min(1, (1 - u) / 0.12);
    const env = vNorm * fade;

    const cutoff = Math.min(7200, baseHz + sweepHz * vNorm);
    const alpha = Math.min(0.86, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.02 * (lpL - hpL);
    hpR += 0.02 * (lpR - hpR);

    subPhase += (2 * Math.PI * (82 + 125 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.22 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, ((lpL - hpL) * 0.90 + body) * env * peakGain * gL,
                         ((lpR - hpR) * 0.90 + body) * env * peakGain * gR);
  }
}

// 2) 柔和模块化电音琶音拨弹 (Soft Synth Arp Pluck)
function addArpPluck(timeSec, freq, gain = 0.044, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.22 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 17.0);
    // 三角/正弦柔和混合音色，充满温暖电子音乐质感
    const s = (Math.sin(2 * Math.PI * freq * t) * 0.72 +
               Math.sin(2 * Math.PI * freq * 2.0 * t) * 0.20 * Math.exp(-t * 26) +
               Math.sin(2 * Math.PI * freq * 3.0 * t) * 0.08 * Math.exp(-t * 40)) * env;
    addSample(start + i, s * gL, s * gR);
  }
}

// 3) 频谱向左汇流冲峰上升音 (AE 88/0)
function addWaveRiser(startSec, durSec, peakGain = 0.16) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 88, 0);
    const freq = 66 + 174 * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(u, 1.2) * Math.min(1, (1 - u) / 0.06);
    const pan = 0.25 - 0.65 * p; // 从中向右向左端起笔点极速汇拢！
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    const s = (Math.sin(ph) * 0.76 + Math.sin(ph * 2) * 0.24) * env * peakGain;
    addSample(start + i, s * gL, s * gR);
  }
}

// 4) 中轴断口火花接力清脆瞬态 (Relay Spark Click)
function addRelaySpark(timeSec, gain = 0.14) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.14 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.002) * Math.exp(-t * 48);
    const s = (Math.sin(2 * Math.PI * 1318.5 * t) * 0.55 +
               Math.sin(2 * Math.PI * 1975.5 * t) * 0.30 +
               Math.sin(2 * Math.PI * 110 * t) * Math.exp(-t * 25) * 0.35) * env * gain;
    addSample(start + i, s, s);
  }
}

// 5) 紧凑现代低频定音脉冲
function addPunchSub(timeSec, gain = 0.22, f0 = 140, f1 = 48) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.28 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t * 32);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.005) * Math.exp(-t * 14);
    const s = Math.sin(ph) * env * gain;
    addSample(start + i, s, s);
  }
}

// 6) 现代华丽 Amaj9 模拟暖电钢和弦（极契合 MiniMax 音乐与多模态创造力！）
function addLushAnalogChord(startSec, durSec = 2.42) {
  const notes = [
    { f: 110.00, a: 0.056, delay: 0.000, pan: -0.14 }, // A2 暖厚贝斯根音
    { f: 220.00, a: 0.054, delay: 0.015, pan:  0.14 }, // A3
    { f: 277.18, a: 0.046, delay: 0.032, pan: -0.22 }, // C#4
    { f: 329.63, a: 0.042, delay: 0.048, pan:  0.22 }, // E4
    { f: 415.30, a: 0.038, delay: 0.068, pan: -0.10 }, // G#4 (maj7 现代霓虹浪漫感)
    { f: 493.88, a: 0.032, delay: 0.088, pan:  0.12 }, // B4 (9th 明快舒展)
    { f: 659.25, a: 0.018, delay: 0.112, pan:  0.00 }, // E5 晶亮泛音
  ];
  for (const n of notes) {
    const s0 = Math.floor((startSec + n.delay) * SR);
    const len = Math.floor((durSec - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.030);
      const decay = Math.exp(-t * 1.38);
      const tailCut = i > len - SR * 0.34 ? Math.max(0, (len - i) / (SR * 0.34)) : 1;
      const env = atk * decay * tailCut;
      // 轻柔模拟 chorus 失谐增加华丽宽广度
      const wL = Math.sin(2 * Math.PI * (n.f - 0.25) * t) + 0.18 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.5);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.25) * t) + 0.18 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.5);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 MiniMax 6.00s 三幕剧时间轴 =====
// Act 1A: 声学基线自左向右疾驰划破 + 心跳 Sub (0.08s -> 0.85s)
addSynthWhoosh(0.08, 0.64, 0, 100, 0.14, 240, 2000, -0.60, 0.55);
addPunchSub(0.32, 0.16, 120, 48);

// Act 1B: 9 频段频谱柱从中心对称跃出 + 轻盈 A 大调五声琶音点触 (0.86s -> 1.66s)
const arpNotes = [
  { t: 0.88, f: 440.00, pan:  0.00 },
  { t: 0.94, f: 554.37, pan: -0.22 },
  { t: 1.00, f: 659.25, pan:  0.22 },
  { t: 1.06, f: 880.00, pan: -0.38 },
  { t: 1.12, f: 987.77, pan:  0.38 },
  { t: 1.24, f: 1108.73,pan:  0.00 },
];
for (const a of arpNotes) addArpPluck(a.t, a.f, 0.036, a.pan);

// 频谱向左端起笔点极速汇流冲峰 (1.66s -> 2.24s)
addWaveRiser(1.66, 0.59, 0.16);
addSynthWhoosh(1.68, 0.56, 88, 0, 0.18, 280, 2600, 0.30, -0.45);

// Act 2: 双声波丝带左->中->右无缝接力疾驰！
addPunchSub(2.22, 0.21, 148, 50); // 左波启动！
addSynthWhoosh(2.22, 0.68, 16, 62, 0.20, 300, 2700, -0.50, 0.00);
addRelaySpark(2.74, 0.15);        // 中轴断口瞬跃接力火花！
addSynthWhoosh(2.74, 0.90, 12, 100, 0.20, 320, 2800, 0.00, 0.52);

// Act 3: 3.52s 完美落位 + Amaj9 暖电钢和弦 (延展至 5.92s!) + 扫光上抬微风
addPunchSub(3.52, 0.19, 132, 46);
addLushAnalogChord(3.52, 2.40);
addSynthWhoosh(3.84, 0.90, 58, 100, 0.084, 380, 1650, -0.20, 0.20);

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
console.log(`Generated MiniMax 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
