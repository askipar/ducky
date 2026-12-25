// The flakes in the globe: they lie on the ground, whirl about, sink, and land on him or on the ground again. None gets lost. It
// knows nothing of the page: snowglobe.js tells it what is going on, and drawing.js draws those that are in the water.
//
//   const flakes = new Flakes(count, { flow, him, middle, radius, ground })   ground(x, z) is how high the snow lies there
//   flakes.n                    how many are in the water now; they are the first n of `place`, x, y, z and size, and of `going`,
//                               vx, vy, vz and a number of its own, 0 to 1, or 1 to 2 for those that have been on him before
//   flakes.lying                how many lie on the ground
//   flakes.lift(count, speed)   whirls so many up from the ground
//   flakes.renew()              from now on none of those in the water has been on him before
//   flakes.keep(count)          from now on there are only so many; those on the ground go first
//   flakes.throwUp(count, [x, y, z], round, [vx, vy, vz], wild)   sets so many free at a place: brushed or shaken off him
//   flakes.step(dt, fall, land)    fall is how things fall in the globe; land(x, y, old) is called for each that comes down on him,
//                               old is true if it has been there before
import { dice } from "../../signal.js";

// How fast flakes sink on Earth, metres per second, from the smallest to the largest, and their sizes, metres.
const SINKS = [0.055, 0.16], SIZES = [0.0100, 0.0230];
// How soon they go along with the water, seconds. How far the small eddies carry them, as a share of the speed of the large ones,
// and how wide those are, one over metres. A flat flake sways as it sinks: how fast, metres per second.
const FOLLOWS = 0.07, EDDY = 0.60, WIDTH = 17, SWAYS = 0.045;
// A flake that comes down on the ground this fast or slower stays there; most others are whirled on. What is about to land, that
// close over the ground and that slow, does so within SOON seconds, so that no eddy keeps it dancing there. Water slower than SLIPS
// lets go of what is at the glass.
const LANDS = 0.55, STAYS = 0.22, CLOSE = 0.10, SLOPE = 0.30, SLOW = 0.30, SOON = 0.5, SLIPS = 0.35;
// In front of him, lower than the round of his BELLY, the snow parts and comes down on both sides of him: so many metres per second
// outwards for each metre from the middle, less and less towards SIDES. Each flake sees the middle a little further to one side, and
// goes a little less or more far than SIDES.
const BELLY = -0.10, SIDES = 0.52, PARTS = 3.2, LEANS = 0.10;
const EARTH = 9.81, GLASS = 0.018, SKIN = 0.012;

export class Flakes {
  constructor(count, { flow, him, middle, radius, ground, seed = 4 }) {
    Object.assign(this, { count, flow, him, middle, radius: radius - GLASS, ground, random: dice(seed), n: 0, lying: count, t: 0 });
    this.place = new Float32Array(4 * count);
    this.going = new Float32Array(4 * count);
    this.water = new Float32Array(3);
  }

  // One more in the water. Returns false when there is none left.
  add(x, y, z, vx, vy, vz) {
    if (this.lying <= 0 || this.n >= this.count) return false;
    const { place, going, random } = this, i = 4 * this.n, share = random.even() ** 2.2;
    place[i] = x;
    place[i + 1] = y;
    place[i + 2] = z;
    place[i + 3] = SIZES[0] + (SIZES[1] - SIZES[0]) * share;
    going[i] = vx;
    going[i + 1] = vy;
    going[i + 2] = vz;
    going[i + 3] = random.even();
    this.n++;
    this.lying--;
    return true;
  }

  // It is out of the water: the last one takes its number.
  remove(k) {
    const { place, going } = this, i = 4 * k, last = 4 * --this.n;
    for (let c = 0; c < 4; c++) {
      place[i + c] = place[last + c];
      going[i + c] = going[last + c];
    }
  }

  lift(count, speed) {
    const { random, middle, radius, ground, flow, water } = this;
    for (let k = 0; k < count; k++) {
      const far = Math.sqrt(random.even()), turn = 2 * Math.PI * random.even();
      let x = middle[0] + 0.62 * radius * far * Math.cos(turn), z = middle[2] + 0.62 * radius * far * Math.sin(turn);
      const y = ground(x, z) + 0.01 + 0.05 * random.even();
      flow.at(x, y + 0.05, z, water);
      if (!this.add(x, y, z, water[0] + 0.3 * speed * random.bell(), Math.abs(water[1]) + speed * (0.3 + random.even()), water[2] + 0.3 * speed * random.bell())) return;
    }
  }

  // The caller has them, so they need not lie anywhere: they come on top of those that do.
  throwUp(count, [x, y, z], round, [vx, vy, vz], wild) {
    const { random } = this;
    this.lying += count;
    for (let k = 0; k < count; k++) {
      if (!this.add(x + round * random.bell() * 0.5, y + round * random.bell() * 0.5, z + 0.01 + 0.3 * round * random.even(),
                    vx + wild * random.bell(), vy + wild * random.bell(), vz + 0.5 * wild * Math.abs(random.bell()))) return;
      this.going[4 * this.n - 1] += 1;
    }
    if (this.lying > this.count) this.lying = this.count;
  }

  keep(count) {
    this.lying = Math.max(0, this.lying - (this.count - count));
    this.n = Math.min(this.n, count);
    this.count = count;
  }

  renew() { for (let i = 3; i < 4 * this.n; i += 4) this.going[i] %= 1; }

  // Counts those in each cell of the water, for its next step.
  tell() {
    const { flow, place, n } = this, { crowd, size, low } = flow, cells = flow.n;
    crowd.fill(0);
    for (let i = 0; i < 4 * n; i += 4) crowd[(place[i] - low[0]) / size + cells * (((place[i + 1] - low[1]) / size | 0) + cells * ((place[i + 2] - low[2]) / size | 0)) | 0]++;
  }

  step(dt, [fx, fy, fz], land) {
    const { place, going, flow, water, him, ground, random, middle: [cx, cy, cz], radius } = this, soon = 1 - Math.exp(-dt / FOLLOWS);
    this.t = (this.t + dt) % 3600;
    const { t } = this, per = 1 / EARTH, [least, most] = SINKS, [small, large] = SIZES, inner = radius - 1.6 * flow.size, rests = 1 - Math.exp(-dt / SOON);
    for (let k = 0; k < this.n; k++) {
      const i = 4 * k;
      let x = place[i], y = place[i + 1], z = place[i + 2];
      const size = place[i + 3], old = going[i + 3] >= 1, own = going[i + 3] - old, sinks = (least + (most - least) * (size - small) / (large - small)) * (0.8 + 0.4 * own) * per;
      // the water stands still in the outermost cells: along the glass it goes as it does a little further in, if it is fast
      const ox = x - cx, oy = y - cy, oz = z - cz, near = inner / Math.sqrt(ox * ox + oy * oy + oz * oz);
      if (near < 1) flow.at(cx + ox * near, cy + oy * near, cz + oz * near, water);
      else flow.at(x, y, z, water);
      const speed = Math.sqrt(water[0] * water[0] + water[1] * water[1] + water[2] * water[2]), slips = near < 1 ? Math.min(1, speed / SLIPS) : 1;
      const u = slips * water[0], v = slips * water[1], w = slips * water[2], eddy = EDDY * slips * speed, phase = 6.283 * own, sway = SWAYS * Math.sin(phase + t * (5 + 4 * own));
      const parts = z > 0 && y < BELLY ? PARTS * (x + LEANS * (own - 0.5)) * Math.max(0, 1 - (x / (SIDES * (0.6 + 0.8 * own))) ** 2) : 0;
      const gx = u + parts + fx * sinks + eddy * Math.sin(WIDTH * y + 2.1 * t + phase) + sway * Math.cos(phase);
      const gy = v + fy * sinks + eddy * 0.8 * Math.sin(WIDTH * z - 1.7 * t + 2 * phase) + 0.3 * Math.abs(sway);
      const gz = w + fz * sinks + eddy * Math.sin(WIDTH * x + 1.3 * t + 3 * phase) + sway * Math.sin(phase);
      const vx = going[i] += (gx - going[i]) * soon, vy = going[i + 1] += (gy - going[i + 1]) * soon, vz = going[i + 2] += (gz - going[i + 2]) * soon;
      const above = y;
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
      // the glass holds it
      const dx = x - cx, dy = y - cy, dz = z - cz, far = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (far > radius) {
        const nx = dx / far, ny = dy / far, nz = dz / far, out = vx * nx + vy * ny + vz * nz;
        x = cx + nx * radius;
        y = cy + ny * radius;
        z = cz + nz * radius;
        if (out > 0) {
          going[i] -= 1.1 * out * nx;
          going[i + 1] -= 1.1 * out * ny;
          going[i + 2] -= 1.1 * out * nz;
        }
      }
      if (him.has(x, y, z)) {
        // from above onto something flat it stays; what blows against his front slides down it
        const shelf = him.has(x, above + SKIN, z) ? him.shelf(x, y) : 1;
        if (vy < 0 && random.even() < shelf * shelf) {
          land(x, y, old);
          this.remove(k--);
          continue;
        }
        const front = him.front(x, y), back = him.back(x, y);
        if (z > (front + back) / 2) z = front + 0.004;
        else z = back - 0.004;
        going[i + 2] *= -0.2;
      }
      // low down the glass is a slope, and as good as ground
      const floor = ground(x, z);
      if (y < floor + (far > radius ? SLOPE : CLOSE)) {
        const fast = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (y < floor ? fast < LANDS || random.even() < STAYS : fast < SLOW && random.even() < rests) {
          this.lying++;
          this.remove(k--);
          continue;
        }
        if (y < floor) {
          y = floor + 0.004;
          going[i + 1] = Math.abs(vy) * 0.35;
        }
      }
      place[i] = x;
      place[i + 1] = y;
      place[i + 2] = z;
    }
  }
}
