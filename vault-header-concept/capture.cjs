// Builds index.html (embeds the font) and records the scripted walkthrough to MP4.
//   node capture.cjs                 -> build + full video (vault-header-concept.mp4)
//   node capture.cjs stills 5 9 21   -> build + PNG stills at those seconds (for checking)
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const dir = __dirname;
const font = fs.readFileSync(path.join(dir, 'fonts/archivo-latin.woff2')).toString('base64');
const html = fs.readFileSync(path.join(dir, 'page.html'), 'utf8').replace('__FONT__', font);
fs.writeFileSync(path.join(dir, 'index.html'), html);

(async () => {
  const [mode, ...rest] = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error('PAGE ERROR:', e.message));
  await page.goto('file://' + path.join(dir, 'index.html') + '?demo');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => window.__frame);
  const FPS = 30;

  if (mode === 'stills') {
    const outDir = rest.shift();
    fs.mkdirSync(outDir, { recursive: true });
    const times = rest.map(Number).sort((a, b) => a - b);
    for (const t of times) {
      await page.evaluate(x => window.__frame(x), t);
      await page.screenshot({ path: path.join(outDir, `t${String(t).padStart(5, '0')}.png`) });
    }
  } else {
    const out = path.join(dir, 'vault-header-rings-v2.mp4');
    const dur = await page.evaluate(() => window.__dur);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const n = Math.round(dur * FPS);
    const t0 = Date.now();
    for (let i = 0; i < n; i++) {
      await page.evaluate(x => window.__frame(x), i / FPS);
      const buf = await page.screenshot({ type: 'png' });
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      if (i % 90 === 0) console.log(`frame ${i}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end();
    await new Promise(r => ff.on('close', r));
    console.log('wrote', out);
  }
  await browser.close();
})();
