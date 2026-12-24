// What moves the springs: the motion sensor (shake and tilt), fingers and the mouse dragging, taps and arrow keys.
import * as THREE from "../vendor/three/build/three.module.js";
import { drive, laugh, mass, nudge, springs } from "./physics.js";
import { metresPerPixel, onScreen } from "./stage.js";

const SHAKE_GAIN = 1.5, TILT_GAIN = 0.35, GRAVITY_BLEND = 0.04, GRAVITY = 9.81;
// A drag that starts beside him, or on something that does not wobble, shakes all of him by this share.
const SHAKE_ALL = 0.45;
// A tap is short and stays put; a tap on the belly makes him laugh.
const TAP_MS = 260, TAP_PX = 8, KEY_PUSH = 0.075;
const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
// Android reports the reaction to gravity (+9.81 on the axis pointing up); iOS reports the opposite sign.
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

// Read by the debug readout and by the bells.
export const sensor = { raw: 0, good: 0, permission: "not needed", felt: new THREE.Vector3() };

const felt = sensor.felt, gravity = new THREE.Vector3(), point = new THREE.Vector3(), spot = new THREE.Vector2();

// ?pull=x,y,z holds a constant acceleration, to check a pose where there is no sensor.
const pull = new URLSearchParams(location.search).get("pull");
if (pull) drive.fromArray(pull.split(",").map(Number));

addEventListener("devicemotion", (e) => {
  const g = e.accelerationIncludingGravity;
  sensor.raw++;
  if (!g || g.x === null) return;
  sensor.good++;
  const sign = IOS ? -1 : 1, a = THREE.MathUtils.degToRad(screen.orientation?.angle ?? 0);
  const c = Math.cos(a), sn = Math.sin(a), ax = g.x * sign, ay = g.y * sign;
  felt.set(ax * c - ay * sn, ax * sn + ay * c, g.z * sign);
  if (gravity.lengthSq() === 0) gravity.copy(felt);
  gravity.lerp(felt, GRAVITY_BLEND);
  drive.copy(gravity).sub(felt).multiplyScalar(SHAKE_GAIN);
  drive.x -= gravity.x * TILT_GAIN;
  drive.y -= (gravity.y - GRAVITY) * TILT_GAIN;
  drive.z -= gravity.z * TILT_GAIN;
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

// Each finger holds the part it landed on, so two fingers move two parts independently.
const held = new Map();

// The mass whose reach the point is deepest inside, or null.
function springAt(x, y) {
  let best = null, depth = 1;
  for (const s of springs) {
    onScreen(s.bone.getWorldPosition(point), spot);
    // what hangs is held by its lower end, not by the bone it swings from
    if (s.type.hangs) spot.y += (s === mass.chin ? 0.12 : 0.09) / metresPerPixel;
    if (s === mass.bobble) spot.x += 0.12 / metresPerPixel;
    if (s === mass.head) spot.y -= 0.12 / metresPerPixel;
    const d = Math.hypot(spot.x - x, spot.y - y) * metresPerPixel / s.type.grab;
    if (d < depth) [best, depth] = [s, d];
  }
  return best;
}

addEventListener("pointerdown", (e) => {
  if (e.target.closest?.("button, a, dialog")) return;
  held.set(e.pointerId, { spring: springAt(e.clientX, e.clientY), x: e.clientX, y: e.clientY,
                          fromX: e.clientX, fromY: e.clientY, at: e.timeStamp });
});
addEventListener("pointerup", (e) => {
  const grip = held.get(e.pointerId);
  held.delete(e.pointerId);
  if (!grip || (grip.spring !== mass.belly && grip.spring !== mass.under) || e.timeStamp - grip.at > TAP_MS) return;
  if (Math.hypot(e.clientX - grip.fromX, e.clientY - grip.fromY) < TAP_PX) laugh();
});
addEventListener("pointercancel", (e) => held.delete(e.pointerId));
addEventListener("pointermove", (e) => {
  const grip = held.get(e.pointerId);
  if (!grip) return;
  const share = metresPerPixel * (grip.spring ? 1 : SHAKE_ALL);
  nudge(grip.spring, (e.clientX - grip.x) * share, (grip.y - e.clientY) * share);
  grip.x = e.clientX;
  grip.y = e.clientY;
});

addEventListener("keydown", (e) => {
  const push = KEYS[e.key];
  if (!push || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
  e.preventDefault();
  if (!e.repeat) nudge(null, push[0] * KEY_PUSH, push[1] * KEY_PUSH);
});
