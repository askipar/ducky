// Boogie, the party. A house record of his own, worked out and played live, and he dances to it like a happy uncle at a
// wedding: weight from side to side, his belly down on the off-beat, his chest on the fills. Two coloured beams, a mirror
// ball and confetti go with it. Whoever holds the button holds the song back, and it all comes down when they let go.
//
// Everything goes by the beat of the song. The score is a list of bars whose notes are handed to the sound card a little
// ahead, and the dance and the lights only ask which beat it is, so nothing can drift. With the sound off it goes on in
// silence, and comes in at the right place when the sound is turned on.
//
// It is turned on in the tray, or with toggle("boogie") of toys.js, and has the "band" to itself: see index.js.
import * as THREE from "../../vendor/three/build/three.module.js";
import { frame, inRealTime, now, onPace, speed } from "../clock.js";
import { Glide } from "../glide.js";
import { offerSound } from "../hud.js";
import { addBehind, addFront } from "../layers.js";
import { toyMaterial } from "../look.js";
import { partyLight } from "../party.js";
import { handsOff, strike } from "../physics.js";
import { POSES, pose } from "../poses.js";
import { band, dice, ease, fill, level, TAU } from "../signal.js";
import { channel, duck, mixer, onSound } from "../sound.js";
import { LITE, chaseLights, home, houseLight, lens, pixel } from "../stage.js";
import { voice } from "../voice.js";
import { chime, slap, sleighBell, boink as spring } from "../waves.js";
import { bareHead } from "./barehead.js";
import { caption, chip, dock, holdButton } from "./tray.js";

const BY = "boogie";

// ---- the instruments
//
// Each works out one of its sounds, as signal.js says: samples for one ear or for both, at a pitch where it has one.

const { abs, ceil, cos, exp, floor, max, min, sin, sqrt, tan, tanh } = Math;
const hertz = (note) => 440 * 2 ** ((note - 69) / 12);
const blank = (rate, seconds) => new Float32Array(ceil(rate * seconds));
const hissing = (random) => random.even() * 2 - 1;

// Adds a tone that rings and dies away, to both ears as loud as said.
function ring(sides, rate, hz, lasts, at, loud) {
  if (hz > 0.45 * rate) return;
  const from = Math.round(at * rate), r = exp(-1 / (lasts * rate)), b = 2 * r * cos(TAU * hz / rate), c = r * r;
  const [left, right] = sides, [one, two] = loud, end = min(left.length, from + ceil(6.5 * lasts * rate));
  for (let i = from, before = 0, y = sin(TAU * hz / rate); i < end; i++) {
    left[i] += one * y;
    right[i] += two * y;
    [before, y] = [y, b * y - c * before];
  }
}

// Makes the louder ear's loudest moment 1 and takes the click off the end.
function even(sides, fade = 400) {
  let peak = 1e-9;
  for (const side of sides) for (const v of side) peak = max(peak, abs(v));
  for (const side of sides) for (let i = 0, n = side.length; i < n; i++) side[i] *= min(1, (n - i) / fade) / peak;
  return sides;
}

function* kick(rate) {
  const out = blank(rate, 0.40), random = dice(11), click = band(rate, 3300, 3200);
  let turn = 0;
  yield* fill(out, rate, (t) => {
    turn += (49 + 62 * exp(-t / 0.032) + 250 * exp(-t / 0.0048)) / rate;
    return tanh(1.8 * sin(TAU * turn) * min(1, t / 0.0008) * exp(-((t / 0.205) ** 2.4))) + 0.30 * click(hissing(random) * exp(-t / 0.0024));
  });
  return even([out]);
}

// Two pairs of hands, one for each ear.
function* clap(rate) {
  const sides = [blank(rate, 0.36), blank(rate, 0.36)], hands = [0, 0.0095, 0.0200, 0.0290];
  for (const [k, side] of sides.entries()) {
    const random = dice(40 + k), palm = band(rate, 1180, 900), air = band(rate, 2700, 4200), skin = band(rate, 640, 500);
    yield* fill(side, rate, (t) => {
      let slaps = t > 0.029 ? 0.42 * exp(-(t - 0.029) / 0.070) : 0;
      for (const at of hands) if (t >= at) slaps += exp(-(t - at) / 0.0052);
      const hiss = hissing(random) * slaps;
      return tanh(2.6 * palm(hiss) + 1.7 * air(hiss) + 0.9 * skin(hiss));
    });
  }
  return even(sides);
}

function* snare(rate, { take = 1 } = {}) {
  const sides = [blank(rate, 0.17), blank(rate, 0.17)];
  for (const [k, side] of sides.entries()) {
    const random = dice(60 + 7 * take + k), wires = band(rate, 3600, 5200), low = band(rate, 900, 900);
    yield* fill(side, rate, (t) => {
      const hiss = hissing(random);
      return 1.2 * wires(hiss) * exp(-t / 0.042) + 0.7 * low(hiss) * exp(-t / 0.022) + 0.55 * sin(TAU * (188 * t + 2.2 * (1 - exp(-t / 0.012)))) * exp(-t / 0.040);
    });
  }
  return even(sides);
}

// A strap of sleigh bells, shaken: two dozen little bells of thin sheet, each with notes of its own, and a ball in every one
// that knocks a few times. long: they go on ringing.
function* bells(rate, { take = 1, long = false } = {}) {
  const random = dice(810 + take), sides = [blank(rate, long ? 0.42 : 0.13), blank(rate, long ? 0.42 : 0.13)];
  for (let k = 0; k < 24; k++) {
    const hz = 2900 * 2 ** (1.15 * random.even()), pan = random.even(), lasts = (long ? 0.075 : 0.022) * (0.6 + 0.8 * random.even());
    let at = 0.004 * random.even(), hard = 0.5 + random.even();
    for (let knock = 0; knock < (long ? 4 : 2); knock++) {
      for (const [times, loud] of [[1, 1], [1.51, 0.75], [2.17, 0.55], [2.93, 0.35]]) {
        const own = hard * loud * (0.5 + random.even());
        ring(sides, rate, hz * times, lasts / sqrt(times), at, [own * sqrt(1 - pan), own * sqrt(pan)]);
      }
      at += 0.010 + 0.020 * random.even();
      hard *= 0.62;
    }
    yield;
  }
  return even(sides);
}

// Clip clop: a hollow block of wood.
function* block(rate, { hz = 900 } = {}) {
  const sides = [blank(rate, 0.12), blank(rate, 0.12)], random = dice(hz), knock = band(rate, 2 * hz, 2 * hz);
  ring(sides, rate, hz, 0.020, 0, [1, 1]);
  ring(sides, rate, 1.62 * hz, 0.011, 0, [0.45, 0.45]);
  for (let i = 0; i < 0.006 * rate; i++) for (const side of sides) side[i] += 0.5 * knock(hissing(random) * exp(-i / rate / 0.0012));
  yield;
  return even(sides.slice(0, 1));
}

// A saw without the edge that would fold back: x is how far through its turn, step how far it goes in one sample.
function saw(x, step) {
  let y = 2 * x - 1;
  if (x < step) y -= (1 - x / step) ** 2 * -1;
  else if (x > 1 - step) y -= ((x - 1) / step + 1) ** 2;
  return y;
}

// The bass: a saw and a square an octave under it through a filter that shuts, warm with a little too much of it. Under it
// all a plain low tone. long: an eighth instead of a sixteenth.
function* bass(rate, { note, long = false }) {
  const hz = hertz(note), lasts = long ? 0.225 : 0.118, out = blank(rate, lasts + 0.045), step = hz / rate;
  let x = 0, a = 0, b = 0, c = 0, d = 0;
  yield* fill(out, rate, (t) => {
    x = (x + step) % 1;
    const open = 170 + 1.1 * hz + (760 + 2.2 * hz) * exp(-t / 0.055), k = 1 - exp(-TAU * open / rate);
    const drive = 0.80 * saw(x, step) + 0.45 * (x < 0.5 ? 1 : -1) - 0.55 * (d - 0.5 * a);
    a += (drive - a) * k;
    b += (a - b) * k;
    c += (b - c) * k;
    d += (c - d) * k;
    return tanh(2.1 * d + 0.62 * sin(TAU * x)) * ease(t / 0.004) * (1 - ease((t - lasts) / 0.040));
  });
  return even([out], 20);
}

// The piano of every house record: bright, hard, and gone soon. Each ear has its own two strings to a note, a hair apart.
function* piano(rate, { note }) {
  const hz = hertz(note), sides = [blank(rate, 1.05), blank(rate, 1.05)], random = dice(note), stiff = 0.00030 * 2 ** ((note - 60) / 9);
  for (let n = 1; n <= 20; n++) {
    const at = n * hz * sqrt(1 + stiff * n * n);
    if (at > 11500) break;
    const loud = n ** -0.92 * (0.25 + abs(sin(Math.PI * n * 0.127))) * exp(-at / 6200), lasts = 0.42 * (330 / hz) ** 0.4 / (1 + 0.16 * (n - 1));
    for (const [apart, left, right] of [[-0.0010, 1, 0.25], [0.0005, 0.7, 0.5], [0.0011, 0.25, 1]]) {
      ring(sides, rate, at * (1 + apart), lasts * (0.9 + 0.2 * random.even()), 0, [loud * left, loud * right]);
      yield;
    }
  }
  const hammer = band(rate, 1900, 2400), wood = band(rate, 420, 300);
  for (let i = 0; i < 0.03 * rate; i++) {
    const hiss = hissing(random), knock = 1.1 * hammer(hiss * exp(-i / rate / 0.0028)) + 0.9 * wood(hiss * exp(-i / rate / 0.006));
    for (const side of sides) side[i] += knock;
  }
  // a little too loud for its own speakers
  let peak = 0;
  for (const side of sides) for (const v of side) peak = max(peak, abs(v));
  for (const side of sides) for (let i = 0; i < side.length; i++) side[i] = tanh(2.4 * side[i] / peak) * (1 - exp(-i / rate / 0.0006));
  return even(sides, 4000);
}

// Strings: five saws a little out of tune with one another, and dull.
function* strings(rate, { note }) {
  const hz = hertz(note), out = blank(rate, 2.7), saws = [-0.0062, -0.0027, 0, 0.0031, 0.0058].map((apart, k) => ({ x: (0.37 * k) % 1, step: hz * (1 + apart) / rate }));
  const k = 1 - exp(-TAU * (900 + 1.6 * hz) / rate);
  let a = 0, b = 0;
  yield* fill(out, rate, (t) => {
    let sum = 0;
    for (const one of saws) {
      one.x += one.step;
      if (one.x >= 1) one.x--;
      sum += saw(one.x, one.step);
    }
    a += (sum - a) * k;
    b += (a - b) * k;
    return b * ease(t / 0.09) * (1 - ease((t - 2.3) / 0.4));
  });
  return even([out]);
}

// His own voice, as if he were `small` times smaller: worked out for a bigger man and lower, and played that much faster.
const BREATH = 0.045;
function* ho(rate, { note, long = 0.20, small = 1, fall = 0.985 }) {
  const hz = hertz(note) / small;
  return trimmed(yield* voice(rate, [{ at: 0, breath: BREATH * small, long: long * small, hard: 1.05, pitch: [[0, 0.95 * hz], [0.14, 1.02 * hz], [0.45, hz], [1, fall * hz]],
                                       mouth: [[0, "aw"], [0.35, "o"], [1, "oo"]] }], note), rate, (long + 0.10) * small);
}
function* ooh(rate, { note }) {
  const hz = hertz(note);
  return trimmed(yield* voice(rate, [{ at: 0, breath: 0.03, long: 2.35, hard: 0.62, soft: 0.8, pitch: [[0, 0.975 * hz], [0.06, hz], [1, hz]],
                                       mouth: [[0, "oo"], [0.25, "o"], [0.8, "o"], [1, "oo"]] }], note), rate, 2.55);
}
// One long breath to go round and round, for the siren that goes up and up.
function* hum(rate) {
  const made = yield* voice(rate, [{ at: 0, breath: 0.01, long: 2.6, hard: 0.8, soft: 0.3, pitch: [[0, 110], [1, 110]], mouth: [[0, "o"], [0.5, "oo"], [1, "o"]] }], 5);
  const turn = Math.round(rate / 110), over = 12 * turn, from = Math.round(0.35 * rate), count = 110 * turn, out = made.slice(from, from + count);
  for (let i = 0; i < over; i++) {
    const u = i / over;
    out[i] = out[i] * sqrt(u) + made[from + count + i] * sqrt(1 - u);
  }
  return [level(out, 0.9, false)];
}
const trimmed = (samples, rate, seconds) => even([samples.slice(0, ceil(rate * seconds))], ceil(0.03 * rate));

// ---- what happens once

// A cymbal's splash made of all the bells there are, with a hiss behind it.
function* crash(rate) {
  const sides = [blank(rate, 2.2), blank(rate, 2.2)], random = dice(77);
  for (const [k, side] of sides.entries()) {
    const own = dice(78 + k), high = band(rate, 7600, 7200), mid = band(rate, 3900, 2600);
    yield* fill(side, rate, (t) => {
      const hiss = hissing(own);
      return (0.8 * high(hiss) + 0.5 * mid(hiss)) * (0.75 * exp(-t / 0.10) + 0.45 * exp(-t / 0.55)) * ease(t / 0.0015);
    });
  }
  for (let k = 0; k < 40; k++) {
    const pan = random.even(), own = 0.05 * (0.4 + random.even());
    ring(sides, rate, 2600 * 2 ** (1.7 * random.even()), 0.25 + 0.4 * random.even(), 0.02 * random.even(), [own * sqrt(1 - pan), own * sqrt(pan)]);
    yield;
  }
  return even(sides, 0.4 * rate);
}
function* boom(rate) {
  const out = blank(rate, 1.5);
  let turn = 0;
  yield* fill(out, rate, (t) => {
    turn += (31 + 34 * exp(-t / 0.16)) / rate;
    return tanh(1.5 * sin(TAU * turn) * exp(-t / 0.42)) * ease(t / 0.003);
  });
  return even([out], 0.2 * rate);
}
// The crash backwards, which pulls at what comes next.
function* breath(rate) {
  const sides = [blank(rate, 1.95), blank(rate, 1.95)];
  for (const [k, side] of sides.entries()) {
    const own = dice(90 + k), air = band(rate, 5200, 6000);
    yield* fill(side, rate, (t) => air(hissing(own)) * exp((t - 1.95) / 0.42));
  }
  return even(sides, 300);
}
// A sleigh driver's whip.
function* whip(rate) {
  const sides = [blank(rate, 0.16), blank(rate, 0.16)];
  for (const [k, side] of sides.entries()) {
    const own = dice(95 + k), snap = band(rate, 2300, 3400);
    yield* fill(side, rate, (t) => snap(hissing(own)) * (exp(-t / 0.004) + (t > 0.011 ? 1.3 * exp(-(t - 0.011) / 0.011) : 0)));
  }
  return even(sides);
}
// Hiss to go round and round, for the wind that rises.
function* hiss(rate) {
  const sides = [blank(rate, 2), blank(rate, 2)];
  for (const [k, side] of sides.entries()) {
    const own = dice(98 + k);
    yield* fill(side, rate, () => 0.8 * hissing(own));
  }
  return sides;
}
// How far everything else steps back for the kick: 1 is all the way.
function* pump(rate) {
  const out = blank(rate, 0.32);
  yield* fill(out, rate, (t) => ease(t / 0.005) * (1 - ease((t - 0.045) / 0.235)));
  return [out];
}
// The big room of the party.
function* hall(rate) {
  const sides = [blank(rate, 1.9), blank(rate, 1.9)];
  for (const [k, side] of sides.entries()) {
    const own = dice(120 + k);
    let y = 0, slow = 0, sum = 0;
    yield* fill(side, rate, (t) => {
      if (t < 0.021) return 0;
      const heard = 1 - exp(-TAU * (2100 + 7500 * exp(-t / 0.22)) / rate);
      y += (hissing(own) * exp(-(t - 0.021) / 0.27) * ease((t - 0.018) / 0.02) - y) * heard;
      slow += (y - slow) * (1 - exp(-TAU * 240 / rate));
      return y - slow;
    });
    for (const v of side) sum += v * v;
    for (let i = 0; i < side.length; i++) side[i] /= sqrt(sum);
  }
  return sides;
}
// ---- the band: what plays which notes, how loud, and through which part of the desk

// make(rate, take) works a sound out for each of notes, or of takes. A note in between is the nearest one played faster or
// slower. fine: it has something to say above 12 kHz. small: how much faster it is played than it was worked out.
const every = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, k) => from + k * step);
const BAND = {
  kick: { make: kick, bus: "kick", gain: 0.52, fine: true },
  pump: { make: pump, bus: "pump", gain: 1 },
  clap: { make: clap, bus: "drums", gain: 0.8, hall: 0.10, fine: true },
  bell: { make: (rate, take) => bells(rate, { take }), takes: [1, 2, 3], bus: "bells", gain: 0.24, fine: true },
  open: { make: (rate, take) => bells(rate, { take, long: true }), takes: [4, 5], bus: "bells", gain: 0.4, fine: true },
  bass: { make: (rate, note) => bass(rate, { note }), notes: every(28, 55, 3), bus: "bass", gain: 0.36 },
  long: { make: (rate, note) => bass(rate, { note, long: true }), notes: every(28, 55, 3), bus: "bass", gain: 0.36 },
  piano: { make: (rate, note) => piano(rate, { note }), notes: every(60, 82, 2), bus: "music", gain: 0.23, hall: 0.12, fine: true },
  clip: { make: (rate) => block(rate, { hz: 1060 }), bus: "drums", gain: 0.2 },
  clop: { make: (rate) => block(rate, { hz: 790 }), bus: "drums", gain: 0.24 },
  chop: { make: (rate, note) => ho(rate, { note, long: 0.16, small: 1.45 }), small: 1.45, notes: [62, 67, 69, 71, 74], bus: "voice", gain: 0.58, hall: 0.10, echo: 0.16 },
  hold: { make: (rate, note) => ho(rate, { note, long: 0.34, small: 1.45, fall: 0.97 }), small: 1.45, notes: [60, 62, 67, 71, 74], bus: "voice", gain: 0.58, hall: 0.14, echo: 0.22 },
  chip: { make: (rate, note) => ho(rate, { note, long: 0.085, small: 2.1 }), small: 2.1, notes: [71, 74, 78, 81], bus: "voice", gain: 0.4, hall: 0.12, echo: 0.24 },
  big: { make: (rate, note) => ho(rate, { note, long: 0.40, fall: 0.80 }), notes: [43, 47, 50], bus: "voice", gain: 0.95, hall: 0.16 },
  strings: { make: (rate, note) => strings(rate, { note }), notes: every(60, 81, 3), bus: "music", gain: 0.075, hall: 0.20 },
  snare: { make: (rate, take) => snare(rate, { take }), takes: [1, 2], bus: "drums", gain: 0.45, hall: 0.10, fine: true },
  crash: { make: crash, bus: "high", gain: 0.34, hall: 0.10, fine: true },
  boom: { make: boom, bus: "high", gain: 0.45 },
  breath: { make: breath, bus: "high", gain: 0.22, fine: true },
  hiss: { make: hiss, bus: "high", gain: 0.30, round: true, fine: true },
  hum: { make: hum, bus: "high", gain: 0.30, hz: 110, round: true },
  boink: { make: (rate, note) => spring(rate, { hz: hertz(note), hard: 0.9 }), notes: every(36, 60, 3), bus: "voice", gain: 0.62 },
  slap: { make: (rate, take) => slap(rate, { hard: 0.8, take }), takes: [1, 2, 3], bus: "drums", gain: 0.55 },
  ting: { make: (rate, take) => sleighBell(rate, { bell: take, hard: 0.6 }), takes: [0, 1], bus: "high", gain: 0.30, hall: 0.3, fine: true },
  chime: { make: (rate, note) => chime(rate, { hz: hertz(note) }), notes: every(79, 96, 3), bus: "music", gain: 0.11, hall: 0.3, echo: 0.2, fine: true },
  choir: { make: (rate, note) => ooh(rate, { note }), notes: [55, 59, 62, 66, 69], bus: "music", gain: 0.16, hall: 0.30 },
  whip: { make: whip, bus: "high", gain: 0.50, hall: 0.2, fine: true },
};

// ---- the score

const BPM = 123, BEAT = 60 / BPM, SWUNG = 0.12;
// How it goes, bar by bar. After "home" it goes on with the first groove, as if it had never stopped. The last three wait for
// the button: it climbs for as long as somebody holds it, there is a hush, and then the drop; or, after a mere tap, nothing.
const FORM = [["door", 4], ["groove", 4], ["build", 4], ["drop", 16], ["belly", 8], ["calm", 8], ["climb", 8], ["peak", 16], ["home", 8], ["hold", 8], ["hush", 1], ["tease", 1]];
const START = {};
const BARS = FORM.reduce((bar, [name, bars]) => (START[name] = bar) + bars, 0);
// The beats that it takes the button to be full.
const FULL = 16;

// A chord: the bass, and what the piano plays over it. The tune goes round these eight; the grooves stay on the last two.
const ROUND = [
  { low: 36, high: [64, 67, 71, 74] }, { low: 38, high: [66, 69, 71, 76] }, { low: 35, high: [69, 71, 74, 78] }, { low: 40, high: [67, 71, 74, 78] },
  { low: 36, high: [67, 71, 74, 79] }, { low: 36, high: [67, 69, 72, 75] }, { low: 38, high: [67, 71, 74, 79] }, { low: 38, high: [67, 69, 72, 76], late: [66, 69, 72, 75] },
];
const VAMP = [{ low: 40, high: [67, 71, 74, 78] }, { low: 33, high: [67, 71, 73, 78] }];
const higher = (chord, by) => ({ low: chord.low + by, high: chord.high.map((n) => n + by), late: chord.late?.map((n) => n + by) });

// The bass rolls between the kicks: step, semitones over the root or "next" for a step below the root to come, eighth or not.
const ROLLS = [
  [[2, 0], [3, 0], [6, 0], [7, 12], [10, 0, 1], [13, 7], [14, 0], [15, 12]],
  [[2, 0], [3, 0], [5, 12], [6, 0], [7, 7], [10, 0], [11, 0], [13, 10], [14, 0], [15, "next"]],
];
const STABS = [[0, 3, 6, 10, 13], [0, 3, 6, 9, 12, 14]];
// What he sings, in ho: step from the first of two bars, note, held or not.
const HOOK = [
  [[0, 62], [2, 62], [4, 67, 1], [8, 62], [10, 62], [12, 67, 1], [16, 69], [18, 69], [20, 71, 1], [23, 69], [24, 74, 1]],
  [[0, 62], [2, 62], [4, 67, 1], [8, 62], [10, 62], [12, 67, 1], [16, 63], [18, 63], [20, 62, 1], [23, 60], [24, 67, 1]],
];
const ANSWER = [[3, 74], [6, 78], [7, 78], [10, 76], [14, 74], [16, 71], [19, 74], [22, 71], [26, 78], [27, 76], [28, 74], [29, 71], [30, 74], [31, 78]];

function compose() {
  const bars = Array.from({ length: BARS }, () => []), random = dice(24);
  // a step that is not on an eighth comes a little late, which is what makes it swing
  const hit = (bar, step, name, gain = 1, more = {}) => {
    const s = 16 * bar + step, b = floor(s / 16), at = s - 16 * b;
    bars[b].push({ at: at + (at % 2 === 1 ? SWUNG : 0), name, gain, ...more });
  };
  const near = (much) => 1 + much * (2 * random.even() - 1);

  const kicks = (bar, steps = [0, 4, 8, 12], gain = 1) => steps.forEach((s) => {
    hit(bar, s, "kick", gain);
    hit(bar, s, "pump", gain);
  });
  const claps = (bar, steps = [4, 12], gain = 1) => steps.forEach((s) => hit(bar, s, "clap", gain));
  const jingle = (bar, gain = 1, shut = true) => {
    for (let s = 0; s < 16; s++) {
      if (s % 4 === 2) hit(bar, s, "open", gain * near(0.08), { pan: -0.12 });
      else if (shut) hit(bar, s, "bell", gain * (s % 4 === 0 ? 0.55 : s % 2 ? 0.75 : 0.9) * near(0.15), { pan: s % 2 ? 0.35 : -0.25 });
    }
  };
  const trot = (bar, gain = 1) => [0, 3, 4, 6, 8, 11, 12, 14].forEach((s, k) => hit(bar, s, k % 2 ? "clop" : "clip", gain * near(0.12), { pan: k % 2 ? 0.42 : 0.28 }));
  const roll = (bar, { low }, next, which, gain = 1) => ROLLS[which % 2].forEach(([s, over, held]) => {
    const note = over === "next" ? next.low + (next.low > low ? -1 : next.low < low ? 1 : -2) : low + over;
    hit(bar, s, held ? "long" : "bass", gain * (over === 12 ? 0.8 : 1) * near(0.05), { note });
  });
  const stabs = (bar, chord, next, which, gain = 1) => STABS[which % 2].forEach((s) => {
    const early = s >= 13, notes = early ? next.high : s >= 8 && chord.late ? chord.late : chord.high;
    notes.forEach((note, k) => hit(bar, s, "piano", gain * (s === 0 || s === 6 ? 1 : 0.8) * near(0.08), { note, pan: (k - 1.5) * 0.12 }));
    // the left hand
    if (s === 0 || s === 6) hit(bar, s, "piano", 0.8 * gain, { note: chord.low + 24, pan: -0.25 });
  });
  const pad = (bar, chord, gain = 1) => chord.high.forEach((note, k) => hit(bar, 0, "strings", gain, { note, pan: k % 2 ? 0.5 : -0.5 }));
  const sing = (bar, line, by, gain = 1) => line.forEach(([s, note, held]) => hit(bar, s, held ? "hold" : "chop", gain, { note: note + by, pan: s % 16 < 8 ? -0.08 : 0.08 }));
  const chips = (bar, by, gain = 1) => ANSWER.forEach(([s, note], k) => hit(bar, s, "chip", gain * near(0.1), { note: note + by, pan: k % 2 ? 0.45 : -0.45 }));
  const laughs = (bar, by) => [50, 47, 43].forEach((note, k) => hit(bar, 4 * k, "big", 1, { note: note + by }));
  // the last bar before something new
  const fill = (bar, by = 0) => {
    [8, 10, 11].forEach((s, k) => hit(bar, s, "snare", 0.5 + 0.15 * k));
    [[12, 50], [13, 50], [14, 45], [15, 38]].forEach(([s, note]) => hit(bar, s, "boink", 1, { note: note + by, pan: s % 2 ? 0.3 : -0.3 }));
  };
  const rush = (bar, each, gain, to = 16) => {
    for (let s = 0; s < to; s += each) hit(bar, s, "snare", gain * (s % 4 ? 0.75 : 1), { rate: 1 + 0.02 * s });
  };

  // from the house next door. A small speaker plays neither kick nor bass, so the piano is there from the first bar on
  for (let i = 0; i < 4; i++) {
    const bar = START.door + i, chord = VAMP[i % 2];
    kicks(bar);
    roll(bar, chord, VAMP[(i + 1) % 2], i);
    if (i > 0) jingle(bar, 0.8, i > 1);
    if (i > 1) claps(bar);
    stabs(bar, chord, VAMP[(i + 1) % 2], i, i > 1 ? 0.9 : 1.4);
  }
  // his chest hears it before he does: silent notes, for the dancer only
  [[4, 1], [6, -1], [8, 1], [9, -1], [10, 1], [11, -1], [12, 1], [13, -1], [14, 1], [15, -1]].forEach(([beat, side]) => hit(START.door, 4 * beat, "pop", 1, { side }));

  const vamp = (from, bars, { piano: played = 1, trots = 1 } = {}) => {
    for (let i = 0; i < bars; i++) {
      const bar = from + i, chord = VAMP[i % 2], next = VAMP[(i + 1) % 2];
      kicks(bar);
      claps(bar);
      jingle(bar);
      roll(bar, chord, next, i);
      if (trots) trot(bar);
      if (played) stabs(bar, chord, next, i, played);
    }
  };
  vamp(START.groove, 4);
  hit(START.groove, 0, "crash", 0.7);
  [[14, 74], [15, 78], [30, 71], [31, 74], [46, 74], [47, 78], [60, 71], [62, 74]].forEach(([s, note]) => hit(START.groove, s, "chip", 0.9, { note }));

  // the first time up: four bars
  for (let i = 0; i < 4; i++) {
    const bar = START.build + i, chord = VAMP[i % 2];
    if (i < 3) kicks(bar);
    if (i < 2) claps(bar);
    jingle(bar, 0.8 + 0.1 * i);
    if (i < 3) stabs(bar, chord, VAMP[(i + 1) % 2], i, 0.9);
    if (i < 2) roll(bar, chord, VAMP[(i + 1) % 2], i);
    if (i < 3) rush(bar, [4, 2, 1][i], 0.35 + 0.2 * i);
  }
  hit(START.build, 0, "hiss", 0.36, { lasts: 14, climbs: 3, swells: 2.4 });
  hit(START.build, 0, "hum", 0.35, { lasts: 14, climbs: 3, swells: 3 });
  hit(START.build + 3, 0, "breath");
  [0, 2, 4, 5, 6, 7].forEach((s) => hit(START.build + 3, s, "chop", 0.7 + 0.05 * s, { note: 62 + (s > 3 ? 5 : 0) }));
  [8, 9, 10, 11].forEach((s) => hit(START.build + 3, s, "chip", 1, { note: 74 }));
  hit(START.build + 3, 14, "big", 1, { note: 50 });

  // the drop, and once more a tone higher
  const drop = (from, by, more) => {
    hit(from, 0, "crash");
    hit(from, 0, "boom");
    for (let i = 0; i < 16; i++) {
      const bar = from + i, chord = higher(ROUND[i % 8], by), next = higher(ROUND[(i + 1) % 8], by), last = i % 8 === 7;
      kicks(bar, last ? [0, 4, 8] : undefined);
      claps(bar, last ? [4] : undefined);
      jingle(bar);
      trot(bar, 0.9);
      // where his belly claps while he bounces
      (last ? [2, 6] : [2, 6, 10, 14]).forEach((s) => hit(bar, s, "slap", 0.42 * near(0.1), { byItself: true }));
      roll(bar, chord, next, i);
      stabs(bar, chord, next, i);
      pad(bar, chord, more ? 1.3 : i < 8 ? 0.8 : 1.1);
      if (last) fill(bar, by);
      if (more || i >= 8) chord.high.slice(1).forEach((note, k) => [2 * k + 1, 2 * k + 7, 2 * k + 11].forEach((s) => hit(bar, s, "chime", more ? 1 : 0.7, { note: note + 12, pan: 0.5 - 0.5 * k })));
    }
    for (const half of [0, 8]) {
      sing(from + half, HOOK[0], by);
      chips(from + half + 2, by);
      sing(from + half + 4, HOOK[1], by);
      laughs(from + half + 6, by);
      if (half) hit(from + 8, 0, "crash", 0.8);
    }
  };
  drop(START.drop, 0, false);

  // his belly has a solo
  vamp(START.belly, 8, { piano: 0 });
  hit(START.belly, 0, "crash", 0.7);
  const SOLO = [[[0, 40], [3, 40], [6, 43], [8, 45], [11, 43], [14, 40]], [[2, 45], [3, 45], [6, 43], [10, 40], [12, 38], [14, 36]],
                [[0, 40], [3, 43], [6, 45], [7, 47], [8, 45], [11, 43], [14, 40]], [[0, 52], [2, 52], [4, 50], [6, 47], [8, 45], [10, 43], [12, 40]]];
  for (let i = 0; i < 8; i++) {
    SOLO[i % 4].filter(([s]) => i < 7 || s < 8).forEach(([s, note]) => hit(START.belly + i, s, "boink", 1, { note, pan: s % 4 ? 0.15 : -0.15 }));
    if (i % 2) hit(START.belly + i, 15, "slap", 0.8);
    if (i > 3) stabs(START.belly + i, VAMP[i % 2], VAMP[(i + 1) % 2], i, 0.55);
  }

  // the band stops, and his belly has the last word, a little late
  const last = bars[START.belly + 7];
  last.splice(0, last.length, ...last.filter(({ at }) => at < 8));
  hit(START.belly + 7, 8, "clap", 0.9);
  hit(START.belly + 7, 11.4, "boink", 1, { note: 38, pan: -0.15 });

  // everybody takes a breath
  hit(START.calm, 0, "crash", 0.8);
  hit(START.calm, 0, "boom", 0.6);
  for (let i = 0; i < 8; i++) {
    const bar = START.calm + i, chord = ROUND[i];
    pad(bar, chord, 1.7);
    chord.high.slice(0, 3).forEach((note, k) => hit(bar, 0, "choir", 1, { note: note - 12, pan: [-0.5, 0.05, 0.5][k] }));
    hit(bar, 0, "long", 0.8, { note: chord.low });
    [0, 1, 2, 3, 2, 1].forEach((k, n) => hit(bar, [0, 3, 6, 8, 11, 14][n], "chime", 1.1, { note: chord.high[k] + 12, pan: n % 2 ? 0.5 : -0.5 }));
    [2, 6, 10, 14].forEach((s) => hit(bar, s, "bell", 0.6 + 0.05 * i, { pan: -0.2 }));
    if (i > 3) stabs(bar, chord, ROUND[(i + 1) % 8], i, 0.45);
    if (i > 5) kicks(bar, [0, 8], 0.8);
  }

  // up, and up, and up
  for (let i = 0; i < 8; i++) {
    const bar = START.climb + i, chord = higher(ROUND[i % 4 + 4 * (i > 3)], i > 3 ? 2 : 0), next = higher(ROUND[(i + 1) % 8], i > 2 ? 2 : 0);
    if (i < 6) kicks(bar);
    if (i < 4) claps(bar);
    if (i < 7) jingle(bar, 0.7 + 0.07 * i);
    if (i < 7) stabs(bar, chord, next, i, 0.75 + 0.04 * i);
    if (i < 7) pad(bar, chord, 1);
    if (i < 4) roll(bar, chord, next, i);
    if (i < 7) rush(bar, [4, 4, 2, 2, 1, 1, 0.5][i], 0.3 + 0.11 * i);
  }
  hit(START.climb, 0, "hiss", 0.28, { lasts: 30, climbs: 4, swells: 3.5 });
  hit(START.climb, 0, "hum", 0.3, { lasts: 30, climbs: 4, swells: 4 });
  [0, 2, 4, 5, 6, 7].forEach((s) => hit(START.climb + 7, s, "chop", 1, { note: 64 + (s > 3 ? 5 : 0) }));
  hit(START.climb + 7, 11, "ting");
  hit(START.climb + 7, 15, "whip");
  drop(START.peak, 2, true);

  // and home
  vamp(START.home, 8, { piano: 0.8 });
  hit(START.home, 0, "crash", 0.8);

  // for as long as the button is held
  for (let i = 0; i < 8; i++) {
    const bar = START.hold + i, u = min(1, i / 3);
    if (i < 3) kicks(bar);
    jingle(bar, 0.8 + 0.3 * u);
    stabs(bar, VAMP[i % 2], VAMP[(i + 1) % 2], i, 0.6 + 0.3 * u);
    rush(bar, [4, 2, 1, 0.5][min(i, 3)], 0.35 + 0.35 * u);
    if (i > 2) for (let k = 0; k < 16; k += 2) hit(bar, k, "chip", 0.5, { note: 74, pan: k % 4 ? 0.4 : -0.4 });
  }
  hit(START.hold, 0, "hiss", 0.32, { lasts: FULL, climbs: 4, swells: 3 });
  hit(START.hold, 0, "hum", 0.32, { lasts: FULL, climbs: 4, swells: 3.6 });
  hit(START.hold + 4, 0, "hiss", 0.96, { lasts: 16, climbs: 1.3, swells: 1.2 });
  hit(START.hold + 4, 0, "hum", 1.1, { lasts: 16, climbs: 1.19, swells: 1.2, rate: 4 });
  hit(START.hush, 14, "ting");
  hit(START.tease, 0, "boink", 0.7, { note: 45, pan: -0.15 });
  hit(START.tease, 6, "ting", 0.8);
  [12, 13, 14, 15].forEach((s) => hit(START.tease, s, "snare", 0.3 + 0.06 * (s - 12)));
  for (const bar of bars) bar.sort((a, b) => a.at - b.at);
  return bars;
}

// ---- the desk

// Eight ways in: what comes to `pump` turns down the others by so much, and what they make goes on to the room.
const PUMPED = { bass: 0.92, music: 0.72, voice: 0.38, bells: 0.30, high: 0.55 };
const LOUD = 0.31, FADE_S = 0.10;
let desk = null;

function setDesk({ context, input }) {
  const node = (gain = 1) => new GainNode(context, { gain }), filter = (type, frequency, Q = 0.7, gain = 0) => new BiquadFilterNode(context, { type, frequency, Q, gain });
  const chain = (...nodes) => nodes.reduce((from, to) => (from.connect(to), to));
  const master = node(LOUD), low = filter("highpass", 28), lid = filter("lowpass", 20000), buses = {};
  // what is too loud is rounded off
  const curve = Float32Array.from({ length: 2049 }, (_, i) => tanh((i - 1024) / 1024 * 1.5) / tanh(1.5));
  const round = new WaveShaperNode(context, { curve });
  const loudness = node();
  chain(master, lid, low, loudness, round, input);
  const hallIn = node(), hallCut = filter("highpass", 260), hallNode = new ConvolverNode(context, { disableNormalization: true }), hallOut = node(0.9);
  chain(hallIn, hallCut, hallNode, hallOut, master);
  const echoIn = node(), late = new DelayNode(context, { maxDelayTime: 2, delayTime: 0.75 * BEAT }), again = node(0.42), thin = filter("bandpass", 1500, 0.5), echoOut = node(0.8);
  chain(echoIn, late, thin, echoOut, master);
  chain(thin, again, late);
  const pumped = node();
  for (const name of ["kick", "drums", "bells", "bass", "music", "voice", "high"]) {
    const way = node(), ducked = node(1);
    buses[name] = { in: way, out: ducked, ducked };
    if (PUMPED[name]) pumped.connect(node(-PUMPED[name])).connect(ducked.gain);
  }
  const { kick: k, drums, bells: b, bass: low4, music, voice: v, high } = buses, sweep = filter("lowpass", 18000, 0.9), thinner = filter("highpass", 20, 0.7);
  chain(k.in, k.out, master);
  chain(drums.in, filter("highpass", 120), drums.out, master);
  chain(b.in, filter("highpass", 2600), filter("highshelf", 9000, 0.7, 2), b.out, master);
  chain(low4.in, filter("peaking", 135, 0.7, 4.5), filter("peaking", 290, 0.9, -3), low4.out, master);
  chain(music.in, filter("highpass", 170), filter("peaking", 480, 0.8, -3.5), filter("highshelf", 2400, 0.7, 3), sweep, thinner, music.out, master);
  chain(v.in, filter("highpass", 90), filter("peaking", 3000, 0.8, 2.5), v.out, master);
  chain(high.in, filter("highpass", 30), high.out, master);
  desk = { context, master, knobs: { lid: lid.frequency, low: low.frequency, loud: loudness.gain, sweep: sweep.frequency, thin: thinner.frequency }, at: {}, buses, hallIn, hallNode, echoIn, late, pumped, ways: { ...Object.fromEntries(Object.entries(buses).map(([n, one]) => [n, one.in])), pump: pumped } };
  hangHall();
}

function hangHall() {
  const sides = made.get("hall"), rate = desk?.context.sampleRate;
  if (!desk || !(sides instanceof AudioBuffer)) return;
  if (sides.sampleRate === rate) {
    desk.hallNode.buffer = sides;
    return;
  }
  // a convolver only takes what has the card's own rate, and that is not known before the sound is on
  made.delete("hall");
  jobs.push({ key: "hall", rate, make: () => hall(rate) });
  if (!timer) toil();
}

// What still rings fades with the desk, for cut off in the middle of a note it would click.
function clearDesk() {
  if (!desk) return;
  const { context, master } = desk, last = [...voices];
  master.gain.setTargetAtTime(0, context.currentTime, FADE_S / 5);
  setTimeout(() => {
    for (const voice of last) silence(voice);
    master.disconnect();
  }, 1500 * FADE_S);
  voices.clear();
  unready = [];
  desk = null;
}

// ---- working the sounds out, a little at a time

const FINE = 48000, DULL = 24000, SLICE_MS = 4, REST_MS = 7;
const made = new Map(), jobs = [];
let timer = 0;

const keyOf = (name, version) => `${name} ${version}`;
// The versions of its sound that a note can be played with; none if it is only to be seen.
function versionsFor({ name, note }) {
  const { notes, takes = [1] } = BAND[name] ?? { takes: [] };
  return notes ? [nearest(notes, note)] : takes;
}
const isReady = (event) => versionsFor(event).every((version) => made.has(keyOf(event.name, version)));

function bufferOf(rate, sides) {
  const buffer = new AudioBuffer({ length: sides[0].length, sampleRate: rate, numberOfChannels: sides.length });
  sides.forEach((side, k) => buffer.copyToChannel(side, k));
  return buffer;
}

// Everything that the score asks for, in the order in which it does.
function listJobs(bars) {
  jobs.length = 0;
  const wanted = new Set();
  const want = (key, make, rate) => {
    if (wanted.has(key) || made.has(key)) return;
    wanted.add(key);
    jobs.push({ key, rate, make });
  };
  for (const bar of bars) {
    for (const event of bar) {
      const one = BAND[event.name], rate = one?.fine ? FINE : DULL;
      for (const version of versionsFor(event)) want(keyOf(event.name, version), () => one.make(rate, version), rate * (one.small ?? 1));
    }
    if (bar === bars[1]) want("hall", () => hall(FINE), FINE);
  }
}

const nearest = (notes, note) => notes.reduce((best, n) => (abs(n - note) < abs(best - note) ? n : best));

function work(until) {
  while (jobs.length && performance.now() < until) {
    const job = jobs[0], { done, value } = (job.steps ??= job.make()).next();
    if (!done) continue;
    made.set(job.key, bufferOf(job.rate, Array.isArray(value) ? value : [value]));
    jobs.shift();
    if (job.key === "hall") hangHall();
  }
}

// Only while somebody hears it, for it costs pictures.
function toil() {
  work(performance.now() + SLICE_MS);
  timer = desk && jobs.length ? setTimeout(toil, REST_MS) : 0;
}

// ---- the player

// How far ahead the notes are handed to the sound card, which starts them on the very sample: seconds. A page that stands
// still for less than that is not heard.
const AHEAD = 0.9, SOON = 0.004, LATE_S = 0.02;
// Seconds from the start to the first beat, and the most that it waits for its sounds.
const COME_S = 0.4, WAIT_S = 2;
const voices = new Set();
// The song so far: from such a time of clock.js on it is so many beats from the start. due: what comes next. blows: what is to
// be seen of it. unready: notes whose sound is not worked out yet. back and lands: where it goes on after a mere tap on the
// button, and after a hush.
let score = null, song = [], due = null, blows = [], unready = [], back = 0, lands = 0, takes = 0;

const beatAt = (t) => {
  const part = song.findLast(({ at }) => at <= t) ?? song[0];
  return part.beat + (t - part.at) / BEAT;
};
// When it gets to a beat of its latest part.
const timeOf = (beat) => song.at(-1).at + (beat - song.at(-1).beat) * BEAT;

// Goes on with another bar, or in the middle of one, at that time. waits: until when it may wait for the sounds of that bar.
function goTo(bar, at, waits = 0) {
  song = [...song.slice(-7), { at, beat: 4 * bar }];
  due = { bar: floor(bar), index: 0, step: ceil(16 * bar), waits };
}

// Where it goes on when that is not simply with the next bar.
const leads = (bar) => (bar === START.hold ? START.groove : bar === START.hush + 1 ? lands : bar === BARS ? back : null);

function schedule() {
  if (desk && now() < due.waits && !score[due.bar].every(isReady)) {
    song.at(-1).at = now() + COME_S;
    return;
  }
  due.waits = 0;
  // it may be there before they are due
  for (const { event, at } of unready.splice(0)) if (at > now()) sound(event, at);
  const until = now() + AHEAD;
  for (;;) {
    const event = score[due.bar][due.index], at = timeOf(4 * due.bar + (event ? event.at / 4 : 4));
    turnKnobs(min(at, until));
    if (at > until) return;
    due.index++;
    if (!event) {
      due.bar++;
      due.index = 0;
      const next = leads(due.bar);
      if (next !== null) goTo(next, at);
    } else if (at > now() - LATE_S) {
      if (desk && BAND[event.name]) sound(event, at);
      if (STRUCK[event.name]) blows.push({ at, event, bar: due.bar });
    }
  }
}

// From that time on, none of what was to come, and what rings is taken off quickly.
function cut(at) {
  blows = blows.filter((blow) => blow.at < at);
  unready = unready.filter((one) => one.at < at);
  turns = turns.filter((one) => one.at < at);
  if (!desk) return;
  desk.at = {};
  for (const param of Object.values(desk.knobs)) param.cancelScheduledValues(inRealTime(at));
  for (const voice of [...voices]) {
    if (voice.at > at - SOON) silence(voice);
    else {
      voice.over = true;
      voice.level.gain.cancelScheduledValues(inRealTime(at)).setTargetAtTime(0, inRealTime(at), 0.03);
      voice.source.stop(inRealTime(at) + 0.25);
    }
  }
}

function sound(event, at) {
  const one = BAND[event.name], versions = versionsFor(event), version = versions.length > 1 ? versions[takes++ % versions.length] : versions[0];
  const buffer = made.get(keyOf(event.name, version)), { context, ways, hallIn, echoIn } = desk;
  if (!buffer) return void unready.push({ event, at });
  const rate = (event.rate ?? 1) * (one.notes ? 2 ** ((event.note - version) / 12) : 1);
  const level = new GainNode(context, { gain: one.gain * event.gain }), place = event.pan ? new StereoPannerNode(context, { pan: event.pan }) : level;
  if (event.pan) level.connect(place);
  place.connect(ways[one.bus]);
  const sends = [[one.hall, hallIn], [one.echo, echoIn]].filter(([much]) => much).map(([gain, to]) => {
    const send = new GainNode(context, { gain });
    place.connect(send).connect(to);
    return send;
  });
  const voice = { at, rate, level, nodes: [place, ...sends], source: null, buffer, round: one.round, name: event.name, lasts: (event.lasts ?? 0) * BEAT, climbs: event.climbs ?? 1, swells: event.swells ?? 1, loud: one.gain * event.gain };
  voices.add(voice);
  begin(voice);
}

function begin(voice) {
  const { context } = desk, start = max(inRealTime(voice.at), context.currentTime), source = new AudioBufferSourceNode(context, { buffer: voice.buffer, loop: Boolean(voice.round) });
  if (voice.source) {
    voice.source.onended = null;
    voice.source.stop();
    voice.source.disconnect();
  }
  voice.source = source;
  source.playbackRate.value = voice.rate * speed();
  source.connect(voice.level);
  source.start(start);
  if (voice.lasts) climb(voice);
  source.onended = () => drop(voice);
}

// A siren goes up and gets louder from its first moment to its last.
function climb({ at, lasts, rate, climbs, swells, loud, source, level }) {
  const from = max(at, now()), u = min(1, (from - at) / lasts), start = inRealTime(from), end = inRealTime(at + lasts);
  source.playbackRate.cancelScheduledValues(0).setValueAtTime(rate * climbs ** u * speed(), start).exponentialRampToValueAtTime(rate * climbs * speed(), end);
  level.gain.cancelScheduledValues(0).setValueAtTime(loud * swells ** u, start).exponentialRampToValueAtTime(loud * swells, end);
  source.stop(end);
}

function drop(voice) {
  voices.delete(voice);
  voice.level.disconnect();
  for (const node of voice.nodes) node.disconnect();
}

function silence(voice) {
  voice.source.onended = null;
  voice.source.stop();
  drop(voice);
}

// Slow motion: what sounds goes at the new pace, what is yet to come starts when it is due now.
function keepPace(pace) {
  if (!desk) return;
  const { context } = desk;
  for (const voice of voices) {
    if (voice.over) continue;
    if (inRealTime(voice.at) >= context.currentTime + SOON) begin(voice);
    else if (voice.lasts) climb(voice);
    else voice.source.playbackRate.setTargetAtTime(voice.rate * pace, context.currentTime, 0.01);
  }
  for (const param of Object.values(desk.knobs)) param.cancelScheduledValues(context.currentTime);
  for (const one of turns) turnKnob(one);
}

// ---- the hands on the knobs

// By the bar: what is above `lid` is taken off everything and what is under `low`, and `loud` is how loud it is, so that a
// drop has somewhere to come from. sweep and thin are the lid and the low of the chords alone.
const OPENED = 19000, KNOBS = {
  lid: [[0, 650], [2, 1100], [3.6, 2200], [3.95, OPENED]],
  low: [[10, 28], [11.4, 170], [11.93, 28], [START.climb + 4, 28], [START.climb + 6.9, 240], [START.climb + 7.6, 28], [START.hold, 28], [START.hold + 4, 260], [START.hush, 260], [START.hush + 0.3, 28]],
  loud: [[0, 0.95], [3.9, 0.95], [4, 0.80], [START.build, 0.82], [START.drop - 0.6, 0.66], [START.drop, 1], [START.belly, 0.86], [START.calm, 1], [START.climb, 0.92], [START.peak - 0.4, 0.68], [START.peak, 1.06], [START.home, 0.86], [START.hold, 0.80], [START.hold + 4, 0.64], [START.hush, 0.8], [START.tease, 0.9]],
  sweep: [[4, 700], [8, 3200], [11.9, 9000], [12, OPENED], [START.belly, 2500], [START.calm, 1500], [START.calm + 7, 7000], [START.climb, 2200], [START.climb + 7, 15000], [START.peak, OPENED], [START.home, 9000], [START.home + 7, 700], [START.hold, 1200], [START.hold + 4, 9000], [START.hush, OPENED]],
  thin: [[START.climb, 20], [START.climb + 7, 420], [START.peak - 0.07, 20]],
};
const KNOB_S = 0.045;
let turns = [];

function knobAt(points, bar) {
  const k = points.findIndex(([at]) => at > bar);
  if (k <= 0) return points.at(k)[1];
  const [[from, a], [to, b]] = [points[k - 1], points[k]];
  return a * (b / a) ** ((bar - from) / (to - from));
}

function turnKnob({ at, name, value }) {
  desk.knobs[name].setTargetAtTime(value, max(inRealTime(at), desk.context.currentTime), KNOB_S / speed());
}

// On every sixteenth up to that time.
function turnKnobs(until) {
  if (!desk) return;
  for (;; due.step++) {
    const at = timeOf(due.step / 4);
    if (at >= until) return;
    turns = turns.filter((one) => one.at > now());
    for (const [name, points] of Object.entries(KNOBS)) {
      const value = knobAt(points, due.step / 16);
      if (desk.at[name] === value) continue;
      const one = { at, name, value: (desk.at[name] = value) };
      turns.push(one);
      turnKnob(one);
    }
  }
}

// ---- where the song is

// The part of the song at a time of clock.js: its name, the beats since its first one, and which part goes before it.
function placeAt(t) {
  const beat = max(0, beatAt(t)), k = FORM.findLastIndex(([name]) => 4 * START[name] <= beat), [name] = FORM[k];
  return { beat, name, b: beat - 4 * START[name], before: name === "groove" && song.length > 1 ? HOME : FORM[k - 1] };
}
const HOME = FORM.find(([name]) => name === "home");

// ---- the dance

// All of it goes by the song's own beats, so it cannot drift.
const wave = (b, beats, at = 0) => cos(TAU * (b - at) / beats);
// From 0 to 1 at `from`, and back at `to`.
const during = (b, from, to, come = 0.35, go = 0.6) => ease((b - from) / come) * (1 - ease((b - to) / go));
// A quick one that dies away, such as a hop.
const jolt = (b, at, lasts) => (b < at ? 0 : ((b - at) / lasts) * exp(1 - (b - at) / lasts));

// Weight from foot to foot, and a nod. In the grooves he dips on the beat, and his belly comes down half a beat later. At a
// drop he is up on the beat and so deep in between that his belly claps, all by itself, on the off-beat. More sway and less
// lean than this folds the skin in the crook of his arms.
function step2(b, to, much = 1, { deep = 0.025, late = 0.06 } = {}) {
  const side = wave(b, 2), on = 0.5 + 0.5 * wave(b, 1);
  to.sway += 0.035 * much * side;
  to.lean += 0.050 * much * side;
  to.rise -= deep * much * (0.5 + 0.5 * wave(b, 1, late));
  to.nod += 0.17 * much * (on - 0.35);
  to.cock += 0.11 * much * wave(b, 2, 0.12);
  to.turn += 0.05 * much * wave(b, 4, 0.5);
}
const CLAPS = { deep: 0.034, late: 0.56 };

function shake(b, to, much) {
  to.shimmy += 0.13 * much * wave(b, 0.5);
  to.bow += 0.05 * much;
}

// Down into his knees, his hat over his eyes, and he trembles more and more: u goes from 0 to 1.
function crouch(b, to, u, still = 0) {
  const tremble = (1 - still) * u * u;
  to.rise -= 0.040 * ease(u);
  to.bow += 0.02 * ease(u);
  to.nod += 0.16 * u;
  to.shimmy += 0.080 * tremble * wave(b, u > 0.6 ? 0.25 : 0.5);
  to.hatTip += 0.32 * ease((u - 0.3) / 0.7);
}

// In the hush before a drop, which comes at 0, he has a look at us from under his hat.
function peek(b, to) {
  const looks = during(b, -1.25, -0.55, 0.15, 0.2);
  to.look += 0.25 * looks;
  to.nod -= 0.22 * looks;
}

function hop(b, to, much = 1) {
  to.rise += 0.085 * much * jolt(b, 0, 0.16);
  to.hatRise += 0.085 * much * jolt(b, 0.05, 0.30);
  // it comes down askew, and one jerk of his head puts it right
  to.hatTilt += much * (0.35 * jolt(b, 0.1, 0.35) + 0.20 * during(b, 0.8, 7.4, 0.4, 0.15));
  to.cock -= 0.22 * much * jolt(b, 7.25, 0.18);
}

const DANCE = {
  // he hears it, his chest hears it, and there is no helping it
  door(b, to) {
    const ear = during(b, 1.5, 4.2), down = during(b, 5.0, 6.6), other = during(b, 7.0, 8.4), us = during(b, 9.2, 11.2), going = ease((b - 10) / 6);
    to.look += 0.42 * ear + 0.20 * down - 0.22 * other;
    to.cock += 0.20 * ear;
    to.nod += 0.26 * down + 0.26 * other - 0.06 * us;
    to.tilt += 0.05 * us;
    to.rise += 0.012 * during(b, 9.6, 10.2, 0.3, 0.4);
    step2(b, to, 0.75 * going * going);
  },
  groove(b, to) {
    step2(b, to);
    to.look += 0.32 * during(b, 8, 10) - 0.32 * during(b, 12, 14);
  },
  build(b, to, long = 16) {
    const u = min(1, b / (long - 2)), still = ease((b - long + 2.05) / 0.12);
    step2(b, to, (1 - u) * (1 - still));
    crouch(b, to, u, still);
    peek(b - long, to);
  },
  drop(b, to, wild = 1) {
    const k = floor(b / 4) % 8, c = b % 32, laughs = during(c, 23.9, 26.9, 0.15, 0.4), fill = during(c, 28, 31.8, 0.2, 0.2), free = 1 - laughs;
    const shakes = k === 0 || k === 1 || k === 4 ? during(c, 4 * k + 0.4, 4 * k + 3.6) : 0;
    hop(b, to);
    step2(b, to, free * (1 - 0.6 * fill) * (1 - 0.4 * shakes), { ...CLAPS, deep: CLAPS.deep / (1 - 0.4 * shakes) });
    shake(b, to, wild * shakes);
    to.turn += 0.13 * wild * free * (k === 2 || k === 3 ? wave(b, 4) : k === 5 ? wave(b, 2) : 0);
    to.look += 0.30 * free * (k === 2 || k === 3 ? wave(b, 4, 0.2) : 0);
    // ho, ho, ho: his face to the sky
    to.nod -= laughs * (0.18 - 0.12 * (0.5 + 0.5 * wave(b, 1, 0.1)));
    to.bow -= 0.09 * laughs;
    // and then he looks at what his chest does
    to.nod += 0.24 * fill;
    to.bow -= 0.07 * fill;
  },
  belly(b, to) {
    const seen = during(b, 1, 10), proud = during(b, 12, 28.5, 1, 0.5), late = during(b, 30.6, 32, 0.12, 0.5);
    step2(b, to, 0.45 * (1 - ease((b - 28.5) / 0.4)));
    to.nod += 0.24 * seen - 0.10 * proud + 0.26 * late;
    to.bow -= 0.10 * proud;
    to.look += 0.22 * during(b, 14, 17) - 0.22 * during(b, 18, 21);
    to.cock += 0.10 * seen * wave(b, 8);
  },
  calm(b, to) {
    to.sway += 0.050 * wave(b, 8, 1);
    to.lean += 0.030 * wave(b, 8, 1.3);
    to.tilt -= 0.05 * wave(b, 8, 1.2);
    to.cock += 0.16 * wave(b, 8, 1.8);
    to.rise -= 0.012 * (0.5 + 0.5 * wave(b, 4));
    // his mirror ball! It hangs to the right of him
    const gazes = during(b, 3, 12, 2, 3);
    to.look -= 0.34 * gazes - 0.12 * (1 - gazes) * wave(b, 16, 3);
    to.nod -= 0.16 * gazes + 0.12 * during(b, 19, 27, 2, 3);
  },
  climb(b, to) {
    DANCE.build(b, to, 32);
    shake(b, to, 0.5 * during(b, 8, 24, 6, 3));
  },
  peak(b, to) {
    DANCE.drop(b, to, 1.2);
  },
  // puffed, for all of two bars
  home(b, to) {
    const puffed = during(b, 1, 9, 1.5, 3);
    step2(b, to, 1 - 0.75 * puffed);
    to.bow += (0.04 + 0.03 * wave(b, 2)) * puffed;
    to.rise -= (0.022 + 0.014 * wave(b, 2)) * puffed;
    to.nod += 0.22 * puffed;
    to.look += 0.3 * during(b, 20, 22) - 0.3 * during(b, 26, 28);
  },
  hold(b, to) {
    const u = min(1, b / FULL);
    step2(b, to, 1 - ease(b / 3));
    crouch(b, to, 0.25 + 0.75 * u);
    to.shimmy += 0.05 * ease((b - FULL) / 4) * wave(b, 0.25);
  },
  hush(b, to) {
    crouch(b, to, 1, 1);
    peek(b - 4, to);
  },
  // was that all?
  tease(b, to) {
    const asks = during(b, 0.6, 2.8, 0.2, 0.3);
    to.cock += 0.26 * asks;
    to.nod -= 0.05 * asks;
    to.rise += 0.008 * asks;
    to.hatTilt += 0.18 * asks;
  },
};
// So many beats from one part to the next; a drop comes at once.
const TURNS = { groove: 1, build: 2, belly: 1, calm: 3, climb: 4, home: 2 };
const NONE = Object.fromEntries(Object.keys(POSES).map((name) => [name, 0])), other = { ...NONE };
const calmly = matchMedia("(prefers-reduced-motion: reduce)");

function dance(t, to) {
  const { name, b, before } = placeAt(t), turned = before && TURNS[name] ? ease(b / TURNS[name]) : 1;
  DANCE[name](b, to);
  if (turned < 1) {
    Object.assign(other, NONE);
    DANCE[before[0]](4 * before[1] + b, other);
    for (const part in other) to[part] = turned * to[part] + (1 - turned) * other[part];
  }
  if (calmly.matches) for (const part in to) to[part] *= part === "shimmy" || part === "hatRise" ? 0 : 0.35;
}

// What is heard is seen as well: some notes strike him where they sound.
const STRUCK = {
  boink({ note, pan }, bar) {
    if (bar < START.belly || bar >= START.calm) return [[pan > 0 ? "pec_L" : "pec_R", 0.95]];
    return [[note > 44 ? "belly_high" : "belly_low", 0.75], [pan > 0 ? "flank_L" : "flank_R", 0.5]];
  },
  big: () => [["belly_high", 0.85], ["belly_low", 0.95], ["pec_L", 0.35], ["pec_R", 0.35]],
  slap: ({ byItself }) => (byItself ? [] : [["belly_low", 0.7]]),
  pop: ({ side }) => [[side > 0 ? "pec_L" : "pec_R", 0.85]],
  crash: () => [["bobble", 0.9]],
  ting: () => [["bell_L", 0.5]],
};
// Seconds that a blow is ahead of its note, so that he moves as it is heard, and how far ahead they are ordered.
const EARLY = 0.03, SIGHT = 0.16;

function strikes(dt) {
  const until = now() + SIGHT + dt;
  while (blows.length && blows[0].at - EARLY < until) {
    const { at, event, bar } = blows.shift();
    for (const [spot, much] of STRUCK[event.name](event, bar)) strike(BY, spot, calmly.matches ? 0.5 * much : much, { at: at - EARLY });
  }
}

// ---- the lights, and the mirror ball

// Of each part: how much of the studio's light is left on him and on the room, how bright the fairy lights are and how
// much they chase, how strong the two beams are and how strong the mirror ball.
const LIGHT = {
  door: [0.85, 0.75, 1.1, 0.2, 0, 0], groove: [0.42, 0.40, 1.5, 0.8, 0.95, 0.30], build: [0.30, 0.28, 1.2, 0.9, 0.75, 0.2], drop: [0.34, 0.42, 1.9, 1, 1.25, 0.65],
  belly: [0.40, 0.25, 1.0, 0.6, 0.55, 0.15], calm: [0.24, 0.22, 1.2, 0.4, 0.45, 1.1], climb: [0.28, 0.28, 1.3, 0.8, 0.8, 0.4], peak: [0.36, 0.45, 1.9, 1, 1.35, 0.9],
  home: [0.45, 0.42, 1.5, 0.7, 0.8, 0.3], hold: [0.26, 0.24, 1.2, 1, 0.9, 0.3], hush: [0.16, 0.14, 0.6, 0, 0.12, 0.25], tease: [0.75, 0.6, 1, 0, 0.1, 0],
};
const SUDDEN = new Set(["drop", "peak", "hush", "tease"]);
const PALETTE = [["#ff2f7d", "#1fb6ff"], ["#ff9a2e", "#7a4dff"], ["#ff3b30", "#22d08a"], ["#ff4fd0", "#2ad4ff"]].map((pair) => pair.map((color) => new THREE.Color(color)));
// The ball: its size, how fast it turns, radians a second, and how many rows of little mirrors it has.
const BALL = 0.078, SPIN = 0.32, ROWS = 17;
// silent: he came in without music, and all there is of a party before the first groove is its light.
let beams = [], dots = null, ball = null, haze = null, shown = "", lift = null, silent = false;

// A globe of flat little mirrors with a dark joint between them, no two quite in line.
function mirrors() {
  const places = [], ways = [], corners = [], random = dice(5), at = (up, round, r) => [r * cos(up) * sin(round), r * sin(up), r * cos(up) * cos(round)];
  for (let row = 0; row < ROWS; row++) {
    const low = Math.PI * (row / ROWS - 0.5), high = low + Math.PI / ROWS, middle = (low + high) / 2, count = max(3, Math.round(2 * ROWS * cos(middle)));
    for (let k = 0; k < count; k++) {
      const from = TAU * k / count, to = TAU * (k + 1) / count, gapUp = 0.07 * (high - low), gap = 0.07 * (to - from);
      const four = [[low + gapUp, from + gap], [low + gapUp, to - gap], [high - gapUp, to - gap], [high - gapUp, from + gap]].map(([up, round]) => at(up, round, BALL));
      const way = at(middle + 0.10 * random.bell(), (from + to) / 2 + 0.10 * random.bell(), 1), first = places.length / 3;
      for (const place of four) {
        places.push(...place);
        ways.push(...way);
      }
      corners.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(ways, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(places.length / 3 * 2), 2));
  return geometry.setIndex(corners);
}

let shot = null, rem = 16;
function makeBall({ studio }) {
  const own = new THREE.Group(), glass = new THREE.Mesh(mirrors()), core = new THREE.Mesh(new THREE.SphereGeometry(0.965 * BALL, 40, 24));
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.10 * BALL, 0.16 * BALL, 0.20 * BALL, 16)), cable = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 1.6, 6));
  toyMaterial(glass, "metal", { tint: [0.93, 0.95, 1.0], rough: 0.13 });
  toyMaterial(core, "glossy", { tint: [0.02, 0.02, 0.025], rough: 0.5 });
  toyMaterial(cap, "metal", { tint: [0.75, 0.74, 0.72], rough: 0.35 });
  toyMaterial(cable, "metal", { tint: [0.35, 0.34, 0.33], rough: 0.4 });
  cap.position.y = 1.02 * BALL;
  cable.position.y = BALL + 0.8;
  own.add(new THREE.Group().add(glass, core), cap, cable);
  shot = studio.camera;
  rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return (ball = own);
}

// The window at him, metres: how far it reaches to either side, its top and its bottom; how far off the camera is; and how
// many pixels a metre has. See stage.js.
function edges({ fov, fit: [across, tall] }) {
  const { side, top, metre } = home, half = max(tall / 2, across / 2 * innerHeight / innerWidth);
  return { side, top, bottom: top - innerHeight / metre, far: half / tan(fov * TAU / 720), metre };
}

// It hangs beside his hat, or on a phone, where the name of the page and its offers have that corner, under those, beside
// his glasses; and it is out of the window while `up` is 1.
function placeBall({ side, top, far, metre }, up) {
  const deep = 1 + 0.32 / far, left = min(0.50, side - 1.35 * BALL), crowded = innerWidth / 2 - (left + BALL) * metre < 13.5 * rem;
  ball.position.set(-deep * left, deep * (top - (crowded ? 9.8 * rem / metre + BALL : 0.30) + 0.8 * up), -0.22);
}

// The spots on the wall behind him, out of focus, and the two beams in the haze of the party.
function makeHaze() {
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(6, 4), new THREE.ShaderMaterial({
    uniforms: { uBall: { value: new THREE.Vector3() }, uTurn: { value: 0 }, uSpots: { value: new THREE.Vector3() }, uFrom: { value: [new THREE.Vector3(), new THREE.Vector3()] },
                uWay: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uColor: { value: [new THREE.Vector3(), new THREE.Vector3()] } },
    vertexShader: "varying vec3 vAt; void main() { vec4 at = modelMatrix * vec4(position, 1.0); vAt = at.xyz; gl_Position = projectionMatrix * viewMatrix * at; }",
    fragmentShader: HAZE, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
  }));
  sheet.position.set(0, 0, -0.6);
  sheet.renderOrder = 0.4;
  haze = sheet.material.uniforms;
  return sheet;
}
const HAZE = `
uniform vec3 uBall, uSpots, uFrom[2], uWay[2], uColor[2];
uniform float uTurn;
varying vec3 vAt;
void main() {
  // the wall is a good way behind him
  vec3 l = normalize(vec3(vAt.xy, -1.7) - uBall), light = vec3(0.0);
  float up = asin(l.y) * 6.0, row = floor(up) + 0.5, round = max(floor(6.28318 * cos(row / 6.0) * 6.0), 1.0);
  float along = (atan(l.x, l.z) + uTurn) * round / 6.28318 + 0.37 * row, one = mod(floor(along), round);
  float spot = 1.0 - smoothstep(0.17, 0.30, length(vec2(fract(along) - 0.5, up - row)));
  vec3 tint = mix(vec3(1.0, 0.93, 0.82), mod(one + 3.0 * row, 3.0) < 1.0 ? uColor[0] : uColor[1], 0.55);
  light += uSpots * tint * spot * (0.55 + 0.45 * fract(sin(one * 12.9 + row * 78.2) * 437.5));
  for (int i = 0; i < 2; i++) {
    vec2 from = vAt.xy - uFrom[i].xy, way = normalize(uWay[i].xy);
    float far = max(dot(from, way), 0.0), off = abs(from.x * way.y - from.y * way.x) / (0.03 + uWay[i].z * far);
    light += uColor[i] * (0.17 * exp(-2.2 * off * off) * smoothstep(0.0, 0.12, far) / (0.55 + 1.6 * far));
  }
  gl_FragColor = vec4(light, 1.0);
}`;

// ---- the confetti

// Strips of foil from two cannons below the window, one on either side. The air stops them after DRAG a second, and they
// come down like leaves. All of a piece's way follows from the time since the bang.
const FOIL = [[1, 0.70, 0.27], [1, 0.70, 0.27], [0.93, 0.93, 0.95], [0.86, 0.07, 0.06], [0.10, 0.45, 0.20]], DRAG = 3.1, FLIGHT_S = 6.5;
let foil = [];

// Half the size of a piece, how much farther its plane reaches for its blurred edge, and how far it is curled over its width
// and its length, as slopes at the edge: the light runs over it as it turns.
const WIDE = 0.0065, LONG = 0.012, EDGE = 0.008, CURL = [0.55, 0.35];

function makeFoil(count, near, random) {
  const geometry = new THREE.BufferGeometry(), between = (a, b) => a + (b - a) * random.even();
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [x * (WIDE + EDGE), y * (LONG + EDGE)]);
  // it shines on both sides
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([1, -1].flatMap(() => corners.flatMap(([x, y]) => [x, y, 0])), 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute([1, -1].flatMap((side) => corners.flatMap(([x, y]) => [side * CURL[0] * x / WIDE, side * CURL[1] * y / LONG, side])), 3));
  geometry.setAttribute("color", new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count }, (_, i) => FOIL[i % FOIL.length]).flat()), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
  const mesh = new THREE.InstancedMesh(geometry, undefined, count);
  blur(toyMaterial(mesh, "metal", { rough: 0.24 }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  const pieces = Array.from({ length: count }, (_, i) => ({
    side: i % 2 ? 1 : -1, across: between(0.3, 2.9), up: between(3.4, 7.4), at: near ? between(0.34, 0.72) : between(-0.5, -0.24), sinks: between(0.42, 0.8), swings: between(0.02, 0.07),
    quick: between(2.4, 4.4), phase: between(0, TAU), spins: between(5, 11), axis: new THREE.Vector3(random.bell(), random.bell(), random.bell()).normalize(),
  }));
  foil.push({ mesh, pieces });
  return mesh;
}

// The edge of a piece is as soft as the lens makes everything that far before or behind what is sharp, and never sharper than
// a pixel: see lens of stage.js. A piece seen from the side is spread as wide, and so it is faint.
function blur(foiled) {
  Object.assign(foiled.uniforms, { uLens: lens, uPixel: pixel });
  foiled.vertexShader = foiled.vertexShader.replace("void main() {", `uniform vec2 uLens;
uniform float uPixel;
varying vec4 vPiece;
void main() {
  vec3 middle = (modelMatrix * instanceMatrix[3]).xyz;
  float soft = max(uLens.y * abs(middle.z - uLens.x) / (cameraPosition.z - uLens.x), 1.5 * uPixel);
  float seen = abs(dot(normalize(cameraPosition - middle), instanceMatrix[2].xyz));
  vPiece = vec4(position.xy, soft, min(${(2 * WIDE).toFixed(4)} * seen / soft, 1.0));`);
  foiled.fragmentShader = foiled.fragmentShader.replace("void main() {", "varying vec4 vPiece;\nvoid main() {").replace(/}\s*$/, `
  vec2 inside = clamp((vec2(${WIDE}, ${LONG}) - abs(vPiece.xy)) / vPiece.z + 0.5, 0.0, 1.0);
  gl_FragColor.a = inside.x * inside.y * vPiece.w;
}`);
  Object.assign(foiled, { transparent: true, depthWrite: false });
}

const at = new THREE.Vector3(), turn = new THREE.Quaternion(), full = new THREE.Vector3(1, 1, 1), matrix = new THREE.Matrix4();
function throwFoil(since, { side, bottom }) {
  for (const { mesh, pieces } of foil) {
    mesh.visible = since < FLIGHT_S;
    if (!mesh.visible) continue;
    const shot = (1 - exp(-DRAG * since)) / DRAG, falls = since - shot, loose = ease(since / 0.8);
    pieces.forEach((one, i) => {
      const swing = one.quick * since + one.phase;
      at.set(one.side * (side + 0.12 - one.across * shot) + one.swings * loose * sin(swing), bottom - 0.05 + one.up * shot - one.sinks * falls + 0.3 * one.swings * loose * cos(2 * swing), one.at);
      mesh.setMatrixAt(i, matrix.compose(at, turn.setFromAxisAngle(one.axis, one.spins * since + one.phase), full));
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
}

// How far the two beams have swung, and how far down they have come for the solo of his belly, 0 to 1.
const swings = [0, 0];
let low = 0;

function lightUp(dt, { beat, name, b }) {
  const like = silent && name === "door" ? "groove" : name, [him, room, fairy, chase, beam, spots] = LIGHT[like], quiet = calmly.matches;
  if (like !== shown) {
    houseLight(BY, { him, room: [0.85 * room, 0.85 * room, 1.25 * room], fairy }, SUDDEN.has(like) ? 0.12 : 1.2);
    // it comes down while everybody waits for the drop, and stays
    if (like !== "door") lift.to(0, 2.6);
    shown = like;
  }
  chaseLights(BY, quiet ? 0.25 * chase : chase, beat);
  // one flash to a beat, two a second: never faster
  const t = frame.to, near = 1 - exp(-dt / 0.10), pulse = quiet ? 0.9 : 0.72 + 0.42 * exp(-3 * (beat % 1)), palette = PALETTE[floor(beat / 32) % PALETTE.length], slowly = quiet ? 0.25 : 1;
  low += ((name === "belly" ? 1 : 0) - low) * (1 - exp(-dt / 0.5));
  const solo = (usual, then) => usual + (then - usual) * low;
  beams.forEach((light, k) => {
    const s = k ? -1 : 1, swing = (swings[k] += (wave(slowly * beat, 8, 2 * k) - swings[k]) * near), slow = -wave(slowly * beat, 16, 3 * k);
    // from his belly, where they are when a drop comes, up to his face, and never under his belt. While his belly has the
    // solo they come from as low as it is and stay on it, narrower, so that nothing falls on his shorts
    light.at.set(s * (1.45 + 0.45 * swing), solo(0.35 + 0.25 * slow, -0.10 + 0.08 * slow), 1.7);
    light.to.set(-s * solo(0.20, 0.06) * swing, solo(0.12 + 0.10 * slow, -0.06), 0.05);
    light.wide = solo(0.19, 0.15);
    light.color.lerp(palette[k], near);
    light.power += (beam * pulse - light.power) * near;
  });
  lift.step(dt);
  const turned = SPIN * slowly * t, window = edges(shot);
  placeBall(window, lift.at);
  ball.children[0].rotation.y = turned;
  // at the higher drop there is another bang half way
  throwFoil(name === "drop" ? b * BEAT : name === "peak" ? (b % 32) * BEAT : FLIGHT_S, window);
  if (dots) {
    dots.power += (spots - dots.power) * (1 - exp(-dt / 0.4));
    dots.turn = turned;
  }
  if (!haze) return;
  haze.uBall.value.copy(ball.position);
  haze.uTurn.value = turned;
  haze.uSpots.value.setScalar(0.34 * (dots?.power ?? spots) * (1 - lift.at));
  beams.forEach(({ color, power }, k) => {
    const s = k ? -1 : 1;
    haze.uFrom.value[k].set(s * (window.side + 0.05), window.top + 0.10, 0);
    haze.uWay.value[k].set(-s * (0.55 + 0.42 * swings[k]), -1, 0).normalize().z = 0.16;
    haze.uColor.value[k].set(color.r, color.g, color.b).multiplyScalar(power);
  });
}

// ---- the button: hold it and everything climbs, let it go and it all comes down

// A press that is over within so many beats is a mere tap. After a longer one there is a hush of at least HUSH_S seconds, up to
// the next beat. Whoever lets go before the button is half full gets the first drop, and otherwise the higher one.
const TAP = 1.5, HUSH_S = 0.42;
// held: since when it is held.
let button = null, held = null;

// The first beat after a time of clock.js, or the first of so many parts of one.
const nextBeat = (t, parts = 1) => t + (ceil(parts * beatAt(t)) / parts - beatAt(t)) * BEAT;

function hold(on) {
  const t = now();
  if (on) {
    const at = nextBeat(t + 0.05), bar = floor(beatAt(at) / 4) + 1;
    // pressed again before the last press is dealt with, it goes on from where that one found it
    if (bar <= START.hold) back = bar === START.hold ? START.groove : bar;
    held = at;
    lands = START.peak;
    cut(at);
    goTo(START.hold, at);
  } else if (held !== null) {
    const beats = (t - held) / BEAT, tap = beats < TAP, from = tap ? nextBeat(max(t, held) + 0.05) : t + 0.03, at = nextBeat(t + HUSH_S);
    held = null;
    // it has come down by itself already
    if (beats > 4 * (START.hush - START.hold)) return;
    if (beats < FULL / 2) lands = START.drop;
    cut(from);
    goTo(tap ? START.tease : START.hush + 1 - (at - from) / BEAT / 4, from);
  }
}

// ---- what he has to say

// Once each: in which part, at which beat, and whether only while the sound is off.
const LINES = [
  ["door", 9.3, "Ah. That is my tune."], ["groove", 5, "A silent disco. How modern.", true], ["belly", 1, "And on bass, my belly."],
  ["home", 3, "One more. Only one more."], ["tease", 0.8, "That was a tap. Hold it."],
];
let unsaid = [], line = null, offer = null;

function speak({ name, b }) {
  const k = unsaid.findIndex(([part, at, , silent]) => part === name && b >= at && b < at + 2 && !(silent && desk));
  if (k >= 0) line = caption(unsaid.splice(k, 1)[0][2], { who: "Santa" });
}

// ---- on and off

// How loud the page's own boinks and slaps are while he dances, and while a visitor is at it or he laughs; and how loud the
// music is meanwhile.
const DANCING = 0.22, PLAYED_WITH = 0.85, UNDER_LAUGH = 0.5, LAUGH_S = 1.9;
let ends = [], things = [], ducked = 1, under = 1, laughs = -Infinity;

export async function start(stage) {
  score = compose();
  listJobs(score);
  [song, blows, turns, held, shown, lift, unsaid, laughs] = [[], [], [], null, "", new Glide(1), [...LINES], -Infinity];
  // the first two bars are for those who hear them: without the sound hardly anything happens there
  silent = !mixer(BY);
  goTo(START.door + (silent ? 2 : 0), now() + COME_S, now() + WAIT_S);
  ends = [onPace(keepPace), onSound((on) => {
    clearDesk();
    offer?.drop();
    if (!on) return;
    setDesk(mixer(BY));
    if (!timer) toil();
    // it was going on in silence, and is heard from here
    const t = now();
    cut(t);
    if (t > song.at(-1).at) goTo(beatAt(t) / 4, t);
  })];
  bareHead(BY, stage);
  beams = [partyLight(BY), partyLight(BY)].filter(Boolean);
  dots = partyLight(BY);
  if (dots) {
    dots.at.set(-0.9, 1.6, 1.9);
    dots.to.set(0, 0.22, 0);
    dots.color.set("#fff1d6");
    // its spots fade out at his belt
    Object.assign(dots, { dots: 14, wide: 0.26 });
  }
  pose(BY, dance);
  button = holdButton({ label: "Hold for the drop", icon: "boogie", key: "d", onHold: hold });
  dock(BY, button);
  if (!desk) {
    offerSound();
    offer = chip("Turn up the music", () => document.getElementById("sound")?.click(), 9, "boogie");
  }
  const random = dice(7), mine = (things = [[makeBall(stage), addBehind]]);
  if (!LITE) things.push([makeHaze(), addBehind]);
  if (!calmly.matches) things.push([makeFoil(LITE ? 40 : 80, false, random), addBehind], [makeFoil(LITE ? 50 : 100, true, random), addFront]);
  // they come in when the graphics card is ready for them
  await Promise.all(mine.map(([thing]) => stage.prepare(thing)));
  for (const [thing, add] of mine) {
    const away = add(BY, thing);
    // turned off meanwhile
    if (things !== mine) away();
  }
}

export function update(dt) {
  // as it is seen and heard, which is a little later than it is handed to the sound card
  const place = placeAt(frame.to);
  schedule();
  strikes(dt);
  lightUp(dt, place);
  speak(place);
  button.fill = place.name === "hold" ? min(1, place.b / FULL) : place.name === "hush" ? 1 : 0;
  const laughing = now() < laughs + LAUGH_S, own = laughing || handsOff() < 1.5 ? PLAYED_WITH : DANCING, loud = laughing ? UNDER_LAUGH : 1;
  if (own !== ducked) duck(BY, (ducked = own), 0.15);
  if (loud !== under) channel(BY, (under = loud), laughing ? 0.08 : 0.6);
}

export function laugh() {
  laughs = now();
}

// Whoever plays on him plays with the band: he sings a little ho to it, in tune, on the next sixteenth, and a higher one the
// harder it was.
const TUNED = [67, 71, 74, 76, 79, 81];
let sung = 0;
export function boink(hard, _, counts) {
  if (!counts || !desk) return;
  const at = nextBeat(now() + 0.03, 4), { name } = placeAt(at);
  if (at - sung < 0.01) return;
  sung = at;
  sound({ name: "chip", note: TUNED[min(5, floor(6 * hard))] + (name === "peak" ? 2 : 0), gain: 1.4, pan: takes % 2 ? 0.2 : -0.2 }, at);
}

// The page's own sounds come back slowly, for his bells still ring from the last hop.
function giveBack() {
  duck(BY, null, 1.5);
  ducked = 1;
}

// While the replay shows, the band waits with its lights off, and it comes in again on the first beat of a bar.
export function pause() {
  button.hold(false);
  cut(now());
  giveBack();
  back = floor(beatAt(now()) / 4) + 1;
  if (back >= START.hold) back = START.groove;
  pose(BY, null, 0.3);
  houseLight(BY, null, 0.3);
  chaseLights(BY, 0);
  for (const light of [...beams, dots]) if (light) light.power = 0;
  for (const [thing] of things) thing.visible = false;
}

export function resume() {
  goTo(back, now() + 0.35);
  pose(BY, dance);
  // which has the lights come up again
  shown = "";
  for (const [thing] of things) thing.visible = true;
}

export function stop() {
  for (const end of ends) end();
  clearTimeout(timer);
  clearDesk();
  giveBack();
  line?.drop();
  offer?.drop();
  [ends, things, beams, foil, dots, ball, haze, button, line, offer, under] = [[], [], [], [], null, null, null, null, null, null, 1];
}
