// The studio's light as shaders work it out: the softboxes, what they and the room send off a glossy surface.
// Every material takes this code and these uniforms from here, and so may the hair.
//
// The softboxes are studio.json's, always LAMPS of them, in its order: key, fill, rim_left, rim_right. Light is counted as
// what a white matt surface sends back, in the units of studio.py, like the baked light.
import * as THREE from "../vendor/three/build/three.module.js";

export const LAMPS = 4;
const each = () => ({ value: Array.from({ length: LAMPS }, () => new THREE.Vector3()) });

// For each softbox: its middle; half its width and half its height; the way back from what it faces, as long as its area;
// and how bright it is. uProbe is the room without the softboxes, blurred more from level to level.
export const lamps = {
  uLampAt: each(), uLampWide: each(), uLampTall: each(), uLampFace: each(), uLampGlow: each(), uProbe: { value: null },
};

// Sets the softboxes from studio.json.
export function setLamps({ lights }) {
  const up = new THREE.Vector3(0, 1, 0), to = new THREE.Vector3();
  Object.values(lights).slice(0, LAMPS).forEach((lamp, i) => {
    const [width, height] = lamp.size, area = width * height;
    const at = lamps.uLampAt.value[i].fromArray(lamp.at), face = lamps.uLampFace.value[i];
    face.subVectors(at, to.fromArray(lamp.to)).normalize();
    const wide = lamps.uLampWide.value[i].crossVectors(up, face).normalize();
    lamps.uLampTall.value[i].crossVectors(face, wide).multiplyScalar(height / 2);
    wide.multiplyScalar(width / 2);
    face.multiplyScalar(area);
    // Blender's watts leave a flat lamp by the cosine law
    lamps.uLampGlow.value[i].fromArray(lamp.color).multiplyScalar(lamp.watts / (Math.PI * area));
  });
}

// The probe's picture, from model/mooboink/look.py: the six sides of a cube in a row, blurrier rows below at half the
// size each, light as a logarithm between LOW and HIGH stops. The last row is what a matt surface gathers.
const PROBE_SIZE = 128, ROUGHNESSES = [0.05, 0.2, 0.36, 0.56, 0.85], LOW = -9, HIGH = 3;

export async function hangProbe({ image }) {
  // all cut at once: the page lets the picture go when the graphics card has it
  const rows = await Promise.all([...ROUGHNESSES, 0].map((_, k) => {
    const size = PROBE_SIZE >> k, y = 2 * (PROBE_SIZE - size);
    return Promise.all([0, 1, 2, 3, 4, 5].map((i) => createImageBitmap(image, i * size, y, size, size)));
  }));
  const cube = new THREE.CubeTexture(rows[0]);
  cube.mipmaps = rows.slice(1).map((row) => ({ image: row }));
  Object.assign(cube, { flipY: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, needsUpdate: true });
  lamps.uProbe.value = cube;
}

const steps = ROUGHNESSES.slice(1).map((r, i) => `clamp((rough - ${ROUGHNESSES[i]}) / ${(r - ROUGHNESSES[i]).toFixed(3)}, 0.0, 1.0)`);

// lampFlow serves any shader; the rest needs the room's picture and is for fragment shaders.
export const LAMP_CODE = `
#define LAMPS ${LAMPS}
uniform vec3 uLampAt[LAMPS], uLampWide[LAMPS], uLampTall[LAMPS], uLampFace[LAMPS], uLampGlow[LAMPS];

// The light of lamp i at a place, as a vector toward the lamp: its dot product with a normal, times uLampGlow[i], is what
// a white matt surface there sends back.
vec3 lampFlow(int i, vec3 at) {
  vec3 way = uLampAt[i] - at;
  float far2 = dot(way, way), area = length(uLampFace[i]);
  return way * max(dot(way, uLampFace[i]), 0.0) / (far2 * (3.14159 * far2 + area));
}
`;

export const GLOSS_CODE = `
uniform samplerCube uProbe;

vec3 probeLight(vec3 way, float level) {
  return exp2(textureLod(uProbe, way, level).rgb * ${(HIGH - LOW).toFixed(1)} + ${LOW.toFixed(1)});
}
// What a white matt surface facing n has from the room alone, nothing in the way.
vec3 roomGlow(vec3 n) { return probeLight(n, ${ROUGHNESSES.length}.0); }
// The room as a surface of that roughness mirrors it along r.
vec3 roomSeen(vec3 r, float rough) { return probeLight(r, ${steps.join(" + ")}); }
// How much of that a surface sends on: f0 * x + y (Karis's fit).
vec2 roomShare(float rough, float nv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  return vec2(-1.04, 1.04) * (min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y) + r.zw;
}

// One side of a many-cornered light, seen from the middle of a sphere, for the sum that gives how much of a cosine
// lobe it fills (Heitz and others 2016, with three.js's fit of the angle).
vec3 side(vec3 a, vec3 b) {
  float x = dot(a, b), y = abs(x);
  float angle = (0.8543985 + (0.4965155 + 0.0145206 * y) * y) / (3.4175940 + (4.1616724 + y) * y);
  return cross(a, b) * (x > 0.0 ? angle : 0.5 * inversesqrt(max(1.0 - x * x, 1e-7)) - angle);
}
float gathered(vec3 sum, vec3 n) {
  float l = length(sum);
  return max((l * l + dot(sum, n)) / (l + 1.0), 0.0);
}
vec3 pressed(vec3 h, vec3 n, float press) { return normalize(h - n * (dot(h, n) * press)); }
float fresnel(float f0, float vh) {
  float edge = 1.0 - vh, edge2 = edge * edge;
  return f0 + (1.0 - f0) * edge2 * edge2 * edge;
}
vec3 fresnel(vec3 f0, float vh) {
  float edge = 1.0 - vh, edge2 = edge * edge;
  return f0 + (1.0 - f0) * edge2 * edge2 * edge;
}

// What lamp i sends to the camera off a surface of roughness alpha (squared) and mirror strength f0. The spread of a rough
// mirror around n is a cosine lobe pressed flat, so the lamp's corners, taken half way to the camera and pressed back,
// give its share without adding up its face. The tall lamps at the back need their long sides in two pieces, because half
// way vectors bend there. Within 5 percent of the sum for the front lamps and 15 for those at the back.
vec3 lampShine(int i, vec3 at, vec3 n, vec3 v, float alpha, vec3 f0) {
  vec3 way = uLampAt[i] - at, wide = uLampWide[i], tall = uLampTall[i], l = normalize(way), h = normalize(l + v);
  float nl = dot(n, l), nv = max(dot(n, v), 0.02), nh = max(dot(n, h), 0.05), vh = clamp(dot(v, h), 0.0, 1.0);
  if (nl <= 0.0 || dot(way, uLampFace[i]) <= 0.0) return vec3(0.0);
  float press = 1.0 - alpha;
  vec3 a = pressed(normalize(way - wide - tall) + v, n, press), b = pressed(normalize(way - wide + tall) + v, n, press);
  vec3 c = pressed(normalize(way + wide + tall) + v, n, press), d = pressed(normalize(way + wide - tall) + v, n, press);
  // once round the lamp, in the order that makes the sum point toward it
  vec3 sum = side(a, d) + side(c, b);
  if (i > 1) {
    vec3 e = pressed(normalize(way - wide) + v, n, press), f = pressed(normalize(way + wide) + v, n, press);
    sum += side(d, f) + side(f, c) + side(b, e) + side(e, a);
  } else {
    sum += side(d, c) + side(b, a);
  }
  float a2 = alpha * alpha;
  float seen = 2.0 * nl / (nv * sqrt(a2 + (1.0 - a2) * nl * nl) + nl * sqrt(a2 + (1.0 - a2) * nv * nv));
  return uLampGlow[i] * fresnel(f0, vh) * (gathered(sum, n) * seen * vh / nh);
}

// The same much cheaper, the lamp taken for a ball of light that makes the highlight a little wider. As good as the other
// for the front lamps on rough things (alpha from 0.2, such as skin); a blur of the lamp's shape on smoother ones.
vec3 ballShine(int i, vec3 at, vec3 n, vec3 v, float alpha, vec3 f0) {
  vec3 way = uLampAt[i] - at;
  float far2 = dot(way, way), size = max(dot(way, uLampFace[i]), 0.0) / (far2 * sqrt(far2));
  vec3 l = way * inversesqrt(far2), h = normalize(l + v);
  float nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 0.02), nh = max(dot(n, h), 0.0), vh = clamp(dot(v, h), 0.0, 1.0);
  float a2 = alpha * alpha + 0.08 * size, d = nh * nh * (a2 - 1.0) + 1.0;
  float seen = nl * sqrt(a2 + (1.0 - a2) * nv * nv) + nv * sqrt(a2 + (1.0 - a2) * nl * nl);
  return uLampGlow[i] * fresnel(f0, vh) * (size * a2 * nl / (6.28318 * d * d * max(seen, 1e-4)));
}
`;
