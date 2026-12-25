// What he makes of the weather. Each storm ends with a flake of its own: a big one that takes its time, while the music box runs
// down and stops one note short. It lands on his moustache with that note. What he does then takes turns: he is delighted; he has to
// sneeze, which clears the snow off him and fogs the glass; he blows it away and it comes back.
//
//   const him = new Acting({ by, box, crystal, held, glass, push, shed, loosen, puff })
//     crystal is the mesh of the flake; push(share) moves the camera nearer (1) or back (0); shed(share) throws the snow off him,
//     loosen(where, [vx, vy]) a lump of it off one of the PLACES of snow.js; puff(count, [x, y, z], round, [vx, vy, vz], wild) sets flakes free in the water
//   him.arrive()          he finds himself in a globe
//   him.shaken()          once a picture while it is shaken
//   him.calm()            it has been put down
//   him.look([x, y], seconds)   something is there; hey("ooh") he says so
//   him.leave()           drops what he is at
//   him.update(his)       once a picture
import { caption } from "../tray.js";
import { now } from "../../clock.js";
import { handsOff, laugh, strike, twitch, whereIs } from "../../physics.js";
import { pose } from "../../poses.js";
import { play } from "../../sound.js";
import { allToys, isOn } from "../../toys.js";

const { sin, cos, min, max, hypot, atan2, exp, PI } = Math;
// The middle of his moustache at rest, and how far in front of the skin the flake lies on it.
const LIP = [0, 0.292, 0.185], ON = 0.042, EYES = [0, 0.37, 0.05];
// Seconds after the globe is put down: he looks up; he is cold; the flake sets off; and it lands. The music starts and ends with it.
const LOOKS = 0.9, SHIVERS = 3.1, COMES = 4.6, LANDS = 10.2, MUSIC = 0.7;
const TURNS = ["delight", "sneeze", "blow"];
// How much of the globe's rolling he goes along with for whoever asked for less motion.
const still = matchMedia("(prefers-reduced-motion: reduce)"), CALMER = 0.3;
// While another toy is on all of him has to be seen, and nobody goes near his face for a flake.
const alone = (by) => !allToys().some(({ name, always }) => !always && name !== by && isOn(name));

export class Acting {
  constructor(parts) {
    Object.assign(this, parts, { todo: [], t: 0, aim: {}, is: {}, quick: 6, cold: 0, dance: 0, flake: null, storms: 0, fogged: 0, words: null, busy: false });
    const { is } = this;
    let last = 0;
    pose(this.by, (t, to) => {
      const dt = min(0.05, max(0, t - last)), ease = 1 - exp(-this.quick * dt), { aim, held } = this, over = (still.matches ? CALMER : 1) * held.roll;
      last = t;
      for (const name of ["nod", "look", "cock", "bow", "rise", "sway", "shimmy", "tilt"]) to[name] = is[name] = (is[name] ?? 0) + ((aim[name] ?? 0) - (is[name] ?? 0)) * ease;
      // he keeps his balance, he shivers, and he sways his shoulders when he is happy
      to.lean = 0.5 * over;
      to.cock += 0.8 * over;
      to.shimmy += this.cold * 0.030 * sin(2 * PI * 9.5 * t) + this.dance * 0.13 * sin(2 * PI * 1.9 * t);
      to.tilt = is.tilt + this.cold * 0.012 * sin(2 * PI * 9.5 * t + 1) + this.dance * 0.05 * cos(2 * PI * 1.9 * t);
    }, 0.6);
  }

  // Runs fn so many seconds from now, by his time, unless he is interrupted.
  after(seconds, fn) { this.todo.push({ at: this.t + seconds, fn }); }
  hold(aim, quick = 6) { Object.assign(this, { aim, quick }); }
  say(sound, gain = 0.8, rate = 1) { play(sound, { by: this.by, gain, rate }); }

  leave() {
    if (this.flake?.on) this.puff(8, this.flake.at, 0.03, [0, 0.1, 0.1], 0.2);
    Object.assign(this, { todo: [], flake: null, cold: 0, dance: 0, busy: false });
    this.crystal.visible = false;
    this.words?.drop();
    this.box.stop();
    this.hold({});
    this.push(0);
  }

  look([x, y], seconds, quick = 9) {
    if (this.busy) return;
    this.hold({ look: 1.1 * atan2(x, 0.75), nod: -0.8 * atan2(y - EYES[1], 0.75) }, quick);
    this.after(seconds, () => this.busy || this.hold({}, 5));
  }

  arrive() {
    // left, right, and then up: where am I?
    this.after(1.0, () => this.hold({ look: -0.42, cock: -0.06 }, 10));
    this.after(1.75, () => this.hold({ look: 0.42, cock: 0.06 }, 10));
    this.after(2.6, () => { this.hold({ nod: -0.26 }, 6); this.say("ooh", 0.6); });
    this.after(4.3, () => this.hold({}, 4));
  }

  shaken() {
    if (this.busy !== "shaken") {
      this.leave();
      this.busy = "shaken";
      this.hold({ rise: -0.03, bow: 0.05, nod: 0.10 }, 9);
      this.after(0.10, () => this.say(this.storms % 2 ? "oof" : "hey", 0.7));
    }
  }

  calm() {
    this.leave();
    this.busy = "calm";
    const turn = TURNS[this.storms++ % TURNS.length];
    // still giddy
    this.hold({ sway: 0.05, cock: -0.14, nod: 0.05 }, 5);
    this.after(0.45, () => this.hold({ sway: -0.04, cock: 0.10 }, 5));
    this.after(LOOKS, () => { this.hold({ nod: -0.30, look: 0.10 }, 4); this.say("ooh", 0.55); });
    this.after(LOOKS + 1.3, () => this.hold({ nod: -0.22, look: -0.16 }, 3));
    this.after(SHIVERS, () => { this.hold({ bow: 0.06, nod: 0.14, rise: -0.012 }, 9); this.cold = 1; this.say("brr", 0.75); });
    this.after(SHIVERS + 0.95, () => { this.cold = 0; this.hold({}, 5); });
    const from = now() + MUSIC;
    this.box.wind(from, LANDS - MUSIC - 0.6);
    this.after(COMES, () => this.drift(LANDS - COMES, () => this.landed(turn)));
    this.after(COMES + 1.6, () => { if (handsOff() > 3 && alone(this.by)) this.push(1); });
  }

  // The flake comes down like a leaf, wide at first, and settles on his lip. He does not take his eyes off it.
  drift(seconds, then, from = [0.30, 0.70, 0.42], swings = 2.25) {
    this.flake = { t: 0, seconds, from, swings, then, at: [...from], turn: 0, on: false, falls: true };
    this.crystal.visible = true;
  }

  lip() {
    const { x, y, z } = whereIs(LIP);
    return [x, y, z + ON];
  }

  landed(turn) {
    const { flake } = this;
    Object.assign(flake, { falls: false, on: true });
    this.box.last(now() + 0.01);
    // nobody moves
    this.hold({ nod: 0.10 }, 14);
    this[turn]();
  }

  delight() {
    this.after(1.05, () => { this.hold({ nod: 0.03, cock: 0.24, rise: 0.03 }, 7); this.say("mmm", 0.35); });
    // his chest cannot keep still for joy, and the snow on it jumps
    this.after(1.75, () => { this.dance = 0.8; this.hold({ nod: -0.05, rise: 0.015 }, 7); });
    for (let k = 0; k < 7; k++) this.after(1.85 + 0.26 * k, () => this.pop(k % 2 ? -1 : 1));
    this.after(3.9, () => { this.push(0); this.dance = 0.5; this.hold({ nod: -0.10 }, 6); laugh(this.by); });
    this.after(5.5, () => { this.dance = 0; this.melt(); this.hold({}, 4); });
  }

  pop(side) {
    twitch(side, this.by);
    this.loosen(side > 0 ? "chest_L" : "chest_R", [0.35 * side, -0.3]);
  }

  blow() {
    // out of the corner of his mouth, and up it goes
    const puff = (seconds) => {
      this.say("phew", 0.8);
      this.hold({ nod: -0.16, bow: 0.05 }, 12);
      this.after(0.14, () => {
        const [x, y, z] = this.lip();
        this.puff(14, [x, y, z], 0.03, [0, 0.9, 0.7], 0.25);
        Object.assign(this.flake, { on: false });
        this.drift(seconds, () => this.stays(), [0.05, 0.74, 0.48], 1.25);
      });
    };
    this.after(1.0, () => this.hold({ nod: 0.02, cock: -0.10 }, 9));
    this.after(1.7, () => puff(3.4));
  }

  // The same spot again. He gives in.
  stays() {
    Object.assign(this.flake, { falls: false, on: true });
    this.box.last(now() + 0.01);
    this.hold({ nod: 0.10 }, 16);
    this.after(1.15, () => { this.hold({ look: -0.02, nod: 0.02, tilt: 0.05 }, 9); this.say("mmm", 0.3, 0.88); });
    this.after(2.2, () => { this.push(0); this.dance = 0.7; laugh(this.by); });
    this.after(3.8, () => { this.dance = 0; this.melt(); this.hold({}, 4); });
  }

  sneeze() {
    this.after(0.85, () => { this.hold({ nod: -0.08, cock: 0.05 }, 10); this.say("ah", 0.6); });
    this.after(1.75, () => { this.hold({ nod: -0.30, bow: -0.13, rise: 0.03 }, 8); this.say("aah", 0.75); });
    // no: it is gone. He is about to smile
    this.after(3.05, () => this.hold({ nod: 0.02, cock: 0.12 }, 5));
    this.after(4.05, () => this.hold({ nod: -0.34, bow: -0.17, rise: 0.045 }, 26));
    this.after(4.33, () => {
      this.say("tchoum", 1);
      this.words = caption("Atchoum !", { who: "Santa", seconds: 1.6 });
      this.hold({ nod: 0.40, bow: 0.20, rise: -0.04 }, 40);
      const [x, y, z] = this.lip();
      this.flake = null;
      this.crystal.visible = false;
      this.puff(260, [x, y, z], 0.08, [0, 0.25, 2.4], 0.75);
      this.shed(0.9);
      this.fogged = 1;
      this.held.hop(1.5);
      this.push(0, 0.35);
      strike(this.by, "belly_high", 1.2);
      strike(this.by, "pec_L", 0.8);
      strike(this.by, "pec_R", 0.8);
      strike(this.by, "beard", 1.1);
    });
    this.after(5.6, () => this.hold({ nod: 0.12 }, 3));
    this.after(6.5, () => { this.hold({ look: -0.25, nod: 0.05 }, 6); });
    this.after(7.2, () => { this.hold({ look: 0, nod: 0.14, tilt: 0.06 }, 6); this.words = caption("Pardon.", { who: "Santa", seconds: 1.8 }); this.busy = false; });
    this.after(9.0, () => this.hold({}, 4));
  }

  melt() {
    if (this.flake) this.flake.melts = 1;
    this.after(2.5, () => { this.flake = null; this.crystal.visible = false; this.busy = false; });
  }

  update(his) {
    this.t += his;
    if (!alone(this.by)) this.push(0);
    const due = this.todo.filter((one) => one.at <= this.t);
    if (due.length) this.todo = this.todo.filter((one) => one.at > this.t);
    for (const { fn } of due) fn();
    this.fogged = this.fogged < 0.02 ? 0 : this.fogged * exp(-his / 3.2);
    this.glass.fog(0.0, 0.33, 0.31 + 0.05 * (1 - this.fogged), min(1, 1.25 * this.fogged));
    if (this.flake) this.fly(his);
  }

  fly(his) {
    const { flake, crystal } = this, lip = this.lip();
    flake.t += his;
    if (flake.falls) {
      const u = min(1, flake.t / flake.seconds), left = 1 - u, swing = 2 * PI * flake.swings * u, wide = flake.from[0] * left ** 0.8;
      // it rests at the end of each swing and hurries through the middle
      const x = wide * cos(swing), dip = 0.035 * left * cos(2 * swing), down = u + 0.05 * sin(2 * PI * u);
      flake.at = [lip[0] + x, flake.from[1] + (lip[1] - flake.from[1]) * down + dip, flake.from[2] + (lip[2] - flake.from[2]) * u * u];
      flake.turn = 0.75 * left * sin(swing);
      this.hold({ look: 0.95 * atan2(flake.at[0], 0.50), nod: max(-0.32, min(0.20, -0.75 * atan2(flake.at[1] - EYES[1], 0.42))), cock: -0.25 * x }, 9);
      if (u === 1) flake.then();
    } else {
      flake.at = lip;
      flake.turn *= exp(-6 * his);
    }
    if (flake.melts) flake.melts = max(0.001, flake.melts - his / 2.2);
    const off = hypot(flake.at[0] - lip[0], flake.at[1] - lip[1], flake.at[2] - lip[2]);
    crystal.show(flake.at, flake.turn, flake.melts ?? 1, max(0, 1 - off / 0.10));
  }
}
