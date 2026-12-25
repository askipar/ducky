// Slow motion. For as long as the round button or the space bar is held, time all but stands still, for him and for all that
// sounds, while the camera goes a little way round him and the room goes dim. A short tap does the same for a few seconds.
// If he stands there with nothing going on, he throws his head round as if his beard were in an advertisement.
import * as THREE from "../../vendor/three/build/three.module.js";
import { frame, pace, speed } from "../clock.js";
import { moves } from "../meter.js";
import { LAUGH } from "../physics.js";
import { pose } from "../poses.js";
import { TAU, dice, ease, fill, level } from "../signal.js";
import { addSound, now, play, prepare } from "../sound.js";
import { borrowCamera, houseLight, metresPerPixel, onScreen } from "../stage.js";
import { dock, holdButton } from "./tray.js";

const BY = "slowmo";
const STILL = matchMedia("(prefers-reduced-motion: reduce)");
// How fast time goes at first and after a while, and the seconds to get there and back.
const SLOW = 0.11, SLOWER = 0.06, IN_S = 0.45, CREEP_S = 5, OUT_S = 0.35;
// Pressed for less than this it is a tap, and goes on by itself for so long.
const TAP_S = 0.25, TAPPED_S = 6.5;
// The camera goes so far round him, radians, within so many seconds.
const ROUND = 0.21, ROUND_S = 7;
// He is calm while nothing goes faster than this, metres per second, and his heart beats every so many seconds.
const CALM = 0.16, BEAT_S = 1.25;

// One is the slow motion that is going on: since, seconds since it began; left, seconds until it ends by itself, or null.
// Tossed is when his head is back where it was, by the clock, or null; way is the side that he turns to next, and the camera.
let button = null, one = null, live = null, tossed = null, pressed = 0, ran = false, way = -1;
const middle = new THREE.Vector2();

export function start() {
  button = holdButton({ label: matchMedia("(pointer: fine)").matches ? "Hold this or Space for slow motion" : "Hold for slow motion", icon: "slowmo", key: " ", onHold });
  dock(BY, button);
  live = moves(BY);
  prepare("slowmo_tape", "slowmo_heart", "chest", "slap", "ho", "mmm");
}

function onHold(down) {
  if (down) {
    [pressed, ran] = [performance.now(), Boolean(one)];
    begin();
    one.left = null;
  } else if (one && !ran && performance.now() - pressed < 1000 * TAP_S) one.left = TAPPED_S;
  else end();
}

function begin() {
  if (one) return;
  const shot = STILL.matches ? null : borrowCamera(BY), tape = play("slowmo_tape", { by: BY, gain: 0.1, fade: 0.05 });
  one = { since: 0, left: null, slowed: false, beat: BEAT_S, shot, tape, voices: [] };
  way = -way;
  pace(BY, SLOW, IN_S);
  tape?.set({ gain: 0.36 }, IN_S);
  // round him, with the same of him in the middle
  onScreen({ x: 0, y: 0, z: 0 }, middle);
  shot?.look({ x: (innerWidth / 2 - middle.x) * metresPerPixel, y: (middle.y - innerHeight / 2) * metresPerPixel, side: ROUND * way }, ROUND_S);
  houseLight(BY, { room: [0.42, 0.5, 0.62], fairy: 1.25 }, 0.5);
}

function end() {
  if (!one) return;
  const { shot, tape, voices } = one;
  one = null;
  pace(BY, null, OUT_S);
  tape?.set({ gain: 0.1 }, 0.12);
  tape?.stop(OUT_S);
  // what was slow goes with it: at full speed it would be a second one on top of what he does then
  for (const voice of voices) voice.stop(0.3);
  shot?.give(0.9);
  houseLight(BY, null, 0.6);
  button.fill = 0;
}

export function update(dt) {
  if (tossed && !one && frame.to > tossed) {
    play("mmm", { by: BY, at: now() + 0.1, gain: 0.35 });
    settle();
  }
  if (!one) return;
  one.since += dt;
  if (one.left !== null && (one.left -= dt) <= 0) return end();
  if (!one.slowed && one.since > IN_S + 0.1) {
    one.slowed = true;
    pace(BY, SLOWER, CREEP_S);
    if (!tossed && live.speed < CALM && !STILL.matches) toss();
  }
  // the ring shows how slow it is, or how much is left
  button.fill = one.left === null ? Math.log(speed()) / Math.log(SLOWER) : one.left / TAPPED_S;
  if (one.since > one.beat) {
    one.beat += BEAT_S;
    deep("slowmo_heart", 1, 0.5);
  }
}

// A sound that is only so much slower and deeper, however slow time goes: at a tenth nobody would hear it.
function deep(name, rate, gain, at = now()) {
  const voice = play(name, { by: BY, rate: rate / Math.max(speed(), SLOWER), gain, at });
  if (voice) one.voices.push(voice);
}

export function boink(hard, fast) {
  if (one) deep("chest", 0.42, Math.min(0.9, 0.4 + fast));
}

export function slap(fast) {
  if (one) deep("slap", 0.4, Math.min(0.8, 0.3 + 0.6 * fast));
}

// One enormous ho for each time that his belly heaves.
export function laugh() {
  if (one) for (const [at, hard] of LAUGH) deep("ho", 0.36, 0.8 * hard, frame.to + at);
}

export function pause() {
  button.hold(false);
  end();
  settle();
}

export function stop() {
  button = one = live = tossed = null;
}

// ---- what he does when nothing else goes on

// Chin on his shoulder, and then all of it round, up and over, with the beard and the bobble behind; and a look at whoever
// watches. How he holds himself between moments: [seconds, value], ...
const TOSS = {
  look: [[0, 0], [0.08, -0.42], [0.11, -0.42], [0.32, 0.55], [0.40, 0.5], [0.54, 0.05]],
  nod: [[0, 0], [0.08, 0.26], [0.12, 0.24], [0.27, -0.34], [0.40, -0.24], [0.54, -0.1]],
  cock: [[0, 0], [0.08, -0.16], [0.12, -0.14], [0.30, 0.24], [0.40, 0.2], [0.54, 0.12]],
  shimmy: [[0, 0], [0.08, -0.07], [0.12, -0.07], [0.29, 0.1], [0.54, 0]],
  tilt: [[0, 0], [0.08, 0.05], [0.12, 0.05], [0.30, -0.06], [0.54, 0]],
  bow: [[0, 0], [0.09, 0.05], [0.30, -0.09], [0.54, -0.05]],
}, EITHER_WAY = ["nod", "bow"], TOSSED_S = 0.6;

function along(t, keys) {
  const i = keys.findIndex(([at]) => at > t);
  if (i <= 0) return keys.at(i)[1];
  const [[a, from], [b, to]] = [keys[i - 1], keys[i]];
  return from + (to - from) * ease((t - a) / (b - a));
}

function toss() {
  const from = frame.to + 0.01, side = way;
  tossed = from + TOSSED_S;
  pose(BY, (t, to) => {
    for (const [name, keys] of Object.entries(TOSS)) to[name] = (EITHER_WAY.includes(name) ? 1 : side) * along(t - from, keys);
  }, 0.05);
  deep("mmm", 0.42, 0.8, from + 0.34);
}

function settle() {
  tossed = null;
  pose(BY, null, 0.5);
}

// ---- what is heard

// A chord with much air above it that goes round. It starts as high as it is made, sinks with the time until it is a drone,
// and rises again at the end.
addSound("slowmo_tape", {
  round: true,
  *make(rate) {
    const long = 2, out = new Float32Array(rate * long), random = dice(12), tones = [];
    // whole numbers of waves, so that the end meets the beginning
    const add = (hz, loud) => tones.push([Math.round(hz * long) / long, loud, TAU * random.even()]);
    for (const [times, loud] of [[1, 1], [1.5, 0.7], [2, 0.6], [3, 0.42], [4, 0.36], [6, 0.24], [8, 0.18]]) {
      add(420 * times, loud);
      add(420 * times + 1 + random.even(), 0.7 * loud);
    }
    for (let i = 0; i < 36; i++) add(1500 * 5 ** random.even(), 0.1);
    yield* fill(out, rate, (t) => {
      let sum = 0;
      for (const [hz, loud, phase] of tones) sum += loud * Math.sin(TAU * hz * t + phase);
      return sum;
    });
    return level(out, 0.8, false);
  },
});

// A heart, twice as big as most. The knock on it is for the speakers of phones, which cannot reach the rest.
addSound("slowmo_heart", {
  *make(rate) {
    const out = new Float32Array(Math.ceil(rate * 0.7));
    yield* fill(out, rate, (t) => {
      let sum = 0, knock = 0;
      for (const [at, hz, loud] of [[0, 62, 1], [0.27, 74, 0.66]]) {
        const s = t - at;
        if (s <= 0) continue;
        sum += loud * ease(s / 0.008) * Math.exp(-s * 15) * Math.sin(TAU * hz * s - 1.6 * Math.exp(-s * 30));
        knock += loud * ease(s / 0.004) * Math.exp(-s * 32) * Math.sin(TAU * 4.5 * hz * s);
      }
      return Math.tanh(5 * sum) + 0.5 * knock;
    });
    return level(out, 0.9);
  },
});
