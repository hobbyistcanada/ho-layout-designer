// Downloads and printing: vector plan (SVG, for printing, CAD or a laser cutter), a printable plan
// on one page, full-size (1:1) templates tiled over several sheets, and 3D models (GLB for
// Blender/SketchUp, STL for 3D printing).
import { state, getCache } from './model.js';
import { SCALE, TRACK_BY_ID, DEVICE_BY_ID } from './catalog.js';
import { sampleRoute, toWorld } from './geometry.js';
import { devicePose } from './editor2d.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = (v) => (Math.round(v * 1000) / 1000).toString();
const DEG = Math.PI / 180;

// ---------- geometry for drawing ----------
function pieceLines(c, step) {
  return c.g.routes.map((r) => sampleRoute(r, step).map((lp) => ({ ...toWorld(c.pc, lp), d: lp.d })));
}
const offset = (pts, o) => pts.map((p) => ({ x: p.x - Math.sin(p.h * DEG) * o, y: p.y + Math.cos(p.h * DEG) * o }));
const poly = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)} ${f(-p.y)}`).join('');

function bounds(ids, trackOnly = false) {
  const P = state.project, xs = [], ys = [];
  const add = (p) => { xs.push(p.x); ys.push(p.y); };
  if (!ids && !trackOnly) P.board.outline.forEach(add);
  for (const c of getCache().map.values()) {
    if (ids && !ids.has(c.pc.id)) continue;
    c.samples.flat().forEach(add);
  }
  if (ids) for (const o of P.scenery) if (ids.has(o.id)) { add({ x: o.x - o.w / 2, y: o.y - o.d / 2 }); add({ x: o.x + o.w / 2, y: o.y + o.d / 2 }); }
  if (!xs.length) return null;
  return { x0: Math.min(...xs) - 1, y0: Math.min(...ys) - 1, x1: Math.max(...xs) + 1, y1: Math.max(...ys) + 1 };
}

// SVG body of the plan in model inches (y flipped so north is up). `full` adds rails and every
// tie (for 1:1 templates); otherwise roadbed bands, centrelines and labels for an overview.
export function planBody({ full = false, ids = null, color = true } = {}) {
  const P = state.project, out = [];
  const lv = Object.fromEntries(P.levels.map((l) => [l.id, l]));
  if (!ids && P.board.outline.length > 2) out.push(`<path d="${poly(P.board.outline)}Z" fill="${color ? '#f3ead8' : 'none'}" stroke="#6b5435" stroke-width="${full ? 0.06 : 0.25}"/>`);
  if (!full) { // scenery outlines under the track
    for (const o of P.scenery) {
      if (ids && !ids.has(o.id)) continue;
      const a = (o.rot || 0);
      const round = ['water', 'hill'].includes(o.shape);
      const shape = round ? `<ellipse cx="0" cy="0" rx="${f(o.w / 2)}" ry="${f(o.d / 2)}"/>` : `<rect x="${f(-o.w / 2)}" y="${f(-o.d / 2)}" width="${f(o.w)}" height="${f(o.d)}"/>`;
      out.push(`<g transform="translate(${f(o.x)} ${f(-o.y)}) rotate(${f(-a)})" fill="${color ? o.color : 'none'}" fill-opacity="0.35" stroke="#555" stroke-width="0.08">${shape}</g>`);
      if (o.props?.name && !round) out.push(`<text x="${f(o.x)}" y="${f(-o.y)}" font-size="1.2" text-anchor="middle" fill="#333">${esc(o.props.name)}</text>`);
    }
  }
  const cache = getCache();
  for (const c of [...cache.map.values()].sort((a, b) => a.pc.z - b.pc.z)) {
    if (ids && !ids.has(c.pc.id)) continue;
    const L = lv[c.pc.level], col = color && L ? L.color : '#222';
    const lines = pieceLines(c, full ? 0.25 : 0.5);
    for (const pts of lines) {
      if (pts.length < 2) continue;
      const band = [...offset(pts, SCALE.ballastW / 2), ...offset(pts, -SCALE.ballastW / 2).reverse()];
      out.push(`<path d="${poly(band)}Z" fill="${color ? '#d9d4cc' : 'none'}" fill-opacity="0.85" stroke="${col}" stroke-width="${full ? 0.03 : 0.08}"/>`);
      if (full) {
        for (const lp of sampleRoute(c.g.routes[lines.indexOf(pts)], SCALE.tieSpacing)) {
          const w = toWorld(c.pc, lp), nx = -Math.sin(w.h * DEG) * SCALE.tieLen / 2, ny = Math.cos(w.h * DEG) * SCALE.tieLen / 2;
          out.push(`<line x1="${f(w.x - nx)}" y1="${f(-(w.y - ny))}" x2="${f(w.x + nx)}" y2="${f(-(w.y + ny))}" stroke="#8a6d4f" stroke-width="${f(SCALE.tieWidth)}"/>`);
        }
        for (const s of [SCALE.gauge / 2, -SCALE.gauge / 2]) out.push(`<path d="${poly(offset(pts, s))}" fill="none" stroke="#222" stroke-width="0.04"/>`);
      }
      out.push(`<path d="${poly(pts)}" fill="none" stroke="${col}" stroke-width="${full ? 0.02 : 0.12}" stroke-dasharray="${full ? '0.3 0.15' : 'none'}"/>`);
    }
    // labels: turnout names, and heights at the ends of raised or graded track (for risers)
    const nm = c.pc.props?.name;
    const mid = lines[0][Math.floor(lines[0].length / 2)];
    if (nm) out.push(`<text x="${f(mid.x)}" y="${f(-mid.y - 1.3)}" font-size="${full ? 0.4 : 1.4}" text-anchor="middle" fill="#000" font-weight="bold">${esc(nm)}</text>`);
    if (Math.abs(c.pc.z) > 0.05 || Math.abs(c.pc.grade) > 0.01) {
      for (const e of c.eps) out.push(`<text x="${f(e.x)}" y="${f(-e.y + (full ? 0.9 : 1.6))}" font-size="${full ? 0.3 : 1.0}" text-anchor="middle" fill="#7a2020">${f(Math.round(e.z * 100) / 100)}"</text>`);
    }
    if (full) out.push(`<text x="${f(mid.x)}" y="${f(-mid.y + 1.4)}" font-size="0.28" text-anchor="middle" fill="#555">${esc(TRACK_BY_ID[c.pc.cat]?.name || c.pc.kind)}</text>`);
  }
  for (const d of P.devices) {
    if (ids && !(d.pieceId && ids.has(d.pieceId))) continue;
    const p = devicePose(d), cat = DEVICE_BY_ID[d.type];
    out.push(`<circle cx="${f(p.x)}" cy="${f(-p.y)}" r="${full ? 0.25 : 0.7}" fill="${color ? cat?.color || '#888' : '#fff'}" stroke="#000" stroke-width="0.05"/>`);
    const label = [d.props?.name, d.props?.address && '@' + d.props.address].filter(Boolean).join(' ');
    if (label) out.push(`<text x="${f(p.x + (full ? 0.35 : 0.9))}" y="${f(-p.y - 0.3)}" font-size="${full ? 0.3 : 1.0}" fill="#000">${esc(label)}</text>`);
  }
  return out.join('\n');
}

function grid(b, step, w) {
  const out = [];
  for (let x = Math.ceil(b.x0 / step) * step; x <= b.x1; x += step) out.push(`<line x1="${x}" y1="${f(-b.y1)}" x2="${x}" y2="${f(-b.y0)}"/>`);
  for (let y = Math.ceil(b.y0 / step) * step; y <= b.y1; y += step) out.push(`<line x1="${f(b.x0)}" y1="${-y}" x2="${f(b.x1)}" y2="${-y}"/>`);
  return `<g stroke="#9bb" stroke-width="${w}" opacity="0.6">${out.join('')}</g>`;
}

// ---------- SVG download (real inches: imports at true size into Inkscape, LightBurn, CAD) ----------
export function planSVG() {
  const b = bounds(null);
  if (!b) return null;
  const W = b.x1 - b.x0, H = b.y1 - b.y0;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}in" height="${f(H)}in" viewBox="${f(b.x0)} ${f(-b.y1)} ${f(W)} ${f(H)}" font-family="Arial, sans-serif">
<title>${esc(state.project.name)} – ${SCALE.name} layout plan (1 unit = 1 inch)</title>
${grid(b, 12, 0.05)}
${planBody({})}
</svg>`;
}

// ---------- printing ----------
export const PAPERS = { letter: { name: 'Letter (8.5 × 11 in)', w: 8.5, h: 11 }, a4: { name: 'A4 (210 × 297 mm)', w: 8.27, h: 11.69 }, legal: { name: 'Legal (8.5 × 14 in)', w: 8.5, h: 14 }, tabloid: { name: 'Tabloid (11 × 17 in)', w: 11, h: 17 } };
const MARGIN = 0.4, OVERLAP = 0.5;

// How many sheets a 1:1 print needs
// Track points, to leave out sheets with no track on them
function trackPoints(ids) {
  const pts = [];
  for (const c of getCache().map.values()) if (!ids || ids.has(c.pc.id)) for (const arr of c.samples) for (let i = 0; i < arr.length; i += 2) pts.push(arr[i]);
  return pts;
}
function tiles(t, pts) {
  const out = [];
  for (let r = 0; r < t.rows; r++) for (let c = 0; c < t.cols; c++) {
    const x0 = t.b.x0 + c * (t.w - OVERLAP), yTop = t.b.y1 - r * (t.h - OVERLAP);
    const pad = SCALE.ballastW;
    if (pts.some((p) => p.x > x0 - pad && p.x < x0 + t.w + pad && p.y < yTop + pad && p.y > yTop - t.h - pad)) out.push({ r, c, x0, yTop });
  }
  return out;
}
export function templatePages(paper, ids) {
  const b = bounds(ids, true);
  if (!b) return null;
  const P = PAPERS[paper], uw = P.w - 2 * MARGIN, uh = P.h - 2 * MARGIN - 0.35; // room for the page label
  // try both orientations of the sheet, keep the one with fewer pages
  const fit = (w, h) => ({ cols: Math.max(1, Math.ceil((b.x1 - b.x0 - OVERLAP) / (w - OVERLAP))), rows: Math.max(1, Math.ceil((b.y1 - b.y0 - OVERLAP) / (h - OVERLAP))), w, h });
  const a = fit(uw, uh), c = fit(uh + 0.35, uw - 0.35);
  const pts = trackPoints(ids);
  const ta = tiles({ ...a, b }, pts).length, tc = tiles({ ...c, b }, pts).length;
  const best = ta <= tc ? { ...a, landscape: false } : { ...c, landscape: true };
  const list = tiles({ ...best, b }, pts);
  return { ...best, b, list, pages: list.length };
}

function printDoc(pageCss, pagesHtml) {
  document.getElementById('printArea')?.remove();
  const st = document.getElementById('printStyle') || Object.assign(document.createElement('style'), { id: 'printStyle' });
  st.textContent = `@page { ${pageCss} }`;
  document.head.append(st);
  const div = document.createElement('div');
  div.id = 'printArea';
  div.innerHTML = pagesHtml;
  document.body.append(div);
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); div.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => { try { window.print(); } catch (e) { done(); } }, 50);
}

// Whole plan on one sheet (landscape) with a title block and 1 ft grid
export function printPlan(paper = 'letter') {
  const b = bounds(null);
  if (!b) return false;
  const P = PAPERS[paper], W = b.x1 - b.x0, H = b.y1 - b.y0;
  const pw = P.h - 2 * MARGIN, ph = P.w - 2 * MARGIN - 0.9; // landscape, title block below
  const s = Math.min(pw / W, ph / H);
  const date = new Date().toLocaleDateString();
  const html = `<div class="pp">
  <svg xmlns="http://www.w3.org/2000/svg" width="${f(W * s)}in" height="${f(H * s)}in" viewBox="${f(b.x0)} ${f(-b.y1)} ${f(W)} ${f(H)}" font-family="Arial, sans-serif">${grid(b, 12, 0.08)}${planBody({})}</svg>
  <div class="ptitle"><b>${esc(state.project.name || SCALE.name + ' layout')}</b> · ${SCALE.name} scale 1:${SCALE.scale} · printed at 1:${Math.round(1 / s)} (1 grid square = 1 ft) · ${(W / 12).toFixed(1)} × ${(H / 12).toFixed(1)} ft · ${state.project.pieces.length} track parts · ${date}<br><span>Numbers in red are rail heights in inches above the base level. Made with the Layout Designer (HO &amp; N) – designer.hobbyistcanada.ca</span></div>
</div>`;
  printDoc(`size: ${paper === 'a4' ? 'A4' : paper} landscape; margin: ${MARGIN}in`, html);
  return true;
}

// Full-size templates: the layout at 1:1, tiled over sheets that overlap by ½" so they can be
// taped together and laid on the benchwork. Print at 100 % ("Actual size").
export function printTemplates(paper = 'letter', ids = null) {
  const t = templatePages(paper, ids);
  if (!t) return false;
  const body = planBody({ full: true, ids, color: false });
  const pages = [];
  const total = t.pages;
  t.list.forEach(({ r, c, x0, yTop }, k) => {
    const n = k + 1;
    const marks = [];
    // overlap guides: dashed lines where the next sheet's edge falls, and corner crop marks
    if (c < t.cols - 1) marks.push(`<line x1="${f(x0 + t.w - OVERLAP)}" y1="${f(-yTop)}" x2="${f(x0 + t.w - OVERLAP)}" y2="${f(-yTop + t.h)}" stroke="#c00" stroke-width="0.012" stroke-dasharray="0.15 0.1"/>`);
    if (r < t.rows - 1) marks.push(`<line x1="${f(x0)}" y1="${f(-yTop + t.h - OVERLAP)}" x2="${f(x0 + t.w)}" y2="${f(-yTop + t.h - OVERLAP)}" stroke="#c00" stroke-width="0.012" stroke-dasharray="0.15 0.1"/>`);
    marks.push(`<rect x="${f(x0)}" y="${f(-yTop)}" width="${f(t.w)}" height="${f(t.h)}" fill="none" stroke="#999" stroke-width="0.01"/>`);
    if (n === 1) marks.push(`<g transform="translate(${f(x0 + 0.3)} ${f(-yTop + 0.3)})"><rect width="1" height="1" fill="none" stroke="#000" stroke-width="0.02"/><text x="1.15" y="0.6" font-size="0.22">← must measure exactly 1 inch (25.4 mm)</text></g>`);
    pages.push(`<div class="pp tile"><div class="plabel">Sheet ${n} of ${total} · row ${r + 1}, column ${c + 1} · ${esc(state.project.name || SCALE.name + ' layout')} · full size (1:1) · tape over the red dashed line of the next sheet</div>
<svg xmlns="http://www.w3.org/2000/svg" width="${f(t.w)}in" height="${f(t.h)}in" viewBox="${f(x0)} ${f(-yTop)} ${f(t.w)} ${f(t.h)}" font-family="Arial, sans-serif">${grid({ x0, x1: x0 + t.w, y0: yTop - t.h, y1: yTop }, 1, 0.006)}${body}${marks.join('')}</svg></div>`);
  });
  printDoc(`size: ${paper === 'a4' ? 'A4' : paper} ${t.landscape ? 'landscape' : 'portrait'}; margin: ${MARGIN}in`, pages.join(''));
  return true;
}

// ---------- 3D ----------
// GLB: whole scene (no trains) in metres at true model size; opens in Blender, SketchUp,
// Windows 3D Viewer, and on websites (<model-viewer>).
export async function exportGLB(v3d, THREE) {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const src = v3d.sceneForExport(null);
  const wrap = new THREE.Group();
  wrap.scale.setScalar(0.0254); // inches -> metres
  wrap.add(src);
  return new Promise((resolve, reject) => new GLTFExporter().parse(wrap, (r) => resolve(new Blob([r], { type: 'model/gltf-binary' })), reject, { binary: true, onlyVisible: true }));
}
// STL: millimetres, Z up. With buildings/scenery selected only those are exported (ideal for
// printing a structure); otherwise the whole layout without the room floor.
export async function exportSTL(v3d, THREE, ids) {
  const { STLExporter } = await import('three/addons/exporters/STLExporter.js');
  const src = v3d.sceneForExport(ids && ids.size ? ids : null);
  const wrap = new THREE.Group();
  wrap.scale.setScalar(25.4); // inches -> mm
  wrap.rotation.x = Math.PI / 2; // three.js is Y-up, slicers expect Z-up
  wrap.add(src);
  wrap.updateMatrixWorld(true);
  const data = new STLExporter().parse(wrap, { binary: true });
  return new Blob([data], { type: 'model/stl' });
}
