// Makes the scene's things of the files that download.js fetches: the model, its parts, the textures and the hair.
import * as THREE from "../vendor/three/build/three.module.js";
import { GLTFLoader } from "../vendor/three/examples/jsm/loaders/GLTFLoader.js";
import { files } from "./download.js";

const MODEL = "santa.glb", HAIR = "hair.bin", HAIR_ABOUT = "hair.json";

// A picture as a texture that is not turned over: the model's texture coordinates run down the picture. The browser's own
// copy goes when the graphics card has it.
function texture(name, bitmap) {
  const made = new THREE.Texture(bitmap);
  Object.assign(made, { name, flipY: false, anisotropy: 8, needsUpdate: true, onUpdate: () => bitmap.close?.() });
  if (/color|room/.test(name)) made.colorSpace = THREE.SRGBColorSpace;
  return made;
}

async function inflate(packed) {
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const WHOLE = { 1: Uint8Array, 2: Uint16Array, 4: Uint32Array };

// Reads the model's arrays, which model/export.py keeps small: a column at a time, each row as the difference from the
// one before in whole steps, its sign in the lowest bit, the low bytes of a column first.
class Packed {
  constructor(parser) {
    this.name = "MOOBOINK_packed";
    this.parser = parser;
  }

  loadBufferView(index) {
    const { json } = this.parser, { byteLength, extensions } = json.bufferViews[index], how = extensions[this.name];
    this.planes ??= this.parser.getDependency("buffer", 0).then((all) => inflate(all.slice(0, json.buffers[0].byteLength)));
    return this.planes.then((planes) => unpack(planes, how, how.step ? Float32Array : WHOLE[byteLength / (how.rows * how.columns)]));
  }
}

function unpack(planes, { at, rows, columns, bytes, step = 1, square }, Kind) {
  const out = new Kind(rows * columns);
  for (let k = 0; k < columns; k++, at += rows * bytes) {
    for (let i = 0, to = k, whole = 0; i < rows; i++, to += columns) {
      let code = 0;
      for (let from = at + i + (bytes - 1) * rows; from >= at; from -= rows) code = code << 8 | planes[from];
      whole += code >>> 1 ^ -(code & 1);
      out[to] = square ? (whole * step) ** 2 : whole * step;
    }
  }
  return out.buffer;
}

// Gives { studio, model, parts, pictures, hair }: studio.json as it is; the model's scene; its meshes by the names of
// their parts; textures by the names of their files, such as pictures.skin_color; and { data, about } for the strands,
// or null. Whatever the export left out is missing here too.
export async function openFiles() {
  const { studio, bitmaps, data } = await files;
  const loader = new GLTFLoader().register((parser) => new Packed(parser));
  const { scene: model } = await loader.parseAsync(data[MODEL], "");
  const parts = {}, pictures = {};
  model.traverse((ob) => {
    if (!ob.isMesh) return;
    ob.frustumCulled = false;
    parts[ob.userData.part] = ob;
    // the body that the shorts cover comes last and is there for the physics alone
    if (ob.userData.shown) ob.geometry.setDrawRange(0, ob.userData.shown);
  });
  model.updateMatrixWorld(true);
  for (const [name, bitmap] of Object.entries(bitmaps)) pictures[name] = texture(name, bitmap);
  const about = data[HAIR_ABOUT] && JSON.parse(new TextDecoder().decode(data[HAIR_ABOUT]));
  return { studio, model, parts, pictures, hair: about && data[HAIR] ? { data: data[HAIR], about } : null };
}
