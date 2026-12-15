// Run: node tests/trains.test.mjs
// Test-run simulator: throttle and momentum, reverse, bumper stops, several trains without
// collisions, signals following block occupancy, and every sample running for a while.
import { SAMPLES } from '../js/samples.js';
import { state, loadProject, getCache } from '../js/model.js';
import { sim, addTrain, stepTrains, setThrottle, setReverse, clearTrains, vehiclePoses, scaleMph, sidings, MPH } from '../js/trains.js';

let failed = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) failed++; };
const run = (secs, dt = 1 / 30) => { const evs = []; for (let i = 0; i < secs / dt; i++) evs.push(...stepTrains(dt)); return evs; };
const headPos = (t) => vehiclePoses(t)[0];

// ---- every sample: two trains running both ways for a while, nothing derails or collides
for (const S of SAMPLES) {
  loadProject(S.build()); clearTrains();
  sim.autoThrow = true;
  const P = state.project;
  const mains = P.pieces.filter((p) => p.kind === 'straight' || p.kind === 'curve');
  const a = addTrain({ pieceId: mains[0].id, consist: 'freight', throttle: 45 });
  const b = addTrain({ pieceId: mains[Math.floor(mains.length / 2)].id, consist: 'pass', throttle: 35 });
  const evs = run(60);
  console.log(`  ${a.name}: ${(a.odo || 0).toFixed(0)}" run, ${a.status} · ${b.name}: ${(b.odo || 0).toFixed(0)}" run, ${b.status}`);
  ok([a, b].some((t) => t.odo > 100), `${S.name}: trains actually run`);
  ok(!evs.length, `${S.name}: 2 trains for 60 s, no derailment or collision${evs.length ? ' – ' + evs.map((e) => e.ev.msg).join('; ') : ''}`);
  ok([a, b].every((t) => vehiclePoses(t).length === t.vehicles.length), `${S.name}: every car has a position on the track`);
  sim.autoThrow = false;
}

// ---- starter oval: throttle, momentum, reverse
loadProject(SAMPLES[0].build()); clearTrains();
const P = state.project;
const start = P.pieces.find((p) => p.kind === 'straight');
const t = addTrain({ pieceId: start.id, consist: 'local' });
ok(t && vehiclePoses(t).length === 4, 'train placed with loco + 3 cars strung out behind it');
const p0 = headPos(t);
const span = Math.hypot(p0.x - vehiclePoses(t)[3].x, p0.y - vehiclePoses(t)[3].y);
ok(span > 15 && span < t.length + 1, `cars are spread along the track (${span.toFixed(1)}" from loco to last car)`);
setThrottle(t, 40); run(1);
ok(t.speed > 0 && t.speed < 40 * MPH, `momentum: after 1 s the train is still accelerating (${scaleMph(t.speed).toFixed(0)} mph)`);
run(10);
ok(Math.abs(scaleMph(t.speed) - 40) < 1 || t.wait, `reaches the throttle setting (${scaleMph(t.speed).toFixed(0)} mph${t.wait ? ', ' + t.wait : ''})`);
const before = headPos(t);
setReverse(t, true); run(12);
ok(t.flipped, 'reverse: the train stops, then runs the other way');
const locoNow = headPos(t);
ok(Math.hypot(locoNow.x - before.x, locoNow.y - before.y) > 0.5, 'the train has moved backwards');

// ---- bumper: a spur ending in a bumper, the train stops short of it instead of derailing
loadProject(SAMPLES.find((s) => /spiral/i.test(s.name)).build()); clearTrains();
const bumper = state.project.pieces.find((p) => p.kind === 'bumper');
ok(!!bumper, 'spiral sample has a bumper to test against');
if (bumper) {
  // start on the piece joined to the bumper, heading towards it
  const c = getCache().map.get(bumper.id);
  const nb = c.links.find(Boolean);
  const t2 = addTrain({ pieceId: nb.id, consist: 'light', throttle: 30 });
  let evs = run(20);
  if (!t2.wait && !t2.halted) { setReverse(t2, true); evs = run(40); }
  ok(!evs.length && (t2.speed === 0), `light engine stops at the bumper without derailing (${t2.status})`);
}

// ---- two trains on one track: the second waits behind the first
loadProject(SAMPLES[0].build()); clearTrains();
const loop = P.pieces.filter((p) => p.kind === 'straight' || p.kind === 'curve');
const lead = addTrain({ pieceId: loop[3].id, consist: 'light', throttle: 0 });
const follower = addTrain({ pieceId: loop[0].id, consist: 'local', throttle: 50 });
const evs2 = run(40);
ok(!evs2.length, 'following train does not run into the stopped train ahead');
ok(/ahead|red signal/.test(follower.status) || follower.speed === 0 || follower.wait, `follower waits: "${follower.status}"`);

// ---- signals follow occupancy
const fig8 = SAMPLES.find((s) => /figure/i.test(s.name)) || SAMPLES[1];
loadProject(fig8.build()); clearTrains();
const sigs = state.project.devices.filter((d) => d.type.startsWith('signal'));
if (sigs.length) {
  const sg = sigs[0];
  addTrain({ pieceId: sg.pieceId, d: sg.d, consist: 'freight' });
  run(0.2);
  const aspects = sigs.map((d) => sim.aspects.get(d.id));
  ok(aspects.every(Boolean), `every signal has a live aspect (${aspects.join(', ')})`);
  ok(aspects.includes('Red'), 'a signal protecting the occupied block shows red');
}

// ---- siding lengths
loadProject(SAMPLES.find((s) => /spiral/i.test(s.name)).build());
const sd = sidings();
ok(sd.length > 3, `siding table lists ${sd.length} runs (longest ${sd[0]?.length.toFixed(0)}", ${sd[0]?.cars} cars)`);
ok(sd.every((s) => s.usable <= s.length && s.cars >= 0), 'usable lengths never exceed the run length');

console.log(failed ? `\n${failed} failed` : '\nAll train tests passed');
process.exit(failed ? 1 : 0);
