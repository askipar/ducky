// What toys add to the scene, in front of him or behind him. It stands in the page's own space: metres, x to his left, y up,
// z toward the camera, which is 4.6 metres away; what is nearer than z = 0.85 or farther than -0.65 is cut off. When the toy is
// turned off everything is taken away again, and its geometry and materials are let go of; its textures are its own to dispose of.
//
//   addBehind(by, object)   between the set and him, his hair in front of it
//   addFront(by, object)    in front of him and his hair. Solid things are hidden by whatever is nearer as usual, wherever
//                           they are added
//   addOver(by, object)     over everything, the fade of his legs, the dark corners and the grain included: for what stands at
//                           the bottom of the window, and for glass in front of it all
//   seeThrough(by, object)  for glass, water and hot air: what has been drawn before this object, as { value: texture } for a
//                           uniform of its material. The colours are as the canvas shows them, so they need no more film
// The first three return a function that takes the object away earlier. Things that have a renderOrder of their own keep it: up to
// 0.9 is behind him, his hair is 1 to 3, from 10 to 900 is in front, 1000 the finish.
// For a material that is lit like him see toyMaterial of look.js; throwsShade(mesh) of shade.js has a mesh shade him.
import * as THREE from "../vendor/three/build/three.module.js";
import { renderer, scene } from "./stage.js";
import { onReturn } from "./toys.js";

const BEHIND = 0.5, FRONT = 100, OVER = 1100;
const added = new Map(), size = new THREE.Vector2();

const listOf = (by) => added.get(by) ?? added.set(by, new Set()).get(by);

function add(by, object, order) {
  object.traverse((one) => { one.renderOrder ||= order; });
  scene.add(object);
  const remove = () => {
    if (!listOf(by).delete(remove)) return;
    object.removeFromParent();
    object.traverse((one) => {
      one.geometry?.dispose();
      for (const material of [one.material].flat()) material?.dispose();
      if (one.isInstancedMesh) one.dispose();
    });
  };
  listOf(by).add(remove);
  return remove;
}

export const addBehind = (by, object) => add(by, object, BEHIND);
export const addFront = (by, object) => add(by, object, FRONT);
export const addOver = (by, object) => add(by, object, OVER);

export function seeThrough(by, object) {
  const seen = { value: null };
  object.onBeforeRender = () => {
    // not for the pictures of the moving shade
    if (renderer.getRenderTarget()) return;
    renderer.getDrawingBufferSize(size);
    if (seen.value?.image.width !== size.x || seen.value.image.height !== size.y) {
      seen.value?.dispose();
      seen.value = new THREE.FramebufferTexture(size.x, size.y);
      seen.value.minFilter = seen.value.magFilter = THREE.LinearFilter;
    }
    renderer.copyFramebufferToTexture(seen.value);
  };
  listOf(by).add(() => {
    object.onBeforeRender = () => {};
    seen.value?.dispose();
    seen.value = null;
  });
  return seen;
}

onReturn((by) => {
  for (const remove of [...(added.get(by) ?? [])]) remove();
  added.delete(by);
});
