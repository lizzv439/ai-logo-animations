import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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
      const cleanUrl = (req.url || '/').split('?')[0];
      const filePath = path.join(rootDir, cleanUrl === '/' ? 'scene.html' : cleanUrl);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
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

async function runFFmpeg(args) {
  return new Promise((res, rej) => {
    const p = spawn(FFMPEG_PATH, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d.toString(); });
    p.on('close', code => code === 0 ? res() : rej(new Error(`FFmpeg exit ${code}: ${err.slice(-500)}`)));
  });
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
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/scene.html` });

    for (let i = 0; i < 100; i++) {
      const res = await cdp.send('Runtime.evaluate', {
        expression: 'Boolean(window.__ASSETS_READY__)',
        returnByValue: true
      });
      if (res.result && res.result.value === true) break;
      await new Promise(r => setTimeout(r, 100));
    }

    const durRes = await cdp.send('Runtime.evaluate', {
      expression: 'window.TOTAL_DURATION',
      returnByValue: true
    });
    const totalDuration = durRes.result.value;
    console.log(`Loaded 550W / MOSS scene.html, TOTAL_DURATION=${totalDuration}s, mode=${MODE}`);

    const previewDir = path.join(__dirname, 'preview_keyframes');
    fs.mkdirSync(previewDir, { recursive: true });

    if (MODE === 'preview') {
      // 抽检 6 个关键高光节点：Act1A蓝波 -> Act1B猩红冲峰 -> Act2激光绘出MOSS -> MOSS定格反光 -> 180°陀螺翻转模糊 -> 550W官方终帧！
      const stamps = [0.72, 1.88, 2.58, 3.36, 4.10, 5.55];
      for (const s of stamps) {
        await cdp.send('Runtime.evaluate', {
          expression: `window.renderAt(${s});`,
          returnByValue: false
        });
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const outPath = path.join(previewDir, `t_${s.toFixed(2).replace('.', '_')}.png`);
        fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
        console.log(`Saved ${path.basename(outPath)}`);
      }
    } else {
      const totalFrames = Math.round(totalDuration * FPS);
      const outSilent = path.join(__dirname, '550W_Logo入场动画_无声版.mp4');
      const outFinal = path.join(__dirname, '550W_Logo入场动画.mp4');
      const sfxWav = path.join(__dirname, 'sfx_track.wav');

      const ff = spawn(FFMPEG_PATH, [
        '-y',
        '-f', 'image2pipe',
        '-vcodec', 'png',
        '-framerate', String(FPS),
        '-i', '-',
        '-c:v', 'libx264',
        '-preset', 'slow',
        '-crf', '13',
        '-pix_fmt', 'yuv420p',
        '-color_primaries', 'bt709',
        '-color_trc', 'bt709',
        '-colorspace', 'bt709',
        '-movflags', '+faststart',
        outSilent
      ], { stdio: ['pipe', 'ignore', 'pipe'] });

      let ffErr = '';
      ff.stderr.on('data', d => { ffErr += d.toString(); });

      const auditFrames = new Set([43, 113, 155, 202, 246, 333]);

      const t0 = Date.now();
      for (let f = 0; f < totalFrames; f++) {
        const t = f / FPS;
        await cdp.send('Runtime.evaluate', {
          expression: `window.renderAt(${t.toFixed(6)});`,
          returnByValue: false
        });
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const buf = Buffer.from(shot.data, 'base64');

        if (auditFrames.has(f)) {
          fs.writeFileSync(path.join(previewDir, `frame_${String(f).padStart(3, '0')}_t${t.toFixed(2).replace('.', '_')}.png`), buf);
        }

        if (!ff.stdin.write(buf)) {
          await new Promise(r => ff.stdin.once('drain', r));
        }
        if (f % 40 === 0 || f === totalFrames - 1) {
          const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
          const pct = (((f + 1) / totalFrames) * 100).toFixed(1);
          console.log(`Frame ${f + 1}/${totalFrames} (${pct}%) - ${elapsed}s`);
        }
      }
      ff.stdin.end();
      await new Promise((res, rej) => {
        ff.on('close', code => code === 0 ? res() : rej(new Error(`FFmpeg exited ${code}: ${ffErr.slice(-500)}`)));
      });
      console.log(`Rendered silent master: ${outSilent}`);

      if (fs.existsSync(sfxWav)) {
        await runFFmpeg([
          '-y',
          '-i', outSilent,
          '-i', sfxWav,
          '-c:v', 'copy',
          '-c:a', 'aac',
          '-b:a', '256k',
          '-shortest',
          '-movflags', '+faststart',
          outFinal
        ]);
        console.log(`Muxed final master with SFX: ${outFinal}`);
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
