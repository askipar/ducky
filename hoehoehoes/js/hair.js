// Hair, beard and fur as strands: ribbons a few triangles long, planted on the mesh they grow from and moved by its
// bones. Each strand is one instance, so tens of thousands of them are a few draw calls.
import * as THREE from "../vendor/three/build/three.module.js";
import { LIGHTS, OFF, fade, pixel, strands } from "./stage.js";

// How many strands, how long and how wide in metres; how far they stand off the skin; curl is the radius of the wave as
// a share of the length, turns how many waves; droop bends them down. root and tip are colours, each strand somewhere
// between the pair. gloss is the strength of the highlight.
const KINDS = {
  body: { on: "skin", count: 34000, length: [0.014, 0.034], width: 0.00036, lift: 0.36, curl: 0.12, turns: 0.9, droop: 0.14,
          segments: 5, root: [0x1c1310, 0x55463e], tip: [0x4a382f, 0xb9ada2], gloss: 0.30, opacity: 0.92 },
  beard: { on: "beard", count: 17000, length: [0.024, 0.052], width: 0.00052, lift: 0.13, curl: 0.055, turns: 1.3, droop: 0.10,
           segments: 7, root: [0x8d8379, 0xb8afa6], tip: [0xd9d2ca, 0xfffaf3], gloss: 0.34, opacity: 0.95 },
  fur: { on: "fur", count: 15000, length: [0.008, 0.016], width: 0.00050, lift: 0.80, curl: 0.16, turns: 0.6, droop: 0.05,
         segments: 3, root: [0xa89c97, 0xc9bfba], tip: [0xe9e3df, 0xffffff], gloss: 0.10, opacity: 0.85 },
};
const BONES = 10, SEED = 4242;

function randomFrom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Plants the strands: a triangle by its area and how thick hair grows on it, then a point inside it.
function plant(geometry, kind, random) {
  const { position, normal, baked, dark, flow, skinIndex, skinWeight } = geometry.attributes, index = geometry.index;
  const triangles = index.count / 3, total = new Float32Array(triangles);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), corner = [0, 0, 0];
  let sum = 0;
  for (let i = 0; i < triangles; i++) {
    const [p, q, r] = [index.getX(3 * i), index.getX(3 * i + 1), index.getX(3 * i + 2)];
    a.fromBufferAttribute(position, p);
    b.fromBufferAttribute(position, q).sub(a);
    c.fromBufferAttribute(position, r).sub(a);
    const thick = (baked.getY(p) + baked.getY(q) + baked.getY(r)) / 3;
    // nothing grows where it could not be seen: the back of him faces away for good
    const away = Math.min(normal.getZ(p), normal.getZ(q), normal.getZ(r)) < -0.45;
    sum += away || thick < 0.03 ? 0 : b.cross(c).length() * thick;
    total[i] = sum;
  }
  const list = [], weights = new Float32Array(BONES);
  const mix = (attribute, u, v, w, k) => u * attribute.getComponent(corner[0], k) + v * attribute.getComponent(corner[1], k)
    + w * attribute.getComponent(corner[2], k);
  for (let n = 0; n < kind.count; n++) {
    const goal = random() * sum;
    let low = 0, high = triangles - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (total[middle] < goal) low = middle + 1;
      else high = middle;
    }
    for (let k = 0; k < 3; k++) corner[k] = index.getX(3 * low + k);
    let v = random(), w = random();
    if (v + w > 1) [v, w] = [1 - v, 1 - w];
    const u = 1 - v - w, at = (attribute) => [0, 1, 2].map((k) => mix(attribute, u, v, w, k));
    weights.fill(0);
    [u, v, w].forEach((share, i) => {
      for (let k = 0; k < 4; k++) weights[skinIndex.getComponent(corner[i], k)] += share * skinWeight.getComponent(corner[i], k);
    });
    const bones = [...weights.keys()].sort((p, q) => weights[q] - weights[p]).slice(0, 4);
    const whole = bones.reduce((s, k) => s + weights[k], 0);
    const grown = at(baked);
    list.push({ root: at(position), normal: at(normal), flow: at(flow), light: grown[0], thick: grown[1], mark: grown[2],
                dark: mix(dark, u, v, w, 0), bones, weights: bones.map((k) => weights[k] / whole) });
  }
  return list;
}

const VERTEX = `
attribute vec3 aRoot, aNormal, aFlow, aColor;
attribute vec4 aShape, aLight;
uniform float uPixel, uWiden, uTurns, uDroop, uSegments;
uniform vec3 uSway;
varying vec3 vColor, vShine;
varying float vAlpha;
#include <skinning_pars_vertex>

// aShape is length, lift, curl radius and phase.
vec3 strand(float t) {
  vec3 side = cross(aNormal, aFlow);
  float turn = aShape.w + 6.2832 * uTurns * t;
  vec3 p = aFlow * t + aNormal * aShape.y * t * (1.35 - 0.75 * t);
  p += (side * (sin(turn) - sin(aShape.w)) + 0.5 * aNormal * (cos(turn) - cos(aShape.w))) * aShape.z * (0.35 + 0.65 * t);
  p.y -= uDroop * t * t;
  return aRoot + aShape.x * (p + uSway * t * t);
}

const vec3 KEY = ${gl(LIGHTS.KEY)}, FILL = ${gl(LIGHTS.FILL)}, RIM = ${gl(LIGHTS.RIM)};
const vec3 KEY_AT = ${unit(LIGHTS.KEY.from)}, FILL_AT = ${unit(LIGHTS.FILL.from)}, RIM_AT = ${unit(LIGHTS.RIM.from)};
const vec3 SKY = ${gl({ color: LIGHTS.AMBIENT.sky, intensity: LIGHTS.AMBIENT.intensity })};
const vec3 GROUND = ${gl({ color: LIGHTS.AMBIENT.ground, intensity: LIGHTS.AMBIENT.intensity })};

float across(vec3 t, vec3 l) { float d = dot(t, l); return sqrt(max(0.0, 1.0 - d * d)); }
float glint(vec3 t, vec3 l, vec3 v, float power) { return pow(across(t, normalize(l + v)), power); }

void main() {
  float t = position.x, reach = 1.0 / uSegments;
  mat4 boneMatX = getBoneMatrix(skinIndex.x), boneMatY = getBoneMatrix(skinIndex.y);
  mat4 boneMatZ = getBoneMatrix(skinIndex.z), boneMatW = getBoneMatrix(skinIndex.w);
  mat4 posed = skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW;
  posed = modelMatrix * bindMatrixInverse * posed * bindMatrix;
  vec3 here = (posed * vec4(strand(t), 1.0)).xyz;
  vec3 back = (posed * vec4(strand(t - 0.5 * reach), 1.0)).xyz, next = (posed * vec4(strand(t + 0.5 * reach), 1.0)).xyz;
  vec3 along = normalize(next - back), n = normalize(mat3(posed) * aNormal), eye = normalize(cameraPosition - here);

  // aLight is the light that reaches the root, the key light there, the width and the gloss
  float body = smoothstep(-0.35, 0.95, dot(n, KEY_AT)) * mix(aLight.y, 1.0, 0.18 * t);
  float open = mix(aLight.x, 1.0, 0.35 * t) * (0.55 + 0.45 * t);
  float edge = pow(1.0 - max(dot(n, eye), 0.0), 2.0);
  vec3 light = KEY * body * (0.35 + 0.65 * across(along, KEY_AT));
  light += FILL * (0.5 + 0.5 * dot(n, FILL_AT)) + mix(GROUND, SKY, 0.5 + 0.5 * n.y) * 1.5;
  light += RIM * smoothstep(-0.2, 0.8, dot(n, RIM_AT)) * (0.35 + 0.65 * edge);
  vColor = aColor * light * open;
  vShine = aLight.w * open * (KEY * body * glint(along, KEY_AT, eye, 42.0) + RIM * edge * glint(along, RIM_AT, eye, 18.0));

  // never thinner than a pixel: a strand that would be is drawn a pixel wide and lets that much more show through
  float width = aLight.z * uWiden * (1.0 - 0.72 * t * t), least = max(width, uPixel);
  vAlpha = min(1.0, width / least * 1.15) * smoothstep(0.0, 0.16, t + 0.06);
  vec3 side = normalize(cross(along, eye));
  gl_Position = projectionMatrix * viewMatrix * vec4(here + side * position.y * least, 1.0);
  vec4 nearer = projectionMatrix * (viewMatrix * vec4(here, 1.0) + vec4(0.0, 0.0, 0.0165, 0.0));
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;

const FRAGMENT = `
uniform float uOpacity;
uniform vec2 uFade;
varying vec3 vColor, vShine;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(vColor + vShine, vAlpha * uOpacity * smoothstep(uFade.y, uFade.x, gl_FragCoord.y));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// A light as it falls on a matt surface: its colour in linear light times its strength over pi, as three.js has it.
function gl({ color, intensity }) {
  const c = new THREE.Color(color);
  return "vec3(" + [c.r, c.g, c.b].map((v) => (v * intensity / Math.PI).toFixed(4)).join() + ")";
}

function unit(from) {
  return "vec3(" + new THREE.Vector3(...from).normalize().toArray().map((v) => v.toFixed(4)).join() + ")";
}

function ribbon(segments) {
  const points = [], index = [];
  for (let i = 0; i <= segments; i++) {
    points.push(i / segments, -0.5, 0, i / segments, 0.5, 0);
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  }
  return { points, index };
}

// The hair of one kind on one mesh, moved by the same bones.
function grow(mesh, kind, random) {
  const list = plant(mesh.geometry, kind, random), n = list.length;
  const { points, index } = ribbon(kind.segments);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(index);
  const root = new Float32Array(3 * n), normal = new Float32Array(3 * n), flow = new Float32Array(3 * n);
  const color = new Float32Array(3 * n), shape = new Float32Array(4 * n), light = new Float32Array(4 * n);
  const joints = new Uint16Array(4 * n), weights = new Float32Array(4 * n);
  const [r0, r1] = kind.root.map((v) => new THREE.Color(v)), [t0, t1] = kind.tip.map((v) => new THREE.Color(v));
  const shade = new THREE.Color(), end = new THREE.Color(), up = new THREE.Vector3(), way = new THREE.Vector3(), aside = new THREE.Vector3();
  const [short, long] = kind.length;
  // Any first part of the list is an even sample of the whole, for the lower qualities. Within each of SLICES such parts
  // the far strands come first, because they are drawn without writing depth.
  const SLICES = 8, slice = Math.ceil(n / SLICES), order = [];
  for (let s = 0; s < SLICES; s++) order.push(...list.slice(s * slice, (s + 1) * slice).sort((p, q) => p.root[2] - q.root[2]));
  order.forEach((s, i) => {
    up.fromArray(s.normal).normalize();
    way.fromArray(s.flow).addScaledVector(up, -up.dot(way)).normalize();
    aside.crossVectors(up, way);
    way.addScaledVector(aside, (random() - 0.5) * (kind.on === "beard" ? 0.35 : 1.1)).normalize();
    const size = random(), tone = random(), moustache = kind.on === "beard" ? s.mark : 0;
    const length = (short + (long - short) * size) * (kind.on === "skin" ? 0.55 + 0.6 * s.thick : 1 - 0.35 * moustache);
    root.set(s.root, 3 * i);
    up.toArray(normal, 3 * i);
    way.toArray(flow, 3 * i);
    shape.set([length, kind.lift * (0.45 + 1.1 * random()), kind.curl * (0.4 + 1.2 * random()), random() * 6.2832], 4 * i);
    light.set([s.light, s.dark, kind.width * (0.75 + 0.5 * random()), kind.gloss], 4 * i);
    // one colour a strand, somewhere between root and tip, which reads as a strand; the shader darkens it toward the root
    shade.copy(r0).lerp(r1, tone).lerp(end.copy(t0).lerp(t1, tone), 0.35 + 0.65 * random());
    shade.toArray(color, 3 * i);
    joints.set(s.bones, 4 * i);
    weights.set(s.weights, 4 * i);
  });
  const add = (name, array, size) => geometry.setAttribute(name, new THREE.InstancedBufferAttribute(array, size));
  add("aRoot", root, 3);
  add("aNormal", normal, 3);
  add("aFlow", flow, 3);
  add("aColor", color, 3);
  add("aShape", shape, 4);
  add("aLight", light, 4);
  add("skinIndex", joints, 4);
  add("skinWeight", weights, 4);
  const uniforms = {
    uPixel: pixel, uFade: fade, uWiden: { value: 1 }, uTurns: { value: kind.turns }, uDroop: { value: kind.droop },
    uSegments: { value: kind.segments }, uOpacity: { value: kind.opacity }, uSway: { value: new THREE.Vector3() },
  };
  const material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, transparent: true,
                                              depthWrite: false, side: THREE.DoubleSide });
  const hair = new THREE.SkinnedMesh(geometry, material);
  hair.bind(mesh.skeleton, mesh.bindMatrix);
  hair.frustumCulled = false;
  hair.name = "hair_" + kind.on;
  // fewer strands are drawn wider, so a coat stays as thick
  const thin = (share) => {
    geometry.instanceCount = Math.round(n * share);
    uniforms.uWiden.value = share ** -0.55;
  };
  strands.listeners.push(thin);
  thin(strands.share);
  return hair;
}

// All the hair on the model, or none under ?off=hair.
export function hairFor(model) {
  const group = new THREE.Group(), random = randomFrom(SEED);
  if (OFF.has("hair")) return group;
  const meshes = {};
  model.traverse((ob) => {
    if (ob.isSkinnedMesh && ob.geometry.attributes.flow) meshes[ob.userData.kind] = ob;
  });
  // the beard hangs over the chest, so it is drawn after it
  for (const name of ["body", "fur", "beard"]) {
    const hair = grow(meshes[KINDS[name].on], KINDS[name], random);
    hair.renderOrder = group.children.length + 1;
    group.add(hair);
  }
  return group;
}
