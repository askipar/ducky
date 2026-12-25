// Combs his hair: makes the numbers that the vertex shader of hair.js reads out of the planes of hair.bin. It takes a while, half a
// second a part on a good computer. The page does it itself while it is still dark; from then on this module does it as a
// worker, on a thread of its own, so that he does not stand still for it.
export const WIDEST = 4096, STRANDS_ACROSS = 1024;
const LONGEST_CODE = 12;

const signed = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767) & 0xffff;

// One plane of bytes, as strands.py squeezed it: the lengths of 256 codes, four bits each, then the codes.
export function unpack(data, at, count) {
  const table = new Uint16Array(1 << LONGEST_CODE), out = new Uint8Array(count);
  for (let size = 1, code = 0; size <= LONGEST_CODE; size++, code <<= 1) {
    const room = LONGEST_CODE - size;
    for (let value = 0; value < 256; value++) {
      const pair = data[at + (value >> 1)];
      if ((value & 1 ? pair & 15 : pair >> 4) !== size) continue;
      table.fill(value | size << 8, code << room, code + 1 << room);
      code++;
    }
  }
  for (let i = 0, next = at + 128, bits = 0, have = 0; i < count; i++) {
    while (have < LONGEST_CODE) {
      bits = bits << 8 | data[next++];
      have += 8;
    }
    const found = table[bits >> have - LONGEST_CODE & (1 << LONGEST_CODE) - 1];
    out[i] = found;
    have -= found >> 8;
  }
  return out;
}

// Between which of the places where the light was worked out each stop along a strand lies, and how far.
function between(knots, stops) {
  return Array.from({ length: stops }, (_, j) => {
    const at = j / (stops - 1), last = knots.length - 1;
    let i = 0;
    while (i < last - 1 && at > knots[i + 1]) i++;
    return last ? [i, i + 1, Math.max(0, Math.min(1, (at - knots[i]) / (knots[i + 1] - knots[i])))] : [0, 0, 0];
  });
}

// The first `count` strands of a part, farthest first, as two textures of whole numbers. Each stop along a strand is a
// texel: where it is from the root, which way the strand runs there, and how much of each lamp and of the room gets to
// it. Each strand is another: its patch, thickness, length, colour, the light round it and where in the patch it grows.
// Long hair of the beard hangs forward but starts far behind the moustache, and there it is dark: it counts as being where
// its first third is.
export function comb(about, part, middle, data, count) {
  const k = part.points, stops = 2 * k - 1, tier = part.count / about.tiers, reach = part.step * (k - 1);
  const early = part.name === "beard" ? Math.ceil(k / 3) : k;
  const plane = (name) => unpack(data, about.planes[part.strand[name]], count);
  const [e0, e1, e2] = about.frame, step = plane("step"), hopLow = plane("hop_low"), hopHigh = plane("hop_high");
  const rootX = plane("x"), rootY = plane("y"), rootZ = plane("z");

  // the points, one step along every strand at a time
  const points = new Float32Array(3 * k * count), patch = new Uint16Array(count), order = new Float64Array(count);
  const u = new Uint8Array(count), v = new Uint8Array(count);
  for (let j = 1; j < k; j++) {
    const du = plane(`way_${j - 1}u`), dv = plane(`way_${j - 1}v`);
    for (let i = 0, to = 3 * j; i < count; i++, to += 3 * k) {
      // kept in arrays of bytes, the sums wrap round as they did when they were packed
      u[i] += du[i];
      v[i] += dv[i];
      let a = u[i] / 127.5 - 1, b = v[i] / 127.5 - 1;
      const c = 1 - Math.abs(a) - Math.abs(b);
      if (c < 0) {
        const flat = a;
        a = (1 - Math.abs(b)) * (a < 0 ? -1 : 1);
        b = (1 - Math.abs(flat)) * (b < 0 ? -1 : 1);
      }
      const size = step[i] / 255 * part.step / Math.sqrt(a * a + b * b + c * c);
      points[to] = points[to - 3] + (a * e0[0] + b * e1[0] + c * e2[0]) * size;
      points[to + 1] = points[to - 2] + (a * e0[1] + b * e1[1] + c * e2[1]) * size;
      points[to + 2] = points[to - 1] + (a * e0[2] + b * e1[2] + c * e2[2]) * size;
      if (j < early) order[i] += points[to + 2] / early;
    }
  }
  for (let i = 0, spot = 0; i < count; i++) {
    if (i % tier === 0) spot = 0;
    patch[i] = spot += hopLow[i] | hopHigh[i] << 8;
    const depth = middle[3 * spot + 2] + (rootZ[i] - 128) / 127 * part.root + order[i];
    order[i] = Math.round((depth + 2) * 1e5) * 0x40000 + i;
  }
  order.sort();

  const read = (name, knots) => knots.map((_, i) => plane(`${name}_${i}`));
  const near = [read("key", part.key), ...["fill", "rim_left", "rim_right", "room"].map((name) => read(name, part.rest))];
  const keyAt = between(part.key, stops), restAt = between(part.rest, stops);
  const across = Math.floor(WIDEST / stops), width = across * stops, got = [0, 0, 0, 0, 0];
  const out = new Uint32Array(4 * width * Math.ceil(count / across));
  for (let n = 0; n < count; n++) {
    const i = order[n] % 0x40000, from = 3 * i * k;
    let to = 4 * (Math.floor(n / across) * width + (n % across) * stops);
    for (let j = 0; j < stops; j++, to += 4) {
      // a smooth curve through the points, at one of them or halfway between two
      const b = from + 3 * Math.min(j >> 1, k - 2), c = b + 3, half = j & 1, last = j === stops - 1;
      const first = b === from, end = c === from + 3 * (k - 1);
      const Bx = points[b], By = points[b + 1], Bz = points[b + 2], Cx = points[c], Cy = points[c + 1], Cz = points[c + 2];
      const Ax = first ? 2 * Bx - Cx : points[b - 3], Ay = first ? 2 * By - Cy : points[b - 2], Az = first ? 2 * Bz - Cz : points[b - 1];
      const Dx = end ? 2 * Cx - Bx : points[c + 3], Dy = end ? 2 * Cy - By : points[c + 4], Dz = end ? 2 * Cz - Bz : points[c + 5];
      let x, y, z, tx, ty, tz;
      if (half) {
        x = (9 * (Bx + Cx) - Ax - Dx) / 16;
        y = (9 * (By + Cy) - Ay - Dy) / 16;
        z = (9 * (Bz + Cz) - Az - Dz) / 16;
        tx = 0.25 * (Ax - Dx) + 2.75 * (Cx - Bx);
        ty = 0.25 * (Ay - Dy) + 2.75 * (Cy - By);
        tz = 0.25 * (Az - Dz) + 2.75 * (Cz - Bz);
      } else if (last) {
        [x, y, z, tx, ty, tz] = [Cx, Cy, Cz, Dx - Bx, Dy - By, Dz - Bz];
      } else {
        [x, y, z, tx, ty, tz] = [Bx, By, Bz, Cx - Ax, Cy - Ay, Cz - Az];
      }
      const whole = Math.abs(tx) + Math.abs(ty) + Math.abs(tz);
      let p = tx / whole, q = ty / whole;
      if (tz < 0) {
        const flat = p;
        p = (1 - Math.abs(q)) * (p < 0 ? -1 : 1);
        q = (1 - Math.abs(flat)) * (q < 0 ? -1 : 1);
      }
      for (let lamp = 0; lamp < 5; lamp++) {
        const planes = near[lamp], [low, high, share] = lamp ? restAt[j] : keyAt[j];
        got[lamp] = Math.round((planes[low][i] * (1 - share) + planes[high][i] * share) * 255 / 63);
      }
      out[to] = signed(x / reach) | signed(y / reach) << 16;
      out[to + 1] = signed(z / reach) | got[0] << 16 | got[1] << 24;
      out[to + 2] = Math.round((p + 1) * 2047.5) | Math.round((q + 1) * 2047.5) << 12 | got[2] << 24;
      out[to + 3] = got[3] | got[4] << 8;
    }
  }
  const radius = plane("radius"), hairs = new Uint32Array(4 * STRANDS_ACROSS * Math.ceil(count / STRANDS_ACROSS));
  const green = plane("color_green"), red = plane("color_red"), blue = plane("color_blue");
  const lightG = plane("light_green"), lightR = plane("light_red"), lightB = plane("light_blue");
  for (let n = 0; n < count; n++) {
    const i = order[n] % 0x40000, g = green[i], l = lightG[i];
    hairs[4 * n] = patch[i] | radius[i] << 16 | step[i] << 24;
    hairs[4 * n + 1] = g + red[i] & 255 | g << 8 | (g + blue[i] & 255) << 16;
    hairs[4 * n + 2] = l + lightR[i] & 255 | l << 8 | (l + lightB[i] & 255) << 16;
    hairs[4 * n + 3] = rootX[i] | rootY[i] << 8 | rootZ[i] << 16;
  }
  return { reach, across, width, stops: out, hairs };
}

// As a worker: first the file, once, then parts to comb.
if (typeof document === "undefined") {
  let data = null;
  addEventListener("message", ({ data: { file, id, about, part, middle, count } }) => {
    if (file) data = file;
    if (!part) return;
    const made = comb(about, part, middle, data, count);
    postMessage({ id, made }, [made.stops.buffer, made.hairs.buffer]);
  });
}
