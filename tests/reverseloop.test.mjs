// Run: node tests/reverseloop.test.mjs
// A balloon loop on a wye must be flagged as a reverse loop; insulated gaps in both rails on the
// loop turn the warning into a wiring note; the samples (no reversing track) stay clean.
import { newProject, loadProject, pieceEndpoints, getCache } from '../js/model.js';
import { reverseLoopIssues } from '../js/checks.js';
import { buildGeometry } from '../js/catalog.js';
import { routeEnd, toWorld, routeLen } from '../js/geometry.js';
import { SAMPLES } from '../js/samples.js';

let n = 0, failed = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) failed++; };
const piece = (kind, params, x, y, rot, extra = {}) => ({ id: 't' + (++n).toString(36), cat: kind === 'straight' ? 'flex' : kind === 'curve' ? 'cflex' : 'wye4', kind, params, x, y, rot, z: 0, grade: 0, level: 'L0', state: 0, props: {}, ...extra });
// chain of ['s', len] / ['c', r, ±angle] from (x, y) heading h; right curves are laid backwards
function chain(P, x, y, h, items) {
  const out = [];
  for (const it of items) {
    let pc;
    if (it[0] === 'c' && it[2] < 0) {
      const r = it[1], a = -it[2], hr = h * Math.PI / 180;
      const cx = x + r * Math.sin(hr), cy = y - r * Math.cos(hr);
      const h2 = h - a, h2r = h2 * Math.PI / 180;
      const ex = cx - r * Math.sin(h2r), ey = cy + r * Math.cos(h2r);
      pc = piece('curve', { r, angle: a }, ex, ey, h2 + 180);
      x = ex; y = ey; h = h2;
    } else {
      pc = it[0] === 's' ? piece('straight', { len: it[1] }, x, y, h) : piece('curve', { r: it[1], angle: it[2] }, x, y, h);
      const g = buildGeometry(pc.kind, pc.params);
      const e = toWorld(pc, routeEnd(g.routes[0]));
      x = e.x; y = e.y; h = e.h;
    }
    P.pieces.push(pc); out.push(pc);
  }
  return { out, x, y, h };
}

const P = newProject();
P.board.outline = [{ x: -300, y: -300 }, { x: 300, y: -300 }, { x: 300, y: 300 }, { x: -300, y: 300 }];
P.pieces = []; P.devices = []; P.scenery = [];
const wye = piece('wye', { r: 30, angle: 14.25, tail: 3 }, 0, 0, 0);
P.pieces.push(wye);
chain(P, -20, 0, 180, [['s', 20]]).out[0].rot = 0; // lead into the points
P.pieces[1].x = -20;
const eps = pieceEndpoints(wye);
const legs = eps.filter((e) => e.refs[0].end === 'e').sort((a, b) => b.y - a.y);
const th = legs[0].h;
const A = chain(P, legs[0].x, legs[0].y, legs[0].h, [['c', 24, 90 - th], ['c', 20, 180]]);
const B = chain(P, legs[1].x, legs[1].y, legs[1].h, [['c', 24, -(90 - th)], ['c', 20, -180]]);
chain(P, A.x, A.y, A.h, [['s', Math.abs(A.y - B.y)]]);
loadProject(JSON.parse(JSON.stringify(P)));
const open = [...getCache().map.values()].reduce((k, c) => k + c.links.filter((l) => !l).length, 0);
ok(open === 1, `balloon loop closes (only the lead has a free end: ${open})`);
const iss = reverseLoopIssues();
ok(iss.length && iss[0].level === 'warn' && /Reverse loop/.test(iss[0].msg), 'balloon loop is flagged as a reverse loop');

// gap both rails at each end of the loop
const loopPieces = P.pieces.slice(2);
P.devices.push({ id: 'g1', type: 'gap', pieceId: loopPieces[0].id, route: 0, d: 1, props: { rails: 'Both' } });
P.devices.push({ id: 'g2', type: 'gap', pieceId: loopPieces[2].id, route: 0, d: 1, props: { rails: 'Both' } });
loadProject(JSON.parse(JSON.stringify(P)));
const iss2 = reverseLoopIssues();
ok(iss2.length === 1 && iss2[0].level === 'info', 'with gaps in both rails it becomes a wiring note: ' + (iss2[0]?.msg || 'none'));

for (const S of SAMPLES) { loadProject(S.build()); ok(!reverseLoopIssues().length, `${S.name}: no reverse loop`); }
console.log(failed ? `\n${failed} failed` : '\nAll reverse-loop tests passed');
process.exit(failed ? 1 : 0);
