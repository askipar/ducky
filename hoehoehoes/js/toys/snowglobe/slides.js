// Lumps of snow that slide off him, tumble down and burst on the ground. What goes over the edge of his belly crumbles right there.
//
//   const slides = new Slides(count, { him, whereIs, ground, flakes })
//   slides.add([x, y, z], size, push, land)   one comes loose at that place of him at rest and is so large, metres; push is how fast it
//                                             starts, sideways and down. land(x, y, size, speed) when it hits the ground, if not
//                                             before: it may return true to take it over, such as his belly under his hat
//   slides.keep(count)                        from now on there are only so many at a time
//   slides.step(dt, fall)
//   slides.draw(mesh)                         into a mesh of drawLumps
const GRIP = 0.62, SLOWS = 1.7, SINKS = 1.5, LEAVES = 9;
// Where his flesh is now is asked for at the crossings of a net this wide, metres, and followed this fast, a second.
const NET = 0.02, FOLLOWS = 22;
// The edge of his belly: how low it is, and how far it goes to either side.
const EDGE = -0.33, HIPS = 0.31;

export class Slides {
  constructor(count, { him, whereIs, ground, flakes }) {
    Object.assign(this, { count, him, whereIs, ground, flakes, all: [], owed: 0 });
  }

  add([x, y, z], size, [push, down] = [0, 0], land = null) {
    if (this.all.length >= this.count) this.all.shift();
    this.all.push({ x, y, z: z + 0.4 * size, vx: push, vy: -down, vz: 0, size, turn: 7 * this.all.length + 40 * x, on: true, land, t: 0, off: null });
  }

  keep(count) {
    this.count = count;
    this.all = this.all.slice(-count);
  }

  // How far his flesh is from its place at rest there.
  swayed({ x, y, z }) {
    const a = Math.round(x / NET) * NET, b = Math.round(y / NET) * NET, front = this.him.front(a, b), c = front === -Infinity ? z : front, now = this.whereIs([a, b, c]);
    return [now.x - a, now.y - b, now.z - c];
  }

  step(dt, fall) {
    const { him, flakes } = this;
    for (const one of this.all) {
      one.t += dt;
      if (one.on) {
        const to = this.swayed(one), share = 1 - Math.exp(-FOLLOWS * dt);
        one.off = one.off ? one.off.map((v, c) => v + (to[c] - v) * share) : to;
      }
      if (one.on) {
        // his front carries it: it goes faster the steeper that is
        const slope = 1 - him.shelf(one.x, one.y), front = him.front(one.x, one.y);
        one.vy += (fall[1] * (0.10 + 0.55 * slope) - GRIP * one.vy * 4) * dt;
        one.vx += (0.35 * fall[0] + 0.8 * one.x * slope - 3 * one.vx) * dt;
        one.x += one.vx * dt;
        one.y += one.vy * dt;
        const under = him.front(one.x, one.y);
        // over an edge, or off his outline, it falls
        if (under === -Infinity || under < front - 0.012 - 0.5 * dt) {
          one.on = false;
          one.vz = 0.25;
          one.x += one.off[0];
          one.y += one.off[1];
          one.z += one.off[2];
        } else one.z = under + 0.35 * one.size;
        one.turn += 3 * one.vy * dt;
      } else {
        const slow = Math.exp(-SLOWS * dt);
        one.vx = one.vx * slow + 0.6 * fall[0] * dt;
        one.vy = Math.max(-SINKS, one.vy * slow + 0.7 * fall[1] * dt);
        one.vz = one.vz * slow + 0.6 * fall[2] * dt;
        one.x += one.vx * dt;
        one.y += one.vy * dt;
        one.z += one.vz * dt;
        one.turn += (4 + 60 * one.size) * dt;
        const front = him.front(one.x, one.y);
        if (front > one.z && him.back(one.x, one.y) < one.z) {
          one.z = front + 0.4 * one.size;
          if (one.land?.(one.x, one.y, one.size, -one.vy)) one.gone = true;
          one.vy *= 0.4;
          one.vz = 0.3;
        }
      }
      // it loses a little on its way
      this.owed += LEAVES * dt * Math.min(1, -one.vy);
      for (; this.owed > 1; this.owed--) flakes.throwUp(1, [one.x, one.y, one.z], one.size, [one.vx * 0.5, one.vy * 0.5, 0.05], 0.12);
      const crumbles = one.y < EDGE && Math.abs(one.x) < HIPS && one.z > 0;
      if (one.gone || (!crumbles && one.y > this.ground(one.x, one.z))) continue;
      one.gone = true;
      if (!crumbles) one.land?.(one.x, one.y, one.size, -one.vy, true);
      const [up, wild] = crumbles ? [0.15, 0.30] : [0.45, 0.42];
      flakes.throwUp(Math.round(6 + 900 * one.size), [one.x, one.y + 0.02, one.z], 2.2 * one.size, [2 * one.x, up, 0.05], wild);
    }
    this.all = this.all.filter((one) => !one.gone);
  }

  draw(mesh) {
    mesh.count = this.all.length;
    this.all.forEach(({ x, y, z, on, off, size, t, turn }, k) => {
      const [a, b, c] = on && off ? off : [0, 0, 0];
      mesh.set(k, x + a, y + b, z + c, size * Math.min(1, 0.4 + 6 * t), turn);
    });
  }
}
