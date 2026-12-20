import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BRANDS } from './prepare_assets.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootWorkspace = path.resolve(__dirname, '..');
const CHROME_PATH = process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : 'google-chrome');
const FFMPEG_PATH = process.env.FFMPEG_PATH || 'ffmpeg';

const MODE = process.argv.includes('--preview') ? 'preview' : 'full';
const FPS = 60;
const WIDTH = 1920;
const HEIGHT = 1080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

function startServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = decodeURIComponent((req.url || '/').split('?')[0]);
      const filePath = path.join(rootDir, cleanUrl === '/' ? 'scene_showreel.html' : cleanUrl);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function launchChrome(debugPort) {
  const userDataDir = path.join(__dirname, '.chrome_profile_' + Date.now());
  fs.mkdirSync(userDataDir, { recursive: true });
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    '--force-device-scale-factor=1',
    '--hide-scrollbars',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank'
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
    try {
      const resp = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const list = await resp.json();
      const page = list.find(t => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 150));
  }
  if (!wsUrl) throw new Error('Chrome CDP failed to start');
  return { chrome, wsUrl, userDataDir };
}

function createCDP(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    ws.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          const id = nextId++;
          return new Promise((res, rej) => {
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        close() { ws.close(); }
      });
    });
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
    ws.addEventListener('error', reject);
  });
}

function runFFmpeg(args) {
  return new Promise((res, rej) => {
    const p = spawn(FFMPEG_PATH, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d.toString(); });
    p.on('close', code => code === 0 ? res() : rej(new Error(`FFmpeg exit ${code}: ${err.slice(-500)}`)));
  });
}

async function renderCDPSegment(cdp, outPath, frameCount, evalExprFn, label) {
  const ff = spawn(FFMPEG_PATH, [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'png',
    '-framerate', String(FPS),
    '-i', '-',
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', '8',
    '-pix_fmt', 'yuv420p',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-colorspace', 'bt709',
    outPath
  ], { stdio: ['pipe', 'ignore', 'pipe'] });

  let ffErr = '';
  ff.stderr.on('data', d => { ffErr += d.toString(); });

  const t0 = Date.now();
  for (let f = 0; f < frameCount; f++) {
    await cdp.send('Runtime.evaluate', {
      expression: evalExprFn(f),
      returnByValue: false
    });
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(shot.data, 'base64');
    if (!ff.stdin.write(buf)) {
      await new Promise(r => ff.stdin.once('drain', r));
    }
  }
  ff.stdin.end();
  await new Promise((res, rej) => {
    ff.on('close', code => code === 0 ? res() : rej(new Error(`FFmpeg (${label}) exit ${code}: ${ffErr.slice(-400)}`)));
  });
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`Rendered CDP segment [${label}] (${frameCount}f) in ${elapsed}s`);
}

async function main() {
  const { server, port } = await startServer(__dirname);
  const debugPort = 9222 + Math.floor(Math.random() * 500);
  const { chrome, wsUrl, userDataDir } = await launchChrome(debugPort);

  try {
    const cdp = await createCDP(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false
    });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/scene_showreel.html` });

    // Wait for all 10 lockups + 240 intro PNGs to preload
    let ready = false;
    for (let i = 0; i < 200; i++) {
      const res = await cdp.send('Runtime.evaluate', {
        expression: 'window.__ASSET_ERROR__ || Boolean(window.__ASSETS_READY__)',
        returnByValue: true
      });
      if (typeof res.result?.value === 'string') throw new Error('Asset preload error: ' + res.result.value);
      if (res.result?.value === true) { ready = true; break; }
      await new Promise(r => setTimeout(r, 100));
    }
    if (!ready) throw new Error('Timeout waiting for scene_showreel.html assets');
    console.log(`Loaded scene_showreel.html (250 PNGs preloaded), mode=${MODE}`);

    const previewDir = path.join(__dirname, 'preview_keyframes');
    fs.mkdirSync(previewDir, { recursive: true });

    if (MODE === 'preview') {
      const shots = [
        ['01_opener_era.png',           'window.renderOpenerAt(24);'],
        ['02_opener_10models.png',      'window.renderOpenerAt(68);'],
        ['03_trans0_gpt_claude.png',    'window.renderTransitionAt(0, 12);'],
        ['04_trans2_gemini_grok.png',   'window.renderTransitionAt(2, 11);'],
        ['05_trans7_glm_minimax.png',   'window.renderTransitionAt(7, 12);'],
        ['06_finale_pullback.png',      'window.renderFinaleAt(24);'],
        ['07_finale_cascade.png',       'window.renderFinaleAt(62);'],
        ['08_finale_hero.png',          'window.renderFinaleAt(230);'],
      ];
      for (const [name, expr] of shots) {
        await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: false });
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(previewDir, name), Buffer.from(shot.data, 'base64'));
        console.log('Saved', name);
      }
    } else {
      const segDir = path.join(__dirname, 'segments');
      fs.mkdirSync(segDir, { recursive: true });

      const concatEntries = [];

      // 1) Opener (108 frames = 1.80s)
      const openerPath = path.join(segDir, '00_opener.mp4');
      await renderCDPSegment(cdp, openerPath, 108, f => `window.renderOpenerAt(${f});`, 'Opener');
      concatEntries.push(openerPath);

      // 2) 10 Brand Bodies (300 frames each) + 9 Inter-Brand Transitions (24 frames each)
      for (let i = 0; i < BRANDS.length; i++) {
        const b = BRANDS[i];
        const srcMp4 = path.join(rootWorkspace, b.dir, b.file);
        const bodyPath = path.join(segDir, `body_${String(i).padStart(2, '0')}_${b.id}.mp4`);
        await runFFmpeg([
          '-y', '-i', srcMp4,
          '-vf', 'select=between(n\\,28\\,327),setpts=N/(60*TB)',
          '-r', String(FPS),
          '-an',
          '-c:v', 'libx264',
          '-preset', 'fast',
          '-crf', '8',
          '-pix_fmt', 'yuv420p',
          '-color_primaries', 'bt709',
          '-color_trc', 'bt709',
          '-colorspace', 'bt709',
          bodyPath
        ]);
        console.log(`Trimmed untouched Body [${i + 1}/10] ${b.name} (300f)`);
        concatEntries.push(bodyPath);

        if (i < BRANDS.length - 1) {
          const transPath = path.join(segDir, `trans_${String(i).padStart(2, '0')}_${b.id}_to_${BRANDS[i + 1].id}.mp4`);
          await renderCDPSegment(
            cdp, transPath, 24,
            f => `window.renderTransitionAt(${i}, ${f});`,
            `Trans ${b.name}->${BRANDS[i + 1].name}`
          );
          concatEntries.push(transPath);
        }
      }

      // 3) Grand Finale (276 frames = 4.60s)
      const finalePath = path.join(segDir, '99_finale.mp4');
      await renderCDPSegment(cdp, finalePath, 276, f => `window.renderFinaleAt(${f});`, 'Grand Finale');
      concatEntries.push(finalePath);

      // 4) Unified single-pass high-precision final encode (3600 frames = exact 60.00s!)
      const concatListPath = path.join(segDir, 'concat_list.txt');
      fs.writeFileSync(
        concatListPath,
        concatEntries.map(p => `file '${p.replace(/\\/g, '/')}'`).join('\n'),
        'utf8'
      );

      const outSilent = path.join(__dirname, 'AI_10大品牌全家福_60秒大片_无声版.mp4');
      const outFinal = path.join(__dirname, 'AI_10大品牌全家福_60秒大片.mp4');
      const masterWav = path.join(__dirname, 'master_60s_audio.wav');

      console.log('Encoding unified 60.00s 1080p 60fps silent master...');
      await runFFmpeg([
        '-y',
        '-f', 'concat',
        '-safe', '0',
        '-i', concatListPath,
        '-r', String(FPS),
        '-c:v', 'libx264',
        '-preset', 'slow',
        '-crf', '13',
        '-pix_fmt', 'yuv420p',
        '-color_primaries', 'bt709',
        '-color_trc', 'bt709',
        '-colorspace', 'bt709',
        '-movflags', '+faststart',
        outSilent
      ]);
      console.log(`Rendered silent master: ${outSilent}`);

      if (fs.existsSync(masterWav)) {
        console.log('Muxing 60.00s master soundtrack + 10 brand SFX...');
        await runFFmpeg([
          '-y',
          '-i', outSilent,
          '-i', masterWav,
          '-c:v', 'copy',
          '-c:a', 'aac',
          '-b:a', '256k',
          '-shortest',
          '-movflags', '+faststart',
          outFinal
        ]);
        console.log(`Muxed final 60s showreel master: ${outFinal}`);
      }
    }

    cdp.close();
  } finally {
    chrome.kill();
    server.close();
    setTimeout(() => {
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    }, 300);
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
