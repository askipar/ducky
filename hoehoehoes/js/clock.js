// The one clock that toys keep time by. It runs with the sound card while the sound is on and with the page while it is
// off, slower while he is in slow motion, stands still while nobody looks, and never jumps. Whenever a toy asks for
// something `at` a time, or is told the time, it is this clock's.
//
//   now()                  its seconds at this moment
//   pace(by, to, seconds)  slow motion: 1 is as usual, 0.05 the slowest; it gets there smoothly in so many real seconds.
//                          null gives it back. Where several toys ask, the slowest counts
//   speed()                how fast time goes at this moment, 0.05 to 1
//   onPace(fn)             fn(speed) whenever that changes. Returns a function that ends it
//   inRealTime(at)         when that will be on the sound card's own clock, for nodes of your own: see mixer() of sound.js
import { Glide } from "./glide.js";
import { onReturn } from "./toys.js";

const SLOWEST = 0.05, PACE_S = 0.35;
// Sound is heard this much after the card has it, at most that is made up for, and a picture is seen SEEN seconds after it
// is drawn. The time of a frame follows the clock smoothly, CATCH of the way a second, and jumps over more than GAP. A
// card that says the same for STUCK seconds has gone to sleep, and the page's clock takes over until it wakes up.
const LATEST = 0.3, SEEN = 0.012, CATCH = 3, GAP = 0.4, STUCK = 0.3;

const wishes = new Map(), listeners = new Set(), slowing = new Glide(0);
let given = null, known = null, card = null, halted = false, base = 0, since = 0, rate = 1, heard = 0, silent = 0;

const source = () => (halted ? 0 : card ? card.currentTime : performance.now() / 1000);
export const now = () => base + (source() - since) * rate;
export const speed = () => rate;
// While the card stands still, so does its clock: what is due now is then due as soon as it goes on.
export const inRealTime = (at) => (card || !known ? since + (at - base) / rate : known.currentTime + (at - now()) / rate);
// True while the sound card keeps the time.
export const onCard = () => card !== null;

// Goes on from here at another rate or by another source.
function turnTo(newCard, newRate, newHalted = halted) {
  const goesOn = newCard && newCard !== card;
  base = now();
  [card, rate, halted] = [newCard, newRate, newHalted];
  since = source();
  // what was handed to the card while it stood still is due at another of its times now
  if (goesOn) for (const fn of listeners) fn(rate);
}
since = source();
document.addEventListener("visibilitychange", () => turnTo(card, rate, document.hidden));

// For sound.js: the audio context, and whether it runs.
export function runWith(context, runs) {
  known = context;
  given = runs ? context : null;
  silent = 0;
  if (given !== card) turnTo(given, rate);
}

export function onPace(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function pace(by, to, seconds = PACE_S) {
  if (to === null) wishes.delete(by);
  else wishes.set(by, Math.min(1, Math.max(SLOWEST, to)));
  // by halves and quarters, not by sums: 0.1 is as far from 0.2 as 0.5 is from 1
  slowing.to(Math.log(Math.min(1, ...wishes.values())), seconds);
}
onReturn((by) => wishes.has(by) && pace(by, null));

// What the frame that is being made covers on this clock, as it will be seen and heard. The steps of the simulation are
// spread evenly over it, so whatever goes by the clock stays in time however slowly the pictures come.
export const frame = { from: 0, to: 0 };

// Main.js: a new frame, so many real seconds after the last one.
export function tick(seconds) {
  if (given) {
    const at = given.currentTime;
    silent = at === heard ? silent + seconds : 0;
    heard = at;
    const awake = silent < STUCK ? given : null;
    if (awake !== card) turnTo(awake, rate);
  }
  if (slowing.step(seconds)) {
    turnTo(card, Math.exp(slowing.at));
    for (const fn of listeners) fn(rate);
  }
  const late = card ? Math.min(LATEST, card.outputLatency || card.baseLatency || 0) : 0, due = now() + (SEEN - late) * rate;
  const guess = frame.to + seconds * rate, off = due - guess;
  const to = Math.abs(off) > GAP ? due : guess + off * Math.min(1, seconds * CATCH);
  frame.from = Math.min(frame.to, to);
  frame.to = to;
}
