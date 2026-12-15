// Run: node tests/nscale.test.mjs
// N scale (1:160): track library geometry against the makers' published sizes, prototype sizes
// of track, rolling stock and structures at 1:160, and a Kato Unitrack oval with a passing siding
// that closes, passes the design checks and runs two trains without incident.
import { SCALE, SCALES, TRACK_N, TRACK_BY_ID, SCENERY, sizedScenery, buildGeometry, trackFor } from '../js/catalog.js';
import { state, loadProject, newProject, getCache } from '../js/model.js';
import { advance, routeEnd, toWorld, norm } from '../js/geometry.js';
import { runChecks } from '../js/checks.js';
import { R, settings, portalOpening, neededHeadroom } from '../js/realism.js';
import { sim, VEHICLES, MPH, addTrain, stepTrains, clearTrains, vehiclePoses, scaleMph, consistLength } from '../js/trains.js';

let failed = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) failed++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const MM = 25.4;

// ---- switching scale
loadProject(newProject('N'));
ok(SCALE.id === 'N' && SCALE.scale === 160, 'a new N project switches the app to N (1:160)');
ok(trackFor().every((t) => t.scale === 'N') && trackFor().length === TRACK_N.length, 'the parts list offers only N track');
ok(state.project.settings.minRadius === 9.75 && state.project.settings.carHeight === 1.65, 'N rules: 9¾" min radius, 1.65" tallest car');
loadProject(newProject('HO'));
ok(SCALE.id === 'HO' && VEHICLES.loco.len === 7.7 && R.minCentres === 2, 'back to HO: HO sizes return unchanged');
loadProject({ ...newProject('N'), name: 'saved N' });
ok(SCALE.id === 'N', 'opening a saved N project switches to N');

// ---- prototype sizes at 1:160 (same prototype ranges as the HO test)
const ft = (v) => (v * 160) / 12, inch = (v) => v * 160;
const N = SCALES.N;
ok(near(N.gauge * MM, 9, 0.05), `gauge ${(N.gauge * MM).toFixed(2)} mm (NEM 9 mm, NMRA 0.353")`);
ok(near(inch(N.gauge), 56.5, 0.8), `gauge = ${inch(N.gauge).toFixed(1)} prototype inches (4 ft 8½ in)`);
ok(ft(N.tieLen) >= 8 && ft(N.tieLen) <= 9, `tie length ${ft(N.tieLen).toFixed(1)} ft (8 ft 6 in)`);
ok(inch(N.tieWidth) >= 8 && inch(N.tieWidth) <= 10, `tie width ${inch(N.tieWidth).toFixed(1)} in (9 in)`);
ok(inch(N.tieSpacing) >= 18 && inch(N.tieSpacing) <= 24, `tie spacing ${inch(N.tieSpacing).toFixed(1)} in (19½–21 in)`);
ok(near(N.rail, 0.055, 1e-9), 'rail is code 55 (0.055")');
ok(ft(R.minCentres) >= 14 && ft(R.minCentres) <= 18, `track centres ${R.minCentres}" = ${ft(R.minCentres).toFixed(1)} ft (14 ft prototype; Kato 33 mm = 1.3")`);
ok(near(settings().carHeight, 1 + 21 / 32, 0.01), `overhead clearance ${settings().carHeight}" ≈ NMRA N 1-21/32"`);
ok(ft(settings().carHeight) >= 20 && ft(settings().carHeight) <= 23, `tallest car ${ft(settings().carHeight).toFixed(1)} ft above rail (NMRA N clearance; hi-cube boxcar ~20 ft 2 in)`);
for (const [k, lo, hi] of [['loco', 54, 60], ['box', 48, 55], ['tank', 42, 48], ['coach', 82, 88], ['caboose', 33, 40]]) {
  const f = ft(VEHICLES[k].len);
  ok(f >= lo && f <= hi, `${VEHICLES[k].name}: ${VEHICLES[k].len}" = ${f.toFixed(1)} ft`);
}
ok(near(MPH * 160, 17.6, 1e-9), `1 scale mph = ${MPH.toFixed(3)} in/s in N (17.6 / 160)`);
const house = sizedScenery('house'), op = portalOpening(sizedScenery('portal'));
ok(ft(house.h) >= 18 && ft(house.h) <= 35, `house ${ft(house.h).toFixed(0)} ft tall`);
ok(ft(op.w) >= 16 && ft(op.w) <= 20 && ft(op.h) >= 21 && ft(op.h) <= 24, `tunnel bore ${ft(op.w).toFixed(1)} × ${ft(op.h).toFixed(1)} ft (≥16 × 22½ ft)`);
ok(op.h >= settings().carHeight, 'the tallest N car fits the portal');
ok(SCENERY.every((c) => near(sizedScenery(c.id).w, c.w * 87.1 / 160, 0.01)), 'every scenery item starts at the HO size × 87.1/160');

// ---- track geometry against the makers' published sizes
const end = (id, ri) => { const t = TRACK_BY_ID[id]; return routeEnd(buildGeometry(t.kind, t.params).routes[ri]); };
const k6 = end('nk6L', 1), k4 = end('nk4L', 1), k4s = end('nk4L', 0);
ok(near(k4s.x * MM, 186, 0.1), 'Kato #4: straight route 186 mm');
ok(near(k4.x * MM, 186, 0.1) && near(k4.h, 15, 1e-6), `Kato #4: diverging leg ends 186 mm along at 15° (R481), ${(k4.y * MM).toFixed(1)} mm out`);
ok(near(k6.x * MM, 185.8, 0.2) && near(k6.y * MM, 718 * (1 - Math.cos(15 * Math.PI / 180)), 0.1), `Kato #6: R718-15° diverging leg, ends ${(k6.y * MM).toFixed(1)} mm out`);
for (const [id, frog] of [['n55_5L', 5], ['n55_7L', 7], ['n55_10L', 10]]) {
  const e = end(id, 1), a = 2 * Math.atan(1 / (2 * frog)) * 180 / Math.PI;
  ok(near(e.h, a, 0.02) && near(e.x, TRACK_BY_ID[id].params.len, 0.01), `code 55 #${frog}: frog angle ${e.h.toFixed(2)}° (true #${frog} = ${a.toFixed(2)}°), both routes end ${TRACK_BY_ID[id].params.len}" along`);
}
const ring = (id) => 360 / TRACK_BY_ID[id].params.angle;
ok(['nk249', 'nk282', 'nk315', 'nk348'].every((id) => ring(id) === 8) && ring('nk381') === 12, 'Kato 45° curves close a circle in 8 pieces, R381-30° in 12');
ok(near(TRACK_BY_ID.nk315.params.r - TRACK_BY_ID.nk282.params.r, 33 / MM, 1e-3), 'Kato R282/R315 are 33 mm apart (double-track spacing)');

// ---- a Kato oval (R282 curves, 248/186 mm straights) with two #6 turnouts and a spur
function buildOval() {
  const P = newProject('N');
  P.name = 'N test oval';
  P.board.outline = [{ x: 0, y: 0 }, { x: 64, y: 0 }, { x: 64, y: 30 }, { x: 0, y: 30 }];
  let n = 0, pose = { x: 14, y: 3, h: 0 };
  const put = (cat, at = pose, props = {}) => {
    const t = TRACK_BY_ID[cat];
    const pc = { id: 't' + (++n).toString(36), cat, kind: t.kind, params: { ...t.params }, x: at.x, y: at.y, rot: norm(at.h), z: 0, grade: 0, level: 'L0', state: 0, props: { name: '', address: '', motor: '', ...props } };
    P.pieces.push(pc);
    return pc;
  };
  const go = (cat) => { const pc = put(cat); pose = toWorld(pc, routeEnd(buildGeometry(pc.kind, pc.params).routes[0])); return pc; };
  // bottom straight: turnout, 248, 248, turnout (trailing), so the siding is beside it
  const t1 = put('nk6L', pose, { name: 'T1' });
  const g1 = buildGeometry(t1.kind, t1.params);
  const div = toWorld(t1, routeEnd(g1.routes[1]));
  pose = toWorld(t1, routeEnd(g1.routes[0]));
  go('nk248'); go('nk248');
  const far = advance(pose, { s: TRACK_BY_ID.nk6R.params.len });
  const t2 = put('nk6R', { ...far, h: pose.h + 180 }, { name: 'T2' });
  pose = far;
  for (let i = 0; i < 4; i++) go('nk282');
  go('nk248'); go('nk248'); go('nk186'); go('nk186');
  for (let i = 0; i < 4; i++) go('nk282');
  const gap = Math.hypot(pose.x - t1.x, pose.y - t1.y);
  // the diverging legs end in short spurs with bumpers
  put('nbumper', div);
  return { P, gap, t1, t2 };
}
const { P, gap } = buildOval();
ok(gap < 0.01, `Kato oval closes exactly (gap ${gap.toFixed(4)}")`);
loadProject(P);
ok(SCALE.id === 'N', 'test oval is an N project');
const errs = runChecks().filter((i) => i.level === 'error');
ok(!errs.length, `design checks: no errors${errs.length ? ' – ' + errs.map((e) => e.msg).join('; ') : ''}`);
const tight = runChecks().filter((i) => /radius/.test(i.msg));
ok(!tight.length, 'R282 (11.1") passes the 9¾" N minimum radius');

// trains run at N speeds and stay on the track
clearTrains();
sim.autoThrow = true;
const mains = state.project.pieces.filter((p) => p.cat === 'nk248');
const a = addTrain({ pieceId: mains[2].id, consist: 'local', throttle: 40 });
ok(a && near(a.length, consistLength(a.vehicles), 1e-6) && a.length < 20, `N local train is ${a?.length.toFixed(1)}" long (HO: ~29")`);
let evs = [];
for (let i = 0; i < 30 * 30; i++) evs.push(...stepTrains(1 / 30));
ok(!evs.length, `30 s round the Kato oval, no derailment${evs.length ? ' – ' + evs.map((e) => e.ev.msg).join('; ') : ''}`);
ok(near(scaleMph(a.speed), 40, 1.5), `reaches 40 scale mph (${scaleMph(a.speed).toFixed(1)}) = ${a.speed.toFixed(2)} in/s in N`);
ok(a.odo > 100, `ran ${a.odo.toFixed(0)}" round the ${getCache().map.size}-part oval`);
ok(vehiclePoses(a).every((v) => v.x > 0 && v.x < 64 && v.y > 0 && v.y < 30), 'every car stays on the 64 × 30" board');

console.log(failed ? `\n${failed} N scale checks failed` : '\nAll N scale tests passed');
process.exit(failed ? 1 : 0);
