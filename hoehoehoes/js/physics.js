// What makes him move: runs the flesh in fixed steps, with the things that ride on it (belt, the hems of the shorts, cheeks)
// and those that swing from a joint (head, beard, the hat's bobble), makes him laugh and breathe, counts the boinks and jiggles, and puts it all into the bones.
//
// For the toys, `by` being the toy's name:
//   strike(by, spot, strength, options)  plays a spot of him: one of SPOTS or a place [x, y, z] on him. 1 is a hearty slap.
//                                        Options: at, when, by now() of clock.js, else at once; way, where to and how fast it
//                                        goes at strength 1, metres per second; over, how many metres round it go along;
//                                        seconds, how long the blow takes (0.06)
//   laugh(by), twitch(1 or -1, by), bat(by), nudge(null, x, y, z, by)  as when a visitor does it, but counted for nobody
//   whereIs(spot, out)  where one of SPOTS, or a place [x, y, z] of him as he stands at rest, is at this moment, as a Vector3: for
//                       what sticks to him
// Gravity and wind are in world.js, how he holds himself in poses.js, how hard he moves in meter.js, records in recorder.js.
// Those two watch every step (onStep) and what is shown (onShow).
import * as THREE from "../vendor/three/build/three.module.js";
import { frame } from "./clock.js";
import { Flesh, region, side } from "./flesh.js";
import { Picker } from "./pick.js";
import { POSE_NUMBERS, draw, drawn, feel, feelHead, follow, isLed, moveStill, poseNow, shareAt } from "./poses.js";
import { onReturn } from "./toys.js";
import { extra, falls, weigh, winds } from "./world.js";

// A push is felt in full while it is gentle and never beyond HARDEST, metres per second squared.
const STEP = 1 / 240, HARDEST = 30;
// What rides along: which flesh carries it and from how far, how much still body holds it back, the spring between, how
// far that goes before it stiffens, metres, and how much of a push it feels. The hems hug the skin right under them and only
// slide up and down on it.
const RIDERS = {
  belt: { on: ["hip", "lap"], reach: 0.075, still: 0.70, hz: 5.0, loss: 0.40, far: 0.012, feel: 0.35 },
  hem: { hugs: true, hz: 4.4, loss: 0.15, far: 0.003, feel: 0.4 },
  cheek: { on: [], reach: 0, still: 1, hz: 4.2, loss: 0.20, far: 0.008, feel: 0.8 },
};
// What swings from a joint is thought of as a weight at its tip, metres from the joint. far: how far that goes before it
// stiffens; feel: how much of a push it feels; slide: the share of the tip's way that the whole thing slides.
const SWINGERS = {
  head: { tip: [0, 0.150, 0.030], hz: 2.5, loss: 0.26, far: 0.045, feel: 0.40, slide: 0.12, most: 0.40, gain: 2.0 },
  chin: { tip: [0, -0.150, 0.045], hz: 1.75, loss: 0.15, far: 0.060, feel: 0.85, slide: 0.14, most: 0.55, gain: 5.0 },
  bobble: { tip: [0.070, -0.155, 0.025], hz: 1.35, loss: 0.09, far: 0.110, feel: 1.0, slide: 0.04, most: 0.95, gain: 6.0 },
};
// The bobble that is tapped goes against his head at BAT metres per second.
const BAT = 1.1;
// The beard lies on the chest, which carries its end this far along and keeps it from going in.
const LIES = 0.40, LIES_ON = ["top", "inner"], LIES_DEEP = 0.004;
// The bobble hangs right beside his head and bounces off it once it has come this far in, metres.
const BESIDE_HEAD = 0.008, BESIDE_HARD = 40;
// How much his head turns to where it is pulled, and nods as it goes up and down, radians per metre.
const LOOK = 2.2, NOD = 3.0;

// A boink is the two sides of the chest hitting each other: it counts when their overlap passes BOINK_PRESS, and not again
// until they have parted. It is a hard one when they close faster than BOINK_HARD, in metres per second.
const BOINK_PRESS = 0.003, BOINK_HARD = 0.7;
// A slap is the belly coming down on belt and thighs, at least this fast, and not twice within SLAP_GAP seconds.
const SLAP_SPEED = 0.20, SLAP_GAP = 0.22;
// A jiggle is one bounce that the user caused: a mass that went faster than JIGGLE_FAST comes back at JIGGLE_BACK or more,
// JIGGLE_SOON seconds later at the most. For JIGGLE_GAP seconds after a jiggle nothing counts, so the other masses belong to
// the same one. The next also needs a new push, a drag or the phone's pull changing by more than JIGGLE_PUSH, so the bounces
// that die out on their own count nothing.
const JIGGLE_FAST = 0.32, JIGGLE_BACK = 0.14, JIGGLE_SOON = 0.5, JIGGLE_GAP = 0.3, JIGGLE_PUSH = 2.5;
const GROUPS = { pec_L: ["pec", "tip", "outer", "inner"], pec_R: ["pec", "tip", "outer", "inner"], belly: ["belly", "navel", "under"] };

// Ho, ho, ho: when each one starts, in seconds, and how hard. Every one throws the belly up and shakes the rest: where,
// over how many metres, and how fast, in metres per second. DRAWN seconds later he draws it in again, for the next one. He
// throws his head back for it and nods with every one.
export const LAUGH = [[0.02, 1], [0.36, 0.9], [0.70, 1.05], [1.12, 0.75]];
const HEAVES = [
  { at: [0, -0.23, 0.29], over: 0.115, go: [0, 0.80, -0.22] }, { at: [0, -0.37, 0.24], over: 0.090, go: [0, 0.75, 0.40] },
  { at: [0.11, 0, 0.20], over: 0.075, go: [0.04, 0.38, 0.10] }, { at: [-0.11, 0, 0.20], over: 0.075, go: [-0.04, 0.38, 0.10] },
];
const LAUGH_SECONDS = 1.9, HEAVE_SECONDS = 0.09, DRAWN = 0.15, DRAWN_IN = 0.8, HEAD_BACK = 0.022;
const NODS = { head: [0, -0.10, 0.34], chin: [0, 0.40, 0.45], bobble: [0.20, 0.30, 0.05], cheek: [0, 0.10, 0], hem: [0, 0.10, 0] };
// A pec that is tapped twitches, as a proud man's does.
const TWITCH = { over: 0.060, go: [-0.35, 0.95, 0.10], seconds: 0.09 };
// He breathes.
const BREATH_HZ = 0.22;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// What a toy can play, for his left side: a place on him, metres, how far round it goes along, and how fast it goes at
// strength 1, metres per second. What is no flesh has the name of its bone.
const SIDED = {
  pec: { at: [0.105, -0.01, 0.19], over: 0.060, go: [-0.30, 1.00, 0.15] },
  shoulder: { at: [0.190, 0.115, 0.090], over: 0.070, go: [-0.10, 0.80, 0.25] },
  flank: { at: [0.205, -0.27, 0.09], over: 0.070, go: [-0.95, 0.15, 0.05] },
  thigh: { at: [0.140, -0.66, 0.10], over: 0.085, go: [0.45, 0.75, 0.15] },
  cheek: { bone: "cheek", go: [0.32, 0.12, 0.22] },
  bell: { bone: "bell", go: [0.10, 0.45, 0.45] },
};
const mirrored = (tag, [x, y, z]) => [tag === "L" ? x : -x, y, z];
export const SPOTS = {
  belly_high: { at: [0, -0.17, 0.27], over: 0.090, go: [0, 0.75, -0.55] },
  belly_low: { at: [0, -0.35, 0.275], over: 0.095, go: [0, 1.05, 0.20] },
  head: { bone: "head", go: [0, -0.30, 0.55] },
  beard: { bone: "chin", go: [0.15, 0.80, 0.70] },
  bobble: { bone: "bobble", go: [1.10, 0.80, 0.15] },
  ...Object.fromEntries(Object.entries(SIDED).flatMap(([name, { at, go, bone, ...rest }]) => ["L", "R"].map((tag) => [`${name}_${tag}`, {
    ...rest, go: mirrored(tag, go), ...(at && { at: mirrored(tag, at) }), ...(bone && { bone: `${bone}_${tag}` }),
  }]))),
};
const BLOW_S = 0.06;
// How much of the wind that hair feels everything else does. Flesh feels it where it faces it, and not under the shorts, whose
// cloth stays where it is.
const CATCHES = { flesh: 0.16, cheek: 0.30, head: 0.02, chin: 0.80, bobble: 0.55 }, COVERED = /^(hip|lap|thigh|outside|inside)/, FACING = 0.30;
// What a toy moves counts for nobody, unless a visitor moved him within HAND_S seconds. A toy is at it until TOY_S seconds
// after it stopped, and all that time a hand that has not pulled him PULLED metres only rests on him.
const HAND_S = 1.2, TOY_S = 2.5, SHAKEN = 1.0, PULLED = 0.04;

// Input writes drive, the acceleration on every mass in metres per second squared.
export const drive = new THREE.Vector3();
// The sides of the chest, the belly, head, beard and bobble: x is how far each is from its place, v how fast it moves.
export const springs = [];
export const mass = {};

const vector = (from = [0, 0, 0]) => new THREE.Vector3().fromArray(from);
const riders = [], swingers = [], watchers = new Set(), changers = new Set(), pushed = vector(), driveAtJiggle = vector(), goal = vector(), going = vector(), way = vector(), turn = vector();
const spin = new THREE.Quaternion(), back = new THREE.Quaternion();
export let flesh = null;
let picker = null, shorts = null, kicks = [], chest = null, heading = null, sinceFast = null, clock = 0, breath = 0, laughing = Infinity;
let parted = true, sinceJiggle = JIGGLE_GAP, sinceSlap = SLAP_GAP, caused = false, sinceHand = Infinity, sinceMoved = Infinity, sinceToy = Infinity;
let heard = () => {}, felt = () => {}, amused = () => {}, slapped = () => {};
// `standing` is true while a record is shown instead of him, `numbers` what the picture was last made of
let root = null, hat = null, standing = false, numbers = null, posed = false;
const rootRest = vector(), gust = vector(), driveWas = vector(), local = new THREE.Ray(), upright = new THREE.Quaternion();
// a bell is moved by bells.js: strike.bell(side, go)
export const strikers = { bell: () => {} };

// fn(hard, speed, counts) receives the closing speed in metres per second, and false if a toy did it.
export function onBoink(fn) {
  heard = fn;
}

// fn() is called once for each jiggle.
export function onJiggle(fn) {
  felt = fn;
}

// fn(counts) is called as a laugh starts, with false if a toy made him.
export function onLaugh(fn) {
  amused = fn;
}

// fn(speed) is called when the belly slaps down on belt and thighs, in metres per second.
export function onSlap(fn) {
  slapped = fn;
}

// fn(t, time) is called after every step of the simulation, which is t seconds long and ends at `time` of clock.js. Returns a
// function that ends it.
export function onStep(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

// fn(numbers) is called with what is about to be shown, see readState, and may change it. Returns a function that ends it.
export function onShow(fn) {
  changers.add(fn);
  return () => changers.delete(fn);
}

export function attach(model, { parts }) {
  flesh = new Flesh(parts.body, parts.belt);
  ({ shorts } = parts);
  heading = new Float64Array(3 * flesh.n);
  sinceFast = new Float64Array(flesh.n).fill(Infinity);
  picker = new Picker(Object.values(parts).filter((mesh) => mesh.isSkinnedMesh));
  const { bones } = parts.body.skeleton, named = (name) => bones.find((bone) => bone.name === name);
  for (const [name, regions] of Object.entries(GROUPS)) {
    const group = flesh.group(regions, side(name));
    mass[name] = { name, group, centre: flesh.mean(group, flesh.place, vector()), x: vector(), v: vector() };
  }
  for (const bone of bones) {
    const type = RIDERS[region(bone.name)];
    if (type) riders.push(rider(bone, type, parts.body));
  }
  for (const bone of bones) {
    const type = SWINGERS[region(bone.name)];
    if (type) swingers.push(mass[bone.name] = swinger(bone, type));
  }
  springs.push(...["pec_L", "pec_R", "belly", "head", "chin", "bobble"].map((name) => mass[name]));
  chest = flesh.group(LIES_ON);
  root = bones.find((bone) => bone.name === "root");
  rootRest.copy(root.position);
  hat = loosenHat(parts, named("head"), named("bobble"));
  flesh.shares = Float64Array.from({ length: 2 * flesh.n }, (_, k) => shareAt(flesh.place[3 * (k >> 1) + 1])[k & 1]);
  for (const r of riders) if (r.bone.parent === root) [r.hips, r.chest] = shareAt(r.rest.y + rootRest.y);
  numbers = new Float64Array(3 * (flesh.n + riders.length + swingers.length) + POSE_NUMBERS + 1);
  // however the phone is held as he appears is not a shake
  for (const from of [driveAtJiggle, driveWas]) from.copy(drive);
}

// The hat goes with the head by a bone of its own, so that it can be lifted: in the hat's meshes that bone takes the place
// of the head's, and the bobble hangs from it. hair.js finds it by its name for the fur of the brim.
function loosenHat(parts, head, bobble) {
  const bone = new THREE.Bone();
  bone.name = "hat";
  head.add(bone);
  bone.add(bobble);
  bone.updateWorldMatrix(true, true);
  const { bones, boneInverses } = parts.body.skeleton, hatted = new THREE.Skeleton(bones.map((one) => (one === head ? bone : one)), boneInverses);
  for (const mesh of [parts.hat, parts.trim_core]) mesh?.bind(hatted, mesh.bindMatrix);
  return bone;
}

function swinger(bone, type) {
  const joint = bone.getWorldPosition(vector()), tip = vector(type.tip);
  return { name: bone.name, type, bone, joint, tip, rest: bone.position.clone(), centre: joint.clone().add(tip), x: vector(), v: vector(),
           was: vector(), shown: vector(), spun: new THREE.Quaternion(), carried: vector(), goal: null, w: 2 * Math.PI * type.hz };
}

function rider(bone, type, body) {
  const at = bone.getWorldPosition(vector()), rides = { bone, type, w: 2 * Math.PI * type.hz, rest: bone.position.clone(), x: vector(), v: vector(), was: vector() };
  if (type.hugs) return Object.assign(rides, { group: skinAt(at, body) });
  const near = flesh.around(at, type.reach), some = flesh.names.flatMap((name, i) => (type.on.includes(region(name)) && near[i] > 0.02 ? [i] : []));
  const all = some.reduce((sum, i) => sum + near[i], type.still);
  return Object.assign(rides, { group: { some: Int32Array.from(some, (i) => 3 * i), share: Float64Array.from(some, (i) => near[i] / all) } });
}

// The masses that carry the skin nearest to a place.
function skinAt(at, body) {
  const { skinIndex, skinWeight } = body.geometry.attributes, v = picker.nearest(body, at);
  const parts = [0, 1, 2, 3].map((k) => [3 * flesh.joints.indexOf(skinIndex.getComponent(v, k)), skinWeight.getComponent(v, k)]).filter(([i]) => i >= 0);
  return { some: Int32Array.from(parts, ([i]) => i), share: Float64Array.from(parts, ([, share]) => share) };
}

// ---- what sets him going

// Somebody did something to him: a visitor, who has pulled him that far if it was a pull, or the toy of that name.
function did(by, pulled = Infinity) {
  if (by) {
    sinceToy = 0;
    return;
  }
  sinceHand = 0;
  if (sinceToy <= TOY_S && pulled < PULLED) return;
  sinceMoved = 0;
  caused = true;
}

// Adds to the speed of one of the springs, or of all of him when there is none: how far a hand moved, in metres.
export function nudge(spring, vx, vy, vz = 0, by = "") {
  if (!flesh || standing) return;
  const push = (s) => s.v.add(way.set(vx, vy, vz).multiplyScalar(s.type.gain));
  if (spring?.type) push(spring);
  else {
    const some = spring ? spring.group.some : Int32Array.from({ length: flesh.n }, (_, i) => 3 * i);
    for (const j of some) {
      flesh.speed[j] += vx * 5.5;
      flesh.speed[j + 1] += vy * 5.5;
      flesh.speed[j + 2] += vz * 5.5;
    }
    if (!spring) swingers.forEach(push);
    if (!spring) for (const r of riders) r.v.add(way.set(vx, vy, vz).multiplyScalar(5.5 * r.type.feel));
  }
  did(by);
}

// Throws the flesh round a place at a speed, not at once but within so many seconds, after a wait.
function kick(at, over, go, seconds, hard = 1, wait = 0) {
  kicks.push({ near: flesh.around(vector(at), over), go: vector(go).multiplyScalar(hard), seconds, since: -wait });
}

// Plays a spot of him: see the head of this file.
export function strike(by, spot, strength = 1, { at = -Infinity, way: go, over, seconds = BLOW_S } = {}) {
  const known = Array.isArray(spot) ? { at: spot, over: 0.06, go: [0, 0.8, -0.4] } : SPOTS[spot];
  if (!flesh || !known) return;
  const blow = { by, at, go: vector(go ?? known.go).multiplyScalar(strength), seconds, since: 0 }, [name, tag] = (known.bone ?? "").split("_");
  if (name === "bell") blow.act = () => strikers.bell(tag === "L" ? 1 : -1, blow.go);
  else if (name) blow.thing = mass[name] ?? riders.find((r) => r.bone.name === known.bone);
  else blow.near = flesh.around(vector(known.at), over ?? known.over);
  kicks.push(blow);
}
onReturn((by) => { kicks = kicks.filter((k) => k.by !== by); });

const spots = new Map(), MANY = 500, BELL_AT = [0.133, -0.025, 0.232];
export function whereIs(where, out = vector()) {
  const { at, bone = "" } = Array.isArray(where) ? { at: where } : SPOTS[where], hangs = mass[bone];
  if (hangs) return hangs.bone.localToWorld(out.copy(hangs.tip));
  if (bone.startsWith("cheek")) return riders.find((r) => r.bone.name === bone).bone.getWorldPosition(out);
  const [x, y, z] = at ?? mirrored(bone.slice(-1), BELL_AT), key = `${x} ${y} ${z}`;
  if (spots.size > MANY) spots.clear();
  if (!spots.has(key)) spots.set(key, picker.closest(vector([x, y, z])));
  const { mesh, v } = spots.get(key);
  return picker.now(mesh, v, out);
}

// What of him a ray from the eye meets, as [x, y, z] at rest, or null beside him.
export function meets(ray) {
  const found = picker?.under(ray);
  return found && new THREE.Vector3().fromBufferAttribute(found.mesh.geometry.attributes.position, found.v).toArray();
}

// Starts a laugh, unless he is laughing already.
export function laugh(by = "") {
  if (!flesh || standing || laughing < LAUGH_SECONDS) return false;
  laughing = 0;
  did(by);
  amused(!by);
  return true;
}

// Twitches the pec on his left (1) or right (-1).
export function twitch(s, by = "") {
  const { over, go, seconds } = TWITCH, { centre } = mass[s > 0 ? "pec_L" : "pec_R"];
  kick(centre.toArray(), over, [s * go[0], go[1], go[2]], seconds);
  did(by);
}

// Bats the bobble of his hat against his head.
export function bat(by = "") {
  mass.bobble.v.x -= BAT;
  did(by);
}

// ---- hands on him

// A finger that presses pokes in this far; one that pulls lifts the flesh a little, too. How fast flesh follows it.
const POKE = 0.013, LIFTS = 0.22, GRIP_HZ = 6.5;
// The front of the shorts, this far to either side, is not for grabbing, metres.
const FRONT = 0.085;
// The beard and the bobble are hair, not mesh: how big round their middles, metres.
const TUFTS = { chin: 0.075, bobble: 0.060 };
const spot = vector(), normal = vector();

// Finds what a ray from the eye meets and takes hold of it. Returns { name, place, pull(x, y), let() }: name is the mass
// under it, such as navel_2 or pec_L_4, or head, chin or bobble; pull says how far the hand has moved since, in metres, and let lets go. Returns null beside him, for the front of his shorts, and for what does not give, such as his hands.
export function touch(ray) {
  if (!flesh || standing) return null;
  const skin = picker.under(ray), own = posed ? toChest(ray) : ray;
  for (const [name, round] of Object.entries(TUFTS)) {
    const s = mass[name], along = spot.copy(s.centre).add(s.x).sub(own.origin).dot(own.direction) - round;
    if (along < (skin?.along ?? Infinity) && own.distanceSqToPoint(spot.add(own.origin)) < round * round) return holdSwinger(s);
  }
  return skin && hold(skin);
}

// The share of a pull that he gives way to: all of a small one, never further than `reach`.
const saturate = (far, reach) => (far > 0 ? reach * Math.tanh(far / reach) / far : 1);

function hold({ mesh, v }) {
  if (mesh === shorts && Math.abs(mesh.geometry.attributes.position.getX(v)) < FRONT) return null;
  const { position, normal: faces, skinIndex, skinWeight } = mesh.geometry.attributes, { bones } = mesh.skeleton;
  const joints = [0, 1, 2, 3].map((k) => skinIndex.getComponent(v, k)), shares = joints.map((_, k) => skinWeight.getComponent(v, k));
  const names = joints.map((joint) => bones[joint].name), place = vector().fromBufferAttribute(position, v);
  const most = names[shares.indexOf(Math.max(...shares))];
  if (region(most) === "cheek" || most === "hat" || swingers.some((s) => s.name === most)) return holdSwinger(mass[most] ?? mass.head);
  normal.fromBufferAttribute(faces, v);
  // what rides on the flesh is held by the flesh under it
  const near = flesh.around(place, 0.05, normal), under = near.indexOf(Math.max(...near));
  const soft = joints.some((joint, k) => shares[k] > 0.3 && flesh.joints.includes(joint));
  const held = soft ? flesh.grip(place, normal, joints, shares, GRIP_HZ)
    : near[under] > 0.35 ? flesh.grip(place, normal, [flesh.joints[under]], [1], GRIP_HZ) : null;
  if (!held) return null;
  const out = normal.clone(), reach = 1.5 * held.far;
  let farthest = 0;
  const pull = (x, y) => {
    const far = Math.hypot(x, y), give = saturate(far, reach), lifted = THREE.MathUtils.smoothstep(far, 0.004, 0.03);
    way.copy(out).multiplyScalar(LIFTS * far * give * lifted - POKE * (1 - lifted));
    held.goal.x = x * give + way.x;
    held.goal.y = y * give + way.y;
    held.goal.z = way.z;
    farthest = Math.max(farthest, far);
    if (far > 0.004) did("", farthest);
  };
  pull(0, 0);
  return { name: flesh.names[under], place, pull,
           let() {
             if (farthest > PULLED) sinceMoved = 0;
             held.let();
           } };
}

function holdSwinger(s) {
  const reach = 1.6 * s.type.far, from = s.x.clone(), mine = s.goal = from.clone();
  let farthest = 0;
  return { name: s.name, place: s.centre,
           pull(x, y) {
             const far = Math.hypot(x, y), give = saturate(far, reach);
             s.goal = mine.set(from.x + x * give, from.y + y * give, from.z);
             farthest = Math.max(farthest, far);
             did("", farthest);
           },
           let() {
             if (farthest > PULLED) sinceMoved = 0;
             if (s.goal === mine) s.goal = null;
           } };
}

// ---- moving on

export function advance(dt) {
  if (standing) return;
  const before = clock, long = frame.to - frame.from;
  clock += dt;
  for (let ends = STEP - before; clock >= STEP; ends += STEP) {
    step(STEP, frame.from + long * Math.min(1, ends / dt));
    clock -= STEP;
  }
  if (!calm.matches) breath += dt;
  count(dt);
  readState(numbers, clock / STEP);
  for (const fn of changers) fn(numbers);
  showState(numbers);
}

// Moves him on by t seconds; `time` is what clock.js says at the end of them.
function step(t, time) {
  if (laughing < LAUGH_SECONDS) {
    for (const [at, hard] of LAUGH) {
      if (at < laughing || at >= laughing + t) continue;
      for (const { at: place, over, go } of HEAVES) {
        kick(place, over, go, HEAVE_SECONDS, hard);
        if (at < LAUGH.at(-1)[0]) kick(place, over, go, HEAVE_SECONDS, -hard * DRAWN_IN, DRAWN);
      }
      for (const s of [...swingers, ...riders]) {
        const nod = NODS[region(s.bone.name)];
        if (nod) s.v.addScaledVector(way.fromArray(nod), hard);
      }
    }
    laughing += t;
  }
  pushed.copy(drive).divideScalar(Math.sqrt(1 + drive.lengthSq() / HARDEST ** 2));
  const heavy = weigh(t), holds = follow(t, time, falls);
  if (heavy) pushed.add(extra);
  if (holds) lagBehind();
  if (winds.size) blowOn(time);
  if (heavy || holds && isLed() || winds.size) sinceToy = 0;
  for (const k of kicks) {
    if (k.at > time) continue;
    k.since += t;
    if (k.since < 0) continue;
    if (k.by) sinceToy = 0;
    if (k.act) {
      k.act();
      k.since = Infinity;
      continue;
    }
    const now = Math.PI / 2 / k.seconds * Math.sin(Math.PI * Math.min(1, (k.since - t / 2) / k.seconds));
    if (k.thing) {
      k.thing.v.addScaledVector(k.go, now * t);
      continue;
    }
    for (let i = 0; i < flesh.n; i++) {
      if (k.near[i] < 0.02) continue;
      flesh.push[3 * i] += now * k.near[i] * k.go.x;
      flesh.push[3 * i + 1] += now * k.near[i] * k.go.y;
      flesh.push[3 * i + 2] += now * k.near[i] * k.go.z;
    }
  }
  kicks = kicks.filter((k) => k.since < k.seconds);
  flesh.step(t, pushed);
  ride(t);
  sway(t);
  const { press, speed } = flesh.clap;
  if (press === 0) parted = true;
  else if (parted && press > BOINK_PRESS) {
    parted = false;
    heard(speed > BOINK_HARD, Math.max(0, speed), counts());
  }
  for (const fn of watchers) fn(t, time);
}

// Whether what moves him now is a visitor's doing.
export const counts = () => sinceToy > TOY_S || sinceMoved < HAND_S;
// Seconds since a visitor last had a hand on him or shook him.
export const handsOff = () => sinceHand;

// How much of being moved about and of the wind his flesh feels. Softer springs would let it go much too far, so whoever softens
// them makes this less.
export const feeling = { much: 1 };
// When toys move all of him about, what is soft stays behind.
const felt3 = new Float64Array(3);
function lagBehind() {
  const { n, place, push, shares } = flesh;
  for (let i = 0; i < n; i++) feel(place[3 * i], place[3 * i + 1], place[3 * i + 2], shares[2 * i], shares[2 * i + 1], push, 3 * i, feeling.much);
  for (const r of riders) {
    if (r.bone.parent !== root) continue;
    const { rest: { x, y, z } } = r;
    r.v.addScaledVector(way.fromArray(feltAt(x + rootRest.x, y + rootRest.y, z + rootRest.z, r.hips, r.chest)), STEP * r.type.feel);
  }
  for (const s of swingers) {
    way.fromArray(feltAt(s.centre.x, s.centre.y, s.centre.z, 0, 1));
    if (s !== mass.head) feelHead(goal.subVectors(s.centre, mass.head.joint), way, 1);
    s.v.addScaledVector(way, STEP * s.type.feel);
  }
}

function feltAt(x, y, z, hips, chest) {
  felt3.fill(0);
  feel(x, y, z, hips, chest, felt3, 0);
  return felt3;
}

function blowOn(time) {
  const { n, names, place, moved, out, push } = flesh, feels = CATCHES.flesh * feeling.much ** 1.5;
  const blows = (x, y, z) => {
    gust.set(0, 0, 0);
    for (const blow of winds) blow(x, y, z, gust, time);
    return gust;
  };
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    if (COVERED.test(names[i])) continue;
    const { x, y, z } = blows(place[j] + moved[j], place[j + 1] + moved[j + 1], place[j + 2] + moved[j + 2]), hard = Math.hypot(x, y, z);
    if (hard < 0.01) continue;
    const meets = Math.max(0, -(x * out[j] + y * out[j + 1] + z * out[j + 2]) / hard), share = feels * (FACING + (1 - FACING) * meets);
    push[j] += share * x;
    push[j + 1] += share * y;
    push[j + 2] += share * z;
  }
  for (const s of swingers) s.v.addScaledVector(blows(s.centre.x + s.x.x, s.centre.y + s.x.y, s.centre.z + s.x.z), STEP * CATCHES[s.name]);
  for (const r of riders) if (r.bone.parent !== root) r.v.addScaledVector(blows(r.bone.name.endsWith("L") ? 0.05 : -0.05, 0.322, 0.125), STEP * CATCHES.cheek);
}

// A spring that pulls harder the further it is stretched beyond `far`.
const stiffer = (stiff, by, far) => stiff * (1 + Math.min(9, by.lengthSq() / far ** 2));

function ride(t) {
  for (const { type: { hugs, loss, far, feel }, group, w, x, v, was } of riders) {
    was.copy(x);
    flesh.mean(group, flesh.moved, goal);
    flesh.mean(group, flesh.speed, going);
    way.copy(goal).sub(x);
    way.multiplyScalar(stiffer(w * w, way, far)).addScaledVector(spot.subVectors(going, v), 2 * loss * w).addScaledVector(pushed, feel);
    x.addScaledVector(v.addScaledVector(way, t), t);
    if (!hugs) continue;
    x.set(goal.x, x.y, goal.z);
    v.set(going.x, v.y, going.z);
  }
}

// How far the joint of what hangs from the head is taken along by it, at a place given from the head's joint.
function carry(head, x, place, target) {
  bend(head, way.copy(x), turn);
  return target.copy(place).sub(head.joint).applyQuaternion(spin.setFromAxisAngle(way.copy(turn).normalize(), turn.length()))
    .add(head.joint).sub(place).addScaledVector(x, head.type.slide);
}

function sway(t) {
  const { head, chin, bobble } = mass, laughs = laughing < LAUGH_SECONDS ? Math.sin(Math.PI * laughing / LAUGH_SECONDS) ** 0.5 : 0;
  for (const s of swingers) {
    const { type: { loss, far, feel }, w, x, v } = s;
    s.was.copy(x);
    if (s === head) {
      goal.set(0, 0, -HEAD_BACK * laughs);
      going.set(0, 0, 0);
    } else {
      going.copy(s.carried).negate();
      carry(head, head.x, s.centre, s.carried);
      going.add(s.carried).divideScalar(t);
      goal.copy(s.carried);
      if (s === chin) {
        flesh.mean(chest, flesh.moved, way);
        // it cannot go into the chest it lies on
        const deep = way.z - LIES_DEEP - x.z;
        goal.lerp(way, LIES);
        if (deep > 0) v.z += t * w * w * 6 * deep;
      } else if (s === bobble) v.x += t * w * w * BESIDE_HARD * Math.max(0, s.carried.x - BESIDE_HEAD - x.x);
    }
    way.copy(goal).sub(x);
    way.multiplyScalar(stiffer(w * w, way, far)).addScaledVector(going.sub(v), 2 * loss * w).addScaledVector(pushed, feel);
    if (s.goal) way.addScaledVector(goal.copy(s.goal).sub(x), 900).addScaledVector(v, -45);
    x.addScaledVector(v.addScaledVector(way, t), t);
  }
}

// Whether any mass that went fast is now on its way back.
function bounced(dt) {
  const { n, speed } = flesh;
  let some = false;
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const x = speed[j], y = speed[j + 1], z = speed[j + 2], fast = Math.sqrt(x * x + y * y + z * z);
    sinceFast[i] += dt;
    if (sinceFast[i] < JIGGLE_SOON && x * heading[j] + y * heading[j + 1] + z * heading[j + 2] < -JIGGLE_BACK) {
      some = true;
      sinceFast[i] = Infinity;
    }
    if (fast < JIGGLE_FAST) continue;
    sinceFast[i] = 0;
    heading[j] = x / fast;
    heading[j + 1] = y / fast;
    heading[j + 2] = z / fast;
  }
  return some;
}

function count(dt) {
  const turned = bounced(dt);
  sinceHand += dt;
  sinceMoved += dt;
  sinceToy += dt;
  if (flesh.grips.size || swingers.some((s) => s.goal)) sinceHand = 0;
  if (way.copy(drive).sub(driveWas).lengthSq() > SHAKEN * SHAKEN) sinceHand = sinceMoved = 0;
  driveWas.copy(drive);
  // what a toy does to him later is not the visitor's any more
  if (!counts()) caused = false;
  for (const name of Object.keys(GROUPS)) {
    const s = mass[name];
    flesh.mean(s.group, flesh.moved, s.x);
    flesh.mean(s.group, flesh.speed, s.v);
  }
  sinceSlap += dt;
  if (flesh.slap > SLAP_SPEED && sinceSlap > SLAP_GAP) {
    sinceSlap = 0;
    slapped(flesh.slap);
  }
  flesh.slap = 0;
  sinceJiggle += dt;
  if (counts() && way.copy(drive).sub(driveAtJiggle).lengthSq() > JIGGLE_PUSH * JIGGLE_PUSH) caused = true;
  if (!turned || !caused || sinceJiggle < JIGGLE_GAP) return;
  sinceJiggle = 0;
  caused = false;
  driveAtJiggle.copy(drive);
  felt();
}

// ---- the picture

// How a thing turns about its joint for its tip to be `far` from where the joint would carry it, as a turn about an axis.
function bend(s, far, target) {
  target.crossVectors(s.tip, far).divideScalar(s.tip.lengthSq());
  if (s.name === "head") {
    target.y += LOOK * far.x;
    target.x -= NOD * far.y;
  }
  return target.clampLength(0, s.type.most);
}

// Everything the picture needs of him, as numbers: how far every mass, everything that rides and everything that swings is
// from its place, how he holds himself, and how deep his breath is. `part` of the way through the last step.
export function readState(to, part = 1) {
  const { n, was, moved } = flesh;
  let at = 0;
  for (; at < 3 * n; at++) to[at] = was[at] + part * (moved[at] - was[at]);
  for (const list of [riders, swingers]) for (const one of list) {
    way.lerpVectors(one.was, one.x, part).toArray(to, at);
    at += 3;
  }
  poseNow(part, to, at);
  to[at + POSE_NUMBERS] = calm.matches ? 0 : 0.5 - 0.5 * Math.cos(2 * Math.PI * BREATH_HZ * breath);
}
// How many of them there are, the last POSE_NUMBERS + 1 of them being pose and breath.
export const stateSize = () => numbers.length;

// While he stands still nothing moves him, and hands go past him: a record is shown in his place.
export const isStanding = () => standing;
export function standStill(on) {
  standing = on;
}

// Puts such numbers into the bones.
export function showState(from) {
  const { n, bones, place, out, swell, shares } = flesh, air = from[from.length - 1], first = from.length - 1 - POSE_NUMBERS;
  const wasPosed = posed;
  posed = draw(from.subarray(first, first + POSE_NUMBERS));
  if (posed) {
    moveStill(rootRest.x, rootRest.y, rootRest.z, 0, 1, root.position);
    root.quaternion.copy(drawn.turnedChest);
  } else if (wasPosed) standUpright();
  let j = 0;
  for (let i = 0; i < n; i++, j += 3) {
    const puff = air * swell[i], x = place[j] + from[j] + puff * out[j], y = place[j + 1] + from[j + 1] + puff * out[j + 1], z = place[j + 2] + from[j + 2] + puff * out[j + 2];
    if (posed) carryBone(bones[i], x, y, z, shares[2 * i], shares[2 * i + 1]);
    else bones[i].position.set(x - rootRest.x, y - rootRest.y, z - rootRest.z);
  }
  for (const r of riders) {
    goal.fromArray(from, j);
    j += 3;
    if (posed && r.chest !== undefined) carryBone(r.bone, r.rest.x + rootRest.x + goal.x, r.rest.y + rootRest.y + goal.y, r.rest.z + rootRest.z + goal.z, r.hips, r.chest);
    else r.bone.position.copy(r.rest).add(goal);
  }
  const { head } = mass;
  for (const s of swingers) {
    goal.copy(s.shown.fromArray(from, j));
    j += 3;
    if (s !== head) goal.sub(carry(head, head.shown, s.centre, going)).applyQuaternion(back.copy(head.spun).invert());
    s.bone.position.copy(s.rest).addScaledVector(goal, s.type.slide);
    bend(s, goal, turn);
    s.spun.setFromAxisAngle(way.copy(turn).normalize(), turn.length());
    s.bone.quaternion.copy(s.spun);
  }
  if (!posed) return;
  head.bone.quaternion.premultiply(drawn.head);
  hat.position.copy(drawn.hatAt);
  hat.quaternion.copy(drawn.hat);
}

function standUpright() {
  root.position.copy(rootRest);
  hat.position.set(0, 0, 0);
  for (const bone of [root, hat, ...flesh.bones, ...riders.map((r) => r.bone)]) bone.quaternion.copy(upright);
}

// Puts a bone that hangs from the first one, which goes with his chest, where its own height goes.
function carryBone(bone, x, y, z, hipsShare, chestShare) {
  const { chest: c, roundHips, roundChest, turnedChest } = drawn;
  moveStill(x, y, z, hipsShare, chestShare, spot).sub(way.set(c[3], c[7], c[11]));
  bone.position.copy(spot).applyQuaternion(spin.copy(turnedChest).invert()).sub(rootRest);
  turn.copy(roundHips).multiplyScalar(hipsShare).addScaledVector(roundChest, chestShare - 1);
  const far = turn.length();
  if (far > 1e-7) bone.quaternion.setFromAxisAngle(turn.divideScalar(far), far);
  else bone.quaternion.copy(upright);
}

// A ray of the page as his chest sees it.
function toChest(ray) {
  const { chest: c, turnedChest } = drawn;
  spin.copy(turnedChest).invert();
  local.origin.copy(ray.origin).sub(way.set(c[3], c[7], c[11])).applyQuaternion(spin);
  local.direction.copy(ray.direction).applyQuaternion(spin);
  return local;
}
