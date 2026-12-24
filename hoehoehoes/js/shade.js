// The shade of the key light that moves with him: of the belly on the belt, of the rings and bells on the chest.
//
// The baked light holds every shadow there is at rest, except those of the rings and bells. So the materials take two
// pictures of him without his metal as the key light sees him, one as he is now and one at rest, and the baked light is
// corrected by how much of the key gets to a place now over how much got there then. While he stands still the two are the
// same, so nothing is darkened twice. The rings and bells are worked out as what they are, two hoops and two balls: how much
// of the lamp each hides from a place. So close to the skin a shadow is dark and sharp, and farther off it melts away.
import * as THREE from "../vendor/three/build/three.module.js";

// What the pictures have to hold, page coordinates, and the layer of the scene that is in them.
const LOW = [-0.52, -0.95, -0.12], HIGH = [0.52, 0.66, 0.38], LAYER = 1;
// How far around a place its shade is softened, and from how far off the surface it is taken, metres.
const SOFT = 0.006, OFF_SURFACE = 0.010;
// How thick the bells and the wire of the rings are, as in model/mooboink/metal.py: half of it, metres.
const BELL = 0.0086, WIRE = 0.0010;

// The pictures, what takes a place to its spot in them, and how wide the softening is there; the middles of bells and
// rings with their radius, and the way through each ring.
export const shade = {
  uShade: { value: null }, uShadeRest: { value: null }, uShadeFrom: { value: new THREE.Matrix4() }, uShadeWide: { value: new THREE.Vector2() },
  uBells: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uRings: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  uThrough: { value: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)] },
};
const eye = new THREE.PerspectiveCamera(), hung = [];
let now = null, rest = null, size = 0, restDrawn = false, busy = false;

const outline = new THREE.ShaderMaterial({
  uniforms: { uStill: { value: false } },
  vertexShader: `
#include <skinning_pars_vertex>
uniform bool uStill;
void main() {
  vec4 at = vec4(position, 1.0), moved = at;
  if (!uStill) {
    moved = getBoneMatrix(skinIndex.x) * at * skinWeight.x + getBoneMatrix(skinIndex.y) * at * skinWeight.y
      + getBoneMatrix(skinIndex.z) * at * skinWeight.z + getBoneMatrix(skinIndex.w) * at * skinWeight.w;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(moved.xyz, 1.0);
}`,
  fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
  side: THREE.DoubleSide,
});

// Stands the eye where the key light is and fits its view to the box.
export function aimShade({ at }) {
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
  shade.uShadeWide.value.set(SOFT / far / (max.x - min.x), SOFT / far / (max.y - min.y));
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

// Gives the pictures a size. At 0 there is no moving shade.
export function sizeShade(pixels) {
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
  if (!restDrawn) shoot(rest, true);
  restDrawn = true;
  shoot(now, false);
  scene.overrideMaterial = overrideMaterial;
  renderer.setRenderTarget(target);
  busy = false;
}

// For fragment shaders, after LAMP_CODE. keyShare says how much of the key gets to a place on a surface facing n, softened
// over a disc of TAPS points on a sunflower's spiral. Where the key only grazes the surface it says all: there the lamp
// goes down behind the surface itself, and lampFlow knows that already.
export const SHADE_CODE = `
uniform highp sampler2DShadow uShade, uShadeRest;
uniform mat4 uShadeFrom;
uniform vec2 uShadeWide;
uniform vec4 uBells[2], uRings[2];
uniform vec3 uThrough[2];
#define TAPS (LEVEL == 0 ? 9 : 5)
float keyShare(highp sampler2DShadow picture, vec3 place, vec3 n) {
  vec4 spot = uShadeFrom * vec4(place + n * ${OFF_SURFACE.toFixed(4)}, 1.0);
  vec3 at = spot.xyz / spot.w;
  if (any(greaterThan(abs(at.xy - 0.5), vec2(0.5)))) return 1.0;
  float sum = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float turn = 2.39996 * float(i), far = sqrt((float(i) + 0.5) / float(TAPS));
    sum += texture(picture, vec3(at.xy + vec2(cos(turn), sin(turn)) * far * uShadeWide, at.z));
  }
  return mix(1.0, sum / float(TAPS), smoothstep(0.02, 0.35, dot(n, normalize(uLampAt[0] - place))));
}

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
