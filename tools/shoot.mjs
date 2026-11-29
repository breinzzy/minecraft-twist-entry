// Drive the real game in headless Chrome and capture screenshots + console errors.
// Usage: node tools/shoot.mjs [outDir]
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.GAME_URL ?? 'http://localhost:8080/';
const outDir = process.argv[2] ?? 'screenshots';
mkdirSync(outDir, { recursive: true });

const scenes = [
  { shot: 'title', file: '01-title.jpg' },
  { shot: 'play', file: '02-gameplay.jpg' },
  { shot: 'bridge', file: '03-bridge.jpg' },
  { shot: 'crumble', file: '04-crumble.jpg' },
];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--window-size=1280,720',
    '--hide-scrollbars',
  ],
});

const problems = [];
for (const scene of scenes) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      problems.push(`[${scene.shot}] console.${msg.type()}: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => problems.push(`[${scene.shot}] pageerror: ${err.message}`));
  page.on('requestfailed', (req) => {
    problems.push(`[${scene.shot}] requestfailed: ${req.url()} ${req.failure()?.errorText ?? ''}`);
  });

  const url = `${BASE}?seed=424242&shot=${scene.shot}`;
  await page.goto(url, { waitUntil: 'load' });
  await page
    .waitForFunction(() => window.__shotReady === true, { timeout: 20000 })
    .catch(() => problems.push(`[${scene.shot}] __shotReady never became true`));

  // Let the staged scene settle a frame or two before the capture.
  await new Promise((r) => setTimeout(r, 350));

  const errors = await page.evaluate(() => window.__nusaErrors ?? []);
  for (const e of errors) problems.push(`[${scene.shot}] window.__nusaErrors: ${e}`);
  const diag = await page.evaluate(() => {
    const g = window.NUSA?.game;
    if (!g) return { game: false };
    return {
      game: true,
      state: g.state,
      frame: g.frame,
      crystals: g.collected,
      integrity: Math.round(g.world.integrity()),
      solids: g.world.solidCount,
      debris: g.world.debris.length,
      playerY: Number(g.player.pos.y.toFixed(2)),
      renderer: g.renderer.info.render,
    };
  });
  console.log(scene.shot, JSON.stringify(diag));

  await page.screenshot({ path: `${outDir}/${scene.file}`, type: 'jpeg', quality: 88 });
  await page.close();
}

await browser.close();
if (problems.length) {
  console.error('PROBLEMS:\n' + problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log('no console errors or failed requests');
}
