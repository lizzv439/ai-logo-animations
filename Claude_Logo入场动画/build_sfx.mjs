import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — Claude 6 秒三幕大片定制 48kHz 立体声音效合成器
 * Act 1 (0.00-2.26s): 丝绸暖陶一笔划入 + 落笔涟漪木琴泛音 + 12星雏点聚能上升
 * Act 2 (2.26-3.70s): 峰速引爆12射线星芒绽放 + 五声音阶星火拨弦
 * Act 3 (3.70-6.00s): 暖白扫光微抬 + Fmaj9 暖木钢琴和弦悠长收尾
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

let seed = 775799;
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

// 丝绒气流扫频（运笔入画、坍缩、绽放通用）
function addVelvetWhoosh(startSec, durSec, X, Y, peakGain = 0.17, baseHz = 210, sweepHz = 1850, panStart = -0.35, panEnd = 0.35) {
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

    const cutoff = Math.min(5400, baseHz + sweepHz * vNorm);
    const alpha = Math.min(0.80, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.02 * (lpL - hpL);
    hpR += 0.02 * (lpR - hpR);

    subPhase += (2 * Math.PI * (88 + 95 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.22 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, ((lpL - hpL) * 0.88 + body) * env * peakGain * gL,
                         ((lpR - hpR) * 0.88 + body) * env * peakGain * gR);
  }
}

// 向心聚能温暖大提琴上行蓄力 (AE 100/0)
function addWarmRiser(startSec, durSec, peakGain = 0.15) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 100, 0);
    const f = 68 + 150 * p;
    ph += (2 * Math.PI * f) / SR;
    const env = Math.pow(u, 1.35) * Math.min(1, (1 - u) / 0.06);
    const s = (Math.sin(ph) * 0.78 + Math.sin(ph * 2) * 0.16 + Math.sin(ph * 3) * 0.06) * env * peakGain;
    addSample(start + i, s, s);
  }
}

// 思想星火微拨弦/温润木琴泛音
function addSparkPluck(timeSec, freq, gain = 0.036, pan = 0, decayRate = 15.0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.32 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * decayRate);
    const s = (Math.sin(2 * Math.PI * freq * t) * 0.78 +
               Math.sin(2 * Math.PI * freq * 2.0 * t) * 0.16 * Math.exp(-t * 24) +
               Math.sin(2 * Math.PI * freq * 3.0 * t) * 0.06 * Math.exp(-t * 42)) * env;
    addSample(start + i, s * gL, s * gR);
  }
}

function addOrganicThump(timeSec, gain = 0.21) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.30 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = 52 + 82 * Math.exp(-t * 28);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.006) * Math.exp(-t * 12.5);
    const s = (Math.sin(ph) * 0.88 + Math.sin(ph * 2) * 0.12 * Math.exp(-t * 30)) * env * gain;
    addSample(start + i, s, s);
  }
}

function addWarmStudioChord(startSec, durSec = 2.40) {
  const notes = [
    { f: 174.61, a: 0.064, delay: 0.000, pan: -0.14 }, // F3
    { f: 261.63, a: 0.056, delay: 0.018, pan:  0.14 }, // C4
    { f: 329.63, a: 0.048, delay: 0.036, pan: -0.22 }, // E4
    { f: 392.00, a: 0.042, delay: 0.054, pan:  0.22 }, // G4
    { f: 440.00, a: 0.034, delay: 0.074, pan:  0.00 }, // A4
    { f: 523.25, a: 0.020, delay: 0.096, pan:  0.10 }, // C5
  ];
  for (const n of notes) {
    const s0 = Math.floor((startSec + n.delay) * SR);
    const len = Math.floor((durSec - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.036);
      const decay = Math.exp(-t * 1.38);
      const tailCut = i > len - SR * 0.34 ? Math.max(0, (len - i) / (SR * 0.34)) : 1;
      const env = atk * decay * tailCut;
      const wL = Math.sin(2 * Math.PI * (n.f - 0.18) * t) + 0.16 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.2);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.18) * t) + 0.16 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.2);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 6.00s Claude 三幕剧时间轴 =====
// Act 1A: 暖陶螺线一笔凌空划入 (0.08s -> 1.15s，左至中立体声摆像)
addVelvetWhoosh(0.08, 1.05, 28, 96, 0.15, 200, 1650, -0.55, 0.05);
// 落笔中心瞬间一声温润木琴水滴泛音 (1.00s) + 第二涟漪回声 (1.22s)
addSparkPluck(1.00, 523.25, 0.068, 0.0, 9.5);
addSparkPluck(1.22, 659.25, 0.042, 0.12, 11.0);

// Act 1B: 12星雏点轻盈铺开 + 向心加速聚能冲峰 (1.64s -> 2.26s)
addWarmRiser(1.64, 0.64, 0.14);
addVelvetWhoosh(1.66, 0.62, 100, 0, 0.18, 220, 2200, -0.25, 0.0);

// Act 2: 2.26s 峰速引爆！12 条星芒三浪齐发 + 五声音阶星火微拨音！
addOrganicThump(2.26, 0.21);
addVelvetWhoosh(2.26, 1.38, 22, 100, 0.19, 230, 2100, 0.0, 0.34);
const sparkEvents = [
  { t: 2.275, f: 698.46, pan: -0.18, g: 0.038 },
  { t: 2.295, f: 783.99, pan: -0.40, g: 0.034 },
  { t: 2.312, f: 880.00, pan:  0.40, g: 0.034 },
  { t: 2.328, f: 1046.50,pan:  0.00, g: 0.036 },
  { t: 2.345, f: 1174.66,pan:  0.28, g: 0.022 },
  { t: 2.368, f: 1046.50,pan: -0.32, g: 0.020 },
  { t: 2.390, f: 1396.91,pan:  0.34, g: 0.018 },
  { t: 2.405, f: 1174.66,pan: -0.24, g: 0.018 },
  { t: 2.415, f: 1046.50,pan:  0.12, g: 0.018 },
  { t: 2.438, f: 880.00, pan:  0.42, g: 0.018 },
  { t: 2.460, f: 1046.50,pan:  0.20, g: 0.018 },
  { t: 2.482, f: 783.99, pan: -0.34, g: 0.020 },
];
for (const ev of sparkEvents) addSparkPluck(ev.t, ev.f, ev.g, ev.pan);

// Act 3: 3.48s 锁合温厚定音 + Fmaj9 暖木钢琴和弦悠长收尾 (至 5.90s) + 上抬微风
addOrganicThump(3.48, 0.19);
addWarmStudioChord(3.48, 2.42);
addVelvetWhoosh(3.92, 0.86, 58, 100, 0.080, 320, 1300, -0.08, 0.08);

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
console.log(`Generated Claude 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
