// His shape as falling snow meets it: for every centimetre of him, seen from the front, how far his front and his back are. It is
// taken from his meshes as he stands at rest.
//
//   const him = shapeOf([meshes])
//   him.front(x, y), him.back(x, y)   z of his front and back there; beside him both are -Infinity and Infinity
//   him.has(x, y, z)                  true inside him
//   him.shelf(x, y)                   how much his front faces up there: 0 a wall, 1 a table
import { plain } from "../../pick.js";

const CELL = 0.01, LEFT = -0.62, LOW = -0.98, WIDE = 124, TALL = 170;
// The beard is hair, not mesh: an egg in front of his chest, [x, y, z] and its half sizes. It gets a back that is inside him.
const BEARD = { at: [0, 0.165, 0.10], half: [0.105, 0.165, 0.12] };

export function shapeOf(meshes) {
  const near = new Float32Array(WIDE * TALL).fill(-Infinity), far = new Float32Array(WIDE * TALL).fill(Infinity);
  const cell = (x, y) => {
    const a = Math.floor((x - LEFT) / CELL), b = Math.floor((y - LOW) / CELL);
    return a < 0 || b < 0 || a >= WIDE || b >= TALL ? -1 : a + WIDE * b;
  };
  for (const mesh of meshes) {
    if (!mesh) continue;
    const at = plain(mesh.geometry.attributes.position);
    for (let j = 0; j < at.length; j += 3) {
      const i = cell(at[j], at[j + 1]);
      if (i < 0) continue;
      near[i] = Math.max(near[i], at[j + 2]);
      far[i] = Math.min(far[i], at[j + 2]);
    }
  }
  fill(near, far);
  for (let i = 0; i < near.length; i++) {
    const x = (LEFT + (i % WIDE + 0.5) * CELL - BEARD.at[0]) / BEARD.half[0], y = (LOW + (Math.floor(i / WIDE) + 0.5) * CELL - BEARD.at[1]) / BEARD.half[1];
    const in2 = 1 - x * x - y * y;
    if (in2 <= 0) continue;
    near[i] = Math.max(near[i], BEARD.at[2] + BEARD.half[2] * Math.sqrt(in2));
    far[i] = Math.min(far[i], BEARD.at[2]);
  }
  const front = (x, y) => near[cell(x, y)] ?? -Infinity, back = (x, y) => far[cell(x, y)] ?? Infinity;
  return {
    front, back,
    has: (x, y, z) => { const i = cell(x, y); return i >= 0 && z < near[i] && z > far[i]; },
    shelf(x, y) {
      const above = front(x, y + 1.5 * CELL), below = front(x, y - 1.5 * CELL);
      // over his outline there is nothing: that is a top
      if (above === -Infinity) return 1;
      const slope = (below - above) / (3 * CELL);
      return slope <= 0 ? 0 : slope / Math.sqrt(1 + slope * slope);
    },
  };
}

// Centimetres that no point of a mesh fell into take after those beside them, if there are some on most sides.
function fill(near, far) {
  for (let round = 0; round < 3; round++) {
    const was = near.slice(), wasFar = far.slice();
    for (let i = WIDE + 1; i < near.length - WIDE - 1; i++) {
      if (was[i] > -Infinity) continue;
      const some = [i - 1, i + 1, i - WIDE, i + WIDE].filter((k) => was[k] > -Infinity);
      if (some.length < 3 - (round === 0)) continue;
      near[i] = some.reduce((sum, k) => sum + was[k], 0) / some.length;
      far[i] = some.reduce((sum, k) => sum + wasFar[k], 0) / some.length;
    }
  }
}
