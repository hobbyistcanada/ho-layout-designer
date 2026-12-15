// 3D preview with three.js: benchwork, track with grades & piers, scenery, devices, test-run trains.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { detail, waterNormal, skyTexture, boxUV, jitter, resolveQuality, qualitySetting, setQualitySetting } from './look3d.js';
import { state, getCache, routeSampleWorld } from './model.js';
import { SCALE } from './catalog.js';
import { DEG, sampleRoute, toWorld, pointInPoly } from './geometry.js';
import { devicePose } from './editor2d.js';
import { supports, onTerrain, seated, groundAt, hillHeightFn, portalOpening, trestleBents, trestleSpread, autoPortals, TURNOUT_KINDS } from './realism.js';
import { sim, vehiclePoses, cabPose, liveAspect, VEHICLES } from './trains.js';

// Heights above the subroadbed (inches): ballast/roadbed (0.18" HO, 0.12" N), ties on top, rail.
// Trains, signals and other small parts are modelled in HO inches and drawn SCALE.f times as big.
const tieTop = () => SCALE.bed + SCALE.tieDepth;
export const railTop = () => tieTop() + SCALE.rail;

let renderer, scene, camera, controls, root, container, active = false, dirty = true;
let hemi, sun, night = false, cab = false, trainRoot;
let quality = 'high', composer = null, bloom = null, waterTex = null;
const lampLights = [], sigLamps = [], glowMats = [], glowCars = []; // glowMats: windows etc. that light up at night
const clock = new THREE.Clock();

// model (x, y, z-elevation) -> three (x, z, -y)
const V = (x, y, z) => new THREE.Vector3(x, z, -y);

export function init3D(el) {
  container = el;
  quality = resolveQuality();
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.25));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  el.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  scene.background = skyTexture(false);
  // soft studio-like reflections for rails, water and paint (one-off, a few ms)
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  pm.dispose();
  camera = new THREE.PerspectiveCamera(45, 1, 0.5, 5000);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  hemi = new THREE.HemisphereLight('#ffffff', '#5a4a3a', 1.1);
  sun = new THREE.DirectionalLight('#ffffff', 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'high' ? 4096 : 1024, quality === 'high' ? 4096 : 1024);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(hemi, sun, sun.target);
  root = new THREE.Group();
  trainRoot = new THREE.Group();
  scene.add(root, trainRoot);
  // glow around lit lamps, signals and windows (night, high quality)
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.9, 0.5, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  applyQuality();
  new ResizeObserver(resize).observe(el);
  resize();
  loop();
}

function resize() {
  if (!container) return;
  const r = container.getBoundingClientRect();
  if (!r.width || !r.height) return;
  renderer.setSize(r.width, r.height);
  composer?.setSize(r.width, r.height);
  camera.aspect = r.width / r.height;
  camera.updateProjectionMatrix();
}

function applyQuality() {
  renderer.shadowMap.enabled = true;
  sun.castShadow = true;
  sun.shadow.radius = quality === 'high' ? 3 : 1;
  scene.fog = quality === 'high' ? new THREE.Fog(night ? '#0d1630' : '#cfe0ee', 400, 1800) : null;
}
// "auto", "high" or "low": low = smaller shadow maps, no glow or fog, lower resolution
export function setQuality(v) {
  setQualitySetting(v);
  quality = resolveQuality(v);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.25));
  const n = quality === 'high' ? 4096 : 1024;
  sun.shadow.mapSize.set(n, n);
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  applyQuality(); resize(); markDirty();
}
export function getQuality() { return { setting: qualitySetting(), active: quality }; }

export function setActive(v) { active = v; if (v) { resize(); if (dirty) rebuild(); } }
export function markDirty() { dirty = true; if (active) rebuild(); }

function loop() {
  requestAnimationFrame(loop);
  if (!active) return;
  const dt = clock.getDelta();
  syncTrains();
  updateSignals();
  if (waterTex) { waterTex.offset.x += dt * 0.004; waterTex.offset.y += dt * 0.0025; }
  if (cab) placeCab(); else controls.update();
  if (night && quality === 'high') composer.render(); else renderer.render(scene, camera);
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
// a material with a repeating detail texture; `tile` = inches per repeat of the texture
function tmat(kind, color, tile, extra = {}) {
  const t = detail[kind]().clone();
  t.needsUpdate = true;
  t.repeat.set(1 / tile, 1 / tile);
  return mat(color, { map: t, ...extra });
}

function clear(g) {
  g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
  g.clear();
}

function bbox() {
  const O = state.project.board.outline;
  const xs = O.map((p) => p.x), ys = O.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

export function resetCamera(top = false) {
  const b = bbox();
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  controls.target.copy(V(cx, cy, 0));
  if (top) camera.position.copy(V(cx, cy - 0.01, span * 1.2));
  else camera.position.copy(V(cx - span * 0.15, cy - span * 0.85, span * 0.6));
  cab = false;
  controls.update();
}

function rebuild() {
  dirty = false;
  clear(root);
  lampLights.length = 0; sigLamps.length = 0; glowMats.length = 0;
  const P = state.project;
  if (P.board.outline.length < 3) return;
  const b = bbox();
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  sun.position.copy(V(b.minX - span * 0.3, b.minY - span * 0.5, span));
  sun.target.position.copy(V((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, 0));
  const sc = sun.shadow.camera; sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 1; sc.far = span * 4; sc.updateProjectionMatrix();

  buildBoard(P.board);
  buildTrack();
  camera.near = 0.5 * SCALE.f; camera.updateProjectionMatrix();
  for (const o of P.scenery) buildSceneryAt(seated(o)); // trees & buildings stand on the terrain
  for (const o of autoPortals()) buildScenery(o); // a portal at every tunnel mouth
  for (const d of P.devices) buildDevice(d);
  applyLighting();
  if (!camera.userData.placed) { resetCamera(); camera.userData.placed = true; }
}

function buildBoard(B) {
  const shape = new THREE.Shape(B.outline.map((p) => new THREE.Vector2(p.x, p.y)));
  const t = B.thickness || 0.75;
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -t, 0);
  const top = tmat('grass', '#7f9850', 10), side = tmat('wood', '#5a4026', 6);
  const m = new THREE.Mesh(geo, [top, side]);
  m.receiveShadow = true;
  root.add(m);
  // fascia skirt / legs
  const legMat = tmat('wood', '#7a5a38', 4);
  for (const p of B.outline) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.5, 30, 1.5), legMat);
    leg.position.copy(V(p.x, p.y, -t - 15));
    root.add(leg);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), tmat('concrete', '#8e8981', 30));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -t - 30; floor.receiveShadow = true;
  floor.userData.noExport = true; // the room floor is not part of the layout
  root.add(floor);
}

// Strip (top + two sides) following a centerline. pts: {x,y,h,z}
function beam(pts, off, w, y0, y1, material, cast = true) {
  const pos = [], idx = [], uv = [];
  let run = 0;
  pts.forEach((p, k) => {
    if (k) run += Math.hypot(p.x - pts[k - 1].x, p.y - pts[k - 1].y);
    uv.push(run, 0, run, 0.2, run, 1, run, 0.8); // u along the track in inches, v across
    const nx = -Math.sin(p.h * DEG), ny = Math.cos(p.h * DEG);
    const L = { x: p.x + nx * (off + w / 2), y: p.y + ny * (off + w / 2) };
    const R = { x: p.x + nx * (off - w / 2), y: p.y + ny * (off - w / 2) };
    for (const q of [L, R]) for (const yy of [y0, y1]) { const v = V(q.x, q.y, p.z + yy); pos.push(v.x, v.y, v.z); }
  });
  // per point: 0=L bottom,1=L top,2=R bottom,3=R top
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 4, b = (i + 1) * 4;
    idx.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3); // top
    idx.push(a + 0, b + 0, a + 1, a + 1, b + 0, b + 1); // left
    idx.push(a + 2, a + 3, b + 2, b + 2, a + 3, b + 3); // right
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.castShadow = cast; m.receiveShadow = true;
  material.side = THREE.DoubleSide;
  root.add(m);
  return m;
}

function buildTrack() {
  const C = getCache();
  const ballast = tmat('ballast', '#9a9186', 1.2), rail = mat('#8f8a85', { metalness: 0.85, roughness: 0.32 }), ply = tmat('wood', '#c8a46a', 3), pier = tmat('wood', '#9a8b78', 3);
  ballast.map.repeat.set(1 / 1.2, 1); // u is in inches along the track, v spans the shoulder
  const tieGeo = new THREE.BoxGeometry(SCALE.tieWidth, SCALE.tieDepth, SCALE.tieLen);
  const ties = [];
  for (const c of C.map.values()) {
    const lv = state.project.levels.find((l) => l.id === c.pc.level);
    if (lv && !lv.visible) continue;
    if (c.g.pit) {
      const pit = new THREE.Mesh(new THREE.CylinderGeometry(c.g.pit, c.g.pit, 0.6, 48), mat('#555'));
      pit.position.copy(V(c.pc.x, c.pc.y, c.pc.z - 0.25)); root.add(pit);
    }
    c.samples.forEach((pts, ri) => {
      const elevated = pts.some((p) => p.z > 0.3);
      if (!c.g.pit) beam(pts, 0, SCALE.ballastW, 0, SCALE.bed, ballast);
      if (elevated) {
        // plywood roadbed only where the track is in the air, not where the hill carries it
        let run = [];
        const flush = () => { if (run.length > 1) beam(run, 0, SCALE.ballastW + 1, -0.6, 0, ply); run = []; };
        for (const p of pts) { if (p.z > 0.3 && !onTerrain(p)) run.push(p); else flush(); }
        flush();
      }
      // Rails. On a turnout only the route it is set for runs through the points; the other
      // route's rails start behind the points, which is what you see from the cab.
      const isTurnout = TURNOUT_KINDS.includes(c.pc.kind);
      const active = (c.pc.state || 0) === ri;
      const railPts = isTurnout && !active ? pts.filter((p) => p.d >= 2.6 * SCALE.f) : pts;
      if (railPts.length > 1) for (const s of [SCALE.gauge / 2, -SCALE.gauge / 2]) beam(railPts, s, 0.05 * SCALE.f, tieTop(), railTop(), rail, false);
      if (isTurnout && ri === 0) switchStand(c);
      // ties
      const r = c.g.routes[ri];
      for (const lp of sampleRoute(r, SCALE.tieSpacing)) {
        const w = toWorld(c.pc, lp);
        ties.push({ x: w.x, y: w.y, h: w.h, z: c.pc.z + (c.pc.grade / 100) * lp.d });
      }
    });
  }
  buildSupports(pier);
  if (ties.length) {
    const im = new THREE.InstancedMesh(tieGeo, tmat('wood', '#ffffff', 0.6), ties.length);
    const o = new THREE.Object3D(), col = new THREE.Color();
    const shades = ['#4a3626', '#56402c', '#3f2e22', '#5c4a3a', '#463a33'];
    ties.forEach((t, i) => {
      o.position.copy(V(t.x, t.y, t.z + tieTop() - SCALE.tieDepth / 2)); o.rotation.set(0, t.h * DEG + (jitter(i, 3) - 0.5) * 0.04, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
      im.setColorAt(i, col.set(shades[Math.floor(jitter(i, 7) * shades.length)])); // weathered ties vary
    });
    im.receiveShadow = true;
    root.add(im);
  }
}

// A group placed and rotated like a scenery item; children use local coords
// (x along the item's width, y up from its base, z across = -local y).
function itemGroup(o) {
  const g = new THREE.Group();
  g.userData.itemId = o.id;
  g.position.copy(V(o.x, o.y, o.base || 0));
  g.rotation.y = (o.rot || 0) * DEG;
  root.add(g);
  return g;
}
function gbox(g, sx, sy, sz, x, y, z, m, rz = 0, rx = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m);
  mesh.position.set(x, y, z); mesh.rotation.set(rx, 0, rz);
  mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
// a straight member between two points in the group's x/y plane at depth z
function strut(g, x0, y0, x1, y1, z, t, m) {
  const L = Math.hypot(x1 - x0, y1 - y0);
  return gbox(g, L, t, t, (x0 + x1) / 2, (y0 + y1) / 2, z, m, Math.atan2(y1 - y0, x1 - x0));
}

// Mountain / hill as a height field. Where track runs into the slope without being deep enough for
// a tunnel, the ground is dug out to track level with sloping sides (a railway cutting), so trains
// run through cuttings into the portals instead of through solid ground.
function buildTerrain(o) {
  const f = hillHeightFn(o);
  const rot = (o.rot || 0) * DEG, cs = Math.cos(rot), sn = Math.sin(rot);
  // ~0.5" mesh so cutting walls and portal faces stay crisp; the grid extends past the hill so
  // ground built up over a tunnel near the hill's edge is not clipped
  const ext = 14, W0 = o.w + 2 * ext, D0 = o.d + 2 * ext; // room for hillside fill slopes
  const nx = Math.min(220, Math.max(24, Math.round(W0 * 2))), ny = Math.min(220, Math.max(24, Math.round(D0 * 2)));
  const pos = [], idx = [], inside = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const lx = -W0 / 2 + (W0 * i) / nx, ly = -D0 / 2 + (D0 * j) / ny;
    const x = o.x + lx * cs - ly * sn, y = o.y + lx * sn + ly * cs;
    const hgt = f(x, y);
    const v = V(x, y, hgt > 0.01 ? hgt : -2); // flat ground tucks well under the board top (no shadow acne)
    pos.push(v.x, v.y, v.z);
    inside.push(pointInPoly({ x, y }, state.project.board.outline)); // terrain only on the benchwork
  }
  const W = nx + 1;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    if (!(inside[a] && inside[b] && inside[c] && inside[d])) continue;
    idx.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // colour by slope: grass where it's gentle, bare rock on steep faces and cutting walls
  const nrm = g.attributes.position, nn = g.attributes.normal, cols = new Float32Array(nrm.count * 3), uvs = new Float32Array(nrm.count * 2);
  const base = new THREE.Color(o.color), rockC = new THREE.Color('#8b8378'), grassC = new THREE.Color('#6f8a45'), tmp = new THREE.Color();
  for (let i = 0; i < nrm.count; i++) {
    const up = nn.getY(i);
    const t = THREE.MathUtils.smoothstep(up, 0.55, 0.85); // 1 = flat
    tmp.copy(rockC).lerp(base, 0.35).lerp(grassC.clone().lerp(base, 0.5), t);
    cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
    uvs[i * 2] = (nrm.getX(i) + nrm.getY(i) * 0.6) / 14; uvs[i * 2 + 1] = (nrm.getZ(i) - nrm.getY(i) * 0.6) / 14;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  const rockMap = detail.rock().clone(); rockMap.needsUpdate = true;
  const m = new THREE.Mesh(g, mat('#ffffff', { side: THREE.DoubleSide, vertexColors: true, map: rockMap, roughness: 0.95 })); // smooth shading: no faceted sawtooth
  m.userData.itemId = o.id;
  m.castShadow = true; m.receiveShadow = true;
  root.add(m);
}

function buildSpan(o) {
  const g = itemGroup(o);
  const steel = mat(o.color, { metalness: 0.3, roughness: 0.6 });
  const concrete = mat('#9a968c');
  const deckY = -0.6, H = o.base || 0, half = o.w / 2, zs = o.d / 2;
  if (o.shape === 'trestle') {
    const wood = mat(o.color);
    gbox(g, o.w, 0.2, o.d * 0.9, 0, deckY - 0.1, 0, wood); // stringers / deck
    const legH = Math.max(0.2, H + deckY - 0.2);
    const ks = o.real ? SCALE.f : 1; // bents come from the real-size item, as the checks use them
    for (const x of trestleBents(o.real || o).map((v) => v / ks)) {
      gbox(g, 0.18, 0.16, o.d + 0.4, x, deckY - 0.28, 0, wood); // cap
      if (H < 0.9) continue;
      const spread = trestleSpread(o.real || o) / ks; // battered outer posts
      const base = -H, top = deckY - 0.36;
      for (const zz of [-0.35, 0.35]) gbox(g, 0.14, legH, 0.14, x, (base + top) / 2, zz, wood);
      for (const sgn of [-1, 1]) {
        const zt = sgn * 0.8, zb = sgn * (0.8 + spread);
        const L = Math.hypot(top - base, zb - zt);
        gbox(g, 0.14, L, 0.14, x, (base + top) / 2, (zt + zb) / 2, wood, 0, -sgn * Math.atan2(zb - zt, top - base));
      }
      // sway bracing
      for (let y = base + 1.2; y < top - 0.6; y += 2.4) {
        const w = 1.6 + spread * 2 * (1 - (y - base) / (top - base));
        gbox(g, 0.08, 0.08, w, x, y, 0, wood);
      }
    }
    return;
  }
  // abutments / end piers
  if (H > 0.9) for (const x of [-half, half]) gbox(g, 1.2, H + deckY, o.d + 0.8, x, (-H + deckY) / 2, 0, concrete);
  gbox(g, o.w, 0.15, o.d, 0, deckY - 0.08, 0, steel); // deck plate
  if (o.style === 'truss') {
    const n = Math.max(3, Math.round(o.w / 3)), p = o.w / n, top = deckY + Math.max(2, o.h), bot = deckY, t = 0.18;
    for (const z of [-zs, zs]) {
      strut(g, -half, bot, half, bot, z, t + 0.05, steel); // bottom chord
      strut(g, -half + p, top, half - p, top, z, t + 0.05, steel); // top chord
      strut(g, -half, bot, -half + p, top, z, t + 0.05, steel); // inclined end posts
      strut(g, half, bot, half - p, top, z, t + 0.05, steel);
      for (let i = 1; i < n; i++) {
        const x = -half + i * p;
        strut(g, x, bot, x, top, z, t, steel); // verticals
        if (i < n / 2) strut(g, x, top, x + p, bot, z, t * 0.8, steel); // Pratt diagonals
        else if (i > n / 2) strut(g, x, top, x - p, bot, z, t * 0.8, steel);
      }
    }
    for (let i = 1; i < n; i++) gbox(g, t, t, o.d, -half + i * p, top, 0, steel); // top lateral struts
  } else {
    const gh = Math.max(0.8, o.h);
    for (const z of [-zs, zs]) {
      gbox(g, o.w, gh, 0.14, 0, deckY - 0.15 + gh / 2, z, steel); // through plate girders
      for (let x = -half + 1; x < half; x += 1.5) gbox(g, 0.1, gh, 0.22, x, deckY - 0.15 + gh / 2, z, steel); // stiffeners
    }
  }
}

// Posts under raised track (computed in realism.js so they never stand on a lower track):
// a single post, a two-post bent with a cap beam, or a post with a bracket arm.
function buildSupports(m) {
  for (const sp of supports().supports) {
    const top = sp.top;
    for (const q of sp.posts) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, top, 0.7), m);
      post.position.copy(V(q.x, q.y, top / 2)); post.castShadow = true; root.add(post);
    }
    if (sp.cap) {
      const [a, b] = sp.cap;
      const L = Math.hypot(b.x - a.x, b.y - a.y) + 0.7;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(L, 0.35, 0.6), m);
      cap.position.copy(V((a.x + b.x) / 2, (a.y + b.y) / 2, top - 0.17));
      cap.rotation.y = Math.atan2(b.y - a.y, b.x - a.x);
      cap.castShadow = true; root.add(cap);
    }
  }
}

// Switch stand beside the points: green target = normal (straight), red = reverse (diverging)
function switchStand(c) {
  const k = SCALE.f, pc = c.pc, a = pc.rot * DEG, side = -1.5 * k;
  const x = pc.x + Math.cos(a) * 1.2 * k - Math.sin(a) * side, y = pc.y + Math.sin(a) * 1.2 * k + Math.cos(a) * side;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 6), mat('#333'));
  post.scale.setScalar(k); post.position.copy(V(x, y, pc.z + 0.4 * k)); root.add(post);
  const on = (pc.state || 0) === 0 ? '#20d060' : '#e03030';
  const tgt = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.06), new THREE.MeshStandardMaterial({ color: on, emissive: on, emissiveIntensity: 0.6 }));
  tgt.scale.setScalar(k); tgt.position.copy(V(x, y, pc.z + 0.9 * k)); tgt.rotation.y = a; root.add(tgt);
}

// Water: glossy, reflects the sky, with slowly drifting ripples
function waterMat(c, repeat) {
  if (!waterTex) { waterTex = waterNormal(); }
  const n = waterTex; n.repeat.set(repeat, repeat);
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar(0.8), roughness: 0.08, metalness: 0.1, normalMap: n, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.9, envMapIntensity: 1.4 });
}

// Windows and doors on a building's long sides; the glass lights up warm at night
function buildingDetail(o) {
  const g = itemGroup(o);
  const glass = new THREE.MeshStandardMaterial({ color: '#2a3440', roughness: 0.2, metalness: 0.4, emissive: '#ffcf7a', emissiveIntensity: night ? 1.6 : 0 });
  glowMats.push(glass);
  const frame = mat('#f2efe8'), door = mat('#5b3a29');
  const factory = o.roof !== 'gable';
  const ww = factory ? 1.1 : 0.42, wh = factory ? 0.9 : 0.6, gap = factory ? 1.6 : 1.3;
  const floors = Math.max(1, Math.floor(o.h / (factory ? 2.6 : 2.2)));
  for (const side of [-1, 1]) {
    const z = side * (o.d / 2 + 0.03);
    const n = Math.max(1, Math.floor((o.w - 0.6) / gap));
    for (let f = 0; f < floors; f++) {
      const y = (o.h / floors) * (f + 0.55);
      for (let i = 0; i < n; i++) {
        const x = -((n - 1) * gap) / 2 + i * gap;
        if (f === 0 && side === -1 && i === Math.floor(n / 2) && !factory) continue; // door goes here
        gbox(g, ww + 0.08, wh + 0.08, 0.03, x, y, z, frame).castShadow = false;
        gbox(g, ww, wh, 0.05, x, y, z + side * 0.01, glass).castShadow = false;
      }
    }
    if (side === -1) { // front door (or a big freight door on a factory / engine house)
      const dw = factory ? Math.min(3, o.w * 0.25) : 0.55, dh = factory ? Math.min(o.h * 0.6, 3.2) : 1.05;
      gbox(g, dw, dh, 0.06, 0, dh / 2, z, door).castShadow = false;
    }
  }
}

function placeObj(m, o, y) {
  m.userData.itemId = o.id;
  m.position.copy(V(o.x, o.y, (o.base || 0) + y));
  m.rotation.y = (o.rot || 0) * DEG;
  m.castShadow = true; m.receiveShadow = true;
  root.add(m);
  return m;
}

// Buildings, trees, lights and bridges have HO-sized details (windows, doors, girders, bents).
// In N they are built at HO size inside a group shrunk by SCALE.f, so the details shrink too.
const DETAILED = ['box', 'cyl', 'pine', 'tree', 'light', 'bridge', 'trestle'];
function buildSceneryAt(o) {
  const k = SCALE.f;
  if (k === 1 || !DETAILED.includes(o.shape)) return buildScenery(o);
  const g = new THREE.Group(), keep = root;
  g.userData.itemId = o.id; g.scale.setScalar(k);
  root = g;
  try { buildScenery({ ...o, x: o.x / k, y: o.y / k, w: o.w / k, d: o.d / k, h: o.h / k, base: (o.base || 0) / k, real: o }); } finally { root = keep; }
  root.add(g);
}

function buildScenery(o) {
  const c = o.color, w = o.real || o;
  if ((w.base || 0) > 0.5 * SCALE.f && ['box', 'cyl', 'pine', 'tree', 'light'].includes(o.shape) && groundAt(w.x, w.y) < w.base - 0.3 * SCALE.f) { // on a deck, not on the hill
    const pad = new THREE.Mesh(new THREE.BoxGeometry(o.w + 1, 0.5, o.d + 1), mat('#7c8f4e'));
    pad.position.copy(V(o.x, o.y, o.base - 0.25)); pad.rotation.y = (o.rot || 0) * DEG; pad.receiveShadow = true; root.add(pad);
  }
  switch (o.shape) {
    case 'box': {
      const low = o.h < 1; // platforms, loading docks
      const wallMat = low ? tmat('concrete', c, 4) : o.roof === 'gable' ? tmat('siding', c, 1.4) : tmat('concrete', c, 6);
      placeObj(new THREE.Mesh(boxUV(new THREE.BoxGeometry(o.w, o.h, o.d), o.w, o.h, o.d, 1), wallMat), o, o.h / 2);
      if (o.roof === 'gable') {
        const rh = Math.min(o.d * 0.45, 3);
        const sh = new THREE.Shape([new THREE.Vector2(-o.d / 2 - 0.2, 0), new THREE.Vector2(o.d / 2 + 0.2, 0), new THREE.Vector2(0, rh)]);
        const g = new THREE.ExtrudeGeometry(sh, { depth: o.w + 0.4, bevelEnabled: false });
        g.rotateY(Math.PI / 2); g.translate(-(o.w + 0.4) / 2, 0, 0);
        placeObj(new THREE.Mesh(g, tmat('shingle', '#6a4a40', 1.2)), o, o.h);
      } else if (!low) { // flat roof: tar with a parapet edge
        placeObj(new THREE.Mesh(new THREE.BoxGeometry(o.w + 0.15, 0.2, o.d + 0.15), mat('#3a3a3a')), o, o.h + 0.1);
      }
      if (!low) buildingDetail(o);
      break;
    }
    case 'cyl': {
      // railroad water tank: tub floor ~1/3 of the height up (12-15 ft), tub ~45%, conical roof
      const floor = o.h * 0.33, tub = o.h * 0.45;
      placeObj(new THREE.Mesh(new THREE.CylinderGeometry(o.w / 2, o.w / 2, tub, 20), mat(c)), o, floor + tub / 2);
      placeObj(new THREE.Mesh(new THREE.ConeGeometry(o.w / 2 + 0.1, o.h - floor - tub, 20), mat('#4a4a4a')), o, floor + tub + (o.h - floor - tub) / 2);
      for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, floor, 0.16), mat('#3a2a1a'));
        placeObj(leg, { ...o, x: o.x + dx * o.w * 0.3, y: o.y + dy * o.w * 0.3 }, floor / 2);
      }
      break;
    }
    case 'pine': {
      // three stacked tiers, each a little different in colour, so a stand of pines isn't uniform
      placeObj(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, o.h * 0.3, 6), mat('#4a3020')), o, o.h * 0.15);
      const tint = new THREE.Color(c).offsetHSL((jitter(o.id) - 0.5) * 0.04, 0, (jitter(o.id, 1) - 0.5) * 0.1);
      for (let k = 0; k < 3; k++) {
        const r = (o.w / 2) * (1 - k * 0.25), hh = o.h * (0.42 - k * 0.06);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(r, hh, 9), mat(tint.clone().offsetHSL(0, 0, k * 0.03), { flatShading: true }));
        cone.rotation.y = jitter(o.id, k) * 3;
        placeObj(cone, o, o.h * 0.3 + k * o.h * 0.2 + hh / 2);
      }
      break;
    }
    case 'tree': {
      placeObj(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, o.h * 0.5, 6), mat('#4a3020')), o, o.h * 0.25);
      // a crown of several lumpy clumps
      const tint = new THREE.Color(c).offsetHSL((jitter(o.id) - 0.5) * 0.05, 0, (jitter(o.id, 1) - 0.5) * 0.1);
      const R0 = o.w / 2;
      const clumps = [[0, 0, 0, 0.75], [0.45, -0.15, 0.2, 0.55], [-0.4, -0.1, -0.25, 0.55], [0.1, 0.25, -0.3, 0.5], [-0.15, 0.1, 0.4, 0.5]];
      clumps.forEach(([dx, dy, dz, rr], k) => {
        const sp = new THREE.Mesh(new THREE.IcosahedronGeometry(R0 * rr, 1), mat(tint.clone().offsetHSL(0, 0, (jitter(o.id, k + 2) - 0.5) * 0.08), { flatShading: true }));
        const a = (o.rot || 0) * DEG, ox = dx * R0, oy = dz * R0;
        placeObj(sp, { ...o, x: o.x + ox * Math.cos(a) - oy * Math.sin(a), y: o.y + ox * Math.sin(a) + oy * Math.cos(a) }, o.h - R0 + dy * R0);
      });
      break;
    }
    case 'light': {
      placeObj(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, o.h, 8), mat('#333')), o, o.h / 2);
      const lamp = placeObj(new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1 })), o, o.h);
      lamp.castShadow = false;
      lampLights.push(lamp.position.clone().multiplyScalar(root.scale.x)); // world position (root may be a scaled N group at the origin)
      break;
    }
    case 'flat':
      placeObj(new THREE.Mesh(new THREE.BoxGeometry(o.w, 0.06, o.d), mat(c)), o, 0.03);
      break;
    case 'water': {
      const g = new THREE.CircleGeometry(0.5, 40); g.rotateX(-Math.PI / 2);
      const m = placeObj(new THREE.Mesh(g, waterMat(c, Math.max(o.w, o.d) / 12)), o, 0.04);
      m.scale.set(o.w, 1, o.d);
      break;
    }
    case 'hill': buildTerrain(o); break;
    case 'river': {
      placeObj(new THREE.Mesh(new THREE.BoxGeometry(o.w, 0.06, o.d), waterMat(c, Math.max(o.w, o.d) / 12)), o, 0.04);
      break;
    }
    case 'bridge':
    case 'trestle':
      buildSpan(o);
      break;
    case 'portal': {
      // stone face with an arched bore sized from portalOpening() (the same numbers the checks use)
      const op = portalOpening(o), g = itemGroup(o), stone = mat(c), dark = mat('#0c0c0c');
      const side = (o.w - op.w) / 2;
      for (const sx of [-1, 1]) gbox(g, side, o.h, o.d, sx * (op.w / 2 + side / 2), o.h / 2, 0, stone);
      gbox(g, op.w, o.h - op.h, o.d, 0, op.h + (o.h - op.h) / 2, 0, stone);
      gbox(g, op.w, op.h, 0.1, 0, op.h / 2, 0.3, dark);
      break;
    }
  }
}

function buildDevice(d) {
  const p = devicePose(d);
  const z = p.z || 0, k = SCALE.f;
  // sizes and offsets are HO inches; k shrinks them for N
  const add = (geo, m, x, y, h) => { const mesh = new THREE.Mesh(geo, m); mesh.scale.setScalar(k); mesh.position.copy(V(p.x + (x - p.x) * k, p.y + (y - p.y) * k, z + h * k)); mesh.rotation.y = p.h * DEG; mesh.castShadow = true; root.add(mesh); return mesh; };
  const lit = (col, on) => new THREE.MeshStandardMaterial({ color: on ? col : '#222', emissive: on ? col : '#000', emissiveIntensity: on ? 2 : 0 });
  if (d.type.startsWith('signal') || d.type === 'dwarf') {
    const dwarf = d.type === 'dwarf';
    const H = dwarf ? 0.25 : 2.5; // mast: heads ~20 ft above rail; dwarf ~3 ft
    add(new THREE.CylinderGeometry(0.08, 0.08, H, 8), mat('#222'), p.x, p.y, H / 2);
    const heads = d.props.heads || 3;
    const cols = heads === 3 ? ['Green', 'Yellow', 'Red'] : ['Green', 'Red'];
    add(new THREE.BoxGeometry(0.35, heads * 0.32 + 0.1, 0.35), mat('#111'), p.x, p.y, H + (heads * 0.32) / 2);
    cols.forEach((cn, i) => {
      const col = { Red: '#ff2020', Yellow: '#ffcc00', Green: '#20ff60' }[cn];
      const on = (liveAspect(d) || d.props.aspect) === cn;
      const mesh = add(new THREE.SphereGeometry(0.1, 10, 8), lit(col, on), p.x + Math.cos(p.h * DEG) * 0.19, p.y + Math.sin(p.h * DEG) * 0.19, H + 0.2 + (heads - 1 - i) * 0.32);
      sigLamps.push({ dev: d, cn, col, mesh, on });
    });
  } else if (d.type === 'gate') {
    add(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 8), mat('#eee'), p.x, p.y, 1.1);
    const arm = add(new THREE.BoxGeometry(0.12, 0.12, 4), mat('#ff3030'), p.x, p.y, 2);
    arm.position.add(new THREE.Vector3(Math.cos(p.h * DEG) * 0, 0, 0));
  } else if (d.type === 'gap') {
    add(new THREE.BoxGeometry(0.12, 0.2, SCALE.gauge / k + 0.3), mat('#111'), p.x, p.y, (railTop() - 0.05 * k) / k);
  } else if (d.type === 'feeder') {
    const t = p.track || p, tx = p.x + (t.x - p.x) / k, ty = p.y + (t.y - p.y) / k; // track centre, in add()'s HO offsets
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 8), mat('#d12'), tx - Math.sin(t.h * DEG) * 0.55, ty + Math.cos(t.h * DEG) * 0.55, 0.3);
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 8), mat('#111'), tx + Math.sin(t.h * DEG) * 0.55, ty - Math.cos(t.h * DEG) * 0.55, 0.3);
  } else {
    const col = { sensor: '#ff9900', home: '#a050ff', block: '#10c0a0', uncoupler: '#888' }[d.type] || '#fff';
    const m = add(new THREE.BoxGeometry(d.type === 'block' ? 3 : 0.4, 0.12, 0.45), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.6 }), p.x, p.y, 0.3);
    m.castShadow = false;
  }
}

function applyLighting() {
  hemi.intensity = night ? 0.1 : 0.9;
  sun.intensity = night ? 0.04 : 2.2;
  sun.color.set(night ? '#8fa6ff' : '#fff3df'); // warm sun, cool moonlight
  scene.background = skyTexture(night);
  scene.environmentIntensity = night ? 0.05 : 0.35;
  renderer.toneMappingExposure = night ? 1.3 : 1.05;
  if (scene.fog) scene.fog.color.set(night ? '#0d1630' : '#cfe0ee');
  for (const m of glowMats) m.emissiveIntensity = night ? 1.6 : 0;
  for (const m of glowCars) m.emissiveIntensity = night ? 1.2 : 0;
  for (const m of trainMeshes.values()) if (m.headlight) m.headlight.intensity = night ? 60 : 0;
  scene.children.filter((o) => o.userData.lamp).forEach((o) => scene.remove(o));
  if (night) lampLights.slice(0, 16).forEach((p) => {
    const l = new THREE.PointLight('#ffd27a', 40, 30, 1.5);
    l.position.copy(p); l.userData.lamp = true; scene.add(l);
  });
}
export function setNight(v) { night = v; applyLighting(); }

// ---------- test-run trains (state and movement live in trains.js) ----------
const trainMeshes = new Map(); // train -> { cars: [Group], marker }
let cabTrain = null;

function vehicleMesh(type, color) {
  const outer = new THREE.Group(), g = new THREE.Group();
  outer.add(g); g.scale.setScalar(SCALE.f); // built at HO size, shrunk for N
  const L = VEHICLES[type].ho, W = 1.47, body = mat(color), dark = mat('#1b1b1b');
  const box = (l, h, w, x, y, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(l, h, w), m); b.position.set(x, y, 0); b.castShadow = true; g.add(b); return b; };
  // prototype: car floor ~3'6" (0.5") and roof ~15' (2.07") above the rail
  if (type === 'loco') {
    // road-switcher diesel: frame and walkways, narrow long hood, cab with windows, short nose
    const frame = mat('#1f1f1f'), glassM = mat('#1c2630', { roughness: 0.15, metalness: 0.5 }), rail = mat('#d8d0b0');
    box(L, 0.18, W, 0, 0.55, frame); // deck / walkways
    box(L - 2.4, 1.32, W * 0.68, -1.0, 0.64 + 0.66, body); // long hood
    box(1.25, 1.5, W * 0.98, L / 2 - 1.55, 0.64 + 0.75, body); // cab
    box(0.62, 1.0, W * 0.66, L / 2 - 0.62, 0.64 + 0.5, body); // short nose
    box(1.4, 0.07, W, L / 2 - 1.55, 2.18, mat('#2a2a2a')); // cab roof
    for (const sz of [-1, 1]) { // cab side windows and handrails
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.42, 0.02), glassM); w.position.set(L / 2 - 1.5, 1.75, sz * (W * 0.49 + 0.01)); g.add(w);
      const hr = new THREE.Mesh(new THREE.BoxGeometry(L - 1.0, 0.03, 0.03), rail); hr.position.set(-0.3, 1.25, sz * (W / 2 - 0.02)); g.add(hr);
    }
    const ws = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.4, W * 0.8), glassM); ws.position.set(L / 2 - 0.92, 1.78, 0); g.add(ws); // windscreen
    box(2.4, 0.45, W * 0.8, -0.4, 0.28, frame); // fuel tank between the trucks
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshStandardMaterial({ color: '#fff6c8', emissive: '#fff2a0', emissiveIntensity: 2.5 }));
    lamp.position.set(L / 2 + 0.01, 1.32, 0); g.add(lamp);
    const nb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.5), mat('#111', { emissive: '#ffffff', emissiveIntensity: 0.3 })); nb.position.set(L / 2 + 0.01, 1.55, 0); g.add(nb);
  } else if (type === 'tank') {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, L - 0.4, 16), mat('#2a2a2a'));
    c.rotation.z = Math.PI / 2; c.position.set(0, 1.2, 0); c.castShadow = true; g.add(c);
    box(L - 0.2, 0.15, W, 0, 0.5, dark);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.6, 16), body); band.rotation.z = Math.PI / 2; band.position.set(0, 1.2, 0); g.add(band);
  } else if (type === 'flat') {
    box(L, 0.2, W, 0, 0.6, body);
  } else if (type === 'coach') {
    box(L, 1.57, W, 0, 0.5 + 0.785, body);
    const win = new THREE.MeshStandardMaterial({ color: '#20262e', roughness: 0.2, emissive: '#ffd890', emissiveIntensity: night ? 1.2 : 0 });
    glowCars.push(win);
    for (const sz of [-1, 1]) for (let x = -L / 2 + 1.1; x <= L / 2 - 1.0; x += 0.75) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.02), win); w.position.set(x, 1.6, sz * (W / 2 + 0.01)); g.add(w); }
    box(L - 0.3, 0.12, W * 0.9, 0, 2.13, mat('#555'));
  } else if (type === 'caboose') {
    box(L - 0.6, 1.4, W, 0, 0.5 + 0.7, body);
    box(1.4, 0.45, W * 0.8, 0, 2.1 + 0.22, body);
  } else if (type === 'hopper') { // covered hopper: tall body, sloped bays underneath, roof hatches
    box(L - 0.3, 1.3, W, 0, 1.4, body);
    for (const sx of [-1, 0, 1]) { const bay = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.55, 4), body); bay.rotation.set(Math.PI, Math.PI / 4, 0); bay.position.set(sx * L / 3.3, 0.55, 0); g.add(bay); }
    box(L - 1, 0.08, 0.45, 0, 2.09, mat('#777')); // running board
  } else { // boxcar: ribbed sides, sliding door, roof walk
    box(L, 1.57, W, 0, 0.5 + 0.785, body);
    for (const sz of [-1, 1]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.35, 0.04), mat(new THREE.Color(color).multiplyScalar(0.75))); door.position.set(0, 1.2, sz * (W / 2 + 0.02)); g.add(door);
      for (let x = -L / 2 + 0.5; x < L / 2 - 0.3; x += 0.55) { if (Math.abs(x) < 0.7) continue; const rib = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.5, 0.02), body); rib.position.set(x, 1.28, sz * (W / 2 + 0.01)); g.add(rib); }
    }
    box(L - 0.6, 0.05, 0.4, 0, 2.1, mat('#5a5a5a')); // roof walk
  }
  for (const sx of [-1, 1]) box(1.0, 0.42, 0.9, sx * (L / 2 - 1.1), 0.24, dark); // trucks
  outer.rotation.order = 'YZX';
  return outer;
}

function syncTrains() {
  for (const [t, m] of trainMeshes) if (!sim.trains.includes(t)) { m.cars.forEach((c) => trainRoot.remove(c)); if (m.marker) trainRoot.remove(m.marker); trainMeshes.delete(t); }
  for (const t of sim.trains) {
    let m = trainMeshes.get(t);
    if (!m) {
      m = { cars: t.vehicles.map((type) => vehicleMesh(type, t.color)), marker: null, headlight: null };
      m.cars.forEach((c) => trainRoot.add(c)); trainMeshes.set(t, m);
      if (trainMeshes.size <= 4) { // headlight beam (lit at night); a few trains at most, lights are costly
        const sp = new THREE.SpotLight('#fff1c8', night ? 60 : 0, 70, 0.32, 0.5, 1.4);
        sp.position.set(VEHICLES.loco.len / 2, 1.32 * SCALE.f, 0); sp.target.position.set(VEHICLES.loco.len / 2 + 20 * SCALE.f, 0, 0);
        m.cars[0].add(sp, sp.target); m.headlight = sp;
      }
    }
    const derail = t.halted?.kind === 'derail';
    for (const p of vehiclePoses(t)) {
      const g = m.cars[p.index];
      g.position.copy(V(p.x, p.y, p.z + railTop()));
      // derailments tip the leading cars off the rails
      const lead = t.flipped ? t.vehicles.length - 1 - p.index : p.index;
      const tip = derail && lead < 2 ? (lead ? -0.25 : 0.45) : 0;
      g.rotation.set(tip, p.h * DEG, p.pitch);
      if (tip) g.position.y -= 0.3 * SCALE.f;
    }
    const want = t.halted && t.halted.kind !== 'end' && t.halted.at;
    if (want && !m.marker) {
      const col = derail ? '#ff2a2a' : '#ffb02d';
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2 * SCALE.f, 0.18 * SCALE.f, 8, 32), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.2 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(V(t.halted.at.x, t.halted.at.y, (t.halted.at.z || 0) + 0.5));
      m.marker = ring; trainRoot.add(ring);
    } else if (!want && m.marker) { trainRoot.remove(m.marker); m.marker = null; }
  }
  if (cab && !sim.trains.includes(cabTrain)) { cab = false; cabTrain = null; resetCamera(); }
}

// Signals show their live aspect while trains are running
function updateSignals() {
  for (const L of sigLamps) {
    const on = (liveAspect(L.dev) || L.dev.props.aspect) === L.cn;
    if (L.on === on) continue;
    L.on = on;
    L.mesh.material.color.set(on ? L.col : '#222');
    L.mesh.material.emissive.set(on ? L.col : '#000');
    L.mesh.material.emissiveIntensity = on ? 2 : 0;
  }
}

export function setCab(t) { cabTrain = t || null; cab = !!t; if (!cab) resetCamera(); }
export function cabOn() { return cab; }

function placeCab() {
  const p = cabTrain && cabPose(cabTrain);
  if (!p) return;
  const fwd = V(Math.cos(p.h * DEG), Math.sin(p.h * DEG), 0);
  camera.position.copy(V(p.x, p.y, p.z + railTop() + 1.75 * SCALE.f)).addScaledVector(fwd, 0.4 * SCALE.f); // engineer's eye ~12'8" above rail
  camera.lookAt(camera.position.clone().add(fwd.multiplyScalar(10 * SCALE.f)).add(new THREE.Vector3(0, -0.4 * SCALE.f, 0)));
}

// Point the camera from `eye` at `target` (model coords {x,y,z}); used for inspection and tests
export function lookAt(eye, target) {
  cab = false;
  controls.target.copy(V(target.x, target.y, target.z || 0));
  camera.position.copy(V(eye.x, eye.y, eye.z));
  controls.update();
}

// The layout (no trains, no room floor) for 3D export. With ids, only the scenery items whose
// ids are in the set (a building to 3D-print, say).
export function sceneForExport(ids) {
  if (dirty || !root.children.length) rebuild();
  const g = new THREE.Group();
  for (const o of root.children) {
    if (o.userData.noExport) continue;
    if (ids && !ids.has(o.userData.itemId)) continue;
    g.add(o.clone());
  }
  return g;
}

export function snapshot3D() { return renderer.domElement.toDataURL('image/png'); }
export { THREE };
