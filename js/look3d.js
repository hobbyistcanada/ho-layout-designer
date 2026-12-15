// Look of the 3D view: quality levels, procedural textures (drawn on canvases, no image files),
// sky and lighting helpers. Everything here is generated at start-up, so the app stays a handful
// of static files.
import * as THREE from 'three';

// ---------- quality ----------
// "auto" picks low on phones and small touch screens (battery and frame rate), high elsewhere.
const KEY = 'ho-layout-designer:quality';
export function qualitySetting() { try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; } }
export function setQualitySetting(v) { try { localStorage.setItem(KEY, v); } catch (e) { /* ignore */ } }
export function resolveQuality(v = qualitySetting()) {
  if (v === 'high' || v === 'low') return v;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 700;
  return coarse && small ? 'low' : 'high';
}

// ---------- seeded noise ----------
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// smooth value noise on a wrapping grid (tiles seamlessly)
function valueNoise(size, cells, seed) {
  const r = rng(seed), g = [];
  for (let i = 0; i < cells * cells; i++) g.push(r());
  const at = (x, y) => g[((y % cells) + cells) % cells * cells + ((x % cells) + cells) % cells];
  const sm = (t) => t * t * (3 - 2 * t);
  return (px, py) => {
    const x = (px / size) * cells, y = (py / size) * cells;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = sm(x - x0), fy = sm(y - y0);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}
function fbm(size, seed, octaves = [4, 8, 16, 32]) {
  const ns = octaves.map((c, i) => valueNoise(size, c, seed + i * 97));
  return (x, y) => { let v = 0, a = 0.5, t = 0; for (const n of ns) { v += n(x, y) * a; t += a; a *= 0.5; } return v / t; };
}

function canvas(size) { const c = document.createElement('canvas'); c.width = c.height = size; return c; }
function paint(size, fn) {
  const c = canvas(size), ctx = c.getContext('2d'), img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, g, b] = fn(x, y), i = (y * size + x) * 4;
    img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function tex(c, repeat, color = true, aniso = 4) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Grayscale detail maps: multiplied with each material's own colour, so the user's chosen
// colours still apply (board colour, hill colour …). Mean brightness ~0.85.
const cache = new Map();
function once(key, make) { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); }

export const detail = {
  // grass / static grass with clumps and darker patches
  grass: () => once('grass', () => {
    const n = fbm(256, 11), r = rng(5);
    return tex(paint(256, (x, y) => { const v = 0.62 + n(x, y) * 0.38 + (r() - 0.5) * 0.18; const g = Math.max(0, Math.min(1, v)) * 255; return [g * 0.92, g, g * 0.86]; }), 1);
  }),
  // ballast: tight stony grain
  ballast: () => once('ballast', () => {
    const n = fbm(128, 21, [16, 32, 64]), r = rng(9);
    return tex(paint(128, (x, y) => { const v = 0.55 + n(x, y) * 0.35 + (r() - 0.5) * 0.35; const g = Math.max(0, Math.min(1, v)) * 255; return [g, g * 0.97, g * 0.93]; }), 1);
  }),
  // wood grain along x
  wood: () => once('wood', () => {
    const n = valueNoise(128, 8, 31), r = rng(3);
    return tex(paint(128, (x, y) => { const v = 0.7 + Math.sin((y / 128) * 40 + n(x, y) * 6) * 0.12 + (r() - 0.5) * 0.08; const g = v * 255; return [g, g * 0.95, g * 0.9]; }), 1);
  }),
  // rock: layered strata with cracks
  rock: () => once('rock', () => {
    const n = fbm(256, 41, [4, 8, 16, 32, 64]);
    return tex(paint(256, (x, y) => { const s = Math.abs(Math.sin((y / 256) * 18 + n(x, y) * 5)); const v = 0.55 + n(x, y) * 0.4 - (s < 0.08 ? 0.25 : 0); const g = Math.max(0, Math.min(1, v)) * 255; return [g, g * 0.97, g * 0.92]; }), 1);
  }),
  // concrete / plaster floor
  concrete: () => once('concrete', () => {
    const n = fbm(256, 51), r = rng(13);
    return tex(paint(256, (x, y) => { const v = 0.8 + n(x, y) * 0.18 + (r() - 0.5) * 0.06; const g = v * 255; return [g, g, g]; }), 1);
  }),
  // clapboard siding for buildings
  siding: () => once('siding', () => {
    const r = rng(17);
    return tex(paint(128, (x, y) => { const v = (y % 16) < 2 ? 0.7 : 0.92 + (r() - 0.5) * 0.06; const g = v * 255; return [g, g, g]; }), 1);
  }),
  // roof shingles
  shingle: () => once('shingle', () => {
    const r = rng(19);
    return tex(paint(128, (x, y) => { const row = Math.floor(y / 16), off = row % 2 ? 8 : 0; const edge = (y % 16) < 2 || ((x + off) % 16) < 1; const v = edge ? 0.55 : 0.8 + (r() - 0.5) * 0.15; const g = v * 255; return [g, g, g]; }), 1);
  }),
};

// Water: normal map from noise, scrolled each frame for gentle ripples
export const waterNormal = () => once('waterN', () => {
  const n = fbm(256, 61, [8, 16, 32]);
  const h = (x, y) => n(((x % 256) + 256) % 256, ((y % 256) + 256) % 256);
  const t = tex(paint(256, (x, y) => {
    const dx = (h(x + 1, y) - h(x - 1, y)) * 6, dy = (h(x, y + 1) - h(x, y - 1)) * 6;
    const l = Math.hypot(dx, dy, 1);
    return [(-dx / l * 0.5 + 0.5) * 255, (-dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255];
  }), 1, false);
  return t;
});

// Sky: vertical gradient (day or night), used as the scene background
export function skyTexture(night) {
  return once(night ? 'skyN' : 'skyD', () => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const ctx = c.getContext('2d'), g = ctx.createLinearGradient(0, 0, 0, 256);
    if (night) { g.addColorStop(0, '#05070f'); g.addColorStop(0.55, '#0d1630'); g.addColorStop(1, '#1b2440'); }
    else { g.addColorStop(0, '#5d9bd6'); g.addColorStop(0.55, '#a9cdee'); g.addColorStop(1, '#e8eef2'); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
  });
}

// Planar UVs in world inches for big flat-ish meshes, so a detail map repeats at a fixed size
// (scale = inches per texture tile) instead of stretching over the whole mesh.
export function worldUV(geo, scale, axes = 'xz') {
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const a = axes === 'xz' ? p.getX(i) : axes === 'xy' ? p.getX(i) : p.getZ(i);
    const b = axes === 'xz' ? p.getZ(i) : p.getY(i);
    uv[i * 2] = a / scale; uv[i * 2 + 1] = b / scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
// Box UVs scaled to the box's size so siding/shingles keep a real-world size on every face
export function boxUV(geo, sx, sy, sz, scale) {
  const uv = geo.attributes.uv;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z (4 verts each)
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] / scale, uv.getY(i) * dims[f][1] / scale);
  }
  uv.needsUpdate = true;
  return geo;
}

// Small deterministic jitter from an id (tree colours, sizes)
export function jitter(id, k = 0) {
  let h = 2166136261 ^ k;
  for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}
export { mix, hex };
