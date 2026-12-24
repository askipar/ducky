// Hair that was groomed on the model: every strand is a curve through a few points of its own. The fur follows the
// bones under its root; the beard hangs from the head and swings further the lower it hangs. The numbers come from
// fur.bin and beard.bin: one column after another, all strands of a column together.
import * as THREE from "../vendor/three/build/three.module.js";
import { LIGHTS, OFF, fade, pixel, strands } from "./stage.js";

// points: how many each strand has. segments: how finely the curve is drawn. opacity and gloss as they look right.
const KINDS = {
  fur: { points: 3, segments: 5, opacity: 0.96, gloss: 0.30, solid: false, widen: 1.15 },
  beard: { points: 5, segments: 9, opacity: 1, gloss: 0.34, solid: true, widen: 1.0 },
};

const linear = ({ color, intensity }) => {
  const c = new THREE.Color(color);
  return "vec3(" + [c.r, c.g, c.b].map((v) => (v * intensity / Math.PI).toFixed(4)).join() + ")";
};
const unit = (from) => "vec3(" + new THREE.Vector3(...from).normalize().toArray().map((v) => v.toFixed(4)).join() + ")";

const VERTEX = `
attribute vec4 aP0, aP1, aP2, aTint, aOut;
#if POINTS == 5
attribute vec4 aP3, aP4;
uniform float uHead, uChin;
#endif
uniform float uPixel, uWiden, uSegments, uGloss;
varying vec3 vColor;
varying float vAlpha;
#include <skinning_pars_vertex>

#if POINTS == 5
// a smooth curve through five points, and how much of the beard's swing each part takes
vec4 along(float t) {
  vec4 p[5];
  p[0] = aP0; p[1] = aP1; p[2] = aP2; p[3] = aP3; p[4] = aP4;
  float s = clamp(t, 0.0, 1.0) * 4.0;
  int i = min(int(s), 3);
  float f = s - float(i);
  vec4 a = p[max(i - 1, 0)], b = p[i], c = p[i + 1], d = p[min(i + 2, 4)];
  return 0.5 * (2.0 * b + (c - a) * f + (2.0 * a - 5.0 * b + 4.0 * c - d) * f * f + (3.0 * b - a - 3.0 * c + d) * f * f * f);
}
#else
vec4 along(float t) { return aP0 * (1.0 - t) * (1.0 - 2.0 * t) + aP1 * 4.0 * t * (1.0 - t) + aP2 * t * (2.0 * t - 1.0); }
#endif

vec3 posed(float t) {
  vec4 p = along(t), rest = bindMatrix * vec4(p.xyz, 1.0);
#if POINTS == 5
  float swing = clamp(p.w, 0.0, 1.0);
  vec4 moved = getBoneMatrix(uHead) * rest * (1.0 - swing) + getBoneMatrix(uChin) * rest * swing;
#else
  vec4 moved = getBoneMatrix(skinIndex.x) * rest * skinWeight.x + getBoneMatrix(skinIndex.y) * rest * skinWeight.y
             + getBoneMatrix(skinIndex.z) * rest * skinWeight.z + getBoneMatrix(skinIndex.w) * rest * skinWeight.w;
#endif
  return (modelMatrix * bindMatrixInverse * moved).xyz;
}

const vec3 KEY = ${linear(LIGHTS.KEY)}, FILL = ${linear(LIGHTS.FILL)}, RIM = ${linear(LIGHTS.RIM)}, COOL = ${linear(LIGHTS.COOL)};
const vec3 KEY_AT = ${unit(LIGHTS.KEY.from)}, FILL_AT = ${unit(LIGHTS.FILL.from)}, RIM_AT = ${unit(LIGHTS.RIM.from)}, COOL_AT = ${unit(LIGHTS.COOL.from)};
const vec3 SKY = ${linear({ color: LIGHTS.AMBIENT.sky, intensity: LIGHTS.AMBIENT.intensity })};
const vec3 GROUND = ${linear({ color: LIGHTS.AMBIENT.ground, intensity: LIGHTS.AMBIENT.intensity })};

// A hair in one light: soft all round it, a white highlight pushed toward the root, a wider one in its own colour
// pushed toward the tip, and the glow of a light that stands behind it.
vec3 hair(vec3 tint, vec3 dir, vec3 n, vec3 eye, vec3 at, float reaches) {
  vec3 h = normalize(at + eye);
  float across = sqrt(max(0.0, 1.0 - pow(dot(dir, at), 2.0)));
  float round_ = clamp((dot(n, at) + 0.45) / 1.45, 0.0, 1.0);
  float first = pow(sqrt(max(0.0, 1.0 - pow(dot(normalize(dir - 0.10 * n), h), 2.0))), 90.0);
  float second = pow(sqrt(max(0.0, 1.0 - pow(dot(normalize(dir + 0.16 * n), h), 2.0))), 22.0);
  float through = pow(max(0.0, dot(eye, -at)), 3.0) * across;
  return reaches * (tint * across * (0.25 + 0.75 * round_) + round_ * uGloss * (0.55 * first + 0.75 * second * tint) + 0.9 * tint * through);
}

void main() {
  float t = position.x, step_ = 0.5 / uSegments;
  vec3 here = posed(t), dir = normalize(posed(min(t + step_, 1.0)) - posed(max(t - step_, 0.0)));
  vec3 eye = normalize(cameraPosition - here), n = normalize(aOut.xyz), tint = aTint.rgb * aTint.rgb;
#if POINTS == 5
  float open = mix(aTint.a, aOut.w, t), lit = open, radius = RADIUS;
#else
  float open = mix(aP0.w, 1.0, 0.45 * t) * (0.50 + 0.50 * t), lit = mix(aP1.w, 1.0, 0.20 * t) * (0.45 + 0.55 * t), radius = aP2.w * 0.001;
#endif
  float edge = pow(1.0 - max(dot(n, eye), 0.0), 2.0);
  vColor = hair(tint, dir, n, eye, KEY_AT, lit) * KEY + hair(tint, dir, n, eye, FILL_AT, open) * FILL
         + hair(tint, dir, n, eye, RIM_AT, mix(0.25, 1.0, edge) * open) * RIM + hair(tint, dir, n, eye, COOL_AT, mix(0.25, 1.0, edge) * open) * COOL
         + tint * mix(GROUND, SKY, 0.5 + 0.5 * n.y) * open * 1.6;

  // never thinner than a pixel: a strand that would be is drawn a pixel wide and lets that much more show through
  float width = 2.0 * radius * uWiden * (1.0 - 0.75 * t * t), least = max(width, uPixel);
#if POINTS == 5
  // drawn solid, so instead of letting more show through, fewer hairs are drawn the further away he is
  float lot = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453), keep = clamp(1.5 * sqrt(2.0 * radius * uWiden / uPixel), 0.34, 1.0);
  vAlpha = 1.0 - 0.8 * smoothstep(0.72, 1.0, t);
#else
  float lot = 0.0, keep = 1.0;
  vAlpha = min(1.0, width / least * 1.2) * smoothstep(0.0, 0.12, t + 0.05);
#endif
  vec3 side = normalize(cross(dir, eye));
  gl_Position = projectionMatrix * viewMatrix * vec4(here + side * position.y * least, 1.0);
  vec4 nearer = projectionMatrix * (viewMatrix * vec4(here, 1.0) + vec4(0.0, 0.0, NEARER, 0.0));
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
  if (lot > keep) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FRAGMENT = `
uniform float uOpacity;
uniform vec2 uFade;
varying vec3 vColor;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(vColor, vAlpha * uOpacity * smoothstep(uFade.y, uFade.x, gl_FragCoord.y));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function ribbon(segments) {
  const points = [], index = [];
  for (let i = 0; i <= segments; i++) {
    points.push(i / segments, -0.5, 0, i / segments, 0.5, 0);
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  }
  return { points, index };
}

// data: the file. body: any mesh on the skeleton. radius: of a beard hair in metres; the fur brings its own.
export function coat(name, data, body, radius = 0.00006) {
  const kind = KINDS[name], { points, index } = ribbon(kind.segments);
  const columns = [...Array.from({ length: kind.points }, (_, i) => [`aP${i}`, Int16Array]), ["aTint", Uint8Array], ["aOut", Int8Array]];
  if (kind.points === 3) columns.push(["skinIndex", Uint8Array], ["skinWeight", Uint8Array]);
  const row = columns.reduce((sum, [, type]) => sum + 4 * type.BYTES_PER_ELEMENT, 0), n = data.byteLength / row;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(index);
  let at = 0;
  for (const [column, type] of columns) {
    const attribute = new THREE.InstancedBufferAttribute(new type(data, at, 4 * n), 4, column !== "skinIndex");
    geometry.setAttribute(column, attribute);
    at += 4 * n * type.BYTES_PER_ELEMENT;
  }
  const bones = body.skeleton.bones.map((bone) => bone.name);
  const uniforms = { uPixel: pixel, uFade: fade, uWiden: { value: 1 }, uSegments: { value: kind.segments }, uGloss: { value: kind.gloss },
                     uOpacity: { value: kind.opacity }, uHead: { value: bones.indexOf("head") }, uChin: { value: bones.indexOf("chin") } };
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, side: THREE.DoubleSide,
    defines: { POINTS: kind.points, RADIUS: radius.toFixed(6), NEARER: kind.solid ? "0.002" : "0.012" },
    // The beard is thick enough to hide itself, so it is drawn solid, its thin ends softened by the edge smoothing. The
    // fur lets skin through, so it is blended, far strands first.
    transparent: !kind.solid, depthWrite: kind.solid, alphaToCoverage: kind.solid,
  });
  const hair = new THREE.SkinnedMesh(geometry, material);
  hair.bind(body.skeleton, body.bindMatrix);
  hair.frustumCulled = false;
  // three.js would work this out from the ribbon, which is not where the hair is
  hair.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
  hair.name = name;
  hair.visible = !OFF.has("hair");
  // fewer strands are drawn wider, so a coat stays as thick
  const thin = (share) => {
    geometry.instanceCount = Math.round(n * share);
    uniforms.uWiden.value = kind.widen * share ** -0.55;
  };
  strands.listeners.push(thin);
  thin(strands.share);
  return hair;
}
