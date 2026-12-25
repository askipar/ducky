// Gravity: a wheel with five worlds, and what each of them makes of him. In Space he hangs there, his belly as round as a
// balloon, beard and fur like seaweed, and his hat comes off. On the Moon a poke takes its time to come down. On Mars
// everything sits a little higher, and he notices. On Jupiter it all arrives at once.
//
// world.js does the falling. On top of that, here:
//   - weight does not leave him or land on him everywhere at once: it goes from the belt up, and comes from the hat down;
//   - where little pulls at him his springs are softened, so that whatever moves is slower and goes farther, as in a film of
//     men on the Moon; he keeps his shape, because the pull is lessened by as much;
//   - what would hold him in another shape, such as a round belly, is worked out once from his own springs.
import * as THREE from "../../vendor/three/build/three.module.js";
import { frame } from "../clock.js";
import { Glide } from "../glide.js";
import { drive, flesh, handsOff, mass, onStep, twitch } from "../physics.js";
import { pose } from "../poses.js";
import { toyMaterial } from "../look.js";
import { TAU, band, dice, dull, ease, fill, level } from "../signal.js";
import { addSound, channel, duck, onSound, play, prepare } from "../sound.js";
import { houseLight } from "../stage.js";
import { EARTH, HEAVIEST, extra, gravity, wind } from "../world.js";
import { caption, dial, dock } from "./tray.js";

const BY = "gravity";

// pull: times Earth's. slow: how fast he swings, times the usual. round: how much of a balloon the belly is, or of a pear if
// it is negative. sea: how much hair and fur sway about. loud: the page's own sounds. stand: how he holds himself, and bob:
// what of that goes to and fro, how far and in how many seconds. air: what is to be heard there. idle: what he does when
// nobody plays with him. words: said on the first visit. disc: how it looks on the wheel.
const WORLDS = {
  Space: {
    pull: 0, slow: 0.34, round: 1, sea: 1, loud: 0.35, light: { him: [0.82, 0.92, 1.12], room: [0.34, 0.42, 0.85], fairy: 1.7 },
    stand: { rise: 0.016, bow: -0.05, nod: -0.05, hatRise: 0.036, hatTilt: 0.10, hatTip: 0.12 },
    bob: { rise: [0.014, 4.7], lean: [0.035, 7.9], turn: [0.075, 11.3], tilt: [0.015, 6.1], bow: [0.02, 5.3], cock: [0.06, 8.7], look: [0.10, 13.1], hatRise: [0.012, 5.1], hatTilt: [0.13, 9.7], hatTip: [0.08, 7.3] },
    air: ["gravity_space", 0.30, 1], idle: ["roll", "hatOff"], words: "In space, nobody can hear you boink.",
    disc: ["#fff3dc"],
  },
  Moon: {
    pull: 0.166, slow: 0.30, round: 0.4, sea: 0.2, loud: 0.8, light: { him: [0.88, 0.94, 1.02], room: [0.55, 0.62, 0.78], fairy: 0.7 },
    stand: { rise: 0.010, bow: -0.03, hatRise: 0.004 }, bob: { rise: [0.004, 5.3], lean: [0.012, 7.1] },
    air: ["gravity_space", 0.14, 0.75], idle: ["hop"], words: "The Moon. Please allow extra time for all wobbles.",
    disc: ["radial-gradient(circle at 66% 64%, #a79f90 13%, #0000 17%)", "radial-gradient(circle at 34% 60%, #b3ab9c 9%, #0000 13%)", "radial-gradient(circle at 52% 28%, #aea697 10%, #0000 14%)", "#dcd5c6"],
  },
  Mars: {
    pull: 0.378, slow: 0.60, round: 0.15, sea: 0, loud: 1, light: { him: [1.07, 0.94, 0.84], room: [1.18, 0.68, 0.50], fairy: 0.8 },
    stand: { rise: 0.006, bow: -0.05 }, bob: {},
    air: ["wind", 0.10, 0.85], idle: ["proud"], words: "Mars. Everything sits a little higher, and he has noticed.",
    disc: ["radial-gradient(circle at 46% -8%, #fbe9da 20%, #0000 27%)", "radial-gradient(circle at 64% 62%, #93411f 14%, #0000 34%)", "#cf6c3d"],
  },
  Earth: {
    pull: 1, slow: 1, round: 0, sea: 0, loud: 1, light: {}, stand: {}, bob: {}, air: null, idle: [], words: "Earth. Back to the regulation wobble.",
    disc: ["radial-gradient(circle at 34% 34%, #86a55a 20%, #0000 27%)", "radial-gradient(circle at 70% 66%, #93a864 15%, #0000 22%)", "radial-gradient(circle at 40% 92%, #eef4f7 14%, #0000 22%)", "#3678b6"],
  },
  Jupiter: {
    pull: 2.53, slow: 0.95, round: -0.3, sea: 0, loud: 1, light: { him: [0.93, 0.84, 0.70], room: [0.62, 0.50, 0.36], fairy: 0.5 },
    stand: { rise: -0.022, bow: 0.07, nod: 0.08, cock: 0.10, hatTilt: 0.26, hatTip: 0.08 }, bob: {},
    air: ["gravity_press", 0.34, 1], idle: ["give"], words: "Jupiter. Like Christmas lunch, but all at once.",
    disc: ["radial-gradient(circle at 66% 66%, #b4492a 9%, #0000 14%)", "linear-gradient(#d9b88e 20%, #a8714a 20% 32%, #ecd3ad 32% 46%, #b57f55 46% 57%, #e3c49b 57% 76%, #a06a46 76% 86%, #cda67b 86%)"],
  },
};
const NAMES = Object.keys(WORLDS), FIRST_S = 0.8, SHAKE = { hz: 8.3, rise: 0.0016, turn: 0.004 };

// What he does, once. Each part of him has a line of [seconds, how far], and goes from one to the next gently. shake is how
// much he trembles; do: what else happens at a moment.
const ACTS = {
  // a little down before it goes up, and the other way round
  dip: { rise: [[0, 0], [0.24, -0.018], [0.9, 0]], nod: [[0, 0], [0.26, 0.12], [1.0, 0]] },
  hang: { rise: [[0, 0], [0.28, 0.016], [0.5, 0]], nod: [[0, 0], [0.26, -0.12], [0.5, 0]], hatRise: [[0, 0], [0.26, 0.02], [0.45, 0]] },
  lift: {
    rise: [[0, 0], [1.4, 0.012], [2.8, 0]], nod: [[0.3, 0], [1.4, -0.16], [2.6, -0.14], [3.6, 0]], look: [[1.0, 0], [1.8, 0.16], [2.8, -0.10], [3.8, 0]],
    hatRise: [[0.7, 0], [2.0, 0.035], [3.6, 0]], hatTip: [[0.8, 0], [1.8, 0.12], [3.6, 0]], do: [[1.5, () => say("ooh", { gain: 0.6 })]],
  },
  oof: {
    rise: [[0, 0], [0.13, -0.028], [0.7, -0.022], [1.9, 0.014], [2.6, 0]], bow: [[0, 0], [0.18, 0.07], [0.8, 0.05], [1.9, -0.09], [2.8, 0]],
    nod: [[0, 0], [0.16, 0.36], [0.9, 0.32], [1.9, -0.16], [2.9, 0]], hatTip: [[0, 0], [0.10, 0.34], [1.6, 0.34], [2.1, 0], [2.9, 0]],
  },
  // Space
  roll: { cock: [[0, 0], [2.6, 0.30], [4.4, 0.26], [7, 0]], lean: [[0.4, 0], [3.2, -0.08], [7.4, 0]], turn: [[0, 0], [3, 0.18], [7, 0]], rise: [[0, 0], [3, 0.012], [7, 0]] },
  hatOff: { hatRise: [[0, 0], [1.6, 0.05], [3.6, 0.05], [5.6, 0]], hatTilt: [[0, 0], [2, 0.4], [4, 0.3], [5.6, 0]], nod: [[1.2, 0], [2.0, -0.2], [4.2, -0.2], [5.4, 0]], look: [[1.2, 0], [2.0, 0.22], [4.2, 0.2], [5.4, 0]], do: [[2.1, () => say("hey", { gain: 0.35 })]] },
  // the Moon: he is down again long before his hat is
  hop: {
    rise: [[0, 0], [0.45, -0.045], [1.25, 0.045], [1.75, 0.042], [2.7, -0.012], [3.2, 0]], nod: [[0, 0], [0.4, 0.14], [1.0, -0.06], [2.3, 0], [2.9, -0.26], [3.75, -0.28], [3.95, 0.07], [4.5, 0]],
    hatRise: [[0.6, 0], [2.1, 0.078], [2.6, 0.076], [3.82, 0]], hatTip: [[3.72, 0], [3.9, 0.16], [4.5, 0]], bow: [[0, 0], [0.45, 0.07], [1.1, -0.04], [2.7, 0.03], [3.4, 0]],
    do: [[0.5, () => say("whoosh", { gain: 0.12, rate: 0.6 })], [3.82, plop], [4.5, () => say("mmm", { gain: 0.45 })]],
  },
  // Mars: left, right, and both, and then he looks whether anybody saw it
  proud: {
    nod: [[0, 0], [0.45, 0.26], [1.6, 0.22], [2.1, -0.10], [3.4, -0.08], [4, 0]], bow: [[1.5, 0], [2.1, -0.10], [3.4, -0.08], [4, 0]], look: [[2.1, 0], [2.5, 0.2], [2.9, 0.2], [3.3, -0.12], [4, 0]],
    do: [[0.7, () => twitch(1, BY)], [1.0, () => twitch(-1, BY)], [1.45, () => { twitch(1, BY); twitch(-1, BY); }], [2.3, () => say("mmm", { gain: 0.6, rate: 1.06 })]],
  },
  // Jupiter: it costs him to stand up straight, and now and then his knees give again
  strain: { shake: [[0, 0], [0.5, 1], [1.3, 1], [1.8, 0]], do: [[0.3, creak]] },
  give: {
    shake: [[0.9, 0], [1.4, 1], [2.0, 1], [2.5, 0]],
    rise: [[0, 0], [0.35, -0.022], [1.0, -0.020], [2.4, 0.016], [3.2, 0]], bow: [[0, 0], [0.4, 0.04], [1.0, 0.04], [2.4, -0.06], [3.2, 0]], nod: [[0, 0], [0.45, 0.20], [1.1, 0.16], [2.4, -0.10], [3.2, 0]],
    do: [[0, creak], [0.25, () => say("oof", { gain: 0.5, rate: 0.8 })], [1.5, creak]],
  },
  // Earth again: his hat lands on his nose, and he shakes it off
  phew: {
    hatTip: [[0, 0], [0.12, 0.36], [0.95, 0.36], [1.45, 0]], look: [[0.85, 0], [0.97, 0.2], [1.12, -0.2], [1.27, 0.16], [1.42, -0.1], [1.6, 0]], nod: [[0.7, 0], [0.9, 0.08], [1.4, -0.10], [2.2, 0.06], [2.8, 0]],
    do: [[0.06, plop], [1.9, () => say("phew", { gain: 0.8 })]],
  },
  pop: {
    rise: [[0, 0], [0.22, 0.045], [0.55, -0.014], [0.9, 0]], bow: [[0, 0], [0.25, -0.12], [0.9, -0.05], [1.7, 0.05], [2.6, 0]], nod: [[0, 0], [0.22, -0.2], [0.9, -0.08], [1.7, 0.08], [2.6, 0]],
    hatRise: [[0, 0], [0.26, 0.07], [0.62, 0]], do: [[0.62, plop], [1.2, () => say("phew", { gain: 0.9 })]],
  },
};

// Weight leaves him from the belt up within GOES seconds and comes down on him from the hat within COMES. From the bottom
// to the top, metres; and so many steps back it is remembered.
const GOES = 0.55, COMES = 0.16, LOW = -0.45, HIGH = 0.60, STEP_HZ = 240, KEPT = 256;

// What of him is under the shorts or below them stays as it is and feels nothing of all this.
const COVERED = /^(hip|lap|thigh|outside|inside)/;
// A round belly: its middle and how far it reaches from there, metres. The chest goes up and out for it.
const BELLY = /^(belly|navel|under|rib|flank|handle)/, MIDDLE = [0, -0.220, 0.080], REACH = [0.300, 0.195, 0.310];
const CHEST = /^(pec|tip|inner|outer)/, CHEST_GOES = [0.007, 0.036, 0.012];
// The upper arms feel less of it than the rest, or they would hang down over his elbows.
const ARM = /^(biceps|triceps)/, ARMS_FEEL = 0.4;
// Where beard and bobble float, metres from where they hang, and how far and how slowly they stray from there. feels: how
// much of the lost weight they are to show elsewhere, so that the beard does not blow into his face.
const FLOATS = {
  chin: { goes: [0, 0.022, 0.050], strays: [0.018, 0.012, 0.014], every: [5.3, 3.9, 6.7], feels: 0.45 },
  bobble: { goes: [0.120, 0.085, 0.020], strays: [0.030, 0.045, 0.035], every: [6.1, 4.7, 5.9], feels: 1 },
};
// He does something of his own accord after so many seconds without a hand on him.
const IDLE_S = 6, HANDS_S = 2.5;

const calm = matchMedia("(prefers-reduced-motion: reduce)");
let it = null;

// ---- what is heard

const say = (name, more) => play(name, { by: BY, ...more });
const about = (spread) => 1 + spread * (2 * Math.random() - 1);
function plop() {
  say("pop", { hz: 190, gain: 0.35 });
  say("snow", { gain: 0.2 });
}
function creak() {
  say("gravity_creak", { gain: 0.3, rate: about(0.12) });
}

// A sound that goes round: wave(seconds, hiss) is asked from a little before its beginning, so that filters are awake there,
// and the hiss comes round again, too.
function* round(rate, seconds, wave) {
  const out = new Float32Array(Math.round(seconds * rate)), { length } = out, { even } = dice(17), hiss = Float32Array.from(out, () => 2 * even() - 1);
  for (let i = -Math.round(0.3 * rate); i < length; i++) {
    const y = wave(i / rate, hiss[(i + length) % length]);
    if (i >= 0) out[i] = y;
    if (i % 1024 === 0) yield;
  }
  return level(out, 0.9, false);
}

// One note of a slide whistle, breath and all. How the pull changes plays it.
const WHISTLE_HZ = 520;
function* whistle(rate) {
  const breath = band(rate, WHISTLE_HZ, 130), puff = band(rate, 3 * WHISTLE_HZ, 500);
  yield; // the turn is worked out in whole waves
  return yield* round(rate, 2, (t, hiss) => {
    const turn = TAU * WHISTLE_HZ * t + 0.55 * Math.sin(TAU * 5.5 * t);
    return Math.sin(turn) + 0.10 * Math.sin(2 * turn) + 0.05 * Math.sin(3 * turn) + 0.9 * breath(hiss) + 0.10 * puff(hiss);
  });
}

// Far from everything: a hollow chord that comes and goes, and somebody plays the theremin, very far away.
function* space(rate) {
  const seconds = 16, chord = [[55, 0.5, 1], [82.5, 0.8, 2], [123.5, 0.55, 3], [165, 0.4, 2], [185, 0.25, 5], [247, 0.16, 3]], air = band(rate, 760, 300);
  const tune = [[3, 330], [4.6, 494], [6.4, 440], [7.6, 392], [9.2, 370], [11.2, 330]];
  let turn = 0;
  return yield* round(rate, seconds, (t, hiss) => {
    let sum = 0.05 * air(hiss) * (1 + 0.6 * Math.sin(TAU * 2 * t / seconds));
    for (const [hz, loud, times] of chord) sum += loud * Math.sin(TAU * hz * t) * (0.55 + 0.45 * Math.sin(TAU * times * t / seconds + hz));
    const k = Math.max(0, tune.findLastIndex(([at]) => at <= t)), [at, hz] = tune[k], before = tune[Math.max(0, k - 1)][1];
    turn += (before + (hz - before) * ease((t - at) / 0.45)) * (1 + 0.012 * Math.sin(TAU * 5.4 * t)) / rate;
    return sum + 0.34 * ease((t - 3) / 1.5) * ease((13 - t) / 1.8) * (Math.sin(TAU * turn) + 0.18 * Math.sin(2 * TAU * turn));
  });
}

// The weight of a very large planet.
function* press(rate) {
  const seconds = 8, low = band(rate, 62, 40), deep = dull(rate, 110), wood = band(rate, 210, 60);
  return yield* round(rate, seconds, (t, hiss) => {
    const surge = 0.7 + 0.3 * Math.sin(TAU * 2 * t / seconds) * Math.sin(TAU * 3 * t / seconds + 1);
    return surge * (5 * low(hiss) + 3 * deep(hiss) + 0.8 * wood(hiss)) + 0.5 * Math.sin(TAU * 41 * t) * surge;
  });
}

// Leather and boards that take more than they were made for: they slip a little, stick, and slip again.
function* creaking(rate, { take = 1 } = {}) {
  const seconds = 0.55 + 0.12 * take, out = new Float32Array(Math.ceil(seconds * rate)), random = dice(40 + take);
  const tones = [[390, 90], [880, 130], [1650, 240], [2700, 420]].map(([hz, wide]) => band(rate, hz * (1 + 0.1 * random.bell()), wide));
  let turn = 1, uneven = 1;
  yield* fill(out, rate, (t) => {
    const u = t / seconds, hz = (34 + 62 * Math.sin(Math.PI * u ** (0.7 + 0.25 * take))) * uneven;
    turn += hz / rate;
    let slip = 0;
    if (turn >= 1) {
      turn -= 1;
      uneven = 1 + 0.12 * random.bell();
      slip = 0.7 + 0.5 * random.even();
    }
    const push = slip * Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.6;
    return tones.reduce((sum, tone, k) => sum + [1, 1.2, 0.9, 0.4][k] * tone(push), 0);
  });
  return level(out, 0.9);
}
addSound("gravity_whistle", { make: whistle, hz: WHISTLE_HZ, round: true });
addSound("gravity_space", { make: space, round: true });
addSound("gravity_press", { make: press, round: true });
addSound("gravity_creak", { make: creaking, takes: [{ take: 1 }, { take: 2 }, { take: 3 }] });

// The whistle is the higher the less pulls, and is heard while that changes.
function pipe(dt) {
  const hz = 1150 / (1 + 1.2 * pullNow()), fast = Math.abs(Math.log2(hz / it.hz)) / dt, loud = 0.22 * Math.min(1, fast / 1.4);
  it.hz = hz;
  it.quiet = fast > 0.04 ? 0 : it.quiet + dt;
  if (it.quiet > 0.6) {
    it.whistle?.stop(0.2);
    it.whistle = null;
  } else {
    it.whistle ??= say("gravity_whistle", { gain: 0, hz });
    it.whistle?.set({ gain: loud, rate: hz / WHISTLE_HZ }, 0.06);
  }
}

// What is to be heard in this world. It is asked for until it is ready.
function breathe() {
  const { air } = WORLDS[it.world];
  if (it.air?.of !== air) {
    it.air?.voice.stop(1.2);
    it.air = null;
  }
  if (it.air || !air) return;
  const [name, gain, rate] = air, voice = say(name, { gain, rate, fade: 2 });
  if (voice) it.air = { of: air, voice };
}

// ---- how he holds himself

function along(line, t) {
  if (t <= line[0][0]) return line[0][1];
  for (let k = 1; k < line.length; k++) {
    const [to, far] = line[k], [from, near] = line[k - 1];
    if (t < to) return near + (far - near) * ease((t - from) / (to - from));
  }
  return line.at(-1)[1];
}

function act(name, size = 1) {
  const { do: also = [], ...parts } = ACTS[name], lines = Object.entries(parts);
  for (const [at, run] of also) later(at, run);
  if (!calm.matches) it.acts.push({ lines, size, from: frame.to, level: new Glide(1), long: Math.max(...lines.map(([, line]) => line.at(-1)[0])) });
}

function stand(t, to) {
  it.combing = false;
  for (const name of NAMES) {
    const share = it.shares[name].at, { stand: held, bob } = WORLDS[name];
    if (share < 1e-3) continue;
    for (const part in held) to[part] += share * held[part];
    if (calm.matches) continue;
    for (const part in bob) to[part] += share * bob[part][0] * Math.sin(TAU * t / bob[part][1] + bob[part][1]);
  }
  let shake = 0;
  for (const one of it.acts) for (const [part, line] of one.lines) {
    const far = one.level.at * one.size * along(line, t - one.from);
    if (part === "shake") shake += far;
    else to[part] += far;
  }
  to.rise += SHAKE.rise * shake * Math.sin(TAU * SHAKE.hz * t);
  to.turn += SHAKE.turn * shake * Math.sin(TAU * SHAKE.hz * t + 1);
  // tipped over his eyes it sits higher, or his head would come through the fold in it
  to.hatRise = Math.max(to.hatRise, 0.11 * (to.hatTip - 0.09));
  it.hatUp = to.hatRise;
}

// ---- from world to world

const later = (seconds, run) => it.cues.push({ at: frame.to + seconds, run });
const pullNow = () => 1 - extra.y / EARTH;
const go = (seconds) => NAMES.forEach((name) => it.shares[name].to(name === it.world ? 1 : 0, seconds));

function turn(to) {
  const { pull, light, loud } = WORLDS[to], jump = pull - pullNow();
  it.world = to;
  it.cues = [];
  it.line?.drop();
  for (const one of it.acts) one.level.to(0, 0.3);
  duck(BY, loud, 1);
  it.idleAt = Infinity;
  if (calm.matches) {
    houseLight(BY, light, 1);
    gravity(BY, pull, 2);
    go(2);
  } else if (jump < 0) swell(pull, light, jump);
  else settle(pull, light, jump);
  later(1.8, arrive);
}

// Lighter: he sinks a little first, then it goes out of him. From Jupiter it goes all at once.
function swell(pull, light, jump) {
  const sudden = jump < -1.2 && pull > 0.9;
  it.falls.to(0, 0.1);
  gravity(BY, Math.min(HEAVIEST, 1.25 * pullNow()), 0.2);
  act("dip");
  houseLight(BY, light, sudden ? 0.6 : 2.4);
  later(0.28, () => {
    gravity(BY, sudden ? 0.55 : pull, sudden ? 0.25 : 2.1);
    go(sudden ? 0.4 : 2.6);
    if (sudden) later(0.35, () => gravity(BY, pull, 0.8));
    act(sudden ? "pop" : "lift", sudden || pull < 0.1 ? 1 : 0.35);
  });
}

// Heavier: for a moment he hangs there, then it all comes down.
function settle(pull, light, jump) {
  const hard = Math.min(1, jump / 1.5);
  it.falls.to(1, 0.1);
  gravity(BY, 0.55 * pullNow(), 0.25);
  act("hang");
  later(0.36, () => {
    houseLight(BY, light, 0.4);
    gravity(BY, Math.min(HEAVIEST, pull + 0.35 * jump), 0.10);
    go(0.35);
    act("oof", hard);
    say("thump", { gain: 0.8 * hard });
    if (it.world === "Jupiter") later(0.9, () => act("strain"));
    if (it.world === "Earth") act("phew");
  });
  if (hard > 0.3) later(0.52, () => say("oof", { gain: 0.9 * hard, rate: pull > 2 ? 0.86 : 1 }));
  later(0.9, () => gravity(BY, pull, 0.7));
}

function arrive() {
  const { world, seen } = it, { words, idle } = WORLDS[world];
  if (!seen.has(world)) it.line = caption(words);
  seen.add(world);
  if (world === "Moon" || world === "Mars") act(idle[0]);
  it.idleAt = frame.to + IDLE_S * about(0.3) + 3;
}

function potter() {
  const { idle } = WORLDS[it.world];
  if (frame.to < it.idleAt || !idle.length || calm.matches) return;
  if (handsOff() < HANDS_S) {
    it.idleAt = frame.to + HANDS_S;
    return;
  }
  act(idle[it.turns++ % idle.length]);
  it.idleAt = frame.to + 2 * IDLE_S * about(0.3);
}

// ---- his springs

const mix = (key) => NAMES.reduce((sum, name) => sum + it.shares[name].at * WORLDS[name][key], 0);

// The push on every mass that holds him in a shape: he is put into it for an instant, and how fast he starts back says it.
function pushFor(shape) {
  const { moved, speed, was } = flesh, kept = [moved, speed, was].map((list) => list.slice()), t = 1e-5;
  moved.set(shape);
  speed.fill(0);
  flesh.step(t, { x: 0, y: 0, z: 0 });
  const push = speed.map((v) => -v / t);
  [moved, speed, was].forEach((list, k) => list.set(kept[k]));
  return push;
}

function roundShape() {
  const { n, names, place } = flesh, shape = new Float64Array(3 * n);
  names.forEach((name, i) => {
    const at = place.subarray(3 * i, 3 * i + 3);
    if (CHEST.test(name)) shape.set(CHEST_GOES.map((far, k) => (k ? far : far * Math.sign(at[0]))), 3 * i);
    if (!BELLY.test(name)) return;
    const from = MIDDLE.map((middle, k) => (at[k] - middle) / REACH[k]), far = Math.hypot(...from);
    MIDDLE.forEach((middle, k) => { shape[3 * i + k] = middle + REACH[k] * from[k] / far - at[k]; });
  });
  return shape;
}

function readSprings() {
  const { names, place, hold, drag, strong, bulge, pairs, wholes } = flesh, free = names.map((name) => !COVERED.test(name));
  return {
    free, shaped: names.map((name) => BELLY.test(name) || CHEST.test(name)), high: names.map((_, i) => highAt(place[3 * i + 1])),
    feels: names.map((name) => (ARM.test(name) ? ARMS_FEEL : 1)),
    ties: Array.from(strong, (_, p) => free[pairs[2 * p] / 3] && free[pairs[2 * p + 1] / 3]),
    hold: hold.slice(), drag: drag.slice(), strong: strong.slice(), bulge: bulge.slice(),
    wholes: wholes.map(({ some, stiff, slow }) => ({ stiff, slow, free: free[some[0] / 3] })),
    swing: Object.entries(FLOATS).map(([name, floats]) => ({ s: mass[name], w: mass[name].w, high: highAt(mass[name].centre.y), floats })),
  };
}

function soften(slow) {
  if (slow === it.slow) return;
  it.slow = slow;
  const { was } = it, less = slow * slow;
  was.free.forEach((free, i) => {
    if (!free) return;
    flesh.hold[i] = was.hold[i] * less;
    flesh.drag[i] = was.drag[i] * slow;
    flesh.bulge[i] = was.bulge[i] * less;
  });
  was.ties.forEach((free, p) => { if (free) flesh.strong[p] = was.strong[p] * less; });
  was.wholes.forEach(({ stiff, slow: drag, free }, k) => { if (free) Object.assign(flesh.wholes[k], { stiff: stiff * less, slow: drag * slow }); });
  for (const { s, w } of was.swing) s.w = w * slow;
}

// ---- what pulls at him where

const highAt = (y) => Math.min(1, Math.max(0, (y - LOW) / (HIGH - LOW)));
// The pull that is felt at a height, from 0 at the belt to 1 at the hat: what it was there a moment ago.
const pullAt = (high) => it.pulls[(it.at - Math.round(STEP_HZ * (GOES * high * (1 - it.falls.at) + COMES * (1 - high) * it.falls.at)) + KEPT) % KEPT];

function step(t, time) {
  const { shares, falls, acts, was } = it, { n, push } = flesh;
  for (const name of NAMES) shares[name].step(t);
  falls.step(t);
  for (const one of acts) one.level.step(t);
  it.at = (it.at + 1) % KEPT;
  it.pulls[it.at] = extra.y;
  soften(mix("slow"));
  const less = it.slow * it.slow, round = mix("round"), floats = Math.max(0, round);
  // a phone that is tilted or shaken moves soft springs farther, but not out of all proportion
  const shaken = it.slow - 1;
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    if (!was.free[i]) {
      push[j + 1] -= extra.y;
      continue;
    }
    const shaped = was.shaped[i] ? round : 0;
    push[j] += less * shaped * it.push[j] + shaken * drive.x;
    push[j + 1] += less * (shaped * it.push[j + 1] + (1 - shaped) * was.feels[i] * pullAt(was.high[i])) - extra.y + shaken * drive.y;
    push[j + 2] += less * shaped * it.push[j + 2] + shaken * drive.z;
  }
  for (const { s, w, high, floats: { goes, strays, every, feels } } of was.swing) {
    const there = (k) => floats * less * w * w * (goes[k] + it.waves * strays[k] * Math.sin(TAU * time / every[k] + k));
    s.v.x += t * there(0);
    s.v.y += t * (there(1) + s.type.feel * (less * (1 - floats) * feels * pullAt(high) - extra.y));
    s.v.z += t * there(2);
  }
}

// Hair feels the pull a moment later, too, and in Space it sways like weeds in a slow sea. All else that a wind would move
// has its share already, but for the bells, which drift about on their rings. The hair asks last in every picture.
function sea(x, y, z, push, t) {
  const { waves } = it;
  if (!it.combing) {
    if (waves < 0.01 || Math.abs(x) < 0.1 || z < 0.2 || y < -0.06 || y > 0.06) return;
    const side = x > 0 ? 0 : 2.1;
    push.x += waves * 5 * Math.sin(0.9 * t + side);
    push.y += waves * 5 * Math.sin(0.7 * t + 1.7 * side);
    push.z += waves * 5 * (0.5 + 0.5 * Math.sin(0.55 * t + side));
    return;
  }
  // the beard's ends hang more loosely than fur, and spread out to both sides instead of rising into his face
  const beard = y > 0.12 && z > 0.05, much = waves * (beard ? 5 : 20), wide = Math.max(-1, Math.min(1, 9 * (x - it.middle)));
  push.y += (beard ? Math.min(3, pullAt(highAt(y))) : pullAt(highAt(y))) - extra.y;
  if (waves < 0.01) return;
  const one = 6 * y + 2.5 * x - 1.25 * t, two = 9 * x - 4 * y + 0.83 * t;
  push.x += much * (0.7 * Math.sin(one) + 0.5 * Math.sin(two) + (beard ? 1.6 : 0.5) * wide);
  push.y += much * (0.5 * Math.sin(one + 1.4) - (beard ? 1.3 : 0));
  push.z += much * (0.5 + 0.5 * Math.sin(two + 0.7));
}

// ---- his bare head

// Where his hat sits the baked light is black, on his skin and in the hat. So while it is off, the top of his head is drawn
// once more with the light it would have without a hat, from the first height up not at all, from the second on in full;
// and the hat gets a lining: a dome round `middle`, `half` as large, whose edge follows the brim's: so much lower on his
// left and higher in front, metres. It covers the dark hair inside the brim, which is up to `over` steps of depth nearer.
const BARE = [0.385, 0.412], BAKED = "baked *= baked * uLightScale;";
const LINING = { middle: [0, 0.419, 0.059], half: [0.084, 0.100, 0.107], slant: [-0.007, 0.0145], tint: [0.24, 0.014, 0.016], over: 10000 };

function bareHead({ scene, parts: { body, hat }, prepare: ready }) {
  const { geometry: whole, material: skin } = body, { position } = whole.attributes, { array } = whole.index, some = [];
  for (let f = 0; f < array.length; f += 3) if (position.getY(array[f]) > BARE[0]) some.push(array[f], array[f + 1], array[f + 2]);
  const geometry = new THREE.BufferGeometry().setIndex(some);
  // the same points as his own, by the same numbers
  geometry.attributes = whole.attributes;
  const { vertexShader, fragmentShader, uniforms, defines } = skin;
  const material = new THREE.ShaderMaterial({
    vertexShader, uniforms, defines: { ...defines }, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    fragmentShader: fragmentShader.replace(BAKED, `${BAKED}
  baked = mix(baked, 0.9 * (keyOn(before) + othersOn(before)), smoothstep(${BARE[0]}, ${BARE[1]}, vRestAt.y));`),
  });
  const pate = new THREE.SkinnedMesh(geometry, material), lining = hatLining();
  pate.bind(body.skeleton, body.bindMatrix);
  pate.frustumCulled = pate.visible = lining.visible = false;
  scene.add(pate);
  const { bones, boneInverses } = hat.skeleton, k = bones.findIndex(({ name }) => name === "hat");
  lining.matrixAutoUpdate = false;
  lining.matrix.copy(boneInverses[k]);
  bones[k].add(lining);
  ready(pate);
  ready(lining);
  let dressed = skin.version;
  return {
    show(on) {
      pate.visible = lining.visible = on;
      // snow, party lights and quality change his skin's shader, and this one is to keep up
      if (dressed === skin.version) return;
      dressed = skin.version;
      material.defines = { ...skin.defines };
      material.needsUpdate = true;
    },
    end() {
      for (const one of [pate, lining]) one.removeFromParent();
      for (const one of [material, lining.geometry, lining.material]) one.dispose();
      geometry.attributes = {};
      geometry.dispose();
    },
  };
}

// Seen from inside only, and darker the deeper in and close to his head.
function hatLining() {
  const { middle: [x, y, z], half: [wide, high, deep], slant: [left, front], tint, over } = LINING, dome = new THREE.SphereGeometry(1, 32, 12, 0, TAU, 0, Math.PI / 2);
  const { position: { array: at, count }, normal: { array: way } } = dome.attributes, color = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) color.fill((1 - 0.75 * at[3 * i + 1]) * Math.min(1, 0.25 + 1.9 * at[3 * i + 1]), 3 * i, 3 * i + 3);
  dome.applyMatrix4(new THREE.Matrix4().set(-wide, 0, 0, x, -left, high, front, y, 0, 0, deep, z, 0, 0, 0, 1));
  dome.setAttribute("color", new THREE.BufferAttribute(color, 3));
  way.forEach((v, i) => { way[i] = -v; });
  const mesh = new THREE.Mesh(dome);
  Object.assign(toyMaterial(mesh, "glossy", { tint, rough: 0.9 }), { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -over });
  return mesh;
}

// ---- the wheel

// A small round picture before each name; Space has a star.
const STAR = "polygon(50% 0, 59% 41%, 100% 50%, 59% 59%, 50% 100%, 41% 59%, 0 50%, 41% 41%)";
function drawWorlds(wheel) {
  wheel.querySelectorAll("span").forEach((name, i) => {
    const disc = document.createElement("b"), world = NAMES[i];
    Object.assign(disc.style, {
      display: "inline-block", width: "1.0625rem", height: "1.0625rem", marginRight: "0.3125rem", verticalAlign: "-0.1875rem", borderRadius: "50%",
      background: WORLDS[world].disc.join(), ...(world === "Space" ? { clipPath: STAR } : { boxShadow: "inset -0.1875rem -0.125rem 0.3125rem rgb(12 7 4 / 0.7)" }),
    });
    name.prepend(disc);
  });
}

// ----

export function start(stage) {
  it = {
    world: "Earth", shares: Object.fromEntries(NAMES.map((name) => [name, new Glide(name === "Earth" ? 1 : 0)])), falls: new Glide(0),
    ends: [], cues: [], acts: [], seen: new Set(), line: null, idleAt: Infinity, turns: 0, slow: 1, waves: 0, combing: false, middle: 0, pulls: new Float64Array(KEPT), at: 0, hatUp: 0,
    hz: 1, quiet: 1, whistle: null, air: null, push: pushFor(roundShape()), was: readSprings(), head: bareHead(stage),
  };
  it.wheel = dial({ label: "Gravity", stops: NAMES, at: "Earth", onTurn: turn });
  drawWorlds(it.wheel);
  dock(BY, it.wheel);
  it.ends = [onStep(step), onSound((on) => on && prepare("gravity_whistle", "thump", "oof", "ooh", "phew", "pop", "gravity_creak", "gravity_space", "gravity_press", "mmm", "snow"))];
  pose(BY, stand);
  wind(BY, sea);
  later(FIRST_S, () => {
    it.wheel.at = "Space";
    turn("Space");
  });
}

export function update(dt) {
  it.combing = true;
  it.middle = mass.chin.bone.matrixWorld.elements[12];
  it.waves = calm.matches ? 0 : mix("sea");
  it.head.show(it.hatUp > 0.004);
  it.acts = it.acts.filter(({ from, long, level: { at } }) => frame.to < from + long && at > 0);
  const due = it.cues.filter(({ at }) => at <= frame.to);
  it.cues = it.cues.filter(({ at }) => at > frame.to);
  for (const { run } of due) run();
  potter();
  pipe(Math.max(dt, 1e-3));
  breathe();
}

export function pause() {
  channel(BY, 0, 0.2);
  // his hat may be off in what is shown instead of him
  it.head.show(true);
}

export function resume() {
  channel(BY, 1, 0.5);
}

export function stop() {
  // it may have failed on its way in
  if (!it) return;
  for (const end of it.ends) end();
  it.head.end();
  it.line?.drop();
  soften(1);
  it = null;
}
