// What shows when the hat comes off: white hair that a hat has pressed flat, strands of it that stick to his forehead, a few
// that stand up in the wind, and the lining of the hat. The model has none of that, because it was made with the hat on.
//
//   const bare = new Bare(parts, share)   share: how many of the strands, 0 to 1
//     bare.show(open)               whether the hat lets one see any of it
//     bare.blow(dt, t, gust, way)   once a picture: how hard it blows about his head, 0 to 1, and which way, x to his left
//     bare.away()                   takes it all away again
import * as THREE from "../../../vendor/three/build/three.module.js";
import { toyMaterial } from "../../look.js";

const { abs, cos, exp, max, min, sin, sqrt, PI } = Math, TAU = 2 * PI, vector = () => new THREE.Vector3();
const ease = (low, high, x) => {
  const t = min(1, max(0, (x - low) / (high - low)));
  return t * t * (3 - 2 * t);
};
// chance that comes out the same every time
const dice = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

// His skull from where the hair starts to the crown: at a height, half its width and how far forward it comes, metres. From
// front to back it is LONGER times as long as wide.
const SKULL = [[0.425, 0.083, 0.166], [0.440, 0.080, 0.160], [0.450, 0.077, 0.156], [0.460, 0.073, 0.150], [0.470, 0.065, 0.141], [0.480, 0.058, 0.130], [0.488, 0.044, 0.110], [0.4918, 0, 0.056]], LONGER = 1.2;
const CROWN = SKULL.at(-1)[0], ROUND = 2.1, COLUMNS = 190, ROWS = 12;

function skull(angle, y, out) {
  let k = 1;
  while (k < SKULL.length - 1 && SKULL[k][0] < y) k++;
  const [low, high] = [SKULL[k - 1], SKULL[k]], u = min(1, max(0, (y - low[0]) / (high[0] - low[0])));
  // round at the top, not pointed
  const share = k === SKULL.length - 1 ? 1 - sqrt(1 - u) : u, wide = low[1] + (high[1] - low[1]) * share, ahead = low[2] + (high[2] - low[2]) * share;
  return out.set(wide * sin(angle), y, ahead - LONGER * wide * (1 - cos(angle)));
}

// Where the hair starts: higher at the temples, down in front of his ears.
const hairline = (angle) => 0.439 + 0.010 * ease(0.25, 0.65, abs(angle)) - 0.022 * ease(0.8, 1.25, abs(angle));
const outward = (at, out) => out.set(at.x, 1.3 * (at.y - 0.40), at.z - 0.060).normalize();

// Combed back from the forehead to the crown, in strands: each column of the mesh is one.
function hair() {
  const chance = dice(7), at = [], color = [], faces = [], place = vector(), out = vector();
  let lift = 0, shade = 0.7, cut = 0;
  for (let i = 0; i <= COLUMNS; i++) {
    const angle = (2 * i / COLUMNS - 1) * ROUND;
    lift += (chance() - lift) * 0.75;
    shade += (0.30 + 0.70 * chance() - shade) * 0.7;
    cut += (chance() - 0.5 - cut) * 0.35;
    const from = hairline(angle) + 0.016 * cut + 0.004 * (chance() - 0.5) + 0.0035 * sin(19 * angle);
    for (let j = 0; j <= ROWS; j++) {
      const t = j / ROWS, y = from + (CROWN - from) * sin(t * PI / 2);
      // the fringe falls to the sides
      skull(angle + 0.20 * (1 - t) ** 3 * sin(2.1 * angle + 0.7) + 0.10 * t * sin(5 * angle), y, place);
      place.addScaledVector(outward(place, out), 0.0075 * ease(0, 0.16, t) * (0.72 + 0.42 * lift) - 0.0012);
      at.push(place.x, place.y, place.z);
      const grey = shade * (0.78 + 0.22 * ease(0, 0.25, t));
      color.push(grey, 0.985 * grey, 0.95 * grey);
      if (i === COLUMNS || j === ROWS) continue;
      const a = i * (ROWS + 1) + j, b = a + ROWS + 1;
      faces.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return shape(at, color, faces);
}

// The inside of the hat, seen from below: a dome from the middle of its brim up, which lies lower at the back.
const LINING = { wide: 0.088, long: 0.109, high: 0.102, y: 0.4465, z: 0.0585, slope: 0.13, over: 0.024 };
function lining() {
  const { wide, long, high, y, z, slope, over } = LINING, round = 40, up = 10, at = [], color = [], faces = [];
  for (let j = 0; j <= up; j++) {
    const t = j / up, flat = cos(t * PI / 2), rise = sin(t * PI / 2);
    for (let i = 0; i <= round; i++) {
      const angle = TAU * i / round, ahead = long * flat * cos(angle), light = 0.14 + 0.86 * (1 - rise) ** 1.6;
      at.push(over * rise + wide * flat * sin(angle), y + slope * ahead + high * rise, z + ahead);
      color.push(light, light, light);
      if (i === round || j === up) continue;
      const a = j * (round + 1) + i, b = a + round + 1;
      faces.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return shape(at, color, faces);
}

function shape(at, color, faces) {
  const made = new THREE.BufferGeometry();
  made.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  made.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  made.setIndex(faces);
  made.computeVertexNormals();
  return made;
}

// A strand runs along y and curls over to z; it is flat, and seen from both sides. So many stand up, and so many lie along the
// edge of it all, down onto his forehead; how long one is as it is made, and by how much it curls.
const STAND = 44, LIE = 170, LONG = 0.046, CURLS = 0.022, JOINTS = 7;
function strand() {
  const at = [], color = [], faces = [];
  for (const side of [1, -1]) {
    const first = at.length / 3;
    for (let k = 0; k <= JOINTS; k++) {
      const u = k / JOINTS, half = 0.0010 * (1 - u) ** 0.6, light = 0.62 + 0.38 * u;
      for (const s of [-1, 1]) {
        at.push(s * half, LONG * u, CURLS * u * u + side * 0.0001);
        color.push(light, 0.985 * light, 0.95 * light);
      }
      if (k === JOINTS) continue;
      const a = first + 2 * k;
      faces.push(...(side > 0 ? [a, a + 1, a + 2, a + 1, a + 3, a + 2] : [a, a + 2, a + 1, a + 1, a + 2, a + 3]));
    }
  }
  return shape(at, color, faces);
}

export class Bare {
  constructor({ body, hat }, share = 1) {
    const chance = dice(3), stand = Math.round(STAND * share), lie = Math.round(LIE * share);
    this.hair = this.hang(new THREE.Mesh(hair()), body, "head", { tint: [0.47, 0.46, 0.435], rough: 0.6 });
    this.lining = this.hang(new THREE.Mesh(lining()), hat, "hat", { tint: [0.115, 0.011, 0.009], rough: 0.9 });
    this.strands = this.hang(new THREE.InstancedMesh(strand(), undefined, stand + lie), body, "head", { tint: [0.56, 0.55, 0.52], rough: 0.55 });
    this.roots = Array.from({ length: stand + lie }, (_, i) => {
      const angle = (2 * chance() - 1) * (i < stand ? 1.5 : 1.8), edge = hairline(angle), at = vector(), out = vector(), own = 20 * chance();
      if (i < stand) {
        skull(angle, min(edge + 0.006 + (CROWN - 0.004 - edge) * sqrt(chance()), CROWN - 0.001), at);
        at.addScaledVector(outward(at, out), 0.004);
        // pressed flat it lies toward the crown
        return { at, out, own, along: vector().set(-at.x, 0.030, 0.050 - at.z).normalize(), over: vector().set(sin(TAU * own), 0, cos(TAU * own)), wide: 0.9, long: 0.5 + 0.7 * chance(), curls: 0.5 + 0.7 * chance(), gives: 1 };
      }
      // from behind the edge over it and down, a little to the side, close to the skin
      skull(angle, edge + 0.005 + 0.013 * chance(), at);
      at.addScaledVector(outward(at, out), 0.0066);
      const bend = 0.0035, tip = skull(angle + 0.10 * sin(2.1 * angle + 0.7) + 0.16 * (chance() - 0.5), edge - 0.002 - 0.013 * chance() ** 1.6, vector());
      const along = tip.addScaledVector(outward(tip, vector()), 0.0012).sub(at).addScaledVector(out, bend), long = along.length();
      return { at, out, own, along: along.divideScalar(long), over: out.clone().negate(), wide: 1.0 + 0.9 * chance(), long: long / LONG, curls: bend / CURLS, gives: 0.16 };
    });
    Object.assign(this, { stands: 0, way: vector() });
    this.show(false);
  }

  show(open) {
    this.hair.visible = this.lining.visible = this.strands.visible = open;
  }

  // A thing that is given where it is at rest goes with a bone.
  hang(mesh, { skeleton }, name, look) {
    const k = skeleton.bones.findIndex((bone) => bone.name === name);
    toyMaterial(mesh, "glossy", look);
    mesh.frustumCulled = mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(skeleton.boneInverses[k]);
    skeleton.bones[k].add(mesh);
    return mesh;
  }

  blow(dt, t, gust, way) {
    this.stands += (gust - this.stands) * (1 - exp(-dt / (gust > this.stands ? 0.10 : 0.7)));
    this.way.lerp(way, 1 - exp(-8 * dt));
    if (!this.strands.visible) return;
    this.roots.forEach((one, i) => {
      const { stands } = this, { at, out, own, gives } = one, sways = stands * (0.24 * sin(TAU * 8.5 * t + own) + 0.16 * sin(TAU * 5.1 * t + 2 * own));
      // blown about it stands up and leans with the wind
      along.copy(one.along).lerp(up.copy(out).addScaledVector(this.way, 0.9 + sways).addScaledVector(Y, 0.25), min(1, 1.3 * stands) * (gives + (1 - gives) * max(0, sways))).normalize();
      over.copy(one.over).addScaledVector(this.way, 1.5 * stands * gives);
      over.addScaledVector(along, -over.dot(along)).normalize();
      matrix.makeBasis(side.crossVectors(along, over), along, over).scale(scale.set(one.wide, one.long, one.curls)).setPosition(at);
      this.strands.setMatrixAt(i, matrix);
    });
    this.strands.instanceMatrix.needsUpdate = true;
  }

  away() {
    for (const mesh of [this.hair, this.lining, this.strands]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.strands.dispose();
  }
}
const along = vector(), over = vector(), up = vector(), side = vector(), scale = vector(), Y = new THREE.Vector3(0, 1, 0), matrix = new THREE.Matrix4();
