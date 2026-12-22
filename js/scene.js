// DUCKIES pool scene. One fixed canvas behind the page.
// The scroll position drives the time of day: 3pm sun at the top, 10pm disco at the bottom.
import * as THREE from '../vendor/three.module.js';
import { DUCK_P, DUCK_I, DUCK_BILL } from './duck-model.js';

const PINK = 0xff2e93, ACID = 0xc6ff00, INK = 0x0a0a0a, WHITE = 0xffffff, GOLD = 0xffc93c, YELLOW = 0xffc61a, ORANGE = 0xff4a1c;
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
const HR = 0.82;                 // the head's radius on the model as it comes; outfits are drawn at this size
const HEAD_K = 1.32;             // how much bigger the page makes the head
const NECK = [0.6, 0.85, 0];     // the head grows from here
const HEAD_R = HR * HEAD_K;
const HEAD_SINK = 0.17;          // and then settles into the body by this much
const HEAD_AT = [NECK[0], NECK[1] + (1.6 - NECK[1]) * HEAD_K - HEAD_SINK, NECK[2]];
const EYE = [0.76, 0.3, 0.52];    // which way each eye faces from the middle of the head (z flips for the other side)
const eyeDir = (s) => new THREE.Vector3(EYE[0], EYE[1], EYE[2] * s).normalize();
const BODY_AT = [-0.05, 0.1, 0]; // middle of the body, in the model's own space
const WATER_Y = -0.36;           // where the water line crosses the model, in its own space

// ---- The duck ----
// The mesh is a real model (see duck-model.js for the source and licence). It arrives turned to face +x.
// The page then pushes it toward a cartoon bath duck: a bigger head, a flat wide bill, a rounder body and
// a smaller tail. The shader colours the bill (whatever sticks out of the front of the head) and draws
// the big eyes, so one mesh can be any colour and no texture is needed.
const DUCK_LIFT = 0.36; // the model's base sits below the old duck's, so raise it to float at the same line
function shapeDuck(pos) {
  const H0 = [0.6, 1.6, 0], B0 = [1.4, 1.36, 0];
  for (let i = 0, v = 0; i < pos.length; i += 3, v++) {
    let x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x > 1.15 && y > 1.0) { // the bill: shorter, flatter and wider. The further a point stands out from the head, the more it moves, so the bill stays joined on.
      const w = smooth(1.03, 1.22, Math.hypot(x - H0[0], y - H0[1], z - H0[2]) / HR);
      x = lerp(x, B0[0] + (x - B0[0]) * 0.8, w); y = lerp(y, B0[1] + (y - B0[1]) * 0.62 - 0.05, w); z = lerp(z, z * 1.36, w);
    }
    const head = smooth(0.72, 1.0, y) * smooth(-0.75, -0.35, x), tail = smooth(-0.75, -1.05, x) * smooth(0.3, 0.6, y);
    const body = 1 - head;
    x = lerp(x, BODY_AT[0] + (x - BODY_AT[0]) * 0.93, body); z = lerp(z, z * 1.1, body);
    const t = lerp(1, 0.68, tail); x = -0.85 + (x + 0.85) * t; y = 0.45 + (y - 0.45) * t; z *= t;
    const k = lerp(1, HEAD_K, head);
    pos[i] = NECK[0] + (x - NECK[0]) * k; pos[i + 1] = NECK[1] + (y - NECK[1]) * k - HEAD_SINK * head; pos[i + 2] = NECK[2] + (z - NECK[2]) * k;
  }
}
// Smooth normals for the reshaped mesh. Vertices that share a place (the model is cut along its texture
// seams) share a normal, so no seam shows.
function smoothNormals(pos, index) {
  const slot = new Map(), of = new Int32Array(pos.length / 3); let n = 0;
  for (let v = 0; v < of.length; v++) { const key = DUCK_P[v * 3] + ',' + DUCK_P[v * 3 + 1] + ',' + DUCK_P[v * 3 + 2]; let s = slot.get(key); if (s === undefined) { s = n++; slot.set(key, s); } of[v] = s; }
  const sum = new Float32Array(n * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    a.fromArray(pos, index[i] * 3); b.fromArray(pos, index[i + 1] * 3); c.fromArray(pos, index[i + 2] * 3);
    b.sub(a); c.sub(a); b.cross(c); // length is twice the triangle's area, so big triangles count for more
    for (let j = 0; j < 3; j++) { const s = of[index[i + j]] * 3; sum[s] += b.x; sum[s + 1] += b.y; sum[s + 2] += b.z; }
  }
  const out = new Float32Array(pos.length);
  for (let v = 0; v < of.length; v++) { const s = of[v] * 3, l = Math.hypot(sum[s], sum[s + 1], sum[s + 2]) || 1; out[v * 3] = sum[s] / l; out[v * 3 + 1] = sum[s + 1] / l; out[v * 3 + 2] = sum[s + 2] / l; }
  return out;
}
const duckGeo = () => geom('duck', () => {
  const g = new THREE.BufferGeometry();
  const scaled = (src, by) => { const out = new Float32Array(src.length); for (let i = 0; i < src.length; i++) out[i] = src[i] / by; return out; };
  const pos = scaled(DUCK_P, 1000); shapeDuck(pos);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(smoothNormals(pos, DUCK_I), 3));
  g.setAttribute('aBill', new THREE.BufferAttribute(Float32Array.from(DUCK_BILL), 1));
  g.setIndex(new THREE.BufferAttribute(DUCK_I, 1));
  return g;
});
// Shader pieces every duck material shares: the bill, and two big cartoon eyes drawn on
// the head (white, a dark pupil looking ahead, a glint, a thin dark rim).
const DUCK_GLSL = `
uniform vec3 uBill; uniform vec3 uHead; uniform float uHeadR; varying vec3 vObj; varying float vBill;
// The bill is the part of the bill's own triangles that stands clear of the head.
float duckBillAt( vec3 obj ) { float d = length( obj - uHead ) / uHeadR; float w = fwidth( d ) + 0.0001; return step( 0.001, vBill ) * smoothstep( 1.1 - w, 1.1 + w, d ); }
float duckOval( vec2 p, vec2 c, vec2 r ) { float d = length( ( p - c ) / r ); float w = fwidth( d ) + 0.0001; return 1.0 - smoothstep( 1.0 - w, 1.0 + w, d ); }
// x: rim, y: white, z: pupil, w: glint
vec4 duckEyes( vec3 obj ) {
  vec3 q = ( obj - uHead ) / uHeadR; float len = length( q ); float s = q.z < 0.0 ? -1.0 : 1.0;
  vec3 e = normalize( vec3( ${EYE[0].toFixed(3)}, ${EYE[1].toFixed(3)}, ${EYE[2].toFixed(3)} * s ) );
  vec3 rt = normalize( cross( vec3( 0.0, 1.0, 0.0 ), e ) ); vec3 up = cross( e, rt ); vec3 n = q / len;
  if ( dot( n, e ) < 0.45 || len < 0.8 || len > 1.2 ) return vec4( 0.0 );
  vec2 p = vec2( dot( n, rt ) * s, dot( n, up ) ); // x runs toward the bill on both sides
  return vec4( duckOval( p, vec2( 0.0 ), vec2( 0.325, 0.4 ) ), duckOval( p, vec2( 0.0 ), vec2( 0.29, 0.365 ) ), duckOval( p, vec2( 0.075, -0.03 ), vec2( 0.165, 0.225 ) ), duckOval( p, vec2( 0.02, 0.075 ), vec2( 0.055, 0.065 ) ) );
}
vec3 duckPaint( vec3 base, float bill, vec4 eyes ) {
  vec3 c = mix( base, uBill, bill );
  c = mix( c, vec3( 0.006 ), eyes.x ); c = mix( c, vec3( 1.0 ), eyes.y ); c = mix( c, vec3( 0.006 ), eyes.z ); return mix( c, vec3( 1.0 ), eyes.w );
}`;
function duckShader(shader, bill, mirror) {
  shader.uniforms.uBill = { value: bill }; shader.uniforms.uHead = { value: new THREE.Vector3(...HEAD_AT) }; shader.uniforms.uHeadR = { value: HEAD_R };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aBill; varying vec3 vObj; varying float vBill;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vBill = aBill;');
  let f = shader.fragmentShader.replace('#include <common>', '#include <common>' + DUCK_GLSL + (mirror ? MIRROR_GLSL : ''));
  f = f.replace('#include <map_fragment>', [
    'float duckBill = duckBillAt( vObj );',
    'vec4 duckEye = duckEyes( vObj ) * ( 1.0 - duckBill );',
    'float duckSkin = 1.0 - max( duckBill, duckEye.x );',
    mirror ? 'vec4 duckTile = mirrorTile( vObj ); diffuseColor.rgb *= duckTile.w;' : '',
    'diffuseColor.rgb = duckPaint( diffuseColor.rgb, duckBill, duckEye );',
  ].join('\n'));
  // Eyes are glossy like glass; on the mirror duck the bill and eyes are not mirrors.
  f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.08, duckEye.x );' + (mirror ? '\nmetalnessFactor *= duckSkin; roughnessFactor = mix( 0.3, roughnessFactor, max( duckSkin, duckEye.x ) );' : ''));
  if (mirror) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( normal + duckTile.xyz * 0.8 * duckSkin );');
  shader.fragmentShader = f;
}
const BILL_OF = { [PINK]: ACID, [ACID]: PINK, [INK]: PINK, [WHITE]: PINK, [YELLOW]: ORANGE };
const duckMat = (color) => mat('duck' + color, () => {
  const m = vinyl(color);
  const bill = new THREE.Color(BILL_OF[color] || ACID);
  m.onBeforeCompile = (shader) => duckShader(shader, bill, false);
  return m;
});

// A cartoon bath duck. It faces +x.
function makeDuck(color) {
  const g = new THREE.Group();
  const lift = new THREE.Group(); lift.position.y = DUCK_LIFT; g.add(lift);
  const mesh = new THREE.Mesh(duckGeo(), duckMat(color)); lift.add(mesh);
  // Outfits are drawn for a head of radius HR; the head group scales them up to the real head.
  const head = new THREE.Group(); head.position.set(HEAD_AT[0], HEAD_AT[1], HEAD_AT[2]); head.scale.setScalar(HEAD_K); lift.add(head);
  g.userData.head = head; g.userData.mesh = mesh;
  return g;
}

// ---- Fitting outfits to the model ----
// Anything worn on the body is laid on the mesh itself: a ray from outside finds the skin, so straps and
// rings follow whatever duck model is loaded. Points are in the model's own space.
const _ray = new THREE.Ray(), _ta = new THREE.Vector3(), _tb = new THREE.Vector3(), _tc = new THREE.Vector3(), _hit = new THREE.Vector3();
function skinAt(dir, from = BODY_AT, far = 6) {
  const P = duckGeo().attributes.position, I = duckGeo().index.array;
  const d = dir.clone().normalize();
  _ray.origin.set(from[0], from[1], from[2]).addScaledVector(d, far); _ray.direction.copy(d).negate();
  let best = Infinity;
  for (let i = 0; i < I.length; i += 3) {
    _ta.fromBufferAttribute(P, I[i]); _tb.fromBufferAttribute(P, I[i + 1]); _tc.fromBufferAttribute(P, I[i + 2]);
    if (_ray.intersectTriangle(_ta, _tb, _tc, false, _hit)) { const t = _hit.distanceTo(_ray.origin); if (t < best) best = t; }
  }
  return best < Infinity ? _ray.origin.clone().addScaledVector(_ray.direction, best) : new THREE.Vector3(from[0], from[1], from[2]).addScaledVector(d, 1);
}
// How far the duck reaches forward, back and sideways at one height.
function girth(y, x = BODY_AT[0]) {
  const at = [x, y, 0], reach = (dx, dz) => skinAt(new THREE.Vector3(dx, 0, dz), at);
  const front = reach(1, 0).x, back = reach(-1, 0).x, side = Math.abs(reach(0, 1).z);
  return { cx: (front + back) / 2, rx: (front - back) / 2, rz: side };
}
function strap(dirs, material, { r = 0.045, off = 0.03, closed = false } = {}) {
  const pts = dirs.map((d) => { const n = d.clone().normalize(); return skinAt(n).addScaledVector(n, off); });
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), pts.length * 3, r, 8, closed), material);
}
const UP = new THREE.Vector3(0, 1, 0);
const along = (mesh, dir) => { mesh.quaternion.setFromUnitVectors(UP, dir.clone().normalize()); return mesh; };

// The mirror-ball duck: the same mesh, tiled in little mirrors. The bill and the eyes stay as they are.
const MIRROR_GLSL = `
uniform vec3 uBody;
float dhash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
// xyz: how this mirror is tipped, w: its brightness (dark in the gaps between mirrors)
vec4 mirrorTile( vec3 obj ) {
  vec3 q = normalize( distance( obj, uHead ) < uHeadR * 1.08 ? obj - uHead : obj - uBody );
  float rows = 20.0; float lat = asin( clamp( q.y, -1.0, 1.0 ) ) / 3.14159 + 0.5; float row = floor( lat * rows );
  float cols = max( 5.0, floor( sin( ( row + 0.5 ) / rows * 3.14159 ) * rows * 2.0 ) );
  float lon = atan( q.z, q.x ) / 6.28318 + 0.5; float col = floor( lon * cols );
  vec2 cell = vec2( fract( lat * rows ), fract( lon * cols ) );
  float tile = smoothstep( 0.0, 0.06, cell.x ) * smoothstep( 1.0, 0.94, cell.x ) * smoothstep( 0.0, 0.06, cell.y ) * smoothstep( 1.0, 0.94, cell.y );
  vec3 rnd = vec3( dhash( vec2( row, col ) ), dhash( vec2( col + 17.0, row ) ), dhash( vec2( row + 5.0, col + 29.0 ) ) ) - 0.5;
  return vec4( rnd, mix( 0.2, 0.62 + 0.76 * ( rnd.z + 0.5 ) * ( rnd.x + 0.5 ), tile ) );
}`;
const mirrorMat = () => mat('mirror', () => {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.1 });
  const bill = new THREE.Color(PINK);
  m.onBeforeCompile = (shader) => { shader.uniforms.uBody = { value: new THREE.Vector3(...BODY_AT) }; duckShader(shader, bill, true); };
  return m;
});

// Every outfit is a group on the head. Things worn on the body go in a sub-group moved back to the
// model's own space, so they can be placed with skinAt and girth.
function makeOutfits(head) {
  const outfits = {};
  const onBody = (group) => { const b = new THREE.Group(); b.scale.setScalar(1 / HEAD_K); b.position.set(-HEAD_AT[0] / HEAD_K, -HEAD_AT[1] / HEAD_K, -HEAD_AT[2] / HEAD_K); group.add(b); return b; };
  const hex = (h) => '#' + h.toString(16).padStart(6, '0');
  const black = new THREE.MeshPhysicalMaterial({ color: INK, roughness: 0.08, clearcoat: 1 });
  const gold = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.22 });
  const headBand = (material, r = 0.04) => {
    const band = new THREE.Mesh(new THREE.TorusGeometry(HR * 0.99, r, 8, 48, Math.PI * 1.25), material);
    band.rotation.set(Math.PI / 2, 0, Math.PI * 0.375); band.position.y = HR * 0.22; return band;
  };

  const shades = new THREE.Group();
  shades.add(headBand(black));
  for (const s of [1, -1]) {
    const d = eyeDir(s);
    const lens = new THREE.Mesh(sphere(), black); lens.scale.set(0.36, 0.34, 0.07);
    lens.position.copy(d).multiplyScalar(HR); lens.lookAt(d.clone().multiplyScalar(3)); shades.add(lens);
  }
  const bridge = new THREE.Mesh(sphere(), black); bridge.scale.set(0.05, 0.06, 0.3); bridge.position.set(HR * 0.97, HR * 0.22, 0); shades.add(bridge);
  outfits.shades = shades;

  const hat = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.85, 32), vinyl(ACID)); cone.position.y = 0.42; hat.add(cone);
  hat.add(blob(vinyl(WHITE), 0.1, 0.1, 0.1, 0, 0.88, 0));
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.045, 10, 32), vinyl(PINK)); brim.rotation.x = Math.PI / 2; brim.position.y = 0.02; hat.add(brim);
  hat.position.set(-0.06, HR * 0.9, 0); hat.rotation.z = 0.16;
  outfits.hat = hat;

  const crown = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.36, 0.2, 32, 1, true), new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.22, side: THREE.DoubleSide })); ring.position.y = 0.1; crown.add(ring);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 12), gold); spike.position.set(Math.cos(a) * 0.38, 0.34, Math.sin(a) * 0.38); crown.add(spike);
    crown.add(blob(vinyl(i % 2 ? PINK : ACID), 0.055, 0.055, 0.055, Math.cos(a) * 0.38, 0.52, Math.sin(a) * 0.38, true));
  }
  crown.position.set(-0.04, HR * 0.84, 0); crown.rotation.z = 0.12;
  outfits.crown = crown;

  // Pool party: dive mask, snorkel and a striped swim ring round the middle.
  const pool = new THREE.Group();
  pool.add(headBand(vinyl(PINK), 0.05));
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x7fe9ff, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.55 });
  for (const s of [1, -1]) {
    const d = eyeDir(s), out = d.clone().multiplyScalar(3);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.06, 10, 32), vinyl(ACID)); rim.position.copy(d).multiplyScalar(HR * 1.03); rim.lookAt(out); pool.add(rim);
    const lens = new THREE.Mesh(sphere(), glass); lens.scale.set(0.32, 0.32, 0.05); lens.position.copy(d).multiplyScalar(HR * 1.03); lens.lookAt(out); pool.add(lens);
  }
  pool.add(blob(vinyl(ACID), 0.07, 0.07, 0.24, HR * 1.0, HR * 0.3, 0));
  const pipe = new THREE.CatmullRomCurve3([[0.66, -0.16, 0.6], [0.44, 0.08, 0.84], [0.2, 0.55, 0.86], [0.12, 1.02, 0.8], [0.1, 1.36, 0.76]].map((p) => new THREE.Vector3(...p)));
  pool.add(new THREE.Mesh(new THREE.TubeGeometry(pipe, 40, 0.07, 10), vinyl(ACID)));
  pool.add(blob(black, 0.1, 0.1, 0.1, 0.66, -0.16, 0.6));
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 16), vinyl(PINK)); tip.position.set(0.1, 1.34, 0.76); tip.rotation.x = -0.1; pool.add(tip);
  {
    const yRing = WATER_Y + 0.22, g = girth(yRing), tube = 0.3;
    const swim = new THREE.Mesh(new THREE.TorusGeometry(1, tube, 20, 64), vinyl(WHITE, { map: stripeTexture(['#FF2E93', '#ffffff', '#FF2E93', '#ffffff', '#FF2E93', '#ffffff', '#FF2E93', '#ffffff']) }));
    swim.rotation.x = Math.PI / 2; swim.scale.set(g.rx + tube * 0.45, g.rz + tube * 0.45, 1); swim.position.set(g.cx, yRing, 0);
    onBody(pool).add(swim);
    pool.userData.footprint = Math.max(g.rx, g.rz) + tube * 1.5;
  }
  outfits.pool = pool;

  // Pride: a six-colour mohawk and a rainbow garland.
  const pride = new THREE.Group();
  const tall = [0.44, 0.56, 0.62, 0.58, 0.5, 0.4];
  RAINBOW.forEach((col, i) => {
    const a = (40 - i * 24) * Math.PI / 180, d = new THREE.Vector3(Math.sin(a), Math.cos(a), 0);
    const fin = along(new THREE.Mesh(new THREE.ConeGeometry(0.2, tall[i], 16), vinyl(col)), d);
    fin.scale.set(1, 1, 0.5); fin.position.copy(d).multiplyScalar(HR * 0.93 + tall[i] / 2 - 0.04); pride.add(fin);
  });
  {
    // The garland lies on the shoulders: a ring of skin points round the neck, seen from the body's middle.
    const axis = new THREE.Vector3(HEAD_AT[0] - BODY_AT[0], HEAD_AT[1] - BODY_AT[1], 0).normalize(), side = new THREE.Vector3(0, 0, 1), fwd = new THREE.Vector3().crossVectors(side, axis).negate();
    const dirs = [];
    for (let i = 0; i < 36; i++) { const t = (i / 36) * Math.PI * 2; dirs.push(axis.clone().multiplyScalar(Math.cos(0.8)).addScaledVector(fwd, Math.sin(0.8) * Math.cos(t)).addScaledVector(side, Math.sin(0.8) * Math.sin(t))); }
    const tex = stripeTexture([...RAINBOW, ...RAINBOW, ...RAINBOW, ...RAINBOW].map(hex));
    onBody(pride).add(strap(dirs, vinyl(WHITE, { map: tex }), { r: 0.12, off: 0.09, closed: true }));
  }
  outfits.pride = pride;

  // After dark: a leather cap and a harness.
  const dark = new THREE.Group();
  const leather = new THREE.MeshPhysicalMaterial({ color: INK, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25 });
  const cap = new THREE.Group();
  const capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.5, 0.18, 36), leather); capBand.position.y = 0.09; cap.add(capBand);
  const rise = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.52, 0.2, 36), leather); rise.position.set(0.02, 0.27, 0); rise.rotation.z = 0.16; cap.add(rise);
  const top = new THREE.Mesh(sphere(), leather); top.scale.set(0.67, 0.09, 0.67); top.position.set(0.0, 0.38, 0); top.rotation.z = 0.16; cap.add(top);
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.035, 32, 1, false, 0, Math.PI), black); visor.position.set(0.0, 0.03, 0); visor.rotation.z = -0.26; cap.add(visor);
  const chain = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.028, 8, 32, Math.PI * 0.8), gold); chain.rotation.set(Math.PI / 2, 0, -Math.PI * 0.4); chain.position.y = 0.1; cap.add(chain);
  cap.add(blob(gold, 0.07, 0.07, 0.04, 0.6, 0.27, 0, true));
  cap.position.set(-0.04, HR * 0.8, 0); cap.rotation.z = 0.06; dark.add(cap);
  {
    const body = onBody(dark), f = new THREE.Vector3(1, 0.12, 0).normalize();
    for (const s of [1, -1]) {
      const u = new THREE.Vector3(0, Math.sin(0.58), Math.cos(0.58) * s), dirs = [];
      for (let i = 0; i < 40; i++) { const t = (i / 40) * Math.PI * 2; dirs.push(f.clone().multiplyScalar(Math.cos(t)).addScaledVector(u, Math.sin(t))); }
      body.add(strap(dirs, leather, { r: 0.075, off: 0.04, closed: true }));
    }
    const chest = skinAt(f), oring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 10, 28), gold);
    oring.position.copy(chest).addScaledVector(f, 0.1); oring.lookAt(chest.clone().addScaledVector(f, 3)); body.add(oring);
  }
  outfits.afterdark = dark;

  // Classic: the yellow bath duck with an orange bill.
  const classic = new THREE.Group(); classic.userData.skin = duckMat(YELLOW);
  outfits.classic = classic;

  // Disco: the duck itself turns into a mirror ball.
  const discoFit = new THREE.Group(); discoFit.userData.skin = mirrorMat();
  outfits.disco = discoFit;

  // Rodeo: a cowboy hat with a sheriff star.
  const cowboy = new THREE.Group();
  {
    const prof = [[0, 0.56], [0.16, 0.6], [0.32, 0.6], [0.4, 0.53], [0.45, 0.07], [0.48, 0.025], [0.8, 0.03], [0.84, 0.06], [0.8, 0], [0.48, -0.02], [0.44, -0.03]].map(([x, y]) => new THREE.Vector2(x, y));
    const g = new THREE.LatheGeometry(prof, 56), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const r = Math.hypot(x, z);
      y += smooth(0.47, 0.84, r) * 0.27 * (z * z) / 0.7;                    // sides of the brim curl up
      if (r < 0.47 && y > 0.05) { z *= 0.84; if (y > 0.5) y -= 0.1 * Math.exp(-(z * z) / 0.012); } // pinched crown with a crease
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    cowboy.add(new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: WHITE, roughness: 0.45, clearcoat: 0.3, side: THREE.DoubleSide })));
    const hatBand = new THREE.Mesh(new THREE.TorusGeometry(0.455, 0.045, 8, 40), vinyl(PINK)); hatBand.rotation.x = Math.PI / 2; hatBand.scale.set(1, 0.84, 1); hatBand.position.y = 0.11; cowboy.add(hatBand);
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.055 : 0.13; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const badge = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: 0.03, bevelEnabled: false }), gold); badge.rotation.y = Math.PI / 2; badge.position.set(0.47, 0.2, 0); badge.scale.setScalar(1.25); cowboy.add(badge);
  }
  cowboy.position.set(-0.04, HR * 0.66, 0); cowboy.rotation.z = 0.1;
  outfits.cowboy = cowboy;

  // Devil: horns and a pointed tail.
  const devil = new THREE.Group();
  const red = vinyl(0xff1f3d);
  const hornGeo = new THREE.ConeGeometry(0.16, 0.62, 18, 10);
  { const p = hornGeo.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.31) / 0.62; p.setX(i, p.getX(i) + 0.24 * t * t); } hornGeo.computeVertexNormals(); }
  for (const s of [1, -1]) {
    const d = new THREE.Vector3(0.02, 0.76, 0.65 * s).normalize();
    const horn = along(new THREE.Mesh(hornGeo, red), d); horn.rotateY(s * Math.PI / 2);
    horn.scale.setScalar(1.3); horn.position.copy(d).multiplyScalar(HR * 0.9 + 0.34); devil.add(horn);
  }
  {
    const body = onBody(devil), root = skinAt(new THREE.Vector3(-1, 0.02, 0.38));
    const path = [[0.1, 0, 0], [-0.45, 0.1, 0.1], [-0.85, 0.55, 0.18], [-0.7, 1.15, 0.12], [-0.95, 1.6, 0.05]].map((o) => root.clone().add(new THREE.Vector3(...o)));
    const curve = new THREE.CatmullRomCurve3(path);
    body.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.07, 10), red));
    const end = curve.getPoint(1), dir = curve.getTangent(1);
    const spade = along(new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.42, 4), red), dir); spade.scale.set(1, 1, 0.4); spade.position.copy(end).addScaledVector(dir, 0.16); body.add(spade);
  }
  outfits.devil = devil;

  for (const k in outfits) { outfits[k].scale.setScalar(0.001); outfits[k].visible = false; head.add(outfits[k]); }
  return outfits;
}
// Put an outfit on a duck straight away (the page eases it in instead; the test page uses this).
function wear(duck, outfits, name) {
  for (const k in outfits) { outfits[k].visible = k === name; outfits[k].scale.setScalar(k === name ? 1 : 0.001); }
  const skin = outfits[name] && outfits[name].userData.skin;
  if (skin) duck.userData.mesh.material = skin;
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

export { makeDuck, makeOutfits, wear }; // for test pages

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
  function bakeReflections() { const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(envScene, 0.03).texture; pmrem.dispose(); }
  bakeReflections();
  // iOS can drop the graphics context of a page left in the background. three.js uploads everything again
  // when it comes back, except this baked texture, and without it the vinyl turns dark.
  canvas.addEventListener('webglcontextrestored', bakeReflections);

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
  const box = new THREE.Box3(), v3b = new THREE.Vector3();
  function addFloater(obj, o) {
    const f = Object.assign({ obj, x: 0, z: 0, base: 0, rot: 0, spin: 0, orbit: 0, phase: Math.random() * 6, hopY: 0, hopV: 0, twirl: 0, tilt: 1, scale: obj.scale.x, pop: 1 }, o);
    f.r = Math.hypot(f.x, f.z); f.a = Math.atan2(f.z, f.x);
    // Footprint on the water, as a circle, so floaters can keep out of each other.
    if (f.rad === undefined) { const size = box.setFromObject(obj).getSize(v3b); f.rad = Math.max(size.x, size.z) * 0.46; }
    obj.traverse((m) => { m.userData.floater = f; });
    floaters.push(f); scene.add(obj); return f;
  }
  const hero = makeDuck(PINK); hero.scale.setScalar(1.25);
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
  let focus = 0, focusTarget = 0, progress = 0, target = 0, time = 0, last = performance.now(), running = true, portrait = false, ready = false;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const view = { x: 0, y: 0, w: 1, h: 1, sx: NaN, sy: NaN }; // where the duck sits on screen, as a view offset
  const stageEl = document.querySelector('.dress-stage');
  const ray = new THREE.Raycaster(); const v2 = new THREE.Vector2(); const v3 = new THREE.Vector3(); const look = new THREE.Vector3();

  // Phones: the canvas is as tall as the screen with the browser's toolbars hidden (100lvh), so it keeps its
  // size when they slide in and out. The duck is framed for the height that shows with the toolbars out (100svh).
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100svh;visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);

  let bufW = 0, bufH = 0, bufRatio = 0;
  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    const vis = Math.min(h, probe.offsetHeight || window.innerHeight);
    // Setting the size wipes the canvas, so only do it when the size really changed.
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
    if (w !== bufW || h !== bufH || ratio !== bufRatio) { bufW = w; bufH = h; bufRatio = ratio; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); }
    camera.aspect = w / h; portrait = w / vis < 0.85 || w < 900; // the copy runs full width under 900px, so the duck goes underneath it
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(portrait ? 25 : 19)) * h / vis));
    // Push the duck to the right on wide screens and down on phones, so the copy has room.
    if (portrait) {
      // Sit the duck in the gap between the hero buttons and the bottom of the screen.
      const cta = document.querySelector('.hero__cta');
      const bottom = cta ? cta.getBoundingClientRect().bottom + window.scrollY : vis * 0.7;
      const centre = Math.min(0.83, Math.max(0.7, (bottom + vis) / 2 / vis + 0.02));
      view.x = 0; view.y = h / 2 - vis * (centre + 0.03);
    } else { view.x = -w * 0.2; view.y = h / 2 - vis * 0.53; }
    view.w = w; view.h = h; view.sx = NaN; // makes the next frame set the view again
    camera.updateProjectionMatrix();
  }

  const heroSkin = hero.userData.mesh.material, heroRad = heroF.rad;
  function setOutfit(name) {
    outfit = name; for (const k in outfits) outfits[k].visible = outfits[k].visible || k === name;
    const o = outfits[name];
    hero.userData.mesh.material = (o && o.userData.skin) || heroSkin;
    heroF.rad = Math.max(heroRad, ((o && o.userData.footprint) || 0) * hero.scale.x); // a swim ring needs more room
    heroF.hopV = Math.max(heroF.hopV, 2.2);
  }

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
  // Nothing in the pool may sit inside anything else. Overlapping footprints push apart on the water
  // plane; the big duck in the middle never moves, everything else shares the push.
  function separate(ease) {
    const n = floaters.length;
    for (let i = 0; i < n; i++) { const f = floaters[i]; f.px = f.r ? Math.cos(f.a) * f.r : f.x; f.pz = f.r ? Math.sin(f.a) * f.r : f.z; f.moved = false; }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const A = floaters[i], B = floaters[j];
      if (A.hero && B.hero) continue;
      let dx = B.px - A.px, dz = B.pz - A.pz, d = Math.hypot(dx, dz);
      const need = A.rad + B.rad + 0.12;
      if (d >= need) continue;
      if (d < 1e-3) { const t = i * 2.4 + j; dx = Math.cos(t); dz = Math.sin(t); d = 1; }
      const push = ((need - d) * ease) / d, wa = A.hero ? 0 : B.hero ? 1 : 0.5;
      A.px -= dx * push * wa; A.pz -= dz * push * wa; B.px += dx * push * (1 - wa); B.pz += dz * push * (1 - wa);
      A.moved = A.moved || wa > 0; B.moved = B.moved || wa < 1;
    }
    for (let i = 0; i < n; i++) { const f = floaters[i]; if (f.moved) { f.r = Math.hypot(f.px, f.pz); f.a = Math.atan2(f.pz, f.px); } }
  }
  for (let i = 0; i < 80; i++) separate(0.5); // start already untangled

  function rain(n = 14) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, r = 2.5 + Math.random() * 6; drop(Math.cos(a) * r, Math.sin(a) * r, Math.random() * 1.6); } }

  // One loop only. A hidden tab keeps its pending frame, so asking again on return without cancelling it
  // would leave two loops running, then three, and the phone slows down with every app switch.
  let raf = 0;
  function startLoop() { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000); last = now;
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
    for (const f of floaters) if (f.orbit && !reduced) f.a += f.orbit * dt;
    separate(1 - Math.exp(-dt * 6));
    for (const f of floaters) {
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
    // On the dress-up stage the camera comes in level with the duck, so the outfit is what you see.
    focus += (focusTarget - focus) * Math.min(1, reduced ? 1 : dt * 3);
    const rad = lerp((portrait ? 13.5 : 10.2) - 1.2 * Math.sin(p * Math.PI), portrait ? 11.5 : 12.5, focus);
    const cy = lerp(lerp(2.5, 1.5, smooth(0, 0.5, p)) + lerp(0, 1.3, smooth(0.6, 1, p)), 2.6, focus) - pointer.sy * 0.25;
    camera.position.set(Math.sin(a) * rad, cy, Math.cos(a) * rad);
    look.set(0, lerp(lerp(portrait ? 2.45 : 1.35, 2.3, smooth(portrait ? 0 : 0.6, 1, p)), 2.2, focus), 0); camera.lookAt(look); // where the copy sits above the duck, aim at its face
    // Where the duck lands on screen. Where the copy runs full width, the stage is a gap in the page,
    // so the duck follows that gap as the page scrolls.
    let ox = view.x, oy = view.y;
    if (focus > 0.001 && portrait && stageEl) { const r = stageEl.getBoundingClientRect(); oy = lerp(oy, -(r.top + r.height / 2 - view.h / 2), focus); }
    if (ox !== view.sx || oy !== view.sy) { view.sx = ox; view.sy = oy; camera.setViewOffset(view.w, view.h, ox, oy, view.w, view.h); }
    if (!heroF.twirl) { const want = lerp(-0.18, 1.5, p) - 0.95; heroF.rot += Math.atan2(Math.sin(want - heroF.rot), Math.cos(want - heroF.rot)) * Math.min(1, reduced ? 1 : dt * 1.5); }

    renderer.render(scene, camera);
    if (!ready) { ready = true; canvas.dispatchEvent(new Event('sceneready')); }
  }

  resize(); startLoop();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { const on = !document.hidden; if (on && !running) { running = true; last = performance.now(); startLoop(); } else if (!on) running = false; });
  if (!reduced) window.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; /* a finger is scrolling, not looking around */ pointer.x = (e.clientX / window.innerWidth) * 2 - 1; pointer.y = (e.clientY / window.innerHeight) * 2 - 1; }, { passive: true });

  return { setProgress: (v) => { target = clamp01(v); }, setFocus: (on) => { focusTarget = on ? 1 : 0; }, setOutfit, poke, rain, resize,
    // For tests: how many pairs of floaters still overlap, and by how much at worst.
    overlaps: () => { let n = 0, worst = 0; for (let i = 0; i < floaters.length; i++) for (let j = i + 1; j < floaters.length; j++) { const A = floaters[i], B = floaters[j]; const gap = Math.hypot(A.obj.position.x - B.obj.position.x, A.obj.position.z - B.obj.position.z) - A.rad - B.rad; if (gap < -0.02) { n++; worst = Math.min(worst, gap); } } return { floaters: floaters.length, pairs: n, worst: +worst.toFixed(2) }; } };
}
