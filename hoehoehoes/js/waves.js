// Every sound but his voice, worked out sample by sample: rubber, slaps, bells, and what the toys need. Nothing here knows
// about the page, so it also runs in node. All are generators, see signal.js: they take the rate in samples a second and
// what makes the sound this one and not another, and return samples from -1 to 1. Those that go round and round without a
// seam say so.
import { band, dice, dull, ease, fill, level, TAU, wander } from "./signal.js";

const { abs, ceil, cos, exp, max, min, sin, sqrt } = Math;
const blank = (rate, seconds) => new Float32Array(ceil(rate * seconds));

// Adds a struck thing's own tones, each [hz, how loud, seconds until it is down to a third], from the moment `at`.
function ringing(out, rate, tones, at = 0, gain = 1) {
  const from = Math.round(at * rate);
  for (const [hz, loud, lasts] of tones) {
    if (hz > 0.46 * rate) continue;
    const r = exp(-1 / (lasts * rate)), b = 2 * r * cos(TAU * hz / rate), c = r * r, end = min(out.length, from + ceil(7 * lasts * rate));
    let before = 0, y = gain * loud * sin(TAU * hz / rate);
    for (let i = from; i < end; i++) {
      out[i] += y;
      const next = b * y - c * before;
      before = y;
      y = next;
    }
  }
  return out;
}

// Boink: rubber that is struck, gives, and springs back. Its hollow opens and shuts as it wobbles, which is what says
// "oing". hz: how low; hard: 0 to 1, how far it wobbles and how long.
export function* boink(rate, { hz = 110, hard = 0.8 } = {}) {
  const lasts = 0.108 + 0.053 * hard, out = blank(rate, 4.2 * lasts), random = dice(hz), low = band(rate, 250, 25), high = band(rate, 1000, 80), knock = band(rate, 660, 660);
  // the lower the note, the bigger the hollow; a higher one wobbles less
  const size = min(1, hz / 110) ** 1.1, wobble = 0.184 * (0.35 + 0.65 * hard) * min(1, (110 / hz) ** 3), sharp = 8.3, even = (1 - exp(-sharp)) / sharp;
  let turn = 0;
  yield* fill(out, rate, (t, i) => {
    const swing = exp(-t / 0.163), sway = cos(TAU * 5.87 * (t + 0.3 * t * t) + 0.53);
    turn += hz * (1 + (0.14 + 0.26 * hard) * exp(-t / 0.026) + wobble * swing * sway - 0.26 * ease(t / lasts / 3)) / rate;
    if (turn >= 1) turn--;
    if (i % 16 === 0) {
      const open = ease(t / 0.14) * (0.45 + 0.55 * swing * (0.5 + 0.5 * sway)), one = size * (213 + 304 * open), two = size * (971 + (560 + 684 * hard) * open);
      low.tune(one, one / 10.5);
      high.tune(two, two / 12.7);
    }
    // each turn is a snap that dies away at once, as of a rubber band
    const snap = (exp(-turn * sharp) - even) * exp(-t / lasts), body = 0.10 * sin(TAU * turn) * exp(-t / lasts) + 0.27 * sin(2 * TAU * turn) * exp(-1.6 * t / lasts);
    const thud = 0.36 * sin(TAU * (60 * t + 1.6 * (1 - exp(-t / 0.014)))) * exp(-t / 0.040) + 0.36 * knock((random.even() * 2 - 1) * exp(-t / 0.004));
    return ((2.04 * low(snap) + (2.65 + 3.24 * hard) * high(snap)) * ease(t / 0.002) + body + thud) * (1 - ease((t / lasts - 3.4) / 0.8));
  });
  return level(out, 0.95);
}

// The belly comes down: a flat smack, a thump, and the flutter of what goes on wobbling after.
export function* slap(rate, { hard = 0.7, take = 1 } = {}) {
  const out = blank(rate, 0.42), random = dice(300 + take), hz = 1200 + 400 * hard, skin = band(rate, hz, hz), air = band(rate, 1800, 2600), fat = band(rate, 185, 200);
  const late = 0.0055 + 0.003 * random.even(), beat = 19 + 5 * random.even();
  let turn = 0;
  yield* fill(out, rate, (t, i) => {
    const hiss = random.even() * 2 - 1, meet = (at, long) => (t < at ? 0 : min(1, (t - at) / 0.0004) * exp(-(t - at) / long));
    // it does not land all at once: one edge a few thousandths of a second after the other
    const smack = hiss * (meet(0, 0.0038) + 0.7 * meet(late, 0.0061) + 0.30 * meet(late, 0.050));
    if (i % 32 === 0) skin.tune(hz * (1 + exp(-t / 0.02)), hz);
    turn += TAU * (beat - 26 * min(t, 0.35)) / rate;
    const flap = max(0, sin(turn)) ** 2 * ease((t - 0.012) / 0.03) * exp(-t / 0.14);
    const thump = sin(TAU * (81 * t + 1.8 * (1 - exp(-t / 0.018)))) * exp(-t / 0.055) * ease(t / 0.002);
    return 1.5 * skin(smack) + (0.5 + 0.5 * hard) * air(smack) + 0.67 * thump + (0.25 + 0.35 * hard) * fat(hiss * flap);
  });
  return level(out, 0.95);
}

// One of the two little sleigh bells, knocked by the ball in it, which goes on rattling for a moment. Thin sheet with a
// cross cut in it does not sing one note: it has a crowd of uneven ones, and every knock wakes them differently.
// bell: 0 or 1; hard: 0 to 1.
export function* sleighBell(rate, { bell = 0, hard = 0.6 } = {}) {
  const own = dice([70, 166][bell]), random = dice(90 * bell + 1), hz = [3558, 3722][bell], out = blank(rate, 0.27 + 0.43 * hard), knocks = [];
  const tones = Array.from({ length: 13 }, (_, j) => [hz * (1 + 0.8 * ((j + 0.8 * own.even()) / 13) ** 0.8), 0.25 + own.even()]);
  for (let k = 0; k < 2; k++) {
    const knock = blank(rate, 0.5), tick = band(rate, 3990, 2790);
    ringing(knock, rate, tones.map(([f, loud], j) => [f, loud * (0.2 + random.even()) * (hz / f) ** (1.44 - 1.1 * hard), (0.079 + 0.105 * random.even()) * (j % 4 === 0 ? 2.2 : 1)]));
    for (let i = 0; i < 0.008 * rate; i++) knock[i] += (1.3 + 2.0 * hard) * tick((random.even() * 2 - 1) * exp(-i / rate / 0.0009));
    knocks.push(knock);
    yield;
  }
  let at = 0, gap = 0.048 * (0.7 + 0.6 * random.even()), gain = 1;
  for (let k = 0; k < 1 + 4.3 * hard; k++) {
    const knock = knocks[k % 2], from = Math.round(at * rate);
    for (let i = 0, end = min(knock.length, out.length - from); i < end; i++) out[from + i] += gain * knock[i];
    at += gap;
    gap *= 0.57 + 0.285 * random.even();
    gain *= 0.69 + 0.59 * random.even();
  }
  // the ring dies away and is not cut off
  for (let i = 0, n = Math.round(0.12 * rate); i < n; i++) out[out.length - 1 - i] *= ease(i / n);
  return level(out, 0.9);
}

// A tuned bell for playing tunes on, like a glockenspiel with a sleigh bell's shimmer; it lasts longer the lower it is.
export function* chime(rate, { hz = 1046.5 } = {}) {
  const out = blank(rate, 1.5), lasts = 0.42 * (1046.5 / hz) ** 0.4;
  ringing(out, rate, [[hz, 1, lasts], [hz * 1.0016, 0.5, lasts], [2 * hz, 0.16, 0.5 * lasts], [2.756 * hz, 0.34, 0.33 * lasts], [2.77 * hz, 0.2, 0.33 * lasts],
                      [5.404 * hz, 0.20, 0.14 * lasts], [8.93 * hz, 0.10, 0.07 * lasts]]);
  return level(out, 0.9);
}

// A belly for a bass drum.
export function* thump(rate, { hard = 0.8 } = {}) {
  const out = blank(rate, 0.34), random = dice(5), skin = band(rate, 420, 500);
  let turn = 0;
  yield* fill(out, rate, (t) => {
    turn += TAU * (50 + 70 * hard * exp(-t / 0.022) + 26 * exp(-t / 0.09)) / rate;
    return Math.tanh(1.7 * sin(turn) * exp(-t / 0.115)) + 0.9 * skin((random.even() * 2 - 1) * exp(-t / 0.010));
  });
  return level(out, 0.95);
}

// A handful of little bells shaken once, for keeping time.
export function* shake(rate, { take = 1 } = {}) {
  const out = blank(rate, 0.16), random = dice(600 + take);
  for (let k = 0; k < 16; k++) {
    const hz = 4200 + 5200 * random.even(), at = 0.030 * random.even() + 0.006 * abs(random.bell());
    ringing(out, rate, [[hz, 1, 0.022], [hz * 1.51, 0.6, 0.014]], at, 0.3 + random.even());
  }
  return level(out, 0.85);
}

// Air past the ear.
export function* whoosh(rate, { seconds = 0.78 } = {}) {
  const out = blank(rate, seconds), random = dice(21), air = band(rate, 600, 200), edge = band(rate, 1400, 1100), soft = dull(rate, 680);
  yield* fill(out, rate, (t, i) => {
    const near = sin(Math.PI * (i / out.length) ** 1.58), hiss = random.even() * 2 - 1;
    if (i % 32 === 0) {
      const hz = 625 + 425 * near;
      air.tune(hz, 0.31 * hz);
      edge.tune(2.2 * hz, 1.7 * hz);
    }
    return (air(soft(hiss)) + 0.057 * edge(hiss)) * near;
  });
  return level(out, 0.8);
}

// A bubble of air let go.
export function* pop(rate, { hz = 420 } = {}) {
  const out = blank(rate, 0.09);
  let turn = 0;
  yield* fill(out, rate, (t) => {
    turn += TAU * hz * (1 + 26 * t) / rate;
    return sin(turn) * ease(t / 0.0015) * exp(-t / 0.014);
  });
  return level(out, 0.9);
}

// A photographer's camera: mirror up, shutter, mirror down, and the film winds on, tooth by tooth.
export function* shutter(rate) {
  const out = blank(rate, 0.24), random = dice(5), box = band(rate, 2500, 2080), blade = band(rate, 5700, 4960), ring = band(rate, 1750, 440), cog = band(rate, 3100, 1600);
  const since = (t, at, long) => (t < at ? 0 : exp(-(t - at) / long));
  yield* fill(out, rate, (t) => {
    const hiss = random.even() * 2 - 1, mirror = since(t, 0, 0.002) + 0.77 * since(t, 0.1, 0.0026), cut = 0.51 * since(t, 0.02, 0.0013) + since(t, 0.088, 0.0013);
    const u = (t - 0.12) / 0.09, tooth = (2.88 * u) % 1, winds = u < 0 || u > 1 ? 0 : min(1, 8 * u, 8 * (1 - u)) * exp(-5 * tooth);
    return 1.4 * box(hiss * mirror) + 0.17 * ring(hiss * mirror) + blade(hiss * cut) + 0.21 * cog(hiss * winds) + 0.45 * sin(TAU * 110 * t) * exp(-t / 0.018);
  });
  return level(out, 0.85);
}

// A soft lump of snow landing on something warm.
export function* snow(rate, { take = 1 } = {}) {
  const out = blank(rate, 0.24), random = dice(700 + take), low = band(rate, 260, 260), crisp = band(rate, 2600, 2600);
  let grain = 0;
  yield* fill(out, rate, (t) => {
    // it gives way in little breaks, not all at once
    if (random.even() < 900 * exp(-t / 0.045) / rate) grain = 0.4 + random.even();
    grain *= exp(-1 / (0.0012 * rate));
    const hiss = random.even() * 2 - 1;
    return 1.6 * low(hiss * exp(-t / 0.028)) + 0.8 * crisp(hiss * grain);
  });
  return level(out, 0.85);
}

// Wind round a house, in gusts: the harder it blows, the higher it howls and whistles. Goes round and round.
export function* wind(rate) {
  const seconds = 11.5, out = blank(rate, seconds), random = dice(33), gust = wander(random, 0.3, seconds), flurry = wander(random, 3.6, seconds), veer = wander(random, 0.9, seconds);
  const howl = band(rate, 550, 385), whistle = band(rate, 850, 60), low = band(rate, 152, 152), hiss = band(rate, 1700, 1500), heavy = dull(rate, 233);
  let blow = 0.5;
  yield* fill(out, rate, (t, i) => {
    if (i % 64 === 0) {
      blow = max(0.05, 0.55 + 0.41 * gust(t) + 0.08 * flurry(t));
      const hz = 324 + 450 * blow, gap = 480 + 620 * blow + 40 * veer(t);
      howl.tune(hz, 0.7 * hz);
      whistle.tune(gap, gap / 14);
    }
    const air = random.even() * 2 - 1, x = heavy(air);
    return 1.65 * howl(x) * blow ** 1.4 + 0.425 * low(x) * blow + (whistle(x) + 0.02 * hiss(air)) * blow ** 2.4;
  });
  return seamless(out, rate, 0.8, 1.5);
}

// Summer rain on the ground and on him: a soft rush from all round, and single drops close by. Goes round and round.
export function* rain(rate) {
  const seconds = 5, out = blank(rate, seconds), random = dice(33), far = band(rate, 1990, 2180), near = band(rate, 580, 580), veer = wander(random, 3, seconds);
  yield* fill(out, rate, (t) => {
    const hiss = random.even() * 2 - 1;
    return (0.096 * far(hiss) + 0.48 * near(hiss)) * (1 + 0.15 * veer(t));
  });
  for (let k = 0; k < 168 * seconds; k++) {
    // most drops are far away and faint
    const from = Math.floor(random.even() * out.length), hz = 2930 + 820 * random.even() ** 2, loud = 0.47 * (0.12 + 0.9 * random.even() ** 9), long = 0.0032 * (0.4 + random.even());
    for (let i = 0, end = min(6 * long * rate, out.length - from); i < end; i++) {
      const t = i / rate;
      out[from + i] += loud * (sin(TAU * hz * t * (1 + 23 * t)) + 2.6 * (random.even() * 2 - 1) * exp(-t / 0.0006)) * exp(-t / long);
    }
    if (k % 60 === 59) yield;
  }
  return seamless(out, rate, 0.75);
}

// Thunder a little way off: claps that rip one after another, and a rumble that rolls about between the hills.
export function* thunder(rate, { take = 1 } = {}) {
  const seconds = 4.6, out = blank(rate, seconds), random = dice(take), roll = wander(random, 6.16, seconds), quiver = wander(random, 14, seconds);
  const deep = band(rate, 57.5, 34.5), mid = band(rate, 134, 145), crack = band(rate, 2270, 3180);
  const claps = Array.from({ length: 6 }, (_, k) => [0.24 * k * (0.5 + random.even()), 0.3 + random.even()]);
  yield* fill(out, rate, (t) => {
    const hiss = random.even() * 2 - 1;
    let rip = 0;
    for (const [at, loud] of claps) if (t > at) rip += loud * ease((t - at) / 0.004) * exp(-(t - at) / 0.031 - at / 0.8);
    const rumble = ease(t / 0.08) * exp(-t / 1.66) * max(0.08, 0.6 + 0.28 * roll(t) + 0.25 * quiver(t));
    return Math.tanh(2.26 * (3.7 * deep(hiss) * rumble + 3 * mid(hiss) * (rumble * exp(-t / 1.4) + rip) + 1.6 * crack(hiss) * rip));
  });
  return level(out, 0.95);
}

// Joins the end of a sound to its beginning by laying one over the other.
function seamless(data, rate, top, seconds = 0.25) {
  const over = ceil(seconds * rate), count = data.length - over, out = data.slice(0, count);
  for (let i = 0; i < over; i++) {
    const u = i / over;
    out[i] = data[i] * sqrt(u) + data[count + i] * sqrt(1 - u);
  }
  return level(out, top, false);
}
