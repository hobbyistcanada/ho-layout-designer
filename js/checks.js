// Design-rule checks: radius, grade, vertical clearance, overlaps, board edge, open ends.
import { state, getCache } from './model.js';
import { pointInPoly, segIntersect } from './geometry.js';
import { TRACK_BY_ID, SCALE } from './catalog.js';
import { realismIssues, neededHeadroom, settings as realSettings } from './realism.js';

export function runChecks() {
  const P = state.project, S = P.settings;
  const issues = [];
  const C = getCache();
  const add = (level, msg, at, id) => issues.push({ level, msg, at, id });

  for (const c of C.map.values()) {
    const pc = c.pc, name = TRACK_BY_ID[pc.cat]?.name || pc.kind;
    const mid = c.samples[0][Math.floor(c.samples[0].length / 2)];
    // radius
    const radii = c.g.routes.flatMap((r) => r.segs.filter((s) => s.r).map((s) => s.r));
    const minR = Math.min(...radii, Infinity);
    if (minR < S.minRadius) add('warn', `${name}: radius ${minR}" is below your minimum ${S.minRadius}"`, mid, pc.id);
    // grade
    if (Math.abs(pc.grade) > S.maxGrade) add('warn', `${name}: grade ${Math.abs(pc.grade).toFixed(1)}% exceeds max ${S.maxGrade}%`, mid, pc.id);
    // board edge
    if (P.board.outline.length > 2) {
      const off = c.samples.some((arr) => arr.some((s) => !pointInPoly(s, P.board.outline)));
      if (off) add('error', `${name} runs off the benchwork`, mid, pc.id);
    }
    // turnout addressing
    if ((pc.kind === 'turnout' || pc.kind === 'wye' || pc.kind === 'curvedTurnout') && !pc.props?.address)
      add('info', `${name} has no control address / pin assigned`, mid, pc.id);
    // open ends
    c.eps.forEach((e, i) => {
      if (!c.links[i] && pc.kind !== 'bumper' && pc.kind !== 'turntable') add('info', 'Open track end (add a bumper or connect it)', e, pc.id);
    });
  }

  // Crossings between different pieces: clearance / overlap
  const segs = [];
  for (const c of C.map.values()) {
    if (c.pc.kind === 'turntable') continue;
    c.samples.forEach((arr) => {
      for (let i = 0; i < arr.length - 1; i += 2) {
        const b = arr[Math.min(i + 2, arr.length - 1)];
        segs.push({ a: arr[i], b, id: c.pc.id, links: c.links });
      }
    });
  }
  const neighbours = (id) => {
    const c = C.map.get(id);
    return new Set([id, ...c.links.filter(Boolean).map((l) => l.id)]);
  };
  const seen = new Set();
  // grid hash
  const cell = 6, grid = new Map();
  segs.forEach((s, i) => {
    const x0 = Math.floor(Math.min(s.a.x, s.b.x) / cell), x1 = Math.floor(Math.max(s.a.x, s.b.x) / cell);
    const y0 = Math.floor(Math.min(s.a.y, s.b.y) / cell), y1 = Math.floor(Math.max(s.a.y, s.b.y) / cell);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const k = x + ',' + y; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i);
    }
  });
  for (const list of grid.values()) {
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const A = segs[list[a]], B = segs[list[b]];
      if (A.id === B.id) continue;
      const pairKey = A.id < B.id ? A.id + '|' + B.id : B.id + '|' + A.id;
      if (seen.has(pairKey)) continue;
      if (neighbours(A.id).has(B.id)) continue;
      const hit = segIntersect(A.a, A.b, B.a, B.b);
      if (!hit) continue;
      seen.add(pairKey);
      const za = A.a.z + (A.b.z - A.a.z) * hit.t, zb = B.a.z + (B.b.z - B.a.z) * hit.u;
      const dz = Math.abs(za - zb);
      if (dz < 0.3) add('error', 'Tracks overlap at the same height (use a crossing or turnout)', hit, A.id);
      else if (dz < neededHeadroom(realSettings())) continue; // reported by the realism checks (train would hit)
      else if (dz < S.clearance) add('warn', `Vertical clearance only ${dz.toFixed(2)}" where tracks cross (need ${S.clearance}")`, hit, za > zb ? A.id : B.id);
    }
  }

  // physics / civil-engineering realism (clearances, curve drag, kinks, S-curves, structures …)
  for (const i of realismIssues()) issues.push(i);

  // reverse loops (track that turns a train back on itself shorts the rails under DCC/DC)
  for (const i of reverseLoopIssues()) issues.push(i);

  // Devices not attached
  for (const d of P.devices) if (!d.pieceId) add('info', `${d.props?.name || d.type} is not on a track`, d, d.id);

  const order = { error: 0, warn: 1, info: 2 };
  issues.sort((a, b) => order[a.level] - order[b.level]);
  return issues;
}

// Bill of materials
export function billOfMaterials() {
  const P = state.project;
  const rows = new Map();
  let flexLen = 0;
  const inc = (k, n = 1) => rows.set(k, (rows.get(k) || 0) + n);
  for (const pc of P.pieces) {
    const cat = TRACK_BY_ID[pc.cat];
    const same = cat && JSON.stringify(cat.params) === JSON.stringify(pc.params);
    if (cat && same && !cat.flex) inc(`Track: ${cat.name}`);
    else if (pc.kind === 'straight') flexLen += pc.params.len;
    else if (pc.kind === 'curve') flexLen += (Math.abs(pc.params.angle) * Math.PI / 180) * pc.params.r;
    else inc(`Track: ${cat ? cat.name : pc.kind} (modified)`);
  }
  const flexPiece = SCALE.id === 'N' ? 30 : 36; // N flex comes in 30" lengths (Atlas, Peco), HO in 36"
  if (flexLen > 0) inc(`Flex track ${flexPiece}" sections (total ${flexLen.toFixed(1)}" incl. 10% waste)`, Math.ceil((flexLen * 1.1) / flexPiece));
  for (const d of P.devices) inc(`Device: ${d.name}`);
  for (const s of P.scenery) inc(`Scenery: ${s.name}`);
  const joiners = P.pieces.reduce((t, pc) => t + getCache().map.get(pc.id).eps.length, 0);
  if (joiners) inc('Rail joiners (pairs, approx.)', Math.ceil(joiners / 2));
  return [...rows.entries()].map(([item, qty]) => ({ item, qty }));
}

export function controlSchedule() {
  const P = state.project;
  const rows = [];
  for (const pc of P.pieces) {
    if (['turnout', 'wye', 'curvedTurnout'].includes(pc.kind))
      rows.push({ id: pc.id, type: 'Turnout', name: pc.props.name || TRACK_BY_ID[pc.cat]?.name, address: pc.props.address || '', detail: pc.props.motor || '', level: pc.level });
  }
  for (const d of P.devices)
    rows.push({ id: d.id, type: d.name, name: d.props.name || '', address: d.props.address || '', detail: Object.entries(d.props).filter(([k]) => !['name', 'address', 'notes'].includes(k)).map(([k, v]) => `${k}=${v}`).join('; '), level: P.pieces.find((p) => p.id === d.pieceId)?.level || '' });
  return rows;
}

export function toCSV(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}

// Reverse loops: give every piece a rail orientation (which rail is "left" running s→e). Joining
// an e-end to an s-end keeps it, joining like ends flips it. A loop of joints that needs a piece
// to be both ways round is a reversing section: the rails would short where it closes.
// Insulated gaps in both rails (Control tab) split a piece; if the gaps break every such loop
// the reversing section is isolated and only needs an auto-reverser.
function polarityConflicts(useGaps) {
  const C = getCache(), P = state.project;
  const gapped = new Set();
  if (useGaps) for (const d of P.devices) if (d.type === 'gap' && d.pieceId && (d.props?.rails || 'Both') === 'Both') gapped.add(d.pieceId);
  const parent = new Map(), par = new Map();
  const find = (n) => {
    if (!parent.has(n)) { parent.set(n, n); par.set(n, 0); }
    let p = parent.get(n);
    if (p === n) return n;
    const r = find(p);
    par.set(n, par.get(n) ^ par.get(p));
    parent.set(n, r);
    return r;
  };
  const node = (c, ep) => {
    const ref = ep.refs[0];
    if (c.pc.kind === 'crossing') return c.pc.id + '|' + ref.route;
    if (gapped.has(c.pc.id) && (c.pc.kind === 'straight' || c.pc.kind === 'curve')) return c.pc.id + '|' + ref.end;
    return c.pc.id;
  };
  const conflicts = [];
  const done = new Set();
  for (const c of C.map.values()) {
    if (c.pc.kind === 'turntable') continue;
    c.eps.forEach((e, i) => {
      const l = c.links[i];
      if (!l) return;
      const o = C.map.get(l.id);
      if (!o || o.pc.kind === 'turntable') return;
      const key = [c.pc.id + ':' + i, l.id + ':' + l.ep].sort().join('-');
      if (done.has(key)) return;
      done.add(key);
      const oe = o.eps[l.ep];
      const a = node(c, e), b = node(o, oe);
      const rel = e.refs[0].end === oe.refs[0].end ? 1 : 0;
      const ra = find(a), rb = find(b);
      const pa = par.get(a), pb = par.get(b);
      if (ra === rb) { if ((pa ^ pb) !== rel) conflicts.push({ at: { x: e.x, y: e.y, z: e.z }, id: c.pc.id }); return; }
      parent.set(ra, rb); par.set(ra, pa ^ pb ^ rel);
    });
  }
  return conflicts;
}
export function reverseLoopIssues() {
  const raw = polarityConflicts(false);
  if (!raw.length) return [];
  const left = polarityConflicts(true);
  if (left.length) return left.slice(0, 4).map((k) => ({ level: 'warn', msg: 'Reverse loop: the track turns back on itself (loop, wye or crossover back to the same line), so the rails short here. Isolate a reversing section with insulated gaps in both rails and wire it to an auto-reverser (DCC) or a DPDT switch (DC)', at: k.at, id: k.id }));
  return [{ level: 'info', msg: 'Reversing section is isolated by rail gaps – wire it to an auto-reverser (DCC) or a DPDT switch (DC)', at: raw[0].at, id: raw[0].id }];
}
