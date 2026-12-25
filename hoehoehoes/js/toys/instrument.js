// Play him: he is the instrument. Chest, belly, sides and thighs are rubber drums that hold their pitch, his cheeks pop, there
// is a sleigh bell for every note, and he can sing "ho" on any of them. The keyboard in the strip, the computer's letters and
// taps on him play him; each note moves the flesh that makes it, harder the louder it is.
//
//   A W S E D F T G Y H U J K O L P ; ' ]   the keyboard, black keys in the row above, as on a piano
//   Z X C V B N M , . /                     belly, thighs, sides, shoulders and cheeks
//   Shift                                   louder
//
// Left to himself he plays the start of "Shave and a haircut" and waits for the visitor to add the two notes that it lacks.
// When somebody plays the first notes of a carol he offers to go on with it: carols.js reads `asked`.
//
// carols.js plays on the same band: tone() sounds a note of it and hit() moves him, both exact to the clock.
import * as THREE from "../../vendor/three/build/three.module.js";
import { now } from "../clock.js";
import { offerSound } from "../hud.js";
import { borrowHands, under } from "../input.js";
import { laugh, strike, whereIs } from "../physics.js";
import { pose } from "../poses.js";
import { band, dice, ease, fill, level, TAU } from "../signal.js";
import { addSound, channel, duck, mixer, onSound, play, prepare } from "../sound.js";
import { onScreen } from "../stage.js";
import { turnOn } from "../toys.js";
import { voice } from "../voice.js";
import { bareHead } from "./barehead.js";
import { caption, chip, dock } from "./tray.js";

const { ceil, cos, exp, floor, max, min, sin } = Math;
const BY = "instrument";
// All that belongs to one time of being on: see start().
const state = {};

// ---- the sounds of the band

// Rubber: seconds until it is down to a third; how much too high it starts, for a hundredth of a second; where its hollow
// sounds when it is shut and how much higher when it is open, low and high; how often a second it opens and shuts, how bright
// that is, and how loud the slap on the skin.
const RUBBER = {
  chest: { lasts: 0.17, drop: 0.30, low: [240, 330], high: [860, 1500], wobble: 5.9, bright: 1.15, tap: 0.5 },
  belly: { lasts: 0.27, drop: 0.45, low: [215, 250], high: [560, 1150], wobble: 4.6, bright: 0.95, tap: 0.3 },
  side: { lasts: 0.105, drop: 0.22, low: [420, 160], high: [1250, 500], wobble: 7.5, bright: 0.6, tap: 0.6 },
};
const BLOCK = 32;

// The boink of waves.js goes up and down with its wobble, which is no good for a tune. Here the pitch stays, as the sum of its
// harmonics, and only the hollow opens and shuts, which is what says "oing".
function* rubber(rate, { hz, of }) {
  const { lasts, drop, low, high, wobble, bright, tap } = RUBBER[of], size = (hz / 130) ** 0.2;
  const out = new Float32Array(ceil(rate * 4.4 * lasts)), random = dice(hz), skin = band(rate, 1500, 1500);
  const count = max(2, min(30, floor(0.44 * rate / (hz * (1 + drop))))), loud = new Float32Array(count), step = new Float32Array(count);
  let turn = 0;
  yield* fill(out, rate, (t, i) => {
    if (i % BLOCK === 0) {
      const u = t + BLOCK / rate, swing = exp(-u / 0.4) * (0.5 + 0.5 * cos(TAU * wobble * (u + 0.3 * u * u) - 0.5)), open = ease(u / 0.13) * (0.4 + 0.6 * swing);
      const one = size * (low[0] + low[1] * open), two = size * (high[0] + high[1] * open), near = 0.32 * hz + 40, wide = 0.42 * hz + 90;
      const long = exp(-u / lasts) * (1 - ease((u / lasts - 3.5) / 0.8)), short = exp(-1.25 * u / lasts);
      for (let n = 0; n < count; n++) {
        const f = (n + 1) * hz, a = (f - one) / near, b = (f - two) / wide, own = [0.60, 0.16][n] ?? 0;
        step[n] = (long * (own + 0.85 / (1 + a * a) / (n + 1) ** 0.3) + short * bright * 0.8 / (1 + b * b) ** 1.5 - loud[n]) / BLOCK;
      }
    }
    turn += TAU * hz * (1 + drop * exp(-t / 0.011)) / rate;
    // the sine of each multiple of an angle follows from the two before it
    const twice = 2 * cos(turn);
    let before = 0, here = sin(turn), sum = 0;
    for (let n = 0; n < count; n++) {
      loud[n] += step[n];
      sum += loud[n] * here;
      [before, here] = [here, twice * here - before];
    }
    return sum * ease(t / 0.0022) + tap * skin((random.even() * 2 - 1) * exp(-t / 0.0035));
  });
  return level(out, 0.95);
}

// A finger out of a cheek: the hollow closes up to its pitch and rings there for a moment.
function* cheek(rate, { hz }) {
  const out = new Float32Array(ceil(rate * 0.24)), random = dice(7), lips = band(rate, 2 * hz, 2 * hz);
  let turn = 0;
  yield* fill(out, rate, (t) => {
    turn += TAU * hz * (1 - 0.48 * exp(-t / 0.0075)) / rate;
    const ring = (sin(turn) + 0.22 * sin(2 * turn) + 0.06 * sin(3 * turn)) * exp(-t / 0.046) * ease(t / 0.0015);
    return ring + 0.5 * lips((random.even() * 2 - 1) * exp(-t / 0.0022));
  });
  return level(out, 0.9);
}

// Adds a struck thing's own tones, each [hz, how loud, seconds until it is down to a third].
function strikeBell(out, rate, at, gain, tones) {
  const from = Math.round(at * rate);
  for (const [hz, loud, lasts] of tones) {
    if (hz > 0.45 * rate) continue;
    const r = exp(-1 / (lasts * rate)), b = 2 * r * cos(TAU * hz / rate), c = r * r, end = min(out.length, from + ceil(7 * lasts * rate));
    let before = 0, y = gain * loud * sin(TAU * hz / rate);
    for (let i = from; i < end; i++) {
      out[i] += y;
      [before, y] = [y, b * y - c * before];
    }
  }
}

// A sleigh bell with a note of its own. The ball in it goes on knocking for a moment, and each knock wakes the crowd of uneven
// tones that a sheet with a cross cut in it has.
function* bell(rate, { hz }) {
  const lasts = 0.52 * (1046.5 / hz) ** 0.45, out = new Float32Array(ceil(rate * min(2.2, 4.6 * lasts))), own = dice(Math.round(hz));
  const note = [[hz, 1, lasts], [1.0013 * hz, 0.4, 0.9 * lasts], [2 * hz, 0.20, 0.45 * lasts], [2.756 * hz, 0.20, 0.25 * lasts], [5.404 * hz, 0.10, 0.10 * lasts]];
  strikeBell(out, rate, 0, 1, note);
  yield;
  for (let k = 0, at = 0, gain = 0.34; k < 5; k++) {
    strikeBell(out, rate, at, gain, Array.from({ length: 9 }, (_, j) => [3300 * (1 + 0.95 * (j + own.even()) / 9), 0.2 + own.even(), 0.030 + 0.075 * own.even()]));
    if (k) strikeBell(out, rate, at, 0.35 * gain, note);
    at += 0.050 * (0.75 + 0.5 * own.even());
    gain *= 0.62 + 0.16 * own.even();
    yield;
  }
  return level(out, 0.9);
}

// A laugh comes out a little under the note it is given, a hum does not. The "h" is short, for he answers to keys.
const SHARP = 1.012;
const ho = (rate, { hz }) => voice(rate, [{
  at: 0.005, breath: 0.012, long: 0.30, hard: 1, pitch: [[0, 0.97 * SHARP * hz], [0.12, SHARP * hz], [1, SHARP * hz]], mouth: [[0, "aw"], [0.4, "o"], [1, "oo"]],
}]);
const oo = (rate, { hz }) => voice(rate, [{
  at: 0.005, breath: 0.012, long: 1.7, hard: 0.8, soft: 0.25, pitch: [[0, 0.985 * hz], [0.05, hz], [1, hz]], mouth: [[0, "oo"], [0.25, "o"], [1, "oo"]],
}]);

// Each is made at a few pitches, as numbers of the piano's keys with middle C at 60, and those in between are played from the
// nearest. late: seconds from the start of the sound to the start of the note.
const VOICES = {
  chest: { make: (rate, { hz }) => rubber(rate, { hz, of: "chest" }), at: [48, 52, 56, 60, 64, 68, 72, 76] },
  belly: { make: (rate, { hz }) => rubber(rate, { hz, of: "belly" }), at: [36, 40, 44, 48, 52] },
  side: { make: (rate, { hz }) => rubber(rate, { hz, of: "side" }), at: [47, 52, 57, 62, 67] },
  cheek: { make: cheek, at: [60, 67, 74, 81] },
  bell: { make: bell, at: [72, 77, 82, 87, 92, 97], fine: true },
  ho: { make: ho, at: [43, 47, 51, 55, 59, 63], late: 0.038 },
  oo: { make: oo, at: [43, 47, 50, 53, 57], late: 0.035 },
};
export const hertz = (note) => 440 * 2 ** ((note - 69) / 12);
for (const [name, { make, at, fine }] of Object.entries(VOICES)) addSound(`band_${name}`, { make, fine, takes: at.map((note) => ({ hz: hertz(note) })) });

// What is heard instead for as long as one is not made yet: sounds of the page that have a pitch and are made in no time.
const STANDS_IN = { chest: "boink", belly: "boink", side: "boink", cheek: "pop", bell: "chime", ho: "ho", oo: "ho" };
export const readyBand = (...names) => prepare(...names.map((name) => STANDS_IN[name]), ...names.map((name) => `band_${name}`));
function standIn(name, how) {
  // all of them are to be there before the first of the voices, which takes far longer: play() has what it lacks made next
  const own = STANDS_IN[name];
  for (const other of new Set(Object.values(STANDS_IN))) if (other !== own) play(other, { gain: 0 });
  return play(own, how);
}
// True once all of these can be heard. One that cannot goes to the head of those that are being made.
export const isReady = (by, ...names) => names.every((name) => VOICES[name].at.every((_, take) => play(`band_${name}`, { by, gain: 0, take })));

// Sounds a note of one of VOICES for the toy `by`, so that it starts at `at`.
export function tone(by, name, note, { at = now(), gain = 0.5, pan = 0 } = {}) {
  const { at: made, late = 0 } = VOICES[name];
  let take = 0;
  made.forEach((one, k) => { if (Math.abs(one - note) < Math.abs(made[take] - note)) take = k; });
  return play(`band_${name}`, { by, at: at - late, gain, pan, take, rate: hertz(note) / hertz(made[take]) }) ?? standIn(name, { by, at, gain, pan, hz: hertz(note) });
}

// For people who asked their device for less motion everything he does is smaller: his flesh by the first, he himself by the second.
export const calm = matchMedia("(prefers-reduced-motion: reduce)");
const GENTLY = 0.55, STIFFLY = 0.35;

// Moves him so that he is fastest at `at`, which is when a blow is felt.
const SWING_S = 0.05;
export function hit(by, spot, hard, at = now(), more = {}) {
  strike(by, spot, calm.matches ? GENTLY * hard : hard, { ...more, at: at - SWING_S });
}

// ---- what is played by touching him

// For each spot its sound, its note, how hard it is hit at full strength, and which way his head and shoulders go with it.
// Together they are C major without F and B, so that whoever drums on him cannot play a wrong note.
export const SPOTS = {
  belly_low: { voice: "belly", note: 43, hard: 1.5 }, belly_high: { voice: "belly", note: 48, hard: 1.5 },
  thigh_R: { voice: "chest", note: 50, hard: 1.6, side: -1 }, thigh_L: { voice: "chest", note: 52, hard: 1.6, side: 1 },
  flank_R: { voice: "chest", note: 55, hard: 2.1, side: -1 }, flank_L: { voice: "chest", note: 57, hard: 2.1, side: 1 },
  shoulder_R: { voice: "chest", note: 60, hard: 2.2, side: -1 }, shoulder_L: { voice: "chest", note: 62, hard: 2.2, side: 1 },
  pec_R: { voice: "chest", note: 64, hard: 1.5, side: -1 }, pec_L: { voice: "chest", note: 67, hard: 1.5, side: 1 },
  cheek_R: { voice: "cheek", note: 72, hard: 1.8, side: -1 }, cheek_L: { voice: "cheek", note: 76, hard: 1.8, side: 1 },
  bell_R: { voice: "bell", note: 84, hard: 1.2, side: -1 }, bell_L: { voice: "bell", note: 88, hard: 1.2, side: 1 },
  beard: { voice: "ho", note: 48, hard: 1.1 },
};
// What else gives way with a spot, a little.
const WITH = { thigh_R: "flank_R", thigh_L: "flank_L", shoulder_R: "pec_R", shoulder_L: "pec_L", cheek_R: "beard", cheek_L: "beard", bell_R: "pec_R", bell_L: "pec_L", beard: "belly_low" };
const GAIN = { chest: 0.55, belly: 0.62, side: 0.4, cheek: 0.42, bell: 0.26, ho: 0.6 };
// How near the bells a finger has to be to ring one, metres.
const BELL_NEAR = 0.032;
// Below the belt, which is further back than the belly over it, only the thighs are drums. The front of the shorts, this far to
// either side, is not to be played.
const BELT = { y: -0.41, z: 0.22 }, FRONT = 0.11;

const place = new THREE.Vector3();
// The spot that a place on him at rest belongs to, or null if there is none.
export function spotAt([x, y, z]) {
  if (y < BELT.y && z < BELT.z) return Math.abs(x) < FRONT ? null : x < 0 ? "thigh_R" : "thigh_L";
  let best = null, least = Infinity;
  for (const spot of Object.keys(SPOTS)) {
    whereIs(spot, place);
    const far = Math.hypot(place.x - x, place.y - y);
    if (spot.startsWith("bell_") ? far < BELL_NEAR : far < least) [best, least] = [spot, spot.startsWith("bell_") ? 0 : far];
  }
  return best;
}

// ---- what is said

// Whether something, and what hops so many pixels above it, is in front of the shorts, which reach from the belt to the hem.
const SHORTS = [new THREE.Vector3(-0.29, -0.45, 0.2), new THREE.Vector3(0.29, -0.62, 0.2)];
export function overShorts({ left, right, top, bottom }, leap = 0) {
  const [from, to] = SHORTS.map((corner) => onScreen(corner, new THREE.Vector2()));
  return left < to.x && right > from.x && top - leap < to.y && bottom > from.y;
}

// Says something in the page's caption, but nothing is ever written on the shorts. Gives where it stands, too.
export function subtitle(text, seconds) {
  const { drop } = caption(text, { seconds }), shown = document.getElementById("caption"), box = shown.getBoundingClientRect();
  if (overShorts(box)) {
    drop();
    shown.hidden = true;
  }
  return { drop, box };
}

// ---- how he holds himself, and what he is about to do

// Each note gives his head and shoulders a push, and they come back like weights on springs: how quick, how soon they are still.
const SPRINGS = { nod: [9, 0.55], tilt: [7, 0.5], sway: [5, 0.6] };
const POSES = ["nod", "tilt", "sway", "look", "cock", "rise", "bow", "shimmy", "turn", "hatRise", "hatTilt", "hatTip"];
const GO_S = 0.11, STILL = 0.002;
// How loud the page's own boinks and bells are while he is played, and while he laughs, which is to be heard over everything;
// and how long he does.
const PLAYED = 0.25, LAUGHING = 0.85, LAUGH_S = 1.9;

// He himself, for the toy `by`. While he neither feels a note nor wants anything he is let go, and costs nothing. under: how
// loud the toy is while he laughs.
export class Player {
  constructor(by, under = 1) {
    Object.assign(this, { by, under, wish: {}, plan: [], posing: false, felt: 0, dance: null, laughed: -Infinity, laughing: false });
    duck(by, PLAYED);
    this.held = Object.fromEntries(POSES.map((name) => [name, 0]));
    this.springs = Object.fromEntries(Object.keys(SPRINGS).map((name) => [name, { at: 0, speed: 0 }]));
  }

  // What he feels of a note: side is -1 his right, 1 his left, 0 the middle.
  push(side, loud) {
    const { nod, tilt, sway } = this.springs;
    nod.speed += 0.55 * loud;
    tilt.speed += 0.35 * side * loud;
    sway.speed += 0.12 * side * loud;
    this.move();
  }

  // One note on one spot. at is when it sounds; loud is 1 for a hearty one; touched is the place on him that was hit, if any.
  note(spot, { at = now(), loud = 0.8, note = SPOTS[spot].note, voice: name = SPOTS[spot].voice, touched = null } = {}) {
    const { by } = this, { hard, side = 0 } = SPOTS[spot];
    tone(by, name, note, { at, gain: GAIN[name] * loud ** 1.4, pan: 0.35 * side });
    hit(by, spot, hard * loud, at);
    if (touched) hit(by, touched, 0.35 * loud, at, { over: 0.035 });
    if (WITH[spot]) hit(by, WITH[spot], 0.6 * loud, at);
    this.push(side, loud);
  }

  // Holds himself like this, some of POSES, until he is told otherwise; {} is at ease.
  hold(wish) {
    this.wish = wish;
    this.move();
  }

  // dance(t, to) adds to all that, for as long as it is there.
  dances(fn) {
    this.dance = fn;
    if (fn) this.move();
  }

  move() {
    if (this.posing) return;
    Object.assign(this, { posing: true, felt: now() });
    pose(this.by, (t, to) => this.feel(t, to), 0.05);
  }

  feel(t, to) {
    const { springs, held, wish } = this, dt = min(0.02, max(0, t - this.felt));
    this.felt = t;
    for (const [name, [quick, loss]] of Object.entries(SPRINGS)) {
      const one = springs[name];
      one.speed += (-quick * quick * one.at - 2 * loss * quick * one.speed) * dt;
      one.at += one.speed * dt;
    }
    for (const name of POSES) {
      held[name] += ((wish[name] ?? 0) - held[name]) * (1 - exp(-dt / GO_S));
      to[name] = held[name] + (springs[name]?.at ?? 0);
    }
    this.dance?.(t, to);
    if (calm.matches) for (const name of POSES) to[name] *= STIFFLY;
  }

  // Does something at a time, or as soon after it as there is a picture.
  later(at, act) {
    this.plan.push({ at, act });
    this.plan.sort((a, b) => a.at - b.at);
  }

  // He begins to laugh.
  laugh() {
    this.laughed = now();
  }

  // Once a picture.
  step() {
    while (this.plan[0]?.at <= now()) this.plan.shift().act();
    const { by, under } = this, laughing = now() < this.laughed + LAUGH_S, over = laughing ? 0.08 : 0.6;
    if (laughing !== this.laughing) {
      this.laughing = laughing;
      duck(by, laughing ? LAUGHING : PLAYED, over);
      channel(by, laughing ? under : 1, over);
    }
    if (!this.posing || this.dance || Object.keys(this.wish).length || Object.values(this.held).some((at) => Math.abs(at) > STILL)) return;
    if (Object.values(this.springs).some(({ at, speed }) => Math.abs(at) > STILL || Math.abs(speed) > 10 * STILL)) return;
    this.posing = false;
    pose(this.by, null, 0.3);
  }

  // Puts off all he was about to do.
  wait(seconds) {
    for (const one of this.plan) one.at += seconds;
  }
}

// ---- what he does by himself

function sing(spot, more = {}) {
  state.him.note(spot, more);
  state.last = max(state.last, more.at ?? now());
}

const later = (at, act) => state.him.later(at, act), hold = (wish) => state.him.hold(wish);
const forget = () => { state.him.plan.length = 0; };
// A note is put in the hands of the clock this long before it sounds.
export const AHEAD = 0.2;
// Plays [beats from the start, spot, note, how loud, voice] by himself, each beat so many seconds long.
function perform(notes, from, beat) {
  for (const [on, spot, note, loud, voice] of notes) {
    const at = from + on * beat;
    later(at - AHEAD, () => sing(spot, { at, note, loud, ...(voice && { voice }) }));
  }
}

// To begin with he shows what he has: belly, chest, a cheek, a bell. Then he puts his chin up and waits.
const SHOW = [[0, "belly_low", 48, 0.8], [1, "pec_R", 60, 0.8], [1.5, "pec_L", 64, 0.85], [2, "shoulder_R", 67, 0.8], [2, "shoulder_L", 55, 0.6], [3, "cheek_L", 72, 0.9], [4, "bell_R", 84, 0.8], [4, "bell_L", 88, 0.7]];
function introduce() {
  const from = now() + 0.5, beat = 0.27;
  state.showUntil = from + 5 * beat + 0.8;
  perform(SHOW, from, beat);
  for (const [on, spot] of SHOW) later(from + on * beat, () => state.keys.light(spot));
  later(from + 5 * beat, () => hold({ nod: -0.16, rise: 0.02 }));
  later(from + 5 * beat + 0.8, () => hold({}));
}

// Shave and a haircut: he plays the five notes of the call and holds still, an ear toward the visitor. Whatever they play next
// are the two notes that belong there. If nothing comes he does it himself, and it is not the same.
const CALL = [[0, "pec_R", 60, 0.95], [1, "belly_high", 55, 0.7], [1.5, "belly_low", 55, 0.7], [2, "pec_L", 57, 0.9], [3, "belly_high", 55, 0.9]];
const BITS = [59, 60], CALL_BEAT = 0.34, PATIENCE_S = 6.5, IDLE_S = [8, 45], ASKS = 2;
function call() {
  const from = now() + 0.75;
  state.showUntil = from + 4 * CALL_BEAT;
  // he makes himself tall first
  hold({ rise: 0.03, nod: -0.12, bow: -0.05 });
  later(from - 0.1, () => hold({}));
  perform(CALL, from, CALL_BEAT);
  later(from + 4 * CALL_BEAT, () => {
    state.asks = 0;
    hold({ cock: 0.26, bow: 0.09, look: 0.10, nod: 0.05 });
  });
  later(from + 4 * CALL_BEAT + 3, () => hold({ cock: -0.24, bow: 0.12, look: -0.12, nod: 0.05 }));
  later(from + 4 * CALL_BEAT + PATIENCE_S, () => {
    state.asks = null;
    hold({ bow: 0.05, nod: 0.24, rise: -0.02 });
    const at = now() + 0.8;
    perform([[0, "belly_low", 47, 0.4], [1, "belly_low", 48, 0.4]], at, 1.3 * CALL_BEAT);
    later(at + 1.1, () => play("phew", { by: BY, gain: 0.35 }));
    later(at + 1.9, () => hold({}));
  });
  state.called++;
}

// The visitor's two notes. The second brings all of him.
function answer(spot, more) {
  const last = state.asks++ === 1, note = BITS[last ? 1 : 0];
  forget();
  sing(spot, { ...more, note, voice: "chest", loud: 1 });
  if (!last) return hold({ cock: 0.2, bow: 0.04, rise: 0.02 });
  state.asks = null;
  allOfHim(now() + 0.02);
}
const ALL = [["pec_R", 64, 0.8], ["pec_L", 67, 0.8], ["belly_low", 48, 1.1], ["cheek_R", 72, 0.9], ["bell_L", 84, 0.9], ["bell_R", 91, 0.7]];
function allOfHim(at) {
  for (const [spot, note, loud] of ALL) sing(spot, { at, note, loud });
  later(at, () => hold({ rise: 0.045, nod: -0.2, hatRise: 0.05 }));
  later(at + 0.28, () => hold({ rise: -0.01, nod: 0.1 }));
  later(at + 0.5, () => laugh(BY));
  later(at + 1.2, () => hold({}));
}

// The visitor calls, and he has the answer, in their time: the beats of the call are 0, 1, 1.5, 2 and 3, and it goes on at 5.
const CALLED = "-5 0 2 -2", CALL_BEATS = [0.13, 0.75];
function complete(beat) {
  const from = now(), two = from + 2 * beat, bits = from + 3 * beat;
  forget();
  hold({ rise: 0.03, nod: -0.14, look: 0.12 });
  later(two - AHEAD, () => sing("pec_R", { at: two, note: 59, loud: 1 }));
  later(two, () => hold({ look: -0.12, nod: 0.04, rise: -0.015 }));
  later(bits - AHEAD, () => allOfHim(bits));
}

// ---- how he takes what is played

// Three neighbours at once hurt his ears; his sides are ticklish; a belly can only take so much; and a visitor who plays well
// gets a nod. None of it again before it has had a rest.
const RESTS_S = { sour: 7, tickled: 9, winded: 8, pleased: 25 };
function mayI(what, at) {
  if (at < (state.rests[what] ?? 0)) return false;
  state.rests[what] = at + RESTS_S[what];
  return true;
}

function react(spot, note, loud, at) {
  state.heard = [...state.heard.filter((one) => one.at > at - 2.2), { at, spot, note, loud }];
  state.run++;
  const chord = [...new Set(state.heard.filter((one) => one.at > at - 0.14).map((one) => one.note))].sort((a, b) => a - b);
  const near = chord.filter((one, k) => k && one - chord[k - 1] <= 2).length, sides = state.heard.filter((one) => one.at > at - 1.6 && one.spot.startsWith("flank")).length;
  if (near >= 2 && mayI("sour", at)) {
    // it takes him a moment to believe it
    later(at + 0.16, () => hold({ cock: -0.22, nod: 0.12, look: -0.2, tilt: 0.08 }));
    later(at + 0.34, () => {
      play("brr", { by: BY, gain: 0.5 });
      for (let k = 0; k < 7; k++) hit(BY, k % 2 ? "shoulder_L" : "shoulder_R", 0.9 - 0.1 * k, now() + 0.07 + 0.075 * k);
      hit(BY, "beard", 0.8, now() + 0.1);
    });
    later(at + 1.25, () => hold({}));
  } else if (sides >= 6 && mayI("tickled", at)) {
    later(at + 0.1, () => hold({ sway: 0.04, cock: 0.2, bow: 0.08 }));
    later(at + 0.2, () => laugh(BY));
    later(at + 0.5, () => hold({ sway: -0.04, cock: -0.2, bow: 0.08 }));
    later(at + 0.95, () => hold({}));
  } else if (state.heard.filter((one) => one.at > at - 2 && one.spot.startsWith("belly") && one.loud > 1).length >= 4 && mayI("winded", at)) {
    later(at + 0.07, () => {
      play("oof", { by: BY, gain: 0.7 });
      hold({ bow: 0.14, nod: 0.2, rise: -0.02 });
    });
    later(at + 0.8, () => hold({}));
  }
}

// After a good while of music, and a pause, he nods twice.
function approve(at) {
  if (state.run < 14 || at < state.last + 1.1 || !mayI("pleased", at)) return;
  state.run = 0;
  play("mmm", { by: BY, gain: 0.5 });
  hold({ nod: 0.2, bow: 0.03 });
  later(at + 0.28, () => hold({ nod: 0 }));
  later(at + 0.56, () => hold({ nod: 0.2 }));
  later(at + 0.9, () => hold({}));
}

// How the first notes of each carol go up and down, in half tones.
const OPENINGS = { "Jingle Bells": [0, 0, 0, 0, 0, 3], "Deck the Halls": [-2, -1, -2, -2, 2, 2], "We Wish You": [5, 0, 2, -2, -1, -2], "Mon beau sapin": [5, 0, 0, 2, 2, 0] };
// Which carol he was asked to go on with, for carols.js, or "".
export const asked = { song: "" };
function recognise(note, at) {
  const { tune } = state;
  if (at - (tune.at(-1)?.at ?? 0) > 2.5) tune.length = 0;
  tune.push({ note, at });
  if (tune.length > 7) tune.shift();
  const steps = tune.slice(1).map((one, k) => one.note - tune[k].note).join(" "), [song] = Object.entries(OPENINGS).find(([, way]) => way.join(" ") === steps) ?? [];
  const beat = (at - (tune.at(-5)?.at ?? at)) / 3;
  if (steps.endsWith(CALLED) && beat > CALL_BEATS[0] && beat < CALL_BEATS[1]) {
    tune.length = 0;
    return complete(beat);
  }
  if (!song) return;
  tune.length = 0;
  hold({ nod: -0.14, rise: 0.03, hatRise: 0.04 });
  play("hey", { by: BY, gain: 0.45, at: at + 0.12 });
  later(at + 0.5, () => hold({}));
  state.offer = chip("He knows this one", () => {
    asked.song = song;
    turnOn("carols");
  }, 9, "carols");
}

// What the visitor plays. Whatever he was about to do by himself has to wait.
function played(spot, more = {}) {
  if (!mixer(BY)) offerSound();
  if (!more.tune) state.keys.light(spot);
  const at = now();
  if (state.asks !== null) return answer(spot, more);
  if (at < state.showUntil) {
    forget();
    hold({});
    state.showUntil = 0;
  }
  sing(spot, more);
  const { note = SPOTS[spot].note, loud = 0.8, tune = false } = more;
  react(spot, note, loud, at);
  if (tune) recognise(note, at);
}

// ---- the keyboard

const BLACK = new Set([1, 3, 6, 8, 10]);
// The computer's keys by their places, whatever is printed on them: half tones from the first key of the keyboard, and spots.
export const CODES = ["KeyA", "KeyW", "KeyS", "KeyE", "KeyD", "KeyF", "KeyT", "KeyG", "KeyY", "KeyH", "KeyU", "KeyJ", "KeyK", "KeyO", "KeyL", "KeyP", "Semicolon", "Quote", "BracketRight"];
const LETTERS = "AWSEDFTGYHUJKOLP;']";
const DRUMS = { KeyZ: "belly_low", KeyX: "belly_high", KeyC: "thigh_R", KeyV: "thigh_L", KeyB: "flank_R", KeyN: "flank_L", KeyM: "shoulder_R", Comma: "shoulder_L", Period: "cheek_R", Slash: "cheek_L" };
// The spots that the keys move, from the lowest key to the highest.
export const LADDER = ["belly_low", "belly_high", "thigh_R", "thigh_L", "flank_R", "flank_L", "belly_high", "shoulder_R", "shoulder_L", "pec_R", "pec_L", "cheek_R", "cheek_L"];
// What the button beside the keyboard goes through: the first key's note, and an icon.
const STOPS = [
  { name: "Drums", from: 48, voice: "chest", icon: '<ellipse cx="12" cy="8.500" rx="8" ry="3.200"/><path d="M4 8.500v7.500c0 1.900 3.600 3.400 8 3.400s8-1.500 8-3.400V8.500"/>' },
  { name: "Bells", from: 84, voice: "bell", icon: '<circle cx="12" cy="13.500" r="6.500"/><path d="M5.700 12.200h12.600M12 14.700v5.200M10.400 6.900a1.900 1.900 0 1 1 3.200 0"/>' },
  { name: "Ho ho", from: 48, voice: "ho", icon: '<path d="M4.500 10.500c2.300-2.200 4.900-2.400 7.500-.6 2.600-1.800 5.200-1.600 7.500.6"/><ellipse cx="12" cy="15.500" rx="3" ry="3.600"/>' },
];
const STYLE = `
.keys { display: flex; gap: 0.375rem; width: 44rem; max-width: 100%; height: 4.5rem; touch-action: none; -webkit-touch-callout: none; }
.keys button { padding: 0; border: 0 solid transparent; color: inherit; }
.keys .stop { display: grid; flex: none; place-content: center; justify-items: center; gap: 0.125rem; width: 2.75rem; border-radius: 0.875rem; background: rgb(255 236 210 / 0.08); color: var(--lamp); font: italic var(--serif); font-size: 0.75rem; }
.keys .stop svg { width: 1.5rem; height: 1.5rem; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.keys .board { position: relative; display: flex; flex: 1; min-width: 0; }
.keys .key { position: relative; display: grid; flex: 1; align-content: end; justify-items: center; box-sizing: border-box; min-width: 0; padding: 0 0 0.3125rem; border-radius: 0 0 0.5rem 0.5rem; background: linear-gradient(#f3dcb4, #fff4df 30%, #ffefd4 82%, #dcb887); color: rgb(53 25 12 / 0.62); font: 600 0.6875rem/1 system-ui, sans-serif; box-shadow: inset -1px 0 0 rgb(53 25 12 / 0.35), inset 0 -0.1875rem 0 rgb(120 72 34 / 0.35); }
.keys .key:first-child { border-top-left-radius: 0.5rem; border-bottom-left-radius: 0.875rem; }
.keys .key:last-child { border-top-right-radius: 0.5rem; border-bottom-right-radius: 0.875rem; }
.keys .black { position: absolute; z-index: 1; top: 0; width: var(--wide); height: 58%; margin-left: calc(var(--wide) / -2); padding-bottom: 0.25rem; border-radius: 0 0 0.375rem 0.375rem; background: linear-gradient(#1c0f08, #4b2716 78%, #27130a); color: rgb(255 236 210 / 0.6); box-shadow: 0 0.125rem 0.25rem rgb(12 7 4 / 0.5), inset 0 -0.1875rem 0 rgb(255 215 154 / 0.14); }
.keys .down { background: linear-gradient(#f0b66c, #ffd79a 60%, #ffe7bd); box-shadow: 0 0 0.875rem var(--glow), inset 0 0.125rem 0.25rem rgb(53 25 12 / 0.4); color: var(--ink); }
.keys .key.down { transform: translateY(1px); }
.keys .black.down { background: linear-gradient(#8a4a1e, #e59a45); }
@media (prefers-contrast: more) { .keys .key { outline: 1px solid var(--ink); } }
@media (forced-colors: active) { .keys .key, .keys .stop { border: 1px solid; } .keys .down { background: Highlight; } }
`;
const KEY_PX = 35, FEWEST = 8, MOST = 15, LIT_MS = 250;

const lettered = matchMedia("(any-pointer: fine)");

function keyboard() {
  const whole = Object.assign(document.createElement("div"), { className: "keys", innerHTML: `<style>${STYLE}</style><button class="stop" type="button"></button><div class="board" role="group" aria-label="Keyboard"></div>` });
  const [, stop, board] = whole.children, fingers = new Map(), lit = new Map();
  let keys = [], stopAt = 0;
  // for tray.js: the letters are this strip's own while it is the one to be seen
  whole.dataset.letters = "";

  const build = () => {
    const whites = Math.round(min(MOST, max(FEWEST, floor(board.clientWidth / KEY_PX))));
    if (keys.filter(({ black }) => !black).length === whites) return;
    keys = [];
    for (let half = 0, white = 0; white < whites; half++) {
      const black = BLACK.has(half % 12), key = Object.assign(document.createElement("button"), { type: "button", className: black ? "key black" : "key", tabIndex: half ? -1 : 0 });
      if (black) key.style.cssText = `left: ${100 * white / whites}%; --wide: ${62 / whites}%;`;
      else white++;
      if (lettered.matches && LETTERS[half]) key.textContent = LETTERS[half];
      keys.push({ key, black, half });
    }
    board.replaceChildren(...keys.map(({ key }) => key));
    label();
  };
  const label = () => {
    const { name, icon, from } = STOPS[stopAt];
    stop.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${name}</span>`;
    stop.setAttribute("aria-label", `Sound: ${name}`);
    keys.forEach(({ key, half }) => key.setAttribute("aria-label", nameOf(from + half)));
  };
  // Presses a key; tells what is needed to let it go again.
  const press = (index, loud) => {
    const one = keys[index], { voice: name, from } = STOPS[stopAt];
    if (index > CODES.length + 12) return null;
    one?.key.classList.add("down");
    const share = index / max(keys.length - 1, LADDER.length - 1), spot = LADDER[Math.round(min(1, share) * (LADDER.length - 1))];
    if (name === "bell") played(index % 2 ? "bell_L" : "bell_R", { note: from + index, loud, tune: true });
    else played(name === "ho" ? "beard" : spot, { note: from + index, voice: name, loud, tune: true });
    return () => one?.key.classList.remove("down");
  };
  // Lights the key that moves a spot, or, where none does, the one with the name of its note.
  const light = (spot) => {
    const rung = LADDER.indexOf(spot), { key } = keys[rung < 0 ? SPOTS[spot].note % 12 : Math.round(rung / (LADDER.length - 1) * (keys.length - 1))] ?? {};
    if (!key) return;
    clearTimeout(lit.get(key));
    key.classList.add("down");
    lit.set(key, setTimeout(() => key.classList.remove("down"), LIT_MS));
  };
  const at = (e) => keys.findIndex(({ key }) => key === document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".key"));
  // the lower on the key, the louder
  const loudness = (index, e) => {
    const { top, height } = keys[index].key.getBoundingClientRect();
    return 0.55 + 0.6 * min(1, max(0, (e.clientY - top) / height));
  };
  const put = (e) => {
    const index = at(e), finger = fingers.get(e.pointerId);
    if (finger && finger.index === index) return;
    finger?.up?.();
    fingers.set(e.pointerId, { index, up: index < 0 ? null : press(index, loudness(index, e)) });
  };
  board.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    board.setPointerCapture(e.pointerId);
    put(e);
  });
  board.addEventListener("pointermove", (e) => fingers.has(e.pointerId) && put(e));
  for (const over of ["pointerup", "pointercancel", "lostpointercapture"]) {
    board.addEventListener(over, (e) => {
      fingers.get(e.pointerId)?.up?.();
      fingers.delete(e.pointerId);
    });
  }
  // from the keyboard and by a screen reader: a click that no finger made
  board.addEventListener("click", (e) => {
    const index = keys.findIndex(({ key }) => key === e.target.closest(".key"));
    if (e.detail || index < 0) return;
    const up = press(index, 0.9);
    setTimeout(up, 160);
  });
  board.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key], from = keys.findIndex(({ key }) => key === document.activeElement);
    if (!step || from < 0) return;
    e.preventDefault();
    e.stopPropagation();
    keys[min(keys.length - 1, max(0, from + step))].key.focus();
  });
  stop.addEventListener("click", () => {
    stopAt = (stopAt + 1) % STOPS.length;
    label();
    readyBand(STOPS[stopAt].voice);
  });
  const watch = new ResizeObserver(build);
  watch.observe(board);
  return Object.assign(whole, { press, light, close: () => watch.disconnect() });
}

const NAMES = ["C", "C sharp", "D", "E flat", "E", "F", "F sharp", "G", "A flat", "A", "B flat", "B"];
const nameOf = (note) => NAMES[note % 12];

// ---- the computer's keys

const down = new Map();
// A dialog is open, or a replay has the stage.
export const busy = () => document.querySelector("dialog[open]") || document.body.classList.contains("show");

function keyDown(e) {
  if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || busy() || down.has(e.code)) return;
  const index = CODES.indexOf(e.code), loud = e.shiftKey ? 1.25 : 0.85;
  if (index >= 0) down.set(e.code, state.keys.press(index, loud));
  else if (DRUMS[e.code]) {
    played(DRUMS[e.code], { loud });
    down.set(e.code, null);
  } else return;
  e.preventDefault();
}
function keyUp(e) {
  down.get(e.code)?.();
  down.delete(e.code);
}
function letAllGo() {
  for (const up of down.values()) up?.();
  down.clear();
  touches.clear();
}

// ---- fingers on him

const TOUCH_PX = 10;
const touches = new Map();

function touched(what, e) {
  if (what === "down") {
    const at = under(e.clientX, e.clientY), spot = at && spotAt(at);
    if (!spot) return false;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY, spot });
    played(spot, { loud: 0.95, touched: at });
    return true;
  }
  const finger = touches.get(e.pointerId);
  if (!finger) return false;
  // up, or let go where the page could not see it
  if (what === "up" || e.buttons === 0) return void touches.delete(e.pointerId);
  // a finger that slides over him plays one spot after the other
  if (Math.hypot(e.clientX - finger.x, e.clientY - finger.y) < TOUCH_PX) return false;
  [finger.x, finger.y] = [e.clientX, e.clientY];
  const at = under(e.clientX, e.clientY), spot = at && spotAt(at);
  if (spot && spot !== finger.spot) played(spot, { loud: 0.75, touched: at });
  finger.spot = spot;
  return false;
}

// ---- the toy

// The hint comes once the tin is shut and he has made way for the strip.
const HINT = "Every part of him has its own note. Tap him.", HINT_S = 0.75;
let endSound = null;

export function start(stage) {
  Object.assign(state, { him: new Player(BY), keys: keyboard(), heard: [], tune: [], rests: {}, run: 0, asks: null, called: 0, last: now(), showUntil: 0, offer: null, line: null, hintAt: now() + HINT_S });
  dock(BY, state.keys);
  bareHead(BY, stage);
  borrowHands(BY, touched);
  addEventListener("keydown", keyDown);
  addEventListener("keyup", keyUp);
  addEventListener("blur", letAllGo);
  endSound = onSound((on) => on && readyBand("chest", "belly", "cheek", "bell", "ho"));
  if (!mixer(BY)) state.offer = chip("Turn the sound on", () => document.getElementById("sound").click(), 9);
  introduce();
}

export function update() {
  const { him } = state, at = now();
  him.step();
  if (at > state.hintAt) Object.assign(state, { hintAt: Infinity, line: subtitle(HINT, 5) });
  if (him.plan.length) return;
  approve(at);
  if (state.called < ASKS && at > state.last + IDLE_S[state.called]) call();
}

// physics.js has a laugh of its own.
function laughed() {
  state.him.laugh();
}
export { laughed as laugh };

// The replay has the stage: his plans wait until it is over.
export function pause() {
  state.paused = now();
  letAllGo();
}
export function resume() {
  const gone = now() - state.paused;
  state.him.wait(gone);
  state.last += gone;
}

export function stop() {
  endSound?.();
  removeEventListener("keydown", keyDown);
  removeEventListener("keyup", keyUp);
  removeEventListener("blur", letAllGo);
  letAllGo();
  state.offer?.drop();
  state.line?.drop();
  state.keys.close();
  state.keys = null;
}
