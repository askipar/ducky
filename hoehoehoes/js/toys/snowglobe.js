// The snow globe: he and all of the studio stand in a glass ball on a brass foot, on a table. Whoever shakes the globe or the phone
// whirls up the snow in it. It comes down in curtains, lies on him, comes off in lumps when he wobbles and under a finger, and
// melts into his fur. What he makes of it is in snowglobe/acting.js.
//
// flow.js moves the water, flakes.js the snow in it, slides.js the lumps that slide off him; held.js is the globe in a hand,
// hands.js the fingers, shot.js the camera; drawing.js and glass.js draw all that, box.js is what one hears.
import { dock, holdButton, undock } from "./tray.js";
import { now } from "../clock.js";
import { addFront, addOver } from "../layers.js";
import { moves } from "../meter.js";
import { drive, LAUGH, nudge, strike, whereIs } from "../physics.js";
import { duck, onSound, play, prepare as prepareSounds } from "../sound.js";
import { snowOn, surveyed } from "../snow.js";
import { beforeDrawing, quality } from "../stage.js";
import { falls, wind, winds } from "../world.js";
import { Acting } from "./snowglobe/acting.js";
import { Box, SOUNDS } from "./snowglobe/box.js";
import { drawCrystal, drawDrifts, drawFlakes, drawLumps, fade, glitter } from "./snowglobe/drawing.js";
import { Flakes } from "./snowglobe/flakes.js";
import { Flow } from "./snowglobe/flow.js";
import { openGlass } from "./snowglobe/glass.js";
import { GLOBE, ground } from "./snowglobe/globe.js";
import { Hands } from "./snowglobe/hands.js";
import { Held } from "./snowglobe/held.js";
import { shapeOf } from "./snowglobe/shape.js";
import { Shot } from "./snowglobe/shot.js";
import { Slides } from "./snowglobe/slides.js";

const BY = "snowglobe", { middle, radius } = GLOBE, { hypot, min, max, abs, round } = Math;
// By the page's quality, from the best down: flakes, cells of water on a side, and lumps at a time. The glass is a fine one up to this.
const FLAKES = [8000, 7000, 5500, 3800, 2400], CELLS = [18, 16, 16, 14, 12], LUMPS = [40, 40, 30, 20, 12], FINEST = 2;
// What a flake that lands leaves on him, for a globe of 5000 of them: a spot this wide where it was, and a little everywhere, for all
// the fine snow between the flakes. One that has just come off him leaves less.
const LEAVES = 0.28, SPOT = 0.034, FINE = 0.0019, AGAIN = 0.05;
// The globe comes up in somebody's hand while the camera draws back, and is put down after so many seconds.
const HELD_UP = 1.7, UP = 0.20;
// It comes within so many seconds, and goes as it came: glass, ground and flakes fade [from, to] while the camera is on its way back.
const COMES = 0.4, GOES = [0.30, 0.80], GONE = 0.95;
// What is thrown about this hard, m/s², whirls up snow; it lifts all of it within a second at ALL. When it has been quieter for
// CALM seconds, the storm is over and the snow falls.
const STIRS = 5, ALL = 24, CALM = 0.35, LIFTS = 0.75;
// All jolts together, metres per second, from which on it is a storm, and not somebody who moved the globe.
const ROUSES = 8;
// How loud his bells and slaps are while the globe is shaken, or nobody would hear the water.
const UNDER = 0.4;
// How much of the globe's own movement his flesh feels.
const FEELS = 0.075;
// Snow comes loose where he wobbles harder than this, times Earth's pull: [region of meter.js, how hard]. A laugh is just enough. From
// each place a lump goes every LOOSE_S seconds, sooner the harder it wobbles but never sooner than AT_ONCE, while this much lies there.
const LOOSE = {
  hat: ["bobble", 7], beard: ["beard", 12], shoulder_L: ["shoulder_L", 2], shoulder_R: ["shoulder_R", 2],
  chest_L: ["chest_L", 1.15], chest_R: ["chest_R", 1.15], belly: ["belly_low", 3.2], arm_L: ["shoulder_L", 4], arm_R: ["shoulder_R", 4],
};
const LOOSE_S = 0.42, AT_ONCE = 0.2, LOOSE_LIES = 0.16;
// Half of the snow is gone after so many seconds, on skin and on wool or hair; and he is dry again after so many.
const THAWS = { chest_L: 26, chest_R: 26, belly: 24, shoulder_L: 30, shoulder_R: 30, arm_L: 34, arm_R: 34, beard: 90, hat: 150 }, DRIES = 40;
// How strongly his hair feels the water, m/s² for a metre a second, and the water another toy's wind.
const STREAMS = 42, BLOWS = 0.05;
// How long he is held up at a time while all this is worked out, milliseconds.
const PIECE_MS = 8;

let globe = null;
// Who wants less motion sees the globe itself move this much less; the snow in it is shaken all the same.
const still = matchMedia("(prefers-reduced-motion: reduce)"), CALMER = 0.3;

// What takes long to work out, in pieces: a generator that rests after each of them.
function* workOut(mine, { body, hat, trim_core: trim, shorts }) {
  const him = mine.him = shapeOf([body, hat, trim, shorts]), level = mine.level = quality;
  yield;
  mine.solid = (x, y, z) => him.has(x, y, z) || y < ground(x, z) - 0.02;
  mine.flow = new Flow(CELLS[level], middle, radius, mine.solid, FLAKES[level]);
  yield* surveyed();
}

// Does that between the pictures, a little at a time, so that he goes on moving, for as long as it is wanted.
async function atLeisure(work, wanted) {
  for (let done = false; !done && wanted();) {
    for (const end = performance.now() + PIECE_MS; !done && performance.now() < end;) ({ done } = work.next());
    await new Promise((goOn) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => { port1.close(); goOn(); };
      port2.postMessage(0);
    });
  }
}

export async function start({ parts, prepare }) {
  const mine = globe = { shown: 0, jolts: 0, quiet: 0, wild: 0, loose: {}, heldUp: 0, hops: [], bubble: [0, 0], ready: false }, wanted = () => globe === mine;
  const [glass] = await Promise.all([openGlass(BY, wanted), atLeisure(workOut(mine, parts), wanted)]);
  if (!wanted()) return void glass?.close();
  // a replay may be on the stage: then nobody tells the globe to come, and nothing of it is to be seen
  fade(0);
  const { level, him, flow } = mine, flakes = new Flakes(FLAKES[level], { flow, him, middle, radius, ground }), snow = snowOn(BY), box = new Box(BY), held = new Held(clonk);
  // before the shot, which leaves room for it
  dock(BY, holdButton({ label: "Hold to shake", icon: "snowglobe", key: "s", onHold: (on) => held.shake(on) }));
  const slides = new Slides(LUMPS[level], { him, whereIs, ground, flakes }), shot = new Shot(BY);
  const things = { drifts: drawDrifts(ground), lumps: drawLumps(LUMPS[level]), bits: drawFlakes(flakes), crystal: drawCrystal() };
  Object.assign(mine, { flakes, snow, box, held, slides, shot, glass, things, live: moves(BY) });
  mine.act = new Acting({ by: BY, box, held, glass, crystal: things.crystal, push: (share, seconds) => shot.near(share, seconds), shed, puff,
    loosen: (where, push) => comesLoose(where, 0.5, push) });
  mine.hands = new Hands({ by: BY, now, held, snow, slides, act: mine.act, puff });
  things.crystal.renderOrder = 110;
  mine.look = () => glass.look();
  beforeDrawing.add(mine.look);
  wind(BY, stream);
  mine.hush = onSound((on) => on && prepareSounds(...SOUNDS));
  // on the stage only when the graphics card is ready for them
  const seen = [...Object.values(things).map((one) => [one, addFront]), [glass.sheet, addOver]];
  await Promise.all(seen.map(([one]) => prepare(one)));
  for (const [one, add] of seen) {
    const away = add(BY, one);
    // turned off meanwhile
    if (!wanted()) away();
  }
  if (!wanted()) return;
  if (!still.matches) {
    held.grab();
    mine.heldUp = HELD_UP;
  }
  mine.act.arrive();
  mine.ready = true;
}

// The globe comes down on the table.
function clonk(speed) {
  const { flakes, act } = globe, hard = min(1, speed / 1.6);
  play("clonk", { by: BY, gain: 0.15 + 0.75 * hard, rate: 1.12 - 0.12 * hard });
  if (speed < 0.6) return;
  flakes.lift(round(0.10 * flakes.count * hard), 0.45);
  strike(BY, "belly_high", 0.55 * hard);
  strike(BY, "beard", 0.4 * hard);
  if (!act.busy && speed > 1) play("oof", { by: BY, gain: 0.6, at: now() + 0.06 });
}

// Sets flakes free in the water, which goes along with them.
function puff(count, [x, y, z], wide, [vx, vy, vz], wild) {
  const { flakes, flow } = globe;
  flakes.throwUp(round(count * min(1, flakes.count / 4000)), [x, y, z], wide, [vx, vy, vz], wild);
  if (count > 5) flow.push(x, y, z, max(0.12, 2.5 * wide), vx, vy, vz, 0.5);
}

// Lets go of the lump of snow that is thickest somewhere on him.
function comesLoose(where, share, push) {
  const { snow, slides, him } = globe, place = snow.thickest(where);
  if (!place) return;
  const litres = snow.take([place[0], place[1], 0.05], share);
  if (litres < 0.0006) return;
  const at = [place[0], place[1], max(place[2], him.front(place[0], place[1]))];
  slides.add(at, min(0.045, 0.011 + 1.7 * litres), push, where === "hat" ? ontoBelly : null);
  puff(round(2500 * litres), [at[0], at[1], at[2] + 0.02], 0.05, [push[0], 0.1, 0.2], 0.25);
}

// What was on his hat lands on his belly, and stays there.
function ontoBelly(x, y, size, speed, onGround) {
  if (onGround || y > 0.06) return false;
  const { snow, act } = globe;
  snow.lay([x, y, 1.7 * size], 12 * size);
  strike(BY, [x, y, 0.3], min(0.8, 14 * size), { way: [0, -0.7, -0.3], over: 0.10 });
  play("snow", { by: BY, gain: 0.7 });
  if (!act.busy) act.look([x, y], 1.4, 12);
  return true;
}

function shed(share) {
  const { snow } = globe;
  for (const where of Object.keys(LOOSE)) {
    for (let k = 0; k < 2; k++) {
      const place = snow.thickest(where);
      if (!place) break;
      const out = place[0] > 0 ? 1 : -1;
      comesLoose(where, share, [out * (0.4 + 0.5 * k), 0.1]);
      puff(45, [place[0], place[1], place[2] + 0.03], 0.10, [out * 0.7, 0.5, 0.9], 0.6);
    }
  }
  snow.take(undefined, share);
}

// His beard and fur go with the water. This is asked for thousands of places a picture.
const water = new Float32Array(3);
function stream(x, y, z, push) {
  if (!(globe?.wild > 0.05)) return;
  globe.flow.at(x, y, z + 0.05, water);
  push.x += STREAMS * water[0];
  push.y += STREAMS * water[1];
  push.z += STREAMS * water[2];
}

export function update(dt, his) {
  const { ready, shot, going } = globe;
  if (!going) shot?.update(dt);
  if (!ready) return;
  if (quality > globe.level) lighten();
  const { held, glass, act, box, things, flakes, slides, hands } = globe;
  if (going) {
    going.t += dt;
    globe.shown = min(globe.shown, 1 - min(1, max(0, (going.t - GOES[0]) / (GOES[1] - GOES[0]))));
    if (going.t > GONE) going.done();
  } else globe.shown = min(1, globe.shown + dt / COMES);
  const share = globe.shown * globe.shown * (3 - 2 * globe.shown);
  glass.show(share);
  fade(share);
  if (globe.heldUp > 0) {
    const t = min(1, 1.5 * (1 - (globe.heldUp -= dt) / HELD_UP));
    if (hands.fingers.size) globe.heldUp = 0;
    else if (globe.heldUp > 0) held.pull(0, UP * t * t * (3 - 2 * t));
    else {
      held.let();
      shot.frame(0.8);
    }
  }
  if (his > 0) go(his);
  act.update(his);
  box.update(now());
  const seen = still.matches ? CALMER : 1;
  glass.move(seen * held.x, seen * held.y, seen * held.roll);
  things.drifts.sink(0.028 * (1 - min(1, flakes.lying / flakes.count)));
  slides.draw(things.lumps);
  glitter(now());
  things.bits.show(now());
}

// The page has made him coarser because it was all too much: the globe goes along, and its water flows on.
function lighten() {
  const { flakes, flow, slides, glass } = globe;
  globe.level = quality;
  flakes.keep(FLAKES[quality]);
  slides.keep(LUMPS[quality]);
  globe.flow = flakes.flow = new Flow(CELLS[quality], middle, radius, globe.solid, FLAKES[quality]).after(flow);
  if (quality > FINEST) glass.plain();
}

// While it is shaken one hears the water, and his own sounds under it.
function quieten(on) {
  if (Boolean(globe.quietened) === on) return;
  globe.quietened = on;
  duck(BY, on ? UNDER : null, on ? 0.1 : 1);
}

function go(his) {
  const { held, flow, flakes, snow, slides, act, glass, bubble, hands } = globe;
  // the globe in the hand
  const [wasX, wasY] = [held.vx, held.vy];
  for (let left = his; left > 1e-6; left -= 1 / 120) held.step(min(left, 1 / 120));
  // his laughing makes it hop, which is no storm
  const byHand = held.had || (held.up && globe.hops.length === 0), [gx, gy] = [held.vx - wasX, held.vy - wasY];
  const feels = still.matches ? CALMER * FEELS : FEELS;
  if (byHand) nudge(null, -feels * gx, -feels * gy, 0, hands.fingers.size ? "" : BY);
  for (const hop of globe.hops) if (now() > hop.at) held.hop(hop.speed);
  globe.hops = globe.hops.filter((hop) => now() <= hop.at);
  const thrown = [drive.x, drive.y, drive.z];
  if (byHand) {
    thrown[0] -= gx / his;
    thrown[1] -= gy / his;
  }
  const hard = hypot(...thrown), fall = [falls.x + thrown[0], falls.y + thrown[1], falls.z + thrown[2]];

  // the storm
  if (hard > STIRS) {
    flakes.lift(round(flakes.count * his * min(1.5, hard / ALL)), LIFTS);
    flow.stir(his, ...thrown);
    sloshes(thrown[0], hard);
    const roused = globe.jolts > ROUSES;
    if ((globe.jolts += hard * his) > ROUSES && !roused) flakes.renew();
    if (!globe.going) {
      quieten(true);
      if (globe.jolts > ROUSES) act.shaken();
    }
    globe.quiet = 0;
  } else if ((globe.quiet += his) > CALM) {
    quieten(false);
    if (!held.up) {
      if (globe.jolts > ROUSES && !globe.going) act.calm();
      globe.jolts = 0;
    }
  }
  jostle(his);
  if (winds.size > 1) flow.blow(his, [...winds].filter((fn) => fn !== stream), BLOWS, now());
  flakes.tell();
  flow.step(his, fall);
  globe.wild = flow.fastest;
  const many = 5000 / flakes.count;
  let landed = 0;
  const lies = (x, y, old) => {
    flakes.lying++;
    if (!old) landed++;
    snow.lay([x, y, SPOT], (old ? AGAIN : LEAVES) * many);
  };
  const steps = his > 0.04 ? 2 : 1;
  for (let k = 0; k < steps; k++) flakes.step(his / steps, fall, lies);
  if (landed) snow.lay(undefined, FINE * many * landed);
  slides.step(his, fall);

  // the bubble stays on top, wherever that is
  const top = held.roll * -1 + 0.012 * thrown[0];
  bubble[1] += ((top - bubble[0]) * 60 - bubble[1] * 5) * his;
  bubble[0] += bubble[1] * his;
  glass.bubble(bubble[0]);

  thaw(his, hard);
}

// What wobbles stirs the water and loses its snow.
function jostle(his) {
  const { live, flow, snow, loose } = globe, { regions } = live;
  for (const [region, x, y, z] of [["chest_L", 0.12, 0, 0.30], ["chest_R", -0.12, 0, 0.30], ["belly_high", 0, -0.15, 0.40], ["belly_low", 0, -0.28, 0.42]]) {
    const { speed } = regions[region];
    if (speed > 0.5) flow.push(x, y, z, 0.16, 0.6 * x * speed, 0.35 * speed, 0.7 * speed, min(0.5, 6 * his));
  }
  for (const [where, [region, most]] of Object.entries(LOOSE)) {
    const { g } = regions[region];
    if ((loose[where] = (loose[where] ?? 0) - his) > 0 || g < most) continue;
    loose[where] = max(AT_ONCE, LOOSE_S * most / g) * (0.6 + 0.8 * Math.random());
    if (snow.amount(where) > LOOSE_LIES) comesLoose(where, 0.9, [0.3 * (Math.random() - 0.5), 0.05]);
  }
}

// Water that is thrown the other way is heard.
function sloshes(x, hard) {
  const way = abs(x) > 8 ? Math.sign(x) : 0;
  if (!way || way === globe.way) return;
  globe.way = way;
  play("slosh", { by: BY, gain: min(0.7, 0.024 * hard), pan: 0.4 * way, rate: 0.9 + 0.25 * Math.random() });
}

function thaw(his, hard) {
  if (hard > STIRS) return;
  const { snow } = globe;
  globe.warm = (globe.warm ?? 0) + his;
  if (globe.warm < 0.2) return;
  for (const [where, half] of Object.entries(THAWS)) snow.melt(where, 1 - 0.5 ** (globe.warm / half));
  snow.dry(1 - 0.5 ** (globe.warm / DRIES));
  globe.warm = 0;
}

// He laughs, and the globe hops on the table.
export function laugh() {
  if (globe?.ready && !still.matches) globe.hops = LAUGH.map(([at, hard]) => ({ at: now() + at + 0.05, speed: 0.42 * hard }));
}

export function pause() {
  if (!globe?.ready) return;
  const { shot, act, hands, glass, things } = globe;
  act.leave();
  hands.close();
  shot.give();
  quieten(false);
  glass.show(0);
  for (const one of Object.values(things)) one.visible = false;
}

export function resume() {
  if (!globe?.ready) return;
  const { shot, things, hands } = globe;
  hands.open();
  shot.take();
  for (const [name, one] of Object.entries(things)) one.visible = name !== "crystal";
}

// Turned off, it goes as it came. For those who want less motion the camera cuts, and so does the globe.
export function leave() {
  if (!globe?.ready || still.matches) return undefined;
  const { shot, act, hands, held } = globe;
  undock(BY);
  act.leave();
  hands.close();
  held.drop();
  shot.give();
  quieten(false);
  globe.heldUp = 0;
  return new Promise((done) => { globe.going = { t: 0, done }; });
}

export function stop() {
  const { shot, hands, glass, look, hush, things } = globe ?? {};
  globe = null;
  undock(BY);
  shot?.close();
  hands?.close();
  glass?.close();
  things?.crystal.close();
  hush?.();
  beforeDrawing.delete(look);
}
