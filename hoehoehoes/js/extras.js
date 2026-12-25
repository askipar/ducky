// Pieces of shader code that are only there while somebody needs them: the party lights and the snow. Each has a name, which
// is a #define in every material that knows of them, so what is off costs nothing at all.
//
//   knows(mesh, material, ready)   this material has code for them; ready() is called once, before the first of them is used
//   switchOn(name)                 a promise that is kept when the graphics card has the shaders and they are in use. Until then
//                                  he is drawn as before, without a hitch
//   switchOff(name)
import * as THREE from "../vendor/three/build/three.module.js";
import { camera, renderer, scene } from "./stage.js";

const known = new Map(), wanted = new Set(), NAMES = ["PARTY", "SNOW"], TWINS_MS = 1000;
let inUse = "", work = Promise.resolve();

const defines = (names) => Object.fromEntries(names.split(" ").filter(Boolean).map((name) => [name, ""]));

function prime(about) {
  about.ready?.();
  about.ready = null;
}

export function knows(mesh, material, ready = null) {
  const about = { mesh, ready };
  known.set(material, about);
  material.addEventListener("dispose", () => known.delete(material));
  if (!inUse) return;
  prime(about);
  Object.assign(material.defines, defines(inUse));
}

export function switchOn(name) {
  wanted.add(name);
  return (work = work.then(arrange, arrange));
}

export function switchOff(name) {
  wanted.delete(name);
  work = work.then(arrange, arrange);
}

const asked = () => NAMES.filter((name) => wanted.has(name)).join(" ");

async function arrange() {
  for (let names = asked(); names !== inUse; names = asked()) {
    const twins = names ? await compiled(names) : [];
    // the materials take the shaders of their twins over as they are drawn
    setTimeout(() => twins.forEach((twin) => twin.dispose()), TWINS_MS);
    if (names !== asked()) continue;
    for (const material of known.keys()) {
      for (const name of NAMES) delete material.defines[name];
      Object.assign(material.defines, defines(names));
      material.needsUpdate = true;
    }
    inUse = names;
  }
}

// Has the graphics card make the shaders for these names, for twins of the materials, while they themselves are in use.
async function compiled(names) {
  const things = [...known].map(([material, about]) => {
    prime(about);
    const { vertexShader, fragmentShader, uniforms, side, transparent, premultipliedAlpha, blending } = material;
    const twin = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, side, transparent, premultipliedAlpha, blending });
    for (const [name, value] of Object.entries(material.defines)) if (!NAMES.includes(name)) twin.defines[name] = value;
    Object.assign(twin.defines, defines(names));
    return Object.create(about.mesh, { material: { value: twin } });
  });
  await renderer.compileAsync({ traverse: (fn) => things.forEach(fn), traverseVisible() {} }, camera, scene);
  return things.map(({ material }) => material);
}
