// What the wind carries: gum leaves that stick to him for as long as it holds them there, specks that show which way the air
// goes, and the smoke of a cold two-stroke.
//
//   const leaves = makeLeaves(by, many, { frontAt, blows })
//     leaves.toss(from, way, speed, most)   lets one go, unless so many are about
//     leaves.move(dt, t, hard)              hard: how hard the jet is, m/s²
//   const specks = makeSpecks(by, many, blows);   specks.toss(from, way, speed, size, seconds);   specks.move(dt, t)
//   const smoke = makeSmoke(by, many);   smoke.puff(from, way, size, thick);   smoke.move(dt)
// hide() of each puts it all out of sight until it is moved again. What is drawn is in meshes of the leaves and in mesh of the others.
import * as THREE from "../../../vendor/three/build/three.module.js";
import { addFront } from "../../layers.js";
import { toyMaterial } from "../../look.js";
import { whereIs } from "../../physics.js";
import { house } from "../../stage.js";

const TAU = 2 * Math.PI, vector = () => new THREE.Vector3(), { abs, cos, exp, max, min, random, sin } = Math;
const about = (spread) => spread * (2 * random() - 1);

// ---- leaves

// Gum leaves are long and bent like a sickle; one of the kinds is short and broad. How long and wide, how far bent and how far
// curled, metres; their colour in linear light.
const KINDS = [
  { long: 0.104, wide: 0.0115, sickle: 0.017, curl: 0.010, tint: [0.40, 0.155, 0.040], rough: 0.42 },
  { long: 0.092, wide: 0.0130, sickle: 0.013, curl: 0.005, tint: [0.165, 0.205, 0.070], rough: 0.36 },
  { long: 0.066, wide: 0.0175, sickle: 0.004, curl: 0.011, tint: [0.52, 0.27, 0.050], rough: 0.50 },
];
const ALONG = 10, ACROSS = 4, THIN = 0.0007;

function leafOf({ long, wide, sickle, curl }) {
  const at = [], color = [], faces = [], row = ACROSS + 1, many = (ALONG + 1) * row;
  for (const back of [0, 1]) {
    for (let i = 0; i <= ALONG; i++) {
      const u = i / ALONG, half = 0.0008 + wide * sin(Math.PI * u ** 0.85) ** 0.8;
      for (let j = 0; j <= ACROSS; j++) {
        const v = 2 * j / ACROSS - 1;
        at.push((u - 0.5) * long, sickle * (1 - (2 * u - 1) ** 2) + half * v, 0.34 * abs(v) * half + curl * (2 * u - 1) ** 2 + 0.0016 * sin(8 * u + 3 * v) - back * THIN);
        // the rib is pale, the edges have gone brown
        const shade = (v === 0 ? 1.5 : 1.05 - 0.42 * v * v) * (0.72 + 0.4 * sin(Math.PI * u) + 0.10 * sin(23 * u + 5 * v));
        color.push(shade, shade * (1 - 0.12 * abs(v)), shade);
      }
    }
    for (let i = 0; i < ALONG; i++) {
      for (let j = 0; j < ACROSS; j++) {
        const a = back * many + i * row + j, b = a + row;
        faces.push(...(back ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1]));
      }
    }
  }
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  leaf.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  leaf.setIndex(faces);
  leaf.computeVertexNormals();
  return leaf;
}

const GONE = 0, FLIES = 1, STICKS = 2;
// How a leaf takes to the wind, how the air brakes it, how far off his skin it lies, how many he can have on him and how far
// apart at least.
const CATCHES = 0.105, BRAKES = 6.5, LIES = 0.007, MOST = 6, APART = 0.075;

export function makeLeaves(by, many, { frontAt, blows }) {
  const per = Math.ceil(many / KINDS.length), nothing = new THREE.Matrix4().makeScale(0, 0, 0);
  const meshes = KINDS.map((kind) => {
    const mesh = new THREE.InstancedMesh(leafOf(kind), undefined, per);
    toyMaterial(mesh, "glossy", kind);
    mesh.frustumCulled = mesh.visible = false;
    for (let i = 0; i < per; i++) mesh.setMatrixAt(i, nothing);
    addFront(by, mesh);
    return mesh;
  });
  const leaves = Array.from({ length: per * KINDS.length }, (_, i) => ({
    mesh: meshes[i % KINDS.length], slot: Math.floor(i / KINDS.length), is: GONE, at: vector(), v: vector(), turn: new THREE.Quaternion(), spin: vector(), size: 1, left: 0, own: 10 * random(), place: [0, 0, 0],
  }));
  const push = vector(), out = vector(), along = vector(), third = vector(), size = vector(), more = new THREE.Quaternion(), basis = new THREE.Matrix4(), matrix = new THREE.Matrix4();
  let on = 0;

  const free = (most) => {
    const some = leaves.filter((leaf) => leaf.is === GONE), leaf = leaves.length - some.length < most ? some[Math.floor(random() * some.length)] : null;
    if (leaf) leaf.size = 0.85 + 0.35 * random();
    return leaf;
  };

  const alone = (at) => !leaves.some((leaf) => leaf.is === STICKS && leaf.at.distanceTo(at) < APART);

  // the way he faces at a place, and how the wind runs over him there
  function lie(x, y) {
    const e = 0.02;
    out.set(frontAt(x - e, y) - frontAt(x + e, y), frontAt(x, y - e) - frontAt(x, y + e), 2 * e).normalize();
    along.copy(push).addScaledVector(out, -push.dot(out));
  }

  function sticks(leaf, dt, t, hard) {
    const { place } = leaf, strong = min(1, hard / 400);
    push.set(0, 0, 0);
    blows(place[0], place[1], place[2], push, t);
    lie(place[0], place[1]);
    whereIs(place, leaf.at).addScaledVector(out, LIES);
    const wind = along.length();
    if (wind > 5) {
      along.divideScalar(wind);
      // it lies with the wind, trembles, and creeps on with it
      place[0] += along.x * 0.03 * strong * dt;
      place[1] += along.y * 0.03 * strong * dt;
      along.addScaledVector(out, strong * (0.10 + 0.16 * sin(TAU * 10.5 * t + leaf.own))).normalize();
      third.crossVectors(out, along).normalize();
      more.setFromRotationMatrix(basis.makeBasis(along, third, push.crossVectors(along, third)));
      leaf.turn.slerp(more, 1 - exp(-9 * dt));
    }
    leaf.left -= dt * (strong > 0.3 ? 0.4 : 1);
    if (leaf.left > 0) return;
    leaf.is = FLIES;
    leaf.v.copy(out).multiplyScalar(0.35).addScaledVector(along, 1.6 * strong);
    leaf.spin.set(about(2), about(2), about(2));
  }

  function flies(leaf, dt, t, hard) {
    const { at, v, spin, own } = leaf;
    push.set(0, 0, 0);
    if (hard > 1) blows(at.x, at.y, at.z, push, t);
    // it rocks as it falls
    const rock = sin(TAU * 1.15 * t + own), fast = v.length();
    v.addScaledVector(push, CATCHES * dt);
    v.x += 6.5 * rock * dt;
    v.z += 2.5 * sin(TAU * 0.8 * t + 2 * own) * dt;
    v.y -= 9.81 * dt;
    // off the round of his belly it goes to one side
    if (at.y < -0.12 && abs(at.x) < 0.34 && at.z > 0) v.x += 17 * (at.x < 0 ? -1 : 1) * dt;
    v.multiplyScalar(exp(-BRAKES * dt));
    at.addScaledVector(v, dt);
    const front = frontAt(at.x, at.y) + LIES;
    if (at.z < front && front > 0.12) {
      const hit = -v.z;
      at.z = front;
      if (hard > 120 && hit > 0.4 && at.y > -0.35 && on < MOST && random() < 0.5 && alone(at)) {
        Object.assign(leaf, { is: STICKS, left: 0.4 + 1.8 * random(), place: [at.x, at.y, front - LIES] });
        return;
      }
      v.z = 0.15 + 0.3 * abs(hit);
    }
    if (at.z > 0.78) v.z = min(v.z, -0.2);
    const wild = min(1, fast / 3);
    spin.x += (14 * wild * sin(own * 7 + t * 5) - spin.x) * min(1, 5 * dt);
    spin.y += (3.2 * rock + 9 * wild * cos(own * 3 + t * 4) - spin.y) * min(1, 5 * dt);
    spin.z += (11 * wild * sin(own * 5 + t * 3) - spin.z) * min(1, 5 * dt);
    leaf.turn.multiply(more.set(spin.x * dt / 2, spin.y * dt / 2, spin.z * dt / 2, 1)).normalize();
    if (at.y < -1.25 || at.y > 1.4 || abs(at.x) > 1.8) leaf.is = GONE;
  }

  return {
    meshes,
    toss(from, way, speed, most) {
      const leaf = free(most);
      if (!leaf) return;
      leaf.is = FLIES;
      leaf.at.copy(from).add(third.set(about(0.02), about(0.02), about(0.02)));
      leaf.v.copy(way).multiplyScalar(speed * (0.7 + 0.6 * random())).add(third.set(about(0.8), about(0.8), about(0.4)));
      leaf.turn.set(about(1), about(1), about(1), about(1)).normalize();
      leaf.spin.set(about(12), about(12), about(12));
    },
    move(dt, t, hard) {
      on = leaves.reduce((sum, leaf) => sum + (leaf.is === STICKS), 0);
      this.hide();
      for (const leaf of leaves) {
        const was = leaf.is;
        if (was === GONE) continue;
        if (was === STICKS) sticks(leaf, dt, t, hard);
        else flies(leaf, dt, t, hard);
        leaf.mesh.setMatrixAt(leaf.slot, leaf.is === GONE ? nothing : matrix.compose(leaf.at, leaf.turn, size.setScalar(leaf.size)));
        leaf.mesh.instanceMatrix.needsUpdate = true;
        if (leaf.is !== GONE) leaf.mesh.visible = true;
      }
    },
    hide: () => meshes.forEach((mesh) => { mesh.visible = false; }),
  };
}

// ---- specks and smoke: soft spots that face the camera, drawn out along the way they go

const SPOT = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), FACES = [0, 1, 2, 0, 2, 3];

// data: for each spot its place and size, how far it is drawn out and how thick it is
function spots(by, many, light, order, fragment) {
  const shape = new THREE.InstancedBufferGeometry(), at = new THREE.InstancedBufferAttribute(new Float32Array(4 * many), 4), way = new THREE.InstancedBufferAttribute(new Float32Array(4 * many), 4);
  shape.setAttribute("position", new THREE.BufferAttribute(SPOT, 3));
  shape.setAttribute("spot", at.setUsage(THREE.DynamicDrawUsage));
  shape.setAttribute("way", way.setUsage(THREE.DynamicDrawUsage));
  shape.setIndex(FACES);
  shape.instanceCount = many;
  const material = new THREE.ShaderMaterial({
    vertexShader: `
attribute vec4 spot, way;
varying vec2 vCorner;
varying float vThick, vOwn;
void main() {
  float far = length(way.xyz);
  vec3 ahead = far > 1e-5 ? way.xyz / far : vec3(1.0, 0.0, 0.0), side = normalize(cross(normalize(cameraPosition - spot.xyz), ahead));
  vCorner = position.xy;
  vThick = way.w;
  vOwn = float(gl_InstanceID);
  gl_Position = projectionMatrix * viewMatrix * vec4(spot.xyz + ahead * (position.x * (spot.w + far)) + side * (position.y * spot.w), 1.0);
}`,
    fragmentShader: `
uniform vec3 uLight;
varying vec2 vCorner;
varying float vThick, vOwn;
void main() {
  float thick = vThick;
  ${fragment}
  if (thick < 0.004) discard;
  gl_FragColor = vec4(uLight, thick);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    uniforms: { ...house, uLight: { value: new THREE.Vector3(...light) } }, transparent: true, depthWrite: false,
  });
  const mesh = new THREE.Mesh(shape, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.visible = false;
  addFront(by, mesh);
  return { mesh, at, way };
}

export function makeSpecks(by, many, blows) {
  const { mesh, at, way } = spots(by, many, [0.62, 0.56, 0.47], 120, "float r = dot(vCorner, vCorner); thick *= max(0.0, 1.0 - r);");
  const some = Array.from({ length: many }, () => ({ at: vector(), v: vector(), size: 0, left: 0, long: 1 })), push = vector();
  let next = 0;
  return {
    mesh,
    toss(from, to, speed, size, seconds) {
      const one = some[next = (next + 1) % many];
      one.at.copy(from);
      one.v.copy(to).multiplyScalar(speed);
      Object.assign(one, { size, left: seconds, long: seconds });
    },
    move(dt, t) {
      let seen = false;
      some.forEach((one, i) => {
        if (one.left <= 0) return at.setW(i, 0);
        seen = true;
        one.left -= dt;
        push.set(0, 0, 0);
        blows(one.at.x, one.at.y, one.at.z, push, t);
        one.v.addScaledVector(push, 0.16 * dt).multiplyScalar(exp(-5 * dt));
        one.v.y -= 1.2 * dt;
        one.at.addScaledVector(one.v, dt);
        const { x, y, z } = one.v, share = max(0, one.left / one.long);
        at.setXYZW(i, one.at.x, one.at.y, one.at.z, one.size);
        // as a film sees it that is open for a hundredth of a second: the longer it is drawn out, the fainter
        way.setXYZW(i, 0.005 * x, 0.005 * y, 0.005 * z, 0.85 * min(1, 4 * share, 8 * (1 - share)) / (1 + 0.0004 * one.v.length() / one.size));
      });
      mesh.visible = seen;
      at.needsUpdate = way.needsUpdate = true;
    },
    hide: () => { mesh.visible = false; },
  };
}

const CLOUD = `
  vec2 p = vCorner * 1.6 + vOwn * 7.31;
  float lumps = 0.0, weight = 0.5;
  for (int i = 0; i < 3; i++) {
    vec2 cell = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    #define CHANCE(o) fract(sin(dot(cell + o, vec2(127.1, 311.7))) * 43758.5453)
    lumps += weight * mix(mix(CHANCE(vec2(0, 0)), CHANCE(vec2(1, 0)), f.x), mix(CHANCE(vec2(0, 1)), CHANCE(vec2(1, 1)), f.x), f.y);
    #undef CHANCE
    p = p * 2.1 + 3.7;
    weight *= 0.5;
  }
  float r = length(vCorner);
  thick *= 1.0 - smoothstep(0.15, 1.0, r + 0.75 * (lumps - 0.45));`;

export function makeSmoke(by, many) {
  const { mesh, at, way } = spots(by, many, [0.34, 0.37, 0.42], 110, CLOUD);
  const some = Array.from({ length: many }, () => ({ at: vector(), v: vector(), size: 0, thick: 0, age: 9 }));
  let next = 0;
  return {
    mesh,
    puff(from, to, size, thick) {
      const one = some[next = (next + 1) % many];
      one.at.copy(from);
      one.v.copy(to);
      Object.assign(one, { size, thick, age: 0 });
    },
    move(dt) {
      let seen = false;
      some.forEach((one, i) => {
        one.age += dt;
        const left = max(0, 1 - one.age / 2.6);
        if (!left) return at.setW(i, 0);
        seen = true;
        one.v.multiplyScalar(exp(-2.6 * dt));
        one.v.y += 0.30 * dt;
        one.at.addScaledVector(one.v, dt);
        at.setXYZW(i, one.at.x, one.at.y, one.at.z, one.size * (1 + 3.2 * one.age ** 0.7));
        way.setXYZW(i, 0, 0, 0, one.thick * left * left * min(1, one.age * 14));
      });
      mesh.visible = seen;
      at.needsUpdate = way.needsUpdate = true;
    },
    hide: () => { mesh.visible = false; },
  };
}
