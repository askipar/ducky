// The flesh: every soft mass of model/mooboink/cage.py as a weight on springs. Each is held by what is under it, by the
// masses round it, by the skin's way of bulging where it is squeezed, and by whatever it bumps into. It knows nothing of
// the page: physics.js feeds it and shows it.
//
// What weighs how much, who hangs on whom and how strongly is read off the body's own mesh: the shares of its points say
// how much skin goes with each mass, and the slopes of the shares how far two masses stretch the skin between them. So a
// shove runs through him as a wave, at the speed its tissue gives it, wherever the masses happen to lie.
import { plain } from "./pick.js";

// hz: how fast it would swing on what is under it alone. deep: metres of flesh that go with it, which is its weight. far:
// how far it goes before it stiffens; it hardly ever goes twice as far. loss: its damping. run: how fast a shove runs through it, metres per second. swell:
// how far a deep breath lifts it, metres.
const TISSUE = {
  top: { hz: 2.4, deep: 0.035, far: 0.020, loss: 0.16, run: 1.4, swell: 0.0016 },
  inner: { hz: 1.6, deep: 0.050, far: 0.036, loss: 0.12, run: 1.05, swell: 0.0014 },
  pec: { hz: 1.1, deep: 0.075, far: 0.056, loss: 0.13, run: 0.95, swell: 0.0014 },
  tip: { hz: 1.0, deep: 0.075, far: 0.062, loss: 0.13, run: 0.95, swell: 0.0014 },
  outer: { hz: 1.4, deep: 0.060, far: 0.046, loss: 0.13, run: 1.05, swell: 0.0012 },
  rib: { hz: 1.4, deep: 0.065, far: 0.045, loss: 0.17, run: 1.2, swell: 0.0026 },
  belly: { hz: 1.0, deep: 0.100, far: 0.070, loss: 0.19, run: 1.1, swell: 0.0036 },
  navel: { hz: 0.9, deep: 0.125, far: 0.080, loss: 0.19, run: 1.05, swell: 0.0038 },
  under: { hz: 0.8, deep: 0.130, far: 0.088, loss: 0.19, run: 1.0, swell: 0.0026 },
  flank: { hz: 1.4, deep: 0.070, far: 0.045, loss: 0.15, run: 1.15, swell: 0.0020 },
  handle: { hz: 1.05, deep: 0.090, far: 0.054, loss: 0.16, run: 1.05, swell: 0.0016 },
  hip: { hz: 1.8, deep: 0.055, far: 0.028, loss: 0.13, run: 1.2, swell: 0 },
  lap: { hz: 2.3, deep: 0.045, far: 0.018, loss: 0.16, run: 1.3, swell: 0 },
  thigh: { hz: 1.8, deep: 0.055, far: 0.027, loss: 0.13, run: 1.2, swell: 0 },
  outside: { hz: 1.8, deep: 0.055, far: 0.028, loss: 0.13, run: 1.2, swell: 0 },
  inside: { hz: 1.8, deep: 0.050, far: 0.022, loss: 0.14, run: 1.2, swell: 0 },
  lat: { hz: 2.4, deep: 0.040, far: 0.020, loss: 0.15, run: 1.3, swell: 0.0010 },
  biceps: { hz: 2.7, deep: 0.040, far: 0.016, loss: 0.17, run: 1.4, swell: 0 },
  triceps: { hz: 2.1, deep: 0.040, far: 0.022, loss: 0.14, run: 1.3, swell: 0 },
};
// The nipple hangs more loosely on the skin round it, so it comes after.
const LOOSE = { tip: 0.45 };
// Pressing in is stiffer than sliding about, the more so the deeper, metres. Skin pulled out resists a little too.
const PRESS = 1.1, PRESS_DEEP = 0.030, LIFT = 0.25;
// How soon stretched skin comes to rest, seconds, and the share of its length it stretches before it stiffens. A tie weaker
// than LEAST_TIE is none.
const SKIN_LOSS = 0.007, STRETCH = 0.55, LEAST_TIE = 0.02;
// Skin squeezed along itself bulges out, over about this many metres of depth.
const BULGE = 1.0, BULGE_DEEP = 0.050, BULGE_LOSS = 0.006;
// What is all of one piece keeps its volume: how fast it would ring if it were squeezed as a whole.
const WHOLES = [["belly", "navel", "under", "rib", "flank", "handle"], ["pec", "tip", "inner", "outer"], ["thigh", "outside", "inside", "lap", "hip"]];
const WHOLE_HZ = 6, WHOLE_LOSS = 0.25;
// Two masses that face each other across a fold, within FOLD metres, push apart when they come nearer than FOLD_GAP less
// than at rest, or than FOLD_ROOM.
const FOLD = 0.105, FOLD_ROOM = 0.078, FOLD_GAP = 0.004, FOLD_HZ = 5.5, FOLD_LOSS = 0.45;
// What hangs over the belt comes down on it, the less the further in front of it it hangs, up to OVERHANG metres. It falls
// this share of the way to the belt's edge before it lands. How it lands, how much of the blow throws it forward, how far
// round a place the hips and thighs feel it, what share of it reaches them and not the bones, and how deep counts as landed.
// The belt is known in SECTORS round its middle.
const LAND = ["under", "handle"], LAND_ON = { hip: 1, thigh: 1, outside: 1, lap: 0.2 }, LAND_FELT = 0.5, OVERHANG = 0.075, FALL = 0.3, LEAST_FALL = 0.003, ABOVE = 0.065;
const LAND_HZ = 4.2, LAND_LOSS = 0.30, LAND_OUT = 0.30, LAND_REACH = 0.07, LAND_DEEP = 0.004, SECTORS = 24;
// The belt is tight: flesh within TIGHT metres of its middle line is held by it as well, and this fast.
const TIGHT = 0.060, TIGHT_HZ = 2.4, BELT_HALF = 0.026;
// The two sides of the chest touch once they have closed CLAP_GAP, metres.
const CLAP_GAP = 0.010, CLAP_HZ = 3.4, CLAP_SOFT = 0.014, CLAP_LOSS = 0.5;
// A hand takes hold of this much, metres, and of more where the flesh is deep.
const HAND = 0.044, HAND_DEEP = 0.40;
// Fastest that anything goes, metres per second.
const FASTEST = 7;

export const region = (name) => name.split("_")[0];
export const side = (name) => (/_L(_|$)/.test(name) ? 1 : /_R(_|$)/.test(name) ? -1 : 0);

// Reads the masses off the body: how much skin goes with each and which way it faces; ties, how strongly each pair pulls
// at the skin between them, and the still flesh round them at each; lean, how a mass of a pair moving stretches the skin
// at the other.
function survey({ geometry, skeleton }) {
  const { position, normal, skinIndex, skinWeight } = geometry.attributes, index = geometry.index.array;
  const points = plain(position), faces = plain(normal), joint = plain(skinIndex), shares = plain(skinWeight);
  const slopes = [0, 1, 2, 3].map((k) => plain(geometry.attributes["_slope" + k]));
  const joints = skeleton.bones.flatMap((bone, k) => (region(bone.name) in TISSUE ? [k] : []));
  const n = joints.length, which = new Int16Array(skeleton.bones.length).fill(-1);
  joints.forEach((k, i) => { which[k] = i; });
  const skin = new Float64Array(position.count);
  for (let f = 0; f < index.length; f += 3) {
    const a = 3 * index[f], b = 3 * index[f + 1], c = 3 * index[f + 2];
    const ux = points[b] - points[a], uy = points[b + 1] - points[a + 1], uz = points[b + 2] - points[a + 2];
    const vx = points[c] - points[a], vy = points[c + 1] - points[a + 1], vz = points[c + 2] - points[a + 2];
    const size = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 6;
    for (let k = 0; k < 3; k++) skin[index[f + k]] += size;
  }
  const area = new Float64Array(n), out = new Float64Array(3 * n), still = new Float64Array(n);
  const ties = new Float64Array(n * n), lean = new Float64Array(3 * n * n);
  for (let v = 0; v < position.count; v++) {
    for (let s = 0; s < 4; s++) {
      const i = which[joint[4 * v + s]], part = skin[v] * shares[4 * v + s], own = slopes[s];
      if (i < 0) continue;
      area[i] += part;
      for (let c = 0; c < 3; c++) out[3 * i + c] += part * faces[3 * v + c];
      for (let t = 0; t < 4; t++) {
        const j = which[joint[4 * v + t]], other = slopes[t];
        if (j < 0) continue;
        const pull = skin[v] * (own[3 * v] * other[3 * v] + own[3 * v + 1] * other[3 * v + 1] + own[3 * v + 2] * other[3 * v + 2]);
        // all slopes at a point sum to nothing, so what the masses do not take up between them is the still flesh's
        still[i] += pull;
        if (i !== j) ties[i * n + j] -= pull;
        for (let c = 0; c < 3; c++) lean[3 * (i * n + j) + c] += part * other[3 * v + c];
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const long = Math.hypot(out[3 * i], out[3 * i + 1], out[3 * i + 2]) || 1;
    for (let c = 0; c < 3; c++) out[3 * i + c] /= long;
    // some are seen only from the edge: they keep a weight of their own
    area[i] = Math.max(area[i], 4e-4);
    for (let j = 0; j < 3 * n; j++) lean[3 * i * n + j] /= area[i];
  }
  return { n, joints, area, out, still, ties, lean };
}

export class Flesh {
  constructor(body, belt) {
    const { n, joints, area, out, still, ties, lean } = survey(body), bones = joints.map((joint) => body.skeleton.bones[joint]);
    const names = bones.map((bone) => bone.name);
    // beside: for each mass those next to it on the skin, and how strongly each pulls at it
    const beside = names.map((_, i) => {
      const some = [];
      for (let j = 0; j < n; j++) if (j !== i && ties[i * n + j] > LEAST_TIE) some.push({ j, tie: ties[i * n + j] });
      return some;
    });
    Object.assign(this, { n, joints, bones, names, out });
    this.place = new Float64Array(3 * n);
    bones.forEach((bone, i) => bone.getWorldPosition(bone.position.clone()).toArray(this.place, 3 * i));
    // moved: how far each mass is from its place; was: the same a step ago; push: what it is thrown with, metres per
    // second squared, whatever it weighs; force: newtons. Both last one step
    for (const key of ["moved", "speed", "was", "force", "push"]) this[key] = new Float64Array(3 * n);

    // tissue changes gradually from one part to the next
    const tissue = {};
    for (const key of Object.keys(TISSUE.belly)) {
      let value = Float64Array.from(names, (name) => TISSUE[region(name)][key]);
      for (let round = 0; round < 2; round++) {
        value = value.map((own, i) => {
          let sum = 0, all = 0;
          for (const { j, tie } of beside[i]) {
            sum += tie * value[j];
            all += tie;
          }
          return all ? (own + sum / all) / 2 : own;
        });
      }
      tissue[key] = value;
    }
    const { hz, deep, far, loss, run } = tissue;
    Object.assign(this, { swell: tissue.swell, far, deep });
    this.weight = area.map((a, i) => a * deep[i]);
    this.light = this.weight.map((m) => 1 / m);
    this.hold = hz.map((f, i) => (2 * Math.PI * f) ** 2 + Math.max(0, still[i]) * run[i] ** 2 / area[i]);
    this.drag = hz.map((f, i) => 2 * loss[i] * 2 * Math.PI * f + Math.max(0, still[i]) * run[i] ** 2 / area[i] * SKIN_LOSS);
    this.bend = far.map((d) => 1 / d ** 2);
    this.tie(beside, run);
    this.squeeze(beside, lean, run);
    this.whole(area);
    this.fold(beside);
    this.shelf(belt);
    this.chest = [1, -1].map((s) => this.group(["pec", "tip", "inner", "outer"], s));
    this.clap = { press: 0, speed: 0 };
    this.grips = new Set();
  }

  between(i, j) {
    const { place } = this;
    return Math.hypot(place[3 * i] - place[3 * j], place[3 * i + 1] - place[3 * j + 1], place[3 * i + 2] - place[3 * j + 2]);
  }

  // The skin between neighbours: springs that stiffen as it stretches.
  tie(beside, run) {
    const { names, deep } = this, pairs = [], strong = [], taut = [];
    beside.forEach((some, i) => {
      for (const { j, tie } of some) {
        if (j < i) continue;
        const loose = (LOOSE[region(names[i])] ?? 1) * (LOOSE[region(names[j])] ?? 1);
        pairs.push(3 * i, 3 * j);
        strong.push(tie * loose * (deep[i] + deep[j]) / 2 * ((run[i] + run[j]) / 2) ** 2);
        taut.push(1 / (STRETCH * this.between(i, j)) ** 2);
      }
    });
    this.pairs = Int32Array.from(pairs);
    this.strong = Float64Array.from(strong);
    this.taut = Float64Array.from(taut);
  }

  // How much the skin at each mass is squeezed: along itself by its neighbours coming in, or by standing out less than
  // they do. squeezed = sum of by * moved, a row of three numbers for every neighbour.
  squeeze(beside, lean, run) {
    const { n, out } = this, start = [0], who = [], by = [];
    beside.forEach((some, i) => {
      const all = some.reduce((sum, { tie }) => sum + tie, 0) || 1;
      for (const { j, part } of [{ j: i, part: 1 }, ...some.map(({ j, tie }) => ({ j, part: -tie / all }))]) {
        who.push(3 * j);
        for (let c = 0; c < 3; c++) by.push(lean[3 * (i * n + j) + c] + part * out[3 * j + c] / BULGE_DEEP);
      }
      start.push(who.length);
    });
    this.start = Int32Array.from(start);
    this.who = Int32Array.from(who);
    this.by = Float64Array.from(by);
    this.bulge = this.weight.map((m, i) => BULGE * m * run[i] ** 2);
  }

  whole(area) {
    this.wholes = WHOLES.flatMap((regions) => (regions.includes("belly") ? [0] : [1, -1]).map((s) => {
      const { some } = this.group(regions, s), face = Float64Array.from({ length: 3 * some.length }, (_, k) => area[some[Math.floor(k / 3)] / 3] * this.out[some[Math.floor(k / 3)] + k % 3]);
      const give = some.reduce((sum, j, k) => sum + (face[3 * k] ** 2 + face[3 * k + 1] ** 2 + face[3 * k + 2] ** 2) * this.light[j / 3], 0);
      const w = 2 * Math.PI * WHOLE_HZ;
      return { some, face, stiff: w * w / give, slow: 2 * WHOLE_LOSS * w / give };
    }));
  }

  fold(beside) {
    const { n, out, weight } = this, near = [], room = [], hard = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const facing = out[3 * i] * out[3 * j] + out[3 * i + 1] * out[3 * j + 1] + out[3 * i + 2] * out[3 * j + 2];
        if (facing > 0.35) continue;
        const far = this.between(i, j);
        if (far > FOLD || beside[i].some((other) => other.j === j)) continue;
        near.push(3 * i, 3 * j);
        room.push(Math.min(far - FOLD_GAP, FOLD_ROOM));
        hard.push(Math.min(weight[i], weight[j]) * (2 * Math.PI * FOLD_HZ) ** 2);
      }
    }
    this.near = Int32Array.from(near);
    this.room = Float64Array.from(room);
    this.hard = Float64Array.from(hard);
  }

  // The belt as a shelf: how far out it reaches and how high its edge is, by the way round him, and what lands on it.
  shelf(belt) {
    this.landing = [];
    this.hanging = this.group(["under"]);
    // the fastest that the belly has come down on it since someone last looked
    this.slap = 0;
    if (!belt) return;
    const points = plain(belt.geometry.attributes.position), wide = new Float64Array(SECTORS), high = new Float64Array(SECTORS).fill(-Infinity);
    let front = -Infinity, rear = Infinity;
    for (let j = 2; j < points.length; j += 3) {
      front = Math.max(front, points[j]);
      rear = Math.min(rear, points[j]);
    }
    const middle = (front + rear) / 2, sector = (x, z) => Math.round((Math.atan2(x, z) / (2 * Math.PI) + 1) * SECTORS) % SECTORS;
    for (let j = 0; j < points.length; j += 3) {
      const x = points[j], z = points[j + 2] - middle, k = sector(x, z);
      wide[k] = Math.max(wide[k], Math.sqrt(x * x + z * z));
      high[k] = Math.max(high[k], points[j + 1]);
    }
    const { place, names, weight, hold } = this;
    names.forEach((name, i) => {
      const x = place[3 * i], y = place[3 * i + 1], z = place[3 * i + 2] - middle, k = sector(x, z), out = Math.hypot(x, z), above = y - high[k];
      const over = Math.min(1, 1 - (out - wide[k]) / OVERHANG);
      hold[i] += (2 * Math.PI * TIGHT_HZ) ** 2 * Math.max(0, 1 - Math.abs(above + BELT_HALF) / TIGHT) * Math.max(0, Math.min(1, 1 - (out - wide[k]) / 0.03));
      if (!LAND.includes(region(name)) || over <= 0.05 || above > ABOVE) return;
      const near = this.around({ x: x * wide[k] / out, y: high[k] - 0.05, z: z * wide[k] / out + middle }, LAND_REACH);
      const feels = names.map((other, k) => (LAND_ON[region(other)] ?? 0) * near[k]);
      const under = names.flatMap((_, k) => (feels[k] > 0.03 ? [k] : [])), all = under.reduce((sum, k) => sum + feels[k], 0);
      this.landing.push({ j: 3 * i, hard: over * weight[i], falls: Math.max(LEAST_FALL, FALL * above), landed: false, way: [LAND_OUT * x / out, LAND_OUT * z / out],
                          under: Int32Array.from(under, (k) => 3 * k), share: Float64Array.from(under, (k) => LAND_FELT * feels[k] / all) });
    });
  }

  land() {
    const { landing, moved, speed, force } = this, w = 2 * Math.PI * LAND_HZ;
    for (const spot of landing) {
      const { j, hard, falls, way, under, share } = spot, deep = -moved[j + 1] - falls;
      if (deep <= 0) {
        spot.landed = false;
        continue;
      }
      const falling = Math.max(0, -speed[j + 1]);
      if (!spot.landed && deep > LAND_DEEP) {
        spot.landed = true;
        const { some, share: parts } = this.hanging;
        this.slap = Math.max(this.slap, some.reduce((sum, k, i) => sum - parts[i] * speed[k + 1], 0));
      }
      const up = hard * w * (w * deep * (1 + (deep / 0.02) ** 2) + 2 * LAND_LOSS * falling);
      force[j] += way[0] * up;
      force[j + 1] += up;
      force[j + 2] += way[1] * up;
      for (let k = 0; k < under.length; k++) force[under[k] + 1] -= share[k] * up;
    }
  }

  // Some masses and how much each counts for all of them: { some, share }.
  group(regions, s = 0) {
    const some = this.names.flatMap((name, i) => (regions.includes(region(name)) && (s === 0 || side(name) === s) ? [i] : []));
    const all = some.reduce((sum, i) => sum + this.weight[i], 0);
    return { some: Int32Array.from(some, (i) => 3 * i), share: Float64Array.from(some, (i) => this.weight[i] / all) };
  }

  // The mean of `what`, such as moved or speed, over a group, into a Vector3.
  mean(group, what, target) {
    const { some, share } = group;
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < some.length; k++) {
      const i = some[k], part = share[k];
      x += part * what[i];
      y += part * what[i + 1];
      z += part * what[i + 2];
    }
    return target.set(x, y, z);
  }

  // How much each mass is within `spread` metres of a place, 1 in the middle; those that face elsewhere count less.
  around(place, spread, normal = null) {
    const near = new Float64Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const x = this.place[3 * i] - place.x, y = this.place[3 * i + 1] - place.y, z = this.place[3 * i + 2] - place.z;
      const facing = normal ? this.out[3 * i] * normal.x + this.out[3 * i + 1] * normal.y + this.out[3 * i + 2] * normal.z : 1;
      near[i] = Math.exp(-(x * x + y * y + z * z) / (2 * spread * spread)) * Math.max(0, Math.min(1, 0.4 + facing));
    }
    return near;
  }

  // How big a handful there is at a place, metres.
  handful(place) {
    let nearest = Infinity, deep = 0;
    for (let i = 0; i < this.n; i++) {
      const far = Math.hypot(this.place[3 * i] - place.x, this.place[3 * i + 1] - place.y, this.place[3 * i + 2] - place.z);
      if (far < nearest) [nearest, deep] = [far, this.deep[i]];
    }
    return HAND + HAND_DEEP * deep;
  }

  step(t, drive) {
    const { n, moved, speed, force, push, light, hold, drag, bend, out, was } = this;
    was.set(moved);
    this.pullSkin();
    this.bulgeSkin();
    this.keepWhole();
    this.pushApart();
    this.land();
    this.clapChest();
    this.followGrips();
    for (let i = 0, j = 0; i < n; i++, j += 3) {
      const x = moved[j], y = moved[j + 1], z = moved[j + 2], nx = out[j], ny = out[j + 1], nz = out[j + 2];
      // no stiffer than a step can follow, or a stiff spot that is once far out flips to and fro for good
      const far = Math.min(6, 100 / Math.sqrt(hold[i]), (x * x + y * y + z * z) * bend[i]), stiff = hold[i] * (1 + far + 3 * far * far);
      const lift = x * nx + y * ny + z * nz, firm = hold[i] * lift * (lift < 0 ? PRESS * (1 + (lift / PRESS_DEEP) ** 2) : LIFT);
      const slow = 1 / (1 + drag[i] * t), k = light[i];
      const vx = (speed[j] + t * (force[j] * k - stiff * x - firm * nx + drive.x + push[j])) * slow;
      const vy = (speed[j + 1] + t * (force[j + 1] * k - stiff * y - firm * ny + drive.y + push[j + 1])) * slow;
      const vz = (speed[j + 2] + t * (force[j + 2] * k - stiff * z - firm * nz + drive.z + push[j + 2])) * slow;
      const fast = Math.max(1, Math.sqrt(vx * vx + vy * vy + vz * vz) / FASTEST);
      speed[j] = vx / fast;
      speed[j + 1] = vy / fast;
      speed[j + 2] = vz / fast;
      moved[j] = x + t * speed[j];
      moved[j + 1] = y + t * speed[j + 1];
      moved[j + 2] = z + t * speed[j + 2];
    }
    force.fill(0);
    push.fill(0);
  }

  pullSkin() {
    const { pairs, strong, taut, moved, speed, force } = this;
    for (let p = 0, q = 0; p < strong.length; p++, q += 2) {
      const i = pairs[q], j = pairs[q + 1];
      const x = moved[j] - moved[i], y = moved[j + 1] - moved[i + 1], z = moved[j + 2] - moved[i + 2];
      const k = strong[p] * (1 + (x * x + y * y + z * z) * taut[p]), c = strong[p] * SKIN_LOSS;
      const fx = k * x + c * (speed[j] - speed[i]), fy = k * y + c * (speed[j + 1] - speed[i + 1]), fz = k * z + c * (speed[j + 2] - speed[i + 2]);
      force[i] += fx;
      force[i + 1] += fy;
      force[i + 2] += fz;
      force[j] -= fx;
      force[j + 1] -= fy;
      force[j + 2] -= fz;
    }
  }

  bulgeSkin() {
    const { n, start, who, by, bulge, moved, speed, force } = this;
    for (let i = 0; i < n; i++) {
      let squeezed = 0;
      for (let k = start[i]; k < start[i + 1]; k++) {
        const j = who[k], b = 3 * k;
        squeezed += by[b] * (moved[j] + BULGE_LOSS * speed[j]) + by[b + 1] * (moved[j + 1] + BULGE_LOSS * speed[j + 1])
          + by[b + 2] * (moved[j + 2] + BULGE_LOSS * speed[j + 2]);
      }
      const back = -bulge[i] * squeezed;
      for (let k = start[i]; k < start[i + 1]; k++) {
        const j = who[k], b = 3 * k;
        force[j] += back * by[b];
        force[j + 1] += back * by[b + 1];
        force[j + 2] += back * by[b + 2];
      }
    }
  }

  keepWhole() {
    const { moved, speed, force } = this;
    for (const { some, face, stiff, slow } of this.wholes) {
      let grown = 0, growing = 0;
      for (let k = 0; k < some.length; k++) {
        const j = some[k], b = 3 * k;
        grown += face[b] * moved[j] + face[b + 1] * moved[j + 1] + face[b + 2] * moved[j + 2];
        growing += face[b] * speed[j] + face[b + 1] * speed[j + 1] + face[b + 2] * speed[j + 2];
      }
      const back = -stiff * grown - slow * growing;
      for (let k = 0; k < some.length; k++) {
        const j = some[k], b = 3 * k;
        force[j] += back * face[b];
        force[j + 1] += back * face[b + 1];
        force[j + 2] += back * face[b + 2];
      }
    }
  }

  pushApart() {
    const { near, room, hard, place, moved, speed, force } = this, w = 2 * Math.PI * FOLD_HZ;
    for (let p = 0, q = 0; p < room.length; p++, q += 2) {
      const i = near[q], j = near[q + 1];
      const x = place[j] + moved[j] - place[i] - moved[i], y = place[j + 1] + moved[j + 1] - place[i + 1] - moved[i + 1];
      const z = place[j + 2] + moved[j + 2] - place[i + 2] - moved[i + 2], d2 = x * x + y * y + z * z;
      if (d2 >= room[p] * room[p]) continue;
      const d = Math.sqrt(d2) || 1e-6, deep = room[p] - d;
      const closing = -((speed[j] - speed[i]) * x + (speed[j + 1] - speed[i + 1]) * y + (speed[j + 2] - speed[i + 2]) * z) / d;
      const f = hard[p] * (deep * (1 + (deep / 0.02) ** 2) + 2 * FOLD_LOSS / w * Math.max(0, closing)) / d;
      force[i] -= f * x;
      force[i + 1] -= f * y;
      force[i + 2] -= f * z;
      force[j] += f * x;
      force[j + 1] += f * y;
      force[j + 2] += f * z;
    }
  }

  // The two sides of the chest hitting each other: clap.press is how far they overlap, clap.speed how fast they close.
  clapChest() {
    const { chest: [left, right], moved, speed, push, clap } = this, w = 2 * Math.PI * CLAP_HZ;
    let closed = 0, closing = 0;
    for (const [{ some, share }, s] of [[left, -1], [right, 1]]) {
      for (let k = 0; k < some.length; k++) {
        closed += s * share[k] * moved[some[k]];
        closing += s * share[k] * speed[some[k]];
      }
    }
    clap.press = Math.max(0, closed - CLAP_GAP);
    clap.speed = closing;
    if (clap.press === 0) return;
    const apart = Math.max(0, w * w * clap.press * (1 + (clap.press / CLAP_SOFT) ** 2) + 2 * CLAP_LOSS * w * closing);
    for (const [{ some }, s] of [[left, 1], [right, -1]]) for (let k = 0; k < some.length; k++) push[some[k]] += s * apart;
  }

  // Takes hold of the skin at a place: joints and shares are what it follows. Give goal, how far that spot of skin should
  // be from its place, and it goes there, taking a handful of what is round it along, the more the deeper it is there.
  // let() lets go.
  grip(place, normal, joints, shares, hz) {
    const near = this.around(place, this.handful(place), normal), who = [], share = [], w = 2 * Math.PI * hz;
    joints.forEach((joint, k) => {
      const i = this.joints.indexOf(joint);
      if (i < 0 || !shares[k]) return;
      who.push(3 * i);
      share.push(shares[k]);
    });
    const reach = who.reduce((sum, j, k) => sum + share[k] * near[j / 3], 0), all = near.reduce((a, b) => a + b, 0);
    if (reach < 0.05) return null;
    const some = Array.from(near.keys()).filter((i) => near[i] > 0.02);
    const held = { goal: { x: 0, y: 0, z: 0 }, who, share, some, near, stiff: w * w / reach, slow: 2 * w / reach,
                   far: near.reduce((sum, a, i) => sum + a * this.far[i], 0) / all };
    held.let = () => this.grips.delete(held);
    this.grips.add(held);
    return held;
  }

  followGrips() {
    const { moved, speed, push } = this;
    for (const { goal, who, share, some, near, stiff, slow } of this.grips) {
      let x = goal.x, y = goal.y, z = goal.z, vx = 0, vy = 0, vz = 0;
      for (let k = 0; k < who.length; k++) {
        const j = who[k], part = share[k];
        x -= part * moved[j];
        y -= part * moved[j + 1];
        z -= part * moved[j + 2];
        vx += part * speed[j];
        vy += part * speed[j + 1];
        vz += part * speed[j + 2];
      }
      for (const i of some) {
        push[3 * i] += near[i] * (stiff * x - slow * vx);
        push[3 * i + 1] += near[i] * (stiff * y - slow * vy);
        push[3 * i + 2] += near[i] * (stiff * z - slow * vz);
      }
    }
  }
}
