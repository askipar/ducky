// A number that glides to its goal, gently at both ends, from wherever it is and however fast it goes when it gets a new one.
export class Glide {
  constructor(at = 0) {
    this.at = this.goal = at;
    this.speed = 0;
    this.quick = 10;
  }

  // Off to a new goal. It is as good as there after so many seconds.
  to(goal, seconds) {
    this.goal = goal;
    this.quick = 5.6 / Math.max(seconds, 0.02);
  }

  // Moves on by dt seconds. Returns false while it stands still.
  step(dt) {
    if (this.at === this.goal && this.speed === 0) return false;
    const { quick } = this, off = this.at - this.goal, less = Math.exp(-quick * dt), pull = (this.speed + quick * off) * dt;
    this.at = this.goal + (off + pull) * less;
    this.speed = (this.speed - quick * pull) * less;
    if (Math.abs(this.at - this.goal) < 1e-5 && Math.abs(this.speed) < 1e-4) {
      this.at = this.goal;
      this.speed = 0;
    }
    return true;
  }
}
