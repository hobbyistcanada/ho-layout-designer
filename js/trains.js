// Test-run simulator: several trains at once, each with its own consist, a throttle with
// momentum, forward/reverse, and automatic train stop (ATS) at red signals, bumpers, the end of
// the track, turnouts set against the train and trains ahead. Signals show live aspects from
// block occupancy (automatic block signalling).
//
// No three.js here: the 2D plan and the 3D view both draw from this state, and the Node tests
// drive it directly.
import { state, getCache } from './model.js';
import { poseAt, toWorld } from './geometry.js';
import { moveTrain, TURNOUT_KINDS } from './realism.js';
import { onScale } from './catalog.js';

// 1 scale mph = 17.6 in/s on the prototype = 17.6 / 87.1 in/s in HO (17.6 / 160 in N).
// Distances below are HO inches and shrink with the scale (SCALE.f), so a train brakes and
// accelerates the same in scale feet whatever the scale.
export let MPH = 17.6 / 87.1;
export const MAX_MPH = 80;
let ACCEL = 1.2; // in/s² of model speed (≈ 6 scale mph per second): heavy-train momentum
let BRAKE = 2.4; // in/s² service braking
let STOP_GAP = 0.8; // stop this far short of a red signal, bumper or train ahead
let COUPLER_GAP = 0.3; // ~2 ft between car bodies
let F = 1; // size of the scale relative to HO
let CLEAR_PT = 1.5; // turnout clearance point, in from the points
const APPROACH_MPH = 30; // speed limit after passing a yellow signal

// Rolling stock. len is model inches in the open project's scale; ho is the HO length (1:87.1).
export const VEHICLES = {
  loco: { name: 'Diesel locomotive (56 ft)', len: 7.7, ho: 7.7 },
  box: { name: 'Boxcar (50 ft)', len: 6.9, ho: 6.9 },
  hopper: { name: 'Covered hopper (50 ft)', len: 6.9, ho: 6.9 },
  tank: { name: 'Tank car (45 ft)', len: 6.2, ho: 6.2 },
  flat: { name: 'Flatcar (50 ft)', len: 6.9, ho: 6.9 },
  coach: { name: 'Passenger coach (85 ft)', len: 11.7, ho: 11.7 },
  caboose: { name: 'Caboose (36 ft)', len: 5.0, ho: 5.0 },
};
export const CONSISTS = [
  { id: 'freight', name: 'Freight: loco + 5 cars + caboose', v: ['loco', 'box', 'hopper', 'tank', 'box', 'flat', 'caboose'] },
  { id: 'pass', name: 'Passenger: loco + 3 coaches (85 ft)', v: ['loco', 'coach', 'coach', 'coach'] },
  { id: 'local', name: 'Local: loco + 3 cars', v: ['loco', 'box', 'tank', 'hopper'] },
  { id: 'light', name: 'Light engine', v: ['loco'] },
  { id: 'long', name: 'Long freight: 2 locos + 12 cars', v: ['loco', 'loco', 'box', 'hopper', 'hopper', 'tank', 'box', 'flat', 'box', 'hopper', 'tank', 'tank', 'box', 'caboose'] },
];
const COLORS = ['#c8102e', '#2b6cb0', '#2f855a', '#b7791f', '#6b46c1', '#c05621', '#2c7a7b'];

export const sim = { trains: [], autoThrow: false, explore: false, visits: new Map(), aspects: new Map(), redBy: new Map(), redTurnout: new Map(), changedTurnouts: false, nextId: 1, aspectClock: 0 };

onScale((S) => {
  const f = (F = S.f);
  for (const v of Object.values(VEHICLES)) v.len = +(v.ho * f).toFixed(3);
  MPH = 17.6 / S.scale;
  ACCEL = 1.2 * f; BRAKE = 2.4 * f; STOP_GAP = 0.8 * f; COUPLER_GAP = 0.3 * f; CLEAR_PT = 1.5 * f;
});

export const consistLength = (v) => v.reduce((t, k) => t + VEHICLES[k].len, 0) + COUPLER_GAP * Math.max(0, v.length - 1);
export const scaleMph = (ips) => ips / MPH;

// ---------- trail: the track a train stands on ----------
// t.head is a cursor {pieceId, route, d, dir} at the moving end of the train. t.head.trail lists
// the pieces from the rear of the train to the head, each with the point where the train entered it.
function spanExit(T, i, head) {
  if (i === T.length - 1) return head.d;
  const c = getCache().map.get(T[i].id);
  const L = c ? c.g.routes[T[i].route].len : 0;
  return T[i].dir > 0 ? L : 0;
}
// Point `x` inches behind the head, following the trail
function walkBack(t, x) {
  const T = t.head.trail;
  for (let i = T.length - 1; i >= 0; i--) {
    const e = spanExit(T, i, t.head);
    const L = Math.abs(e - T[i].d);
    if (x <= L || i === 0) return { i, id: T[i].id, route: T[i].route, dir: T[i].dir, d: e - T[i].dir * Math.min(x, L) };
    x -= L;
  }
  return null;
}
function trimTrail(t) {
  const T = t.head.trail;
  let total = 0;
  for (let i = T.length - 1; i >= 0; i--) {
    total += Math.abs(spanExit(T, i, t.head) - T[i].d);
    if (total > t.length + 1 && i > 0) { T.splice(0, i); return; }
  }
}
// Swap ends: the rear of the train becomes the moving end
function turnAround(t) {
  t.lined?.clear(); // routes lined ahead no longer apply once the train runs the other way
  const T = t.head.trail;
  const r = walkBack(t, t.length);
  const nt = [];
  for (let k = T.length - 1; k >= r.i; k--) nt.push({ id: T[k].id, route: T[k].route, dir: -T[k].dir, d: spanExit(T, k, t.head) });
  t.head = { pieceId: r.id, route: r.route, d: r.d, dir: -r.dir, curv: null, straight: Infinity, trail: nt };
  t.flipped = !t.flipped;
}

// World pose at a track position, from the connection cache (fast: no geometry rebuild)
export function trackPose(id, route, d) {
  const c = getCache().map.get(id);
  if (!c) return null;
  const r = c.g.routes[route];
  const lp = poseAt(r, Math.max(0, Math.min(r.len, d)));
  const w = toWorld(c.pc, lp);
  return { x: w.x, y: w.y, h: w.h, z: c.pc.z + (c.pc.grade / 100) * d };
}

// ---------- creating trains ----------
// Put a train on the track with its head at (pieceId, route, d), facing the way the route runs.
// If there's no room behind it (bumper or end of track), it is pushed forward until it fits.
export function addTrain({ pieceId, route = 0, d = 0, consist = 'freight', throttle = 0 } = {}) {
  const C = getCache();
  let c = C.map.get(pieceId);
  if (!c) c = [...C.map.values()].find((q) => q.pc.kind !== 'turntable');
  if (!c) return null;
  const pc = c.pc;
  if (route >= c.g.routes.length) route = 0;
  if (TURNOUT_KINDS.includes(pc.kind)) route = pc.state || 0;
  const def = CONSISTS.find((k) => k.id === consist) || CONSISTS[0];
  const t = {
    id: sim.nextId, name: `Train ${sim.nextId}`, color: COLORS[(sim.nextId - 1) % COLORS.length], consist: def.id,
    vehicles: def.v.slice(), length: consistLength(def.v), flipped: false,
    speed: 0, throttle, reverse: false, halted: null, status: 'Stopped', wait: null,
  };
  sim.nextId++;
  // lay the train out backwards from the head, then turn it round so it faces forward
  d = Math.max(0, Math.min(c.g.routes[route].len, d));
  t.head = { pieceId: pc.id, route, d, dir: -1, curv: null, straight: Infinity, trail: [{ id: pc.id, route, dir: -1, d }] };
  let laid = 0;
  while (laid < t.length) {
    const ev = moveTrain(t.head, Math.min(0.5, t.length - laid), { geomOnly: true, probe: true });
    if (ev && (ev.kind === 'end' || ev.kind === 'open')) { if (ev.kind === 'end') t.head.dir *= -1; break; }
    laid += 0.5;
  }
  turnAround(t);
  t.flipped = false;
  if (laid < t.length) { // pull forward so the whole train is on the track
    let more = t.length - laid;
    while (more > 0) {
      const ev = moveTrain(t.head, Math.min(0.5, more), { geomOnly: true, probe: true });
      if (ev && (ev.kind === 'end' || ev.kind === 'open')) { if (ev.kind === 'end') t.head.dir *= -1; break; }
      more -= 0.5;
    }
  }
  trimTrail(t);
  t.head.curv = null; t.head.straight = Infinity;
  sim.trains.push(t);
  updateAspects();
  return t;
}
// Does train t stand on track another train already occupies?
export function overlapsOther(t) {
  const occ = occupancy(t);
  for (let x = 0; x <= t.length + 1e-6; x += 0.5) {
    const p = walkBack(t, x);
    if (p && occupiedAt(occ, p.id, p.route, p.d)) return true;
  }
  return false;
}
export function removeTrain(t) { sim.trains = sim.trains.filter((x) => x !== t); updateAspects(); }
export function clearTrains() { sim.trains = []; sim.aspects.clear(); sim.redBy.clear(); sim.visits.clear(); sim.nextId = 1; }
export function setThrottle(t, mph) { t.throttle = Math.max(0, Math.min(MAX_MPH, mph)); if (t.halted?.kind === 'end') t.halted = null; }
export function setReverse(t, rev) { t.reverse = !!rev; }
export function emergencyStop(t) { t.throttle = 0; t.speed = 0; }

// ---------- occupancy ----------
// Every train as points along its length: {id, route, d, x, y}
function occupancy(except) {
  const out = [];
  for (const t of sim.trains) {
    if (t === except) continue;
    for (let x = 0; x <= t.length + 1e-6; x += 0.5) {
      const p = walkBack(t, x);
      if (!p) continue;
      const w = trackPose(p.id, p.route, p.d);
      if (w) out.push({ train: t, id: p.id, route: p.route, d: p.d, x: w.x, y: w.y, z: w.z });
    }
  }
  return out;
}
function occupiedAt(occ, id, route, d) {
  let w = null;
  for (const o of occ) {
    if (o.id !== id) continue;
    if (o.route === route) { if (Math.abs(o.d - d) < 0.6 * F) return o.train; continue; }
    // other route of a turnout or crossing: conflicts where the routes meet
    w = w || trackPose(id, route, d);
    if (w && Math.hypot(o.x - w.x, o.y - w.y) < 1.2 * F) return o.train;
  }
  return null;
}

// ---------- signals ----------
// A signal's lights face the trains it governs: a signal facing the way the route runs (not
// flipped) controls trains moving against it (dir −1); "Face other way" controls dir +1.
function signalList() {
  const out = [];
  for (const dv of state.project.devices) {
    if (!(dv.type.startsWith('signal') || dv.type === 'dwarf') || !dv.pieceId) continue;
    out.push({ dev: dv, id: dv.pieceId, route: dv.route || 0, d: dv.d || 0, gdir: dv.flip ? 1 : -1 });
  }
  return out;
}
// Signals passed when moving from d0 to d1 on (id, route) in direction dir
function signalsBetween(sigs, id, route, dir, d0, d1) {
  const lo = Math.min(d0, d1), hi = Math.max(d0, d1);
  return sigs.filter((s) => s.id === id && s.route === route && s.gdir === dir && s.d > lo + 1e-6 && s.d <= hi + 1e-6);
}
export const governs = (dv) => (dv.flip ? 1 : -1);

// Automatic block signalling: red when the block up to the next signal is occupied, a turnout
// in it is set against the train or the track ends without a bumper; yellow when the next
// signal is red or the block ends at a bumper; otherwise green. Two-aspect and dwarf signals
// show green for yellow.
export function updateAspects() {
  sim.aspects.clear(); sim.redBy.clear(); sim.redTurnout.clear();
  if (!sim.trains.length) return;
  const sigs = signalList();
  const occ = occupancy(null);
  const res = new Map();
  for (const s of sigs) {
    const p = { pieceId: s.id, route: s.route, d: s.d, dir: s.gdir, curv: null, straight: Infinity };
    let red = false, approach = false, next = null, by = null;
    for (let run = 0; run < 1200; run += 0.5) {
      const from = { id: p.pieceId, route: p.route, d: p.d };
      const ev = moveTrain(p, 0.5, { geomOnly: true, probe: true });
      if (from.id === p.pieceId) {
        const hit = signalsBetween(sigs, p.pieceId, p.route, p.dir, from.d, p.d).filter((q) => q !== s);
        if (hit.length) { next = hit[0]; break; }
      } else {
        // crossed into a new piece: check its first part
        const hit = signalsBetween(sigs, p.pieceId, p.route, p.dir, p.dir > 0 ? -1 : 1e9, p.d).filter((q) => q !== s);
        if (hit.length) { next = hit[0]; break; }
      }
      const o = occupiedAt(occ, p.pieceId, p.route, p.d);
      if (o) { red = true; by = o; break; }
      if (ev?.kind === 'against') { red = true; sim.redTurnout.set(s.dev.id, { id: ev.id, route: ev.route }); break; }
      if (ev?.kind === 'open') { red = true; break; }
      if (ev?.kind === 'end') { approach = true; break; }
    }
    res.set(s.dev.id, { red, approach, next });
    if (by) sim.redBy.set(s.dev.id, by);
  }
  for (const s of sigs) {
    const r = res.get(s.dev.id);
    let a = r.red ? 'Red' : r.approach || (r.next && res.get(r.next.dev.id)?.red) ? 'Yellow' : 'Green';
    if (a === 'Yellow' && (s.dev.props.heads || 3) < 3) a = 'Green';
    sim.aspects.set(s.dev.id, a);
  }
}
export const liveAspect = (dv) => sim.aspects.get(dv.id) || null;

// ---------- look-ahead (automatic train stop) ----------
// How far the train can go before it must stop, and why.
function lookAhead(t, maxDist, occ, sigs) {
  const p = { pieceId: t.head.pieceId, route: t.head.route, d: t.head.d, dir: t.head.dir, curv: null, straight: Infinity };
  let cap = null;
  for (let run = 0; run < maxDist; run += 0.5) {
    const from = { id: p.pieceId, d: p.d };
    const ev = moveTrain(p, 0.5, { geomOnly: true, probe: true });
    const passed = from.id === p.pieceId
      ? signalsBetween(sigs, p.pieceId, p.route, p.dir, from.d, p.d)
      : signalsBetween(sigs, p.pieceId, p.route, p.dir, p.dir > 0 ? -1 : 1e9, p.d);
    for (const s of passed) {
      const a = sim.aspects.get(s.dev.id);
      if (a === 'Red' && sim.redBy.get(s.dev.id) === t) continue; // only this train is in the block (a loop with one signal)
      // red only because a turnout in the block is set against the train: with auto-throw the
      // dispatcher lines it (if no train is on it) and the signal clears
      const tw = a === 'Red' && (sim.autoThrow || sim.explore) && sim.redTurnout.get(s.dev.id);
      const tpc = tw && getCache().map.get(tw.id)?.pc;
      if (tpc && !occ.some((o) => o.id === tpc.id) && !t.head.trail.some((sp) => sp.id === tpc.id)) {
        tpc.state = tw.route; sim.changedTurnouts = true; updateAspects();
        return lookAhead(t, maxDist, occ, sigs);
      }
      if (a === 'Red') return { stopAt: run, why: `Waiting at red signal ${s.dev.props.name || ''}`.trim(), cap };
      if (a === 'Yellow' && cap == null) cap = APPROACH_MPH * MPH;
    }
    // Explore all routes: just before the train reaches the points of a turnout, set it to the
    // next route in turn, so over a run every branch and siding gets visited. Never under a train.
    if (sim.explore && from.id !== p.pieceId && p.dir > 0 && p.d < 1) {
      const c = getCache().map.get(p.pieceId), pc = c?.pc;
      if (pc && TURNOUT_KINDS.includes(pc.kind) && !(t.lined ||= new Map()).has(pc.id)) {
        t.lined.set(pc.id, 'pending');
        const free = !occ.some((o) => o.id === pc.id) && !t.head.trail.some((sp) => sp.id === pc.id);
        if (free) {
          const n = c.g.routes.length, last = sim.visits.has(pc.id) ? sim.visits.get(pc.id) : (pc.state || 0);
          const next = (last + 1) % n;
          sim.visits.set(pc.id, next);
          if ((pc.state || 0) !== next) { pc.state = next; sim.changedTurnouts = true; updateAspects(); return lookAhead(t, maxDist, occ, sigs); }
        }
      }
    }
    const other = occupiedAt(occ, p.pieceId, p.route, p.d);
    if (other) return { stopAt: run, why: `Waiting: ${other.name} ahead`, cap };
    if (ev?.kind === 'end') return { stopAt: run + 0.5, why: 'Stopped at the bumper', cap, end: true };
    if (ev?.kind === 'open') return { stopAt: run + 0.5, why: 'Stopped: the track ends here (no bumper)', cap, end: true };
    if (ev?.kind === 'against') {
      const pc = getCache().map.get(ev.id)?.pc;
      if ((sim.autoThrow || sim.explore) && pc && !occupiedAt(occ, pc.id, pc.state || 0, 0) && !occ.some((o) => o.id === pc.id)) {
        pc.state = ev.route; sim.changedTurnouts = true; updateAspects();
        continue;
      }
      return { stopAt: run, why: `Waiting: turnout ${pc?.props?.name || ''} is set against the train – throw it`.replace('  ', ' '), cap, turnout: ev.id };
    }
  }
  return { stopAt: null, cap };
}

// ---------- stepping ----------
// Advance every train by dt seconds. Returns events that halted a train (derailments etc.).
export function stepTrains(dt) {
  const events = [];
  if (!sim.trains.length) return events;
  sim.aspectClock -= dt;
  if (sim.aspectClock <= 0) { updateAspects(); sim.aspectClock = 0.15; }
  const sigs = signalList();
  for (const t of sim.trains) {
    if (t.halted && t.halted.kind !== 'end') continue;
    const occ = occupancy(t);
    const wantTurn = t.reverse !== t.flipped;
    let target = wantTurn ? 0 : t.throttle * MPH;
    t.wait = null;
    if (target > 0 || t.speed > 0) {
      const v = Math.max(t.speed, target);
      const look = lookAhead(t, (v * v) / (2 * BRAKE) + STOP_GAP + v * dt + 1, occ, sigs);
      if (look.cap != null) target = Math.min(target, look.cap);
      if (look.stopAt != null) {
        const room = look.stopAt - STOP_GAP;
        const allow = room > 0 ? Math.sqrt(2 * BRAKE * room) : 0;
        if (allow < target) { target = allow < 0.08 ? 0 : allow; t.wait = look.why; }
      }
      // Explore all routes: at a bumper or the end of the track, pause, then back out
      if (sim.explore && look.end && t.speed < 0.02 && target === 0) {
        t.dwell = (t.dwell || 0) + dt;
        if (t.dwell > 1.5) { t.dwell = 0; t.reverse = !t.reverse; t.wait = 'Exploring: backing out of the siding'; }
      } else t.dwell = 0;
    }
    if (t.speed < target) t.speed = Math.min(target, t.speed + ACCEL * dt);
    else t.speed = Math.max(target, t.speed - BRAKE * dt);
    if (t.speed < 0.02 && target === 0) t.speed = 0;
    if (wantTurn && t.speed === 0) { turnAround(t); t.halted = null; }
    if (t.speed > 0) {
      const ev = moveTrain(t.head, t.speed * dt);
      t.odo = (t.odo || 0) + t.speed * dt;
      trimTrail(t);
      if (sim.explore) exploreProgress(t);
      if (t.lined) for (const [id, st] of t.lined) { // forget a lined turnout once the whole train has passed it
        const on = t.head.trail.some((sp) => sp.id === id);
        if (on) t.lined.set(id, 'on'); else if (st === 'on') t.lined.delete(id);
      }
      if (ev?.kind === 'end' && sim.explore) { t.speed = 0; t.reverse = !t.reverse; } // reached the bumper (a slow frame): back out
      else if (ev?.kind === 'end') { t.head.dir *= -1; t.speed = 0; t.throttle = 0; t.halted = ev; }
      else if (ev) { halt(t, ev); events.push({ train: t, ev }); }
      else {
        const other = occupiedAt(occ, t.head.pieceId, t.head.route, t.head.d);
        if (other) {
          const w = trackPose(t.head.pieceId, t.head.route, t.head.d);
          const ev2 = { kind: 'derail', msg: `${t.name} collided with ${other.name}`, at: w, id: t.head.pieceId };
          halt(t, ev2); halt(other, ev2); events.push({ train: t, ev: ev2 });
        }
      }
    }
    t.status = t.halted && t.halted.kind !== 'end' ? (t.halted.kind === 'derail' ? 'Derailed: ' : 'Stopped: ') + t.halted.msg
      : t.wait ? t.wait
      : t.halted?.kind === 'end' ? t.halted.msg
      : t.speed > 0 ? `${Math.round(scaleMph(t.speed))} mph ${t.flipped ? 'reverse' : 'forward'}`
      : 'Stopped';
  }
  return events;
}
// Explore all routes: if the train has run the length of all the track without finding a piece
// or turnout route it hasn't been on, everything ahead in this direction is done; turn round so
// sidings and turnouts that face the other way get visited too.
function exploreProgress(t) {
  const key = t.head.pieceId + ':' + t.head.route;
  t.toured ||= new Set();
  if (!t.toured.has(key)) { t.toured.add(key); t.lastNew = t.odo; return; }
  const C = getCache();
  if (!C.totalLen) {
    C.totalLen = 0; C.branches = false;
    for (const c of C.map.values()) { C.totalLen += c.g.routes[0]?.len || 0; if (TURNOUT_KINDS.includes(c.pc.kind)) C.branches = true; }
  }
  if (!C.branches) return; // a plain loop: nothing more to find
  if (t.odo - (t.lastNew ?? 0) > C.totalLen + 2 * t.length && t.reverse === t.flipped) {
    t.lastNew = t.odo; t.reverse = !t.reverse; t.wait = 'Exploring: turning round to try the other direction';
  }
}
function halt(t, ev) { t.halted = ev; t.speed = 0; t.throttle = 0; }
export function clearHalt(t) { t.halted = null; }

// ---------- poses for drawing ----------
// Each vehicle: {type, len, x, y, z, h, lead} with h the heading towards the train's front
// (vehicles[0] end), so a locomotive always faces forward.
export function vehiclePoses(t) {
  const out = [];
  const list = t.flipped ? t.vehicles.slice().reverse() : t.vehicles;
  let x = 0;
  list.forEach((type, k) => {
    const len = VEHICLES[type].len;
    const a = walkBack(t, x), b = walkBack(t, x + len);
    const pa = a && trackPose(a.id, a.route, a.d), pb = b && trackPose(b.id, b.route, b.d);
    if (pa && pb) {
      const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2, mz = (pa.z + pb.z) / 2;
      let h = Math.atan2(pa.y - pb.y, pa.x - pb.x) * 180 / Math.PI; // rear -> moving end
      const pitch = Math.atan2(pa.z - pb.z, Math.hypot(pa.x - pb.x, pa.y - pb.y));
      if (t.flipped) h += 180;
      out.push({ type, len, x: mx, y: my, z: mz, h, pitch: t.flipped ? -pitch : pitch, index: t.flipped ? list.length - 1 - k : k });
    }
    x += len + COUPLER_GAP;
  });
  return out.sort((p, q) => p.index - q.index);
}
// Cab-ride camera: at the front of the moving end
export function cabPose(t) {
  const p = trackPose(t.head.pieceId, t.head.route, t.head.d);
  if (!p) return null;
  return { ...p, h: p.h + (t.head.dir < 0 ? 180 : 0) };
}

// ---------- siding lengths ----------
// Runs of plain track between turnouts or ending at a bumper, with how many 50 ft cars fit
// behind one locomotive (clearance points ~1.5" in from each turnout).
export function sidings() {
  const C = getCache();
  const isSwitch = (pc) => TURNOUT_KINDS.includes(pc.kind) || pc.kind === 'crossing' || pc.kind === 'turntable';
  const seen = new Set(), out = [];
  for (const c of C.map.values()) {
    if (!TURNOUT_KINDS.includes(c.pc.kind)) continue;
    c.eps.forEach((e, i) => {
      const link = c.links[i];
      if (!link) return;
      let len = 0, cur = C.map.get(link.id), ep = link.ep, path = [];
      let endKind = null, endPc = null;
      for (let guard = 0; guard < 500; guard++) {
        if (!cur) { endKind = 'open'; break; }
        if (isSwitch(cur.pc)) { endKind = 'turnout'; endPc = cur.pc; break; }
        if (path.includes(cur.pc.id)) { endKind = 'loop'; break; }
        path.push(cur.pc.id);
        len += cur.g.routes[0].len;
        if (cur.pc.kind === 'bumper') { endKind = 'bumper'; break; }
        const other = cur.eps.findIndex((_, k) => k !== ep);
        if (other < 0) { endKind = 'bumper'; break; }
        const nl = cur.links[other];
        if (!nl) { endKind = 'open'; break; }
        ep = nl.ep; cur = C.map.get(nl.id);
      }
      if (!path.length || endKind === 'loop' || endKind === 'open') return;
      const key = [c.pc.id, endPc?.id || path[path.length - 1]].sort().join('|') + '|' + path.slice().sort().join(',');
      if (seen.has(key)) return;
      seen.add(key);
      // trains can't go past the fouling points at the turnout ends
      const usable = Math.max(0, len - CLEAR_PT - (endKind === 'turnout' ? CLEAR_PT : CLEAR_PT / 3));
      const cars = Math.max(0, Math.floor((usable - VEHICLES.loco.len + COUPLER_GAP) / (VEHICLES.box.len + COUPLER_GAP)));
      const nm = (pc) => pc.props?.name || pc.id;
      out.push({ from: nm(c.pc), to: endKind === 'turnout' ? nm(endPc) : 'bumper', type: endKind === 'bumper' ? 'Spur' : 'Between turnouts', length: len, usable, cars, pieces: path });
    });
  }
  return out.sort((a, b) => b.length - a.length);
}
