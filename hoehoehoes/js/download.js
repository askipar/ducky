// Fetches everything the page needs, side by side. It starts at once: the page loads this module on its own, and it does
// not wait for three.js. studio.json, written by model/export.py, lists every file with its size, so the bar is honest
// from the start. files.js makes the scene's things of what arrives.
import { showLoading } from "./progress.js";

// How much of the bar stands for the files; the rest is the work after they have come.
const SHARE = 0.86;
const TYPES = { avif: "image/avif", webp: "image/webp", json: "application/json" };

// Phones and tablets take the pictures at half the size: at full size they fill 300 MB of graphics memory. ?lite does too.
const SMALL = new URLSearchParams(location.search).has("lite") || Boolean(history.state?.lite) || matchMedia("(pointer: coarse)").matches;

// Reads one file and reports every piece of it as it comes. What breaks off is asked for again after 1, 3 and 9 seconds.
async function read(path, count = () => {}, wait = 1000) {
  const pieces = [];
  try {
    const answer = await fetch(path);
    if (!answer.ok) throw new Error(`${path} did not load (${answer.status})`);
    const reader = answer.body.getReader();
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      pieces.push(next.value);
      count(next.value.length);
    }
    return new Blob(pieces, { type: TYPES[path.split(".").pop()] });
  } catch (error) {
    if (wait > 9000) throw error;
    for (const piece of pieces) count(-piece.length);
    await new Promise((done) => setTimeout(done, wait));
    return read(path, count, 3 * wait);
  }
}

// Decodes a picture off the main thread. A browser that cannot do it that way loads the file as a plain picture.
async function decode(path, blob) {
  try {
    return await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  } catch {
    const image = new Image();
    image.src = path;
    await image.decode();
    return image;
  }
}

// The files this device wants: of a picture that comes in two sizes, one.
const wanted = (files) => Object.keys(files).filter((path) => {
  const half = path.includes("_half."), other = half ? path.replace("_half.", ".") : path.replace(".", "_half.");
  return !(other in files) || half === SMALL;
});

async function everything() {
  const studio = JSON.parse(await (await read("studio.json")).text()), paths = wanted(studio.files);
  const total = paths.reduce((sum, path) => sum + studio.files[path], 0), bitmaps = {}, data = {};
  let got = 0;
  const count = (bytes) => showLoading(Math.min(1, (got += bytes) / total) * SHARE);
  await Promise.all(paths.map(async (path) => {
    const blob = await read(path, count);
    if (path.startsWith("img/")) bitmaps[path.match(/([^/]+?)(_half)?\.\w+$/)[1]] = await decode(path, blob);
    else data[path] = await blob.arrayBuffer();
  }));
  return { studio, bitmaps, data };
}

// { studio, bitmaps, data }: studio.json as it is, the pictures by their names without folder and size, such as
// bitmaps.skin_color, and every other file by its path as an ArrayBuffer.
export const files = everything();
// main.js deals with a failure when it gets here; until then the browser need not complain.
files.catch(() => {});
