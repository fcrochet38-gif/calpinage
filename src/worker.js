/* worker.js — boucle de messages du worker de placement */
var engine = null;
self.onmessage = function (ev) {
  const m = ev.data;
  try {
    if (m.type === 'init') { engine = new NestEngine(m.job); self.postMessage({ type: 'ready' }); }
    else if (m.type === 'eval') {
      const t0 = Date.now();
      const r = m.fixed ? engine.fill(m.fixed, m.genes) : engine.evaluate(m.genes);
      r.type = 'result'; r.id = m.id; r.ms = Date.now() - t0;
      self.postMessage(r);
    }
  } catch (e) {
    self.postMessage({ type: 'error', id: m.id, msg: String(e && e.message || e) });
  }
};
