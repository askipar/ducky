// Entry: loads the model, dresses it, and runs the frame loop.
import * as THREE from "../vendor/three/build/three.module.js";
import { GLTFLoader } from "../vendor/three/examples/jsm/loaders/GLTFLoader.js";
import { jingle, trinkets, swing } from "./bells.js";
import { addBoink, addJiggle, addLaugh } from "./counter.js";
import { coat } from "./coat.js";
import { FILES } from "./files.js";
import { hairFor } from "./hair.js";
import { countFrame, loadFailed, showLoading } from "./hud.js";
import "./input.js";
import { materialFor } from "./look.js";
import { advance, attach, onBoink, onJiggle, onLaugh } from "./physics.js";
import { playBoink, playLaugh, ringBell } from "./sound.js";
import { camera, easeZoom, hang, renderer, scene } from "./stage.js";

const MAX_FRAME_S = 0.05, HAPTIC_MS = 12;
// What the model calls its own attributes, and what the shaders call them.
const ATTRIBUTES = { _baked: "baked", _shadow: "dark", _flow: "flow" };
let hair;

async function read(path, count) {
  const answer = await fetch(path);
  if (!answer.ok) throw new Error(`${path} did not load`);
  const reader = answer.body.getReader(), whole = new Uint8Array(FILES[path]);
  let at = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    whole.set(next.value, at);
    at += next.value.length;
    count(next.value.length);
  }
  return whole.buffer;
}

function picture(path, count) {
  return new THREE.TextureLoader().loadAsync(path).then((texture) => {
    count(FILES[path]);
    texture.flipY = false;
    texture.anisotropy = 8;
    return texture;
  });
}

async function open() {
  const total = Object.values(FILES).reduce((sum, size) => sum + size, 0);
  let got = 0;
  const count = (size) => showLoading(0.95 * Math.min(1, (got += size) / total));
  const [file, fur, beard, color, normal, room] = await Promise.all([
    read("santa.glb", count), read("fur.bin", count), read("beard.bin", count), picture("img/skin_color.webp", count),
    picture("img/skin_normal.webp", count), picture("img/room.webp", count)]);
  color.colorSpace = THREE.SRGBColorSpace;
  room.flipY = true;
  hang(room);
  const { scene: model } = await new GLTFLoader().parseAsync(file, "");
  model.traverse((ob) => {
    if (!ob.isMesh) return;
    for (const [from, to] of Object.entries(ATTRIBUTES)) {
      if (!ob.geometry.attributes[from]) continue;
      ob.geometry.setAttribute(to, ob.geometry.attributes[from]);
      ob.geometry.deleteAttribute(from);
    }
    ob.material = materialFor(ob, { color, normal });
    ob.castShadow = ob.receiveShadow = true;
    ob.frustumCulled = false;
  });
  scene.add(model);
  model.updateMatrixWorld(true);
  attach(model);
  const body = model.getObjectByName("skin"), trims = hairFor(model);
  scene.add(trims, trinkets(model));
  for (const [name, data] of [["fur", fur], ["beard", beard]]) {
    const one = coat(name, data, body, 0.00009);
    one.renderOrder = name === "fur" ? 1 : 3;
    scene.add(one);
  }
  await renderer.compileAsync(scene, camera);
  hair = trims;
  showLoading(1);
}
open().catch((error) => {
  console.error(error);
  loadFailed();
});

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
