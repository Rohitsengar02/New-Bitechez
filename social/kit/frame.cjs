// node kit/frame.cjs out.png tag headline sub  -> 1080x1920 reel frame with a 1080x608 video window at y=660
const { chromium } = require('playwright'); const path = require('path');
(async () => { const [out, tag, h, s] = process.argv.slice(2); const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await p.goto('file://' + path.join(__dirname, 'frame.html') + '?' + new URLSearchParams({ tag, h, s })); await p.waitForSelector('body[data-ready]');
  await p.screenshot({ path: out }); await b.close(); })();
