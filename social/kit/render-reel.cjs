// node social/kit/render-reel.cjs <reelId> [--stills t1,t2,...]  -> media/<id>-silent.mp4 (1080x1920, 30fps) or stills
const { chromium } = require('playwright'); const { spawn } = require('child_process');
const path = require('path'); const fs = require('fs');
(async () => {
  const id = process.argv[2]; const si = process.argv.indexOf('--stills');
  const out = path.join(__dirname, '../media'); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await pg.goto('file://' + path.join(__dirname, 'reel.html') + '?r=' + id);
  await pg.waitForSelector('body[data-ready]', { timeout: 30000 });
  if (si > 0) {
    for (const t of process.argv[si + 1].split(',').map(Number)) { await pg.evaluate(t => window.render(t), t); await pg.screenshot({ path: path.join(out, `${id}-still-${t}.jpg`), type: 'jpeg', quality: 80 }); }
    return b.close();
  }
  const dur = await pg.evaluate(() => window.REEL.dur); const fps = 30, n = Math.ceil(dur * fps);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'medium', path.join(out, `${id}-silent.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let f = 0; f < n; f++) {
    await pg.evaluate(t => window.render(t), f / fps);
    const buf = await pg.screenshot({ type: 'jpeg', quality: 90 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await new Promise(r => ff.on('close', r)); await b.close(); console.log('done', n, 'frames');
})();
