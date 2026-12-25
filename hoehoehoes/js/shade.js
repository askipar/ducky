// The shade of the key light that moves with him: of the belly on the belt, of the rings and bells on the chest.
//
// The baked light holds every shadow there is at rest, except those of the rings and bells. So the materials take two
// pictures of him without his metal as the key light sees him, one as he is now and one at rest, and the baked light is
// corrected by how much of the key gets to a place now over how much got there then. While he stands still the two are the
// same, so nothing is darkened twice. The rings and bells are worked out as what they are, two hoops and two balls: how much
// of the lamp each hides from a place. So close to the skin a shadow is dark and sharp, and farther off it melts away, for
// the lamp is as large as a door.
import * as THREE from "../vendor/three/build/three.module.js";
import { LAMP_CODE, lamps } from "./lamps.js";
import { BEND_CODE, bends } from "./poses.js";

// What the pictures have to hold, page coordinates, and the layer of the scene that is in them.
const LOW = [-0.52, -0.95, -0.12], HIGH = [0.52, 0.66, 0.38], LAYER = 1;
// From how far off the surface its shade is taken, metres: a surface throws none on itself where it is nearly flat.
const OFF_SURFACE = 0.010;
// How thick the bells and the wire of the rings are, as in model/mooboink/metal.py: half of it, metres.
const BELL = 0.0086, WIRE = 0.0010;

// The pictures, what takes a place to its spot in them, and how wide the lamp's edges blur there for each metre between a
// place and what shades it; the middles of bells and rings with their radius, and the way through each ring. Then how far his
// beard is off his neck, 0 to 1, which hair.js knows: the beard is not in the pictures, only in the baked light.
export const shade = {
  uShade: { value: null }, uShadeRest: { value: null }, uShadeFrom: { value: new THREE.Matrix4() }, uShadeWide: { value: new THREE.Vector2() },
  uBells: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uRings: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  uThrough: { value: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)] }, uBareNeck: { value: 0 },
};
const eye = new THREE.PerspectiveCamera(), hung = [];
let now = null, rest = null, size = 0, restDrawn = false, busy = false;

// How much of the key gets to each point of a mesh at rest is worked out once and kept as a picture, a pixel to a point,
// ACROSS of them in a row.
const ACROSS = 512, kept = [];

const outline = new THREE.ShaderMaterial({
  uniforms: { uStill: { value: false }, ...bends },
  vertexShader: `
uniform bool uStill;
#ifdef USE_SKINNING
#include <skinning_pars_vertex>
${BEND_CODE}
vec4 moveOf(float bone, vec4 at) {
  vec3 grows;
  return (bone == 0.0 ? stillMove(at.xyz, grows) : getBoneMatrix(bone)) * at;
}
#endif
void main() {
  vec4 at = vec4(position, 1.0), moved = at;
  #ifdef USE_SKINNING
  if (!uStill) {
    moved = moveOf(skinIndex.x, at) * skinWeight.x + moveOf(skinIndex.y, at) * skinWeight.y
      + moveOf(skinIndex.z, at) * skinWeight.z + moveOf(skinIndex.w, at) * skinWeight.w;
  }
  #else
  // what a toy adds was not there at rest
  moved = uStill ? vec4(0.0, 0.0, -1e6, 1.0) : modelMatrix * at;
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(moved.xyz, 1.0);
}`,
  fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
  side: THREE.DoubleSide,
});

// For vertex shaders, after LAMP_CODE. keyShare says how much of the key gets to a place on a surface facing n. What is in
// the way is sorted by how far off it is, and each sort is looked for in a disc as wide as the lamp is from there, on points
// of a sunflower's spiral. Where the key only grazes the surface it says all: there the lamp goes down behind the surface
// itself, and lampFlow knows that already. keyedThen gives what it said at rest.
export const SHADE_CODE = `
uniform highp sampler2DShadow uShade, uShadeRest;
uniform mat4 uShadeFrom;
uniform vec2 uShadeWide;
uniform sampler2D uKeyedThen;
float keyedThen() { return texelFetch(uKeyedThen, ivec2(gl_VertexID % ${ACROSS}, gl_VertexID / ${ACROSS}), 0).r; }

// The share of the lamp that is hidden by what stands from low to high metres off, taken together as if it were at far.
// Without an upper end when high is 0.
float hidden(highp sampler2DShadow picture, vec3 place, vec3 way, float low, float high, float far, int points) {
  vec4 near = uShadeFrom * vec4(place + way * low, 1.0), end = uShadeFrom * vec4(place + way * high, 1.0);
  near /= near.w;
  float sum = 0.0;
  for (int i = 0; i < points; i++) {
    float turn = 2.39996 * float(i), reach = sqrt((float(i) + 0.5) / float(points));
    vec2 at = near.xy + vec2(cos(turn), sin(turn)) * (reach * far) * uShadeWide;
    sum += (high > 0.0 ? texture(picture, vec3(at, end.z / end.w)) : 1.0) - texture(picture, vec3(at, near.z));
  }
  return sum / float(points);
}
float keyShare(highp sampler2DShadow picture, vec3 place, vec3 n) {
  vec3 way = normalize(uLampAt[0] - place);
  float up = dot(n, way);
  if (up < 0.02) return 1.0;
  place += n * ${OFF_SURFACE.toFixed(4)};
  #if LEVEL == 0
  ivec3 points = ivec3(5, 7, 12);
  #else
  ivec3 points = ivec3(3, 4, 7);
  #endif
  float left = 1.0 - hidden(picture, place, way, 0.0, 0.04, 0.03, points.x);
  left *= 1.0 - hidden(picture, place, way, 0.04, 0.13, 0.09, points.y);
  left *= 1.0 - hidden(picture, place, way, 0.13, 0.0, 0.25, points.z);
  return mix(1.0, left, smoothstep(0.02, 0.35, up));
}
`;

const dots = new THREE.ShaderMaterial({
  uniforms: { ...lamps, ...shade, uRows: { value: 1 } },
  vertexShader: `
${LAMP_CODE}
${SHADE_CODE}
uniform float uRows;
varying float vShare;
void main() {
  vShare = keyShare(uShadeRest, position, normal);
  vec2 spot = vec2(gl_VertexID % ${ACROSS}, gl_VertexID / ${ACROSS}) + 0.5;
  gl_Position = vec4(spot / vec2(${ACROSS}.0, uRows) * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 1.0;
}`,
  fragmentShader: "varying float vShare; void main() { gl_FragColor = vec4(vShare); }",
  depthTest: false, depthWrite: false, defines: { LEVEL: 0 },
});

// Gives a mesh its picture of what gets to it at rest, as a uniform for its material.
export function keepShare(mesh) {
  const { position, normal } = mesh.geometry.attributes, rows = Math.ceil(position.count / ACROSS);
  const points = new THREE.Points(new THREE.BufferGeometry(), dots);
  points.geometry.setAttribute("position", position).setAttribute("normal", normal);
  points.frustumCulled = false;
  points.layers.set(LAYER);
  const target = new THREE.WebGLRenderTarget(ACROSS, rows, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  kept.push({ points, target, rows });
  restDrawn = false;
  return { value: target.texture };
}

// Stands the eye where the key light is and fits its view to the box.
export function aimShade({ at, size: [width, height] }) {
  const box = new THREE.Box3(), corner = new THREE.Vector3(), middle = LOW.map((v, k) => (v + HIGH[k]) / 2);
  eye.layers.set(LAYER);
  eye.position.fromArray(at);
  eye.lookAt(...middle);
  eye.updateMatrixWorld();
  for (let i = 0; i < 8; i++) {
    corner.set((i & 1 ? HIGH : LOW)[0], (i & 2 ? HIGH : LOW)[1], (i & 4 ? HIGH : LOW)[2]).applyMatrix4(eye.matrixWorldInverse);
    box.expandByPoint(corner.set(corner.x / -corner.z, corner.y / -corner.z, -corner.z));
  }
  const { min, max } = box, far = Math.hypot(...at.map((v, k) => v - middle[k]));
  eye.projectionMatrix.makePerspective(min.x * min.z, max.x * min.z, max.y * min.z, min.y * min.z, min.z, max.z);
  eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
  shade.uShadeFrom.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
  // a round lamp of the same area as the oblong one
  const round = 1 / Math.sqrt(Math.PI) / far / far;
  shade.uShadeWide.value.set(round * width / (max.x - min.x), round * height / (max.y - min.y));
  restDrawn = false;
}

// Says that a mesh is in the pictures.
export function throwsShade(mesh) {
  mesh.layers.enable(LAYER);
  restDrawn = false;
}

// Takes note of the rings and bells. metal.py gives the points they turn about: of the rings the hole in the skin, of the
// bells first the loop that they hang by and then their middle.
export function hangShade({ rings, bells }) {
  if (!rings?.userData.pivots || !bells?.userData.pivots) return;
  const spot = (list, i) => new THREE.Vector3().fromArray(list[i]), at = new THREE.Vector3(), { position, _item } = rings.geometry.attributes;
  for (const side of [0, 1]) {
    const hole = spot(rings.userData.pivots, side), loop = spot(bells.userData.pivots, side), middle = hole.clone().lerp(loop, 0.5);
    const down = loop.sub(hole), through = new THREE.Vector3();
    // the point of the ring farthest to the side of the line from hole to loop shows how the ring lies
    for (let i = 0; i < position.count; i++) {
      if (_item.getX(i) !== side) continue;
      at.fromBufferAttribute(position, i).sub(middle).cross(down);
      if (at.lengthSq() > through.lengthSq()) through.copy(at);
    }
    hung.push({ side, middle, through: through.normalize(), radius: down.length() / 2, bell: spot(bells.userData.pivots, side + 2), rings, bells });
  }
}

const turned = new THREE.Matrix4();
// How a bone has moved a mesh's points; nothing while the thing still hangs from the skin's own bones.
function moves({ skeleton, userData }, i) {
  if (skeleton.bones.length !== userData.pivots.length) return turned.identity();
  return turned.multiplyMatrices(skeleton.bones[i].matrixWorld, skeleton.boneInverses[i]);
}

function followMetal() {
  const at = new THREE.Vector3();
  for (const { side, middle, through, radius, bell, rings, bells } of hung) {
    moves(rings, side);
    shade.uRings.value[side].set(...at.copy(middle).applyMatrix4(turned), rings.visible ? radius : 0);
    shade.uThrough.value[side].copy(through).transformDirection(turned);
    moves(bells, side);
    shade.uBells.value[side].set(...at.copy(bell).applyMatrix4(turned), bells.visible ? BELL : 0);
  }
}

function picture() {
  const made = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType) });
  Object.assign(made.depthTexture, { compareFunction: THREE.LessEqualCompare, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  return made;
}

// Gives the pictures a size, and the search in them its level. At 0 there is no moving shade.
export function sizeShade(pixels, level) {
  if (dots.defines.LEVEL !== level) {
    dots.defines.LEVEL = level;
    dots.needsUpdate = true;
    restDrawn = false;
  }
  if (pixels === size) return;
  now?.dispose();
  rest?.dispose();
  size = pixels;
  [now, rest] = size ? [picture(), picture()] : [null, null];
  shade.uShade.value = now?.depthTexture ?? null;
  shade.uShadeRest.value = rest?.depthTexture ?? null;
  restDrawn = false;
}

// Makes the shade ready for the scene as it is about to be drawn.
export function castShade(renderer, scene) {
  if (!size || busy) return;
  busy = true;
  followMetal();
  const target = renderer.getRenderTarget(), { overrideMaterial } = scene;
  const shoot = (into, still) => {
    outline.uniforms.uStill.value = still;
    outline.uniformsNeedUpdate = true;
    renderer.setRenderTarget(into);
    renderer.render(scene, eye);
  };
  scene.overrideMaterial = outline;
  if (!restDrawn) {
    shoot(rest, true);
    for (const { points, target, rows } of kept) {
      dots.uniforms.uRows.value = rows;
      dots.uniformsNeedUpdate = true;
      renderer.setRenderTarget(target);
      renderer.render(points, eye);
    }
  }
  restDrawn = true;
  shoot(now, false);
  scene.overrideMaterial = overrideMaterial;
  renderer.setRenderTarget(target);
  busy = false;
}

// For fragment shaders, after LAMP_CODE.
export const METAL_SHADE_CODE = `
uniform vec4 uBells[2], uRings[2];
uniform vec3 uThrough[2];

// How much of the key the rings and bells leave a place, and how much of the light from all around. Seen from there the
// lamp is a disc; a ball in front of it covers a disc of it, and a wire a strip.
vec2 pastMetal(vec3 at, vec3 n) {
  vec2 left = vec2(1.0);
  vec3 way = uLampAt[0] - at;
  float far = length(way), lamp = sqrt(max(dot(way, uLampFace[0]), 0.0) / (3.14159 * far)) / far;
  way /= far;
  for (int i = 0; i < 2; i++) {
    vec3 to = uBells[i].xyz - at;
    float ball = uBells[i].w, d2 = dot(to, to);
    if (d2 > 0.04 || ball == 0.0) continue;
    float along = dot(to, way), disc = lamp * along;
    if (along > 0.0) {
      float apart = sqrt(max(d2 - along * along, 0.0));
      left.x *= 1.0 - min(ball * ball / (disc * disc), 1.0) * (1.0 - smoothstep(abs(disc - ball), disc + ball, apart));
    }
    left.y *= 1.0 - min(ball * ball / d2, 1.0) * clamp(dot(n, to) * inversesqrt(d2), 0.0, 1.0);
    vec3 off = uRings[i].xyz - at;
    float slant = dot(way, uThrough[i]), t = dot(off, uThrough[i]) / slant;
    if (abs(slant) > 0.05 && t > 0.0) {
      float beside = abs(length(way * t - off) - uRings[i].w) * abs(slant), strip = lamp * t + ${WIRE.toFixed(4)};
      left.x *= 1.0 - min(1.27 * ${WIRE.toFixed(4)} / max(lamp * t, ${WIRE.toFixed(4)}), 1.0) * (1.0 - smoothstep(0.0, strip, beside));
    }
  }
  return left;
}
`;
