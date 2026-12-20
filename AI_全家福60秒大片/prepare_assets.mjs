import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FFMPEG_PATH = process.env.FFMPEG_PATH || 'ffmpeg';

export const BRANDS = [
  { id: 'chatgpt',  name: 'ChatGPT',        dir: 'GPT_Logo入场动画',      file: 'ChatGPT_Logo入场动画.mp4',  accent: '#10A37F', accent2: '#141416' },
  { id: 'claude',   name: 'Claude',         dir: 'Claude_Logo入场动画',   file: 'Claude_Logo入场动画.mp4',   accent: '#D97757', accent2: '#E89578' },
  { id: 'gemini',   name: 'Gemini',         dir: 'Gemini_Logo入场动画',   file: 'Gemini_Logo入场动画.mp4',   accent: '#4285F4', accent2: '#9B72CB' },
  { id: 'grok',     name: 'Grok',           dir: 'Grok_Logo入场动画',     file: 'Grok_Logo入场动画.mp4',     accent: '#0B0C0F', accent2: '#6D7686' },
  { id: 'deepseek', name: 'DeepSeek',       dir: 'DeepSeek_Logo入场动画', file: 'DeepSeek_Logo入场动画.mp4', accent: '#4D6BFE', accent2: '#7A92FF' },
  { id: 'qwen',     name: 'Qwen',           dir: 'Qwen_Logo入场动画',     file: 'Qwen_Logo入场动画.mp4',     accent: '#082DFF', accent2: '#615CED' },
  { id: 'kimi',     name: 'Kimi',           dir: 'Kimi_Logo入场动画',     file: 'Kimi_Logo入场动画.mp4',     accent: '#1783FF', accent2: '#0D0E12' },
  { id: 'glm',      name: 'GLM',            dir: 'GLM_Logo入场动画',      file: 'GLM_Logo入场动画.mp4',      accent: '#3859FF', accent2: '#111216' },
  { id: 'minimax',  name: 'MiniMax',        dir: 'MiniMax_Logo入场动画',  file: 'MiniMax_Logo入场动画.mp4',  accent: '#E2167E', accent2: '#FE603C' },
  { id: 'seed',     name: 'ByteDance Seed', dir: 'Seed_Logo入场动画',     file: 'Seed_Logo入场动画.mp4',     accent: '#00C8D2', accent2: '#325AB4' },
];

function runFFmpeg(args) {
  return new Promise((res, rej) => {
    const p = spawn(FFMPEG_PATH, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d.toString(); });
    p.on('close', code => code === 0 ? res() : rej(new Error(`FFmpeg exit ${code}: ${err.slice(-400)}`)));
  });
}

async function main() {
  const assetsDir = path.join(__dirname, 'assets');
  const lockupsDir = path.join(assetsDir, 'lockups');
  const introsDir = path.join(assetsDir, 'intros');
  fs.mkdirSync(lockupsDir, { recursive: true });
  fs.mkdirSync(introsDir, { recursive: true });

  const rootWorkspace = path.resolve(__dirname, '..');

  for (let i = 0; i < BRANDS.length; i++) {
    const b = BRANDS[i];
    const mp4Path = path.join(rootWorkspace, b.dir, b.file);
    if (!fs.existsSync(mp4Path)) throw new Error(`Missing source MP4: ${mp4Path}`);

    // 1. Extract exact crisp final lockup frame (frame 327 = t=5.45s)
    const lockupOut = path.join(lockupsDir, `${b.id}.png`);
    await runFFmpeg([
      '-y', '-i', mp4Path,
      '-vf', 'select=eq(n\\,327)',
      '-vsync', '0',
      '-frames:v', '1',
      lockupOut
    ]);

    // 2. Extract exact incoming Act 1 frames 4..27 (24 frames, 00..23) for zero-seam transitions
    const bIntroDir = path.join(introsDir, b.id);
    fs.mkdirSync(bIntroDir, { recursive: true });
    await runFFmpeg([
      '-y', '-i', mp4Path,
      '-vf', 'select=between(n\\,4\\,27)',
      '-vsync', '0',
      '-start_number', '0',
      path.join(bIntroDir, 'f_%02d.png')
    ]);

    console.log(`[${i + 1}/10] Prepared lockup + 24 intro frames for ${b.name}`);
  }
  console.log('All 10 brand assets prepared successfully.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(err => { console.error(err); process.exit(1); });
}
