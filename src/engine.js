/* engine.js — moteur de placement NFP (No-Fit Polygon) par sommes de Minkowski.
   Entiers Clipper : 1 unité = 1 µm. Exécuté dans les workers (et en Node pour les tests). */
var NestEngine = (function () {
  const CL = typeof ClipperLib !== 'undefined' ? ClipperLib : require('clipper-lib');
  const S = 1000;
  const PF = CL.PolyFillType.pftNonZero;

  function run(type, a, b) {
    const c = new CL.Clipper();
    c.AddPaths(a, CL.PolyType.ptSubject, true);
    if (b && b.length) c.AddPaths(b, CL.PolyType.ptClip, true);
    const o = [];
    c.Execute(type, o, PF, PF);
    return o;
  }
  const union = a => run(CL.ClipType.ctUnion, a, null);
  const diff = (a, b) => run(CL.ClipType.ctDifference, a, b);
  const area = p => CL.Clipper.Area(p);
  function offset(paths, d) {
    const co = new CL.ClipperOffset(2, 0.02 * S);
    co.AddPaths(paths, CL.JoinType.jtMiter, CL.EndType.etClosedPolygon);
    const o = [];
    co.Execute(o, d);
    return o;
  }
  function toPath(f, mir) {
    const p = [];
    for (let i = 0; i < f.length; i += 2) p.push({ X: Math.round((mir ? -f[i] : f[i]) * S), Y: Math.round(f[i + 1] * S) });
    return p;
  }
  function rotPath(p, ang) {
    const [c, s] = Geo.cs(ang);
    if (c === 1) return p;
    if (Number.isInteger(c) && Number.isInteger(s)) return p.map(q => ({ X: q.X * c - q.Y * s, Y: q.X * s + q.Y * c }));
    return p.map(q => ({ X: Math.round(q.X * c - q.Y * s), Y: Math.round(q.X * s + q.Y * c) }));
  }
  const tr = (p, dx, dy) => p.map(q => ({ X: q.X + dx, Y: q.Y + dy }));
  const neg = p => p.map(q => ({ X: -q.X, Y: -q.Y }));
  function bbP(p) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of p) { if (q.X < x0) x0 = q.X; if (q.X > x1) x1 = q.X; if (q.Y < y0) y0 = q.Y; if (q.Y > y1) y1 = q.Y; }
    return { x0, y0, x1, y1 };
  }
  const cross = (o, a, b) => (a.X - o.X) * (b.Y - o.Y) - (a.Y - o.Y) * (b.X - o.X);

  // ---- décomposition convexe : ear clipping + Hertel-Mehlhorn ----
  function triangulate(P) {
    const n = P.length;
    if (n < 3) return null;
    const V = [];
    for (let i = 0; i < n; i++) V.push(i);
    const tris = [];
    let start = 0, guard = 0;
    while (V.length > 3) {
      const m = V.length;
      let found = false;
      for (let s = 0; s < m; s++) {
        const t = (start + s) % m;
        const ia = V[(t + m - 1) % m], ib = V[t], ic = V[(t + 1) % m];
        const a = P[ia], b = P[ib], c = P[ic];
        const cr = cross(a, b, c);
        if (cr === 0) { V.splice(t, 1); found = true; start = t % V.length; break; }
        if (cr < 0) continue;
        let ok = true;
        for (let u = 0; u < m; u++) {
          const iv = V[u];
          if (iv === ia || iv === ib || iv === ic) continue;
          const p = P[iv];
          if ((p.X === a.X && p.Y === a.Y) || (p.X === b.X && p.Y === b.Y) || (p.X === c.X && p.Y === c.Y)) continue;
          if (cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0) { ok = false; break; }
        }
        if (ok) { tris.push([ia, ib, ic]); V.splice(t, 1); found = true; start = t % V.length; break; }
      }
      if (!found || ++guard > 200000) return null;
    }
    if (cross(P[V[0]], P[V[1]], P[V[2]]) > 0) tris.push([V[0], V[1], V[2]]);
    return tris;
  }
  function rotArr(A, k) { return A.slice(k).concat(A.slice(0, k)); }
  function convexAt(M, P, i) {
    const m = M.length;
    return cross(P[M[(i + m - 1) % m]], P[M[i]], P[M[(i + 1) % m]]) >= 0;
  }
  function convexDecomp(P) {
    if (P.length > 600) return null;
    const tris = triangulate(P);
    if (!tris || !tris.length) return null;
    const pcs = tris;
    let merged = true;
    while (merged) {
      merged = false;
      outer:
      for (let i = 0; i < pcs.length; i++) {
        const A = pcs[i];
        for (let ea = 0; ea < A.length; ea++) {
          const a = A[ea], b = A[(ea + 1) % A.length];
          for (let j = 0; j < pcs.length; j++) {
            if (j === i) continue;
            const B = pcs[j], eb = B.indexOf(b);
            if (eb < 0 || B[(eb + 1) % B.length] !== a) continue;
            const Ar = rotArr(A, (ea + 1) % A.length), Br = rotArr(B, (eb + 1) % B.length);
            const M = Ar.concat(Br.slice(1, Br.length - 1));
            if (convexAt(M, P, Ar.length - 1) && convexAt(M, P, 0)) {
              pcs[i] = M; pcs.splice(j, 1); merged = true; break outer;
            }
          }
        }
      }
    }
    return pcs.map(pc => pc.map(k => P[k]));
  }
  function startLow(P) {
    let k = 0;
    for (let i = 1; i < P.length; i++) if (P[i].Y < P[k].Y || (P[i].Y === P[k].Y && P[i].X < P[k].X)) k = i;
    return P.slice(k).concat(P.slice(0, k));
  }
  // somme de Minkowski de deux convexes (CCW), O(n+m)
  function convexSum(P0, Q0) {
    const P = startLow(P0), Q = startLow(Q0);
    const pn = P.length, qn = Q.length;
    P.push(P[0], P[1]); Q.push(Q[0], Q[1]);
    const r = [];
    let i = 0, j = 0, g = 0;
    while ((i < pn || j < qn) && g++ < 4 * (pn + qn) + 8) {
      r.push({ X: P[i].X + Q[j].X, Y: P[i].Y + Q[j].Y });
      const c = (P[i + 1].X - P[i].X) * (Q[j + 1].Y - Q[j].Y) - (P[i + 1].Y - P[i].Y) * (Q[j + 1].X - Q[j].X);
      if (c >= 0 && i < pn) i++;
      if (c <= 0 && j < qn) j++;
    }
    return r;
  }

  // ======================= Moteur =======================
  function Engine(job) {
    this.cfg = job.cfg;
    this.shapes = job.shapes;     // [{polys:[outerFlat, holeFlat...], area}]
    this.inst = job.inst;         // instance -> index forme
    this.sheets = job.sheets;     // [{kind:'rect',w,h,qty} | {kind:'poly',polys,qty,area,w,h}]
    this.baseC = new Map(); this.prepC = new Map(); this.nfpB = new Map(); this.nfpC = new Map();
    this.ifpC = new Map(); this.sheetC = new Map();
    this.maxSheetArea = Math.max.apply(null, this.sheets.map(s => s.area));
    this.stats = { nfp: 0 };
  }
  const P = Engine.prototype;

  // forme à l'angle 0 (+ miroir), décalée de espacement/2 + tolérance
  P.base = function (si, mir) {
    const key = si * 2 + (mir ? 1 : 0);
    let b = this.baseC.get(key);
    if (b) return b;
    const sh = this.shapes[si];
    let paths = sh.polys.map(f => toPath(f, mir));
    if (mir) paths = paths.map(p => p.reverse());
    const d = (this.cfg.spacing / 2 + this.cfg.tol) * S;
    let off = d > 0 ? offset(paths, d) : union(paths);
    off = off.map(p => CL.Clipper.CleanPolygon(p, 3)).filter(p => p.length >= 3);
    let outer = null, oa = 0;
    for (const p of off) { const a = area(p); if (a > oa) { oa = a; outer = p; } }
    const holes = this.cfg.holes ? off.filter(p => p !== outer && area(p) < 0) : [];
    b = { outer, holes, area: oa };
    this.baseC.set(key, b);
    return b;
  };
  P.prep = function (si, mir, ang) {
    const key = (si * 2 + (mir ? 1 : 0)) + ':' + ang;
    let p = this.prepC.get(key);
    if (p) return p;
    const b = this.base(si, mir);
    const outer = rotPath(b.outer, ang);
    p = { outer, holes: b.holes.map(h => rotPath(h, ang)), bb: bbP(outer), area: b.area, cv: undefined, ncv: undefined };
    this.prepC.set(key, p);
    return p;
  };
  function convexOf(p) {
    if (p.cv === undefined) p.cv = convexDecomp(p.outer);
    return p.cv;
  }
  function negConvexOf(p) {
    if (p.ncv === undefined) { const c = convexOf(p); p.ncv = c ? c.map(neg) : null; }
    return p.ncv;
  }
  // région interdite pour la position de B par rapport à un polygone plein A (CCW)
  function filledNFP(Acv, Aouter, B) {
    const Bn = negConvexOf(B);
    if (Acv && Bn) {
      const ps = [];
      for (const a of Acv) for (const b of Bn) ps.push(convexSum(a, b));
      return union(ps);
    }
    return CL.Clipper.MinkowskiSum(neg(B.outer), Aouter, true).filter(p => area(p) > 0);
  }
  // positions de B entièrement à l'intérieur du contour fermé H (H orienté CCW)
  function innerFit(H, B) {
    const hb = bbP(H);
    if (B.bb.x1 - B.bb.x0 >= hb.x1 - hb.x0 || B.bb.y1 - B.bb.y0 >= hb.y1 - hb.y0) return [];
    const band = CL.Clipper.MinkowskiSum(neg(B.outer), H, true);
    const ref = B.outer[0];
    return diff([tr(H, -ref.X, -ref.Y)], band);
  }
  P.computeNFP = function (asi, amir, bsi, bmir, rel) {
    this.stats.nfp++;
    const A = this.prep(asi, amir, 0), B = this.prep(bsi, bmir, rel);
    let res = filledNFP(convexOf(A), A.outer, B);
    if (A.holes.length) {
      const feas = [];
      for (const h of A.holes) for (const f of innerFit(h.slice().reverse(), B)) feas.push(f);
      if (feas.length) res = diff(res, feas);
    }
    return res;
  };
  P.nfp = function (a, b) { // a,b = {si,m,ang}
    const key = a.si + (a.m ? 'm' : '') + a.ang + ',' + b.si + (b.m ? 'm' : '') + b.ang;
    let r = this.nfpC.get(key);
    if (r) return r;
    const rel = Math.round((((b.ang - a.ang) % 360) + 360) % 360 * 1e4) / 1e4;
    const bk = a.si + (a.m ? 'm' : '') + ',' + b.si + (b.m ? 'm' : '') + ',' + rel;
    let base = this.nfpB.get(bk);
    if (!base) { base = this.computeNFP(a.si, a.m, b.si, b.m, rel); this.nfpB.set(bk, base); }
    r = a.ang ? base.map(p => rotPath(p, a.ang)) : base;
    if (this.nfpC.size > 60000) this.nfpC.clear();
    this.nfpC.set(key, r);
    return r;
  };
  P.sheetPrep = function (ti) {
    let s = this.sheetC.get(ti);
    if (s) return s;
    const sh = this.sheets[ti], m = (this.cfg.margin - this.cfg.spacing / 2) * S;
    if (sh.kind === 'rect') {
      s = { kind: 'rect', x0: Math.round(m), y0: Math.round(m), x1: Math.round(sh.w * S - m), y1: Math.round(sh.h * S - m) };
    } else {
      const paths = sh.polys.map(f => toPath(f, false));
      const off = (m !== 0 ? offset(paths, -m) : union(paths)).map(p => CL.Clipper.CleanPolygon(p, 3)).filter(p => p.length >= 3);
      s = { kind: 'poly', outers: off.filter(p => area(p) > 0), holes: off.filter(p => area(p) < 0).map(h => { const c = h.slice().reverse(); return { p: c, cv: convexDecomp(c) }; }) };
    }
    this.sheetC.set(ti, s);
    return s;
  };
  P.ifp = function (ti, it, B) {
    const key = ti + ':' + it.si + (it.m ? 'm' : '') + ':' + it.ang;
    if (this.ifpC.has(key)) return this.ifpC.get(key);
    const s = this.sheetPrep(ti);
    let res = null;
    if (s.kind === 'rect') {
      const x0 = s.x0 - B.bb.x0, y0 = s.y0 - B.bb.y0;
      let x1 = s.x1 - B.bb.x1, y1 = s.y1 - B.bb.y1;
      if (x1 >= x0 && y1 >= y0) {
        if (x1 === x0) x1++;
        if (y1 === y0) y1++;
        res = [[{ X: x0, Y: y0 }, { X: x1, Y: y0 }, { X: x1, Y: y1 }, { X: x0, Y: y1 }]];
      }
    } else {
      let r = [];
      for (const O of s.outers) for (const f of innerFit(O, B)) r.push(f);
      if (r.length && s.holes.length) {
        const forb = [];
        for (const h of s.holes) for (const f of filledNFP(h.cv, h.p, B)) forb.push(f);
        r = diff(r, forb);
      }
      if (r.length) res = r;
    }
    this.ifpC.set(key, res);
    return res;
  };

  // ---- placement d'une séquence sur une tôle (pre = pièces déjà posées, fixes) ----
  P.placeSheet = function (ti, items, pre) {
    const mode = this.cfg.strategy, placed = [], rest = [], unions = new Map();
    let mx = -Infinity, my = -Infinity;
    for (const q of pre || []) {
      const Q = this.prep(q.si, q.m, q.ang);
      placed.push(q);
      mx = Math.max(mx, q.x + Q.bb.x1); my = Math.max(my, q.y + Q.bb.y1);
    }
    const nPre = placed.length;
    for (const it of items) {
      const B = this.prep(it.si, it.m, it.ang);
      const ifp = this.ifp(ti, it, B);
      if (!ifp) { rest.push(it); continue; }
      let feas;
      if (!placed.length) feas = ifp;
      else {
        const uk = it.si + (it.m ? 'm' : '') + ':' + it.ang;
        let u = unions.get(uk);
        if (!u) { u = { n: 0, paths: [] }; unions.set(uk, u); }
        if (u.n < placed.length) {
          const add = u.paths.slice();
          for (let i = u.n; i < placed.length; i++) {
            const q = placed[i];
            for (const p of this.nfp(q, it)) add.push(tr(p, q.x, q.y));
          }
          u.paths = union(add);
          u.n = placed.length;
        }
        feas = diff(ifp, u.paths);
      }
      if (!feas.length) { rest.push(it); continue; }
      let best = null, bs = Infinity, bt = Infinity;
      for (const path of feas) for (const pt of path) {
        const nx = Math.max(mx, pt.X + B.bb.x1), ny = Math.max(my, pt.Y + B.bb.y1);
        let sc, tb;
        if (mode === 'bottom') { sc = nx + 2 * ny; tb = pt.Y * 4 + pt.X; }
        else if (mode === 'box') { sc = nx * ny; tb = pt.X + pt.Y; }
        else { sc = 2 * nx + ny; tb = pt.X * 4 + pt.Y; }
        if (sc < bs || (sc === bs && tb < bt)) { bs = sc; bt = tb; best = pt; }
      }
      placed.push({ k: it.k, si: it.si, m: it.m, ang: it.ang, x: best.X, y: best.Y });
      mx = Math.max(mx, best.X + B.bb.x1); my = Math.max(my, best.Y + B.bb.y1);
    }
    return { placed, rest, mx, my, nPre };
  };

  // gène = [instance, angle (°), miroir 0/1]
  P.items = function (genes) {
    return genes.map(([k, a, m]) => ({ k, si: this.inst[k], ang: +a || 0, m: !!m }));
  };
  // gènes → disposition + fitness (tôles neuves, dans l'ordre du stock)
  P.evaluate = function (genes) { return this.fill([], genes); };
  // fixed : [{ti, parts:[{k,si,m,a,x,y}] en mm}] posées à la main, conservées ; les gènes complètent
  P.fill = function (fixed, genes) {
    let items = this.items(genes);
    const left = this.sheets.map(s => (s.qty > 0 ? s.qty : Infinity));
    const out = [];
    for (const f of fixed) {
      left[f.ti]--;
      const pre = f.parts.map(p => ({ k: p.k, si: p.si, m: !!p.m, ang: +p.a || 0, x: Math.round(p.x * S), y: Math.round(p.y * S) }));
      const r = this.placeSheet(f.ti, items, pre);
      out.push({ ti: f.ti, r });
      items = r.rest;
    }
    let ti = 0;
    while (items.length && ti < this.sheets.length) {
      if (left[ti] <= 0) { ti++; continue; }
      const r = this.placeSheet(ti, items);
      if (!r.placed.length) { ti++; continue; }
      left[ti]--;
      out.push({ ti, r });
      items = r.rest;
    }
    // fitness : surface des tôles pleines + étendue utilisée de la dernière + pénalité non placées
    let fit = 0, placedArea = 0, usedArea = 0;
    const res = [];
    out.forEach((o, i) => {
      const sh = this.sheets[o.ti], A = sh.area;
      const ex = Math.max(0, o.r.mx / S), ey = Math.max(0, o.r.my / S);
      const ext = this.cfg.strategy === 'bottom' ? Math.min(A, ey * sh.w) : this.cfg.strategy === 'box' ? Math.min(A, ex * ey) : Math.min(A, ex * sh.h);
      if (i < out.length - 1) fit += A + 0.02 * ext; else fit += ext;
      usedArea += A;
      const parts = o.r.placed.map(p => { placedArea += this.shapes[p.si].area; return { k: p.k, si: p.si, m: p.m, a: p.ang, x: p.x / S, y: p.y / S }; });
      res.push({ ti: o.ti, parts, ex, ey });
    });
    for (const it of items) fit += this.maxSheetArea + this.shapes[it.si].area;
    return { fitness: fit, sheets: res, unplaced: items.map(it => it.k), placedArea, usedArea };
  };
  Engine.S = S;
  Engine.helpers = { union, diff, offset, toPath, convexDecomp, convexSum, triangulate, area };
  return Engine;
})();
if (typeof module !== 'undefined') module.exports = NestEngine;
