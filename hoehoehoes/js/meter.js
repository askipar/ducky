// How hard he moves: what he is doing at this moment, and a report when something big is over. It works only while somebody
// wants to know. `by` is always the toy's name.
//
//   onBig(by, fn)   fn(event) once he has all but come to rest after something big. The event says:
//                     kind      "drop" (let go), "boink" (the two sides of the chest hit each other hard), "slap" (the belly
//                               came down on the belt), "laugh", "shake" (all of him at once), else "hit"
//                     region    what moved the most, one of REGIONS below: "chest", "belly_high" and so on
//                     side      "L" his left, "R" his right, "" for the middle
//                     place     [x, y, z], where on him, metres of the page's space
//                     g         the hardest jolt, in times Earth's pull
//                     speed     the fastest, metres per second; stretch: the farthest from its place, metres
//                     ripples   how often it came back before it was still
//                     seconds   how long it took, from the first move until it was still
//                     from, peak, to   when it began, was at its hardest and was over, by now() of clock.js
//                     yours     true if a visitor did it, false if a toy did
//                     boinks, slaps, rings   how many of each there were
//   moves(by)       what moves now: { g, speed, stretch, region, side, regions: { chest_L: { g, speed, stretch }, ... } }, the
//                   largest since the last picture. The same object is kept up to date until the toy is off.
import * as THREE from "../vendor/three/build/three.module.js";
import { frame } from "./clock.js";
import { counts, flesh, handsOff, mass, onStep } from "./physics.js";
import { onReturn, onTell } from "./toys.js";

// Which flesh belongs to which part of him. What has no flesh of its own is one of the things that swing.
export const REGIONS = {
  chest: ["pec", "tip", "inner", "outer"], shoulder: ["top", "lat", "biceps", "triceps"], belly_high: ["rib", "belly"], belly_low: ["navel", "under"],
  flank: ["flank", "handle"], thigh: ["hip", "thigh", "outside"], beard: "chin", bobble: "bobble",
};
const SIDED = ["chest", "shoulder", "flank", "thigh"], EARTH = 9.81;
// Something big starts at START metres per second, or at a gentler START_LOW after a hand let go, and is over when nothing has
// gone faster than END for QUIET seconds, or after LONGEST. It began when things went faster than STIR.
const START = 0.62, START_LOW = 0.42, END = 0.075, QUIET = 0.12, LONGEST = 5.5, STIR = 0.10, LET_GO = 0.35;
// A jolt is taken over JOLT seconds; a ripple counts when it is at least this fast. This much of a hard one makes a boink or a slap.
const JOLT = 0.006, RIPPLE = 0.09, HARD_SLAP = 0.45;

const listeners = new Map(), wanted = new Map(), at = new THREE.Vector3();
let parts = null, jolts = null, was = null, stop = null, lastFrame = -1, big = null, stirred = null, still = 0, held = false, letGoAt = -Infinity, laughedAt = -Infinity;

function begin() {
  if (stop) return;
  parts ??= Object.entries(REGIONS).flatMap(([region, some]) => (SIDED.includes(region) ? ["L", "R"] : [""]).map((side) => ({
    name: side ? `${region}_${side}` : region, region, side, now: { g: 0, speed: 0, stretch: 0 },
    ...(typeof some === "string" ? { thing: mass[some], was: new THREE.Vector3() } : { group: flesh.group(some, side === "L" ? 1 : side === "R" ? -1 : 0) }),
  })));
  jolts ??= new Float64Array(3 * flesh.n);
  was ??= new Float64Array(3 * flesh.n);
  was.set(flesh.speed);
  jolts.fill(0);
  stop = onStep(watch);
}

function end() {
  if (listeners.size || wanted.size) return;
  stop?.();
  stop = big = stirred = null;
}

export function onBig(by, fn) {
  listeners.set(by, fn);
  begin();
}
export function moves(by) {
  if (!wanted.has(by)) wanted.set(by, { g: 0, speed: 0, stretch: 0, region: "", side: "", regions: null });
  begin();
  const one = wanted.get(by);
  one.regions = Object.fromEntries(parts.map(({ name, now }) => [name, now]));
  return one;
}
onReturn((by) => {
  listeners.delete(by);
  wanted.delete(by);
  end();
});

// What else happens meanwhile: main.js tells every toy, and so it tells us.
const TALLY = { boink: "boinks", slap: "slaps", ring: "rings" };
onTell((what, ...rest) => {
  if (what === "laugh") laughedAt = frame.to;
  if (!big || !(what in TALLY)) return;
  big[TALLY[what]]++;
  if (what === "boink" && rest[0]) big.clashed = true;
  if (what === "slap") big.slapped = Math.max(big.slapped, rest[0]);
});

function watch(t, time) {
  const { speed, moved, place } = flesh, blend = Math.min(1, t / JOLT);
  for (let j = 0; j < jolts.length; j++) {
    jolts[j] += blend * ((speed[j] - was[j]) / t - jolts[j]);
    was[j] = speed[j];
  }
  const fresh = frame.to !== lastFrame;
  lastFrame = frame.to;
  let most = null, fastest = 0, hardest = 0;
  for (const part of parts) {
    let g = 0, fast = 0, far = 0, where = -1;
    if (part.thing) {
      const { v, x } = part.thing;
      g = at.subVectors(v, part.was).length() / t / EARTH;
      part.was.copy(v);
      [fast, far] = [v.length(), x.length()];
    } else {
      for (const j of part.group.some) {
        g = Math.max(g, jolts[j] ** 2 + jolts[j + 1] ** 2 + jolts[j + 2] ** 2);
        far = Math.max(far, moved[j] ** 2 + moved[j + 1] ** 2 + moved[j + 2] ** 2);
        const v = speed[j] ** 2 + speed[j + 1] ** 2 + speed[j + 2] ** 2;
        if (v > fast) [fast, where] = [v, j];
      }
      [g, fast, far] = [Math.sqrt(g) / EARTH, Math.sqrt(fast), Math.sqrt(far)];
      // beard and bobble swing long and wide: they do not make something big of it by themselves
      if (fast > fastest) [fastest, most] = [fast, { part, where }];
      hardest = Math.max(hardest, g);
    }
    const { now } = part;
    now.g = fresh ? g : Math.max(now.g, g);
    now.speed = fresh ? fast : Math.max(now.speed, fast);
    now.stretch = fresh ? far : Math.max(now.stretch, far);
  }
  for (const one of wanted.values()) {
    one.g = fresh ? hardest : Math.max(one.g, hardest);
    one.speed = fresh ? fastest : Math.max(one.speed, fastest);
    one.stretch = Math.max(...parts.map(({ thing, now }) => (thing ? 0 : now.stretch)));
    if (most) [one.region, one.side] = [most.part.region, most.part.side];
  }

  const holds = flesh.grips.size > 0;
  if (held && !holds) letGoAt = time;
  held = holds;
  if (fastest > STIR) stirred ??= time;
  else if (!big) stirred = null;
  if (!big && !holds && fastest > (time - letGoAt < LET_GO ? START_LOW : START)) {
    big = { from: letGoAt > (stirred ?? time) - LET_GO && time - letGoAt < LET_GO ? letGoAt : stirred ?? time, peak: time, g: 0, speed: 0, stretch: 0, dropped: time - letGoAt < LET_GO,
            yours: false, boinks: 0, slaps: 0, rings: 0, slapped: 0, clashed: false, best: new Map(), turns: new Map(),
            // a shake sets all of him going at once
            shaken: parts.filter(({ thing, now }) => !thing && now.speed > 0.5 * fastest).length > 7 };
  }
  if (!big) return;
  big.yours ||= counts() && handsOff() < 3;
  big.g = Math.max(big.g, hardest);
  if (fastest > big.speed) {
    // the thing itself, where it is at its fastest
    Object.assign(big, { speed: fastest, peak: time, place: [0, 1, 2].map((k) => place[most.where + k] + moved[most.where + k]) });
  }
  for (const part of parts) {
    if (part.thing) continue;
    big.stretch = Math.max(big.stretch, part.now.stretch);
    const mean = flesh.mean(part.group, speed, at), size = mean.length();
    if (size > (big.best.get(part) ?? 0)) big.best.set(part, size);
    // it comes back when it goes against the way it last went
    const turn = big.turns.get(part) ?? { way: new THREE.Vector3(), times: 0 };
    big.turns.set(part, turn);
    if (size < RIPPLE) continue;
    if (turn.way.dot(mean) < 0) turn.times++;
    turn.way.copy(mean);
  }
  still = fastest < END ? still + t : 0;
  if (still < QUIET && time - big.from < LONGEST) return;
  report(time - still);
}

function report(to) {
  const { best, turns, dropped, clashed, shaken, slapped, ...rest } = big, laughed = laughedAt > rest.from - LET_GO;
  const [part] = [...best].sort((a, b) => b[1] - a[1])[0];
  const kind = laughed ? "laugh" : dropped ? "drop" : clashed ? "boink" : slapped > HARD_SLAP ? "slap" : shaken ? "shake" : "hit";
  const event = { kind, region: part.region, side: part.side, ripples: turns.get(part).times, seconds: to - rest.from, to, ...rest };
  big = stirred = null;
  for (const [by, fn] of [...listeners]) {
    try {
      fn({ ...event });
    } catch (error) {
      console.error(`${by} could not take what happened:`, error);
    }
  }
}
