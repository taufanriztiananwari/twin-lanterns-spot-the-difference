// main-game.js — Twin Lanterns: game state, input, HUD, markers, overlays.
//
// Six postcard rounds of spot-the-difference. The two pictures are painted
// by scene-painter.js from the scene data in scene-data.js; this module owns
// everything around them: scoring, timer, hints, penalties, stars, keyboard
// and pointer input, animations, and the title / win overlays.
//
// Rules (unchanged from the design):
//   +100 per difference found (click either picture; both get ringed)
//    -25 per wrong click, -40 per hint (3 hints per round)
//   round bonus = max(0, 300 - 2*seconds - 20*mistakes)
//   stars: 3 if mistakes+hints <= 1, 2 if <= 4, otherwise 1
//
// Polish in this build: marker pop-in, sparkle bursts, floating score
// popups, button hover states, animated overlays with sequential stars,
// a found-pips counter, a timer that warms as the speed bonus drains,
// screen-reader announcements, reduced-motion support, and a HiDPI
// backing store so the art stays crisp on retina displays.

import { PANEL, ROUNDS, diffPoints } from './scene-data.js';
import { paintPanel } from './scene-painter.js';
import { sounds } from './webaudio-sounds.js';

// ---------------------------------------------------------------------------
// Stage geometry (logical pixels; CSS scales the canvas to fit the window)
// ---------------------------------------------------------------------------
const STAGE = { w: 1280, h: 720 };
const PANEL_Y = 92;
const PANEL_X = [24, 652]; // left "original", right "twin"
const HEADER_H = 76;
const FOOTER_Y = 604;

const SCORE = { found: 100, wrong: -25, hint: -40, hintsPerRound: 3 };

const INK = {
  gold: '#ffd166',
  cream: '#ffffff',
  lilac: '#c9b8ff',
  faint: '#9d8fe0',
  sky: '#8fd4f7',
  red: '#e63950',
  deepRed: '#ff2e4d',
  green: '#7be495',
  panel: '#241a4d',
  pill: '#3a2a6e',
  pillDark: '#2b1f57',
};

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const announcer = document.getElementById('announcer');

// Crisp rendering on HiDPI screens: enlarge the backing store, keep all
// drawing code in logical 1280x720 coordinates via the transform in draw().
const PIXEL_RATIO = Math.min(2, window.devicePixelRatio || 1);
if (PIXEL_RATIO !== 1) {
  canvas.width = STAGE.w * PIXEL_RATIO;
  canvas.height = STAGE.h * PIXEL_RATIO;
}

const REDUCED_MOTION = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// Screenshot staging (?shot=cover|harbor|park|coral) freezes the clock and
// pre-rings a few differences so marketing captures look mid-game.
const SHOT = new URLSearchParams(location.search).get('shot');

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const state = {
  phase: 'title', // title | playing | roundWin | gameWin
  phaseSince: performance.now(),
  round: 0,
  found: [], // difference ids, in the order they were found
  foundAt: new Map(), // id -> timestamp, drives the marker pop-in
  score: 0,
  scoreAtRoundStart: 0, // restart rewinds to this, so points can't be farmed
  mistakes: 0,
  hintsLeft: SCORE.hintsPerRound,
  hintsUsed: 0,
  elapsed: 0, // seconds in the current round
  totalElapsed: 0, // seconds across the whole game
  message: 'Find every difference between the twin pictures!',
  wrongMarks: [], // { panel, x, y, born, until }
  ripples: [], // neutral rings for already-found clicks { panel, x, y, born }
  hintMark: null, // { id, until }
  particles: [], // sparkle bursts { panel, x, y, vx, vy, born, life, size, color }
  floaters: [], // floating score text { panel, x, y, text, color, born }
  cursor: { panel: 0, x: PANEL.w / 2, y: PANEL.h / 2, visible: false, viaKeyboard: false },
  hoverButton: null,
  pressedButton: null,
  hoverOverlay: false,
  stars: 0,
  lastBonus: 0,
  shakeUntil: 0,
  scorePulseUntil: 0,
};

const round = () => ROUNDS[state.round];
const remaining = () => round().diffs.length - state.found.length;
const formatTime = (s) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// The message bar and the screen-reader live region always say the same thing.
function say(message) {
  state.message = message;
  if (announcer) announcer.textContent = message;
}

function setPhase(phase) {
  state.phase = phase;
  state.phaseSince = performance.now();
}

// ---------------------------------------------------------------------------
// Round flow
// ---------------------------------------------------------------------------
function startRound(index, { freshGame = false } = {}) {
  state.round = clamp(index, 0, ROUNDS.length - 1);
  if (freshGame) {
    state.score = 0;
    state.totalElapsed = 0;
  }
  state.scoreAtRoundStart = state.score;
  state.found = [];
  state.foundAt.clear();
  state.mistakes = 0;
  state.hintsLeft = SCORE.hintsPerRound;
  state.hintsUsed = 0;
  state.elapsed = 0;
  state.wrongMarks = [];
  state.ripples = [];
  state.particles = [];
  state.floaters = [];
  state.hintMark = null;
  state.cursor = { panel: 0, x: PANEL.w / 2, y: PANEL.h / 2, visible: false, viaKeyboard: false };
  setPhase('playing');
  say(`${round().name} — ${round().diffs.length} differences are hiding. Click either picture!`);
}

function restartRound() {
  if (state.phase !== 'playing') return;
  const index = state.round;
  state.score = state.scoreAtRoundStart; // undo this round's gains and losses
  startRound(index);
  say('Round restarted — fresh eyes, score rewound to the round start.');
}

function completeRound() {
  state.lastBonus = Math.max(
    0,
    300 - Math.floor(state.elapsed) * 2 - state.mistakes * 20,
  );
  state.score += state.lastBonus;
  const slips = state.mistakes + state.hintsUsed;
  state.stars = slips <= 1 ? 3 : slips <= 4 ? 2 : 1;
  state.hintMark = null;
  if (state.round === ROUNDS.length - 1) {
    setPhase('gameWin');
    sounds.gameWin();
    say(`All six postcards solved! Final score ${state.score} in ${formatTime(state.totalElapsed)}.`);
  } else {
    setPhase('roundWin');
    sounds.roundWin();
    say(
      `${round().name} complete — ${state.stars} star${state.stars === 1 ? '' : 's'}, ` +
      `speed bonus ${state.lastBonus}. Next: ${ROUNDS[state.round + 1].name}.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Marking differences
// ---------------------------------------------------------------------------
// Where a difference sits in a given panel (0 = original, 1 = twin).
function pointInPanel(diff, panel) {
  const p = diffPoints(round(), diff);
  return panel === 0
    ? { x: p.ax, y: p.ay, r: p.r }
    : { x: p.bx, y: p.by, r: p.r };
}

const SPARKLE_COLORS = ['#ffd166', '#ff8fab', '#8fd4f7', '#7be495', '#ffffff'];

function burst(panel, x, y, count) {
  if (REDUCED_MOTION) return;
  const now = performance.now();
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.35;
    const speed = 55 + (i % 5) * 22;
    state.particles.push({
      panel, x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 34,
      born: now,
      life: 620 + (i % 4) * 110,
      size: 2.4 + (i % 3),
      color: SPARKLE_COLORS[i % SPARKLE_COLORS.length],
    });
  }
}

function floatText(panel, x, y, text, color) {
  state.floaters.push({ panel, x, y, text, color, born: performance.now() });
}

// Attempt to mark panel-space point (x, y). Returns 'found' | 'wrong' | 'ignored'.
function mark(panel, x, y) {
  if (state.phase !== 'playing') return 'ignored';
  const now = performance.now();

  for (const diff of round().diffs) {
    if (state.found.includes(diff.id)) continue;
    const p = pointInPanel(diff, panel);
    if (Math.hypot(x - p.x, y - p.y) > p.r) continue;

    const step = state.found.length;
    state.found.push(diff.id);
    state.foundAt.set(diff.id, now);
    state.score += SCORE.found;
    state.scorePulseUntil = now + 420;
    if (state.hintMark?.id === diff.id) state.hintMark = null;
    sounds.found(step);
    // Celebrate on both pictures — the twin rings itself too.
    for (const side of [0, 1]) {
      const q = pointInPanel(diff, side);
      burst(side, q.x, q.y, side === panel ? 16 : 9);
    }
    floatText(panel, p.x, p.y - p.r * 0.8, `+${SCORE.found}`, INK.gold);
    say(
      remaining() === 0
        ? `Found ${state.found.length}/${round().diffs.length}: ${diff.label}. That was the last one!`
        : `Found ${state.found.length}/${round().diffs.length}: ${diff.label}. ${remaining()} to go!`,
    );
    if (remaining() === 0) completeRound();
    return 'found';
  }

  // Re-clicking a ringed difference is forgiven, never penalised.
  for (const diff of round().diffs) {
    if (!state.found.includes(diff.id)) continue;
    const p = pointInPanel(diff, panel);
    if (Math.hypot(x - p.x, y - p.y) <= p.r) {
      state.ripples.push({ panel, x: p.x, y: p.y, born: now });
      sounds.already();
      say('That one is already ringed — keep looking!');
      return 'ignored';
    }
  }

  state.mistakes += 1;
  state.score = Math.max(0, state.score + SCORE.wrong);
  state.wrongMarks.push({ panel, x, y, born: now, until: now + 900 });
  if (!REDUCED_MOTION) state.shakeUntil = now + 220;
  floatText(panel, x, y - 26, `${SCORE.wrong}`, '#ff8fab');
  sounds.wrong();
  say(`No difference there — ${SCORE.wrong} points. ${remaining()} still hiding.`);
  return 'wrong';
}

function useHint() {
  if (state.phase !== 'playing') return;
  if (state.hintsLeft <= 0) {
    sounds.already();
    say('No hints left this round — trust your eyes!');
    return;
  }
  const unfound = round().diffs.filter((diff) => !state.found.includes(diff.id));
  if (unfound.length === 0) return;
  // Rotate through the unfound list so repeat hints show different spots.
  const target = unfound[state.hintsUsed % unfound.length];
  state.hintsLeft -= 1;
  state.hintsUsed += 1;
  state.score = Math.max(0, state.score + SCORE.hint);
  state.hintMark = { id: target.id, until: performance.now() + 2600 };
  const p = pointInPanel(target, state.cursor.panel);
  floatText(state.cursor.panel, p.x, p.y - 44, `${SCORE.hint}`, INK.lilac);
  sounds.hint();
  say(
    `Hint (${SCORE.hint}): watch the pulsing ring… ` +
    `${state.hintsLeft} hint${state.hintsLeft === 1 ? '' : 's'} left.`,
  );
}

// ---------------------------------------------------------------------------
// Buttons (canvas-drawn, hit-tested; every one has a keyboard equivalent)
// ---------------------------------------------------------------------------
const BUTTONS = [
  {
    id: 'hint', x: 1032, y: 16, w: 104, h: 44,
    label: () => `💡 Hint ×${state.hintsLeft}`,
    enabled: () => state.hintsLeft > 0,
    press: useHint,
  },
  {
    id: 'restart', x: 1146, y: 16, w: 52, h: 44,
    label: () => '↻',
    enabled: () => state.phase === 'playing',
    press: restartRound,
  },
  {
    id: 'sound', x: 1206, y: 16, w: 52, h: 44,
    label: () => (sounds.muted ? '✕♪' : '♪'),
    enabled: () => true,
    press: () => {
      const nowMuted = sounds.toggleMute();
      say(nowMuted ? 'Sound off.' : 'Sound on.');
    },
  },
];
const OVERLAY_BUTTON = { x: 490, y: 470, w: 300, h: 62 };

function pressOverlay() {
  sounds.click();
  if (state.phase === 'title' || state.phase === 'gameWin') {
    startRound(0, { freshGame: true });
  } else if (state.phase === 'roundWin') {
    startRound(state.round + 1);
  }
}

const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

// Which panel (if any) contains a stage point, and where inside it?
function panelAt(p) {
  for (let panel = 0; panel < 2; panel++) {
    const local = { x: p.x - PANEL_X[panel], y: p.y - PANEL_Y };
    if (local.x >= 0 && local.x <= PANEL.w && local.y >= 0 && local.y <= PANEL.h) {
      return { panel, ...local };
    }
  }
  return null;
}

function stagePoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * STAGE.w,
    y: ((event.clientY - rect.top) / rect.height) * STAGE.h,
  };
}

// ---------------------------------------------------------------------------
// Pointer input
// ---------------------------------------------------------------------------
canvas.addEventListener('pointermove', (event) => {
  const p = stagePoint(event);
  state.hoverButton = BUTTONS.find((b) => inside(p, b))?.id ?? null;
  state.hoverOverlay = state.phase !== 'playing' && inside(p, OVERLAY_BUTTON);
  const hit = panelAt(p);
  if (hit && state.phase === 'playing') {
    state.cursor = { ...hit, visible: true, viaKeyboard: false };
  } else if (!state.cursor.viaKeyboard) {
    state.cursor.visible = false;
  }
  canvas.style.cursor =
    state.hoverOverlay || (state.phase === 'playing' && state.hoverButton)
      ? 'pointer'
      : 'crosshair';
});

canvas.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  canvas.focus();
  sounds.unlock();
  const p = stagePoint(event);

  if (state.phase !== 'playing') {
    if (inside(p, OVERLAY_BUTTON)) {
      state.pressedButton = 'overlay';
      pressOverlay();
    }
    return;
  }
  const button = BUTTONS.find((b) => inside(p, b));
  if (button) {
    state.pressedButton = button.id;
    if (button.enabled()) button.press();
    else sounds.already();
    return;
  }
  const hit = panelAt(p);
  if (hit) {
    state.cursor = { ...hit, visible: true, viaKeyboard: false };
    mark(hit.panel, hit.x, hit.y);
  }
});

for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
  canvas.addEventListener(type, () => {
    state.pressedButton = null;
    if (type === 'pointerleave') {
      state.hoverButton = null;
      state.hoverOverlay = false;
      if (!state.cursor.viaKeyboard) state.cursor.visible = false;
    }
  });
}

// ---------------------------------------------------------------------------
// Keyboard input
// ---------------------------------------------------------------------------
canvas.addEventListener('keydown', (event) => {
  const c = state.cursor;
  const step = event.shiftKey ? 6 : 20; // Shift = fine aim
  let handled = true;

  const move = (dx, dy) => {
    c.x = clamp(c.x + dx, 0, PANEL.w);
    c.y = clamp(c.y + dy, 0, PANEL.h);
    c.visible = true;
    c.viaKeyboard = true;
  };

  switch (event.key) {
    case 'ArrowLeft': case 'a': case 'A': move(-step, 0); break;
    case 'ArrowRight': case 'd': case 'D': move(step, 0); break;
    case 'ArrowUp': case 'w': case 'W': move(0, -step); break;
    case 'ArrowDown': case 's': case 'S': move(0, step); break;
    case 'Tab':
      c.panel = 1 - c.panel;
      c.visible = true;
      c.viaKeyboard = true;
      say(c.panel === 0 ? 'Aiming at the original picture.' : 'Aiming at the twin picture.');
      break;
    case 'Enter': case ' ':
      sounds.unlock();
      if (state.phase === 'playing') mark(c.panel, c.x, c.y);
      else pressOverlay();
      break;
    case 'h': case 'H': useHint(); break;
    case 'm': case 'M': BUTTONS.find((b) => b.id === 'sound').press(); break;
    case 'n': case 'N': if (state.phase === 'roundWin') pressOverlay(); break;
    case 'r': case 'R': restartRound(); break;
    case 'Escape': canvas.blur(); break; // hand focus back to the page
    default: handled = false;
  }
  if (handled) event.preventDefault();
});

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------
function roundedRectPath(x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else { // older engines: same shape, spelled out
    const rr = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}

function text(str, x, y, size, color, align = 'left', weight = '700') {
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", Verdana, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function pill(x, y, w, h, fill) {
  roundedRectPath(x, y, w, h, h / 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function ring(x, y, r, color, width, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

// Ease-out with a gentle overshoot, for markers and stars popping in.
function popScale(t) {
  if (REDUCED_MOTION || t >= 1) return 1;
  const c = 1.70158;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}
const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);

// ---------------------------------------------------------------------------
// Header / footer
// ---------------------------------------------------------------------------
function drawHeader(now) {
  const g = ctx.createLinearGradient(0, 0, 0, HEADER_H);
  g.addColorStop(0, '#2b1f57');
  g.addColorStop(1, '#1d1745');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, STAGE.w, HEADER_H);

  text('🏮 TWIN LANTERNS', 24, 28, 27, INK.gold);
  text('spot the difference', 26, 56, 15, INK.lilac, 'left', '600');

  text(`ROUND ${state.round + 1}/${ROUNDS.length}`, 330, 24, 16, INK.sky);
  text(round().name, 330, 50, 21, INK.cream);

  // Found counter, with a pip per difference so progress reads at a glance.
  pill(566, 14, 218, 48, INK.red);
  text(
    `FOUND ${state.found.length}/${round().diffs.length} · ${remaining()} LEFT`,
    675, 31, 18, INK.cream, 'center',
  );
  const total = round().diffs.length;
  const pipGap = 17;
  const pipStartX = 675 - ((total - 1) * pipGap) / 2;
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    ctx.arc(pipStartX + i * pipGap, 51, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = i < state.found.length ? INK.gold : 'rgba(255,255,255,.35)';
    ctx.fill();
  }

  // Score pill glows briefly whenever the score changes.
  const pulsing = now < state.scorePulseUntil && !REDUCED_MOTION;
  pill(796, 14, 108, 48, pulsing ? '#55408f' : INK.pill);
  text(`★ ${state.score}`, 850, 39, pulsing ? 22 : 20, INK.gold, 'center');

  // Timer warms up as the speed bonus drains away (gone around 2:30).
  const timerColor = state.elapsed >= 135 ? '#ff8fab' : state.elapsed >= 90 ? INK.gold : INK.cream;
  pill(914, 14, 108, 48, INK.pill);
  text(`⏱ ${formatTime(state.elapsed)}`, 968, 39, 20, timerColor, 'center');

  for (const b of BUTTONS) {
    const enabled = b.enabled() && state.phase === 'playing' || b.id === 'sound';
    const hovered = state.hoverButton === b.id && state.phase === 'playing';
    const pressed = state.pressedButton === b.id;
    const lift = REDUCED_MOTION ? 0 : hovered && !pressed ? -1.5 : pressed ? 1 : 0;
    const fill = !enabled
      ? '#453a75'
      : b.id === 'hint'
        ? (hovered ? '#ffb37e' : '#f4a261')
        : (hovered ? '#4a3785' : INK.pill);
    if (hovered && enabled) {
      ctx.save();
      ctx.shadowColor = 'rgba(255,209,102,.55)';
      ctx.shadowBlur = 14;
      pill(b.x, b.y + lift, b.w, b.h, fill);
      ctx.restore();
    } else {
      pill(b.x, b.y + lift, b.w, b.h, fill);
    }
    text(
      b.label(), b.x + b.w / 2, b.y + b.h / 2 + 1 + lift,
      b.id === 'hint' ? 18 : 21,
      !enabled ? INK.faint : b.id === 'hint' ? '#4a2408' : INK.cream,
      'center',
    );
  }

  text('ORIGINAL', PANEL_X[0] + 4, 84, 13, INK.lilac);
  text('THE TWIN — spot what changed', PANEL_X[1] + 4, 84, 13, INK.gold);
}

function drawFooter() {
  ctx.fillStyle = '#1d1745';
  ctx.fillRect(0, FOOTER_Y, STAGE.w, STAGE.h - FOOTER_Y);

  pill(24, 618, 856, 46, INK.pillDark);
  text(state.message, 44, 642, 19, INK.cream);

  // One lantern per round: green = solved, gold = current, dim = ahead.
  for (let i = 0; i < ROUNDS.length; i++) {
    const x = 928 + i * 56;
    const y = 641;
    const solved = i < state.round || state.phase === 'gameWin';
    ctx.save();
    if (solved || i === state.round) {
      ctx.shadowColor = solved ? 'rgba(123,228,149,.7)' : 'rgba(255,209,102,.7)';
      ctx.shadowBlur = 12;
    }
    ctx.beginPath();
    ctx.ellipse(x, y, 17, 21, 0, 0, Math.PI * 2);
    ctx.fillStyle = solved ? INK.green : i === state.round ? INK.gold : '#453a75';
    ctx.fill();
    ctx.restore();
    text(String(i + 1), x, y + 1, 16, i <= state.round ? '#33224f' : INK.lilac, 'center');
  }

  text(
    'Click either picture · Arrows/WASD + Enter to mark · Tab switches picture · H hint · R restart · M sound',
    24, 692, 16, INK.faint, 'left', '600',
  );
  text(
    `Mistakes: ${state.mistakes}   ·   Total time ${formatTime(state.totalElapsed)}`,
    STAGE.w - 24, 692, 16, INK.faint, 'right', '600',
  );
}

// ---------------------------------------------------------------------------
// Panels, markers and effects
// ---------------------------------------------------------------------------
function drawFoundMarker(panel, diff, index, now) {
  const p = pointInPanel(diff, panel);
  const age = now - (state.foundAt.get(diff.id) ?? now - 1000);
  const scale = popScale(clamp(age / 340, 0, 1));
  const r = Math.max(24, p.r * 0.74) * scale;

  ring(p.x, p.y, r, INK.cream, 7);
  ring(p.x, p.y, r, INK.red, 4);

  // Numbered badge at the ring's shoulder, in found order.
  const bx = p.x + r * 0.72;
  const by = p.y - r * 0.72;
  ctx.beginPath();
  ctx.arc(bx, by, 13 * scale, 0, Math.PI * 2);
  ctx.fillStyle = INK.red;
  ctx.fill();
  ctx.strokeStyle = INK.cream;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  text(String(index + 1), bx, by + 1, 15, INK.cream, 'center');
}

function drawHintPulse(panel, now) {
  if (!state.hintMark || now >= state.hintMark.until) return;
  const diff = round().diffs.find((d) => d.id === state.hintMark.id);
  if (!diff || state.found.includes(diff.id)) return;
  const p = pointInPanel(diff, panel);
  const fade = clamp((state.hintMark.until - now) / 500, 0, 1);
  const wave = REDUCED_MOTION ? 0 : Math.sin(now / 130);

  ring(p.x, p.y, 30 + wave * 9, INK.gold, 6, fade);
  ring(p.x, p.y, 42 + wave * 11, INK.gold, 3, 0.45 * fade);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
  ctx.fillStyle = INK.gold;
  ctx.fill();
  ctx.restore();
}

function drawPanel(panel, now) {
  const shake = now < state.shakeUntil ? Math.sin(now / 18) * 3 : 0;
  ctx.save();
  ctx.translate(PANEL_X[panel] + shake, PANEL_Y);

  // The picture itself, clipped to rounded corners.
  ctx.save();
  roundedRectPath(0, 0, PANEL.w, PANEL.h, 12);
  ctx.clip();
  paintPanel(ctx, round(), panel === 1);
  ctx.restore();

  state.found.forEach((id, i) => {
    const diff = round().diffs.find((d) => d.id === id);
    if (diff) drawFoundMarker(panel, diff, i, now);
  });

  drawHintPulse(panel, now);

  // Expanding neutral ripple where an already-found spot was re-clicked.
  for (const ripple of state.ripples) {
    if (ripple.panel !== panel) continue;
    const t = (now - ripple.born) / 520;
    if (t > 1) continue;
    ring(ripple.x, ripple.y, 14 + easeOut(t) * 30, INK.cream, 3, 0.8 * (1 - t));
  }

  // Wrong-click crosses fade and shrink away.
  for (const wm of state.wrongMarks) {
    if (wm.panel !== panel || now >= wm.until) continue;
    const t = clamp((wm.until - now) / 900, 0, 1);
    const arm = 15 * (0.55 + 0.45 * t);
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.6);
    ctx.strokeStyle = INK.deepRed;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(wm.x - arm, wm.y - arm); ctx.lineTo(wm.x + arm, wm.y + arm);
    ctx.moveTo(wm.x + arm, wm.y - arm); ctx.lineTo(wm.x - arm, wm.y + arm);
    ctx.stroke();
    ctx.restore();
  }

  // Sparkles.
  for (const s of state.particles) {
    if (s.panel !== panel) continue;
    const t = (now - s.born) / s.life;
    if (t > 1) continue;
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.size * (1 - t * 0.5), 0, Math.PI * 2);
    ctx.fillStyle = s.color;
    ctx.fill();
    ctx.restore();
  }

  // Floating score popups drift upward and fade.
  for (const f of state.floaters) {
    if (f.panel !== panel) continue;
    const t = (now - f.born) / 950;
    if (t > 1) continue;
    ctx.save();
    ctx.globalAlpha = 1 - t * t;
    ctx.shadowColor = 'rgba(13,10,36,.8)';
    ctx.shadowBlur = 6;
    text(f.text, f.x, f.y - easeOut(t) * 42, 24, f.color, 'center');
    ctx.restore();
  }

  // Aim ring (mouse hover or keyboard cursor), with crosshair ticks.
  if (state.phase === 'playing' && state.cursor.visible && state.cursor.panel === panel) {
    const { x, y } = state.cursor;
    ring(x, y, 17, INK.cream, 3, 0.95);
    ring(x, y, 17, INK.red, 1.6, 0.85);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      ctx.moveTo(x + dx * 21, y + dy * 21);
      ctx.lineTo(x + dx * 27, y + dy * 27);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fillStyle = INK.red;
    ctx.fill();
    ctx.restore();
  }

  roundedRectPath(0, 0, PANEL.w, PANEL.h, 12);
  ctx.strokeStyle = panel === 0 ? INK.sky : INK.gold;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Overlays (title / round win / game win)
// ---------------------------------------------------------------------------
function drawStars(cx, y, now) {
  // Earned stars pop in one after another; unearned stay as faint outlines.
  for (let i = 0; i < 3; i++) {
    const x = cx + (i - 1) * 62;
    const delay = 220 + i * 240;
    const t = clamp((now - state.phaseSince - delay) / 320, 0, 1);
    const scale = i < state.stars ? popScale(t) : 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    if (i < state.stars) {
      ctx.shadowColor = 'rgba(255,209,102,.75)';
      ctx.shadowBlur = 18;
    }
    text(i < state.stars ? '★' : '☆', 0, 0, 54, i < state.stars ? INK.gold : '#5a4a8f', 'center');
    ctx.restore();
  }
}

function statBox(cx, y, w, label, value) {
  pill(cx - w / 2, y - 27, w, 54, 'rgba(58,42,110,.65)');
  text(label, cx, y - 12, 13, INK.lilac, 'center', '600');
  text(value, cx, y + 13, 21, INK.cream, 'center');
}

function drawOverlay(now) {
  if (state.phase === 'playing') return;

  const appear = REDUCED_MOTION ? 1 : easeOut(clamp((now - state.phaseSince) / 300, 0, 1));
  ctx.save();
  ctx.fillStyle = `rgba(13,10,36,${0.62 * appear})`;
  ctx.fillRect(0, HEADER_H, STAGE.w, STAGE.h - HEADER_H);

  const card = { x: 340, y: 150 + (1 - appear) * 26, w: 600, h: 420 };
  ctx.globalAlpha = appear;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 14;
  roundedRectPath(card.x, card.y, card.w, card.h, 22);
  ctx.fillStyle = INK.panel;
  ctx.fill();
  ctx.restore();
  roundedRectPath(card.x, card.y, card.w, card.h, 22);
  ctx.strokeStyle = INK.gold;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // A string of little lanterns along the card's top edge.
  const lanternColors = ['#ff5d5d', '#ffb84d', '#ffe066', '#7be495', '#4dc9ff', '#c792ff'];
  for (let i = 0; i < 9; i++) {
    const x = card.x + 52 + i * 62;
    const sway = REDUCED_MOTION ? 0 : Math.sin(now / 640 + i * 0.9) * 2.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(201,184,255,.5)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, card.y + 2);
    ctx.lineTo(x + sway, card.y + 16);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x + sway, card.y + 27, 10, 12, 0, 0, Math.PI * 2);
    ctx.fillStyle = lanternColors[i % lanternColors.length];
    ctx.shadowColor = lanternColors[i % lanternColors.length];
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.restore();
  }

  const cx = STAGE.w / 2;
  const top = card.y; // text positions ride the card's entrance slide

  if (state.phase === 'title') {
    text('🏮 TWIN LANTERNS 🏮', cx, top + 78, 42, INK.gold, 'center');
    text('Spot the Difference', cx, top + 120, 27, INK.cream, 'center');
    text('Six postcard scenes, each with a twin that is not quite identical.', cx, top + 166, 19, '#e6defc', 'center', '600');
    text('Click a difference in either picture to ring it on both.', cx, top + 196, 19, '#e6defc', 'center', '600');
    text('Wrong clicks cost 25 points · 3 hints per round · beat the clock for bonus stars.', cx, top + 226, 17, INK.lilac, 'center', '600');
    text('Night Market → Harbour → Kite Park → Bakery Street → Mountain Camp → Coral Cove', cx, top + 266, 16, INK.sky, 'center', '600');
  } else if (state.phase === 'roundWin') {
    const next = ROUNDS[state.round + 1];
    text(`${round().name} — complete!`, cx, top + 82, 36, INK.gold, 'center');
    drawStars(cx, top + 136, now);
    statBox(cx - 168, top + 208, 156, 'TIME', formatTime(state.elapsed));
    statBox(cx, top + 208, 156, 'SPEED BONUS', `+${state.lastBonus}`);
    statBox(cx + 168, top + 208, 156, 'SCORE', String(state.score));
    text(
      `All ${round().diffs.length} differences found · Mistakes ${state.mistakes} · Hints used ${state.hintsUsed}`,
      cx, top + 258, 18, INK.lilac, 'center', '600',
    );
    text(`Next: ${next.name} (${next.diffs.length} differences)`, cx, top + 288, 18, INK.sky, 'center', '600');
  } else {
    const totalDiffs = ROUNDS.reduce((sum, r) => sum + r.diffs.length, 0);
    text('🎉 ALL SIX POSTCARDS SOLVED!', cx, top + 82, 36, INK.gold, 'center');
    drawStars(cx, top + 136, now);
    statBox(cx - 168, top + 208, 156, 'FINAL SCORE', String(state.score));
    statBox(cx, top + 208, 156, 'TOTAL TIME', formatTime(state.totalElapsed));
    statBox(cx + 168, top + 208, 156, 'DIFFERENCES', String(totalDiffs));
    text('Market, harbour, park, bakery street,', cx, top + 258, 19, INK.lilac, 'center', '600');
    text('mountain camp and coral cove — every twin unmasked.', cx, top + 286, 19, INK.lilac, 'center', '600');
  }

  // Call-to-action button (geometry fixed; QA and players click its centre).
  const b = OVERLAY_BUTTON;
  const hovered = state.hoverOverlay;
  ctx.save();
  ctx.shadowColor = hovered ? 'rgba(255,209,102,.65)' : 'rgba(230,57,80,.5)';
  ctx.shadowBlur = hovered ? 22 : 12;
  pill(b.x, b.y + (1 - appear) * 26, b.w, b.h, hovered ? '#f04a63' : INK.red);
  ctx.restore();
  const label =
    state.phase === 'title'
      ? '▶  START ROUND 1'
      : state.phase === 'roundWin'
        ? `▶  ROUND ${state.round + 2}: ${ROUNDS[state.round + 1].name.toUpperCase()}`
        : '↻  PLAY AGAIN';
  text(label, cx, b.y + b.h / 2 + 1 + (1 - appear) * 26, 21, INK.cream, 'center');

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Frame loop
// ---------------------------------------------------------------------------
function updateEffects(now, dt) {
  for (const s of state.particles) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vy += 190 * dt; // gentle gravity on the sparkles
    s.vx *= 1 - 1.6 * dt;
  }
  state.particles = state.particles.filter((s) => now - s.born < s.life);
  state.floaters = state.floaters.filter((f) => now - f.born < 950);
  state.ripples = state.ripples.filter((r) => now - r.born < 520);
  state.wrongMarks = state.wrongMarks.filter((wm) => now < wm.until);
  if (state.hintMark && now >= state.hintMark.until) state.hintMark = null;
}

function draw(now) {
  ctx.setTransform(PIXEL_RATIO, 0, 0, PIXEL_RATIO, 0, 0);
  ctx.fillStyle = '#14102b';
  ctx.fillRect(0, 0, STAGE.w, STAGE.h);
  drawHeader(now);
  drawPanel(0, now);
  drawPanel(1, now);
  drawFooter();
  drawOverlay(now);
}

// ---------------------------------------------------------------------------
// Screenshot staging states (?shot=cover|harbor|park|coral)
// ---------------------------------------------------------------------------
const SHOTS = {
  cover: { round: 0, foundIdx: [0, 3, 5], score: 300, elapsed: 47, hintsLeft: 2, message: 'Three ringed — five differences are still hiding in the night market…' },
  harbor: { round: 1, foundIdx: [1, 2, 4, 6], score: 1180, elapsed: 63, hintsLeft: 3, message: 'Four found at the harbour — four to go. Mind the cat!' },
  park: { round: 2, foundIdx: [0, 3, 4, 7], score: 2240, elapsed: 58, hintsLeft: 2, message: 'Kite Park: four ringed, five still fluttering out of sight…' },
  coral: { round: 5, foundIdx: [0, 1, 3, 5, 8], score: 5120, elapsed: 74, hintsLeft: 1, message: 'Final dive — five ringed, five left in the coral cove!' },
};

if (SHOT && SHOTS[SHOT]) {
  const s = SHOTS[SHOT];
  startRound(s.round, { freshGame: true });
  state.found = s.foundIdx.map((i) => round().diffs[i].id);
  // Markers pre-settled (no pop-in mid-capture).
  for (const id of state.found) state.foundAt.set(id, performance.now() - 5000);
  state.score = s.score;
  state.elapsed = s.elapsed;
  state.totalElapsed = s.elapsed + s.round * 95;
  state.hintsLeft = s.hintsLeft;
  say(s.message);
}

let lastTimestamp = performance.now();
function frame(timestamp) {
  // Cap the step so returning from a hidden tab never fast-forwards the clock.
  const dt = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  if (state.phase === 'playing' && !SHOT && !document.hidden) {
    state.elapsed += dt;
    state.totalElapsed += dt;
  }
  updateEffects(timestamp, dt);
  draw(timestamp);
  if (SHOT) window.__shotReady = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
canvas.focus();

// ---------------------------------------------------------------------------
// QA hooks (used by qa-test.mjs; harmless in normal play)
// ---------------------------------------------------------------------------
window.__spotGameTestHooks = {
  snapshot: () => ({
    phase: state.phase,
    round: state.round,
    roundName: round().name,
    found: [...state.found],
    foundCount: state.found.length,
    total: round().diffs.length,
    remaining: remaining(),
    score: state.score,
    mistakes: state.mistakes,
    hintsLeft: state.hintsLeft,
    elapsed: Math.floor(state.elapsed),
    message: state.message,
  }),
  rounds: () => ROUNDS.map((r) => ({ name: r.name, diffs: r.diffs.length })),
  diffs: () =>
    round().diffs.map((diff) => ({
      id: diff.id,
      kind: diff.kind,
      label: diff.label,
      ...diffPoints(round(), diff),
    })),
  panelGeometry: () => ({
    panelX: [...PANEL_X],
    panelY: PANEL_Y,
    panelW: PANEL.w,
    panelH: PANEL.h,
    width: STAGE.w,
    height: STAGE.h,
  }),
  start: () => startRound(0, { freshGame: true }),
  gotoRound: (i) => startRound(i),
  mark: (panel, x, y) => mark(panel, x, y),
  hint: () => useHint(),
  next: () => pressOverlay(),
};
