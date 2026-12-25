// The glass, and all that is outside it: one sheet over the finished picture. Inside the ball it shows the picture again as water and
// glass bend it, which in the middle is not at all, so that fingers still find him where they see him; over that lie the
// reflections of the studio. Outside stand the table and the brass base, photographs taken by model/toys/snowglobe.py.
//
//   const glass = await openGlass(by, wanted)   its sheet is for the stage, with addOver; nothing if wanted() is no longer true when its
//                                       photographs are there
//   glass.show(share)                   0 as if there were no globe, 1 all of it
//   glass.move(x, y, roll)              the globe is so far from its place, metres, and leans so far to the left, radians
//   glass.bubble(turn)                  the bubble of air is so far from the top, radians
//   glass.fog(x, y, wide, much)         somebody breathed on it from inside
//   glass.look()                        before every picture
//   glass.plain()                       from now on without what only good devices have time for
//   glass.close()                       lets go of the photographs
import * as THREE from "../../../vendor/three/build/three.module.js";
import { seeThrough } from "../../layers.js";
import { GLOSS_CODE, LAMP_CODE, lamps } from "../../lamps.js";
import { camera, house, quality, renderer, sideways, view } from "../../stage.js";
import { GLOBE } from "./globe.js";

const PHOTOS = "toys/snowglobe_";
const three = (v) => `vec3(${v.map((x) => x.toFixed(4)).join(", ")})`;

const PASS = `
${LAMP_CODE}
${GLOSS_CODE}
uniform sampler2D uSeen, uTable, uBare, uBase;
uniform vec4 uView, uTableAt, uBaseAt, uFog;
uniform vec2 uCanvas;
uniform vec3 uMoved;
uniform float uSideways, uShow, uRound, uTime, uBubble;
const vec3 MIDDLE = ${three(GLOBE.middle)};
const vec2 FOOT = vec2(0.0, ${GLOBE.table.toFixed(4)});

float chance(vec2 p) {
  vec3 q = fract(p.xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// Light as the canvas shows it, and one such colour laid over another without either burning out.
vec3 shown(vec3 light) { return linearToOutputTexel(vec4(toneMapping(light), 1.0)).rgb; }
vec3 over(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - b); }

// How far out in the picture lies what is seen so far out in the ball, both as shares of its radius: the water between him
// and the glass squeezes the outermost third of the scene into the rim.
float bent(float h) { return h + 0.33 * pow(1.0 - sqrt(max(1.0 - h * h, 0.0)), 2.77); }
vec2 onCanvas(vec2 place) { return ((place - vec2(uSideways, uView.w)) / uView.z + uView.xy) / uCanvas; }
// The picture inside. A ball wider than the window shows more than there is: a bend by more than a third of the way from here to the
// window's edge gives way, so that it never gets past it, and nothing is stretched to more than three times its size.
vec3 seen(vec2 p) {
  vec2 here = gl_FragCoord.xy / uCanvas, off = onCanvas(MIDDLE.xy + p * uRound) - here, room = max(mix(here, 1.0 - here, step(0.0, off)), 1e-4), far = abs(off) / room;
  return texture2D(uSeen, here + sign(off) * room * mix(far, 2.0 / 3.0 - 1.0 / (9.0 * max(far, vec2(1e-4))), step(1.0 / 3.0, far))).rgb;
}

vec4 photo(sampler2D map, vec4 at, vec2 place) {
  return texture2D(map, vec2((place.x - at.x) / (at.y - at.x), (at.w - place.y) / (at.w - at.z)));
}

// A softbox as the glass mirrors it: brighter in the middle, where its lamp is, with a soft edge.
vec3 softbox(int i, vec3 at, vec3 r) {
  vec3 lamp = uLampAt[i], face = uLampFace[i];
  // the photographer has moved the first one a little, so that he does not have it in his face
  if (i == 0) lamp += vec3(-0.75, 0.55, -0.55);
  float ahead = dot(r, face);
  if (ahead <= 0.0) return vec3(0.0);
  vec3 hit = at + r * dot(lamp - at, face) / ahead - lamp;
  vec2 q = abs(vec2(dot(hit, uLampWide[i]) / dot(uLampWide[i], uLampWide[i]), dot(hit, uLampTall[i]) / dot(uLampTall[i], uLampTall[i])));
  // the tall ones behind him fade toward their ends
  vec2 edge = smoothstep(vec2(1.0), vec2(i > 1 ? 0.7 : 0.90, i > 1 ? 0.25 : 0.90), q);
  return uLampGlow[i] * (edge.x * edge.y * (0.45 + 0.85 * exp(-1.5 * dot(q, q))));
}

vec3 glass(vec2 p, float h) {
  float g = min(h, 0.9995), slope = sqrt(1.0 - g * g), far = bent(g) / max(h, 1e-4);
  vec2 q = p * far;
  #ifdef FINE
  // water bends blue more than red
  float split = 0.011 * g * g * g * g * g * g;
  vec3 scene = vec3(seen(q * (1.0 - split)).r, seen(q).g, seen(q * (1.0 + split)).b);
  #else
  vec3 scene = seen(q);
  #endif
  if (uFog.w > 0.0) {
    vec2 off = (p - uFog.xy) / uFog.z;
    float mist = uFog.w * smoothstep(1.0, 0.15, length(off) + 0.12 * sin(5.0 * atan(off.y, off.x) + 1.0));
    vec3 blur = vec3(0.0);
    for (int k = 0; k < 6; k++) {
      float a = 1.047 * float(k) + 6.283 * chance(gl_FragCoord.xy);
      blur += seen(q + 0.055 * mist * vec2(cos(a), sin(a)) * (0.4 + 0.6 * chance(gl_FragCoord.yx + float(k))));
    }
    scene = mix(scene, over(blur / 6.0 * 0.80, vec3(0.30, 0.31, 0.33)), mist);
  }
  // light from the lamp on one side, gathered by the water, brightens the other
  float lit = max(dot(p / max(h, 1e-4), vec2(0.73, -0.68)), 0.0);
  scene = over(scene, vec3(0.62, 0.47, 0.30) * (0.55 * pow(lit, 5.0) * smoothstep(0.80, 0.955, h) * smoothstep(1.0, 0.965, h)) * (1.0 + uHouse));
  scene *= 1.0 - 0.42 * smoothstep(0.90, 1.0, h);
  // a bubble that nobody got out
  vec2 up = vec2(sin(uBubble), cos(uBubble)), b = p - 0.948 * up;
  b = vec2(dot(b, vec2(up.y, -up.x)) / 0.062, dot(b, up) / 0.019);
  float round = length(b), air = smoothstep(1.06, 0.94, round);
  if (air > 0.0) {
    vec3 through = seen((0.86 * up - 0.10 * b.x * vec2(up.y, -up.x) - 0.05 * b.y * up));
    through = through * (0.75 + 0.35 * smoothstep(0.9, -0.6, b.y)) + vec3(0.75, 0.70, 0.62) * pow(max(1.0 - length(b - vec2(-0.42, 0.30)) * 2.2, 0.0), 1.5) + 0.30 * smoothstep(0.55, 0.95, round) * smoothstep(0.3, -0.8, b.y);
    scene = mix(scene, through, air);
  }

  // what the glass sends back of the studio, by Fresnel; its lower half has the table
  vec3 n = vec3(p, slope), at = MIDDLE + ${GLOBE.radius.toFixed(3)} * n, v = normalize(cameraPosition - at), r = reflect(-v, n);
  float back = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 light = mix(vec3(0.030, 0.013, 0.006), 0.8 * roomSeen(r, 0.05), smoothstep(-0.16, -0.10, r.y));
  light += softbox(0, at, r) + 0.22 * softbox(2, at, r) + 0.42 * softbox(3, at, r);
  light *= back;
  // and once more, small and upside down, off the glass behind him
  vec2 small = -p / 0.80;
  float side = dot(small, small);
  if (side < 0.98) {
    n = vec3(small, sqrt(1.0 - side));
    light += 0.0032 * softbox(0, at, reflect(-v, n));
  }
  return over(scene * (1.0 - back), shown(light));
}

void main() {
  vec2 table = vec2(uSideways, uView.w) + (gl_FragCoord.xy - uView.xy) * uView.z;
  // where that is on the globe, which may lean and be off its place
  vec2 off = table - FOOT - uMoved.xy;
  float c = cos(uMoved.z), s = sin(uMoved.z);
  vec2 here = FOOT + vec2(off.x * c + off.y * s, off.y * c - off.x * s);

  float up = clamp(uMoved.y / 0.14, 0.0, 1.0);
  vec3 dim = pow(1.0 + uHouse, vec3(0.4545));
  vec3 color = mix(photo(uTable, uTableAt, table - vec2(uMoved.x, 0.0)).rgb, photo(uBare, uTableAt, table).rgb, smoothstep(0.0, 1.0, up)) * dim;
  vec2 corner = (gl_FragCoord.xy / uCanvas - 0.5) * 2.0;
  color *= 1.0 - 0.42 * smoothstep(0.35, 2.0, dot(corner, corner));

  vec2 p = (here - MIDDLE.xy) / uRound;
  float h = length(p), step = uView.z / uRound, inside = 1.0 - smoothstep(1.0 - step, 1.0 + step, h);
  if (inside > 0.0) color = mix(color, glass(p, h), inside);

  vec2 b = vec2((here.x - uBaseAt.x) / (uBaseAt.y - uBaseAt.x), (uBaseAt.w - here.y) / (uBaseAt.w - uBaseAt.z));
  if (b.x > 0.0 && b.x < 1.0 && b.y > 0.0 && b.y < 1.0) {
    b.y = clamp(b.y, 0.01, 0.99) * 0.5;
    color = mix(color, texture2D(uBase, b).rgb * dim, texture2D(uBase, b + vec2(0.0, 0.5)).r);
  }
  #ifdef FINE
  float grain = chance(gl_FragCoord.xy + 61.0 * fract(uTime * 7.0)) - 0.5;
  color += (1.0 - inside) * 0.022 * grain;
  #endif
  gl_FragColor = vec4(color, uShow);
}`;

async function photograph(name) {
  const answer = await fetch(`${PHOTOS}${name}.avif`);
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  const bitmap = await createImageBitmap(await answer.blob(), { colorSpaceConversion: "none" }), made = new THREE.Texture(bitmap);
  Object.assign(made, { flipY: false, anisotropy: 4, needsUpdate: true, onUpdate: () => bitmap.close() });
  return made;
}

export async function openGlass(by, wanted) {
  const [at, table, bare, base] = await Promise.all([fetch(`${PHOTOS.slice(0, -1)}.json`).then((r) => r.json()), ...["table", "bare", "base"].map(photograph)]);
  const close = () => [table, bare, base].forEach((one) => one.dispose());
  if (!wanted()) return void close();
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), canvas = new THREE.Vector2(), { radius } = GLOBE;
  const uniforms = {
    ...lamps, ...house, uView: view, uSideways: sideways, uCanvas: { value: canvas }, uSeen: seeThrough(by, sheet),
    uTable: { value: table }, uBare: { value: bare }, uBase: { value: base }, uTableAt: { value: new THREE.Vector4(...at.table) }, uBaseAt: { value: new THREE.Vector4(...at.base) },
    uMoved: { value: new THREE.Vector3() }, uShow: { value: 0 }, uRound: { value: radius }, uTime: { value: 0 }, uBubble: { value: 0 }, uFog: { value: new THREE.Vector4() },
  };
  sheet.material = new THREE.ShaderMaterial({
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: PASS, uniforms, defines: quality < 3 ? { FINE: "" } : {},
    transparent: true, depthTest: false, depthWrite: false,
  });
  sheet.frustumCulled = false;
  sheet.visible = false;
  sheet.renderOrder = 1150;
  return {
    sheet,
    show: (share) => { uniforms.uShow.value = share; sheet.visible = share > 0; },
    move: (x, y, roll) => uniforms.uMoved.value.set(x, y, roll),
    bubble: (turn) => { uniforms.uBubble.value = turn; },
    fog: (x, y, wide, much) => uniforms.uFog.value.set((x - GLOBE.middle[0]) / radius, (y - GLOBE.middle[1]) / radius, wide / radius, much),
    look() {
      // the canvas may have a new size, and the ball is a little wider for a camera that is near
      renderer.getDrawingBufferSize(canvas);
      uniforms.uTime.value = performance.now() / 1000 % 100;
      const far = camera.position.z - GLOBE.middle[2];
      uniforms.uRound.value = radius * far / Math.sqrt(far * far - radius * radius);
    },
    plain() {
      delete sheet.material.defines.FINE;
      sheet.material.needsUpdate = true;
    },
    close,
  };
}
