/* editor.js — placement manuel : édition interactive des tôles + évaluation du résultat */
function createEditor(X) {
  const { $, esc, fmt, toast } = X;
  const CL = ClipperLib, S = 1000, PF = CL.PolyFillType.pftNonZero, EPS = 0.01 * S * S;
  const ed = $('#editor'), cv = $('#eCanvas');
  let L = null, cur = 0, sel = -1, ghost = null, drag = null, svg = null, grp = null, vb = null, vbFor = -1, busy = false;
  let undo = [], redo = [];
  const innerC = new Map(), dC = new Map();

  // ------------------------------------------------------------ géométrie & conflits
  function clip(t, a, b) { const c = new CL.Clipper(); c.AddPaths(a, CL.PolyType.ptSubject, true); if (b && b.length) c.AddPaths(b, CL.PolyType.ptClip, true); const o = []; c.Execute(t, o, PF, PF); return o; }
  const areaOf = ps => ps.reduce((s, p) => s + CL.Clipper.Area(p), 0);
  function offset(ps, d) { const co = new CL.ClipperOffset(2, 0.02 * S); co.AddPaths(ps, CL.JoinType.jtRound, CL.EndType.etClosedPolygon); const o = []; co.Execute(o, d); return o; }
  function toInt(f) { const p = []; for (let i = 0; i < f.length; i += 2) p.push({ X: Math.round(f[i] * S), Y: Math.round(f[i + 1] * S) }); return p; }
  const norm = a => Math.round((((a % 360) + 360) % 360) * 1e4) / 1e4;
  const r2 = v => Math.round(v * 100) / 100;
  const shapeOf = p => L.refs.shapes[p.si];
  // géométrie de contrôle : discrétisation fine (0,03 mm) pour éviter les faux conflits
  const chk = s => s._chk || (s._chk = s.contours.map(c => Geo.flatten({ pts: c }, 0.03)));
  const curSheet = () => L.res.sheets[cur];
  function geo(p) {
    const k = p.si + '|' + p.a + '|' + (p.m ? 1 : 0) + '|' + p.x + '|' + p.y;
    if (p._g && p._g.k === k) return p._g;
    const polys = chk(shapeOf(p)).map(f => Geo.xformFlat(f, p.a, p.m, p.x, p.y));
    const g = { k, raw: polys.map(toInt), bb: Geo.bbox(polys[0]), off: null, offD: -1 };
    Object.defineProperty(p, '_g', { value: g, writable: true, configurable: true, enumerable: false });
    return g;
  }
  function offOf(g, d) { if (g.offD !== d) { g.off = offset(g.raw, d * S); g.offD = d; } return g.off; }
  function innerOf(sh) {
    const st = L.refs.sheets[sh.ti], m = L.refs.cfg.margin, key = st.id + '|' + m;
    if (innerC.has(key)) return innerC.get(key);
    let r;
    if (st.kind === 'rect') { const a = Math.round(m * S), w = Math.round((st.w - m) * S), h = Math.round((st.h - m) * S); r = [[{ X: a, Y: a }, { X: w, Y: a }, { X: w, Y: h }, { X: a, Y: h }]]; }
    else { const ps = chk(st).map(toInt); r = m > 0 ? offset(ps, -m * S) : ps; }
    innerC.set(key, r);
    return r;
  }
  const hit = (a, b, d) => a.x0 - d < b.x1 && b.x0 - d < a.x1 && a.y0 - d < b.y1 && b.y0 - d < a.y1;
  // défauts d'une pièce : hors marge, chevauchement, espacement insuffisant
  function issues(sh, i, first) {
    const p = sh.parts[i], g = geo(p), sp = L.refs.cfg.spacing, out = [];
    if (areaOf(clip(CL.ClipType.ctDifference, g.raw, innerOf(sh))) > EPS) { out.push({ t: 'marge', i }); if (first) return out; }
    for (let j = 0; j < sh.parts.length; j++) {
      if (j === i) continue;
      const h = geo(sh.parts[j]);
      if (!hit(g.bb, h.bb, sp)) continue;
      if (areaOf(clip(CL.ClipType.ctIntersection, g.raw, h.raw)) > EPS) { out.push({ t: 'chevauchement', i, j }); if (first) return out; continue; }
      if (sp > 0.02) {
        const d = sp / 2 - 0.05;
        if (areaOf(clip(CL.ClipType.ctIntersection, offOf(g, d), offOf(h, d))) > EPS) { out.push({ t: 'espacement', i, j }); if (first) return out; }
      }
    }
    return out;
  }
  // évaluation complète de la disposition (mêmes critères que le calcul automatique)
  function evaluate(B) {
    const prev = L;
    L = B;
    try { score(B); } finally { L = prev; }
  }
  function score(B) {
    const r = B.res, rf = B.refs, sp = rf.cfg.spacing, pad = sp / 2 + rf.cfg.tol, kinds = { chevauchement: 0, espacement: 0, marge: 0 };
    let placedArea = 0, usedArea = 0, nConf = 0, fit = 0;
    const maxA = Math.max(...rf.sheets.map(X.sheetArea));
    r.sheets.forEach((sh, si) => {
      const st = rf.sheets[sh.ti], A = X.sheetArea(st);
      let ex = 0, ey = 0;
      usedArea += A;
      sh.parts.forEach(p => { const g = geo(p); placedArea += rf.shapes[p.si].area; ex = Math.max(ex, g.bb.x1 + pad); ey = Math.max(ey, g.bb.y1 + pad); });
      const conf = [], bad = new Set();
      sh.parts.forEach((p, i) => { for (const c of issues(sh, i, false)) { if (c.j !== undefined && c.j < i) continue; conf.push(c); bad.add(i); if (c.j !== undefined) bad.add(c.j); } });
      sh.ex = ex; sh.ey = ey; sh.conf = conf; sh.bad = [...bad];
      for (const c of conf) kinds[c.t]++;
      nConf += conf.length;
      const s = rf.cfg.strategy, ext = Math.min(A, s === 'bottom' ? ey * st.w : s === 'box' ? ex * ey : ex * st.h);
      fit += si < r.sheets.length - 1 ? A + 0.02 * ext : ext;
    });
    for (const k of r.unplaced) fit += maxA + rf.shapes[X.N.job.inst[k]].area;
    Object.assign(r, { placedArea, usedArea, nConf, kinds, fitness: fit });
  }

  // ------------------------------------------------------------ historique
  const snap = () => JSON.stringify({ sheets: L.res.sheets.map(sh => ({ ti: sh.ti, parts: sh.parts.map(({ k, si, m, a, x, y }) => ({ k, si, m, a, x, y })) })), unplaced: L.res.unplaced });
  function pushUndo(s) { undo.push(s); if (undo.length > 200) undo.shift(); redo = []; }
  function restore(s) { const d = JSON.parse(s); L.res.sheets = d.sheets; L.res.unplaced = d.unplaced; sel = -1; commit(); }
  function doUndo() { if (!undo.length) return; redo.push(snap()); restore(undo.pop()); }
  function doRedo() { if (!redo.length) return; undo.push(snap()); restore(redo.pop()); }
  function commit() { evaluate(L); L.manual = true; X.changed(); render(); }

  // ------------------------------------------------------------ actions sur la pièce sélectionnée
  function selPart() { const sh = curSheet(); return sh && sel >= 0 ? sh.parts[sel] : null; }
  function setPose(p, a, m) {
    const s = shapeOf(p), c = [s.w / 2, s.h / 2];
    const before = Geo.xformFlat(c, p.a, p.m, p.x, p.y), after = Geo.xformFlat(c, norm(a), m, 0, 0);
    p.a = norm(a); p.m = !!m; p.x = r2(before[0] - after[0]); p.y = r2(before[1] - after[1]);
  }
  function rotate(d) {
    const p = selPart();
    if (!p) return;
    const s = shapeOf(p);
    if (s.rot === 'none') return toast(`« ${s.name} » : rotation fixe (réglage de la pièce)`, true);
    if (s.rot === '180') d = 180;
    pushUndo(snap()); setPose(p, p.a + d, p.m); commit();
  }
  function setAngle(a) {
    const p = selPart();
    if (!p || !isFinite(a)) return;
    const s = shapeOf(p);
    if (s.rot === 'none') { render(); return toast(`« ${s.name} » : rotation fixe`, true); }
    if (s.rot === '180') a = Math.abs(norm(a) - 180) < 90 ? 180 : 0;
    pushUndo(snap()); setPose(p, a, p.m); commit();
  }
  function mirror() {
    const p = selPart();
    if (!p) return;
    const s = shapeOf(p);
    if (s.rot !== 'all' || !L.refs.cfg.mirror) return toast('Miroir non autorisé (Réglages → Retournement, et pièce en rotation globale)', true);
    pushUndo(snap()); setPose(p, p.a, !p.m); commit();
  }
  function setPos(axis, v) {
    const p = selPart();
    if (!p || !isFinite(v)) return;
    const g = geo(p);
    pushUndo(snap());
    if (axis === 'x') p.x = r2(p.x + v - g.bb.x0); else p.y = r2(p.y + v - g.bb.y0);
    commit();
  }
  function nudge(dx, dy) { const p = selPart(); if (!p) return; pushUndo(snap()); p.x = r2(p.x + dx); p.y = r2(p.y + dy); commit(); }
  function remove() {
    const sh = curSheet(), p = selPart();
    if (!p) return;
    pushUndo(snap()); sh.parts.splice(sel, 1); L.res.unplaced.push(p.k); sel = -1; commit();
  }
  // pousse la pièce dans une direction jusqu'au contact (pièce, espacement ou marge)
  function push(dx, dy) {
    const sh = curSheet(), p = selPart();
    if (!p) return;
    if (issues(sh, sel, true).length) return toast("Pièce en conflit : placez-la d'abord sur une zone libre", true);
    const st = L.refs.sheets[sh.ti], x0 = p.x, y0 = p.y, max = Math.max(st.w, st.h);
    const at = t => { p.x = x0 + dx * t; p.y = y0 + dy * t; return issues(sh, sel, true).length === 0; };
    let good = 0, bad = null;
    for (let t = 1; t <= max; t += 1) { if (at(t)) good = t; else { bad = t; break; } }
    if (bad !== null) { let lo = good, hi = bad; while (hi - lo > 0.005) { const m = (lo + hi) / 2; if (at(m)) lo = m; else hi = m; } good = Math.floor(lo * 100) / 100; }
    p.x = x0; p.y = y0;
    if (good <= 0) return toast('Déjà au contact');
    pushUndo(snap()); p.x = r2(x0 + dx * good); p.y = r2(y0 + dy * good); commit();
  }
  // ------------------------------------------------------------ tôles
  function stockLeft(ti) { const st = L.refs.sheets[ti], used = L.res.sheets.filter(s => s.ti === ti).length; return st.qty > 0 ? st.qty - used : Infinity; }
  function addSheet() {
    const ti = +$('#eStock').value;
    if (!(stockLeft(ti) > 0)) return toast('Plus de tôle disponible dans ce format (quantité du stock)', true);
    pushUndo(snap()); L.res.sheets.push({ ti, parts: [] }); cur = L.res.sheets.length - 1; sel = -1; commit();
  }
  function delSheet() {
    const sh = curSheet();
    if (!sh) return;
    pushUndo(snap());
    for (const p of sh.parts) L.res.unplaced.push(p.k);
    L.res.sheets.splice(cur, 1); cur = Math.max(0, cur - 1); sel = -1; commit();
  }
  // ------------------------------------------------------------ dépose depuis la réserve
  function pick(si) {
    if (!curSheet()) return toast("Ajoutez d'abord une tôle", true);
    const k = L.res.unplaced.find(k => X.N.job.inst[k] === si);
    if (k === undefined) return;
    const s = L.refs.shapes[si];
    ghost = { k, si, a: s.rot === 'none' ? 0 : 0 };
    sel = -1; render();
    toast('Cliquez sur la tôle pour poser la pièce · R pour pivoter · Échap pour annuler');
  }
  function ghostTf(P) { const s = L.refs.shapes[ghost.si], c = Geo.xformFlat([s.w / 2, s.h / 2], ghost.a, false, 0, 0); return { x: r2(P.x - c[0]), y: r2(P.y - c[1]) }; }
  function drop(P) {
    const t = ghostTf(P), sh = curSheet();
    pushUndo(snap());
    L.res.unplaced.splice(L.res.unplaced.indexOf(ghost.k), 1);
    sh.parts.push({ k: ghost.k, si: ghost.si, m: false, a: ghost.a, x: t.x, y: t.y });
    sel = sh.parts.length - 1;
    const more = L.res.unplaced.some(k => X.N.job.inst[k] === ghost.si);
    ghost = more && drag && drag.shift ? ghost : null;
    commit();
  }
  // ------------------------------------------------------------ complétion automatique (workers)
  async function fill() {
    if (busy) return;
    if (!L.res.unplaced.length) return toast('Toutes les pièces sont déjà placées');
    busy = true; $('#eFill').disabled = true; $('#eFill').textContent = 'Calcul…';
    try {
      const fixed = L.res.sheets.map(sh => ({ ti: sh.ti, parts: sh.parts.map(({ k, si, m, a, x, y }) => ({ k, si, m, a, x, y })) }));
      const inst = X.N.job.inst, ar = k => L.refs.shapes[inst[k]].area;
      const base = L.res.unplaced.slice().sort((a, b) => ar(b) - ar(a)).map(k => [k, 0, 0]);
      const n = Math.max(2, X.threads()), tries = [base];
      while (tries.length < n * 2) tries.push(X.mutate(base, 0.25));
      const results = await X.runBatch(tries.map(genes => ({ fixed, genes })));
      const best = results.filter(Boolean).sort((a, b) => a.fitness - b.fitness)[0];
      if (!best) throw new Error('aucun résultat');
      pushUndo(snap());
      L.res.sheets = best.sheets.map(s => ({ ti: s.ti, parts: s.parts }));
      L.res.unplaced = best.unplaced;
      commit();
      toast(best.unplaced.length ? `${best.unplaced.length} pièce(s) restent non placées (stock insuffisant ?)` : 'Complété : toutes les pièces sont placées');
    } catch (e) { toast('Complétion impossible : ' + e.message, true); }
    busy = false; $('#eFill').disabled = false; $('#eFill').textContent = 'Compléter automatiquement';
  }

  // ------------------------------------------------------------ rendu
  const tf = p => `translate(${p.x} ${p.y}) rotate(${p.a}) scale(${p.m ? -1 : 1} 1)`;
  const dOf = s => { if (!dC.has(s)) dC.set(s, X.pathD(X.disp(s))); return dC.get(s); };
  function render() {
    const r = L.res;
    if (cur >= r.sheets.length) cur = Math.max(0, r.sheets.length - 1);
    const sh = curSheet();
    $('#eSheet').textContent = sh ? `Tôle ${cur + 1} / ${r.sheets.length}` : 'Aucune tôle';
    $('#ePrev').disabled = cur <= 0; $('#eNext').disabled = cur >= r.sheets.length - 1;
    $('#eStock').innerHTML = L.refs.sheets.map((st, i) => `<option value="${i}"${stockLeft(i) > 0 ? '' : ' disabled'}>${st.kind === 'poly' ? esc(st.name) : `${fmt(st.w)} × ${fmt(st.h)}`}${st.qty > 0 ? ` (reste ${Math.max(0, stockLeft(i))})` : ''}</option>`).join('');
    if (!sh) { cv.innerHTML = '<p class="eempty">Aucune tôle : choisissez un format puis « + Tôle ».</p>'; svg = grp = null; side(); tools(); return; }
    const st = L.refs.sheets[sh.ti], W = st.w, H = st.h, pad = Math.max(W, H) * 0.02, mg = L.refs.cfg.margin, bad = new Set(sh.bad || []);
    if (!vb || vbFor !== cur) { vb = [-pad, -H - pad, W + 2 * pad, H + 2 * pad]; vbFor = cur; }
    let body = st.kind === 'rect'
      ? `<rect class="plate" x="0" y="0" width="${W}" height="${H}"/>` + (mg > 0 ? `<rect class="mg" x="${mg}" y="${mg}" width="${Math.max(0, W - 2 * mg)}" height="${Math.max(0, H - 2 * mg)}"/>` : '')
      : `<path class="plate" fill-rule="evenodd" d="${X.pathD(X.disp(st))}"/>`;
    sh.parts.forEach((p, i) => {
      const s = shapeOf(p);
      body += `<path class="pt${bad.has(i) ? ' bad' : ''}${i === sel ? ' sel' : ''}" data-i="${i}" d="${dOf(s)}" transform="${tf(p)}" fill="${s.color}" stroke="${s.color}" fill-rule="evenodd"><title>${esc(s.name)} · ${fmt(p.a, 1)}°${p.m ? ' · miroir' : ''}</title></path>`;
    });
    if (ghost) { const s = L.refs.shapes[ghost.si]; body += `<path id="eGhost" class="pt ghost" d="${dOf(s)}" fill="${s.color}" stroke="${s.color}" fill-rule="evenodd" transform="translate(-99999 0)"/>`; }
    cv.innerHTML = `<svg viewBox="${vb.join(' ')}" class="${ghost ? 'placing' : ''}"><g transform="scale(1,-1)">${body}</g></svg>`;
    svg = cv.firstChild; grp = svg.firstChild;
    side(); tools();
  }
  function tools() {
    const p = selPart(), s = p && shapeOf(p);
    for (const id of ['eRotL', 'eRotR', 'eRem', 'ePushL', 'ePushD', 'eMir', 'eAng', 'eX', 'eY']) $('#' + id).disabled = !p;
    $('#eAng').value = p ? fmt(p.a, 2).replace(/\s/g, '').replace(',', '.') : '';
    if (p) { const g = geo(p); $('#eX').value = r2(g.bb.x0); $('#eY').value = r2(g.bb.y0); } else { $('#eX').value = ''; $('#eY').value = ''; }
    $('#eSel').textContent = p ? `${s.name}${s.rot === 'none' ? ' · rotation fixe' : s.rot === '180' ? ' · 0/180°' : ''}` : 'Aucune pièce sélectionnée';
    $('#eUndo').disabled = !undo.length; $('#eRedo').disabled = !redo.length;
    $('#eReset').disabled = !X.N.autoBest;
    $('#eDelSheet').disabled = !curSheet();
  }
  function side() {
    const r = L.res, rf = L.refs, total = X.N.job.inst.length, placed = total - r.unplaced.length;
    const eff = X.effUtil(r, rf), full = r.usedArea ? r.placedArea / r.usedArea : 0;
    const sh = curSheet(), last = r.sheets[r.sheets.length - 1];
    let rem = '';
    if (last) { const st = rf.sheets[last.ti]; if (st.kind === 'rect') rem = rf.cfg.strategy === 'bottom' ? `${fmt(st.w)} × ${fmt(Math.max(0, st.h - last.ey))} mm` : rf.cfg.strategy === 'left' ? `${fmt(Math.max(0, st.w - last.ex))} × ${fmt(st.h)} mm` : '—'; }
    const row = (l, v, tip, cls = '') => `<div class="erow${cls}" data-tip="${esc(tip)}"><span>${l}</span><b>${v}</b></div>`;
    let cmp = '';
    if (X.N.autoBest) {
      const a = X.N.autoBest.res, d = (eff - X.effUtil(a, X.N.autoBest.refs)) * 100, ds = r.sheets.length - a.sheets.length;
      cmp = row('Vs calcul auto.', `${d >= 0 ? '+' : ''}${fmt(d, 1)} pt · ${ds > 0 ? '+' : ''}${ds} tôle(s)`, 'Écart de remplissage (points de %) et de nombre de tôles par rapport au meilleur résultat automatique.', d >= -0.05 && ds <= 0 ? ' ok' : ' ko');
    }
    const k = r.kinds || {};
    $('#eEval').innerHTML =
      row('Remplissage', fmt(eff * 100, 1) + ' %', 'Surface des pièces / surface consommée (tôles pleines + partie utilisée de la dernière tôle, selon le sens de compactage).')
      + row('Tôles entières', fmt(full * 100, 1) + ' %', 'Surface des pièces / surface totale des tôles utilisées.')
      + row('Tôles', fmt(r.sheets.length), 'Nombre de tôles utilisées.')
      + row('Pièces placées', `${fmt(placed)} / ${fmt(total)}`, 'Pièces posées / pièces demandées.', placed === total ? ' ok' : ' ko')
      + row('Chute restante', rem || '—', 'Rectangle libre à la fin de la dernière tôle, réutilisable en stock.')
      + row('Conflits', r.nConf ? fmt(r.nConf) : 'aucun', 'Chevauchements, espacement inférieur au réglage, ou pièces hors marge. À corriger avant export.', r.nConf ? ' ko' : ' ok')
      + cmp
      + (sh ? row(`Tôle ${cur + 1}`, `${fmt(sh.parts.length)} pièce(s) · ${fmt(X.sheetUtil(sh, rf) * 100, 1)} %`, 'Pièces et remplissage de la tôle affichée.') : '');
    const conf = sh && sh.conf || [];
    const names = { chevauchement: 'Chevauchement', espacement: 'Espacement < ' + fmt(rf.cfg.spacing, 1) + ' mm', marge: 'Hors tôle / marge' };
    $('#eConf').innerHTML = (k.chevauchement || k.espacement || k.marge ? `<p class="esum">${k.chevauchement || 0} chevauchement(s) · ${k.espacement || 0} espacement(s) · ${k.marge || 0} hors marge</p>` : '')
      + (conf.length ? conf.slice(0, 60).map(c => `<button class="cf" data-i="${c.i}">${names[c.t]} : ${esc(shapeOf(sh.parts[c.i]).name)}${c.j !== undefined ? ' / ' + esc(shapeOf(sh.parts[c.j]).name) : ''}</button>`).join('') : '<p class="eok">Aucun conflit sur cette tôle.</p>');
    const groups = new Map();
    for (const kk of r.unplaced) { const si = X.N.job.inst[kk]; groups.set(si, (groups.get(si) || 0) + 1); }
    $('#eBin').innerHTML = groups.size ? [...groups].map(([si, q]) => { const s = rf.shapes[si]; return `<button class="bin${ghost && ghost.si === si ? ' on' : ''}" data-si="${si}" data-tip="Cliquer puis cliquer sur la tôle pour poser (Maj+clic : poser plusieurs)"><span class="th">${X.thumb(s)}</span><span>${esc(s.name)}</span><b>×${q}</b></button>`; }).join('') : '<p class="eok">Toutes les pièces sont placées.</p>';
  }

  // ------------------------------------------------------------ interactions
  function loc(e) { const m = grp && grp.getScreenCTM(); if (!m) return null; const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return { x: pt.x, y: pt.y }; }
  function upp() { const r = svg.getBoundingClientRect(); return Math.max(vb[2] / r.width, vb[3] / r.height); }
  const setVB = () => svg && svg.setAttribute('viewBox', vb.join(' '));
  let raf = 0;
  cv.addEventListener('pointerdown', e => {
    if (!svg || e.button === 2) return;
    const P = loc(e);
    if (ghost) { if (e.button === 0 && P) { drag = { shift: e.shiftKey }; drop(P); drag = null; } return; }
    const el = e.target.closest && e.target.closest('path.pt[data-i]');
    if (el && e.button === 0) {
      sel = +el.dataset.i;
      const p = curSheet().parts[sel];
      cv.querySelectorAll('path.sel').forEach(x => x.classList.remove('sel'));
      el.classList.add('sel');
      drag = { mode: 'move', el, sx: P.x, sy: P.y, x0: p.x, y0: p.y, moved: false, s: snap() };
      tools();
    } else {
      if (sel >= 0) { sel = -1; cv.querySelectorAll('path.sel').forEach(x => x.classList.remove('sel')); tools(); }
      drag = { mode: 'pan', cx: e.clientX, cy: e.clientY };
    }
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', e => {
    if (ghost && svg) { const P = loc(e), g = $('#eGhost'); if (P && g) { const t = ghostTf(P); g.setAttribute('transform', `translate(${t.x} ${t.y}) rotate(${ghost.a})`); } return; }
    if (!drag) return;
    if (drag.mode === 'pan') { const s = upp(); vb[0] -= (e.clientX - drag.cx) * s; vb[1] -= (e.clientY - drag.cy) * s; drag.cx = e.clientX; drag.cy = e.clientY; setVB(); return; }
    const P = loc(e), sh = curSheet(), p = sh.parts[sel];
    if (!P || !p) return;
    p.x = r2(drag.x0 + P.x - drag.sx); p.y = r2(drag.y0 + P.y - drag.sy); drag.moved = true;
    drag.el.setAttribute('transform', tf(p));
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (drag && drag.el) drag.el.classList.toggle('bad', issues(sh, sel, true).length > 0); });
  });
  const end = () => { if (drag && drag.mode === 'move' && drag.moved) { pushUndo(drag.s); commit(); } drag = null; };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', e => {
    if (!svg) return;
    e.preventDefault();
    if (ghost && (e.ctrlKey || e.altKey)) return;
    const r = svg.getBoundingClientRect(), s = upp();
    const px = vb[0] + (vb[2] - r.width * s) / 2 + (e.clientX - r.left) * s, py = vb[1] + (vb[3] - r.height * s) / 2 + (e.clientY - r.top) * s;
    const k = Math.exp(Math.max(-1, Math.min(1, e.deltaY * 0.0015)));
    vb = [px - (px - vb[0]) * k, py - (py - vb[1]) * k, vb[2] * k, vb[3] * k]; setVB();
  }, { passive: false });
  cv.addEventListener('dblclick', e => { if (!e.target.closest('path.pt')) { vb = null; render(); } });
  $('#eConf').addEventListener('click', e => { const b = e.target.closest('.cf'); if (b) { sel = +b.dataset.i; render(); } });
  $('#eBin').addEventListener('click', e => { const b = e.target.closest('.bin'); if (b) pick(+b.dataset.si); });
  const on = (id, f) => $('#' + id).addEventListener('click', f);
  on('eClose', close);
  on('ePrev', () => { if (cur > 0) { cur--; sel = -1; ghost = null; render(); } });
  on('eNext', () => { if (cur < L.res.sheets.length - 1) { cur++; sel = -1; ghost = null; render(); } });
  on('eAddSheet', addSheet); on('eDelSheet', delSheet);
  on('eRotL', () => rotate(90)); on('eRotR', () => rotate(-90));
  on('eMir', mirror); on('eRem', remove);
  on('ePushL', () => push(-1, 0)); on('ePushD', () => push(0, -1));
  on('eUndo', doUndo); on('eRedo', doRedo); on('eFill', fill);
  on('eReset', () => { if (!X.N.autoBest) return; pushUndo(snap()); const a = JSON.parse(JSON.stringify(X.N.autoBest.res)); L.res.sheets = a.sheets; L.res.unplaced = a.unplaced; sel = -1; commit(); });
  $('#eAng').addEventListener('change', e => setAngle(parseFloat(String(e.target.value).replace(',', '.'))));
  $('#eX').addEventListener('change', e => setPos('x', parseFloat(String(e.target.value).replace(',', '.'))));
  $('#eY').addEventListener('change', e => setPos('y', parseFloat(String(e.target.value).replace(',', '.'))));
  document.addEventListener('keydown', e => {
    if (ed.hidden) return;
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
    if (e.key === 'Escape') { e.preventDefault(); if (ghost) { ghost = null; render(); } else if (sel >= 0) { sel = -1; render(); } else close(); return; }
    if (typing) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); return; }
    if (mod && k === 'y') { e.preventDefault(); doRedo(); return; }
    if (ghost && k === 'r') { const s = L.refs.shapes[ghost.si]; if (s.rot !== 'none') { ghost.a = norm(ghost.a + (s.rot === '180' ? 180 : e.shiftKey ? -90 : 90)); render(); } return; }
    if (k === 'pagedown') { $('#eNext').click(); return; }
    if (k === 'pageup') { $('#ePrev').click(); return; }
    if (!selPart()) return;
    const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] };
    if (arrows[k]) { e.preventDefault(); const [dx, dy] = arrows[k]; mod ? push(dx, dy) : nudge(dx * step, dy * step); return; }
    if (k === 'r') rotate(e.shiftKey ? -90 : 90);
    else if (k === ']') rotate(-(e.shiftKey ? 5 : 1));
    else if (k === '[') rotate(e.shiftKey ? 5 : 1);
    else if (k === 'm') mirror();
    else if (k === 'delete' || k === 'backspace') { e.preventDefault(); remove(); }
  });

  function open(i) {
    if (!X.prepare()) return;
    L = X.N.best;
    cur = Math.max(0, Math.min(i || 0, L.res.sheets.length - 1)); sel = -1; ghost = null; vb = null; undo = []; redo = [];
    innerC.clear();
    evaluate(L);
    ed.hidden = false;
    render();
    $('#eClose').focus();
  }
  function close() { ed.hidden = true; ghost = null; drag = null; cv.innerHTML = ''; svg = grp = null; X.closed(); }
  return { open, close, isOpen: () => !ed.hidden, score: evaluate };
}
