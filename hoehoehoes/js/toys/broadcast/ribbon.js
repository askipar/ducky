// The wipe over the window while the picture goes over from him to the record: a curtain of his own red velvet with a white
// trim, and the word Replay sewn on in felt.
//
//   const ribbon = new Ribbon(by)   makes it, out of sight; its shaders are got ready meanwhile
//   ribbon.start(at)                at: when it covers all of the window, by the time that is given to step
//   ribbon.step(now)                moves it, once a picture; it takes itself away when it is through
//   ribbon.leave()                  takes it away before that
// It is fixed to the window whatever the camera does.
import * as THREE from "../../../vendor/three/build/three.module.js";
import { addOver } from "../../layers.js";
import { toyMaterial } from "../../look.js";
import { beforeDrawing, camera, renderer, shadersFor } from "../../stage.js";

// How long it takes to the middle and away from it, how far behind the nearest that is drawn it hangs, metres, and how it leans.
// DEEP: what a half is for the depth of the folds, whatever the window, so that they stay clear of him and of what is cut off.
const HALF_S = 0.68, BEHIND = 0.18, DEEP = 0.64, TILT = 0.2;
// Everything here is measured in halves of the window's height. WORD: how wide and high the piece with the word is, at the most.
// METRES: what such a half is for the pile of the velvet. TRIM: half the width of the white edges; the ends of their strands go as
// far as FULL times that. So near the camera the lamps are brighter than on him: SHADE takes that back, and goes on beside the
// cloth as its shadow, as far as SHADOW.
const WORD = [1.9, 0.6], METRES = 0.62, TRIM = 0.088, FULL = 1.38, SHADE = 0.27, SHADOW = 0.24;
const RED = [0.30, 0.008, 0.016], WHITE = [0.80, 0.76, 0.70];
const ACROSS = 120, DOWN = 26, ROUND = 14, LONG = 120;

const TUFTS = Array.from({ length: 401 }, (_, i) => Math.abs(43758.5453 * Math.sin(12.9898 * i)) % 1);

const moved = new THREE.Matrix4();
// Done after the light on the folds was worked out, so it does not show.
const press = (at, deep) => { for (let i = 0; i < at.count; i++) at.setZ(i, at.getZ(i) * deep); };

// The word on its piece of cloth. Beyond it the cloth goes on in the colour of its edge.
function sewn() {
  const [w, h] = [1216, 384], sheet = Object.assign(document.createElement("canvas"), { width: w, height: h }), pen = sheet.getContext("2d");
  pen.fillStyle = `#${new THREE.Color(...RED).getHexString()}`;
  pen.fillRect(0, 0, w, h);
  pen.font = "italic 700 300px Caladea, Cambria, Georgia, serif";
  Object.assign(pen, { textAlign: "center", lineJoin: "round", fillStyle: "#fff4dc", strokeStyle: "#fff4dc", lineWidth: 20, shadowColor: "rgb(40 0 4 / 0.8)", shadowBlur: 16, shadowOffsetX: 4, shadowOffsetY: 9 });
  pen.strokeText("Replay", w / 2, 268);
  pen.shadowColor = "transparent";
  pen.fillText("Replay", w / 2, 268);
  // the thread that holds it, a little inside its edge
  Object.assign(pen, { strokeStyle: "#a8793a", lineWidth: 4.5 });
  pen.setLineDash([15, 10]);
  pen.strokeText("Replay", w / 2, 268);
  return Object.assign(new THREE.CanvasTexture(sheet), { colorSpace: THREE.SRGBColorSpace, anisotropy: 4 });
}

// Laid over the fluff of the trims: seven layers of strands of uneven length, from the middle to both sides, each layer combed its
// own way. Only the middle is closed; between the ends of the strands is what the curtain hangs in front of.
const FUR = `
float chance(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float wave(float x) { return mix(chance(floor(x)), chance(floor(x) + 1.0), smoothstep(0.0, 1.0, fract(x))) - 0.5; }
void strands() {
  float across = vUv.x * 2.0 - 1.0, off = abs(across), side = step(0.0, across), cover = 1.0 - smoothstep(0.30, 0.55, off), tone = 0.82, parted = smoothstep(0.0, 0.3, off);
  for (int k = 0; k < 7; k++) {
    float n = float(k), way = 29.0 * n + 113.0 * side;
    // they bend the more the farther out they are, neighbours the same way: that makes tufts
    float bent = 0.012 + 0.085 * wave(9.0 * vUv.y + way) + 0.016 * wave(38.0 * vUv.y + way), s = (vUv.y + bent * off * off) * (230.0 + 41.0 * n), one = floor(s) + 731.0 * n + 97.0 * side;
    float tip = 0.50 + 0.50 * chance(one), root = 0.9 * chance(one + 5.0) - 0.45, thick = 0.85 * (1.0 - smoothstep(tip - 0.55, tip, off)) * smoothstep(root, root + 0.15, off);
    // as much of the pixel as it covers, or thin ones would glitter
    float strand = clamp((0.5 * thick - abs(fract(s) - 0.5)) / max(fwidth(s), 0.12) + 0.5, 0.0, 1.0) * min(1.0, 6.0 * thick);
    cover = max(cover, strand);
    tone = mix(tone, 0.68 + 0.035 * n + 0.24 * chance(one + 17.0) + 0.20 * wave(23.0 * vUv.y + way), 0.8 * strand * parted);
  }
  gl_FragColor = vec4(min(gl_FragColor.rgb * 1.06 * tone, vec3(0.95, 0.935, 0.92)), cover);
}
void main() {`;

// How far the cloth stands out: folds as in a curtain that is pulled, shallow where the word is.
function fold(x, y, now, flat) {
  const calm = 1 - 0.8 * Math.exp(-((x / flat) ** 4) - (y / 0.4) ** 4), run = 5 * now;
  return calm * (0.050 * Math.sin(17 * x + 1.3 * Math.sin(2.1 * y + 1) - run) + 0.026 * Math.sin(29 * x + 2.2 * y + 0.7 * run) + 0.016 * Math.sin(47 * x - 3 * y - run)) + 0.03 * Math.sin(2.7 * x + 1.6 * y - run);
}

export class Ribbon {
  constructor(by) {
    this.group = Object.assign(new THREE.Group(), { matrixAutoUpdate: false, visible: false });
    this.word = sewn();
    const cloth = new THREE.PlaneGeometry(1, 1, ACROSS, DOWN);
    // the folds do not mirror the two lamps that stand behind him (look.js), which would be pale streaks on them
    cloth.setAttribute("_rims", new THREE.BufferAttribute(new Float32Array(4 * cloth.attributes.position.count).map((_, i) => (i % 4 < 2 ? 1 : 0)), 4));
    this.cloth = new THREE.Mesh(cloth);
    this.look = toyMaterial(this.cloth, "velvet", { map: this.word });
    this.look.uniforms.uSheen.value.setRGB(...RED);
    this.trims = [-1, 1].map((side) => {
      const trim = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, ROUND, LONG));
      const look = toyMaterial(trim, "fluff", { tint: WHITE });
      look.fragmentShader = look.fragmentShader.replace("void main() {", FUR).replace(/}\s*$/, "  strands();\n}");
      look.transparent = true;
      // after the shadow, which is for the cloth
      return Object.assign(trim, { side, renderOrder: 1200 });
    });
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uReach: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: "varying float vX; void main() { vX = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform float uReach; varying float vX; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, ${SHADE} * (1.0 - smoothstep(0.0, ${SHADOW}, abs(vX) - uReach))); }`,
    }));
    this.group.add(this.cloth, ...this.trims, this.shade);
    for (const one of this.group.children) one.frustumCulled = false;
    this.place = this.place.bind(this);
    this.at = this.now = 0;
    this.take = null;
    // it goes on the stage only then, because nothing may be let go of while its shaders are being made
    renderer.initTexture(this.word);
    shadersFor(this.group).then(() => {
      this.take = addOver(by, this.group);
      if (this.gone) this.take();
    });
  }

  start(at) {
    this.at = at;
    beforeDrawing.add(this.place);
  }

  step(now) {
    this.now = now;
    if (now > this.at + HALF_S) this.leave();
  }

  // When the camera is where it will be for this picture.
  place() {
    const t = (this.now - this.at) / HALF_S;
    this.group.visible = Boolean(this.take) && t > -1;
    if (!this.group.visible) return;
    camera.updateMatrixWorld();
    // the window that far away: its middle and half its size
    const { elements: p } = camera.projectionMatrix, far = camera.near + BEHIND, high = far / p[5], wide = p[5] / p[0];
    const c = Math.cos(TILT), s = Math.sin(TILT), half = wide * c + s + 0.12, tall = c + wide * s + 0.1;
    this.shape(half, tall, Math.min(1, 1.72 * wide / WORD[0], 1.5 / WORD[0] * wide ** 0.4), DEEP / high);
    // fast in, all but still in the middle, fast out
    const along = -Math.sign(t) * Math.abs(t) ** 2.2 * (2 * half + 0.6);
    this.group.matrix.makeRotationZ(-TILT).setPosition(along, 0, 0).premultiply(moved.makeScale(high, high, high));
    this.group.matrix.premultiply(moved.makeTranslation(far * p[8] / p[0], far * p[9] / p[5], -far)).premultiply(camera.matrixWorld);
    this.group.matrixWorldNeedsUpdate = true;
  }

  shape(half, tall, size, deep) {
    const { now, cloth: { geometry }, shade } = this, { position, uv } = geometry.attributes, flat = 0.55 * WORD[0] * size;
    for (let i = 0; i < position.count; i++) {
      const x = (i % (ACROSS + 1) / ACROSS * 2 - 1) * half, y = (1 - 2 * Math.floor(i / (ACROSS + 1)) / DOWN) * tall;
      position.setXYZ(i, x, y, fold(x, y, now, flat));
      uv.setXY(i, x / WORD[0] / size + 0.5, y / WORD[1] / size + 0.5);
    }
    position.needsUpdate = uv.needsUpdate = true;
    geometry.computeVertexNormals();
    press(position, deep);
    this.look.uniforms.uAcross.value.set(WORD[0], WORD[1]).multiplyScalar(size * METRES / 0.24);
    for (const { side, geometry: trim } of this.trims) {
      const { position: at } = trim.attributes;
      for (let i = 0; i < at.count; i++) {
        const turn = (i % (ROUND + 1) / ROUND - 0.5) * Math.PI, y = (1 - 2 * Math.floor(i / (ROUND + 1)) / LONG) * tall;
        // tufts, not a rope: lumps that do not run on from one to the next
        const plump = FULL * TRIM * (1 + 0.10 * Math.sin(23 * y + side) * Math.cos(2 * turn + 5 * y) + 0.09 * Math.sin(41 * y + 2) * Math.sin(3 * turn - 9 * y) + 0.05 * (TUFTS[i % TUFTS.length] - 0.5));
        const x = side * half + plump * Math.sin(turn);
        at.setXYZ(i, x, y, fold(x, y, now, flat) + 0.02 + 0.7 * plump * Math.cos(turn));
      }
      at.needsUpdate = true;
      trim.computeVertexNormals();
      press(at, deep);
    }
    shade.material.uniforms.uReach.value = half + 0.5 * TRIM;
    const { position: corner } = shade.geometry.attributes, reach = half + TRIM + SHADOW;
    [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([x, y], i) => corner.setXYZ(i, x * reach, y * tall, 0.25 * deep));
    corner.needsUpdate = true;
  }

  leave() {
    if (this.gone) return;
    this.gone = true;
    beforeDrawing.delete(this.place);
    this.take?.();
    this.word.dispose();
  }
}
