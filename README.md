![make.fun](https://make.fun/badge/best-spot-the-difference-game-20261215-0400.svg) ![rank](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/taufanriztiananwari/twin-lanterns-spot-the-difference/rank.svg) ![reward](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/taufanriztiananwari/twin-lanterns-spot-the-difference/reward.svg)

# Twin Lanterns — Spot the Difference

Two postcards, almost twins. Somewhere between them, things have quietly
changed: a lantern vanished, a kite changed colour, a cat moved house.
Your job is to ring every change.

Twin Lanterns is an original spot-the-difference game built for the
make.fun "Make the best spot the difference game" bounty. It holds six
illustrated scenes — a lantern night market, a harbour at dawn, a kite
park, a bakery street, a mountain camp and a coral cove — and every
picture in it is drawn by code on a canvas. There are no image files, no
audio files and no network requests; the whole game runs offline from
static files.

Across the six rounds there are **54 differences** to find (8, 8, 9, 9,
10 and 10 per round). A difference can be something that disappeared,
something new that appeared, a colour swap, a shift in position, or an
object that grew or shrank.

## Playing

Open `game/index.html` in a desktop browser, or serve the folder:

    node serve.ts    # then open the local address it prints

- **Click** a difference in either picture — the ring and its number
  appear on both pictures at once.
- **Arrow keys / WASD** move the aiming cursor, **Tab** switches
  picture, **Enter** (or Space) marks the spot.
- **H** spends a hint (three per round, a pulsing ring shows you where),
  **R** restarts the round, **M** toggles sound, **N** moves on after a
  round is won.

Scoring: +100 for each find, −25 for a wrong click, −40 for a hint, and
a speed bonus for finishing a round quickly. Each round ends with a
one-to-three-star verdict based on your mistakes and hints.

For screenshots, `?shot=cover`, `?shot=harbor`, `?shot=park` and
`?shot=coral` stage four mid-game scenes (some differences already
ringed, the rest still hiding, counters visible).

## Under the hood

Both pictures in a round are painted from one shared scene graph
(`game/js/scene-data.js`). The right-hand picture applies that round's
list of mutations — hide, recolour, move, scale, add — so the two panels
differ by exactly the registered differences and nothing else; there is
no hand-drawn second copy to drift out of sync.

- `game/js/scene-data.js` — the six rounds: palettes, objects, mutations.
- `game/js/scene-painter.js` — canvas painters for every object type
  (lanterns, stalls, boats, trees, people, fish…) and each backdrop.
- `game/js/main-game.js` — game state, mouse/keyboard input, HUD,
  markers, hints, timer, overlays and the `?shot=` staging.
- `game/js/webaudio-sounds.js` — synthesised sound effects via WebAudio.
- `game/css/spot-ui.css` — page frame; the 1280×720 canvas scales to fit.

## Building the submission

    mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

`main.ts` stages `game/` and `screenshots/` into the output directory
and writes `dossier.json` there with the vendored
`vendor/makefun-game.ts`, used unmodified from the official bounty kit
and checked against the bounty's caps (160 KiB dossier text, at most
four screenshots of 256 KiB each).

Development helpers (not part of the game): `node serve.ts` serves
`game/` locally, `node take-shots.mjs` retakes the four screenshots
listed in `shots.json` at 1280×720, and `node qa-test.mjs` runs the
headless playthrough checks — scene and difference data, real clicks in
both panels, penalties, hints, keyboard play, and proof that the game
makes no external requests.

*Entry, server, screenshot/QA tooling and this README were rewritten in
the post-opening session on 15 December 2026.*
