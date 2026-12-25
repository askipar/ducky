// What one hears of the globe: its heavy foot on the table, a fingernail on the glass, water sloshing, his sneeze, and the music box
// in the base. It plays the first lines of "Mon beau sapin" (an old German tune), runs down as the snow settles, and stops one note
// short.
//
//   const box = new Box(by)
//   box.wind(at, lasts)     plays from then on, for about so many seconds; gives the time at which the last note would be due
//   box.last(at)            that last note
//   box.stop()
//   box.update(now)         once a picture
//   sneeze sounds "ah", "aah" and "tchoum", and "clonk", "tink" and "slosh", are for play() of sound.js
import { addSound, play } from "../../sound.js";
import { band, dice, fill, level, TAU, wander } from "../../signal.js";
import { voice } from "../../voice.js";

const { exp, sin, min, max } = Math;

// Adds bars that ring: [hz, how loud, seconds to fade to a third], struck at `at`.
function ringing(out, rate, parts, at = 0, gain = 1) {
  const first = Math.round(at * rate);
  for (const [hz, loud, lasts] of parts) {
    const slow = exp(-1 / (lasts * rate)), end = min(out.length, first + Math.round(7 * lasts * rate));
    let much = gain * loud;
    for (let i = max(0, first), turn = 0; i < end; i++, turn += TAU * hz / rate, much *= slow) out[i] += much * sin(turn);
  }
}
const samples = (rate, seconds) => new Float32Array(Math.round(rate * seconds));

// Four kilos of glass, water and brass on a wooden table; the edge of the foot lands first.
function* clonk(rate) {
  const out = samples(rate, 0.9), random = dice(31), knock = band(rate, 260, 340), click = band(rate, 2600, 2600);
  yield* fill(out, rate, (t) => {
    const a = random.even() * 2 - 1, second = t > 0.043 ? exp(-(t - 0.043) / 0.012) : 0;
    return 2.6 * knock(a * (exp(-t / 0.016) + 0.6 * second)) + 0.35 * click(a * (exp(-t / 0.002) + 0.5 * second));
  });
  for (const [at, gain] of [[0, 1], [0.043, 0.55]]) {
    ringing(out, rate, [[84, 0.9, 0.090], [147, 0.7, 0.060], [231, 0.35, 0.045]], at, gain);
    ringing(out, rate, [[742, 0.20, 0.110], [1386, 0.13, 0.085], [2230, 0.07, 0.055], [3170, 0.035, 0.16], [4710, 0.022, 0.12]], at + 0.001, gain);
    yield;
  }
  return level(out, 0.95);
}

// A ball full of water rings short and dull.
function* tink(rate, { take = 1 } = {}) {
  const out = samples(rate, 0.5), random = dice(70 + take), nail = band(rate, 5200, 5000), off = 1 + 0.012 * random.bell();
  yield* fill(out, rate, (t) => 0.8 * nail((random.even() * 2 - 1) * exp(-t / 0.0016)));
  ringing(out, rate, [[1870 * off, 0.6, 0.075], [3040 * off, 0.42, 0.055], [4480 * off, 0.25, 0.036], [6120 * off, 0.12, 0.022]]);
  return level(out, 0.8);
}

// Water thrown from one side to the other, with the bubble gulping after it.
function* slosh(rate, { take = 1 } = {}) {
  const long = 0.62, out = samples(rate, long + 0.25), random = dice(410 + take), low = band(rate, 380, 420), high = band(rate, 1500, 1500), uneven = wander(random, 34, long + 0.3);
  yield* fill(out, rate, (t) => {
    const a = random.even() * 2 - 1, shape = t < long ? sin(Math.PI * t / long) ** 1.6 : 0;
    return shape * (0.7 + 0.5 * uneven(t)) * (1.5 * low(a) + 0.5 * high(a) * (t / long));
  });
  for (let k = 0; k < 7; k++) {
    // a bubble's note rises as it comes up
    const at = 0.10 + 0.55 * random.even(), hz = 380 + 620 * random.even(), lasts = 0.012 + 0.020 * random.even(), first = Math.round(at * rate);
    for (let i = 0, turn = 0; i < 5 * lasts * rate && first + i < out.length; i++) {
      const t = i / rate;
      turn += TAU * hz * (1 + 5 * t) / rate;
      out[first + i] += 0.28 * exp(-t / lasts) * min(1, t / 0.002) * sin(turn);
    }
    yield;
  }
  return level(out, 0.7);
}

const AH = [
  [{ at: 0.01, breath: 0.16, long: 0.26, hard: 0.55, soft: 0.8, pitch: [[0, 118], [1, 152]], mouth: [[0, "uh"], [1, "ah"]] }],
  [{ at: 0.01, breath: 0.24, long: 0.42, hard: 0.7, soft: 0.8, pitch: [[0, 140], [1, 214]], mouth: [[0, "ah"], [1, "ah"]] }],
];
const CHOUM = [{ at: 0.115, breath: 0, long: 0.52, hard: 1.2, pitch: [[0, 176], [0.15, 168], [1, 82]], mouth: [[0, "oo"], [0.45, "oo"], [0.7, "mm"], [1, "mm"]] }];
function* tchoum(rate) {
  const out = yield* voice(rate, CHOUM, 1), random = dice(88), hiss = band(rate, 2900, 2600), air = band(rate, 5600, 4500);
  yield* fill(out, rate, (t, i) => {
    const a = random.even() * 2 - 1, burst = min(1, t / 0.004) * exp(-max(0, t - 0.055) / 0.032);
    return 0.9 * out[i] + burst * (1.5 * hiss(a) + 0.7 * air(a));
  });
  return level(out, 0.98);
}

addSound("clonk", { make: clonk, fine: true });
addSound("tink", { make: tink, takes: [{ take: 1 }, { take: 2 }], fine: true });
addSound("slosh", { make: slosh, takes: [{ take: 1 }, { take: 2 }, { take: 3 }] });
addSound("ah", { make: (rate) => voice(rate, AH[0], 1) });
addSound("aah", { make: (rate) => voice(rate, AH[1], 1) });
addSound("tchoum", { make: tchoum, fine: true });
export const SOUNDS = ["clonk", "slosh", "tink", "brr", "mmm", "phew", "ooh", "oof", "snow", "chime", "ah", "aah", "tchoum"];

// The tune: beats since its first bar and half tones over the C of 1046.5 Hz. The last note is kept back.
const LINE = [[-1, 0], [0, 5], [0.75, 5], [1, 5], [2, 7], [3, 9], [3.75, 9], [4, 9], [5.5, 9], [6, 7], [6.5, 9], [7, 10], [8, 4], [9, 7]];
const CHORDS = [[0, -7], [1, -3], [2, 0], [3, -7], [4, -3], [5, 0], [6, -5], [7, -2], [8, 0], [9, -7]];
const LONG = 12, LAST = LONG + 10, TONIC = 5;
const TUNE = [0, LONG].flatMap((from) => [...LINE.map(([b, n]) => [from + b, n, 0.30]), ...CHORDS.map(([b, n]) => [from + b, n, 0.10])]).concat([[10, TONIC, 0.30], [10, -7, 0.10]])
  .filter(([b]) => b < LAST).sort((a, b) => a[0] - b[0]);
// How much slower it goes at its end than at its beginning; how far ahead notes are given to the sound card, seconds.
const TIRES = 2.5, AHEAD = 0.25;

const hz = (n, k = 0) => 1046.5 * 2 ** (n / 12 + 0.0025 * Math.sin(12.9 * n + 3 * k));

export class Box {
  constructor(by) {
    Object.assign(this, { by, notes: [], random: dice(12) });
  }

  wind(at, lasts) {
    // beats take longer and longer: when beat b comes, as a share of the whole
    const spent = (b) => { const u = (b + 1) / (LAST + 1); return u * (1 + (TIRES - 1) / 2 * u * u) / (1 + (TIRES - 1) / 2); };
    this.notes = TUNE.map(([b, n, gain]) => ({ at: at + lasts * spent(b) + 0.006 * this.random.bell(), n, gain: gain * (1 - 0.35 * spent(b)) }));
    return at + lasts;
  }

  last(at) {
    for (const [n, gain] of [[TONIC, 0.42], [TONIC - 12, 0.19], [TONIC + 12, 0.08]]) play("chime", { by: this.by, hz: hz(n), gain, at });
  }

  stop() { this.notes = []; }

  update(now) {
    while (this.notes.length && this.notes[0].at < now + AHEAD) {
      const { at, n, gain } = this.notes.shift();
      if (at > now - 0.05) play("chime", { by: this.by, hz: hz(n, 1), gain, at });
    }
  }
}
