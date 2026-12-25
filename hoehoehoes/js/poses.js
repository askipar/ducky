// How he holds himself. Toys ask for a lean, a sway or a nod, and it becomes two frames that carry him: one for his hips
// and one for his chest, arms and head. In between the still flesh goes from one to the other, and toward his knees, which
// stay where they are, it goes with neither. Whatever is soft feels it and lags behind: see physics.js.
//
//   pose(by, what, seconds)  what is { lean: 0.05, nod: 0.1 }, some of POSES below to be held, and he gets there in so many
//                            seconds; or a function(t, to) that is called for every step of the simulation, 240 a second,
//                            with the time t of clock.js, and sets some of them in `to`; or null for none, and he goes back
//                            to how he stood in so many seconds. What several toys ask for is added up
//
// There is no way to move his hips back and forth, on purpose.
import * as THREE from "../vendor/three/build/three.module.js";
import { Glide } from "./glide.js";
import { guard, onReturn } from "./toys.js";

// The most of each that he can do, in radians or metres. He comes near to it ever more slowly. Left is his own.
export const POSES = {
  lean: 0.10,    // all of him to his left, over his feet
  sway: 0.07,    // his hips to his left while his shoulders stay: the weight on that foot
  rise: 0.05,    // up on his toes; down into his knees if it is negative
  turn: 0.22,    // all of him round to his left
  shimmy: 0.22,  // his shoulders round to his left, his hips staying
  tilt: 0.14,    // his left shoulder up and the other down
  bow: 0.20,     // chest forward and down; chest out if it is negative
  nod: 0.40,     // chin to his chest; face to the sky if it is negative
  look: 0.60,    // face to his left
  cock: 0.35,    // ear to his left shoulder
  hatRise: 0.08, // the hat alone, off his head
  hatTilt: 0.55, // the hat alone, over to his left
  hatTip: 0.45,  // the hat alone, down over his eyes; to the back of his head if it is negative
};
const NAMES = Object.keys(POSES), MOST = Object.values(POSES), COUNT = NAMES.length;
// He follows what is asked for this fast; what a function wants is asked for as much earlier as that takes.
const FOLLOWS_HZ = 12, QUICK = 2 * Math.PI * FOLLOWS_HZ, EARLY = 2 / QUICK, COME_S = 0.35, GO_S = 0.6;
// The still flesh is all with his hips and all with his chest from the second height up, and not at all under the first.
const KNEES = [-0.95, -0.62], WAIST = [-0.46, -0.08];
const HIPS = [0, -0.50, -0.02], CHEST = [0, 0, -0.02], ROUND = 0.42, KNEE = -0.95;
// The hat turns about the middle of its brim, seen from the joint of his head.
const BRIM = new THREE.Vector3(0, 0.17, 0.045);

// What he does by himself, see life.js, is no toy's doing.
export const HIS_OWN = "life";
const holders = new Map(), leaving = new Set();
let led = false;
// Whether a toy moves him.
export const isLed = () => led;
const lead = () => { led = leaving.size > 0 || [...holders.keys()].some((by) => by !== HIS_OWN); };
const want = Object.fromEntries(NAMES.map((name) => [name, 0]));
const wish = new Float64Array(COUNT), is = new Float64Array(COUNT), was = new Float64Array(COUNT), going = new Float64Array(COUNT);

export function pose(by, what, seconds) {
  const had = holders.get(by);
  if (!what) {
    if (!had) return;
    holders.delete(by);
    had.level.to(0, seconds ?? GO_S);
    leaving.add(had);
    lead();
    return;
  }
  const one = had ?? { level: new Glide(0), last: new Float64Array(COUNT), glides: null, fn: null };
  holders.set(by, one);
  lead();
  if (typeof what === "function") {
    if (!had) one.level.to(1, seconds ?? COME_S);
    Object.assign(one, { fn: guard(by, what), glides: null });
    return;
  }
  one.glides ??= Array.from(one.last, (at) => new Glide(at));
  one.fn = null;
  one.level.at = one.level.goal = 1;
  NAMES.forEach((name, k) => one.glides[k].to(what[name] ?? 0, seconds ?? COME_S));
}
onReturn((by) => pose(by, null));

function ask(one, t, time) {
  const { level, last, glides, fn } = one;
  level.step(t);
  if (glides) {
    glides.forEach((glide, k) => {
      glide.step(t);
      last[k] = glide.at;
    });
  } else if (fn) {
    for (const name of NAMES) want[name] = 0;
    fn(time + EARLY, want);
    for (let k = 0; k < COUNT; k++) last[k] = want[NAMES[k]] || 0;
  }
  for (let k = 0; k < COUNT; k++) wish[k] += level.at * last[k];
}

// ---- the two frames

// A frame is how it differs from standing still: three rows of four numbers.
const axis = new THREE.Vector3(), made = new THREE.Matrix4(), turnY = new THREE.Quaternion(), turnZ = new THREE.Quaternion(), turnX = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

function frameOf(out, round, [px, py, pz], dx, dy, dz) {
  const e = made.makeRotationFromQuaternion(round).elements;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) out[4 * row + col] = e[4 * col + row] - (row === col ? 1 : 0);
    out[4 * row + 3] = [dx, dy, dz][row] - out[4 * row] * px - out[4 * row + 1] * py - out[4 * row + 2] * pz;
  }
}

function framesOf([lean, sway, rise, turn, shimmy, tilt, bow], hips, chest, roundHips, roundChest) {
  roundHips.copy(turnY.setFromAxisAngle(Y, turn - 0.1 * shimmy)).multiply(turnZ.setFromAxisAngle(Z, 1.5 * sway - lean));
  frameOf(hips, roundHips, HIPS, sway + Math.sin(lean) * (HIPS[1] - KNEE), rise, 0);
  roundChest.copy(turnY.setFromAxisAngle(Y, turn + shimmy)).multiply(turnZ.setFromAxisAngle(Z, tilt - 1.2 * sway - lean)).multiply(turnX.setFromAxisAngle(X, bow));
  frameOf(chest, roundChest, CHEST, 0.25 * sway + Math.sin(lean) * (CHEST[1] - KNEE), rise - ROUND * (1 - Math.cos(bow)), ROUND * Math.sin(bow));
}

// How much of the frame of his hips, and how much of that of his chest, still flesh has at a height; and how fast that grows
// from there on up.
export function shareAt(y) {
  const [[knees, kneesGrow], [chest, chestGrows]] = [KNEES, WAIST].map(([from, to]) => {
    const t = Math.min(1, Math.max(0, (y - from) / (to - from)));
    return [t * t * (3 - 2 * t), 6 * t * (1 - t) / (to - from)];
  });
  return [knees - chest, chest, kneesGrow - chestGrows, chestGrows];
}

// Where still flesh at a place is now, given its shares of the two frames.
export function moveStill(x, y, z, hipsShare, chestShare, out) {
  const { hips: h, chest: c } = drawn;
  return out.set(x + hipsShare * (h[0] * x + h[1] * y + h[2] * z + h[3]) + chestShare * (c[0] * x + c[1] * y + c[2] * z + c[3]),
                 y + hipsShare * (h[4] * x + h[5] * y + h[6] * z + h[7]) + chestShare * (c[4] * x + c[5] * y + c[6] * z + c[7]),
                 z + hipsShare * (h[8] * x + h[9] * y + h[10] * z + h[11]) + chestShare * (c[8] * x + c[9] * y + c[10] * z + c[11]));
}

// ---- what the simulation needs

const three = () => [new Float64Array(12), new Float64Array(12), new Float64Array(12)], hips = three(), chest = three();
const hipsPull = new Float64Array(12), chestPull = new Float64Array(12), hipsFall = new THREE.Vector3(), chestFall = new THREE.Vector3();
const headWas = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], headSpin = new THREE.Vector3(), spare = [new THREE.Quaternion(), new THREE.Quaternion()];
let active = false;

export const posing = () => active;

// Moves him on by one step of t seconds that ends at `time`. falls: how things fall. Returns false while he stands as usual.
export function follow(t, time, falls) {
  if (!active && !holders.size) return false;
  wish.fill(0);
  for (const one of holders.values()) ask(one, t, time);
  for (const one of leaving) {
    one.fn = null;
    ask(one, t, time);
    if (one.level.at !== 0) continue;
    leaving.delete(one);
    lead();
  }
  if (!active) {
    active = true;
    for (const frame of [...hips, ...chest]) frame.fill(0);
    for (const head of headWas) head.set(0, 0, 0);
  }
  const less = Math.exp(-QUICK * t);
  let moving = holders.size + leaving.size > 0;
  for (let k = 0; k < COUNT; k++) {
    const goal = MOST[k] * Math.tanh(wish[k] / MOST[k]), off = is[k] - goal, pull = (going[k] + QUICK * off) * t;
    was[k] = is[k];
    is[k] = goal + (off + pull) * less;
    going[k] = (going[k] - QUICK * pull) * less;
    moving ||= Math.abs(is[k]) > 1e-6 || Math.abs(going[k]) > 1e-6;
  }
  if (!moving) {
    for (const list of [is, was, going]) list.fill(0);
    active = false;
    return false;
  }
  hips.unshift(hips.pop());
  chest.unshift(chest.pop());
  framesOf(is, hips[0], chest[0], ...spare);
  for (let k = 0; k < 12; k++) {
    hipsPull[k] = (hips[0][k] - 2 * hips[1][k] + hips[2][k]) / (t * t);
    chestPull[k] = (chest[0][k] - 2 * chest[1][k] + chest[2][k]) / (t * t);
  }
  // seen from him, things fall another way when he leans
  const fall = (frame, out) => out.set(frame[0] * falls.x + frame[4] * falls.y + frame[8] * falls.z, frame[1] * falls.x + frame[5] * falls.y + frame[9] * falls.z,
                                       frame[2] * falls.x + frame[6] * falls.y + frame[10] * falls.z);
  fall(hips[0], hipsFall);
  fall(chest[0], chestFall);
  headWas.unshift(headWas.pop());
  headWas[0].set(is[7], is[8], -is[9]);
  headSpin.copy(headWas[0]).addScaledVector(headWas[1], -2).add(headWas[2]).divideScalar(t * t);
  return true;
}

// Adds to `out`, from its place `at` on, what a thing at (x, y, z) feels of it, metres per second squared; `share` is of shareAt.
export function feel(x, y, z, hipsShare, chestShare, out, at, much = 1) {
  for (let row = 0; row < 3; row++) {
    const r = 4 * row, fallen = row === 0 ? "x" : row === 1 ? "y" : "z";
    out[at + row] += much * (hipsShare * (hipsFall[fallen] - hipsPull[r] * x - hipsPull[r + 1] * y - hipsPull[r + 2] * z - hipsPull[r + 3])
      + chestShare * (chestFall[fallen] - chestPull[r] * x - chestPull[r + 1] * y - chestPull[r + 2] * z - chestPull[r + 3]));
  }
}

// What a thing that hangs from his head, `arm` away from its joint, feels of his nodding: added to `out`.
export function feelHead(arm, out, much) {
  out.addScaledVector(axis.crossVectors(headSpin, arm), -much);
}

// ---- what the picture needs

// For the shaders and the hair: whether he is posed at all, and the frame of his hips. The first bone has that of his chest.
export const bends = { uBends: { value: false }, uHips: { value: new THREE.Matrix4() } };
export const drawn = { hips: new Float64Array(12), chest: new Float64Array(12), roundHips: new THREE.Vector3(), roundChest: new THREE.Vector3(),
                       turnedChest: new THREE.Quaternion(), head: new THREE.Quaternion(), hat: new THREE.Quaternion(), hatAt: new THREE.Vector3() };

const asVector = (q, out) => {
  const long = Math.hypot(q.x, q.y, q.z);
  return out.set(q.x, q.y, q.z).multiplyScalar(long < 1e-9 ? 2 : 2 * Math.atan2(long, q.w) / long);
};

// The numbers of the pose at a moment, `part` of the way through the last step, for whoever keeps a record of him.
export function poseNow(part, out, at = 0) {
  for (let k = 0; k < COUNT; k++) out[at + k] = was[k] + part * (is[k] - was[k]);
}
export const POSE_NUMBERS = COUNT;
// Whether his hat is up or askew in such numbers.
export const hatIsUp = (numbers, at = 0) => ["hatRise", "hatTilt", "hatTip"].some((name) => Math.abs(numbers[at + NAMES.indexOf(name)]) > 0.004);

// Works `drawn` out for such numbers. Returns whether he is posed at all.
export function draw(numbers) {
  const on = numbers.some((v) => v !== 0);
  bends.uBends.value = on;
  if (!on) return false;
  const [turnedHips] = spare, { hips: h, chest: c, turnedChest, head, hat, hatAt } = drawn, [,,,,,,, nod, look, cock, up, over, tip] = numbers;
  framesOf(numbers, h, c, turnedHips, turnedChest);
  asVector(turnedHips, drawn.roundHips);
  asVector(turnedChest, drawn.roundChest);
  bends.uHips.value.set(1 + h[0], h[1], h[2], h[3], h[4], 1 + h[5], h[6], h[7], h[8], h[9], 1 + h[10], h[11], 0, 0, 0, 1);
  head.copy(turnY.setFromAxisAngle(Y, look)).multiply(turnZ.setFromAxisAngle(Z, -cock)).multiply(turnX.setFromAxisAngle(X, nod));
  hat.copy(turnZ.setFromAxisAngle(Z, -over)).multiply(turnX.setFromAxisAngle(X, tip));
  hatAt.copy(BRIM).applyQuaternion(hat).negate().add(BRIM);
  hatAt.y += up;
  return true;
}

// For vertex shaders with three's bones: how the first of them, which carries all that is still, moves a place at rest. grows: how that changes with
// the height, which turns normals.
export const BEND_CODE = `
uniform bool uBends;
uniform mat4 uHips;
mat4 stillMove(vec3 rest, out vec3 grows) {
  mat4 whole = mat4(1.0), move = getBoneMatrix(0.0);
  grows = vec3(0.0);
  if (!uBends) return move;
  float k = clamp((rest.y - ${KNEES[0].toFixed(3)}) / ${(KNEES[1] - KNEES[0]).toFixed(3)}, 0.0, 1.0);
  float w = clamp((rest.y - ${WAIST[0].toFixed(3)}) / ${(WAIST[1] - WAIST[0]).toFixed(3)}, 0.0, 1.0);
  float chest = w * w * (3.0 - 2.0 * w), hips = k * k * (3.0 - 2.0 * k) - chest;
  float chestGrows = 6.0 * w * (1.0 - w) / ${(WAIST[1] - WAIST[0]).toFixed(3)}, hipsGrows = 6.0 * k * (1.0 - k) / ${(KNEES[1] - KNEES[0]).toFixed(3)} - chestGrows;
  grows = (((uHips - whole) * hipsGrows + (move - whole) * chestGrows) * vec4(rest, 1.0)).xyz;
  return whole + (uHips - whole) * hips + (move - whole) * chest;
}
`;
