# Browser smoke test: python3 tests/browser.test.py  (needs playwright + chrome)
# Serves the app, opens the sample gallery, loads every sample in 2D and 3D and fails on JS errors.
# Then runs trains in the 2D plan, and checks the phone layout and touch input (pinch, double-tap).
import http.server, threading, functools, sys, os
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/ho-shots'
os.makedirs(out, exist_ok=True)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), functools.partial(http.server.SimpleHTTPRequestHandler, directory=root))
threading.Thread(target=srv.serve_forever, daemon=True).start()
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1500, 'height': 900})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    pg.goto('http://127.0.0.1:8765/index.html'); pg.wait_for_timeout(800)
    pg.click('#bDemo'); pg.wait_for_timeout(500)
    pg.screenshot(path=f'{out}/gallery.png')
    n = pg.locator('.sampleCard').count()
    print('cards', n)
    for i in range(n):
        if i: pg.click('#bDemo'); pg.wait_for_timeout(300)
        name = pg.locator('.sampleCard .sTitle').nth(i).inner_text().split('\n')[0]
        pg.locator('.sampleCard').nth(i).click(); pg.wait_for_timeout(600)
        pg.click('#viewSeg [data-view="2d"]'); pg.wait_for_timeout(300)
        pg.click('#tFit'); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{out}/s{i}-2d.png')
        print(name, '| issues:', pg.locator('#issueCount').inner_text(), '|', pg.locator('#issues').inner_text()[:200].replace('\n', ' / '))
        pg.click('#viewSeg [data-view="3d"]'); pg.wait_for_timeout(4000)
        pg.screenshot(path=f'{out}/s{i}-3d.png')
        if pg.locator('#no3d:not(.hidden)').count(): errors.append('3D view did not start')
        else:
            pg.click('#b3Train'); pg.wait_for_timeout(2500)
            pg.screenshot(path=f'{out}/s{i}-3d-train.png'); pg.click('#b3Train')
    # N scale: the header HO | N switch on a sample (asks first), then New offers both scales
    pg.set_viewport_size({'width': 1500, 'height': 900})
    ex = pg.evaluate("() => { const c = document.querySelector('#tdExplore'); c.checked = true; c.dispatchEvent(new Event('change')); const a = document.querySelector('#tdAuto').checked; c.checked = false; c.dispatchEvent(new Event('change')); return a; }")
    print('explore all routes: switches auto-throw on', ex)
    if not ex: errors.append('explore checkbox not wired')
    pg.click('#viewSeg [data-view="2d"]')
    pg.click('#scaleSeg [data-scale="N"]'); pg.wait_for_timeout(300)
    asked = pg.locator('#modal:not(.hidden) .scalePick[data-scale="N"]').count()
    pg.screenshot(path=f'{out}/n-switch.png')
    pg.click('.scalePick[data-scale="N"]'); pg.wait_for_timeout(400)
    pg.click('#bNew'); pg.wait_for_timeout(300)
    offered = pg.locator('#modal:not(.hidden) .scalePick').count()
    pg.screenshot(path=f'{out}/n-new.png')
    pg.click('.scalePick[data-scale="N"]'); pg.wait_for_timeout(400)
    tag = pg.locator('#scaleSeg button.on').inner_text()
    print('scale switch: asked first', asked == 1, '| New offers', offered, 'scales')
    if asked != 1 or offered != 2: errors.append('scale switch / New dialog missing')
    pg.click('#leftTabs [data-tab="track"]')
    kato = pg.locator('#trackList .item', has_text='Kato').count()
    for name in ['Kato straight 248 mm'] * 2 + ['Kato curve R282 mm (11.1") 45°'] * 4 + ['Kato straight 248 mm'] * 2 + ['Kato curve R282 mm (11.1") 45°'] * 4:
        pg.locator('#trackList .item', has_text=name).first.click(); pg.wait_for_timeout(60)
    pg.click('#tFit'); pg.wait_for_timeout(300)
    nst = pg.evaluate("() => { const P = window.hoApp.state.project; return { scale: P.scale, n: P.pieces.length, cats: [...new Set(P.pieces.map(p => p.cat))], minR: P.settings.minRadius }; }")
    print('N scale: badge', tag, '| Kato parts listed', kato, '| project', nst)
    if tag != 'N' or kato < 10 or nst['scale'] != 'N' or nst['n'] != 12: errors.append('N scale project / parts list wrong')
    pg.screenshot(path=f'{out}/n-plan.png')
    pg.click('#viewSeg [data-view="3d"]'); pg.wait_for_timeout(3500)
    if pg.locator('#no3d:not(.hidden)').count(): errors.append('3D view did not start (N)')
    else:
        pg.click('#b3Train'); pg.wait_for_timeout(3000)
        pg.screenshot(path=f'{out}/n-3d-train.png')
        tr = pg.evaluate("() => { const t = window.hoApp.trains()[0]; return t && { len: t.length, odo: t.odo || 0, halted: t.halted && t.halted.msg }; }")
        print('N train:', tr)
        if not tr or tr['len'] > 30 or tr['halted']: errors.append('N train wrong: %s' % tr)
        pg.click('#b3Train')
    pg.click('#viewSeg [data-view="2d"]')
    # bridge snapping: load the figure 8, drop a girder bridge near a raised track, expect it aligned at track height
    pg.click('#viewSeg [data-view="2d"]'); pg.click('#bDemo'); pg.wait_for_timeout(300)
    pg.locator('.sampleCard').nth(1).click(); pg.wait_for_timeout(500)
    pt = pg.evaluate('''() => { const {state, ed} = window.hoApp; const pc = state.project.pieces.find(p => p.z > 2 && p.kind === 'straight');
      const r = document.querySelector('#plan').getBoundingClientRect(); const a = pc.rot * Math.PI / 180;
      const wx = pc.x + Math.cos(a) * 5 + 1, wy = pc.y + Math.sin(a) * 5;   // 1" off the centreline
      return { x: r.left + wx * ed.s + ed.tx, y: r.top + ed.ty - wy * ed.s, z: pc.z + pc.grade / 100 * 5, rot: pc.rot }; }''')
    pg.click('#leftTabs [data-tab="scenery"]'); pg.click('[data-place="scenery:girder"]')
    pg.mouse.click(pt['x'], pt['y']); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    o = pg.evaluate('() => { const s = window.hoApp.state.project.scenery; return s[s.length - 1]; }')
    ok = o['type'] == 'girder' and abs(o['base'] - pt['z']) < 0.15 and abs(((o['rot'] - pt['rot']) % 180 + 180) % 180) < 1
    print('bridge snap:', 'OK' if ok else 'FAIL', {k: o[k] for k in ('type', 'base', 'rot')}, 'track z %.2f rot %.1f' % (pt['z'], pt['rot']))
    if not ok: errors.append('bridge did not snap to track')
    pg.screenshot(path=f'{out}/bridge-snap.png')

    # test run in the 2D plan: two trains on the spiral sample, signals go live
    pg.click('#bDemo'); pg.wait_for_timeout(300); pg.locator('.sampleCard').nth(2).click(); pg.wait_for_timeout(500)
    if pg.locator('#trainDock.hidden').count(): pg.click('#tTrains')
    pg.select_option('#tdConsist', 'freight'); pg.click('#tdAdd')
    pg.evaluate('''() => { const { state: s, trains } = window.hoApp; const t = trains()[0]; const h = window.hoApp.trackPose(t.head.pieceId, t.head.route, t.head.d);
      const far = s.project.pieces.filter(p => p.kind === 'straight' && p.level === 'L0').sort((a, b) => Math.hypot(b.x - h.x, b.y - h.y) - Math.hypot(a.x - h.x, a.y - h.y))[0];
      s.selection = new Set([far.id]); }''')
    pg.select_option('#tdConsist', 'pass'); pg.click('#tdAdd')
    pg.check('#tdAuto')
    for i in range(2): pg.locator('.tdCtl input[type=range]').nth(i).fill('50')
    pg.wait_for_timeout(5000)
    st = pg.evaluate('() => window.hoApp.trains().map(t => [t.name, t.status, +t.speed.toFixed(2)])')
    print('2D trains:', st)
    if len(st) != 2 or not any(x[2] > 0 for x in st): errors.append('trains did not run in the 2D plan: %s' % st)
    if any(x[1].startswith('Derailed') for x in st): errors.append('a train derailed: %s' % st)
    pg.screenshot(path=f'{out}/trains-2d.png')
    pg.click('#tdClear')

    # phone: drawers, touch pinch-zoom and double-tap to throw a turnout
    ph = b.new_context(viewport={'width': 390, 'height': 800}, has_touch=True, is_mobile=True, device_scale_factor=2).new_page()
    ph.on('pageerror', lambda e: errors.append('phone: ' + str(e)))
    ph.goto('http://127.0.0.1:8765/index.html'); ph.wait_for_timeout(800)
    ph.click('#bDemo'); ph.wait_for_timeout(300); ph.locator('.sampleCard').nth(2).tap(); ph.wait_for_timeout(500)
    ph.screenshot(path=f'{out}/phone-plan.png')
    left_hidden = ph.evaluate('() => document.querySelector("#left").getBoundingClientRect().right <= 0')
    ph.tap('#bLeft'); ph.wait_for_timeout(400)
    left_shown = ph.evaluate('() => document.querySelector("#left").getBoundingClientRect().left >= 0')
    ph.screenshot(path=f'{out}/phone-drawer.png')
    ph.locator('#scrim').tap(position={'x': 375, 'y': 300}); ph.wait_for_timeout(300)
    print('phone drawer: hidden at start', left_hidden, '| slides in', left_shown)
    if not (left_hidden and left_shown): errors.append('phone drawer did not slide in/out')
    pinch = ph.evaluate('''async () => {
      const c = document.querySelector('#plan'), r = c.getBoundingClientRect(), ed = window.hoApp.ed;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, s0 = ed.s;
      const ev = (type, id, x, y) => (type === 'pointerdown' ? c : window).dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: id === 1 }));
      ev('pointerdown', 1, cx - 30, cy); ev('pointerdown', 2, cx + 30, cy);
      for (let k = 1; k <= 10; k++) { ev('pointermove', 1, cx - 30 - 6 * k, cy); ev('pointermove', 2, cx + 30 + 6 * k, cy); }
      ev('pointerup', 1, cx - 90, cy); ev('pointerup', 2, cx + 90, cy);
      return [s0, ed.s];
    }''')
    print('pinch zoom: scale %.2f -> %.2f' % tuple(pinch))
    if not pinch[1] > pinch[0] * 1.8: errors.append('pinch zoom did not zoom in')
    thrown = ph.evaluate('''async () => {
      const { state, ed } = window.hoApp, c = document.querySelector('#plan'), r = c.getBoundingClientRect();
      const pc = state.project.pieces.find(p => p.kind === 'turnout');  // spiral sample yard
      const w = window.hoApp.trackPose(pc.id, 0, 2); const x = r.left + w.x * ed.s + ed.tx, y = r.top + ed.ty - w.y * ed.s;
      const before = pc.state || 0;
      for (let i = 0; i < 2; i++) { c.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 5 + i, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
        window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 5 + i, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })); }
      return [before, pc.state || 0];
    }''')
    print('double-tap turnout: state', thrown)
    if thrown[0] == thrown[1]: errors.append('double-tap did not throw the turnout')
    ph.tap('#tTrains'); ph.tap('#tdAdd'); ph.wait_for_timeout(300)
    ph.screenshot(path=f'{out}/phone-trains.png')
    b.close()
srv.shutdown()
# three.js is bundled in vendor/, so the 3D view must load offline too; only the favicon may 404
offline = ('favicon', 'status of 404')
errors = [e for e in errors if not any(k in e for k in offline)]
print('JS errors:', errors if errors else 'none')
sys.exit(1 if errors else 0)
