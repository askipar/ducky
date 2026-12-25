// Finds what a ray from the eye meets on him. Every mesh is thinned once to a point every few millimetres; a ray takes the
// nearest of them to the eye that it passes, where they are now, not where they were at rest.

import * as THREE from "../vendor/three/build/three.module.js";
import { bends, moveStill, shareAt } from "./poses.js";

// How far apart the points are, how near a ray has to pass, and how far skin may be from its place, metres. The box that he
// fits in, a corner of it and its size, metres.
const APART = 0.009, TOUCH = 0.014, STRAY = 0.22, CORNER = [-0.6, -1.0, -0.4], SIZE = [1.2, 1.8, 0.9];

const still = new THREE.Vector3();

// The numbers of a vertex attribute as plain floats, however the model file keeps them.
export function plain(attribute) {
  const { array, itemSize, count } = attribute;
  if (array instanceof Float32Array && array.length === itemSize * count) return array;
  const out = new Float32Array(itemSize * count);
  for (let v = 0; v < count; v++) for (let c = 0; c < itemSize; c++) out[v * itemSize + c] = attribute.getComponent(v, c);
  return out;
}

export class Picker {
  constructor(meshes) {
    // which mesh last had a point in each little cube of the box
    const [wide, high, deep] = SIZE.map((size) => Math.ceil(size / APART)), taken = new Uint8Array(wide * high * deep);
    this.coats = meshes.map((mesh, m) => {
      const { position, skinIndex, skinWeight } = mesh.geometry.attributes, all = plain(position), kept = [];
      for (let v = 0, j = 0; j < all.length; v++, j += 3) {
        const x = Math.floor((all[j] - CORNER[0]) / APART), y = Math.floor((all[j + 1] - CORNER[1]) / APART), z = Math.floor((all[j + 2] - CORNER[2]) / APART);
        const cube = (x * high + y) * deep + z;
        if (x < 0 || y < 0 || z < 0 || x >= wide || y >= high || z >= deep || taken[cube] === m + 1) continue;
        taken[cube] = m + 1;
        kept.push(v);
      }
      const place = new Float32Array(3 * kept.length), joints = new Uint16Array(4 * kept.length), shares = new Float32Array(4 * kept.length);
      kept.forEach((v, i) => {
        for (let c = 0; c < 3; c++) place[3 * i + c] = all[3 * v + c];
        for (let k = 0; k < 4; k++) {
          joints[4 * i + k] = skinIndex.getComponent(v, k);
          shares[4 * i + k] = skinWeight.getComponent(v, k);
        }
      });
      return { mesh, kept, place, joints, shares };
    });
  }

  // The vertex of a mesh nearest to a place, at rest.
  nearest(mesh, { x, y, z }) {
    const { kept, place } = this.coats.find((coat) => coat.mesh === mesh);
    let nearest = Infinity, v = 0;
    for (let i = 0, j = 0; i < kept.length; i++, j += 3) {
      const far = (place[j] - x) ** 2 + (place[j + 1] - y) ** 2 + (place[j + 2] - z) ** 2;
      if (far < nearest) [nearest, v] = [far, kept[i]];
    }
    return v;
  }

  // The same among all of them, as { mesh, v }.
  closest({ x, y, z }) {
    let nearest = Infinity, best = null;
    for (const { mesh, kept, place } of this.coats) {
      for (let i = 0, j = 0; i < kept.length; i++, j += 3) {
        const far = (place[j] - x) ** 2 + (place[j + 1] - y) ** 2 + (place[j + 2] - z) ** 2;
        if (far < nearest) [nearest, best] = [far, { mesh, v: kept[i] }];
      }
    }
    return best;
  }

  // Where a vertex is now, by the bones themselves: they may have moved since the last picture.
  now(mesh, v, out) {
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes, { bones, boneInverses } = mesh.skeleton;
    const x = position.getX(v), y = position.getY(v), z = position.getZ(v);
    out.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const share = skinWeight.getComponent(v, k), joint = skinIndex.getComponent(v, k);
      if (share === 0) continue;
      if (joint === 0 && bends.uBends.value) {
        const [hips, chest] = shareAt(y);
        moveStill(x, y, z, hips, chest, still);
      } else {
        bones[joint].updateWorldMatrix(true, false);
        still.set(x, y, z).applyMatrix4(boneInverses[joint]).applyMatrix4(bones[joint].matrixWorld);
      }
      out.addScaledVector(still, share);
    }
    return out;
  }

  // { mesh, v, along }: the vertex it meets and how far that is from the eye, or null.
  under({ origin: { x: ox, y: oy, z: oz }, direction: { x: dx, y: dy, z: dz } }) {
    let best = null, nearest = Infinity;
    const posed = bends.uBends.value;
    for (const { mesh, kept, place, joints, shares } of this.coats) {
      const { boneMatrices } = mesh.skeleton;
      for (let i = 0; i < kept.length; i++) {
        const x = place[3 * i], y = place[3 * i + 1], z = place[3 * i + 2], px = x - ox, py = y - oy, pz = z - oz;
        const down = px * dx + py * dy + pz * dz;
        if (px * px + py * py + pz * pz - down * down > STRAY * STRAY) continue;
        let qx = -ox, qy = -oy, qz = -oz;
        for (let k = 4 * i; k < 4 * i + 4; k++) {
          const share = shares[k], m = 16 * joints[k];
          if (share === 0) continue;
          if (posed && m === 0) {
            const [hips, chest] = shareAt(y);
            moveStill(x, y, z, hips, chest, still);
            qx += share * still.x;
            qy += share * still.y;
            qz += share * still.z;
            continue;
          }
          qx += share * (boneMatrices[m] * x + boneMatrices[m + 4] * y + boneMatrices[m + 8] * z + boneMatrices[m + 12]);
          qy += share * (boneMatrices[m + 1] * x + boneMatrices[m + 5] * y + boneMatrices[m + 9] * z + boneMatrices[m + 13]);
          qz += share * (boneMatrices[m + 2] * x + boneMatrices[m + 6] * y + boneMatrices[m + 10] * z + boneMatrices[m + 14]);
        }
        const along = qx * dx + qy * dy + qz * dz;
        if (along < nearest && qx * qx + qy * qy + qz * qz - along * along < TOUCH * TOUCH) [best, nearest] = [{ mesh, v: kept[i], along }, along];
      }
    }
    return best;
  }
}
