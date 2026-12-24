// Small tools for working out sounds sample by sample, shared by voice.js and waves.js. Nothing here knows about the page.
//
// Every sound is a generator function that stops for breath now and then and returns its samples at the end, so that the
// page can work it out between two pictures. finish() runs one straight through.
export const TAU = 2 * Math.PI;
const STEP = 1536;

export function finish(steps) {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

// Fills samples with wave(seconds, index), a stretch at a time.
export function* fill(out, rate, wave) {
  for (let i = 0; i < out.length; i++) {
    out[i] = wave(i / rate, i);
    if (i % STEP === STEP - 1) yield;
  }
}

// Chance that comes out the same every time: even() from 0 to 1, bell() about 0 with a spread of 1.
export function dice(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const even = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  return { even, bell: () => Math.sqrt(-2 * Math.log(even() + 1e-12)) * Math.cos(TAU * even()) };
}

export const ease = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

// A slow wander that no two seconds repeat: noise at `hz`, smooth in between, about -1 to 1.
export function wander(random, hz, seconds) {
  const knots = Array.from({ length: Math.ceil(seconds * hz) + 3 }, () => random.even() * 2 - 1);
  return (t) => {
    const x = t * hz, i = Math.floor(x);
    return knots[i] + (knots[i + 1] - knots[i]) * ease(x - i);
  };
}

// A filter that lets one pitch ring: returns fn(x), and fn.tune(hz, width) moves it. At its centre it lets all through.
export function band(rate, hz, width) {
  let a = 0, b = 0, c = 0, y1 = 0, y2 = 0, x2 = 0, x1 = 0;
  const filter = (x) => {
    const y = a * (x - x2) + b * y1 + c * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    return (y1 = y);
  };
  filter.tune = (centre, wide) => {
    const r = Math.exp(-Math.PI * wide / rate);
    b = 2 * r * Math.cos(TAU * centre / rate);
    c = -r * r;
    a = (1 - r * r) / 2;
  };
  filter.tune(hz, width);
  return filter;
}

// A filter that takes away what is above hz, gently: returns fn(x).
export function dull(rate, hz) {
  const share = 1 - Math.exp(-TAU * hz / rate);
  let y = 0;
  return (x) => (y += (x - y) * share);
}

// Lifts or lowers the band around one pitch by `gain` dB, in place.
export function hump(data, rate, centre, gain, width) {
  const g = 10 ** (gain / 40), w = TAU * centre / rate, q = Math.sin(w) * width / 2, c = Math.cos(w), a0 = 1 + q / g;
  const b0 = (1 + q * g) / a0, b1 = -2 * c / a0, b2 = (1 - q * g) / a0, a2 = (1 - q / g) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i], y = b0 * x + b1 * x1 + b2 * x2 - b1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    data[i] = y1 = y;
  }
}

// Makes the loudest moment `top`, and first takes the click off both ends unless the sound goes round and round.
export function level(data, top = 1, ends = true) {
  const edge = Math.min(40, data.length >> 2);
  for (let i = 0; ends && i < 8 * edge; i++) {
    if (i < edge) data[i] *= i / edge;
    data[data.length - 1 - i] *= i / (8 * edge);
  }
  let peak = 1e-9;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < data.length; i++) data[i] *= top / peak;
  return data;
}
