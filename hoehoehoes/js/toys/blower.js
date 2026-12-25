// The leaf blower: an old red machine that follows the pointer and blows at him for as long as a finger, the button or a key
// is held. The longer, the harder. It has to be pulled to life first, it labours when it has to work, and it carries leaves.
//
// This file is the hands that hold it, the engine and the wind. What it looks like is in blower/machine.js, how he takes it in
// blower/act.js, leaves, snow and smoke in blower/bits.js, what is heard in blower/noise.js, what is under his hat in
// barehead.js.
import * as THREE from "../../vendor/three/build/three.module.js";
import { frame } from "../clock.js";
import { offerSound } from "../hud.js";
import { borrowHands } from "../input.js";
import { addFront } from "../layers.js";
import { mass, strike } from "../physics.js";
import { pose } from "../poses.js";
import { snowNow } from "../snow.js";
import { channel, play } from "../sound.js";
import { camera, quality, shading } from "../stage.js";
import { wind } from "../world.js";
import { bareHead } from "./barehead.js";
import { Act } from "./blower/act.js";
import { makeLeaves, makeSmoke, makeSpecks } from "./blower/bits.js";
import { buildMachine } from "./blower/machine.js";
import { Noise } from "./blower/noise.js";
import { caption, dock, holdButton } from "./tray.js";

const BY = "blower", TAU = 2 * Math.PI;
const { abs, exp, floor, max, min, random, sin, sqrt } = Math;
const clamp = (x, low = 0, high = 1) => min(high, max(low, x));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (low, high, x) => {
  const t = clamp((x - low) / (high - low));
  return t * t * (3 - 2 * t);
};
const about = (spread) => spread * (2 * random() - 1);
const vector = () => new THREE.Vector3();
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// What he says when it is over and he stands there again as if nothing had happened.
const REMARKS = ["Merci. I had just combed it.", "Oh là là. A light breeze.", "My neighbour does this. Sundays, seven o'clock.", "The hat lives there now.", "And the gutters, s'il vous plaît?",
                 "Fine, gusting to ridiculous.", "You missed a leaf.", "Not a leaf on me. Again?"];

// ---- where he is: how far out the front of him comes at each place, metres, so that the jet knows where it meets him

const CELL = 0.025, WIDE = 56, TALL = 76, LEFT = -0.7, LOW = -1.1, BESIDE = 0.08;
// The beard is hair, not mesh: about where its middle is, how far it goes to the side and up and down, and how far out it comes.
const BEARD = { y: 0.165, wide: 0.115, tall: 0.165, from: 0.10, to: 0.19 };
let front = null;

function survey(parts) {
  front = new Float32Array(WIDE * TALL).fill(BESIDE);
  for (const mesh of [parts.body, parts.hat, parts.trim_core]) {
    const at = mesh?.geometry.attributes.position;
    for (let i = 0; i < (at?.count ?? 0); i++) {
      const cell = floor((at.getX(i) - LEFT) / CELL) + WIDE * floor((at.getY(i) - LOW) / CELL);
      if (at.getZ(i) > (front[cell] ?? Infinity)) front[cell] = at.getZ(i);
    }
  }
  for (let i = 0; i < front.length; i++) {
    const x = LEFT + (i % WIDE + 0.5) * CELL, y = LOW + (floor(i / WIDE) + 0.5) * CELL, off = (x / BEARD.wide) ** 2 + ((y - BEARD.y) / BEARD.tall) ** 2;
    if (off < 1) front[i] = max(front[i], mix(BEARD.from, BEARD.to, sqrt(1 - off)));
  }
  // what is next to him slopes down to his side, so that the machine never jumps
  for (let round = 0; round < 4; round++) {
    const was = front.slice();
    for (let i = WIDE + 1; i < front.length - WIDE - 1; i++) front[i] = (was[i] * 2 + was[i - 1] + was[i + 1] + was[i - WIDE] + was[i + WIDE]) / 6;
  }
}

function frontAt(x, y) {
  const u = clamp((x - LEFT) / CELL - 0.5, 0, WIDE - 1.001), v = clamp((y - LOW) / CELL - 0.5, 0, TALL - 1.001), i = floor(u), j = floor(v), at = i + WIDE * j;
  return mix(mix(front[at], front[at + 1], u - i), mix(front[at + WIDE], front[at + WIDE + 1], u - i), v - j);
}

// ---- how it is held: the mouth of the tube runs ahead to where one points, and the heavy end comes after

// How far from him the tube ends, metres; how far above a finger it points, pixels; from how far over it blows from his other
// side; and how far to the side the heavy end stays at least, so that it is never in front of him.
const GAP = 0.15, FINGER_PX = 58, SWAP = 0.13, ASIDE = 0.27;
const caster = new THREE.Raycaster(), pointed = new THREE.Vector2(), turned = new THREE.Quaternion(), roll = new THREE.Quaternion(), basis = new THREE.Matrix4();
const X = vector(), Y = vector(), Z = vector(), goal = vector(), spot = vector(), hit = vector(), FORWARD = new THREE.Vector3(1, 0, 0);
const spring = () => ({ at: vector(), v: vector(), goal: vector() });
const mouth = spring(), heavy = spring();
// where the visitor points, in pixels
const aim = { x: 0, y: 0, known: false };
// it: all that is there only while the toy is on
let it = null, asked = 0;

function follow(one, hz, loss, dt) {
  const w = TAU * hz, n = Math.ceil(dt / 0.006), h = dt / n;
  for (let i = 0; i < n; i++) {
    one.v.addScaledVector(X.subVectors(one.goal, one.at), w * w * h).multiplyScalar(exp(-2 * loss * w * h));
    one.at.addScaledVector(one.v, h);
  }
}

// Where a ray from the eye is at a depth, u and v from -1 to 1 over the window.
function rayAt(u, v, z, out) {
  caster.setFromCamera(pointed.set(u, v), camera);
  const { origin, direction } = caster.ray;
  return out.copy(origin).addScaledVector(direction, (z - origin.z) / direction.z);
}

// The place on him, or beside him, that a pixel of the window shows.
function placeUnder(x, y, out) {
  const u = 2 * x / innerWidth - 1, v = 1 - 2 * y / innerHeight;
  let z = 0.2;
  for (let i = 0; i < 6; i++) {
    rayAt(u, v, z, out);
    z += 0.7 * (frontAt(out.x, out.y) - z);
  }
  return out;
}

// Where both ends of it ought to be to blow at `goal` from the side it is on, so far under the window's edge.
function place(low, sunk) {
  const { machine, engine, side } = it, z = min(0.60, goal.z + 0.42), left = rayAt(-1, 0, z, spot).x, right = rayAt(1, 0, z, spot).x, wide = ease(0.55, 0.95, (right - left) / 2);
  // aimed low it comes in level, from beside the picture, or its tube would stand up in front of his shorts
  const under = ease(0.12, -0.18, goal.y), out = 0.35 * under * (1 - wide);
  // until it runs it stands farther into a narrow window, so that both pulls at its cord are to be seen
  const near = engine.on ? 0 : 0.18 * (1 - wide) + out * (1 - under);
  const x = clamp(goal.x - side * mix(mix(0.30, 0.62, under), 0.58, wide), left + 0.12 - out + near, right - 0.12 + out - near), y = max(goal.y - mix(mix(0.50, 0.15, under), 0.36, wide), low + 0.13);
  heavy.goal.set(side * min(side * x, -ASIDE), min(y, goal.y - 0.04), z);
  X.subVectors(goal, heavy.goal).normalize();
  mouth.goal.copy(goal).addScaledVector(X, -GAP - engine.kick);
  heavy.goal.copy(mouth.goal).addScaledVector(X, -machine.mouth.x);
  heavy.goal.y += 0.6 * engine.kick;
  if (!sunk) return;
  for (const one of [mouth, heavy]) one.goal.add(spot.set(-0.35 * side * sunk, (low - 0.25 - mouth.goal.y) * sunk, 0));
}

function hold(dt) {
  const { machine, engine } = it;
  if (aim.known) placeUnder(aim.x, aim.y, goal);
  else goal.set(-0.03, 0.02, frontAt(-0.03, 0.02));
  // never straight at his shorts, but past them
  if (goal.y < -0.33 && goal.y > -0.72 && abs(goal.x) < 0.20) goal.x = 0.20 * (goal.x < 0 || goal.x === 0 && it.side > 0 ? -1 : 1);
  // to change sides it goes down out of the picture and comes up again over there
  const low = rayAt(0, -1, 0.5, spot).y, leaves = it.side * goal.x > SWAP;
  place(low, leaves ? 1 : 0);
  if (leaves && mouth.at.y < low - 0.03) {
    it.side = -it.side;
    rise(low);
  }
  const was = heavy.v.x;
  follow(mouth, 3.0, 0.62, dt);
  follow(heavy, 2.1, 0.55, dt);
  X.subVectors(mouth.at, heavy.at).normalize();
  Y.set(0, 1, 0).addScaledVector(X, -X.y).normalize();
  Z.crossVectors(X, Y);
  turned.setFromRotationMatrix(basis.makeBasis(X, Y, Z)).multiply(roll.setFromAxisAngle(FORWARD, 0.24 * it.side - 0.10 * clamp(heavy.v.x, -1.5, 1.5) + it.jerk.at));
  const { whole } = machine, shake = calm.matches ? 0 : engine.shake;
  whole.quaternion.copy(turned);
  whole.position.copy(mouth.at).sub(spot.copy(machine.mouth).applyQuaternion(turned));
  // it shakes in the hands, the more the harder it works
  whole.position.x += shake * about(0.0005);
  whole.position.y += shake * about(0.0009);
  whole.rotateZ(shake * about(0.0022));
  meet();
  slosh((heavy.v.x - was) / dt, dt);
}

// It waits under the window's edge, and then up it comes.
function rise(low = rayAt(0, -1, 0.5, spot).y) {
  place(low, 1);
  for (const one of [mouth, heavy]) {
    one.at.copy(one.goal);
    one.v.set(0, 0, 0);
  }
  place(low, 0);
}

// Where the jet meets him, and how much of it: next to him it goes by.
function meet() {
  let far = GAP;
  for (let i = 0; i < 6; i++) {
    hit.copy(mouth.at).addScaledVector(X, far);
    far = clamp(far + 0.7 * (frontAt(hit.x, hit.y) - hit.z) / min(X.z, -0.25), 0.04, 0.6);
  }
  it.struck = ease(0.075, 0.145, frontAt(hit.x, hit.y));
}

// The fuel in the tank swings to and fro when it is moved.
function slosh(pull, dt) {
  const { fuel, machine } = it, h = min(dt, 0.03);
  fuel.v += (-230 * fuel.at - 3.4 * fuel.v - 14 * clamp(pull, -12, 12)) * h;
  fuel.at = clamp(fuel.at + fuel.v * h, -0.5, 0.5);
  Y.set(fuel.at, 1, 0).normalize();
  spot.copy(machine.tank).applyQuaternion(turned).add(machine.whole.position);
  machine.fuel(Y, spot.dot(Y));
}

// ---- the engine: 0 stands still, IDLES ticks over, 1 screams

const IDLES = 0.2;

function run(dt) {
  const { engine, machine, act } = it, { held } = engine;
  engine.since += dt;
  engine.choked -= dt;
  const chokes = engine.choked > 0, blows = held && engine.on && !chokes;
  // a throttle that is torn open drowns it for a moment before it climbs; a hat that holds on slows it down
  const drowned = blows && engine.since < 0.17, strain = act.hold > 0.05 ? 0.17 * ease(0.05, 1, act.hold) : 0;
  const to = !engine.on ? 0 : chokes ? 0.07 : drowned ? 0.12 : blows ? 1 - strain + (act.aloft ? 0.08 : 0) : IDLES;
  const seconds = !engine.on ? 0.30 : chokes ? 0.13 : drowned ? 0.09 : !blows ? 0.38 : to < engine.speed ? 0.12 : act.aloft ? 0.10 : 0.72;
  engine.speed += (to - engine.speed) * (1 - exp(-dt / seconds));
  engine.blow = blows || engine.speed > IDLES ? clamp((engine.speed - IDLES) / (1 - IDLES)) ** 1.55 : 0;
  engine.load = blows ? clamp(0.35 * it.struck + 0.75 * act.hold + (engine.since < 0.9 ? 0.5 : 0)) : 0;
  engine.shake = engine.on ? (chokes ? 3.4 : 1.3) + 1.7 * engine.blow + 2.2 * act.hold : 0;
  engine.kick += ((blows && !drowned ? 0.012 + 0.030 * engine.blow : 0) - engine.kick) * (1 - exp(-dt / 0.09));
  engine.angle += dt * min(engine.speed * 260, 24);
  machine.fan.rotation.z = -engine.angle;
  machine.blur(ease(0.03, 0.16, engine.speed));
  machine.trigger.rotation.z += ((held ? 0.16 : 0) - machine.trigger.rotation.z) * min(1, dt * 30);
}

// Somebody pulls the cord: out it comes in CORD_S seconds and back it goes, and the whole machine is yanked about.
const CORD_S = 0.17;
function pull(catches) {
  it.cord = { since: 0, back: catches ? 0.26 : 0.42 };
  it.noise.once("blower_pull", { take: catches ? 1 : 0, gain: 0.75, pan: it.pan });
  heavy.v.x += 0.35 * it.side;
  heavy.v.y += 1.0;
  mouth.v.y -= 0.6;
  it.jerk.v += 3 * it.side;
  it.act.glance(catches ? 0.6 : 1.4);
}

function cordRuns(dt) {
  const { cord, jerk, machine } = it, h = min(dt, 0.03);
  jerk.v += (-300 * jerk.at - 14 * jerk.v) * h;
  jerk.at += jerk.v * h;
  if (!cord) return;
  cord.since += dt;
  const { since, back } = cord;
  machine.pull(since < CORD_S ? ease(0, CORD_S, since) : 1 - ease(CORD_S + 0.05, CORD_S + back, since));
  if (since > CORD_S + back) it.cord = null;
}

function smokes(many, hard) {
  const { machine, smoke } = it;
  for (let i = 0; i < many; i++) {
    spot.copy(machine.exhaust).applyQuaternion(turned).add(machine.whole.position);
    smoke.puff(spot, Z.set(-0.3 * it.side + about(0.35), 0.15 + 0.3 * random(), about(0.25)).multiplyScalar(hard), 0.024 + 0.018 * random(), 0.40);
  }
}

// It fires, and there it is.
function catches() {
  const { engine, act, noise } = it;
  if (engine.on) return;
  it.plan.length = 0;
  Object.assign(engine, { on: true, speed: 0.55, since: 0 });
  noise.once("blower_bang", { take: 0, gain: 0.8, pan: it.pan });
  smokes(6, 1.6);
  heavy.v.y += 0.7;
  it.jerk.v -= 4 * it.side;
  if (calm.matches) return;
  act.flinch(1);
  strike(BY, "belly_high", 0.5);
  for (const tag of ["L", "R"]) strike(BY, `bell_${tag}`, 0.5);
}

// It stays drowned until his line has been read, or whoever still holds the button would blow it away. Now and then a cough of
// smoke tells that finger that it has not been forgotten.
const DROWNS = 4.4;
function chokes() {
  const { engine, noise } = it;
  engine.choked = DROWNS;
  noise.once("blower_bang", { take: 1, gain: 0.75, pan: it.pan });
  smokes(4, 1.1);
  for (const share of [0.4, 0.75]) later(share * DROWNS, () => engine.held && smokes(3, 0.8));
}

const later = (seconds, act) => it.plan.push([it.time + seconds, act]);

// ---- the wind, as world.js wants it: what blows at a place at a time

// A full blast, metres per second squared, and how wide the jet is where it meets him, metres.
const GALE = 520, JET = 0.055;
const way = vector(), lee = vector();
let hard = 0, forHair = false, struck = 0, waves = 1;

function blows(x, y, z, push, t) {
  if (hard < 1) return;
  // the shorts never move
  const free = ease(0.27, 0.33, abs(x)) + ease(-0.41, -0.35, y) + ease(-0.70, -0.78, y);
  if (free <= 0) return;
  const dx = x - hit.x, dy = y - hit.y, dz = z - hit.z, along = dx * way.x + dy * way.y + dz * way.z;
  const rx = dx - along * way.x, ry = dy - along * way.y, rz = dz - along * way.z, r = sqrt(rx * rx + ry * ry + rz * rz) + 1e-4;
  const much = hard * min(1, free), thin = JET + 0.10 * max(0, along), core = exp(-r * r / (2 * thin * thin)) * exp(-max(0, along) / (struck > 0.5 ? 0.12 : 0.5));
  // it presses where it meets him and runs off over him to all sides, most of it on ahead, in waves
  const u = r / JET, onward = (rx * lee.x + ry * lee.y + rz * lee.z) / r, flow = struck * (u < 1 ? u * (2 - u) : exp((JET - r) / (0.105 + 0.075 * max(0, onward)))) * (0.72 + 0.5 * onward) * exp(-max(0, along - 0.1) / 0.30);
  let out, down;
  if (forHair) {
    const wave = 0.5 + 0.5 * sin(TAU * (r / 0.115 - 6.4 * t) + 1.3 * sin(17 * x + 9 * y));
    out = mix(0.62, 0.20 + 0.80 * wave * wave + 0.14 * sin(TAU * 10.3 * t + 31 * y - 23 * x), waves);
    down = mix(0.8, 0.72 + 0.28 * sin(TAU * 8.6 * t), waves);
  } else {
    // flesh is slower: it swells and falls back in time with itself; one cheek is out while the other is in. His chest is
    // firmer, and the bells, which ask at the very end of a frame, stand out in it: else they would never stop ringing
    const moves = waves * (t === frame.to ? 0.08 : 1 - 0.7 * exp(-(((y - 0.01) / 0.10) ** 2)));
    out = mix(0.45, 0.42 + 0.58 * sin(TAU * (r / 0.21 - 4.3 * t)) + 0.40 * sin(TAU * 6.7 * t + 31.4 * x), moves);
    down = mix(0.8, 0.70 + 0.55 * sin(TAU * 4.3 * t), moves);
  }
  out *= much * flow;
  down *= much * core;
  push.x += down * way.x + out * (rx / r + 0.55 * lee.x);
  push.y += down * way.y + out * (ry / r + 0.55 * lee.y);
  push.z += down * way.z + out * (rz / r + 0.55 * lee.z);
}

// The tail of his hat stands in what comes up past his face, straight out, and snaps like a flag.
function tail(dt) {
  const { bobble } = mass, { engine } = it, gets = engine.blow * struck * (0.35 + 0.65 * ease(-0.30, 0.20, hit.y));
  if (gets < 0.02) return;
  const t = frame.to, snap = waves * sin(TAU * 3.6 * t) + 0.5 * waves * sin(TAU * 6.1 * t + 1);
  bobble.v.x += gets * (it.side > 0 ? 34 : 9) * dt;
  bobble.v.y += gets * (30 + 24 * snap) * dt;
  bobble.v.z += gets * 9 * waves * sin(TAU * 2.7 * t) * dt;
}

function aimWind() {
  const { engine } = it;
  way.copy(X);
  struck = it.struck;
  waves = calm.matches ? 0 : 1;
  hard = engine.on ? 10 + GALE * engine.blow : 0;
  lee.set(X.x, X.y, 0.25 * X.z);
  lee.multiplyScalar(1 / max(0.3, lee.length()));
}

// ---- what flies

function flies(dt) {
  const { engine, leaves, specks, smoke, busy } = it, { blow } = engine;
  // what was in the tube comes out first
  if (blow > 0.12 && it.stuffed) {
    it.stuffed = false;
    for (let i = 0; i < 0.45 * it.most; i++) later(0.035 * i, () => leaves.toss(mouth.at, X, 4.2, it.most));
    for (let i = 0; i < 0.6 * busy; i++) specks.toss(mouth.at, scattered(0.35), 3.2 + 2.5 * random(), 0.0016 + 0.0020 * random(), 0.7 + 0.5 * random());
  }
  it.owed += dt * blow * busy;
  for (; it.owed > 1; it.owed--) specks.toss(spot.copy(mouth.at).addScaledVector(X, 0.05 * random()), scattered(0.16), 6.5, 0.0009 + 0.0013 * random(), 0.35 + 0.35 * random());
  if (random() < dt * 1.5 * blow) leaves.toss(mouth.at, X, 5.2, it.most);
  if (it.snow && blow > 0.2 && struck > 0.5) {
    const litres = it.snow.take([hit.x, hit.y, 0.10], min(0.5, 3 * blow * dt));
    for (let i = 0; i < min(6, 900 * litres); i++) specks.toss(spot.copy(hit).add(Z.set(about(0.08), about(0.08), 0.01)), Z.set(lee.x + about(0.7), lee.y + about(0.7), 0.3 + 0.4 * random()), 1.6 + random(), 0.002 + 0.0025 * random(), 0.8);
  }
  leaves.move(dt, frame.to, hard);
  specks.move(dt, frame.to);
  smoke.move(dt);
  if (engine.on && random() < dt * (blow > 0.05 ? 3 * (1 - blow) : 0.9)) smokes(1, 0.8);
}

const scattered = (spread) => Z.copy(X).add(Y.set(about(spread), about(spread), about(spread)));

// ---- turned on and off

let button = null, finger = null, pressed = false;

const point = (e) => {
  aim.x = e.clientX;
  aim.y = e.clientY - (e.pointerType === "touch" ? FINGER_PX : 0);
  aim.known = true;
};

function press() {
  const held = finger !== null || pressed;
  if (!it || held === it.engine.held) return;
  Object.assign(it.engine, { held, since: 0 });
  if (!held) return;
  catches();
  if (it.engine.speed < 0.4) smokes(2, 0.9);
  it.act.glance(0.25);
}

function hands(what, e) {
  const mine = finger === e.pointerId;
  if (what === "down") {
    if (finger !== null) return true;
    finger = e.pointerId;
    point(e);
  } else if (what === "move") {
    if (mine || finger === null && e.pointerType !== "touch" && !e.target.closest?.("button, dialog, #dock")) point(e);
    return mine;
  } else if (mine) finger = null;
  press();
  return mine || what === "down";
}

// The arrows point it, for those who hold the button with a key.
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }, STEP_PX = 28;
function arrows(e) {
  const go = ARROWS[e.key];
  if (!go) return;
  e.preventDefault();
  e.stopPropagation();
  if (!aim.known) Object.assign(aim, { x: innerWidth / 2, y: innerHeight * 0.45, known: true });
  aim.x = clamp(aim.x + go[0] * STEP_PX, 0, innerWidth);
  aim.y = clamp(aim.y + go[1] * STEP_PX, 0, innerHeight);
}

function letGo() {
  finger = null;
  press();
}

let words = [], spoke = -Infinity;
function remark() {
  if (!it || it.time - spoke < 12) return;
  if (!words.length) words = REMARKS.slice(1).sort(() => random() - 0.5);
  it.line = caption(spoke < 0 ? REMARKS[0] : words.pop(), { who: "Santa" });
  spoke = it.time;
}

// What can be done with how fast the device is.
const MOST = [14, 12, 10, 7, 6], BUSY = [70, 60, 45, 26, 18];

export async function start(stage) {
  const mine = ++asked;
  offerSound();
  const machine = await buildMachine(shading.level);
  await stage.prepare(machine.whole);
  if (mine !== asked) return machine.away();
  if (!front) survey(stage.parts);
  const noise = new Noise(BY), leaves = makeLeaves(BY, MOST[0], { frontAt, blows }), specks = makeSpecks(BY, 2 * BUSY[0], blows), smoke = makeSmoke(BY, 18);
  // the smoke comes with the first cough, the leaves with the first jet, and his hat goes later still: their shaders are made now
  for (const one of [smoke.mesh, specks.mesh, ...leaves.meshes]) stage.prepare(one);
  bareHead(BY, stage);
  it = {
    machine, noise, leaves, specks, smoke, most: 0, busy: 0, side: 1, jerk: { at: 0, v: 0 }, fuel: { at: 0, v: 0 }, struck: 1, pan: -0.3, cord: null, owed: 0, stuffed: true, time: 0, plan: [], line: null, snow: null,
    engine: { speed: 0, on: false, held: false, since: 0, choked: 0, shake: 0, kick: 0, angle: 0, blow: 0, load: 0 },
    act: new Act(BY, {
      popped: () => {
        noise.once("whoosh", { gain: 0.5, rate: 1.5 });
        play("pop", { by: BY, hz: 230, gain: 0.7 });
        if (random() < 0.6) later(0.5, () => play("ooh", { by: BY, gain: 0.5 }));
      },
      landed: () => {
        noise.once("blower_hat", { gain: 0.9 });
        play("boink", { by: BY, hz: 92, gain: 0.45 });
        later(0.05, () => play("oof", { by: BY, gain: 0.6 }));
      },
      straight: remark,
    }),
  };
  addFront(BY, machine.whole);
  hold(0.01);
  rise();
  button = holdButton({ label: "Hold to blow", icon: BY, key: "b", onHold: (held) => { pressed = held; press(); } });
  button.addEventListener("keydown", arrows);
  dock(BY, button);
  borrowHands(BY, hands);
  addEventListener("blur", letGo);
  pose(BY, (t, to) => {
    forHair = false;
    it?.act.stand(t, to);
  });
  wind(BY, blows);
  // the first pull never does it
  later(0.70, () => pull(false));
  later(1.75, () => pull(true));
  later(1.90, catches);
}

export function stop() {
  asked++;
  removeEventListener("blur", letGo);
  it?.line?.drop();
  it?.noise.hush();
  it?.machine.away();
  it = button = finger = null;
  pressed = aim.known = false;
  hard = 0;
}

export function pause() {
  if (!it) return;
  letGo();
  it.machine.whole.visible = false;
  for (const things of [it.leaves, it.specks, it.smoke]) things.hide();
  hard = 0;
  channel(BY, 0, 0.15);
}

export function resume() {
  if (!it) return;
  it.machine.whole.visible = true;
  channel(BY, 1, 0.3);
}

export function update(dt, his) {
  if (!it || !his) return;
  const { engine, act, noise, plan } = it;
  it.time += his;
  [it.most, it.busy] = [MOST[quality], BUSY[quality]];
  for (const cue of plan.filter(([at]) => at <= it?.time)) {
    if (!plan.includes(cue)) continue;
    plan.splice(plan.indexOf(cue), 1);
    cue[1]();
  }
  cordRuns(his);
  run(his);
  hold(his);
  aimWind();
  const high = clamp((hit.y + 0.40) / 0.75);
  act.feel(his, { blow: engine.blow, way, struck, high, mouth: mouth.at, drops: engine.choked > 0 });
  if (act.aloft && engine.held && act.hat.since > 1.75 && engine.choked < 0) chokes();
  tail(his);
  it.snow = snowNow();
  flies(his);
  it.pan = clamp(0.8 * heavy.at.x, -0.6, 0.6);
  noise.run({ speed: engine.speed, blow: engine.blow, load: engine.load, flap: engine.blow * struck * (0.35 + 0.65 * ease(0.45, 0.85, high)), pan: it.pan });
  button.fill = engine.held ? engine.blow : 0;
  forHair = true;
}
