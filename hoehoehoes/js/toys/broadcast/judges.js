// The five judges of a replay, who come up from below the window with their marks: a card each, held in a knitted mitten.
// model/toys/broadcast.py knitted them and photographed them in the studio's own light, so here they are pictures that go
// through the same film as he does. They stand by where they are in the window, whatever the camera does.
//
//   await openJudges()        fetches them, once; fails if they did not arrive
//   const panel = new Panel(by)
//   panel.write(who, text, hand)   on a card. who is 0 to 4, from the left; hand is one of HANDS below; "upside" turns the
//                             old one over
//   panel.send(who, goal, hz, damping)   up to 1, or down to 0, where they are out of sight. hz and damping are of the spring
//                             that carries the arm there: under 1 it goes past and comes back
//   panel.knock(who, speed), panel.lean(who, radians)   a jump up from where it is; the whole arm over to the right
//   panel.here                whether they have arrived
//   panel.step(dt)            moves them, once a picture
//   panel.leave()             takes them away
import * as THREE from "../../../vendor/three/build/three.module.js";
import { addOver } from "../../layers.js";
import { house, renderer, shadersFor } from "../../stage.js";

const COUNT = 5, PICTURE = "toys/judges.avif", ABOUT = "toys/judges.json";
// How large a judge's picture is, and where the middle of the card's lower edge is on it, in millimetres.
const WIDE = 178, TALL = 488, ACROSS = 89, DOWN = 188, CARD = { wide: 150, tall: 176 }, LONGER = 500;
// The writing: pixels of a card, and the grey that stands for untouched paper. What is lighter than that lightens it.
const CELL = [256, 300], PAPER = "#cfcfcf", PAPER_LIGHT = ((0xcf / 255 + 0.055) / 1.055) ** 2.4;
// Who is drawn after whom: the outer ones stand behind. (Read the other way round it is the same.)
const ORDER = [0, 1, 4, 3, 2];
const BELOW = 1.12, SWAY = 0.05, SHADE = 0.5;

const VERTEX = `
attribute vec2 aWho;
attribute vec3 aAcross, aUp;
varying vec2 vAt, vCard;
varying float vWho, vShown;
void main() {
  vAt = vec2((aWho.x + uv.x) / ${COUNT}.0, uv.y / 2.0);
  vCard = vec2(dot(aAcross, vec3(uv, 1.0)), dot(aUp, vec3(uv, 1.0)));
  vWho = aWho.x;
  vShown = aWho.y;
  gl_Position = vec4((instanceMatrix * vec4(position, 1.0)).xy, 0.0, 1.0);
}`;
const FRAGMENT = `
uniform sampler2D uPicture, uWriting;
uniform float uScale;
varying vec2 vAt, vCard;
varying float vWho, vShown;
// How much light they keep from what is close behind them, more of it away from the lamp at the upper left: soft, and less
// toward the sides of the picture, where it would be cut off.
float shadeOf() {
  vec2 mm = vec2(${(1 / WIDE / COUNT).toFixed(6)}, ${(0.5 / TALL).toFixed(6)}), low = vec2(vWho / ${COUNT}.0, 0.504) + 3.0 * mm, high = vec2((vWho + 1.0) / ${COUNT}.0 - 3.0 * mm.x, 0.995), at = vAt + vec2(0.0, 0.5) - vec2(3.5, 6.0) * mm;
  float sum = textureLod(uPicture, clamp(at, low, high), 3.0).g;
  for (int i = 0; i < 4; i++) sum += textureLod(uPicture, clamp(at + vec2(i < 2 ? 7.0 : -7.0, i % 2 == 0 ? 7.0 : -7.0) * mm, low, high), 3.0).g;
  float side = abs(fract(vAt.x * ${COUNT}.0) - 0.5);
  return ${SHADE.toFixed(2)} * sum / 5.0 * (1.0 - smoothstep(0.44, 0.5, side));
}
void main() {
  float cover = texture2D(uPicture, vAt + vec2(0.0, 0.5)).g * vShown, whole = cover + (1.0 - cover) * shadeOf() * vShown;
  if (whole < 0.004) discard;
  vec3 light = texture2D(uPicture, vAt).rgb;
  light *= light * uScale;
  vec2 most = abs(vCard - 0.5);
  // (Judge Five's mitten, in front of an old card, is far darker than paper)
  if (max(most.x, most.y) < 0.5) light *= mix(vec3(1.0), texture2D(uWriting, vec2((vWho + vCard.x) / ${COUNT}.0, vCard.y)).rgb / ${PAPER_LIGHT.toFixed(4)}, smoothstep(0.07, 0.20, light.g));
  gl_FragColor = vec4(light, whole);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb *= cover / whole;
}`;

let pictures = null;
export function openJudges() {
  pictures ??= Promise.all([fetchPicture(), fetch(ABOUT).then((answer) => answer.json()), document.fonts.load("700 100px Caladea", "0123456789.")]).then(([picture, about]) => {
    renderer.initTexture(picture);
    return { picture, about };
  });
  // another try the next time
  pictures.catch(() => { pictures = null; });
  return pictures;
}

async function fetchPicture() {
  const answer = await fetch(PICTURE);
  if (!answer.ok) throw new Error(`${PICTURE} did not load (${answer.status})`);
  const made = new THREE.Texture(await createImageBitmap(await answer.blob(), { colorSpaceConversion: "none" }));
  return Object.assign(made, { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4, needsUpdate: true, onUpdate: () => made.image.close?.() });
}

// Lets go of the pictures. They are fetched again, from the browser's own store, if there is another show.
export async function closeJudges() {
  const open = pictures;
  pictures = null;
  (await open?.catch(() => null))?.picture.dispose();
}

// ---- what is on the cards

const fit = (pen, text, size, most) => {
  pen.font = `700 ${size}px Caladea, Cambria, Georgia, serif`;
  const wide = pen.measureText(text).width;
  if (wide > most) pen.font = `700 ${size * most / wide}px Caladea, Cambria, Georgia, serif`;
};

function number(pen, text, ink, size, askew) {
  pen.save();
  pen.translate(128, 104);
  pen.rotate(askew);
  fit(pen, text, size, 214);
  Object.assign(pen, { fillStyle: ink, textAlign: "center", textBaseline: "alphabetic" });
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = pen.measureText(text);
  pen.fillText(text, 0, (up - down) / 2);
  pen.restore();
}

// Fibres and specks, so that the paper is not a wall.
function age(pen, dice, much) {
  for (let i = 0; i < 260 * much; i++) {
    const x = dice() * 256, y = dice() * 300, turn = dice() * 6.3, long = 2 + dice() * 9;
    pen.strokeStyle = dice() < 0.5 ? "rgb(90 70 45 / 0.07)" : "rgb(255 255 250 / 0.10)";
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + long * Math.cos(turn), y + long * Math.sin(turn));
    pen.stroke();
  }
}

const HANDS = {
  // four judges with a full box of cards and a stamp
  stamp(pen, text, who, dice) {
    age(pen, dice, 1);
    number(pen, text, ["#1d1614", "#1f1a1c", "#1c1815"][who] ?? "#1d1614", 176, [-0.02, 0.015, -0.01][who] ?? 0);
  },
  // the fourth has a red marker, and means it
  marker(pen, text, who, dice) {
    age(pen, dice, 1);
    number(pen, text, "#a01217", text.length > 2 ? 172 : 190, -0.05);
    Object.assign(pen, { strokeStyle: "#a01217", lineWidth: 7, lineCap: "round" });
    if (text !== "10") return;
    for (const [from, to, y, low] of [[52, 204, 186, 4], [70, 192, 199, 3]]) {
      pen.beginPath();
      pen.moveTo(from, y);
      pen.quadraticCurveTo((from + to) / 2, y + low, to, y - 8);
      pen.stroke();
    }
  },
  // the one card of Judge Five, which has been to every one of these
  old(pen, text, who, dice) {
    if (text === "upside") {
      pen.translate(256, 300);
      pen.rotate(Math.PI);
    }
    pen.fillStyle = "#c2b592";
    pen.fillRect(0, 0, 256, 300);
    const edge = pen.createRadialGradient(128, 140, 90, 128, 150, 210);
    edge.addColorStop(0, "rgb(120 84 40 / 0)");
    edge.addColorStop(1, "rgb(120 84 40 / 0.42)");
    pen.fillStyle = edge;
    pen.fillRect(0, 0, 256, 300);
    age(pen, dice, 3);
    // where a cup has stood
    for (const [wide, ink, from, to] of [[3.2, 0.34, 0.4, 5.6], [1.4, 0.5, 1.0, 4.4], [6, 0.10, 0, 6.3]]) {
      Object.assign(pen, { strokeStyle: `rgb(104 62 24 / ${ink})`, lineWidth: wide });
      pen.beginPath();
      pen.ellipse(203, 44, 39, 38, 0.3, from, to);
      pen.stroke();
    }
    // it was folded once, and mended
    Object.assign(pen, { strokeStyle: "rgb(84 58 28 / 0.35)", lineWidth: 1.6 });
    pen.beginPath();
    pen.moveTo(0, 46);
    pen.lineTo(46, 0);
    pen.stroke();
    pen.fillStyle = "rgb(233 214 160 / 0.62)";
    pen.save();
    pen.translate(24, 24);
    pen.rotate(-0.72);
    pen.fillRect(-13, -42, 26, 84);
    pen.restore();
    number(pen, "3.2", "#3b2f27", 172, 0);
  },
  // the same card with a slip of paper over the two
  mended(pen, text, who, dice) {
    HANDS.old(pen, text, who, dice);
    pen.save();
    pen.translate(182, 106);
    pen.rotate(0.07);
    Object.assign(pen, { shadowColor: "rgb(30 18 8 / 0.55)", shadowBlur: 7, shadowOffsetX: 3, shadowOffsetY: 4, fillStyle: "#e9e4d6" });
    pen.fillRect(-41, -62, 82, 124);
    pen.shadowColor = "transparent";
    pen.fillStyle = "rgb(233 214 160 / 0.8)";
    pen.fillRect(-18, -74, 36, 22);
    pen.restore();
    pen.save();
    pen.translate(182 - 128, 2);
    number(pen, "3", "#26304f", 158, 0.10);
    pen.restore();
  },
  // a new one, kept for best
  best(pen, text, who, dice) {
    pen.fillStyle = "#e6e2d8";
    pen.fillRect(0, 0, 256, 300);
    age(pen, dice, 0.5);
    number(pen, "10", "#26304f", 188, 0);
  },
};

// The same numbers for the same seed, so that a card has the same paper every time.
function dice(seed) {
  let at = seed * 7919 + 17;
  return () => (at = at * 16807 % 2147483647) / 2147483647;
}

// ---- where they stand

// The middle of each card's lower edge and how wide a card is, all in pixels of the window. He always stands free in the middle,
// with two judges to his right and three to his left: side by side if the window is wide, or else one above the other, the
// outer ones higher.
function seats() {
  const w = innerWidth, h = innerHeight, rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  if (w > h) {
    // on a phone on its side little is seen of their arms, and they leave him room for his own
    const low = h < 30 * rem, beside = (low ? 0.34 : 0.215) * h, pitch = Math.min((w / 2 - beside) / 3.05, (low ? 0.30 : 0.185) * h, 12 * rem), size = 0.92 * pitch;
    const y = low ? h - 0.95 * size : h - 5 * rem - 0.38 * size;
    return [-1, 0, 0, 1, 2].map((k, i) => ({ x: w / 2 + (i < 2 ? k * pitch - beside - pitch / 2 : k * pitch + beside + pitch / 2), y: y - 0.05 * size * Math.abs(k), size }));
  }
  const size = Math.min(0.18 * w, 0.13 * h), y = h - 5 * rem - 0.3 * size;
  // one above the other, because beside his shorts there is room for one
  return [[0.095, 1.62], [0.095, 0], [0.885, 0], [0.895, 1.62], [0.885, 3.24]].map(([x, up]) => ({ x: x * w, y: y - up * size, size }));
}

export class Panel {
  constructor(by) {
    this.arms = Array.from({ length: COUNT }, () => ({ at: 0, speed: 0, goal: 0, hz: 2.4, damping: 0.55, lean: 0, leaning: 0, leanSpeed: 0, seen: 0 }));
    const sheet = this.sheet = Object.assign(document.createElement("canvas"), { width: CELL[0] * COUNT, height: CELL[1] });
    this.pen = sheet.getContext("2d");
    this.writing = Object.assign(new THREE.CanvasTexture(sheet), { flipY: false, colorSpace: THREE.SRGBColorSpace, anisotropy: 4 });
    this.taken = this.cards = null;
    this.by = by;
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  // Puts them on the stage, out of sight, with everything on the graphics card.
  async seat() {
    const { picture, about } = await openJudges();
    if (this.gone) return;
    const strip = new THREE.PlaneGeometry(WIDE, TALL, 1, 2), { position, uv } = strip.attributes;
    // the picture, not quite to its ends, where light and cover would run into each other; and under it more sleeve, its last row
    [[0.008, 0], [0.99, 0], [0.99, LONGER]].forEach(([v, more], row) => {
      for (let i = 2 * row; i < 2 * row + 2; i++) {
        position.setXY(i, position.getX(i) + WIDE / 2 - ACROSS, DOWN - v * TALL - more);
        uv.setY(i, v);
      }
    });
    // from a place on the picture to one on the card: 0 to 1 from its left, and from its top
    const across = [], up = [];
    for (const [low, right, , high] of ORDER.map((who) => about.corners[who])) {
      const [a, b] = [right[0] - low[0], high[0] - low[0]], [c, d] = [right[1] - low[1], high[1] - low[1]], det = a * d - b * c;
      across.push(d / det, -b / det, (b * low[1] - d * low[0]) / det);
      up.push(c / det, -a / det, 1 - (c * low[0] - a * low[1]) / det);
    }
    strip.setAttribute("aAcross", new THREE.InstancedBufferAttribute(new Float32Array(across), 3));
    strip.setAttribute("aUp", new THREE.InstancedBufferAttribute(new Float32Array(up), 3));
    this.who = new THREE.InstancedBufferAttribute(new Float32Array(ORDER.flatMap((who) => [who, 1])), 2);
    strip.setAttribute("aWho", this.who);
    const look = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uPicture: { value: picture }, uWriting: { value: this.writing }, uScale: { value: about.scale }, ...house },
    });
    const cards = Object.assign(new THREE.InstancedMesh(strip, look, COUNT), { frustumCulled: false, visible: false });
    renderer.initTexture(this.writing);
    await shadersFor(cards);
    // only now, because nothing may be let go of while its shader is being made
    this.taken = addOver(this.by, cards);
    if (this.gone) this.taken();
    else this.cards = cards;
  }

  get here() {
    return Boolean(this.cards);
  }

  write(who, text, hand = "stamp") {
    const { pen } = this, [w, h] = CELL;
    pen.save();
    pen.translate(who * w, 0);
    pen.beginPath();
    pen.rect(0, 0, w, h);
    pen.clip();
    pen.fillStyle = PAPER;
    pen.fillRect(0, 0, w, h);
    pen.save();
    HANDS[hand === "upside" ? "old" : hand](pen, hand === "upside" ? hand : text, who, dice(who + 1));
    pen.restore();
    // the lamp is at the upper left, and paper is never quite flat
    const light = pen.createLinearGradient(20, 0, w - 20, h);
    for (const [at, ink] of [[0, "255 255 255 / 0.13"], [0.35, "255 255 255 / 0.02"], [0.6, "58 40 26 / 0.03"], [1, "58 40 26 / 0.10"]]) light.addColorStop(at, `rgb(${ink})`);
    pen.fillStyle = light;
    pen.fillRect(0, 0, w, h);
    pen.restore();
    this.writing.needsUpdate = true;
  }

  send(who, goal, hz = 2.4, damping = 0.55) {
    Object.assign(this.arms[who], { goal, hz, damping });
  }
  knock(who, speed) {
    this.arms[who].speed += speed;
  }
  lean(who, radians) {
    this.arms[who].leaning = radians;
  }

  step(dt) {
    if (!this.cards) return;
    const places = seats(), { still } = this, w = innerWidth, h = innerHeight, m = this.cards.instanceMatrix.array;
    let seen = false;
    this.arms.forEach((arm, i) => {
      const { x, y, size } = places[i], slot = ORDER[i], full = (h - y + BELOW * CARD.tall / CARD.wide * size) / size;
      // small steps: the springs are stiff
      for (let left = dt; left > 0; left -= 1 / 240) {
        const t = Math.min(left, 1 / 240), k = 2 * Math.PI * arm.hz;
        arm.speed += (k * k * (arm.goal - arm.at) - 2 * arm.damping * k * arm.speed) * t;
        arm.at += arm.speed * t;
        arm.leanSpeed += (170 * (arm.leaning - arm.lean) - 9 * arm.leanSpeed) * t;
        arm.lean += arm.leanSpeed * t;
      }
      // whoever asked for less motion sees them come out of nothing, in their places
      const at = still ? 1 : arm.at;
      arm.seen = still ? arm.seen + ((arm.goal > 0.5 ? 1 : 0) - arm.seen) * Math.min(1, 8 * dt) : 1;
      this.who.array[2 * slot + 1] = arm.seen;
      seen ||= at > 0.002 && arm.seen > 0.004;
      // the arm turns about an elbow under the window, and a quick move whips it over a little, away from him
      const turn = still ? 0 : arm.lean + SWAY * Math.min(1, (arm.speed / 8) ** 2) * (i < 2 ? -1 : 1), k = size / CARD.wide, elbow = (h - y) / k + 90;
      const px = x + Math.sin(turn) * elbow * k, py = y + (1 - Math.cos(turn)) * elbow * k + (1 - at) * full * size;
      m.set([Math.cos(turn) * k * 2 / w, -Math.sin(turn) * k * 2 / h, 0, 0, Math.sin(turn) * k * 2 / w, Math.cos(turn) * k * 2 / h, 0, 0, 0, 0, 1, 0, 2 * px / w - 1, 1 - 2 * py / h, 0, 1], 16 * slot);
    });
    this.cards.visible = seen;
    this.cards.instanceMatrix.needsUpdate = this.who.needsUpdate = true;
  }

  leave() {
    this.gone = true;
    this.taken?.();
    this.writing.dispose();
    this.cards = this.taken = null;
  }
}
