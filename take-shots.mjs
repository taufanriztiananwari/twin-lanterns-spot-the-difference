// take-shots.mjs — capture the four submission screenshots from the game.
//
// Rewritten in the post-opening session on 15 December 2026.
//
// How it works: shots.json lists the staged scenes (cover, harbor, park,
// coral). For each entry this script loads the matching ?shot= URL from
// the local dev server, waits until the game signals window.__shotReady
// (mid-game state staged: some differences ringed, some still hidden),
// then saves a 1280x720 PNG into screenshots/. These are real renders of
// the game code, never mock-ups.
//
// Usage:
//   node serve.ts       # in one shell
//   node take-shots.mjs # in another
//
// Development tooling only — nothing here ships inside game/.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// playwright-core is borrowed from another workspace project's
// node_modules on this machine; resolve it from there explicitly.
const requireFromQaProject = createRequire(
  '/home/hatch/workspace/qa5-gullrock/node_modules/playwright-core/package.json',
);
const { chromium } = requireFromQaProject('playwright-core');

const GAME_URL = 'http://localhost:8092/index.html';
const VIEWPORT = { width: 1280, height: 720 };
const READY_TIMEOUT_MS = 15000;
const SETTLE_MS = 350;

/** Load and sanity-check the shot list from shots.json. */
function loadShots() {
  const parsed = JSON.parse(readFileSync(new URL('./shots.json', import.meta.url), 'utf8'));
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('shots.json must hold a non-empty array of {name, query} entries');
  }
  for (const shot of parsed) {
    if (typeof shot?.name !== 'string' || typeof shot?.query !== 'string') {
      throw new Error(`shots.json entry is missing name/query: ${JSON.stringify(shot)}`);
    }
  }
  return parsed;
}

async function main() {
  const shots = loadShots();
  mkdirSync(new URL('./screenshots/', import.meta.url), { recursive: true });

  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    page.on('console', (message) => {
      if (message.type() === 'error') console.log('console error:', message.text());
    });
    page.on('pageerror', (error) => console.log('page error:', String(error)));

    for (const shot of shots) {
      await page.goto(GAME_URL + shot.query, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__shotReady === true, null, {
        timeout: READY_TIMEOUT_MS,
      });
      await page.waitForTimeout(SETTLE_MS);
      const png = await page.screenshot({ type: 'png' });
      writeFileSync(new URL(`./screenshots/${shot.name}`, import.meta.url), png);
      console.log(shot.name, png.length, 'bytes');
    }
  } finally {
    await browser.close();
  }
  console.log('done');
}

await main();
