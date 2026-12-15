// qa-test.mjs — headless playthrough checks for Twin Lanterns.
//
// Rewritten in the post-opening session on 15 December 2026.
//
// Two layers of checking:
//   1. Static: no file under game/ may reference the network (no http(s)
//      URLs, protocol-relative CDN hosts, fetch, XHR or WebSocket), so
//      the game is provably offline from plain static files.
//   2. Live: Chromium drives the real game on the local dev server —
//      scene/difference data (6 rounds, 54 differences, every point
//      inside its panel), real mouse clicks on difference coordinates in
//      both panels, the wrong-click penalty, hints, round completion,
//      advancing to the next round, keyboard marking, the four staged
//      screenshot states, and zero external requests / console errors.
//
// Usage:
//   node serve.ts    # in one shell
//   node qa-test.mjs # in another; exit code 1 if any check fails
//
// Development tooling only — nothing here ships inside game/.

import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// playwright-core is borrowed from another workspace project's
// node_modules on this machine; resolve it from there explicitly.
const requireFromQaProject = createRequire(
  '/home/hatch/workspace/qa5-gullrock/node_modules/playwright-core/package.json',
);
const { chromium } = requireFromQaProject('playwright-core');

const GAME_URL = 'http://localhost:8092/index.html';
const LOCAL_ORIGIN = 'http://localhost:8092/';
const GAME_DIR = fileURLToPath(new URL('./game', import.meta.url));
const EXPECTED_ROUNDS = 6;
const EXPECTED_DIFFERENCES = 54;
const MIN_DIFFERENCES_PER_ROUND = 7;
const SHOT_SCENES = ['cover', 'harbor', 'park', 'coral'];

// --- tiny check harness -------------------------------------------------
const results = [];
function check(name, ok, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
}

// --- layer 1: static network-reference scan -----------------------------
const NETWORK_PATTERNS = [
  /https?:\/\//,
  /["'(]\s*\/\/[a-z0-9.-]+\.[a-z]{2,}/i, // protocol-relative host
  /\bfetch\s*\(/,
  /XMLHttpRequest/,
  /WebSocket/,
];

function gameFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? gameFiles(path) : [path];
  });
}

const networkHits = [];
for (const file of gameFiles(GAME_DIR)) {
  const text = readFileSync(file, 'utf8');
  for (const pattern of NETWORK_PATTERNS) {
    if (pattern.test(text)) networkHits.push(`${file} matches ${pattern}`);
  }
}
check('no network references in game/ source', networkHits.length === 0,
  networkHits.join(' ; ') || 'clean');

// --- layer 2: live playthrough ------------------------------------------
const browser = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const consoleErrors = [];
  const requestedUrls = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(String(error)));
  page.on('request', (request) => requestedUrls.push(request.url()));

  const snapshot = () => page.evaluate(() => window.__spotGameTestHooks.snapshot());
  const pause = (ms) => page.waitForTimeout(ms);

  await page.goto(GAME_URL, { waitUntil: 'load' });
  await pause(450);
  let state = await snapshot();
  check('title phase on load', state.phase === 'title', JSON.stringify(state.phase));

  // Scene and difference data.
  const rounds = await page.evaluate(() => window.__spotGameTestHooks.rounds());
  check(`${EXPECTED_ROUNDS} rounds`, rounds.length === EXPECTED_ROUNDS, JSON.stringify(rounds));
  check(`every round >=${MIN_DIFFERENCES_PER_ROUND} differences`,
    rounds.every((round) => round.diffs >= MIN_DIFFERENCES_PER_ROUND),
    rounds.map((round) => `${round.name}:${round.diffs}`).join(', '));
  const differenceTotal = rounds.reduce((sum, round) => sum + round.diffs, 0);
  check(`${EXPECTED_DIFFERENCES} differences total`,
    differenceTotal === EXPECTED_DIFFERENCES, `total=${differenceTotal}`);

  const allPointsInside = await page.evaluate((roundCount) => {
    const hooks = window.__spotGameTestHooks;
    const { panelW, panelH } = hooks.panelGeometry();
    let inside = true;
    for (let index = 0; index < roundCount; index++) {
      hooks.gotoRound(index);
      for (const diff of hooks.diffs()) {
        const points = [[diff.ax, diff.ay], [diff.bx, diff.by]];
        for (const [x, y] of points) {
          if (x < 0 || x > panelW || y < 0 || y > panelH) inside = false;
        }
      }
    }
    hooks.start();
    return inside;
  }, EXPECTED_ROUNDS);
  check('all difference points inside panel', allPointsInside);

  // Start round 1 through the real overlay button.
  await page.mouse.click(640, 501);
  await pause(200);
  state = await snapshot();
  check('start button -> round 1 playing',
    state.phase === 'playing' && state.round === 0 && state.total === 8,
    JSON.stringify(state));

  const geometry = await page.evaluate(() => window.__spotGameTestHooks.panelGeometry());
  async function clickPanel(panel, x, y) {
    await page.mouse.click(geometry.panelX[panel] + x, geometry.panelY + y);
    await pause(90);
  }

  // A deliberately wrong click, far from every difference, must cost.
  const wrongPoint = await page.evaluate(() => {
    const diffs = window.__spotGameTestHooks.diffs();
    for (let y = 30; y < 490; y += 18) {
      for (let x = 30; x < 590; x += 18) {
        if (diffs.every((diff) => Math.hypot(x - diff.ax, y - diff.ay) > diff.r + 14)) {
          return { x, y };
        }
      }
    }
    return null;
  });
  await clickPanel(0, wrongPoint.x, wrongPoint.y);
  state = await snapshot();
  check('wrong click penalised',
    state.mistakes === 1 && state.score === 0 && state.foundCount === 0,
    JSON.stringify(state));

  // Hint spends one of the three hints (its 40-point cost floors at 0).
  await page.evaluate(() => window.__spotGameTestHooks.hint());
  state = await snapshot();
  check('hint consumed', state.hintsLeft === 2, JSON.stringify(state.hintsLeft));

  // Find every difference with real clicks, alternating between panels.
  const differences = await page.evaluate(() => window.__spotGameTestHooks.diffs());
  for (const [index, diff] of differences.entries()) {
    if (index % 2 === 0) await clickPanel(0, diff.ax, diff.ay);
    else await clickPanel(1, diff.bx, diff.by);
    state = await snapshot();
    check(`click ${index + 1} (${diff.id}) registered`,
      state.foundCount === index + 1, `found=${state.foundCount}/${state.total}`);
  }
  state = await snapshot();
  check('round completes when all found',
    state.phase === 'roundWin' && state.remaining === 0, JSON.stringify(state));
  check('score includes finds + bonus', state.score >= 800, `score=${state.score}`);

  // Advance through the real overlay button into round 2.
  await page.mouse.click(640, 501);
  await pause(200);
  state = await snapshot();
  check('next round loads',
    state.phase === 'playing' && state.round === 1 && state.total === 8 && state.foundCount === 0,
    JSON.stringify(state));

  // Keyboard: focus the canvas, Tab to the other picture, move, mark.
  await page.click('#game', { position: { x: 640, y: 40 } });
  const beforeKeys = await snapshot();
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await pause(150);
  state = await snapshot();
  check('keyboard Enter registers a mark',
    state.foundCount + state.mistakes === beforeKeys.foundCount + beforeKeys.mistakes + 1,
    `found=${state.foundCount} mistakes=${state.mistakes}`);

  // Each staged screenshot scene is genuinely mid-game.
  for (const scene of SHOT_SCENES) {
    await page.goto(`${GAME_URL}?shot=${scene}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 15000 });
    state = await snapshot();
    check(`shot=${scene} mid-game state`,
      state.phase === 'playing' && state.foundCount >= 3 && state.remaining >= 4,
      `round=${state.round + 1} found=${state.foundCount}/${state.total}`);
  }

  const external = requestedUrls.filter((url) => !url.startsWith(LOCAL_ORIGIN));
  check('zero external network requests', external.length === 0,
    external.join(' ; ') || `${requestedUrls.length} local requests`);
  check('zero console/page errors', consoleErrors.length === 0, consoleErrors.join(' ; '));
} finally {
  await browser.close();
}

console.log(results.join('\n'));
console.log(process.exitCode ? 'QA FAILED' : 'QA ALL PASS');
