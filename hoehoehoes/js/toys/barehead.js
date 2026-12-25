// What is under his hat, for whichever toy lifts it: an old man's white hair, combed over from a parting on his left, the
// skin that it grows on, and a red lining in the hat.
//
//   bareHead(by, stage)   has it ready for as long as that toy is on. It shows itself while the hat that is drawn is up,
//                         whoever lifted it, and costs nothing while it is down. Returns a promise that it can be shown
//                         without a hitch
//
// Where the hat sits the baked light is black, on his skin and in the brim. So while it is up the top of his head is drawn
// once more with the light that it would have without a hat, and the fur of the brim by a shader that knows of the shade in
// there. The hair is drawn by the shader of hair.js, in the format that is described there, so it is lit, blurred and sorted
// as his beard is. It is combed here, from a fixed seed, over the shape that his own points say his head has.
import * as THREE from "../../vendor/three/build/three.module.js";
import { frame, speed } from "../clock.js";
import { knows } from "../extras.js";
import { toyMaterial } from "../look.js";
import { TAU, dice, ease } from "../signal.js";
import { beforeDrawing, strands } from "../stage.js";
import { onReturn } from "../toys.js";
import { extra, winds } from "../world.js";

// The hat is up when one of these points of its brim, in front and at both sides, is so much higher than it sits, metres
// from the bone of his head.
const RIM = [[0, 0.17, 0.155], [0.09, 0.17, 0.045], [-0.09, 0.17, 0.045]], UP = 0.004;

const users = new Set(), { exp, hypot, max, min, round, sin, sqrt } = Math;
let head = null;

export function bareHead(by, stage) {
  users.add(by);
  head ??= new Head(stage);
  return head.ready;
}

// The last toy may go while the hat is still up: look() puts all this away once it has come down.
onReturn((by) => {
  users.delete(by);
});

class Head {
  constructor({ scene, prepare, parts: { body, hat } }) {
    const { bones, boneInverses } = body.skeleton, k = bones.findIndex(({ name }) => name === "head"), beard = scene.getObjectByName("hair_beard");
    this.hat = hat.skeleton.bones.find(({ name }) => name === "hat");
    this.pate = pateOf(body);
    this.lining = liningOf(hat);
    this.hair = beard ? new Hair(beard.material, bones[k], boneInverses[k]) : null;
    this.fur = scene.getObjectByName("hair_trim") ?? null;
    this.brims = this.fur ? [brimOf(this.fur, 1), brimOf(this.fur, 0)] : [];
    this.meshes = [this.pate.mesh, this.lining, this.hair?.mesh, ...this.brims].filter(Boolean);
    this.hat.add(this.lining);
    for (const mesh of this.meshes) {
      mesh.visible = false;
      if (mesh !== this.lining) scene.add(mesh);
    }
    this.versions = this.meshes.map(({ material }) => material.version);
    this.prepare = prepare;
    this.made = false;
    this.ready = Promise.all([this.hair?.grow(body.geometry), ...this.meshes.map(prepare)]).then(() => { this.made = true; });
    this.look = this.look.bind(this);
    beforeDrawing.add(this.look);
  }

  // How far the hat is up, metres.
  raised() {
    const { position, quaternion } = this.hat;
    return max(...RIM.map((at) => at2.fromArray(at).applyQuaternion(quaternion).add(position).y - at[1]));
  }

  look() {
    const up = this.raised() > UP, on = this.made && up;
    if (!up && !users.size) {
      this.away();
      head = null;
      return;
    }
    this.pate.dress();
    if (this.fur) this.fur.visible = !on;
    for (const brim of this.brims) {
      brim.geometry = this.fur.geometry;
      this.hat.localToWorld(brim.material.uniforms.uBrim.value.fromArray(BRIM));
    }
    this.meshes.forEach((mesh, i) => {
      mesh.visible = on;
      // snow, party lights and quality change what a shader does: the new one is made at once, not when the hat goes up
      if (this.versions[i] === mesh.material.version) return;
      this.versions[i] = mesh.material.version;
      this.prepare(mesh);
    });
  }

  away() {
    beforeDrawing.delete(this.look);
    this.hair?.away();
    if (this.fur) this.fur.visible = true;
    // the points of the pate are his own, and so is all that the fur has
    this.pate.mesh.geometry.attributes = {};
    for (const mesh of this.meshes) {
      if (!this.brims.includes(mesh)) mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.removeFromParent();
    }
  }
}
const at2 = new THREE.Vector3();

// ---- the skin

// At the first of these heights the skin still has the baked light, from the second on only what it would have without a hat.
// From the third to the fourth it comes to lie in the shade of his hair.
const BARE = [0.385, 0.412], SHADED = [0.452, 0.472], BAKED = "baked *= baked * uLightScale;";

function pateOf(body) {
  const { geometry: whole, material: skin } = body, { position } = whole.attributes, { array } = whole.index, some = [];
  for (let f = 0; f < array.length; f += 3) if (position.getY(array[f]) > BARE[0]) some.push(array[f], array[f + 1], array[f + 2]);
  const geometry = new THREE.BufferGeometry().setIndex(some);
  // the same points as his own, by the same numbers
  geometry.attributes = whole.attributes;
  const { vertexShader, fragmentShader, uniforms } = skin, defines = () => ({ BARE: "", ...skin.defines });
  const material = new THREE.ShaderMaterial({
    vertexShader, uniforms, defines: defines(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    fragmentShader: fragmentShader.replace(BAKED, `${BAKED}
  baked = mix(baked, 0.9 * (keyOn(before) + othersOn(before)), smoothstep(${BARE[0]}, ${BARE[1]}, vRestAt.y));
  baked *= 1.0 - 0.35 * smoothstep(${SHADED[0]}, ${SHADED[1]}, vRestAt.y);`),
  });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.bind(body.skeleton, body.bindMatrix);
  mesh.frustumCulled = false;
  let dressed = skin.version;
  return {
    mesh,
    dress() {
      if (dressed === skin.version) return;
      dressed = skin.version;
      material.defines = defines();
      material.needsUpdate = true;
    },
  };
}

// ---- the lining

// A dome in the hat, seen from inside only and darker the deeper in: `middle` and `half` of it, and its edge follows the
// brim's, so much lower on his left and higher in front, metres.
const LINING = { middle: [0, 0.419, 0.059], half: [0.084, 0.100, 0.107], slant: [-0.007, 0.0145], tint: [0.24, 0.014, 0.016] };

function liningOf(hat) {
  const { middle: [x, y, z], half: [wide, high, deep], slant: [left, front], tint } = LINING, dome = new THREE.SphereGeometry(1, 48, 16, 0, TAU, 0, Math.PI / 2);
  const { position: { array: at, count }, normal: { array: way } } = dome.attributes, color = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) color.fill((1 - 0.75 * at[3 * i + 1]) * min(1, 0.25 + 1.9 * at[3 * i + 1]), 3 * i, 3 * i + 3);
  dome.applyMatrix4(new THREE.Matrix4().set(-wide, 0, 0, x, -left, high, front, y, 0, 0, deep, z, 0, 0, 0, 1));
  dome.setAttribute("color", new THREE.BufferAttribute(color, 3));
  way.forEach((v, i) => { way[i] = -v; });
  const mesh = new THREE.Mesh(dome), { bones, boneInverses } = hat.skeleton;
  toyMaterial(mesh, "glossy", { tint, rough: 0.9 });
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(boneInverses[bones.findIndex(({ name }) => name === "hat")]);
  return mesh;
}

// ---- the fur inside the brim

// While the hat sits no light gets to the strands that grow inward, and they are baked black. So while it is up his white trim
// is drawn by this instead: the same strands, but those near the middle of the brim, from the bone of the hat, are never
// darker than fur in the shade. And in two goes, for the hair of his head comes between them: first (`behind` 1) those of the
// far side of the brim, then all the rest.
const BRIM = [0, 0.17, 0.045], INSIDE = 0.15, TURNS = "vec3 rise = turned(q, bend), along = turned(q, way);";

function brimOf(fur, behind) {
  const { vertexShader, fragmentShader, uniforms, defines } = fur.material;
  const material = new THREE.ShaderMaterial({
    name: "hair of the brim", fragmentShader, uniforms: { ...uniforms, uBrim: { value: new THREE.Vector3() }, uBehind: { value: behind } }, defines: { ...defines },
    transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: vertexShader.replace("void main() {", "uniform vec3 uBrim;\nuniform float uBehind;\nvoid main() {").replace(TURNS, `${TURNS}
  bool inside = distance(foot, uBrim) < ${INSIDE};
  if ((inside && foot.z < uBrim.z + 0.02) != (uBehind > 0.5)) return;
  if (inside) light = max(light, vec3(0.13, 0.112, 0.098) * uLight);`),
  });
  const mesh = new THREE.Mesh(fur.geometry, material);
  mesh.name = "hair_brim";
  mesh.frustumCulled = false;
  mesh.renderOrder = behind ? 2.4 : fur.renderOrder;
  knows(mesh, material);
  return mesh;
}

// ---- the shape of his head

// The head laid flat: a point (u, v) stands for a direction from the middle of the skull, u toward his left and v to the
// front, (0, 0) straight up and 1 away from it level. How far the skin is in each direction is averaged from his points.
const MIDDLE = [0, 0.40, 0.06], SIDE = 41, EDGE = 1.15, NEAR = 300;

const wayOf = (u, v, to) => {
  const r = 1 / (1 + u * u + v * v);
  return to.set(2 * u * r, 2 * r - 1, 2 * v * r);
};

class Skull {
  constructor({ attributes: { position, normal } }) {
    const points = [], d = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      if (y < 0.405 || Math.abs(x) > 0.0895) continue;
      d.set(x - MIDDLE[0], y - MIDDLE[1], z - MIDDLE[2]);
      const long = d.length();
      if ((d.x * normal.getX(i) + d.y * normal.getY(i) + d.z * normal.getZ(i)) > 0.4 * long) points.push(d.x / long, d.y / long, d.z / long, long);
    }
    this.far = new Float32Array(SIDE * SIDE);
    for (let i = 0; i < SIDE * SIDE; i++) {
      wayOf((i % SIDE) / (SIDE - 1) * 2 * EDGE - EDGE, Math.floor(i / SIDE) / (SIDE - 1) * 2 * EDGE - EDGE, d);
      let sum = 0, all = 0;
      for (let k = 0; k < points.length; k += 4) {
        const w = exp(NEAR * (points[k] * d.x + points[k + 1] * d.y + points[k + 2] * d.z - 1));
        sum += w * points[k + 3];
        all += w;
      }
      this.far[i] = sum / all;
    }
  }

  at(u, v) {
    const x = min(SIDE - 1.001, max(0, (u + EDGE) / (2 * EDGE) * (SIDE - 1))), y = min(SIDE - 1.001, max(0, (v + EDGE) / (2 * EDGE) * (SIDE - 1)));
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, at = j * SIDE + i, { far } = this;
    return (far[at] * (1 - a) + far[at + 1] * a) * (1 - b) + (far[at + SIDE] * (1 - a) + far[at + SIDE + 1] * a) * b;
  }

  // The place `high` metres off the skin there.
  spot(u, v, high, to) {
    return wayOf(u, v, to).multiplyScalar(this.at(u, v) + high).add(middle);
  }
}
const middle = new THREE.Vector3(...MIDDLE);

// ---- the comb

// Strands at full quality, and stops along each. A lock is LOCK strands that keep together. LINE is his hairline: how far to
// the front it is so far from the middle; PART is where his parting is.
const STRANDS = 5600, STOPS = 13, LOCK = 16, LINE = [[0, 0.63], [0.18, 0.615], [0.36, 0.52], [0.54, 0.49], [0.72, 0.38], [0.90, 0.16], [1.1, -0.2]], PART = 0.27;
// The thickest strand and the longest, how far from the middle of its patch one may grow, how far from its root it may reach, and
// how far his skin is from the middle of the skull on the whole, metres; how wide a patch is on the flat head.
const RADIUS = 0.00020, LONGEST = 0.125, ROOT = 0.012, REACH = 0.125, MEAN = 0.105, CELL = 0.07, PIECE = 400;

function hairline(u) {
  const x = Math.abs(u);
  let i = 0;
  while (i < LINE.length - 2 && x > LINE[i + 1][0]) i++;
  const [[a, b], [c, d]] = [LINE[i], LINE[i + 1]];
  return b + (d - b) * ease((x - a) / (c - a));
}

// Which way the comb went at a place, on the flat head.
function combed(u, v, to) {
  const over = PART + 0.05 * v - u, back = ease((-v - 0.05) / 0.5), edge = hairline(u) - v;
  // up from the forehead first, then across; down on the short side of the parting; and to the back behind
  const rises = exp(-max(0, edge) / 0.09);
  let x = over > 0 ? -1 : 1, y = over > 0 ? -0.20 - 0.95 * rises - 0.85 * ease((-u - 0.25) / 0.5) : -0.60 - 0.6 * rises;
  x *= 1 - 0.75 * back;
  y = y * (1 - back) - back;
  const long = hypot(x, y);
  to[0] = x / long;
  to[1] = y / long;
}

// Puts all strands into `out`, PIECE at a time: the points along each, and what it is like. Those that stand first are an even
// sample of the whole.
function* comb(skull, out) {
  const { even, bell } = dice(50), locks = [], way = [0, 0], spot = new THREE.Vector3();
  const grows = (u, v) => {
    const inside = hairline(u) - v;
    skull.spot(u, v, 0, spot);
    return inside > 0 && spot.y > 0.424 && v > -0.8 ? min(1, 0.12 + inside / 0.10) * (v < -0.35 ? 0.6 : 1) : 0;
  };
  const pick = () => {
    for (;;) {
      const u = 2 * even() - 1, v = 1.4 * even() - 0.8;
      if (even() < grows(u, v) * 0.9 / (1 + u * u + v * v) ** 2) return [u, v];
    }
  };
  for (let i = 0; i < STRANDS / LOCK; i++) {
    const [u, v] = pick();
    locks.push({ u, v, turn: 0.13 * bell(), high: 0.65 + 0.7 * even(), shade: even() ** 2, wave: TAU * even(), waves: 0.0012 + 0.0016 * even(), long: 0.85 + 0.3 * even(), pale: 2 * even() - 1 });
  }
  for (let n = 0; n < STRANDS; n++) {
    if (n % PIECE === 0) yield;
    const lock = locks[n % locks.length], wild = even() < 0.07;
    let u = lock.u, v = lock.v;
    for (let tries = 0; tries < 8; tries++) {
      const a = lock.u + 0.018 * bell(), b = lock.v + 0.018 * bell();
      if (even() > grows(a, b)) continue;
      [u, v] = [a, b];
      break;
    }
    const over = PART + 0.05 * v - u, inside = hairline(u) - v, stray = wild && inside > 0.10, points = new Float32Array(3 * STOPS), high = new Float32Array(STOPS), under = new Float32Array(STOPS), flat = new Float32Array(2 * STOPS);
    const long = min(LONGEST, lock.long * (0.86 + 0.24 * even()) * (over > 0 ? 0.052 + 0.062 * ease((u + 0.75) / 0.9) : 0.050) * (inside < 0.05 ? 0.75 + 5 * inside : 1));
    const turn = lock.turn + (stray ? 0.25 : 0.055) * bell(), rank = even(), roll = 0.004 + 0.015 * exp(-((inside / 0.26) ** 2)) * ease((over + 0.04) / 0.22);
    const du = u - lock.u, dv = v - lock.v;
    // a lock is round: its middle stands higher than its edges, and those are in the shade of the next
    const edge = min(1, hypot(du, dv) / 0.040), layer = lock.high * (0.5 + 0.8 * rank) * (1 - 0.45 * edge * edge) + (stray ? 0.5 : 0);
    const deep = 0.0045 * (1 - rank) + 0.0050 * edge * edge + 0.0065 * lock.shade;
    let U = u, V = v;
    for (let j = 0; j < STOPS; j++) {
      const s = j / (STOPS - 1), far = s * long;
      // it lies flat at the sides, where the brim sat
      const loose = 0.35 + 0.65 * ease((1.05 - hypot(U, 0.6 * V)) / 0.5);
      const lift = loose * ((0.0018 + 0.055 * far) * layer * ease(s / 0.2 + 0.1) * (1 - 0.3 * s ** 3) + roll * layer * sin(Math.PI * min(1, 0.1 + 1.05 * s))) + (stray ? 0.007 * s * s : 0);
      // strands of a lock draw together along it, and all of them wave as one
      const together = 1 - 0.55 * ease(1.3 * s), wave = lock.waves * sin(TAU * far / 0.042 + lock.wave) * ease(3 * s) / (2 * MEAN);
      combed(U, V, way);
      const c = Math.cos(turn), z = sin(turn), x = way[0] * c - way[1] * z, y = way[0] * z + way[1] * c;
      const a = U - du * (1 - together) - y * wave, b = V - dv * (1 - together) + x * wave;
      skull.spot(a, b, lift, spot).toArray(points, 3 * j);
      flat[2 * j] = a;
      flat[2 * j + 1] = b;
      high[j] = lift;
      under[j] = deep + 0.0022 * (1 - ease(s / 0.3));
      const step = long / (STOPS - 1) * (1 + U * U + V * V) / (2 * skull.at(U, V));
      U += x * step;
      V += y * step;
    }
    const thin = min(1, 0.62 + inside / 0.12), grey = even() < 0.05 ? 34 : 0;
    out.push({ lock, u, v, deep, points, high, under, flat, long, radius: (0.00009 + 0.00004 * even() + (even() < 0.2 ? 0.00005 : 0)) * thin, tone: 12 * lock.pale + 5 * bell() - grey });
  }
}

// ---- the hair as the shader reads it

const BATCH = 16, PATCHES_ACROSS = 128, STRANDS_ACROSS = 1024, TEXELS = 6, WIDEST = 4096;
// The lamps as they stand in the studio: key, fill and the two behind him.
const LAMPS = [[-2.05, 1.85, 1.4], [0.6, 0.35, 2.95], [1.3, 0.45, -1.2], [-1.1, 0.45, -1.45]];
const SPRING = { hz: 3.6, damping: 0.28 }, LONGEST_STEP = 1 / 30, AFRESH = 0.5;

const signed = (v) => round(max(-1, min(1, v)) * 32767) & 0xffff;
const byte = (v) => round(max(0, min(1, v)) * 255);

function texture(data, width, whole) {
  const t = whole
    ? new THREE.DataTexture(data, width, data.length / 4 / width, THREE.RGBAIntegerFormat, THREE.UnsignedIntType)
    : new THREE.DataTexture(data, width, data.length / 4 / width, THREE.RGBAFormat, THREE.FloatType);
  if (whole) t.internalFormat = "RGBA32UI";
  t.needsUpdate = true;
  return t;
}

class Hair {
  constructor(beard, bone, back) {
    this.bone = bone;
    this.back = back;
    const uniforms = {
      ...beard.uniforms, uStops: { value: null }, uHairs: { value: null }, uPatches: { value: null }, uPlaces: { value: null },
      uCount: { value: 0 }, uAcross: { value: 1 }, uStations: { value: 1 }, uPatchCount: { value: 0 }, uSpans: { value: STOPS - 1 }, uReach: { value: REACH },
      uStep: { value: LONGEST }, uRoot: { value: ROOT }, uRadius: { value: RADIUS }, uWiden: { value: 1 }, uDense: { value: 0.8 }, uWhite: { value: 1.45 },
    };
    const material = new THREE.ShaderMaterial({
      name: "hair of his head", uniforms, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, fragmentShader: beard.fragmentShader,
      // snow lies where it is seen from in front, and that is on the hat
      vertexShader: beard.vertexShader.replace("snowAt(atRest(spot, 0) + root + bend)", "vec2(0.0)").replace("snowHere(atRest(spot, 0) + root, facing)", "0.0"),
    });
    this.mesh = new THREE.Mesh(ribbons(), material);
    this.mesh.name = "hair_head";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2.5;
    this.mesh.onBeforeRender = () => this.move();
    knows(this.mesh, material);
    this.thin = this.thin.bind(this);
    this.last = -Infinity;
    this.gone = false;
  }

  // Combs it, a little at a time, so that the pictures go on meanwhile.
  async grow(geometry) {
    const skull = new Skull(geometry), all = [], more = comb(skull, all);
    do await new Promise((done) => setTimeout(done, 0));
    while (!this.gone && !more.next().done);
    if (this.gone) return;
    this.all = all;
    this.plant(skull);
    // each is packed once, and thin() only puts them in a row: all of them in one go would be a jerk
    for (let n = 0; n < all.length; n++) {
      if (n % PIECE === 0) await new Promise((done) => setTimeout(done, 0));
      if (this.gone) return;
      this.pack(all[n], all[n].stops = new Uint32Array(4 * STOPS), 0, all[n].numbers = new Uint32Array(4), 0);
    }
    strands.listeners.push(this.thin);
    this.thin(strands.share);
  }

  // The spots of skin that the strands are planted in, a cell of the flat head to each.
  plant(skull) {
    const cells = new Map(), spots = [];
    for (const hair of this.all) {
      const i = Math.floor(hair.u / CELL), j = Math.floor(hair.v / CELL), key = `${i} ${j}`;
      if (!cells.has(key)) {
        const at = skull.spot((i + 0.5) * CELL, (j + 0.5) * CELL, 0, new THREE.Vector3());
        cells.set(key, spots.length);
        spots.push([at, wayOf((i + 0.5) * CELL, (j + 0.5) * CELL, new THREE.Vector3())]);
      }
      hair.patch = cells.get(key);
    }
    this.spots = spots;
    this.n = spots.length;
    const rows = Math.ceil(this.n / PATCHES_ACROSS), rest = new Float32Array(8 * PATCHES_ACROSS * rows);
    spots.forEach(([at, out], i) => {
      at.toArray(rest, 8 * i);
      out.toArray(rest, 8 * i + 4);
    });
    this.now = new Float32Array(4 * TEXELS * PATCHES_ACROSS * rows);
    const { uPlaces, uPatches } = this.mesh.material.uniforms;
    uPlaces.value = texture(rest, 2 * PATCHES_ACROSS);
    uPatches.value = this.moved = texture(this.now, TEXELS * PATCHES_ACROSS);
    this.tip = new Float32Array(3 * this.n);
    this.speed = new Float32Array(3 * this.n);
    this.before = new Float32Array(3 * this.n);
  }

  // So many of the strands, farthest first and thicker the fewer they are.
  thin(share) {
    const count = round(STRANDS * share), { uniforms } = this.mesh.material;
    if (uniforms.uCount.value === count) return;
    uniforms.uStops.value?.dispose();
    uniforms.uHairs.value?.dispose();
    const some = this.all.slice(0, count), across = Math.floor(WIDEST / STOPS), width = across * STOPS;
    for (const hair of some) {
      if (hair.depth !== undefined) continue;
      hair.depth = 0;
      for (let j = 0; j < STOPS; j++) hair.depth += (hair.points[3 * j + 2] + 1.5 * hair.high[j]) / STOPS;
    }
    // a lock lies on those behind it as a whole
    const locks = new Map();
    for (const { lock, depth } of some) {
      const all = locks.get(lock) ?? [0, 0];
      locks.set(lock, [all[0] + depth, all[1] + 1]);
    }
    for (const hair of some) hair.order = 0.75 * locks.get(hair.lock)[0] / locks.get(hair.lock)[1] + 0.25 * hair.depth;
    some.sort((a, b) => a.order - b.order);
    const stops = new Uint32Array(4 * width * Math.ceil(count / across)), hairs = new Uint32Array(4 * STRANDS_ACROSS * Math.ceil(count / STRANDS_ACROSS));
    some.forEach((hair, n) => {
      stops.set(hair.stops, 4 * (Math.floor(n / across) * width + (n % across) * STOPS));
      hairs.set(hair.numbers, 4 * n);
    });
    uniforms.uStops.value = texture(stops, width, true);
    uniforms.uHairs.value = texture(hairs, STRANDS_ACROSS, true);
    uniforms.uCount.value = count;
    uniforms.uAcross.value = across;
    uniforms.uWiden.value = share ** -0.7;
    this.mesh.geometry.instanceCount = Math.ceil(count / BATCH);
  }

  pack({ patch, points: p, deep, under, flat, long, radius, tone }, stops, to, hairs, at) {
    const last = 3 * (STOPS - 1);
    for (let j = 0; j < STOPS; j++, to += 4) {
      const k = 3 * j, a = max(0, k - 3), b = min(last, k + 3);
      let x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2];
      const whole = Math.abs(x) + Math.abs(y) + Math.abs(z);
      x /= whole;
      y /= whole;
      if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
      // what lies over it takes light from it: the lamps' soon, the room's later
      wayOf(flat[2 * j], flat[2 * j + 1], way);
      const open = exp(-under[j] / 0.0030);
      const [key, fill, left, right] = LAMPS.map((lamp, i) => {
        aim.fromArray(lamp).sub(foot.fromArray(p, k)).normalize();
        return sqrt(open * ease((way.dot(aim) + (i ? 0.25 : 0.15)) / 0.55) * (i > 1 ? 0.15 : 0.9));
      });
      const room = sqrt(0.7 * exp(-under[j] / 0.0060));
      stops[to] = signed((p[k] - p[0]) / REACH) | signed((p[k + 1] - p[1]) / REACH) << 16;
      stops[to + 1] = signed((p[k + 2] - p[2]) / REACH) | byte(key) << 16 | byte(fill) << 24;
      stops[to + 2] = round((x + 1) * 2047.5) | round((y + 1) * 2047.5) << 12 | byte(left) << 24;
      stops[to + 3] = byte(right) | byte(room) << 8;
    }
    const [spot] = this.spots[patch], root = [p[0] - spot.x, p[1] - spot.y, p[2] - spot.z].map((v) => round(max(-1, min(1, v / ROOT)) * 127) + 128);
    const dye = DYE.map((v) => max(120, min(252, round(v + tone))));
    hairs[at] = patch | byte(radius / RADIUS) << 16 | byte(long / LONGEST) << 24;
    hairs[at + 1] = dye[0] | dye[1] << 8 | dye[2] << 16;
    const lit = LIGHT.map((v) => round(v * max(0.5, 1.1 - 38 * deep)));
    hairs[at + 2] = lit[0] | lit[1] << 8 | lit[2] << 16;
    hairs[at + 3] = root[0] | root[1] << 8 | root[2] << 16;
  }

  // Where the skin is now, and how far the ends of the hair lag behind it. They swing and blow about over his head, not
  // through it.
  move() {
    // it starts from rest whenever the hat goes up
    const time = performance.now(), since = (time - this.last) / 1000, begins = since > AFRESH, dt = begins ? 0 : min(since, LONGEST_STEP) * speed();
    this.last = time;
    if (begins) this.speed.fill(0);
    moves.multiplyMatrices(this.bone.matrixWorld, this.back);
    turn.setFromRotationMatrix(moves);
    const { elements: e } = moves, { now, tip, speed: fast, before } = this;
    const pull = (TAU * SPRING.hz) ** 2, drag = 2 * TAU * SPRING.hz * SPRING.damping, less = 1 / (1 + drag * dt + pull * dt * dt);
    this.spots.forEach(([rest, out], i) => {
      const to = 4 * TEXELS * i, at = 3 * i;
      foot.copy(rest).applyMatrix4(moves);
      way.copy(out).applyQuaternion(turn);
      if (begins) for (const list of [tip, before]) foot.toArray(list, at);
      aim.copy(extra);
      if (dt > 0) for (const blow of winds) blow(foot.x, foot.y, foot.z, aim, frame.to);
      for (let k = 0; k < 3; k++) {
        const x = foot.getComponent(k);
        if (dt > 0) {
          fast[at + k] = fast[at + k] * less + (pull * (x - tip[at + k]) + aim.getComponent(k)) * dt * less + drag * less * (x - before[at + k]);
          tip[at + k] += fast[at + k] * dt;
          before[at + k] = x;
        }
        lag.setComponent(k, tip[at + k] - x);
      }
      const inward = lag.dot(way), along = lag.addScaledVector(way, -inward).length();
      lag.addScaledVector(way, max(0, inward) + 0.45 * along);
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) now[to + 4 * row + col] = e[4 * col + row];
        now[to + 4 * row + 3] = foot.getComponent(row);
      }
      turn.toArray(now, to + 12);
      lag.toArray(now, to + 16);
      now[to + 19] = 1;
      now.set(UNDER, to + 20);
      now[to + 23] = 1;
    });
    this.moved.needsUpdate = true;
  }

  away() {
    this.gone = true;
    if (strands.listeners.includes(this.thin)) strands.listeners.splice(strands.listeners.indexOf(this.thin), 1);
    const { uStops, uHairs, uPatches, uPlaces } = this.mesh.material.uniforms;
    for (const { value } of [uStops, uHairs, uPatches, uPlaces]) value?.dispose();
  }
}
const DYE = [238, 234, 226], LIGHT = [178, 169, 158], UNDER = [0.17, 0.14, 0.12];
const way = new THREE.Vector3(), aim = new THREE.Vector3(), foot = new THREE.Vector3(), lag = new THREE.Vector3(), moves = new THREE.Matrix4(), turn = new THREE.Quaternion();

// BATCH ribbons: each corner knows its stop, its side and which strand of the batch it belongs to.
function ribbons() {
  const corners = [], index = [];
  for (let n = 0; n < BATCH; n++) {
    for (let j = 0; j < STOPS; j++) {
      const at = corners.length / 3;
      corners.push(j, -1, n, j, 1, n);
      if (j < STOPS - 1) index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
    }
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(corners, 3));
  geometry.setIndex(index);
  return geometry;
}
