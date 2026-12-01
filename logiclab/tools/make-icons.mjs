/**
 * Renders the app icon PNGs from the same vector mark that index.html uses as
 * its favicon, so the two can never drift apart.
 *
 *   node tools/make-icons.mjs
 *
 * The PNGs are committed, so a normal build never needs this script; re-run it
 * only when the mark changes.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean);
const executablePath = CANDIDATES.find((p) => p && existsSync(p));
if (!executablePath) {
  console.error('No Chrome or Edge found. Set CHROME_PATH to a Chromium executable.');
  process.exit(1);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'apps', 'web', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

/** The logo mark on a 32-unit grid: an "L" and a gate dot. */
const MARK = `
  <path d="M8 22V10h4a5 5 0 0 1 0 10H8m0-6h5"
        fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>
  <circle cx="24" cy="21" r="2.5" fill="#ffffff"/>`;

const TARGETS = [
  { file: 'icon-192.png', size: 192, scale: 1, radius: 8 },
  { file: 'icon-512.png', size: 512, scale: 1, radius: 8 },
  // A maskable icon can be cropped to a circle by the launcher, so its artwork
  // stays inside the middle 80% and the blue bleeds all the way to the edges.
  { file: 'icon-maskable-512.png', size: 512, scale: 0.72, radius: 0 },
];

const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
});

try {
  for (const { file, size, scale, radius } of TARGETS) {
    const inset = (32 * (1 - scale)) / 2;
    const page = await browser.newPage();
    await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
    await page.setContent(
      `<!doctype html><html><body style="margin:0">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}">
          <rect width="32" height="32" ${radius > 0 ? `rx="${radius}"` : ''} fill="#2563eb"/>
          <g transform="translate(${inset} ${inset}) scale(${scale})">${MARK}</g>
        </svg>
      </body></html>`,
      { waitUntil: 'load' },
    );
    writeFileSync(join(outDir, file), await page.screenshot({ type: 'png' }));
    console.log(`wrote ${file} (${size}x${size})`);
    await page.close();
  }
} finally {
  await browser.close();
}
