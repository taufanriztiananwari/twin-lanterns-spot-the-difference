// webaudio-sounds.js — every sound in Twin Lanterns is synthesised live
// with the Web Audio API. No audio files, no downloads, works offline.
//
// Design notes:
//  * One lazily-created AudioContext (browsers require a user gesture
//    before audio may start, so nothing is created at import time).
//  * All voices run through a master gain + gentle compressor, so stacked
//    notes (win fanfares, rapid finds) can never clip or jump in volume.
//  * The mute choice is remembered across visits when storage is allowed.
//  * "found" climbs a pentatonic ladder as a round progresses, so the
//    last difference of a round literally sounds higher than the first.

const MUTE_KEY = 'twin-lanterns-muted';

let audioCtx = null;
let masterBus = null;
let muted = readStoredMute();

function readStoredMute() {
  try {
    return window.localStorage?.getItem(MUTE_KEY) === '1';
  } catch {
    return false; // storage blocked (private mode, file://, …) — just play
  }
}

function storeMute() {
  try {
    window.localStorage?.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    /* remembering the choice is a nicety, never a requirement */
  }
}

// Create (once) and wake the context. Returns null where Web Audio is
// unavailable, in which case every sound below becomes a silent no-op.
function ensureContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    audioCtx = new AudioCtor();

    masterBus = audioCtx.createGain();
    masterBus.gain.value = 0.9;

    const limiter = audioCtx.createDynamicsCompressor();
    limiter.threshold.value = -18;
    limiter.knee.value = 24;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.18;

    masterBus.connect(limiter);
    limiter.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') {
    // Fire-and-forget: if the browser still refuses, the next gesture retries.
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

// One enveloped oscillator voice.
//   freq      start frequency in Hz
//   delay     seconds from now
//   duration  seconds until silence
//   options   { type, level, glideTo } — glideTo bends the pitch smoothly
function voice(freq, delay, duration, { type = 'sine', level = 0.16, glideTo = null } = {}) {
  if (muted) return;
  const ac = ensureContext();
  if (!ac || !masterBus) return;

  const startAt = ac.currentTime + Math.max(0, delay);
  const attack = Math.min(0.02, duration / 4);

  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);
  if (glideTo) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), startAt + duration);
  }

  const envelope = ac.createGain();
  envelope.gain.setValueAtTime(0.0001, startAt);
  envelope.gain.exponentialRampToValueAtTime(level, startAt + attack);
  envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  osc.connect(envelope);
  envelope.connect(masterBus);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.05);
}

// A short sequence of notes, evenly spaced.
function melody(notes, { step = 0.12, duration = 0.3, type = 'triangle', level = 0.16 } = {}) {
  notes.forEach((freq, i) => voice(freq, i * step, duration, { type, level }));
}

// C-major pentatonic ladder for successive finds within one round.
const FIND_LADDER = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];

export const sounds = {
  // Call from the first pointer/key gesture so later sounds start instantly.
  unlock() {
    if (!muted) ensureContext();
  },

  // step = how many differences were already found this round (0-based).
  found(step = 0) {
    const root = FIND_LADDER[Math.min(Math.max(0, step | 0), FIND_LADDER.length - 1)];
    voice(root, 0, 0.16, { type: 'sine', level: 0.18 });
    voice(root * 1.5, 0.08, 0.24, { type: 'sine', level: 0.15 });
    voice(root * 2, 0.08, 0.18, { type: 'triangle', level: 0.06 });
  },

  // Soft "already ringed" tick — forgiven clicks should not buzz.
  already() {
    voice(740, 0, 0.09, { type: 'triangle', level: 0.07 });
  },

  wrong() {
    voice(196, 0, 0.2, { type: 'square', level: 0.06, glideTo: 164 });
    voice(147, 0.1, 0.26, { type: 'square', level: 0.06, glideTo: 123 });
  },

  hint() {
    voice(1046.5, 0, 0.14, { type: 'triangle', level: 0.13 });
    voice(1568, 0.1, 0.22, { type: 'triangle', level: 0.11 });
    voice(2093, 0.2, 0.16, { type: 'sine', level: 0.05 });
  },

  roundWin() {
    melody([523.25, 659.25, 783.99, 1046.5], { step: 0.12, duration: 0.32, level: 0.16 });
    voice(1318.51, 0.48, 0.4, { type: 'sine', level: 0.1 });
  },

  gameWin() {
    melody(
      [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.51, 1567.98],
      { step: 0.14, duration: 0.36, level: 0.16 },
    );
    // A warm chord to land on.
    [523.25, 659.25, 783.99].forEach((freq) =>
      voice(freq, 1.12, 0.7, { type: 'triangle', level: 0.08 }));
  },

  click() {
    voice(660, 0, 0.07, { type: 'triangle', level: 0.08, glideTo: 880 });
  },

  toggleMute() {
    muted = !muted;
    storeMute();
    if (!muted) {
      ensureContext();
      this.click(); // audible confirmation that sound is back
    }
    return muted;
  },

  get muted() {
    return muted;
  },
};
