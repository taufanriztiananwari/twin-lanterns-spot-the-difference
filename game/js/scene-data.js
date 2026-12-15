// scene-data.js — Twin Lanterns scene catalogue (post-opening rebuild).
//
// Design contract
// ---------------
// * Every panel is 604 x 500 "postcard" units, origin top-left, y down.
// * The left (original) and right (twin) pictures are painted from the
//   SAME ordered object list.  Nothing is drawn twice from two sources,
//   so the panels can only diverge where a registered mutation says so.
// * A mutation is one of five kinds, created only through the small
//   registrar helpers below (hide / recolour / move / resize / appear).
//   That keeps every difference explicit, labelled for the HUD, and
//   impossible to create by accident while placing scenery.
// * Six rounds, 8 + 8 + 9 + 9 + 10 + 10 = 54 differences in total.
// * Placement is fully deterministic: no Math.random, no Date, no I/O.
//   The same build always produces the same postcards, which is what
//   makes the screenshot/QA hooks in main-game.js meaningful.
//
// Object shape:  { id, type, x, y, s, c, c2 }
//   id   unique within its round (mutation targets address objects by id)
//   type painter key understood by scene-painter.js
//   x, y visual centre in panel units (a few tall types anchor near
//        their middle; the painter documents any exception)
//   s    uniform scale, 1 = the painter's natural size
//   c    primary colour, c2 secondary / trim colour
//
// Round shape:   { name, sub, theme, sky:[top,bottom], ground, groundY,
//                  objects:[...], diffs:[...] }

export const PANEL = { w: 604, h: 500 };

/* ------------------------------------------------------------------ */
/* Constructors                                                        */
/* ------------------------------------------------------------------ */

// One scenery object.  Defaults keep call sites short and readable:
// most props only care about position, scale and their main colour.
const obj = (id, type, x, y, s = 1, c = '#ffffff', c2 = '#333333') =>
  ({ id, type, x, y, s, c, c2 });

// A row/cluster of identical scenery (stars, flowers, waves, bubbles…)
// laid out from a fixed coordinate table, cycling through a palette.
function scatter(prefix, type, points, s, palette, c2 = '#333333') {
  return points.map(([x, y], i) =>
    obj(`${prefix}${i + 1}`, type, x, y, s, palette[i % palette.length], c2));
}

// A sagging string of festival lanterns between two heights.  The
// alternating dip mimics a catenary closely enough at postcard scale
// and, importantly, is identical in both panels.
function lanternString(prefix, count, x0, step, y, s, palette, phase = 0) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const dip = (i % 2 === 0 ? 0 : 15) + Math.sin((i / Math.max(1, count - 1)) * Math.PI) * 7;
    out.push(obj(`${prefix}${i + 1}`, 'lantern', x0 + i * step, y + dip, s,
      palette[(i + phase) % palette.length]));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Mutation registrars — the ONLY way a difference is declared         */
/* ------------------------------------------------------------------ */

// Target object is present on the left, absent on the right.
const hide = (id, label) => ({ id, kind: 'hide', label });
// Target object keeps its place but changes primary colour.
const recolour = (id, label, color) => ({ id, kind: 'color', label, color });
// Target object shifts by (dx, dy) panel units on the right.
const move = (id, label, dx, dy) => ({ id, kind: 'move', label, dx, dy });
// Target object is scaled by `factor` on the right.
const resize = (id, label, factor) => ({ id, kind: 'scale', label, factor });
// A brand-new object exists only on the right.  Its id doubles as the
// difference id, and diffPoints() rings the same spot on both panels.
const appear = (label, extraObj) => ({ id: extraObj.id, kind: 'extra', label, obj: extraObj });

/* ------------------------------------------------------------------ */
/* Shared palettes / coordinate tables                                 */
/* ------------------------------------------------------------------ */

const LANTERN_GLOW = ['#ff5d5d', '#ffb84d', '#ffe066', '#7be495', '#4dc9ff', '#c792ff'];
const PETALS = ['#ff8fab', '#ffe066', '#ff5d5d', '#c792ff', '#ffffff'];

// Two star fields: a sparse high band and a denser one for the camp,
// where the sky is darker and stars carry more of the scene.
const STARS_HIGH = [[38, 44], [108, 28], [182, 62], [252, 34], [322, 56],
  [398, 28], [458, 64], [566, 38], [74, 94], [216, 96], [362, 94], [502, 102]];
const STARS_LOW = [[142, 126], [288, 118], [432, 126], [548, 140], [60, 150], [340, 150]];

/* ================================================================== */
/* Round 1 — Lantern Night Market (8 differences)                      */
/* Warm stalls under two lantern strings; the market sign and the     */
/* middle awning are the "big" finds, the crate the sneaky one.       */
/* ================================================================== */
function lanternNightMarket() {
  const objects = [
    obj('moon', 'moon', 530, 66, 1.15, '#ffe9a8'),
    ...scatter('star', 'star', STARS_HIGH, 0.8, ['#fff6d8', '#ffe9a8']),
    ...scatter('starB', 'star', STARS_LOW, 0.55, ['#e6defc']),
    // Rooftop silhouettes behind the stalls.
    obj('bld1', 'building', 68, 302, 1.0, '#3a2a63', '#ffd166'),
    obj('bld2', 'building', 302, 290, 1.15, '#46336e', '#ffe9a8'),
    obj('bld3', 'building', 534, 304, 0.95, '#35265c', '#ffd166'),
    // Two lantern strings at different depths.
    ...lanternString('lan', 9, 52, 62, 112, 1.0, LANTERN_GLOW),
    ...lanternString('lanB', 8, 84, 62, 170, 0.82, LANTERN_GLOW, 3),
    // Market row.
    obj('stall1', 'stall', 104, 354, 1.05, '#e63950', '#fff3e0'),
    obj('stall2', 'stall', 302, 360, 1.12, '#2a9d8f', '#fff3e0'),
    obj('stall3', 'stall', 500, 354, 1.05, '#f4a261', '#fff3e0'),
    obj('sign1', 'sign', 302, 244, 1, '#ffd166', '#7a3b12'),
    // People and props in the foreground lane.
    obj('person1', 'person', 194, 440, 1, '#4dc9ff', '#274156'),
    obj('person2', 'person', 406, 444, 0.92, '#ff8fab', '#5c2e3e'),
    obj('person3', 'person', 64, 454, 0.85, '#7be495', '#1f4d2e'),
    obj('cat1', 'cat', 464, 464, 1, '#f2a65a', '#7a3b12'),
    obj('crate1', 'crate', 214, 466, 1, '#b07d4f', '#6e4a26'),
    obj('crate2', 'crate', 258, 472, 0.8, '#c98f5a', '#6e4a26'),
    obj('balloon1', 'balloon', 148, 236, 1, '#ff5d8f'),
    obj('balloon2', 'balloon', 454, 230, 0.9, '#4dc9ff'),
    obj('lamp1', 'lamp', 34, 404, 0.9, '#ffd166', '#2b2140'),
    obj('lamp2', 'lamp', 570, 404, 0.9, '#ffd166', '#2b2140'),
    ...scatter('flower', 'flower', [[28, 488], [122, 492], [342, 490], [542, 488], [582, 480]], 0.9, PETALS),
  ];
  return {
    name: 'Lantern Night Market',
    sub: 'Round 1 · warm lights, busy stalls',
    theme: 'market', sky: ['#241a4d', '#5b2a6e'], ground: '#33224f', groundY: 410,
    objects,
    diffs: [
      recolour('lan3', 'A lantern changed colour', '#4dc9ff'),
      recolour('stall2', 'The middle awning changed colour', '#e63950'),
      hide('person2', 'A shopper vanished'),
      move('cat1', 'The cat wandered off', -64, 6),
      recolour('balloon2', 'A balloon changed colour', '#ffe066'),
      recolour('sign1', 'The market sign changed colour', '#7be495'),
      hide('crate2', 'A crate is missing'),
      appear('An extra lantern appeared', obj('extra1', 'lantern', 302, 80, 1.05, '#ff5d5d')),
    ],
  };
}

/* ================================================================== */
/* Round 2 — Harbour at Dawn (8 differences)                           */
/* First light, three boats, a lighthouse.  The growing sun teaches   */
/* the "scale" mutation; the extra boat is the reward at the end.     */
/* ================================================================== */
function harbourAtDawn() {
  const objects = [
    obj('sun', 'sun', 94, 82, 1.25, '#ffd166'),
    ...scatter('cloud', 'cloud', [[222, 62], [382, 46], [522, 82], [302, 114]], 1, ['#fff1dd', '#ffe3c2']),
    ...scatter('bird', 'bird', [[182, 138], [252, 116], [432, 130], [494, 106]], 1, ['#33566e']),
    obj('lighthouse', 'lighthouse', 530, 264, 1.05, '#e63950', '#fff6ec'),
    // Quayside houses on the left shore.
    obj('bld1', 'building', 64, 308, 0.9, '#8a5a44', '#ffe9a8'),
    obj('bld2', 'building', 170, 320, 0.8, '#a06a4a', '#fff3d6'),
    // Fleet: near, middle and far boats at staggered depths.
    obj('boat1', 'boat', 148, 394, 1.15, '#e63950', '#fff6ec'),
    obj('boat2', 'boat', 358, 406, 1.3, '#2a9d8f', '#ffe9a8'),
    obj('boat3', 'boat', 510, 440, 0.9, '#4361ee', '#fff6ec'),
    obj('person1', 'person', 264, 358, 0.95, '#ffd166', '#5c4312'),
    obj('cat1', 'cat', 320, 374, 0.95, '#4a4e69', '#22223b'),
    obj('crate1', 'crate', 94, 454, 1, '#b07d4f', '#6e4a26'),
    obj('crate2', 'crate', 142, 460, 0.85, '#c98f5a', '#6e4a26'),
    obj('sign1', 'sign', 430, 332, 0.95, '#2a9d8f', '#eafff8'),
    obj('lamp1', 'lamp', 234, 332, 0.9, '#ffe9a8', '#33566e'),
    obj('lamp2', 'lamp', 472, 454, 0.85, '#ffe9a8', '#33566e'),
    ...scatter('wave', 'wave',
      [[58, 472], [172, 484], [302, 474], [432, 486], [546, 476], [238, 454], [382, 460]],
      1, ['#bfe9ff', '#8fd4f7']),
  ];
  return {
    name: 'Harbour at Dawn',
    sub: 'Round 2 · boats, gulls and first light',
    theme: 'harbour', sky: ['#7ec8e3', '#ffe3b3'], ground: '#2e7fb8', groundY: 374,
    objects,
    diffs: [
      resize('sun', 'The sun grew', 1.45),
      recolour('boat2', 'A boat hull changed colour', '#e63950'),
      hide('bird3', 'A gull flew away'),
      move('cat1', 'The harbour cat moved', -86, 18),
      recolour('lighthouse', 'The lighthouse stripes changed', '#4361ee'),
      hide('crate1', 'A crate is missing'),
      recolour('sign1', 'The harbour sign changed colour', '#ffd166'),
      appear('An extra boat appeared', obj('extra1', 'boat', 264, 454, 0.8, '#f4a261', '#fff6ec')),
    ],
  };
}

/* ================================================================== */
/* Round 3 — Kite Park (9 differences)                                */
/* Open sky, fountain centre-stage.  Differences spread across every  */
/* band of the picture so scanning top-to-bottom is rewarded.         */
/* ================================================================== */
function kitePark() {
  const objects = [
    obj('sun', 'sun', 542, 64, 1.1, '#ffd166'),
    ...scatter('cloud', 'cloud', [[108, 60], [300, 42], [452, 94]], 1.05, ['#ffffff', '#eef7ff']),
    obj('kite1', 'kite', 194, 106, 1.1, '#e63950', '#ffd166'),
    obj('kite2', 'kite', 394, 80, 0.9, '#4361ee', '#7be495'),
    ...scatter('bird', 'bird', [[118, 148], [472, 148]], 0.9, ['#33566e']),
    // Tree line framing the fountain.
    obj('tree1', 'tree', 70, 294, 1.2, '#2e9e5b', '#6e4a26'),
    obj('tree2', 'tree', 302, 270, 1.35, '#35b06a', '#6e4a26'),
    obj('tree3', 'tree', 530, 298, 1.15, '#27965a', '#5e3d20'),
    obj('fountain', 'fountain', 302, 412, 1.1, '#8fd4f7', '#5a7d9a'),
    obj('bench1', 'bench', 126, 448, 1, '#b07d4f', '#33566e'),
    obj('bench2', 'bench', 480, 448, 1, '#b07d4f', '#33566e'),
    obj('person1', 'person', 194, 444, 1, '#e63950', '#5c1a26'),
    obj('person2', 'person', 414, 448, 0.9, '#4361ee', '#1d2a5c'),
    obj('cat1', 'cat', 252, 472, 0.95, '#f2a65a', '#7a3b12'),
    obj('balloon1', 'balloon', 454, 194, 0.95, '#c792ff'),
    obj('lamp1', 'lamp', 174, 362, 0.9, '#fff3b0', '#2f5233'),
    obj('lamp2', 'lamp', 432, 362, 0.9, '#fff3b0', '#2f5233'),
    ...scatter('flower', 'flower',
      [[34, 480], [94, 490], [182, 484], [332, 488], [422, 482], [542, 486], [576, 474], [252, 492]],
      1, PETALS),
  ];
  return {
    name: 'Kite Park',
    sub: 'Round 3 · a breezy afternoon',
    theme: 'park', sky: ['#8fd8f7', '#e6f9e3'], ground: '#5cb85c', groundY: 388,
    objects,
    diffs: [
      recolour('kite1', 'A kite changed colour', '#2a9d8f'),
      resize('tree2', 'The big tree shrank', 0.78),
      hide('person1', 'A park visitor vanished'),
      move('cat1', 'The cat moved', 66, -4),
      recolour('balloon1', 'The balloon changed colour', '#ff5d5d'),
      hide('bench2', 'A bench is missing'),
      recolour('flower3', 'A flower changed colour', '#4361ee'),
      hide('cloud2', 'A cloud drifted away'),
      appear('An extra kite appeared', obj('extra1', 'kite', 90, 194, 0.85, '#ffb84d', '#e63950')),
    ],
  };
}

/* ================================================================== */
/* Round 4 — Bakery Street (9 differences)                             */
/* Pastel shopfronts, parasol tables, one bicycle.  The building      */
/* recolour is deliberately a whole-facade change: easy to see once   */
/* noticed, easy to walk straight past.                               */
/* ================================================================== */
function bakeryStreet() {
  const objects = [
    obj('sun', 'sun', 62, 60, 1, '#ffd166'),
    ...scatter('cloud', 'cloud', [[232, 50], [432, 64], [542, 42]], 0.95, ['#ffffff']),
    ...lanternString('lan', 7, 70, 78, 122, 0.85, LANTERN_GLOW, 1),
    obj('bld1', 'building', 94, 274, 1.25, '#e8a2a2', '#fff6ec'),
    obj('bld2', 'building', 302, 258, 1.4, '#f2c48d', '#fff6ec'),
    obj('bld3', 'building', 510, 274, 1.25, '#a8c8ec', '#fff6ec'),
    obj('stall1', 'stall', 108, 394, 0.95, '#e63950', '#fff3e0'),
    obj('stall2', 'stall', 496, 394, 0.95, '#4361ee', '#fff3e0'),
    obj('sign1', 'sign', 302, 320, 1.15, '#7a3b12', '#ffe9a8'),
    // Two café settings, mirrored around the bicycle.
    obj('umbrella1', 'umbrella', 220, 406, 1, '#2a9d8f', '#fff3e0'),
    obj('table1', 'table', 220, 454, 1, '#b07d4f', '#6e4a26'),
    obj('umbrella2', 'umbrella', 388, 406, 1, '#f4a261', '#fff3e0'),
    obj('table2', 'table', 388, 454, 1, '#b07d4f', '#6e4a26'),
    obj('bicycle1', 'bicycle', 302, 466, 1, '#e63950', '#333333'),
    obj('person1', 'person', 158, 454, 0.95, '#2a9d8f', '#123f39'),
    obj('person2', 'person', 454, 454, 0.9, '#ffd166', '#5c4312'),
    obj('cat1', 'cat', 64, 474, 0.9, '#4a4e69', '#22223b'),
    obj('lamp1', 'lamp', 194, 358, 0.85, '#ffe9a8', '#4a3728'),
    obj('lamp2', 'lamp', 410, 358, 0.85, '#ffe9a8', '#4a3728'),
    ...scatter('flower', 'flower', [[34, 488], [150, 490], [542, 488], [576, 480]], 0.95, PETALS),
  ];
  return {
    name: 'Bakery Street',
    sub: 'Round 4 · cakes, awnings and bicycles',
    theme: 'street', sky: ['#aee3ff', '#fff0d6'], ground: '#c9a37e', groundY: 430,
    objects,
    diffs: [
      recolour('bld2', 'The middle building changed colour', '#b8e0c8'),
      recolour('stall1', 'An awning changed colour', '#2a9d8f'),
      move('bicycle1', 'The bicycle moved', -70, 2),
      hide('person2', 'A customer vanished'),
      recolour('umbrella1', 'A parasol changed colour', '#e63950'),
      hide('lan4', 'A bunting lantern is missing'),
      recolour('cat1', 'The cat changed colour', '#f2a65a'),
      resize('sign1', 'The bakery sign grew', 1.3),
      appear('An extra table appeared', obj('extra1', 'table', 502, 466, 0.85, '#b07d4f', '#6e4a26')),
    ],
  };
}

/* ================================================================== */
/* Round 5 — Mountain Camp (10 differences)                            */
/* Night again, but colder: pines, tents and a campfire.  The owl is  */
/* the classic "it was right there" hide.                             */
/* ================================================================== */
function mountainCamp() {
  const objects = [
    obj('moon', 'moon', 82, 70, 1.1, '#f4f1de'),
    ...scatter('star', 'star', STARS_HIGH, 0.85, ['#ffffff', '#ffe9a8']),
    ...scatter('starB', 'star', STARS_LOW, 0.6, ['#c9d8ff']),
    obj('mount1', 'mountain', 148, 270, 1.25, '#5a6b9a', '#ffffff'),
    obj('mount2', 'mountain', 432, 250, 1.45, '#4a5a8a', '#ffffff'),
    obj('pine1', 'pine', 50, 370, 1.1, '#1f6e43', '#5e3d20'),
    obj('pine2', 'pine', 558, 364, 1.2, '#23784a', '#5e3d20'),
    obj('pine3', 'pine', 264, 354, 0.9, '#1f6e43', '#5e3d20'),
    obj('pine4', 'pine', 354, 348, 0.8, '#2a8a55', '#5e3d20'),
    obj('tent1', 'tent', 126, 438, 1.1, '#e76f51', '#7a2e1a'),
    obj('tent2', 'tent', 480, 438, 1.1, '#2a9d8f', '#123f39'),
    obj('campfire', 'campfire', 302, 454, 1.15, '#ffb84d', '#6e4a26'),
    obj('person1', 'person', 224, 450, 0.95, '#ffd166', '#5c4312'),
    obj('person2', 'person', 386, 450, 0.9, '#4dc9ff', '#1d3a4d'),
    obj('owl1', 'owl', 558, 284, 1, '#b07d4f', '#5e3d20'),
    obj('crate1', 'crate', 194, 480, 0.85, '#b07d4f', '#6e4a26'),
    obj('lantern1', 'lantern', 126, 354, 0.95, '#ffe066'),
    ...scatter('flower', 'flower', [[38, 488], [252, 492], [422, 490], [568, 486]], 0.9, ['#c792ff', '#ff8fab']),
  ];
  return {
    name: 'Mountain Camp',
    sub: 'Round 5 · tents under the stars',
    theme: 'camp', sky: ['#16204d', '#3a4a7a'], ground: '#2c4a3a', groundY: 406,
    objects,
    diffs: [
      recolour('tent1', 'A tent changed colour', '#4361ee'),
      hide('owl1', 'The owl flew away'),
      resize('campfire', 'The campfire grew', 1.4),
      move('person1', 'A camper moved', -58, 4),
      resize('moon', 'The moon shrank', 0.72),
      recolour('pine3', 'A pine changed colour', '#7be495'),
      hide('crate1', 'A crate is missing'),
      recolour('lantern1', 'The camp lantern changed colour', '#ff5d5d'),
      recolour('mount2', 'A mountain changed colour', '#6a5a9a'),
      appear('An extra tent appeared', obj('extra1', 'tent', 302, 358, 0.8, '#c792ff', '#4a2e6e')),
    ],
  };
}

/* ================================================================== */
/* Round 6 — Coral Cove (10 differences)                               */
/* The final dive: no sky, no ground line in the usual sense — sand   */
/* at the bottom, light rays from above, everything drifting.         */
/* ================================================================== */
function coralCove() {
  const objects = [
    ...scatter('bubble', 'bubble',
      [[68, 88], [150, 58], [300, 78], [452, 54], [542, 94], [220, 128], [392, 122]],
      1, ['#dff6ff']),
    obj('turtle', 'turtle', 302, 148, 1.15, '#2a9d8f', '#1d6e63'),
    // A loose school, each fish a different colour family.
    obj('fish1', 'fish', 108, 148, 1.1, '#ffb84d', '#e76f51'),
    obj('fish2', 'fish', 196, 214, 0.95, '#ff5d8f', '#c9184a'),
    obj('fish3', 'fish', 454, 194, 1.05, '#4dc9ff', '#4361ee'),
    obj('fish4', 'fish', 522, 284, 0.9, '#ffe066', '#f4a261'),
    obj('fish5', 'fish', 82, 294, 0.9, '#c792ff', '#7b2cbf'),
    obj('fish6', 'fish', 332, 262, 0.85, '#7be495', '#2a9d8f'),
    // Reef floor.
    obj('coral1', 'coral', 82, 430, 1.2, '#ff7b7b', '#e63950'),
    obj('coral2', 'coral', 302, 444, 1.05, '#ffa8c5', '#ff5d8f'),
    obj('coral3', 'coral', 518, 430, 1.2, '#ffb84d', '#e76f51'),
    obj('seaweed1', 'seaweed', 166, 422, 1.1, '#2a9d8f'),
    obj('seaweed2', 'seaweed', 440, 422, 1.1, '#35b06a'),
    obj('shell1', 'shell', 224, 474, 1, '#ffd6e8', '#ff8fab'),
    obj('shell2', 'shell', 394, 478, 0.9, '#ffe9a8', '#f4a261'),
    obj('crate1', 'crate', 302, 474, 0.95, '#b07d4f', '#ffd166'),
    obj('starfish1', 'star', 138, 476, 1.5, '#ffb84d'),
    obj('starfish2', 'star', 474, 480, 1.3, '#ff8fab'),
  ];
  return {
    name: 'Coral Cove',
    sub: 'Round 6 · the final dive',
    theme: 'cove', sky: ['#1d7fb8', '#0d4a73'], ground: '#e8d8a8', groundY: 454,
    objects,
    diffs: [
      recolour('fish1', 'A fish changed colour', '#7be495'),
      move('turtle', 'The turtle swam away', 74, 18),
      hide('fish4', 'A fish vanished'),
      recolour('coral2', 'Coral changed colour', '#c792ff'),
      resize('shell1', 'A shell grew', 1.5),
      recolour('seaweed1', 'Seaweed changed colour', '#ffe066'),
      hide('bubble3', 'A bubble popped'),
      recolour('crate1', 'The treasure chest changed colour', '#7b2cbf'),
      resize('fish6', 'A fish grew', 1.45),
      appear('An extra fish appeared', obj('extra1', 'fish', 168, 332, 0.95, '#ff5d5d', '#c9184a')),
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Decorative dressing (second pass)                                   */
/* ------------------------------------------------------------------ */
// Pure scenery added after the core scenes were laid out: it makes
// each postcard feel inhabited without touching the difference
// registry.  Rules for anything added here:
//   * ids use the `decor` prefix, so they can never collide with a
//     mutation target or an `extra` object;
//   * pieces sit away from registered difference centres, so a click
//     meant for a difference never lands on dressing instead;
//   * the same list paints into both panels (see paintPanel), so
//     dressing can never itself become an unregistered difference.
const DECOR = [
  // Round 1 — pennant swags over the lane, grass at the kerb.
  [
    obj('decor1', 'bunting', 108, 206, 0.9, '#ffd166'),
    obj('decor2', 'bunting', 498, 206, 0.9, '#7be495'),
    obj('decor3', 'grass', 176, 492, 0.8, '#3f9e63'),
    obj('decor4', 'grass', 438, 494, 0.8, '#3f9e63'),
    obj('decor5', 'firefly', 240, 300, 0.8, '#ffe066'),
    obj('decor6', 'firefly', 372, 286, 0.7, '#ffe066'),
  ],
  // Round 2 — a channel buoy and a leaning anchor on the quay.
  [
    obj('decor1', 'buoy', 36, 398, 0.85, '#e63950', '#33566e'),
    obj('decor2', 'anchor', 368, 326, 0.62, '#33566e'),
    obj('decor3', 'grass', 206, 368, 0.75, '#3f9e63'),
    obj('decor4', 'rock', 560, 462, 0.8, '#8a8fa8', '#6a6e88'),
  ],
  // Round 3 — hedges, grass tufts and a toadstool by the path.
  [
    obj('decor1', 'bush', 196, 372, 0.9, '#2e9e5b', '#ff8fab'),
    obj('decor2', 'bush', 410, 372, 0.9, '#35b06a', '#ffe066'),
    obj('decor3', 'grass', 84, 430, 0.9, '#2e7d46'),
    obj('decor4', 'grass', 522, 432, 0.9, '#2e7d46'),
    obj('decor5', 'mushroom', 356, 486, 0.8, '#e63950'),
    obj('decor6', 'potted', 52, 448, 0.85, '#35b06a', '#c96f4a'),
  ],
  // Round 4 — café planters and a pennant over the street.
  [
    obj('decor1', 'potted', 36, 446, 0.95, '#2e9e5b', '#c96f4a'),
    obj('decor2', 'potted', 568, 446, 0.95, '#35b06a', '#c96f4a'),
    obj('decor3', 'bunting', 302, 176, 1.0, '#ff8fab'),
    obj('decor4', 'grass', 262, 492, 0.75, '#7a9e4f'),
    obj('decor5', 'grass', 348, 492, 0.75, '#7a9e4f'),
  ],
  // Round 5 — boulders, toadstools and drifting fireflies.
  [
    obj('decor1', 'rock', 66, 486, 0.9, '#6a7a9a', '#4a5a7a'),
    obj('decor2', 'rock', 540, 488, 0.85, '#6a7a9a', '#4a5a7a'),
    obj('decor3', 'mushroom', 430, 490, 0.85, '#c792ff'),
    obj('decor4', 'firefly', 196, 300, 0.85, '#ffe066'),
    obj('decor5', 'firefly', 420, 316, 0.75, '#ffe066'),
    obj('decor6', 'grass', 302, 494, 0.8, '#2e7d46'),
  ],
  // Round 6 — a drifting jellyfish and stray bubbles near the sand.
  [
    obj('decor1', 'jellyfish', 514, 352, 0.8, '#ffa8c5', '#ff5d8f'),
    obj('decor2', 'bubble', 258, 352, 0.75, '#dff6ff'),
    obj('decor3', 'bubble', 428, 316, 0.65, '#dff6ff'),
    obj('decor4', 'rock', 356, 484, 0.7, '#9a8a7a', '#7a6a5a'),
  ],
];

// Attach each round's dressing to its object list.  Kept as a
// separate step (rather than inline above) so the core layout and
// the decoration pass can be reviewed independently.
function withDecor(round, index) {
  return { ...round, objects: [...round.objects, ...DECOR[index]] };
}

export const ROUNDS = [
  lanternNightMarket(),
  harbourAtDawn(),
  kitePark(),
  bakeryStreet(),
  mountainCamp(),
  coralCove(),
].map(withDecor);

/* ------------------------------------------------------------------ */
/* Click geometry                                                      */
/* ------------------------------------------------------------------ */

// Types whose artwork is much larger than the default ring; they get a
// more forgiving click radius so a click anywhere on the silhouette
// counts, not just near the anchor point.
const LARGE_TYPES = new Set([
  'stall', 'building', 'tent', 'mountain', 'lighthouse', 'tree',
  'fountain', 'boat', 'coral', 'turtle', 'umbrella',
]);

// Resolve a difference to its click point on each panel plus a radius:
//   ax, ay — centre on the original (left) panel
//   bx, by — centre on the twin (right) panel
// For hide/colour/scale both points coincide; for move they follow the
// object; for an appearing object both ring the spot where it appears.
export function diffPoints(round, diff) {
  if (diff.kind === 'extra') {
    const { x, y } = diff.obj;
    return { ax: x, ay: y, bx: x, by: y, r: LARGE_TYPES.has(diff.obj.type) ? 52 : 38 };
  }
  const target = round.objects.find((o) => o.id === diff.id);
  const bx = target.x + (diff.dx || 0);
  const by = target.y + (diff.dy || 0);
  return { ax: target.x, ay: target.y, bx, by, r: LARGE_TYPES.has(target.type) ? 52 : 38 };
}
