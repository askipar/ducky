// All his hair: body hair, beard and the white trim, drawn strand by strand from hair.bin, which model/mooboink/strands.py
// packs and describes.
//
// Order and edges. Most hairs are far thinner than a pixel, so what matters is how much of each pixel they cover. Every
// strand is a ribbon two pixels wider than the hair, and the fragment shader works out how much of the pixel the hair
// covers, so edges are smooth without multisampling and nothing flickers when he moves. Covering a pixel in part needs
// blending from back to front. The camera never leaves the front and neighbours move together, so the order found once
// at rest, by how far away each strand is, holds: the strands are sorted when they are unpacked and drawn in that order,
// each part in one call, without writing depth. Alpha to coverage was the other way; with four samples a pixel and hairs
// that cover a tenth of one, it is all grain.
//
// Movement. The strands of a patch, a spot of skin 16 mm wide, move with it. Each frame Patches works out on the
// processor where every patch has gone, how it has turned and how far the ends of its hair lag behind, and hands that to
// the vertex shader as a small texture. What blows on it and how heavy it is, world.js says.
//
// Light. For each lamp the vertex shader works out what a hair sends to the camera: light off its surface, a tinted
// highlight from inside it, and light that comes through it from behind, which makes white hair glow at the edges. These
// are the three paths of Marschner, with the numbers of Chiang's model, which the path-traced photographs use, fitted by
// simple curves. A hair also lets through what lies behind it, most of it if it is white, so it covers less than its
// width. The share of each lamp that gets to a place in the hair and the light that comes from all round are baked.
import * as THREE from "../vendor/three/build/three.module.js";
import { frame, speed } from "./clock.js";
import { knows } from "./extras.js";
import { PARTY_CODE, party } from "./party.js";
import { bends, drawn, shareAt } from "./poses.js";
import { SNOW_CODE, snowy } from "./snow.js";
import { EXPOSURE, OFF, house, lens, pixel, strands } from "./stage.js";
import { extra, winds } from "./world.js";

// How each part behaves. lift is how much nearer in depth it is drawn, in metres, so that skin which bulges up under it
// does not come through. hz and damping are the spring that its ends hang on; ends is the length in metres that lags by
// as much as the spring does. gloss is how wide the highlight is along the hair, clear how much of the light from
// straight behind it goes on straight, dense whether other hairs lie behind a hair or the skin, white how much more light
// goes round from hair to hair than the bake holds: measured against the path-traced photographs. shut is what the bake
// is taken to hold at least: where it says that nothing gets, white fur hands on light from hair to hair all the same.
const KINDS = {
  fur: { lift: 0.004, hz: 5.2, damping: 0.35, ends: 0.035, gloss: 0.28, clear: 0.80, dense: 0, white: 1, shut: 0, rim: 1.7 },
  beard: { lift: 0.012, hz: 2.4, damping: 0.22, ends: 0.10, gloss: 0.26, clear: 0.5, dense: 1, white: 1.9, shut: 0, rim: 0.6 },
  trim: { lift: 0.006, hz: 6.0, damping: 0.4, ends: 0.022, gloss: 0.30, clear: 0.3, dense: 1, white: 2.1, shut: 0.02, rim: 1 },
};
// Strands to an instance: a graphics card is slow with thousands of tiny ones. Under FINE metres a pixel the curves are
// drawn with twice as many pieces; those of the beard, which are long, from FINE_BEARD on.
const BATCH = 16, FINE = 0.00060, FINE_BEARD = 0.00090;
const PATCHES_ACROSS = 128, STRANDS_ACROSS = 1024, WIDEST = 4096, LONGEST_CODE = 12, TEXELS = 6;
const MAX_STEP = 1 / 30, STILL = 1e-5;

// For records of him: how far the ends of the hair lag behind, three numbers to a patch. watcher(lag) is called once a picture
// with all of them; while `shown` holds such a list, that is what the hair does.
export const hairLag = { count: 0, watcher: null, shown: null };

// ---- reading the file

// One plane of bytes, as strands.py squeezed it: the lengths of 256 codes, four bits each, then the codes.
function unpack(data, at, count) {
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

// The patches of a part, one set after the other for each place along the strand that has its own: where they are, the
// bones they follow and by how much, and how that changes with place. Then which way the skin faces, and its light.
function readPatches(about, part, data) {
  const { patches, stations } = part, all = patches * stations;
  const spot = (name) => unpack(data, about.planes[part.spot[name]], all);
  const patch = (name) => unpack(data, about.planes[part.patch[name]], patches);
  const middle = new Float32Array(3 * all), normal = new Float32Array(3 * patches), under = new Float32Array(3 * patches);
  const joints = new Uint8Array(4 * all), shares = new Float32Array(4 * all), slopes = new Float32Array(12 * all);
  ["x", "y", "z"].forEach((axis, k) => {
    const high = spot(axis + "_high"), low = spot(axis + "_low"), way = patch("n" + axis);
    for (let i = 0; i < all; i++) middle[3 * i + k] = part.low[k] + (high[i] << 8 | low[i]) / 65535 * part.wide;
    for (let i = 0; i < patches; i++) normal[3 * i + k] = (way[i] - 128) / 127;
  });
  for (let k = 0; k < 4; k++) {
    const joint = spot("joint_" + k), share = spot("share_" + k);
    for (let i = 0; i < all; i++) {
      joints[4 * i + k] = joint[i];
      shares[4 * i + k] = share[i];
    }
  }
  for (let k = 0; k < 12; k++) {
    const high = spot(`slope_${k}_high`), low = spot(`slope_${k}_low`);
    for (let i = 0; i < all; i++) slopes[12 * i + k] = (high[i] << 24 >> 16 | low[i]) / 32767 * part.steepest;
  }
  for (let i = 0; i < all; i++) {
    const whole = shares[4 * i] + shares[4 * i + 1] + shares[4 * i + 2] + shares[4 * i + 3];
    for (let k = 0; k < 4; k++) shares[4 * i + k] /= whole;
  }
  const green = patch("under_green"), red = patch("under_red"), blue = patch("under_blue");
  for (let i = 0; i < patches; i++) {
    const long = Math.hypot(normal[3 * i], normal[3 * i + 1], normal[3 * i + 2]);
    for (let k = 0; k < 3; k++) normal[3 * i + k] /= long;
    [green[i] + red[i] & 255, green[i], green[i] + blue[i] & 255].forEach((v, k) => { under[3 * i + k] = (v / 255) ** 2 * part.under; });
  }
  return { middle, normal, under, joints, shares, slopes };
}

const signed = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767) & 0xffff;

// Whole numbers for the vertex shader. The page's own copy goes when the graphics card has it.
function numbers(data, width) {
  const t = new THREE.DataTexture(data, width, data.length / 4 / width, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
  t.internalFormat = "RGBA32UI";
  t.needsUpdate = true;
  t.onUpdate = () => { t.image.data = null; };
  return t;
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
function comb(about, part, middle, data, count) {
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
  return { reach, across, stops: numbers(out, width), hairs: numbers(hairs, STRANDS_ACROSS) };
}

// ---- drawing

// The share of the light from behind that is left where a pile on the canvas is as dark as one in the light.
const LEFT = "0.4";
const VERTEX = `
#include <tonemapping_pars_fragment>
precision highp int;
#define LAMPS 4
uniform highp usampler2D uStops, uHairs;
uniform highp sampler2D uPatches;
uniform int uCount, uAcross, uStations, uPatchCount;
uniform float uSpans, uReach, uStep, uRoot, uRadius, uWiden, uPixel, uLift, uEnds, uGloss, uClear, uDense, uWhite, uShut, uRim, uRoom, uFloor;
uniform vec2 uLens;
uniform vec3 uLampAt[LAMPS], uLampAim[LAMPS], uLampRight[LAMPS], uLampUp[LAMPS], uLampColor[LAMPS];
uniform float uLight;
varying vec4 vColor;
varying vec2 vAcross;
${PARTY_CODE}
${SNOW_CODE}
#if defined(PARTY) || defined(SNOW)
// Where the middle of a patch is at rest (0), and which way its skin faces there (1).
uniform highp sampler2D uPlaces;
vec3 atRest(int i, int k) { return texelFetch(uPlaces, ivec2((i % ${PATCHES_ACROSS}) * 2 + k, i / ${PATCHES_ACROSS}), 0).xyz; }
#endif

const vec3 LUMA = vec3(0.3, 0.55, 0.15), SET = vec3(0.07, 0.05, 0.035);

vec3 turned(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 bytes(uint v) { return vec4(uvec4(v, v >> 8, v >> 16, v >> 24) & 255u) / 255.0; }
vec4 patchAt(int i, int k) { return texelFetch(uPatches, ivec2((i % ${PATCHES_ACROSS}) * ${TEXELS} + k, i / ${PATCHES_ACROSS}), 0); }

// How likely light is to leave at a slant x from the straight way, for a highlight this wide.
float lobe(float x, float wide2) { return exp(-0.5 * x * x / wide2) * 0.3989 * inversesqrt(wide2); }

// What the canvas shows for this light.
vec3 shown(vec3 light) {
  vec3 c = CustomToneMapping(light);
  return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, 12.92 * c, lessThan(c, vec3(0.0031308)));
}

void main() {
  int hair = gl_InstanceID * ${BATCH} + int(position.z);
  gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
  if (hair >= uCount) return;
  uvec4 stop = texelFetch(uStops, ivec2((hair % uAcross) * int(uSpans + 1.0) + int(position.x), hair / uAcross), 0);
  uvec4 about = texelFetch(uHairs, ivec2(hair % ${STRANDS_ACROSS}, hair / ${STRANDS_ACROSS}), 0);
  float s = position.x / uSpans;
  vec3 bend = vec3(unpackSnorm2x16(stop.x), unpackSnorm2x16(stop.y).x) * uReach;
  vec3 way = vec3(uvec3(stop.z, stop.z >> 12, 0u) & 4095u) / 2047.5 - 1.0;
  way.z = 1.0 - abs(way.x) - abs(way.y);
  way.xy += mix(vec2(-1.0), vec2(1.0), lessThan(way.xy, vec2(0.0))) * max(-way.z, 0.0);
  way = normalize(way);
  vec4 size = bytes(about.x), dye = bytes(about.y), lit = bytes(about.z);
  vec4 near = vec4(bytes(stop.y).zw, bytes(stop.z).w, bytes(stop.w).x);
  float room = bytes(stop.w).y;
  vec3 color = dye.rgb * dye.rgb, light = lit.rgb * lit.rgb * uLight;

  // the root goes with the skin, and the hair turns with it but does not stretch
  int spot = int(about.x & 65535u);
  vec3 root = (bytes(about.w).xyz * 255.0 - 128.0) / 127.0 * uRoot;
  vec4 px = patchAt(spot, 0), py = patchAt(spot, 1), pz = patchAt(spot, 2), q = patchAt(spot, 3), lag = patchAt(spot, 4);
  vec4 under = patchAt(spot, 5);
  #ifdef SNOW
  // wet hair hangs, and so does what bears a load
  vec2 snow = snowAt(atRest(spot, 0) + root + bend);
  lag.y -= 0.030 * snow.y + 0.015 * min(snow.x, 1.0);
  #endif
  vec3 foot = vec3(dot(px, vec4(root, 1.0)), dot(py, vec4(root, 1.0)), dot(pz, vec4(root, 1.0)));
  vec3 rise = turned(q, bend), along = turned(q, way);
  if (uStations > 1) {
    // a beard hangs from the face, but its ends go with the chin
    float at = s * float(uStations - 1);
    int low = min(int(at), uStations - 2);
    vec4 whole = vec4(root + bend, 1.0);
    vec3 here = vec3(0.0), ways = vec3(0.0);
    for (int k = 0; k < 2; k++) {
      int which = low + k;
      float share = k == 0 ? 1.0 - at + float(low) : at - float(low);
      if (which == 0) {
        here += (foot + rise) * share;
        ways += along * share;
      } else {
        int one = spot + which * uPatchCount;
        vec4 x = patchAt(one, 0), y = patchAt(one, 1), z = patchAt(one, 2);
        here += vec3(dot(x, whole), dot(y, whole), dot(z, whole)) * share;
        ways += vec3(dot(x.xyz, way), dot(y.xyz, way), dot(z.xyz, way)) * share;
      }
    }
    rise = here - foot;
    along = normalize(ways);
  }
  // the ends lag behind, those of long hair no more than twice as far as its spring, and swing round rather than stretch
  float pull = s * size.w * uStep / uEnds, held = 1.0 + 0.5 * pull * pull, was = length(rise);
  vec3 hung = rise + lag.xyz * pull * pull / held;
  rise = was > 1e-6 ? hung * was / max(length(hung), 1e-6) : rise;
  along = normalize(along + lag.xyz * 2.0 * pull / (uEnds * held * held));
  vec3 here = foot + rise, eye = normalize(cameraPosition - here);

  #if defined(PARTY) || defined(SNOW)
  vec3 facing = turned(q, atRest(spot, 1));
  #endif
  #ifdef SNOW
  // it lies on the hairs that are on top, at first on a few of them
  float holds = smoothstep(-0.35, 0.6, facing.y + 0.55 * uDense);
  float frost = clamp(1.5 * sqrt(snow.x) * holds - 0.7 * fract(float(hair) * 0.618034), 0.0, 1.0);
  color *= 1.0 - 0.45 * snow.y;
  light *= 1.0 - 0.30 * snow.y;
  #endif
  // how much a hair of this colour takes from light that crosses it, and how slowly light goes from hair to hair
  float pale = log(max(dot(color, LUMA), 0.002)), slow = 2.0 * (0.12 + 0.058 * pale * pale);
  vec3 dark = log(max(color, vec3(0.002))), take = dark * dark / 32.6;
  float tv = dot(along, eye), cv = sqrt(max(1.0 - tv * tv, 0.0)), slant = 1.0 / sqrt(1.0 - 0.416 * tv * tv);
  vec3 once = exp(-1.9 * slant * take), twice = exp(-3.6 * slant * take);
  float gloss2 = uGloss * uGloss;
  vec3 front = vec3(0.0), behind = vec3(0.0);
  float open = uRoom * pow(max(room, uShut), slow) + uFloor;
  for (int i = 0; i < LAMPS; i++) {
    vec3 to = uLampAt[i] - here;
    float far2 = dot(to, to);
    vec3 l = to * inversesqrt(far2), power = uLampColor[i] * max(-dot(l, uLampAim[i]), 0.0) / far2;
    open += dot(power, LUMA) * 0.3183 * pow(max(near[i], uShut), slow);
    float tl = dot(along, l), cl = sqrt(max(1.0 - tl * tl, 0.0)), x = tl + tv, c2 = max(cl * cv, 0.03);
    float a = dot(along, uLampRight[i]), b = dot(along, uLampUp[i]), wide2 = (a * a + b * b) / far2;
    float around = clamp((dot(l, eye) - tl * tv) / c2, -1.0, 1.0);
    power *= near[i] * near[i];
    if (i < 2) {
      float graze = 1.0 - sqrt(c2), g2 = graze * graze;
      front += power * (lobe(x + 0.07, gloss2 * c2 + wide2) * (0.0115 + 0.3 * g2 * g2 * graze)
                        + lobe(x - 0.14, 4.0 * gloss2 * c2 + wide2) * exp(6.3 * around - 9.24) * twice);
    } else {
      behind += power * lobe(x - 0.035, 0.25 * gloss2 * c2 + wide2) * exp(-3.53 - (4.155 + 1.265 * around) * around) * once;
    }
  }
  #ifdef PARTY
  // of the party lights nobody has baked how much gets here: about as much as of the room's
  float gets = 0.35 + 0.65 * room;
  vec3 beams = vec3(0.0);
  for (int i = 0; i < BEAMS; i++) {
    vec3 l, power = beamLight(i, here, l) * gets * smoothstep(-0.25, 0.45, dot(facing, l));
    beams += power;
    float tl = dot(along, l), cl = sqrt(max(1.0 - tl * tl, 0.0)), x = tl + tv, c2 = max(cl * cv, 0.03);
    float around = clamp((dot(l, eye) - tl * tv) / c2, -1.0, 1.0), graze = 1.0 - sqrt(c2), g2 = graze * graze;
    front += 3.14159 * gets * power * (lobe(x + 0.07, gloss2 * c2 + 0.002) * (0.0115 + 0.3 * g2 * g2 * graze)
                                       + lobe(x - 0.14, 4.0 * gloss2 * c2 + 0.002) * exp(6.3 * around - 9.24) * twice);
  }
  #endif
  // what goes straight through is left to what is there already; the rest of the light from all round is sent on
  vec3 clear = 0.86 * uClear * once;
  float hides = 1.0 - dot(clear, LUMA);
  vec3 sent = front + light * uWhite * open * lag.w * (0.073 + 0.06 * twice + 0.86 * (1.0 - uClear) * once);
  #ifdef PARTY
  sent += beams * dot(light, LUMA) * uWhite * (0.073 + 0.06 * twice + 0.86 * (1.0 - uClear) * once);
  #endif
  vec3 back = mix(mix(SET, under.rgb * lag.w, smoothstep(0.0, 0.4, under.w)), sent / hides, uDense);
  sent += behind * uRim + (clear - dot(clear, LUMA)) * back;
  #ifdef SNOW
  vec3 white = vec3(open * lag.w);
  #ifdef PARTY
  white += beams;
  #endif
  white *= vec3(0.87, 0.84, 0.80);
  sent = mix(sent, white, frost);
  hides = mix(hides, 1.0, frost);
  // and what lies behind it is as white
  back = mix(back, white, max(0.8 * frost, smoothstep(0.3, 0.7, snowHere(atRest(spot, 0) + root, facing))));
  #endif

  // What stands before or behind the plane in focus is blurred: the same hair, spread over more pixels.
  float off = min(uLens.y * abs(here.z - uLens.x) / (max(cameraPosition.z - here.z, 1.0) * uPixel), 4.5), soft = sqrt(1.0 + 0.375 * off * off);

  // A ribbon that faces the camera, a pixel wider than the hair on either side, or more where it is blurred. The canvas holds what the film shows, not
  // light, and hairs lie on it one over the other. So a hair gets the colour of a pile so deep that nothing shows behind
  // it, and the cover with which it takes as many hairs on the canvas as in the light to come most of the way there.
  float wide = 2.0 * size.z * uRadius * uWiden * mix(1.0, 0.25, s) / uPixel;
  #ifdef SNOW
  wide *= 1.0 + 1.5 * frost;
  #endif
  float middle = wide < 2.0 ? wide - 0.25 * wide * wide : 1.0;
  vec3 deep = sent / hides, bare = shown(back), pile = shown(deep), most = shown(mix(deep, back, ${LEFT}));
  float gap = dot(bare - pile, LUMA), share = abs(gap) < 0.02 ? ${LEFT} : clamp(dot(most - pile, LUMA) / gap, 0.02, 0.98);
  float cover = 1.0 - pow(1.0 - hides * middle, log(share) / log(${LEFT}));
  vColor = vec4(pile * cover, cover) / middle;
  vAcross = vec2(position.y * (0.5 * wide + soft), 0.5 * wide);
  vec4 view = viewMatrix * vec4(here + normalize(cross(along, eye)) * vAcross.x * uPixel, 1.0);
  vAcross /= soft;
  gl_Position = projectionMatrix * view;
  vec4 nearer = projectionMatrix * (view + vec4(0.0, 0.0, uLift, 0.0));
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;

const FRAGMENT = `
varying vec4 vColor;
varying vec2 vAcross;
// How much of a soft pixel lies left of x, in pixels.
float left(float x) { x = clamp(x, -1.0, 1.0); return x - 0.5 * x * abs(x); }
void main() { gl_FragColor = vColor * (left(vAcross.x + vAcross.y) - left(vAcross.x - vAcross.y)); }`;

// BATCH ribbons of so many pieces. Each corner knows its stop, its side and which strand of the batch it belongs to.
function ribbons(spans, skip) {
  const corners = [], index = [], pieces = spans / skip;
  for (let n = 0; n < BATCH; n++) {
    for (let i = 0; i <= pieces; i++) {
      const at = corners.length / 3;
      corners.push(i * skip, -1, n, i * skip, 1, n);
      if (i < pieces) index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
    }
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(corners, 3));
  geometry.setIndex(index);
  return geometry;
}

// ---- moving

const matrix = new THREE.Matrix4(), push = new THREE.Vector3();

// The patches of a part as they are now, in a texture of TEXELS texels to a patch: three rows that take a place near the
// middle of the patch at rest to where it is now, how the skin has turned, how far the ends of the hair lag behind and how
// much more light the skin faces than at rest, and what the skin sends out and how far it faces the camera.
class Patches {
  constructor(about, part, spots, model) {
    Object.assign(this, spots, { n: part.patches, stations: part.stations });
    const kind = KINDS[part.name] ?? KINDS.fur, { n } = this;
    this.pull = (2 * Math.PI * kind.hz) ** 2;
    this.drag = 4 * Math.PI * kind.hz * kind.damping;
    const rows = Math.ceil(n * this.stations / PATCHES_ACROSS);
    this.out = new Float32Array(4 * TEXELS * PATCHES_ACROSS * rows);
    this.texture = new THREE.DataTexture(this.out, TEXELS * PATCHES_ACROSS, rows, THREE.RGBAFormat, THREE.FloatType);
    let skeleton = null;
    model.traverse((ob) => { skeleton ??= ob.skeleton ?? null; });
    this.bones = about.bones.map((name) => {
      const i = skeleton ? skeleton.bones.findIndex((bone) => bone.name === name) : -1;
      if (i < 0) return null;
      // the fur of the hat goes with the hat, which has a bone of its own on his head (physics.js)
      const hat = part.name === "trim" && name === "head" ? skeleton.bones[i].getObjectByName("hat") : null;
      return { bone: hat ?? skeleton.bones[i], back: skeleton.boneInverses[i] };
    });
    this.root = about.bones.indexOf("root");
    this.still = Float32Array.from({ length: 4 * n * this.stations }, (_, k) => shareAt(this.middle[3 * (k >> 2) + 1])[k & 3]);
    this.moves = new Float32Array(12 * this.bones.length);
    this.turns = new Uint8Array(this.bones.length);
    // a way along the skin, square to the way it faces; the way to each lamp and what it gives; and all they give at rest
    this.along = new Float32Array(3 * n);
    this.lamps = new Float32Array(16 * n);
    this.atRest = new Float32Array(n);
    const lamps = Object.values(about.lamps), face = new THREE.Vector3(), side = new THREE.Vector3(), way = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      face.fromArray(this.normal, 3 * i);
      side.set(0, 1, 0).addScaledVector(face, -face.y);
      if (side.lengthSq() < 0.01) side.set(1, 0, 0).addScaledVector(face, -face.x);
      side.normalize().toArray(this.along, 3 * i);
      let total = 0;
      lamps.forEach((lamp, k) => {
        way.fromArray(lamp.at).sub(push.fromArray(this.middle, 3 * i));
        const power = lamp.watts / way.lengthSq() / 40;
        way.normalize().toArray(this.lamps, 16 * i + 4 * k);
        this.lamps[16 * i + 4 * k + 3] = power;
        total += power * Math.max(0, 0.85 * face.dot(way) + 0.15);
      });
      this.atRest[i] = total + 0.15;
      this.out.set(this.under.subarray(3 * i, 3 * i + 3), 4 * TEXELS * i + 20);
    }
    this.first = hairLag.count;
    hairLag.count += 3 * n;
    this.tip = new Float32Array(3 * n);
    this.speed = new Float32Array(3 * n);
    this.before = new Float32Array(3 * n);
    this.started = false;
  }

  update(dt, eye) {
    const { moves, turns, bones, n, stations, middle, normal, along, joints, shares, slopes, lamps, out, still } = this;
    const root = bends.uBends.value ? this.root : -1, { hips, chest } = drawn;
    for (let i = 0; i < bones.length; i++) {
      const e = matrix.identity().elements;
      if (bones[i]) matrix.multiplyMatrices(bones[i].bone.matrixWorld, bones[i].back);
      for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) moves[12 * i + 4 * row + col] = e[4 * col + row] - (row === col ? 1 : 0);
      turns[i] = Math.abs(e[1]) + Math.abs(e[2]) + Math.abs(e[6]) + Math.abs(e[0] - 1) + Math.abs(e[5] - 1) > STILL ? 1 : 0;
    }
    const all = n * stations;
    for (let i = 0; i < all; i++) {
      const at = 3 * i, x = middle[at], y = middle[at + 1], z = middle[at + 2];
      let X = x, Y = y, Z = z, a0 = 1, a1 = 0, a2 = 0, b0 = 0, b1 = 1, b2 = 0, c0 = 0, c1 = 0, c2 = 1;
      for (let k = 0; k < 4; k++) {
        const w = shares[4 * i + k], b = joints[4 * i + k], o = 12 * b, s = 12 * i + 3 * k;
        let u = moves[o + 3], v = moves[o + 7], t = moves[o + 11];
        if (b === root) {
          // still flesh, part of the way between the frames of his hips and his chest: see poses.js
          const h = still[4 * i], c = still[4 * i + 1], hg = still[4 * i + 2], cg = still[4 * i + 3];
          const hu = hips[0] * x + hips[1] * y + hips[2] * z + hips[3], cu = chest[0] * x + chest[1] * y + chest[2] * z + chest[3];
          const hv = hips[4] * x + hips[5] * y + hips[6] * z + hips[7], cv = chest[4] * x + chest[5] * y + chest[6] * z + chest[7];
          const ht = hips[8] * x + hips[9] * y + hips[10] * z + hips[11], ct = chest[8] * x + chest[9] * y + chest[10] * z + chest[11];
          u = h * hu + c * cu;
          v = h * hv + c * cv;
          t = h * ht + c * ct;
          a0 += w * (h * hips[0] + c * chest[0]); a1 += w * (h * hips[1] + c * chest[1] + hg * hu + cg * cu); a2 += w * (h * hips[2] + c * chest[2]);
          b0 += w * (h * hips[4] + c * chest[4]); b1 += w * (h * hips[5] + c * chest[5] + hg * hv + cg * cv); b2 += w * (h * hips[6] + c * chest[6]);
          c0 += w * (h * hips[8] + c * chest[8]); c1 += w * (h * hips[9] + c * chest[9] + hg * ht + cg * ct); c2 += w * (h * hips[10] + c * chest[10]);
        } else if (turns[b]) {
          u += moves[o] * x + moves[o + 1] * y + moves[o + 2] * z;
          v += moves[o + 4] * x + moves[o + 5] * y + moves[o + 6] * z;
          t += moves[o + 8] * x + moves[o + 9] * y + moves[o + 10] * z;
          a0 += w * moves[o]; a1 += w * moves[o + 1]; a2 += w * moves[o + 2];
          b0 += w * moves[o + 4]; b1 += w * moves[o + 5]; b2 += w * moves[o + 6];
          c0 += w * moves[o + 8]; c1 += w * moves[o + 9]; c2 += w * moves[o + 10];
        }
        X += w * u; Y += w * v; Z += w * t;
        const p = slopes[s], q = slopes[s + 1], r = slopes[s + 2];
        a0 += u * p; a1 += u * q; a2 += u * r;
        b0 += v * p; b1 += v * q; b2 += v * r;
        c0 += t * p; c1 += t * q; c2 += t * r;
      }
      const to = 4 * TEXELS * i, home = 3 * (i % n);
      // places are counted from the middle of the root's patch, whichever station this is
      const dx = middle[home] - x, dy = middle[home + 1] - y, dz = middle[home + 2] - z;
      out[to] = a0; out[to + 1] = a1; out[to + 2] = a2; out[to + 3] = X + a0 * dx + a1 * dy + a2 * dz;
      out[to + 4] = b0; out[to + 5] = b1; out[to + 6] = b2; out[to + 7] = Y + b0 * dx + b1 * dy + b2 * dz;
      out[to + 8] = c0; out[to + 9] = c1; out[to + 10] = c2; out[to + 11] = Z + c0 * dx + c1 * dy + c2 * dz;
      if (i >= all - n) this.hang(i % n, X, Y, Z, dt);
      if (i >= n) continue;

      // the normal turns as areas do, and a way along the skin as lengths do; from the two, how the skin has turned
      const nx = normal[at], ny = normal[at + 1], nz = normal[at + 2], ax = along[at], ay = along[at + 1], az = along[at + 2];
      let Nx = nx * (b1 * c2 - c1 * b2) + ny * (c0 * b2 - b0 * c2) + nz * (b0 * c1 - c0 * b1);
      let Ny = nx * (c1 * a2 - a1 * c2) + ny * (a0 * c2 - c0 * a2) + nz * (c0 * a1 - a0 * c1);
      let Nz = nx * (a1 * b2 - b1 * a2) + ny * (b0 * a2 - a0 * b2) + nz * (a0 * b1 - b0 * a1);
      let l = 1 / Math.sqrt(Nx * Nx + Ny * Ny + Nz * Nz);
      Nx *= l; Ny *= l; Nz *= l;
      let Ax = a0 * ax + a1 * ay + a2 * az, Ay = b0 * ax + b1 * ay + b2 * az, Az = c0 * ax + c1 * ay + c2 * az;
      const off = Ax * Nx + Ay * Ny + Az * Nz;
      Ax -= off * Nx; Ay -= off * Ny; Az -= off * Nz;
      l = 1 / Math.sqrt(Ax * Ax + Ay * Ay + Az * Az);
      Ax *= l; Ay *= l; Az *= l;
      const bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax;
      const Bx = Ny * Az - Nz * Ay, By = Nz * Ax - Nx * Az, Bz = Nx * Ay - Ny * Ax;
      const qw = 1 + nx * Nx + ny * Ny + nz * Nz + ax * Ax + ay * Ay + az * Az + bx * Bx + by * By + bz * Bz;
      const qx = ny * Nz - nz * Ny + ay * Az - az * Ay + by * Bz - bz * By;
      const qy = nz * Nx - nx * Nz + az * Ax - ax * Az + bz * Bx - bx * Bz;
      const qz = nx * Ny - ny * Nx + ax * Ay - ay * Ax + bx * By - by * Bx;
      l = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
      out[to + 12] = qx * l; out[to + 13] = qy * l; out[to + 14] = qz * l; out[to + 15] = qw * l;
      let light = 0.15;
      for (let o = 16 * i; o < 16 * i + 16; o += 4) {
        light += lamps[o + 3] * Math.max(0, 0.85 * (Nx * lamps[o] + Ny * lamps[o + 1] + Nz * lamps[o + 2]) + 0.15);
      }
      out[to + 19] = light / this.atRest[i];
      const ex = eye.x - X, ey = eye.y - Y, ez = eye.z - Z;
      out[to + 23] = (Nx * ex + Ny * ey + Nz * ez) / Math.sqrt(ex * ex + ey * ey + ez * ez);
    }
    this.started = true;
    this.texture.needsUpdate = true;
  }

  // Where every patch is at rest and which way it faces, as the shaders want to know for snow and party lights.
  places() {
    const { n, middle, normal } = this, rows = Math.ceil(n / PATCHES_ACROSS), data = new Float32Array(8 * PATCHES_ACROSS * rows);
    for (let i = 0; i < n; i++) {
      data.set(middle.subarray(3 * i, 3 * i + 3), 8 * i);
      data.set(normal.subarray(3 * i, 3 * i + 3), 8 * i + 4);
    }
    const texture = new THREE.DataTexture(data, 2 * PATCHES_ACROSS, rows, THREE.RGBAFormat, THREE.FloatType);
    texture.needsUpdate = true;
    return texture;
  }

  // Writes down how far the ends lag.
  read(to) {
    const { n, out, first } = this;
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) to[first + 3 * i + k] = out[4 * TEXELS * i + 16 + k];
  }

  // The ends of a patch's hair hang on a spring from the skin, which is now at (x, y, z).
  hang(i, x, y, z, dt) {
    const { tip, speed, before, pull, drag, out } = this, at = 3 * i, to = 4 * TEXELS * i + 16;
    if (!this.started) {
      tip[at] = before[at] = x;
      tip[at + 1] = before[at + 1] = y;
      tip[at + 2] = before[at + 2] = z;
    }
    if (hairLag.shown) {
      const from = this.first + at;
      tip[at] = (before[at] = x) + hairLag.shown[from];
      tip[at + 1] = (before[at + 1] = y) + hairLag.shown[from + 1];
      tip[at + 2] = (before[at + 2] = z) + hairLag.shown[from + 2];
      speed[at] = speed[at + 1] = speed[at + 2] = dt = 0;
    }
    push.copy(extra);
    if (dt > 0) for (const blow of winds) blow(x, y, z, push, frame.to);
    if (dt > 0) {
      const less = 1 / (1 + drag * dt + pull * dt * dt), k = pull * dt * less, d = drag * less;
      speed[at] = speed[at] * less + k * (x - tip[at]) + d * (x - before[at]) + push.x * dt * less;
      speed[at + 1] = speed[at + 1] * less + k * (y - tip[at + 1]) + d * (y - before[at + 1]) + push.y * dt * less;
      speed[at + 2] = speed[at + 2] * less + k * (z - tip[at + 2]) + d * (z - before[at + 2]) + push.z * dt * less;
      tip[at] += speed[at] * dt;
      tip[at + 1] += speed[at + 1] * dt;
      tip[at + 2] += speed[at + 2] * dt;
      before[at] = x;
      before[at + 1] = y;
      before[at + 2] = z;
    }
    out[to] = tip[at] - x;
    out[to + 1] = tip[at + 1] - y;
    out[to + 2] = tip[at + 2] - z;
  }
}

// ---- putting it together

function lampUniforms(lamps) {
  const list = { uLampAt: [], uLampAim: [], uLampRight: [], uLampUp: [], uLampColor: [] }, up = new THREE.Vector3(0, 1, 0);
  for (const { at, to, size, watts, color } of Object.values(lamps)) {
    const from = new THREE.Vector3(...at), aim = new THREE.Vector3(...to).sub(from).normalize();
    const right = aim.clone().cross(up).normalize();
    list.uLampAt.push(from);
    list.uLampAim.push(aim);
    // half the lamp's size, as the spread of an even light: over the root of three
    list.uLampUp.push(right.clone().cross(aim).multiplyScalar(size[1] / 2 / Math.sqrt(3)));
    list.uLampRight.push(right.multiplyScalar(size[0] / 2 / Math.sqrt(3)));
    // what Blender calls watts gives a surface that faces the lamp a quarter of them over the distance squared
    list.uLampColor.push(new THREE.Vector3(...color).multiplyScalar(watts / 4));
  }
  return Object.fromEntries(Object.entries(list).map(([name, value]) => [name, { value }]));
}

function grow(about, part, data, model, lamps) {
  const spots = readPatches(about, part, data), patches = new Patches(about, part, spots, model);
  const kind = KINDS[part.name] ?? KINDS.fur, spans = 2 * (part.points - 1);
  const uniforms = {
    ...lamps, uPixel: pixel, uStops: { value: null }, uHairs: { value: null }, uPatches: { value: patches.texture },
    uCount: { value: 0 }, uAcross: { value: 1 }, uStations: { value: part.stations }, uPatchCount: { value: part.patches },
    uSpans: { value: spans }, uReach: { value: 1 }, uStep: { value: part.step * (part.points - 1) }, uRoot: { value: part.root },
    uRadius: { value: part.radius }, uWiden: { value: 1 }, uLift: { value: kind.lift }, uEnds: { value: kind.ends },
    uGloss: { value: kind.gloss }, uClear: { value: kind.clear }, uDense: { value: kind.dense }, uWhite: { value: kind.white }, uShut: { value: kind.shut }, uRim: { value: kind.rim }, uLens: lens, uLight: { value: part.light },
    uRoom: { value: about.room }, uFloor: { value: about.floor }, toneMappingExposure: { value: EXPOSURE }, ...house, ...party, ...snowy, uPlaces: { value: null },
  };
  const material = new THREE.ShaderMaterial({ name: "hair " + part.name, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms,
                                              transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide });
  // Arm's chips have room for 180 MB of vertices a picture, and all of the coat in fine curves fills it. On the small glass of
  // a phone only the long hairs of the beard look any different
  const long = part.points > 6 || !matchMedia("(pointer: coarse)").matches;
  const coarse = ribbons(spans, 2), fine = long ? ribbons(spans, 1) : coarse, mesh = new THREE.Mesh(coarse, material);
  mesh.name = "hair_" + part.name;
  mesh.frustumCulled = false;
  knows(mesh, material, () => { uniforms.uPlaces.value = patches.places(); });
  // fewer strands are drawn wider, so that a coat stays nearly as thick
  const thin = (share) => {
    const tiers = Math.max(1, Math.round(share * about.tiers)), count = tiers * part.count / about.tiers;
    if (uniforms.uCount.value === count) return;
    uniforms.uStops.value?.dispose();
    uniforms.uHairs.value?.dispose();
    const { reach, across, stops, hairs } = comb(about, part, spots.middle, data, count);
    uniforms.uCount.value = count;
    uniforms.uAcross.value = across;
    uniforms.uReach.value = reach;
    uniforms.uStops.value = stops;
    uniforms.uHairs.value = hairs;
    uniforms.uWiden.value = (tiers / about.tiers) ** -0.7;
    coarse.instanceCount = fine.instanceCount = Math.ceil(count / BATCH);
  };
  strands.listeners.push(thin);
  thin(strands.share);
  return { mesh, patches, coarse, fine, from: part.name === "beard" ? FINE_BEARD : FINE };
}

// hair is what files.js read, { data, about }, or null. Gives a group with one mesh to a part, which looks after itself:
// it moves with the model's bones, listens to the quality level and draws finer curves when the picture is zoomed.
export function hairFor(model, { hair } = {}) {
  const group = new THREE.Group();
  group.name = "hair";
  if (OFF.has("hair") || !hair) return group;
  const { about } = hair, data = new Uint8Array(hair.data), lamps = lampUniforms(about.lamps);
  const parts = about.parts.map((part) => grow(about, part, data, model, lamps));
  let last = 0, all = null;
  const settle = (renderer, scene, camera) => {
    const now = performance.now(), dt = last ? Math.min((now - last) / 1000, MAX_STEP) * speed() : 0;
    last = now;
    for (const { mesh, patches, coarse, fine, from } of parts) {
      patches.update(dt, camera.position);
      mesh.geometry = pixel.value < from ? fine : coarse;
    }
    if (!hairLag.watcher || hairLag.shown) return;
    all ??= new Float32Array(hairLag.count);
    for (const { patches } of parts) patches.read(all);
    hairLag.watcher(all);
  };
  parts.forEach(({ mesh }, i) => {
    mesh.renderOrder = i + 1;
    group.add(mesh);
  });
  // the first of them to be drawn moves them all, after the bones have moved
  if (parts.length) parts[0].mesh.onBeforeRender = settle;
  return group;
}
