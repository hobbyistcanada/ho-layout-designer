// Track, device and scenery catalog for HO (1:87.1) and N (1:160). All dimensions in model inches.
// HO track is generic sectional/flex geometry similar to common brands (Atlas, Bachmann E-Z
// Track, Kato Unitrack, Peco). N track is Kato Unitrack geometry (published radii and lengths
// in mm) plus generic code 55 turnouts in the style of Atlas / Peco.

// Track at true scale (prototype in brackets): 8'6" x 9" x 7" ties at ~20" centres.
// HO: 16.5 mm gauge, code 83 rail (0.083" = 7.2", ~132 lb rail), 3/16" cork roadbed.
// N:  9 mm gauge (NMRA 0.353"), code 55 rail (0.055" = 8.8", oversize but the finest common
//     N rail; code 80 is 12.8"), ~1/8" roadbed. planTieSpacing is a drawing aid for the 2D plan.
// f is the size of the scale relative to HO, used to size trains, buildings and rules.
export const SCALES = {
  HO: { id: 'HO', name: 'HO', scale: 87.1, f: 1, gauge: 0.65, tieLen: 1.17, tieWidth: 0.103, tieDepth: 0.08, tieSpacing: 0.235, planTieSpacing: 0.72, rail: 0.083, ballastW: 1.6, bed: 0.18 },
  N: { id: 'N', name: 'N', scale: 160, f: 87.1 / 160, gauge: 0.354, tieLen: 0.6375, tieWidth: 0.056, tieDepth: 0.044, tieSpacing: 0.128, planTieSpacing: 0.4, rail: 0.055, ballastW: 0.98, bed: 0.12 },
};
export const HO = SCALES.HO;
// The scale of the open project. Everything that draws or checks track reads SCALE.
export const SCALE = { ...HO };
const scaleListeners = new Set();
export function onScale(fn) { scaleListeners.add(fn); fn(SCALE); }
export function setScale(id) {
  const next = SCALES[id] || HO;
  if (next.id === SCALE.id) return;
  Object.assign(SCALE, next);
  for (const fn of scaleListeners) fn(SCALE);
}

export const TRACK = [
  // Straights
  { id: 's9', group: 'Straight', name: 'Straight 9"', kind: 'straight', params: { len: 9 } },
  { id: 's6', group: 'Straight', name: 'Straight 6"', kind: 'straight', params: { len: 6 } },
  { id: 's45', group: 'Straight', name: 'Straight 4.5"', kind: 'straight', params: { len: 4.5 } },
  { id: 's3', group: 'Straight', name: 'Straight 3"', kind: 'straight', params: { len: 3 } },
  { id: 's18', group: 'Straight', name: 'Straight 18"', kind: 'straight', params: { len: 18 } },
  { id: 'flex', group: 'Straight', name: 'Flex track 36" (edit length)', kind: 'straight', params: { len: 36 }, flex: true },
  { id: 'bumper', group: 'Straight', name: 'Bumper / end stop', kind: 'bumper', params: { len: 2 } },
  // Curves
  { id: 'r15', group: 'Curve', name: 'Curve R15" 30°', kind: 'curve', params: { r: 15, angle: 30 } },
  { id: 'r18', group: 'Curve', name: 'Curve R18" 30°', kind: 'curve', params: { r: 18, angle: 30 } },
  { id: 'r18h', group: 'Curve', name: 'Curve R18" 15°', kind: 'curve', params: { r: 18, angle: 15 } },
  { id: 'r22', group: 'Curve', name: 'Curve R22" 22.5°', kind: 'curve', params: { r: 22, angle: 22.5 } },
  { id: 'r24', group: 'Curve', name: 'Curve R24" 22.5°', kind: 'curve', params: { r: 24, angle: 22.5 } },
  { id: 'r26', group: 'Curve', name: 'Curve R26" 22.5°', kind: 'curve', params: { r: 26, angle: 22.5 } },
  { id: 'r30', group: 'Curve', name: 'Curve R30" 15°', kind: 'curve', params: { r: 30, angle: 15 } },
  { id: 'cflex', group: 'Curve', name: 'Curved flex (edit R/angle)', kind: 'curve', params: { r: 28, angle: 30 }, flex: true },
  // Turnouts (L = diverges left)
  { id: 'snapL', group: 'Turnout', name: 'Sectional turnout 18R Left', kind: 'turnout', params: { hand: 'L', len: 9, r: 18, angle: 30, tail: 0 } },
  { id: 'snapR', group: 'Turnout', name: 'Sectional turnout 18R Right', kind: 'turnout', params: { hand: 'R', len: 9, r: 18, angle: 30, tail: 0 } },
  { id: 'n4L', group: 'Turnout', name: '#4 turnout Left', kind: 'turnout', params: { hand: 'L', len: 8.5, r: 22, angle: 14.25, tail: 3.18 } },
  { id: 'n4R', group: 'Turnout', name: '#4 turnout Right', kind: 'turnout', params: { hand: 'R', len: 8.5, r: 22, angle: 14.25, tail: 3.18 } },
  { id: 'n6L', group: 'Turnout', name: '#6 turnout Left', kind: 'turnout', params: { hand: 'L', len: 11, r: 40, angle: 9.46, tail: 4.49 } },
  { id: 'n6R', group: 'Turnout', name: '#6 turnout Right', kind: 'turnout', params: { hand: 'R', len: 11, r: 40, angle: 9.46, tail: 4.49 } },
  { id: 'wye4', group: 'Turnout', name: '#4 wye', kind: 'wye', params: { r: 30, angle: 14.25, tail: 3 } },
  { id: 'curvL', group: 'Turnout', name: 'Curved turnout 24/18 Left', kind: 'curvedTurnout', params: { hand: 'L', r1: 24, a1: 30, r2: 18, a2: 30 } },
  { id: 'curvR', group: 'Turnout', name: 'Curved turnout 24/18 Right', kind: 'curvedTurnout', params: { hand: 'R', r1: 24, a1: 30, r2: 18, a2: 30 } },
  // Crossings & special
  { id: 'x90', group: 'Crossing', name: 'Crossing 90°', kind: 'crossing', params: { len: 6, angle: 90 } },
  { id: 'x45', group: 'Crossing', name: 'Crossing 45°', kind: 'crossing', params: { len: 6, angle: 45 } },
  { id: 'x30', group: 'Crossing', name: 'Crossing 30°', kind: 'crossing', params: { len: 9, angle: 30 } },
  { id: 'tt', group: 'Special', name: 'Turntable 12" (edit stalls)', kind: 'turntable', params: { d: 12, stalls: '0,180,20,35,50,65' } },
];

// N scale track (mm from the makers, converted to inches). Kato Unitrack: straights 248/186/124/
// 64/62/45.5/29 mm; curves R249–R348 in 45° pieces, R381-30°, R481-15°, R718-15°; #4 turnout
// = 186 mm straight with an R481-15° diverging curve; #6 = 186 mm straight with R718-15°;
// #2 wye with R481 curves. Atlas N snap-track: 9¾" and 11" radius 30° curves, 19" radius.
// Code 55 #5/#7/#10 turnouts use the frog angles of a true #5/#7/#10 (11.4°, 8.2°, 5.7°);
// their lengths are typical, not one maker's exact part.
const mm = (v) => +(v / 25.4).toFixed(4);
const kato4Tail = +((186 - 481 * Math.sin(15 * Math.PI / 180)) / Math.cos(15 * Math.PI / 180) / 25.4).toFixed(4);
const tailFor = (len, r, a) => +((len - r * Math.sin(a * Math.PI / 180)) / Math.cos(a * Math.PI / 180)).toFixed(4);
export const TRACK_N = [
  { id: 'nk248', group: 'Straight', name: 'Kato straight 248 mm (9¾")', kind: 'straight', params: { len: mm(248) } },
  { id: 'nk186', group: 'Straight', name: 'Kato straight 186 mm (7⅜")', kind: 'straight', params: { len: mm(186) } },
  { id: 'nk124', group: 'Straight', name: 'Kato straight 124 mm (4⅞")', kind: 'straight', params: { len: mm(124) } },
  { id: 'nk64', group: 'Straight', name: 'Kato straight 64 mm (2½")', kind: 'straight', params: { len: mm(64) } },
  { id: 'nk62', group: 'Straight', name: 'Kato straight 62 mm (2⅜")', kind: 'straight', params: { len: mm(62) } },
  { id: 'nk45', group: 'Straight', name: 'Kato straight 45.5 mm (1¾")', kind: 'straight', params: { len: mm(45.5) } },
  { id: 'nk29', group: 'Straight', name: 'Kato straight 29 mm (1⅛")', kind: 'straight', params: { len: mm(29) } },
  { id: 'nflex', group: 'Straight', name: 'N flex track 30" (edit length)', kind: 'straight', params: { len: 30 }, flex: true },
  { id: 'nbumper', group: 'Straight', name: 'Bumper / end stop', kind: 'bumper', params: { len: 1.1 } },
  { id: 'nk249', group: 'Curve', name: 'Kato curve R249 mm (9.8") 45°', kind: 'curve', params: { r: mm(249), angle: 45 } },
  { id: 'nk282', group: 'Curve', name: 'Kato curve R282 mm (11.1") 45°', kind: 'curve', params: { r: mm(282), angle: 45 } },
  { id: 'nk282h', group: 'Curve', name: 'Kato curve R282 mm (11.1") 15°', kind: 'curve', params: { r: mm(282), angle: 15 } },
  { id: 'nk315', group: 'Curve', name: 'Kato curve R315 mm (12.4") 45°', kind: 'curve', params: { r: mm(315), angle: 45 } },
  { id: 'nk348', group: 'Curve', name: 'Kato curve R348 mm (13.7") 45°', kind: 'curve', params: { r: mm(348), angle: 45 } },
  { id: 'nk381', group: 'Curve', name: 'Kato curve R381 mm (15") 30°', kind: 'curve', params: { r: mm(381), angle: 30 } },
  { id: 'nk481', group: 'Curve', name: 'Kato curve R481 mm (18.9") 15°', kind: 'curve', params: { r: mm(481), angle: 15 } },
  { id: 'nk718', group: 'Curve', name: 'Kato curve R718 mm (28.3") 15°', kind: 'curve', params: { r: mm(718), angle: 15 } },
  { id: 'na975', group: 'Curve', name: 'Atlas curve R9¾" 30°', kind: 'curve', params: { r: 9.75, angle: 30 } },
  { id: 'na11', group: 'Curve', name: 'Atlas curve R11" 30°', kind: 'curve', params: { r: 11, angle: 30 } },
  { id: 'na19', group: 'Curve', name: 'Atlas curve R19" 15°', kind: 'curve', params: { r: 19, angle: 15 } },
  { id: 'ncflex', group: 'Curve', name: 'Curved flex (edit R/angle)', kind: 'curve', params: { r: 15, angle: 30 }, flex: true },
  { id: 'nk4L', group: 'Turnout', name: 'Kato #4 turnout Left (R481)', kind: 'turnout', params: { hand: 'L', len: mm(186), r: mm(481), angle: 15, tail: kato4Tail } },
  { id: 'nk4R', group: 'Turnout', name: 'Kato #4 turnout Right (R481)', kind: 'turnout', params: { hand: 'R', len: mm(186), r: mm(481), angle: 15, tail: kato4Tail } },
  { id: 'nk6L', group: 'Turnout', name: 'Kato #6 turnout Left (R718)', kind: 'turnout', params: { hand: 'L', len: mm(186), r: mm(718), angle: 15, tail: 0 } },
  { id: 'nk6R', group: 'Turnout', name: 'Kato #6 turnout Right (R718)', kind: 'turnout', params: { hand: 'R', len: mm(186), r: mm(718), angle: 15, tail: 0 } },
  { id: 'nkwye', group: 'Turnout', name: 'Kato #2 wye (R481)', kind: 'wye', params: { r: mm(481), angle: 30, tail: kato4Tail } },
  { id: 'n55_5L', group: 'Turnout', name: 'Code 55 #5 turnout Left', kind: 'turnout', params: { hand: 'L', len: 5, r: 15, angle: 11.42, tail: tailFor(5, 15, 11.42) } },
  { id: 'n55_5R', group: 'Turnout', name: 'Code 55 #5 turnout Right', kind: 'turnout', params: { hand: 'R', len: 5, r: 15, angle: 11.42, tail: tailFor(5, 15, 11.42) } },
  { id: 'n55_7L', group: 'Turnout', name: 'Code 55 #7 turnout Left', kind: 'turnout', params: { hand: 'L', len: 6.5, r: 28, angle: 8.17, tail: tailFor(6.5, 28, 8.17) } },
  { id: 'n55_7R', group: 'Turnout', name: 'Code 55 #7 turnout Right', kind: 'turnout', params: { hand: 'R', len: 6.5, r: 28, angle: 8.17, tail: tailFor(6.5, 28, 8.17) } },
  { id: 'n55_10L', group: 'Turnout', name: 'Code 55 #10 turnout Left', kind: 'turnout', params: { hand: 'L', len: 8.5, r: 45, angle: 5.72, tail: tailFor(8.5, 45, 5.72) } },
  { id: 'n55_10R', group: 'Turnout', name: 'Code 55 #10 turnout Right', kind: 'turnout', params: { hand: 'R', len: 8.5, r: 45, angle: 5.72, tail: tailFor(8.5, 45, 5.72) } },
  { id: 'ncurvL', group: 'Turnout', name: 'Curved turnout 21¼/15 Left', kind: 'curvedTurnout', params: { hand: 'L', r1: 21.25, a1: 30, r2: 15, a2: 30 } },
  { id: 'ncurvR', group: 'Turnout', name: 'Curved turnout 21¼/15 Right', kind: 'curvedTurnout', params: { hand: 'R', r1: 21.25, a1: 30, r2: 15, a2: 30 } },
  { id: 'nx90', group: 'Crossing', name: 'Crossing 90°', kind: 'crossing', params: { len: mm(64), angle: 90 } },
  { id: 'nx30', group: 'Crossing', name: 'Crossing 30°', kind: 'crossing', params: { len: mm(124), angle: 30 } },
  { id: 'nx15', group: 'Crossing', name: 'Kato crossing 15° (186 mm)', kind: 'crossing', params: { len: mm(186), angle: 15 } },
  { id: 'ntt', group: 'Special', name: 'Turntable 7½" (edit stalls)', kind: 'turntable', params: { d: 7.5, stalls: '0,180,20,35,50,65' } },
];
for (const t of TRACK_N) t.scale = 'N';
// The parts offered for the open project's scale
export const trackFor = (id = SCALE.id) => (id === 'N' ? TRACK_N : TRACK);

export const TRACK_BY_ID = Object.fromEntries([...TRACK, ...TRACK_N].map((t) => [t.id, t]));

// Build local geometry. Each route: {start:{x,y,h}, segs:[], ends:'both'|'end'}
export function buildGeometry(kind, p) {
  const O = { x: 0, y: 0, h: 0 };
  switch (kind) {
    case 'straight':
      return { routes: [{ start: O, segs: [{ s: p.len }], ends: 'both' }] };
    case 'bumper':
      return { routes: [{ start: O, segs: [{ s: p.len }], ends: 'start' }] };
    case 'curve':
      return { routes: [{ start: O, segs: [{ r: p.r, a: p.angle }], ends: 'both' }] };
    case 'turnout': {
      const sg = p.hand === 'R' ? -1 : 1;
      const div = [{ r: p.r, a: sg * p.angle }];
      if (p.tail > 0) div.push({ s: p.tail });
      return { routes: [{ start: O, segs: [{ s: p.len }], ends: 'both' }, { start: O, segs: div, ends: 'both' }] };
    }
    case 'wye': {
      const a = p.angle / 2;
      return {
        routes: [
          { start: O, segs: [{ r: p.r, a }, { s: p.tail }], ends: 'both' },
          { start: O, segs: [{ r: p.r, a: -a }, { s: p.tail }], ends: 'both' },
        ],
      };
    }
    case 'curvedTurnout': {
      const sg = p.hand === 'R' ? -1 : 1;
      return {
        routes: [
          { start: O, segs: [{ r: p.r1, a: sg * p.a1 }], ends: 'both' },
          { start: O, segs: [{ r: p.r2, a: sg * p.a2 }], ends: 'both' },
        ],
      };
    }
    case 'crossing': {
      const h = p.len / 2, a = p.angle * Math.PI / 180;
      return {
        routes: [
          { start: O, segs: [{ s: p.len }], ends: 'both' },
          { start: { x: h - h * Math.cos(a), y: -h * Math.sin(a), h: p.angle }, segs: [{ s: p.len }], ends: 'both' },
        ],
      };
    }
    case 'turntable': {
      const angles = String(p.stalls).split(',').map(Number).filter((n) => !isNaN(n));
      return {
        pit: p.d / 2,
        routes: angles.map((a) => ({ start: { x: 0, y: 0, h: a }, segs: [{ s: p.d / 2 }], ends: 'end' })),
      };
    }
  }
  return { routes: [] };
}

export const DEVICES = [
  { id: 'signal3', name: 'Signal – 3 aspect', icon: 'S3', color: '#e74c3c', props: { heads: 3, aspect: 'Red' } },
  { id: 'signal2', name: 'Signal – 2 aspect', icon: 'S2', color: '#e74c3c', props: { heads: 2, aspect: 'Red' } },
  { id: 'dwarf', name: 'Dwarf signal', icon: 'Sd', color: '#e67e22', props: { heads: 2, aspect: 'Red' } },
  { id: 'sensor', name: 'Train passing sensor', icon: 'PS', color: '#f39c12', props: { sensorType: 'IR' } },
  { id: 'home', name: 'Home / end-of-travel sensor', icon: 'H', color: '#9b59b6', props: { sensorType: 'Hall' } },
  { id: 'block', name: 'Occupancy detection block', icon: 'B', color: '#16a085', props: { sensorType: 'Current' } },
  { id: 'feeder', name: 'Power feeder', icon: 'F', color: '#c0392b', props: { bus: 'Main' } },
  { id: 'gap', name: 'Insulated rail gap', icon: '|', color: '#2c3e50', props: { rails: 'Both' } },
  { id: 'uncoupler', name: 'Uncoupler', icon: 'U', color: '#7f8c8d', props: { kind: 'Magnetic' } },
  { id: 'gate', name: 'Crossing gate', icon: 'X', color: '#d35400', props: {} },
];
export const DEVICE_BY_ID = Object.fromEntries(DEVICES.map((d) => [d.id, d]));

export const SCENERY = [
  { id: 'house', name: 'House', shape: 'box', w: 5, d: 4, h: 4, roof: 'gable', color: '#d9b38c' },
  { id: 'station', name: 'Station', shape: 'box', w: 12, d: 5, h: 4, roof: 'gable', color: '#c0785a' },
  { id: 'factory', name: 'Factory', shape: 'box', w: 14, d: 8, h: 7, roof: 'flat', color: '#8d8d8d' },
  { id: 'enginehouse', name: 'Engine house', shape: 'box', w: 16, d: 7, h: 4.5, roof: 'gable', color: '#a0522d' },
  { id: 'tower', name: 'Water tower', shape: 'cyl', w: 3, d: 3, h: 6, color: '#6b4f3a' },
  { id: 'platform', name: 'Platform', shape: 'box', w: 20, d: 2.5, h: 0.42, roof: 'flat', color: '#b0b0b0' },
  { id: 'light', name: 'Street light', shape: 'light', w: 0.5, d: 0.5, h: 4, color: '#ffd76a' },
  { id: 'pine', name: 'Tree – pine', shape: 'pine', w: 2.5, d: 2.5, h: 6, color: '#2f6b3a' },
  { id: 'oak', name: 'Tree – deciduous', shape: 'tree', w: 4, d: 4, h: 6, color: '#4c8a3a' },
  { id: 'road', name: 'Road (12")', shape: 'flat', w: 12, d: 3, h: 0.05, color: '#3d3d3d' },
  { id: 'water', name: 'Pond / water', shape: 'water', w: 10, d: 6, h: 0.05, color: '#3a7bbf' },
  { id: 'hill', name: 'Hill / mound', shape: 'hill', w: 14, d: 10, h: 4, color: '#6d8b4a' },
  { id: 'portal', name: 'Tunnel portal', shape: 'portal', w: 4, d: 1, h: 4, color: '#7a7a7a' },
  { id: 'mountain', name: 'Mountain', shape: 'hill', w: 36, d: 30, h: 12, color: '#7b7262' },
  { id: 'river', name: 'River / creek (24")', shape: 'river', w: 24, d: 5, h: 0.05, color: '#3a7bbf' },
  // Bridges: drop one on a track and it lines up with the rails and takes the track height
  // as its base. Width = span length, depth = deck width, height = girder / truss depth.
  { id: 'girder', name: 'Bridge – plate girder', shape: 'bridge', style: 'girder', w: 12, d: 2.6, h: 1.4, color: '#3d4148' },
  { id: 'truss', name: 'Bridge – through truss', shape: 'bridge', style: 'truss', w: 18, d: 2.8, h: 3.8, color: '#55606b' },
  { id: 'trestle', name: 'Trestle (timber)', shape: 'trestle', w: 16, d: 2.6, h: 0.2, color: '#6b4f3a' },
];
export const SPAN_SHAPES = ['bridge', 'trestle'];
export const SCENERY_BY_ID = Object.fromEntries(SCENERY.map((s) => [s.id, s]));
// Catalog scenery is sized in HO; in N the same prototype is SCALE.f times smaller
export const sizedScenery = (id) => {
  const c = SCENERY_BY_ID[id], f = SCALE.f;
  return c && { ...c, w: +(c.w * f).toFixed(2), d: +(c.d * f).toFixed(2), h: +(c.h * f).toFixed(2) };
};

// Board presets (inches). Polygons listed counter-clockwise.
export const BOARD_PRESETS = {
  rect: { name: 'Rectangle', fields: { W: 96, D: 48 }, make: ({ W, D }) => [p(0, 0), p(W, 0), p(W, D), p(0, D)] },
  myL: {
    name: 'My L-shape (96×42 + 20×40 plank)',
    fields: { W: 96, D: 42, PW: 40, PD: 20 },
    make: ({ W, D, PW, PD }) => [p(0, 0), p(W, 0), p(W, D + PD), p(W - PW, D + PD), p(W - PW, D), p(0, D)],
  },
  L: {
    name: 'L-shape',
    fields: { A: 120, B: 96, Wa: 30, Wb: 30 },
    make: ({ A, B, Wa, Wb }) => [p(0, 0), p(A, 0), p(A, Wa), p(Wb, Wa), p(Wb, B), p(0, B)],
  },
  U: {
    name: 'U-shape',
    fields: { W: 120, D: 96, Arm: 24 },
    make: ({ W, D, Arm }) => [p(0, 0), p(W, 0), p(W, D), p(W - Arm, D), p(W - Arm, Arm), p(Arm, Arm), p(Arm, D), p(0, D)],
  },
  T: {
    name: 'T-shape / peninsula',
    fields: { W: 96, D: 30, PW: 36, PD: 48 },
    make: ({ W, D, PW, PD }) => [p(0, 0), p(W, 0), p(W, D), p((W + PW) / 2, D), p((W + PW) / 2, D + PD), p((W - PW) / 2, D + PD), p((W - PW) / 2, D), p(0, D)],
  },
  door: { name: 'Hollow-core door 80×30', fields: { W: 80, D: 30 }, make: ({ W, D }) => [p(0, 0), p(W, 0), p(W, D), p(0, D)] },
};
function p(x, y) { return { x, y }; }
