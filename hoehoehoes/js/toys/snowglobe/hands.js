// What fingers do here. On him they take hold of his flesh as usual, but where snow lies they brush it off first. Beside him they have
// the globe: a tap on the glass makes him look, a drag picks it up.
//
//   const hands = new Hands({ by, now, held, snow, slides, act, puff })    takes the hands at once
//   hands.close(), hands.open()
import { bat, laugh, strike, twitch, whereIs } from "../../physics.js";
import { borrowHands, under } from "../../input.js";
import { metresPerPixel, sideways, view } from "../../stage.js";
import { play } from "../../sound.js";
import { GLOBE } from "./globe.js";

const TAP_MS = 260, TAP_PX = 8;
// There has to be this much under a finger for it to brush, which is so wide, metres, and takes this share of it.
const LIES = 0.10, WIDE = 0.038, TAKES = 0.75;
// A litre of snow in flakes; from this many litres at once on, some of it comes off as a lump.
const FLAKES = 6500, LUMP = 0.0035;
// Brushed for this long he can bear it no more; and every so many seconds it tickles.
const TICKLISH = 0.9, TWITCHES = 0.13;

export class Hands {
  constructor(parts) {
    Object.assign(this, parts, { fingers: new Map(), tickled: 0 });
    this.open();
  }

  open() { borrowHands(this.by, (what, e) => this[what](e) ?? false); }
  close() {
    borrowHands(this.by, null);
    this.fingers.clear();
    this.held.let();
  }

  down(e) {
    const { clientX: x, clientY: y } = e, place = under(x, y), one = { x, y, fromX: x, fromY: y, at: e.timeStamp, far: 0, place };
    if (place && this.snow.amount([place[0], place[1], WIDE]) < LIES) return false;
    one.kind = place ? "brush" : "globe";
    this.fingers.set(e.pointerId, one);
    return true;
  }

  move(e) {
    const one = this.fingers.get(e.pointerId);
    if (!one) return;
    if (e.buttons === 0) return void this.up(e);
    const { clientX: x, clientY: y } = e, dx = (x - one.x) * metresPerPixel, dy = (one.y - y) * metresPerPixel;
    one.far = Math.max(one.far, Math.hypot(x - one.fromX, y - one.fromY));
    if (one.kind === "globe") {
      if (one.far > TAP_PX && !one.has) {
        one.has = [x, y];
        this.held.grab();
      }
      if (one.has) this.held.pull((x - one.has[0]) * metresPerPixel, (one.has[1] - y) * metresPerPixel);
    } else this.brush(one, x, y, dx, dy, (e.timeStamp - (one.last ?? one.at)) / 1000);
    Object.assign(one, { x, y, last: e.timeStamp });
  }

  up(e) {
    const one = this.fingers.get(e.pointerId);
    this.fingers.delete(e.pointerId);
    if (!one) return;
    if (one.has) return void this.held.let();
    if (one.far > TAP_PX || e.timeStamp - one.at > TAP_MS) return;
    if (one.kind === "globe") return void this.knock(one);
    // a tap through the snow
    const [x, y] = one.place;
    if (y > 0.40) bat();
    else if (y > -0.07) twitch(x > 0 ? 1 : -1);
    else laugh();
  }

  // Where on the page's space a place of the window is, on the plane through him.
  at(x, y) {
    return [sideways.value + (x - innerWidth / 2) * metresPerPixel, view.value.w + (innerHeight / 2 - y) * metresPerPixel];
  }

  knock({ x, y }) {
    const place = this.at(x, y), { middle, radius } = GLOBE;
    if (Math.hypot(place[0] - middle[0], place[1] - middle[1]) > radius) return;
    const pan = place[0] / radius;
    for (const wait of [0, 0.12]) play("tink", { by: this.by, gain: 0.55, pan, at: this.now() + wait });
    this.act.look(place, 1.5, 14);
  }

  brush(one, x, y, dx, dy, dt) {
    const place = under(x, y);
    if (!place || !(dx || dy)) return;
    const { x: px, y: py, z: pz } = whereIs(place), litres = this.snow.take([place[0], place[1], WIDE], TAKES), quick = 0.35 / Math.max(dt, 0.012);
    const vx = Math.max(-1.2, Math.min(1.2, dx * quick)), vy = Math.max(-1.2, Math.min(1.2, dy * quick));
    this.puff(Math.min(65, Math.round(FLAKES * litres)), [px, py, pz], 0.05, [vx, vy + 0.12, 0.35], 0.22);
    if (litres > LUMP) this.slides.add([place[0] + 0.03 * Math.sign(dx), place[1], place[2]], 0.012 + 1.6 * litres, [vx * 0.6, Math.max(0, -vy)]);
    if (litres > 0.0008 && this.now() > (this.heard ?? 0)) {
      play("snow", { by: this.by, gain: Math.min(0.5, 0.10 + 60 * litres), rate: 1.25 + 0.3 * Math.random() });
      this.heard = this.now() + 0.09;
    }
    this.tickled += dt;
    if (this.now() < (this.next ?? 0)) return;
    this.next = this.now() + TWITCHES;
    strike(this.by, place, 0.10, { way: [Math.sign(dx) * 0.6, 0.3, -0.4], over: 0.09 });
    if (this.tickled > TICKLISH) {
      this.tickled = -2;
      laugh(this.by);
    }
  }
}
