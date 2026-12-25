// The last six seconds of him: every step of the simulation, 240 a second, bells and hair included, kept while a toy wants
// it. A piece of that can be shown again in his place at any speed, backwards too. Meanwhile he himself stands still where
// he was, and goes on from there without a jump. `by` is the toy's name; when it is turned off all of this ends by itself.
//
//   record(by)            starts keeping. It costs about 9 MB and next to no time
//   clip(from, to)        a copy of what happened between two times of clock.js, or as much of it as there is; null if there is
//                         nothing. It stays good for as long as you like: { seconds, from, events }, where events says what was
//                         heard and when, in seconds from the start: [{ at, what: "boink", speed, hard }, { at, what: "ring",
//                         speed, side }, { at, what: "slap", speed }, { at, what: "laugh" }]
//   show(by, clip)        shows it. Returns { at(seconds), end(seconds) }: at puts him where he was then, once a picture from the
//                         toy's update; end gives him back, gliding in so many seconds (0.35). Call pauseOthers of toys.js
//                         first, so that no other toy pulls at him meanwhile, and resumeOthers after
import { SEEN_NUMBERS, letHang, onSwing, showHanging } from "./bells.js";
import { frame } from "./clock.js";
import { hairLag } from "./hair.js";
import { onShow, onStep, readState, showState, standStill, stateSize } from "./physics.js";
import { POSE_NUMBERS } from "./poses.js";
import { onReturn, onTell } from "./toys.js";

const LAST_S = 6, STEP_HZ = 240, SWINGS_HZ = 600, HAIR_HZ = 30, BACK_S = 0.35;
// Numbers are kept as whole ones: so much is 1. Metres, radians, and the breath, which goes from 0 to 1; then what bells.js
// says of a bell: metres, ways, radians.
const METRES = 1e-5, RADIANS = 2e-5, SHARE = 1 / 32000, NEAR = 4e-6, TURNS = 1 / 15000;

// A ring of rows of whole numbers, each with its time.
class Tape {
  constructor(rows, units) {
    Object.assign(this, { rows, units, wide: units.length, data: new Int16Array(rows * units.length), when: new Float64Array(rows), next: 0, count: 0 });
  }

  // Writes a row down and lets the oldest go.
  add(numbers, when) {
    const { rows, wide, data, units, next } = this;
    for (let k = 0, to = next * wide; k < wide; k++) data[to + k] = Math.max(-32767, Math.min(32767, Math.round(numbers[k] / units[k])));
    this.when[next] = when;
    this.next = (next + 1) % rows;
    this.count = Math.min(rows, this.count + 1);
  }

  // The rows from a little before one time to a little after another, in a row, on a tape of their own.
  cut(from, to) {
    const { rows, wide, data, when, next, count } = this, kept = [];
    for (let i = 0; i < count; i++) {
      const row = (next - count + i + rows) % rows;
      if (when[row] < from) kept.length = 0;
      kept.push(row);
      if (when[row] > to) break;
    }
    const piece = Object.assign(Object.create(Tape.prototype), { rows: kept.length, count: kept.length, next: 0, wide, units: this.units });
    piece.data = new Int16Array(kept.length * wide);
    kept.forEach((row, i) => piece.data.set(data.subarray(row * wide, (row + 1) * wide), i * wide));
    piece.when = Float64Array.from(kept, (row) => when[row]);
    return piece;
  }

  // Fills `out` with what was there at a time: a smooth curve through the four rows around it.
  read(time, out) {
    const { count, wide, data, when, units } = this;
    let low = 0, high = count - 1;
    while (low < high - 1) {
      const middle = low + high >> 1;
      if (when[middle] <= time) low = middle;
      else high = middle;
    }
    high = Math.min(low + 1, count - 1);
    const t = high > low ? Math.min(1, Math.max(0, (time - when[low]) / (when[high] - when[low] || 1))) : 0, t2 = t * t, t3 = t2 * t;
    const a = wide * Math.max(0, low - 1), b = wide * low, c = wide * high, d = wide * Math.min(count - 1, high + 1);
    const wa = (2 * t2 - t3 - t) / 2, wb = (3 * t3 - 5 * t2 + 2) / 2, wc = (4 * t2 - 3 * t3 + t) / 2, wd = (t3 - t2) / 2;
    for (let k = 0; k < wide; k++) out[k] = units[k] * (wa * data[a + k] + wb * data[b + k] + wc * data[c + k] + wd * data[d + k]);
  }
}

const wanted = new Set();
let tapes = null, events = [], stops = [], numbers = null, shown = null, fading = null;

function begin() {
  if (stops.length) return;
  const size = stateSize(), pose = size - 1 - POSE_NUMBERS;
  const units = Float64Array.from({ length: size }, (_, k) => (k < pose ? METRES : k < size - 1 ? RADIANS : SHARE));
  const bell = Float64Array.from({ length: SEEN_NUMBERS }, (_, k) => (k < 9 ? NEAR : k < 15 ? SHARE : TURNS));
  numbers = new Float64Array(size);
  tapes = { body: new Tape(LAST_S * STEP_HZ, units), bells: [0, 1].map(() => new Tape(LAST_S * SWINGS_HZ, bell)),
            hair: new Tape(LAST_S * HAIR_HZ, new Float64Array(hairLag.count).fill(METRES)) };
  onSwing((side, when, seen) => tapes.bells[side].add(seen, when));
  hairLag.watcher = (lag) => {
    const { hair } = tapes, last = hair.when[(hair.next - 1 + hair.rows) % hair.rows];
    if (hair.count === 0 || frame.to - last > 0.9 / HAIR_HZ) hair.add(lag, frame.to);
  };
  stops = [onStep((t, time) => {
    readState(numbers);
    // the picture is always one step behind, on its way to the last one
    tapes.body.add(numbers, time + t);
  }), () => onSwing(null), () => { hairLag.watcher = null; }];
}

export function record(by) {
  wanted.add(by);
  begin();
}

const HEARD = {
  boink: (hard, speed) => ({ hard, speed }), slap: (speed) => ({ speed }), ring: (speed, side) => ({ speed, side }), laugh: () => ({}),
};
onTell((what, ...rest) => {
  if (!stops.length || !HEARD[what]) return;
  events.push({ at: frame.to, what, ...HEARD[what](...rest) });
  if (events[0].at < frame.to - LAST_S) events = events.filter(({ at }) => at > frame.to - LAST_S);
});

export function clip(from, to = Infinity) {
  if (!tapes?.body.count) return null;
  const body = tapes.body.cut(from, to), start = Math.max(from, body.when[0]), end = Math.min(to, body.when.at(-1));
  if (!(end > start)) return null;
  return { from: start, seconds: end - start, events: events.filter(({ at }) => at >= start && at <= end).map((one) => ({ ...one, at: one.at - start })),
           tapes: { body, bells: tapes.bells.map((tape) => tape.cut(start, end)), hair: tapes.hair.cut(start, end) } };
}

export function show(by, { from, seconds, tapes: { body, bells, hair } }) {
  shown?.end(0);
  standStill(true);
  const mine = { by, at, end }, now = new Float64Array(body.wide), lists = bells.map((tape) => new Float64Array(tape.wide)), lag = new Float32Array(hair.wide);
  shown = mine;
  function at(time) {
    if (shown !== mine) return;
    const when = from + Math.min(seconds, Math.max(0, time));
    body.read(when, now);
    showState(now);
    if (bells.every(({ count }) => count)) {
      bells.forEach((tape, side) => tape.read(when, lists[side]));
      showHanging(lists);
    }
    if (hair.count) hair.read(when, lag);
    hairLag.shown = hair.count ? lag : null;
  }
  function end(glide = BACK_S) {
    if (shown !== mine) return;
    shown = null;
    hairLag.shown = null;
    if (bells.every(({ count }) => count)) letHang(lists);
    standStill(false);
    fade(now, glide);
  }
  at(0);
  return mine;
}

// What he does now takes over from what was shown last, little by little.
function fade(last, glide) {
  fading?.();
  let gone = 0;
  fading = onShow((live) => {
    gone += frame.to - frame.from;
    const x = glide > 0 ? Math.min(1, gone / glide) : 1, left = 1 - x * x * (3 - 2 * x);
    for (let k = 0; k < live.length; k++) live[k] += left * (last[k] - live[k]);
    if (x < 1) return;
    fading();
    fading = null;
  });
}

onReturn((by) => {
  if (shown?.by === by) shown.end();
  if (!wanted.delete(by) || wanted.size) return;
  for (const stop of stops) stop();
  stops = [];
  events = [];
  tapes = numbers = null;
});
