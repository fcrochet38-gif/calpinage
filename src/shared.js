/* shared.js — géométrie commune (thread principal + workers + tests Node)
   Contour = { pts:[{x,y,b}] } fermé ; b = bulge du segment i→i+1 (tan(angle/4), >0 = anti-horaire).
   Polygone "plat" = [x0,y0,x1,y1,...] en mm, repère Y vers le haut. */
var Geo = (function () {
  function bulgeArc(p0, p1, b) {
    const dx = p1.x - p0.x, dy = p1.y - p0.y, c = Math.hypot(dx, dy);
    if (c < 1e-12 || !b) return null;
    const th = 4 * Math.atan(b);
    const r = c / (2 * Math.abs(Math.sin(th / 2)));
    const k = (1 - b * b) / (4 * b);
    const cx = (p0.x + p1.x) / 2 - dy * k, cy = (p0.y + p1.y) / 2 + dx * k;
    return { cx, cy, r, a0: Math.atan2(p0.y - cy, p0.x - cx), th };
  }
  function segAngle(r, tol) {
    if (tol >= r) return Math.PI / 2;
    return Math.min(Math.PI / 2, 2 * Math.acos(1 - tol / r));
  }
  // contour fermé → polygone plat (cordes inscrites, écart ≤ tol)
  function flatten(contour, tol) {
    const P = contour.pts, n = P.length, out = [];
    for (let i = 0; i < n; i++) {
      const p = P[i], q = P[(i + 1) % n];
      out.push(p.x, p.y);
      if (p.b) {
        const a = bulgeArc(p, q, p.b);
        if (!a) continue;
        const ns = Math.max(1, Math.ceil(Math.abs(a.th) / segAngle(a.r, tol)));
        for (let k = 1; k < ns; k++) {
          const t = a.a0 + a.th * k / ns;
          out.push(a.cx + a.r * Math.cos(t), a.cy + a.r * Math.sin(t));
        }
      }
    }
    return dedupe(out);
  }
  function dedupe(f) {
    const o = [];
    for (let i = 0; i < f.length; i += 2) {
      const n = o.length;
      if (n && Math.abs(o[n - 2] - f[i]) < 1e-9 && Math.abs(o[n - 1] - f[i + 1]) < 1e-9) continue;
      o.push(f[i], f[i + 1]);
    }
    while (o.length > 4 && Math.abs(o[0] - o[o.length - 2]) < 1e-9 && Math.abs(o[1] - o[o.length - 1]) < 1e-9) o.length -= 2;
    return o;
  }
  function area(f) {
    let a = 0;
    const n = f.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) a += f[j] * f[i + 1] - f[i] * f[j + 1];
    return a / 2;
  }
  // Ramer-Douglas-Peucker sur polygone fermé
  function rdp(f, eps) {
    const n = f.length / 2;
    if (n <= 4 || eps <= 0) return f;
    let far = 0, fd = -1;
    for (let i = 1; i < n; i++) {
      const d = (f[2 * i] - f[0]) ** 2 + (f[2 * i + 1] - f[1]) ** 2;
      if (d > fd) { fd = d; far = i; }
    }
    const keep = new Uint8Array(n);
    keep[0] = keep[far] = 1;
    const st = [[0, far], [far, n]];
    while (st.length) {
      const [a, b] = st.pop();
      const bi = b % n, ax = f[2 * a], ay = f[2 * a + 1], bx = f[2 * bi], by = f[2 * bi + 1];
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
      let md = -1, mi = -1;
      for (let i = a + 1; i < b; i++) {
        const px = f[2 * i], py = f[2 * i + 1];
        const d = L > 1e-12 ? Math.abs(dx * (py - ay) - dy * (px - ax)) / L : Math.hypot(px - ax, py - ay);
        if (d > md) { md = d; mi = i; }
      }
      if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    const o = [];
    for (let i = 0; i < n; i++) if (keep[i]) o.push(f[2 * i], f[2 * i + 1]);
    return o.length >= 6 ? o : f;
  }
  function pip(x, y, f) {
    let ins = false;
    const n = f.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const xi = f[i], yi = f[i + 1], xj = f[j], yj = f[j + 1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  }
  function bbox(f) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < f.length; i += 2) {
      const x = f[i], y = f[i + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { x0, y0, x1, y1 };
  }
  function cs(deg) {
    const d = ((deg % 360) + 360) % 360;
    if (d === 0) return [1, 0];
    if (d === 90) return [0, 1];
    if (d === 180) return [-1, 0];
    if (d === 270) return [0, -1];
    const r = d * Math.PI / 180;
    return [Math.cos(r), Math.sin(r)];
  }
  // miroir (x→-x) puis rotation puis translation
  function xformFlat(f, ang, mir, tx, ty) {
    const [c, s] = cs(ang), o = new Array(f.length);
    for (let i = 0; i < f.length; i += 2) {
      const x = mir ? -f[i] : f[i], y = f[i + 1];
      o[i] = x * c - y * s + tx; o[i + 1] = x * s + y * c + ty;
    }
    return o;
  }
  function xformContour(pts, ang, mir, tx, ty) {
    const [c, s] = cs(ang);
    return pts.map(p => {
      const x = mir ? -p.x : p.x;
      return { x: x * c - p.y * s + tx, y: x * s + p.y * c + ty, b: mir ? -p.b : p.b };
    });
  }
  function reverseContour(pts) {
    const n = pts.length, o = new Array(n);
    // contour fermé : segment i→i+1 (bulge pts[i].b) devient (n-1-i)... on reconstruit
    for (let i = 0; i < n; i++) {
      const src = pts[(n - i) % n];
      const prev = pts[(n - i - 1 + n) % n];
      o[i] = { x: src.x, y: src.y, b: -(prev.b || 0) };
    }
    return o;
  }
  return { bulgeArc, segAngle, flatten, area, rdp, pip, bbox, cs, xformFlat, xformContour, reverseContour };
})();
if (typeof module !== 'undefined') module.exports = Geo;
