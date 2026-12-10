// build.js — assemble dist/calepineur.html (fichier unique, hors-ligne)
const fs = require('fs'), path = require('path');
const { minify } = require('terser');
const rd = p => fs.readFileSync(path.join(__dirname, p), 'utf8');
(async () => {
  const clipper = (await minify(rd('node_modules/clipper-lib/clipper.js'), { compress: true, mangle: true })).code;
  const workerSrc = [clipper, rd('src/shared.js'), rd('src/engine.js'), rd('src/worker.js')].join('\n;\n');
  const appSrc = [clipper, rd('src/shared.js'), rd('src/import.js'), rd('src/editor.js'), rd('src/app.js')].join('\n;\n');
  for (const [n, s] of [['worker', workerSrc], ['app', appSrc]]) if (/<\/script/i.test(s)) throw new Error('</script dans ' + n);
  const fonts = [400, 500, 600, 800].map(w => `@font-face{font-family:"Hanken Grotesk";font-style:normal;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(__dirname, `node_modules/@fontsource/hanken-grotesk/files/hanken-grotesk-latin-${w}-normal.woff2`)).toString('base64')}) format("woff2")}`).join('');
  const html = rd('src/index.html')
    .replace('<!--FONTS-->', () => '<style>' + fonts + '</style>')
    .replace('<!--WORKER-->', () => '<script type="text/plain" id="worker-src">\n' + workerSrc + '\n</script>')
    .replace('<!--APP-->', () => '<script>\n' + appSrc + '\n</script>');
  fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'dist/calepineur.html'), html);
  console.log('dist/calepineur.html', (html.length / 1024).toFixed(0) + ' Ko');
})();
