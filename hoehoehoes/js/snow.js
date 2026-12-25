// Snow that lies on him: on skin, fur, beard, hat and its trim. It is a map of him as he stands at rest, seen from the front, of
// how thick it lies and how wet it is, so it goes with him wherever he wobbles. It settles where he faces up. Under the belt
// there is none. It costs nothing while no toy has it.
//
//   snowOn(by)   the snow, for as long as the toy is on; two toys may have it at once. When the last of them goes, it melts away.
//                `where` is a name of PLACES, or [x, y, radius] for a round spot of him at rest, see under() of input.js, or
//                left out for all of him:
//     lay(where, amount)     more snow: 0.1 is a dusting, 1 thick, 1.5 the most there can be
//     take(where, share)     takes a share of it away (1 is all) and says how much that was, in litres, to throw about
//     melt(where, share)     turns a share of it into water, which leaves him dark and shiny
//     soak(where, amount)    makes him wet without snow, 1 is dripping
//     dry(share)             and dries him
//     amount(where), wetness(where)   how much there is on average
//     thickest(where)        [x, y, z] of a place at rest where much of it lies, or null: whereIs of physics.js knows where that is now
//   surveyed()   the work that the first snow of a visit costs, a tenth of a second and more, for whoever wants to do it ahead in small
//                pieces: a generator that rests after each of them
import * as THREE from "../vendor/three/build/three.module.js";
import { switchOff, switchOn } from "./extras.js";
import { plain } from "./pick.js";
import { beforeDrawing } from "./stage.js";
import { onReturn } from "./toys.js";

// The map: cells of CELL metres from its lower left corner on. DEEPEST snow is as thick as THICK metres.
const WIDE = 130, TALL = 200, CELL = 0.008, LEFT = -0.52, LOW = -0.95, DEEPEST = 1.5, THICK = 0.014;
const BELT = -0.33, HIPS = 0.26;
// Where on him, as boxes [from x, to x, from y, to y] with soft edges; the beard is round.
export const PLACES = {
  hat: [-0.16, 0.26, 0.40, 0.65], beard: [-0.115, 0.115, -0.01, 0.335], belly: [-0.24, 0.24, -0.33, -0.09],
  shoulder_L: [0.09, 0.33, 0.05, 0.25], chest_L: [0, 0.24, -0.07, 0.08], arm_L: [0.26, 0.52, -0.62, 0.05],
  shoulder_R: [-0.33, -0.09, 0.05, 0.25], chest_R: [-0.24, 0, -0.07, 0.08], arm_R: [-0.52, -0.26, -0.62, 0.05],
};
const SOFT = 0.03, BEARD_LIES = 0.6, BEARD_Z = 0.19, BACK = -0.3;
// The survey rests after so many cells.
const PIECE = 4000;
// What is left when the toys are gone melts this fast, a second, and dries this fast.
const THAWS = 5, DRIES = 1.6;

export const snowy = { uSnow: { value: null } };

const users = new Set(), snow = new Float32Array(WIDE * TALL), wet = new Float32Array(WIDE * TALL);
let parts = null, lies = null, depth = null, grain = null, masks = null, picture = null, changed = false;

// look.js: what it lies on.
export function lieOn(some) {
  parts = some;
}

const X = (i) => LEFT + (i % WIDE + 0.5) * CELL, Y = (i) => LOW + (Math.floor(i / WIDE) + 0.5) * CELL;
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// For each cell: how far up the skin or cloth faces there, how far in front it is, and a grain that makes the snow uneven.
export function* surveyed() {
  if (lies) return;
  const [up, front, uneven] = [0, 1, 2].map(() => new Float32Array(WIDE * TALL)), found = {};
  front.fill(-1);
  for (const mesh of [parts.body, parts.hat, parts.trim_core]) {
    if (!mesh) continue;
    const place = plain(mesh.geometry.attributes.position), faces = plain(mesh.geometry.attributes.normal);
    yield;
    for (let j = 0; j < place.length; j += 3) {
      const i = Math.floor((place[j] - LEFT) / CELL) + WIDE * Math.floor((place[j + 1] - LOW) / CELL);
      // his back does not count where no point of his front is in a cell: a neighbour's value fills that below
      if (!(place[j + 2] > (front[i] ?? Infinity)) || faces[j + 2] < BACK) continue;
      front[i] = place[j + 2];
      up[i] = Math.max(0, faces[j + 1]);
    }
    yield;
  }
  // cells between the points of the mesh take after their neighbours
  for (let pass = 0; pass < 3; pass++) {
    const was = front.slice();
    for (let i = WIDE + 1; i < was.length - WIDE - 1; i++) {
      if (i % PIECE === 0) yield;
      if (was[i] > -1) continue;
      const near = [i - 1, i + 1, i - WIDE, i + WIDE].reduce((best, k) => (was[k] > was[best] ? k : best));
      if (was[near] > -1) [front[i], up[i]] = [was[near], up[near]];
    }
  }
  const [x0, x1, y0, y1] = PLACES.beard;
  for (let i = 0; i < up.length; i++) {
    if (i % PIECE === 0) yield;
    const x = X(i), y = Y(i);
    if (Math.hypot((x - (x0 + x1) / 2) / (x1 - x0), (y - (y0 + y1) / 2) / (y1 - y0)) < 0.5) [up[i], front[i]] = [Math.max(up[i], BEARD_LIES), Math.max(front[i], BEARD_Z)];
    if (y < BELT && Math.abs(x) < HIPS) up[i] = 0;
    uneven[i] = 0.55 + 0.9 * lumps(x * 45 + 7, y * 45 + 3) * (0.6 + 0.8 * lumps(x * 130, y * 130));
  }
  for (const [name, [x0, x1, y0, y1]] of Object.entries(PLACES)) {
    yield;
    found[name] = listed(up, (x, y) => smooth((x - x0) / SOFT + 0.5) * smooth((x1 - x) / SOFT + 0.5) * smooth((y - y0) / SOFT + 0.5) * smooth((y1 - y) / SOFT + 0.5));
  }
  found.all = listed(up, () => 1);
  [lies, depth, grain, masks] = [up, front, uneven, found];
}

// Even hills between random heights, the same on every visit.
function lumps(x, y) {
  const [i, j] = [Math.floor(x), Math.floor(y)], [s, t] = [smooth(x - i), smooth(y - j)];
  const high = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  return (high(i, j) * (1 - s) + high(i + 1, j) * s) * (1 - t) + (high(i, j + 1) * (1 - s) + high(i + 1, j + 1) * s) * t;
}

function listed(up, share) {
  const cells = [], shares = [];
  for (let i = 0; i < up.length; i++) {
    const s = up[i] > 0 ? share(X(i), Y(i)) : 0;
    if (s > 0.01) {
      cells.push(i);
      shares.push(s);
    }
  }
  return { cells, shares };
}

// Calls fn(cell, share) for all cells of a place.
function over(where = "all", fn) {
  if (Array.isArray(where)) {
    const [x, y, round] = where, at = (v, from) => Math.floor((v - from) / CELL);
    for (let row = Math.max(0, at(y - round, LOW)); row <= Math.min(TALL - 1, at(y + round, LOW)); row++) {
      for (let column = Math.max(0, at(x - round, LEFT)); column <= Math.min(WIDE - 1, at(x + round, LEFT)); column++) {
        const i = row * WIDE + column, s = lies[i] > 0 ? smooth(1.5 - 1.5 * Math.hypot(X(i) - x, Y(i) - y) / round) : 0;
        if (s > 0) fn(i, s);
      }
    }
    return;
  }
  const { cells, shares } = masks[where] ?? masks.all;
  for (let k = 0; k < cells.length; k++) fn(cells[k], shares[k]);
}

function average(list, where) {
  let sum = 0, all = 0;
  over(where, (i, s) => {
    sum += s * lies[i] * list[i];
    all += s * lies[i];
  });
  return all ? sum / all : 0;
}

const handle = {
  lay(where, amount) {
    over(where, (i, s) => { snow[i] = Math.min(DEEPEST, snow[i] + amount * s * Math.sqrt(lies[i]) * grain[i]); });
    changed = true;
  },
  take(where, share = 1) {
    let sum = 0;
    over(where, (i, s) => {
      const gone = snow[i] * Math.min(1, share * s);
      snow[i] -= gone;
      sum += gone;
    });
    changed = true;
    return sum * THICK * CELL * CELL * 1000;
  },
  melt(where, share = 1) {
    over(where, (i, s) => {
      const gone = snow[i] * Math.min(1, share * s);
      snow[i] -= gone;
      wet[i] = Math.min(1, wet[i] + 2 * gone);
    });
    changed = true;
  },
  soak(where, amount = 1) {
    over(where, (i, s) => { wet[i] = Math.min(1, wet[i] + amount * s); });
    changed = true;
  },
  dry(share = 1) {
    for (let i = 0; i < wet.length; i++) wet[i] *= 1 - Math.min(1, share);
    changed = true;
  },
  amount: (where) => average(snow, where),
  wetness: (where) => average(wet, where),
  thickest(where) {
    let most = 0.15, best = -1;
    over(where, (i, s) => {
      const has = snow[i] * s * (0.7 + 0.3 * Math.random());
      if (has > most) [most, best] = [has, i];
    });
    return best < 0 ? null : [X(best), Y(best), depth[best]];
  },
};

export function snowOn(by) {
  for (const work = surveyed(); !work.next().done;);
  if (!picture) {
    picture = new THREE.DataTexture(new Uint8Array(2 * WIDE * TALL), WIDE, TALL, THREE.RGFormat);
    picture.minFilter = picture.magFilter = THREE.LinearFilter;
    snowy.uSnow.value = picture;
  }
  users.add(by);
  beforeDrawing.add(paint);
  switchOn("SNOW");
  return handle;
}
onReturn((by) => users.delete(by));

// The same for whoever only has to do with the snow that is there and does not keep it: null when nobody brought any.
export const snowNow = () => (users.size ? handle : null);

function paint(dt) {
  if (!users.size) {
    handle.melt("all", 1 - Math.exp(-THAWS * dt));
    handle.dry(1 - Math.exp(-DRIES * dt));
    if (snow.every((v) => v < 0.02) && wet.every((v) => v < 0.02)) {
      snow.fill(0);
      wet.fill(0);
      beforeDrawing.delete(paint);
      switchOff("SNOW");
    }
  }
  if (!changed) return;
  changed = false;
  const { data } = picture.image;
  for (let i = 0; i < snow.length; i++) {
    data[2 * i] = snow[i] * (255 / DEEPEST);
    data[2 * i + 1] = wet[i] * 255;
  }
  picture.needsUpdate = true;
}

// For any shader, told where a place is at rest. snowAt: how thick it lies there and how wet it is. snowHere: how much of it
// stays on a surface that faces n now; much of it holds on to steep places, too. snowOver: how far out its own surface is.
export const SNOW_CODE = `
#ifdef SNOW
uniform sampler2D uSnow;
vec2 snowAt(vec3 rest) {
  return textureLod(uSnow, (rest.xy - vec2(${LEFT}, ${LOW})) / vec2(${(WIDE * CELL).toFixed(4)}, ${(TALL * CELL).toFixed(4)}), 0.0).xy * vec2(${DEEPEST}, 1.0);
}
float snowHere(vec3 rest, vec3 n) {
  float deep = snowAt(rest).x;
  return deep * smoothstep(0.10 - 0.45 * deep, 0.65, n.y);
}
vec3 snowOver(vec3 rest, vec3 n) {
  return (n + vec3(0.0, 1.0, 0.0)) * (${(THICK / 2).toFixed(4)} * smoothstep(0.30, 1.1, snowHere(rest, n)));
}
#endif
`;
