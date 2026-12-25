// Keeps the picture moving at the display's rate. Quality goes down a step when this device cannot keep up: first in the
// dark, before the light comes up, then as long as the page is open. When the graphics give out, the page starts again in
// its light version. ?quality=2 holds a level, ?debug shows the numbers.
import { tellUser } from "./hud.js";
import { sensor } from "./input.js";
import { LITE, LOWEST_QUALITY, OFF, lowerQuality, quality, qualityPinned, renderer } from "./stage.js";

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

// Takes the quality down as far as this rate asks for. Returns false when it is at the bottom already.
function down(fps) {
  return lowerQuality(fps < enough / 2 ? 2 : 1);
}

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

// Finds this device's level while it is still dark. build() makes the shaders ready for it and lets the drawing begin.
export async function findPace(build) {
  if (!qualityPinned) enough = ENOUGH * Math.min(MOST, await displayRate());
  await build();
  await settled();
  for (let round = 0; round < DARK_ROUNDS && !qualityPinned; round++) {
    const fps = await rate(DARK_MS);
    if (fps >= enough || document.hidden || !down(fps)) return;
    await build();
    await settled();
  }
}

// Watches the pace from now on. The first frame after a step down makes its shaders on the spot: he stands still for a
// moment, where a wait for them would leave the picture black.
export async function keepPace() {
  for (let slow = 0; ;) {
    const fps = await rate(1000);
    slow = fps < enough && !document.hidden ? slow + 1 : 0;
    if (slow < SLOW_SECONDS) continue;
    slow = 0;
    if (!qualityPinned && quality < LOWEST_QUALITY && await displaySlowed(fps)) continue;
    if (!down(fps) && fps < HOPELESS && goLite("Too slow here. Starting again with a lighter picture.")) return;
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
