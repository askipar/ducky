// Points that move with the skin as it is drawn, and two things made of them that others can rest on: a smooth sheet for the
// chest and a plane for the top of the belly.
import * as THREE from "../vendor/three/build/three.module.js";

const { clamp } = THREE.MathUtils;
const spare = new THREE.Vector3(), spot = new THREE.Vector3(), du = new THREE.Vector3(), dv = new THREE.Vector3();

// Points of the model's space. Each keeps its place at rest and its share of every bone that moves it. Fill with add(),
// then call pack() once and follow() every frame; `now` holds where they are.
export class SkinPoints {
  constructor(skeleton, count) {
    this.skeleton = skeleton;
    this.rest = new Float32Array(count * 3);
    this.now = new Float32Array(count * 3);
    this.shares = Array.from({ length: count }, () => new Map());
  }

  // Mixes `amount` of a vertex of a skinned mesh into point i.
  add(i, geometry, vertex, amount) {
    const { position, skinIndex, skinWeight } = geometry.attributes;
    for (let k = 0; k < 3; k++) this.rest[3 * i + k] += amount * position.getComponent(vertex, k);
    for (let k = 0; k < 4; k++) {
      const joint = skinIndex.getComponent(vertex, k), share = amount * skinWeight.getComponent(vertex, k);
      if (share > 0) this.shares[i].set(joint, (this.shares[i].get(joint) ?? 0) + share);
    }
  }

  // Lays the shares out as one table with a column for every bone that matters here.
  pack() {
    const used = [...new Set(this.shares.flatMap((s) => [...s.keys()]))], { bones, boneInverses } = this.skeleton;
    this.joints = used.map((j) => ({ bone: bones[j], back: boneInverses[j], matrix: new THREE.Matrix4() }));
    this.table = new Float32Array(this.shares.length * used.length);
    this.shares.forEach((shares, i) => {
      const all = [...shares.values()].reduce((a, b) => a + b, 0);
      used.forEach((j, k) => { this.table[i * used.length + k] = (shares.get(j) ?? 0) / all; });
    });
    this.follow();
    return this;
  }

  follow() {
    const { joints, table, rest, now } = this, many = joints.length;
    for (const { bone, back, matrix } of joints) {
      bone.updateWorldMatrix(true, false);
      matrix.multiplyMatrices(bone.matrixWorld, back);
    }
    now.fill(0);
    for (let i = 0, at = 0; i < rest.length; i += 3) {
      const x = rest[i], y = rest[i + 1], z = rest[i + 2];
      for (let k = 0; k < many; k++, at++) {
        const share = table[at];
        if (share < 1e-4) continue;
        const e = joints[k].matrix.elements;
        now[i] += share * (e[0] * x + e[4] * y + e[8] * z + e[12]);
        now[i + 1] += share * (e[1] * x + e[5] * y + e[9] * z + e[13]);
        now[i + 2] += share * (e[2] * x + e[6] * y + e[10] * z + e[14]);
      }
    }
  }

  get(i, out) {
    return out.fromArray(this.now, 3 * i);
  }
}

// A broad round piece of skin, which is as good as flat to a thing as small as a bell: the plane through the middles of three
// patches of vertices, moved out until it touches the outermost of them. It has no edge.
export class SkinPlane {
  // out: a way that points out of the body there.
  constructor(mesh, patches, out) {
    this.points = new SkinPoints(mesh.skeleton, 3);
    patches.forEach((vertices, k) => vertices.forEach((i) => this.points.add(k, mesh.geometry, i, 1 / vertices.length)));
    this.points.pack();
    this.last = { at: new THREE.Vector3(), normal: out.clone() };
    this.now = { at: new THREE.Vector3(), normal: out.clone() };
    this.at = new THREE.Vector3();
    this.normal = new THREE.Vector3();
    this.over = 0;
    // at rest, not as he happens to stand now
    this.points.now.set(this.points.rest);
    this.fit();
    for (const i of patches.flat()) {
      spare.fromBufferAttribute(mesh.geometry.attributes.position, i).sub(this.now.at);
      this.over = Math.max(this.over, spare.dot(this.now.normal));
    }
    this.follow();
    this.follow();
  }

  fit() {
    const { at, normal } = this.now;
    this.points.get(0, at);
    du.subVectors(this.points.get(1, spare), at);
    dv.subVectors(this.points.get(2, spot), at);
    at.add(spare).add(spot).divideScalar(3);
    spare.crossVectors(du, dv).normalize();
    // out is the side that was out before
    if (spare.dot(normal) < 0) spare.negate();
    normal.copy(spare);
  }

  follow() {
    this.last.at.copy(this.now.at);
    this.last.normal.copy(this.now.normal);
    this.points.follow();
    this.fit();
  }

  // Goes `part` of the way from where it was a frame ago to where it is.
  between(part) {
    this.normal.lerpVectors(this.last.normal, this.now.normal, part).normalize();
    this.at.lerpVectors(this.last.at, this.now.at, part).addScaledVector(this.normal, this.over);
  }

  // How far `point` is outside it; this.normal is the way out.
  outside(point) {
    return spare.subVectors(point, this.at).dot(this.normal);
  }
}

// A net of COLUMNS by ROWS knots laid on the skin round a point, KNOT metres apart, with ABOVE rows higher than the
// point, and the smooth sheet (a quadratic spline) that follows it. It is as wide as a ring with its bell can reach.
const COLUMNS = 11, ROWS = 13, KNOT = 0.007, ABOVE = 5, MIDDLE = (COLUMNS - 1) / 2;

export class SkinSheet {
  // at: the point; along: a direction across the skin there; out: the way out of the body. All as at rest. Within `bump`
  // metres of the point, where a nipple stands, the net is drawn straight across.
  constructor(mesh, at, along, out, bump) {
    const down = new THREE.Vector3().crossVectors(out, along).normalize();
    if (down.y > 0) down.negate();
    const across = new THREE.Vector3().crossVectors(down, out);
    this.points = new SkinPoints(mesh.skeleton, COLUMNS * ROWS);
    const knots = this.lay(mesh.geometry, at, across.multiplyScalar(Math.sign(across.dot(along))), down, out), open = [];
    knots.forEach((knot, n) => {
      const u = (n % COLUMNS - MIDDLE) * KNOT, v = (Math.floor(n / COLUMNS) - ABOVE) * KNOT;
      knot.face?.forEach((vertex, k) => this.points.add(n, mesh.geometry, vertex, knot.amounts[k]));
      if (!knot.face || Math.hypot(u, v) < bump) open.push(n);
    });
    this.bridge(open);
    this.points.pack();
    // where the last answer was, for the next search to start from
    this.near = new Map();
    this.normal = new THREE.Vector3();
  }

  // For every knot the outermost face of the skin that lies over it, and the corners' shares there.
  lay(geometry, at, along, down, out) {
    const { position } = geometry.attributes, index = geometry.index.array, flat = [];
    for (let i = 0; i < position.count; i++) {
      spare.fromBufferAttribute(position, i).sub(at);
      if (spare.length() < KNOT * (ROWS + 1)) flat[i] = [spare.dot(along) / KNOT + MIDDLE, spare.dot(down) / KNOT + ABOVE, spare.dot(out)];
    }
    const knots = Array.from({ length: COLUMNS * ROWS }, () => ({ high: -Infinity }));
    for (let f = 0; f < index.length; f += 3) {
      const a = flat[index[f]];
      if (!a) continue;
      const b = flat[index[f + 1]], c = flat[index[f + 2]];
      if (!b || !c) continue;
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-9) continue;
      const from = (k) => Math.max(0, Math.ceil(Math.min(a[k], b[k], c[k])));
      const to = (k, most) => Math.min(most - 1, Math.floor(Math.max(a[k], b[k], c[k])));
      for (let v = from(1); v <= to(1, ROWS); v++) {
        for (let u = from(0); u <= to(0, COLUMNS); u++) {
          const q = ((u - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (v - a[1])) / area;
          const r = ((b[0] - a[0]) * (v - a[1]) - (u - a[0]) * (b[1] - a[1])) / area;
          if (q < -1e-6 || r < -1e-6 || q + r > 1 + 1e-6) continue;
          const high = a[2] + q * (b[2] - a[2]) + r * (c[2] - a[2]), knot = knots[v * COLUMNS + u];
          if (high > knot.high) Object.assign(knot, { high, face: index.subarray(f, f + 3), amounts: [1 - q - r, q, r] });
        }
      }
    }
    return knots;
  }

  // Knots over the nipple, or past the edge of the skin, take the mean of their neighbours, again and again. What comes of
  // that is worked out as shares of the knots that have skin under them, and only then mixed. The nipple's are only laid
  // flat: they go on moving with the skin under them.
  bridge(open) {
    const { rest, shares } = this.points, count = COLUMNS * ROWS, mixes = new Map(open.map((n) => [n, null]));
    const beside = open.map((n) => [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([i, j]) => [n % COLUMNS + i, Math.floor(n / COLUMNS) + j])
      .filter(([i, j]) => i >= 0 && j >= 0 && i < COLUMNS && j < ROWS).map(([i, j]) => j * COLUMNS + i));
    for (let round = 0; round < 80; round++) {
      open.forEach((n, k) => {
        const from = beside[k].filter((m) => mixes.get(m) !== null), mix = new Float32Array(count);
        if (!from.length) return;
        for (const m of from) {
          const other = mixes.get(m);
          if (!other) mix[m] += 1 / from.length;
          else for (let i = 0; i < count; i++) mix[i] += other[i] / from.length;
        }
        mixes.set(n, mix);
      });
    }
    for (const [n, mix] of mixes) {
      const bare = !shares[n].size;
      rest.fill(0, 3 * n, 3 * n + 3);
      mix?.forEach((amount, m) => {
        if (amount < 1e-5) return;
        for (let k = 0; k < 3; k++) rest[3 * n + k] += amount * rest[3 * m + k];
        if (bare) for (const [joint, share] of shares[m]) shares[n].set(joint, (shares[n].get(joint) ?? 0) + amount * share);
      });
    }
  }

  follow() {
    this.points.follow();
  }

  // The place (u, v) of the sheet, counted in knots, into `spot`, and how it runs there into du and dv. This runs some
  // hundred times a frame, so it makes nothing new.
  look(u, v) {
    const { now } = this.points, a = clamp(u, 0.5, COLUMNS - 1.5), b = clamp(v, 0.5, ROWS - 1.5);
    const i = Math.min(Math.round(a), COLUMNS - 2), j = Math.min(Math.round(b), ROWS - 2), s = a - i, t = b - j;
    const left = (0.5 - s) ** 2 / 2, mid = 0.75 - s * s, right = (0.5 + s) ** 2 / 2;
    for (let k = 0; k < 3; k++) {
      let place = 0, across = 0, along = 0;
      for (let q = -1; q < 2; q++) {
        const n = 3 * ((j + q) * COLUMNS + i) + k, l = now[n - 3], m = now[n], r = now[n + 3], mixed = left * l + mid * m + right * r;
        const share = q === 0 ? 0.75 - t * t : (0.5 + q * t) ** 2 / 2;
        place += share * mixed;
        across += share * ((s - 0.5) * l - 2 * s * m + (s + 0.5) * r);
        along += (q === 0 ? -2 * t : t + 0.5 * q) * mixed;
      }
      // past its edge the sheet goes on straight
      spot.setComponent(k, place + across * (u - a) + along * (v - b));
      du.setComponent(k, across);
      dv.setComponent(k, along);
    }
  }

  // How far `point` is outside the skin; this.normal becomes the way out there. name is any word for the thing that
  // asks: the search starts where that thing was last time.
  outside(point, name) {
    let near = this.near.get(name);
    if (!near) this.near.set(name, near = { u: MIDDLE, v: ABOVE + 3 });
    for (let round = 0; round < 3; round++) {
      this.look(near.u, near.v);
      this.normal.crossVectors(dv, du).normalize();
      spare.subVectors(point, spot);
      if (round === 2) break;
      const a = du.dot(du), b = du.dot(dv), c = dv.dot(dv), p = spare.dot(du), q = spare.dot(dv), all = a * c - b * b;
      near.u = clamp(near.u + (c * p - b * q) / all, -3, COLUMNS + 2);
      near.v = clamp(near.v + (a * q - b * p) / all, -3, ROWS + 2);
    }
    return spare.dot(this.normal);
  }
}
