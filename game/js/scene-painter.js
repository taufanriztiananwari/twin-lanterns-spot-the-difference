// scene-painter.js — Twin Lanterns artwork (post-opening rebuild).
//
// Every pixel of the six postcards is drawn here from canvas
// primitives: no image files, no web fonts, no external assets, so
// the game works fully offline and both panels render identically
// except for the mutations registered in scene-data.js.
//
// Public API (consumed by main-game.js):
//   paintPanel(ctx, round, mutated)  — one whole 604x500 panel
//   paintBackground(ctx, round)      — sky / water / ground dressing
//   paintObject(ctx, obj)            — a single scenery object
//
// Conventions: an object's (x, y) is its visual centre and `s` a
// uniform scale.  Painters receive the object untouched; mutation
// handling (hide / colour / move / scale / extra) lives in
// paintPanel, never inside an individual painter, so artwork code
// stays a pure function of the object it is handed.

import { PANEL } from './scene-data.js';

/* ------------------------------------------------------------------ */
/* Tiny drawing vocabulary                                             */
/* ------------------------------------------------------------------ */

function circle(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}

function ring(ctx, x, y, r, stroke, width) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.stroke();
}

function ellipse(ctx, x, y, rx, ry, fill, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}

function rect(ctx, x, y, w, h, fill) {
  if (fill) ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
}

function rrect(ctx, x, y, w, h, r, fill) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}

function tri(ctx, x1, y1, x2, y2, x3, y3, fill) {
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}

function poly(ctx, points, fill) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}

function line(ctx, x1, y1, x2, y2, stroke, w = 2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function curve(ctx, x1, y1, cx, cy, x2, y2, stroke, w = 2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.stroke();
}

// Soft radial halo behind glowing things (lanterns, lamps, fire).
// Drawn with alpha so it tints whatever is behind instead of
// punching a flat disc into the scene.
function glow(ctx, x, y, r, colour, alpha = 0.28) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Contact shadow: a flat dark ellipse that grounds standing props.
function shadow(ctx, x, y, rx, alpha = 0.2) {
  ellipse(ctx, x, y, rx, rx * 0.22, `rgba(10,8,30,${alpha})`);
}

// A five-point star centred on (x, y); shared by sky stars and
// starfish so both read as the same family of shapes.
function starShape(ctx, x, y, r, fill, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = rot + (i / 10) * Math.PI * 2;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// Smiling face used by sun and moon, scaled to the body radius.
function face(ctx, x, y, s, ink) {
  circle(ctx, x - 11 * s, y - 4 * s, 3.4 * s, ink);
  circle(ctx, x + 11 * s, y - 4 * s, 3.4 * s, ink);
  ctx.beginPath();
  ctx.arc(x, y + 4 * s, 13 * s, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3 * s;
  ctx.lineCap = 'round';
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* Background: gradient, theme dressing, ground                        */
/* ------------------------------------------------------------------ */

export function paintBackground(ctx, round) {
  // Sky (or open water, in the cove) as a two-stop vertical gradient.
  const g = ctx.createLinearGradient(0, 0, 0, PANEL.h);
  g.addColorStop(0, round.sky[0]);
  g.addColorStop(1, round.sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, PANEL.w, PANEL.h);

  if (round.theme === 'cove') {
    // Slanted god-rays filtering down through the water.
    ctx.save();
    ctx.globalAlpha = 0.13;
    ctx.fillStyle = '#dff6ff';
    for (const x of [40, 180, 330, 475]) {
      poly(ctx, [[x, 0], [x + 48, 0], [x + 138, round.groundY], [x + 42, round.groundY]], '#dff6ff');
    }
    ctx.restore();
    // A second, fainter set of rays for depth.
    ctx.save();
    ctx.globalAlpha = 0.07;
    for (const x of [110, 260, 410, 545]) {
      poly(ctx, [[x, 0], [x + 26, 0], [x + 86, round.groundY], [x + 30, round.groundY]], '#ffffff');
    }
    ctx.restore();
  }

  if (round.theme === 'market' || round.theme === 'camp') {
    // Warm pool of light where people gather, low in the frame.
    glow(ctx, 302, 432, 340, '#ffd166', 0.16);
  }
  if (round.theme === 'harbour') {
    // Dawn sheen on the water: horizontal light streaks.
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = '#ffe9a8';
    for (let i = 0; i < 9; i++) {
      const y = round.groundY + 16 + i * 13;
      const w = 46 + ((i * 53) % 90);
      const x = (i * 137) % 520 + 20;
      rrect(ctx, x, y, w, 4, 2, '#ffe9a8');
    }
    ctx.restore();
  }
  if (round.theme === 'park') {
    // Mown-lawn stripes, alternating very slightly in tone.
    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 6; i += 2) {
      ctx.fillRect(i * (PANEL.w / 6), round.groundY, PANEL.w / 6, PANEL.h - round.groundY);
    }
    ctx.restore();
  }
  if (round.theme === 'street') {
    // Paving joints on the bakery street.
    ctx.save();
    ctx.strokeStyle = 'rgba(90,60,35,.28)';
    ctx.lineWidth = 2;
    for (let x = 40; x < PANEL.w; x += 76) {
      line(ctx, x, round.groundY + 6, x - 14, PANEL.h, 'rgba(90,60,35,.28)', 2);
    }
    line(ctx, 0, round.groundY + 34, PANEL.w, round.groundY + 34, 'rgba(90,60,35,.22)', 2);
    ctx.restore();
  }

  // Ground band with a lit top edge.
  rect(ctx, 0, round.groundY, PANEL.w, PANEL.h - round.groundY, round.ground);
  ctx.save();
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, round.groundY, PANEL.w, 4);
  ctx.restore();

  // Deterministic ground speckle (fixed arithmetic pattern — the
  // same in both panels, so it can never look like a difference).
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = '#000000';
  const depth = Math.max(20, PANEL.h - round.groundY - 22);
  for (let i = 0; i < 28; i++) {
    const x = ((i * 83) % 590) + 7;
    const y = round.groundY + 14 + ((i * 37) % depth);
    ellipse(ctx, x, y, 9, 3, '#000000');
  }
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 18; i++) {
    const x = ((i * 113 + 40) % 590) + 7;
    const y = round.groundY + 10 + ((i * 47) % depth);
    ellipse(ctx, x, y, 6, 2.2, '#ffffff');
  }
  ctx.restore();

  if (round.theme === 'market' || round.theme === 'street') {
    // The wires the lantern strings hang from, sagging between edges.
    ctx.save();
    ctx.strokeStyle = 'rgba(20,14,40,.5)';
    ctx.lineWidth = 2;
    for (const y of [88, 146]) {
      ctx.beginPath();
      ctx.moveTo(-4, y - 16);
      ctx.quadraticCurveTo(302, y + 36, 608, y - 16);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (round.theme === 'camp') {
    // A faint Milky-Way smudge behind the peaks.
    ctx.save();
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = '#c9d8ff';
    ctx.beginPath();
    ctx.ellipse(330, 96, 300, 42, -0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Object painters                                                     */
/* ------------------------------------------------------------------ */

const PAINTERS = {
  /* --- sky --- */
  moon(ctx, o) {
    glow(ctx, o.x, o.y, 58 * o.s, '#ffe9a8', 0.35);
    circle(ctx, o.x, o.y, 30 * o.s, o.c);
    ctx.save();
    ctx.globalAlpha = 0.22;
    circle(ctx, o.x - 12 * o.s, o.y - 8 * o.s, 6.5 * o.s, '#d9b96a');
    circle(ctx, o.x + 14 * o.s, o.y + 13 * o.s, 4.5 * o.s, '#d9b96a');
    circle(ctx, o.x + 18 * o.s, o.y - 14 * o.s, 3.5 * o.s, '#d9b96a');
    ctx.restore();
    face(ctx, o.x, o.y, o.s * 0.92, '#8a6d2f');
  },

  sun(ctx, o) {
    glow(ctx, o.x, o.y, 86 * o.s, '#ffd166', 0.4);
    // Alternating long/short rays.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const inner = 40 * o.s;
      const outer = (i % 2 ? 50 : 58) * o.s;
      line(ctx,
        o.x + Math.cos(a) * inner, o.y + Math.sin(a) * inner,
        o.x + Math.cos(a) * outer, o.y + Math.sin(a) * outer,
        '#ffb84d', 5 * o.s);
    }
    circle(ctx, o.x, o.y, 34 * o.s, o.c);
    ctx.save();
    ctx.globalAlpha = 0.35;
    circle(ctx, o.x - 11 * o.s, o.y - 13 * o.s, 15 * o.s, '#fff3b0');
    ctx.restore();
    face(ctx, o.x, o.y, o.s, '#8a5a12');
    ctx.save();
    ctx.globalAlpha = 0.55;
    circle(ctx, o.x - 20 * o.s, o.y + 8 * o.s, 6 * o.s, '#ff9e7b');
    circle(ctx, o.x + 20 * o.s, o.y + 8 * o.s, 6 * o.s, '#ff9e7b');
    ctx.restore();
  },

  cloud(ctx, o) {
    // Puff cluster with a shaded underside.
    ellipse(ctx, o.x, o.y + 7 * o.s, 46 * o.s, 17 * o.s, 'rgba(90,120,160,.18)');
    ellipse(ctx, o.x, o.y, 46 * o.s, 20 * o.s, o.c);
    circle(ctx, o.x - 27 * o.s, o.y + 4 * o.s, 20 * o.s, o.c);
    circle(ctx, o.x + 3 * o.s, o.y - 13 * o.s, 27 * o.s, o.c);
    circle(ctx, o.x + 31 * o.s, o.y + 4 * o.s, 19 * o.s, o.c);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ellipse(ctx, o.x - 6 * o.s, o.y - 12 * o.s, 24 * o.s, 10 * o.s, '#ffffff');
    ctx.restore();
  },

  star(ctx, o) {
    glow(ctx, o.x, o.y, 20 * o.s, o.c, 0.3);
    starShape(ctx, o.x, o.y, 14 * o.s, o.c);
    circle(ctx, o.x, o.y, 2.6 * o.s, '#ffffff');
  },

  bird(ctx, o) {
    // Two arcs make the classic distant-gull silhouette.
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(o.x + side * 13 * o.s, o.y, 14 * o.s,
        Math.PI * (side < 0 ? 1.12 : 1.08), Math.PI * (side < 0 ? 1.92 : 1.88));
      ctx.strokeStyle = o.c;
      ctx.lineWidth = 3.4 * o.s;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    circle(ctx, o.x, o.y - 1 * o.s, 2.6 * o.s, o.c);
  },

  /* --- festival / street furniture --- */
  lantern(ctx, o) {
    line(ctx, o.x, o.y - 36 * o.s, o.x, o.y - 19 * o.s, 'rgba(20,14,40,.7)', 2);
    glow(ctx, o.x, o.y, 44 * o.s, o.c, 0.42);
    ellipse(ctx, o.x, o.y, 19 * o.s, 23 * o.s, o.c);
    // Ribs following the lantern's curve.
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.strokeStyle = '#7a2e1a';
    ctx.lineWidth = 1.6;
    for (const dx of [-11, 0, 11]) {
      ctx.beginPath();
      ctx.ellipse(o.x + dx * o.s * 0.55, o.y,
        Math.max(3, (19 - Math.abs(dx)) * o.s * 0.62), 23 * o.s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    // Lit core.
    ctx.save();
    ctx.globalAlpha = 0.5;
    ellipse(ctx, o.x, o.y, 8 * o.s, 13 * o.s, '#fff6d8');
    ctx.restore();
    rect(ctx, o.x - 8 * o.s, o.y - 27 * o.s, 16 * o.s, 6 * o.s, '#7a3b12');
    rect(ctx, o.x - 8 * o.s, o.y + 21 * o.s, 16 * o.s, 6 * o.s, '#7a3b12');
    line(ctx, o.x, o.y + 27 * o.s, o.x, o.y + 39 * o.s, '#ffd166', 3);
    circle(ctx, o.x, o.y + 41 * o.s, 3 * o.s, '#ffd166');
  },

  bunting(ctx, o) {
    // A short pennant swag: sagging cord, alternating triangle flags.
    curve(ctx, o.x - 62 * o.s, o.y - 14 * o.s, o.x, o.y + 16 * o.s,
      o.x + 62 * o.s, o.y - 14 * o.s, 'rgba(40,30,60,.65)', 2.2);
    const flags = ['#ff5d5d', '#ffd166', '#7be495', '#4dc9ff', '#ff8fab'];
    for (let i = 0; i < 5; i++) {
      const t = (i + 0.5) / 5;
      const fx = o.x + (t - 0.5) * 124 * o.s;
      const fy = o.y - 14 * o.s + Math.sin(t * Math.PI) * 15 * o.s;
      tri(ctx, fx - 10 * o.s, fy, fx + 10 * o.s, fy, fx, fy + 22 * o.s,
        i % 2 ? o.c : flags[i]);
    }
  },

  building(ctx, o) {
    const w = 112 * o.s;
    const h = 196 * o.s;
    const top = o.y - h / 2;
    shadow(ctx, o.x, o.y + h / 2 + 4 * o.s, w * 0.58, 0.16);
    rrect(ctx, o.x - w / 2, top, w, h, 6, o.c);
    // Side shading gives the facade a hint of depth.
    ctx.save();
    ctx.globalAlpha = 0.16;
    rect(ctx, o.x + w / 2 - 18 * o.s, top, 18 * o.s, h, '#000000');
    ctx.restore();
    // Roof: dark for night scenes, terracotta for pastel streets —
    // decided by the trim colour the scene supplied.
    tri(ctx, o.x - w / 2 - 9 * o.s, top, o.x + w / 2 + 9 * o.s, top,
      o.x, top - 42 * o.s, o.c2 === '#fff6ec' ? '#8a4a3a' : '#241a45');
    rect(ctx, o.x + w / 2 - 30 * o.s, top - 34 * o.s, 13 * o.s, 26 * o.s,
      o.c2 === '#fff6ec' ? '#a86a5a' : '#2e2255'); // chimney
    // Window grid; a fixed pattern of lit/dark panes, mullion cross.
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const wx = o.x - w / 2 + 16 * o.s + c * 34 * o.s;
        const wy = top + 24 * o.s + r * 46 * o.s;
        const lit = (r * 3 + c) % 3 !== 2;
        rrect(ctx, wx, wy, 22 * o.s, 30 * o.s, 3, lit ? o.c2 : '#5a6b8a');
        line(ctx, wx + 11 * o.s, wy, wx + 11 * o.s, wy + 30 * o.s, 'rgba(0,0,0,.25)', 2);
        line(ctx, wx, wy + 15 * o.s, wx + 22 * o.s, wy + 15 * o.s, 'rgba(0,0,0,.18)', 2);
        if (lit) {
          ctx.save();
          ctx.globalAlpha = 0.35;
          rect(ctx, wx + 2 * o.s, wy + 2 * o.s, 8 * o.s, 12 * o.s, '#ffffff');
          ctx.restore();
        }
      }
    }
    // Arched door with knob and step.
    rrect(ctx, o.x - 15 * o.s, o.y + h / 2 - 52 * o.s, 30 * o.s, 52 * o.s, 12 * o.s, '#4a3226');
    circle(ctx, o.x + 8 * o.s, o.y + h / 2 - 26 * o.s, 3 * o.s, '#ffd166');
    rect(ctx, o.x - 20 * o.s, o.y + h / 2 - 3 * o.s, 40 * o.s, 5 * o.s, 'rgba(0,0,0,.25)');
  },

  stall(ctx, o) {
    const w = 152 * o.s;
    shadow(ctx, o.x, o.y + 76 * o.s, w * 0.54, 0.18);
    rect(ctx, o.x - w / 2 + 8 * o.s, o.y - 6 * o.s, 9 * o.s, 78 * o.s, '#6e4a26');
    rect(ctx, o.x + w / 2 - 17 * o.s, o.y - 6 * o.s, 9 * o.s, 78 * o.s, '#6e4a26');
    // Counter with plank lines.
    rrect(ctx, o.x - w / 2, o.y + 30 * o.s, w, 44 * o.s, 5, '#8a5a34');
    for (const dy of [44, 58]) {
      line(ctx, o.x - w / 2 + 6 * o.s, o.y + dy * o.s,
        o.x + w / 2 - 6 * o.s, o.y + dy * o.s, 'rgba(60,35,15,.45)', 2.4);
    }
    // Goods piled on the counter, two rows deep.
    const goods = ['#ffb84d', '#ff5d5d', '#7be495', '#ffe066', '#ff8fab'];
    for (let i = 0; i < 5; i++) {
      const gx = o.x - w / 2 + 24 * o.s + i * 27 * o.s;
      circle(ctx, gx, o.y + 27 * o.s, 11 * o.s, goods[i]);
      circle(ctx, gx - 4 * o.s, o.y + 23 * o.s, 3.4 * o.s, 'rgba(255,255,255,.65)');
      if (i < 4) circle(ctx, gx + 13 * o.s, o.y + 18 * o.s, 8.5 * o.s, goods[(i + 2) % 5]);
    }
    // Striped awning with scalloped valance.
    for (let i = 0; i < 6; i++) {
      const seg = (w + 16 * o.s) / 6;
      const ax = o.x - w / 2 - 8 * o.s + i * seg;
      poly(ctx, [
        [ax, o.y - 52 * o.s], [ax + seg, o.y - 52 * o.s],
        [ax + seg + 7 * o.s, o.y - 8 * o.s], [ax - 7 * o.s, o.y - 8 * o.s],
      ], i % 2 ? o.c2 : o.c);
      circle(ctx, ax + seg / 2, o.y - 6 * o.s, 8 * o.s, i % 2 ? o.c2 : o.c);
    }
    line(ctx, o.x - w / 2 - 8 * o.s, o.y - 52 * o.s,
      o.x + w / 2 + 8 * o.s, o.y - 52 * o.s, '#5e3d20', 5 * o.s);
    // Hanging price tags under the awning.
    for (const dx of [-44, 0, 44]) {
      line(ctx, o.x + dx * o.s, o.y - 4 * o.s, o.x + dx * o.s, o.y + 6 * o.s, 'rgba(60,40,20,.7)', 1.6);
      rrect(ctx, o.x + (dx - 7) * o.s, o.y + 6 * o.s, 14 * o.s, 10 * o.s, 2, '#fff6d8');
    }
  },

  sign(ctx, o) {
    shadow(ctx, o.x, o.y + 70 * o.s, 26 * o.s, 0.16);
    rect(ctx, o.x - 4 * o.s, o.y + 16 * o.s, 8 * o.s, 54 * o.s, '#6e4a26');
    rrect(ctx, o.x - 52 * o.s, o.y - 30 * o.s, 104 * o.s, 50 * o.s, 9, o.c);
    ctx.strokeStyle = o.c2;
    ctx.lineWidth = 3.4 * o.s;
    ctx.beginPath();
    ctx.roundRect(o.x - 52 * o.s, o.y - 30 * o.s, 104 * o.s, 50 * o.s, 9);
    ctx.stroke();
    // Lantern glyph centred on the board, flanked by dots.
    ellipse(ctx, o.x, o.y - 5 * o.s, 13 * o.s, 16 * o.s, o.c2);
    rect(ctx, o.x - 6 * o.s, o.y - 24 * o.s, 12 * o.s, 5 * o.s, o.c2);
    line(ctx, o.x, o.y + 11 * o.s, o.x, o.y + 18 * o.s, o.c2, 3);
    for (const dx of [-34, 34]) circle(ctx, o.x + dx * o.s, o.y - 5 * o.s, 4 * o.s, o.c2);
    for (const dx of [-44, 44]) circle(ctx, o.x + dx * o.s, o.y - 22 * o.s, 2.6 * o.s, o.c2);
  },

  lamp(ctx, o) {
    shadow(ctx, o.x, o.y + 58 * o.s, 20 * o.s, 0.16);
    line(ctx, o.x, o.y + 52 * o.s, o.x, o.y - 38 * o.s, o.c2, 6 * o.s);
    line(ctx, o.x - 10 * o.s, o.y - 6 * o.s, o.x + 10 * o.s, o.y - 6 * o.s, o.c2, 4 * o.s);
    glow(ctx, o.x, o.y - 48 * o.s, 46 * o.s, o.c, 0.45);
    circle(ctx, o.x, o.y - 48 * o.s, 14 * o.s, o.c);
    ctx.save();
    ctx.globalAlpha = 0.6;
    circle(ctx, o.x - 4 * o.s, o.y - 53 * o.s, 5 * o.s, '#ffffff');
    ctx.restore();
    tri(ctx, o.x - 19 * o.s, o.y - 57 * o.s, o.x + 19 * o.s, o.y - 57 * o.s, o.x, o.y - 76 * o.s, o.c2);
    circle(ctx, o.x, o.y - 78 * o.s, 3.4 * o.s, o.c2);
    rect(ctx, o.x - 12 * o.s, o.y + 50 * o.s, 24 * o.s, 7 * o.s, o.c2);
  },

  bench(ctx, o) {
    shadow(ctx, o.x, o.y + 38 * o.s, 56 * o.s, 0.16);
    for (const dy of [-18, -5]) rrect(ctx, o.x - 52 * o.s, o.y + dy * o.s, 104 * o.s, 9 * o.s, 4, o.c);
    rrect(ctx, o.x - 52 * o.s, o.y + 12 * o.s, 104 * o.s, 10 * o.s, 4, o.c);
    for (const dx of [-42, 42]) {
      line(ctx, o.x + dx * o.s, o.y - 22 * o.s, o.x + dx * o.s, o.y + 36 * o.s, o.c2, 6 * o.s);
      line(ctx, o.x + dx * o.s, o.y + 22 * o.s,
        o.x + (dx + (dx < 0 ? -8 : 8)) * o.s, o.y + 36 * o.s, o.c2, 5 * o.s);
    }
  },

  umbrella(ctx, o) {
    shadow(ctx, o.x, o.y + 62 * o.s, 44 * o.s, 0.15);
    line(ctx, o.x, o.y + 60 * o.s, o.x, o.y - 16 * o.s, '#6e4a26', 5 * o.s);
    for (let i = 0; i < 6; i++) {
      const a1 = Math.PI + (i / 6) * Math.PI;
      const a2 = Math.PI + ((i + 1) / 6) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(o.x, o.y - 34 * o.s);
      ctx.arc(o.x, o.y - 12 * o.s, 62 * o.s, a1, a2);
      ctx.closePath();
      ctx.fillStyle = i % 2 ? o.c2 : o.c;
      ctx.fill();
    }
    // Scalloped rim dots.
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      circle(ctx, o.x + Math.cos(a) * 62 * o.s, o.y - 12 * o.s + Math.sin(a) * 62 * o.s,
        4.4 * o.s, i % 2 ? o.c : o.c2);
    }
    line(ctx, o.x, o.y - 34 * o.s, o.x, o.y - 46 * o.s, '#6e4a26', 4 * o.s);
    circle(ctx, o.x, o.y - 48 * o.s, 5.5 * o.s, o.c);
  },

  table(ctx, o) {
    shadow(ctx, o.x, o.y + 34 * o.s, 44 * o.s, 0.16);
    ellipse(ctx, o.x, o.y - 12 * o.s, 48 * o.s, 13 * o.s, o.c);
    ellipse(ctx, o.x, o.y - 15 * o.s, 48 * o.s, 12 * o.s, '#c98f5a');
    rect(ctx, o.x - 5 * o.s, o.y - 10 * o.s, 10 * o.s, 40 * o.s, o.c2);
    line(ctx, o.x - 22 * o.s, o.y + 32 * o.s, o.x + 22 * o.s, o.y + 32 * o.s, o.c2, 6 * o.s);
    // A cup, a pastry and a tiny vase on top.
    rrect(ctx, o.x - 27 * o.s, o.y - 30 * o.s, 16 * o.s, 11 * o.s, 3, '#fff6ec');
    curve(ctx, o.x - 11 * o.s, o.y - 27 * o.s, o.x - 4 * o.s, o.y - 25 * o.s,
      o.x - 11 * o.s, o.y - 21 * o.s, '#fff6ec', 3);
    circle(ctx, o.x + 13 * o.s, o.y - 26 * o.s, 8 * o.s, '#ffb84d');
    circle(ctx, o.x + 13 * o.s, o.y - 29 * o.s, 3.4 * o.s, '#e63950');
    tri(ctx, o.x + 30 * o.s, o.y - 18 * o.s, o.x + 40 * o.s, o.y - 18 * o.s,
      o.x + 35 * o.s, o.y - 32 * o.s, '#2a9d8f');
    circle(ctx, o.x + 35 * o.s, o.y - 36 * o.s, 5.5 * o.s, '#ff8fab');
  },

  bicycle(ctx, o) {
    shadow(ctx, o.x, o.y + 44 * o.s, 62 * o.s, 0.16);
    for (const dx of [-38, 38]) {
      ring(ctx, o.x + dx * o.s, o.y + 16 * o.s, 24 * o.s, o.c2, 4.4 * o.s);
      // Spokes.
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI;
        line(ctx,
          o.x + dx * o.s - Math.cos(a) * 22 * o.s, o.y + 16 * o.s - Math.sin(a) * 22 * o.s,
          o.x + dx * o.s + Math.cos(a) * 22 * o.s, o.y + 16 * o.s + Math.sin(a) * 22 * o.s,
          'rgba(60,60,70,.45)', 1.8);
      }
      circle(ctx, o.x + dx * o.s, o.y + 16 * o.s, 4 * o.s, o.c2);
    }
    // Diamond frame.
    line(ctx, o.x - 38 * o.s, o.y + 16 * o.s, o.x - 6 * o.s, o.y - 18 * o.s, o.c, 5 * o.s);
    line(ctx, o.x - 6 * o.s, o.y - 18 * o.s, o.x + 30 * o.s, o.y - 14 * o.s, o.c, 5 * o.s);
    line(ctx, o.x + 30 * o.s, o.y - 14 * o.s, o.x + 38 * o.s, o.y + 16 * o.s, o.c, 5 * o.s);
    line(ctx, o.x - 6 * o.s, o.y - 18 * o.s, o.x + 4 * o.s, o.y + 16 * o.s, o.c, 5 * o.s);
    line(ctx, o.x + 4 * o.s, o.y + 16 * o.s, o.x - 38 * o.s, o.y + 16 * o.s, o.c, 4 * o.s);
    ring(ctx, o.x + 4 * o.s, o.y + 16 * o.s, 7 * o.s, o.c2, 3); // chainring
    line(ctx, o.x - 17 * o.s, o.y - 25 * o.s, o.x + 3 * o.s, o.y - 25 * o.s, o.c2, 6.5 * o.s);
    line(ctx, o.x + 30 * o.s, o.y - 14 * o.s, o.x + 37 * o.s, o.y - 31 * o.s, o.c2, 4.4 * o.s);
    curve(ctx, o.x + 30 * o.s, o.y - 33 * o.s, o.x + 38 * o.s, o.y - 38 * o.s,
      o.x + 45 * o.s, o.y - 31 * o.s, o.c2, 4);
    // Front basket with a baguette poking out.
    rrect(ctx, o.x + 36 * o.s, o.y - 16 * o.s, 30 * o.s, 22 * o.s, 4, '#b07d4f');
    for (const dx of [43, 51, 59]) {
      line(ctx, o.x + dx * o.s, o.y - 15 * o.s, o.x + dx * o.s, o.y + 5 * o.s, 'rgba(90,55,25,.5)', 2);
    }
    ellipse(ctx, o.x + 50 * o.s, o.y - 24 * o.s, 16 * o.s, 5.5 * o.s, '#e8b96a', -0.5);
  },

  crate(ctx, o) {
    shadow(ctx, o.x, o.y + 24 * o.s, 28 * o.s, 0.18);
    rrect(ctx, o.x - 24 * o.s, o.y - 20 * o.s, 48 * o.s, 42 * o.s, 4, o.c);
    ctx.save();
    ctx.globalAlpha = 0.18;
    rect(ctx, o.x - 24 * o.s, o.y - 20 * o.s, 48 * o.s, 9 * o.s, '#ffffff');
    ctx.restore();
    ctx.strokeStyle = o.c2;
    ctx.lineWidth = 3.4 * o.s;
    ctx.strokeRect(o.x - 24 * o.s, o.y - 20 * o.s, 48 * o.s, 42 * o.s);
    line(ctx, o.x - 24 * o.s, o.y - 6 * o.s, o.x + 24 * o.s, o.y - 6 * o.s, o.c2, 3 * o.s);
    line(ctx, o.x - 24 * o.s, o.y + 9 * o.s, o.x + 24 * o.s, o.y + 9 * o.s, o.c2, 3 * o.s);
    // Corner braces and a stencilled mark.
    for (const [dx, dy] of [[-20, -16], [20, -16], [-20, 18], [20, 18]]) {
      circle(ctx, o.x + dx * o.s, o.y + dy * o.s, 2.4 * o.s, o.c2);
    }
    circle(ctx, o.x, o.y + 1 * o.s, 5 * o.s, o.c2);
  },

  potted(ctx, o) {
    // Terracotta pot with a leafy plant — bakery/park dressing.
    shadow(ctx, o.x, o.y + 26 * o.s, 24 * o.s, 0.16);
    for (const [dx, dy, r] of [[-14, -16, 13], [0, -26, 16], [14, -16, 13], [-6, -8, 11], [8, -9, 11]]) {
      circle(ctx, o.x + dx * o.s, o.y + dy * o.s, r * o.s, o.c);
    }
    circle(ctx, o.x - 8 * o.s, o.y - 22 * o.s, 4 * o.s, '#ff8fab');
    circle(ctx, o.x + 10 * o.s, o.y - 14 * o.s, 4 * o.s, '#ffe066');
    poly(ctx, [
      [o.x - 18 * o.s, o.y], [o.x + 18 * o.s, o.y],
      [o.x + 13 * o.s, o.y + 26 * o.s], [o.x - 13 * o.s, o.y + 26 * o.s],
    ], o.c2);
    rect(ctx, o.x - 20 * o.s, o.y - 6 * o.s, 40 * o.s, 8 * o.s, o.c2);
  },

  /* --- people & animals --- */
  person(ctx, o) {
    shadow(ctx, o.x, o.y + 40 * o.s, 21 * o.s, 0.22);
    // Legs and shoes.
    line(ctx, o.x - 6 * o.s, o.y + 12 * o.s, o.x - 10 * o.s, o.y + 37 * o.s, o.c2, 8 * o.s);
    line(ctx, o.x + 6 * o.s, o.y + 12 * o.s, o.x + 11 * o.s, o.y + 37 * o.s, o.c2, 8 * o.s);
    ellipse(ctx, o.x - 12 * o.s, o.y + 40 * o.s, 8 * o.s, 3.6 * o.s, '#33241a');
    ellipse(ctx, o.x + 13 * o.s, o.y + 40 * o.s, 8 * o.s, 3.6 * o.s, '#33241a');
    // Torso with a lighter chest stripe.
    rrect(ctx, o.x - 15 * o.s, o.y - 18 * o.s, 30 * o.s, 34 * o.s, 11 * o.s, o.c);
    ctx.save();
    ctx.globalAlpha = 0.35;
    rect(ctx, o.x - 15 * o.s, o.y + 2 * o.s, 30 * o.s, 6 * o.s, '#ffffff');
    ctx.restore();
    // Arms, hands.
    line(ctx, o.x - 14 * o.s, o.y - 10 * o.s, o.x - 26 * o.s, o.y + 12 * o.s, o.c, 8 * o.s);
    line(ctx, o.x + 14 * o.s, o.y - 10 * o.s, o.x + 26 * o.s, o.y + 10 * o.s, o.c, 8 * o.s);
    circle(ctx, o.x - 27 * o.s, o.y + 14 * o.s, 4.6 * o.s, '#f2c49b');
    circle(ctx, o.x + 27 * o.s, o.y + 12 * o.s, 4.6 * o.s, '#f2c49b');
    // Head, hair cap, face, cheeks.
    circle(ctx, o.x, o.y - 32 * o.s, 14 * o.s, '#f2c49b');
    ctx.beginPath();
    ctx.arc(o.x, o.y - 36 * o.s, 14.5 * o.s, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#3a2a1e';
    ctx.fill();
    circle(ctx, o.x - 5 * o.s, o.y - 31 * o.s, 1.9 * o.s, '#33241a');
    circle(ctx, o.x + 5 * o.s, o.y - 31 * o.s, 1.9 * o.s, '#33241a');
    ctx.beginPath();
    ctx.arc(o.x, o.y - 27 * o.s, 6 * o.s, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.strokeStyle = '#8a5a3a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    ctx.globalAlpha = 0.5;
    circle(ctx, o.x - 9 * o.s, o.y - 27 * o.s, 3.4 * o.s, '#ff9e7b');
    circle(ctx, o.x + 9 * o.s, o.y - 27 * o.s, 3.4 * o.s, '#ff9e7b');
    ctx.restore();
  },

  cat(ctx, o) {
    shadow(ctx, o.x, o.y + 15 * o.s, 26 * o.s, 0.2);
    // Curled tail behind the body.
    ctx.beginPath();
    ctx.arc(o.x + 24 * o.s, o.y - 4 * o.s, 15 * o.s, -0.4, Math.PI * 1.15);
    ctx.strokeStyle = o.c;
    ctx.lineWidth = 7 * o.s;
    ctx.lineCap = 'round';
    ctx.stroke();
    circle(ctx, o.x + 38 * o.s, o.y - 13 * o.s, 4.6 * o.s, o.c2);
    ellipse(ctx, o.x, o.y + 2 * o.s, 25 * o.s, 15 * o.s, o.c);
    // Back stripes.
    ctx.save();
    ctx.globalAlpha = 0.4;
    for (const dx of [-2, 8, 18]) {
      curve(ctx, o.x + dx * o.s, o.y - 11 * o.s, o.x + (dx + 3) * o.s, o.y,
        o.x + dx * o.s, o.y + 11 * o.s, o.c2, 3.4);
    }
    ctx.restore();
    // Paws.
    ellipse(ctx, o.x - 14 * o.s, o.y + 15 * o.s, 8 * o.s, 4 * o.s, o.c);
    ellipse(ctx, o.x + 10 * o.s, o.y + 15 * o.s, 8 * o.s, 4 * o.s, o.c);
    // Head, ears with pink inners, face, whiskers.
    circle(ctx, o.x - 22 * o.s, o.y - 10 * o.s, 14 * o.s, o.c);
    tri(ctx, o.x - 33 * o.s, o.y - 18 * o.s, o.x - 28 * o.s, o.y - 33 * o.s, o.x - 20 * o.s, o.y - 20 * o.s, o.c);
    tri(ctx, o.x - 18 * o.s, o.y - 21 * o.s, o.x - 12 * o.s, o.y - 34 * o.s, o.x - 7 * o.s, o.y - 19 * o.s, o.c);
    tri(ctx, o.x - 29 * o.s, o.y - 21 * o.s, o.x - 27 * o.s, o.y - 28 * o.s, o.x - 23 * o.s, o.y - 21 * o.s, '#ff8fab');
    circle(ctx, o.x - 27 * o.s, o.y - 11 * o.s, 2.2 * o.s, '#26221f');
    circle(ctx, o.x - 17 * o.s, o.y - 11 * o.s, 2.2 * o.s, '#26221f');
    tri(ctx, o.x - 24 * o.s, o.y - 6 * o.s, o.x - 20 * o.s, o.y - 6 * o.s, o.x - 22 * o.s, o.y - 3 * o.s, '#ff8fab');
    line(ctx, o.x - 33 * o.s, o.y - 4 * o.s, o.x - 44 * o.s, o.y - 6 * o.s, o.c2, 1.6);
    line(ctx, o.x - 33 * o.s, o.y - 2 * o.s, o.x - 43 * o.s, o.y + 1 * o.s, o.c2, 1.6);
    line(ctx, o.x - 11 * o.s, o.y - 4 * o.s, o.x - 1 * o.s, o.y - 6 * o.s, o.c2, 1.6);
  },

  owl(ctx, o) {
    // Branch perch first so the body sits on it.
    curve(ctx, o.x - 34 * o.s, o.y + 34 * o.s, o.x, o.y + 28 * o.s,
      o.x + 34 * o.s, o.y + 32 * o.s, '#5e3d20', 7 * o.s);
    ellipse(ctx, o.x, o.y + 6 * o.s, 21 * o.s, 27 * o.s, o.c);
    // Wing hints.
    ctx.save();
    ctx.globalAlpha = 0.35;
    ellipse(ctx, o.x - 17 * o.s, o.y + 10 * o.s, 8 * o.s, 18 * o.s, o.c2, 0.25);
    ellipse(ctx, o.x + 17 * o.s, o.y + 10 * o.s, 8 * o.s, 18 * o.s, o.c2, -0.25);
    ctx.restore();
    tri(ctx, o.x - 20 * o.s, o.y - 16 * o.s, o.x - 12 * o.s, o.y - 35 * o.s, o.x - 4 * o.s, o.y - 18 * o.s, o.c);
    tri(ctx, o.x + 4 * o.s, o.y - 18 * o.s, o.x + 12 * o.s, o.y - 35 * o.s, o.x + 20 * o.s, o.y - 16 * o.s, o.c);
    circle(ctx, o.x - 9 * o.s, o.y - 8 * o.s, 9.5 * o.s, '#fff6ec');
    circle(ctx, o.x + 9 * o.s, o.y - 8 * o.s, 9.5 * o.s, '#fff6ec');
    circle(ctx, o.x - 9 * o.s, o.y - 8 * o.s, 4.2 * o.s, '#26221f');
    circle(ctx, o.x + 9 * o.s, o.y - 8 * o.s, 4.2 * o.s, '#26221f');
    circle(ctx, o.x - 10.5 * o.s, o.y - 9.5 * o.s, 1.4 * o.s, '#ffffff');
    circle(ctx, o.x + 7.5 * o.s, o.y - 9.5 * o.s, 1.4 * o.s, '#ffffff');
    tri(ctx, o.x - 5 * o.s, o.y + 1 * o.s, o.x + 5 * o.s, o.y + 1 * o.s, o.x, o.y + 9 * o.s, '#f4a261');
    ellipse(ctx, o.x, o.y + 19 * o.s, 12 * o.s, 13 * o.s, '#e8d0ae');
    for (const dy of [14, 21, 28]) {
      curve(ctx, o.x - 7 * o.s, o.y + dy * o.s, o.x, o.y + (dy + 4) * o.s,
        o.x + 7 * o.s, o.y + dy * o.s, 'rgba(120,85,45,.6)', 2);
    }
  },

  /* --- park / nature --- */
  balloon(ctx, o) {
    curve(ctx, o.x, o.y + 25 * o.s, o.x + 13 * o.s, o.y + 54 * o.s,
      o.x - 4 * o.s, o.y + 86 * o.s, 'rgba(40,30,60,.6)', 2);
    ellipse(ctx, o.x, o.y, 23 * o.s, 28 * o.s, o.c);
    ctx.save();
    ctx.globalAlpha = 0.45;
    ellipse(ctx, o.x - 8 * o.s, o.y - 11 * o.s, 7 * o.s, 11 * o.s, '#ffffff', -0.4);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.18;
    ellipse(ctx, o.x + 13 * o.s, o.y + 6 * o.s, 8 * o.s, 17 * o.s, '#000000', 0.3);
    ctx.restore();
    tri(ctx, o.x - 5 * o.s, o.y + 27 * o.s, o.x + 5 * o.s, o.y + 27 * o.s, o.x, o.y + 36 * o.s, o.c);
  },

  kite(ctx, o) {
    curve(ctx, o.x, o.y + 34 * o.s, o.x - 28 * o.s, o.y + 76 * o.s,
      o.x + 6 * o.s, o.y + 120 * o.s, 'rgba(40,60,90,.55)', 2);
    // Tail bows, alternating the kite's two colours.
    for (let i = 0; i < 3; i++) {
      const bx = o.x - 13 * o.s + i * 8 * o.s;
      const by = o.y + (58 + i * 27) * o.s;
      tri(ctx, bx - 10 * o.s, by, bx + 10 * o.s, by, bx, by + 11 * o.s, i % 2 ? o.c2 : o.c);
    }
    tri(ctx, o.x, o.y - 42 * o.s, o.x + 33 * o.s, o.y, o.x, o.y + 42 * o.s, o.c);
    tri(ctx, o.x, o.y - 42 * o.s, o.x - 33 * o.s, o.y, o.x, o.y + 42 * o.s, o.c2);
    line(ctx, o.x, o.y - 42 * o.s, o.x, o.y + 42 * o.s, 'rgba(0,0,0,.25)', 2);
    line(ctx, o.x - 33 * o.s, o.y, o.x + 33 * o.s, o.y, 'rgba(0,0,0,.18)', 2);
    circle(ctx, o.x, o.y, 5 * o.s, '#ffffff');
  },

  tree(ctx, o) {
    shadow(ctx, o.x, o.y + 96 * o.s, 62 * o.s, 0.15);
    rect(ctx, o.x - 9 * o.s, o.y + 16 * o.s, 18 * o.s, 78 * o.s, o.c2);
    line(ctx, o.x - 3 * o.s, o.y + 30 * o.s, o.x - 3 * o.s, o.y + 84 * o.s, 'rgba(0,0,0,.25)', 3);
    // Branches reaching into the canopy.
    line(ctx, o.x, o.y + 26 * o.s, o.x - 34 * o.s, o.y - 8 * o.s, o.c2, 8 * o.s);
    line(ctx, o.x, o.y + 22 * o.s, o.x + 36 * o.s, o.y - 12 * o.s, o.c2, 8 * o.s);
    circle(ctx, o.x, o.y - 36 * o.s, 57 * o.s, o.c);
    circle(ctx, o.x - 45 * o.s, o.y + 2 * o.s, 39 * o.s, o.c);
    circle(ctx, o.x + 45 * o.s, o.y + 2 * o.s, 39 * o.s, o.c);
    ctx.save();
    ctx.globalAlpha = 0.32;
    circle(ctx, o.x - 23 * o.s, o.y - 54 * o.s, 27 * o.s, '#bff0c8');
    circle(ctx, o.x + 30 * o.s, o.y - 30 * o.s, 18 * o.s, '#bff0c8');
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.18;
    circle(ctx, o.x + 26 * o.s, o.y + 22 * o.s, 30 * o.s, '#0d3d22');
    ctx.restore();
    // Fruit dots.
    for (const [dx, dy] of [[-32, -22], [16, -46], [38, 4], [-10, 8], [-50, 14], [4, -18]]) {
      circle(ctx, o.x + dx * o.s, o.y + dy * o.s, 6 * o.s, '#ff5d5d');
      circle(ctx, o.x + (dx - 2) * o.s, o.y + (dy - 2) * o.s, 2 * o.s, 'rgba(255,255,255,.7)');
    }
  },

  pine(ctx, o) {
    shadow(ctx, o.x, o.y + 72 * o.s, 44 * o.s, 0.16);
    rect(ctx, o.x - 7 * o.s, o.y + 34 * o.s, 14 * o.s, 36 * o.s, o.c2);
    // Three stacked tiers, each with a snow-dusted left edge.
    const tiers = [[44, 44, -20], [35, 10, -50], [26, -22, -82]];
    for (const [half, base, tip] of tiers) {
      tri(ctx, o.x - half * o.s, o.y + base * o.s, o.x + half * o.s, o.y + base * o.s,
        o.x, o.y + tip * o.s, o.c);
      ctx.save();
      ctx.globalAlpha = 0.35;
      tri(ctx, o.x - half * o.s, o.y + base * o.s, o.x - half * 0.35 * o.s, o.y + base * o.s,
        o.x, o.y + tip * o.s, '#dff6ff');
      ctx.restore();
    }
    circle(ctx, o.x + 14 * o.s, o.y + 26 * o.s, 4.4 * o.s, '#b07d4f'); // pine cone
    circle(ctx, o.x - 18 * o.s, o.y + 2 * o.s, 4 * o.s, '#b07d4f');
  },

  bush(ctx, o) {
    shadow(ctx, o.x, o.y + 20 * o.s, 40 * o.s, 0.14);
    circle(ctx, o.x - 26 * o.s, o.y + 4 * o.s, 22 * o.s, o.c);
    circle(ctx, o.x, o.y - 8 * o.s, 28 * o.s, o.c);
    circle(ctx, o.x + 26 * o.s, o.y + 4 * o.s, 22 * o.s, o.c);
    ctx.save();
    ctx.globalAlpha = 0.3;
    circle(ctx, o.x - 10 * o.s, o.y - 18 * o.s, 15 * o.s, '#bff0c8');
    ctx.restore();
    for (const [dx, dy] of [[-24, -2], [6, -16], [26, 2], [-4, 8]]) {
      circle(ctx, o.x + dx * o.s, o.y + dy * o.s, 4.4 * o.s, o.c2);
    }
  },

  grass(ctx, o) {
    // A tuft of blades fanning from one root point.
    for (const [dx, h, lean] of [[-14, 26, -8], [-6, 34, -3], [2, 38, 2], [10, 30, 7], [16, 22, 11]]) {
      curve(ctx, o.x + dx * o.s, o.y + 14 * o.s,
        o.x + (dx + lean * 0.4) * o.s, o.y - h * 0.5 * o.s,
        o.x + (dx + lean) * o.s, o.y - h * o.s, o.c, 4.4 * o.s);
    }
  },

  flower(ctx, o) {
    curve(ctx, o.x, o.y + 13 * o.s, o.x + 3 * o.s, o.y + 2 * o.s,
      o.x, o.y - 3 * o.s, '#2e7d46', 3.2 * o.s);
    ellipse(ctx, o.x - 7 * o.s, o.y + 7 * o.s, 7 * o.s, 3.4 * o.s, '#35b06a', -0.6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      circle(ctx, o.x + Math.cos(a) * 8.5 * o.s, o.y - 9 * o.s + Math.sin(a) * 8.5 * o.s,
        6.5 * o.s, o.c);
    }
    circle(ctx, o.x, o.y - 9 * o.s, 5.2 * o.s, '#fff3b0');
    circle(ctx, o.x, o.y - 9 * o.s, 2.2 * o.s, '#f4a261');
  },

  mushroom(ctx, o) {
    shadow(ctx, o.x, o.y + 20 * o.s, 22 * o.s, 0.16);
    rrect(ctx, o.x - 8 * o.s, o.y - 2 * o.s, 16 * o.s, 22 * o.s, 6 * o.s, '#fff3e0');
    ctx.beginPath();
    ctx.arc(o.x, o.y - 2 * o.s, 24 * o.s, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = o.c;
    ctx.fill();
    for (const [dx, dy, r] of [[-12, -14, 4.4], [2, -20, 5.2], [13, -11, 3.8], [-3, -9, 3]]) {
      circle(ctx, o.x + dx * o.s, o.y + dy * o.s, r * o.s, '#ffffff');
    }
  },

  rock(ctx, o) {
    shadow(ctx, o.x, o.y + 16 * o.s, 34 * o.s, 0.18);
    poly(ctx, [
      [o.x - 34 * o.s, o.y + 15 * o.s], [o.x - 26 * o.s, o.y - 10 * o.s],
      [o.x - 4 * o.s, o.y - 22 * o.s], [o.x + 22 * o.s, o.y - 14 * o.s],
      [o.x + 34 * o.s, o.y + 15 * o.s],
    ], o.c);
    poly(ctx, [
      [o.x - 4 * o.s, o.y - 22 * o.s], [o.x + 22 * o.s, o.y - 14 * o.s],
      [o.x + 34 * o.s, o.y + 15 * o.s], [o.x + 6 * o.s, o.y + 15 * o.s],
    ], o.c2);
    ctx.save();
    ctx.globalAlpha = 0.4;
    ellipse(ctx, o.x - 14 * o.s, o.y - 12 * o.s, 10 * o.s, 4.4 * o.s, '#ffffff', -0.4);
    ctx.restore();
  },

  firefly(ctx, o) {
    glow(ctx, o.x, o.y, 22 * o.s, '#ffe066', 0.65);
    ellipse(ctx, o.x - 6 * o.s, o.y - 6 * o.s, 8 * o.s, 4 * o.s, 'rgba(255,255,255,.75)', -0.6);
    ellipse(ctx, o.x + 6 * o.s, o.y - 6 * o.s, 8 * o.s, 4 * o.s, 'rgba(255,255,255,.75)', 0.6);
    ellipse(ctx, o.x, o.y, 6 * o.s, 8.5 * o.s, '#5c4312');
    circle(ctx, o.x, o.y + 5 * o.s, 4.4 * o.s, o.c);
  },

  fountain(ctx, o) {
    shadow(ctx, o.x, o.y + 48 * o.s, 76 * o.s, 0.15);
    // Arcing jets from the crown to the basin.
    for (const dx of [-54, -30, 0, 30, 54]) {
      curve(ctx, o.x, o.y - 46 * o.s, o.x + dx * o.s, o.y - 82 * o.s,
        o.x + dx * 1.28 * o.s, o.y + 16 * o.s, 'rgba(191,233,255,.9)', 4 * o.s);
    }
    for (const dx of [-66, -38, 38, 66]) {
      circle(ctx, o.x + dx * o.s, o.y + 12 * o.s, 3.6 * o.s, '#dff6ff');
    }
    rect(ctx, o.x - 8 * o.s, o.y - 48 * o.s, 16 * o.s, 68 * o.s, o.c2);
    ellipse(ctx, o.x, o.y - 22 * o.s, 26 * o.s, 8 * o.s, o.c2);
    ellipse(ctx, o.x, o.y - 25 * o.s, 22 * o.s, 6.5 * o.s, o.c);
    circle(ctx, o.x, o.y - 56 * o.s, 11 * o.s, o.c);
    circle(ctx, o.x - 3 * o.s, o.y - 60 * o.s, 3.6 * o.s, '#ffffff');
    // Basin: stone rim, water, ripple rings.
    ellipse(ctx, o.x, o.y + 28 * o.s, 74 * o.s, 21 * o.s, o.c2);
    ellipse(ctx, o.x, o.y + 21 * o.s, 66 * o.s, 17 * o.s, o.c);
    ellipse(ctx, o.x, o.y + 19 * o.s, 42 * o.s, 10 * o.s, '#dff6ff');
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 2.2;
    for (const rx of [18, 34, 52]) {
      ctx.beginPath();
      ctx.ellipse(o.x, o.y + 21 * o.s, rx * o.s, rx * 0.24 * o.s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  },

  /* --- harbour --- */
  boat(ctx, o) {
    // Reflection smudge under the hull.
    ctx.save();
    ctx.globalAlpha = 0.22;
    ellipse(ctx, o.x, o.y + 42 * o.s, 58 * o.s, 8 * o.s, o.c);
    ctx.restore();
    line(ctx, o.x, o.y - 64 * o.s, o.x, o.y + 6 * o.s, '#6e4a26', 5 * o.s);
    // Rigging lines from masthead to bow and stern.
    line(ctx, o.x, o.y - 62 * o.s, o.x + 60 * o.s, o.y + 2 * o.s, 'rgba(60,45,30,.5)', 1.8);
    line(ctx, o.x, o.y - 62 * o.s, o.x - 58 * o.s, o.y + 2 * o.s, 'rgba(60,45,30,.5)', 1.8);
    // Sails: main (trim colour) and jib (white), slightly bellied.
    ctx.beginPath();
    ctx.moveTo(o.x + 4 * o.s, o.y - 60 * o.s);
    ctx.quadraticCurveTo(o.x + 34 * o.s, o.y - 32 * o.s, o.x + 47 * o.s, o.y - 6 * o.s);
    ctx.lineTo(o.x + 4 * o.s, o.y - 6 * o.s);
    ctx.closePath();
    ctx.fillStyle = o.c2;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(o.x - 4 * o.s, o.y - 52 * o.s);
    ctx.quadraticCurveTo(o.x - 26 * o.s, o.y - 28 * o.s, o.x - 37 * o.s, o.y - 6 * o.s);
    ctx.lineTo(o.x - 4 * o.s, o.y - 6 * o.s);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    tri(ctx, o.x, o.y - 68 * o.s, o.x + 25 * o.s, o.y - 60 * o.s, o.x, o.y - 52 * o.s, o.c);
    // Hull with waterline stripe and portholes.
    poly(ctx, [
      [o.x - 65 * o.s, o.y + 4 * o.s], [o.x + 65 * o.s, o.y + 4 * o.s],
      [o.x + 45 * o.s, o.y + 35 * o.s], [o.x - 45 * o.s, o.y + 35 * o.s],
    ], o.c);
    ctx.save();
    ctx.globalAlpha = 0.22;
    poly(ctx, [
      [o.x - 56 * o.s, o.y + 24 * o.s], [o.x + 56 * o.s, o.y + 24 * o.s],
      [o.x + 45 * o.s, o.y + 35 * o.s], [o.x - 45 * o.s, o.y + 35 * o.s],
    ], '#000000');
    ctx.restore();
    line(ctx, o.x - 65 * o.s, o.y + 4 * o.s, o.x + 65 * o.s, o.y + 4 * o.s, '#ffffff', 5 * o.s);
    for (const dx of [-32, 0, 32]) {
      circle(ctx, o.x + dx * o.s, o.y + 17 * o.s, 6.4 * o.s, '#fff6ec');
      circle(ctx, o.x + dx * o.s, o.y + 17 * o.s, 3.4 * o.s, '#33566e');
    }
  },

  wave(ctx, o) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(o.x + side * 16 * o.s, o.y, 17 * o.s, Math.PI, Math.PI * 2);
      ctx.strokeStyle = o.c;
      ctx.lineWidth = 4.4 * o.s;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    circle(ctx, o.x - 33 * o.s, o.y - 2 * o.s, 2.6 * o.s, o.c);
    circle(ctx, o.x + 33 * o.s, o.y - 2 * o.s, 2.6 * o.s, o.c);
  },

  buoy(ctx, o) {
    ctx.save();
    ctx.globalAlpha = 0.25;
    ellipse(ctx, o.x, o.y + 26 * o.s, 26 * o.s, 6 * o.s, o.c);
    ctx.restore();
    poly(ctx, [
      [o.x - 20 * o.s, o.y + 18 * o.s], [o.x + 20 * o.s, o.y + 18 * o.s],
      [o.x + 12 * o.s, o.y - 14 * o.s], [o.x - 12 * o.s, o.y - 14 * o.s],
    ], o.c);
    rect(ctx, o.x - 16 * o.s, o.y - 2 * o.s, 32 * o.s, 9 * o.s, '#ffffff');
    line(ctx, o.x, o.y - 14 * o.s, o.x, o.y - 28 * o.s, o.c2, 4.4 * o.s);
    glow(ctx, o.x, o.y - 33 * o.s, 20 * o.s, '#ffe066', 0.5);
    circle(ctx, o.x, o.y - 33 * o.s, 6.5 * o.s, '#ffe066');
  },

  anchor(ctx, o) {
    ring(ctx, o.x, o.y - 30 * o.s, 9 * o.s, o.c, 5 * o.s);
    line(ctx, o.x, o.y - 21 * o.s, o.x, o.y + 30 * o.s, o.c, 7 * o.s);
    line(ctx, o.x - 20 * o.s, o.y - 10 * o.s, o.x + 20 * o.s, o.y - 10 * o.s, o.c, 6 * o.s);
    ctx.beginPath();
    ctx.arc(o.x, o.y + 2 * o.s, 30 * o.s, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = o.c;
    ctx.lineWidth = 7 * o.s;
    ctx.lineCap = 'round';
    ctx.stroke();
    tri(ctx, o.x - 38 * o.s, o.y + 16 * o.s, o.x - 20 * o.s, o.y + 26 * o.s, o.x - 24 * o.s, o.y + 6 * o.s, o.c);
    tri(ctx, o.x + 38 * o.s, o.y + 16 * o.s, o.x + 20 * o.s, o.y + 26 * o.s, o.x + 24 * o.s, o.y + 6 * o.s, o.c);
  },

  lighthouse(ctx, o) {
    // Light beam sweeping left, drawn first so the tower overlaps it.
    ctx.save();
    ctx.globalAlpha = 0.18;
    poly(ctx, [
      [o.x, o.y - 92 * o.s], [o.x - 150 * o.s, o.y - 132 * o.s], [o.x - 150 * o.s, o.y - 52 * o.s],
    ], '#ffe9a8');
    ctx.restore();
    shadow(ctx, o.x, o.y + 116 * o.s, 44 * o.s, 0.18);
    // Tapered tower, clipped so the stripes follow the taper.
    ctx.beginPath();
    ctx.moveTo(o.x - 31 * o.s, o.y + 114 * o.s);
    ctx.lineTo(o.x - 20 * o.s, o.y - 78 * o.s);
    ctx.lineTo(o.x + 20 * o.s, o.y - 78 * o.s);
    ctx.lineTo(o.x + 31 * o.s, o.y + 114 * o.s);
    ctx.closePath();
    ctx.fillStyle = o.c2;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = o.c;
    for (const yy of [-58, -2, 54]) ctx.fillRect(o.x - 34 * o.s, o.y + yy * o.s, 68 * o.s, 30 * o.s);
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#000000';
    ctx.fillRect(o.x + 8 * o.s, o.y - 80 * o.s, 26 * o.s, 196 * o.s);
    ctx.restore();
    // Gallery, lamp room, roof.
    rect(ctx, o.x - 26 * o.s, o.y - 84 * o.s, 52 * o.s, 8 * o.s, '#33566e');
    rrect(ctx, o.x - 17 * o.s, o.y - 110 * o.s, 34 * o.s, 28 * o.s, 4, '#ffe9a8');
    glow(ctx, o.x, o.y - 96 * o.s, 34 * o.s, '#ffe9a8', 0.55);
    circle(ctx, o.x, o.y - 96 * o.s, 9 * o.s, '#fff6d8');
    tri(ctx, o.x - 25 * o.s, o.y - 108 * o.s, o.x + 25 * o.s, o.y - 108 * o.s, o.x, o.y - 138 * o.s, '#33566e');
    circle(ctx, o.x, o.y - 141 * o.s, 4 * o.s, '#33566e');
    // Door and a small window.
    rrect(ctx, o.x - 10 * o.s, o.y + 76 * o.s, 20 * o.s, 38 * o.s, 9 * o.s, '#33566e');
    circle(ctx, o.x, o.y + 28 * o.s, 7 * o.s, '#33566e');
    circle(ctx, o.x, o.y + 28 * o.s, 4 * o.s, '#ffe9a8');
  },

  /* --- mountains & camp --- */
  mountain(ctx, o) {
    tri(ctx, o.x - 152 * o.s, o.y + 98 * o.s, o.x + 152 * o.s, o.y + 98 * o.s, o.x, o.y - 106 * o.s, o.c);
    // Shaded east face.
    ctx.save();
    ctx.globalAlpha = 0.24;
    tri(ctx, o.x, o.y - 106 * o.s, o.x + 152 * o.s, o.y + 98 * o.s, o.x + 32 * o.s, o.y + 98 * o.s, '#000000');
    ctx.restore();
    // Ridge creases running down from the summit.
    ctx.save();
    ctx.globalAlpha = 0.2;
    line(ctx, o.x, o.y - 70 * o.s, o.x - 62 * o.s, o.y + 60 * o.s, '#000000', 4);
    line(ctx, o.x + 6 * o.s, o.y - 64 * o.s, o.x + 72 * o.s, o.y + 66 * o.s, '#000000', 4);
    ctx.restore();
    // Jagged snow cap.
    poly(ctx, [
      [o.x - 44 * o.s, o.y - 46 * o.s], [o.x, o.y - 106 * o.s], [o.x + 44 * o.s, o.y - 46 * o.s],
      [o.x + 21 * o.s, o.y - 60 * o.s], [o.x, o.y - 42 * o.s], [o.x - 21 * o.s, o.y - 62 * o.s],
    ], o.c2);
    ctx.save();
    ctx.globalAlpha = 0.5;
    circle(ctx, o.x - 12 * o.s, o.y - 78 * o.s, 7 * o.s, '#ffffff');
    ctx.restore();
  },

  tent(ctx, o) {
    shadow(ctx, o.x, o.y + 52 * o.s, 80 * o.s, 0.18);
    tri(ctx, o.x - 78 * o.s, o.y + 50 * o.s, o.x + 78 * o.s, o.y + 50 * o.s, o.x, o.y - 56 * o.s, o.c);
    ctx.save();
    ctx.globalAlpha = 0.2;
    tri(ctx, o.x, o.y - 56 * o.s, o.x + 78 * o.s, o.y + 50 * o.s, o.x, o.y + 50 * o.s, '#000000');
    ctx.restore();
    // Guy ropes and pegs.
    line(ctx, o.x - 52 * o.s, o.y + 14 * o.s, o.x - 92 * o.s, o.y + 52 * o.s, 'rgba(255,255,255,.55)', 2);
    line(ctx, o.x + 52 * o.s, o.y + 14 * o.s, o.x + 92 * o.s, o.y + 52 * o.s, 'rgba(255,255,255,.55)', 2);
    // Door flap, half open with warm light inside.
    tri(ctx, o.x - 27 * o.s, o.y + 50 * o.s, o.x + 27 * o.s, o.y + 50 * o.s, o.x, o.y - 16 * o.s, o.c2);
    tri(ctx, o.x - 13 * o.s, o.y + 50 * o.s, o.x + 13 * o.s, o.y + 50 * o.s, o.x, o.y - 2 * o.s, '#ffd166');
    // Pennant on the peak.
    line(ctx, o.x, o.y - 56 * o.s, o.x, o.y - 78 * o.s, '#5e3d20', 3.4 * o.s);
    tri(ctx, o.x, o.y - 78 * o.s, o.x + 30 * o.s, o.y - 69 * o.s, o.x, o.y - 60 * o.s, '#ffd166');
  },

  campfire(ctx, o) {
    glow(ctx, o.x, o.y - 10 * o.s, 72 * o.s, '#ffb84d', 0.5);
    shadow(ctx, o.x, o.y + 34 * o.s, 46 * o.s, 0.2);
    // Ring of stones.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      ellipse(ctx, o.x + Math.cos(a) * 40 * o.s, o.y + 24 * o.s + Math.sin(a) * 9 * o.s,
        9 * o.s, 6.5 * o.s, '#8a8fa8');
    }
    // Crossed logs with cut ends.
    line(ctx, o.x - 34 * o.s, o.y + 27 * o.s, o.x + 34 * o.s, o.y + 14 * o.s, o.c2, 11 * o.s);
    line(ctx, o.x - 34 * o.s, o.y + 14 * o.s, o.x + 34 * o.s, o.y + 27 * o.s, '#8a5a34', 11 * o.s);
    circle(ctx, o.x - 35 * o.s, o.y + 27 * o.s, 5.5 * o.s, '#e8d0ae');
    circle(ctx, o.x + 35 * o.s, o.y + 27 * o.s, 5.5 * o.s, '#e8d0ae');
    // Three nested flame tongues.
    const flame = (h, w, colour, lean) => {
      ctx.beginPath();
      ctx.moveTo(o.x + lean * o.s, o.y - h * o.s);
      ctx.quadraticCurveTo(o.x + w * o.s, o.y - h * 0.25 * o.s, o.x + w * 0.55 * o.s, o.y + 15 * o.s);
      ctx.quadraticCurveTo(o.x, o.y + 25 * o.s, o.x - w * 0.55 * o.s, o.y + 15 * o.s);
      ctx.quadraticCurveTo(o.x - w * o.s, o.y - h * 0.25 * o.s, o.x + lean * o.s, o.y - h * o.s);
      ctx.fillStyle = colour;
      ctx.fill();
    };
    flame(56, 31, '#f4762e', 3);
    flame(40, 21, o.c, -2);
    flame(24, 12, '#fff3b0', 1);
    // Rising sparks.
    for (const [dx, dy, r] of [[-16, -62, 3.4], [9, -76, 3], [24, -50, 2.6], [-4, -92, 2.4]]) {
      circle(ctx, o.x + dx * o.s, o.y + dy * o.s, r * o.s, '#ffd166');
    }
  },

  /* --- coral cove --- */
  fish(ctx, o) {
    // Tail and dorsal fin behind the body.
    tri(ctx, o.x + 24 * o.s, o.y, o.x + 54 * o.s, o.y - 25 * o.s, o.x + 54 * o.s, o.y + 25 * o.s, o.c2);
    tri(ctx, o.x - 5 * o.s, o.y - 19 * o.s, o.x + 17 * o.s, o.y - 19 * o.s, o.x + 6 * o.s, o.y - 39 * o.s, o.c2);
    ellipse(ctx, o.x, o.y, 39 * o.s, 25 * o.s, o.c);
    ctx.save();
    ctx.globalAlpha = 0.35;
    ellipse(ctx, o.x - 4 * o.s, o.y + 13 * o.s, 30 * o.s, 11 * o.s, '#ffffff');
    ctx.restore();
    // Curved scale stripes.
    ctx.save();
    ctx.globalAlpha = 0.45;
    for (const dx of [-13, 3, 19]) {
      ctx.beginPath();
      ctx.arc(o.x + dx * o.s, o.y, 20 * o.s, -1.1, 1.1);
      ctx.strokeStyle = o.c2;
      ctx.lineWidth = 5 * o.s;
      ctx.stroke();
    }
    ctx.restore();
    // Pectoral fin, eye, smile, cheek.
    ellipse(ctx, o.x + 2 * o.s, o.y + 12 * o.s, 13 * o.s, 6.5 * o.s, o.c2, 0.7);
    circle(ctx, o.x - 24 * o.s, o.y - 6 * o.s, 5.4 * o.s, '#ffffff');
    circle(ctx, o.x - 25 * o.s, o.y - 6 * o.s, 3 * o.s, '#17304d');
    ctx.beginPath();
    ctx.arc(o.x - 32 * o.s, o.y + 4 * o.s, 6 * o.s, 0.3, 2.2);
    ctx.strokeStyle = o.c2;
    ctx.lineWidth = 2.6 * o.s;
    ctx.stroke();
    ctx.save();
    ctx.globalAlpha = 0.5;
    circle(ctx, o.x - 17 * o.s, o.y + 5 * o.s, 4.4 * o.s, '#ff9e7b');
    ctx.restore();
  },

  jellyfish(ctx, o) {
    glow(ctx, o.x, o.y, 48 * o.s, o.c, 0.35);
    // Wavy tentacles first, bell on top.
    for (const dx of [-20, -7, 7, 20]) {
      ctx.beginPath();
      ctx.moveTo(o.x + dx * o.s, o.y + 12 * o.s);
      ctx.bezierCurveTo(
        o.x + (dx - 12) * o.s, o.y + 32 * o.s,
        o.x + (dx + 12) * o.s, o.y + 48 * o.s,
        o.x + dx * o.s, o.y + 68 * o.s);
      ctx.strokeStyle = o.c2;
      ctx.lineWidth = 4.6 * o.s;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(o.x, o.y + 12 * o.s, 30 * o.s, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = o.c;
    ctx.fill();
    ctx.save();
    ctx.globalAlpha = 0.45;
    ellipse(ctx, o.x - 9 * o.s, o.y - 8 * o.s, 13 * o.s, 8 * o.s, '#ffffff', -0.4);
    ctx.restore();
    for (const dx of [-18, 0, 18]) circle(ctx, o.x + dx * o.s, o.y + 13 * o.s, 5 * o.s, o.c2);
    circle(ctx, o.x - 9 * o.s, o.y - 1 * o.s, 2.6 * o.s, '#17304d');
    circle(ctx, o.x + 9 * o.s, o.y - 1 * o.s, 2.6 * o.s, '#17304d');
  },

  coral(ctx, o) {
    // Recursive branching; tips get the accent colour.  Depth is
    // capped so a panel stays cheap to repaint every frame.
    const branch = (x, y, len, ang, w, depth) => {
      const nx = x + Math.cos(ang) * len;
      const ny = y + Math.sin(ang) * len;
      line(ctx, x, y, nx, ny, o.c, w);
      circle(ctx, nx, ny, w * 0.64, depth ? o.c : o.c2);
      if (!depth) return;
      branch(nx, ny, len * 0.72, ang - 0.55, w * 0.72, depth - 1);
      branch(nx, ny, len * 0.72, ang + 0.5, w * 0.72, depth - 1);
    };
    shadow(ctx, o.x, o.y + 50 * o.s, 46 * o.s, 0.14);
    branch(o.x, o.y + 46 * o.s, 45 * o.s, -Math.PI / 2, 13 * o.s, 3);
    branch(o.x - 27 * o.s, o.y + 48 * o.s, 32 * o.s, -Math.PI / 2 - 0.36, 10 * o.s, 2);
    branch(o.x + 27 * o.s, o.y + 48 * o.s, 32 * o.s, -Math.PI / 2 + 0.36, 10 * o.s, 2);
  },

  seaweed(ctx, o) {
    for (const [dx, h] of [[-17, 104], [0, 122], [17, 96]]) {
      ctx.beginPath();
      ctx.moveTo(o.x + dx * o.s, o.y + 58 * o.s);
      ctx.bezierCurveTo(
        o.x + (dx - 24) * o.s, o.y + 18 * o.s,
        o.x + (dx + 24) * o.s, o.y - 18 * o.s,
        o.x + dx * o.s, o.y + (58 - h) * o.s);
      ctx.strokeStyle = o.c;
      ctx.lineWidth = 11 * o.s;
      ctx.lineCap = 'round';
      ctx.stroke();
      // Leaf bumps along each frond.
      ctx.save();
      ctx.globalAlpha = 0.5;
      circle(ctx, o.x + (dx - 10) * o.s, o.y + 8 * o.s, 6 * o.s, '#ffffff');
      ctx.restore();
    }
  },

  shell(ctx, o) {
    shadow(ctx, o.x, o.y + 16 * o.s, 32 * o.s, 0.14);
    ctx.beginPath();
    ctx.arc(o.x, o.y + 11 * o.s, 31 * o.s, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = o.c;
    ctx.fill();
    // Fan ribs from the hinge.
    for (let i = 0; i <= 4; i++) {
      const a = Math.PI + (i / 4) * Math.PI;
      line(ctx, o.x, o.y + 11 * o.s,
        o.x + Math.cos(a) * 31 * o.s, o.y + 11 * o.s + Math.sin(a) * 31 * o.s, o.c2, 3 * o.s);
    }
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.arc(o.x, o.y + 11 * o.s, 20 * o.s, Math.PI * 1.08, Math.PI * 1.92);
    ctx.strokeStyle = o.c2;
    ctx.lineWidth = 3 * o.s;
    ctx.stroke();
    ctx.restore();
    ellipse(ctx, o.x, o.y + 13 * o.s, 14 * o.s, 6 * o.s, o.c2);
    circle(ctx, o.x, o.y + 6 * o.s, 4.6 * o.s, '#ffffff'); // pearl
  },

  turtle(ctx, o) {
    // Flippers behind the shell.
    ellipse(ctx, o.x + 36 * o.s, o.y + 24 * o.s, 21 * o.s, 9 * o.s, o.c2, 0.6);
    ellipse(ctx, o.x - 38 * o.s, o.y + 24 * o.s, 21 * o.s, 9 * o.s, o.c2, -0.6);
    ellipse(ctx, o.x + 44 * o.s, o.y - 18 * o.s, 17 * o.s, 8 * o.s, o.c2, -0.7);
    ellipse(ctx, o.x, o.y, 53 * o.s, 35 * o.s, o.c);
    ellipse(ctx, o.x, o.y - 4 * o.s, 41 * o.s, 27 * o.s, o.c2);
    // Shell scute pattern.
    for (const [dx, dy, r] of [[-21, -13, 10], [6, -17, 11], [25, 1, 9], [-8, 8, 10], [-31, 5, 8], [14, 12, 8]]) {
      ring(ctx, o.x + dx * o.s, o.y + dy * o.s, r * o.s, 'rgba(255,255,255,.5)', 2.6 * o.s);
    }
    ctx.save();
    ctx.globalAlpha = 0.3;
    ellipse(ctx, o.x - 16 * o.s, o.y - 20 * o.s, 22 * o.s, 10 * o.s, '#ffffff', -0.3);
    ctx.restore();
    // Head with a contented face.
    circle(ctx, o.x - 64 * o.s, o.y - 8 * o.s, 15.5 * o.s, '#7be495');
    circle(ctx, o.x - 69 * o.s, o.y - 12 * o.s, 3.2 * o.s, '#17304d');
    circle(ctx, o.x - 70 * o.s, o.y - 13 * o.s, 1.2 * o.s, '#ffffff');
    ctx.beginPath();
    ctx.arc(o.x - 68 * o.s, o.y - 2 * o.s, 6 * o.s, 0.3, 2.4);
    ctx.strokeStyle = '#1d6e63';
    ctx.lineWidth = 2.4 * o.s;
    ctx.stroke();
    ctx.save();
    ctx.globalAlpha = 0.5;
    circle(ctx, o.x - 58 * o.s, o.y - 3 * o.s, 4 * o.s, '#ff9e7b');
    ctx.restore();
  },

  bubble(ctx, o) {
    ctx.save();
    ctx.globalAlpha = 0.16;
    circle(ctx, o.x, o.y, 15 * o.s, '#dff6ff');
    ctx.restore();
    ring(ctx, o.x, o.y, 15 * o.s, 'rgba(223,246,255,.9)', 3 * o.s);
    ctx.save();
    ctx.globalAlpha = 0.8;
    ellipse(ctx, o.x - 5 * o.s, o.y - 6 * o.s, 4.4 * o.s, 7 * o.s, '#ffffff', -0.5);
    circle(ctx, o.x + 6 * o.s, o.y + 7 * o.s, 2.2 * o.s, '#ffffff');
    ctx.restore();
  },
};

/* ------------------------------------------------------------------ */
/* Panel assembly                                                      */
/* ------------------------------------------------------------------ */

export function paintObject(ctx, obj) {
  const fn = PAINTERS[obj.type];
  if (fn) fn(ctx, obj);
}

// Backdrop shapes paint first so foreground props are never buried
// behind a building or a peak; within a layer, higher objects paint
// before lower ones (a simple painter's-algorithm depth cue).
const LAYER = {
  building: 0, mountain: 0,
  tree: 1, pine: 1, lighthouse: 1, coral: 1, seaweed: 1,
};
const layerOf = (obj) => (obj.type in LAYER ? LAYER[obj.type] : 2);

// Paint one panel.  When `mutated` is true the round's registered
// differences are applied to a copy of the object list:
//   hide   — object omitted
//   color  — primary colour replaced
//   move   — anchor shifted by (dx, dy)
//   scale  — scale multiplied by factor
//   extra  — additional object appended
// The original scene data is never modified.
export function paintPanel(ctx, round, mutated) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, PANEL.w, PANEL.h);
  ctx.clip();

  paintBackground(ctx, round);

  const mutations = new Map();
  const extras = [];
  if (mutated) {
    for (const diff of round.diffs) {
      if (diff.kind === 'extra') extras.push(diff.obj);
      else mutations.set(diff.id, diff);
    }
  }

  const drawList = [];
  for (const obj of round.objects) {
    const m = mutations.get(obj.id);
    if (!m) { drawList.push(obj); continue; }
    switch (m.kind) {
      case 'hide': break; // vanished from the twin
      case 'color': drawList.push({ ...obj, c: m.color }); break;
      case 'move': drawList.push({ ...obj, x: obj.x + m.dx, y: obj.y + m.dy }); break;
      case 'scale': drawList.push({ ...obj, s: obj.s * m.factor }); break;
      default: drawList.push(obj); break;
    }
  }
  drawList.push(...extras);

  drawList.sort((a, b) => layerOf(a) - layerOf(b) || a.y - b.y);
  for (const obj of drawList) paintObject(ctx, obj);

  ctx.restore();
}
