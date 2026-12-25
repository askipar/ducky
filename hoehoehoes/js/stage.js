// The stage: renderer, film, camera, the set behind him, and how finely all of it is drawn.
//
// Light and film are for everyone who draws. lamps.js has the softboxes and the room as uniforms and shader code. Any
// material whose shader ends with three's <tonemapping_fragment> and <colorspace_fragment> comes out on the same film.
// The order of drawing: solid things, then the set behind them, then what blends (the hair), last the finish over
// everything: the legs' fade, the vignette and the grain. So nothing else needs to fade the legs.
//
// For the toys, `by` being the toy's name:
//   borrowCamera(by)   the camera, or null while another toy has it: { look({ x, y, zoom, side }, seconds), give(seconds) }.
//                      look glides there: x and y are the place of the page's space that is in the middle, zoom goes from 0.55
//                      (a wide shot) over 1 (as usual) to 5, side is how far round to his left it stands, in radians, at most
//                      0.25 either way. What is left out stays as it is. Visitors cannot zoom until give glides back to
//                      where they were
//   houseLight(by, { him, room, fairy }, seconds)   times the usual light, on him, on the set behind him and of its fairy
//                      lights, 0 to 2: numbers, or [red, green, blue] for him and room. null gives it back
//   chaseLights(by, strength, beat)   the fairy lights take turns, 0 to 1 of the way: a quarter of them flares up whenever beat
//                      passes a whole number
// layers.js puts things in front of him and behind him, party.js has coloured lights, snow.js the snow.
import * as THREE from "../vendor/three/build/three.module.js";
import { speed } from "./clock.js";
import { Glide } from "./glide.js";
import { hangProbe, setLamps } from "./lamps.js";
import { aimShade, castShade, sizeShade } from "./shade.js";
import { onReturn } from "./toys.js";

// How finely and how fully the scene is drawn, best first: shading says how much work the materials put in (0 the most),
// shade how many pixels the pictures of the moving shade have on a side, hair is the share of the strands, finish whether
// there is vignette and grain. A device that cannot keep up moves down the list, and back up what it went down for a toy.
const QUALITY = [
  { pixelRatio: 2, shading: 0, shade: 1024, hair: 1, finish: true },
  { pixelRatio: 1.5, shading: 0, shade: 1024, hair: 0.7, finish: true },
  { pixelRatio: 1.25, shading: 1, shade: 512, hair: 0.45, finish: true },
  { pixelRatio: 1, shading: 1, shade: 0, hair: 0.3, finish: false },
  { pixelRatio: 0.75, shading: 2, shade: 0, hair: 0.18, finish: false },
];
export const LOWEST_QUALITY = QUALITY.length - 1;
const params = new URLSearchParams(location.search);
// The light version is where a device that cannot keep up ends: the lowest level, and no edge smoothing, which can only be
// chosen when the renderer is made. The page starts itself again in it (pace.js), and ?lite asks for it. ?quality=2 holds
// one level: for a look at it, and for screenshots on virtual time, where frames come slowly.
export const LITE = params.has("lite") || Boolean(history.state?.lite);
const asked = LITE ? LOWEST_QUALITY : params.get("quality");
export const qualityPinned = asked !== null;
export let quality = qualityPinned ? THREE.MathUtils.clamp(Math.round(Number(asked)) || 0, 0, LOWEST_QUALITY) : 0;

// ?off=aa,room,finish,shadow,hair leaves parts of the picture out, to find the one a device cannot cope with.
export const OFF = new Set((params.get("off") ?? "").split(",").filter(Boolean));

// ---- the film

// Blender's AgX with medium high contrast, which the photographs are developed with, fitted: greys come out within one
// step of 255, skin, reds and gold within two or three. A mixing of the channels, a curve over the logarithm of the light
// whose dark and light halves bend differently, and the mixing taken back. Then, as in the photographs, what is light in
// all three channels is lifted, so that white hair in the key light is white and lit skin keeps its weight (LIFT in
// model/mooboink/studio.py), and EXPOSURE goes with it.
// uHouse is what toys add to the light on him, as a share of it: a material that does not have it stays as it is.
const FILM = `uniform vec3 uHouse;
vec3 CustomToneMapping(vec3 color) {
  color *= 1.0 + uHouse;
  const mat3 MIX = mat3(0.532706, 0.111052, 0.089363, 0.307397, 0.718529, 0.179791, 0.103796, 0.117680, 0.676000);
  const mat3 BACK = mat3(1.926183, -0.233065, -0.192463, -0.703546, 1.309228, -0.281262, -0.183708, -0.041915, 1.513770);
  vec3 stops = log2(max(MIX * color * toneMappingExposure, vec3(1e-9))) + 2.524171;
  vec3 light = step(0.0, stops), reach = mix(vec3(0.566092), vec3(0.696594), light), bend = mix(vec3(1.511848), vec3(1.523015), light);
  vec3 x = 0.170902 * stops / reach;
  vec3 tone = 0.484877 + reach * x / pow(1.0 + pow(max(abs(x), vec3(1e-6)), bend), 1.0 / bend);
  vec3 shown = BACK * pow(max(tone, vec3(0.0)), vec3(2.4));
  float white = min(shown.r, min(shown.g, shown.b));
  return clamp(shown * (1.0 + 0.30 * smoothstep(0.15, 0.60, white)), 0.0, 1.0);
}`;
export const EXPOSURE = 1.19;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment
  .replace("vec3 CustomToneMapping( vec3 color ) { return color; }", FILM);

export const house = { uHouse: { value: new THREE.Vector3() } };

export const renderer = new THREE.WebGLRenderer({ antialias: !LITE && !OFF.has("aa"), alpha: false });
renderer.toneMapping = THREE.CustomToneMapping;
renderer.toneMappingExposure = EXPOSURE;
document.body.prepend(renderer.domElement);

export const scene = new THREE.Scene();

// ---- the camera

// The middle of the picture, how far above it the camera stands, the angle of its lens from top to bottom, and the part
// of the world that has to fit. studio.json brings its own.
const shot = { target: new THREE.Vector3(0, -0.075, 0.1), raise: 0.05, fov: 18, fit: [1.0, 1.46] };
// How far the zoomed picture may wander from the middle, and how deep the scene is before and behind it.
const WANDER_X = 0.36, WANDER_Y = 0.60, DEPTH = 0.8;
const ZOOM_MAX = 5, ZOOM_EASE = 10;
// How far out a toy may zoom, how far round it may go, radians, and how low it may look from nearer than CLOSE.
const ZOOM_MIN = 0.55, ROUND = 0.25, CLOSE = 1.2, LOW = -0.26;
// The legs fade out between these heights: a picture that shows more than his thighs would show their cut ends.
const FADE_FROM = -0.78, FADE_TO = -0.93, DARK = 0.65;
const SENSOR_WIDTH = 320;
export const camera = new THREE.PerspectiveCamera(shot.fov, 1, 0.1, 10);
// fn(dt) for each of these is called right before a picture is drawn, after everything has moved.
export const beforeDrawing = new Set();

// Metres per pixel at the figure, shared with the hair, which never draws a strand thinner than a pixel.
export const pixel = { value: 0.001 };
export let metresPerPixel = 0.001;
// The lens: how far before his middle it is in focus, and how wide it is open, metres. The room is blurred as by one a little
// wider (DISC in model/mooboink/room.py). Close up it closes, or most of what is in the picture would be soft.
const FOCUS = 0.25, OPEN = 0.058;
export const lens = { value: new THREE.Vector2(FOCUS, 0) };
// For the shaders. fade: the heights in canvas pixels where the legs start to fade and are gone. view: the middle of
// the canvas in pixels, metres per canvas pixel, and the height in metres of the middle; x of the middle is in sideways.
export const fade = { value: new THREE.Vector2() };
export const view = { value: new THREE.Vector4() }, sideways = { value: 0 };
let zoom = 1, zoomGoal = 1, round = 0, lift = 0, lifted = 1;
const focus = new THREE.Vector2(), focusGoal = new THREE.Vector2(), aim = new THREE.Vector3();
// While a toy has the camera, or it is on its way back, these say where it is: focus, the logarithm of the zoom, round, and
// whether spare room goes over his hat, which it does not for a toy, so that what it asks for is in the middle.
const glides = [new Glide(), new Glide(), new Glide(), new Glide(), new Glide(1)];
let borrower = null, away = false;
// How far up the controls of a toy reach from the lower edge of the window, CSS pixels; how low the fur of his shorts hangs,
// metres; and how many of the pixels over his hat are the page's own.
const foot = new Glide(), HEM = -0.65, HEAD_PX = 44;
// What the window shows of him while nobody zooms: its top and how far it reaches to either side, metres of the page's
// space at him, and how many CSS pixels a metre has.
export const home = { top: 0, side: 0, metre: 1 };

const tangent = () => Math.tan(THREE.MathUtils.degToRad(shot.fov / 2));

// How he stands in the window for himself: his size against that in a window without controls, and how far the middle of the
// picture is over the target. A window taller than he needs has its spare room over his hat, so that his legs run on to
// its lower edge. For controls that reach so many pixels up he goes up, and where that room does not do, back as well:
// they would lie across his shorts like a censor's bar.
function stance(controls) {
  const w = innerWidth, h = innerHeight, [across, tall] = shot.fit, hem = HEM - shot.target.y + tall / 2;
  const whole = Math.max(tall / h, across / w), over = Math.min(HEAD_PX, h - tall / whole);
  let taken = controls - hem * w / across;
  if (tall * w > across * (h - taken - over)) taken = (controls * tall - hem * (h - over)) / (tall - hem);
  taken = THREE.MathUtils.clamp(taken, 0, 0.4 * h);
  const step = Math.max(tall / (h - taken - over), across / w), up = (h / 2 - taken) * step - tall / 2;
  return { size: whole / step, up, step };
}

// Has the graphics card make the shaders of these things, and waits for them without holding up the page. What has been thrown
// away meanwhile is not waited for: three's own compileAsync fails there and is never done.
export function shadersFor(things) {
  const making = renderer.compile(things, camera, scene);
  return new Promise((done) => {
    const look = () => {
      for (const material of making) {
        const { currentProgram } = renderer.properties.get(material);
        if (!currentProgram || currentProgram.isReady()) making.delete(material);
      }
      if (making.size) setTimeout(look, 10);
      else done();
    };
    look();
  });
}

// The camera stays put and the lens narrows to zoom, so the perspective does not distort up close. It turns by
// shifting the picture rather than itself, which keeps the figure upright wherever the zoom is pointed.
function frame() {
  const w = innerWidth, h = innerHeight, wide = tangent(), [across, tall] = shot.fit, { target } = shot;
  const aspect = w / h, d = Math.max(tall / 2 / wide, across / 2 / (wide * aspect));
  const own = stance(foot.at), size = away ? zoom : zoom * own.size;
  Object.assign(home, { top: target.y + own.up + own.step * h / 2, side: own.step * w / 2, metre: 1 / own.step });
  lift = lifted * own.up * own.size / size;
  metresPerPixel = 2 * d * wide / h / size;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(wide / size));
  camera.aspect = aspect;
  camera.near = d - DEPTH;
  camera.far = d + DEPTH;
  camera.position.set(target.x + d * Math.sin(round), target.y + shot.raise, target.z + d * Math.cos(round));
  camera.lookAt(target);
  camera.setViewOffset(w, h, focus.x / metresPerPixel, -(focus.y + lift) / metresPerPixel, w, h);
  const ratio = renderer.getPixelRatio(), step = metresPerPixel / ratio;
  aim.set(focus.x + target.x, focus.y + lift + target.y, 0);
  pixel.value = step;
  lens.value.y = OPEN / Math.max(zoom, 1) ** 2;
  view.value.set(w * ratio / 2, h * ratio / 2, step, aim.y);
  sideways.value = aim.x;
  fade.value.set(h * ratio / 2 + (FADE_FROM - aim.y) / step, h * ratio / 2 + (FADE_TO - aim.y) / step);
  // the set is as large as the window at least
  const near = Math.max(zoom, 1);
  placeSet(wide * aspect / near, wide / near, focus.x / d - PARALLAX * round, focus.y / d);
}

// Zooms by a factor, holding still the point of the figure under (x, y) of the window, if one is given.
export function zoomBy(factor, x = innerWidth / 2, y = innerHeight / 2) {
  if (away) return;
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
  if (away) return;
  zoom = zoomGoal = factor;
  focus.set(x, y);
  focusGoal.copy(focus);
  frame();
}

// The controls of a toy reach so many CSS pixels up from the lower edge of the window: he makes way for them.
export function standOver(pixels) {
  foot.to(pixels, STILL ? 0 : 0.7);
  // a camera that is on its way back to him goes to where he will be
  if (away && !borrower) giveBack();
}

export function easeZoom(dt) {
  lean.lerp(leanGoal, Math.min(1, dt * LEAN_EASE));
  dim(dt);
  const makesWay = foot.step(dt);
  if (away) follow(dt, makesWay);
  else if (makesWay || Math.abs(zoomGoal - zoom) > 1e-4 || focus.distanceToSquared(focusGoal) >= 1e-9) {
    const ease = Math.min(1, dt * ZOOM_EASE);
    zoom += (zoomGoal - zoom) * ease;
    focus.lerp(focusGoal, ease);
    frame();
  }
  for (const fn of beforeDrawing) fn(dt);
}

export function borrowCamera(by) {
  if (borrower && borrower !== by) return null;
  if (!away) [focus.x, focus.y, Math.log(zoom * stance(foot.at).size), round, lifted].forEach((at, k) => Object.assign(glides[k], { at, goal: at, speed: 0 }));
  borrower = by;
  away = true;
  const mine = () => borrower === by;
  return { look: (where, seconds) => mine() && look(where, seconds), give: (seconds) => mine() && giveBack(seconds) };
}

function look({ x, y, zoom: near, side }, seconds = 1.2) {
  const { target } = shot, { clamp } = THREE.MathUtils, factor = clamp(near ?? Math.exp(glides[2].goal), ZOOM_MIN, ZOOM_MAX);
  const down = Math.max(y ?? glides[1].goal + target.y, factor > CLOSE ? LOW : -WANDER_Y);
  aimAt([clamp((x ?? glides[0].goal + target.x) - target.x, -WANDER_X, WANDER_X), Math.min(down - target.y, WANDER_Y), Math.log(factor),
         clamp(side ?? glides[3].goal, -ROUND, ROUND), 0], seconds);
}

// In no time at all it is a cut, and those who asked their device for less motion get nothing else.
let cuts = false;
function aimAt(goals, seconds) {
  cuts ||= STILL || seconds === 0;
  goals.forEach((goal, k) => (STILL || seconds === 0 ? Object.assign(glides[k], { at: goal, goal, speed: 0 }) : glides[k].to(goal, seconds)));
}

function giveBack(seconds = 0.9) {
  borrower = null;
  aimAt([focusGoal.x, focusGoal.y, Math.log(zoomGoal * stance(foot.goal).size), 0, 1], seconds);
}

function follow(dt, makesWay) {
  const moving = glides.map((glide) => glide.step(dt)).includes(true);
  focus.set(glides[0].at, glides[1].at);
  zoom = Math.exp(glides[2].at);
  round = glides[3].at;
  lifted = glides[4].at;
  if (!moving && !makesWay && !borrower) {
    away = false;
    focus.copy(focusGoal);
    zoom = zoomGoal;
  }
  if (moving || makesWay || cuts || !away) frame();
  cuts = false;
}
onReturn((by) => borrower === by && giveBack());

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
// PARALLAX is how far it slides, as a slope of the lens, when the camera goes round him, for each radian.
const SET_ASPECT = 16 / 9, LEAN = 0.012, OVER = 1.03, LEAN_EASE = 3, TILT = 25, PARALLAX = 0.35;
const STILL = matchMedia("(prefers-reduced-motion: reduce)").matches;
const lean = new THREE.Vector2(), leanGoal = new THREE.Vector2();
// uWindow: the middle of the window and half its size, in the picture's own 0 to 1. uSlide: how far the set has slid. uBack:
// what toys make of its light. uFairy: how much brighter its fairy lights are, as a share, and the strength and the beat of
// their chase.
const set = {
  uSet: { value: null }, uWindow: { value: new THREE.Vector4(0.5, 0.5, 0.5, 0.5) }, uSlide: { value: lean },
  uBack: { value: new THREE.Vector3(1, 1, 1) }, uFairy: { value: new THREE.Vector3() },
  uTime: { value: 0 }, uFade: fade, uVignette: { value: 0 }, uCanvas: { value: new THREE.Vector2() },
};

if (!STILL) {
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") leanGoal.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2).multiplyScalar(-LEAN);
  });
  let level = null;
  addEventListener("deviceorientation", (e) => {
    if (e.gamma === null) return;
    // an iPad's screen.orientation counts from landscape, its sensor from upright
    const turned = (window.orientation ?? screen.orientation?.angle ?? 0) % 180 !== 0;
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
  const tall = Math.max(tangent(), halfWide * Math.max(zoom, 1) / SET_ASPECT) * OVER, wide = tall * SET_ASPECT;
  const w = halfWide / wide / 2, h = halfTall / tall / 2;
  set.uWindow.value.set(THREE.MathUtils.clamp(0.5 + x / wide / 2, w, 1 - w), 0.5 + y / tall / 2, w, h);
}

// ---- what toys make of the light

// To each toy that asks, numbers that glide: three for him, three for the set, one for the fairy lights. They multiply.
const wishes = new Map(), chase = new Glide(), LIT = 7;
let chaser = null;
const three = (light) => (Array.isArray(light) ? light : [light, light, light]);

export function houseLight(by, light, seconds = 1) {
  const { him = 1, room = 1, fairy = 1 } = light ?? {};
  if (!wishes.has(by)) wishes.set(by, { glides: Array.from({ length: LIT }, () => new Glide(1)), over: false });
  const wish = wishes.get(by);
  wish.over = !light;
  [...three(him), ...three(room), fairy].forEach((to, k) => wish.glides[k].to(THREE.MathUtils.clamp(to, 0, 2), seconds));
}

export function chaseLights(by, strength, beat = 0) {
  if (chaser !== by && chaser && strength) return;
  chaser = strength ? by : null;
  chase.to(strength, 0.4);
  if (strength) set.uFairy.value.z = beat % 4;
}

function dim(dt) {
  let moving = chase.step(dt);
  for (const [by, { glides, over }] of wishes) {
    const moved = glides.map((glide) => glide.step(dt)).includes(true);
    moving ||= moved;
    if (over && !moved) wishes.delete(by);
  }
  if (!moving) return;
  const all = Array.from({ length: LIT }, (_, k) => [...wishes.values()].reduce((product, { glides }) => product * glides[k].at, 1));
  house.uHouse.value.set(all[0] - 1, all[1] - 1, all[2] - 1);
  set.uBack.value.set(all[3], all[4], all[5]);
  set.uFairy.value.x = all[6] - 1;
  set.uFairy.value.y = chase.at;
}
onReturn((by) => {
  if (wishes.has(by)) houseLight(by, null);
  if (chaser === by) chaseLights(by, 0);
});

// ---- the sheets it is drawn on

const screenful = new THREE.PlaneGeometry(2, 2);
const SET_CODE = `
#define WALL 0.07
uniform sampler2D uSet;
uniform vec4 uWindow;
uniform vec2 uSlide;
uniform vec3 uBack, uFairy;
vec3 setAt(vec2 at) {
  vec3 light = texture2D(uSet, vec2(at.x, 1.0 - at.y)).rgb * uBack;
  if (uFairy.x == 0.0) return light;
  // whatever is brighter than the wall is a fairy light
  float over = max(dot(light / max(uBack, vec3(0.01)), vec3(0.2126, 0.7152, 0.0722)) - WALL, 0.0);
  return light * (1.0 + uFairy.x * over / (over + WALL));
}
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
uniform vec3 uFairy;
attribute vec4 spot;
varying vec2 vDisc;
varying float vGain, vShift;
void main() {
  vDisc = position.xy * 1.1;
  vec2 place = spot.xy + vDisc * ${(disc / 2).toFixed(5)} * vec2(${(1 / SET_ASPECT).toFixed(4)}, 1.0) + uSlide * vec2(${(1 / SET_ASPECT).toFixed(4)}, 1.0);
  float pace = 0.5 + 1.3 * fract(spot.z * 7.3), wave = sin(uTime * pace + spot.z * 40.0) + 0.5 * sin(uTime * pace * 2.3 + spot.z * 90.0);
  vGain = spot.w * wave * min(1.0 + uFairy.x, 1.0);
  float since = mod(uFairy.z - float(gl_InstanceID % 4), 4.0);
  vShift = uFairy.y * 0.60 * exp(-1.6 * since);
  gl_Position = vec4((place - uWindow.xy) / uWindow.zw, 1.0, 1.0);
}`,
    fragmentShader: `
varying vec2 vDisc;
varying float vGain, vShift;
void main() {
  float inside = 1.0 - smoothstep(0.98, 1.04, length(vDisc));
  // a lamp that dims gets warmer
  gl_FragColor = vec4(0.5 + inside * (0.05 * vGain * vec3(0.8, 1.0, 1.5) + vShift), 1.0);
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
  // the canvas stays opaque, or the page behind it shines through where the legs are gone
  blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
});
finish.renderOrder = 1000;

// ---- how finely

// Share of the strands to draw at this quality; how much work the materials put in, and whether shade moves.
export const strands = { share: 1, listeners: [] };
export const shading = { level: 0, shade: false, listeners: [] };
export const shadingOf = (quality) => ({ level: QUALITY[quality].shading, shade: QUALITY[quality].shade > 0 && !OFF.has("shadow") });

// Combing one part of his hair for another share holds the page up for a moment, on a phone for a second or two. Going down that
// is done at once; on the way up each part waits for a call of combNext.
const combed = new WeakMap();
function comb(listen) {
  if (combed.get(listen) === strands.share) return;
  combed.set(listen, strands.share);
  listen(strands.share);
}

let thermal = false;
function applyQuality(hairToo = true) {
  const level = QUALITY[quality], [across, tall] = shot.fit;
  const sample = thermal ? SENSOR_WIDTH / Math.min(innerWidth, innerHeight * across / tall) : Infinity;
  renderer.setDrawingBufferSize(innerWidth, innerHeight, Math.min(devicePixelRatio, level.pixelRatio, sample));
  renderer.getDrawingBufferSize(set.uCanvas.value);
  set.uVignette.value = level.finish && !OFF.has("finish") ? 0.3 : 0;
  strands.share = level.hair;
  if (hairToo) strands.listeners.forEach(comb);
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

// Goes down the list to this level in one go, so that the hair is combed once. Reports false when that is no way down.
export function lowerQuality(to) {
  if (qualityPinned || to <= quality) return false;
  quality = to;
  applyQuality();
  frame();
  return true;
}

// Goes back up to this level, all but the hair, which follows with combNext.
export function raiseQuality(to) {
  if (qualityPinned || to >= quality) return;
  quality = to;
  applyQuality(false);
  frame();
}

// Combs one part of his hair that still has the share of a lower level, if there is one.
export function combNext() {
  const late = strands.listeners.find((listen) => combed.get(listen) !== strands.share);
  if (late) comb(late);
}

function resize() {
  applyQuality();
  frame();
}
addEventListener("resize", resize);
// Safari sends no resize when its window goes to a screen with finer or coarser pixels
(function watchPixels() {
  matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", () => { resize(); watchPixels(); }, { once: true });
})();
resize();

// Seconds, and how many of them went by for nobody in slow motion.
let seen = performance.now() / 1000, lost = 0;
scene.onBeforeRender = () => {
  const at = performance.now() / 1000;
  lost += (at - seen) * (1 - speed());
  seen = at;
  if (!STILL) set.uTime.value = (at - lost) % 3600;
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
