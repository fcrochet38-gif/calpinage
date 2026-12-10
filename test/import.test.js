// Test import DXF : chaînage LINE/ARC, LWPOLYLINE bulge, CIRCLE, INSERT (échelles), OCS miroir, SPLINE, trous
global.Geo = require('../src/shared.js');
const Importer = require('../src/import.js');
const E = [];
const ent = (type, kv) => { E.push('0', type); for (const [k, v] of kv) E.push(String(k), String(v)); };
// rectangle 100x50 en 4 LINE mélangées (une inversée)
ent('LINE', [[8, 0], [10, 100], [20, 0], [11, 100], [21, 50]]);
ent('LINE', [[10, 0], [20, 0], [11, 100], [21, 0]]);
ent('LINE', [[10, 0], [20, 0], [11, 0], [21, 50]]);   // inversée
ent('LINE', [[10, 100], [20, 50], [11, 0], [21, 50]]);
// trou oblong centré (30 + 2 demi-cercles r5)
ent('LINE', [[10, 35], [20, 20], [11, 65], [21, 20]]);
ent('ARC', [[10, 65], [20, 25], [40, 5], [50, 270], [51, 90]]);
ent('LINE', [[10, 65], [20, 30], [11, 35], [21, 30]]);
ent('ARC', [[10, 35], [20, 25], [40, 5], [50, 90], [51, 270]]);
ent('CIRCLE', [[10, 200], [20, 0], [40, 10]]);
ent('LWPOLYLINE', [[90, 4], [70, 1], [10, 300], [20, 0], [10, 340], [20, 0], [42, 1], [10, 340], [20, 20], [10, 300], [20, 20], [42, 1]]);
ent('INSERT', [[2, 'B1'], [10, 500], [20, 0], [41, 2], [42, 2]]);
ent('INSERT', [[2, 'B1'], [10, 700], [20, 0], [41, 2], [42, 1]]);
ent('ARC', [[10, 600], [20, 0], [40, 10], [50, 0], [51, 180], [210, 0], [220, 0], [230, -1]]);
ent('LINE', [[10, -610], [20, 0], [11, -590], [21, 0]]);
ent('SPLINE', [[70, 1], [71, 1], [72, 7], [73, 5], [40, 0], [40, 0], [40, 1], [40, 2], [40, 3], [40, 4], [40, 4], [10, 900], [20, 0], [10, 910], [20, 0], [10, 910], [20, 10], [10, 900], [20, 10], [10, 900], [20, 0]]);
ent('SPLINE', [[70, 8], [71, 3], [72, 8], [73, 4], [40, 0], [40, 0], [40, 0], [40, 0], [40, 1], [40, 1], [40, 1], [40, 1], [10, 0], [20, 200], [10, 10], [20, 220], [10, 20], [20, 220], [10, 30], [20, 200]]);
ent('TEXT', [[1, 'hello']]);
const blk = ['0', 'SECTION', '2', 'BLOCKS', '0', 'BLOCK', '2', 'B1', '10', '0', '20', '0', '0', 'CIRCLE', '10', '0', '20', '0', '40', '5', '0', 'ENDBLK', '0', 'ENDSEC'];
const dxf = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', ...blk, '0', 'SECTION', '2', 'ENTITIES', ...E, '0', 'ENDSEC', '0', 'EOF'].join('\r\n');
const r = Importer.importText('t.dxf', dxf, { tol: 0.01, joinTol: 0.05 });
const got = r.shapes.map(s => +s.area.toFixed(1)).sort((a, b) => a - b);
const exp = [100, 157.1, 157.1, 314.2, 314.2, 1114.2, 4621.5].sort((a, b) => a - b);
console.log('aires', got, 'ouverts', r.open, 'ignorés', r.skipped);
const ok = exp.every((v, i) => Math.abs(v - got[i]) / v < 0.004) && got.length === exp.length && r.open === 1;
console.log(ok ? 'IMPORT DXF OK' : 'IMPORT DXF ÉCHEC');
if (!ok) process.exit(1);
