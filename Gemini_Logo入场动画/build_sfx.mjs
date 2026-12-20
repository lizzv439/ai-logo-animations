import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * build_sfx.mjs — Google Gemini 6 秒三幕大片定制 48kHz 立体声音效合成器
 * Act 1 (0.00-2.24s): 双子星对称流光切入 + 双星晶铃 + 2变4四色清澈上行 + 聚变加速上升
 * Act 2 (2.24-3.60s): 峰速星芒爆发 + 钻石棱镜闪烁气声 + 四向微星尘高音点缀
 * Act 3 (3.60-6.00s): 锁合清脆定音 + Gmaj9 明亮天籁星辉和弦悠长收尾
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

let seed = 318625;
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

// 1) 清澈星辉晶铃 (Crystal Bell Spark)
function addStarChime(timeSec, freq, gain = 0.055, pan = 0, decay = 8.5) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.55 * SR);
  const gL = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gR = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.006) * Math.exp(-t * decay);
    const s = (Math.sin(2 * Math.PI * freq * t) * 0.78 +
               Math.sin(2 * Math.PI * freq * 2.0 * t) * 0.16 * Math.exp(-t * 14) +
               Math.sin(2 * Math.PI * freq * 3.0 * t) * 0.06 * Math.exp(-t * 28)) * env;
    addSample(start + i, s * gL, s * gR);
  }
}

// 2) 棱镜光感气流扫频 (Prismatic Air Whoosh)
function addPrismWhoosh(startSec, durSec, X, Y, peakGain = 0.18, baseHz = 280, sweepHz = 2600, panStart = -0.4, panEnd = 0.4) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let lpL = 0, lpR = 0, hpL = 0, hpR = 0;
  let subPhase = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const rawV = Math.min(7.0, aeVel(u, X, Y));
    const vNorm = Math.pow(rawV / 7.0, 0.66);
    const fade = Math.min(1, u / 0.05) * Math.min(1, (1 - u) / 0.12);
    const env = vNorm * fade;

    const cutoff = Math.min(7400, baseHz + sweepHz * vNorm);
    const alpha = Math.min(0.86, (2 * Math.PI * cutoff) / SR);
    lpL += alpha * (rand() - lpL);
    lpR += alpha * (rand() - lpR);
    hpL += 0.022 * (lpL - hpL);
    hpR += 0.022 * (lpR - hpR);

    subPhase += (2 * Math.PI * (86 + 130 * vNorm)) / SR;
    const body = Math.sin(subPhase) * 0.20 * env;

    const pan = panStart + (panEnd - panStart) * u;
    const gL = Math.cos((pan + 1) * Math.PI / 4);
    const gR = Math.sin((pan + 1) * Math.PI / 4);
    addSample(start + i, ((lpL - hpL) * 0.90 + body) * env * peakGain * gL,
                         ((lpR - hpR) * 0.90 + body) * env * peakGain * gR);
  }
}

// 3) 四色螺旋聚变上升光束音 (AE 100/0)
function addFusionRiser(startSec, durSec, peakGain = 0.16) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let ph1 = 0, ph2 = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const p = evalAE(u, 100, 0);
    const f1 = 74 + 196 * p;
    const f2 = f1 * 1.498; // 纯五度晶莹谐振！
    ph1 += (2 * Math.PI * f1) / SR;
    ph2 += (2 * Math.PI * f2) / SR;
    const env = Math.pow(u, 1.3) * Math.min(1, (1 - u) / 0.06);
    const s = (Math.sin(ph1) * 0.72 + Math.sin(ph2) * 0.28) * env * peakGain;
    addSample(start + i, s, s);
  }
}

// 4) 轻盈通透星芒引爆微震
function addStarPulseThump(timeSec, gain = 0.21) {
  const start = Math.floor(timeSec * SR);
  const len = Math.floor(0.28 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = 54 + 104 * Math.exp(-t * 32);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t / 0.005) * Math.exp(-t * 13.5);
    const sparkle = Math.sin(2 * Math.PI * 2349.3 * t) * Math.exp(-t * 180) * 0.12;
    const s = (Math.sin(ph) * 0.88 + sparkle) * env * gain;
    addSample(start + i, s, s);
  }
}

// 5) 明亮璀璨 Gmaj9 天籁星辉和弦（极具 Google 灵动阳光与未来科技感！）
function addCelestialChord(startSec, durSec = 2.48) {
  const notes = [
    { f: 196.00, a: 0.060, delay: 0.000, pan: -0.15 }, // G3
    { f: 293.66, a: 0.052, delay: 0.016, pan:  0.15 }, // D4
    { f: 369.99, a: 0.044, delay: 0.034, pan: -0.22 }, // F#4 (maj7 明亮光辉)
    { f: 440.00, a: 0.040, delay: 0.052, pan:  0.22 }, // A4 (9th 灵动开阔)
    { f: 493.88, a: 0.036, delay: 0.072, pan:  0.00 }, // B4
    { f: 783.99, a: 0.020, delay: 0.095, pan:  0.12 }, // G5 星芒晶耀高音
    { f: 1174.66,a: 0.010, delay: 0.120, pan: -0.12 }, // D6 极细微钻石泛音
  ];
  for (const n of notes) {
    const s0 = Math.floor((startSec + n.delay) * SR);
    const len = Math.floor((durSec - n.delay) * SR);
    const gL = Math.cos((n.pan + 1) * Math.PI / 4);
    const gR = Math.sin((n.pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const atk = Math.min(1, t / 0.032);
      const decay = Math.exp(-t * 1.35);
      const tailCut = i > len - SR * 0.36 ? Math.max(0, (len - i) / (SR * 0.36)) : 1;
      const env = atk * decay * tailCut;
      const wL = Math.sin(2 * Math.PI * (n.f - 0.24) * t) + 0.15 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.5);
      const wR = Math.sin(2 * Math.PI * (n.f + 0.24) * t) + 0.15 * Math.sin(2 * Math.PI * n.f * 2 * t) * Math.exp(-t * 4.5);
      addSample(s0 + i, wL * env * n.a * gL, wR * env * n.a * gR);
    }
  }
}

// ===== 毫秒级锁定 Gemini 6.00s 三幕剧时间轴 =====
// Act 1A: 双子星对称切入轨道 + 双星左右声道晶铃呼应 (0.08s -> 1.04s)
addPrismWhoosh(0.08, 0.72, 0, 100, 0.13, 300, 1800, -0.45, 0.45);
addStarChime(0.16, 783.99, 0.052, -0.42, 7.5);  // G5 (蓝星)
addStarChime(0.28, 987.77, 0.048,  0.42, 7.5);  // B5 (红星)

// Act 1B: 2变4 Google 四色星阵展开 (四连清澈音阶) + 落体式螺旋聚变冲峰 (1.04s -> 2.26s)
addPrismWhoosh(1.04, 0.58, 0, 100, 0.12, 340, 1900, -0.25, 0.25);
addStarChime(1.06, 783.99, 0.038,  0.35, 11.0); // 蓝
addStarChime(1.12, 880.00, 0.036, -0.35, 11.0); // 红
addStarChime(1.18, 987.77, 0.034, -0.20, 11.0); // 黄
addStarChime(1.24, 1174.66,0.036,  0.20, 11.0); // 绿

addFusionRiser(1.64, 0.63, 0.16);
addPrismWhoosh(1.66, 0.62, 100, 0, 0.20, 280, 2800, -0.35, 0.0);

// Act 2: 2.24s 峰速聚变引爆四芒星 + 四向微星尘闪烁！
addStarPulseThump(2.24, 0.22);
addPrismWhoosh(2.24, 1.50, 18, 100, 0.20, 320, 2900, 0.0, 0.36);
addStarChime(2.52, 1567.98, 0.032,  0.38, 12.0); // G6 东微星
addStarChime(2.54, 1479.98, 0.030,  0.00, 12.0); // F#6 北微星
addStarChime(2.56, 1318.51, 0.030,  0.00, 12.0); // E6 南微星
addStarChime(2.60, 1760.00, 0.028, -0.38, 12.0); // A6 西微星

// Act 3: 3.42s 棱镜锁合 + Gmaj9 明亮天籁星辉和弦 (延展至 5.90s!) + 扫光上抬微风
addStarPulseThump(3.42, 0.17);
addCelestialChord(3.42, 2.48);
addPrismWhoosh(3.86, 0.88, 58, 100, 0.082, 420, 1700, -0.10, 0.10);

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
console.log(`Generated Gemini 6s 3-Act SFX: ${outWav} (${(buf.length / 1024).toFixed(1)} KB, ${DURATION}s)`);
