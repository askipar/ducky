// DUCKIES pool scene. One fixed canvas behind the page.
// The scroll position drives the time of day: 3pm sun at the top, 10pm disco at the bottom.
import * as THREE from '../vendor/three.module.js';

const PINK = 0xff2e93, ACID = 0xc6ff00, INK = 0x0a0a0a, WHITE = 0xffffff, GOLD = 0xffc93c;
const RAINBOW = [0xff1f3d, 0xff8a00, 0xffe600, 0x1fd655, 0x1e6bff, 0x9b2bff];

// Keep in sync with waveH() in the water shader below.
function waveH(x, z, t) {
  return 0.11 * Math.sin(x * 0.55 + t * 1.1) + 0.08 * Math.sin(z * 0.8 + t * 1.4 + 1.3) + 0.05 * Math.sin((x + z) * 1.3 + t * 2.1);
}
const WAVE_GLSL = `
float waveH(vec2 p, float t){
  return 0.11*sin(p.x*0.55+t*1.1) + 0.08*sin(p.y*0.8+t*1.4+1.3) + 0.05*sin((p.x+p.y)*1.3+t*2.1);
}`;

const c3 = (h) => new THREE.Color(h);
// Three colour stops: day, sunset, night.
const KEYS = {
  skyTop:   [c3(0x1fb4ff), c3(0x7a2bd6), c3(0x040208)],
  horizon:  [c3(0xd9f8ff), c3(0xffa24d), c3(0x2b0a3d)],
  shallow:  [c3(0x2fe0f5), c3(0xff7fb2), c3(0x1a0730)],
  deep:     [c3(0x079fd8), c3(0x9c2a86), c3(0x05020a)],
  caustic:  [c3(0xffffff), c3(0xffe2a6), c3(0xff2e93)],
  sun:      [c3(0xffffff), c3(0xff9a4a), c3(0x8a4dff)],
  hemiSky:  [c3(0xdff6ff), c3(0xffb38a), c3(0x3a1466)],
  hemiGnd:  [c3(0x29c5e6), c3(0xb0407e), c3(0x0a0410)],
  cloud:    [c3(0xffffff), c3(0xffc2a8), c3(0x241038)],
};
const tmp = new THREE.Color();
function key(name, t, out) {
  const k = KEYS[name];
  if (t < 0.5) return out.copy(k[0]).lerp(k[1], t * 2);
  return out.copy(k[1]).lerp(k[2], (t - 0.5) * 2);
}
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

const G = {};
function geom(name, make) { return G[name] || (G[name] = make()); }
const sphere = () => geom('sphere', () => new THREE.SphereGeometry(1, 40, 28));
const sphereLo = () => geom('sphereLo', () => new THREE.SphereGeometry(1, 18, 12));

function vinyl(color, extra = {}) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.14, ...extra });
}
const MATS = {};
function mat(name, make) { return MATS[name] || (MATS[name] = make()); }

const eyeMat = (c = INK) => mat('eye' + c, () => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.05, clearcoat: 1 }));

function blob(material, sx, sy, sz, x, y, z, lo) {
  const m = new THREE.Mesh(lo ? sphereLo() : sphere(), material);
  m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  return m;
}

// Shared by the duck and its outfits, so they cannot drift apart.
const HEAD_R = 0.82;
const HEAD_AT = [0.6, 1.6, 0];
const eyeDir = (s) => new THREE.Vector3(0.86, 0.22, 0.46 * s).normalize();

// ---- Sculpting: the duck is one continuous skin, not a pile of balls ----
// Shapes are described as distance fields, melted together with a soft
// union, then skinned with a small surface-nets mesher.
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
function ell(x, y, z, rx, ry, rz) {
  const k0 = Math.hypot(x / rx, y / ry, z / rz);
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
// A capsule whose radius tapers from r1 at a to r2 at b.
function taper(x, y, z, ax, ay, az, bx, by, bz, r1, r2) {
  const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az;
  const h = clamp01((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz));
  return Math.hypot(px - dx * h, py - dy * h, pz - dz * h) - lerp(r1, r2, h);
}
const rotZ = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c + y * s, -x * s + y * c]; };

function duckBodyField(x, y, z) {
  const az = Math.abs(z);
  // Plump hull with a fuller chest, a little flatter underneath.
  let d = ell(x + 0.05, y - 0.62, z, 1.3, 0.9, 1.12);
  d = smin(d, ell(x - 0.5, y - 0.68, z, 0.8, 0.8, 0.96), 0.35);
  // The back runs up into one broad, swept-up tail with a soft point.
  d = smin(d, taper(x, y, z * 0.62, -0.66, 0.92, 0, -1.5, 1.66, 0, 0.56, 0.11), 0.45);
  // Folded wings, low relief on the sides with a soft crease.
  const [wx, wy] = rotZ(x + 0.16, y - 0.94, -0.36);
  d = smin(d, ell(wx, wy, az - 0.86, 0.7, 0.4, 0.27), 0.06);
  // Big round head on a short neck.
  d = smin(d, ell(x - HEAD_AT[0], y - HEAD_AT[1], z, HEAD_R, HEAD_R, HEAD_R), 0.16);
  // Cheeks.
  d = smin(d, ell(x - HEAD_AT[0] - 0.3, y - HEAD_AT[1] + 0.22, az - 0.36, 0.42, 0.36, 0.4), 0.2);
  return d;
}
// In head space: a broad flat bill with a curled tip and a smile line.
function duckBillField(x, y, z) {
  const [ux, uy] = rotZ(x - 0.86, y + 0.1, 0.16);
  let up = ell(ux, uy, z, 0.43, 0.16, 0.52);
  up = smin(up, ell(x - 1.16, y + 0.0, z, 0.14, 0.09, 0.4), 0.12);
  up = smin(up, ell(x - 0.62, y - 0.02, z, 0.24, 0.18, 0.34), 0.12);
  const [lx, ly] = rotZ(x - 0.78, y + 0.27, 0.06);
  const low = ell(lx, ly, z, 0.27, 0.085, 0.36);
  return smin(up, low, 0.035);
}

function skin(field, min, max, cell) {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1, ny = Math.ceil((max[1] - min[1]) / cell) + 1, nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const vals = new Float32Array(nx * ny * nz);
  const at = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) vals[at(i, j, k)] = field(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const cells = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let inside = 0;
    for (let c = 0; c < 8; c++) { v[c] = vals[at(i + C[c][0], j + C[c][1], k + C[c][2])]; if (v[c] < 0) inside++; }
    if (inside === 0 || inside === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += C[a][0] + (C[b][0] - C[a][0]) * t; sy += C[a][1] + (C[b][1] - C[a][1]) * t; sz += C[a][2] + (C[b][2] - C[a][2]) * t; n++;
    }
    cells[at(i, j, k)] = pos.length / 3;
    pos.push(min[0] + (i + sx / n) * cell, min[1] + (j + sy / n) * cell, min[2] + (k + sz / n) * cell);
  }
  // Slide each point onto the true surface and take its normal from the field.
  const nor = new Float32Array(pos.length), e = cell * 0.25;
  for (let p = 0; p < pos.length; p += 3) {
    for (let pass = 0; pass < 2; pass++) {
      const x = pos[p], y = pos[p + 1], z = pos[p + 2];
      let gx = field(x + e, y, z) - field(x - e, y, z), gy = field(x, y + e, z) - field(x, y - e, z), gz = field(x, y, z + e) - field(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      const d = field(x, y, z);
      pos[p] -= gx * d; pos[p + 1] -= gy * d; pos[p + 2] -= gz * d;
      nor[p] = gx; nor[p + 1] = gy; nor[p + 2] = gz;
    }
  }
  const idx = [];
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = vals[at(i, j, k)] < 0;
    if (s !== (vals[at(i + 1, j, k)] < 0)) quad(cells[at(i, j - 1, k - 1)], cells[at(i, j, k - 1)], cells[at(i, j, k)], cells[at(i, j - 1, k)], !s);
    if (s !== (vals[at(i, j + 1, k)] < 0)) quad(cells[at(i - 1, j, k - 1)], cells[at(i - 1, j, k)], cells[at(i, j, k)], cells[at(i, j, k - 1)], !s);
    if (s !== (vals[at(i, j, k + 1)] < 0)) quad(cells[at(i - 1, j - 1, k)], cells[at(i, j - 1, k)], cells[at(i, j, k)], cells[at(i - 1, j, k)], !s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
const duckBodyGeo = (lo) => geom('duckBody' + lo, () => skin(duckBodyField, [-1.9, -0.45, -1.3], [1.75, 2.6, 1.3], lo ? 0.085 : 0.04));
const duckBillGeo = (lo) => geom('duckBill' + lo, () => skin(duckBillField, [0.3, -0.5, -0.6], [1.4, 0.3, 0.6], lo ? 0.05 : 0.022));

// A classic bath duck: one plump skin with a swept-up tail, a big round
// head, a broad bill and eyes that look forward.
// The duck faces +x.
function makeDuck(color, { hero = false } = {}) {
  const g = new THREE.Group();
  const body = mat('duck' + color, () => vinyl(color));
  const beak = mat('beak' + color, () => vinyl(color === ACID ? PINK : ACID, { roughness: 0.35 }));
  const eye = eyeMat(color === INK ? PINK : INK);
  const lo = !hero;
  g.add(new THREE.Mesh(duckBodyGeo(lo), body));
  const head = new THREE.Group(); head.position.set(HEAD_AT[0], HEAD_AT[1], HEAD_AT[2]); g.add(head);
  head.add(new THREE.Mesh(duckBillGeo(lo), beak));
  for (const s of [1, -1]) {
    const d = eyeDir(s);
    const e = blob(eye, 0.115, 0.155, 0.07, d.x * HEAD_R * 0.95, d.y * HEAD_R * 0.95, d.z * HEAD_R * 0.95, true);
    e.lookAt(d.clone().multiplyScalar(4)); head.add(e);
    if (hero) head.add(blob(mat('glint', () => new THREE.MeshBasicMaterial({ color: WHITE })), 0.03, 0.03, 0.03, d.x * HEAD_R * 1.04 + 0.01, d.y * HEAD_R * 1.04 + 0.06, d.z * HEAD_R * 1.04, true));
  }
  g.userData.head = head;
  return g;
}

function makeOutfits(head) {
  const outfits = {};
  const black = new THREE.MeshPhysicalMaterial({ color: INK, roughness: 0.08, clearcoat: 1 });
  const shades = new THREE.Group();
  const band = new THREE.Mesh(new THREE.TorusGeometry(HEAD_R * 0.99, 0.04, 8, 48, Math.PI * 1.25), black);
  band.rotation.set(Math.PI / 2, 0, Math.PI * 0.375); band.position.y = HEAD_R * 0.22; shades.add(band);
  for (const s of [1, -1]) {
    const d = eyeDir(s);
    const lens = new THREE.Mesh(sphere(), black); lens.scale.set(0.27, 0.21, 0.06);
    lens.position.copy(d).multiplyScalar(HEAD_R); lens.lookAt(d.clone().multiplyScalar(3)); shades.add(lens);
  }
  const bridge = new THREE.Mesh(sphere(), black); bridge.scale.set(0.05, 0.05, 0.3); bridge.position.set(HEAD_R * 0.97, HEAD_R * 0.22, 0); shades.add(bridge);
  outfits.shades = shades;

  const hat = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.85, 32), vinyl(ACID)); cone.position.y = 0.42; hat.add(cone);
  hat.add(blob(vinyl(WHITE), 0.1, 0.1, 0.1, 0, 0.88, 0));
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.045, 10, 32), vinyl(PINK)); brim.rotation.x = Math.PI / 2; brim.position.y = 0.02; hat.add(brim);
  hat.position.set(-0.06, HEAD_R * 0.9, 0); hat.rotation.z = 0.16;
  outfits.hat = hat;

  const crown = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.22 });
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.36, 0.2, 32, 1, true), gold); ring.material.side = THREE.DoubleSide; ring.position.y = 0.1; crown.add(ring);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 12), gold); spike.position.set(Math.cos(a) * 0.38, 0.34, Math.sin(a) * 0.38); crown.add(spike);
    crown.add(blob(vinyl(i % 2 ? PINK : ACID), 0.055, 0.055, 0.055, Math.cos(a) * 0.38, 0.52, Math.sin(a) * 0.38, true));
  }
  crown.position.set(-0.04, HEAD_R * 0.84, 0); crown.rotation.z = 0.12;
  outfits.crown = crown;

  for (const k in outfits) { outfits[k].scale.setScalar(0.001); outfits[k].visible = false; head.add(outfits[k]); }
  return outfits;
}

function stripeTexture(colors, { caps = false } = {}) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d'); const w = c.width / colors.length;
  colors.forEach((col, i) => { x.fillStyle = col; x.fillRect(Math.floor(i * w), 0, Math.ceil(w), c.height); });
  if (caps) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, 5); x.fillRect(0, c.height - 5, c.width, 5); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
function makeRing(colors, R = 1, r = 0.36) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(R, r, 20, 64), vinyl(WHITE, { map: stripeTexture(colors) }));
  m.rotation.x = Math.PI / 2; m.position.y = r * 0.35;
  const g = new THREE.Group(); g.add(m); return g;
}
function makeBall(colors, r = 0.6) {
  const m = new THREE.Mesh(sphere(), vinyl(WHITE, { map: stripeTexture(colors, { caps: true }) }));
  m.scale.setScalar(r); m.position.y = r * 0.55; m.rotation.set(0.5, 0, 0.35);
  const g = new THREE.Group(); g.add(m); return g;
}
function makeUnicorn(color = WHITE) {
  const g = new THREE.Group(); const white = mat('uni' + color, () => vinyl(color));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.42, 20, 64), white); ring.rotation.x = Math.PI / 2; ring.position.y = 0.18; g.add(ring);
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.1, 8, 20), white); neck.position.set(1.05, 0.95, 0); neck.rotation.z = -0.3; g.add(neck);
  g.add(blob(white, 0.5, 0.36, 0.34, 1.5, 1.72, 0));
  g.add(blob(white, 0.3, 0.24, 0.26, 1.9, 1.62, 0));
  const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.62, 16), new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.25 }));
  horn.position.set(1.62, 2.26, 0); horn.rotation.z = -0.35; g.add(horn);
  for (const s of [1, -1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 10), white); ear.position.set(1.3, 2.06, 0.2 * s); ear.rotation.x = 0.3 * s; g.add(ear); g.add(blob(eyeMat(color === INK ? PINK : INK), 0.055, 0.055, 0.055, 1.72, 1.8, 0.3 * s, true)); }
  RAINBOW.forEach((col, i) => {
    g.add(blob(vinyl(col), 0.17, 0.17, 0.17, 1.18 - i * 0.1, 1.95 - i * 0.24, 0, true));
    if (i < 4) g.add(blob(vinyl(col), 0.2 - i * 0.02, 0.2 - i * 0.02, 0.2 - i * 0.02, -1.5 - i * 0.16, 0.5 + i * 0.2, 0, true));
  });
  return g;
}
// A pizza-slice lilo: puffy cheese wedge, fat crust, pepperoni.
function makePizza() {
  const g = new THREE.Group();
  const sh = new THREE.Shape();
  sh.moveTo(1.45, 0); sh.quadraticCurveTo(1.6, 0, 1.5, 0.12); sh.lineTo(-1.0, 1.02); sh.quadraticCurveTo(-1.2, 1.08, -1.2, 0.9);
  sh.lineTo(-1.2, -0.9); sh.quadraticCurveTo(-1.2, -1.08, -1.0, -1.02); sh.lineTo(1.5, -0.12); sh.quadraticCurveTo(1.6, 0, 1.45, 0);
  const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 5, curveSegments: 10 }), vinyl(0xffc21f));
  slab.rotation.x = -Math.PI / 2; slab.position.y = 0.02; g.add(slab);
  const crust = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 2.0, 8, 18), vinyl(0xe39a4e, { roughness: 0.45 })); crust.rotation.x = Math.PI / 2; crust.position.set(-1.28, 0.2, 0); g.add(crust);
  const pep = vinyl(0xe3262e);
  [[0.75, 0], [0.05, 0.3], [0.0, -0.34], [-0.62, 0.56], [-0.66, -0.52], [-0.6, 0.02]].forEach(([x, z], i) => g.add(blob(pep, 0.2 - (i === 0 ? 0.04 : 0), 0.06, 0.2 - (i === 0 ? 0.04 : 0), x, 0.37, z, true)));
  const herb = vinyl(ACID);
  [[0.4, 0.2], [0.42, -0.18], [-0.3, 0.02], [-0.25, 0.62], [-0.3, -0.7], [1.05, 0.02]].forEach(([x, z]) => g.add(blob(herb, 0.06, 0.035, 0.06, x, 0.38, z, true)));
  return g;
}
// A doughnut ring with icing and sprinkles.
function makeDonut(icing = PINK, R = 0.9, r = 0.4) {
  const g = new THREE.Group(); const y = r * 0.35;
  const dough = new THREE.Mesh(new THREE.TorusGeometry(R, r, 20, 64), vinyl(0xe8ae62, { roughness: 0.45 })); dough.rotation.x = Math.PI / 2; dough.position.y = y; g.add(dough);
  const ice = new THREE.Mesh(new THREE.TorusGeometry(R, r + 0.012, 20, 64), vinyl(icing)); ice.rotation.x = Math.PI / 2; ice.position.y = y + 0.075; g.add(ice);
  const cols = [WHITE, icing === ACID ? PINK : ACID, 0x1e6bff, 0xffe600, INK];
  for (let i = 0; i < 22; i++) {
    const a = i * 2.399963, b = ((i * 37) % 11 - 5) * 0.11;
    const sp = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.1, 4, 8), mat('sprinkle' + cols[i % 5], () => vinyl(cols[i % 5])));
    const rr = R + Math.sin(b) * (r + 0.02);
    sp.position.set(Math.cos(a) * rr, y + 0.075 + Math.cos(b) * (r + 0.02), Math.sin(a) * rr);
    sp.rotation.set(Math.PI / 2 + b * 0.6, 0, i * 1.7);
    g.add(sp);
  }
  return g;
}
// A flamingo ring: curved neck, drooping bill, little tail.
function makeFlamingo() {
  const g = new THREE.Group(); const pink = mat('flamingo', () => vinyl(0xff6fae));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.4, 20, 64), pink); ring.rotation.x = Math.PI / 2; ring.position.y = 0.16; g.add(ring);
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.95, 0.3, 0), new THREE.Vector3(1.3, 1.0, 0), new THREE.Vector3(1.05, 1.7, 0), new THREE.Vector3(1.2, 2.3, 0), new THREE.Vector3(1.62, 2.42, 0)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.19, 14), pink));
  g.add(blob(pink, 0.3, 0.26, 0.25, 1.7, 2.4, 0));
  const billA = blob(vinyl(WHITE), 0.2, 0.12, 0.12, 1.98, 2.28, 0, true); billA.rotation.z = -0.6; g.add(billA);
  const billB = blob(eyeMat(INK), 0.15, 0.1, 0.105, 2.1, 2.1, 0, true); billB.rotation.z = -1.1; g.add(billB);
  for (const s of [1, -1]) {
    g.add(blob(eyeMat(INK), 0.045, 0.045, 0.045, 1.78, 2.48, 0.22 * s, true));
    const wing = blob(pink, 0.62, 0.3, 0.2, -0.15, 0.62, 1.0 * s); wing.rotation.set(0.3 * s, 0, 0.35); g.add(wing);
  }
  const tail = blob(pink, 0.4, 0.26, 0.34, -1.25, 0.62, 0); tail.rotation.z = -0.6; g.add(tail);
  return g;
}
function makeLilo(color) {
  const g = new THREE.Group(); const m = vinyl(color);
  for (let i = 0; i < 5; i++) { const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 2.3, 6, 14), m); t.rotation.z = Math.PI / 2; t.position.set(0, 0.1, (i - 2) * 0.38); g.add(t); }
  const pillow = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 1.5, 6, 14), m); pillow.rotation.x = Math.PI / 2; pillow.position.set(1.45, 0.16, 0); g.add(pillow);
  return g;
}

export function createScene(canvas, { reduced = false, onSqueak = () => {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd9f8ff, 28, 95);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 500);

  // Reflections: a tiny studio baked once.
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), new THREE.MeshBasicMaterial({ color: 0x9fdcf0, side: THREE.BackSide })));
  const panel = (col, x, y, z, s) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })); p.position.set(x, y, z); p.lookAt(0, 0, 0); envScene.add(p); };
  panel(0xffffff, 0, 16, 0, 22); panel(0xffffff, 12, 6, 10, 9); panel(0xff7fc0, -14, 2, 6, 10); panel(0x30d0ff, 0, -14, 0, 26);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.03).texture; pmrem.dispose();

  // Sky dome with a sun that sets as you scroll.
  const skyU = { uTop: { value: c3(0) }, uHorizon: { value: c3(0) }, uSun: { value: c3(0) }, uSunDir: { value: new THREE.Vector3(0, 1, 0) } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uTop,uHorizon,uSun; uniform vec3 uSunDir; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float h = clamp(d.y,0.0,1.0);
        vec3 col = mix(uHorizon,uTop,pow(h,0.5));
        float s = max(dot(d,normalize(uSunDir)),0.0);
        col += uSun * (smoothstep(0.9985,0.9992,s)*1.6 + pow(s,40.0)*0.35 + pow(s,6.0)*0.12);
        gl_FragColor = vec4(col,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  scene.add(sky);

  const starGeo = new THREE.BufferGeometry(); const sp = [];
  for (let i = 0; i < 500; i++) { const a = Math.random() * Math.PI * 2, e = Math.acos(Math.random() * 0.95 + 0.03), r = 260; sp.push(Math.cos(a) * Math.sin(e) * r, Math.cos(e) * r, Math.sin(a) * Math.sin(e) * r); }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);

  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  const clouds = new THREE.Group();
  [[-46, 15, -70, 1.5], [30, 20, -85, 2], [70, 13, -40, 1.3], [-80, 18, -10, 1.7], [-20, 24, -95, 1.2], [58, 16, 52, 1.6], [-62, 14, 60, 1.4]].forEach(([x, y, z, s]) => {
    const c = new THREE.Group();
    [[0, 0, 0, 3.4], [3.6, -0.4, 0, 2.6], [-3.4, -0.5, 0.4, 2.4], [1.4, 1.6, -0.3, 2.3], [-1.6, 1.2, 0.2, 2]].forEach(([a, b, d, r]) => { const m = new THREE.Mesh(sphereLo(), cloudMat); m.scale.set(r, r * 0.72, r); m.position.set(a, b, d); c.add(m); });
    c.position.set(x, y, z); c.scale.setScalar(s); clouds.add(c);
  });
  scene.add(clouds);

  // Water
  const waterU = { uTime: { value: 0 }, uShallow: { value: c3(0) }, uDeep: { value: c3(0) }, uCaustic: { value: c3(0) }, uHorizon: { value: c3(0) }, uGlow: { value: 0 } };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(260, 260, 200, 200), new THREE.ShaderMaterial({
    uniforms: waterU, fog: false,
    vertexShader: `uniform float uTime; varying vec3 vWorld; varying float vH; ${WAVE_GLSL}
      void main(){ vec4 wp = modelMatrix * vec4(position,1.0); float h = waveH(wp.xz,uTime); wp.y += h; vWorld = wp.xyz; vH = h; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uTime,uGlow; uniform vec3 uShallow,uDeep,uCaustic,uHorizon; varying vec3 vWorld; varying float vH;
      float caustic(vec2 uv, float t){
        vec2 p = mod(uv*6.28318,6.28318)-250.0; vec2 i = p; float c = 1.0; float inten = 0.005;
        for(int n=0;n<4;n++){ float tt = t*(1.0-(3.5/float(n+1)));
          i = p + vec2(cos(tt-i.x)+sin(tt+i.y), sin(tt-i.y)+cos(tt+i.x));
          c += 1.0/length(vec2(p.x/(sin(i.x+tt)/inten), p.y/(cos(i.y+tt)/inten))); }
        c /= 4.0; c = 1.17-pow(c,1.4); return pow(abs(c),8.0);
      }
      void main(){
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(V.y,0.0), 3.0);
        float c = caustic(vWorld.xz*0.085, uTime*0.55) + 0.5*caustic(vWorld.xz*0.05+3.1, uTime*0.4);
        vec3 col = mix(uDeep,uShallow, smoothstep(-0.2,0.22,vH)*0.55+0.35);
        col += uCaustic * c * (0.55 + uGlow);
        col = mix(col,uHorizon,fres*0.7);
        float d = length(vWorld.xz - cameraPosition.xz);
        col = mix(col,uHorizon, smoothstep(26.0,95.0,d));
        gl_FragColor = vec4(col,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  water.rotation.x = -Math.PI / 2; scene.add(water);

  // Lights
  const hemi = new THREE.HemisphereLight(0xffffff, 0x29c5e6, 1.1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.6); scene.add(sun);
  const neonA = new THREE.PointLight(PINK, 0, 30, 1.6), neonB = new THREE.PointLight(ACID, 0, 30, 1.6), neonC = new THREE.PointLight(0x4d7dff, 0, 30, 1.6);
  scene.add(neonA, neonB, neonC);

  // Floaters
  const floaters = [];
  function addFloater(obj, o) {
    const f = Object.assign({ obj, x: 0, z: 0, base: 0, rot: 0, spin: 0, orbit: 0, phase: Math.random() * 6, hopY: 0, hopV: 0, twirl: 0, tilt: 1, scale: obj.scale.x, pop: 1 }, o);
    f.r = Math.hypot(f.x, f.z); f.a = Math.atan2(f.z, f.x);
    obj.traverse((m) => { m.userData.floater = f; });
    floaters.push(f); scene.add(obj); return f;
  }
  const hero = makeDuck(PINK, { hero: true }); hero.scale.setScalar(1.25);
  const heroF = addFloater(hero, { x: 0, z: 0, base: -0.08, poke: true, hero: true, tilt: 0.6 });
  const outfits = makeOutfits(hero.userData.head);
  let outfit = 'none';

  const mini = (color, s, x, z, rot, orbit) => { const d = makeDuck(color); d.scale.setScalar(s); return addFloater(d, { x, z, rot, orbit, base: -0.03 * s, poke: true }); };
  mini(ACID, 0.42, 2.9, 2.6, 0.6, 0.05); mini(INK, 0.36, -3.6, 1.6, -0.4, -0.04); mini(WHITE, 0.4, -2.2, -3.4, 2.2, 0.06);
  mini(PINK, 0.3, 4.6, -2.4, 3.6, -0.05); mini(ACID, 0.26, -5.6, -1.2, 1.2, 0.03); mini(PINK, 0.34, 1.2, 4.6, -1.8, -0.035);
  mini(WHITE, 0.28, 6.8, 1.4, 0.2, 0.025); mini(INK, 0.3, -1.4, 6.2, 2.9, 0.03);
  addFloater(makeRing(['#FF2E93', '#ffffff', '#FF2E93', '#ffffff', '#FF2E93', '#ffffff', '#FF2E93', '#ffffff']), { x: -3.4, z: -1.6, spin: 0.12, orbit: 0.02 });
  addFloater(makeRing(['#C6FF00', '#0A0A0A', '#C6FF00', '#0A0A0A', '#C6FF00', '#0A0A0A'], 0.8, 0.3), { x: 3.9, z: -4.2, spin: -0.16, orbit: -0.03 });
  addFloater(makeRing(RAINBOW.map((h) => '#' + h.toString(16).padStart(6, '0')), 1.25, 0.42), { x: -7.4, z: -6.2, spin: 0.08, orbit: 0.015 });
  addFloater(makeBall(['#FF2E93', '#ffffff', '#C6FF00', '#ffffff', '#0A0A0A', '#ffffff']), { x: 1.9, z: -2.9, spin: 0.5, orbit: 0.06, poke: true });
  addFloater(makeBall(['#C6FF00', '#FF2E93', '#C6FF00', '#FF2E93', '#C6FF00', '#FF2E93'], 0.45), { x: -1.9, z: 3.5, spin: -0.6, orbit: -0.05, poke: true });
  const uni = makeUnicorn(); uni.scale.setScalar(1.15); addFloater(uni, { x: 5.6, z: -6.4, rot: 2.5, orbit: 0.018, tilt: 0.5, poke: true });
  // More floaties: pizza slices, doughnuts, a flamingo and a second unicorn.
  addFloater(makePizza(), { x: 1.0, z: 3.7, rot: 2.0, orbit: 0.03, spin: 0.05, poke: true });
  const pizza2 = makePizza(); pizza2.scale.setScalar(0.8); addFloater(pizza2, { x: -8.8, z: -1.9, rot: 0.3, orbit: -0.02, spin: -0.04, poke: true });
  addFloater(makeDonut(ACID), { x: 3.5, z: -1.4, spin: 0.1, orbit: 0.025, poke: true });
  addFloater(makeDonut(PINK, 0.7, 0.32), { x: -5.2, z: 5.6, spin: -0.14, orbit: -0.03, poke: true });
  addFloater(makeFlamingo(), { x: -2.4, z: -5.8, rot: 0.2, orbit: 0.02, tilt: 0.5, poke: true });
  const uni2 = makeUnicorn(INK); uni2.scale.setScalar(0.9); addFloater(uni2, { x: -10.2, z: 5.2, rot: -0.4, orbit: 0.012, tilt: 0.5, poke: true });
  addFloater(makeLilo(ACID), { x: -6.2, z: 3.4, rot: 0.5, orbit: -0.02, spin: 0.03 });
  addFloater(makeLilo(PINK), { x: 8.4, z: 5.6, rot: -0.8, orbit: 0.015, spin: -0.02 });

  // Disco ball for the night end of the page.
  const disco = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 5), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08, flatShading: true }));
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 30, 6), new THREE.MeshBasicMaterial({ color: 0x777777 })); cord.position.y = 16;
  disco.add(ball, cord); disco.position.set(-1.2, 22, -2.2); scene.add(disco);

  // Ripples
  const ripples = [];
  const rippleGeo = new THREE.RingGeometry(0.86, 1, 48);
  for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(rippleGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false })); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); ripples.push({ m, life: 1 }); }
  function ripple(x, z, size = 1) { const r = ripples.find((q) => q.life >= 1) || ripples[0]; r.life = 0; r.size = size; r.m.position.set(x, 0.14, z); r.m.visible = true; }

  // Drops: ducks that fall in when you click the water.
  const drops = []; const DROP_COLORS = [PINK, ACID, WHITE, INK];
  function drop(x, z, delay = 0) {
    if (drops.length >= 40) { const old = drops.shift(); scene.remove(old.obj); floaters.splice(floaters.indexOf(old), 1); }
    const d = makeDuck(DROP_COLORS[Math.floor(Math.random() * DROP_COLORS.length)]);
    const s = 0.24 + Math.random() * 0.2; d.scale.setScalar(s);
    const f = addFloater(d, { x, z, rot: Math.random() * 6.3, orbit: (Math.random() - 0.5) * 0.06, base: -0.03 * s, poke: true, hopY: reduced ? 0 : 7 + delay * 9, hopV: 0, falling: !reduced });
    drops.push(f);
  }

  // State
  let progress = 0, target = 0, time = 0, last = performance.now(), running = true, portrait = false, ready = false;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const ray = new THREE.Raycaster(); const v2 = new THREE.Vector2(); const v3 = new THREE.Vector3(); const look = new THREE.Vector3();

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; portrait = w / h < 0.85;
    camera.fov = portrait ? 50 : 38;
    // Push the duck to the right on wide screens and down on phones, so the copy has room.
    if (portrait) {
      // Sit the duck in the gap between the hero buttons and the bottom of the screen.
      const cta = document.querySelector('.hero__cta');
      const bottom = cta ? cta.getBoundingClientRect().bottom + window.scrollY : h * 0.7;
      const centre = Math.min(0.83, Math.max(0.7, (bottom + h) / 2 / h + 0.02));
      camera.setViewOffset(w, h, 0, -h * (centre - 0.47), w, h);
    } else camera.setViewOffset(w, h, -w * 0.2, -h * 0.03, w, h);
    camera.updateProjectionMatrix();
  }

  function setOutfit(name) { outfit = name; for (const k in outfits) outfits[k].visible = outfits[k].visible || k === name; heroF.hopV = Math.max(heroF.hopV, 2.2); }

  function hop(f, strength = 4.2) { if (f.hopY < 0.05) { f.hopV = strength; f.twirl = (Math.random() < 0.5 ? 1 : -1) * 9; } }

  function poke(cx, cy) {
    const r = canvas.getBoundingClientRect();
    v2.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(v2, camera);
    const hits = ray.intersectObjects(floaters.filter((f) => f.poke).map((f) => f.obj), true);
    // Outfits join the duck after it is tagged, so walk up to the floater that owns whatever was hit.
    let hitObj = hits.length ? hits[0].object : null; while (hitObj && !hitObj.userData.floater) hitObj = hitObj.parent;
    if (hitObj) { const f = hitObj.userData.floater; hop(f, f.hero ? 3.4 : 4.6); ripple(f.obj.position.x, f.obj.position.z, f.hero ? 2.6 : 1.2); onSqueak(f.hero ? 1 : 1.5 + Math.random() * 0.6); return 'duck'; }
    const d = ray.ray.direction, o = ray.ray.origin;
    if (d.y < -0.02) { const t = -o.y / d.y; if (t < 46) { const x = o.x + d.x * t, z = o.z + d.z * t; ripple(x, z, 1.4); drop(x, z); return 'water'; } }
    return null;
  }
  function rain(n = 14) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, r = 2.5 + Math.random() * 6; drop(Math.cos(a) * r, Math.sin(a) * r, Math.random() * 1.6); } }

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    time += dt * (reduced ? 0 : 1); // reduced motion: still water, the view only moves when you scroll or poke
    progress += (target - progress) * Math.min(1, dt * 4);
    pointer.sx += (pointer.x - pointer.sx) * Math.min(1, dt * 3); pointer.sy += (pointer.y - pointer.sy) * Math.min(1, dt * 3);
    const p = progress;
    const tod = smooth(0.06, 0.9, p);           // 0 day, 0.5 sunset, 1 night
    const night = smooth(0.62, 0.95, tod), day = 1 - smooth(0.2, 0.6, tod);

    // Colours
    key('skyTop', tod, skyU.uTop.value); key('horizon', tod, skyU.uHorizon.value); key('sun', tod, skyU.uSun.value);
    scene.fog.color.copy(skyU.uHorizon.value);
    key('shallow', tod, waterU.uShallow.value); key('deep', tod, waterU.uDeep.value); key('caustic', tod, waterU.uCaustic.value);
    waterU.uHorizon.value.copy(skyU.uHorizon.value); waterU.uTime.value = time; waterU.uGlow.value = night * 0.5;
    key('hemiSky', tod, hemi.color); key('hemiGnd', tod, hemi.groundColor); hemi.intensity = lerp(1.15, 0.35, night);
    key('cloud', tod, cloudMat.color); clouds.rotation.y = time * 0.004;
    const sunAng = lerp(1.02, -0.16, smooth(0, 0.75, tod));
    v3.set(Math.cos(sunAng) * 0.72, Math.sin(sunAng), -Math.cos(sunAng) * 0.7).normalize();
    skyU.uSunDir.value.copy(v3); sun.position.copy(v3).multiplyScalar(30); key('sun', tod, sun.color);
    sun.intensity = lerp(2.7, 0.5, smooth(0.35, 0.9, tod));
    scene.environmentIntensity = lerp(1, 0.22, night);
    stars.material.opacity = night * 0.9;
    const beat = 0.75 + 0.25 * Math.sin(time * 7.8);
    neonA.intensity = night * 260 * beat; neonB.intensity = night * 170 * (1.5 - beat); neonC.intensity = night * 150;
    neonA.position.set(Math.cos(time * 0.9) * 6, 3.2, Math.sin(time * 0.9) * 6);
    neonB.position.set(Math.cos(time * 0.7 + 2.2) * 7, 2.6, Math.sin(time * 0.7 + 2.2) * 7);
    neonC.position.set(Math.cos(-time * 0.5 + 4) * 8, 4.5, Math.sin(-time * 0.5 + 4) * 8);
    disco.position.y = lerp(22, 5.4, smooth(0.55, 0.95, tod)) + Math.sin(time * 0.8) * 0.08; ball.rotation.y = time * 0.6;

    // Floaters
    for (const f of floaters) {
      if (f.orbit && !reduced) f.a += f.orbit * dt;
      const x = f.r ? Math.cos(f.a) * f.r : f.x, z = f.r ? Math.sin(f.a) * f.r : f.z;
      const h = waveH(x, z, time);
      if (f.hopV || f.hopY > 0) {
        f.hopV -= 14 * dt; f.hopY += f.hopV * dt;
        if (f.hopY <= 0) { if (f.falling || f.hopV < -3) ripple(x, z, f.hero ? 2.4 : 1); f.hopY = 0; f.hopV = 0; f.falling = false; }
      }
      if (f.twirl) { f.rot += f.twirl * dt; f.twirl *= Math.pow(0.04, dt); if (Math.abs(f.twirl) < 0.05) f.twirl = 0; }
      if (!reduced) f.rot += f.spin * dt;
      f.obj.position.set(x, h + f.base + f.hopY, z);
      const sx = waveH(x + 0.5, z, time) - waveH(x - 0.5, z, time), sz = waveH(x, z + 0.5, time) - waveH(x, z - 0.5, time);
      f.obj.rotation.set(-sz * 0.9 * f.tilt + Math.sin(time * 1.3 + f.phase) * 0.04, f.rot, sx * 0.9 * f.tilt + Math.sin(time * 1.1 + f.phase) * 0.05);
    }
    // Hero duck slowly turns to keep its profile to the camera, like the logo.
    for (const k in outfits) { const o = outfits[k], want = k === outfit ? 1 : 0.001; const s = o.scale.x + (want - o.scale.x) * Math.min(1, dt * 10); o.scale.setScalar(s); if (s < 0.01 && k !== outfit) o.visible = false; }
    for (const r of ripples) { if (r.life < 1) { r.life += dt * 0.9; const s = r.size * (0.4 + r.life * 3.2); r.m.scale.set(s, s, s); r.m.material.opacity = (1 - r.life) * 0.75; r.m.position.y = waveH(r.m.position.x, r.m.position.z, time) + 0.06; if (r.life >= 1) r.m.visible = false; } }

    // Camera: a slow orbit from 3pm to 10pm, plus a little pointer parallax.
    const a = lerp(-0.18, 1.5, p) + pointer.sx * 0.07;
    const rad = (portrait ? 13.5 : 10.2) - 1.2 * Math.sin(p * Math.PI);
    const cy = lerp(2.5, 1.5, smooth(0, 0.5, p)) + lerp(0, 1.3, smooth(0.6, 1, p)) - pointer.sy * 0.25;
    camera.position.set(Math.sin(a) * rad, cy, Math.cos(a) * rad);
    look.set(0, lerp(1.35, 2.3, smooth(0.6, 1, p)), 0); camera.lookAt(look);
    if (!heroF.twirl) { const want = lerp(-0.18, 1.5, p) - 0.95; heroF.rot += Math.atan2(Math.sin(want - heroF.rot), Math.cos(want - heroF.rot)) * Math.min(1, reduced ? 1 : dt * 1.5); }

    renderer.render(scene, camera);
    if (!ready) { ready = true; canvas.dispatchEvent(new Event('sceneready')); }
  }

  resize(); requestAnimationFrame(frame);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { const on = !document.hidden; if (on && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); } else if (!on) running = false; });
  if (!reduced) window.addEventListener('pointermove', (e) => { pointer.x = (e.clientX / window.innerWidth) * 2 - 1; pointer.y = (e.clientY / window.innerHeight) * 2 - 1; }, { passive: true });

  return { setProgress: (v) => { target = clamp01(v); }, setOutfit, poke, rain, resize };
}
