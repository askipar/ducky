// How he takes it: with dignity. He gives way to the wind, leans into it, tips over a little when it stops, and then stands
// up straight as if nothing had happened. His hat strains, comes off, and lands crooked.
//
//   const act = new Act(by, { landed(), popped() })
//     act.feel(dt, jet)    once a picture: how it blows, see below
//     act.stand(t, to)     for pose(): called for every step
//     act.flinch(hard)     something went bang
//     act.glance(seconds)  he looks at the mouth of the tube for so long
//     act.hold             how hard the hat strains, 0 to 1; act.aloft  whether it is off his head; act.open  whether it sits
//                          so that one can see under it
//   jet: { blow, way, struck, high, mouth, drops }   how hard, 0 to 1; which way, a vector, x to his left; how much of it he
//     gets, 0 to 1; where, 0 at his belt to 1 in his face; where the tube ends; whether the engine has choked
import { strike } from "../../physics.js";

const TAU = 2 * Math.PI, STEP = 1 / 240, { abs, atanh, exp, max, min, random, sign, sin } = Math;
const clamp = (x, low = 0, high = 1) => min(high, max(low, x));
const ease = (low, high, x) => {
  const t = clamp((x - low) / (high - low));
  return t * t * (3 - 2 * t);
};
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// How fast each part of him gets to where he wants it, and how much of that is lost on the way: under 0.7 he overshoots.
const MOVES = { lean: [1.5, 0.42], sway: [1.3, 0.6], rise: [2.4, 0.7], shimmy: [2.0, 0.55], tilt: [2.0, 0.6], bow: [1.6, 0.42], nod: [2.7, 0.5], look: [2.3, 0.62], cock: [2.4, 0.5] };
const NAMES = Object.keys(MOVES);

// The hat: how long it strains before it comes off, seconds of a full blast in the face; how high it goes, how fast it leaves
// him, how long it stays up, how long it hangs there with nothing under it, and how it falls. Metres and seconds.
const STRAINS = 0.95, UP = 0.066, LEAVES = 1.5, STAYS = 1.9, HANGS = 0.20, FALLS = 15, HIGHEST = 0.08;
// After a blast: he catches himself, nothing happens, he stands to attention, he lets go.
const CAUGHT = 0.85, STRAIGHT = 1.25, EASY = 2.75;

export class Act {
  constructor(by, { landed = () => {}, popped = () => {}, straight = () => {} } = {}) {
    Object.assign(this, { by, landed, popped, straight, time: 0, push: 0, brace: 0, dose: 0, since: Infinity, blow: 0, side: 1, face: 0, watches: 0, hold: 0, aloft: false, told: true });
    this.is = Object.fromEntries(NAMES.map((name) => [name, 0]));
    this.speed = Object.fromEntries(NAMES.map((name) => [name, 0]));
    this.goal = Object.fromEntries(NAMES.map((name) => [name, 0]));
    this.hat = { is: "on", since: 0, rise: 0, v: 0, tilt: 0, tilts: 0, tip: 0, tips: 0, sits: { tilt: 0, tip: 0 }, way: 1, load: 0, straightens: Infinity };
  }

  glance(seconds) {
    this.watches = max(this.watches, seconds);
  }

  flinch(hard = 1) {
    const { speed, hat } = this;
    speed.bow -= 1.0 * hard;
    speed.nod -= 1.6 * hard;
    speed.rise += 0.25 * hard;
    if (hat.is === "on") {
      hat.is = "falls";
      hat.v = 0.62 * hard;
      hat.hop = true;
    }
  }

  feel(dt, { blow, way, struck, high, mouth, drops }) {
    const much = calm.matches ? 0.45 : 1, { goal } = this;
    this.time += dt;
    this.since += dt;
    this.watches -= dt;
    const push = this.push = blow * struck, side = this.side += (clamp(way.x / 0.45, -1, 1) - this.side) * (1 - exp(-6 * dt)), face = this.face = ease(0.55, 0.85, high);
    this.brace += (push - this.brace) * (1 - exp(-dt / (push > this.brace ? 0.75 : 0.32)));
    if (push > 0.35) {
      this.dose = min(3, this.dose + dt);
      if (this.dose > 0.5) [this.since, this.told] = [0, false];
    } else if (this.since > EASY) this.dose = 0;
    const { brace } = this;
    goal.lean = side * (0.11 * push - 0.17 * brace);
    goal.sway = -side * 0.022 * brace;
    goal.bow = -0.10 * push + 0.17 * brace;
    goal.shimmy = side * (0.13 * brace - 0.08 * push);
    goal.tilt = side * 0.05 * brace;
    goal.rise = -0.012 * brace;
    goal.nod = -0.20 * push * face + 0.12 * brace * (1 - face);
    goal.look = side * 0.36 * push * face;
    goal.cock = side * (0.20 * push * face - 0.05 * brace);
    if (this.hat.is === "flies" || this.hat.is === "hangs") {
      // where did it go?
      goal.nod = -0.30;
      goal.look = side * 0.10;
    }
    const over = this.since > CAUGHT;
    if (over && this.dose) {
      const proud = this.since > STRAIGHT && this.since < EASY;
      for (const name of NAMES) goal[name] = 0;
      if (proud) Object.assign(goal, { bow: -0.085, nod: -0.13, rise: 0.016 });
      if (proud && !this.told) {
        this.told = true;
        this.straight();
      }
    } else if (push < 0.05 && this.watches > 0) {
      goal.look = clamp(1.1 * (mouth.x - 0.0), -0.34, 0.34);
      goal.nod = clamp(0.45 * (0.33 - mouth.y), -0.10, 0.20);
    }
    for (const name of NAMES) goal[name] *= much;
    this.lift(dt, push, high, drops);
  }

  lift(dt, push, high, drops) {
    const { hat, side } = this, near = 0.45 + 0.55 * ease(0.15, 0.85, high), pull = max(0, push - 0.45) / 0.55;
    hat.since += dt;
    if (hat.is === "on") {
      hat.load = clamp(hat.load + dt * (pull > 0 ? pull * near / STRAINS : -1.6));
      if (hat.load >= 1) {
        Object.assign(hat, { is: "flies", since: 0, v: LEAVES, load: 0, way: side < 0 ? -1 : 1 });
        hat.tilts += 4 * hat.way;
        this.popped();
      }
      if (this.time > hat.straightens && push < 0.05) this.toss();
    } else if (hat.is === "flies" && (pull === 0 || drops || hat.since > STAYS)) Object.assign(hat, { is: "hangs", since: 0, v: 0 });
    this.hold = hat.load;
    this.aloft = hat.is === "flies" || hat.is === "hangs";
  }

  get open() {
    const { is, load, tilt, tip } = this.hat;
    return is !== "on" || load > 0.02 || abs(tilt) + abs(tip) > 0.03;
  }

  // He throws his head to set the hat right. It nearly works.
  toss() {
    const { hat, speed } = this;
    hat.straightens = Infinity;
    speed.nod -= 2.4;
    speed.cock -= 2.2 * sign(hat.sits.tilt || 1);
    hat.sits.tilt *= 0.35;
    hat.sits.tip *= 0.2;
  }

  land() {
    const { hat, speed, by } = this;
    Object.assign(hat, { is: "on", since: 0, rise: 0, v: 0, load: 0 });
    if (hat.hop) {
      hat.hop = false;
      return;
    }
    hat.sits = { tilt: -hat.way * (0.17 + 0.11 * random()) * (random() < 0.75 ? 1 : -1), tip: 0.03 + 0.13 * random() };
    hat.straightens = this.time + 5 + 2 * random();
    speed.nod += 3.4;
    speed.rise -= 0.35;
    strike(by, "belly_high", 0.45);
    strike(by, "belly_low", 0.35);
    for (const s of ["L", "R"]) strike(by, `bell_${s}`, 0.7);
    this.since = min(this.since, 0.35);
    this.landed();
  }

  stand(t, to) {
    const { is, speed, goal, hat, push, face } = this, shakes = calm.matches ? 0 : 1;
    for (const name of NAMES) {
      const [hz, loss] = MOVES[name], w = TAU * hz;
      speed[name] += ((goal[name] - is[name]) * w * w - 2 * loss * w * speed[name]) * STEP;
      to[name] = is[name] += speed[name] * STEP;
    }
    // it rattles him
    to.cock += shakes * push * (0.012 + 0.030 * face) * sin(TAU * 8.7 * t);
    to.look += shakes * push * 0.035 * face * sin(TAU * 7.1 * t + 1);
    to.tilt += shakes * push * 0.012 * sin(TAU * 7.9 * t + 2);
    this.fly(t, to, shakes);
  }

  fly(t, to, shakes) {
    const { hat, side } = this, up = hat.is !== "on";
    if (hat.is === "flies") {
      hat.v += ((UP - hat.rise) * 420 - 13 * hat.v) * STEP;
      hat.rise += hat.v * STEP;
    } else if (hat.is === "falls" || hat.is === "hangs" && hat.since > HANGS) {
      hat.is = "falls";
      hat.v -= FALLS * STEP;
      hat.rise += hat.v * STEP;
      if (hat.rise <= 0) this.land();
    }
    const strain = ease(0.15, 1, hat.load), blown = hat.is === "flies", { sits } = hat;
    const tilt = blown ? hat.way * (0.40 + 0.10 * sin(TAU * 1.7 * t)) : hat.is === "hangs" ? 0.8 * hat.tilt : sits.tilt + 0.17 * side * strain;
    const tip = blown ? -0.20 + 0.09 * sin(TAU * 2.3 * t + 1) : hat.is === "hangs" ? hat.tip : sits.tip * (1 - strain) - 0.17 * strain;
    const w = TAU * (up ? 2.6 : 4.2), loss = up ? 0.3 : 0.32;
    hat.tilts += ((tilt - hat.tilt) * w * w - 2 * loss * w * hat.tilts) * STEP;
    hat.tilt += hat.tilts * STEP;
    hat.tips += ((tip - hat.tip) * w * w - 2 * loss * w * hat.tips) * STEP;
    hat.tip += hat.tips * STEP;
    const tremble = shakes * (strain * (0.35 + 0.65 * strain) + (blown ? 0.6 : 0));
    to.hatTilt = hat.tilt + tremble * 0.075 * sin(TAU * 8.3 * t);
    to.hatTip = hat.tip + tremble * 0.055 * sin(TAU * 9.7 * t + 1);
    const rise = clamp(hat.rise + 0.016 * strain * (1 + 0.45 * shakes * sin(TAU * 9.1 * t + 2)), 0, 0.97 * HIGHEST);
    to.hatRise = HIGHEST * atanh(rise / HIGHEST);
  }
}
