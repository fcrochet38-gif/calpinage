// Génère build/icon.png (512), build/icon.ico (16→256, PNG embarqués) et electron/icon.png à partir de build/icon.svg
// Nécessite Playwright + Chromium (présents dans l'environnement de build) : node scripts/icons.js
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
(async () => {
  const svg = fs.readFileSync(path.join(__dirname, '..', 'build', 'icon.svg'), 'utf8');
  const b = await chromium.launch();
  const p = await b.newPage();
  const render = async (s) => {
    await p.setViewportSize({ width: s, height: s });
    await p.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg', `<svg width="${s}" height="${s}"`)}</body></html>`);
    return p.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: s, height: s } });
  };
  const sizes = [16, 24, 32, 48, 64, 128, 256], pngs = [];
  for (const s of sizes) pngs.push(await render(s));
  const big = await render(512);
  await b.close();
  // ICO : en-tête + répertoire + images PNG
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let off = head.length;
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(s >= 256 ? 0 : s, e); head.writeUInt8(s >= 256 ? 0 : s, e + 1);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(pngs[i].length, e + 8); head.writeUInt32LE(off, e + 12);
    off += pngs[i].length;
  });
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.ico'), Buffer.concat([head, ...pngs]));
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.png'), big);
  fs.writeFileSync(path.join(__dirname, '..', 'electron', 'icon.png'), pngs[sizes.indexOf(256)]);
  console.log('icônes générées');
})();
