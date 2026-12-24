// The stage: renderer, film, camera, the set behind him, and how finely all of it is drawn.
//
// Light and film are for everyone who draws. lamps.js has the softboxes and the room as uniforms and shader code. Any
// material whose shader ends with three's <tonemapping_fragment> and <colorspace_fragment> comes out on the same film.
// The order of drawing: solid things, then the set behind them, then what blends (the hair), last the finish over
// everything: the legs' fade, the vignette and the grain. So nothing else needs to fade the legs.
import * as THREE from "../vendor/three/build/three.module.js";
import { hangProbe, setLamps } from "./lamps.js";
import { aimShade, castShade, sizeShade } from "./shade.js";

// How finely and how fully the scene is drawn, best first: shading says how much work the materials put in (0 the most),
// shade how many pixels the pictures of the moving shade have on a side, hair is the share of the strands, finish whether
// there is vignette and grain. A device that cannot keep up moves down the list.
const QUALITY = [
  { pixelRatio: 2, shading: 0, shade: 1024, hair: 1, finish: true },
  { pixelRatio: 1.5, shading: 0, shade: 1024, hair: 0.7, finish: true },
  { pixelRatio: 1.25, shading: 1, shade: 512, hair: 0.45, finish: true },
  { pixelRatio: 1, shading: 1, shade: 0, hair: 0.3, finish: false },
  { pixelRatio: 0.75, shading: 2, shade: 0, hair: 0.18, finish: false },
];
export const LOWEST_QUALITY = QUALITY.length - 1;
const params = new URLSearchParams(location.search);
// ?lite is where a device that cannot keep up ends: the lowest level, and no edge smoothing, which can only be
// chosen when the renderer is made. The page reloads itself into it (hud.js). ?quality=2 holds one level: for a look
// at it, and for screenshots on virtual time, where frames come slowly.
export const LITE = params.has("lite");
const asked = LITE ? LOWEST_QUALITY : params.get("quality");
export const qualityPinned = asked !== null;
export let quality = qualityPinned ? THREE.MathUtils.clamp(Math.round(Number(asked)) || 0, 0, LOWEST_QUALITY) : 0;

// ?off=aa,room,finish,shadow,hair leaves parts of the picture out, to find the one a device cannot cope with.
export const OFF = new Set((params.get("off") ?? "").split(",").filter(Boolean));

// ---- the film

// Blender's AgX with medium high contrast, which the photographs are developed with, fitted: greys come out within one
// step of 255, skin, reds and gold within two or three. A mixing of the channels, a curve over the logarithm of the light
// whose dark and light halves bend differently, and the mixing taken back.
const FILM = `vec3 CustomToneMapping(vec3 color) {
  const mat3 MIX = mat3(0.532706, 0.111052, 0.089363, 0.307397, 0.718529, 0.179791, 0.103796, 0.117680, 0.676000);
  const mat3 BACK = mat3(1.926183, -0.233065, -0.192463, -0.703546, 1.309228, -0.281262, -0.183708, -0.041915, 1.513770);
  vec3 stops = log2(max(MIX * color * toneMappingExposure, vec3(1e-9))) + 2.524171;
  vec3 light = step(0.0, stops), reach = mix(vec3(0.566092), vec3(0.696594), light), bend = mix(vec3(1.511848), vec3(1.523015), light);
  vec3 x = 0.170902 * stops / reach;
  vec3 tone = 0.484877 + reach * x / pow(1.0 + pow(max(abs(x), vec3(1e-6)), bend), 1.0 / bend);
  return clamp(BACK * pow(max(tone, vec3(0.0)), vec3(2.4)), 0.0, 1.0);
}`;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment
  .replace("vec3 CustomToneMapping( vec3 color ) { return color; }", FILM);

export const renderer = new THREE.WebGLRenderer({ antialias: !LITE && !OFF.has("aa"), alpha: false });
renderer.toneMapping = THREE.CustomToneMapping;
document.body.prepend(renderer.domElement);

export const scene = new THREE.Scene();

// ---- the camera

// The middle of the picture, how far above it the camera stands, the angle of its lens from top to bottom, and the part
// of the world that has to fit. studio.json brings its own.
const shot = { target: new THREE.Vector3(0, -0.075, 0.1), raise: 0.05, fov: 18, fit: [1.0, 1.46] };
// How far the zoomed picture may wander from the middle, and how deep the scene is before and behind it.
const WANDER_X = 0.36, WANDER_Y = 0.60, DEPTH = 0.8;
const ZOOM_MAX = 5, ZOOM_EASE = 10;
// The legs fade out between these heights: a picture that shows more than his thighs would show their cut ends.
const FADE_FROM = -0.78, FADE_TO = -0.93, DARK = 0.65;
const SENSOR_WIDTH = 320;
export const camera = new THREE.PerspectiveCamera(shot.fov, 1, 0.1, 10);

// Metres per pixel at the figure, shared with the hair, which never draws a strand thinner than a pixel.
export const pixel = { value: 0.001 };
export let metresPerPixel = 0.001;
// For the shaders. fade: the heights in canvas pixels where the legs start to fade and are gone. view: the middle of
// the canvas in pixels, metres per canvas pixel, and the height in metres of the middle; x of the middle is in sideways.
export const fade = { value: new THREE.Vector2() };
export const view = { value: new THREE.Vector4() }, sideways = { value: 0 };
let zoom = 1, zoomGoal = 1, lift = 0;
const focus = new THREE.Vector2(), focusGoal = new THREE.Vector2(), aim = new THREE.Vector3();

const tangent = () => Math.tan(THREE.MathUtils.degToRad(shot.fov / 2));

// The camera stays put and the lens narrows to zoom, so the perspective does not distort up close. It turns by
// shifting the picture rather than itself, which keeps the figure upright wherever the zoom is pointed.
function frame() {
  const w = innerWidth, h = innerHeight, wide = tangent(), [across, tall] = shot.fit, { target } = shot;
  const aspect = w / h, d = Math.max(tall / 2 / wide, across / 2 / (wide * aspect));
  // a window taller than he needs has its spare room over his hat, so that his legs run on to its lower edge
  lift = Math.max(0, d * wide - tall / 2) / zoom;
  metresPerPixel = 2 * d * wide / h / zoom;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(wide / zoom));
  camera.aspect = aspect;
  camera.near = d - DEPTH;
  camera.far = d + DEPTH;
  camera.position.set(target.x, target.y + shot.raise, target.z + d);
  camera.lookAt(target);
  camera.setViewOffset(w, h, focus.x / metresPerPixel, -(focus.y + lift) / metresPerPixel, w, h);
  const ratio = renderer.getPixelRatio(), step = metresPerPixel / ratio;
  aim.set(focus.x + target.x, focus.y + lift + target.y, 0);
  pixel.value = step;
  view.value.set(w * ratio / 2, h * ratio / 2, step, aim.y);
  sideways.value = aim.x;
  fade.value.set(h * ratio / 2 + (FADE_FROM - aim.y) / step, h * ratio / 2 + (FADE_TO - aim.y) / step);
  placeSet(wide * aspect / zoom, wide / zoom, focus.x / d, focus.y / d);
}

// Zooms by a factor, holding still the point of the figure under (x, y) of the window, if one is given.
export function zoomBy(factor, x = innerWidth / 2, y = innerHeight / 2) {
  const before = zoomGoal;
  zoomGoal = THREE.MathUtils.clamp(zoomGoal * factor, 1, ZOOM_MAX);
  const step = metresPerPixel * zoom / before, shift = 1 - before / zoomGoal;
  focusGoal.x += (x - innerWidth / 2) * step * shift;
  focusGoal.y -= (y - innerHeight / 2 - lift / metresPerPixel) * step * shift;
  // zoomed all the way out, the whole figure is back in the middle
  const room = 1 - 1 / zoomGoal;
  focusGoal.x = THREE.MathUtils.clamp(focusGoal.x, -WANDER_X * room, WANDER_X * room);
  focusGoal.y = THREE.MathUtils.clamp(focusGoal.y, -WANDER_Y * room, WANDER_Y * room);
}

// Goes straight to a zoom with this place, in metres from the middle of the picture, in the middle.
export function zoomTo(factor, x, y) {
  zoom = zoomGoal = factor;
  focus.set(x, y);
  focusGoal.copy(focus);
  frame();
}

export function easeZoom(dt) {
  lean.lerp(leanGoal, Math.min(1, dt * LEAN_EASE));
  if (Math.abs(zoomGoal - zoom) > 1e-4 || focus.distanceToSquared(focusGoal) >= 1e-9) {
    const ease = Math.min(1, dt * ZOOM_EASE);
    zoom += (zoomGoal - zoom) * ease;
    focus.lerp(focusGoal, ease);
    frame();
  }
}

const point = new THREE.Vector3();
// Where a point of the world falls in the window, in pixels.
export function onScreen(world, out) {
  point.copy(world).project(camera);
  return out.set((point.x * 0.5 + 0.5) * innerWidth, (0.5 - point.y * 0.5) * innerHeight);
}

// ---- the set behind him

// The picture of the set stands behind him like a wall and fills the camera's whole view; its lens is the camera's, so
// it grows with the zoom. LEAN is how far it slides, as a share of its height, against the pointer or the tilt of the
// phone, OVER how much larger it is than the view so that its edge never shows.
const SET_ASPECT = 16 / 9, LEAN = 0.012, OVER = 1.03, LEAN_EASE = 3, TILT = 25;
const STILL = matchMedia("(prefers-reduced-motion: reduce)").matches;
const lean = new THREE.Vector2(), leanGoal = new THREE.Vector2();
// uWindow: the middle of the window and half its size, in the picture's own 0 to 1. uSlide: how far the set has slid.
const set = {
  uSet: { value: null }, uWindow: { value: new THREE.Vector4(0.5, 0.5, 0.5, 0.5) }, uSlide: { value: lean },
  uTime: { value: 0 }, uFade: fade, uVignette: { value: 0 }, uCanvas: { value: new THREE.Vector2() },
};

if (!STILL) {
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") leanGoal.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2).multiplyScalar(-LEAN);
  });
  let level = null;
  addEventListener("deviceorientation", (e) => {
    if (e.gamma === null) return;
    const turned = (screen.orientation?.angle ?? 0) % 180 !== 0;
    const [across, along] = turned ? [e.beta, e.gamma] : [e.gamma, e.beta];
    // however the phone is held becomes level after a while
    level = level === null ? along : level + (along - level) * 0.01;
    const clamp = (v) => THREE.MathUtils.clamp(v / TILT, -1, 1);
    leanGoal.set(clamp(across), clamp(along - level)).multiplyScalar(-LEAN);
  });
}

// halfWide and halfTall are the window's half size as slopes of the lens; x and y its middle.
function placeSet(halfWide, halfTall, x, y) {
  // a window wider than the picture gets the picture's width
  const tall = Math.max(tangent(), halfWide * zoom / SET_ASPECT) * OVER, wide = tall * SET_ASPECT;
  set.uWindow.value.set(0.5 + x / wide / 2, 0.5 + y / tall / 2, halfWide / wide / 2, halfTall / tall / 2);
}

const screenful = new THREE.PlaneGeometry(2, 2);
const SET_CODE = `
uniform sampler2D uSet;
uniform vec4 uWindow;
uniform vec2 uSlide;
vec3 setAt(vec2 at) { return texture2D(uSet, vec2(at.x, 1.0 - at.y)).rgb; }
`;
const CORNER = `
uniform vec4 uWindow;
uniform vec2 uSlide;
varying vec2 vPlace, vCorner;
void main() {
  vCorner = position.xy;
  vPlace = uWindow.xy + uWindow.zw * position.xy - uSlide * vec2(${(1 / SET_ASPECT).toFixed(4)}, 1.0);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

function sheet(options, geometry = screenful) {
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: set, depthWrite: false, toneMapped: false, ...options }));
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

const backdrop = sheet({
  vertexShader: CORNER,
  fragmentShader: `${SET_CODE}
varying vec2 vPlace;
void main() {
  gl_FragColor = vec4(setAt(vPlace), 1.0);
  #include <colorspace_fragment>
}`,
});
backdrop.renderOrder = 10;

// The fairy lights in the picture are discs of light. Each breathes at its own pace: what is on the canvas inside its
// disc is made a little darker or brighter.
function fairyLights({ disc, lights }) {
  const geometry = new THREE.InstancedBufferGeometry().copy(screenful), spots = new Float32Array(4 * lights.length);
  lights.forEach(({ x, y, color }, i) => {
    // a cheap shuffle, the same on every visit
    const chance = (i * 0.618034) % 1, bright = Math.min(1, color[0] / 0.8);
    spots.set([x, 1 - y, chance, bright * (0.35 + 0.65 * ((i * 0.381966) % 1))], 4 * i);
  });
  geometry.setAttribute("spot", new THREE.InstancedBufferAttribute(spots, 4));
  geometry.instanceCount = lights.length;
  const mesh = sheet({
    vertexShader: `
uniform vec4 uWindow;
uniform vec2 uSlide;
uniform float uTime;
attribute vec4 spot;
varying vec2 vDisc;
varying float vGain;
void main() {
  vDisc = position.xy * 1.1;
  vec2 place = spot.xy + vDisc * ${(disc / 2).toFixed(5)} * vec2(${(1 / SET_ASPECT).toFixed(4)}, 1.0) + uSlide * vec2(${(1 / SET_ASPECT).toFixed(4)}, 1.0);
  float pace = 0.5 + 1.3 * fract(spot.z * 7.3), wave = sin(uTime * pace + spot.z * 40.0) + 0.5 * sin(uTime * pace * 2.3 + spot.z * 90.0);
  vGain = spot.w * wave;
  gl_Position = vec4((place - uWindow.xy) / uWindow.zw, 1.0, 1.0);
}`,
    fragmentShader: `
varying vec2 vDisc;
varying float vGain;
void main() {
  float inside = 1.0 - smoothstep(0.98, 1.04, length(vDisc)), breath = 0.05 * vGain * inside;
  // a lamp that dims gets warmer
  gl_FragColor = vec4(0.5 + breath * vec3(0.8, 1.0, 1.5), 1.0);
}`,
    // twice the product: a half leaves things as they are
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,
  }, geometry);
  mesh.renderOrder = 11;
}

// The finish: the set drawn again over the ends of his legs, which sink into the dark there, corners a little darker, and
// grain. DARK is how much of the light is gone at the bottom, on phones held upright, whose windows go on below his legs.
const finish = sheet({
  vertexShader: CORNER.replace("1.0, 1.0);", "0.0, 1.0);"),
  fragmentShader: `${SET_CODE}
uniform vec2 uFade, uCanvas;
uniform float uTime, uVignette;
varying vec2 vPlace, vCorner;
float speck(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  float gone = 1.0 - smoothstep(uFade.y, uFade.x, gl_FragCoord.y), kept = 1.0 - gone;
  gl_FragColor = vec4(gone > 0.0 ? setAt(vPlace) : vec3(0.0), 1.0);
  #include <colorspace_fragment>
  float far = dot(vCorner, vCorner), dim = 1.0 - uVignette * far * far * 0.25;
  dim *= 1.0 - ${DARK} * (1.0 - smoothstep(uFade.y, uFade.x + 0.35 * (uFade.x - uFade.y), gl_FragCoord.y));
  vec2 at = gl_FragCoord.xy + floor(fract(uTime * 9.7) * 24.0) * vec2(37.0, 17.0);
  float dark = uVignette * 0.09 * speck(at), light = uVignette * 0.035 * speck(at + 71.0);
  gl_FragColor = vec4(gl_FragColor.rgb * gone * dim + light, kept * dim * (1.0 - dark));
}`,
  depthTest: false, transparent: true,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
});
finish.renderOrder = 1000;

// ---- how finely

// Share of the strands to draw at this quality; how much work the materials put in, and whether shade moves.
export const strands = { share: 1, listeners: [] };
export const shading = { level: 0, shade: false, listeners: [] };

let thermal = false;
function applyQuality() {
  const level = QUALITY[quality], [across, tall] = shot.fit;
  const sample = thermal ? SENSOR_WIDTH / Math.min(innerWidth, innerHeight * across / tall) : Infinity;
  renderer.setDrawingBufferSize(innerWidth, innerHeight, Math.min(devicePixelRatio, level.pixelRatio, sample));
  renderer.getDrawingBufferSize(set.uCanvas.value);
  set.uVignette.value = level.finish && !OFF.has("finish") ? 0.3 : 0;
  strands.share = level.hair;
  for (const listen of strands.listeners) listen(level.hair);
  const pixels = OFF.has("shadow") ? 0 : level.shade;
  sizeShade(pixels, level.shading);
  if (shading.level !== level.shading || shading.shade !== pixels > 0) {
    Object.assign(shading, { level: level.shading, shade: pixels > 0 });
    for (const listen of shading.listeners) listen(level.shading);
  }
}

export function thermalCamera(enabled) {
  if (thermal === enabled) return;
  thermal = enabled;
  resize();
}

// Moves one level down the list, or straight to the bottom. Reports false when there is nowhere to go.
export function lowerQuality(toLowest) {
  if (qualityPinned || quality === LOWEST_QUALITY) return false;
  quality = toLowest ? LOWEST_QUALITY : quality + 1;
  applyQuality();
  frame();
  return true;
}

function resize() {
  applyQuality();
  frame();
}
addEventListener("resize", resize);
resize();

scene.onBeforeRender = () => {
  if (!STILL) set.uTime.value = performance.now() / 1000 % 3600;
  castShade(renderer, scene);
};

// Sets the stage up from the page's files: camera and lamps from studio.json, the set and the room in the reflections
// from their pictures. look.js calls it with the first part it is given.
export function dress({ studio, pictures }) {
  const { target, raise, fov, fit } = studio.camera;
  Object.assign(shot, { raise, fov, fit });
  shot.target.fromArray(target);
  setLamps(studio);
  aimShade(studio.lights.key);
  if (pictures.probe) hangProbe(pictures.probe);
  set.uSet.value = pictures.room ?? null;
  backdrop.visible = Boolean(pictures.room) && !OFF.has("room");
  if (studio.room.fairy_lights && backdrop.visible) fairyLights(studio.room.fairy_lights);
  frame();
}
