// What the snow in the globe looks like: the flakes in the water, the drifts he stands in, and the lumps that slide off him. All of
// it is lit by the studio's lamps and the room, and by the party lights, like the snow that lies on him.
//
//   drawFlakes(flakes)          a mesh for the flakes of flakes.js. Call its show(t) before every picture
//   drawDrifts(ground)          a mesh for the snow at the bottom; ground is of globe.js
//   drawLumps(count)            a mesh for so many lumps; set(k, x, y, z, size, turn) puts one somewhere
//   drawCrystal()               a mesh for the big flake with six arms; show([x, y, z], tilt, much, near) puts it somewhere, much is what
//                               has not melted of it, 0 to 1, and near how close it is to him: 1 lies on him and throws a shadow
//   fade(share)                 how much of all this there is: it comes and goes with the glass
import * as THREE from "../../../vendor/three/build/three.module.js";
import { knows } from "../../extras.js";
import { GLOSS_CODE, LAMP_CODE, lamps } from "../../lamps.js";
import { PARTY_CODE, party } from "../../party.js";
import { dice } from "../../signal.js";
import { house, pixel } from "../../stage.js";
import { GLOBE } from "./globe.js";

// What the camera's shutter leaves of a flake that moves: the length of its way in so many seconds.
const SHUTTER = 0.020;

const LUMPY = `
float chance(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float lumps(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 low = vec4(chance(i), chance(i + vec3(1, 0, 0)), chance(i + vec3(0, 1, 0)), chance(i + vec3(1, 1, 0)));
  i.z += 1.0;
  vec4 high = vec4(chance(i), chance(i + vec3(1, 0, 0)), chance(i + vec3(0, 1, 0)), chance(i + vec3(1, 1, 0)));
  vec4 q = mix(low, high, f.z);
  return mix(mix(q.x, q.y, f.x), mix(q.z, q.w, f.x), f.y);
}
`;
const FILM = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;
// What all of it has in common.
const uThere = { value: 1 }, shared = { ...lamps, ...house, ...party, uThere };
export const fade = (share) => { uThere.value = share; };
// Drifts and lumps can fade, too, but as they are solid they are drawn before his hair.
const SOLID = 0.9;

// A flake is a flat, uneven bit that turns over as it sinks. Light comes through it, and now and then it flashes.
const FLAKE_VERTEX = `
${LAMP_CODE}
${GLOSS_CODE}
${PARTY_CODE}
attribute vec4 place, going;
uniform float uPixel, uTime;
varying vec2 vCorner;
varying vec3 vLight;
varying vec4 vShape;
varying float vMuch;
void main() {
  float own = going.w, turn = uTime * (1.5 + 3.0 * fract(own * 7.0)) + 40.0 * own, tip = uTime * (1.1 + 2.0 * fract(own * 13.0)) + 90.0 * own;
  vec3 n = vec3(sin(turn) * cos(tip), sin(tip), cos(turn) * cos(tip));
  vec4 seen = viewMatrix * vec4(place.xyz, 1.0);
  vec2 way = (mat3(viewMatrix) * going.xyz).xy * ${SHUTTER.toFixed(3)};
  // what is right behind the glass, or far behind him, is out of focus
  float blur = 0.026 * max(abs(place.z - 0.16) - 0.10, 0.0);
  float far = 0.5 * length(way), real = 0.5 * place.w * mix(0.6, 1.0, abs(n.z)), round = max(sqrt(real * real + blur * blur), 0.75 * uPixel);
  vec2 along = far > 1e-5 ? way / length(way) : vec2(cos(turn), sin(turn));
  vCorner = position.xy * vec2(round + far, round);
  vShape = vec4(far, round, 6.283 * own, real / round);
  seen.xy += along * vCorner.x + vec2(-along.y, along.x) * vCorner.y;
  // what is smaller than a pixel covers less of it
  vMuch = min(1.9 * (real * real) / (round * round), 1.0);
  vec3 v = normalize(cameraPosition - place.xyz);
  vLight = roomGlow(normalize(n * sign(n.y) + vec3(0.0, 1.2, 0.0)));
  for (int i = 0; i < LAMPS; i++) {
    vec3 flow = lampFlow(i, place.xyz);
    float wide = length(flow);
    vec3 h = normalize(flow / max(wide, 1e-6) + v);
    float flash = pow(abs(dot(n, h)), 90.0);
    vLight += uLampGlow[i] * (0.50 * wide + 0.60 * abs(dot(flow, n)) + 4.0 * wide * flash);
  }
  #ifdef PARTY
  for (int i = 0; i < BEAMS; i++) {
    vec3 way, beam = beamLight(i, place.xyz, way);
    vLight += beam * (0.45 + 0.55 * abs(dot(way, n)));
  }
  #endif
  gl_Position = projectionMatrix * seen;
}`;
const FLAKE = `
uniform float uThere;
varying vec2 vCorner;
varying vec3 vLight;
varying vec4 vShape;
varying float vMuch;
void main() {
  vec2 p = vec2(max(abs(vCorner.x) - vShape.x, 0.0), vCorner.y);
  float turn = atan(vCorner.y, vCorner.x), uneven = vShape.x < vShape.y && vShape.w > 0.8 ? 0.10 * sin(3.0 * turn + vShape.z) + 0.07 * sin(5.0 * turn + 2.0 * vShape.z) : 0.0;
  float there = 1.0 - smoothstep(mix(0.25, 0.66, vShape.w), 1.0, length(p) / vShape.y + uneven);
  // for how much of the shutter's time a flake on its way covers this place: less than a still one, and least at both ends
  float reach = sqrt(max(vShape.y * vShape.y - vCorner.y * vCorner.y, 0.0)), way = max(vShape.x, 0.1 * vShape.y);
  there *= clamp(0.65 * (min(vCorner.x + reach, way) - max(vCorner.x - reach, -way)) / way, 0.0, 1.0);
  if (there <= 0.0) discard;
  gl_FragColor = vec4(vLight * vec3(0.90, 0.93, 0.97), 1.0);
  ${FILM}
  gl_FragColor.a = there * vMuch * uThere;
}`;

export function drawFlakes(flakes) {
  const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2));
  const place = new THREE.InstancedBufferAttribute(flakes.place, 4).setUsage(THREE.DynamicDrawUsage), going = new THREE.InstancedBufferAttribute(flakes.going, 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("place", place);
  geometry.setAttribute("going", going);
  geometry.instanceCount = 0;
  const uTime = { value: 0 };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    vertexShader: FLAKE_VERTEX, fragmentShader: FLAKE, uniforms: { ...shared, uPixel: pixel, uTime }, transparent: true, depthWrite: false,
  }));
  mesh.frustumCulled = false;
  knows(mesh, mesh.material);
  mesh.show = (t) => {
    uTime.value = t % 1000;
    geometry.instanceCount = flakes.n;
    mesh.visible = flakes.n > 0;
    for (const attribute of [place, going]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, 4 * flakes.n);
      attribute.needsUpdate = true;
    }
  };
  return mesh;
}

// Snow that lies: white all through, so its shadows are soft and a little blue, and full of grains that glitter.
const LYING_VERTEX = `
varying vec3 vAt, vRest, vNormal;
varying float vOpen;
#ifdef GROUND
attribute float open;
uniform float uLow;
#endif
void main() {
  vec4 at = vec4(position, 1.0);
  vNormal = normal;
  vOpen = 1.0;
  #ifdef USE_INSTANCING
  at = instanceMatrix * at;
  vNormal = mat3(instanceMatrix) * normal;
  #endif
  #ifdef GROUND
  vOpen = open;
  at.y -= uLow;
  #endif
  vRest = position;
  vAt = at.xyz;
  gl_Position = projectionMatrix * viewMatrix * at;
}`;
const LYING = `
${LAMP_CODE}
${GLOSS_CODE}
${PARTY_CODE}
${LUMPY}
varying vec3 vAt, vRest, vNormal;
varying float vOpen;
uniform float uTime, uThere;
void main() {
  vec3 v = normalize(cameraPosition - vAt), up = normalize(vNormal);
  float coarse = lumps(vRest * 46.0), fine = lumps(vRest * 210.0), tiny = lumps(vRest * 520.0);
  vec3 n = normalize(up + 0.55 * (vec3(lumps(vRest * 90.0 + 3.1), coarse, fine) - 0.5) + 0.35 * (vec3(tiny, fine, lumps(vRest * 430.0 + 9.0)) - 0.5));
  vec3 light = roomGlow(n) * mix(0.22, 1.0, vOpen);
  for (int i = 0; i < LAMPS; i++) light += uLampGlow[i] * (gathered(lampFlow(i, vAt), normalize(mix(up, n, 0.8))) * mix(0.08, 1.0, vOpen));
  #ifdef PARTY
  for (int i = 0; i < BEAMS; i++) {
    vec3 way, beam = beamLight(i, vAt, way);
    light += beam * (max(dot(n, way), 0.0) * mix(0.08, 1.0, vOpen));
  }
  #endif
  // light that went in elsewhere comes out here
  light = mix(light, light * vec3(0.93, 0.99, 1.08) + 0.03, 0.5) * mix(0.86, 1.0, fine);
  // a grain here and there faces just so
  vec3 cell = floor(vRest * 300.0);
  float grain = chance(cell), blink = 0.5 + 0.5 * sin(6.283 * chance(cell + 7.0) + uTime * 1.3 + 30.0 * dot(v, vec3(1.0, 0.7, 0.4)));
  light += uLampGlow[0] * (0.10 * step(0.988, grain) * blink * blink * vOpen);
  gl_FragColor = vec4(light * vec3(0.90, 0.93, 0.97), uThere);
  ${FILM}
}`;
const uTicks = { value: 0 };
export const glitter = (t) => { uTicks.value = t % 1000; };
const lying = (uniforms = {}, defines = {}) => new THREE.ShaderMaterial({ vertexShader: LYING_VERTEX, fragmentShader: LYING, uniforms: { ...shared, uTime: uTicks, ...uniforms }, defines, transparent: true });

// A round of snow that goes on beyond the glass, because the water shows in its rim what is farther out, and falls off there. Where his
// legs go in it is darker.
const RINGS = 30, SPOKES = 84, STEP = 0.004, BROAD = 0.76, FALLS_OFF = 0.50;
export function drawDrifts(ground) {
  const { middle: [cx, , cz] } = GLOBE, place = [], faces = [], open = [], index = [];
  for (let r = 0; r <= RINGS; r++) {
    for (let s = 0; s < SPOKES; s++) {
      const turn = 2 * Math.PI * s / SPOKES, far = BROAD * r / RINGS, x = cx + far * Math.cos(turn), z = Math.min(0.72, cz + far * Math.sin(turn));
      place.push(x, ground(x, z) - 0.9 * Math.max(0, far - FALLS_OFF) ** 2, z);
      const slope = [ground(x + STEP, z) - ground(x - STEP, z), ground(x, z + STEP) - ground(x, z - STEP)];
      const long = Math.hypot(slope[0], 2 * STEP, slope[1]);
      faces.push(-slope[0] / long, 2 * STEP / long, -slope[1] / long);
      open.push(ground.open(x, z));
      if (r === RINGS) continue;
      const a = r * SPOKES + s, b = r * SPOKES + (s + 1) % SPOKES;
      index.push(a, b, a + SPOKES, b, b + SPOKES, a + SPOKES);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(place, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(faces, 3));
  geometry.setAttribute("open", new THREE.Float32BufferAttribute(open, 1));
  geometry.setIndex(index);
  const uLow = { value: 0 }, material = lying({ uLow }, { GROUND: "" });
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = SOLID;
  knows(mesh, material);
  // how far it has gone down since it was all there, metres
  mesh.sink = (low) => { uLow.value = low; };
  return mesh;
}

export function drawLumps(count) {
  const geometry = new THREE.SphereGeometry(1, 16, 11), { position } = geometry.attributes, at = new THREE.Vector3();
  for (let k = 0; k < position.count; k++) {
    at.fromBufferAttribute(position, k);
    const { x, y, z } = at, out = 1 + 0.17 * Math.sin(3.1 * x + 1) * Math.sin(2.7 * y + 2) + 0.13 * Math.sin(5.3 * z + 4.1 * x) + 0.07 * Math.sin(9 * y + 7 * z);
    at.multiplyScalar(out);
    position.setXYZ(k, at.x, 0.72 * at.y, at.z);
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geometry, lying(), count), one = new THREE.Object3D();
  mesh.frustumCulled = false;
  mesh.renderOrder = SOLID;
  knows(mesh, mesh.material);
  mesh.count = 0;
  mesh.set = (k, x, y, z, size, turn) => {
    one.position.set(x, y, z);
    one.rotation.set(turn, 1.7 * turn, 0.6 * turn);
    one.scale.setScalar(size);
    one.updateMatrix();
    mesh.setMatrixAt(k, one.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  };
  return mesh;
}

// The big flake. One arm goes up from the middle of the picture, the other five are turned copies that are never quite the same. Its
// twigs, in pairs: how far out, how long and how wide they are, for an arm of length 1; and the plate in the middle.
const TWIGS = [[0.25, 0.10, 0.060], [0.37, 0.20, 0.066], [0.51, 0.27, 0.068], [0.65, 0.21, 0.060], [0.78, 0.12, 0.050]], PLATE = 0.23, WIDE = 0.130;
// The sheet it is drawn on is this much wider than it is, for its shadow.
const ROOM = 1.3;
// How high the ice is: every rib is a ridge with two slopes, which the picture has in so many steps.
const STEPS = 14;
function crystalPicture() {
  const canvas = document.createElement("canvas"), size = canvas.width = canvas.height = 512, pen = canvas.getContext("2d"), random = dice(5);
  pen.fillRect(0, 0, size, size);
  pen.translate(size / 2, size / 2);
  pen.scale(size / 2.06, size / 2.06);
  pen.globalCompositeOperation = "lighten";
  // calls draw(share) for outlines that get smaller, one on top of the other
  const pile = (top, draw) => {
    for (let k = 1; k <= STEPS; k++) {
      pen.fillStyle = `rgb(${Array(3).fill(Math.round(255 * top * k / STEPS)).join()})`;
      pen.beginPath();
      draw(1 - (k - 1) / STEPS);
      pen.fill();
    }
  };
  // from [x, y] so far that way, 0 up, wide at its foot and pointed at its end
  const rib = (x, y, turn, long, wide, end, top = 1) => pile(top, (share) => {
    const [w, e] = [wide * share / 2, end * share / 2], [a, b] = [Math.sin(turn), Math.cos(turn)], tip = long - 0.6 * (end / 2 - e);
    for (const [along, across] of [[0, w], [tip - 0.6 * e, e], [tip, 0], [tip - 0.6 * e, -e], [0, -w]]) pen.lineTo(x + along * a + across * b, y + along * b - across * a);
  });
  pile(0.55, (share) => { for (let k = 0; k < 6; k++) pen.lineTo(PLATE * share * Math.sin(k * Math.PI / 3), PLATE * share * Math.cos(k * Math.PI / 3)); });
  for (let k = 0; k < 6; k++) {
    rib(0, 0, 0, 0.93 + 0.05 * random.even(), 0.092, 0.060);
    for (const [at, long, wide] of TWIGS) for (const side of [-1, 1]) rib(0, at, side * Math.PI / 3, long * (0.88 + 0.24 * random.even()), wide, 0.7 * wide, 0.85);
    pen.rotate(Math.PI / 3);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  return map;
}
const CRYSTAL_VERTEX = `
varying vec2 vUv;
varying vec3 vAt, vN;
void main() {
  vUv = uv;
  vec4 at = modelMatrix * vec4(position, 1.0);
  vAt = at.xyz;
  vN = mat3(modelMatrix) * vec3(0.0, 0.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * at;
}`;
const CRYSTAL = `
${LAMP_CODE}
${GLOSS_CODE}
${PARTY_CODE}
uniform mat4 modelMatrix;
uniform sampler2D uMap;
uniform float uMuch, uNear, uThere;
varying vec2 vUv;
varying vec3 vAt, vN;
void main() {
  float ridge = texture2D(uMap, vUv).r, far = length(vUv - 0.5) * 2.0;
  // it melts from the tips, and every rib from its edges
  float gone = clamp(1.9 * (1.0 - uMuch) - 0.9 * (1.0 - far), 0.0, 1.0), there = smoothstep(0.02, 0.14, ridge - gone);
  // on a white moustache it would be lost, but for its shadow, which is as warm as the others in the room and goes with it
  float shade = 0.52 * uNear * smoothstep(0.55, 0.0, gone) * smoothstep(0.0, 0.26, textureLod(uMap, vUv + vec2(-0.018, 0.034), 5.2).r) * smoothstep(1.35, 0.9, far);
  if (max(there, shade) < 0.02) discard;
  // the ribs stand up from the plate, so each side of them faces its own way
  const vec2 STEP = vec2(0.007, 0.0);
  vec2 slope = vec2(texture2D(uMap, vUv + STEP.xy).r - texture2D(uMap, vUv - STEP.xy).r, texture2D(uMap, vUv + STEP.yx).r - texture2D(uMap, vUv - STEP.yx).r);
  vec3 v = normalize(cameraPosition - vAt), n = normalize(vN) * sign(dot(vN, v));
  n = normalize(n - mat3(modelMatrix) * vec3(slope, 0.0) * 2.4);
  vec3 light = 0.16 * roomGlow(n) + 0.60 * roomSeen(reflect(-v, n), 0.12), shine = vec3(0.0);
  for (int i = 0; i < LAMPS; i++) {
    vec3 flow = lampFlow(i, vAt);
    light += uLampGlow[i] * (0.02 * length(flow) + 0.80 * max(dot(flow, n), 0.0));
    shine += ballShine(i, vAt, n, v, 0.07, vec3(0.08));
  }
  #ifdef PARTY
  for (int i = 0; i < BEAMS; i++) {
    vec3 way, beam = beamLight(i, vAt, way);
    light += beam * (0.15 + 0.60 * max(dot(n, way), 0.0));
  }
  #endif
  // its edges bend the light away from here, its crests send it here
  float edge = smoothstep(0.34, 0.08, ridge - gone), crest = smoothstep(0.74, 0.97, ridge);
  light = light * mix(1.0, 0.50, edge) * (1.0 + 0.7 * crest) + 5.0 * shine;
  // its sides are clear, so that he shows through
  float clear = uNear * (1.0 - max(edge, crest));
  gl_FragColor = vec4(mix(vec3(0.055, 0.040, 0.033), light * vec3(0.93, 0.97, 1.0), there), 1.0);
  ${FILM}
  gl_FragColor.a = max(there * mix(0.95, 0.60, clear), shade) * uThere;
}`;

export function drawCrystal() {
  const uMap = { value: crystalPicture() }, uMuch = { value: 1 }, uNear = { value: 0 }, sheet = new THREE.PlaneGeometry(ROOM * WIDE, ROOM * WIDE), { uv } = sheet.attributes;
  for (let i = 0; i < uv.array.length; i++) uv.array[i] = 0.5 + ROOM * (uv.array[i] - 0.5);
  const mesh = new THREE.Mesh(sheet, new THREE.ShaderMaterial({
    vertexShader: CRYSTAL_VERTEX, fragmentShader: CRYSTAL, uniforms: { ...shared, uMap, uMuch, uNear }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  knows(mesh, mesh.material);
  mesh.visible = false;
  mesh.show = ([x, y, z], tilt, much, near) => {
    mesh.position.set(x, y, z);
    mesh.rotation.set(-0.30 + 0.9 * tilt, 1.1 * tilt, 0.25 + 1.6 * tilt);
    uMuch.value = much;
    uNear.value = near;
  };
  mesh.close = () => uMap.value.dispose();
  return mesh;
}
