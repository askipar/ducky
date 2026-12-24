// Entry: loads the model, dresses it, and runs the frame loop.
import { GLTFLoader } from "../vendor/three/examples/jsm/loaders/GLTFLoader.js";
import { jingle, trinkets, swing } from "./bells.js";
import { addBoink, addJiggle, addLaugh } from "./counter.js";
import { hairFor } from "./hair.js";
import { countFrame, loadFailed, showLoading } from "./hud.js";
import "./input.js";
import { materialFor } from "./look.js";
import { advance, attach, onBoink, onJiggle, onLaugh } from "./physics.js";
import { playBoink, playLaugh, ringBell } from "./sound.js";
import { camera, easeZoom, renderer, scene } from "./stage.js";

const MODEL = "mooboink.glb", MAX_FRAME_S = 0.05, HAPTIC_MS = 12;
// What the model calls its own attributes, and what the shaders call them.
const ATTRIBUTES = { _baked: "baked", _shadow: "dark", _flow: "flow" };
let hair;

new GLTFLoader().load(MODEL, (gltf) => {
  gltf.scene.traverse((ob) => {
    if (!ob.isMesh) return;
    for (const [from, to] of Object.entries(ATTRIBUTES)) {
      if (!ob.geometry.attributes[from]) continue;
      ob.geometry.setAttribute(to, ob.geometry.attributes[from]);
      ob.geometry.deleteAttribute(from);
    }
    ob.material = materialFor(ob);
    ob.castShadow = ob.receiveShadow = true;
    ob.frustumCulled = false;
  });
  scene.add(gltf.scene);
  gltf.scene.updateMatrixWorld(true);
  attach(gltf.scene);
  scene.add(hair = hairFor(gltf.scene));
  scene.add(trinkets(gltf.scene));
  showLoading(1);
}, (progress) => showLoading(progress.total > 0 ? progress.loaded / progress.total : 0), loadFailed);

onBoink((hard, speed) => {
  addBoink();
  playBoink(speed);
  // Android only, and only after a tap: before one the browser blocks the call and warns in the console.
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(HAPTIC_MS);
});
onJiggle(addJiggle);
onLaugh(() => {
  addLaugh();
  playLaugh();
});
jingle(ringBell);

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const elapsed = Math.max(0, (now - last) / 1000), dt = Math.min(elapsed, MAX_FRAME_S);
  last = now;
  if (hair) {
    advance(dt);
    swing(dt);
  }
  easeZoom(dt);
  renderer.render(scene, camera);
  countFrame();
});
