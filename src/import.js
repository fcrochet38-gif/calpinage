/* import.js — lecture DXF (ASCII) et SVG → contours fermés (bulges conservés) → pièces */
var Importer = (function () {
  const last = a => a[a.length - 1];
  const I = [1, 0, 0, 1, 0, 0];
  const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
  const ap = (M, x, y) => ({ x: M[0] * x + M[2] * y + M[4], y: M[1] * x + M[3] * y + M[5] });
  const det = M => M[0] * M[3] - M[1] * M[2];
  function isSim(M) {
    const s1 = M[0] * M[0] + M[1] * M[1], s2 = M[2] * M[2] + M[3] * M[3];
    return Math.abs(s1 - s2) <= 1e-6 * s1 && Math.abs(M[0] * M[2] + M[1] * M[3]) <= 1e-6 * s1;
  }
  // chaîne locale (pts avec bulges) → coordonnées globales
  function xchain(pts, closed, M, tol) {
    if (isSim(M)) {
      const flip = det(M) < 0;
      return { pts: pts.map(p => { const q = ap(M, p.x, p.y); q.b = flip ? -(p.b || 0) : (p.b || 0); return q; }), closed };
    }
    // transformation non conforme : on discrétise les arcs
    const o = [];
    const n = pts.length, segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      o.push(ap(M, p.x, p.y));
      if (p.b) {
        const a = Geo.bulgeArc(p, q, p.b);
        if (a) { const ns = Math.max(2, Math.ceil(Math.abs(a.th) / Geo.segAngle(a.r, tol))); for (let k = 1; k < ns; k++) { const t = a.a0 + a.th * k / ns; o.push(ap(M, a.cx + a.r * Math.cos(t), a.cy + a.r * Math.sin(t))); } }
      }
    }
    if (!closed) o.push(ap(M, last(pts).x, last(pts).y));
    return { pts: o.map(p => ({ x: p.x, y: p.y, b: 0 })), closed };
  }
  function reverseChain(pts) {
    const n = pts.length, o = new Array(n);
    for (let i = 0; i < n; i++) o[i] = { x: pts[n - 1 - i].x, y: pts[n - 1 - i].y, b: i < n - 1 ? -(pts[n - 2 - i].b || 0) : 0 };
    return o;
  }
  // assemblage des segments ouverts en contours fermés
  function chain(chains, tol) {
    const closed = [], open = [];
    const near = (p, q) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 <= tol * tol;
    for (const c of chains) {
      if (c.pts.length < 2) continue;
      if (c.closed) { const p = c.pts.slice(); if (p.length > 2 && near(p[0], last(p))) p.pop(); closed.push(p); }
      else if (c.pts.length > 2 && near(c.pts[0], last(c.pts))) { const p = c.pts.slice(); p.pop(); closed.push(p); }
      else open.push(c.pts);
    }
    const used = new Uint8Array(open.length), grid = new Map(), cs = Math.max(tol * 2, 1e-6);
    const gk = (x, y) => Math.floor(x / cs) + ',' + Math.floor(y / cs);
    open.forEach((pts, i) => { for (const e of [0, 1]) { const p = e ? last(pts) : pts[0], k = gk(p.x, p.y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([i, e]); } });
    function find(p) {
      const gx = Math.floor(p.x / cs), gy = Math.floor(p.y / cs);
      let best = null, bd = tol * tol;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const L = grid.get((gx + dx) + ',' + (gy + dy));
        if (!L) continue;
        for (const [i, e] of L) {
          if (used[i]) continue;
          const q = e ? last(open[i]) : open[i][0], d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
          if (d <= bd) { bd = d; best = [i, e]; }
        }
      }
      return best;
    }
    let nOpen = 0;
    for (let i = 0; i < open.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      let pts = open[i].map(p => ({ ...p }));
      let done = false;
      for (;;) {
        if (pts.length > 2 && near(pts[0], last(pts))) { done = true; break; }
        const f = find(last(pts));
        if (!f) break;
        used[f[0]] = 1;
        const seg = f[1] ? reverseChain(open[f[0]]) : open[f[0]];
        last(pts).b = seg[0].b || 0;
        for (let j = 1; j < seg.length; j++) pts.push({ ...seg[j] });
      }
      if (!done) for (;;) {
        const f = find(pts[0]);
        if (!f) break;
        used[f[0]] = 1;
        const seg = f[1] ? open[f[0]] : reverseChain(open[f[0]]);
        pts = seg.slice(0, -1).map(p => ({ ...p })).concat(pts);
        if (near(pts[0], last(pts))) break;
      }
      if (pts.length > 2 && near(pts[0], last(pts))) { pts.pop(); closed.push(pts); } else nOpen++;
    }
    return { closed, open: nOpen };
  }

  // ============================ DXF ============================
  function parseDXF(text, opt) {
    const tol = opt.tol || 0.1;
    const L = text.split(/\r\n|\r|\n/), pr = [];
    for (let i = 0; i + 1 < L.length; i += 2) pr.push([parseInt(L[i], 10), L[i + 1].trim()]);
    const isE = (i, v) => pr[i] && pr[i][0] === 0 && pr[i][1] === v;
    function readEnt(i) {
      const e = { type: pr[i][1], l: [], g: {} };
      i++;
      while (i < pr.length && pr[i][0] !== 0) { const [c, v] = pr[i]; e.l.push([c, v]); if (!(c in e.g)) e.g[c] = v; i++; }
      return { e, i };
    }
    let units = 0, i = 0;
    const blocks = {}, ents = [];
    while (i < pr.length) {
      if (isE(i, 'SECTION') && pr[i + 1]) {
        const name = pr[i + 1][1];
        i += 2;
        if (name === 'HEADER') {
          while (i < pr.length && !isE(i, 'ENDSEC')) { if (pr[i][0] === 9 && pr[i][1] === '$INSUNITS' && pr[i + 1]) units = parseInt(pr[i + 1][1], 10); i++; }
        } else if (name === 'BLOCKS' || name === 'ENTITIES') {
          let blk = null;
          while (i < pr.length && !isE(i, 'ENDSEC')) {
            if (pr[i][0] !== 0) { i++; continue; }
            const r = readEnt(i);
            i = r.i;
            if (name === 'BLOCKS') {
              if (r.e.type === 'BLOCK') blk = { name: r.e.g[2], bx: +r.e.g[10] || 0, by: +r.e.g[20] || 0, ents: [] };
              else if (r.e.type === 'ENDBLK') { if (blk) blocks[blk.name] = blk; blk = null; }
              else if (blk) blk.ents.push(r.e);
            } else ents.push(r.e);
          }
        } else while (i < pr.length && !isE(i, 'ENDSEC')) i++;
      } else i++;
    }
    const scale = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 8: 0.0000254, 9: 0.0254, 10: 914.4, 13: 0.001, 14: 100 }[units] || 1;
    const out = [], skipped = {};
    const num = (e, c, d = 0) => (e.g[c] !== undefined ? parseFloat(e.g[c]) : d);
    function ocs(e, M) { return num(e, 230, 1) < 0 ? mul(M, [-1, 0, 0, 1, 0, 0]) : M; }
    function push(pts, closed, M) { if (pts.length >= 2) out.push(xchain(pts, closed, M, tol)); }
    function proc(list, M, depth) {
      for (let k = 0; k < list.length; k++) {
        const e = list[k];
        switch (e.type) {
          case 'LINE':
            push([{ x: num(e, 10), y: num(e, 20), b: 0 }, { x: num(e, 11), y: num(e, 21), b: 0 }], false, M); break;
          case 'ARC': {
            const cx = num(e, 10), cy = num(e, 20), r = num(e, 40), a0 = num(e, 50) * Math.PI / 180;
            let sw = num(e, 51) * Math.PI / 180 - a0;
            while (sw <= 1e-9) sw += 2 * Math.PI;
            const Mo = ocs(e, M);
            if (sw >= 2 * Math.PI - 1e-9) { push([{ x: cx + r, y: cy, b: 1 }, { x: cx - r, y: cy, b: 1 }], true, Mo); break; }
            push([{ x: cx + r * Math.cos(a0), y: cy + r * Math.sin(a0), b: Math.tan(sw / 4) }, { x: cx + r * Math.cos(a0 + sw), y: cy + r * Math.sin(a0 + sw), b: 0 }], false, Mo);
            break;
          }
          case 'CIRCLE': {
            const cx = num(e, 10), cy = num(e, 20), r = num(e, 40);
            push([{ x: cx + r, y: cy, b: 1 }, { x: cx - r, y: cy, b: 1 }], true, ocs(e, M)); break;
          }
          case 'LWPOLYLINE': {
            const pts = [];
            for (const [c, v] of e.l) {
              if (c === 10) pts.push({ x: parseFloat(v), y: 0, b: 0 });
              else if (c === 20 && pts.length) last(pts).y = parseFloat(v);
              else if (c === 42 && pts.length) last(pts).b = parseFloat(v);
            }
            push(pts, (num(e, 70) & 1) === 1, ocs(e, M)); break;
          }
          case 'POLYLINE': {
            const fl = num(e, 70), pts = [];
            let j = k + 1;
            for (; j < list.length && list[j].type === 'VERTEX'; j++) {
              const v = list[j], vf = num(v, 70);
              if (vf & 16) continue;
              pts.push({ x: num(v, 10), y: num(v, 20), b: num(v, 42) });
            }
            k = j;
            if (!(fl & (16 | 64))) push(pts, (fl & 1) === 1, ocs(e, M));
            break;
          }
          case 'SPLINE': {
            const deg = num(e, 71, 3), knots = [], cps = [], w = [], fit = [];
            for (const [c, v] of e.l) {
              if (c === 40) knots.push(parseFloat(v));
              else if (c === 41) w.push(parseFloat(v));
              else if (c === 10) cps.push({ x: parseFloat(v), y: 0 });
              else if (c === 20 && cps.length) last(cps).y = parseFloat(v);
              else if (c === 11) fit.push({ x: parseFloat(v), y: 0 });
              else if (c === 21 && fit.length) last(fit).y = parseFloat(v);
            }
            let pts = [];
            if (cps.length > deg && knots.length === cps.length + deg + 1) {
              const t0 = knots[deg], t1 = knots[cps.length], N = Math.max(24, cps.length * 12);
              for (let s = 0; s <= N; s++) pts.push(nurbs(deg, knots, cps, w.length === cps.length ? w : null, t0 + (t1 - t0) * s / N));
            } else pts = fit.length ? fit : cps;
            pts = pts.map(p => ({ x: p.x, y: p.y, b: 0 }));
            const cl = (num(e, 70) & 1) === 1 || (pts.length > 2 && Math.hypot(pts[0].x - last(pts).x, pts[0].y - last(pts).y) < tol);
            if (cl && pts.length > 2 && Math.hypot(pts[0].x - last(pts).x, pts[0].y - last(pts).y) < tol) pts.pop();
            push(pts, cl, M);
            break;
          }
          case 'ELLIPSE': {
            const cx = num(e, 10), cy = num(e, 20), mx = num(e, 11), my = num(e, 21), ra = num(e, 40, 1);
            let u0 = num(e, 41, 0), u1 = num(e, 42, 2 * Math.PI);
            while (u1 <= u0) u1 += 2 * Math.PI;
            const full = u1 - u0 >= 2 * Math.PI - 1e-6, R = Math.hypot(mx, my);
            const N = Math.max(8, Math.ceil((u1 - u0) / Geo.segAngle(R, tol)));
            const pts = [];
            for (let s = 0; s <= (full ? N - 1 : N); s++) {
              const u = u0 + (u1 - u0) * s / N, c = Math.cos(u), sn = Math.sin(u);
              pts.push({ x: cx + c * mx - sn * ra * my, y: cy + c * my + sn * ra * mx, b: 0 });
            }
            push(pts, full, ocs(e, M)); break;
          }
          case 'INSERT': {
            const b = blocks[e.g[2]];
            if (!b || depth > 8) break;
            const r = num(e, 50) * Math.PI / 180, sx = num(e, 41, 1), sy = num(e, 42, 1);
            const T = [Math.cos(r) * sx, Math.sin(r) * sx, -Math.sin(r) * sy, Math.cos(r) * sy, num(e, 10), num(e, 20)];
            proc(b.ents, mul(mul(ocs(e, M), T), [1, 0, 0, 1, -b.bx, -b.by]), depth + 1);
            break;
          }
          case 'VERTEX': case 'SEQEND': break;
          default: skipped[e.type] = (skipped[e.type] || 0) + 1;
        }
      }
    }
    proc(ents, [scale, 0, 0, scale, 0, 0], 0);
    return { chains: out, skipped, units: scale };
  }
  function nurbs(p, U, P, W, t) {
    const n = P.length - 1;
    let s = p;
    while (s < n && t >= U[s + 1]) s++;
    const d = [];
    for (let j = 0; j <= p; j++) { const c = P[s - p + j], w = W ? W[s - p + j] : 1; d.push([c.x * w, c.y * w, w]); }
    for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
      const i = s - p + j, den = U[i + p - r + 1] - U[i], a = den ? (t - U[i]) / den : 0;
      d[j] = [(1 - a) * d[j - 1][0] + a * d[j][0], (1 - a) * d[j - 1][1] + a * d[j][1], (1 - a) * d[j - 1][2] + a * d[j][2]];
    }
    return { x: d[p][0] / d[p][2], y: d[p][1] / d[p][2] };
  }

  // ============================ SVG ============================
  function parseTransform(s) {
    let M = I;
    if (!s) return M;
    const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
    let m;
    while ((m = re.exec(s))) {
      const a = m[2].trim().split(/[\s,]+/).map(Number);
      let T = I;
      switch (m[1]) {
        case 'matrix': T = a.slice(0, 6); break;
        case 'translate': T = [1, 0, 0, 1, a[0] || 0, a[1] || 0]; break;
        case 'scale': T = [a[0], 0, 0, a.length > 1 ? a[1] : a[0], 0, 0]; break;
        case 'rotate': {
          const r = a[0] * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r);
          T = [c, sn, -sn, c, 0, 0];
          if (a.length > 2) T = mul(mul([1, 0, 0, 1, a[1], a[2]], T), [1, 0, 0, 1, -a[1], -a[2]]);
          break;
        }
        case 'skewX': T = [1, 0, Math.tan(a[0] * Math.PI / 180), 1, 0, 0]; break;
        case 'skewY': T = [1, Math.tan(a[0] * Math.PI / 180), 0, 1, 0, 0]; break;
      }
      M = mul(M, T);
    }
    return M;
  }
  function arcCenter(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
    const cp = Math.cos(phi), sp = Math.sin(phi), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
    const x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
    rx = Math.abs(rx); ry = Math.abs(ry);
    const lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry);
    if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s; }
    const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    let co = den ? Math.sqrt(Math.max(0, num / den)) : 0;
    if (fa === fs) co = -co;
    const cxp = co * rx * y1p / ry, cyp = -co * ry * x1p / rx;
    const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!fs && dth > 0) dth -= 2 * Math.PI; else if (fs && dth < 0) dth += 2 * Math.PI;
    return { cx: cp * cxp - sp * cyp + (x1 + x2) / 2, cy: sp * cxp + cp * cyp + (y1 + y2) / 2, rx, ry, th1, dth, cp, sp };
  }
  function parsePathD(d, M, tol, out) {
    const sc = Math.sqrt(Math.abs(det(M))) || 1, lt = tol / sc, sim = isSim(M), flip = det(M) < 0;
    let i = 0, cmd = '', cx = 0, cy = 0, sx = 0, sy = 0, lcx = 0, lcy = 0, lq = null, pts = null;
    const ws = () => { while (i < d.length && /[\s,]/.test(d[i])) i++; };
    const isNum = () => { ws(); return i < d.length && /[-+.\d]/.test(d[i]); };
    const nb = () => { ws(); const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(d.slice(i, i + 40)); if (!m) throw new Error('chemin SVG illisible'); i += m[0].length; return parseFloat(m[0]); };
    const flag = () => { ws(); const c = d[i++]; return c === '1' ? 1 : 0; };
    const start = (x, y) => { flush(false); pts = [{ ...ap(M, x, y), b: 0 }]; };
    const lineTo = (x, y) => { if (!pts) start(cx, cy); pts.push({ ...ap(M, x, y), b: 0 }); };
    function flush(closed) {
      if (pts && pts.length > 1) out.push({ pts, closed });
      pts = null;
    }
    function bez(p) { // p: points locaux (3 ou 4)
      const flat = q => { const a = q[0], b = last(q), L = Math.hypot(b.x - a.x, b.y - a.y) || 1e-12; let m = 0; for (let k = 1; k < q.length - 1; k++) m = Math.max(m, Math.abs((b.x - a.x) * (q[k].y - a.y) - (b.y - a.y) * (q[k].x - a.x)) / L); return m <= lt; };
      const split = q => { const L = [q[0]], R = [last(q)]; let c = q; while (c.length > 1) { const n = []; for (let k = 0; k < c.length - 1; k++) n.push({ x: (c[k].x + c[k + 1].x) / 2, y: (c[k].y + c[k + 1].y) / 2 }); L.push(n[0]); R.unshift(last(n)); c = n; } return [L, R]; };
      const rec = (q, dep) => { if (dep > 14 || flat(q)) { lineTo(last(q).x, last(q).y); return; } const [a, b] = split(q); rec(a, dep + 1); rec(b, dep + 1); };
      rec(p, 0);
    }
    function arc(rx, ry, phi, fa, fs, x, y) {
      if (!pts) start(cx, cy);
      if (Math.hypot(x - cx, y - cy) < 1e-12) return;
      if (!rx || !ry) { lineTo(x, y); return; }
      const a = arcCenter(cx, cy, rx, ry, phi * Math.PI / 180, fa, fs, x, y);
      if (sim && Math.abs(a.rx - a.ry) <= 1e-9 * a.rx) {
        last(pts).b = (flip ? -1 : 1) * Math.tan(a.dth / 4);
        pts.push({ ...ap(M, x, y), b: 0 });
        return;
      }
      const N = Math.max(4, Math.ceil(Math.abs(a.dth) / Geo.segAngle(Math.max(a.rx, a.ry), lt)));
      for (let k = 1; k <= N; k++) {
        const t = a.th1 + a.dth * k / N, ct = Math.cos(t), st = Math.sin(t);
        lineTo(a.cx + a.rx * ct * a.cp - a.ry * st * a.sp, a.cy + a.rx * ct * a.sp + a.ry * st * a.cp);
      }
    }
    while (i < d.length) {
      ws();
      if (i >= d.length) break;
      if (/[A-Za-z]/.test(d[i])) cmd = d[i++];
      else if (!cmd) throw new Error('chemin SVG illisible');
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
      const ox = rel ? cx : 0, oy = rel ? cy : 0;
      if (C === 'Z') { if (pts) { const f = pts[0], l = last(pts); if (Math.hypot(f.x - l.x, f.y - l.y) < 1e-9 && pts.length > 2 && !l.b) pts.pop(); flush(true); } cx = sx; cy = sy; lq = null; continue; }
      do {
        if (C === 'M') { cx = ox + nb(); cy = (rel ? cy : 0) + nb(); sx = cx; sy = cy; start(cx, cy); cmd = rel ? 'l' : 'L'; lq = null; lcx = cx; lcy = cy; break; }
        if (C === 'L') { const x = (rel ? cx : 0) + nb(), y = (rel ? cy : 0) + nb(); lineTo(x, y); cx = x; cy = y; lq = null; }
        else if (C === 'H') { const x = (rel ? cx : 0) + nb(); lineTo(x, cy); cx = x; lq = null; }
        else if (C === 'V') { const y = (rel ? cy : 0) + nb(); lineTo(cx, y); cy = y; lq = null; }
        else if (C === 'C' || C === 'S') {
          let x1, y1;
          if (C === 'C') { x1 = (rel ? cx : 0) + nb(); y1 = (rel ? cy : 0) + nb(); }
          else if (lq === 'c') { x1 = 2 * cx - lcx; y1 = 2 * cy - lcy; } else { x1 = cx; y1 = cy; }
          const x2 = (rel ? cx : 0) + nb(), y2 = (rel ? cy : 0) + nb(), x = (rel ? cx : 0) + nb(), y = (rel ? cy : 0) + nb();
          if (!pts) start(cx, cy);
          bez([{ x: cx, y: cy }, { x: x1, y: y1 }, { x: x2, y: y2 }, { x, y }]);
          lcx = x2; lcy = y2; cx = x; cy = y; lq = 'c';
        } else if (C === 'Q' || C === 'T') {
          let x1, y1;
          if (C === 'Q') { x1 = (rel ? cx : 0) + nb(); y1 = (rel ? cy : 0) + nb(); }
          else if (lq === 'q') { x1 = 2 * cx - lcx; y1 = 2 * cy - lcy; } else { x1 = cx; y1 = cy; }
          const x = (rel ? cx : 0) + nb(), y = (rel ? cy : 0) + nb();
          if (!pts) start(cx, cy);
          bez([{ x: cx, y: cy }, { x: x1, y: y1 }, { x, y }]);
          lcx = x1; lcy = y1; cx = x; cy = y; lq = 'q';
        } else if (C === 'A') {
          const rx = nb(), ry = nb(), phi = nb(), fa = flag(), fs = flag(), x = (rel ? cx : 0) + nb(), y = (rel ? cy : 0) + nb();
          arc(rx, ry, phi, fa, fs, x, y); cx = x; cy = y; lq = null;
        } else throw new Error('commande SVG inconnue ' + cmd);
      } while (isNum());
    }
    flush(false);
  }
  function svgUnitScale(svg, mode) {
    if (mode === '72') return 25.4 / 72;
    if (mode === '1') return 1;
    if (mode === '96') return 25.4 / 96;
    const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const w = svg.getAttribute('width');
    if (w && vb.length === 4 && vb[2] > 0) {
      const m = /^([\d.eE+-]+)\s*([a-z%]*)$/.exec(w.trim());
      const u = m && { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, '': 25.4 / 96 }[m[2]];
      if (u) return parseFloat(m[1]) * u / vb[2];
    }
    return 25.4 / 96;
  }
  function parseSVG(text, opt) {
    const tol = opt.tol || 0.1;
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    const svg = doc.documentElement;
    if (!svg || svg.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) throw new Error('SVG invalide');
    const k = svgUnitScale(svg, opt.svgScale || 'auto');
    const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    let root = [k, 0, 0, -k, 0, 0];
    if (vb.length === 4) root = mul(root, [1, 0, 0, 1, -vb[0], -vb[1]]);
    const out = [], skip = new Set(['defs', 'clipPath', 'mask', 'symbol', 'marker', 'pattern', 'style', 'title', 'desc', 'metadata', 'text', 'image', 'linearGradient', 'radialGradient', 'filter', 'script']);
    const A = (el, n) => parseFloat(el.getAttribute(n)) || 0;
    function walk(el, M, depth) {
      for (const c of el.children) {
        const tag = c.localName;
        if (skip.has(tag) || c.getAttribute('display') === 'none' || depth > 30) continue;
        const T = mul(M, parseTransform(c.getAttribute('transform')));
        let d = null;
        switch (tag) {
          case 'g': case 'a': case 'switch': walk(c, T, depth + 1); break;
          case 'svg': walk(c, mul(T, [1, 0, 0, 1, A(c, 'x'), A(c, 'y')]), depth + 1); break;
          case 'use': {
            const href = c.getAttribute('href') || c.getAttribute('xlink:href') || '';
            const ref = href[0] === '#' ? doc.getElementById(href.slice(1)) : null;
            if (ref) { const wrap = { children: [ref] }; walk(wrap, mul(T, [1, 0, 0, 1, A(c, 'x'), A(c, 'y')]), depth + 1); }
            break;
          }
          case 'path': d = c.getAttribute('d'); break;
          case 'rect': {
            const x = A(c, 'x'), y = A(c, 'y'), w = A(c, 'width'), h = A(c, 'height');
            let rx = c.hasAttribute('rx') ? A(c, 'rx') : A(c, 'ry'), ry = c.hasAttribute('ry') ? A(c, 'ry') : rx;
            rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
            d = rx > 0 && ry > 0
              ? `M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`
              : `M${x},${y}H${x + w}V${y + h}H${x}Z`;
            break;
          }
          case 'circle': case 'ellipse': {
            const cx = A(c, 'cx'), cy = A(c, 'cy'), rx = tag === 'circle' ? A(c, 'r') : A(c, 'rx'), ry = tag === 'circle' ? rx : A(c, 'ry');
            if (rx > 0 && ry > 0) d = `M${cx + rx},${cy}A${rx},${ry} 0 1 1 ${cx - rx},${cy}A${rx},${ry} 0 1 1 ${cx + rx},${cy}Z`;
            break;
          }
          case 'line': d = `M${A(c, 'x1')},${A(c, 'y1')}L${A(c, 'x2')},${A(c, 'y2')}`; break;
          case 'polyline': case 'polygon': {
            const n = (c.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
            if (n.length >= 4) { d = 'M' + n.slice(0, 2).join(',') + 'L' + n.slice(2).join(' ') + (tag === 'polygon' ? 'Z' : ''); }
            break;
          }
        }
        if (d) parsePathD(d, T, tol, out);
      }
    }
    walk(svg, root, 0);
    return { chains: out, skipped: {}, units: k };
  }

  // ============ contours → pièces (extérieurs + trous) ============
  function buildShapes(contours, tol) {
    const items = [];
    for (const pts of contours) {
      if (pts.length < 2) continue;
      const f = Geo.flatten({ pts }, tol);
      if (f.length < 6) continue;
      const a = Geo.area(f);
      if (Math.abs(a) < 1e-4) continue;
      items.push({ pts, f, a: Math.abs(a), sgn: Math.sign(a), bb: Geo.bbox(f) });
    }
    items.sort((p, q) => q.a - p.a);
    const inBB = (a, b) => a.x0 >= b.x0 - 1e-6 && a.y0 >= b.y0 - 1e-6 && a.x1 <= b.x1 + 1e-6 && a.y1 <= b.y1 + 1e-6;
    items.forEach((it, i) => {
      it.parent = -1; it.depth = 0;
      const n = it.f.length / 2, probes = [0, Math.floor(n / 3), Math.floor(2 * n / 3)];
      for (let j = i - 1; j >= 0; j--) {
        const o = items[j];
        if (!inBB(it.bb, o.bb)) continue;
        let v = 0;
        for (const p of probes) if (Geo.pip(it.f[2 * p], it.f[2 * p + 1], o.f)) v++;
        if (v >= 2) { it.parent = j; it.depth = o.depth + 1; break; }
      }
    });
    const shapes = [];
    items.forEach((it, i) => {
      if (it.depth % 2) return;
      const holes = items.filter(h => h.parent === i && h.depth % 2 === 1);
      const fix = (c, ccw) => ((c.sgn > 0) === ccw ? c.pts : Geo.reverseContour(c.pts));
      const dx = -it.bb.x0, dy = -it.bb.y0;
      const contours = [fix(it, true)].concat(holes.map(h => fix(h, false))).map(pts => pts.map(p => ({ x: p.x + dx, y: p.y + dy, b: p.b || 0 })));
      shapes.push({ contours, area: it.a - holes.reduce((s, h) => s + h.a, 0), w: it.bb.x1 - it.bb.x0, h: it.bb.y1 - it.bb.y0 });
    });
    return shapes;
  }
  function importText(name, text, opt) {
    const ext = name.toLowerCase().split('.').pop();
    let r;
    if (ext === 'dxf') {
      if (/^AutoCAD Binary DXF/.test(text.slice(0, 22))) throw new Error('DXF binaire non pris en charge : réenregistrer en DXF ASCII');
      r = parseDXF(text, opt);
    } else if (ext === 'svg') r = parseSVG(text, opt);
    else throw new Error('Format non pris en charge : .' + ext);
    const ch = chain(r.chains, opt.joinTol || 0.05);
    const shapes = buildShapes(ch.closed, opt.tol || 0.1);
    return { shapes, open: ch.open, skipped: r.skipped };
  }
  return { importText, buildShapes, chain, parseDXF, parseSVG, parseTransform };
})();
if (typeof module !== 'undefined') module.exports = Importer;
