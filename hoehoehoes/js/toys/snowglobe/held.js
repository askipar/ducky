// The globe in somebody's hand: how it is lifted off the table, shaken, and put down again with a clonk. In the page's metres,
// in which it is as large as he is; it moves like something small and heavy.
//
//   const held = new Held(clonk)        clonk(speed) is called when it lands on the table, metres per second
//   held.grab(); held.pull(x, y); held.let()   a finger has it, and has gone so far since it took hold
//   held.shake(on)                      shaken for as long as that is on, and long enough for a storm whenever it is
//   held.drop()                         whoever has it lets go of it at once
//   held.hop(speed)                     jumps, if it stands: somebody in it did something violent
//   held.step(dt)                       moves it: x, y and roll are where it is, vx and vy how fast it goes, ax and ay how that
//                                       changes, thrown by which all in it flies the other way
const WIDEST = 0.27, HIGHEST = 0.36, LIFT = 0.05;
// The hand's spring, and how soon it stops swinging. How much the globe leans back when it is moved, and over with the wrist at
// either side. A hand lets go of it this high over the table.
const FOLLOWS = 15, STIFF = 0.62, LEANS = 0.055, WRIST = 0.45, LEAN_MOST = 0.30, UPRIGHT = 20;
// Shaken by itself: so far to each side, metres, so often, a second; and for so many seconds at least.
const FAR = 0.17, OFTEN = 2.9, STARTS = 5, LEAST = 1.3;
const FALL = 26, BOUNCES = 0.24, STILL = 0.25, LETS_GO = 0.035;

export class Held {
  constructor(clonk) {
    Object.assign(this, { clonk, x: 0, y: 0, roll: 0, vx: 0, vy: 0, ax: 0, ay: 0, spin: 0, by: null, to: [0, 0], shaking: 0, wanted: false, until: 0, share: 0, t: 0 });
  }

  // Whether somebody has it, and whether it is off the table.
  get had() { return this.by !== null || this.shaking > 0; }
  get up() { return this.had || this.y > 0.004; }

  grab() {
    this.by = [this.x, this.y];
    this.to = [this.x, Math.max(this.y, LIFT)];
  }

  pull(x, y) {
    if (!this.by) return;
    const wide = this.by[0] + x, high = this.by[1] + LIFT + y;
    this.to = [WIDEST * Math.tanh(wide / WIDEST), Math.max(0.25 * Math.abs(this.x), HIGHEST * Math.tanh(Math.max(0, high) / HIGHEST))];
  }

  let() { this.by = null; }

  shake(on) {
    this.wanted = on;
    if (!on) return;
    if (!this.shaking) this.t = 0;
    this.shaking = 1;
    this.until = this.t + LEAST;
  }

  drop() { Object.assign(this, { by: null, wanted: false, shaking: 0 }); }

  hop(speed) {
    if (this.y < 0.02) this.vy = Math.max(this.vy, speed);
  }

  step(dt) {
    if (dt <= 0) return;
    const wasX = this.vx, wasY = this.vy;
    this.share += (this.shaking - this.share) * Math.min(1, STARTS * dt);
    this.t += dt;
    if (!this.wanted && this.t > this.until) this.shaking = 0;
    let [x, y] = this.by ? this.to : [0, 0];
    if (this.share > 0.03) {
      // a hand is never quite regular
      const turn = 2 * Math.PI * OFTEN * this.t + 0.35 * Math.sin(3.1 * this.t), far = FAR * this.share * (1 + 0.16 * Math.sin(2.3 * this.t));
      x += far * Math.sin(turn);
      y += this.share * (0.11 + 0.045 * Math.sin(2 * turn + 0.7));
    }
    const inHand = this.by !== null || this.shaking > 0;
    // a hand puts it down where it was; the last bit it falls
    if (inHand || Math.abs(this.x) > 0.02 || (this.y > LETS_GO && this.vy <= 0)) {
      const pull = FOLLOWS * FOLLOWS, slow = 2 * STIFF * FOLLOWS;
      if (!inHand) y = Math.max(0.6 * LETS_GO, 0.4 * Math.abs(this.x));
      this.vx += ((x - this.x) * pull - this.vx * slow) * dt;
      this.vy += ((y - this.y) * pull - this.vy * slow) * dt;
    } else {
      this.vx += (-this.x * 400 - this.vx * 40) * dt;
      if (this.y > 0 || this.vy > 0) this.vy -= FALL * dt;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (this.y <= 0) {
      if (this.vy < -STILL) this.clonk(-this.vy);
      this.y = 0;
      this.vy = this.vy < -STILL ? -this.vy * BOUNCES : 0;
    }
    const lean = this.y > 0 ? Math.max(-LEAN_MOST, Math.min(LEAN_MOST, LEANS * this.vx - WRIST * this.x)) : 0;
    this.spin += ((lean - this.roll) * UPRIGHT * UPRIGHT * (this.y > 0 ? 1 : 6) - this.spin * UPRIGHT * (this.y > 0 ? 1.1 : 5)) * dt;
    this.roll += this.spin * dt;
    this.ax = (this.vx - wasX) / dt;
    this.ay = (this.vy - wasY) / dt;
  }
}
