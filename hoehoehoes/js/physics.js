// The jiggle: a damped spring for each side of the chest and for the belly, with a softer tip on each, lighter ones for
// the head, the beard and the hat's bobble, a soft contact between the two sides, and the bone pose that shows it.
import * as THREE from "../vendor/three/build/three.module.js";

// hz and damping make the spring. travel is how far a mass goes before the spring stiffens, depth how much of a push
// toward or away from the viewer it feels, pressIn how far it can sink into the body. slide is the share of the travel
// its bone moves, swing how far the bone leans, in radians per metre. A mass that hangs swings from its bone like a
// pendulum. grab is the radius in metres within which a finger takes hold of it, gain how strongly it follows.
const CHEST = { hz: 1.95, damping: 0.105, travel: 0.040, depth: 0.6, pressIn: 0.008, slide: 0.88, swing: 2.4,
                grab: 0.125, gain: 6.0 };
const MASSES = {
  pec_L: { ...CHEST, tip: "tip_L" },
  // a little faster and more damped, so the two fall out of step
  pec_R: { ...CHEST, hz: 1.95 * 1.06, damping: 0.105 * 1.1, tip: "tip_R" },
  belly: { hz: 1.5, damping: 0.085, travel: 0.052, depth: 0.8, pressIn: 0.014, slide: 0.86, swing: 0.9,
           grab: 0.17, gain: 5.5, tip: "gut" },
  // the heavy part that hangs over the belt: slowest of all, and the furthest to go
  under: { hz: 1.25, damping: 0.07, travel: 0.060, depth: 0.9, pressIn: 0.012, slide: 0.95, swing: 0.8, grab: 0.15, gain: 6.0 },
  // love handles and hips, and the tops of the thighs, each side a little out of step with the other
  side_L: { hz: 2.0, damping: 0.095, travel: 0.034, depth: 0.6, pressIn: 0.012, slide: 0.9, swing: 0.5, grab: 0.12, gain: 5.0 },
  side_R: { hz: 2.12, damping: 0.10, travel: 0.034, depth: 0.6, pressIn: 0.012, slide: 0.9, swing: 0.5, grab: 0.12, gain: 5.0 },
  leg_L: { hz: 2.35, damping: 0.11, travel: 0.028, depth: 0.6, pressIn: 0.010, slide: 0.9, swing: 0.4, grab: 0.13, gain: 4.4 },
  leg_R: { hz: 2.5, damping: 0.115, travel: 0.028, depth: 0.6, pressIn: 0.010, slide: 0.9, swing: 0.4, grab: 0.13, gain: 4.4 },
  head: { hz: 2.7, damping: 0.3, travel: 0.018, depth: 0.7, pressIn: 0.05, slide: 0.35, swing: 3.0, grab: 0.10, gain: 2.0 },
  chin: { hz: 1.7, damping: 0.16, travel: 0.060, depth: 0.8, pressIn: 0.004, slide: 0.15, swing: 5.2, hangs: true,
          grab: 0.12, gain: 5.0 },
  bobble: { hz: 1.45, damping: 0.10, travel: 0.085, depth: 0.8, pressIn: 0.10, slide: 0.08, swing: 6.0, hangs: true,
            grab: 0.11, gain: 7.0 },
};
const OVERTRAVEL = 1.35, SUBSTEP_HZ = 240;
// Flesh pulls on the flesh beside it, so a shove runs on through him as a wave: which masses, and how hard.
const TIES = [["belly", "under", 60], ["under", "side_L", 26], ["under", "side_R", 26], ["belly", "side_L", 22], ["belly", "side_R", 22],
              ["side_L", "leg_L", 34], ["side_R", "leg_R", 34], ["pec_L", "belly", 8], ["pec_R", "belly", 8]];
// The two sides touch once they have closed CONTACT_GAP from rest. PEC_RADIUS is PEC_RX in model/mooboink/santa.py.
const CONTACT_GAP = 0.013, CONTACT_STIFFNESS = 150, CONTACT_SOFT = 0.012, CONTACT_DRAG = 26, CONTACT_MAX = 0.022;
const PEC_RADIUS = 0.112, SQUASH = 0.9;
// A belly on its way up takes the chest with it, and the chest on its way down pushes back.
const SHELF = 0.030, SHELF_STIFFNESS = 85;
// A boink is the two sides hitting each other: it counts when their overlap passes BOINK_PRESS, and not again until
// they have parted. It is a hard one when they close faster than BOINK_HARD, in metres per second.
const BOINK_PRESS = 0.003, BOINK_HARD = 0.7;
// A jiggle is one bounce that the user caused: a mass moving faster than JIGGLE_SPEED has turned, so that it now goes
// against the way it went at its last turn. A mass that stays under JIGGLE_REST for JIGGLE_STILL seconds has come to
// rest and starts afresh. For JIGGLE_GAP seconds after a jiggle nothing counts, so the other masses belong to the same
// one. The next also needs a new push, a drag or the phone's pull changing by more than JIGGLE_PUSH, so the bounces
// that die out on their own count nothing.
const JIGGLE_SPEED = 0.2, JIGGLE_REST = 0.06, JIGGLE_STILL = 0.2, JIGGLE_GAP = 0.3, JIGGLE_PUSH = 2.5;
const COUNTED = ["pec_L", "pec_R", "belly", "under", "side_L", "side_R", "leg_L", "leg_R"];
// Each heavy mass has a softer tip: a lighter mass on a faster spring that rides on the main one. It sags further under
// a steady pull, goes further at the end of a swing and rings on after it. It feels TIP_GAIN of what moves the main mass
// and never pushes back. TIP_SWING leans it the way it has moved, in radians per metre.
const TIP_FREQ_HZ = 3.2, TIP_DAMPING = 0.14, TIP_GAIN = 0.72, TIP_TRAVEL = 0.017, TIP_SWING = 4;
const TIP_W = 2 * Math.PI * TIP_FREQ_HZ;
// Ho, ho, ho: when each one starts, in seconds, and how hard. A laugh kicks the belly up and out and shakes the rest.
export const LAUGH = [[0.02, 1], [0.36, 0.9], [0.70, 1.05], [1.12, 0.75]];
const LAUGH_KICK = { belly: [0, 0.62, 0.42], pec_L: [0.05, 0.36, 0.10], pec_R: [-0.05, 0.36, 0.10],
                     under: [0, 0.60, 0.36], side_L: [0.16, 0.24, 0.05], side_R: [-0.16, 0.24, 0.05],
                     leg_L: [0.05, 0.14, 0.05], leg_R: [-0.05, 0.14, 0.05],
                     head: [0, 0.10, -0.05], chin: [0, 0, 0.36], bobble: [0.22, 0.25, 0] };
const LAUGH_SECONDS = 1.9;
// He breathes: a slow swell of the chest and belly, in metres and as a share of their size.
const BREATH_HZ = 0.22, BREATH_RISE = 0.0022, BREATH_SWELL = 0.011;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// Input writes drive, the acceleration on every mass, and calls nudge for a drag.
export const drive = new THREE.Vector3();
export const springs = [];
export const mass = {};

const force = new THREE.Vector3(), apart = new THREE.Vector3(), offset = new THREE.Vector3(), lag = new THREE.Vector3();
const swing = new THREE.Quaternion(), back = new THREE.Quaternion(), euler = new THREE.Euler();
const driveAtJiggle = new THREE.Vector3(), shift = new THREE.Vector3();
let restGap = 0, press = 0, parted = true, sinceJiggle = JIGGLE_GAP, pushed = false, breath = 0, laughing = Infinity;
let heard = () => {}, felt = () => {}, amused = () => {};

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

export function attach(model) {
  for (const [name, type] of Object.entries(MASSES)) {
    const bone = model.getObjectByName(name);
    const world = bone.getWorldQuaternion(new THREE.Quaternion());
    // which of the bone's own axes points sideways, to squash along it
    const along = (axis) => new THREE.Vector3().setComponent(axis, 1).applyQuaternion(world);
    const side = [0, 1, 2].sort((p, q) => Math.abs(along(q).x) - Math.abs(along(p).x))[0];
    const tip = type.tip ? model.getObjectByName(type.tip) : null;
    const s = { name, type, bone, side, tip, restP: bone.position.clone(), restQ: bone.quaternion.clone(),
                toLocal: bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert(),
                centre: bone.getWorldPosition(new THREE.Vector3()), w: 2 * Math.PI * type.hz,
                x: new THREE.Vector3(), v: new THREE.Vector3(), y: new THREE.Vector3(), u: new THREE.Vector3(),
                heading: new THREE.Vector3(), pull: new THREE.Vector3(), slow: 0 };
    if (tip) Object.assign(s, { tipP: tip.position.clone(), tipQ: tip.quaternion.clone(), tipToLocal: world.clone().invert() });
    springs.push(s);
    mass[name] = s;
  }
  restGap = mass.pec_L.centre.distanceTo(mass.pec_R.centre);
}

// A finger moving one mass, or all of them when there is none: adds to its velocity, in metres per second.
export function nudge(spring, vx, vy, vz = 0) {
  for (const s of spring ? [spring] : springs) {
    const { gain } = s.type;
    s.v.x += vx * gain;
    s.v.y += vy * gain;
    s.v.z += vz * gain;
  }
  pushed = true;
}

// Starts a laugh, unless he is laughing already.
export function laugh() {
  if (laughing < LAUGH_SECONDS) return false;
  laughing = 0;
  pushed = true;
  amused();
  return true;
}

export function advance(dt) {
  const n = Math.max(1, Math.round(dt * SUBSTEP_HZ));
  for (let i = 0; i < n; i++) step(dt / n);
  if (!calm.matches) breath += dt;
  pose();
}

function step(dt) {
  if (laughing < LAUGH_SECONDS) {
    for (const [at, hard] of LAUGH) {
      if (at < laughing || at >= laughing + dt) continue;
      for (const [name, kick] of Object.entries(LAUGH_KICK)) mass[name].v.add(shift.fromArray(kick).multiplyScalar(hard));
    }
    laughing += dt;
  }
  const push = contact();
  if (press === 0) parted = true;
  else if (parted && press > BOINK_PRESS) {
    parted = false;
    const speed = Math.max(0, -closing());
    heard(speed > BOINK_HARD, speed);
  }
  for (const s of springs) s.pull.set(0, 0, 0);
  for (const [one, other, k] of TIES) {
    const a = mass[one], b = mass[other];
    shift.subVectors(b.x, a.x).multiplyScalar(k);
    a.pull.add(shift);
    b.pull.sub(shift);
  }
  for (const s of springs) {
    const { damping, travel, depth, pressIn } = s.type;
    force.copy(drive).add(s.pull);
    force.z *= depth;
    force.addScaledVector(s.x, -s.w * s.w * (1 + (s.x.length() / travel) ** 2)).addScaledVector(s.v, -2 * damping * s.w);
    if (s === mass.pec_L) force.addScaledVector(apart, push);
    else if (s === mass.pec_R) force.addScaledVector(apart, -push);
    force.y += shelf(s);
    if (s.tip) {
      // the tip, seen from the main mass: it lags behind whatever moves that mass apart from the drive
      lag.copy(drive);
      lag.z *= depth;
      lag.sub(force).multiplyScalar(TIP_GAIN);
      lag.addScaledVector(s.y, -TIP_W * TIP_W).addScaledVector(s.u, -2 * TIP_DAMPING * TIP_W);
      s.u.addScaledVector(lag, dt);
      s.y.addScaledVector(s.u, dt).clampLength(0, TIP_TRAVEL);
    }
    s.v.addScaledVector(force, dt);
    s.x.addScaledVector(s.v, dt);
    s.x.clampLength(0, OVERTRAVEL * travel);
    // the body is behind it: the mass can swing out freely but only press in a little
    if (s.x.z < -pressIn) {
      s.x.z = -pressIn;
      s.v.z = Math.max(s.v.z, 0);
    }
  }
  settle();
  jiggle(dt);
}

// The chest rests on the belly: past SHELF of closing, they push each other apart up and down.
function shelf(s) {
  const { belly, pec_L, pec_R } = mass;
  if (s === belly) return -shelf(pec_L) / 3 - shelf(pec_R) / 3;
  if (s !== pec_L && s !== pec_R) return 0;
  return SHELF_STIFFNESS * Math.max(0, belly.x.y - s.x.y - SHELF);
}

function jiggle(dt) {
  let turned = false;
  for (const name of COUNTED) {
    const s = mass[name], speed = s.v.length();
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
  sinceJiggle += dt;
  if (shift.copy(drive).sub(driveAtJiggle).lengthSq() > JIGGLE_PUSH * JIGGLE_PUSH) pushed = true;
  if (!turned || !pushed || sinceJiggle < JIGGLE_GAP) return;
  sinceJiggle = 0;
  pushed = false;
  driveAtJiggle.copy(drive);
  felt();
}

// Points apart from the right side to the left and returns the distance between them.
function separate() {
  const { pec_L: a, pec_R: b } = mass;
  const gap = apart.copy(a.centre).add(a.x).sub(b.centre).sub(b.x).length();
  apart.divideScalar(gap);
  return gap;
}

// How fast the gap between the two grows, along apart: negative while they close.
function closing() {
  return mass.pec_L.v.dot(apart) - mass.pec_R.v.dot(apart);
}

// Soft contact between the two sides. Past CONTACT_GAP, press is how far they overlap, and they push apart with a force
// that grows with it. Drag acts both ways while they touch, because padding absorbs the hit: without it they bounce off
// each other like rubber balls. The overlap is not a wall: pose() shows it as each side squashed.
function contact() {
  press = Math.max(0, restGap - CONTACT_GAP - separate());
  if (press === 0) return 0;
  return (CONTACT_STIFFNESS * press * (1 + (press / CONTACT_SOFT) ** 2) - CONTACT_DRAG * closing()) / 2;
}

// Behind the soft contact: padding only gives so much, so the overlap stops at CONTACT_MAX and they move together.
function settle() {
  const { pec_L: a, pec_R: b } = mass, limit = restGap - CONTACT_GAP - CONTACT_MAX, gap = separate();
  if (gap >= limit) return;
  a.x.addScaledVector(apart, (limit - gap) / 2);
  b.x.addScaledVector(apart, (gap - limit) / 2);
  const speed = closing();
  if (speed < 0) {
    a.v.addScaledVector(apart, -speed / 2);
    b.v.addScaledVector(apart, speed / 2);
  }
}

function pose() {
  // each side narrows by its share of the overlap, a little exaggerated so it reads, and keeps its volume by growing
  // forward and up
  const narrow = 1 - SQUASH * Math.min(press, CONTACT_MAX) / PEC_RADIUS, grow = 1 / Math.sqrt(narrow);
  const air = calm.matches ? 0 : 0.5 - 0.5 * Math.cos(2 * Math.PI * BREATH_HZ * breath);
  for (const s of springs) {
    const { slide, swing: gain, hangs } = s.type, chest = s.name.startsWith("pec"), heavy = Boolean(s.tip);
    offset.copy(s.x).multiplyScalar(slide);
    if (heavy) offset.z += air * BREATH_RISE;
    s.bone.position.copy(s.restP).add(offset.applyQuaternion(s.toLocal));
    lean(s.bone, s.x, gain, hangs, s.toLocal, s.restQ);
    if (heavy) {
      const swell = 1 + air * BREATH_SWELL * (chest ? 0.5 : 1);
      s.bone.scale.setScalar(swell * (chest ? grow : 1));
      if (chest) s.bone.scale.setComponent(s.side, swell * narrow);
      s.tip.position.copy(s.tipP).add(offset.copy(s.y).applyQuaternion(s.tipToLocal));
      lean(s.tip, s.y, TIP_SWING, false, s.tipToLocal, s.tipQ);
    }
  }
}

// Turns a bone the way it has moved, by gain radians per metre of travel, about the axes of the picture. A mass that
// faces the viewer turns to look where it goes; one that hangs swings its lower end there.
function lean(bone, travel, gain, hangs, toLocal, restQ) {
  if (hangs) euler.set(-travel.z * gain, 0, travel.x * gain);
  else euler.set(-travel.y * gain, travel.x * gain, 0);
  swing.setFromEuler(euler);
  bone.quaternion.copy(toLocal).multiply(swing).multiply(back.copy(toLocal).invert()).multiply(restQ);
}
