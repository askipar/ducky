// What he does of his own accord, so that he stands there like a man and not like a statue: he shifts his weight, looks
// about, follows the pointer with his face, looks down at whatever pokes him and throws his head back when he laughs. When
// nobody has touched him for a while he bounces his chest to be noticed.
//
// All of it is a pose like any other (poses.js), so his flesh feels it, and none of it is counted. While a toy moves him he
// leaves his head to it. For people who asked their device for less motion he only stands at ease. ?off=life leaves it out.
import * as THREE from "../vendor/three/build/three.module.js";
import { Glide } from "./glide.js";
import { borrowHands, under } from "./input.js";
import { LAUGH, handsOff, isStanding, twitch } from "./physics.js";
import { HIS_OWN, isLed, pose } from "./poses.js";
import { OFF, metresPerPixel, onScreen } from "./stage.js";
import { isPlaying, onTell } from "./toys.js";

// Weight on one foot, as shares of his most: how long he stays there, and how long the change takes, seconds; and how far his
// hips go over that foot, metres. The hip rises there and the shoulder over it drops, as it does in anybody at ease.
const STAYS = [7, 15], SHIFTS = 3.0, HIP = 0.034;
// With his weight on one foot his face turns a little away from it and his head leans the same way, radians.
const EASY_LOOK = 0.11, EASY_COCK = 0.06;
// Looking about: how long a glance lasts and how long it is until the next one, seconds. Mostly he looks straight ahead.
const GLANCE = [1.4, 3.6], REST = [3, 8], AHEAD = 0.55;
// He keeps his face turned to a mouse for so many seconds after it stopped, as if it were AWAY metres in front of FACE.
const WATCHES = 2.2, AWAY = 1.3, FACE = new THREE.Vector3(0, 0.36, 0.10);
// The head turns part of the way to a thing, and the eyes do the rest; the most it turns and nods, radians. A poke is
// noticed after NOTICES seconds, and what pokes him is NEAR metres in front of the skin.
const TURNS = 0.55, NODS = 0.38, TURN_MOST = 0.24, NOD_MOST = 0.20, NOTICES = 0.14, NEAR = 0.12;
// Untouched for so many seconds he shows off, and again after some more.
const BORED = 24, AGAIN = [35, 70], BOUNCES = 4, BOUNCE_S = 0.23;
const LAUGHS = LAUGH.at(-1)[0] + 0.7;

const between = ([from, to]) => from + (to - from) * Math.random(), within = (most, v) => Math.max(-most, Math.min(most, v));
const weight = new Glide(-1), look = new Glide(), nod = new Glide(), cock = new Glide(), chest = new Glide(), share = new Glide();
const glides = [weight, look, nod, cock, chest, share], spot = new THREE.Vector2();
// his own clock, and when on it he next changes feet, looks elsewhere and shows off; what he will do in a moment
let time = 0, stays = 6, glances = 4, bored = BORED, laughed = -LAUGHS, soon = [];
let poked = null, side = 1, last = 0;

function face(turn, down, seconds, lean = 0) {
  look.to(within(TURN_MOST, turn), seconds);
  nod.to(within(NOD_MOST, down), seconds);
  cock.to(lean, seconds * 1.4);
}
// To a place of the page's space.
const faceTo = (x, y, z, seconds) => face(TURNS * Math.atan2(x, z), NODS * Math.atan2(FACE.y - y, z), seconds);

function glance() {
  if (Math.random() < 0.5) side = -side;
  if (Math.random() < AHEAD) {
    face(between([-0.02, 0.02]), between([-0.01, 0.02]), 0.7, between([-0.025, 0.025]));
    glances = time + between(REST);
  } else {
    face(side * between([0.07, 0.17]), between([-0.05, 0.07]), between([0.5, 0.9]), side * between([-0.02, 0.03]));
    glances = time + between(GLANCE);
  }
}

// Down at his chest, left, right, left, right, and up again, proud of himself.
function showOff() {
  const starts = time + 0.55, ends = starts + BOUNCES * BOUNCE_S;
  bored = time + between(AGAIN);
  glances = ends + 2.5;
  face(0.05 * side, 0.13, 0.4);
  chest.to(-0.035, 0.5);
  for (let i = 0; i < BOUNCES; i++) soon.push([starts + i * BOUNCE_S, () => twitch(i % 2 ? -1 : 1, HIS_OWN)]);
  soon.push([ends, () => {
    chest.to(0, 0.9);
    face(0, -0.03, 0.5, 0.06 * side);
  }]);
}

function live(dt) {
  if (isStanding()) return;
  time += dt;
  share.to(isLed() ? 0 : 1, 0.8);
  if (time > stays) {
    weight.to(Math.sign(-weight.goal) * between([0.5, 1]), SHIFTS);
    stays = time + between(STAYS);
  }
  const due = soon.filter(([at]) => at <= time);
  soon = soon.filter(([at]) => at > time);
  for (const [, act] of due) act();
  bored = isPlaying() ? time + BORED : Math.max(bored, time + BORED - handsOff());
  if (poked || time - laughed < LAUGHS) return;
  if (time > bored) showOff();
  else if (time > glances) glance();
}

function watch(what, { clientX: x, clientY: y, pointerType }) {
  if (what === "down") {
    const place = under(x, y);
    soon = [];
    chest.to(0, 0.5);
    poked = place && { place, x, y };
    if (place) soon.push([time + NOTICES, () => poked && faceTo(place[0], place[1], place[2] + NEAR, 0.45)]);
  } else if (what === "up") {
    if (poked) glances = time + 0.7;
    poked = null;
  } else if (poked) {
    const { place, x: fromX, y: fromY } = poked;
    faceTo(place[0] + (x - fromX) * metresPerPixel, place[1] - (y - fromY) * metresPerPixel, place[2] + NEAR, 0.4);
  } else if (pointerType === "mouse" && time - laughed > LAUGHS) {
    onScreen(FACE, spot);
    faceTo((x - spot.x) * metresPerPixel, FACE.y - (y - spot.y) * metresPerPixel, AWAY, 0.7);
    glances = time + WATCHES;
  }
  return false;
}

// Asked at every step of the simulation: how he stands at the time t.
function stand(t, to) {
  const dt = Math.min(0.02, Math.max(0, t - last));
  last = t;
  for (const glide of glides) glide.step(dt);
  // nobody stands quite still
  const slow = Math.sin(0.83 * t) + 0.6 * Math.sin(1.37 * t + 1), quick = Math.sin(2.9 * t) + 0.7 * Math.sin(4.3 * t + 2);
  const on = weight.at, free = share.at;
  to.sway = HIP * on + 0.0012 * slow;
  to.lean = 0.005 * on + 0.0010 * quick;
  to.tilt = -0.012 * on;
  to.turn = 0.010 * on + 0.0030 * slow;
  to.bow = free * chest.at + 0.0025 * slow;
  to.look = free * (look.at - EASY_LOOK * on) + 0.0050 * slow;
  to.nod = free * nod.at + 0.0030 * quick;
  to.cock = free * (cock.at - EASY_COCK * on) - 0.012 * on;
}

if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
  if (!OFF.has("life")) pose(HIS_OWN, { sway: -HIP, lean: -0.005, tilt: 0.012, turn: -0.010, look: EASY_LOOK, cock: EASY_COCK + 0.012 }, 1.5);
} else if (!OFF.has("life")) {
  pose(HIS_OWN, stand, 1.5);
  borrowHands(HIS_OWN, watch);
  onTell((what, dt) => {
    if (what === "update") live(dt);
    if (what !== "laugh") return;
    laughed = time;
    face(0.03 * side, -0.15, 0.35, 0.05 * side);
    glances = time + LAUGHS;
  });
}
