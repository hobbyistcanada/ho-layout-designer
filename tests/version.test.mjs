// Run: node tests/version.test.mjs
// Every app file is loaded with the same ?v= release number (index.html import map, main.js
// script tag, stylesheet), so a browser never mixes a cached old file with new ones.
import { readFileSync, readdirSync } from 'node:fs';
const root = new URL('..', import.meta.url);
const html = readFileSync(new URL('index.html', root), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) failed++; };
const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
const v = html.match(/<script type="module" src="js\/main\.js\?v=([^"]+)"/)?.[1];
ok(!!v, `main.js is loaded with a release number (v=${v})`);
ok(html.includes(`href="css/style.css?v=${v}"`), 'the stylesheet has the same release number');
for (const f of readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js'))) {
  ok(map[`./js/${f}`] === `./js/${f}?v=${v}`, `js/${f} is mapped to ?v=${v}`);
}
console.log(failed ? `\n${failed} version problems` : '\nAll app files share one release number');
process.exit(failed ? 1 : 0);
