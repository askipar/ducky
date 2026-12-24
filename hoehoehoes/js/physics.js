// What makes him move: runs the flesh in fixed steps, with the things that ride on it (belt, pockets, cheeks) and those
// that swing from a joint (head, beard, the hat's bobble), makes him laugh and breathe, counts the boinks and jiggles,
// and puts it all into the bones.
import * as THREE from "../vendor/three/build/three.module.js";
import { Flesh, region, side } from "./flesh.js";
import { Picker } from "./pick.js";

// A push is felt in full while it is gentle and never beyond HARDEST, metres per second squared.
const STEP = 1 / 240, HARDEST = 30;
// What rides along: which flesh carries it and from how far, how much still body holds it back, the spring between, how
// far that goes before it stiffens, metres, how much of a push it feels, and whether it lies on him, so that it cannot
// sink in. The parcels in his shorts each have a pace of their own, faster or slower by up to MIXED.
const RIDERS = {
  belt: { on: ["hip", "lap"], reach: 0.075, still: 0.70, hz: 5.0, loss: 0.40, far: 0.012, feel: 0.35 },
  pocket: { on: ["hip", "outside", "thigh", "lap"], reach: 0.065, still: 0.12, hz: 3.3, loss: 0.20, far: 0.018, feel: 0.75, lies: true },
  tuck: { on: ["under", "handle"], reach: 0.060, still: 0.90, hz: 3.9, loss: 0.16, far: 0.010, feel: 0.7, lies: true },
  parcel: { on: ["lap", "hip", "thigh"], reach: 0.060, still: 0.35, hz: 3.6, loss: 0.10, far: 0.009, feel: 0.9, lies: true },
  cheek: { on: [], reach: 0, still: 1, hz: 4.2, loss: 0.20, far: 0.008, feel: 0.8 },
};
const MIXED = 0.22, SINKS = 0.0015, HIPS_MIDDLE = 0.02;
// Parcels that lie within BESIDE metres of each other knock together when they come KNOCK nearer than at rest.
const BESIDE = 0.10, KNOCK = 0.0015, KNOCK_HZ = 9;
// What swings from a joint is thought of as a weight at its tip, metres from the joint. far: how far that goes before it
// stiffens; feel: how much of a push it feels; slide: the share of the tip's way that the whole thing slides.
const SWINGERS = {
  head: { tip: [0, 0.150, 0.030], hz: 2.5, loss: 0.26, far: 0.045, feel: 0.40, slide: 0.12, most: 0.40, gain: 2.0 },
  chin: { tip: [0, -0.150, 0.045], hz: 1.75, loss: 0.17, far: 0.060, feel: 0.85, slide: 0.08, most: 0.55, gain: 5.0 },
  bobble: { tip: [0.108, -0.132, 0.016], hz: 1.35, loss: 0.09, far: 0.110, feel: 1.0, slide: 0.04, most: 0.95, gain: 6.0 },
};
// The eclairs in the brim of his hat wobble about their feet, each at a pace of its own, faster or slower by up to MIXED.
const PLUME = { hz: 3.0, loss: 0.050, far: 0.045, feel: 0.9, slide: 0, most: 0.42, gain: 5.0 };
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
// A jiggle is one bounce that the user caused: a mass moving faster than JIGGLE_SPEED has turned, so that it now goes
// against the way it went at its last turn. A mass that stays under JIGGLE_REST for JIGGLE_STILL seconds has come to
// rest and starts afresh. For JIGGLE_GAP seconds after a jiggle nothing counts, so the other masses belong to the same
// one. The next also needs a new push, a drag or the phone's pull changing by more than JIGGLE_PUSH, so the bounces
// that die out on their own count nothing.
const JIGGLE_SPEED = 0.2, JIGGLE_REST = 0.06, JIGGLE_STILL = 0.2, JIGGLE_GAP = 0.3, JIGGLE_PUSH = 2.5;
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
const NODS = { head: [0, -0.10, 0.34], chin: [0, 0.05, 0.40], bobble: [0.20, 0.30, 0.05], cheek: [0, 0.10, 0], eclair: [-0.16, 0.24, 0.12], parcel: [0, 0.22, 0.05], tuck: [0, 0.16, 0], pocket: [0, 0.12, 0] };
// And when the belly slaps down, the parcels are knocked about by it: this much of its speed down, out and to either side.
const RATTLE = [0.20, 0.10, 0.18];
// A pec that is tapped twitches, as a proud man's does.
const TWITCH = { over: 0.060, go: [-0.35, 0.95, 0.10], seconds: 0.09 };
// He breathes.
const BREATH_HZ = 0.22;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// Input writes drive, the acceleration on every mass in metres per second squared.
export const drive = new THREE.Vector3();
// The sides of the chest, the belly, head, beard and bobble: x is how far each is from its place, v how fast it moves.
export const springs = [];
export const mass = {};

const vector = (from = [0, 0, 0]) => new THREE.Vector3().fromArray(from);
const riders = [], plumes = [], knocks = [], pushed = vector(), driveAtJiggle = vector(), goal = vector(), going = vector(), way = vector(), turn = vector();
const spin = new THREE.Quaternion(), back = new THREE.Quaternion();
export let flesh = null;
let picker = null, kicks = [], chest = null, clock = 0, breath = 0, laughing = Infinity;
let parted = true, sinceJiggle = JIGGLE_GAP, sinceSlap = SLAP_GAP, caused = false;
let heard = () => {}, felt = () => {}, amused = () => {}, slapped = () => {};

// fn(hard, speed) receives the closing speed in metres per second.
export function onBoink(fn) {
  heard = fn;
}

// fn() is called once for each jiggle.
export function onJiggle(fn) {
  felt = fn;
}

// fn() is called as a laugh starts.
export function onLaugh(fn) {
  amused = fn;
}

// fn(speed) is called when the belly slaps down on belt and thighs, in metres per second.
export function onSlap(fn) {
  slapped = fn;
}

export function attach(model, { parts }) {
  flesh = new Flesh(parts.body, parts.belt);
  picker = new Picker(Object.values(parts).filter((mesh) => mesh.isSkinnedMesh));
  const { bones } = parts.body.skeleton, named = (name) => bones.find((bone) => bone.name === name);
  for (const [name, regions] of Object.entries(GROUPS)) {
    const group = flesh.group(regions, side(name));
    mass[name] = { name, group, centre: flesh.mean(group, flesh.place, vector()), x: vector(), v: vector(), heading: vector(), slow: 0 };
  }
  for (const bone of bones) {
    const type = RIDERS[region(bone.name)];
    if (type) riders.push(rider(bone, type));
  }
  const parcels = riders.filter((r) => region(r.bone.name) === "parcel");
  parcels.forEach((a, i) => {
    a.w *= 1 + MIXED * Math.sin(2.4 * i);
    a.aside = Math.sin(1.7 + 2.4 * i);
    for (const b of parcels.slice(i + 1)) {
      const to = b.at.clone().sub(a.at);
      if (to.length() < BESIDE) knocks.push({ a, b, to: to.normalize() });
    }
  });
  const swingers = Object.entries(SWINGERS);
  bones.filter((bone) => region(bone.name) === "eclair").forEach((bone, k) => {
    const tip = vector(parts.eclair.userData.pivots[k]).sub(bone.getWorldPosition(vector()));
    swingers.push([bone.name, { ...PLUME, hz: PLUME.hz * (1 + MIXED * Math.sin(2.4 * k + 0.7)), tip: tip.toArray() }]);
    plumes.push(bone.name);
  });
  for (const [name, type] of swingers) {
    const bone = named(name), joint = bone.getWorldPosition(vector()), tip = vector(type.tip);
    mass[name] = { name, type, bone, joint, tip, rest: bone.position.clone(), centre: joint.clone().add(tip), x: vector(), v: vector(),
                   was: vector(), shown: vector(), carried: vector(), goal: null, w: 2 * Math.PI * type.hz };
  }
  springs.push(...["pec_L", "pec_R", "belly", "head", "chin", "bobble"].map((name) => mass[name]));
  chest = flesh.group(LIES_ON);
}

function rider(bone, type) {
  const at = bone.getWorldPosition(vector()), near = flesh.around(at, type.reach);
  const some = flesh.names.flatMap((name, i) => (type.on.includes(region(name)) && near[i] > 0.02 ? [i] : []));
  const all = some.reduce((sum, i) => sum + near[i], type.still);
  return { bone, type, at, out: vector([at.x, 0, at.z - HIPS_MIDDLE]).normalize(), w: 2 * Math.PI * type.hz, rest: bone.position.clone(),
           x: vector(), v: vector(), was: vector(),
           group: { some: Int32Array.from(some, (i) => 3 * i), share: Float64Array.from(some, (i) => near[i] / all) } };
}

// ---- what sets him going

// Adds to the speed of one of the springs, or of all of him when there is none: how far a hand moved, in metres.
export function nudge(spring, vx, vy, vz = 0) {
  if (!flesh) return;
  const push = (s) => s.v.add(way.set(vx, vy, vz).multiplyScalar(s.type.gain));
  if (spring?.type) push(spring);
  else {
    const some = spring ? spring.group.some : Int32Array.from({ length: flesh.n }, (_, i) => 3 * i);
    for (const j of some) {
      flesh.speed[j] += vx * 5.5;
      flesh.speed[j + 1] += vy * 5.5;
      flesh.speed[j + 2] += vz * 5.5;
    }
    if (!spring) ["head", "chin", "bobble", ...plumes].forEach((name) => push(mass[name]));
    if (!spring) for (const r of riders) r.v.add(way.set(vx, vy, vz).multiplyScalar(5.5 * r.type.feel));
  }
  caused = true;
}

// Throws the flesh round a place at a speed, not at once but within so many seconds, after a wait.
function kick(at, over, go, seconds, hard = 1, wait = 0) {
  kicks.push({ near: flesh.around(vector(at), over), go: vector(go).multiplyScalar(hard), seconds, since: -wait });
}

// Starts a laugh, unless he is laughing already.
export function laugh() {
  if (!flesh || laughing < LAUGH_SECONDS) return false;
  laughing = 0;
  caused = true;
  amused();
  return true;
}

// Twitches the pec on his left (1) or right (-1).
export function twitch(s) {
  const { over, go, seconds } = TWITCH, { centre } = mass[s > 0 ? "pec_L" : "pec_R"];
  kick(centre.toArray(), over, [s * go[0], go[1], go[2]], seconds);
  caused = true;
}

// ---- hands on him

// A finger that presses pokes in this far; one that pulls lifts the flesh a little, too. How fast flesh follows it.
const POKE = 0.013, LIFTS = 0.22, GRIP_HZ = 6.5;
// The beard and the bobble are hair, not mesh: how big round their middles, metres.
const TUFTS = { chin: 0.075, bobble: 0.050 };
const spot = vector(), normal = vector();

// Finds what a ray from the eye meets and takes hold of it. Returns { name, place, pull(x, y), let() }: name is the mass
// under it, such as navel_2 or pec_L_4, or head, chin or bobble; pull says how far the hand has moved since, in metres,
// and let lets go. Returns null beside him, and for what does not give, such as his hands.
export function touch(ray) {
  if (!flesh) return null;
  const skin = picker.under(ray);
  for (const [name, round] of Object.entries(TUFTS)) {
    const s = mass[name], along = spot.copy(s.centre).add(s.x).sub(ray.origin).dot(ray.direction) - round;
    if (along < (skin?.along ?? Infinity) && ray.distanceSqToPoint(spot.add(ray.origin)) < round * round) return holdSwinger(s);
  }
  return skin && hold(skin);
}

// The share of a pull that he gives way to: all of a small one, never further than `reach`.
const saturate = (far, reach) => (far > 0 ? reach * Math.tanh(far / reach) / far : 1);

function hold({ mesh, v }) {
  const { position, normal: faces, skinIndex, skinWeight } = mesh.geometry.attributes, { bones } = mesh.skeleton;
  const joints = [0, 1, 2, 3].map((k) => skinIndex.getComponent(v, k)), shares = joints.map((_, k) => skinWeight.getComponent(v, k));
  const names = joints.map((joint) => bones[joint].name), place = vector().fromBufferAttribute(position, v);
  const most = names[shares.indexOf(Math.max(...shares))];
  if (region(most) === "eclair") return holdSwinger(mass[most]);
  if (most === "head" || most === "bobble" || region(most) === "cheek") return holdSwinger(mass[most === "bobble" ? most : "head"]);
  // the parcels are not for grabbing: a pull there shakes all of him, and they jostle
  if (region(most) === "parcel") return null;
  normal.fromBufferAttribute(faces, v);
  // what rides on the flesh is held by the flesh under it
  const near = flesh.around(place, 0.05, normal), under = near.indexOf(Math.max(...near));
  const soft = joints.some((joint, k) => shares[k] > 0.3 && flesh.joints.includes(joint));
  const held = soft ? flesh.grip(place, normal, joints, shares, GRIP_HZ)
    : near[under] > 0.35 ? flesh.grip(place, normal, [flesh.joints[under]], [1], GRIP_HZ) : null;
  if (!held) return null;
  const out = normal.clone(), reach = 1.5 * held.far;
  const pull = (x, y) => {
    const far = Math.hypot(x, y), give = saturate(far, reach), lifted = THREE.MathUtils.smoothstep(far, 0.004, 0.03);
    way.copy(out).multiplyScalar(LIFTS * far * give * lifted - POKE * (1 - lifted));
    held.goal.x = x * give + way.x;
    held.goal.y = y * give + way.y;
    held.goal.z = way.z;
    if (far > 0.004) caused = true;
  };
  pull(0, 0);
  return { name: flesh.names[under], place, pull, let: held.let };
}

function holdSwinger(s) {
  const reach = 1.6 * s.type.far, from = s.x.clone();
  s.goal = from.clone();
  return { name: s.name, place: s.centre,
           pull(x, y) {
             const give = saturate(Math.hypot(x, y), reach);
             s.goal.set(from.x + x * give, from.y + y * give, from.z);
             caused = true;
           },
           let() { s.goal = null; } };
}

// ---- moving on

export function advance(dt) {
  clock += dt;
  while (clock >= STEP) {
    step(STEP);
    clock -= STEP;
  }
  if (!calm.matches) breath += dt;
  count(dt);
  pose(clock / STEP);
}

function step(t) {
  if (laughing < LAUGH_SECONDS) {
    for (const [at, hard] of LAUGH) {
      if (at < laughing || at >= laughing + t) continue;
      for (const { at: place, over, go } of HEAVES) {
        kick(place, over, go, HEAVE_SECONDS, hard);
        if (at < LAUGH.at(-1)[0]) kick(place, over, go, HEAVE_SECONDS, -hard * DRAWN_IN, DRAWN);
      }
      for (const s of [...springs, ...riders, ...plumes.map((name) => mass[name])]) {
        const nod = NODS[s.bone && region(s.bone.name)];
        if (nod) s.v.addScaledVector(way.fromArray(nod), hard);
      }
    }
    laughing += t;
  }
  pushed.copy(drive).divideScalar(Math.sqrt(1 + drive.lengthSq() / HARDEST ** 2));
  for (const k of kicks) {
    k.since += t;
    if (k.since < 0) continue;
    const now = Math.PI / 2 / k.seconds * Math.sin(Math.PI * Math.min(1, (k.since - t / 2) / k.seconds));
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
    heard(speed > BOINK_HARD, Math.max(0, speed));
  }
}

// A spring that pulls harder the further it is stretched beyond `far`.
const stiffer = (stiff, by, far) => stiff * (1 + Math.min(9, by.lengthSq() / far ** 2));

function ride(t) {
  for (const r of riders) {
    const { type: { loss, far, feel, lies }, w, x, v } = r;
    r.was.copy(x);
    flesh.mean(r.group, flesh.moved, goal);
    flesh.mean(r.group, flesh.speed, going);
    way.copy(goal).sub(x);
    way.multiplyScalar(stiffer(w * w, way, far)).addScaledVector(spot.subVectors(going, v), 2 * loss * w).addScaledVector(pushed, feel);
    x.addScaledVector(v.addScaledVector(way, t), t);
    if (!lies) continue;
    const sunk = way.copy(goal).sub(x).dot(r.out) - SINKS, inward = spot.subVectors(going, v).dot(r.out);
    if (sunk > 0) x.addScaledVector(r.out, sunk);
    if (sunk > 0 && inward > 0) v.addScaledVector(r.out, inward);
  }
  for (const { a, b, to } of knocks) {
    const closed = way.subVectors(a.x, b.x).dot(to) - KNOCK;
    if (closed <= 0) continue;
    const apart = t * (2 * Math.PI * KNOCK_HZ) ** 2 * closed;
    a.v.addScaledVector(to, -apart);
    b.v.addScaledVector(to, apart);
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
  for (const s of [head, chin, bobble, ...plumes.map((name) => mass[name])]) {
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

function count(dt) {
  let turned = false;
  for (const name of Object.keys(GROUPS)) {
    const s = mass[name];
    flesh.mean(s.group, flesh.moved, s.x);
    const speed = flesh.mean(s.group, flesh.speed, s.v).length();
    s.slow = speed < JIGGLE_REST ? s.slow + dt : 0;
    if (s.slow > JIGGLE_STILL) s.heading.set(0, 0, 0);
    else if (speed > JIGGLE_SPEED) {
      if (s.heading.lengthSq() === 0) s.heading.copy(s.v);
      else if (s.heading.dot(s.v) < 0) {
        s.heading.copy(s.v);
        turned = true;
      }
    }
  }
  sinceSlap += dt;
  if (flesh.slap > SLAP_SPEED && sinceSlap > SLAP_GAP) {
    sinceSlap = 0;
    slapped(flesh.slap);
    for (const r of riders) if (r.aside) r.v.add(way.set(r.aside * RATTLE[2], -RATTLE[0], RATTLE[1]).multiplyScalar(flesh.slap));
  }
  flesh.slap = 0;
  sinceJiggle += dt;
  if (way.copy(drive).sub(driveAtJiggle).lengthSq() > JIGGLE_PUSH * JIGGLE_PUSH) caused = true;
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

function pose(part) {
  const { n, bones, place, moved, was, out, swell } = flesh, air = calm.matches ? 0 : 0.5 - 0.5 * Math.cos(2 * Math.PI * BREATH_HZ * breath);
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const puff = air * swell[i], { position } = bones[i];
    position.x = place[j] + was[j] + part * (moved[j] - was[j]) + puff * out[j];
    position.y = place[j + 1] + was[j + 1] + part * (moved[j + 1] - was[j + 1]) + puff * out[j + 1];
    position.z = place[j + 2] + was[j + 2] + part * (moved[j + 2] - was[j + 2]) + puff * out[j + 2];
    position.sub(bones[i].parent.position);
  }
  for (const r of riders) r.bone.position.copy(r.rest).add(goal.lerpVectors(r.was, r.x, part));
  const { head, chin, bobble } = mass;
  for (const s of [head, chin, bobble, ...plumes.map((name) => mass[name])]) {
    goal.copy(s.shown.lerpVectors(s.was, s.x, part));
    if (s !== head) goal.sub(carry(head, head.shown, s.centre, going)).applyQuaternion(back.copy(head.bone.quaternion).invert());
    s.bone.position.copy(s.rest).addScaledVector(goal, s.type.slide);
    bend(s, goal, turn);
    s.bone.quaternion.setFromAxisAngle(way.copy(turn).normalize(), turn.length());
  }
}
