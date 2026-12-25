// Pieces of shader code that are only there while somebody needs them: the party lights and the snow. Each has a name, which
// is a #define in every material that knows of them, so what is off costs nothing at all.
//
//   knows(mesh, material, ready)   this material has code for them; ready() is called once, before the first of them is used
//   switchOn(name)                 a promise that is kept when the graphics card has the shaders and they are in use. Until then
//                                  he is drawn as before, without a hitch
//   switchOff(name)
//
// For pace.js, which changes how much work the materials put in, just as smoothly:
//   reshade({ level, shade }, change)   calls change(), which goes over to that shading (stage.js), once its shaders are there
import * as THREE from "../vendor/three/build/three.module.js";
import { camera, renderer, scene, shadersFor, shading } from "./stage.js";

const known = new Map(), wanted = new Set(), NAMES = ["PARTY", "SNOW"];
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
    const dress = (had, about) => {
      prime(about);
      for (const name of NAMES) delete had[name];
      Object.assign(had, defines(names));
    };
    await goOver(() => true, dress, () => names === asked(), () => {
      for (const [material, about] of known) {
        dress(material.defines, about);
        material.needsUpdate = true;
      }
      inUse = names;
    });
  }
}

export function reshade({ level, shade }, change) {
  const go = () => {
    if (shading.level === level && shading.shade === shade) return change();
    // in the order in which look.js does it: to three the same pieces in another order are another shader
    const dress = (had) => {
      delete had.SHADE;
      Object.assign(had, { LEVEL: level, ...(shade && { SHADE: "" }) });
    };
    return goOver(({ defines: had }) => "LEVEL" in had, dress, () => true, change);
  };
  return (work = work.then(go, go));
}

// Has the graphics card make the shaders that these materials will have when dress has changed their defines, for twins of them,
// while they themselves are in use. If that is still wanted when they are there, change() goes over to them.
async function goOver(which, dress, wantedStill, change) {
  const twins = new Map(), all = () => [...known.keys()].filter(which);
  // what comes while the shaders of the others are being made gets a twin, too
  for (let late; wantedStill() && (late = all().filter((material) => !twins.has(material))).length;) {
    for (const material of late) twins.set(material, twinOf(material, dress));
    await shadersFor(worn(late.map((material) => [material, twins.get(material)])));
  }
  if (wantedStill()) {
    change();
    // the materials take over the shaders of their twins, those of things that are out of sight as well
    renderer.compile(worn(all().map((material) => [material, material])), camera, scene);
  }
  twins.forEach((twin) => twin.dispose());
}

function twinOf(material, dress) {
  const { vertexShader, fragmentShader, uniforms, side, transparent, premultipliedAlpha, blending } = material;
  const twin = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, side, transparent, premultipliedAlpha, blending });
  dress(Object.assign(twin.defines, material.defines), known.get(material));
  return twin;
}

// The meshes of these materials with others on them, as three's compile goes through a scene.
function worn(pairs) {
  const things = pairs.map(([material, other]) => Object.create(known.get(material).mesh, { material: { value: other } }));
  return { traverse: (fn) => things.forEach(fn), traverseVisible() {} };
}
