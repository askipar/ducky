// Keeps the picture moving at the display's rate. Quality goes down a step when this device cannot keep up: first in the
// dark, before the light comes up, then as long as the page is open. What it lost while toys were on it gets back once they
// have left. When the graphics give out, the page starts again in its light version. ?quality=2 holds a level, ?debug shows
// the numbers.
import { reshade } from "./extras.js";
import { tellUser } from "./hud.js";
import { sensor } from "./input.js";
import { handsOff } from "./physics.js";
import { LITE, LOWEST_QUALITY, OFF, combNext, lowerQuality, quality, qualityPinned, raiseQuality, renderer, shadingOf } from "./stage.js";
import { allToys, isOn, isPlaying, onToysChanged, turnOff } from "./toys.js";
import { caption } from "./toys/tray.js";

// Good enough is this share of what the display asks for, up to MOST frames a second. For SLOW_SECONDS in a row under
// that, or once in the dark, the quality goes down one step, and two under half of it.
const ENOUGH = 0.7, LEAST = 30, MOST = 60, SLOW_SECONDS = 3, HOPELESS = 14;
const DARK_ROUNDS = 4, DARK_MS = 350, FIRST_FRAMES = 3, RELOAD_AFTER_MS = 1500;
// Inside another page's frame the address is not ours to change, so the page never starts itself again there.
const FRAMED = window.top !== window;
let frames = 0, lost = 0, enough = ENOUGH * MOST;

export function countFrame() {
  frames++;
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// The first frames are slow, because everything goes to the graphics card with them.
async function settled() {
  for (const goal = frames + FIRST_FRAMES; frames < goal;) await wait(20);
}

async function rate(ms) {
  const before = frames, start = performance.now();
  await wait(ms);
  return (frames - before) * 1000 / (performance.now() - start);
}

// How often the display asks for a frame while nothing is drawn: 60 times a second or more, 30 on a phone saving power.
// The middle one of the gaps tells, whatever else the page is busy with.
async function displayRate() {
  const frame = () => new Promise(requestAnimationFrame), gaps = [], start = await frame();
  for (let last = start; last - start < DARK_MS;) {
    const now = await frame();
    gaps.push(now - last);
    last = now;
  }
  return Math.max(LEAST, 1000 / gaps.sort((a, b) => a - b)[gaps.length >> 1]);
}

// A phone that saves power or is hot, and a laptop low on battery, suddenly ask for half as many frames, however little there is
// to draw. He stands still for a third of a second while this looks. Says whether this rate is good enough after all.
async function displaySlowed(fps) {
  const { render } = renderer;
  renderer.render = () => {};
  enough = ENOUGH * Math.min(MOST, await displayRate());
  renderer.render = render;
  return fps >= enough;
}

// The level that this rate asks for, one or two steps down, as far as there are any.
const lower = (fps) => Math.min(LOWEST_QUALITY, quality + (fps < enough / 2 ? 2 : 1));

// Starts the page again as ?lite. Returns false when the quality is held, so that it cannot reload for ever.
function goLite(why) {
  if (qualityPinned || FRAMED) return false;
  tellUser(why);
  setTimeout(() => {
    // kept with this tab and not in the address, which people pass on
    history.replaceState({ lite: true }, "");
    location.reload();
  }, RELOAD_AFTER_MS);
  return true;
}

// ---- toys

// Slow seconds do not count for SETTLE_MS after a toy came or went. The way back up starts after CALM_SECONDS in a row that
// were fast enough and in which nothing went on; nor has a visitor done anything for STILL_S by then.
const SETTLE_MS = 5000, CALM_SECONDS = 2, STILL_S = 1;
// The toys that somebody turned on, in the order they came, and when that last changed; the quality from before the first of
// them; when a visitor last did something; and the toys that were turned off here.
let on = [], changedAt = -Infinity, before = null, stirred = -Infinity;
const sentOff = new Set();

onToysChanged(() => {
  const now = allToys().filter(({ name, always }) => !always && isOn(name)), stay = on.filter((toy) => now.includes(toy));
  if (stay.length === on.length && stay.length === now.length) return;
  on = [...stay, ...now.filter((toy) => !stay.includes(toy))];
  changedAt = performance.now();
  before ??= quality;
});

for (const what of ["pointerdown", "pointermove", "wheel", "keydown"]) {
  addEventListener(what, () => { stirred = performance.now(); }, { passive: true });
}

// No toy is on or on its way out, no hand on him, nothing open or shown over him, and nobody at the mouse or the keys: he may
// stand still for a moment.
function quiet() {
  return !document.hidden && !on.length && !isPlaying() && handsOff() > STILL_S && performance.now() - stirred > 1000 * STILL_S
    && !document.querySelector("dialog[open], body.show");
}

// One bit of the way back up: first all but his hair, then the hair part by part.
async function climb() {
  if (before === null) return combNext();
  await reshade(shadingOf(before), () => {
    // something may have begun while the shaders were being made
    if (!quiet()) return;
    raiseQuality(before);
    before = null;
  });
}

// Turns off the toy that came last, which is too much for this device even at the lowest quality, and says so. Whoever turns it
// on again gets to keep it.
function sendOff() {
  const toy = on.at(-1);
  if (sentOff.has(toy)) return;
  sentOff.add(toy);
  turnOff(toy.name);
  caption(`Too slow here. ${toy.label} is off again.`);
}

// ---- the watch

// Finds this device's level while it is still dark. build() makes the shaders ready for it and lets the drawing begin.
export async function findPace(build) {
  if (!qualityPinned) enough = ENOUGH * Math.min(MOST, await displayRate());
  await build();
  await settled();
  for (let round = 0; round < DARK_ROUNDS && !qualityPinned; round++) {
    const fps = await rate(DARK_MS);
    if (fps >= enough || document.hidden || !lowerQuality(lower(fps))) return;
    await build();
    await settled();
  }
}

// Watches the pace from now on. While the shaders for a step are being made he is drawn as before.
export async function keepPace() {
  for (let slow = 0, calm = 0; ;) {
    const fps = await rate(1000);
    // a display that slowed down is seen to be fast again
    enough = Math.max(enough, ENOUGH * Math.min(MOST, fps));
    calm = fps >= enough && quiet() ? calm + 1 : 0;
    if (calm >= CALM_SECONDS) await climb();
    slow = fps < enough && !document.hidden && performance.now() - changedAt > SETTLE_MS ? slow + 1 : 0;
    if (slow < SLOW_SECONDS || qualityPinned) continue;
    slow = 0;
    if (quality < LOWEST_QUALITY) {
      if (await displaySlowed(fps)) continue;
      const to = lower(fps);
      // what a replay costs him comes back after it, as after a toy
      if (document.body.classList.contains("show")) before ??= quality;
      await reshade(shadingOf(to), () => lowerQuality(to));
    } else if (fps < HOPELESS) {
      if (on.length) sendOff();
      else if (goLite("Too slow here. Starting again with a lighter picture.")) return;
    }
  }
}

// Safari drops a page's graphics when the scene is too much for it, and the figure is gone for good while the rest of the
// page carries on. Starting again as ?lite brings it back.
// But a phone also takes them from a page that nobody looks at, however light it is, and the page hears of it then or when it is
// shown again: such a page starts again as it was.
const AWAY_MS = 5000;
let turned = -Infinity;
document.addEventListener("visibilitychange", () => { turned = performance.now(); });
renderer.domElement.addEventListener("webglcontextlost", () => {
  lost++;
  if (!FRAMED && (document.hidden || performance.now() - turned < AWAY_MS)) {
    const again = () => document.hidden || location.reload();
    document.addEventListener("visibilitychange", again);
    again();
  } else if (!goLite("The graphics stopped. Starting again with a lighter picture.")) tellUser("The graphics stopped. Reload the page.");
});
// a browser that has lost its graphics too often hands out a dead one: nothing will ever be drawn
if (renderer.getContext().isContextLost()) {
  tellUser("The graphics did not start. Close the browser fully, then open the page again.");
}

if (new URLSearchParams(location.search).has("debug")) {
  const gl = renderer.getContext(), named = gl.getExtension("WEBGL_debug_renderer_info");
  const card = named ? gl.getParameter(named.UNMASKED_RENDERER_WEBGL) : "unnamed graphics";
  const readout = document.body.appendChild(Object.assign(document.createElement("output"), { id: "readout" }));
  let shown = 0, felt = 0;
  setInterval(() => {
    const { canvas } = gl, { triangles, calls } = renderer.info.render, { x, y, z } = sensor.felt;
    readout.textContent = [
      `${frames - shown} fps, quality ${quality}${LITE ? " lite" : qualityPinned ? " held" : ""}, ${canvas.width} x ${canvas.height}`,
      `${triangles} triangles in ${calls} calls, graphics lost ${lost}, off ${[...OFF].join(" ") || "nothing"}`,
      `sensor ${sensor.permission}, ${sensor.raw} raw, ${sensor.good - felt}/s good, ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)}`,
      card,
    ].join("\n");
    shown = frames;
    felt = sensor.good;
  }, 1000);
}
