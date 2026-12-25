// What everything but the hair is made of. materialFor(mesh, files) gives a mesh its material by the name of its part.
//
// The soft light on him is baked at rest (model/mooboink/light.py) and corrected as he moves: times what the lamps give a
// surface that faces as it does now, over what they gave it at rest. What shines is worked out live from the softboxes and
// the picture of the room. Everything is in the units of studio.py and goes through the same film as the photographs.
//
// What toys put on the stage is lit in the same way: toyMaterial(mesh, kind, settings) gives such a mesh a material. kind is one
// of KINDS below; settings may have tint, [red, green, blue] from 0 to 1 in linear light; map, a texture that is multiplied
// with it; and rough, from 0 a mirror to 1. snow.js and party.js say what else toys can do to him.
//
// shading.level (stage.js) says how much work goes into a pixel: 0 all of it; 1 without what only shows close up and with
// a coarser shade; 2, for the slowest devices, no moving shade and every lamp a ball of light.
import * as THREE from "../vendor/three/build/three.module.js";
import { knows } from "./extras.js";
import { GLOSS_CODE, LAMP_CODE, lamps } from "./lamps.js";
import { PARTY_CODE, party } from "./party.js";
import { BEND_CODE, bends } from "./poses.js";
import { METAL_SHADE_CODE, SHADE_CODE, hangShade, keepShare, shade, throwsShade } from "./shade.js";
import { SNOW_CODE, lieOn, snowy } from "./snow.js";
import { dress, house, shading } from "./stage.js";

// ---- shared by all of them

// The bones mostly slide; how the skin bends between them follows from how fast their shares change from place to place
// (model/mooboink/rig.py). The nine numbers of that bend turn the normals. What hangs from the first bone is still and only
// moves when he is posed (poses.js).
const VERTEX = `
${LAMP_CODE}
${PARTY_CODE}
#ifdef SHADE
${SHADE_CODE}
// How much of the key light gets here, now and when the light was baked.
centroid varying vec2 vKeyed;
#endif
${SNOW_CODE}
#ifdef OWN_LIGHT
attribute vec3 _light;
centroid varying vec3 vLight;
#endif
#ifdef OWN_COLOR
attribute vec3 color;
centroid varying vec3 vColor;
#endif
#ifdef OWN_RIMS
attribute vec4 _rims;
centroid varying vec4 vRims;
#endif
#ifdef FOLDS
centroid varying vec3 vFold;
#endif
varying vec3 vAt, vRestAt;
varying vec2 vUv;
centroid varying vec3 vNormal, vRestNormal, vFlow[LAMPS];

#ifndef TOY
#include <skinning_pars_vertex>
${BEND_CODE}
attribute vec3 _slope0, _slope1, _slope2, _slope3;

// The slopes of a place are rounded and do not quite add up to nothing, so they are taken only of what differs from the shift
// of all of him.
vec3 bend(int bone, float share, vec3 slope, vec3 shift, inout mat3 turn) {
  vec3 grows = vec3(0.0);
  mat4 move = bone == 0 ? stillMove(position, grows) : getBoneMatrix(float(bone));
  vec3 slid = (move * vec4(position, 1.0)).xyz - position;
  turn += mat3(move) * share + outerProduct(slid - shift, slope) + outerProduct(grows, vec3(0.0, share, 0.0));
  return slid * share;
}
#endif

#ifdef FOLDS
// What a fold hides was dark when the light was baked. When it is pulled open, light from the front falls in and goes to and
// fro between its sides, which makes it red. How far the skin is pulled about, however it is turned, is 0 where it is as at rest.
#define OPENS vec2(0.05, 0.40)
#define TO_AND_FRO vec3(0.32, 0.23, 0.20)
vec3 inFold(mat3 turn, vec3 at) {
  vec3 away = turn * normal, front = normalize(cameraPosition - at), light = vec3(0.0);
  float pulled = dot(turn[0], turn[0]) + dot(turn[1], turn[1]) + dot(turn[2], turn[2]) - dot(away, away) - 2.0;
  if (pulled < OPENS.x) return light;
  for (int i = 0; i < 2; i++) light += uLampGlow[i] * max(dot(lampFlow(i, at), front), 0.0);
  #ifdef PARTY
  for (int i = 0; i < BEAMS; i++) {
    vec3 way, beam = beamLight(i, at, way);
    light += beam * max(dot(front, way), 0.0);
  }
  #endif
  return light * TO_AND_FRO * smoothstep(OPENS.x, OPENS.y, pulled);
}
#endif

void main() {
  #ifdef TOY
  vec4 there = vec4(position, 1.0);
  mat3 turn = mat3(modelMatrix);
  #ifdef USE_INSTANCING
  there = instanceMatrix * there;
  turn *= mat3(instanceMatrix);
  #endif
  vec3 at = (modelMatrix * there).xyz;
  vNormal = normalize(turn * normal);
  vRestNormal = vNormal;
  #else
  mat3 turn = mat3(0.0);
  vec3 at = position, grows, shift = uBends ? (stillMove(position, grows) * vec4(position, 1.0)).xyz - position : vec3(0.0);
  at += bend(int(skinIndex.x), skinWeight.x, _slope0, shift, turn);
  at += bend(int(skinIndex.y), skinWeight.y, _slope1, shift, turn);
  at += bend(int(skinIndex.z), skinWeight.z, _slope2, shift, turn);
  at += bend(int(skinIndex.w), skinWeight.w, _slope3, shift, turn);
  vNormal = normalize(normal.x * cross(turn[1], turn[2]) + normal.y * cross(turn[2], turn[0]) + normal.z * cross(turn[0], turn[1]));
  vRestNormal = normal;
  #if defined(SNOW) && !defined(BARE)
  at += snowOver(position, vNormal);
  #endif
  #endif
  vAt = at;
  vRestAt = position;
  #ifdef FOLDS
  vFold = inFold(turn, at);
  #endif
  for (int i = 0; i < LAMPS; i++) vFlow[i] = lampFlow(i, at);
  #ifdef SHADE
  #ifdef TOY
  vKeyed = vec2(1.0);
  #else
  vKeyed = vec2(keyedThen());
  #endif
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
  // the folds beside his chest turn towards the lamps behind him when it is pulled about, and would shine white there
  vRims *= 1.0 - smoothstep(0.12, 0.15, abs(position.x)) * smoothstep(0.26, 0.23, abs(position.x)) * smoothstep(0.00, 0.03, position.y) * smoothstep(0.17, 0.14, position.y) * step(0.09, position.z);
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`;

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

const FRAGMENT = `
${LAMP_CODE}
${GLOSS_CODE}
${PARTY_CODE}
${SNOW_CODE}
#ifndef EASE
#define EASE 0.5
#endif
#ifdef SHADE
centroid varying vec2 vKeyed;
#ifdef UNDER_METAL
${METAL_SHADE_CODE}
#endif
#endif
#ifdef OWN_LIGHT
centroid varying vec3 vLight;
#endif
#ifdef OWN_COLOR
centroid varying vec3 vColor;
#endif
#ifdef OWN_RIMS
centroid varying vec4 vRims;
#endif
#ifdef FOLDS
centroid varying vec3 vFold;
#endif
// At an edge the middle of a pixel can lie beside the triangle. These are taken where it does cover the pixel, or edges
// would be dotted with what no place on him has; the others stay as they are for their slopes.
varying vec3 vAt, vRestAt;
varying vec2 vUv;
centroid varying vec3 vNormal, vRestNormal, vFlow[LAMPS];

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

#ifdef PARTY
// What the party lights send off a white matt surface, and what shines of them. softLight looks at them first.
vec3 beams[BEAMS], beamWays[BEAMS];
void lookAtBeams() { for (int i = 0; i < BEAMS; i++) beams[i] = beamLight(i, vAt, beamWays[i]); }
vec3 beamsOn(vec3 n) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < BEAMS; i++) sum += beams[i] * max(dot(n, beamWays[i]), 0.0);
  return sum;
}
vec3 beamShine(vec3 n, vec3 v, float alpha, vec3 f0) {
  float a2 = max(alpha * alpha, 0.0008), nv = max(dot(n, v), 0.02);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < BEAMS; i++) {
    vec3 l = beamWays[i], h = normalize(l + v);
    float nl = max(dot(n, l), 0.0), nh = max(dot(n, h), 0.0), d = nh * nh * (a2 - 1.0) + 1.0;
    float seen = nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl);
    sum += beams[i] * fresnel(f0, clamp(dot(v, h), 0.0, 1.0)) * (0.5 * a2 * nl / (d * d * max(seen, 1e-4)));
  }
  return sum;
}
#endif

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
  vec3 light = softLight(baked, keyOn(before), othersOn(before), keyOn(n), othersOn(n));
  #ifdef PARTY
  lookAtBeams();
  light += beamsOn(n) * open;
  #endif
  return light;
}

// How far a lamp has risen over the surface itself. The bumps that n knows stand in one another's way when it is low.
float risen(int i) { return smoothstep(-0.05, 0.20, dot(normalize(vFlow[i]), normalize(vNormal))); }

// How much of what a surface mirrors of the two lamps behind him gets here: the part of a lamp that shows in it may be free
// where most of the lamp is hidden (rims.py). Where that is not known, as much as of everything else.
float mirrored(int i) {
  #ifdef OWN_RIMS
  return vRims[i];
  #else
  return open;
  #endif
}

// The highlights of the four lamps on a surface of one roughness. MATT things can do with balls of light at the front.
vec3 shineOf(vec3 n, vec3 v, float alpha, vec3 f0) {
  #if LEVEL == 2
  vec3 key = ballShine(0, vAt, n, v, alpha, f0), fill = ballShine(1, vAt, n, v, alpha, f0);
  vec3 behind = ballShine(2, vAt, n, v, alpha, f0) * mirrored(2) + ballShine(3, vAt, n, v, alpha, f0) * mirrored(3);
  #else
  #ifdef MATT
  vec3 key = ballShine(0, vAt, n, v, alpha, f0), fill = ballShine(1, vAt, n, v, alpha, f0);
  #else
  vec3 key = lampShine(0, vAt, n, v, alpha, f0), fill = lampShine(1, vAt, n, v, alpha, f0);
  #endif
  key *= risen(0);
  fill *= risen(1);
  vec3 behind = lampShine(2, vAt, n, v, alpha, f0) * (risen(2) * mirrored(2)) + lampShine(3, vAt, n, v, alpha, f0) * (risen(3) * mirrored(3));
  #endif
  #ifdef PARTY
  fill += beamShine(n, v, alpha, f0);
  #endif
  return (key * keyed + fill) * open + behind;
}

// A curve that turns a good deal within one pixel shines like a rougher one: the wire of a ring is two pixels wide.
float eased(float alpha, vec3 n) {
  vec3 a = dFdx(n), b = dFdy(n);
  return sqrt(alpha * alpha + min(EASE * (dot(a, a) + dot(b, b)), 0.6 * EASE));
}
// How far something faces the camera. No pixel sees a thing only from the side: the most slanted ones hold a bit of what
// faces it more.
float faced(vec3 n, vec3 v, float least) {
  float d = dot(n, v);
  return clamp(max(d, 0.5 * fwidth(d)), least, 0.999);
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

#if defined(SNOW) && !defined(BARE)
${LUMPS}
// Snow over what is there: specks of it at first, and white all over once it lies thicker than its own lumps are high. Light
// wanders about in it, so its shadows are soft.
vec3 snowed(vec3 light) {
  vec3 up = normalize(vNormal);
  float deep = snowHere(vRestAt, up);
  if (deep < 0.01) return light;
  float coarse = lumps(vRestAt * 70.0), fine = lumps(vRestAt * 330.0), high = 0.34 * lumps(vRestAt * 950.0) + 0.30 * fine + 0.31 * coarse;
  vec3 n = normalize(up + vec3(0.0, 0.2, 0.0) + 0.9 * (vec3(lumps(vRestAt * 150.0 + 3.1), coarse, fine) - 0.5));
  vec3 soft = keyOn(n) * mix(keyed, 1.0, 0.15) + othersOn(n) * mix(open, 1.0, 0.35);
  #ifdef PARTY
  soft += beamsOn(n) * mix(open, 1.0, 0.35);
  #endif
  return mix(light, soft * vec3(0.90, 0.93, 0.97), smoothstep(high - 0.16, high + 0.34, 1.1 * sqrt(deep)));
}
#endif
`;

const FINISH = `
  #if defined(SNOW) && !defined(BARE)
  gl_FragColor.rgb = snowed(gl_FragColor.rgb);
  #endif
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
    name: mesh.userData.part ?? "toy", vertexShader: VERTEX, fragmentShader: FRAGMENT + main + FINISH,
    uniforms: { ...lamps, ...shade, ...bends, ...house, ...party, ...snowy, ...(!("TOY" in defines) && { uKeyedThen: keepShare(mesh) }), ...values },
    defines: { ...levels(), ...has, ...defines }, ...options,
  });
  made.add(one);
  one.addEventListener("dispose", () => made.delete(one));
  knows(mesh, one);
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
// BLEEDS how much more of each there is than the bake holds, because light also comes out where hairs throw their shade,
// on bare skin and what comes on top of that under hair: measured against the path-traced photographs.
const SKIN = `
#define BROAD 360.0
#define SHARP vec3(0.25, 0.55, 0.75)
#define OIL 0.60
#define OILY 0.35
#define THROUGH vec3(0.70, 0.12, 0.05)
#define BLEEDS (vec3(1.11, 1.02, 1.06) + vec3(0.38, 0.13, 0.04) * detail.g)
#define DOWN 0.10
#define NECK vec3(0.0, 0.205, 0.12)
#define NECK_SIZE vec3(0.155, 0.09, 0.10)
#define UNDER_CHIN 0.5
uniform sampler2D uColor, uNormal, uDetail, uLight, uPores;
uniform float uLightScale, uBareNeck;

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
  #ifdef SNOW
  float wet = snowAt(vRestAt).y;
  color *= 1.0 - 0.34 * wet;
  detail.r *= 1.0 - 0.42 * wet;
  #endif
  baked *= baked * uLightScale;
  vec3 keyNow = mix(keyOn(wide), keyOn(matt), SHARP), othersNow = mix(othersOn(wide), othersOn(matt), SHARP);
  vec3 soft = softLight(baked, keyOn(before), othersOn(before), keyNow, othersNow);
  // under his beard it was dark when the light was baked: with the beard off it his neck gets what a chin lets through
  float bare = uBareNeck * smoothstep(1.0, 0.5, length((vRestAt - NECK) / NECK_SIZE)) * UNDER_CHIN;
  soft = max(soft, (keyNow * keyed + othersNow) * bare);
  open = max(open, bare);
  #ifdef PARTY
  lookAtBeams();
  soft += mix(beamsOn(wide), beamsOn(matt), SHARP) * open;
  #endif
  soft = max(soft, vFold * smoothstep(0.30, 0.05, open));

  // close up the pores show, and what is between them is smoother than the whole
  float rough = detail.r * (1.0 - 0.2 * near), alpha = sqrt(rough * rough * rough * rough + 2.0 * (1.0 - whole) / whole);
  float nv = max(dot(n, v), 0.02), edge = 1.0 - max(dot(wide, v), 0.0);
  vec3 f0 = vec3(0.028);
  vec2 far = roomShare(rough, nv);
  vec3 shine = shineOf(n, v, alpha, f0);
  #if LEVEL == 0
  // a film of oil on the skin that is smoother than the skin and fills its pores
  shine = mix(shine, lampShine(0, vAt, matt, v, max(OILY * alpha, 0.05), vec3(0.036)) * (keyed * open), OIL);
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
}, { defines: { MATT: "", UNDER_METAL: "", FOLDS: "" } });

// ---- cloth, leather, metal, glass

// What a solid part has at a point: its own colour and light if it brought any. Wet things are darker.
const SOLID = `
uniform vec3 uTint;
uniform sampler2D uPiece;
uniform vec2 uAcross;
#ifdef MAP
uniform sampler2D uMap;
#endif
vec3 colorHere() {
  vec3 color = uTint;
  #ifdef OWN_COLOR
  color *= vColor;
  #endif
  #ifdef MAP
  color *= texture2D(uMap, vUv).rgb;
  #endif
  #if defined(SNOW) && !defined(BARE)
  color *= 1.0 - 0.45 * snowAt(vRestAt).y;
  #endif
  return color;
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
  // where the cloth turns away its weave and the ends of its pile lie too close together to be seen
  float seen = smoothstep(0.12, 0.65, dot(facing, v)), tips = 1.0;
  vec3 slope = relief(piece.xy, uDeep * seen), color = colorHere();
  #if LEVEL == 0
  // close up: the ends of the pile, which hangs down, so they are longer than wide
  vec4 pile = texture2D(uPiece, vUv.yx * uAcross * vec2(1.6, 3.6));
  slope.xy += (pile.yx * 2.0 - 1.0) * uDeep * seen;
  tips = clamp(1.0 + 6.0 * (pile.z - 0.5), 0.3, 1.9);
  color *= mix(1.0, tips, 0.85 * seen);
  #endif
  vec3 n = normalize(chartFrame(vAt, facing) * slope), soft = softLight(max(lightHere(rest), vec3(0.28, 0.06, 0.06)), rest, n);
  // (deep in a fold red cloth still lights itself a little); the haze of the pile stands on the cloth and hardly follows
  // its small folds
  vec3 pileUp = normalize(mix(facing, n, 0.4));
  float nv = faced(pileUp, v, 0.20);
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
  #ifdef PARTY
  for (int i = 0; i < BEAMS; i++) {
    vec3 l = beamWays[i], w = vec3(dot(l, side), dot(l, other), dot(l, pileUp));
    w = vec3(a * w.x + b * w.z, a * w.y, w.z);
    float d = a / dot(w, w);
    haze += beams[i] * (max(w.z, 0.0) * d * d);
  }
  #endif
  float share = sheenShare(nv, uFuzz);
  gl_FragColor = vec4((color * soft + shineOf(n, v, 0.64, vec3(0.008))) * (1.0 - share * uSheen.r) + haze * uSheen * (share * open * mix(1.0, tips, 0.35)), 1.0);
`;

// Leather, plastic, glass eyes: a colour under a gloss. With a piece of leather, that gives relief and gloss.
const GLOSSY = `${SOLID}
uniform float uDeep, uShine;
uniform vec2 uRough;

void main() {
  vec3 v = normalize(cameraPosition - vAt), n = normalize(vNormal), rest = normalize(vRestNormal);
  float rough = uRough.x;
  #ifdef CHART
  if (uDeep > 0.0) {
    vec4 piece = texture2D(uPiece, vUv * uAcross);
    // where the leather turns away its grain lies too close together to be seen
    n = normalize(chartFrame(vAt, n) * relief(piece.xy, uDeep * smoothstep(0.1, 0.6, dot(n, v))));
    rough = mix(uRough.x, uRough.y, piece.z);
  }
  #endif
  vec3 soft = softLight(lightHere(rest), rest, n), f0 = vec3(uShine);
  float alpha = eased(rough * rough, n);
  rough = sqrt(alpha);
  vec2 far = roomShare(rough, faced(n, v, 0.05));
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
  vec2 far = roomShare(rough, faced(n, v, 0.05));
  vec3 near = soft * vec3(0.46, 0.25, 0.18), room = mix(roomSeen(r, rough), near, 1.0 - smoothstep(-0.25, 0.35, r.z));
  gl_FragColor = vec4(color * soft * (1.0 - metal) + shineOf(n, v, alpha, f0) + room * (f0 * far.x + far.y), 1.0);
`;

// Dark coated glass: it mirrors like a mirror, more toward its edges, and lets a little through, which the blending adds.
// What it shows is the softbox at the front, whose lamp makes the middle of its cloth much brighter than the corners.
const LENS = `
#define COAT 0.12
float cloth(vec3 r) {
  vec3 at = r * (dot(uLampAt[1] - vAt, uLampFace[1]) / dot(r, uLampFace[1])) - uLampAt[1] + vAt, w = uLampWide[1], t = uLampTall[1];
  return mix(2.0, 0.5, smoothstep(0.0, 1.2, length(vec2(dot(at, w) / dot(w, w), dot(at, t) / dot(t, t)))));
}
void main() {
  vec3 v = normalize(cameraPosition - vAt), n = normalize(vNormal);
  if (dot(n, v) < 0.0) n = -n;
  #ifdef PARTY
  lookAtBeams();
  #endif
  float back = fresnel(COAT, clamp(dot(n, v), 0.0, 1.0));
  vec3 r = reflect(-v, n);
  // the coat under the glass sends a little brown back, so that a lens is never a hole
  vec3 shine = shineOf(n, v, eased(0.0015, n), vec3(COAT)) * cloth(r) + roomSeen(r, 0.05) * (2.0 * back) + vec3(0.022, 0.013, 0.008) * (1.0 - back);
  gl_FragColor = vec4(shine, (1.0 - back) * 0.10);
`;

// What is under white fur and shows between its strands: tufts, darker toward their feet, and darker at the edge, so that
// nobody sees one behind the hairs.
const FLUFF = `${SOLID}
#if !defined(SNOW) || defined(BARE)
${LUMPS}
#endif
void main() {
  vec3 v = normalize(cameraPosition - vAt), n = normalize(vNormal), rest = normalize(vRestNormal);
  float deep = 0.65 * lumps(vRestAt * 260.0) + 0.35 * lumps(vRestAt * 700.0), edge = 1.0 - max(dot(n, v), 0.0);
  vec3 soft = softLight(lightHere(rest), rest, n);
  gl_FragColor = vec4(colorHere() * soft * ((0.62 + 0.55 * deep) * (1.0 - 0.45 * edge * edge)), 1.0);
`;

// Snow does not stay on these.
const BARE = { BARE: "" };
const WHITE = [1, 1, 1];
const solid = (code, settings, defines = {}) => (mesh, { pictures }, more = {}) => {
  const { tint = WHITE, piece = "leather", across = [1, 1], ...rest } = settings;
  return material(mesh, code, { uTint: new THREE.Color(...tint), uPiece: repeating(pictures[piece]), uAcross: new THREE.Vector2(...across), ...rest }, { defines: { ...defines, ...more } });
};
// uDeep is how strong the photographs have the relief, over how much steeper model/mooboink/look.py stores it.
const velvet = solid(VELVET, { piece: "velvet", across: [1 / 0.24, 1 / 0.24], uSheen: new THREE.Color(0.45, 0.085, 0.07), uFuzz: 0.34, uDeep: 1.6 / 4 });
// Two roughnesses, at the dark and the light end of the leather's own picture of it; and how much it mirrors from the front.
const glossy = (rough = [0.5, 0.5], uDeep = 0, across, defines, uShine = 0.04) => solid(GLOSSY, { across, uDeep, uShine, uRough: new THREE.Vector2(...rough) }, defines);
// The roughness of the dullest and the brightest metal, how uneven wear makes it, and how the marks of wear run.
const metal = (dull, polished, uWear, across, uGold = -1, EASE = 0.2) => solid(METAL, { across, uWear, uGold, uRough: new THREE.Vector4(dull, polished, 0.10, 0.70) }, { ...BARE, EASE });
const fluff = solid(FLUFF, {});
const lens = (mesh) => {
  // before the hair, and in its way: brows behind the glass do not show
  mesh.renderOrder = -1;
  return material(mesh, LENS, {}, { defines: BARE, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor });
};

const LOOKS = {
  body: skin, hat: velvet, shorts: velvet, lenses: lens, eyes: glossy([0.10, 0.10], 0, undefined, BARE),
  belt: glossy([0.45, 0.75], 0.8 / 2, [1 / 0.08, 1 / 0.08], {}, 0.025), buckle: metal(0.36, 0.22, 0.2, [3, 40]),
  glasses: metal(0.18, 0.18, 0, [1, 1], 0.4), rings: metal(0.62, 0.18, 0.08, [9, 9], -1, 0.5), bells: metal(0.62, 0.24, 0.2, [9, 9]),
};
// These throw no shade in the pictures: see shade.js.
const LEFT_OUT = new Set(["rings", "bells", "lenses", "eyes"]);

let dressed = null;
export function materialFor(mesh, files) {
  if (!dressed) {
    dressed = files;
    dress(files);
    hangShade(files.parts);
    lieOn(files.parts);
  }
  const { part } = mesh.userData;
  if (!LEFT_OUT.has(part)) throwsShade(mesh);
  return (LOOKS[part] ?? (/trim|core|base/.test(part) ? fluff : glossy()))(mesh, files);
}

// ---- what toys put on the stage

const KINDS = {
  glossy: (rough) => glossy([rough, rough]),
  metal: (rough) => metal(rough, rough, 0, [1, 1]),
  velvet: () => velvet,
  fluff: () => fluff,
};

export function toyMaterial(mesh, kind = "glossy", { tint = WHITE, map = null, rough = 0.5 } = {}) {
  const made = KINDS[kind](rough)(mesh, dressed, { TOY: "", BARE: "", ...(map && { MAP: "" }) });
  made.uniforms.uTint.value.setRGB(...tint);
  if (map) made.uniforms.uMap = { value: map };
  // the light in the pile of velvet has the colour of the cloth
  if (made.uniforms.uSheen) made.uniforms.uSheen = { value: new THREE.Color(...tint) };
  mesh.material = made;
  return made;
}
