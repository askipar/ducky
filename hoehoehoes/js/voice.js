// A big man's voice, worked out sample by sample: the lungs push, the folds in the throat open slowly and snap shut, the
// hollow of throat and mouth colours what comes through, and some of the air only hisses. Nothing here knows about the
// page, so it also runs in node. Both are generators, see signal.js.
//
//   hoHoHo(rate, beats, take)   the laugh, one "ho" to each [seconds, how hard] of beats; every take is a little different
//   say(rate, word, take)       one of SAYINGS
//   voice(rate, sounds, take)   whatever else he may utter. Each sound is
//     { at, long, hard, breath, pitch: [[share, hz], ...], mouth: [[share, vowel], ...], soft, creak, whisper, flutter }
//     at: when it starts, in seconds; breath: seconds of "h" before the voice; long: seconds of voice; hard: 0 to 1.2; pitch
//     and mouth change along the voice from share 0 to 1; vowel is a name from VOWELS; soft: 0 to 1, how gently the folds
//     close; creak: how much it breaks at the end; whisper: air instead of voice, 1 for all of it; flutter: how often a
//     second the lips flap, for a shiver
//
// All return samples from -1 to 1 at the given rate.
import { dice, ease, hump, level, TAU, wander } from "./signal.js";

const { min, max, exp, sin, cos, sqrt, PI } = Math;

// Where the hollow of his mouth resonates for each vowel, in Hz, as in a man of nearly two metres; and for a hum, when the
// sound leaves by the nose, how wide those resonances are.
export const VOWELS = {
  o: [440, 745, 2260, 2850, 3400], aw: [570, 1095, 2430, 2880, 3430], oo: [315, 815, 2225, 2800, 3350], ah: [680, 1110, 2420, 2950, 3500],
  uh: [540, 1160, 2380, 2900, 3450], eh: [510, 1640, 2370, 3050, 3600], ee: [290, 2000, 2620, 3200, 3700], mm: [240, 960, 2050, 2800, 3400],
};
const WIDTHS = [62, 78, 125, 170, 230];
// Resonances above those are the same for every vowel. Without them the voice would sound as if through a wall.
const HIGH = [[4450, 320], [5400, 420], [6350, 520], [7300, 640], [8300, 760], [9300, 900], [10400, 1050]];
// How the sound of a cough of air is held back above the speech band, and the warmth of a deep chest: centre in Hz, gain
// in dB and width of each hump.
const HISS_HZ = 5200, CHEST = [[118, 5.0, 0.8], [245, 2.0, 0.9], [2650, 1.5, 1.2]];
const MS = 0.001;
// What makes it his voice and not another's. Air: how loud an "h" is, how much hisses along with the voice, and the sigh as
// it ends. Folds: how slack they are when he pushes (0.7 pressed, 1.5 soft) and how much slacker they get toward the end,
// how much one turn of them differs from the next, how much every second one does, seconds until they swing. Mouth: how
// much smaller than in VOWELS, how blurred. Chest: how much of its warmth. Laugh: the top of its melody in Hz, how far
// each "ho" falls, seconds of "h", the share of the time from one "ho" to the next that is voice, how much it fades.
const MAN = {
  cough: 0.135, hiss: 0.045, sigh: 0.108, tense: 0.92, slacken: 0.71, uneven: 0.055, growl: 1, rise: 0.030, size: 1.09, blur: 0.95, chest: 1.2,
  top: 150, fall: 0.71, breath: 0.051, share: 0.79, sag: 0.31,
};

// The value at u of a line through [share, value] pairs, rounded at its corners.
function along(points, u) {
  let i = 1;
  while (i < points.length - 1 && points[i][0] < u) i++;
  const [a, from] = points[i - 1], [b, to] = points[i] ?? points[i - 1], t = ease((u - a) / max(b - a, 1e-6));
  return Array.isArray(from) ? from.map((v, k) => v + (to[k] - v) * t) : from + (to - from) * t;
}

// One turn of the folds, after Fant and Liljencrants: how the flow of air changes over one period, for a voice from
// pressed (slack 0.5) to breathy (2.7). Gives the numbers that pulse() needs.
function fold(slack) {
  const back = (4.8 * slack - 1) / 100, skew = (22.4 + 11.8 * slack) / 100;
  const pace = skew / (4 * (0.11 * slack / (0.5 + 1.2 * skew) - back));
  const peak = 1 / (2 * pace), shut = min(0.96, peak * (1 + skew)), w = PI / peak, rest = 1 - shut;
  let e = 1 / back;
  for (let i = 0; i < 40; i++) e = (1 - exp(-e * rest)) / back;
  const after = -((1 - exp(-e * rest)) / e - rest * exp(-e * rest)) / (e * back);
  // the flow has to come back to where it began: look for the growth that makes it so
  let low = -30, high = 120;
  for (let i = 0; i < 60; i++) {
    const a = (low + high) / 2, s = sin(w * shut), c = cos(w * shut);
    const before = -(a * s - w * c + w * exp(-a * shut)) / ((a * a + w * w) * s);
    if (before + after > 0) low = a;
    else high = a;
  }
  const a = (low + high) / 2;
  return { shut, w, a, e, back, rest, scale: -1 / sin(w * shut) };
}

function pulse(f, x) {
  if (x < f.shut) return f.scale * exp(f.a * (x - f.shut)) * sin(f.w * x);
  return -(exp(-f.e * (x - f.shut)) - exp(-f.e * f.rest)) / (f.e * f.back);
}

const FOLDS = [];
function folds(slack) {
  const i = Math.round(min(2.7, max(0.5, slack)) * 40);
  return FOLDS[i] ??= fold(i / 40);
}

export function* voice(rate, sounds, take = 1) {
  const random = dice(take), seconds = max(...sounds.map((s) => s.at + s.breath + s.long)) + 0.45;
  const count = Math.ceil(seconds * rate), out = new Float32Array(count), ticks = Math.ceil(seconds / MS) + 2;
  const drift = wander(random, 4.5, seconds), quiver = wander(random, 13, seconds), sway = wander(random, 7, seconds);
  // what the lungs, the folds and the mouth do, a thousand times a second
  const press = new Float32Array(ticks), hz = new Float32Array(ticks).fill(100), slack = new Float32Array(ticks).fill(2.4);
  const air = new Float32Array(ticks), rough = new Float32Array(ticks), open = new Float32Array(ticks).fill(1), mouth = [];
  for (const s of sounds) {
    const start = s.at + s.breath, shapes = s.mouth.map(([share, name]) => [share, VOWELS[name]]);
    for (let i = max(0, Math.floor((s.at - 0.09) / MS)); i < ticks; i++) {
      const t = i * MS, u = (t - start) / s.long;
      if (u < -4 || t > start + s.long + 0.4) continue;
      mouth[i] = along(shapes, min(1, max(0, u)));
      const puff = s.breath && ease((t - s.at) / 0.030) * ease((start + 0.055 - t) / 0.085), whisper = s.whisper ?? 0;
      const sigh = u > 0.55 ? ease((u - 0.55) / 0.45) * exp(-max(0, t - start - s.long) / 0.085) : 0;
      air[i] = max(air[i], s.hard * (MAN.cough * puff + MAN.sigh * sigh));
      open[i] = min(open[i], max(puff, 1 - ease((t - start) / 0.05) + ease((u - 0.8) / 0.2)));
      if (u <= 0 || u >= 1) continue;
      const flap = s.flutter ? 0.12 + 0.88 * sin(PI * s.flutter * (t - start)) ** 2 : 1;
      const rise = ease((t - start) / MAN.rise), fall = (1 - MAN.sag * u) * ease((1 - u) / (s.creak ? 0.45 : 0.30));
      press[i] = s.hard * (1 - whisper) * rise * fall * flap * (1 + 0.05 * sway(t));
      hz[i] = along(s.pitch, u) * (1 + 0.010 * drift(t) + 0.005 * quiver(t));
      slack[i] = 2.3 + (MAN.tense + (s.soft ?? 0) - 2.3) * rise + MAN.slacken * ease((u - 0.55) / 0.45) - 0.15 * (s.hard - 1);
      rough[i] = MAN.uneven + 0.05 * (1 - rise) + (s.creak ?? 0) * ease((u - 0.60) / 0.40);
      air[i] = max(air[i], 0.5 * s.hard * whisper * sin(PI * u) ** 0.7 * flap) + MAN.hiss * press[i];
    }
    yield;
  }
  for (let i = 1; i < ticks; i++) mouth[i] ??= mouth[i - 1] ?? mouth.find(Boolean);
  mouth[0] ??= mouth.find(Boolean);

  const tubes = [...WIDTHS, ...HIGH].map(() => ({ a: 0, b: 0, c: 0, b2: 0, c2: 0, y1: 0, y2: 0 }));
  const tune = (tube, centre, width) => {
    tube.c = -exp(-TAU * width / rate);
    tube.b = 2 * exp(-PI * width / rate) * cos(TAU * centre / rate);
  };
  HIGH.forEach(([centre, width], k) => tune(tubes[WIDTHS.length + k], centre, width));
  const soften = 1 - exp(-TAU * HISS_HZ / rate), block = max(1, Math.round(rate * MS)), wide = { b: 0, c: 0 };
  let x = 1, step = 0, beat = 1, odd = 1, shape = folds(2), hiss = 0;
  for (let n = 0; n < count; n++) {
    if (n % 1024 === 1023) yield;
    const tick = n / rate / MS, i = Math.floor(tick), part = tick - i;
    if (n % block === 0) {
      const m = mouth[i], gape = open[i];
      for (let k = 0; k < WIDTHS.length; k++) {
        // open folds let some of the sound back down into the chest, which blurs the lowest resonances and lifts them a little
        const loose = k === 0 ? 210 * gape : k === 1 ? 70 * gape : 30 * gape;
        tune(tubes[k], m[k] * MAN.size * (k === 0 ? 1 + 0.09 * gape : 1), WIDTHS[k] * MAN.blur + loose);
      }
      tune(wide, m[0] * MAN.size * (1.06 + 0.06 * gape), WIDTHS[0] * MAN.blur + 85 + 160 * gape);
      tubes[0].b2 = wide.b - tubes[0].b;
      tubes[0].c2 = wide.c - tubes[0].c;
    }
    const p = press[i] + (press[i + 1] - press[i]) * part, a = air[i] + (air[i + 1] - air[i]) * part;
    if (x >= 1) {
      // a new turn of the folds: no two are quite alike
      x -= Math.floor(x);
      odd = -odd;
      const uneven = rough[i];
      step = hz[i] / rate * (1 + (0.004 + 0.05 * uneven) * random.bell()) * (1 + 0.45 * uneven * MAN.growl * odd);
      beat = max(0, 1 + (0.02 + 0.2 * uneven) * random.bell() + 1.2 * uneven * MAN.growl * odd);
      shape = folds(slack[i]);
    }
    const parted = x < shape.shut ? sin(PI * x / shape.shut) : 0;
    hiss += (random.even() * 2 - 1 - hiss) * soften;
    let y = p * beat * pulse(shape, x) + a * hiss * (p > 0.02 ? 0.35 + 0.9 * parted : 1);
    x += step;
    for (let k = 0; k < tubes.length; k++) {
      const tube = tubes[k], b = tube.b + tube.b2 * parted, c = tube.c + tube.c2 * parted, z = (1 - b - c) * y + b * tube.y1 + c * tube.y2;
      tube.y2 = tube.y1;
      tube.y1 = y = z;
    }
    out[n] = y;
  }
  for (const [centre, gain, width] of CHEST) hump(out, rate, centre, gain * MAN.chest, width);
  return level(out, 0.92);
}

// Ho, ho, ho: each one starts high and falls as the belly runs out of air, the last is long and sinks into a creak. Some
// laughs run on in a chuckle, after the others he has to get his breath back.
export function* hoHoHo(rate, beats, take = 1) {
  const random = dice(take + 77), near = (share) => 1 + share * (random.even() * 2 - 1), mood = MAN.top * near(0.05), last = beats.length - 1;
  const sounds = beats.map(([at, hard], k) => {
    const top = mood * [1, 0.95, 0.98][k % 3] * near(0.02), breath = MAN.breath * near(0.15);
    if (k === last) {
      return { at, breath, long: 0.60 * near(0.06), hard, creak: 0.16, pitch: [[0, 0.79 * top], [0.10, 0.88 * top], [0.45, 0.70 * top], [1, 0.49 * top]],
               mouth: [[0, "aw"], [0.22, "o"], [1, "oo"]] };
    }
    return { at, breath, long: (beats[k + 1][0] - at - breath) * MAN.share * near(0.05), hard, pitch: [[0, 0.88 * top], [0.22, top], [1, MAN.fall * top]],
             mouth: [[0, "aw"], [0.45, "o"], [1, "oo"]] };
  });
  let at = beats[last][0] + 0.76;
  if (take % 2 === 0) {
    for (let k = 0; k < 3; k++) {
      sounds.push({ at, breath: 0.045, long: 0.085, hard: (0.34 - 0.08 * k) * near(0.1), pitch: [[0, 0.74 * mood], [1, 0.60 * mood]], mouth: [[0, "uh"], [1, "o"]] });
      at += 0.165 * near(0.08);
    }
  } else sounds.push({ at, breath: 0, long: 0.40 * near(0.1), hard: 0.18, whisper: 1, pitch: [[0, 100], [1, 100]], mouth: [[0, "oo"], [0.4, "uh"], [1, "ah"]] });
  return yield* voice(rate, sounds, take);
}

// Short things he says. "ho" keeps its pitch, 110 Hz, so that tunes can be made of it.
export const SAYINGS = {
  ho: [{ at: 0.01, breath: 0.045, long: 0.42, hard: 1, pitch: [[0, 104], [0.12, 110], [1, 109]], mouth: [[0, "aw"], [0.4, "o"], [1, "oo"]] }],
  oof: [{ at: 0.01, breath: 0.020, long: 0.17, hard: 1.1, pitch: [[0, 142], [0.25, 138], [1, 88]], mouth: [[0, "uh"], [1, "oo"]], creak: 0.08 },
        { at: 0.19, breath: 0, long: 0.17, hard: 0.5, whisper: 1, pitch: [[0, 100], [1, 100]], mouth: [[0, "oo"], [1, "oo"]] }],
  ooh: [{ at: 0.01, breath: 0.030, long: 0.75, hard: 0.85, pitch: [[0, 112], [0.35, 165], [1, 102]], mouth: [[0, "oo"], [1, "oo"]] }],
  hey: [{ at: 0.01, breath: 0.070, long: 0.42, hard: 1.1, soft: 0.8, pitch: [[0, 138], [0.2, 172], [1, 116]], mouth: [[0, "eh"], [0.35, "eh"], [1, "ee"]] }],
  mmm: [{ at: 0.01, breath: 0.010, long: 0.85, hard: 0.7, pitch: [[0, 104], [0.3, 140], [0.65, 118], [1, 94]], mouth: [[0, "mm"], [1, "mm"]] }],
  brr: [{ at: 0.01, breath: 0.020, long: 0.85, hard: 0.9, flutter: 24, pitch: [[0, 126], [0.3, 120], [1, 98]], mouth: [[0, "uh"], [1, "oo"]] }],
  phew: [{ at: 0.01, breath: 0, long: 0.62, hard: 0.9, whisper: 1, pitch: [[0, 100], [1, 100]], mouth: [[0, "eh"], [0.25, "oo"], [1, "oo"]] }],
};

export function* say(rate, word, take = 1) {
  return yield* voice(rate, SAYINGS[word], take);
}
