// What is heard. Nothing sounds until the visitor presses the sound button. Then every sound is worked out on the spot
// (voice.js, waves.js), a little at a time between two pictures, so that he goes on moving, and played in one small wooden
// room (echo.js) through one gentle limiter. All of this may be called at any time: with the sound off, or for a sound that
// is not worked out yet, nothing happens.
//
//   playBoink(speed, where)   something soft is struck or meets something soft: how fast, in metres a second, and on what,
//                             from high to low "chest", "thigh" or "belly"
//   playSlap(speed)           the belly comes down on belt and thighs: a smack, and its own low boink under it
//   ringBell(speed, side)     the loose ball knocks against its bell: side 1 his left, -1 his right
//   playLaugh()               ho ho ho, in time with LAUGH of physics.js
//
// For the toys:
//   play(name, options)       one of SOUNDS below, or one of your own. Options, all optional: by, the toy's name, whose
//                             channel it goes through; gain (1); rate (1), how much faster and higher; hz, the pitch to play
//                             it at instead, for sounds that have one; pan, -1 the viewer's left to 1 the right; at, when, by
//                             now(), exact to the sample; take, which version, else any; fade, seconds to come in. Returns
//                             null if it cannot be heard, else { set, stop }: set({ gain, rate, pan }, seconds) goes there
//                             smoothly, stop(seconds) fades it out. Sounds that go round play on until they are stopped.
//   channel(by, gain, seconds)  how loud all that the toy plays is, 1 to begin with
//   duck(by, gain, seconds)   how loud the page's own sounds are (boinks, slaps, bells, laughs) while the toy plays something:
//                             1 is as usual, null gives it back
//   addSound(name, sound)     a sound of your own, described as in SOUNDS; make is a generator function, see signal.js
//   prepare(...names)         has sounds worked out ahead, so that the first one is not missed
//   now()                     seconds, by the clock that everything keeps time by (clock.js): for beats, give play an `at` a
//                             tenth of a second or so ahead
//   onSound(fn)               fn(on) when the button turns the sound on or off, and at once if it is on. Returns a function
//                             that ends it.
//   mixer(by)                 { context, input } for nodes of your own: what goes into input goes through the toy's channel and
//                             gets the room and the limiter. null while the sound is off. inRealTime(at) of clock.js says when
//                             a time is for these nodes; in slow motion they are yours to slow, see onPace
// In slow motion (pace of clock.js) everything that sounds is slower and deeper, and what is yet to come comes later.
import { inRealTime, now, onCard, onPace, runWith, speed } from "./clock.js";
import { echoes } from "./echo.js";
import { LAUGH } from "./physics.js";
import { onReturn } from "./toys.js";
import { hoHoHo, say } from "./voice.js";
import { boink, chime, pop, rain, shake, shutter, sleighBell, slap, snow, thump, thunder, whoosh, wind } from "./waves.js";

// The sounds: make(rate, take) works one out, once for each of takes, which are different versions of it. hz: the pitch it
// is made at. Most have nothing above 12 kHz and are made at half the usual rate; fine ones are not. round: it goes round
// and round.
const SOUNDS = new Map(Object.entries({
  laugh: { make: (rate, take) => hoHoHo(rate, LAUGH, take), takes: [1, 2, 3, 4] },
  // soft, middling and hard ones, which playBoink, playSlap and ringBell choose from
  chest: { make: boink, takes: [{ hz: 122, hard: 0.3 }, { hz: 128, hard: 0.65 }, { hz: 135, hard: 1 }] },
  belly: { make: boink, takes: [{ hz: 84, hard: 0.3 }, { hz: 90, hard: 0.65 }, { hz: 97, hard: 1 }] },
  slap: { make: slap, takes: [{ hard: 0.3, take: 1 }, { hard: 0.65, take: 2 }, { hard: 1, take: 3 }] },
  bell_left: { make: sleighBell, takes: [0.2, 0.55, 1].map((hard) => ({ bell: 0, hard })), fine: true },
  bell_right: { make: sleighBell, takes: [0.2, 0.55, 1].map((hard) => ({ bell: 1, hard })), fine: true },
  // to play tunes on
  boink: { make: boink, takes: [{ hz: 110, hard: 0.7 }], hz: 110 },
  chime: { make: chime, takes: [{ hz: 1046.5 }], hz: 1046.5, fine: true },
  ho: { make: (rate, take) => say(rate, "ho", take), takes: [1], hz: 110 },
  // to keep time with
  thump: { make: thump, takes: [{}] },
  shake: { make: shake, takes: [{ take: 1 }, { take: 2 }, { take: 3 }], fine: true },
  // what he says
  oof: { make: (rate, take) => say(rate, "oof", take), takes: [1, 2] },
  ooh: { make: (rate, take) => say(rate, "ooh", take), takes: [1] },
  hey: { make: (rate, take) => say(rate, "hey", take), takes: [1, 2] },
  mmm: { make: (rate, take) => say(rate, "mmm", take), takes: [1] },
  brr: { make: (rate, take) => say(rate, "brr", take), takes: [1] },
  phew: { make: (rate, take) => say(rate, "phew", take), takes: [1] },
  // the world
  whoosh: { make: whoosh, takes: [{}] },
  pop: { make: pop, takes: [{}], hz: 420 },
  shutter: { make: shutter, takes: [{}], fine: true },
  snow: { make: snow, takes: [{ take: 1 }, { take: 2 }, { take: 3 }] },
  thunder: { make: thunder, takes: [{ take: 8 }, { take: 5 }, { take: 13 }] },
  wind: { make: wind, takes: [{}], round: true },
  rain: { make: rain, takes: [{}], round: true, fine: true },
}));
// Worked out as soon as the sound is on, in this order.
const FIRST = [["chest", 1], ["bell_left", 1], ["bell_right", 1], ["laugh", 0], ["slap", 1], ["belly", 1], ["chest"], ["belly"], ["slap"], ["bell_left"], ["bell_right"], ["laugh"]];

const HALF_RATE = 24000, SLICE_MS = 4, REST_MS = 7;
// How much of the room is heard; how loud all of it is; seconds to turn it on and off without a click.
const ROOM = 0.34, LOUD = 0.85, TURN_S = 0.04;
// The usual speeds of a boink, a slap and a knock, in metres a second, and the shortest time between two.
const USUAL = { boink: 0.45, slap: 0.7, knock: 0.35 }, GAP = { boink: 0.10, slap: 0.16, knock: 0.028 };

// Seconds that a sound may be off by before it is worth starting it again when the pace changes.
const SOON = 0.004;

const button = document.getElementById("sound");
const alive = new Set(), waiting = [], listeners = new Set(), next = {}, channels = new Map(), ducks = new Map();
let context = null, input = null, master = null, on = false, busy = false;

export { now };
export const mixer = (by = "") => (on ? { context, input: channelOf(by).node } : null);
const audible = () => on && onCard() && context.state === "running" && !document.hidden;

export function onSound(fn) {
  listeners.add(fn);
  if (on) fn(true);
  return () => listeners.delete(fn);
}

// ---- the channels. The page's own sounds have the one without a name.

function channelOf(by) {
  if (!channels.has(by)) channels.set(by, { gain: 1, node: null });
  const one = channels.get(by);
  if (context && !one.node) {
    one.node = new GainNode(context, { gain: one.gain });
    one.node.connect(input);
  }
  return one;
}

const glide = (param, value, seconds) => param.setTargetAtTime(value, context.currentTime, Math.max(0.004, seconds / 3));

export function channel(by, gain, seconds = 0.1) {
  const one = channelOf(by);
  one.gain = gain;
  if (one.node) glide(one.node.gain, gain, seconds);
}

export function duck(by, gain, seconds = 0.3) {
  if (gain === null) ducks.delete(by);
  else ducks.set(by, gain);
  channel("", Math.min(1, ...ducks.values()), seconds);
}

// A toy that is turned off falls silent at once.
onReturn((by) => {
  if (ducks.has(by)) duck(by, null);
  for (const voice of alive) if (voice.by === by) voice.stop(0.1);
  const { node } = channels.get(by) ?? {};
  channels.delete(by);
  if (!node) return;
  glide(node.gain, 0, 0.1);
  setTimeout(() => node.disconnect(), 400);
});

export function addSound(name, sound) {
  SOUNDS.set(name, { takes: [{}], ...sound });
}

// ---- working the sounds out

const wantAll = (name) => SOUNDS.get(name)?.takes.forEach((_, take) => want(name, take));

// What a toy asks for goes before all that is waiting already.
export function prepare(...names) {
  const before = waiting.length;
  names.forEach(wantAll);
  waiting.unshift(...waiting.splice(before));
}

// Puts one version of a sound on the list of what is to be worked out, at its head if somebody is waiting for it.
function want(name, take, soon = false) {
  const sound = SOUNDS.get(name), made = (sound.made ??= []);
  if (!made[take]) {
    made[take] = "waiting";
    waiting.push({ sound, take, start: () => sound.make(rateOf(sound), sound.takes[take]), done: (data) => { made[take] = bufferOf(rateOf(sound), data); } });
  }
  if (soon) waiting.sort((a, b) => (b.sound === sound && b.take === take) - (a.sound === sound && a.take === take));
  if (on && !busy) work();
}

const rateOf = (sound) => (sound.fine ? context.sampleRate : HALF_RATE);

function bufferOf(sampleRate, ...channels) {
  const buffer = new AudioBuffer({ length: channels[0].length, sampleRate, numberOfChannels: channels.length });
  channels.forEach((data, k) => buffer.copyToChannel(data, k));
  return buffer;
}

function work() {
  const until = performance.now() + SLICE_MS;
  while (waiting.length && performance.now() < until) {
    const job = waiting[0];
    try {
      const { done, value } = (job.steps ??= job.start()).next();
      if (!done) continue;
      job.done(value);
    } catch (error) {
      // one that fails stays silent and does not hold up the others
      console.error("a sound could not be made:", error);
    }
    waiting.shift();
  }
  busy = on && waiting.length > 0;
  if (busy) setTimeout(work, REST_MS);
}

// ---- playing them

export function play(name, { by = "", gain = 1, rate = 1, hz = 0, pan = 0, at = 0, take = null, fade = 0 } = {}) {
  const sound = SOUNDS.get(name);
  if (!sound || !audible()) return null;
  const version = take ?? pick(sound), buffer = sound.made?.[version];
  if (!(buffer instanceof AudioBuffer)) {
    want(name, version, true);
    return null;
  }
  const level = new GainNode(context, { gain: fade ? 0 : gain }), place = new StereoPannerNode(context, { pan });
  const voice = { by, at: Math.max(at, now()), rate: hz ? hz / sound.hz : rate, source: null, begin, stop, over: false };
  level.connect(place).connect(channelOf(by).node);
  alive.add(voice);
  begin();
  function begin() {
    const start = Math.max(inRealTime(voice.at), context.currentTime), source = new AudioBufferSourceNode(context, { buffer, loop: Boolean(sound.round) });
    if (voice.source) {
      voice.source.onended = null;
      voice.source.stop();
      voice.source.disconnect();
    }
    voice.source = source;
    source.playbackRate.value = voice.rate * speed();
    if (fade) level.gain.cancelScheduledValues(0).setValueAtTime(0, 0).setTargetAtTime(gain, start, fade / 3);
    source.connect(level);
    source.start(start);
    source.onended = () => {
      alive.delete(voice);
      place.disconnect();
    };
  }
  function stop(seconds = 0.06) {
    voice.over = true;
    glide(level.gain, 0, seconds);
    voice.source.stop(context.currentTime + 2 * seconds + 0.02);
  }
  return {
    set(to, seconds = 0.06) {
      if (to.gain !== undefined) glide(level.gain, to.gain, seconds);
      if (to.pan !== undefined) glide(place.pan, to.pan, seconds);
      if (to.rate !== undefined) glide(voice.source.playbackRate, (voice.rate = to.rate) * speed(), seconds);
    },
    stop,
  };
}

// Any version that is ready, but not the same twice running.
function pick(sound) {
  const ready = sound.takes.map((_, k) => k).filter((k) => sound.made?.[k] instanceof AudioBuffer);
  const others = ready.length > 1 ? ready.filter((k) => k !== sound.last) : ready;
  return (sound.last = others[Math.floor(Math.random() * others.length)] ?? 0);
}

// What sounds already goes at the new pace; what is yet to come starts when it is due now.
onPace((pace) => {
  for (const voice of alive) {
    if (inRealTime(voice.at) < context.currentTime + SOON) glide(voice.source.playbackRate, voice.rate * pace, 0.03);
    else if (!voice.over) voice.begin();
  }
});

// True if enough time has passed since the last sound of this kind, and then counts from now.
function free(kind, key = kind) {
  if (!audible() || context.currentTime < (next[key] ?? 0)) return false;
  next[key] = context.currentTime + GAP[kind];
  return true;
}

// How hard something was at a speed, from 0 to 1: about two thirds at the usual one, and slowly nearer to 1 above it.
const hardness = (kind, speed) => 1 - Math.exp(-Math.max(0, speed) / USUAL[kind]);
const step = (hard) => (hard < 0.36 ? 0 : hard < 0.72 ? 1 : 2);
const about = (spread) => 1 + spread * (Math.random() * 2 - 1);

export function playBoink(speed, where = "chest") {
  if (!free("boink")) return;
  const hard = hardness("boink", speed), thigh = where === "thigh";
  play(where === "chest" ? "chest" : "belly", { take: step(hard), gain: 0.30 + 0.42 * hard, rate: (0.97 + 0.06 * hard) * about(0.02) * (thigh ? 1.18 : 1) });
}

export function playSlap(speed) {
  if (!free("slap")) return;
  const hard = hardness("slap", speed), take = step(hard);
  play("slap", { take, gain: 0.14 + 0.50 * hard, rate: about(0.05) });
  // and all that belly goes on wobbling
  play("belly", { take, gain: 0.12 + 0.34 * hard, rate: (0.97 + 0.06 * hard) * about(0.02), at: now() + 0.015 });
}

export function ringBell(speed, side = 1) {
  if (!free("knock", side)) return;
  const hard = hardness("knock", speed);
  play(side > 0 ? "bell_left" : "bell_right", { take: step(hard), gain: 0.04 + 0.26 * hard ** 1.3, rate: about(0.004), pan: 0.35 * side });
}

export function playLaugh() {
  play("laugh", { gain: 0.95, rate: about(0.015) });
}

// ---- the room, the limiter and the button

function open() {
  // without this an iPhone whose ring switch is on silent plays nothing
  if (navigator.audioSession) navigator.audioSession.type = "playback";
  context = new AudioContext({ latencyHint: "interactive" });
  const told = () => runWith(context, context.state === "running");
  context.addEventListener("statechange", told);
  told();
  input = new GainNode(context);
  master = new GainNode(context, { gain: 0 });
  const room = new ConvolverNode(context, { disableNormalization: true }), wet = new GainNode(context, { gain: ROOM });
  // it turns down what is too loud before anyone notices, and what still gets past it is rounded off, not cut
  const limiter = new DynamicsCompressorNode(context, { threshold: -9, knee: 9, ratio: 10, attack: 0.003, release: 0.18 });
  const curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i - 512) / 256));
  const half = new GainNode(context, { gain: 0.5 }), rounded = new WaveShaperNode(context, { curve, oversample: "2x" });
  input.connect(limiter);
  input.connect(room).connect(wet).connect(limiter);
  limiter.connect(half).connect(rounded).connect(master).connect(context.destination);
  waiting.unshift({ start: () => echoes(context.sampleRate), done: (sides) => { room.buffer = bufferOf(context.sampleRate, ...sides); } });
  for (const [name, take] of FIRST) {
    if (take === undefined) wantAll(name);
    else want(name, take);
  }
}

function turn(to) {
  on = to;
  button.setAttribute("aria-pressed", String(on));
  button.title = on ? "Mute sound" : "Turn sound on";
  master.gain.cancelScheduledValues(0);
  master.gain.setTargetAtTime(on ? LOUD : 0, context.currentTime, TURN_S / 3);
  if (on) {
    context.resume().catch(() => turn(false));
    if (!busy) work();
  } else {
    // what is cut short now is not to go on when the sound comes back
    for (const voice of alive) if (!voice.source.loop) voice.stop(TURN_S);
    setTimeout(() => !on && context.suspend(), 3000 * TURN_S);
  }
  for (const fn of listeners) {
    try {
      fn(on);
    } catch (error) {
      // a toy that fails does not take the sound from all the others
      console.error("a toy could not follow the sound button:", error);
    }
  }
}

// Quiet while nobody looks. A phone call stops the sound, too, and it needs a touch to come back.
function wake() {
  if (!on) return;
  if (document.hidden) context.suspend();
  else if (context.state !== "running") context.resume().catch(() => {});
  // iPhones: it says running and stands still; only stopping and starting it helps
  else if (!onCard()) context.suspend().then(() => on && context.resume()).catch(() => {});
}
document.addEventListener("visibilitychange", wake);
document.addEventListener("pointerdown", wake);

if (button) {
  button.hidden = !window.AudioContext;
  button.addEventListener("click", () => {
    try {
      if (!context) open();
      turn(!on);
    } catch (error) {
      console.warn("no sound:", error);
      on = false;
      button.hidden = true;
    }
  });
}
