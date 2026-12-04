// node social/kit/render.cjs <postId> [outDir]  -> outDir/<postId>-<n>.jpg (1080x1350)
const { chromium } = require('playwright');
const path = require('path'); const fs = require('fs');
(async () => {
  const id = process.argv[2]; const out = path.resolve(process.argv[3] || path.join(__dirname, '../media'));
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  await pg.goto('file://' + path.join(__dirname, 'post.html') + '?p=' + id);
  await pg.waitForSelector('body[data-ready]', { timeout: 30000 });
  const n = await pg.$$eval('.slide', e => e.length);
  for (let k = 0; k < n; k++) {
    const f = path.join(out, `${id}-${k + 1}.jpg`);
    await (await pg.$('#s' + k)).screenshot({ path: f, type: 'jpeg', quality: 92 });
    console.log(f);
  }
  await b.close();
})();
