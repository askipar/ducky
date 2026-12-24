// The stage: renderer, lights, and a camera that frames Santa from hat to thighs and zooms toward a point.
import * as THREE from "../vendor/three/build/three.module.js";
import { RoomEnvironment } from "../vendor/three/examples/jsm/environments/RoomEnvironment.js";

// The middle of the picture, what has to fit around it, and how far the zoomed picture may wander from it.
const TARGET = new THREE.Vector3(0, -0.075, 0.1), CAMERA_RAISE = 0.05, FIT_W = 1.06, FIT_H = 1.46, FOV = 18;
const WANDER_X = 0.36, WANDER_Y = 0.60, DEPTH = 0.8;
const ZOOM_MAX = 5, ZOOM_EASE = 10;
// The legs fade out between these heights, where a tall screen would show their cut ends.
const FADE_FROM = -0.80, FADE_TO = -1.00;
const SENSOR_WIDTH = 320;
const KEY = { color: 0xffead8, intensity: 3.0, from: [-1.3, 1.15, 0.98] };
const FILL = { color: 0xdee8ff, intensity: 0.42, from: [0.9, 0.28, 1.0] };
const RIM = { color: 0xffd5ae, intensity: 2.3, from: [1.15, 0.5, -1.05] };
const AMBIENT = { sky: 0xfff4ec, ground: 0xb4767c, intensity: 0.46 };
const SHADOW = { bias: -0.0005, normalBias: 0.003, intensity: 0.72, radius: 3.2 };
const SHADOW_BOX = { left: -0.66, right: 0.66, top: 0.80, bottom: -0.86, near: 0.4, far: 4 };
// How finely and how fully the scene is drawn, best first: hair is the share of the strands. A device that cannot
// keep up moves down the list.
const QUALITY = [
  { pixelRatio: 2, shadows: 2048, hair: 1 },
  { pixelRatio: 1.5, shadows: 1024, hair: 0.7 },
  { pixelRatio: 1, shadows: 1024, hair: 0.45 },
  { pixelRatio: 1, shadows: 0, hair: 0.3 },
  { pixelRatio: 0.75, shadows: 0, hair: 0.18 },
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

// ?off=aa,env,fade,shader,sheen,hair leaves parts of the picture out, to find the one a device cannot cope with.
export const OFF = new Set((params.get("off") ?? "").split(",").filter(Boolean));

export const renderer = new THREE.WebGLRenderer({ antialias: !LITE && !OFF.has("aa"), alpha: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.prepend(renderer.domElement);

export const scene = new THREE.Scene();
if (!OFF.has("env")) {
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
}
scene.environmentIntensity = 0.24;
export const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 10);

function light({ color, intensity, from }) {
  const lamp = new THREE.DirectionalLight(color, intensity);
  lamp.position.set(...from).add(TARGET);
  lamp.target.position.copy(TARGET);
  scene.add(lamp, lamp.target);
  return lamp;
}
const key = light(KEY);
Object.assign(key.shadow, SHADOW);
Object.assign(key.shadow.camera, SHADOW_BOX);
light(FILL);
light(RIM);
scene.add(new THREE.HemisphereLight(AMBIENT.sky, AMBIENT.ground, AMBIENT.intensity));
// The hair works out its own light from these.
export const LIGHTS = { KEY, FILL, RIM, AMBIENT };

// Metres per pixel at the figure, shared with the hair, which never draws a strand thinner than a pixel.
export const pixel = { value: 0.001 };
// Share of the strands to draw at this quality.
export const strands = { share: 1, listeners: [] };

let thermal = false;
function applyQuality() {
  const level = QUALITY[quality];
  const sample = thermal ? SENSOR_WIDTH / Math.min(innerWidth, innerHeight * FIT_W / FIT_H) : Infinity;
  renderer.setDrawingBufferSize(innerWidth, innerHeight, Math.min(devicePixelRatio, level.pixelRatio, sample));
  key.castShadow = level.shadows > 0;
  if (level.shadows && key.shadow.mapSize.x !== level.shadows) {
    key.shadow.mapSize.set(level.shadows, level.shadows);
    key.shadow.map?.dispose();
    key.shadow.map = null;
  }
  strands.share = level.hair;
  for (const listen of strands.listeners) listen(level.hair);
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

export let metresPerPixel = 0.001;
// For the shaders. fade: the heights in canvas pixels where the legs start to fade and are gone. view: the middle of
// the canvas in pixels, metres per canvas pixel, and the height in metres of the middle; x of the middle is in sideways.
export const fade = { value: new THREE.Vector2() };
export const view = { value: new THREE.Vector4() }, sideways = { value: 0 };
let zoom = 1, zoomGoal = 1;
const focus = new THREE.Vector2(), focusGoal = new THREE.Vector2(), aim = new THREE.Vector3();

// The camera stays put and the lens narrows to zoom, so the perspective does not distort up close. It turns by
// shifting the picture rather than itself, which keeps the figure upright wherever the zoom is pointed.
function frame() {
  const w = innerWidth, h = innerHeight, wide = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const aspect = w / h, d = Math.max(FIT_H / 2 / wide, FIT_W / 2 / (wide * aspect));
  metresPerPixel = 2 * d * wide / h / zoom;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(wide / zoom));
  camera.aspect = aspect;
  camera.near = d - DEPTH;
  camera.far = d + DEPTH;
  camera.position.set(TARGET.x, TARGET.y + CAMERA_RAISE, TARGET.z + d);
  camera.lookAt(TARGET);
  camera.setViewOffset(w, h, focus.x / metresPerPixel, -focus.y / metresPerPixel, w, h);
  const ratio = renderer.getPixelRatio(), step = metresPerPixel / ratio;
  aim.set(focus.x + TARGET.x, focus.y + TARGET.y, 0);
  pixel.value = step;
  view.value.set(w * ratio / 2, h * ratio / 2, step, aim.y);
  sideways.value = aim.x;
  fade.value.set(h * ratio / 2 + (FADE_FROM - aim.y) / step, h * ratio / 2 + (FADE_TO - aim.y) / step);
}

function resize() {
  applyQuality();
  frame();
}
addEventListener("resize", resize);
resize();

// Zooms by a factor, holding still the point of the figure under (x, y) of the window, if one is given.
export function zoomBy(factor, x = innerWidth / 2, y = innerHeight / 2) {
  const before = zoomGoal;
  zoomGoal = THREE.MathUtils.clamp(zoomGoal * factor, 1, ZOOM_MAX);
  const step = metresPerPixel * zoom / before, shift = 1 - before / zoomGoal;
  focusGoal.x += (x - innerWidth / 2) * step * shift;
  focusGoal.y -= (y - innerHeight / 2) * step * shift;
  // zoomed all the way out, the whole figure is back in the middle
  const room = 1 - 1 / zoomGoal;
  focusGoal.x = THREE.MathUtils.clamp(focusGoal.x, -WANDER_X * room, WANDER_X * room);
  focusGoal.y = THREE.MathUtils.clamp(focusGoal.y, -WANDER_Y * room, WANDER_Y * room);
}

export function easeZoom(dt) {
  if (Math.abs(zoomGoal - zoom) <= 1e-4 && focus.distanceToSquared(focusGoal) < 1e-9) return;
  const ease = Math.min(1, dt * ZOOM_EASE);
  zoom += (zoomGoal - zoom) * ease;
  focus.lerp(focusGoal, ease);
  frame();
}

const point = new THREE.Vector3();
// Where a point of the world falls in the window, in pixels.
export function onScreen(world, out) {
  point.copy(world).project(camera);
  return out.set((point.x * 0.5 + 0.5) * innerWidth, (0.5 - point.y * 0.5) * innerHeight);
}
