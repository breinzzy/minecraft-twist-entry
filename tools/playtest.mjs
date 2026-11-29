// Mechanical play-test in headless Chrome: start, walk, jump, mine, place, collect,
// fall, restart. Prints what happened and fails on console errors.
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto('http://localhost:8080/?seed=777', { waitUntil: 'load' });
await page.waitForFunction(() => window.NUSA && window.NUSA.game, { timeout: 20000 });
await new Promise((r) => setTimeout(r, 500));

const results = await page.evaluate(async () => {
  const g = window.NUSA.game;
  const out = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const snap = (label) => out.push({
    label,
    state: g.state,
    x: +g.player.pos.x.toFixed(2),
    y: +g.player.pos.y.toFixed(2),
    z: +g.player.pos.z.toFixed(2),
    onGround: g.player.onGround,
    crystals: g.collected,
    integrity: +g.ShotIntegrity ? g.ShotIntegrity() : Math.round(g.world.integrity()),
    inv: JSON.stringify(g.inventory),
  });

  snap('boot');
  g.start();
  await wait(400);
  snap('started');

  // Walk forward for a moment.
  g.keys.KeyW = true;
  await wait(700);
  g.keys.KeyW = false;
  snap('walked');

  // Jump.
  g.keys.Space = true;
  await wait(120);
  g.keys.Space = false;
  await wait(450);
  snap('jumped');

  // Mine the block under the crosshair: aim down at the ground.
  g.player.pitch = -Math.PI / 2 + 0.08;
  await wait(120);
  const before = { x: g.player.pos.x, z: g.player.pos.z };
  const beforeInv = JSON.stringify(g.inventory);
  g.mine();
  await wait(120);
  out.push({
    label: 'mined',
    invChanged: beforeInv !== JSON.stringify(g.inventory),
    inv: JSON.stringify(g.inventory),
  });

  // Place one at the ground block under the crosshair.
  g.player.pitch = -1.0;
  g.selectBlock(1);
  await wait(100);
  const hit = window.NUSA.raycastVoxel(g.world, g.player.eyePosition(), g.player.lookDirection(), 6.5);
  const invBeforePlace = g.inventory[1] || 0;
  const targetCell = hit ? { x: hit.x + hit.nx, y: hit.y + hit.ny, z: hit.z + hit.nz } : null;
  g.place();
  await wait(120);
  out.push({
    label: 'placed',
    hit: hit ? { x: hit.x, y: hit.y, z: hit.z } : null,
    targetCell,
    filled: targetCell ? g.world.get(targetCell.x, targetCell.y, targetCell.z) : null,
    grassBefore: invBeforePlace,
    grassAfter: g.inventory[1] || 0,
  });

  // Collect a crystal by standing in it.
  const crystal = g.crystalEntities.find((c) => !c.collected);
  const beforeCrystals = g.collected;
  g.player.teleport(crystal.x, crystal.y - 0.65, crystal.z);
  await wait(300);
  out.push({ label: 'crystal', before: beforeCrystals, after: g.collected, visible: crystal.group.visible });

  // Fall off the world from over the void: the run must end.
  g.player.teleport(4.5, 26, 32.5);
  g.player.vel.y = -5;
  for (let i = 0; i < 160 && g.state === 'play'; i++) await wait(50);
  snap('fell');
  out[out.length - 1].loseReason = g._loseReason;
  out[out.length - 1].overVisible = !document.getElementById('over-screen').classList.contains('hidden');

  // Restart into a fresh run.
  g.restart();
  await wait(600);
  snap('restarted');

  // Regain 1 block of integrity info and check the crumble rule is live.
  const beforeCount = g.world.solidCount;
  let ms = 0;
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    g.world.crumble(true);
    ms += performance.now() - t0;
  }
  out.push({
    label: 'crumbleran',
    solidDelta: g.world.solidCount - beforeCount,
    msPerCrumble: +(ms / 5).toFixed(1),
  });
  return out;
});

for (const r of results) console.log(JSON.stringify(r));
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
await browser.close();
if (errors.length) process.exitCode = 1;
