// The piercings: a gold ring through each nipple with a jingle bell on it. Each ring is a pendulum, and each bell has a
// loose pellet inside that rings it when it hits the wall.
import * as THREE from "../vendor/three/build/three.module.js";
import { sensor } from "./input.js";
import { drive } from "./physics.js";

const GRAVITY = 9.81, STEP_HZ = 240, MAX_FORCE = 60;
// All in metres: the ring's radius and wire, the bell's radius, and from the piercing to the middle of the bell.
const RING = 0.0150, WIRE = 0.0016, BELL = 0.0092, REACH = 2 * RING + BELL + 0.0004;
// The ring goes through the nipple this far from its middle, halfway up its side.
const PIERCED_AT = 0.0064;
// How close the ring may lie to the chest and to the line through the nipple, as the cosine of the angle between.
const OFF_CHEST = 0.15, OFF_LINE = 0.72, DRAG = 2.6, SCRAPE = 0.12;
const PELLET_ROOM = 0.0050, PELLET_BOUNCE = 0.35, MIN_STRIKE = 0.16;
const GOLD = { color: 0xffbc44, metalness: 0.88, roughness: 0.22, envMapIntensity: 2.9 };
// Radius and height of the bell's outline as shares of its radius: a ball with a raised band round the middle.
const OUTLINE = [];
for (let i = 0; i <= 28; i++) {
  const a = Math.PI * (i / 28 - 0.5), band = Math.exp(-((Math.sin(a) / 0.09) ** 2));
  OUTLINE.push(new THREE.Vector2(Math.max(0, Math.cos(a)) * (1 + 0.075 * band), Math.sin(a)));
}

const hangers = [];
const point = new THREE.Vector3(), other = new THREE.Vector3(), force = new THREE.Vector3(), normal = new THREE.Vector3();
const across = new THREE.Vector3(), basis = new THREE.Matrix4(), up = new THREE.Vector3(), out = new THREE.Vector3();
let heard = () => {};

// fn(speed) is called when a bell rings, with how fast the pellet hit it in metres per second.
export function jingle(fn) {
  heard = fn;
}

// Two slots cut crosswise into the lower half of the ball, each ending in a round hole.
function slotted(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vBall;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvBall = position / ${BELL.toFixed(5)};`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vBall;")
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        float aa = fwidth(vBall.x) + fwidth(vBall.z) + 0.01;
        float slot = 1.0 - smoothstep(0.085, 0.085 + aa, min(abs(vBall.x), abs(vBall.z)));
        slot *= smoothstep(-0.26, -0.34, vBall.y);
        vec3 q = abs(vBall);
        float hole = min(length(vec2(q.x, vBall.y + 0.30)) + step(q.z, 0.5), length(vec2(q.z, vBall.y + 0.30)) + step(q.x, 0.5));
        slot = max(slot, 1.0 - smoothstep(0.17, 0.17 + aa, hole));
        diffuseColor.rgb *= 1.0 - 0.96 * slot;
        metalnessFactor *= 1.0 - slot;
        roughnessFactor = mix(roughnessFactor, 1.0, slot);`);
  };
  return material;
}

// The vertex of a nipple nearest to a point of its chart.
function vertexAt(mesh, u, v) {
  const { uv } = mesh.geometry.attributes;
  let best = 0, least = Infinity;
  for (let i = 0; i < uv.count; i++) {
    const d = (uv.getX(i) - u) ** 2 + (uv.getY(i) - v) ** 2;
    if (d < least) [best, least] = [i, d];
  }
  return best;
}

export function trinkets(model) {
  const group = new THREE.Group(), gold = new THREE.MeshStandardMaterial(GOLD);
  // the ring's middle is at the piercing's end of it, so it turns about the nipple
  const ring = new THREE.TorusGeometry(RING, WIRE, 12, 48).translate(0, -RING, 0);
  const ball = new THREE.LatheGeometry(OUTLINE, 32).scale(BELL, BELL, BELL);
  for (const name of ["nipple_L", "nipple_R"]) {
    const mesh = model.getObjectByName(name);
    const hoop = new THREE.Mesh(ring, gold), bell = new THREE.Mesh(ball, slotted(gold.clone()));
    for (const part of [hoop, bell]) {
      part.castShadow = part.receiveShadow = true;
      part.frustumCulled = false;
      part.userData.kind = "gold";
      group.add(part);
    }
    hangers.push({ mesh, hoop, bell, ends: [vertexAt(mesh, -PIERCED_AT, 0), vertexAt(mesh, PIERCED_AT, 0)],
                   top: vertexAt(mesh, 0, 0.014), foot: vertexAt(mesh, 0, -0.014), pivot: new THREE.Vector3(), was: new THREE.Vector3(),
                   speed: new THREE.Vector3(), line: new THREE.Vector3(1, 0, 0), out: new THREE.Vector3(0, 0, 1),
                   hang: new THREE.Vector3(0, -1, 0), rate: new THREE.Vector3(), pellet: new THREE.Vector3(),
                   roll: new THREE.Vector3(), quiet: 0 });
  }
  swing(0);
  return group;
}

// Where the piercing is now, the line through it and the way out of the chest, from the posed skin.
function anchor(h) {
  const { mesh, ends, pivot, line } = h, at = (i, v) => mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
  at(ends[0], point);
  at(ends[1], other);
  pivot.addVectors(point, other).multiplyScalar(0.5);
  line.subVectors(other, point).normalize();
  h.out.crossVectors(line, at(h.top, point).sub(at(h.foot, other))).normalize();
}

// Keeps the ring on its sphere and on the allowed side of a plane, and cancels only its speed into the plane.
function hold(h, plane, limit) {
  const { hang, rate } = h, dot = hang.dot(plane);
  if (dot >= limit) return;
  hang.addScaledVector(plane, -dot);
  if (hang.lengthSq() < 1e-10) hang.set(0, -1, 0);
  const radius = Math.sqrt(1 - limit * limit);
  hang.setLength(radius).addScaledVector(plane, limit);
  normal.copy(plane).addScaledVector(hang, -limit).divideScalar(radius);
  rate.addScaledVector(hang, -rate.dot(hang));
  const into = -rate.dot(normal);
  if (into > 0) rate.addScaledVector(normal, into).multiplyScalar(1 - SCRAPE);
}

export function swing(dt) {
  if (!hangers.length) return;
  hangers[0].mesh.skeleton.bones[0].updateWorldMatrix(true, true);
  for (const h of hangers) {
    anchor(h);
    // The corrected sensor reading already includes both gravity and the phone's own movement.
    if (sensor.good) force.copy(sensor.felt).negate();
    else force.copy(drive).setY(drive.y - GRAVITY);
    const pull = other.copy(force);
    if (dt > 0) {
      point.subVectors(h.pivot, h.was).divideScalar(dt);
      force.addScaledVector(h.speed, 1 / dt).addScaledVector(point, -1 / dt).clampLength(0, MAX_FORCE);
      h.speed.copy(point);
    }
    h.was.copy(h.pivot);
    const steps = Math.max(1, Math.ceil(dt * STEP_HZ)), t = dt / steps;
    let strike = 0;
    for (let i = 0; i < steps; i++) {
      h.rate.addScaledVector(force, t / REACH).multiplyScalar(1 - DRAG * t);
      h.rate.addScaledVector(h.hang, -h.rate.dot(h.hang));
      h.hang.addScaledVector(h.rate, t).normalize();
      hold(h, h.out, OFF_CHEST);
      hold(h, across.copy(h.line), -OFF_LINE);
      hold(h, across.negate(), -OFF_LINE);
      strike = Math.max(strike, rattle(h, pull, t));
    }
    h.quiet += dt;
    if (strike > MIN_STRIKE) heard(strike);
    place(h);
  }
}

// Moves the pellet inside the bell and returns how hard it hit the wall. pellet is where it is from the bell's middle,
// roll its speed.
function rattle(h, pull, t) {
  if (!t) return 0;
  across.copy(h.speed).addScaledVector(h.rate, REACH);
  h.roll.addScaledVector(pull, t);
  h.pellet.addScaledVector(h.roll, t).addScaledVector(across, -t);
  if (h.pellet.length() < PELLET_ROOM) return 0;
  up.copy(h.pellet).normalize();
  h.pellet.copy(up).multiplyScalar(PELLET_ROOM);
  const hit = h.roll.dot(up) - across.dot(up);
  if (hit <= 0) return 0;
  h.roll.addScaledVector(up, -(1 + PELLET_BOUNCE) * hit);
  // it is dragged along by the wall it rolls on
  h.roll.lerp(across, 0.08);
  return hit;
}

function place(h) {
  up.copy(h.hang).negate();
  across.copy(h.line).addScaledVector(up, -h.line.dot(up)).normalize();
  out.crossVectors(across, up);
  h.hoop.quaternion.setFromRotationMatrix(basis.makeBasis(across, up, out));
  h.hoop.position.copy(h.pivot);
  h.bell.quaternion.copy(h.hoop.quaternion);
  h.bell.position.copy(h.pivot).addScaledVector(h.hang, REACH);
}
