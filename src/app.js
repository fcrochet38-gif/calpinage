/* app.js — interface, algorithme génétique, rendu, exports */
{
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 0) => Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const f4 = n => (Math.abs(n) < 5e-5 ? '0' : n.toFixed(4).replace(/\.?0+$/, ''));
  const COLORS = ['#3a6fb0', '#c8553d', '#2a9d8f', '#d9a21b', '#7b5ea7', '#4c8c3a', '#c05a9a', '#4f6d7a', '#a8662a', '#1f93c4', '#8a8f2a', '#a23e48'];
  const DEF = { spacing: 3, margin: 5, rotations: 4, mirror: false, holes: true, strategy: 'left', tol: 0.2, pop: 12, mut: 10, threads: 0, stopAfter: 45, joinTol: 0.05, svgScale: 'auto', dedupe: true };
  const HC = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
  const FIELDS = [
    ['Découpe'],
    { k: 'spacing', l: 'Espacement entre pièces', u: 'mm', min: 0, step: 0.5, t: "Distance minimale entre deux contours. Doit couvrir la saignée (kerf) + une sécurité thermique. Repères : laser 1–3 mm · jet d'eau 2–4 mm · plasma 4–8 mm · oxycoupage ≥ 10 mm." },
    { k: 'margin', l: 'Marge au bord de tôle', u: 'mm', min: 0, step: 0.5, t: 'Bande inutilisable au bord de la tôle : bridage, rive cisaillée ou oxydée, amorçage. Ne s\'applique pas entre pièces. Typique : 5–10 mm.' },
    { k: 'rotations', l: 'Rotations', o: [[1, 'Aucune (0°)'], [2, '0° / 180°'], [4, 'Pas de 90°'], [8, 'Pas de 45°'], [12, 'Pas de 30°'], [24, 'Pas de 15°'], [0, 'Libre (tout angle)']], t: 'Angles testés pour chaque pièce. Plus d\'angles = calepinage plus dense mais calcul plus long. « Libre » : n\'importe quel angle, affiné par l\'algorithme (convergence plus lente, laisser tourner plus longtemps). Les pièces réglées « 0/180° » ou « Fixe » restent contraintes.' },
    { k: 'mirror', l: 'Retournement (miroir) autorisé', c: 1, t: 'Autorise la pièce retournée (symétrique). À désactiver si une face compte : inox brossé, tôle filmée ou prélaquée, gravure, sens de pliage imposé.' },
    { k: 'holes', l: 'Placer des pièces dans les trous', c: 1, t: 'Autorise les petites pièces dans les découpes intérieures des grandes (trous, lumières, évidements). Gain matière, calcul un peu plus long.' },
    { k: 'strategy', l: 'Compactage', o: [['left', 'Vers la gauche (chute à droite)'], ['bottom', 'Vers le bas (chute en haut)'], ['box', 'Boîte englobante minimale']], t: 'Sens de tassement des pièces. Gauche : chute réutilisable à droite sur toute la hauteur. Bas : chute en haut sur toute la largeur. Boîte : minimise le rectangle occupé (chute en L, moins réutilisable).' },
    { k: 'tol', l: 'Tolérance géométrique', u: 'mm', min: 0.01, step: 0.05, t: 'Écart max. entre les courbes réelles et les segments utilisés pour le calcul. L\'écart est compensé (aucune collision possible), mais les pièces courbes peuvent être écartées jusqu\'à 2 × cette valeur en plus. Plus grand = plus rapide. Conseillé : 0,1–0,3 mm. L\'export reste exact (arcs d\'origine).' },
    ['Optimisation'],
    { k: 'pop', l: 'Population', min: 4, max: 60, step: 1, t: 'Nombre de solutions candidates par génération (algorithme génétique). Plus grand = exploration plus large mais progression plus lente. Conseillé : 10–20.' },
    { k: 'mut', l: 'Taux de mutation', u: '%', min: 1, max: 50, step: 1, t: 'Probabilité de modifier chaque pièce de la séquence (ordre, angle, miroir) entre deux générations. Faible = affine la meilleure solution ; élevé = explore davantage. Conseillé : 5–20 %.' },
    { k: 'threads', l: 'Threads de calcul', o: [[0, 'Auto (' + HC + ')']].concat([1, 2, 3, 4, 6, 8, 12, 16].map(n => [n, String(n)])), t: 'Nombre de cœurs processeur utilisés en parallèle. Auto = cœurs − 1, pour garder la machine réactive.' },
    { k: 'stopAfter', l: 'Arrêt auto. sans amélioration', u: 's', min: 0, step: 5, h: '0 = jamais', t: 'Arrête le calcul si aucune meilleure solution n\'est trouvée pendant cette durée. 0 = jamais (arrêt manuel). En rotation libre, prévoir 90 s ou plus.' },
    ['Import'],
    { k: 'joinTol', l: 'Tolérance de jonction des segments', u: 'mm', min: 0.001, step: 0.01, t: 'Distance max. entre deux extrémités pour les considérer reliées et fermer un contour à l\'import DXF/SVG. Augmenter (0,1–0,5 mm) si des contours sont signalés « ouverts ».' },
    { k: 'svgScale', l: 'Échelle SVG', o: [['auto', 'Auto (width / viewBox)'], ['96', '1 px = 1/96 po (Inkscape, Illustrator)'], ['72', '1 px = 1/72 po (anciens logiciels)'], ['1', '1 unité = 1 mm']], t: 'Conversion des unités SVG en mm. Auto : d\'après width/height (mm, in…) et viewBox. 96 dpi : Inkscape, Illustrator récents. 72 dpi : anciens logiciels. 1 unité = 1 mm : exports CAO.' },
    { k: 'dedupe', l: 'Regrouper les pièces identiques', c: 1, t: 'À l\'import, fusionne les contours identiques d\'un même fichier en une seule référence avec quantité. Désactiver pour garder chaque contour séparé.' },
  ];

  let state = { shapes: [], sheets: [], cfg: { ...DEF } };
  let uid = 1;
  const nid = () => uid++;

  // ---------------------------------------------------------------- persistance
  const LS = 'calepineur.v1';
  let saveT = 0;
  function persist() {
    clearTimeout(saveT);
    saveT = setTimeout(() => { try { localStorage.setItem(LS, JSON.stringify(projectData())); } catch (e) { /* stockage indisponible */ } }, 400);
  }
  function projectData() {
    const b = N.best, layout = b ? { manual: !!b.manual, sheets: b.res.sheets.map(sh => ({ ti: sh.ti, parts: sh.parts.map(({ k, si, m, a, x, y }) => ({ k, si, m, a, x, y })) })), unplaced: b.res.unplaced } : null;
    return { app: 'calepineur', version: 1, cfg: state.cfg, shapes: state.shapes.map(s => ({ name: s.name, qty: s.qty, rot: s.rot, contours: s.contours })), sheets: state.sheets.map(s => ({ kind: s.kind, name: s.name, w: s.w, h: s.h, qty: s.qty, contours: s.contours })), layout };
  }
  // disposition enregistrée (auto ou manuelle) : rechargée si elle correspond toujours aux pièces et tôles
  function restoreLayout(l) {
    if (!l || !Array.isArray(l.sheets) || !Array.isArray(l.unplaced)) return;
    const b = buildJob(true);
    if (!b) return;
    const inst = b.job.inst, seen = new Set();
    const okK = (k, si) => Number.isInteger(k) && k >= 0 && k < inst.length && !seen.has(k) && (si === undefined || inst[k] === si) && seen.add(k);
    const ok = l.sheets.every(sh => b.refs.sheets[sh.ti] && Array.isArray(sh.parts) && sh.parts.every(p => okK(p.k, p.si) && [p.a, p.x, p.y].every(Number.isFinite)))
      && l.unplaced.every(k => okK(k)) && seen.size === inst.length;
    if (!ok) return;
    N.job = b.job; N.refs = b.refs; N.dom = b.dom; N.hist = []; N.autoBest = null; N.stale = false;
    N.best = { res: { sheets: l.sheets, unplaced: l.unplaced }, refs: b.refs, manual: !!l.manual };
    editor.score(N.best);
  }
  function loadProject(d) {
    if (!d || d.app !== 'calepineur') throw new Error('Fichier projet non reconnu');
    state.cfg = { ...DEF, ...(d.cfg || {}) };
    state.shapes = (d.shapes || []).map(s => mkShape(s.name, s.contours, s.qty, s.rot));
    state.sheets = (d.sheets || []).map(s => (s.kind === 'poly' ? mkPolySheet(s.name, s.contours, s.qty) : mkRect(s.w, s.h, s.qty)));
  }
  function mkShape(name, contours, qty = 1, rot = 'all') {
    const fl = contours.map(c => Geo.flatten({ pts: c }, 0.1));
    const area = fl.reduce((a, f) => a + Geo.area(f), 0);
    const bb = Geo.bbox(fl[0]);
    return { id: nid(), name, contours, qty, rot, area: Math.abs(area), w: bb.x1 - bb.x0, h: bb.y1 - bb.y0, holes: contours.length - 1, color: COLORS[(uid - 1) % COLORS.length], disp: null };
  }
  function mkRect(w, h, qty = 0) { return { id: nid(), kind: 'rect', w: +w, h: +h, qty: +qty || 0 }; }
  function mkPolySheet(name, contours, qty = 1) {
    const fl = contours.map(c => Geo.flatten({ pts: c }, 0.1)), bb = Geo.bbox(fl[0]);
    return { id: nid(), kind: 'poly', name, contours, qty: +qty || 0, w: bb.x1 - bb.x0, h: bb.y1 - bb.y0, area: Math.abs(fl.reduce((a, f) => a + Geo.area(f), 0)) };
  }
  const disp = s => s.disp || (s.disp = s.contours.map(c => Geo.flatten({ pts: c }, 0.15)));
  const sheetArea = s => (s.kind === 'rect' ? s.w * s.h : s.area);

  // ---------------------------------------------------------------- exemple
  function demo() {
    const B = Math.tan(Math.PI / 8);
    const C = (cx, cy, r) => [{ x: cx + r, y: cy, b: 1 }, { x: cx - r, y: cy, b: 1 }];
    const RR = (x, y, w, h, r) => [{ x: x + r, y, b: 0 }, { x: x + w - r, y, b: B }, { x: x + w, y: y + r, b: 0 }, { x: x + w, y: y + h - r, b: B }, { x: x + w - r, y: y + h, b: 0 }, { x: x + r, y: y + h, b: B }, { x, y: y + h - r, b: 0 }, { x, y: y + r, b: B }];
    const SL = (cx, cy, L, W) => [{ x: cx - L / 2 + W / 2, y: cy - W / 2, b: 0 }, { x: cx + L / 2 - W / 2, y: cy - W / 2, b: 1 }, { x: cx + L / 2 - W / 2, y: cy + W / 2, b: 0 }, { x: cx - L / 2 + W / 2, y: cy + W / 2, b: 1 }];
    const P = a => a.map(([x, y, b]) => ({ x, y, b: b || 0 }));
    const bolt = [];
    for (let i = 0; i < 6; i++) { const t = i * Math.PI / 3; bolt.push(C(90 + 65 * Math.cos(t), 90 + 65 * Math.sin(t), 5)); }
    const set = [
      ['Platine 200×150', 4, [RR(0, 0, 200, 150, 12), C(20, 20, 7), C(180, 20, 7), C(180, 130, 7), C(20, 130, 7), SL(100, 75, 80, 22)]],
      ['Flasque Ø180', 3, [C(90, 90, 90), C(90, 90, 40)].concat(bolt)],
      ['Équerre 160×120', 6, [P([[0, 0], [160, 0], [160, 40], [52, 40, -B], [40, 52], [40, 120], [0, 120]]), C(130, 20, 6), C(20, 95, 6)]],
      ['Gousset 120', 10, [P([[0, 0], [120, 0], [120, 15], [15, 120], [0, 120]]), C(28, 28, 6)]],
      ['Rondelle Ø60', 12, [C(30, 30, 30), C(30, 30, 10)]],
      ['Patte oblongue', 8, [SL(70, 20, 140, 40), C(20, 20, 6.5), SL(95, 20, 40, 13)]],
      ['Bride en U', 2, [P([[0, 0], [220, 0], [220, 100], [180, 100], [180, 40], [40, 40], [40, 100], [0, 100]]), C(20, 80, 7), C(200, 80, 7)]],
      ['Cale 50×30', 15, [RR(0, 0, 50, 30, 4)]],
    ];
    state.shapes = [];
    for (const [name, qty, cs] of set) {
      const sh = Importer.buildShapes(cs, 0.1)[0];
      state.shapes.push(mkShape(name, sh.contours, qty));
    }
    state.sheets = [mkRect(1000, 500, 0)];
  }

  // ---------------------------------------------------------------- import
  function readFile(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsText(f); }); }
  async function importFiles(files, asSheet) {
    const c = state.cfg;
    for (const f of files) {
      try {
        const text = await readFile(f);
        const r = Importer.importText(f.name, text, { tol: 0.05, joinTol: c.joinTol, svgScale: c.svgScale });
        const base = f.name.replace(/\.[^.]+$/, '');
        if (!r.shapes.length) { toast(`${f.name} : aucun contour fermé trouvé` + (r.open ? ` (${r.open} contours ouverts)` : ''), true); continue; }
        if (asSheet) {
          const big = r.shapes.reduce((a, b) => (b.area > a.area ? b : a));
          state.sheets.push(mkPolySheet(base, big.contours, 1));
          toast(`Chute « ${base} » ajoutée : ${fmt(big.w, 0)} × ${fmt(big.h, 0)} mm`);
          continue;
        }
        let groups = r.shapes.map(s => ({ s, q: 1 }));
        if (c.dedupe) {
          const m = new Map();
          for (const s of r.shapes) {
            const k = [s.area.toFixed(1), s.w.toFixed(2), s.h.toFixed(2), s.contours.length].join('|');
            if (m.has(k)) m.get(k).q++; else m.set(k, { s, q: 1 });
          }
          groups = [...m.values()];
        }
        groups.forEach((g, i) => state.shapes.push(mkShape(groups.length > 1 ? `${base} #${i + 1}` : base, g.s.contours, g.q)));
        const sk = Object.entries(r.skipped).map(([k, v]) => `${k}×${v}`).join(', ');
        toast(`${f.name} : ${r.shapes.length} pièce(s), ${groups.length} référence(s)` + (r.open ? ` · ${r.open} contour(s) ouvert(s) ignoré(s)` : '') + (sk ? ` · ignoré : ${sk}` : ''), !!r.open);
      } catch (e) { toast(`${f.name} : ${e.message}`, true); }
    }
    invalidate(); renderParts(); renderSheets(); persist();
  }

  // ---------------------------------------------------------------- rendu listes
  function pathD(polys, sx = 1) {
    return polys.map(f => { let d = ''; for (let i = 0; i < f.length; i += 2) d += (i ? 'L' : 'M') + (f[i] * sx).toFixed(2) + ' ' + (f[i + 1] * sx).toFixed(2); return d + 'Z'; }).join('');
  }
  function thumb(s) {
    const w = Math.max(s.w, s.h) || 1, p = w * 0.06;
    return `<svg viewBox="${-p} ${-s.h - p - (w - s.h) / 2} ${w + 2 * p} ${w + 2 * p}" aria-hidden="true"><g transform="scale(1,-1) translate(${(w - s.w) / 2},0)"><path d="${pathD(disp(s))}" fill="${s.color}" fill-opacity=".35" stroke="${s.color}" stroke-width="${w / 60}" fill-rule="evenodd"/></g></svg>`;
  }
  function fitsAnySheet(s) {
    const c = state.cfg, d = Math.min(s.w, s.h), D = Math.max(s.w, s.h);
    return state.sheets.some(sh => { const W = sh.w - 2 * c.margin, H = sh.h - 2 * c.margin; return s.rot === 'none' ? s.w <= W + 1e-6 && s.h <= H + 1e-6 : (D <= Math.max(W, H) + 1e-6 && d <= Math.min(W, H) + 1e-6) || c.rotations > 4 || !c.rotations; });
  }
  const ROT_TIP = 'Orientation autorisée pour cette pièce. Auto : angles de Réglages → Rotations (tout angle si « Libre »), miroir si autorisé. 0/180° : respecte le sens du fil / laminage. Fixe : orientation du fichier, sans rotation ni miroir.';
  function renderParts() {
    const L = $('#partList');
    if (!state.shapes.length) {
      L.innerHTML = '<p class="empty">Aucune pièce. Importez des fichiers DXF ou SVG, ou chargez l\'exemple.</p>';
    } else {
      L.innerHTML = state.shapes.map(s => `<div class="part" data-id="${s.id}">
        <div class="th">${thumb(s)}</div>
        <div class="pi"><input class="nm" value="${esc(s.name)}" aria-label="Nom"><span class="dim">${fmt(s.w, 1)} × ${fmt(s.h, 1)} mm${s.holes ? ` · ${s.holes} trou${s.holes > 1 ? 's' : ''}` : ''}${fitsAnySheet(s) ? '' : ' · <b class="warn">trop grande</b>'}</span></div>
        <label class="q" data-tip="Quantité à découper (0 = ignorée)"><span>Qté</span><input type="number" class="qty" min="0" step="1" value="${s.qty}"></label>
        <select class="rot" aria-label="Rotation" data-tip="${esc(ROT_TIP)}"><option value="all"${s.rot === 'all' ? ' selected' : ''}>Auto</option><option value="180"${s.rot === '180' ? ' selected' : ''}>0/180°</option><option value="none"${s.rot === 'none' ? ' selected' : ''}>Fixe</option></select>
        <button class="del" data-tip="Supprimer la référence" aria-label="Supprimer">×</button></div>`).join('');
    }
    const n = state.shapes.reduce((a, s) => a + s.qty, 0), A = state.shapes.reduce((a, s) => a + s.qty * s.area, 0);
    $('#nParts').textContent = n ? n : '';
    $('#partTotals').textContent = state.shapes.length ? `${state.shapes.length} référence(s) · ${fmt(n)} pièce(s) · ${fmt(A / 1e6, 3)} m²` : '';
    renderIdle();
  }
  function renderSheets() {
    $('#sheetList').innerHTML = state.sheets.map((s, i) => `<div class="sheet" data-id="${s.id}">
      <span class="ord">${i + 1}</span>
      ${s.kind === 'rect'
        ? `<label class="d"><input type="number" class="sw" min="1" step="1" value="${s.w}" aria-label="Largeur"></label><span class="x">×</span><label class="d"><input type="number" class="sh" min="1" step="1" value="${s.h}" aria-label="Hauteur"></label><span class="u">mm</span>`
        : `<span class="pn">${esc(s.name)}<small>${fmt(s.w, 0)} × ${fmt(s.h, 0)} mm · chute</small></span>`}
      <label class="q" data-tip="Nombre de tôles disponibles dans ce format. Vide = illimité."><span>Qté</span><input type="number" class="sq" min="0" step="1" value="${s.qty || ''}" placeholder="∞"></label>
      <button class="up" data-tip="Utiliser ce format en priorité (ordre de consommation)" aria-label="Monter"${i ? '' : ' disabled'}>↑</button>
      <button class="del" data-tip="Supprimer ce format" aria-label="Supprimer">×</button></div>`).join('') || '<p class="empty">Aucune tôle.</p>';
  }
  function renderCfg() {
    $('#cfgForm').innerHTML = FIELDS.map(f => {
      if (Array.isArray(f)) return `<h3>${f[0]}</h3>`;
      const v = state.cfg[f.k], tip = f.t ? ` data-tip="${esc(f.t)}"` : '', q = f.t ? '<i class="qm" aria-hidden="true">?</i>' : '';
      if (f.c) return `<label class="chk"${tip}><input type="checkbox" data-k="${f.k}"${v ? ' checked' : ''}><span>${f.l}${q}</span></label>`;
      if (f.o) return `<label class="fld"${tip}><span>${f.l}${q}</span><select data-k="${f.k}">${f.o.map(([val, t]) => `<option value="${val}"${String(val) === String(v) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
      return `<label class="fld"${tip}><span>${f.l}${q}${f.h ? `<small>${f.h}</small>` : ''}</span><span class="in"><input type="number" data-k="${f.k}" value="${v}" min="${f.min}"${f.max ? ` max="${f.max}"` : ''} step="${f.step}">${f.u ? `<i>${f.u}</i>` : ''}</span></label>`;
    }).join('');
  }

  // ---------------------------------------------------------------- événements listes
  const findShape = el => state.shapes.find(s => s.id === +el.closest('.part').dataset.id);
  const findSheet = el => state.sheets.find(s => s.id === +el.closest('.sheet').dataset.id);
  $('#partList').addEventListener('input', e => {
    const s = findShape(e.target);
    if (!s) return;
    if (e.target.classList.contains('nm')) s.name = e.target.value;
    if (e.target.classList.contains('qty')) { s.qty = Math.max(0, Math.round(+e.target.value || 0)); invalidate(); updateTotals(); }
    persist();
  });
  $('#partList').addEventListener('change', e => {
    const s = findShape(e.target);
    if (s && e.target.classList.contains('rot')) { s.rot = e.target.value; invalidate(); persist(); }
  });
  $('#partList').addEventListener('click', e => {
    if (!e.target.classList.contains('del')) return;
    const s = findShape(e.target);
    state.shapes = state.shapes.filter(x => x !== s);
    invalidate(true); renderParts(); persist();
  });
  function updateTotals() {
    const n = state.shapes.reduce((a, s) => a + s.qty, 0), A = state.shapes.reduce((a, s) => a + s.qty * s.area, 0);
    $('#nParts').textContent = n || '';
    $('#partTotals').textContent = `${state.shapes.length} référence(s) · ${fmt(n)} pièce(s) · ${fmt(A / 1e6, 3)} m²`;
    renderIdle();
  }
  $('#sheetList').addEventListener('input', e => {
    const s = findSheet(e.target);
    if (!s) return;
    const v = +e.target.value;
    if (e.target.classList.contains('sw') && v > 0) s.w = v;
    if (e.target.classList.contains('sh') && v > 0) s.h = v;
    if (e.target.classList.contains('sq')) s.qty = Math.max(0, Math.round(v || 0));
    invalidate(true); persist();
  });
  $('#sheetList').addEventListener('click', e => {
    const s = findSheet(e.target);
    if (!s) return;
    const i = state.sheets.indexOf(s);
    if (e.target.classList.contains('del')) state.sheets.splice(i, 1);
    else if (e.target.classList.contains('up') && i > 0) { state.sheets.splice(i, 1); state.sheets.splice(i - 1, 0, s); }
    else return;
    invalidate(true); renderSheets(); persist();
  });
  $('#cfgForm').addEventListener('change', e => {
    const k = e.target.dataset.k;
    if (!k) return;
    let v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (e.target.type === 'number' || k === 'rotations' || k === 'threads') v = Math.max(0, +v || 0);
    if (k === 'tol') v = Math.max(0.01, v);
    if (k === 'pop') v = Math.max(4, Math.min(60, Math.round(v)));
    state.cfg[k] = v;
    if (!['joinTol', 'svgScale', 'dedupe', 'stopAfter'].includes(k)) invalidate();
    persist(); renderParts();
  });
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.tabp').forEach(p => { p.hidden = p.id !== 'tab-' + b.dataset.tab; });
  }));
  $('#fParts').addEventListener('change', e => { importFiles([...e.target.files], false); e.target.value = ''; });
  $('#fSheet').addEventListener('change', e => { importFiles([...e.target.files], true); e.target.value = ''; });
  $('#bAddSheet').addEventListener('click', () => { const l = state.sheets[state.sheets.length - 1]; state.sheets.push(mkRect(l ? l.w : 3000, l ? l.h : 1500, 0)); renderSheets(); invalidate(true); persist(); });
  $('#bDemo').addEventListener('click', () => { stop(); demo(); invalidate(true); renderParts(); renderSheets(); persist(); toast('Exemple chargé : 8 références, 60 pièces'); });
  $('#bClear').addEventListener('click', () => { stop(); state.shapes = []; invalidate(true); renderParts(); persist(); });
  // glisser-déposer
  let dragN = 0;
  addEventListener('dragenter', e => { e.preventDefault(); dragN++; document.body.classList.add('dragging'); });
  addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; document.body.classList.remove('dragging'); } });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => {
    e.preventDefault(); dragN = 0; document.body.classList.remove('dragging');
    const fs = [...(e.dataTransfer && e.dataTransfer.files || [])].filter(f => /\.(dxf|svg)$/i.test(f.name));
    if (fs.length) importFiles(fs, !!e.target.closest('#tab-sheets'));
  });

  // ---------------------------------------------------------------- algorithme génétique
  const N = { running: false, workers: [], pop: [], gen: 0, evals: 0, best: null, autoBest: null, seen: new Map(), t0: 0, tImp: 0, hist: [], job: null, refs: null, dom: null, timer: 0, errors: 0, stale: false };
  const normA = a => Math.round((((a % 360) + 360) % 360) * 100) / 100;
  // angles (0–90°) alignant une arête de l'enveloppe convexe sur l'axe X, classés par aire de boîte englobante
  function hullAngles(fl) {
    const P = [];
    for (let i = 0; i < fl.length; i += 2) P.push([fl[i], fl[i + 1]]);
    P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    const H = lo.slice(0, -1).concat(up.slice(0, -1)), sc = [];
    for (let i = 0; i < H.length; i++) {
      const a = H[i], b = H[(i + 1) % H.length], th = -Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(th), s = Math.sin(th);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of H) { const x = p[0] * c - p[1] * s, y = p[0] * s + p[1] * c; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      sc.push({ a: normA(th * 180 / Math.PI) % 90, ar: (x1 - x0) * (y1 - y0) });
    }
    sc.sort((p, q) => p.ar - q.ar);
    const out = [];
    for (const o of sc) { const a = Math.round(o.a * 100) / 100; if (a > 0.05 && a < 89.95 && !out.some(r => Math.abs(r - a) < 0.5)) out.push(a); if (out.length >= 3) break; }
    return out;
  }
  function buildJob(silent) {
    const c = state.cfg;
    const shapes = state.shapes.filter(s => s.qty > 0);
    const sheets = state.sheets.filter(s => s.w > 0 && s.h > 0);
    if (!shapes.length) { if (!silent) toast('Aucune pièce à placer', true); return null; }
    if (!sheets.length) { if (!silent) toast('Ajoutez au moins une tôle', true); return null; }
    const R = c.rotations, all = R > 0 ? Array.from({ length: R }, (_, i) => Math.round(i * 360 / R * 1e6) / 1e6) : null;
    const jShapes = [], dom = [], inst = [];
    const t = c.tol / 2;
    shapes.forEach((s, j) => {
      const polys = s.contours.map(ct => Geo.rdp(Geo.flatten({ pts: ct }, t), t));
      jShapes.push({ polys, area: s.area });
      // domaine d'angles : liste discrète, ou null = libre (candidats + mutation continue)
      if (s.rot === 'none') dom.push({ list: [0], mir: false });
      else if (s.rot === '180') dom.push({ list: R === 1 ? [0] : [0, 180], mir: false });
      else if (all) dom.push({ list: all, mir: c.mirror });
      else {
        const cand = [0, 90, 180, 270];
        for (const a of hullAngles(polys[0])) for (let q = 0; q < 4; q++) cand.push(normA(a + q * 90));
        dom.push({ list: null, cand, mir: c.mirror });
      }
      for (let q = 0; q < s.qty; q++) inst.push(j);
    });
    const jSheets = sheets.map(s => (s.kind === 'rect'
      ? { kind: 'rect', w: s.w, h: s.h, qty: s.qty, area: s.w * s.h }
      : { kind: 'poly', polys: s.contours.map(ct => Geo.flatten({ pts: ct }, t)), w: s.w, h: s.h, qty: s.qty, area: s.area }));
    return { job: { cfg: { spacing: c.spacing, margin: c.margin, tol: c.tol, holes: c.holes, strategy: c.strategy }, shapes: jShapes, inst, sheets: jSheets }, refs: { shapes, sheets, cfg: { ...c } }, dom };
  }
  // gène = [instance, angle °, miroir 0/1]
  const keyOf = g => g.map(([k, a, m]) => N.job.inst[k] + '.' + a + (m ? 'm' : '')).join(',');
  function randAngle(k, cur) {
    const d = N.dom[N.job.inst[k]];
    if (d.list) return d.list[Math.floor(Math.random() * d.list.length)];
    const r = Math.random();
    if (r < 0.5) return d.cand[Math.floor(Math.random() * d.cand.length)];
    if (r < 0.85) return normA(cur + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 15)));
    return Math.floor(Math.random() * 360);
  }
  function mutate(g, rate) {
    const c = g.map(x => x.slice()), r = rate !== undefined ? rate : state.cfg.mut / 100;
    for (let i = 0; i < c.length; i++) {
      if (Math.random() < r && i + 1 < c.length) { const t = c[i]; c[i] = c[i + 1]; c[i + 1] = t; }
      if (Math.random() < r) {
        c[i][1] = randAngle(c[i][0], c[i][1]);
        if (N.dom[N.job.inst[c[i][0]]].mir && Math.random() < 0.5) c[i][2] = c[i][2] ? 0 : 1;
      }
    }
    return c;
  }
  function mate(m, f) {
    const cut = Math.round(Math.min(Math.max(Math.random(), 0.1), 0.9) * (m.length - 1));
    const take = (a, b) => { const h = a.slice(0, cut).map(x => x.slice()), s = new Set(h.map(x => x[0])); for (const x of b) if (!s.has(x[0])) h.push(x.slice()); return h; };
    return [take(m, f), take(f, m)];
  }
  function pick(pop, excl) {
    const P = pop.filter(p => p !== excl), n = P.length, tot = n * (n + 1) / 2;
    let r = Math.random() * tot;
    for (let i = 0; i < n; i++) { r -= n - i; if (r <= 0) return P[i]; }
    return P[0];
  }
  function nextGen() {
    N.pop.sort((a, b) => a.fit - b.fit);
    const P = state.cfg.pop, next = [{ g: N.pop[0].g, fit: N.pop[0].fit }];
    let tries = 0;
    while (next.length < P && tries++ < P * 20) {
      const m = pick(N.pop), f = pick(N.pop, m);
      for (const c of mate(m.g, f.g)) {
        if (next.length >= P) break;
        let ch = mutate(c), t = 0;
        while (N.seen.has(keyOf(ch)) && t++ < 6) ch = mutate(ch);
        if (!N.seen.has(keyOf(ch)) || tries > P * 10) next.push({ g: ch });
      }
    }
    while (next.length < P) next.push({ g: mutate(next[0].g) });
    N.pop = next;
    N.gen++;
  }
  function dispatch() {
    let guard = 0;
    while (N.running && guard++ < 40) {
      for (const w of N.workers) {
        if (!w.ready || w.busy) continue;
        let ind;
        while ((ind = N.pop.find(p => p.fit === undefined && !p.flight))) {
          const k = keyOf(ind.g);
          if (N.seen.has(k)) { ind.fit = N.seen.get(k); continue; }
          ind.flight = true; ind.key = k; break;
        }
        if (!ind) break;
        w.busy = true; w.ind = ind;
        w.postMessage({ type: 'eval', genes: ind.g });
      }
      if (N.pop.every(p => p.fit !== undefined)) { nextGen(); continue; }
      break;
    }
    if (N.running && !N.workers.some(w => w.busy)) setTimeout(dispatch, 30);
  }
  function onMsg(w, m) {
    if (!N.running) return;
    if (m.type === 'ready') { w.ready = true; dispatch(); return; }
    const ind = w.ind;
    w.busy = false; w.ind = null;
    if (!ind) return;
    ind.flight = false;
    if (m.type === 'error') {
      ind.fit = Infinity; N.errors++;
      console.error('Worker :', m.msg);
      if (N.errors > 10) { stop(); toast('Erreur de calcul : ' + m.msg, true); return; }
    } else {
      ind.fit = m.fitness;
      if (N.seen.size > 50000) N.seen.clear();
      N.seen.set(ind.key, m.fitness);
      N.evals++;
      if (!N.best || m.fitness < N.best.res.fitness - 1e-6) {
        N.best = { res: m, refs: N.refs };
        N.tImp = performance.now();
        N.hist.push([(N.tImp - N.t0) / 1000, m.fitness]);
        scheduleRender();
      }
    }
    dispatch();
  }
  const threads = () => state.cfg.threads || HC;
  const workerURL = () => URL.createObjectURL(new Blob([$('#worker-src').textContent], { type: 'text/javascript' }));
  function start() {
    if (N.best && N.best.manual && !confirm('Le placement manuel en cours sera remplacé par un nouveau calcul. Continuer ?')) return;
    if (editor.isOpen()) editor.close();
    const b = buildJob();
    if (!b) return;
    stop(true);
    N.job = b.job; N.refs = b.refs; N.dom = b.dom; N.best = null; N.autoBest = null; N.hist = []; N.seen = new Map(); N.gen = 0; N.evals = 0; N.errors = 0; N.stale = false;
    const order = N.job.inst.map((_, k) => k).sort((a, b) => N.job.shapes[N.job.inst[b]].area - N.job.shapes[N.job.inst[a]].area);
    const adam = order.map(k => [k, 0, 0]);
    N.pop = [{ g: adam }];
    while (N.pop.length < state.cfg.pop) N.pop.push({ g: mutate(adam) });
    const url = workerURL();
    const n = threads();
    N.running = true;
    for (let i = 0; i < n; i++) {
      const w = new Worker(url);
      w.onmessage = e => onMsg(w, e.data);
      w.onerror = e => { e.preventDefault(); console.error(e.message); if (N.running) { stop(); toast('Le calcul a échoué : ' + (e.message || 'erreur worker'), true); } };
      w.postMessage({ type: 'init', job: N.job });
      N.workers.push(w);
    }
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    N.t0 = N.tImp = performance.now();
    N.timer = setInterval(tick, 500);
    $('#bStart').textContent = 'Arrêter';
    $('#bStart').classList.add('run');
    document.body.classList.add('running');
    renderResult(); tick();
  }
  function stop(silent) {
    if (!N.running) return;
    N.running = false;
    N.workers.forEach(w => w.terminate());
    N.workers = [];
    clearInterval(N.timer);
    $('#bStart').textContent = 'Lancer le calepinage';
    $('#bStart').classList.remove('run');
    document.body.classList.remove('running');
    if (!silent) { tick(); persist(); }
  }
  // évaluation ponctuelle de séquences (complétion du placement manuel) sur des workers dédiés
  function runBatch(tasks) {
    return new Promise(resolve => {
      const url = workerURL(), out = new Array(tasks.length).fill(null), ws = [];
      let next = 0, done = 0, over = false;
      const finish = () => { if (over) return; over = true; ws.forEach(w => w.terminate()); URL.revokeObjectURL(url); resolve(out); };
      const feed = w => { if (next < tasks.length) { w.i = next++; w.postMessage(Object.assign({ type: 'eval' }, tasks[w.i])); } };
      for (let j = 0; j < Math.min(tasks.length, threads()); j++) {
        const w = new Worker(url);
        ws.push(w);
        w.onmessage = e => {
          const m = e.data;
          if (m.type === 'ready') return feed(w);
          if (m.type === 'result') out[w.i] = m; else console.error('Worker :', m.msg);
          if (++done >= tasks.length) finish(); else feed(w);
        };
        w.onerror = e => { e.preventDefault(); console.error(e.message); finish(); };
        w.postMessage({ type: 'init', job: N.job });
      }
    });
  }
  function tick() {
    const now = performance.now();
    if (N.running && state.cfg.stopAfter > 0 && N.best && now - N.tImp > state.cfg.stopAfter * 1000) {
      stop(); toast(`Arrêt automatique : aucune amélioration depuis ${state.cfg.stopAfter} s`);
    }
    renderStats();
  }
  function invalidate(clear) {
    if (editor.isOpen()) editor.close();
    if (N.running) { stop(); toast('Paramètres modifiés : calcul arrêté'); }
    if (clear && N.best) { N.best = null; N.hist = []; renderResult(); }
    else if (N.best) { N.stale = true; renderStats(); }
  }

  // ---------------------------------------------------------------- rendu résultat
  let rT = 0;
  function scheduleRender() { if (rT) return; rT = setTimeout(() => { rT = 0; renderResult(); }, 250); }
  function placedPolys(p, refs) { const s = refs.shapes[p.si]; return disp(s).map(f => Geo.xformFlat(f, p.a, p.m, p.x, p.y)); }
  function sheetSVG(sh, refs, big) {
    const st = refs.sheets[sh.ti], W = st.w, H = st.h, pad = Math.max(W, H) * 0.012, mg = refs.cfg.margin;
    let body = st.kind === 'rect'
      ? `<rect class="plate" x="0" y="0" width="${W}" height="${H}"/>` + (mg > 0 ? `<rect class="mg" x="${mg}" y="${mg}" width="${Math.max(0, W - 2 * mg)}" height="${Math.max(0, H - 2 * mg)}"/>` : '')
      : `<path class="plate" fill-rule="evenodd" d="${pathD(disp(st))}"/>`;
    const bad = new Set(sh.bad || []);
    sh.parts.forEach((p, i) => {
      const s = refs.shapes[p.si];
      body += `<path d="${pathD(placedPolys(p, refs))}" fill="${s.color}" stroke="${s.color}" class="pt${bad.has(i) ? ' bad' : ''}" fill-rule="evenodd"><title>${esc(s.name)}${p.a ? ' · ' + fmt(p.a, 1) + '°' : ''}${p.m ? ' · miroir' : ''}</title></path>`;
    });
    return `<svg viewBox="${-pad} ${-H - pad} ${W + 2 * pad} ${H + 2 * pad}" class="${big ? 'big' : ''}" role="img" aria-label="Tôle ${W} × ${H} mm"><g transform="scale(1,-1)">${body}</g></svg>`;
  }
  function sheetUtil(sh, refs) { const a = sh.parts.reduce((s, p) => s + refs.shapes[p.si].area, 0); return a / sheetArea(refs.sheets[sh.ti]); }
  function renderResult() {
    const V = $('#view');
    if (!N.best) { renderIdle(); return; }
    const { res, refs } = N.best;
    const last = res.sheets.length - 1;
    V.innerHTML = res.sheets.map((sh, i) => {
      const st = refs.sheets[sh.ti];
      const rem = i === last && st.kind === 'rect' ? (refs.cfg.strategy === 'bottom' ? ` · chute ${fmt(st.w, 0)} × ${fmt(Math.max(0, st.h - sh.ey), 0)} mm` : refs.cfg.strategy === 'left' ? ` · chute ${fmt(Math.max(0, st.w - sh.ex), 0)} × ${fmt(st.h, 0)} mm` : '') : '';
      return `<figure class="card" data-i="${i}"><figcaption data-tip="${N.running ? 'Cliquer sur la tôle pour l\'agrandir' : 'Cliquer sur la tôle pour modifier le placement à la main'}"><b>Tôle ${i + 1}</b><span>${st.kind === 'poly' ? esc(st.name) + ' · ' : ''}${fmt(st.w, 0)} × ${fmt(st.h, 0)} mm · ${sh.parts.length} pièce(s) · ${fmt(sheetUtil(sh, refs) * 100, 1)} %${rem}${sh.conf && sh.conf.length ? ` · <em>${sh.conf.length} conflit(s)</em>` : ''}</span></figcaption>${sheetSVG(sh, refs)}</figure>`;
    }).join('') + (res.unplaced.length ? `<p class="unplaced">${res.unplaced.length} pièce(s) non placée(s) : ${esc(unplacedSummary(res, refs))}. Vérifiez les dimensions des tôles, les quantités disponibles ou les rotations autorisées.</p>` : '');
    renderStats();
  }
  function unplacedSummary(res, refs) {
    const m = new Map();
    for (const k of res.unplaced) { const s = refs.shapes[N.job ? N.job.inst[k] : 0]; if (s) m.set(s.name, (m.get(s.name) || 0) + 1); }
    return [...m].map(([n, q]) => `${n} ×${q}`).join(', ');
  }
  function renderIdle() {
    if (N.best || N.running) return;
    const n = state.shapes.reduce((a, s) => a + s.qty, 0);
    $('#view').innerHTML = `<div class="idle"><svg viewBox="0 0 220 120" aria-hidden="true"><rect x="4" y="4" width="212" height="112" rx="2" class="plate"/><rect x="14" y="14" width="60" height="44" fill="${COLORS[0]}" opacity=".55"/><circle cx="104" cy="38" r="24" fill="${COLORS[1]}" opacity=".55"/><path d="M14 66h44v40H14z" fill="${COLORS[2]}" opacity=".55"/><path d="M66 66h40v14H82v26H66z" fill="${COLORS[3]}" opacity=".55"/><path d="M136 14h40l-40 40z" fill="${COLORS[4]}" opacity=".55"/><circle cx="130" cy="88" r="16" fill="${COLORS[5]}" opacity=".55"/></svg>
      <p>${n ? `${state.shapes.length} référence(s), ${fmt(n)} pièce(s) prêtes sur ${state.sheets.length} format(s) de tôle.` : 'Importez des pièces DXF / SVG pour commencer.'}</p>${n ? '<button class="primary" id="bStart2">Lancer le calepinage</button>' : ''}</div>`;
    const b2 = $('#bStart2');
    if (b2) b2.addEventListener('click', () => start());
    renderStats();
  }
  function renderStats() {
    const b = N.best, el = $('#stats');
    const t = N.running ? (performance.now() - N.t0) / 1000 : N.hist.length ? N.hist[N.hist.length - 1][0] : 0;
    const total = N.job ? N.job.inst.length : 0;
    const cell = (l, v, s = '', tip = '') => `<div class="st"${tip ? ` data-tip="${esc(tip)}"` : ''}><span>${l}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
    if (!b) {
      el.innerHTML = cell('Remplissage', '—') + cell('Tôles', '—') + cell('Pièces placées', '—') + cell('Évaluations', N.running ? fmt(N.evals) : '—', N.running ? 'calcul des NFP…' : '') + spark();
      return;
    }
    const r = b.res, placed = total - r.unplaced.length;
    let last = cell('Évaluations', fmt(N.evals), `génération ${N.gen + 1} · ${clock(t)}${N.running ? '' : ' · arrêté'}${N.stale ? ' · paramètres modifiés' : ''}`, 'Nombre de dispositions calculées par l\'algorithme génétique.');
    if (b.manual) {
      let cmp = '';
      if (N.autoBest) { const d = (effUtil(r, b.refs) - effUtil(N.autoBest.res, N.autoBest.refs)) * 100; cmp = ` · ${d >= 0 ? '+' : ''}${fmt(d, 1)} pt vs auto.`; }
      last = cell('Placement', 'Manuel', (r.nConf ? `<em>${r.nConf} conflit(s)</em>` : 'aucun conflit') + cmp, 'Disposition modifiée à la main. Conflits = chevauchements, espacement insuffisant ou pièces hors marge.');
    }
    el.innerHTML = cell('Remplissage', fmt(effUtil(r, b.refs) * 100, 1) + ' %', `hors chute finale · ${fmt(r.placedArea / r.usedArea * 100, 1)} % tôles entières`, 'Surface des pièces / surface consommée : tôles pleines + partie utilisée de la dernière tôle (selon le sens de compactage). Le second chiffre rapporte aux tôles entières.')
      + cell('Tôles', fmt(r.sheets.length), sheetMix(r, b.refs), 'Nombre et formats des tôles utilisées.')
      + cell('Pièces placées', `${fmt(placed)}<i>/${fmt(total)}</i>`, r.unplaced.length ? `<em>${r.unplaced.length} non placée(s)</em>` : 'toutes placées', 'Pièces posées / pièces demandées.')
      + last
      + spark();
  }
  // surface consommée : tôles pleines + zone utilisée de la dernière (selon le sens de compactage)
  function effUtil(r, refs) {
    let used = 0;
    r.sheets.forEach((sh, i) => {
      const st = refs.sheets[sh.ti], A = sheetArea(st);
      if (i < r.sheets.length - 1) { used += A; return; }
      const s = refs.cfg.strategy, ex = Math.min(st.w, sh.ex), ey = Math.min(st.h, sh.ey);
      used += Math.min(A, s === 'bottom' ? ey * st.w : s === 'box' ? ex * ey : ex * st.h);
    });
    return used > 0 ? r.placedArea / used : 0;
  }
  function sheetMix(r, refs) {
    const m = new Map();
    for (const s of r.sheets) { const st = refs.sheets[s.ti], k = st.kind === 'poly' ? st.name : `${fmt(st.w, 0)}×${fmt(st.h, 0)}`; m.set(k, (m.get(k) || 0) + 1); }
    return [...m].map(([k, q]) => `${q} × ${esc(k)}`).join(' · ');
  }
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function spark() {
    const h = N.hist;
    if (h.length < 2) return '<div class="st spark" data-tip="Évolution du meilleur résultat au cours du calcul"><span>Progression</span><svg viewBox="0 0 120 36"></svg></div>';
    const T = Math.max(h[h.length - 1][0], N.running ? (performance.now() - N.t0) / 1000 : 0) || 1;
    const f0 = h[0][1], rg = f0 - h[h.length - 1][1] || 1;
    let d = '';
    h.forEach(([t, f], i) => { const x = (t / T) * 118 + 1, y = 33 - ((f0 - f) / rg) * 30; d += (i ? `H${x.toFixed(1)}V` : `M${x.toFixed(1)} `) + y.toFixed(1); });
    d += `H119`;
    return `<div class="st spark" data-tip="Évolution du meilleur résultat au cours du calcul"><span>Progression</span><svg viewBox="0 0 120 36" preserveAspectRatio="none"><path d="${d}" vector-effect="non-scaling-stroke"/></svg></div>`;
  }

  // ---------------------------------------------------------------- loupe (zoom / panoramique)
  $('#view').addEventListener('click', e => {
    const card = e.target.closest('.card');
    if (!card || !N.best) return;
    const i = +card.dataset.i, sh = N.best.res.sheets[i];
    if (!N.running) { hideTip(); editor.open(i); return; }
    $('#ltitle').textContent = [...card.querySelectorAll('figcaption > *')].map(x => x.textContent).join(' · ');
    $('#lbody').innerHTML = sheetSVG(sh, N.best.refs, true);
    $('#loupe').hidden = false;
    zoomable($('#lbody svg'));
    $('#lclose').focus();
  });
  const closeLoupe = () => { $('#loupe').hidden = true; $('#lbody').innerHTML = ''; };
  $('#lclose').addEventListener('click', closeLoupe);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#loupe').hidden) closeLoupe(); });
  function zoomable(svg) {
    const v0 = svg.getAttribute('viewBox').split(' ').map(Number);
    let v = v0.slice(), drag = null;
    const set = () => svg.setAttribute('viewBox', v.join(' '));
    const toSvg = (cx, cy) => {
      const r = svg.getBoundingClientRect(), s = Math.max(v[2] / r.width, v[3] / r.height);
      return [v[0] + (v[2] - r.width * s) / 2 + (cx - r.left) * s, v[1] + (v[3] - r.height * s) / 2 + (cy - r.top) * s, s];
    };
    svg.addEventListener('wheel', e => {
      e.preventDefault();
      const [px, py] = toSvg(e.clientX, e.clientY), k = Math.exp(Math.max(-1, Math.min(1, e.deltaY * 0.0015)));
      v = [px - (px - v[0]) * k, py - (py - v[1]) * k, v[2] * k, v[3] * k]; set();
    }, { passive: false });
    svg.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; svg.setPointerCapture(e.pointerId); });
    svg.addEventListener('pointermove', e => {
      if (!drag) return;
      const s = toSvg(e.clientX, e.clientY)[2];
      v[0] -= (e.clientX - drag[0]) * s; v[1] -= (e.clientY - drag[1]) * s; drag = [e.clientX, e.clientY]; set();
    });
    svg.addEventListener('pointerup', () => { drag = null; });
    svg.addEventListener('dblclick', () => { v = v0.slice(); set(); });
  }

  // ---------------------------------------------------------------- exports
  let DL = null;
  try { if (typeof claude !== 'undefined' && claude.use) claude.use('downloads').then(d => { DL = d; }).catch(() => {}); } catch (e) { /* hors Claude */ }
  const enc = s => new TextEncoder().encode(s);
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function zipStore(name, data) {
    let crc = 0xFFFFFFFF;
    for (const b of data) crc = CRC[(crc ^ b) & 0xFF] ^ (crc >>> 8);
    crc = (crc ^ 0xFFFFFFFF) >>> 0;
    const nm = enc(name), sz = data.length;
    const lh = new DataView(new ArrayBuffer(30)), ch = new DataView(new ArrayBuffer(46)), ed = new DataView(new ArrayBuffer(22));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint32(14, crc, true); lh.setUint32(18, sz, true); lh.setUint32(22, sz, true); lh.setUint16(26, nm.length, true);
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint32(16, crc, true); ch.setUint32(20, sz, true); ch.setUint32(24, sz, true); ch.setUint16(28, nm.length, true);
    const off = 30 + nm.length + sz;
    ed.setUint32(0, 0x06054b50, true); ed.setUint16(8, 1, true); ed.setUint16(10, 1, true); ed.setUint32(12, 46 + nm.length, true); ed.setUint32(16, off, true);
    return new Blob([lh, nm, data, ch, nm, ed]);
  }
  async function saveFile(name, text) {
    if (DL) {
      let fn = name, data = text;
      if (/\.dxf$/i.test(name)) { data = zipStore(name, enc(text)); fn = name.replace(/\.dxf$/i, '_dxf.zip'); }
      try { await DL.save({ filename: fn, data }); } catch (e) { if (e && e.code !== 'declined') toast('Téléchargement impossible ici (' + (e.code || e.message) + ')', true); }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function layoutSheets(res, refs, gap, axis) {
    let o = 0;
    return res.sheets.map(sh => { const st = refs.sheets[sh.ti], at = o; o += (axis === 'x' ? st.w : st.h) + gap; return { sh, st, at }; });
  }
  function placedContours(p, refs, dx, dy) { return refs.shapes[p.si].contours.map(c => Geo.xformContour(c, p.a, p.m, p.x + dx, p.y + dy)); }
  function exportDXF() {
    if (!N.best) return toast('Aucun résultat à exporter', true);
    if (!exportOK()) return;
    const { res, refs } = N.best, o = [];
    const g = (c, v) => o.push(c, v);
    const poly = (pts, layer) => {
      if (pts.length === 2 && Math.abs(Math.abs(pts[0].b) - 1) < 1e-9 && Math.abs(pts[1].b - pts[0].b) < 1e-9) {
        const cx = (pts[0].x + pts[1].x) / 2, cy = (pts[0].y + pts[1].y) / 2;
        g(0, 'CIRCLE'); g(8, layer); g(10, f4(cx)); g(20, f4(cy)); g(30, 0); g(40, f4(Math.hypot(pts[0].x - cx, pts[0].y - cy)));
        return;
      }
      g(0, 'POLYLINE'); g(8, layer); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, 1);
      for (const p of pts) { g(0, 'VERTEX'); g(8, layer); g(10, f4(p.x)); g(20, f4(p.y)); g(30, 0); if (p.b) g(42, p.b.toFixed(9)); }
      g(0, 'SEQEND'); g(8, layer);
    };
    g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSUNITS'); g(70, 4); g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'ENTITIES');
    for (const { sh, st, at } of layoutSheets(res, refs, 100, 'x')) {
      if (st.kind === 'rect') poly([{ x: at, y: 0, b: 0 }, { x: at + st.w, y: 0, b: 0 }, { x: at + st.w, y: st.h, b: 0 }, { x: at, y: st.h, b: 0 }], 'TOLE');
      else for (const c of st.contours) poly(c.map(p => ({ x: p.x + at, y: p.y, b: p.b })), 'TOLE');
      for (const p of sh.parts) for (const c of placedContours(p, refs, at, 0)) poly(c, 'PIECES');
    }
    g(0, 'ENDSEC'); g(0, 'EOF');
    saveFile('calepinage.dxf', o.join('\n') + '\n');
  }
  function exportOK() {
    const r = N.best.res;
    return !r.nConf || confirm(`${r.nConf} conflit(s) de placement (chevauchement, espacement ou marge). Exporter quand même ?`);
  }
  function svgD(pts) {
    const n = pts.length;
    let d = `M${f4(pts[0].x)} ${f4(pts[0].y)}`;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n], a = p.b ? Geo.bulgeArc(p, q, p.b) : null;
      d += a ? `A${f4(a.r)} ${f4(a.r)} 0 ${Math.abs(a.th) > Math.PI ? 1 : 0} ${p.b > 0 ? 1 : 0} ${f4(q.x)} ${f4(q.y)}` : `L${f4(q.x)} ${f4(q.y)}`;
    }
    return d + 'Z';
  }
  function exportSVG() {
    if (!N.best) return toast('Aucun résultat à exporter', true);
    if (!exportOK()) return;
    const { res, refs } = N.best, gap = 50, L = layoutSheets(res, refs, gap, 'y');
    const W = Math.max(...L.map(l => l.st.w)), H = L.reduce((a, l) => a + l.st.h, 0) + gap * (L.length - 1);
    let s = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${f4(W)}mm" height="${f4(H)}mm" viewBox="0 0 ${f4(W)} ${f4(H)}">\n`;
    for (const { sh, st, at } of L) {
      s += `<g id="tole-${L.indexOf(L.find(l => l.sh === sh)) + 1}" transform="translate(0 ${f4(at + st.h)}) scale(1 -1)">\n`;
      s += st.kind === 'rect' ? `<rect x="0" y="0" width="${f4(st.w)}" height="${f4(st.h)}" fill="none" stroke="#999" stroke-width="0.2"/>\n` : `<path d="${st.contours.map(svgD).join('')}" fill="none" stroke="#999" stroke-width="0.2"/>\n`;
      for (const p of sh.parts) s += `<path d="${placedContours(p, refs, 0, 0).map(svgD).join('')}" fill="none" stroke="#000" stroke-width="0.1"><title>${esc(refs.shapes[p.si].name)}</title></path>\n`;
      s += '</g>\n';
    }
    saveFile('calepinage.svg', s + '</svg>\n');
  }
  function exportReport() {
    if (!N.best) return toast('Aucun résultat à exporter', true);
    const { res, refs } = N.best, rows = [['Tôle', 'Format (mm)', 'Pièces', 'Remplissage %', 'Référence', 'Quantité']];
    res.sheets.forEach((sh, i) => {
      const st = refs.sheets[sh.ti], m = new Map();
      for (const p of sh.parts) m.set(p.si, (m.get(p.si) || 0) + 1);
      for (const [si, q] of m) rows.push([i + 1, `${st.w}x${st.h}`, sh.parts.length, (sheetUtil(sh, refs) * 100).toFixed(1).replace('.', ','), refs.shapes[si].name, q]);
    });
    saveFile('calepinage.csv', '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n'));
  }
  $('#bExpDXF').addEventListener('click', exportDXF);
  $('#bExpSVG').addEventListener('click', exportSVG);
  $('#bExpCSV').addEventListener('click', exportReport);
  $('#bSave').addEventListener('click', () => saveFile('projet-calepinage.json', JSON.stringify(projectData())));
  $('#fProj').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { stop(); if (editor.isOpen()) editor.close(); const d = JSON.parse(await readFile(f)); loadProject(d); invalidate(true); restoreLayout(d.layout); renderAll(); persist(); toast('Projet chargé'); } catch (err) { toast(err.message, true); }
  });
  $('#bStart').addEventListener('click', () => (N.running ? stop() : start()));
  $('#bManual').addEventListener('click', () => { hideTip(); editor.open(0); });

  // ---------------------------------------------------------------- placement manuel
  function prepare() {
    if (N.running) { stop(); toast('Calcul arrêté : passage en placement manuel'); }
    if (N.best && !N.best.manual) { N.autoBest = N.best; N.best = { res: JSON.parse(JSON.stringify(N.best.res)), refs: N.best.refs }; }
    if (!N.best) {
      const b = buildJob();
      if (!b) return false;
      N.job = b.job; N.refs = b.refs; N.dom = b.dom; N.hist = []; N.autoBest = null; N.stale = false; N.evals = 0; N.gen = 0;
      N.best = { res: { sheets: [{ ti: 0, parts: [] }], unplaced: N.job.inst.map((_, k) => k) }, refs: N.refs };
    }
    return true;
  }
  const editor = createEditor({ $, esc, fmt, toast, disp, pathD, thumb, sheetArea, sheetUtil, effUtil, N, prepare, mutate, threads, runBatch,
    changed: () => { scheduleRender(); persist(); }, closed: () => renderResult() });

  // ---------------------------------------------------------------- bulles d'aide (survol / focus clavier)
  const tipEl = document.createElement('div');
  tipEl.id = 'tip'; tipEl.setAttribute('role', 'tooltip');
  document.body.appendChild(tipEl);
  let tipT = 0, tipFor = null;
  function hideTip() { clearTimeout(tipT); tipFor = null; tipEl.classList.remove('show'); }
  function showTip(el) {
    if (!el.isConnected || !el.dataset.tip) return;
    tipEl.textContent = el.dataset.tip;
    tipEl.classList.add('show');
    const r = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect(), m = 8;
    let x = Math.min(Math.max(m, r.left + r.width / 2 - t.width / 2), innerWidth - t.width - m), y = r.bottom + 8;
    if (y + t.height > innerHeight - m) y = Math.max(m, r.top - t.height - 8);
    tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
  }
  function armTip(el, delay) { if (el === tipFor) return; hideTip(); if (!el) return; tipFor = el; tipT = setTimeout(() => showTip(el), delay); }
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'touch') armTip(e.target.closest('[data-tip]'), 450); });
  document.addEventListener('pointerdown', hideTip);
  document.addEventListener('focusin', e => { const el = e.target.closest('[data-tip]'); if (el && e.target.matches(':focus-visible')) armTip(el, 150); });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); }, true);
  addEventListener('scroll', hideTip, true);

  // ---------------------------------------------------------------- toasts / init
  let toastT = 0;
  function toast(msg, warn) {
    const t = $('#toast');
    t.textContent = msg; t.className = 'show' + (warn ? ' warn' : '');
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.className = ''; }, warn ? 7000 : 4000);
  }
  function renderAll() { renderParts(); renderSheets(); renderCfg(); renderResult(); renderStats(); }
  let first = false;
  try { const d = JSON.parse(localStorage.getItem(LS) || 'null'); if (d) { loadProject(d); restoreLayout(d.layout); } else first = true; } catch (e) { first = true; }
  if (first || (!state.shapes.length && !state.sheets.length)) demo();
  renderAll();
  if (first) setTimeout(start, 400);
}
