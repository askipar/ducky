// The sound of the studio: a wooden room of seven by nine metres. Worked out from the mirror images of the source in the
// walls, floor and ceiling, so the first echoes come from where they should and the tail thickens by itself.
const SIZE = [7.2, 9.1, 3.5], SOURCE = [3.3, 3.4, 1.45], EARS = [[3.72, 5.9, 1.5], [3.90, 5.9, 1.5]];
// The share of the sound's strength that each pair of walls sends back, how much duller every bounce makes it, and how
// deep the images go.
const BACK = [0.80, 0.76, 0.70], DULL = 0.17, DEPTH = 9, SPEED = 343, SECONDS = 0.62;

// Works out the echo at each ear, without the direct sound, as [left, right] samples at the given rate. A generator, see
// signal.js.
export function* echoes(rate) {
  const ears = [];
  for (const ear of EARS) {
    ears.push(yield* echoAt(ear, rate, 99 + ears.length));
  }
  return ears;
}

function* echoAt(ear, rate, seed) {
  const count = Math.ceil(SECONDS * rate), most = 3 * DEPTH, direct = Math.hypot(...ear.map((v, k) => v - SOURCE[k]));
  const layers = Array.from({ length: most + 1 }, () => null);
  const chance = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const [across, along, up] = [0, 1, 2].map((k) => Array.from({ length: 2 * DEPTH + 1 }, (_, i) => {
    const n = i - DEPTH, at = n * SIZE[k] + (n % 2 === 0 ? SOURCE[k] : SIZE[k] - SOURCE[k]);
    return [at - ear[k], Math.abs(n), BACK[k] ** Math.abs(n)];
  }));
  for (const [x, i, a] of across) for (const [y, j, b] of along) for (const [z, l, c] of up) {
    const bounces = i + j + l, far = Math.hypot(x, y, z);
    if (bounces === 0) continue;
    // furniture and uneven walls scatter what comes late
    const at = (far - direct) / SPEED * rate * (1 + 0.012 * bounces * (chance() - 0.5)), n = Math.floor(at), part = at - n;
    if (n < 0 || n + 1 >= count) continue;
    const layer = layers[bounces] ??= new Float32Array(count), gain = a * b * c * direct / far * (bounces > 3 && chance() < 0.5 ? -1 : 1);
    layer[n] += gain * (1 - part);
    layer[n + 1] += gain * part;
  }
  yield;
  // the images with the most bounces go through the dullness of all the walls before them
  const out = new Float32Array(count), near = 1 - DULL ** (48000 / rate);
  for (let k = most; k > 0; k--) {
    if (layers[k]) for (let i = 0; i < count; i++) out[i] += layers[k][i];
    let y = 0;
    for (let i = 0; i < count; i++) out[i] = y += (out[i] - y) * near;
    yield;
  }
  // no boom from the walls: what is under 90 Hz stays with the direct sound
  const heavy = 1 - Math.exp(-2 * Math.PI * 90 / rate);
  let slow = 0;
  for (let i = 0; i < count; i++) {
    slow += (out[i] - slow) * heavy;
    out[i] = (out[i] - slow) * Math.min(1, (count - i) / (0.15 * count));
  }
  return out;
}
