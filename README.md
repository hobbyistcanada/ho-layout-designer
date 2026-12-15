# 🚂 HO & N Layout Designer

**Try it:** https://hobbyistcanada.github.io/ho-layout-designer/

A free, browser-based planner for **HO scale (1:87.1)** and **N scale (1:160)** model railroad layouts. Draw benchwork of any shape, lay generic sectional and flex track, stack multiple levels with grades, place signals and sensors, check the result in 3D and give it a **test run with several trains**. It works with a mouse or a touch screen, on a desktop, tablet or phone. There's nothing to install and no build step: it's plain HTML and JavaScript, and it works offline once loaded.

![2D plan](docs/screenshot-2d.png)

![Test run with two trains and live signals](docs/screenshot-trains.png)

![3D view at night](docs/screenshot-3d-night.png)

## Features

| Area | What you can do |
|---|---|
| **Benchwork** | Presets (rectangle, L, U, T/peninsula, hollow-core door, and a 96×42 + 20×40 L-shape) or **draw any polygon**. Drag corners, double-click an edge to add a corner, right-click a corner to delete it. Edge lengths and area are shown. |
| **Scales** | Pick **HO** or **N** when you press **New**. The parts list, train lengths and speeds, building and tree sizes, signals, tunnel portals and the design rules (minimum radius, overhead clearance, track centres) all follow the scale. Saved files remember their scale; older files open as HO. |
| **Track library** | **N:** Kato Unitrack straights (248/186/124/64/62/45.5/29 mm), curves R249/R282/R315/R348 (45°), R381 (30°), R481 and R718 (15°), Kato #4 (R481) and #6 (R718) turnouts and #2 wye, Atlas 9¾"/11"/19" curves, code 55 #5/#7/#10 turnouts with true frog angles, 21¼/15" curved turnouts, 15/30/90° crossings, 30" flex, bumpers and a 7½" turntable. **HO:** generic track: straights (3–18"), editable flex, curves R15/18/22/24/26/30", editable curved flex, sectional 18R turnouts, #4 and #6 turnouts (L/R), #4 wye, curved turnouts, 30/45/90° crossings, bumpers, and a turntable with editable stall angles. |
| **Fast track laying** | Click a red open end to select it, then click parts in the library. Each part snaps on and the next open end is selected for you. **F** flips the last part (curve direction or turnout orientation). Dragging a part near an open end snaps it into place. |
| **Multi-level** | Any number of levels with colour, default height, show/hide and "dim other levels". Set a **laying grade** (for example +2%) and new track climbs as you lay it. Heights and grades are labelled on the plan. |
| **Control & sensors** | Turnouts get a position (normal/thrown), an address or pin, and a motor type. Place 2- and 3-aspect signals, dwarf signals, **train passing sensors** (IR/reed/Hall/…), **home / end-of-travel sensors**, occupancy-detection blocks, power feeders, insulated rail gaps, uncouplers and crossing gates. Everything snaps to the track and moves with it. |
| **Control table** | One table of every turnout, signal and sensor with its address or pin, exportable as CSV for wiring, Arduino sketches or JMRI. |
| **Scenery** | Houses, station, factory, engine house, water tower, platform, street lights, trees, roads, ponds, rivers, hills, mountains and tunnel portals. All are resizable and recolourable, and the real-world size is shown. |
| **Bridges** | Plate-girder bridge, through-truss bridge and timber trestle. Drop one on a track and it centres itself, lines up with the rails and takes the track's height; the 3D view draws abutments or trestle bents down to the ground instead of plain piers. |
| **Realism checks** | Physics and civil-engineering rules of thumb: the tallest car must clear the **underside** of the deck or bridge above (car height + deck thickness), **effective grade** on curves (grade + 32/R curve drag, John Allen's rule), **vertical kinks** where the grade changes abruptly, **S-curves** without a car-length straight, parallel tracks closer than 2" (sideswipe), buildings / trees / portals / bridge abutments and trestle bents **fouling the track**, track running through water, floating buildings, tunnel mouths without portals and raised track with no room for supports. |
| **Design checks** | Flags curves under your minimum radius, grades over your maximum, **too little vertical clearance** where levels cross, tracks overlapping at the same height, track running off the benchwork, open ends, and turnouts without an address. Click an issue to jump to it. |
| **3D view** | Three.js scene with benchwork, ballast, ties, rails, sub-roadbed and **piers under raised track**, scenery and signals (lit by aspect). Orbit, top view, **night mode** (street lights glow), **test trains** that follow connections and turnout settings and **stop or derail where a real train would** (hits a low deck or structure, runs off an open end or a misaligned joint, runs through a turnout set against it, S-curve, vertical kink, curve too tight, stalls on a steep curved grade, drives into water) with a message and a marker, and a **cab ride** camera for any train, in which turnouts show which way they are set. Raised track stands on posts that never land on a lower track (two-post bents beside the track where needed, as on a real helix). Hills and mountains get **railway earthworks automatically**: tunnels are found along each run of track (daylight gaps under 16" are bored through, stubs under 10" opened out), a **portal** is placed at every mouth, rock is kept over every bore, cuttings with 63° rock sides stop at the portal face, and hillside track sits on an embankment instead of plywood. |
| **3D graphics** | Textured grass, ballast, weathered ties, steel rails, rock faces and wood, a sky with soft reflections, rippling water, windows and doors on buildings, detailed diesels, boxcars, hoppers, tank cars, coaches and cabooses, and leafy or tiered trees. **Night mode** lights up windows, street lamps, signals and train headlights with a glow. A quality switch (*Auto* picks *Low* on phones) keeps it smooth everywhere. |
| **Test runs** | Open **🚂 Trains** in the 2D plan or the 3D view and add as many trains as you like: freight, passenger (85 ft coaches), local, light engine or a long 2-loco freight. Each has a **throttle in scale mph**, **forward / reverse** and an emergency stop, and speeds up and slows down with momentum. Trains stop by themselves (automatic train stop) at **red signals**, bumpers, the end of the track, turnouts set against them and **trains ahead**; "auto-throw turnouts" lines trailing turnouts for them (and clears a signal that is red only because a turnout is set against the train). **"Explore all routes"** sends trains down every branch in turn: each turnout is switched to its next route just before a train reaches the points (never under a train), a train backs out of a dead-end siding by itself, and when a whole lap finds nothing new it turns round so turnouts facing the other way get used too. **Signals change live** with block occupancy (red when the block to the next signal is occupied or a turnout in it is against you, yellow when the next one is red). Derailments and collisions are marked where they happen, with *Show on plan* and *Re-rail & back up*. Ride in the cab of any train in 3D. |
| **Siding lengths** | A table of every run between turnouts and every spur, with its usable length and how many 50 ft cars fit behind a locomotive (CSV export). |
| **Reverse loops** | Finds track that turns trains back on themselves (balloon loops, wyes, crossovers back to the same line), which shorts the rails, and says where to add a reversing section. Insulated gaps in both rails on the loop turn the warning into a wiring note. |
| **Touch & phones** | Pinch to zoom, drag to pan or move, tap to lay track, double-tap to throw a turnout, long-press to delete a board corner. On narrow screens the side panels slide in from ☰ and ⚙. |
| **Download & print** | One **⬇ Download** button for everything: **print the plan** on one sheet (or save it as a PDF) with a 1 ft grid, names, addresses and rail heights. **Full-size 1:1 templates** with rails, ties and heights, tiled over Letter / A4 / Legal / Tabloid sheets (empty sheets left out, 1-inch check square, overlap guides), for the whole layout or the selected track. **Plan as SVG** at true size for Inkscape, LightBurn (laser-cut roadbed) or CAD. **3D model (.glb)** for Blender / SketchUp and **3D print file (.stl, mm)** of the whole layout or just the selected buildings. Project .json and parts / control / siding CSVs. |
| **Parts list** | Counts of sectional pieces, flex track needed (with 10% waste), joiners, devices and scenery, exportable as CSV. |
| **Files** | Autosaves in the browser. Save/Open `.json` projects you can keep in this repo. Export a PNG of the plan or the 3D view. Undo/redo (Ctrl+Z / Ctrl+Y). |

## Laying track on a grade

The **Laying grade** box starts on **Auto – follow the track**: every new piece, whether you click it in from the parts list or drag it onto a free end, continues the grade of the track it joins. Choose a grade to change it – +2% to climb, Level to level off, −2% to come down – and the track moves towards it by at most 1% per piece (a built-in vertical easement, so no kinks), then holds it until you choose again. Select any piece to see its ends labelled **A** and **B** with their rail heights on the plan; both heights can be typed in the Properties panel and the grade is recalculated.

## N scale (1:160)

N uses the same rules at N size; `tests/nscale.test.mjs` checks them. Track: 9 mm gauge (NEM 9 mm, NMRA 0.353"), ties 8'6" × 9" at ~20" centres, code 55 rail (0.055"; the finest common N rail, slightly over scale), 1/8" roadbed. Rules: 9¾" minimum radius (Atlas standard, Kato R249) and 11"+ for 85 ft cars, NMRA N overhead clearance 1-21/32" (1.65") above the rail, ~2" rail to rail plus the deck between levels, track centres 1¼" (Kato double track is 33 mm), S-curves need a car-length straight under ~16" radius. Trains: 56 ft locomotive = 4.2", 50 ft cars = 3.75", 85 ft coaches = 6.4"; 1 scale mph = 0.11 in/s. Kato turnout geometry is the published 186 mm straight with R481-15° (#4) or R718-15° (#6) diverging; code 55 turnout lengths are typical rather than one maker's exact part, so check the template of the brand you buy. Buildings, trees and bridges start at the HO catalog size × 87.1/160.

## HO scale (1:87.1)

Everything is modelled at true HO scale; `tests/scale.test.mjs` converts each item to prototype feet and checks it against North American practice. Track: 16.5 mm gauge, 8'6" × 9" × 7" ties at ~20" centres, code 83 rail (≈132 lb). Rolling stock in 3D: 56 ft locomotive and 50 ft cars, 10'8" wide, roof ~15' above the rail, on trucks. Structures: house ≈ 36 × 29 ft, 29 ft tall; depot ≈ 87 × 36 ft, 29 ft; engine house stalls 116 ft, 33 ft tall; water tank 22 ft × 43 ft with the tub floor ~14 ft up; low platforms ~7" above the rail with the edge ~5 ft from the track centre; street lights 29 ft; single-track tunnel bore ≈ 17 × 23 ft; signal heads ~20 ft. Trees and building lengths use the usual modeller's selective compression.

## Sample layouts

Click **Samples** for a gallery of ready-made plans. Each loads with track, signals, sensors and scenery, passes the design checks, and is also saved in [`examples/`](examples/) so you can open it with *Open…*.

| Sample | Size | Highlights |
|---|---|---|
| **Starter oval** | 8 × 3½ ft + plank | Oval with a siding and an upper-level spur; a quick tour of the tools. |
| **Over & under figure 8** | 13 × 5 ft table | One half climbs 4¼" (2.3%) so the track crosses over itself on a girder bridge; trestle approach; the low loop tunnels under a mountain. |
| **Spiral loop mountain division** | 16 × 8 ft island | Inspired by the Tehachapi Loop. A branch leaves the valley main, spirals inside a mountain and crosses over its own track, then climbs on a canyon trestle to a mining town. The valley has a continuous main, passing siding, 4-track yard and engine terminal. 3 levels. |
| **Two-deck helix railroad** | 14 × 11 ft room | Around-the-walls, two decks joined by a 3¾-turn R28" helix (15" rise). Lower-deck yard and town, upper-deck shelf with a truss bridge, trestle and mine terminal stacked above. |

The samples are generated in [`js/samples.js`](js/samples.js) with a small "turtle" that lays flex track so every loop closes exactly; run `node tools/export-samples.mjs` to refresh the `.json` copies after changing them.

## Run it

The app uses ES modules, so it has to be served over http (opening `index.html` straight from disk won't work).

- **GitHub Pages (easiest):** in the repo go to *Settings → Pages → Deploy from branch → `main` / root*. The app will be at **https://hobbyistcanada.github.io/ho-layout-designer/**.
- **VS Code:** install the *Live Server* extension, right-click `index.html`, then *Open with Live Server*.
- **Python:** run `python -m http.server 8000` in this folder and open http://localhost:8000.

three.js (r170, MIT) is included in `vendor/three/`, so the whole app, 3D view included, is self-contained: copy the folder to any static host (GitHub Pages, Cloudflare Pages, a sub-folder of your own site) and it works. Nothing is loaded from other sites.

## Quick start

1. **Board** tab: pick a preset or draw your own outline.
2. **Track** tab: click *Straight 9"*. Its far end turns green. Keep clicking parts to extend the line. Click any red end to branch from there.
3. To build an upper deck, add or select a level on the right, make it active, set *Laying grade* to +2%, and lay the ramp.
4. **Control** tab: drop signals and sensors onto the track and give them addresses. Then open *Control table*.
5. Select a track, open **🚂 Trains**, press *Add train* and push the throttle up. Add a second train and watch the signals change. Switch to **3D view** and try the cab ride.

### Keyboard & mouse

| Key | Action |
|---|---|
| Click red end | Select it as the attach point |
| F | Flip the last placed part |
| R / Shift+R | Rotate the selection 15° |
| T / double-click | Throw a turnout (or select a turntable stall) |
| Del | Delete the selection |
| Shift+click | Add to the selection |
| V / M | Select tool / Measure tool |
| Ctrl+Z / Ctrl+Y / Ctrl+S | Undo / Redo / Save |
| Esc | Cancel placing and clear the attach point |
| Wheel / drag empty / right-drag | Zoom / pan / pan |
| Pinch / drag (touch) | Zoom / pan or move |
| Double-tap / long-press (touch) | Throw a turnout / delete a board corner |

## Project structure

```
index.html          UI layout + import map for three.js
css/style.css       styles
js/catalog.js       HO and N track geometry, scale sizes, devices, scenery, board presets
js/geometry.js      poses, arcs, sampling, intersections
js/model.js         project state, track graph & connections, undo, autosave
js/editor2d.js      canvas plan editor (snapping, laying, board editing)
js/checks.js        design-rule checks, parts list, control table
js/view3d.js        three.js scene, trains, live signals, cab ride
js/exporters.js     print plan & 1:1 templates, SVG, GLB and STL export
js/trains.js        test-run simulator: consists, throttle & momentum, reverse, train stop, signals, sidings
js/main.js          panels, properties, files, keyboard, sample gallery
js/samples.js       generated sample layouts (figure 8, spiral loop, helix)
js/realism.js       physics / clearance / structure rules, support posts, terrain cuttings, train movement
vendor/three/       three.js r170 + OrbitControls, bloom post-processing, RoomEnvironment (bundled: no CDN)
js/look3d.js        3D look: quality levels, procedural textures (no image files), sky
examples/           sample project files
tests/              sample checks (Node) and a browser smoke test (Playwright)
tools/              export-samples.mjs regenerates examples/*.json
```

## Tests

```
node tests/samples.test.mjs        # builds every sample, runs all checks and test trains everywhere
node tests/realism.test.mjs        # one deliberate fault per mini-layout: each must be caught
node tests/scale.test.mjs          # every catalog object vs prototype dimensions at 1:87.1
node tests/nscale.test.mjs         # N: Kato/Atlas geometry, 1:160 prototype sizes, a Kato oval with trains
node tests/laying.test.mjs         # laying track on grades: auto-follow, easing, joints, snapping
node tests/trains.test.mjs         # test runs: momentum, reverse, bumpers, trains ahead, live signals, sidings
node tests/reverseloop.test.mjs    # a balloon loop is flagged; rail gaps turn it into a wiring note
node tests/explore.test.mjs        # "explore all routes" covers ~90% of each sample with no derailments
node tests/version.test.mjs        # every app file shares one ?v= release number (no stale cache mixes)
python3 tests/browser.test.py      # serves the app, loads each sample in Chrome (2D, 3D, trains), then an N layout (New → N, Kato oval, 3D train), then a phone: drawers, pinch, double-tap
```

Units are inches internally (cm can be chosen for display). Track pieces are stored as a catalog id plus editable parameters, position, rotation, start height and grade, so the `.json` files stay small and are easy to compare in git.

## Roadmap ideas

- Helix generator (turns, radius and rise per turn, then auto-check clearance)
- Easements (spiral transitions) on curves
- Auto-detect electrical blocks from gaps; wiring diagram
- Image underlay to trace a room photo or an existing plan; room walls, aisles and reach-in distance
- Printable 1:1 templates for turnouts and curves
- JMRI panel export and a DCC-EX / Arduino sketch generator from the control table
- Operations: industries, spots per siding and car-card generation
- Share link that opens a layout in someone else's browser
- Sound (engine, horn at crossings) during test runs

## License

MIT, see [LICENSE](LICENSE).
