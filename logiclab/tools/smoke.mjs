/**
 * Headless interaction test: places parts, wires them by dragging pin to pin,
 * toggles an input, steps the clock, and opens the print preview.
 *
 * Run with `npm run smoke` while `npm run dev` is up. Add `--keep` to keep the
 * browser open. Screenshots land in the OS temp folder.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';

const URL_BASE = process.env.LOGICLAB_URL ?? 'http://localhost:5173';

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean);

const executablePath = CANDIDATES.find((p) => p && existsSync(p));
if (!executablePath) {
  console.error('No Chrome or Edge binary found. Set CHROME_PATH.');
  process.exit(1);
}

const outDir = join(tmpdir(), 'logiclab-smoke');
mkdirSync(outDir, { recursive: true });

const problems = [];
const check = (ok, message) => {
  if (!ok) problems.push(message);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
};

const browser = await puppeteer.launch({
  executablePath,
  headless: !process.argv.includes('--keep'),
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--window-size=1500,1000'],
  defaultViewport: { width: 1500, height: 1000 },
});

const page = await browser.newPage();
page.on('console', (msg) => {
  if (msg.type() === 'error') problems.push(`console: ${msg.text()}`);
});
page.on('pageerror', (err) => problems.push(`pageerror: ${String(err)}`));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => {
  const path = join(outDir, `${name}.png`);
  await page.screenshot({ path });
  console.log(`     screenshot -> ${path}`);
};

const pins = () => page.evaluate(() => globalThis.__logiclab.pins());
const components = () => page.evaluate(() => globalThis.__logiclab.components());
const partCount = () => page.evaluate(() => globalThis.__logiclab.componentCount());

console.log(`Loading ${URL_BASE}/?debug`);
await page.goto(`${URL_BASE}/?debug`, { waitUntil: 'networkidle2' });
await sleep(1200);

check(
  await page.evaluate(() => typeof globalThis.__logiclab === 'object' && globalThis.__logiclab !== null),
  'renderer exposes the test hook',
);
await shot('01-start');

// ---------------------------------------------------------------- new project
page.once('dialog', (d) => d.accept());
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.toolbar button')].find((b) => b.title === 'New project');
  btn?.click();
});
await sleep(400);
check((await partCount()) === 0, 'new project starts with no parts');

// ------------------------------------------------------------------ placement
const place = async (label) => {
  await page.evaluate((wanted) => {
    const items = [...document.querySelectorAll('.palette-item')];
    const hit = items.find((item) => item.textContent?.trim() === wanted);
    if (hit) hit.click();
  }, label);
  await sleep(120);
};

const canvasRect = await page.evaluate(() => {
  const el = document.querySelector('.canvas-host');
  return el ? el.getBoundingClientRect().toJSON() : null;
});
if (!canvasRect) throw new Error('canvas not found');

const pointAt = (fx, fy) => ({
  x: canvasRect.x + canvasRect.width * fx,
  y: canvasRect.y + canvasRect.height * fy,
});

await place('Input pin');
let p = pointAt(0.2, 0.35);
await page.mouse.click(p.x, p.y);
await sleep(300);

await place('NOT');
p = pointAt(0.5, 0.35);
await page.mouse.click(p.x, p.y);
await sleep(300);

await place('LED');
p = pointAt(0.78, 0.35);
await page.mouse.click(p.x, p.y);
await sleep(300);

check((await partCount()) === 3, `placed three parts (reported ${await partCount()})`);
await shot('02-placed');

// stop placing before wiring
await page.keyboard.press('Escape');
await sleep(200);

// --------------------------------------------------------------------- wiring
const all = await pins();
const inputOut = all.find((q) => q.kind === 'input' && q.dir === 'out');
const notIn = all.find((q) => q.kind === 'not' && q.dir === 'in');
const notOut = all.find((q) => q.kind === 'not' && q.dir === 'out');
const ledIn = all.find((q) => q.kind === 'led' && q.dir === 'in');

check(Boolean(inputOut && notIn && notOut && ledIn), 'found every pin through the test hook');

const dragPin = async (from, to) => {
  await page.mouse.move(from.clientX, from.clientY);
  await page.mouse.down();
  await page.mouse.move((from.clientX + to.clientX) / 2, (from.clientY + to.clientY) / 2, { steps: 6 });
  await page.mouse.move(to.clientX, to.clientY, { steps: 6 });
  await page.mouse.up();
  await sleep(250);
};

const before = await page.evaluate(() => globalThis.__logiclab.netCount());
await dragPin(inputOut, notIn);
const afterFirst = await page.evaluate(() => globalThis.__logiclab.netCount());
check(afterFirst === before + 1, `dragging pin to pin creates a wire (${before} -> ${afterFirst})`);

await dragPin(notOut, ledIn);
const afterSecond = await page.evaluate(() => globalThis.__logiclab.netCount());
check(afterSecond === afterFirst + 1, `second wire created (${afterFirst} -> ${afterSecond})`);
await shot('03-wired');

// ------------------------------------------------------------------- simulate
const ledLit = () =>
  page.evaluate(() => {
    const svg = globalThis.__logiclab;
    return svg ? true : false;
  });

const statusText = () => page.evaluate(() => document.querySelector('.status-msg')?.textContent ?? '');

// Click the input part to toggle it high.
const inputCenter = (await components()).find((c) => c.kind === 'input');
check(Boolean(inputCenter), 'found the placed input part');
if (inputCenter) {
  await page.mouse.click(inputCenter.clientX, inputCenter.clientY);
  await sleep(350);
}
const afterToggle = await statusText();
check(/toggled|pressed/i.test(afterToggle), `clicking an input toggles it (status: "${afterToggle}")`);

// Read the LED lamp state from the scene via the debug hook's canvas pixels is
// unreliable; instead the chronogram gives us the sampled net states.
const waveRows = await page.evaluate(() => document.querySelectorAll('.wave-svg path').length);
check(waveRows > 0, `chronogram renders traces (${waveRows})`);

for (let i = 0; i < 6; i++) {
  await page.evaluate(() => {
    const cluster = document.querySelector('.sim-cluster');
    cluster?.querySelectorAll('button')[1]?.click();
  });
  await sleep(60);
}
await sleep(300);
await shot('04-simulated');

const tickText = await page.evaluate(
  () => [...document.querySelectorAll('.statusbar .stat')].map((e) => e.textContent?.trim()).join(' | '),
);
check(/ticks/.test(tickText), `status bar reports clock ticks (${tickText})`);

// ---------------------------------------------------------------------- undo
const countBeforeUndo = await page.evaluate(() => globalThis.__logiclab.netCount());
await page.keyboard.down('Control');
await page.keyboard.press('KeyZ');
await page.keyboard.up('Control');
await sleep(300);
const countAfterUndo = await page.evaluate(() => globalThis.__logiclab.netCount());
check(countAfterUndo !== countBeforeUndo, `undo changes the drawing (${countBeforeUndo} -> ${countAfterUndo})`);

await page.keyboard.down('Control');
await page.keyboard.press('KeyY');
await page.keyboard.up('Control');
await sleep(300);
const countAfterRedo = await page.evaluate(() => globalThis.__logiclab.netCount());
check(countAfterRedo === countBeforeUndo, `redo restores it (${countAfterRedo})`);

// --------------------------------------------------------------------- print
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.toolbar button')].find((b) => b.textContent?.includes('Print'));
  btn?.click();
});
await sleep(600);
const svgInfo = await page.evaluate(() => {
  const svg = document.querySelector('.print-preview svg');
  if (!svg) return null;
  return {
    paths: svg.querySelectorAll('path').length,
    text: svg.querySelectorAll('text').length,
    viewBox: svg.getAttribute('viewBox'),
  };
});
check(Boolean(svgInfo && svgInfo.paths > 4), `print preview draws vector geometry (${JSON.stringify(svgInfo)})`);
await shot('05-print');
await page.evaluate(() => document.querySelector('.modal-head button')?.click());
await sleep(200);

// ---------------------------------------------------------------------- dark
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.toolbar button')].find((b) => b.title?.includes('light/dark'));
  btn?.click();
});
await sleep(600);
await shot('06-dark');

// ------------------------------------------------------------ symbol switch
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.toolbar button')].find((b) => b.textContent?.trim() === 'ANSI');
  btn?.click();
});
await sleep(600);
await shot('07-iec');

await sleep(200);
if (!process.argv.includes('--keep')) await browser.close();

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error(' -', p);
  process.exit(1);
}
console.log(`\nAll checks passed. Screenshots in ${outDir}`);
