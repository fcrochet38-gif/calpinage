// Calepineur — processus principal Electron (application de bureau autonome)
'use strict';
const { app, BrowserWindow, Menu, shell, dialog, session } = require('electron');
const path = require('path');
const fs = require('fs');

app.commandLine.appendSwitch('disable-component-update');
const SELF_TEST = process.argv.includes('--self-test');
const REPO = 'https://github.com/fcrochet38-gif/calpinage';
const PAGE = path.join(__dirname, '..', 'dist', 'calepineur.html');
let win = null;

if (!SELF_TEST && !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

const FILTERS = {
  dxf: [{ name: 'DXF', extensions: ['dxf'] }],
  svg: [{ name: 'SVG', extensions: ['svg'] }],
  csv: [{ name: 'CSV', extensions: ['csv'] }],
  json: [{ name: 'Projet Calepineur', extensions: ['json'] }],
};

function click(id) {
  if (win) win.webContents.executeJavaScript(`(()=>{const e=document.getElementById(${JSON.stringify(id)});if(e)e.click();})()`, true).catch(() => {});
}

function buildMenu() {
  const t = [
    {
      label: 'Fichier',
      submenu: [
        { label: 'Importer des pièces (DXF / SVG)…', accelerator: 'CmdOrCtrl+O', click: () => click('fParts') },
        { label: 'Importer une chute comme tôle…', click: () => click('fSheet') },
        { type: 'separator' },
        { label: 'Ouvrir un projet…', accelerator: 'CmdOrCtrl+Shift+O', click: () => click('fProj') },
        { label: 'Enregistrer le projet…', accelerator: 'CmdOrCtrl+S', click: () => click('bSave') },
        { type: 'separator' },
        { label: 'Exporter en DXF…', accelerator: 'CmdOrCtrl+E', click: () => click('bExpDXF') },
        { label: 'Exporter en SVG…', click: () => click('bExpSVG') },
        { label: 'Exporter la nomenclature CSV…', click: () => click('bExpCSV') },
        { type: 'separator' },
        { label: 'Quitter', role: 'quit' },
      ],
    },
    {
      label: 'Calepinage',
      submenu: [
        { label: 'Lancer / arrêter', accelerator: 'F5', click: () => click('bStart') },
        { label: 'Placement manuel', accelerator: 'F6', click: () => click('bManual') },
        { label: "Charger l'exemple", click: () => click('bDemo') },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { label: 'Zoom avant', role: 'zoomIn', accelerator: 'CmdOrCtrl+=' },
        { label: 'Zoom arrière', role: 'zoomOut' },
        { label: 'Taille réelle', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Plein écran', role: 'togglefullscreen' },
        { label: 'Recharger', role: 'reload' },
        { label: 'Outils de développement', role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Aide',
      submenu: [
        { label: 'Code source et mises à jour', click: () => shell.openExternal(REPO) },
        {
          label: 'À propos de Calepineur',
          click: () => dialog.showMessageBox(win, {
            type: 'info', title: 'À propos', message: `Calepineur ${app.getVersion()}`,
            detail: `Calepinage / nesting automatique de pièces sur tôles.\nMoteur NFP (Minkowski) + algorithme génétique.\nElectron ${process.versions.electron} · Chromium ${process.versions.chrome}\n${REPO}`,
          }),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600,
    title: 'Calepineur', backgroundColor: '#ffffff', show: false,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); } });
  win.once('ready-to-show', () => { if (!SELF_TEST) { win.maximize(); win.show(); } });
  win.on('closed', () => { win = null; });
  win.loadFile(PAGE);
  if (SELF_TEST) selfTest();
}

// téléchargements (exports) : boîte « Enregistrer sous » native, dossier Documents par défaut
function wireDownloads() {
  session.defaultSession.on('will-download', (e, item) => {
    const name = item.getFilename(), ext = path.extname(name).slice(1).toLowerCase();
    if (SELF_TEST) { item.setSavePath(path.join(app.getPath('temp'), 'calepineur-selftest-' + name)); return; }
    item.setSaveDialogOptions({ title: 'Enregistrer sous', defaultPath: path.join(app.getPath('documents'), name), filters: (FILTERS[ext] || []).concat([{ name: 'Tous les fichiers', extensions: ['*'] }]) });
  });
}

// --self-test : lance la démo, vérifie un résultat complet, exporte un DXF, code de sortie 0/1
function selfTest() {
  const out = (m) => { try { process.stdout.write(m + '\n'); } catch (e) { /* pas de console */ } if (process.env.CALEPINEUR_SELFTEST_LOG) try { fs.appendFileSync(process.env.CALEPINEUR_SELFTEST_LOG, m + '\n'); } catch (e) { /* ignoré */ } };
  const fail = (m) => { out('SELFTEST ÉCHEC : ' + m); app.exit(1); };
  const errors = [];
  win.webContents.on('console-message', (...a) => { const ev = a[0]; const level = ev && ev.level !== undefined ? ev.level : a[1]; const msg = ev && ev.message !== undefined ? ev.message : a[2]; if (level === 'error' || level === 3) errors.push(msg); });
  win.webContents.on('render-process-gone', (e, d) => fail('rendu interrompu ' + d.reason));
  setTimeout(() => fail('délai dépassé'), 90000);
  win.webContents.once('did-finish-load', async () => {
    try {
      const js = (c) => win.webContents.executeJavaScript(c, true);
      await js(`localStorage.clear(); document.getElementById('bDemo').click(); document.getElementById('bStart').click(); true`);
      let st = '';
      for (let i = 0; i < 60; i++) {
        await new Promise(r => setTimeout(r, 500));
        st = await js(`document.getElementById('stats').innerText`);
        if (/60\s*\/\s*60/.test(st) && i >= 12) break;
      }
      if (!/60\s*\/\s*60/.test(st)) return fail('pièces non toutes placées : ' + st.replace(/\s+/g, ' '));
      await js(`document.getElementById('bStart').click(); true`);
      const dl = new Promise((res) => session.defaultSession.once('will-download', (e, item) => item.once('done', (ev, state) => res([state, item.getSavePath()]))));
      await js(`document.getElementById('bExpDXF').click(); true`);
      const [state, file] = await Promise.race([dl, new Promise(r => setTimeout(() => r(['timeout', '']), 10000))]);
      if (state !== 'completed') return fail('export DXF : ' + state);
      const dxf = fs.readFileSync(file, 'utf8');
      if (!/ENTITIES[\s\S]*POLYLINE[\s\S]*EOF/.test(dxf)) return fail('DXF exporté invalide');
      if (errors.length) return fail('erreurs console : ' + errors.join(' | '));
      out('SELFTEST OK · ' + st.replace(/\s+/g, ' ') + ' · DXF ' + dxf.length + ' octets');
      app.exit(0);
    } catch (e) { fail(String(e && e.stack || e)); }
  });
}

app.whenReady().then(() => {
  buildMenu();
  wireDownloads();
  createWindow();
});
app.on('window-all-closed', () => app.quit());
