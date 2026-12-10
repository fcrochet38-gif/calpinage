// Test moteur : placements sans chevauchement, dans la tôle, espacement respecté
global.ClipperLib = require('clipper-lib');
global.Geo = require('../src/shared.js');
const NestEngine = require('../src/engine.js');
const CL = ClipperLib, S = NestEngine.S;

function circle(cx, cy, r, n = 48, cw = false) { const f = []; for (let i = 0; i < n; i++) { const t = (cw ? -1 : 1) * 2 * Math.PI * i / n; f.push(cx + r * Math.cos(t), cy + r * Math.sin(t)); } return f; }
const rect = (w, h) => [0, 0, w, 0, w, h, 0, h];
const L = [0, 0, 160, 0, 160, 40, 40, 40, 40, 120, 0, 120];
const ring = [circle(90, 90, 90, 64), circle(90, 90, 40, 48, true)];
const shapes = [
  { polys: [rect(200, 150)] }, { polys: ring }, { polys: [L] }, { polys: [[0, 0, 120, 0, 0, 120]] },
  { polys: [circle(30, 30, 30, 32), circle(30, 30, 10, 16, true)] }, { polys: [rect(50, 30)] },
];
shapes.forEach(s => s.area = s.polys.reduce((a, f) => a + Geo.area(f), 0));
const qty = [4, 3, 6, 10, 12, 15];
const inst = []; qty.forEach((q, i) => { for (let k = 0; k < q; k++) inst.push(i); });
const angles = [0, 90, 180, 270];
const variants = shapes.map(() => angles.map(a => ({ a, m: false })));
function makeJob(strategy, sheets) {
  return { cfg: { spacing: 2, margin: 5, tol: 0.2, holes: true, strategy }, shapes, variants, inst, sheets };
}
function check(job, res, label) {
  const sp = job.cfg.spacing;
  const all = [];
  for (const sh of res.sheets) {
    const sheet = job.sheets[sh.ti];
    const polys = sh.parts.map(p => shapes[p.si].polys.map(f => NestEngine.helpers.toPath(Geo.xformFlat(f, p.a, p.m, p.x, p.y), false)));
    // inflate by spacing/2 - 0.05 mm : must not overlap
    const infl = polys.map(pp => NestEngine.helpers.offset(pp, (sp / 2 - 0.05) * S));
    for (let i = 0; i < infl.length; i++) for (let j = i + 1; j < infl.length; j++) {
      const c = new CL.Clipper(); c.AddPaths(infl[i], CL.PolyType.ptSubject, true); c.AddPaths(infl[j], CL.PolyType.ptClip, true);
      const o = []; c.Execute(CL.ClipType.ctIntersection, o, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
      const a = o.reduce((s, p) => s + CL.Clipper.Area(p), 0) / S / S;
      if (a > 0.01) throw new Error(`${label}: chevauchement tôle ${sh.ti} pièces ${i}/${j} aire ${a.toFixed(3)} mm²`);
    }
    if (sheet.kind === 'rect') for (const pp of polys) for (const q of pp[0]) {
      const m = job.cfg.margin * S - 50;
      if (q.X < m || q.Y < m || q.X > sheet.w * S - m || q.Y > sheet.h * S - m) throw new Error(`${label}: hors tôle (${q.X / S}, ${q.Y / S})`);
    }
    all.push(sh.parts.length);
  }
  return all;
}
const genes = inst.map((si, k) => [k, 0]).sort((a, b) => shapes[inst[b[0]]].area - shapes[inst[a[0]]].area);
for (const strategy of ['left', 'bottom', 'box']) {
  const job = makeJob(strategy, [{ kind: 'rect', w: 1000, h: 500, qty: 0, area: 500000 }]);
  const eng = new NestEngine(job);
  const t0 = Date.now();
  const r = eng.evaluate(genes);
  const t1 = Date.now();
  const counts = check(job, r, strategy);
  // second eval (cache chaud) avec rotations aléatoires
  const g2 = genes.map(([k]) => [k, angles[Math.floor(Math.random() * 4)]]);
  const t2 = Date.now(); const r2 = eng.evaluate(g2); const t3 = Date.now();
  check(job, r2, strategy + '/rot');
  console.log(`${strategy}: tôles=${r.sheets.length} pièces/tôle=${counts} non placées=${r.unplaced.length} util=${(r.placedArea / r.usedArea * 100).toFixed(1)}% fit=${r.fitness.toFixed(0)} t=${t1 - t0}ms | rot: ${r2.sheets.length} tôles t=${t3 - t2}ms nfp=${eng.stats.nfp}`);
}
// tôle polygonale (chute en L avec un défaut)
{
  const sheetPoly = [[0, 0, 900, 0, 900, 300, 400, 300, 400, 700, 0, 700], circle(200, 150, 40, 24, true)];
  const job = makeJob('left', [{ kind: 'poly', polys: sheetPoly, qty: 1, area: Geo.area(sheetPoly[0]) + Geo.area(sheetPoly[1]), w: 900, h: 700 }, { kind: 'rect', w: 1000, h: 500, qty: 0, area: 500000 }]);
  const eng = new NestEngine(job);
  const r = eng.evaluate(genes);
  check(job, r, 'poly');
  // vérifier pièces dans la chute : intersection avec complément
  const sh0 = r.sheets[0];
  const sheetPaths = sheetPoly.map(f => NestEngine.helpers.toPath(f));
  for (const p of sh0.parts) {
    const pp = shapes[p.si].polys.map(f => NestEngine.helpers.toPath(Geo.xformFlat(f, p.a, p.m, p.x, p.y)));
    const out = NestEngine.helpers.diff(pp, sheetPaths);
    const a = out.reduce((s, q) => s + CL.Clipper.Area(q), 0) / S / S;
    if (a > 0.01) throw new Error('poly: pièce hors chute ' + a);
  }
  console.log(`poly: tôles=${r.sheets.length} sur chute=${sh0.parts.length} (ti=${sh0.ti})`);
}
// pièce dans trou : rondelle Ø60 dans flasque alésage Ø80
{
  const job = makeJob('left', [{ kind: 'rect', w: 200, h: 200, qty: 1, area: 40000 }]);
  job.inst = [1, 4]; job.variants = variants;
  const eng = new NestEngine(job);
  const r = eng.evaluate([[0, 0], [1, 0]]);
  check(job, r, 'hole');
  console.log('pièce-dans-trou :', r.unplaced.length === 0 ? 'OK' : 'ÉCHEC', JSON.stringify(r.sheets[0].parts.map(p => [p.x.toFixed(1), p.y.toFixed(1)])));
  if (r.unplaced.length) process.exit(1);
}
// rotation libre (angles quelconques) + miroir
{
  const job = makeJob('left', [{ kind: 'rect', w: 1000, h: 500, qty: 0, area: 500000 }]);
  const eng = new NestEngine(job);
  const g = genes.map(([k]) => [k, Math.round(Math.random() * 3600) / 10, Math.random() < 0.3 ? 1 : 0]);
  const t0 = Date.now(); const r = eng.evaluate(g); const t1 = Date.now();
  check(job, r, 'libre');
  console.log(`libre: tôles=${r.sheets.length} non placées=${r.unplaced.length} t=${t1 - t0}ms nfp=${eng.stats.nfp}`);
}
// complétion autour de pièces posées à la main
{
  const job = makeJob('left', [{ kind: 'rect', w: 1000, h: 500, qty: 0, area: 500000 }]);
  const eng = new NestEngine(job);
  const fixedParts = [{ k: 0, si: inst[0], m: false, a: 30, x: 400, y: 200 }, { k: 4, si: inst[4], m: false, a: 0, x: 700, y: 50 }];
  const rest = genes.filter(([k]) => k !== 0 && k !== 4);
  const r = eng.fill([{ ti: 0, parts: fixedParts }], rest);
  check(job, r, 'fill');
  const kept = r.sheets[0].parts.slice(0, 2).every((p, i) => p.k === fixedParts[i].k && Math.abs(p.x - fixedParts[i].x) < 1e-6 && p.a === fixedParts[i].a);
  console.log(`fill: pièces fixes conservées=${kept} tôle1=${r.sheets[0].parts.length} tôles=${r.sheets.length} non placées=${r.unplaced.length}`);
  if (!kept || r.unplaced.length) process.exit(1);
}
console.log('TOUS LES TESTS OK');
