// Run: node tests/explore.test.mjs
// "Explore all routes": a train switches every turnout it meets in turn, backs out of dead-end
// sidings, and over a few minutes covers far more of each sample than with the turnouts left
// alone, without derailing. Turnouts are never thrown under a train.
import { SAMPLES } from '../js/samples.js';
import { state, loadProject, getCache } from '../js/model.js';
import { sim, addTrain, stepTrains, clearTrains } from '../js/trains.js';
import { TURNOUT_KINDS } from '../js/realism.js';

let failed = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) failed++; };

function tour(S, explore, secs = 600) {
  loadProject(S.build()); clearTrains();
  sim.explore = explore; sim.autoThrow = true;
  const P = state.project;
  const start = P.pieces.find((p) => p.kind === 'straight' && p.level === P.pieces[0].level) || P.pieces[0];
  const t = addTrain({ pieceId: start.id, consist: 'local', throttle: 50 });
  const seen = new Set(), turnouts = P.pieces.filter((p) => TURNOUT_KINDS.includes(p.kind));
  const routesSeen = new Set(); const events = []; let underTrain = 0;
  for (let i = 0; i < secs * 30; i++) {
    const before = new Map(turnouts.map((p) => [p.id, p.state || 0]));
    events.push(...stepTrains(1 / 30));
    for (const p of turnouts) if ((p.state || 0) !== before.get(p.id) && t.head.trail.slice(0, -1).some((sp) => sp.id === p.id)) underTrain++;
    for (const sp of t.head.trail) { seen.add(sp.id); if (TURNOUT_KINDS.includes(getCache().map.get(sp.id)?.pc.kind)) routesSeen.add(sp.id + ':' + sp.route); }
  }
  sim.explore = false; sim.autoThrow = false;
  return { t, seen, routesSeen, turnouts, events, underTrain, total: P.pieces.filter((p) => p.kind !== 'turntable').length };
}

for (const S of SAMPLES) {
  const plain = tour(S, false), ex = tour(S, true);
  const pc = (r) => Math.round((100 * r.seen.size) / r.total);
  console.log(`  ${S.name}: track covered ${pc(plain)}% → ${pc(ex)}% · turnout routes ${plain.routesSeen.size} → ${ex.routesSeen.size} of ${ex.turnouts.reduce((n, p) => n + getCache().map.get(p.id).g.routes.length, 0)} · ${ex.t.status}`);
  ok(!ex.events.length, `${S.name}: exploring, no derailment or collision${ex.events.length ? ' – ' + ex.events.map((e) => e.ev.msg).join('; ') : ''}`);
  ok(!ex.underTrain, `${S.name}: no turnout thrown under the train`);
  ok(pc(ex) >= 80, `${S.name}: exploring covers most of the track in 10 minutes (${pc(ex)}%)`);
  ok(ex.seen.size >= plain.seen.size && (ex.turnouts.length === 0 || ex.routesSeen.size > plain.routesSeen.size || ex.routesSeen.size === 2 * ex.turnouts.length), `${S.name}: exploring reaches more routes than leaving the turnouts alone`);
}
console.log(failed ? `\n${failed} explore checks failed` : '\nAll explore tests passed');
process.exit(failed ? 1 : 0);
