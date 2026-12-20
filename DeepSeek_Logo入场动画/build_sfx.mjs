import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — DeepSeek 6 秒三幕大片定制 48kHz 立体声音效合成器
 * Act 1 (0.00-2.20s): 深海海面铺开 + 两声空灵深海声呐回波 + 暗流下潜冲刺蓄势
 * Act 2 (2.20-3.60s): 峰速破浪水花涌动 + 晶莹水珠微泛音 + 液态灌注上升
 * Act 3 (3.60-6.00s): 锁合深海涌动低音 + Ebmaj9 空灵蔚蓝玻璃和弦悠长落幕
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

let seed = 406891;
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

// 1) 空灵深海声呐回波 (Deep Ocean Sonar Ping + 温柔立体声回声)
function addSonarPing(timeSec, freq = 932.33, gain = 0.072, pan = 0) {
  const echoes = [
    { dt: 0.00, g: 1.00, p: pan },
    { dt: 0.16, g: 0.36, p: pan - 0.28 },
    { dt: 0.34, g: 0.14, p: pan + 0.28 },
  ];
  for (const ec of echoes) {
    const start = Math.floor((timeSec + ec.dt) * SR);
    const len = Math.floor(0.65 * SR);
    const gL = gain * ec.g * Math.cos((ec.p + 1) * Math.PI / 4);
    const gR = gain * ec.g * Math.sin((ec.p + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const env = Math.min(1, t / 0.008) * Math.exp(-t * 6.5);
      const s = (Math.sin(2 * Math.PI * freq * t) * 0.85 + Math.sin(2 * Math.PI * freq * 2 * t) * 0.15 * Math.exp(-t * 14)) * env;
      addSample(start + i, s * gL, s * gR);
    }
  }
}

// 2) 流体速度耦合海浪气声 (Oceanic Fluid Whoosh)
function addFluidWhoosh(startSec, durSec, X, Y, peakGain = 0.19, baseHz = 190, sweepHz = 2100, panStart = -0.35, panEnd = 0.35) {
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

    const cutoff = Math.min(6000, baseHz + sweepHz * vNorm);
    const alpha = Math.min(0.82, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.016 * (lpL - hpL);
    hpR += 0.016 * (lpR - hpR);

    subPhase += (2 * Math.PI * (68 + 85 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.25 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, ((lpL - hpL) * 0.90 + body) * env * peakGain * gL,
                         ((lpR - hpR) * 0.90 + body) * env * peakGain * gR);
  }
}

// 3) 深海潜涌上冲低音 (AE 100/0 加速冲破海面)
function addDeepSurgeRiser(startSec, durSec, peakGain = 0.17) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 100, 0);
    const freq = 50 + 135 * p;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.pow(u, 1.25) * Math.min(1, (1 - u) / 0.07);
    const s = (Math.sin(ph) * 0.80 + Math.sin(ph * 2) * 0.20) * env * peakGain;
    addSample(start + i, s, s);
  }
}

// 4) 破水瞬间清澈水珠微泛音（7 滴水珠依次轻盈溅落）
function addWaterDroplet(timeSec, fStart, fEnd, gain = 0.036, pan = 0) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.11 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    // 真实气泡/水滴音的特征：极短时间内频率快速上扬！
    const f = fStart + (fEnd - fStart) * (1 - Math.exp(-t * 55));
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * 36);
    const s = Math.sin(ph) * env;
    addSample(start + i, s * gL, s * gR);
  }
}

// 5) 深海宽广重感水波定音
function addOceanSettle(timeSec, gain = 0.22) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.34 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = 44 + 86 * Math.exp(-t * 26);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.007) * Math.exp(-t * 11.5);
    const s = (Math.sin(ph) * 0.88 + Math.sin(ph * 2) * 0.12 * Math.exp(-t * 28)) * env * gain;
    addSample(start + i, s, s);
  }
}

// 6) 蔚蓝深海 Ebmaj9 空灵透明玻璃和弦（开阔、深邃、极具未来探索感！）
function addAzureOceanChord(startSec, durSec = 2.48) {
  const notes = [
    { f: 155.56, a: 0.062, delay: 0.000, pan: -0.16 }, // Eb3 深邃海渊根音
    { f: 233.08, a: 0.054, delay: 0.018, pan:  0.16 }, // Bb3
    { f: 311.13, a: 0.046, delay: 0.036, pan: -0.24 }, // Eb4
    { f: 349.23, a: 0.042, delay: 0.056, pan:  0.22 }, // F4 (9th 通透探索感)
    { f: 392.00, a: 0.038, delay: 0.076, pan:  0.00 }, // G4
    { f: 587.33, a: 0.022, delay: 0.100, pan:  0.14 }, // D5 (maj7 空灵剔透)
  ];
  for (const n of notes) {
    const s0 = Math.floor((startSec + n.delay) * SR);
    const len = Math.floor((durSec - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.040);
      const decay = Math.exp(-t * 1.32);
      const tailCut = i > len - SR * 0.36 ? Math.max(0, (len - i) / (SR * 0.36)) : 1;
      const env = atk * decay * tailCut;
      const wL = Math.sin(2 * Math.PI * (n.f - 0.22) * t) + 0.14 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.0);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.22) * t) + 0.14 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.0);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 DeepSeek 6.00s 三幕剧时间轴 =====
// Act 1A: 海平线丝滑铺开 + 两道深海声呐探测回波 (0.08s -> 1.15s)
addFluidWhoosh(0.08, 0.65, 0, 100, 0.11, 200, 1200, -0.35, 0.35);
addSonarPing(0.34, 932.33, 0.068, -0.10); // Bb5 空灵声呐
addSonarPing(0.62, 1174.66, 0.048, 0.12); // D6 深海回鸣

// Act 1B: 深海暗流下潜盘游 -> 向上加速冲刺破水 (1.02s -> 2.24s)
addFluidWhoosh(1.02, 1.24, 40, 88, 0.15, 160, 1400, 0.32, -0.36);
addDeepSurgeRiser(1.66, 0.58, 0.17);
addFluidWhoosh(1.70, 0.56, 100, 0, 0.20, 220, 2400, -0.25, 0.0);

// Act 2: 2.22s 蓝鲸破浪腾跃 + 7 滴晶莹水珠微泛音 + 液态涌流灌注！
addOceanSettle(2.22, 0.23);
addFluidWhoosh(2.22, 1.48, 16, 100, 0.21, 260, 2600, -0.15, 0.35);
const dropSpecs = [
  { dt: 0.02, f0: 620, f1: 1240, pan: -0.40 },
  { dt: 0.06, f0: 780, f1: 1520, pan: -0.22 },
  { dt: 0.09, f0: 700, f1: 1380, pan:  0.00 },
  { dt: 0.13, f0: 840, f1: 1680, pan:  0.24 },
  { dt: 0.16, f0: 740, f1: 1460, pan:  0.42 },
];
for (const ds of dropSpecs) addWaterDroplet(2.22 + ds.dt, ds.f0, ds.f1, 0.032, ds.pan);

// Act 3: 3.38s 蓝鲸高空落位锁合 + 蔚蓝深海 Ebmaj9 玻璃和弦 (绵延至 5.90s!) + 扫光上抬微风
addOceanSettle(3.38, 0.18);
addAzureOceanChord(3.38, 2.50);
addFluidWhoosh(3.84, 0.90, 58, 100, 0.082, 340, 1450, -0.12, 0.12);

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
console.log(`Generated DeepSeek 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
