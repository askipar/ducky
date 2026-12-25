// The water in the globe: a small box of cells in which it swirls, goes round him and comes to rest. It knows nothing of the page.
//
// Shaking a full globe to and fro moves no water by itself, because water has nowhere to go. But no hand shakes it without
// turning it, too: that winds up a whirl round him, which climbs the glass on the side that everything is thrown to. The snow,
// which is heavier than water, and his flesh stir it as well. Later on the same weight pulls the places with much snow down
// faster than the others, and so it comes down in curtains.
//
//   const flow = new Flow(cells, middle, radius, solid)   solid(x, y, z) is true in him and under the snow
//   flow.crowd                 how many flakes there are in each cell: to be filled in before every step
//   flow.cellAt(x, y, z)       the number of a cell
//   flow.push(x, y, z, round, vx, vy, vz, share)   something that moves there takes the water with it
//   flow.stir(dt, throwX, throwY, throwZ)   it is shaken: how everything in it is thrown, metres per second squared
//   flow.blow(dt, winds, share)   winds are functions (x, y, z, push, t) as in world.js; so much of them gets through the glass
//   flow.step(dt, fall)        fall is how things fall in the globe now, [x, y, z] in metres per second squared
//   flow.at(x, y, z, out)      how fast the water goes there, metres per second; flow.fastest is where it goes fastest
//   flow.after(other)          goes on as another one did, whose cells may be finer; gives itself back

// How strongly a cell full of snow is pulled down: a share of its fall for each flake, for a globe of FLAKES flakes, and how
// many of them count at the most.
const WEIGHT = 0.006, FLAKES = 5000, CROWD = 16;
// How fast a shake winds up the whirl and how hard it drives water up the glass all round, metres per second for each metre per
// second. Under CALM a new shake may turn it round.
const TURNS = 0.18, CLIMBS = 0.10, CALM = 0.4;
// How long the water goes on by itself, seconds, how much its eddies are kept from melting into one another, how many
// rounds the pressure takes and how far each goes, and the fastest it can get, metres per second.
const LASTS = 3.2, CURLS = 0.22, ROUNDS = 12, OVER = 1.6, FASTEST = 2.6;

export class Flow {
  constructor(cells, [cx, cy, cz], radius, solid, flakes = FLAKES) {
    const n = cells, all = n ** 3, size = 2 * radius / n;
    Object.assign(this, { n, size, low: [cx - radius, cy - radius, cz - radius], weight: WEIGHT * FLAKES / flakes * (n / 16) ** 3, most: CROWD * flakes / FLAKES * (16 / n) ** 3 });
    for (const key of ["u", "v", "w", "u2", "v2", "w2", "press", "spread", "crowd", "spin"]) this[key] = new Float32Array(all);
    this.free = new Uint8Array(all);
    const open = [];
    for (let i = 0; i < all; i++) {
      const [x, y, z] = this.place(i), a = i % n, b = Math.floor(i / n) % n, c = Math.floor(i / (n * n));
      if (Math.min(a, b, c) < 1 || Math.max(a, b, c) > n - 2) continue;
      if (Math.hypot(x - cx, y - cy, z - cz) < radius && !solid(x, y, z)) open.push(i);
    }
    for (const i of open) this.free[i] = 1;
    this.open = Int32Array.from(open);
    // where each of them is, seen from the middle, in half widths of the globe
    this.about = Float32Array.from(open.flatMap((i) => this.place(i).map((v, c) => (v - [cx, cy, cz][c]) / radius)));
    // which way the whirl goes round him, how fast it was asked to, and where its axis leans
    Object.assign(this, { way: 1, whirl: 0, lean: 0, fastest: 0 });
    // how many of the six beside it are open, too
    this.beside = Float32Array.from(open, (i) => [1, -1, n, -n, n * n, -n * n].reduce((sum, k) => sum + this.free[i + k], 0) || 1);
  }

  place(i) {
    const { n, size, low } = this;
    return [low[0] + (i % n + 0.5) * size, low[1] + (Math.floor(i / n) % n + 0.5) * size, low[2] + (Math.floor(i / (n * n)) + 0.5) * size];
  }

  after(other) {
    const { open, u, v, w } = this, water = [0, 0, 0];
    for (const i of open) [u[i], v[i], w[i]] = other.at(...this.place(i), water);
    Object.assign(this, { way: other.way, whirl: other.whirl, lean: other.lean, fastest: other.fastest });
    return this;
  }

  cellAt(x, y, z) {
    const { n, size, low } = this, on = (v) => (v < 0 ? 0 : v >= n ? n - 1 : v | 0);
    return on((x - low[0]) / size) + n * (on((y - low[1]) / size) + n * on((z - low[2]) / size));
  }

  push(x, y, z, round, vx, vy, vz, share = 1) {
    const { n, size, low, u, v, w, free } = this, reach = (at, from) => [Math.max(1, Math.floor((at - round - from) / size)), Math.min(n - 2, Math.floor((at + round - from) / size))];
    const [a0, a1] = reach(x, low[0]), [b0, b1] = reach(y, low[1]), [c0, c1] = reach(z, low[2]);
    for (let c = c0; c <= c1; c++) {
      for (let b = b0; b <= b1; b++) {
        for (let a = a0; a <= a1; a++) {
          const i = a + n * (b + n * c);
          if (!free[i]) continue;
          const dx = low[0] + (a + 0.5) * size - x, dy = low[1] + (b + 0.5) * size - y, dz = low[2] + (c + 0.5) * size - z;
          const near = share * Math.max(0, 1 - (dx * dx + dy * dy + dz * dz) / (round * round));
          u[i] += near * (vx - u[i]);
          v[i] += near * (vy - v[i]);
          w[i] += near * (vz - w[i]);
        }
      }
    }
  }

  // The whirl rolls the way that the first jolt of a shake throws what lies at the bottom, up that side of the glass, over his
  // head and down the other, and keeps to it while the shaking lasts.
  stir(dt, tx, ty, tz) {
    const { open, u, v, w, about } = this, hard = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (this.whirl < CALM && Math.abs(tx) > 0.3 * hard) this.way = Math.sign(tx);
    this.whirl += (hard * TURNS - this.whirl) * Math.min(1, 3 * dt);
    this.lean += 1.7 * dt;
    const round = this.way * hard * TURNS * dt, up = hard * CLIMBS * dt;
    const ax = round * 0.4 * Math.cos(this.lean), ay = round * (0.45 + 0.3 * Math.sin(this.lean)), az = round;
    for (let k = 0; k < open.length; k++) {
      const i = open[k], x = about[3 * k], y = about[3 * k + 1], z = about[3 * k + 2];
      u[i] += ay * z - az * y;
      v[i] += az * x - ax * z + up * (x * x + z * z);
      w[i] += ax * y - ay * x;
    }
  }

  blow(dt, some, share, t) {
    const { open, u, v, w } = this, push = { x: 0, y: 0, z: 0 };
    for (let k = 0; k < open.length; k++) {
      const i = open[k], [x, y, z] = this.place(i);
      push.x = push.y = push.z = 0;
      for (const fn of some) fn(x, y, z, push, t);
      u[i] += push.x * share * dt;
      v[i] += push.y * share * dt;
      w[i] += push.z * share * dt;
    }
  }

  step(dt, fall) {
    this.whirl *= Math.exp(-dt / LASTS);
    this.pull(dt, fall);
    this.curl(dt);
    this.carry(dt);
    this.settle();
    const { open, u, v, w } = this;
    let most = 0;
    for (let k = 0; k < open.length; k++) {
      const i = open[k];
      most = Math.max(most, u[i] * u[i] + v[i] * v[i] + w[i] * w[i]);
    }
    this.fastest = Math.sqrt(most);
  }

  // The snow drags the water down with it, or wherever down is while the globe is shaken.
  pull(dt, [fx, fy, fz]) {
    const { open, u, v, w, crowd, weight, most } = this, less = Math.exp(-dt / LASTS);
    for (let k = 0; k < open.length; k++) {
      const i = open[k], much = weight * Math.min(crowd[i], most) * dt;
      u[i] = u[i] * less + much * fx;
      v[i] = v[i] * less + much * fy;
      w[i] = w[i] * less + much * fz;
    }
  }

  // So coarse a box would blur every eddy away: they are pushed round a little where they turn the most.
  curl(dt) {
    const { n, size, open, free, u, v, w, u2, v2, w2, spin } = this, nn = n * n, half = 0.5 / size;
    for (let k = 0; k < open.length; k++) {
      const i = open[k];
      const x = (w[i + n] - w[i - n] - v[i + nn] + v[i - nn]) * half, y = (u[i + nn] - u[i - nn] - w[i + 1] + w[i - 1]) * half, z = (v[i + 1] - v[i - 1] - u[i + n] + u[i - n]) * half;
      u2[i] = x;
      v2[i] = y;
      w2[i] = z;
      spin[i] = Math.sqrt(x * x + y * y + z * z);
    }
    const much = CURLS * size * dt;
    for (let k = 0; k < open.length; k++) {
      const i = open[k];
      if (!free[i - 1] || !free[i + 1] || !free[i - n] || !free[i + n] || !free[i - nn] || !free[i + nn]) continue;
      let x = spin[i + 1] - spin[i - 1], y = spin[i + n] - spin[i - n], z = spin[i + nn] - spin[i - nn];
      const long = Math.sqrt(x * x + y * y + z * z);
      if (long < 1e-3) continue;
      x /= long;
      y /= long;
      z /= long;
      u[i] += much / size * (y * w2[i] - z * v2[i]);
      v[i] += much / size * (z * u2[i] - x * w2[i]);
      w[i] += much / size * (x * v2[i] - y * u2[i]);
    }
  }

  // Everything goes along with itself: each cell gets what was where its water came from.
  carry(dt) {
    const { n, size, open, u, v, w, u2, v2, w2 } = this, nn = n * n, back = dt / size, top = n - 1.001;
    for (let k = 0; k < open.length; k++) {
      const i = open[k], a = i % n, b = ((i / n) | 0) % n, c = (i / nn) | 0;
      let x = a - u[i] * back, y = b - v[i] * back, z = c - w[i] * back;
      x = x < 0 ? 0 : x > top ? top : x;
      y = y < 0 ? 0 : y > top ? top : y;
      z = z < 0 ? 0 : z > top ? top : z;
      const x0 = x | 0, y0 = y | 0, z0 = z | 0, s = x - x0, t = y - y0, r = z - z0, j = x0 + n * (y0 + n * z0);
      const s1 = 1 - s, t1 = 1 - t, r1 = 1 - r;
      const w0 = s1 * t1 * r1, w1 = s * t1 * r1, w3 = s1 * t * r1, w4 = s * t * r1, w5 = s1 * t1 * r, w6 = s * t1 * r, w7 = s1 * t * r, w8 = s * t * r;
      u2[i] = w0 * u[j] + w1 * u[j + 1] + w3 * u[j + n] + w4 * u[j + n + 1] + w5 * u[j + nn] + w6 * u[j + nn + 1] + w7 * u[j + nn + n] + w8 * u[j + nn + n + 1];
      v2[i] = w0 * v[j] + w1 * v[j + 1] + w3 * v[j + n] + w4 * v[j + n + 1] + w5 * v[j + nn] + w6 * v[j + nn + 1] + w7 * v[j + nn + n] + w8 * v[j + nn + n + 1];
      w2[i] = w0 * w[j] + w1 * w[j + 1] + w3 * w[j + n] + w4 * w[j + n + 1] + w5 * w[j + nn] + w6 * w[j + nn + 1] + w7 * w[j + nn + n] + w8 * w[j + nn + n + 1];
    }
    for (let k = 0; k < open.length; k++) {
      const i = open[k], fast = Math.sqrt(u2[i] * u2[i] + v2[i] * v2[i] + w2[i] * w2[i]), less = fast > FASTEST ? FASTEST / fast : 1;
      u[i] = u2[i] * less;
      v[i] = v2[i] * less;
      w[i] = w2[i] * less;
    }
  }

  // Water cannot be squeezed: pressure takes away whatever runs together or apart, and keeps it out of him and in the glass.
  settle() {
    const { n, open, beside, free, u, v, w, press, spread } = this, nn = n * n;
    for (let k = 0; k < open.length; k++) {
      const i = open[k];
      spread[i] = 0.5 * (u[i + 1] - u[i - 1] + v[i + n] - v[i - n] + w[i + nn] - w[i - nn]);
    }
    for (let round = 0; round < ROUNDS; round++) {
      for (let k = 0; k < open.length; k++) {
        const i = open[k], own = press[i];
        const goal = (press[i - 1] + press[i + 1] + press[i - n] + press[i + n] + press[i - nn] + press[i + nn] - spread[i]) / beside[k];
        press[i] = own + OVER * (goal - own);
      }
    }
    for (let k = 0; k < open.length; k++) {
      const i = open[k], own = press[i];
      u[i] -= 0.5 * ((free[i + 1] ? press[i + 1] : own) - (free[i - 1] ? press[i - 1] : own));
      v[i] -= 0.5 * ((free[i + n] ? press[i + n] : own) - (free[i - n] ? press[i - n] : own));
      w[i] -= 0.5 * ((free[i + nn] ? press[i + nn] : own) - (free[i - nn] ? press[i - nn] : own));
    }
  }

  at(x, y, z, out) {
    const { n, size, low, u, v, w } = this, top = n - 1.001, nn = n * n;
    let a = (x - low[0]) / size - 0.5, b = (y - low[1]) / size - 0.5, c = (z - low[2]) / size - 0.5;
    a = a < 0 ? 0 : a > top ? top : a;
    b = b < 0 ? 0 : b > top ? top : b;
    c = c < 0 ? 0 : c > top ? top : c;
    const x0 = a | 0, y0 = b | 0, z0 = c | 0, s = a - x0, t = b - y0, r = c - z0, j = x0 + n * (y0 + n * z0);
    const s1 = 1 - s, t1 = 1 - t, r1 = 1 - r;
    const w0 = s1 * t1 * r1, w1 = s * t1 * r1, w3 = s1 * t * r1, w4 = s * t * r1, w5 = s1 * t1 * r, w6 = s * t1 * r, w7 = s1 * t * r, w8 = s * t * r;
    out[0] = w0 * u[j] + w1 * u[j + 1] + w3 * u[j + n] + w4 * u[j + n + 1] + w5 * u[j + nn] + w6 * u[j + nn + 1] + w7 * u[j + nn + n] + w8 * u[j + nn + n + 1];
    out[1] = w0 * v[j] + w1 * v[j + 1] + w3 * v[j + n] + w4 * v[j + n + 1] + w5 * v[j + nn] + w6 * v[j + nn + 1] + w7 * v[j + nn + n] + w8 * v[j + nn + n + 1];
    out[2] = w0 * w[j] + w1 * w[j + 1] + w3 * w[j + n] + w4 * w[j + n + 1] + w5 * w[j + nn] + w6 * w[j + nn + 1] + w7 * w[j + nn + n] + w8 * w[j + nn + n + 1];
    return out;
  }
}
