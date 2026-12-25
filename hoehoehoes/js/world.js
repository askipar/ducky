// The world he stands in, as far as toys may change it. `by` is always the toy's name.
//
//   gravity(by, pull, seconds)  how heavy everything is: 1 as on Earth, 0 floats, 3 at the most; or a way to fall as
//                               [x, y, z], on Earth [0, -1, 0]. It gets there smoothly in so many seconds and comes on top
//                               of the phone's own tilt. null gives it back
//   wind(by, fn)                fn(x, y, z, push, t) adds to push what blows at that place of the page's space at the time t of
//                               clock.js, in metres per second squared, as a hair feels it: 20 is a breeze that moves
//                               the fur, 150 lays it flat, 500 is a machine. null takes the wind away again
import * as THREE from "../vendor/three/build/three.module.js";
import { Glide } from "./glide.js";
import { guard, onReturn } from "./toys.js";

export const EARTH = 9.81, HEAVIEST = 3;
const GIVEN_BACK_S = 1.5;

// How things fall now, metres per second squared, and how much of that is not Earth's own doing.
export const falls = new THREE.Vector3(0, -EARTH, 0), extra = new THREE.Vector3();
const glides = [new Glide(0), new Glide(-1), new Glide(0)];
let holder = null;

export function gravity(by, pull, seconds = 2) {
  if (pull === null && holder !== by) return;
  holder = pull === null ? null : by;
  const way = Array.isArray(pull) ? pull : [0, -(pull ?? 1), 0], long = Math.hypot(...way), share = Math.min(1, HEAVIEST / (long || 1));
  glides.forEach((glide, k) => glide.to(way[k] * share, seconds));
}

// Moves gravity on by t seconds. Returns false while it is as on Earth.
export function weigh(t) {
  let moving = false;
  for (const glide of glides) moving = glide.step(t) || moving;
  if (moving) {
    falls.set(...glides.map((glide) => glide.at * EARTH));
    extra.set(falls.x, falls.y + EARTH, falls.z);
  }
  return extra.x !== 0 || extra.y !== 0 || extra.z !== 0;
}

// What blows, for everything that can be blown about: a set of functions as wind() takes them.
export const winds = new Set();
const blowing = new Map();

export function wind(by, fn) {
  winds.delete(blowing.get(by));
  blowing.delete(by);
  if (!fn) return;
  const blow = guard(by, fn);
  blowing.set(by, blow);
  winds.add(blow);
}

onReturn((by) => {
  gravity(by, null, GIVEN_BACK_S);
  wind(by, null);
});
