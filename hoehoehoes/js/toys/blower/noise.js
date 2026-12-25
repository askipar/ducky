// What the blower sounds like: a small two-stroke that is long past its best, the air it moves, and what that does to a
// beard. The engine is three loops of the same motor, ticking over, revving freely and working hard, that fade into one
// another; how fast they are played is how fast it turns.
//
//   const noise = new Noise(by)
//     noise.run({ speed, blow, load, flap, pan })   once a picture. speed: 0 stands still, 0.2 ticks over, 1 screams; blow,
//                                                   load and flap, 0 to 1: the air, how hard it has to work, what flutters
//     noise.once(name, options)                     one of the names below, as play() of sound.js takes them
//     noise.hush()                                  all of it falls silent
import { addSound, play, prepare } from "../../sound.js";
import { band, dice, dull, ease, fill, level, TAU, wander } from "../../signal.js";

const { ceil, exp, max, min, round, sin, tanh } = Math;
const blank = (rate, seconds) => new Float32Array(ceil(rate * seconds));

// A motor that goes round and round without a seam. Every turn is one bang of the exhaust, no two alike, that rings in the
// muffler and rattles what is loose. hz: how many a second; turns: how many of them there are in the loop; rough: how
// uneven they are; lame: how many of them hardly fire; tones: what rings, [hz, width, how loud].
function* motor(rate, { hz, turns, seed, rough, lame, snap, drive, tones, rattle }) {
  const random = dice(seed), long = round(turns * rate / hz), out = new Float32Array(long), hits = [];
  for (let k = 0; k < turns; k++) {
    const weak = random.even() < lame;
    hits.push({ at: (k + rough * 0.10 * random.bell()) * long / turns, loud: (weak ? 0.32 : 1) * (1 + rough * 0.28 * random.bell()) * (k % 2 ? 1 - 0.18 * rough : 1), hiss: 0.6 + 0.8 * random.even() });
  }
  hits.sort((a, b) => a.at - b.at);
  const rings = tones.map(([f, wide, loud]) => [band(rate, f, wide), loud]), loose = band(rate, 3100, 900), soft = dull(rate, 5200);
  // twice round: what rang at the end of the first time is there at the start of the second
  for (let pass = 0; pass < 2; pass++) {
    let k = hits.length - 1, from = hits[k].at - long, next = 0;
    for (let i = 0; i < long; i++) {
      while (next < hits.length && hits[next].at <= i) [k, from, next] = [next, hits[next].at, next + 1];
      const t = (i - from) / rate, { loud, hiss } = hits[k], air = random.even() * 2 - 1;
      const bang = loud * min(1, t / 0.0004) * (exp(-t / snap) - 0.45 * exp(-t / (3.2 * snap)) + 0.34 * hiss * air * exp(-t / (1.5 * snap)));
      let y = 0.55 * bang;
      for (const [ring, share] of rings) y += share * ring(bang);
      y += rattle * loose(air * loud * (exp(-t / 0.0030) + 0.5 * exp(-((((t * hz) % 1) - 0.55) ** 2) / 0.004)));
      y = soft(tanh(drive * y));
      if (pass) out[i] = y;
      if (i % 1536 === 1535) yield;
    }
  }
  return level(out, 0.9, false);
}

const MOTORS = {
  blower_idle: { hz: 47, turns: 118, seed: 11, rough: 1, lame: 0.20, snap: 0.0021, drive: 1.3, rattle: 0.60, tones: [[96, 60, 0.7], [205, 90, 1.1], [430, 170, 1.3], [1150, 450, 1.0]] },
  blower_free: { hz: 112, turns: 212, seed: 12, rough: 0.45, lame: 0.02, snap: 0.0011, drive: 1.5, rattle: 0.32, tones: [[228, 110, 0.8], [455, 170, 1.2], [900, 320, 1.3], [1700, 650, 1.0]] },
  blower_works: { hz: 100, turns: 188, seed: 13, rough: 0.75, lame: 0.05, snap: 0.0017, drive: 1.7, rattle: 0.26, tones: [[105, 55, 0.7], [205, 90, 0.8], [410, 160, 1.4], [820, 340, 1.4], [1500, 600, 0.8]] },
};
for (const [name, about] of Object.entries(MOTORS)) addSound(name, { make: (rate) => motor(rate, about), round: true });

// Lays the end of a sound over its beginning, so that it goes round without a seam.
function around(data, rate, top, seconds = 0.4) {
  const over = ceil(seconds * rate), count = data.length - over, out = data.slice(0, count);
  for (let i = 0; i < over; i++) out[i] = data[i] * Math.sqrt(i / over) + data[count + i] * Math.sqrt(1 - i / over);
  return level(out, top, false);
}

// The air: a broad rush, and the blades of the fan singing in it.
addSound("blower_air", { round: true, *make(rate) {
  const seconds = 3.4, out = blank(rate, seconds), random = dice(21), low = band(rate, 420, 520), mid = band(rate, 1500, 1700), high = band(rate, 4200, 4200), veer = wander(random, 5, seconds), waver = wander(random, 9, seconds);
  let turn = 0;
  yield* fill(out, rate, (t) => {
    const hiss = random.even() * 2 - 1;
    turn += TAU * 1310 * (1 + 0.004 * waver(t)) / rate;
    return (1.5 * low(hiss) + 1.0 * mid(hiss) + 0.42 * high(hiss)) * (1 + 0.16 * veer(t)) + 0.050 * sin(turn) + 0.026 * sin(1.5 * turn + 0.4 * waver(t)) + 0.022 * sin(2 * turn);
  });
  return around(out, rate, 0.75);
} });

// Lips, cheeks and a beard in a gale.
addSound("blower_flap", { round: true, *make(rate) {
  const seconds = 2.6, out = blank(rate, seconds), random = dice(31), wet = band(rate, 330, 260), slack = band(rate, 780, 500), deep = band(rate, 120, 70), haste = wander(random, 2.4, seconds), loud = wander(random, 5.5, seconds);
  let turn = 0, size = 1;
  yield* fill(out, rate, (t) => {
    turn += (24 + 6 * haste(t)) / rate;
    if (turn >= 1) [turn, size] = [turn - 1, 0.55 + 0.75 * random.even()];
    // open, and shut with a smack
    const beat = size * (exp(-turn / 0.10) + 0.30 * exp(-(((turn - 0.46) / 0.09) ** 2))), hiss = random.even() * 2 - 1;
    return (1.7 * wet(hiss * beat) + 1.0 * slack(hiss * beat * beat) + 1.6 * deep(beat * 0.5 * (1 + hiss))) * (0.72 + 0.38 * loud(t));
  });
  return around(out, rate, 0.8);
} });

// The cord: it rips the motor round, which coughs a few times, and runs back in. catches: this time it starts.
addSound("blower_pull", { takes: [{ take: 0 }, { take: 1, catches: true }], *make(rate, { take, catches = false }) {
  const seconds = catches ? 0.46 : 0.98, out = blank(rate, seconds), random = dice(41 + take), body = band(rate, 230, 170), wheeze = band(rate, 760, 640), rope = band(rate, 2300, 1500), pawl = band(rate, 3600, 900);
  const chuffs = [0.020];
  while (chuffs.at(-1) < (catches ? 0.30 : 0.62)) chuffs.push(chuffs.at(-1) + (chuffs.length < 6 ? 0.040 - 0.002 * chuffs.length : 0.052 + 0.030 * (chuffs.length - 6)));
  let turn = 0;
  yield* fill(out, rate, (t) => {
    const hiss = random.even() * 2 - 1, drawn = t < 0.21 ? ease(t / 0.02) * ease((0.21 - t) / 0.03) : 0, back = catches ? 0 : ease((t - 0.30) / 0.05) * ease((0.78 - t) / 0.12);
    let chuff = 0;
    for (const at of chuffs) if (t >= at) chuff += min(1, (t - at) / 0.002) * exp(-(t - at) / 0.013) * (at < 0.25 ? 1 : 0.8 * exp(-(at - 0.25) / 0.30));
    turn += (150 * drawn * (1.25 - t) + 74 * back * (1.2 - 0.6 * t)) / rate;
    const tooth = exp(-(turn % 1) * 7);
    return 2.6 * body(hiss * chuff) + 1.1 * wheeze(hiss * chuff) + 0.9 * rope(hiss * drawn) * (0.35 + tooth) + 0.8 * pawl(hiss * tooth * (0.8 * drawn + 0.55 * back));
  });
  return level(out, 0.85);
} });

// It fires into its own exhaust. take: once, to start; or it chokes, a string of them that peters out.
addSound("blower_bang", { takes: [{ take: 0 }, { take: 1 }], *make(rate, { take }) {
  const bangs = take ? [[0, 0.75], [0.115, 1], [0.205, 0.5], [0.34, 0.8], [0.52, 0.34], [0.70, 0.22]] : [[0, 1]], out = blank(rate, take ? 1.0 : 0.42), random = dice(51 + take), pipe = band(rate, 178, 90), can = band(rate, 640, 420), crack = band(rate, 2100, 2200);
  yield* fill(out, rate, (t) => {
    let hit = 0, thud = 0;
    for (const [at, loud] of bangs) {
      if (t < at) continue;
      const u = t - at;
      hit += loud * min(1, u / 0.0006) * exp(-u / 0.017);
      thud += loud * sin(TAU * (62 * u + 1.5 * (1 - exp(-u / 0.016)))) * exp(-u / 0.060);
    }
    const hiss = random.even() * 2 - 1;
    return tanh(1.8 * (1.6 * pipe(hiss * hit) + 2.0 * can(hiss * hit) + 2.0 * crack(hiss * hit * hit) + 0.42 * thud));
  });
  return level(out, 0.9);
} });

// A hat full of air lands on a head: felt, a thud, and a puff out of the brim.
addSound("blower_hat", { *make(rate) {
  const out = blank(rate, 0.40), random = dice(61), felt = band(rate, 620, 700), puff = band(rate, 1500, 1500), skull = band(rate, 240, 120);
  yield* fill(out, rate, (t) => {
    const hiss = random.even() * 2 - 1, smack = exp(-t / 0.007) * ease(t / 0.001);
    return 2.6 * felt(hiss * smack) + 0.8 * skull(smack) + 0.5 * sin(TAU * (88 * t + 1.9 * (1 - exp(-t / 0.018)))) * exp(-t / 0.050) + 1.0 * puff(hiss * ease((t - 0.006) / 0.02) * exp(-t / 0.055));
  });
  return level(out, 0.9);
} });

const LOOPS = ["blower_idle", "blower_free", "blower_works", "blower_air", "blower_flap"];
// The pitch, as times that at which the loops were made: how many turns a second it does at rest and at most.
const SLOW = 47, FAST = 128;

export class Noise {
  constructor(by) {
    this.by = by;
    this.voices = {};
    prepare("blower_pull", "blower_bang", "blower_idle", "blower_free", "blower_air", "blower_works", "blower_flap", "blower_hat");
  }

  run({ speed, blow, load, flap, pan }) {
    const turns = speed < 0.2 ? SLOW * max(0.3, speed / 0.2) : SLOW + (speed - 0.2) / 0.8 * (FAST - SLOW), on = min(1, speed / 0.12), revs = ease((speed - 0.24) / 0.26);
    const works = revs * (0.25 + 0.75 * load);
    const now = {
      blower_idle: { gain: 0.58 * on * (1 - revs), rate: turns / 47 },
      blower_free: { gain: 0.54 * on * revs * (1 - 0.65 * works), rate: turns / 112 },
      blower_works: { gain: 0.62 * on * works, rate: turns / 100 },
      blower_air: { gain: 0.42 * blow ** 1.2, rate: 0.62 + 0.44 * speed },
      blower_flap: { gain: 0.42 * flap, rate: 0.82 + 0.30 * blow },
    };
    for (const name of LOOPS) {
      const { gain, rate } = now[name], voice = this.voices[name] ??= gain > 0.003 ? play(name, { by: this.by, gain: 0, rate, pan }) : null;
      voice?.set({ gain, rate, pan }, 0.05);
    }
  }

  once(name, options) {
    return play(name, { by: this.by, ...options });
  }

  hush() {
    for (const voice of Object.values(this.voices)) voice?.stop(0.12);
    this.voices = {};
  }
}
