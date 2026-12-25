// The piercings: a gold ring through each nipple and a sleigh bell on each ring. Ring and bell are the two links of a
// pendulum: the ring turns about the line of the piercing and lies on the chest, the bell's loop slides round the ring's
// wire, the bell swings from it, and a loose pellet inside rings the bell when it hits the wall. All of it hangs from the
// skin as it is drawn at that moment and rests on it.
//
// The shapes come from model/mooboink/metal.py by way of the model file as two meshes at rest, `rings` and `bells`. Every
// point knows which thing it belongs to (_item) and every thing the point it turns about (pivots). Each thing gets a bone
// of its own here, so the two meshes keep the materials they were given and are still drawn in one go each.
import * as THREE from "../vendor/three/build/three.module.js";
import { frame, speed } from "./clock.js";
import { sensor } from "./input.js";
import { drive, isStanding, strikers } from "./physics.js";
import { SkinPlane, SkinPoints, SkinSheet } from "./skinpoints.js";
import { extra, winds } from "./world.js";

const GRAVITY = 9.81, STEP_HZ = 300, MOST_PULL = 80;
// In slow motion a frame is shorter than a step. Then the steps are this long and the picture shows what lies between them.
const SLOW_STEP = 1 / 240;
// How much of the wind that a hair feels a bell does.
const CATCHES_WIND = 0.35;
// Ring, bell and skin are put right one after another, again and again, until nothing moves farther than this, metres.
const MOST_ROUNDS = 12, NEAR_ENOUGH = 0.0002;
// Metres, as in metal.py: how thick the bell is, the ring at its foot where bead and loop are, and its bare wire; how far
// the pellet can go from the middle of the bell; the hair that keeps them off the skin. Then how far round the hole the
// nipple is looked for, how much of it counts as its top, and how far it reaches along the skin.
const BELL = 0.0086, FOOT = 0.0024, WIRE = 0.0009, ROOM = 0.00575, HAIR = 0.0008, NIPPLE_NEAR = 0.0085, NIPPLE_TOP = 0.0015, BUMP = 0.0085;
// Where the top of the belly is looked for: how far to either side of the hole, below it from here to there, and behind it.
const BELLY_WIDE = 0.03, BELLY_FROM = 0.03, BELLY_TO = 0.12, BELLY_DEEP = 0.1;
// What the ring weighs where the bell hangs and what the bell weighs, grams.
const RING_WEIGHT = 1.2, BELL_WEIGHT = 2.4;
// The share of their speed that they lose in a second: the ring in the skin, the bell on the wire. Then the grip of the
// chest on what slides over it, how much the pellet bounces, and the softest strike that rings, in metres per second.
const RING_DRAG = 5.0, BELL_DRAG = 1.2, GRIP = 0.4, BOUNCE = 0.62, ROLLING = 4, SOFTEST = 0.07;
// The loop can go this far round the ring from its foot, and pushes the bead along when it comes nearer than BEAD_GAP.
// The bead sits BEAD_AT from the foot and slides back down when it is let go. Radians, and radians per second.
const ROUND_MOST = 2.0, BEAD_AT = 0.384, BEAD_GAP = 0.375, BEAD_FALL = 2.2;
// The bell also turns on its loop: how strongly that brings it back, how fast it dies out, and how a strike starts it.
const TWIST_PULL = 95, TWIST_DRAG = 3.0, TWIST_KICK = 8, TWIST_MOST = 0.85;

const vector = () => new THREE.Vector3();
const hangers = [], pull = vector(), hole = vector(), line = vector(), shift = vector(), way = vector(), centre = vector();
const loopWas = vector(), bellWas = vector(), hangs = vector(), tip = vector(), probe = vector();
const axisX = vector(), axisY = vector(), axisZ = vector(), basis = new THREE.Matrix4(), turn = new THREE.Quaternion();
const FORWARD = new THREE.Vector3(0, 0, 1), UPWARD = new THREE.Vector3(0, 1, 0);
let heard = () => {}, slowed = false, waited = 0;
const gust = vector();

// fn(speed, side) is called when a bell rings: how fast the pellet hit it, in metres per second, and which bell it was, 1
// for his left and -1 for his right.
export function jingle(fn) {
  heard = fn;
}

// How a thing is turned that hangs along `down`, with its own x axis as near to `along` as that allows.
function hung(down, along, out) {
  axisY.copy(down).normalize().negate();
  axisX.copy(along).addScaledVector(axisY, -along.dot(axisY)).normalize();
  axisZ.crossVectors(axisX, axisY);
  return out.setFromRotationMatrix(basis.makeBasis(axisX, axisY, axisZ));
}

// How ring, bell and pellet hang from a piercing, as the picture needs it: where the loop, the bell and the pellet are from
// the hole, the way down the ring and the line it turns about, how far the bead has slid and how the bell has turned on its
// loop. SEEN_NUMBERS numbers in a list.
export const SEEN_NUMBERS = 17;
function see(h, to) {
  way.subVectors(h.loop, hole).toArray(to, 0);
  way.subVectors(h.bell, hole).toArray(to, 3);
  way.addVectors(h.bell, h.pellet).sub(hole).toArray(to, 6);
  h.down.toArray(to, 9);
  line.toArray(to, 12);
  to[15] = h.bead;
  to[16] = h.twist;
}

// Gives every thing in a mesh a bone that turns it about its pivot, starting from the way it hangs at rest.
function loosen(mesh, rests) {
  const { geometry } = mesh, item = geometry.getAttribute("_item"), { count } = item;
  const joints = new Uint16Array(count * 4), shares = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    joints[4 * i] = item.getX(i);
    shares[4 * i] = 1;
  }
  geometry.setAttribute("skinIndex", new THREE.BufferAttribute(joints, 4));
  geometry.setAttribute("skinWeight", new THREE.BufferAttribute(shares, 4));
  // a stiff thing has no slopes: nothing in it is stretched
  for (const name of Object.keys(geometry.attributes)) {
    if (name.startsWith("_slope")) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  }
  const bones = rests.map(({ at, quaternion }) => {
    const bone = new THREE.Bone();
    bone.position.copy(at);
    bone.quaternion.copy(quaternion);
    bone.updateMatrixWorld(true);
    return bone;
  });
  mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  return bones;
}

// Takes the rings and bells over from the model and returns what has to be in the scene for them to move.
export function trinkets(model, { parts }) {
  const { body, rings, bells } = parts, group = new THREE.Group();
  if (!body || !rings || !bells) return group;
  const holes = rings.userData.pivots.map((p) => vector().fromArray(p)), [left, right, ...middles] = bells.userData.pivots.map((p) => vector().fromArray(p));
  const loops = [left, right], ringRests = [], bellRests = [], pelletRests = [];
  for (const side of [0, 1]) {
    const at = holes[side], hang = vector().subVectors(loops[side], at), swing = vector().subVectors(middles[side], loops[side]);
    const out = outOf(body, at), top = topOf(body, at, out);
    const h = { side, radius: hang.length() / 2, reach: swing.length(), hole: at.clone(), holeWas: at.clone(), line: vector(), lineWas: vector(),
                out, nipple: top.far, stands: vector(), stood: 0, stretched: 0, speed: vector(), loop: loops[side].clone(), bell: middles[side].clone(), loopSpeed: vector(),
                bellSpeed: vector(), down: hang.clone().normalize(), round: 0, bead: 0, twist: 0, spin: 0,
                pellet: swing.clone().setLength(ROOM), roll: vector(),
                last: new Float64Array(SEEN_NUMBERS), next: new Float64Array(SEEN_NUMBERS), shown: new Float64Array(SEEN_NUMBERS) };
    h.anchor = anchorOf(rings, body, side, at, h.radius, top.vertices);
    h.stood = h.anchor.get(3, way).distanceTo(at);
    h.anchor.get(1, h.line).sub(h.anchor.get(2, way)).normalize();
    h.chest = new SkinSheet(body, at, h.line, h.out, BUMP);
    h.belly = bellyUnder(body, at);
    ringRests.push({ at, quaternion: hung(hang, h.line, new THREE.Quaternion()) });
    bellRests.push({ at: loops[side], quaternion: hung(swing, h.line, new THREE.Quaternion()) });
    pelletRests.push({ at: middles[side].clone().add(h.pellet), quaternion: new THREE.Quaternion() });
    hangers.push(h);
  }
  loosen(rings, ringRests).forEach((bone, side) => { hangers[side].ringBone = bone; });
  loosen(bells, [...bellRests, ...pelletRests]).forEach((bone, k) => { hangers[k % 2][k < 2 ? "bellBone" : "pelletBone"] = bone; });
  for (const h of hangers) group.add(h.ringBone, h.bellBone, h.pelletBone);
  swing(0);
  return group;
}

// The top of the belly under a piercing, just below the fold of the chest, where the skin faces up again: when the belly
// flies up it takes the bell along. Null if this body has no such place.
function bellyUnder(body, at) {
  const { position, normal } = body.geometry.attributes, top = [], out = vector();
  for (let i = 0; i < position.count; i++) {
    way.fromBufferAttribute(position, i).sub(at);
    if (normal.getY(i) < 0.2 || Math.abs(way.x) > BELLY_WIDE || way.y > -BELLY_FROM || way.y < -BELLY_TO || way.z < -BELLY_DEEP) continue;
    top.push({ i, x: way.x, y: way.y });
    out.add(way.fromBufferAttribute(normal, i));
  }
  const half = top.reduce((sum, { y }) => sum + y, 0) / top.length, low = top.filter(({ y }) => y < half);
  const patches = [top.filter(({ y }) => y >= half), low.filter(({ x }) => x > 0), low.filter(({ x }) => x <= 0)];
  if (patches.some((patch) => !patch.length)) return null;
  return new SkinPlane(body, patches.map((patch) => patch.map(({ i }) => i)), out.normalize());
}

// The way out of the chest round a piercing: the mean of the skin's normals.
function outOf(body, at) {
  const { position, normal } = body.geometry.attributes, sum = vector();
  for (let i = 0; i < position.count; i++) {
    if (way.fromBufferAttribute(position, i).distanceTo(at) < 0.016) sum.add(way.fromBufferAttribute(normal, i));
  }
  return sum.normalize();
}

// The vertices of the skin that make up the top of the nipple, and how far from the hole the last of them is.
function topOf(body, at, out) {
  const { position } = body.geometry.attributes, far = new Float32Array(position.count);
  let nearest = Infinity, highest = -Infinity;
  for (let i = 0; i < far.length; i++) {
    far[i] = way.fromBufferAttribute(position, i).distanceTo(at);
    nearest = Math.min(nearest, far[i]);
  }
  const near = [], reach = Math.max(NIPPLE_NEAR, nearest), high = (i) => way.fromBufferAttribute(position, i).sub(at).dot(out);
  far.forEach((d, i) => { if (d <= reach) near.push(i); });
  for (const i of near) highest = Math.max(highest, high(i));
  const vertices = near.filter((i) => high(i) > highest - NIPPLE_TOP);
  return { vertices, far: Math.max(...vertices.map((i) => far[i])) };
}

// Four points of the skin at a piercing: the hole's middle, a little to his left and to his right along it, and the middle
// of the nipple's top. The ring's own points at the hole know how the skin at their place moves.
function anchorOf(rings, body, side, at, radius, top) {
  const { position } = rings.geometry.attributes, item = rings.geometry.getAttribute("_item"), some = [[], [], []];
  for (let i = 0; i < position.count; i++) {
    if (item.getX(i) !== side || way.fromBufferAttribute(position, i).distanceTo(at) > 0.55 * radius) continue;
    const x = way.x - at.x;
    if (Math.abs(x) < 0.15 * radius) some[0].push(i);
    else if (Math.abs(x) > 0.3 * radius) some[x > 0 ? 1 : 2].push(i);
  }
  const points = new SkinPoints(body.skeleton, 4);
  some.forEach((vertices, k) => vertices.forEach((i) => points.add(k, rings.geometry, i, 1 / vertices.length)));
  at.toArray(points.rest, 0);
  for (const i of top) points.add(3, body.geometry, i, 1 / top.length);
  return points.pack();
}

// fn(side, when, seen) is called after every step of a bell, for whoever keeps a record: side 0 is his left, when goes by
// clock.js, and seen is the list that see() fills. Null for nobody.
let watcher = null;
export function onSwing(fn) {
  watcher = fn;
}

// A blow from outside, metres per second.
strikers.bell = (side, go) => {
  const h = hangers[side > 0 ? 0 : 1];
  h?.bellSpeed.add(go);
};

// Finds where the skin at a piercing is now.
function find(h) {
  h.holeWas.copy(h.hole);
  h.lineWas.copy(h.line);
  h.anchor.follow();
  h.anchor.get(0, h.hole);
  h.anchor.get(1, h.line).sub(h.anchor.get(2, way)).normalize();
}

// Hangs them from the skin as it is shown now the way a record says, a list for each side.
export function showHanging(lists) {
  hangers.forEach((h, side) => {
    find(h);
    place(h, lists[side]);
  });
}

// Lets them go on hanging from there, at rest.
export function letHang(lists) {
  hangers.forEach((h, side) => {
    const from = lists[side];
    h.holeWas.copy(h.hole);
    h.lineWas.copy(h.line);
    h.loop.fromArray(from, 0).add(h.hole);
    h.bell.fromArray(from, 3).add(h.hole);
    h.pellet.fromArray(from, 6).add(h.hole).sub(h.bell);
    h.down.fromArray(from, 9);
    [h.bead, h.twist, h.spin] = [from[15], from[16], 0];
    for (const v of [h.loopSpeed, h.bellSpeed, h.roll]) v.set(0, 0, 0);
    for (const list of [h.last, h.next, h.shown]) list.set(from);
  });
}

export function swing(dt) {
  if (isStanding()) return;
  const slow = speed() < 1;
  if (slow !== slowed) {
    slowed = slow;
    waited = 0;
    for (const h of hangers) for (const list of [h.last, h.next]) list.set(h.shown);
  }
  const steps = slow ? Math.floor((waited + dt) / SLOW_STEP) : Math.ceil(dt * STEP_HZ), long = slow ? SLOW_STEP : dt / steps;
  const left = waited + dt - steps * SLOW_STEP;
  for (const h of hangers) {
    find(h);
    h.chest.follow();
    h.belly?.follow();
    h.chest.outside(h.hole, "hole");
    h.out.copy(h.chest.normal);
    const high = h.anchor.get(3, h.stands).sub(h.hole).length();
    h.stands.divideScalar(high || 1);
    h.stretched = Math.max(0, high - h.stood);
    let strike = 0;
    if (dt > 0) {
      // the sensor's reading holds both gravity and the phone's own movement
      if (sensor.good) pull.copy(sensor.felt).negate();
      else pull.copy(drive).setY(drive.y - GRAVITY);
      pull.add(extra);
      if (winds.size) {
        gust.set(0, 0, 0);
        for (const blow of winds) blow(h.hole.x, h.hole.y, h.hole.z, gust, frame.to);
        pull.addScaledVector(gust, CATCHES_WIND);
      }
      pull.clampLength(0, MOST_PULL);
      h.speed.subVectors(h.hole, h.holeWas).divideScalar(dt);
      for (let i = 1; i <= steps; i++) {
        const part = slow ? (i * SLOW_STEP - waited) / dt : i / steps;
        strike = Math.max(strike, step(h, long, part));
        if (!slow && !watcher) continue;
        [h.last, h.next] = [h.next, h.last];
        see(h, h.next);
        watcher?.(h.side, frame.from + part * (frame.to - frame.from), h.next);
      }
    }
    if (strike > SOFTEST) {
      h.spin += TWIST_KICK * strike * Math.sign(h.pellet.x * h.pellet.z || 1);
      heard(strike, h.side ? -1 : 1);
    }
    if (slow) h.last.forEach((v, k) => { h.shown[k] = v + left / SLOW_STEP * (h.next[k] - v); });
    else {
      hole.copy(h.hole);
      line.copy(h.line);
      see(h, h.shown);
    }
    place(h, h.shown);
  }
  waited = slow ? left : 0;
}

// Moves a ring and its bell on by t seconds, `part` of the way through the frame. Returns how hard the pellet struck.
function step(h, t, part) {
  const { loop, bell, loopSpeed, bellSpeed, chest, belly } = h;
  hole.lerpVectors(h.holeWas, h.hole, part);
  line.lerpVectors(h.lineWas, h.line, part).normalize();
  // the chest is known as it is at the end of the frame; until then it is this far behind
  shift.subVectors(h.hole, hole);
  belly?.between(part);
  loopWas.copy(loop);
  bellWas.copy(bell);
  loop.addScaledVector(loopSpeed.addScaledVector(pull, t), t);
  bell.addScaledVector(bellSpeed.addScaledVector(pull, t), t);
  let pressed = 0, off = Infinity;
  for (let round = 0; round < MOST_ROUNDS && off > NEAR_ENOUGH; round++) {
    onRing(h);
    way.subVectors(bell, loop);
    const far = way.length(), share = (far - h.reach) / far / (1 / RING_WEIGHT + 1 / BELL_WEIGHT);
    loop.addScaledVector(way, share / RING_WEIGHT);
    bell.addScaledVector(way, -share / BELL_WEIGHT);
    hangs.copy(bell);
    if (belly) pressed += lift(belly, bell, BELL + HAIR, bell);
    pressed += lift(chest, bell, BELL + HAIR, probe.copy(bell).add(shift), "bell");
    lift(chest, loop, FOOT + HAIR, probe.copy(loop).add(shift), "loop");
    // the bell cannot go through the nipple either, however far that is stretched
    way.subVectors(bell, hole);
    tip.copy(hole).addScaledVector(h.stands, THREE.MathUtils.clamp(way.dot(h.stands), 0, h.stretched));
    way.subVectors(bell, tip);
    if (way.length() < BELL + h.nipple) bell.copy(tip).add(way.setLength(BELL + h.nipple));
    off = Math.max(Math.abs(far - h.reach), hangs.distanceTo(bell));
  }
  onRing(h);
  // whatever pushes it, the bell stays on its ring
  way.subVectors(bell, loop).setLength(h.reach);
  bell.copy(loop).add(way);
  loopSpeed.subVectors(loop, loopWas).divideScalar(t);
  bellSpeed.subVectors(bell, bellWas).divideScalar(t);
  loopSpeed.lerp(h.speed, 1 - Math.exp(-RING_DRAG * t));
  bellSpeed.lerp(loopSpeed, 1 - Math.exp(-BELL_DRAG * t));
  if (pressed > 0) {
    // what slides over the chest is held back, the more the harder it is pressed on
    way.subVectors(bellSpeed, h.speed);
    way.addScaledVector(h.out, -way.dot(h.out));
    bellSpeed.addScaledVector(way, -Math.min(1, GRIP * pressed / t / Math.max(way.length(), 1e-6)));
  }
  h.spin += (-TWIST_PULL * h.twist - TWIST_DRAG * h.spin) * t;
  h.twist = THREE.MathUtils.clamp(h.twist + h.spin * t, -TWIST_MOST, TWIST_MOST);
  h.bead = Math.max(h.bead - BEAD_FALL * t, h.round + BEAD_GAP - BEAD_AT);
  return rattle(h, t);
}

// Moves a point out of a piece of skin until it is `room` from it. `seen` is where the point is as that skin sees it.
// Returns how far that was.
function lift(skin, point, room, seen, name) {
  const deep = room - skin.outside(seen, name);
  if (deep <= 0) return 0;
  point.addScaledVector(skin.normal, deep);
  return deep;
}

// Keeps the loop on the ring's wire. The ring hangs square to the hole's line, so where the loop is says how it hangs:
// h.down is the way from the hole to the ring's foot, h.round how far round from the foot the loop is.
function onRing(h) {
  const { loop, down, radius, chest } = h;
  way.subVectors(loop, hole);
  const along = way.dot(line);
  way.addScaledVector(line, -along);
  const deep = way.length();
  if (deep > 1e-5) down.copy(way).divideScalar(deep);
  else down.addScaledVector(line, -down.dot(line)).normalize();
  // the sides of the ring keep off the chest too
  for (const side of [-1, 1]) {
    probe.copy(hole).addScaledVector(down, radius).addScaledVector(line, side * radius).add(shift);
    const into = WIRE - chest.outside(probe, side);
    if (into > 0) down.addScaledVector(chest.normal, into / radius).addScaledVector(line, -down.dot(line)).normalize();
  }
  h.round = THREE.MathUtils.clamp(Math.atan2(along, deep - radius), -ROUND_MOST, ROUND_MOST);
  centre.copy(hole).addScaledVector(down, radius);
  loop.copy(centre).addScaledVector(line, radius * Math.sin(h.round)).addScaledVector(down, radius * Math.cos(h.round));
}

// Moves the pellet inside the bell. h.pellet is where it is from the bell's middle, h.roll its speed.
function rattle(h, t) {
  const { pellet, roll, bellSpeed } = h;
  roll.addScaledVector(pull, t);
  way.subVectors(roll, bellSpeed);
  pellet.addScaledVector(way, t);
  if (pellet.length() < ROOM) return 0;
  way.copy(pellet).normalize();
  pellet.copy(way).multiplyScalar(ROOM);
  const hit = roll.dot(way) - bellSpeed.dot(way);
  if (hit <= 0) return 0;
  roll.addScaledVector(way, -(1 + BOUNCE) * hit);
  // it is dragged along by the wall it rolls on
  roll.lerp(bellSpeed, 1 - Math.exp(-ROLLING * t));
  return hit;
}

// Puts ring, bell and pellet where a list of see() has them, from where the hole is now.
function place(h, from) {
  const { ringBone, bellBone, pelletBone, radius, hole: at } = h;
  hangs.fromArray(from, 9);
  line.fromArray(from, 12);
  hung(hangs, line, ringBone.quaternion).multiply(turn.setFromAxisAngle(FORWARD, from[15]));
  // sliding through the skin turns the ring about its own middle, not about the hole
  centre.set(0, radius, 0).applyQuaternion(ringBone.quaternion);
  ringBone.position.copy(at).addScaledVector(hangs, radius).add(centre);
  bellBone.position.fromArray(from, 0).add(at);
  hung(way.fromArray(from, 3).add(at).sub(bellBone.position), line, bellBone.quaternion).multiply(turn.setFromAxisAngle(UPWARD, from[16]));
  pelletBone.position.fromArray(from, 6).add(at);
}
