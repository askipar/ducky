// What everything but the hair is made of. materialFor(mesh, files) gives a mesh its material by the name of its part.
//
// The soft light on him is baked at rest (model/mooboink/light.py) and corrected as he moves: times what the lamps give a
// surface that faces as it does now, over what they gave it at rest. What shines is worked out live from the softboxes and
// the picture of the room. Everything is in the units of studio.py and goes through the same film as the photographs.
//
// shading.level (stage.js) says how much work goes into a pixel: 0 all of it; 1 without what only shows close up and with
// a coarser shade; 2, for the slowest devices, no moving shade and every lamp a ball of light.
import * as THREE from "../vendor/three/build/three.module.js";
import { GLOSS_CODE, LAMP_CODE, lamps } from "./lamps.js";
import { METAL_SHADE_CODE, SHADE_CODE, hangShade, keepShare, shade, throwsShade } from "./shade.js";
import { dress, shading } from "./stage.js";

// ---- shared by all of them

// The bones mostly slide; how the skin bends between them follows from how fast their shares change from place to place
// (model/mooboink/rig.py). The nine numbers of that bend turn the normals.
const VERTEX = `
${LAMP_CODE}
#ifdef SHADE
${SHADE_CODE}
// How much of the key light gets here, now and when the light was baked.
varying vec2 vKeyed;
#endif
#include <skinning_pars_vertex>
attribute vec3 _slope0, _slope1, _slope2, _slope3;
#ifdef OWN_LIGHT
attribute vec3 _light;
varying vec3 vLight;
#endif
#ifdef OWN_COLOR
attribute vec3 color;
varying vec3 vColor;
#endif
#ifdef OWN_RIMS
attribute vec2 _rims;
varying vec2 vRims;
#endif
varying vec3 vAt, vNormal, vRestAt, vRestNormal, vFlow[LAMPS];
varying vec2 vUv;

vec3 bend(int bone, float share, vec3 slope, inout mat3 turn) {
  mat4 move = getBoneMatrix(float(bone));
  vec3 slid = (move * vec4(position, 1.0)).xyz - position;
  turn += mat3(move) * share + outerProduct(slid, slope);
  return slid * share;
}

void main() {
  mat3 turn = mat3(0.0);
  vec3 at = position;
  at += bend(int(skinIndex.x), skinWeight.x, _slope0, turn);
  at += bend(int(skinIndex.y), skinWeight.y, _slope1, turn);
  at += bend(int(skinIndex.z), skinWeight.z, _slope2, turn);
  at += bend(int(skinIndex.w), skinWeight.w, _slope3, turn);
  vAt = at;
  vNormal = normalize(normal.x * cross(turn[1], turn[2]) + normal.y * cross(turn[2], turn[0]) + normal.z * cross(turn[0], turn[1]));
  vRestAt = position;
  vRestNormal = normal;
  for (int i = 0; i < LAMPS; i++) vFlow[i] = lampFlow(i, at);
  #ifdef SHADE
  vKeyed = vec2(keyedThen());
  // nobody sees the back of him
  if (dot(vNormal, normalize(cameraPosition - at)) > -0.25) vKeyed.x = keyShare(uShade, at, vNormal);
  #endif
  #ifdef CHART
  vUv = uv;
  #endif
  #ifdef OWN_LIGHT
  vLight = _light;
  #endif
  #ifdef OWN_COLOR
  vColor = color;
  #endif
  #ifdef OWN_RIMS
  vRims = _rims;
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`;

const FRAGMENT = `
${LAMP_CODE}
${GLOSS_CODE}
#ifdef SHADE
varying vec2 vKeyed;
#ifdef UNDER_METAL
${METAL_SHADE_CODE}
#endif
#endif
#ifdef OWN_LIGHT
varying vec3 vLight;
#endif
#ifdef OWN_COLOR
varying vec3 vColor;
#endif
#ifdef OWN_RIMS
varying vec2 vRims;
#endif
varying vec3 vAt, vNormal, vRestAt, vRestNormal, vFlow[LAMPS];
varying vec2 vUv;

float bright(vec3 light) { return dot(light, vec3(0.2126, 0.7152, 0.0722)); }

// How much of a lamp gets here past the rest of him: known for the two that stand behind him (model/mooboink/rims.py).
float reaches(int i) {
  #ifdef OWN_RIMS
  return i < 2 ? 1.0 : vRims[i - 2];
  #else
  return 1.0;
  #endif
}

// What a white matt surface facing n has from the key light, and from the room and the other lamps, with nothing in the
// way of those at the front. A lamp has a size, so it goes down behind the surface little by little.
vec3 keyOn(vec3 n) { return uLampGlow[0] * gathered(vFlow[0], n); }
vec3 othersOn(vec3 n) {
  vec3 sum = roomGlow(n);
  for (int i = 1; i < LAMPS; i++) sum += uLampGlow[i] * (gathered(vFlow[i], n) * reaches(i));
  return sum;
}

// How open a place is to what comes from all around, and how much of the key light gets there. softLight finds them.
float open = 1.0, keyed = 1.0;

// The baked light as it is now. The two pairs are what keyOn and othersOn say for the normal it was baked with and for
// the one it has now. It never gets more than there would be with nothing in the way.
vec3 softLight(vec3 baked, vec3 keyWas, vec3 othersWas, vec3 keyNow, vec3 othersNow) {
  vec3 all = keyNow + othersNow;
  float keyedThen = 1.0;
  #ifdef SHADE
  keyed = vKeyed.x;
  keyedThen = vKeyed.y;
  #ifdef UNDER_METAL
  vec2 bare = pastMetal(vAt, normalize(vNormal));
  keyed *= bare.x;
  othersNow *= bare.y;
  #endif
  #endif
  vec3 was = keyWas * keyedThen + othersWas, now = keyNow * keyed + othersNow;
  open = clamp(bright(baked) / bright(was), 0.0, 1.0);
  return baked * min((now + 0.02) / (was + 0.02), max(all / max(baked, vec3(1e-4)), vec3(1.0)));
}
vec3 softLight(vec3 baked, vec3 before, vec3 n) {
  return softLight(baked, keyOn(before), othersOn(before), keyOn(n), othersOn(n));
}

// How far a lamp has risen over the surface itself. The bumps that n knows stand in one another's way when it is low.
float risen(int i) { return smoothstep(-0.05, 0.20, dot(normalize(vFlow[i]), normalize(vNormal))); }

// The highlights of the four lamps on a surface of one roughness. MATT things can do with balls of light at the front.
vec3 shineOf(vec3 n, vec3 v, float alpha, vec3 f0) {
  #if LEVEL == 2
  vec3 key = ballShine(0, vAt, n, v, alpha, f0), others = ballShine(1, vAt, n, v, alpha, f0);
  others += ballShine(2, vAt, n, v, alpha, f0) * reaches(2) + ballShine(3, vAt, n, v, alpha, f0) * reaches(3);
  #else
  #ifdef MATT
  vec3 key = ballShine(0, vAt, n, v, alpha, f0), others = ballShine(1, vAt, n, v, alpha, f0);
  #else
  vec3 key = lampShine(0, vAt, n, v, alpha, f0), others = lampShine(1, vAt, n, v, alpha, f0);
  #endif
  key *= risen(0);
  others = others * risen(1) + lampShine(2, vAt, n, v, alpha, f0) * (risen(2) * reaches(2)) + lampShine(3, vAt, n, v, alpha, f0) * (risen(3) * reaches(3));
  #endif
  return (key * keyed + others) * open;
}

// A curve that turns a good deal within one pixel shines like a rougher one: the wire of a ring is two pixels wide.
float eased(float alpha, vec3 n) {
  vec3 a = dFdx(n), b = dFdy(n);
  return sqrt(alpha * alpha + min(0.5 * (dot(a, a) + dot(b, b)), 0.3));
}

// The directions in which the texture's u and its height grow, and n.
mat3 chartFrame(vec3 at, vec3 n) {
  vec3 a = dFdx(at), b = dFdy(at);
  vec2 s = dFdx(vUv), t = dFdy(vUv);
  vec3 along = (a * t.y - b * s.y) * sign(s.x * t.y - t.x * s.y);
  along -= n * dot(along, n);
  // where the chart stands still there is no such direction, and any will do
  float far = dot(along, along);
  along = far > 0.0 ? along * inversesqrt(far) : normalize(a - n * dot(a, n));
  return mat3(along, cross(n, along), n);
}
// The way a relief faces, not of length one, from the slopes in the first two numbers of a picture.
vec3 relief(vec2 stored, float deep) { return vec3((stored * 2.0 - 1.0) * deep, 1.0); }
`;

const FINISH = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const made = new Set();
const levels = () => ({ LEVEL: shading.level, ...(shading.shade && { SHADE: "" }) });
shading.listeners.push(() => {
  for (const material of made) {
    delete material.defines.SHADE;
    Object.assign(material.defines, levels());
    material.needsUpdate = true;
  }
});

function material(mesh, main, uniforms = {}, { defines = {}, ...options } = {}) {
  const { attributes } = mesh.geometry;
  const has = {
    ...(attributes._light && { OWN_LIGHT: "" }), ...(attributes._rims && { OWN_RIMS: "" }),
    ...(attributes.color && { OWN_COLOR: "" }), ...(attributes.uv && { CHART: "" }),
  };
  const values = Object.fromEntries(Object.entries(uniforms).map(([name, value]) => [name, { value }]));
  const one = new THREE.ShaderMaterial({
    name: mesh.userData.part, vertexShader: VERTEX, fragmentShader: FRAGMENT + main + FINISH,
    uniforms: { ...lamps, ...shade, uKeyedThen: keepShare(mesh), ...values }, defines: { ...levels(), ...has, ...defines }, ...options,
  });
  made.add(one);
  return one;
}

// A picture that repeats.
function repeating(texture) {
  if (texture) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture ?? null;
}

// ---- skin

// Three normals: wide with only the bumps that light.py saw when it baked, which are larger than a BROAD-th of the chart;
// matt with all that his pictures hold; and n with every pore. Light spreads inside skin before it comes out again, red
// the farthest, so the light from inside sees small bumps less than what shines; SHARP is how much each colour keeps, and
// BLEEDS how much more of each there is than the bake holds, because light also comes out where hairs throw their shade:
// measured against the path-traced photographs.
const SKIN = `
#define BROAD 360.0
#define SHARP vec3(0.25, 0.55, 0.75)
#define OIL 0.40
#define OILY 0.35
#define THROUGH vec3(0.70, 0.12, 0.05)
#define BLEEDS vec3(1.10, 1.05, 1.06)
#define DOWN 0.10
uniform sampler2D uColor, uNormal, uDetail, uLight, uPores;
uniform float uLightScale;

// Creases and pores finer than his own pictures hold, for close up: which way they face, and how open they are. Two layers
// at an angle, the second larger, so that nobody sees it repeat.
#define PORES 78.0
#define PORES_DEEP 0.65
const mat2 SECOND = mat2(0.52, 0.31, -0.31, 0.52);
vec3 pores() {
  vec3 a = texture2D(uPores, vUv * PORES).xyz, b = texture2D(uPores, SECOND * vUv * PORES).xyz;
  return vec3(((a.xy * 2.0 - 1.0) + (b.xy * 2.0 - 1.0) * SECOND * 1.65) * PORES_DEEP, a.z * b.z);
}

void main() {
  vec3 v = normalize(cameraPosition - vAt), facing = normalize(vNormal), rest = normalize(vRestNormal);
  vec2 size = vec2(textureSize(uNormal, 0)), dx = dFdx(vUv) * size, dy = dFdy(vUv) * size;
  float level = 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-6));
  vec3 fine = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;
  // where bumps are too small for a pixel their normals average out shorter, and the skin is rougher instead
  float whole = clamp(length(fine), 0.7, 1.0), pits = 1.0, near = 0.0;
  vec3 polished = fine;
  #if LEVEL == 0
  vec3 tiny = pores();
  polished.xy += tiny.xy;
  fine.xy += 0.3 * tiny.xy;
  pits = tiny.z;
  near = clamp(0.5 - 0.5 * level, 0.0, 1.0);
  #endif
  vec3 broad = textureLod(uNormal, vUv, max(level, log2(size.x / BROAD))).xyz * 2.0 - 1.0;
  mat3 frame = chartFrame(vAt, facing);
  vec3 matt = normalize(frame * fine), n = normalize(frame * polished), wide = normalize(frame * broad);
  vec3 before = normalize(chartFrame(vRestAt, rest) * broad);

  vec3 detail = texture2D(uDetail, vUv).rgb, color = texture2D(uColor, vUv).rgb, baked = texture2D(uLight, vUv).rgb;
  baked *= baked * uLightScale;
  vec3 soft = softLight(baked, keyOn(before), othersOn(before), mix(keyOn(wide), keyOn(matt), SHARP), mix(othersOn(wide), othersOn(matt), SHARP));

  // close up the pores show, and what is between them is smoother than the whole
  float rough = detail.r * (1.0 - 0.2 * near), alpha = sqrt(rough * rough * rough * rough + 2.0 * (1.0 - whole) / whole);
  float nv = max(dot(n, v), 0.02), edge = 1.0 - max(dot(wide, v), 0.0);
  vec3 f0 = vec3(0.028);
  vec2 far = roomShare(rough, nv);
  vec3 shine = shineOf(n, v, alpha, f0);
  #if LEVEL == 0
  // a film of oil on the skin that is smoother than the skin
  shine = mix(shine, lampShine(0, vAt, n, v, max(OILY * alpha, 0.05), f0) * (keyed * open), OIL);
  #endif
  shine += roomSeen(reflect(-v, n), rough) * (f0 * far.x + far.y) * open;

  // what is as thin as an ear glows red when a lamp stands behind it; fine down catches light at every edge
  vec3 behind = vec3(0.0);
  for (int i = 0; i < LAMPS; i++) behind += uLampGlow[i] * (gathered(vFlow[i], -facing) * reaches(i));
  vec3 glow = color * behind * smoothstep(0.45, 0.95, detail.b) * THROUGH, down = (soft + 0.3 * behind * open) * (DOWN * edge * edge * edge);
  gl_FragColor = vec4(color * BLEEDS * soft * ((1.0 - f0 * far.x - far.y) * mix(0.72, 1.0, pits)) + shine * pits + glow + down, 1.0);
`;

const skin = (mesh, { studio, pictures: { skin_color, skin_normal, skin_detail, skin_light, pores } }) => material(mesh, SKIN, {
  uColor: skin_color, uNormal: skin_normal, uDetail: skin_detail, uLight: skin_light, uPores: repeating(pores), uLightScale: studio.light_scale,
}, { defines: { MATT: "", UNDER_METAL: "" } });

// ---- cloth, leather, metal, glass

// What a solid part has at a point: its own colour and light if it brought any.
const SOLID = `
uniform vec3 uTint;
uniform sampler2D uPiece;
uniform vec2 uAcross;
vec3 colorHere() {
  #ifdef OWN_COLOR
  return uTint * vColor;
  #else
  return uTint;
  #endif
}
vec3 lightHere(vec3 before) {
  #ifdef OWN_LIGHT
  return vLight;
  #else
  return keyOn(before) + othersOn(before);
  #endif
}
`;

// Velvet is dark where the pile is seen from above and bright where it is seen from the side. The sheen is that of a haze
// of short fibres, a cosine lobe stretched toward the camera (Zeltner and others 2022, with MaterialX's fits), the same as
// in the photographs.
const VELVET = `${SOLID}
uniform vec3 uSheen;
uniform float uDeep, uFuzz;

float sheenShare(float x, float y) {
  float s = y * (0.0206607 + 1.58491 * y) / (0.0379424 + y * (1.32227 + y));
  float m = y * (-0.193854 + y * (-1.14885 + y * (1.7932 - 0.95943 * y * y))) / (0.046391 + y);
  float o = y * (0.000654023 + (-0.0207818 + 0.119681 * y) * y) / (1.26264 + y * (-1.92021 + y));
  float t = (x - m) / s;
  return exp(-0.5 * t * t) / (s * 2.50663) + o;
}

void main() {
  vec3 v = normalize(cameraPosition - vAt), facing = normalize(vNormal), rest = normalize(vRestNormal);
  vec4 piece = texture2D(uPiece, vUv * uAcross);
  vec3 slope = relief(piece.xy, uDeep), color = colorHere();
  float tips = 1.0;
  #if LEVEL == 0
  // close up: the ends of the pile, which hangs down, so they are longer than wide
  vec4 pile = texture2D(uPiece, vUv.yx * uAcross * vec2(6.1, 13.7));
  slope.xy += (pile.yx * 2.0 - 1.0) * uDeep;
  tips = clamp(1.0 + 3.0 * (pile.z - 0.5), 0.3, 1.9);
  color *= mix(1.0, tips, 0.6);
  #endif
  vec3 n = normalize(chartFrame(vAt, facing) * slope), soft = softLight(max(lightHere(rest), vec3(0.04)), rest, n);
  // (deep in a fold red cloth still lights itself a little); the haze of the pile stands on the cloth and hardly follows
  // its small folds
  vec3 pileUp = normalize(mix(facing, n, 0.4));
  float nv = clamp(dot(pileUp, v), 0.02, 0.999);
  vec3 side = normalize(v - pileUp * nv), other = cross(pileUp, side);
  float a = (2.58126 * nv + 0.813703 * uFuzz) * uFuzz / (1.0 + 0.310327 * nv * nv + 2.60994 * nv * uFuzz);
  float b = sqrt(1.0 - nv) * (uFuzz - 1.0) * uFuzz * uFuzz * uFuzz / (0.0000254053 + 1.71228 * nv - 1.71506 * nv * uFuzz + 1.34174 * uFuzz * uFuzz);
  vec3 haze = roomGlow(n);
  for (int i = 0; i < LAMPS; i++) {
    float wide = length(vFlow[i]);
    vec3 l = vFlow[i] / max(wide, 1e-6), w = vec3(dot(l, side), dot(l, other), dot(l, pileUp));
    w = vec3(a * w.x + b * w.z, a * w.y, w.z);
    float d = a / dot(w, w);
    haze += uLampGlow[i] * (wide * max(w.z, 0.0) * d * d * risen(i) * (i == 0 ? keyed : reaches(i)));
  }
  float share = sheenShare(nv, uFuzz);
  gl_FragColor = vec4(color * soft * (1.0 - share * uSheen.r) + haze * uSheen * (share * open * mix(1.0, tips, 0.35)) + shineOf(n, v, 0.64, vec3(0.02)), 1.0);
`;

// Leather, plastic, glass eyes: a colour under a gloss. With a piece of leather, that gives relief and gloss.
const GLOSSY = `${SOLID}
uniform float uDeep;
uniform vec2 uRough;

void main() {
  vec3 v = normalize(cameraPosition - vAt), n = normalize(vNormal), rest = normalize(vRestNormal);
  float rough = uRough.x;
  #ifdef CHART
  if (uDeep > 0.0) {
    vec4 piece = texture2D(uPiece, vUv * uAcross);
    n = normalize(chartFrame(vAt, n) * relief(piece.xy, uDeep));
    rough = mix(uRough.x, uRough.y, piece.z);
  }
  #endif
  vec3 soft = softLight(lightHere(rest), rest, n), f0 = vec3(0.04);
  float alpha = eased(rough * rough, n);
  rough = sqrt(alpha);
  vec2 far = roomShare(rough, max(dot(n, v), 0.02));
  vec3 shine = shineOf(n, v, alpha, f0) + roomSeen(reflect(-v, n), rough) * (f0 * far.x + far.y) * open;
  gl_FragColor = vec4(colorHere() * soft * (1.0 - f0 * far.x - far.y) + shine, 1.0);
`;

// Brass and gold mirror the softboxes, the room in front of him and, behind and beside them, the skin they lie on. Where
// the colour is dark, dirt has made them dull; wear makes them uneven. What is not redder than blue by uGold is plastic.
const METAL = `${SOLID}
uniform vec4 uRough;
uniform float uWear, uGold;

void main() {
  vec3 v = normalize(cameraPosition - vAt), n = normalize(vNormal), rest = normalize(vRestNormal), color = colorHere();
  float metal = step(uGold, color.r - color.b);
  float rough = mix(uRough.x, uRough.y, clamp((bright(color) - uRough.z) / (uRough.w - uRough.z), 0.0, 1.0));
  #ifdef CHART
  rough += uWear * (texture2D(uPiece, vUv * uAcross).z - 0.4);
  #endif
  float alpha = eased(clamp(rough * rough, 0.004, 1.0), n);
  rough = sqrt(alpha);
  vec3 soft = softLight(lightHere(rest), rest, n), r = reflect(-v, n), f0 = mix(vec3(0.04), color, metal);
  vec2 far = roomShare(rough, max(dot(n, v), 0.02));
  vec3 near = soft * vec3(0.46, 0.25, 0.18), room = mix(roomSeen(r, rough), near, smoothstep(0.35, -0.25, r.z));
  gl_FragColor = vec4(color * soft * (1.0 - metal) + shineOf(n, v, alpha, f0) + room * (f0 * far.x + far.y), 1.0);
`;

// Dark coated glass: it mirrors like a mirror, more toward its edges, and lets a little through, which the blending adds.
const LENS = `
void main() {
  vec3 v = normalize(cameraPosition - vAt), n = normalize(vNormal);
  if (dot(n, v) < 0.0) n = -n;
  float back = fresnel(0.0744, clamp(dot(n, v), 0.0, 1.0));
  // the coat under the glass sends a little brown back, so that a lens is never a hole
  vec3 shine = shineOf(n, v, eased(0.0015, n), vec3(0.0744)) + roomSeen(reflect(-v, n), 0.05) * back + vec3(0.022, 0.013, 0.008) * (1.0 - back);
  gl_FragColor = vec4(shine, (1.0 - back) * 0.10);
`;

// Lumps in space, 0 to 1, about one to each unit.
const LUMPS = `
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

// What is under white fur and shows between its strands: tufts, darker toward their feet, that glow at the edges.
const FLUFF = `${SOLID}${LUMPS}
void main() {
  vec3 v = normalize(cameraPosition - vAt), n = normalize(vNormal), rest = normalize(vRestNormal);
  float deep = 0.65 * lumps(vRestAt * 260.0) + 0.35 * lumps(vRestAt * 700.0), edge = 1.0 - max(dot(n, v), 0.0);
  vec3 soft = softLight(lightHere(rest), rest, n);
  gl_FragColor = vec4(colorHere() * soft * (0.45 + 0.55 * deep + 0.5 * edge * edge), 1.0);
`;

const WHITE = [1, 1, 1];
const solid = (code, settings) => (mesh, { pictures }) => {
  const { tint = WHITE, piece = "leather", across = [1, 1], ...rest } = settings;
  return material(mesh, code, { uTint: new THREE.Color(...tint), uPiece: repeating(pictures[piece]), uAcross: new THREE.Vector2(...across), ...rest });
};
// uDeep is how strong the photographs have the relief, over how much steeper model/mooboink/look.py stores it.
const velvet = solid(VELVET, { piece: "velvet", across: [1 / 0.24, 1 / 0.24], uSheen: new THREE.Color(1.0, 0.42, 0.38), uFuzz: 0.34, uDeep: 1.6 / 4 });
// Two roughnesses, at the dark and the light end of the leather's own picture of it.
const glossy = (rough = [0.5, 0.5], uDeep = 0, across) => solid(GLOSSY, { across, uDeep, uRough: new THREE.Vector2(...rough) });
// The roughness of the dullest and the brightest metal, how uneven wear makes it, and how the marks of wear run.
const metal = (dull, polished, uWear, across, uGold = -1) => solid(METAL, { across, uWear, uGold, uRough: new THREE.Vector4(dull, polished, 0.10, 0.70) });
const fluff = solid(FLUFF, {});
const lens = (mesh) => {
  // before the hair, and in its way: brows behind the glass do not show
  mesh.renderOrder = -1;
  return material(mesh, LENS, {}, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor });
};

const LOOKS = {
  body: skin, hat: velvet, shorts: velvet, lenses: lens, eyes: glossy([0.10, 0.10]),
  belt: glossy([0.20, 0.58], 0.8 / 2, [1 / 0.13, 1 / 0.13]), buckle: metal(0.36, 0.22, 0.2, [3, 40]),
  glasses: metal(0.28, 0.28, 0, [1, 1], 0.4), rings: metal(0.62, 0.11, 0.08, [9, 9]), bells: metal(0.62, 0.24, 0.2, [9, 9]),
};
// These throw no shade in the pictures: see shade.js.
const LEFT_OUT = new Set(["rings", "bells", "lenses", "eyes"]);

let dressed = false;
export function materialFor(mesh, files) {
  if (!dressed) {
    dressed = true;
    dress(files);
    hangShade(files.parts);
  }
  const { part } = mesh.userData;
  if (!LEFT_OUT.has(part)) throwsShade(mesh);
  return (LOOKS[part] ?? (/trim|core|base/.test(part) ? fluff : glossy()))(mesh, files);
}
