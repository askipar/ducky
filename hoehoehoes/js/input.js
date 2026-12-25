// What moves him: fingers and the mouse that take hold of his flesh, taps, arrow keys, and the phone's motion sensor (shake
// and tilt).
//
// For the toys:
//   borrowHands(by, fn)   fn(what, event) is told of every pointer first: "down" (not on a button), "move" (also without a
//                         button pressed) and "up". Where it returns true for "down", that finger is the toy's until it is up
//                         and does not take hold of him. null gives them back
//   under(x, y)           what of him is under a place of the window, in pixels: [x, y, z] as he stands at rest, or null
import * as THREE from "../vendor/three/build/three.module.js";
import { bat, drive, laugh, meets, nudge, touch, twitch } from "./physics.js";
import { camera, metresPerPixel } from "./stage.js";
import { guard, onReturn } from "./toys.js";

const SHAKE_GAIN = 1.5, TILT_GAIN = 0.35, GRAVITY_BLEND = 0.04, GRAVITY = 9.81;
// A drag that starts beside him, or on something that does not wobble, shakes all of him by this share.
const SHAKE_ALL = 0.45;
// A tap is short and stays put. On the belly it makes him laugh, on the chest that side twitches, and his hat's bobble gets
// knocked about.
const TAP_MS = 260, TAP_PX = 8, TICKLES = /^(belly|navel|under)/, TWITCHES = /^(pec|tip|inner|outer)/;
const KEY_PUSH = 0.075, KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
// Android reports the reaction to gravity (+9.81 on the axis pointing up); iOS reports the opposite sign.
// An iPad calls itself a Mac.
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;

// Read by the debug readout and by the bells.
export const sensor = { raw: 0, good: 0, permission: "not needed", felt: new THREE.Vector3() };

const felt = sensor.felt, gravity = new THREE.Vector3();

// ?pull=x,y,z holds a constant acceleration, to check a pose where there is no sensor.
const pull = new URLSearchParams(location.search).get("pull");
if (pull) drive.fromArray(pull.split(",").map(Number));

addEventListener("devicemotion", (e) => {
  const g = e.accelerationIncludingGravity;
  sensor.raw++;
  if (!g || g.x === null) return;
  sensor.good++;
  // the sensor's axes are those of an iPad held upright, but its screen.orientation counts from landscape
  const sign = IOS ? -1 : 1, a = THREE.MathUtils.degToRad(window.orientation ?? screen.orientation?.angle ?? 0);
  const c = Math.cos(a), sn = Math.sin(a), ax = g.x * sign, ay = g.y * sign;
  felt.set(ax * c - ay * sn, ax * sn + ay * c, g.z * sign);
  if (gravity.lengthSq() === 0) gravity.copy(felt);
  gravity.lerp(felt, GRAVITY_BLEND);
  drive.copy(gravity).sub(felt).multiplyScalar(SHAKE_GAIN);
  drive.x -= gravity.x * TILT_GAIN;
  drive.y -= (gravity.y - GRAVITY) * TILT_GAIN;
  // nothing along z: drawn back into him, the two sides of his chest no longer meet under one finger
});

// iOS only grants the motion sensor from a tap, and only on click, not on pointerdown.
addEventListener("click", (e) => {
  if (e.target.closest?.("a")) return;
  if (typeof DeviceMotionEvent !== "undefined" && DeviceMotionEvent.requestPermission) {
    DeviceMotionEvent.requestPermission().then(
      (answer) => { sensor.permission = answer; },
      (err) => { sensor.permission = "error " + err.message; });
  }
});

// Each finger holds the flesh it landed on, so two fingers pull at two places.
const hands = new Map(), caster = new THREE.Raycaster(), spot = new THREE.Vector2(), borrowers = new Map();

export function borrowHands(by, fn) {
  if (fn) borrowers.set(by, guard(by, fn));
  else borrowers.delete(by);
}
onReturn((by) => borrowers.delete(by));
const told = (what, e) => [...borrowers.values()].map((fn) => fn(what, e)).includes(true);

function rayAt(x, y) {
  caster.setFromCamera(spot.set(2 * x / innerWidth - 1, 1 - 2 * y / innerHeight), camera);
  return caster.ray;
}
export const under = (x, y) => meets(rayAt(x, y));

function letGo(id) {
  const hand = hands.get(id);
  hand?.hold?.let();
  hands.delete(id);
  return hand;
}

addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || e.target.closest?.("button, a, dialog")) return;
  letGo(e.pointerId);
  if (told("down", e)) return;
  hands.set(e.pointerId, { hold: touch(rayAt(e.clientX, e.clientY)), fromX: e.clientX, fromY: e.clientY, x: e.clientX, y: e.clientY, at: e.timeStamp, far: 0 });
});

addEventListener("pointermove", (e) => {
  told("move", e);
  const hand = hands.get(e.pointerId);
  if (!hand) return;
  // a button let go where the page could not see it
  if (e.buttons === 0) return void letGo(e.pointerId);
  const { clientX: x, clientY: y } = e;
  hand.far = Math.max(hand.far, Math.hypot(x - hand.fromX, y - hand.fromY));
  if (hand.hold) hand.hold.pull((x - hand.fromX) * metresPerPixel, (hand.fromY - y) * metresPerPixel);
  else nudge(null, (x - hand.x) * metresPerPixel * SHAKE_ALL, (hand.y - y) * metresPerPixel * SHAKE_ALL);
  [hand.x, hand.y] = [x, y];
});

addEventListener("pointerup", (e) => {
  told("up", e);
  const hand = letGo(e.pointerId);
  if (!hand?.hold || hand.far > TAP_PX || e.timeStamp - hand.at > TAP_MS) return;
  if (TICKLES.test(hand.hold.name)) laugh();
  else if (TWITCHES.test(hand.hold.name)) twitch(hand.hold.place.x > 0 ? 1 : -1);
  else if (hand.hold.name === "bobble") bat();
});
addEventListener("pointercancel", (e) => {
  told("up", e);
  letGo(e.pointerId);
});
addEventListener("blur", () => [...hands.keys()].forEach(letGo));

addEventListener("keydown", (e) => {
  const push = KEYS[e.key];
  if (!push || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
  e.preventDefault();
  if (!e.repeat) nudge(null, push[0] * KEY_PUSH, push[1] * KEY_PUSH);
});
