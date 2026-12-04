const { chromium } = require('playwright');
(async () => {
  const [,, url, out, w, h, scale] = process.argv;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(scale || 1) });
  p.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text()); });
  p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto(url); await p.waitForTimeout(600);
  await p.evaluate(() => document.fonts.ready);
  console.log(await p.title());
  const el = await p.$('#b'); if (el) await el.screenshot({ path: out }); else await p.screenshot({ path: out, fullPage: true });
  await b.close();
})();
