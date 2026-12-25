// The wobble replay. He is recorded all the time. After a truly big wobble that a visitor made an offer comes up; whoever takes it
// sees him wind back, and then the same again in very slow motion: the camera goes in on the wave, the way his skin went is
// drawn on the picture, a challenge says whether it crossed the line, and a strip of paper at the top has the numbers.
//
// For broadcast.js, the show around it, which is there or not. When an offer is made its ready(stage, bare) is called, and
// as a replay begins its show(facts, timeline), if it has them:
//
//   facts      what describe() makes of an event of meter.js: { region, side, kind, g, speed, stretch, ripples, seconds, boinks, slaps,
//              rings, record, best, past }. record is true when nothing on this visit was harder before; best is the g that
//              was the hardest until then, or null for the first one; past is how far beyond the line it went, metres; bare
//              says whether his hat was off his head at some time in it
//   timeline   .at        when things happen, in real seconds from the start of the show, all known from the beginning:
//                         cut     the camera jumps in: an ident that covers the window has its fullest moment there. Until then he
//                                 is seen winding back
//                         hit     it begins, 3 s after the cut, or 2.3 s where there is no show
//                         peak    he is at his fastest
//                         freeze  time all but stands still, the camera goes round him, and the crowd claps for the verdict
//                         thaw    the verdict is there and he goes on
//                         ripples a list, one for each time that he comes back
//                         rest    he is still, and all the numbers are there
//                         cards   he is himself again and all of him is in the picture: the finale has the stage
//              .now()     where the show is now, the same seconds
//              .on(what, fn)   fn() when that moment comes, or at once if it is past. "ripple" comes several times, with its
//                         number from 1; "over" once, when the show ends or is skipped
//   returns    nothing, or { seconds, update(dt, now), end(skipped) }, each optional: seconds is how long the finale takes
//              from `cards` on, update is called for every picture, end when all has to be put away
//
// Whatever that module borrows, it borrows in the name "replay". On the screen the numbers have the top 6rem and what is
// drawn on him the middle; the rest is free for the show, the captions included.
import * as THREE from "../../vendor/three/build/three.module.js";
import { frame, now as clock } from "../clock.js";
import { seeThrough } from "../layers.js";
import { REGIONS, onBig } from "../meter.js";
import { flesh, strike, whereIs } from "../physics.js";
import { BEND_CODE, POSE_NUMBERS, bends, hatIsUp, moveStill, pose, shareAt } from "../poses.js";
import { clip, record, show } from "../recorder.js";
import { TAU, band, dice, dull, ease, fill, level, wander } from "../signal.js";
import { addSound, play, prepare } from "../sound.js";
import { beforeDrawing, borrowCamera, houseLight, onScreen } from "../stage.js";
import { pauseOthers, resumeOthers } from "../toys.js";
import { caption, chip, onSkip, stageOnly } from "./tray.js";

const BY = "replay", { clamp, lerp } = THREE.MathUtils;
const STILL = matchMedia("(prefers-reduced-motion: reduce)");
const vector = (...at) => new THREE.Vector3(...at);

// ---- what is worth another look

// How fast it has to have been, metres per second; a little less for the first one, so that everyone finds out. Then how long
// an offer stays, the rest after it, and how much bigger the same thing has to be to be offered again. The record starts a
// little before the event.
const BIG = 0.8, FIRST_BIG = 0.66, LAUGH_BIG = 1.25, OFFER_S = 7, REST_S = 13, BIGGER = 1.15, LEAD_S = 0.3;
const OFFERED = ["chest", "belly_high", "belly_low", "flank"];

let stage = null, best = null, last = null, latest = null, offer = null, showing = null, crew = null;

export function describe({ region, side, kind, g, speed, stretch, ripples, seconds, boinks, slaps, rings }) {
  return { region, side, kind, g, speed, stretch, ripples, seconds, boinks, slaps, rings, record: best === null || g > best, best };
}

export function start(theStage) {
  stage = theStage;
  last = { at: -Infinity };
  record(BY);
  onBig(BY, consider);
}

function consider(event) {
  if (showing || !event.yours || !OFFERED.includes(event.region)) return;
  const facts = describe(event), enough = event.kind === "laugh" ? LAUGH_BIG : last.kind ? BIG : FIRST_BIG;
  best = Math.max(best ?? 0, event.g);
  const same = last.kind === event.kind && last.region === event.region;
  if (event.speed < (same ? Math.max(enough, last.speed * BIGGER) : enough) || frame.to - last.at < REST_S) return;
  const piece = clip(event.from - LEAD_S, event.to);
  if (!piece) return;
  const notes = study(piece, event);
  last = { at: frame.to, kind: event.kind, region: event.region, speed: event.speed };
  const { region, side, past, bare } = notes;
  getReady(bare);
  latest = [{ ...facts, region, side, past, bare }, piece, notes];
  offerIt();
}

function offerIt() {
  offer = chip("Watch that again", () => present(...latest), OFFER_S, BY);
}

function getReady(bare) {
  prepare("whoosh", "chime", "oof", "ooh", "replay_rewind", "replay_boom", "replay_clap", "replay_rise");
  // the show around it, if there is one by the time that it is wanted
  import("./broadcast.js").then((module) => {
    crew = module;
    return module.ready?.(stage, bare);
  }).catch(() => {});
  cover ??= coverHim(stage);
}

// Whoever asks for it by its tag sees the last one once more, or is told what it waits for.
export function again() {
  if (showing) return;
  if (!latest) return caption("Give him a good wobble first, then watch it again.", { seconds: 5 });
  getReady(latest[0].bare);
  present(...latest);
}

// ---- reading the record

// The record is read this often a second. The wave runs over him about this fast, metres per second.
const HZ = 240, WAVE = [0.9, 2.6], LOWEST = -0.29, RIPPLE = 0.09;
// What the wave runs over, by the names of his flesh, and the region of meter.js that each belongs to.
const FRONT = /^(pec|tip|inner|outer|rib|belly|navel|under|flank|handle)/;
const regionOf = (name) => Object.keys(REGIONS).find((region) => [REGIONS[region]].flat().includes(name.split("_")[0]));

// What there is to show, in seconds of the record. place: where it went the fastest, at rest, and skin for whereIs. from, hit, peak, far, rest: when it was let go
// or struck, when to look closely, when it was fastest, when it had gone the farthest beyond its place, and when it was over.
// turns: when he came back; axis: the way it went; past: how far beyond its place; wave: how fast it ran over him.
// swing: how far it was on that way at each moment; rate: how fast, as a share of the top speed; fast, hard: how much of the top speed
// and of the hardest jolt had been reached. bare: whether his hat was up or askew.
function study({ tapes: { body }, from: start, seconds }, event) {
  const n = Math.floor(seconds * HZ) + 1, wide = 3 * flesh.n, numbers = new Float64Array(body.wide), rows = new Float32Array(n * wide);
  let bare = false;
  for (let k = 0; k < n; k++) {
    body.read(start + k / HZ, numbers);
    rows.set(numbers.subarray(0, wide), k * wide);
    bare ||= hatIsUp(numbers, body.wide - 1 - POSE_NUMBERS);
  }
  const { place, names, out } = flesh, step = (time) => clamp(Math.round((time - start) * HZ), 1, n - 2);
  const go = (k, j, c) => (rows[(k + 1) * wide + j + c] - rows[(k - 1) * wide + j + c]) * HZ / 2;
  const speedOf = (k, j) => Math.hypot(go(k, j, 0), go(k, j, 1), go(k, j, 2));
  const fastest = (j, a, b) => {
    let top = 0, when = a;
    for (let k = a; k < b; k++) if (speedOf(k, j) > top) [top, when] = [speedOf(k, j), k];
    return { j, top, when };
  };
  const from = step(event.from), front = names.flatMap((name, i) => (FRONT.test(name) && place[3 * i + 1] > LOWEST ? [fastest(3 * i, from, n - 1)] : []));
  const { j, top, when: peak } = front.sort((a, b) => b.top - a.top)[0], name = names[j / 3];

  const axis = vector(go(peak, j, 0), go(peak, j, 1), go(peak, j, 2)).normalize();
  const swing = Float32Array.from({ length: n }, (_, k) => axis.x * rows[k * wide + j] + axis.y * rows[k * wide + j + 1] + axis.z * rows[k * wide + j + 2]);
  let far = peak;
  while (far < n - 2 && swing[far + 1] > swing[far]) far++;

  // he comes back whenever the region goes against the way it last went, as meter.js counts it
  // (where pictures come slowly he was slower on the record than by his own time)
  const group = flesh.group(REGIONS[event.region], { L: 1, R: -1 }[event.side] ?? 0), slower = top / event.speed;
  const turns = [], mean = vector(), was = vector(), way = vector();
  for (let k = from; k < n - 1; k++) {
    flesh.mean(group, rows.subarray((k + 1) * wide, (k + 2) * wide), mean);
    mean.sub(flesh.mean(group, rows.subarray((k - 1) * wide, k * wide), was)).multiplyScalar(HZ / 2);
    if (mean.length() < RIPPLE * slower) continue;
    if (way.dot(mean) < 0) turns.push(k / HZ);
    way.copy(mean);
  }

  // each mass was at its fastest the later the farther off it is
  let met = 0, took = 0;
  names.forEach((name, i) => {
    const at = 3 * i, off = Math.hypot(place[at] - place[j], place[at + 1] - place[j + 1], place[at + 2] - place[j + 2]);
    if (!FRONT.test(name) || out[at + 2] < 0.1 || off < 0.02 || off > 0.24) return;
    const one = fastest(at, peak, Math.min(n - 1, peak + 0.3 * HZ));
    met += one.top * off * off;
    took += one.top * off * (one.when - peak) / HZ;
  });

  const rate = new Float32Array(n), fast = new Float32Array(n), hard = new Float32Array(n);
  for (let k = from + 1; k < n; k++) {
    const i = Math.min(k, n - 3);
    rate[k] = speedOf(i, j) / top;
    fast[k] = Math.max(fast[k - 1], rate[k]);
    hard[k] = Math.max(hard[k - 1], Math.hypot(...[0, 1, 2].map((c) => go(i + 1, j, c) - go(i - 1, j, c))));
  }
  const hardest = hard[n - 1], [x, y, z] = place.subarray(j, j + 3);
  hard.forEach((v, k) => { hard[k] = v / hardest; });
  return {
    // the skin nearest to a little before him, for the navel is deep
    place: [x, y, z], skin: [x, y, z + 0.05], region: regionOf(name), side: /_([LR])/.exec(name)?.[1] ?? "", bare, axis, swing, rate, fast, hard, past: swing[far], wave: clamp(met / Math.max(took, 1e-6), ...WAVE),
    turns: event.ripples ? turns.slice(-event.ripples) : [], from: from / HZ, peak: peak / HZ, far: far / HZ, rest: seconds,
    hit: event.kind === "drop" ? from / HZ : Math.max(from, peak - 0.1 * HZ) / HZ,
  };
}

const reading = (list, time) => {
  const at = clamp(time * HZ, 0, list.length - 1), k = Math.min(Math.floor(at), list.length - 2);
  return lerp(list[k], list[k + 1], at - k);
};

// ---- when things happen

// Seconds: he winds back, and is there before the curtain of the show is; the camera jumps; a slow start, slower still where
// there is talk over it; the challenge; and a look at all the numbers. Whoever asked for less motion does not see him wound back.
const BACK_S = 0.95, CUT_S = 1.5, ROLL_S = 2.3, TALK_S = 3, HOLD_S = 1.75, STAY_S = 1.3;

// The time of the record over the time of the show, through knots [show, record, how fast there]: smooth, and never backwards.
class Course {
  constructor(knots) {
    this.knots = knots;
  }

  at(time) {
    const { knots } = this, i = clamp(knots.findIndex(([t]) => t > time) - 1, 0, knots.length - 2);
    if (time >= knots.at(-1)[0]) return knots.at(-1)[1];
    const [t0, y0, a] = knots[i], [t1, y1, b] = knots[i + 1], h = t1 - t0, x = clamp((time - t0) / h, 0, 1);
    return y0 + x * x * (3 - 2 * x) * (y1 - y0) + h * x * (1 - x) * ((1 - x) * a - x * b);
  }

  // When the show is there.
  when(record) {
    let low = this.knots[0][0], high = this.knots.at(-1)[0];
    for (let i = 0; i < 24; i++) {
      const middle = (low + high) / 2;
      if (this.at(middle) < record) low = middle;
      else high = middle;
    }
    return high;
  }
}

class Timeline {
  constructor({ hit, peak, far, rest, turns }, roll) {
    const cut = CUT_S, starts = cut + roll, top = starts + clamp(12 * (peak - hit), 0.7, 1.2), freeze = top + clamp(10 * (far - peak), 1.6, 2.6), thaw = freeze + HOLD_S;
    const still = thaw + clamp(2.1 * (rest - far), 1.9, 3.4), falls = 0.8 * Math.min(hit / roll, (peak - hit) / (top - starts));
    // slowest while the wave runs over him
    this.course = new Course([[cut, 0, Math.min(0.4, 2 * hit / roll)], [starts, hit, falls], [top, peak, 0.05], [freeze, far - 0.004, 0.012], [thaw, far + 0.004, 0.012], [still, rest, 0]]);
    this.at = { cut, hit: starts, peak: this.course.when(peak), freeze, thaw, ripples: turns.map((turn) => this.course.when(turn)), rest: still, cards: still + STAY_S };
    this.rest = rest;
    this.seconds = 0;
    const { ripples, ...moments } = this.at;
    this.due = [...Object.entries(moments).map(([what, at]) => ({ what, at })), ...ripples.map((at, i) => ({ what: "ripple", at, number: i + 1 }))].sort((a, b) => a.at - b.at);
    this.past = [];
    this.listeners = [];
  }

  now() {
    return this.seconds;
  }

  // Where the record is now. Before the cut it runs backwards, the faster the nearer he was to standing still.
  film() {
    if (this.seconds >= CUT_S) return this.course.at(this.seconds);
    return this.rest * (STILL.matches ? 1 : (1 - Math.min(1, this.seconds / BACK_S)) ** 2);
  }

  on(what, fn) {
    this.listeners.push([what, fn]);
    for (const one of this.past) if (one.what === what) fn(one.number);
  }

  tell(one) {
    this.past.push(one);
    for (const [what, fn] of this.listeners) if (what === one.what) fn(one.number);
  }

  go(dt) {
    this.seconds += dt;
    while (this.due.length && this.due[0].at <= this.seconds) this.tell(this.due.shift());
  }
}

// ---- the show

// A picture that comes later than this has not kept the show waiting: the page was asleep.
const HICCUP_S = 0.25;

function present(facts, piece, notes) {
  if (showing) return;
  const timeline = new Timeline(notes, crew?.show ? TALK_S : ROLL_S), one = { facts, piece, notes, timeline, film: null, shot: null, layer: null, more: null, voices: [], ends: Infinity, last: performance.now(), heard: 0 };
  showing = one;
  pauseOthers(BY);
  stageOnly(true);
  onSkip(() => {
    const early = timeline.now() < timeline.at.cards;
    finish(true);
    if (!early) return;
    // perhaps it was only a stray touch: it can be had again, and so can the next one like it
    last.speed = 0;
    offerIt();
  });
  one.film = show(BY, piece);
  one.film.at(timeline.film());
  one.shot = borrowCamera(BY);
  one.layer = new Layer(facts, notes, timeline);
  beforeDrawing.add(draw);
  sounds(one);
  directions(one);
  try {
    one.more = crew?.show?.(facts, timeline) ?? null;
  } catch (error) {
    console.error("the show around the replay:", error);
  }
  if (!one.more) alone(one);
}

export function update() {
  if (!showing) return;
  const one = showing, { timeline, film } = one, real = performance.now(), dt = Math.min(HICCUP_S, (real - one.last) / 1000);
  one.last = real;
  timeline.go(dt);
  if (one.film) film.at(timeline.film());
  try {
    one.more?.update?.(dt, timeline.now());
  } catch (error) {
    console.error("the show around the replay:", error);
    one.more = null;
  }
  if (timeline.now() >= one.ends) finish(false);
}

// A picture ends at his belt, or where it is higher than all of him above that, it starts at his hat; metres.
const BELT = -0.5, HAT = 0.74;
// Until the freeze the name that a show puts up stands in the lowest so many rem of an upright window, and he stays above it.
const NAME_REM = 14.5;
// How high the picture is at zoom 1, metres.
function height() {
  const [across, tall] = stage.studio.camera.fit;
  return Math.max(tall, across * innerHeight / innerWidth);
}

// What the camera and the lights do.
function directions(one) {
  const { notes: { place: [x, y], axis, past }, timeline, layer } = one, near = innerWidth < innerHeight ? 1 : 1.2, way = x < 0 ? -1 : 1, aim = { x: 0.7 * x, y: y + 0.03 };
  const look = (where, seconds) => {
    const zoom = where.zoom * near, tall = height() / zoom, name = one.more && near === 1 && timeline.now() < timeline.at.freeze ? NAME_REM * parseFloat(getComputedStyle(document.documentElement).fontSize) / innerHeight : 0;
    one.shot?.look({ ...where, zoom, y: Math.max(where.y, Math.min(Math.min(BELT, y - name * tall) + tall / 2, HAT - tall / 2)) }, seconds);
  };
  look({ x: 0.4 * x, y: 0.6 * y, zoom: 1.25, side: 0 }, 1.3);
  houseLight(BY, { him: 0.92, room: 0.35, fairy: 0.6 }, 0.8);
  timeline.on("cut", () => {
    // behind the ribbon of the show it jumps, else it goes there
    look({ x: aim.x, y: aim.y + 0.06, zoom: 1.45, side: -0.22 * way }, one.more ? 0 : 0.9);
    look({ x: aim.x, y: aim.y, zoom: 1.9, side: -0.18 * way }, 3.6);
  });
  timeline.on("hit", () => look({ x: aim.x + 0.5 * past * axis.x, y: aim.y + 0.5 * past * axis.y, zoom: 2.15, side: -0.1 * way }, 3));
  timeline.on("freeze", () => look({ x: aim.x + past * axis.x, y: aim.y + past * axis.y, zoom: 2.45, side: 0.25 * way }, 2.2));
  timeline.on("thaw", () => look({ x: aim.x, y: aim.y + 0.05, zoom: 1.75, side: 0.08 * way }, 2.6));
  timeline.on("cards", () => {
    one.shot?.look({ x: 0, y: 0, zoom: 1, side: 0 }, 1.2);
    houseLight(BY, null, 0.9);
    one.film.end();
    one.film = null;
    layer.leave();
    one.ends = timeline.at.cards + (one.more?.seconds ?? 0);
  });
}

// Without a show around it he takes it himself: a look down at what did it, another little go at it, and a look at whoever watches.
const LOOKS_S = 4.1;
function alone(one) {
  const { facts: { g, ripples, region, side }, timeline } = one, belly = nameOf(region) === "belly", way = side === "R" ? -1 : 1;
  timeline.on("rest", () => {
    one.line = caption(`${g.toFixed(1)} g. ${ripples} ${ripples === 1 ? "ripple" : "ripples"}. One ${nameOf(region)}.`, { seconds: 4 });
  });
  timeline.on("cards", () => {
    one.ends = timeline.at.cards + LOOKS_S;
    one.shot?.look({ x: 0, y: (BELT + HAT) / 2, zoom: Math.min(1.8, height() / (HAT - BELT)) }, 1.2);
    const from = frame.to + 0.45;
    pose(BY, (t, to) => {
      const s = t - from, down = ease(s / 0.35) * (1 - ease((s - 1.9) / 0.3)), up = ease((s - 1.95) / 0.3) * (1 - ease((s - 3.1) / 0.5));
      to.nod = 0.36 * down - 0.1 * up + 0.12 * up * Math.max(0, Math.sin(9 * (s - 2.5))) * ease((s - 2.5) / 0.1);
      to.bow = 0.08 * down - 0.04 * up;
      to.look = belly ? 0 : 0.25 * way * down;
      to.cock = 0.2 * up;
    }, 0.1);
    if (belly) strike(BY, "belly_low", 0.55, { at: from + 1.05 });
    else [way, -way, way].forEach((which, i) => strike(BY, which > 0 ? "pec_L" : "pec_R", 0.5, { at: from + 0.95 + 0.27 * i, way: [0, 1, 0.2] }));
    play("mmm", { by: BY, at: from + 2.15, gain: 0.8 });
  });
}

function finish(skipped) {
  if (!showing) return;
  const { film, shot, layer, more, timeline, voices, line } = showing;
  showing = null;
  beforeDrawing.delete(draw);
  film?.end(0.4);
  shot?.give(skipped ? 0.7 : 0.9);
  houseLight(BY, null, 0.5);
  pose(BY, null, 0.4);
  layer.remove();
  line?.drop();
  if (skipped) for (const voice of voices) voice?.stop(0.12);
  if (cover) cover.visible = false;
  try {
    timeline.tell({ what: "over" });
    more?.end?.(skipped);
  } catch (error) {
    console.error("the show around the replay:", error);
  }
  stageOnly(false);
  resumeOthers(BY);
  last.at = frame.to;
}

export function stop() {
  offer?.drop();
  finish(true);
  cover?.removeFromParent();
  cover?.material.dispose();
  stage = offer = cover = latest = null;
}

// ---- what is heard

// How fast things from the record sound, and how far apart, seconds: bells this slow are church bells.
const SOUNDS_LIKE = { boink: ["chest", 0.42, 0.9], slap: ["slap", 0.4, 0.8], ring: [null, 0.16, 0.16] }, APART = { boink: 0.3, slap: 0.4, ring: 0.45 };
const RIPPLES = [784, 880, 987.8, 1174.7, 1318.5, 1568, 1760, 1975.5, 2349.3];

function sounds(one) {
  const { piece, timeline, facts, notes, voices } = one, { at } = timeline;
  const say = (name, more, later = 0) => voices.push(play(name, { by: BY, at: clock() + later, ...more }));
  say("replay_rewind", { gain: 0.5 });
  timeline.on("cut", () => {
    if (!one.more) say("whoosh", { gain: 0.5, rate: 0.8 });
    say("replay_rise", { gain: 0.32 }, at.hit - timeline.now() - 2.1);
    // the hits of the record, slowed down, each at its moment
    const next = {};
    for (const { at: when, what, speed = 0, side } of [...piece.events].sort((a, b) => a.at - b.at)) {
      const [name, rate, gain] = SOUNDS_LIKE[what] ?? [], due = timeline.course.when(when);
      if (!rate || when < notes.hit - 0.01 || due < (next[what] ?? 0) || speed < 0.12) continue;
      next[what] = due + APART[what];
      const bell = side > 0 ? "bell_left" : "bell_right";
      say(name ?? bell, { rate, gain: gain * clamp(speed / 0.5, 0.35, 1), pan: name ? 0 : 0.35 * side, take: name ? null : 1 }, due - timeline.now());
    }
  });
  timeline.on("hit", () => {
    say("replay_boom", { gain: 0.9 }, at.peak - timeline.now() - 0.05);
    say("oof", { rate: 0.36, gain: 0.7 }, at.peak - timeline.now() + 0.12);
  });
  // they clap, faster and louder, until the verdict is there
  timeline.on("freeze", () => {
    for (let later = HOLD_S - 0.1, gap = 0.1; later > -0.2; later -= gap *= 1.17) say("replay_clap", { gain: 0.42 + 0.3 * later / HOLD_S, pan: 0.5 * Math.random() - 0.25 }, Math.max(0, later));
  });
  timeline.on("thaw", () => {
    const out = facts.past > OUT_M;
    for (const [rate, pan, later] of [[0.94, -0.5, 0.02], [1.12, 0.45, 0.06], [1.27, 0.1, 0]]) say("ooh", { rate: out ? rate : rate * 0.8, pan, gain: 0.34 }, later);
  });
  timeline.on("ripple", (number) => {
    if (timeline.now() > at.thaw - 0.05) say("chime", { hz: RIPPLES[Math.min(number, RIPPLES.length) - 1], gain: 0.13 });
  });
  timeline.on("rest", () => {
    const notesOf = facts.record && facts.best !== null ? [784, 987.8, 1174.7, 1568] : [784, 1174.7];
    notesOf.forEach((hz, i) => say("chime", { hz, gain: 0.16 }, 0.09 * i));
  });
}

// A tape that is wound back: chatter that climbs and falls with the speed of the reels, between two clicks of the machine.
addSound("replay_rewind", {
  *make(rate) {
    const long = 1.05, out = new Float32Array(Math.ceil(rate * long)), random = dice(5), noise = dice(9), talk = wander(random, 27, long), pitch = wander(random, 19, long);
    const voice = band(rate, 1500, 1400), hiss = band(rate, 3600, 2600), click = band(rate, 900, 500);
    let phase = 0;
    yield* fill(out, rate, (t) => {
      const reel = ease(t / 0.2) * (1 - ease((t - 0.72) / 0.26)), hz = 260 + 900 * reel * (1 + 0.35 * pitch(t));
      phase += hz / rate;
      const saw = 2 * (phase % 1) - 1, knock = Math.exp(-t * 90) + 1.3 * Math.exp(-Math.abs(t - 0.95) * 90);
      return reel * (voice(saw) * Math.max(0, 0.35 + 0.9 * talk(t)) * 1.3 + 0.35 * hiss(noise.bell())) + 1.6 * click(noise.bell() * knock);
    });
    return level(out, 0.8);
  },
});

// Something enormous, far down. The knock and the rush in it are for the speakers of phones, which cannot reach there.
addSound("replay_boom", {
  *make(rate) {
    const out = new Float32Array(Math.ceil(rate * 2.4)), noise = dice(3), soft = dull(rate, 900);
    let phase = 0;
    yield* fill(out, rate, (t) => {
      phase += TAU * (33 + 40 * Math.exp(-t * 7)) / rate;
      const body = Math.sin(phase) * Math.exp(-t * 1.9) * ease(t / 0.012), knock = Math.sin(TAU * 210 * t * (1 + 0.6 * Math.exp(-t * 20))) * Math.exp(-t * 14) * ease(t / 0.004);
      return Math.tanh(2.2 * body) + knock + 1.4 * soft(noise.bell()) * Math.exp(-t * 9);
    });
    return level(out, 0.95);
  },
});

// It draws near.
addSound("replay_rise", {
  *make(rate) {
    const long = 2.15, out = new Float32Array(Math.ceil(rate * long)), noise = dice(7), air = band(rate, 300, 200);
    let phase = 0;
    yield* fill(out, rate, (t) => {
      const x = t / long;
      if (Math.round(t * rate) % 64 === 0) air.tune(220 + 1500 * x * x, 160 + 700 * x);
      phase += TAU * (70 + 60 * x * x) / rate;
      return x * x * (1 - ease((x - 0.97) / 0.03)) * (0.8 * air(noise.bell()) + 0.35 * Math.sin(phase) * (1 + 0.5 * Math.sin(TAU * 7 * t * (1 + x))));
    });
    return level(out, 0.8);
  },
});

// A hall full of people who clap once, nearly together.
addSound("replay_clap", {
  takes: [1, 2, 3, 4],
  *make(rate, take) {
    const out = new Float32Array(Math.ceil(rate * 0.34)), random = dice(20 + take);
    for (let person = 0; person < 22; person++) {
      const at = Math.floor(rate * (0.045 + 0.016 * random.bell())), loud = 0.35 + random.even(), hands = band(rate, 900 + 1100 * random.even(), 700), quick = 130 + 90 * random.even();
      for (let i = Math.max(0, at), long = Math.min(out.length, i + rate * 0.05); i < long; i++) out[i] += loud * hands(random.bell()) * Math.exp(-(i - at) / rate * quick);
      yield;
    }
    const far = dull(rate, 5200);
    for (let i = 0; i < out.length; i++) out[i] = far(out[i]);
    return level(out, 0.85);
  },
});

// ---- the light on his skin

// How far the light reaches round the place, metres; how many waves there can be at once; a square of the net.
const REACH = 0.25, FRONTS = 6, NET = 0.025;
let cover = null;

// A second skin just over his own. It shows what is under it, bent and lit where a wave runs through, with a net of light that
// makes seen how he moves.
const COVER_VERTEX = `
#include <skinning_pars_vertex>
${BEND_CODE}
varying vec3 vRest, vOut;
vec3 slid(float bone) {
  vec3 grows;
  return ((bone == 0.0 ? stillMove(position, grows) : getBoneMatrix(bone)) * vec4(position, 1.0)).xyz - position;
}
void main() {
  vRest = position;
  vOut = normal;
  vec3 at = position + slid(skinIndex.x) * skinWeight.x + slid(skinIndex.y) * skinWeight.y + slid(skinIndex.z) * skinWeight.z + slid(skinIndex.w) * skinWeight.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  gl_Position.z -= 0.004 * gl_Position.w;
}`;
const COVER_FRAGMENT = `
uniform sampler2D uSeen;
uniform vec3 uFrom;
uniform vec2 uFronts[${FRONTS}];
uniform float uNet;
varying vec3 vRest, vOut;
const vec3 LAMP = vec3(1.0, 0.80, 0.52);
// 1 on the lines of a net, 0 between them, as wide as so many pixels
float lines(vec2 at, float wide) {
  vec2 off = abs(fract(at - 0.5) - 0.5) / max(fwidth(at), vec2(1e-5));
  return 1.0 - smoothstep(wide - 0.5, wide + 0.5, min(off.x, off.y));
}
void main() {
  float far = distance(vRest, uFrom);
  float here = (1.0 - smoothstep(${(0.55 * REACH).toFixed(3)}, ${REACH.toFixed(3)}, far)) * smoothstep(0.05, 0.4, vOut.z) * (1.0 - smoothstep(0.225, 0.25, abs(vRest.x))) * (1.0 - smoothstep(0.05, 0.09, vRest.y));
  if (here < 0.004) discard;
  vec2 way = vec2(dFdx(far), dFdy(far));
  float finely = max(length(way), 1e-6);
  way /= finely;
  float bent = 0.0, lit = 0.0;
  for (int i = 0; i < ${FRONTS}; i++) {
    // a crest, and two smaller ones that follow it
    for (int k = 0; k < 3; k++) {
      float s = (far - uFronts[i].x + 0.048 * float(k)) / 0.021, strong = uFronts[i].y * (1.0 - 0.36 * float(k)) * step(0.048 * float(k), uFronts[i].x);
      bent += strong * s * exp(-s * s);
      lit += strong * (0.55 * exp(-34.0 * s * s) + 0.24 * exp(-1.6 * s * s));
    }
  }
  // six arrow heads that run ahead of the first
  float off = (fract(atan(vRest.y - uFrom.y, vRest.x - uFrom.x) * 0.95493) - 0.5) * far * 1.0472, ahead = abs(far - uFronts[0].x - 0.030 + abs(off));
  float head = (1.0 - smoothstep(0.0016, 0.0016 + 1.5 * finely, ahead)) * (1.0 - smoothstep(0.0125, 0.0125 + 1.5 * finely, abs(off))) * smoothstep(0.035, 0.06, uFronts[0].x) * min(1.0, 1.6 * uFronts[0].y);
  vec2 size = vec2(textureSize(uSeen, 0));
  vec3 seen = texture2D(uSeen, (gl_FragCoord.xy - way * bent * here * 0.0150 / finely) / size).rgb;
  // the light comes from over his right shoulder
  seen *= 1.0 + 0.55 * bent * here * dot(way, vec2(-0.45, 0.89));
  float net = lines(vRest.xy / ${NET.toFixed(3)}, 0.5) * uNet;
  float light = here * (0.85 * lit + net * (0.20 + 0.9 * min(lit, 1.0)));
  gl_FragColor = vec4(mix(seen * (1.0 + 1.15 * light * LAMP) + 0.16 * light * LAMP, vec3(1.0, 0.953, 0.878), 0.92 * head * here), 1.0);
}`;

function coverHim({ parts: { body }, scene, prepare: ready }) {
  const uniforms = { ...bends, uFrom: { value: vector() }, uFronts: { value: Array.from({ length: FRONTS }, () => new THREE.Vector2()) }, uNet: { value: 0 } };
  const mesh = new THREE.SkinnedMesh(body.geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: COVER_VERTEX, fragmentShader: COVER_FRAGMENT, transparent: true, depthWrite: false }));
  uniforms.uSeen = seeThrough(BY, mesh);
  mesh.bind(body.skeleton, body.bindMatrix);
  mesh.frustumCulled = false;
  mesh.renderOrder = 100;
  scene.add(mesh);
  mesh.visible = false;
  ready(mesh);
  return mesh;
}

// The waves, by the time of the record: one from the hit, and a smaller one for each time that he comes back.
function light({ notes: { place, peak, wave, turns }, timeline }) {
  const { uFrom, uFronts, uNet } = cover.material.uniforms, film = timeline.film(), now = timeline.now(), { at } = timeline;
  cover.visible = now > at.cut;
  uFrom.value.fromArray(place);
  uNet.value = ease((now - at.cut - 0.2) / 0.9) * (1 - ease((now - at.rest) / 1.1));
  const begun = [[peak - 0.03, 1], ...turns.filter((turn) => turn > peak + 0.05).map((turn, i) => [turn, 0.62 * 0.8 ** i])].filter(([when]) => film > when).slice(-FRONTS);
  uFronts.value.forEach((front, i) => {
    const [when, strong] = begun[i] ?? [0, 0], far = wave * (film - when);
    front.set(far, now < at.cut ? 0 : strong * ease(far / 0.02) * Math.exp(-far / 0.3) * (1 - ease((far - 0.7 * REACH) / (0.3 * REACH))));
  });
}

// ---- what is drawn on the picture

// Beyond this it is out, metres. A lamp of the string for every so many seconds of the record. An arrow is as long as the way
// that he goes in so many seconds.
const OUT_M = 0.02, LAMP_S = 0.022, MOST_LAMPS = 40, ARROW_S = 0.12;
const INK = "#35190c", RED = "#a01f16", GREEN = "#23593a", PAPER = "#fff3e0", SERIF = "700 1px Caladea, Cambria, Georgia, serif", SANS = "600 1px system-ui, sans-serif";
const font = (face, size) => face.replace("1px", `${size.toFixed(1)}px`);
const nameOf = (region) => (region.startsWith("belly") ? "belly" : region);

const STYLE = `
.replay { position: fixed; inset: 0; pointer-events: none; transition: opacity 0.35s; }
.replay-strip { position: absolute; left: 50%; top: var(--top); translate: -50% 0; box-sizing: border-box; width: 27rem; max-width: calc(100% - var(--left) - var(--right));
  filter: drop-shadow(0 0.125rem 0.5rem rgb(12 7 4 / 0.55)); }
.replay-strip div { display: grid; grid-template-columns: repeat(4, 1fr); padding: 0.3125rem 0.5rem 0.25rem; color: ${INK}; background: var(--paper);
  clip-path: polygon(0.5rem 0, calc(100% - 0.5rem) 0, 100% 0.5rem, 100% calc(100% - 0.5rem), calc(100% - 0.5rem) 100%, 0.5rem 100%, 0 calc(100% - 0.5rem), 0 0.5rem); }
.replay-strip p { margin: 0; text-align: center; font-size: 0.6875rem; line-height: 1.15; white-space: nowrap; }
.replay-strip b { font: var(--serif); font-size: 1.5rem; font-variant-numeric: lining-nums tabular-nums; }
.replay-strip small { display: block; font-size: 0.6875rem; opacity: 0.8; }
.replay-strip .there b { color: ${RED}; }
.replay-strip canvas { position: static; grid-column: 1 / -1; width: 100%; height: 1.75rem; }`;

// The bulbs are drawn once and then stamped.
function bulb() {
  const size = 64, picture = Object.assign(document.createElement("canvas"), { width: size, height: size }), ctx = picture.getContext("2d");
  const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of [[0, "#fffdf4"], [0.17, "#fff0cc"], [0.26, "rgb(255 205 128 / 0.75)"], [0.5, "rgb(255 178 92 / 0.24)"], [1, "rgb(255 160 70 / 0)"]]) glow.addColorStop(at, color);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  return picture;
}

class Layer {
  constructor(facts, notes, timeline) {
    Object.assign(this, { facts, notes, timeline, lamps: [], bulb: bulb(), counted: 0, countedAt: -9 });
    // where the skin hangs at rest, where it is and how fast it goes; still: where it would be if nothing wobbled, and hangs: from
    // there to where it hangs. He shifts his weight meanwhile, and what is drawn on him goes with him
    for (const one of ["home", "spot", "go", "still", "hangs"]) this[one] = vector();
    // the line lies across the way it went, as the picture shows it; the end with the measure is on the right, or below
    const { x, y } = notes.axis, flat = Math.hypot(x, y);
    this.across = flat > 0.25 ? vector(y / flat, -x / flat, 0) : vector(1, 0, 0);
    this.upright = Math.abs(this.across.y) > 0.7;
    this.reach = this.upright ? 0.08 : 0.1;
    if (this.upright ? this.across.y > 0 : this.across.x < 0) this.across.negate();
    const units = [["g", "jolt"], ["km/h", `${nameOf(facts.region)} speed`], ["", "ripples"], ["s", "to rest"]];
    this.whole = Object.assign(document.createElement("div"), { className: "replay", ariaHidden: "true" });
    this.whole.innerHTML = `<style>${STYLE}</style><canvas></canvas><div class="replay-strip" hidden><div>${units.map(([unit, label]) => `<p><b>0</b> ${unit}<small>${label}</small></p>`).join("")}<canvas></canvas></div></div>`;
    [this.sheet, this.paper] = this.whole.querySelectorAll("canvas");
    this.strip = this.whole.querySelector(".replay-strip");
    this.cells = [...this.whole.querySelectorAll("p")];
    document.getElementById("ui").before(this.whole);
    const rise = { duration: STILL.matches ? 80 : 420, easing: "cubic-bezier(0.2, 1.2, 0.4, 1)" };
    timeline.on("cut", () => {
      this.strip.hidden = false;
      this.strip.animate([{ opacity: 0, transform: STILL.matches ? "none" : "translateY(-130%)" }, { opacity: 1, transform: "none" }], rise);
    });
    timeline.on("ripple", (number) => Object.assign(this, { counted: number, countedAt: timeline.now() }));
  }

  // Everything but the numbers goes.
  leave() {
    this.whole.style.opacity = 0;
  }

  remove() {
    this.leave();
    setTimeout(() => this.whole.remove(), STILL.matches ? 0 : 350);
  }

  // Puts down where the skin was at every LAMP_S of the first swing, and where it is and how fast it goes now.
  follow(film, puts) {
    const { notes: { skin, from, hit, far, rest }, lamps, home, spot, go, still, hangs } = this, first = Math.max(from, hit - 0.06);
    if (!this.known) {
      puts.at(rest);
      whereIs(skin, hangs).sub(stillAt(skin, still));
      this.known = true;
    }
    while (lamps.length < MOST_LAMPS && first + lamps.length * LAMP_S <= Math.min(film, far)) {
      puts.at(first + lamps.length * LAMP_S);
      lamps.push(whereIs(skin, vector()).sub(stillAt(skin, still)));
    }
    puts.at(film - 0.004);
    whereIs(skin, go);
    puts.at(film);
    whereIs(skin, spot);
    go.subVectors(spot, go).divideScalar(0.004);
    home.addVectors(stillAt(skin, still), hangs);
  }

  draw() {
    const { sheet, timeline } = this, ratio = Math.min(devicePixelRatio, 2), w = innerWidth, h = innerHeight;
    if (sheet.width !== Math.round(w * ratio) || sheet.height !== Math.round(h * ratio)) [sheet.width, sheet.height] = [Math.round(w * ratio), Math.round(h * ratio)];
    const ctx = sheet.getContext("2d"), u = clamp(Math.min(w, h) / 390, 0.85, 1.7);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (timeline.now() < timeline.at.cut) return this.drawBack(ctx, u);
    this.drawLine(ctx, u);
    this.drawLamps(ctx, u);
    this.drawArrow(ctx, u);
    this.drawVerdict(ctx, u);
    this.drawCount(ctx, u);
    this.write();
  }

  // While he is wound back: the two triangles from the front of the machine, which run on the spot. They are over the captions,
  // where the numbers will be, in a wide window beside him, and gone before the curtain comes.
  drawBack(ctx, u) {
    const now = this.timeline.now(), size = 17 * u, middle = (innerWidth > innerHeight ? 0.8 : 0.5) * innerWidth, y = 3.5 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    if (STILL.matches) return;
    ctx.save();
    ctx.globalAlpha = 0.92 * ease(now / 0.12) * (1 - ease((now - BACK_S + 0.2) / 0.15));
    ctx.lineJoin = "round";
    ctx.fillStyle = PAPER;
    ctx.shadowColor = "rgb(12 7 4 / 0.6)";
    ctx.shadowBlur = 10 * u;
    for (const i of [0, 1]) {
      const x = middle + (i ? 1 : -1) * 0.95 * size - 3 * u * Math.sin(TAU * (3 * now - 0.2 * i));
      ctx.beginPath();
      ctx.moveTo(x - 0.8 * size, y);
      ctx.lineTo(x + 0.8 * size, y - size);
      ctx.lineTo(x + 0.8 * size, y + size);
      ctx.fill();
    }
    ctx.restore();
  }

  // Where a place of the page's space is in the window.
  see(at, more = null, far = 0) {
    spare.copy(at);
    if (more) spare.addScaledVector(more, far);
    return onScreen(spare, new THREE.Vector2());
  }

  // The line that it must not cross: chalk, at the height where he hangs at rest.
  drawLine(ctx, u) {
    const { home, across, reach, timeline: { at }, timeline } = this, now = timeline.now(), grown = ease((now - at.cut - 0.7) / 0.7), left = 1 - ease((now - at.rest - 0.4) / 0.6);
    if (grown <= 0 || left <= 0) return;
    const from = this.see(home, across, -0.1), to = this.see(home, across, reach);
    ctx.save();
    ctx.globalAlpha = left;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(lerp(from.x, to.x, grown), lerp(from.y, to.y, grown));
    ctx.setLineDash([9 * u, 6 * u]);
    ctx.lineWidth = 4.5 * u;
    ctx.strokeStyle = "rgb(30 12 4 / 0.35)";
    ctx.stroke();
    ctx.lineWidth = 2.4 * u;
    ctx.strokeStyle = "#fffaf0";
    ctx.stroke();
    ctx.restore();
  }

  drawLamps(ctx, u) {
    const { lamps, spot, still, timeline: { at }, timeline } = this, now = timeline.now(), left = 1 - 0.55 * ease((now - at.thaw - 0.5) / 1) - 0.45 * ease((now - at.rest - 0.4) / 0.6);
    if (now < at.hit - 0.4 || left <= 0) return;
    const seen = lamps.map((lamp) => this.see(spare2.addVectors(still, lamp))), here = this.see(spot), size = 15 * u;
    ctx.save();
    ctx.globalAlpha = left;
    if (seen.length > 1) {
      ctx.beginPath();
      seen.forEach(({ x, y }, i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (now < at.freeze) ctx.lineTo(here.x, here.y);
      ctx.lineWidth = 1.6 * u;
      ctx.strokeStyle = "rgb(24 34 18 / 0.7)";
      ctx.stroke();
    }
    for (const { x, y } of seen) ctx.drawImage(this.bulb, x - size / 2, y - size / 2, size, size);
    const big = 1.9 * size;
    ctx.globalAlpha = 1 - ease((now - at.rest) / 0.6);
    ctx.drawImage(this.bulb, here.x - big / 2, here.y - big / 2, big, big);
    ctx.restore();
  }

  // Which way it goes and how fast: as long as it goes in ARROW_S.
  drawArrow(ctx, u) {
    const { spot, go, facts, notes, timeline: { at }, timeline } = this, now = timeline.now(), speed = facts.speed * reading(notes.rate, timeline.film());
    if (now < at.hit || now > at.rest || speed < 0.1) return;
    const from = this.see(spot), to = this.see(spot, go, ARROW_S), x = to.x - from.x, y = to.y - from.y, long = Math.hypot(x, y);
    if (long < 12 * u) return;
    const wide = clamp(0.15 * long, 4 * u, 10 * u), head = Math.min(2.4 * wide, 0.55 * long);
    ctx.save();
    ctx.translate(from.x, from.y);
    ctx.rotate(Math.atan2(y, x));
    ctx.beginPath();
    ctx.moveTo(7 * u, -0.35 * wide);
    ctx.lineTo(long - head, -0.5 * wide);
    ctx.lineTo(long - head, -1.35 * wide);
    ctx.lineTo(long, 0);
    ctx.lineTo(long - head, 1.35 * wide);
    ctx.lineTo(long - head, 0.5 * wide);
    ctx.lineTo(7 * u, 0.35 * wide);
    ctx.closePath();
    ctx.lineJoin = "round";
    for (const [thick, color] of [[7, "rgb(30 12 4 / 0.35)"], [4.5, PAPER]]) {
      ctx.lineWidth = thick * u;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    ctx.fillStyle = RED;
    ctx.fill();
    ctx.restore();
    if (now >= at.freeze) return;
    const [left, top] = this.upright ? [(from.x + to.x) / 2, Math.max(from.y, to.y) + 32 * u] : [to.x + 52 * u, to.y + 6 * u];
    this.tag(ctx, u, left, top, (3.6 * speed).toFixed(1), "km/h", INK, 15);
  }

  // How far it is past the line, measured while everything stands still, and then the word.
  drawVerdict(ctx, u) {
    const { home, across, notes: { axis }, facts: { past }, timeline: { at }, timeline } = this, now = timeline.now(), left = 1 - ease((now - at.rest - 0.4) / 0.6);
    const grown = ease((now - at.freeze - 0.25) / (HOLD_S - 0.55)), far = Math.max(0, past) * grown;
    if (now < at.freeze || left <= 0) return;
    ctx.save();
    ctx.globalAlpha = left;
    spare2.copy(home).addScaledVector(across, 0.045);
    const from = this.see(spare2), to = this.see(spare2, axis, far), spoken = now - at.thaw;
    ctx.lineCap = "round";
    for (const [wide, color] of [[4.4, "rgb(30 12 4 / 0.4)"], [2, "#fffaf0"]]) {
      ctx.lineWidth = wide * u;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      const end = this.see(spare2, axis, far), side = this.see(spot2.copy(spare2).addScaledVector(axis, far), across, -0.055);
      ctx.moveTo(end.x + 4 * u, end.y);
      ctx.lineTo(side.x, side.y);
      ctx.stroke();
    }
    const out = past > OUT_M, foot = this.see(home, across, this.reach + 0.01), [x, y] = this.upright ? [foot.x, foot.y + 10 * u] : [to.x + 46 * u, (from.y + to.y) / 2];
    if (spoken < 0) this.tag(ctx, u, x, y, (100 * far).toFixed(1), "cm", INK, 17);
    else {
      const bounce = STILL.matches ? 1 : 1 + 0.9 * Math.exp(-7 * spoken) * Math.cos(15 * spoken);
      ctx.translate(this.upright ? x : x + 12 * u, y);
      ctx.rotate(-0.07);
      ctx.scale(bounce, bounce);
      this.tag(ctx, u, 0, 0, out ? "Out" : "In", out ? `by ${(100 * past).toFixed(1)} cm` : "by a hair", out ? RED : GREEN, 27);
    }
    ctx.restore();
  }

  // The number of each ripple, for a moment.
  drawCount(ctx, u) {
    const { counted, countedAt, home, across, timeline } = this, since = timeline.now() - countedAt;
    if (!counted || since > 0.9 || timeline.now() < timeline.at.thaw) return;
    const { x, y } = this.see(spare2.copy(home).setY(home.y + 0.035), across, this.upright ? -0.11 : -0.085), size = 40 * u * (1 + 0.35 * Math.exp(-9 * since));
    ctx.save();
    ctx.globalAlpha = 1 - ease((since - 0.35) / 0.5);
    ctx.font = font(SERIF, size);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4 * u;
    ctx.strokeStyle = "rgb(30 12 4 / 0.55)";
    ctx.strokeText(counted, x, y);
    ctx.fillStyle = PAPER;
    ctx.fillText(counted, x, y);
    ctx.restore();
  }

  // A paper tag with a word or a number on it and something small after it.
  tag(ctx, u, x, y, word, more, color, size) {
    ctx.save();
    ctx.textBaseline = "alphabetic";
    ctx.font = font(SERIF, size * u);
    const wide = ctx.measureText(word).width;
    ctx.font = font(SANS, 11.5 * u);
    const rest = ctx.measureText(more).width, pad = 8 * u, gap = 4 * u, w = wide + rest + gap + 2 * pad, h = (size + 10) * u, cut = 5 * u, l = x - w / 2, t = y - h / 2;
    ctx.beginPath();
    [[l + cut, t], [l + w - cut, t], [l + w, t + cut], [l + w, t + h - cut], [l + w - cut, t + h], [l + cut, t + h], [l, t + h - cut], [l, t + cut]].forEach(([a, b]) => ctx.lineTo(a, b));
    ctx.closePath();
    ctx.shadowColor = "rgb(12 7 4 / 0.5)";
    ctx.shadowBlur = 8 * u;
    ctx.shadowOffsetY = 2 * u;
    const paper = ctx.createLinearGradient(0, t, 0, t + h);
    paper.addColorStop(0, "#ffefd4");
    paper.addColorStop(1, "#f7d3a0");
    ctx.fillStyle = paper;
    ctx.fill();
    ctx.shadowColor = "transparent";
    const line = y + 0.33 * size * u;
    ctx.fillStyle = color;
    ctx.font = font(SERIF, size * u);
    ctx.fillText(word, l + pad, line);
    ctx.fillStyle = INK;
    ctx.font = font(SANS, 11.5 * u);
    ctx.fillText(more, l + pad + wide + gap, line);
    ctx.restore();
  }

  // The strip at the top: the numbers as they come, and the needle.
  write() {
    const { cells, facts, notes, timeline, counted } = this, film = timeline.film(), { from, rest, fast, hard, turns } = notes, done = timeline.now() >= timeline.at.rest;
    const speed = reading(fast, film), jolt = reading(hard, film), gone = clamp(film - from, 0, facts.seconds);
    const values = [[facts.g * jolt, 1, jolt > 0.999], [3.6 * facts.speed * speed, 1, speed > 0.999], [done ? facts.ripples : counted, 0, done || counted > 0 && counted === turns.length], [done ? facts.seconds : gone, 1, done]];
    values.forEach(([value, digits, there], i) => {
      const [number] = cells[i].children, text = value.toFixed(digits);
      if (number.textContent !== text) number.textContent = text;
      if (there && !cells[i].classList.contains("there")) {
        cells[i].classList.add("there");
        if (!STILL.matches) number.animate([{ transform: "scale(1.5)" }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(0.2, 1.4, 0.4, 1)" });
      }
    });
    if (done && facts.record && facts.best !== null) cells[0].lastChild.textContent = "personal best";
    this.drawNeedle(film, from, rest);
  }

  drawNeedle(film, from, rest) {
    const { paper, notes: { swing, turns } } = this, ratio = Math.min(devicePixelRatio, 2), w = Math.round(paper.clientWidth * ratio), h = Math.round(paper.clientHeight * ratio);
    if (!w) return;
    if (paper.width !== w || paper.height !== h) [paper.width, paper.height] = [w, h];
    const ctx = paper.getContext("2d"), first = Math.max(0, from - 0.12), most = swing.reduce((top, v) => Math.max(top, Math.abs(v)), 1e-6);
    const at = (time) => [(time - first) / (rest - first) * (w - 8 * ratio) + 2 * ratio, h / 2 - 0.42 * h * reading(swing, time) / most];
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgb(53 25 12 / 0.16)";
    for (let time = from; time < rest; time += 0.1) ctx.fillRect(at(time)[0], 0, ratio, h);
    ctx.fillRect(0, h / 2, w, ratio);
    if (film <= first) return;
    ctx.beginPath();
    for (let time = first; time < film; time += 1 / HZ) ctx.lineTo(...at(time));
    ctx.lineTo(...at(film));
    ctx.lineWidth = 1.8 * ratio;
    ctx.lineJoin = "round";
    ctx.strokeStyle = RED;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(...at(film), 3 * ratio, 0, TAU);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.font = font(SERIF, 11 * ratio);
    ctx.textAlign = "center";
    turns.forEach((turn, i) => {
      if (turn > film) return;
      const [x, y] = at(turn);
      ctx.fillText(i + 1, x, y < h / 2 ? h - 2 * ratio : 10 * ratio);
    });
  }
}
const spare = vector(), spare2 = vector(), spot2 = vector();

// Where a place at rest is as he holds himself now, all wobbling aside.
function stillAt([x, y, z], out) {
  const [hips, chest] = shareAt(y);
  return bends.uBends.value ? moveStill(x, y, z, hips, chest, out) : out.set(x, y, z);
}

// Right before each picture, when the camera is where it will be.
function draw() {
  const { film, layer, timeline } = showing;
  stage.camera.updateMatrixWorld();
  if (film && timeline.now() >= timeline.at.cut) layer.follow(timeline.film(), film);
  if (cover) light(showing);
  layer.draw();
}
