// 使い方: node draw.mjs <playwright のある場所> [重ねる回数]　→ out/base.png lit.png id.png（1メートル＝3ドット、id は 9ドット）
import fs from 'node:fs'; import { createRequire } from 'node:module'; import { build } from 'esbuild';
const [app, N = '48'] = process.argv.slice(2), { chromium } = createRequire(app + '/package.json')('@playwright/test');
const V = JSON.parse(fs.readFileSync('view.json')), r = await build({ entryPoints: ['src/main.ts'], bundle: true, write: false, format: 'iife', loader: { '.json': 'json' } });
const open = () => chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const mode of (process.env.MODES ?? 'base,lit,id').split(',')) { const t = Date.now(), b = await open(), p = await b.newPage(); p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 300))); p.on('pageerror', (e) => console.log(String(e).slice(0, 400)));
  await p.setContent('<body></body>'); await p.addScriptTag({ content: r.outputFiles[0].text });
  const s = mode === 'id' ? 6 : V.px, w = (V.east - V.west) * s, h = V.h * s;
  const o = await p.evaluate((a) => window.draw(a), { w, h, west: V.west, east: V.east, midN: V.midN, tilt: V.tilt * Math.PI / 180, N: +N, mode });
  fs.writeFileSync(`out/${mode}.png`, Buffer.from(o.png.split(',')[1], 'base64')); fs.writeFileSync('out/keys.json', JSON.stringify(o.keys)); console.log(mode, w + 'x' + h, Math.round((Date.now() - t) / 1000) + '秒'); if (mode === 'id') console.log(JSON.stringify(o.keys)); await b.close(); }
