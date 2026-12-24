// Entry: builds him from the files that download.js fetches, brings the studio light up and runs the frame loop.
import { jingle, swing, trinkets } from "./bells.js";
import { addBoink, addJiggle, addLaugh } from "./counter.js";
import { openFiles } from "./files.js";
import { hairFor } from "./hair.js";
import { lightsUp, offerSound, say, tellUser } from "./hud.js";
import "./input.js";
import { materialFor } from "./look.js";
import { countFrame, findPace, keepPace } from "./pace.js";
import { advance, attach, onBoink, onJiggle, onLaugh, onSlap } from "./physics.js";
import { showLoading } from "./progress.js";
import { playBoink, playLaugh, playSlap, ringBell } from "./sound.js";
import { camera, easeZoom, renderer, scene } from "./stage.js";
import { openToys, tell } from "./toys.js";

// Optional looks and toys: one import a line. Each gives itself to the register; toys.js says how.

const MAX_FRAME_S = 0.05, HAPTIC_MS = 12;
let ready = false;

const nextFrame = () => new Promise(requestAnimationFrame);

// Makes the shaders ready without holding up the page, and draws nothing until they are.
async function build() {
  ready = false;
  await renderer.compileAsync(scene, camera);
  ready = true;
}

async function open() {
  const files = await openFiles(), { model, parts, pictures } = files;
  for (const mesh of Object.values(parts)) mesh.material = materialFor(mesh, files);
  scene.add(model);
  attach(model, files);
  scene.add(hairFor(model, files), trinkets(model, files));
  showLoading(0.88);
  // one picture a frame goes to the graphics card, so that the loading line keeps moving
  for (const texture of Object.values(pictures)) {
    await nextFrame();
    renderer.initTexture(texture);
  }
  showLoading(0.94);
  await findPace(build);
  showLoading(1);
  lightsUp();
  keepPace();
  openToys({ ...files, scene, camera, renderer, prepare: (object) => renderer.compileAsync(object, camera, scene) });
}

onBoink((hard, speed) => {
  addBoink();
  playBoink(speed);
  tell("boink", hard, speed);
  // Android only, and only after a tap: before one the browser blocks the call and warns in the console.
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(HAPTIC_MS);
});
onJiggle(() => {
  addJiggle();
  tell("jiggle");
});
onLaugh(() => {
  addLaugh();
  playLaugh();
  offerSound();
  say("Ho ho ho!");
  tell("laugh");
});
onSlap((speed) => {
  playSlap(speed);
  tell("slap", speed);
});
jingle(ringBell);

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(Math.max(0, (now - last) / 1000), MAX_FRAME_S);
  last = now;
  if (!ready) return;
  advance(dt);
  swing(dt);
  tell("update", dt);
  easeZoom(dt);
  renderer.render(scene, camera);
  countFrame();
});

open().catch((error) => {
  console.error(error);
  tellUser("He did not arrive. Reload the page, or try a newer browser.");
});
