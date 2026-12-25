// The leaf blower itself: the mesh and the three pictures that model/toys/blower.py makes, and what they are made of. It is
// lit like him by the studio's lamps and the room. In its own space x runs forward along the tube, y is up, z to its right.
//
//   const machine = await buildMachine(level)
//     { whole, body, fan, trigger, mouth, exhaust, tank, pull(far), fuel(up, height), blur(share), away() }
import * as THREE from "../../../vendor/three/build/three.module.js";
import { knows } from "../../extras.js";
import { GLOSS_CODE, LAMP_CODE, lamps } from "../../lamps.js";
import { toyMaterial } from "../../look.js";
import { PARTY_CODE, party } from "../../party.js";
import { throwsShade } from "../../shade.js";
import { house } from "../../stage.js";

const HOME = new URL("../../../toys/", import.meta.url);

// blower.bin is a line of JSON that says what is in it, then its arrays, deflated: whole numbers, a column at a time, each
// row as the difference from the one before, its sign in the lowest bit, the low bytes of a column first.
async function mesh() {
  const answer = await fetch(new URL("blower.bin", HOME));
  if (!answer.ok) throw new Error(`blower.bin did not load (${answer.status})`);
  const bytes = await answer.arrayBuffer(), long = new DataView(bytes).getUint32(0, true);
  const { vertices, corners, steps, ...head } = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, long)));
  const packed = new Blob([new Uint8Array(bytes, 4 + long)]).stream().pipeThrough(new DecompressionStream("deflate"));
  const planes = new Uint8Array(await new Response(packed).arrayBuffer());
  let at = 0;
  const next = (out, rows, step = 1) => {
    for (let k = 0, wide = out.length / rows; k < wide; k++, at += 2 * rows) {
      for (let i = 0, whole = 0; i < rows; i++) {
        const code = planes[at + i] | planes[at + rows + i] << 8;
        whole += code >>> 1 ^ -(code & 1);
        out[wide * i + k] = whole * step;
      }
    }
    return out;
  };
  return { ...head, position: next(new Float32Array(3 * vertices), vertices, steps.position), uv: next(new Float32Array(2 * vertices), vertices, steps.uv),
           tank: next(new Uint8Array(vertices), vertices), index: next(new Uint16Array(corners), corners) };
}

async function picture(name, colorSpace = THREE.NoColorSpace) {
  const map = await new THREE.TextureLoader().loadAsync(new URL(`blower_${name}.avif`, HOME).href);
  return Object.assign(map, { flipY: false, colorSpace, anisotropy: 8, needsUpdate: true });
}

// Fetched once. If it fails, the next time the toy is turned on tries again.
let files = null;
function fetched() {
  files ??= Promise.all([mesh(), picture("color", THREE.SRGBColorSpace), picture("normal"), picture("surface")]);
  files.catch(() => { files = null; });
  return files;
}

const VERTEX = `
${LAMP_CODE}
attribute float tank;
varying vec3 vAt, vFlow[LAMPS];
varying vec2 vUv, vPast;
varying float vTank;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.0);
  vAt = at.xyz;
  vUv = uv;
  vTank = tank;
  for (int i = 0; i < LAMPS; i++) vFlow[i] = lampFlow(i, vAt);
  // how much of the two lamps at the back gets past him: he is about as wide as this, up to his shoulders
  for (int i = 0; i < 2; i++) {
    vec2 way = normalize(uLampAt[i + 2].xz - vAt.xz);
    vPast[i] = max(smoothstep(0.16, 0.36, abs(way.x * vAt.z - way.y * vAt.x)), smoothstep(0.35, 0.60, vAt.y));
  }
  gl_Position = projectionMatrix * viewMatrix * at;
}`;

const FRAGMENT = `
${LAMP_CODE}
${GLOSS_CODE}
${PARTY_CODE}
uniform mat4 modelMatrix;
uniform sampler2D uColor, uNormal, uSurface;
uniform vec4 uFuel;
uniform float uBlur;
varying vec3 vAt, vFlow[LAMPS];
varying vec2 vUv, vPast;
varying float vTank;
void main() {
  vec3 v = normalize(cameraPosition - vAt), color = texture2D(uColor, vUv).rgb, surface = texture2D(uSurface, vUv).rgb;
  vec3 stored = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;
  // what turns too fast to be seen is smeared round its axis
  stored = mix(stored, vec3(0.0, 0.0, 0.9), uBlur * 0.8);
  color = mix(color, vec3(0.11, 0.105, 0.10), uBlur * 0.7);
  float whole = clamp(length(stored), 0.6, 1.0), rough = surface.r, metal = surface.g, open = surface.b;
  vec3 n = normalize(mat3(modelMatrix) * stored);
  // the fuel shows through the tank and stays level in it
  color = mix(color, color * vec3(0.80, 0.44, 0.17), 0.85 * vTank * smoothstep(0.004, -0.002, dot(vAt, uFuel.xyz) - uFuel.w));
  // where the bumps are too small for a pixel their normals average out shorter, and it is rougher instead
  float alpha = sqrt(clamp(rough * rough * rough * rough + 1.5 * (1.0 - whole) / whole, 0.0016, 1.0)), nv = max(dot(n, v), 0.02);
  rough = sqrt(alpha);
  vec3 f0 = mix(vec3(0.04), color, metal), soft = roomGlow(n) * open, shine = vec3(0.0);
  for (int i = 0; i < LAMPS; i++) {
    float gets = min(1.0, 1.5 * open) * (i < 2 ? 1.0 : vPast[i - 2]);
    soft += uLampGlow[i] * (gathered(vFlow[i], n) * gets);
    #ifdef PLAIN
    shine += ballShine(i, vAt, n, v, alpha, f0) * (gets * open);
    #else
    shine += lampShine(i, vAt, n, v, alpha, f0) * (gets * open);
    #endif
  }
  #ifdef PARTY
  for (int i = 0; i < BEAMS; i++) {
    vec3 way, light = beamLight(i, vAt, way);
    soft += light * (max(dot(n, way), 0.0) * open);
  }
  #endif
  vec2 far = roomShare(rough, nv);
  shine += roomSeen(reflect(-v, n), rough) * (f0 * far.x + far.y) * open;
  gl_FragColor = vec4(color * soft * (1.0 - metal) * (1.0 - f0 * far.x - far.y) + shine, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// How far the cord comes out at most, metres.
const CORD = 0.38, UP = new THREE.Vector3(0, 1, 0);

export async function buildMachine(level) {
  const [{ pieces, mouth, position, uv, tank, index }, color, normal, surface] = await fetched();
  const whole = new THREE.Group(), about = { ...lamps, ...house, ...party, uColor: { value: color }, uNormal: { value: normal }, uSurface: { value: surface }, uFuel: { value: new THREE.Vector4() } };
  const parts = {};
  for (const [name, { from, count, at }] of Object.entries(pieces)) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute("tank", new THREE.BufferAttribute(tank, 1));
    geometry.setIndex(new THREE.BufferAttribute(index.subarray(from, from + count), 1));
    const material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: level === 2 ? { PLAIN: "" } : {}, uniforms: { ...about, uBlur: { value: 0 } } });
    const part = parts[name] = new THREE.Mesh(geometry, material);
    part.position.fromArray(at);
    // the arrays are shared, so what is in them is more than what is seen
    part.frustumCulled = false;
    knows(part, material);
    whole.add(part);
  }
  throwsShade(parts.body);
  const { body, fan, trigger, handle } = parts, eye = handle.position.clone(), along = new THREE.Vector3(), turned = new THREE.Quaternion();
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0017, 0.0017, 1, 6).translate(0, 0.5, 0));
  toyMaterial(cord, "glossy", { tint: [0.42, 0.38, 0.30], rough: 0.8 });
  cord.position.copy(eye);
  cord.visible = false;
  whole.add(cord);
  return {
    whole, body, fan, trigger, mouth: new THREE.Vector3().fromArray(mouth), exhaust: new THREE.Vector3(0.122, -0.046, -0.071), tank: new THREE.Vector3(-0.13, -0.075, -0.014),
    // the cord, from 0 in its hole to 1 all the way out: straight up, however the machine is held
    pull(far) {
      along.copy(UP).applyQuaternion(turned.copy(whole.quaternion).invert());
      cord.visible = far > 0.02;
      cord.quaternion.setFromUnitVectors(UP, along);
      cord.scale.y = Math.max(0.001, far * CORD);
      handle.position.copy(eye).addScaledVector(along, far * CORD);
      handle.quaternion.copy(turned.identity()).slerp(cord.quaternion, Math.min(1, 6 * far));
    },
    // the fuel stands level at a height, in the page's space
    fuel: (up, height) => about.uFuel.value.set(up.x, up.y, up.z, height),
    blur: (share) => { fan.material.uniforms.uBlur.value = share; },
    // out of the graphics card with it; the pictures go back there when they are needed again
    away() {
      for (const { geometry, material } of [...Object.values(parts), cord]) {
        geometry.dispose();
        material.dispose();
      }
      for (const map of [color, normal, surface]) map.dispose();
    },
  };
}
