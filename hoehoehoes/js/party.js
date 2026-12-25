// Coloured lights that a toy can bring, three at the most, on skin, hair, cloth and metal alike. They cost nothing while
// nobody has one.
//
//   partyLight(by)   one of them, or null if all are taken. Set what you like of it at any time; it counts from the next picture:
//                      at, to   where it hangs and what it points at, THREE.Vector3 of the page's space: from 1 to 4 metres off
//                      color    a THREE.Color
//                      power    0 at first. 1 is as much as the studio's own key light gives; 0.3 to 1.5 look right. It stays
//                               what it is when houseLight of stage.js dims the studio
//                      wide     half the angle of its beam, radians (0.35); its edge is soft
//                      dots     0 for a plain beam. Else it is a mirror ball that throws so many spots to a radian: from 2.5
//                               metres off 10 are as large as his head, 25 as a fist
//                      turn     how far round the mirror ball has turned, radians
//                    and off() fades it out. Turn on what you need for the whole time at the start and move only power: the
//                    first light takes a second or so until the graphics card is ready for it
import * as THREE from "../vendor/three/build/three.module.js";
import { switchOff, switchOn } from "./extras.js";
import { Glide } from "./glide.js";
import { beforeDrawing, house } from "./stage.js";
import { onReturn } from "./toys.js";

export const BEAMS = 3;
// What the key light sends off a white matt surface in the middle of his chest that faces it, in the units of studio.py.
const KEY = 1.62, OPEN_S = 0.5, CLOSE_S = 0.35, MOST = 4, DARKEST = 0.04;

const each = (Kind) => ({ value: Array.from({ length: BEAMS }, () => new Kind()) });
// Of each: where it is and the square of how far it is from what it points at; which way it points and the cosine of its
// edge; its light there; the spots of the mirror ball and how far that has turned.
export const party = { uBeamAt: each(THREE.Vector4), uBeamAim: each(THREE.Vector4), uBeamColor: each(THREE.Vector3), uBeamDots: each(THREE.Vector2) };

const lent = Array(BEAMS).fill(null), aim = new THREE.Vector3();

export function partyLight(by) {
  const i = lent.indexOf(null);
  if (i < 0) return null;
  const light = { at: new THREE.Vector3(0, 1.4, 2.4), to: new THREE.Vector3(0, -0.05, 0.1), color: new THREE.Color(1, 1, 1), power: 0, wide: 0.35, dots: 0, turn: 0,
                  off() {
                    mine.leaving = true;
                    mine.level.to(0, CLOSE_S);
                  } };
  const mine = { by, light, level: new Glide(0), leaving: false };
  lent[i] = mine;
  beforeDrawing.add(shine);
  switchOn("PARTY").then(() => mine.leaving || mine.level.to(1, OPEN_S));
  return light;
}
onReturn((by) => lent.forEach((mine) => mine?.by === by && mine.light.off()));

// What the film adds or takes for all of the light on him is made up for.
const lit = (color, more) => color / Math.max(DARKEST, 1 + more);

function shine(dt) {
  const { x, y, z } = house.uHouse.value;
  lent.forEach((mine, i) => {
    if (!mine) return;
    const { light: { at, to, color, power, wide, dots, turn }, level } = mine;
    if (!level.step(dt) && mine.leaving) lent[i] = null;
    aim.subVectors(to, at);
    party.uBeamAt.value[i].set(at.x, at.y, at.z, aim.lengthSq());
    party.uBeamAim.value[i].set(...aim.normalize(), Math.cos(wide));
    party.uBeamDots.value[i].set(dots, turn);
    party.uBeamColor.value[i].set(lit(color.r, x), lit(color.g, y), lit(color.b, z)).multiplyScalar(KEY * level.at * Math.min(MOST, Math.max(0, power)));
  });
  if (lent.some(Boolean)) return;
  beforeDrawing.delete(shine);
  switchOff("PARTY");
}

// For any shader. beamLight is what beam i sends off a white matt surface at a place that faces it, and l the way there.
export const PARTY_CODE = `
#ifdef PARTY
#define BEAMS ${BEAMS}
uniform vec4 uBeamAt[BEAMS], uBeamAim[BEAMS];
uniform vec3 uBeamColor[BEAMS];
uniform vec2 uBeamDots[BEAMS];

vec3 beamLight(int i, vec3 at, out vec3 l) {
  vec3 to = uBeamAt[i].xyz - at;
  float far2 = dot(to, to), edge = uBeamAim[i].w, dots = uBeamDots[i].x;
  l = to * inversesqrt(far2);
  float share = smoothstep(edge, mix(edge, 1.0, 0.45), -dot(l, uBeamAim[i].xyz));
  if (dots > 0.0) {
    // the little mirrors sit in rows round the ball, and each throws a spot
    float up = asin(clamp(-l.y, -1.0, 1.0)) * dots, row = floor(up) + 0.5;
    float round = max(floor(6.28318 * cos(row / dots) * dots), 1.0);
    float along = (atan(-l.x, -l.z) + uBeamDots[i].y) * round / 6.28318 + 0.37 * row;
    share *= 1.0 - smoothstep(0.20, 0.36, length(vec2(fract(along) - 0.5, up - row)));
  }
  return uBeamColor[i] * (share * uBeamAt[i].w / far2);
}
#endif
`;
