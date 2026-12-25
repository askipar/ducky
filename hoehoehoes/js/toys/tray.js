// The tin of tricks, which is the way in to the toys, and all that toys may put on the screen. Markup and styles are in
// index.html. The tin fills itself from the register (toys.js); while that is empty there is no button for it.
//
// For the toys, at any time:
//   dock(name, element)   shows the controls of the toy of that name in the strip over the footer. The newest are seen; when
//                         they go, the ones before are back. There is room for 76 px of height and, on a phone, 318 px of
//                         width. Focus goes to them if the toy was turned on from the keyboard.
//   undock(name)          takes them away. A toy that is turned off loses its place by itself.
//   chip(text, onTap, seconds, icon)
//                         an offer at the left edge, up to 20 letters, that goes away after 7 seconds, or so many. A new one
//                         takes the place of the last. Returns { drop() }.
//   caption(text, { who, seconds })
//                         a line or two of what is said, up to 75 letters on a phone, for as long as it takes to read or for
//                         so many seconds; Infinity waits for drop(), or for a toy to be turned off. who, the name of who
//                         says it, has only plain letters. A new one takes the place of the last. Returns { drop() }.
//   stageOnly(on)         takes everything but the picture and the caption away while a camera is on the move, and brings it back
//   onSkip(fn)            what a tap anywhere, Enter or Escape calls meanwhile, once; to be said again for every show. The next
//                         tap, or the first if there is no fn, brings everything back.
//
// To build controls with, for fingers, mouse and keyboard. Each returns an element to put in the strip. The callbacks are
// called when the visitor changes something, never when the toy does.
//   holdButton({ label, icon, key, onHold(held) })
//                         is on while it is held, or while that key is down anywhere on the page, " " for the space bar.
//                         Set its .fill from 0 to 1 for a ring round it. Controls that take letters themselves, such as a
//                         piano, say so with data-letters: while they are the ones to be seen, no other toy's button gets any.
//   dial({ label, stops, at, onTurn(name, index) })
//                         a wheel with a name at each stop. Its .at is the name it stands at, to read or to set.
//   slider({ label, min, max, step, at, show(value), onSlide(value) })
//                         a string of lights from 0 to 1, or min to max. show returns the words for a value. .at is the value.
//   choices({ label, names, at, onChoose(name, index) })
//                         a few names, one of them lit; .at is its name
// An icon is a name in ICONS, or the inside of an svg of 24 by 24 that is drawn in lines.
import { say } from "../hud.js";
import { onSound, play, prepare } from "../sound.js";
import { standOver } from "../stage.js";
import { allToys, isOn, onReturn, onToysChanged, turnOff, turnOn } from "../toys.js";

const ICONS = {
  snowglobe: '<circle cx="12" cy="9.700" r="7.200"/><path d="M7.800 15.600 6.200 19.700c-.3.800.2 1.500 1 1.500h9.600c.8 0 1.300-.7 1-1.500l-1.600-4.100M5.500 12.600c2.200-1.700 4.300-1 6.500-.4 2.200.6 4.300.6 6.400-.7M9 6.300v.01M12.600 8.200v.01M15 5.700v.01"/>',
  blower: '<circle cx="7.200" cy="13.700" r="4.700"/><path d="M4 10.200C4 6.900 5.300 5.300 7.700 5.300s3.600 1.300 3.500 3.900M11.700 12.300l8.900 1.700v4.300l-9.300-1.500M7.200 13.700v.01M14.700 8.600c0-3.200 2-5.300 6.200-5.700.3 4-1.800 6.300-5.300 6M14 9.900l4-4"/>',
  gravity: '<circle cx="12" cy="12" r="5"/><path d="M15.500 7.900A10.200 2.700-24 1 1 7.200 11.600M19.300 17.900v.01M4.600 5.600v.01"/>',
  replay: '<path d="M4.600 4.600v3.800h3.800M4.800 8.200a8 8 0 1 1-.7 5.400M10.600 9.900v5.200l4.300-2.600z"/>',
  slowmo: '<path d="M2.600 18.700h13.700c2.700 0 4.300-1.700 4.300-4.400v-3.800l1.500-2.900m-1.500 2.900-2-2.500M10.200 15.700a3.200 3.200 0 1 1 3.100-3.900c.2 1-.6 1.900-1.600 1.900-.8 0-1.400-.6-1.400-1.300"/><circle cx="10.200" cy="12.500" r="6.200"/>',
  instrument: '<ellipse cx="12" cy="10.900" rx="8" ry="3.200"/><path d="M4 10.900v6.300c0 1.900 3.600 3.400 8 3.400s8-1.500 8-3.400v-6.300M8.200 13.900v6M15.800 13.900v6M10.500 9.600 5.300 3.300M13.500 9.600l5.200-6.300"/>',
  carols: '<path d="M12 2.600c1.700 1.800 2.500 3 2.500 4.300a2.500 2.500 0 0 1-5 0c0-1.300.8-2.500 2.500-4.300zM12 9.400v2M9.500 17.700v-6.300h5v6.300M3.800 17.700h13.900c-.3 2.200-1.700 3.500-3.800 3.500H7.600c-2.100 0-3.500-1.300-3.800-3.500zM17.700 17.700a2 2 0 1 1-.4 1.900"/>',
  boogie: '<circle cx="11.600" cy="13.400" r="7.700"/><path d="M11.600 2.500v3.200M5.200 9.200h12.800M3.900 13.400h15.400M5.200 17.600h12.800M9.400 6.100 9 9.200M13.800 6.100l.4 3.100M7 9.200l-.4 4.200M11.600 9.200v4.200M16.200 9.200l.4 4.200M9 13.400l.2 4.200M14.200 13.400l-.2 4.200M11.600 17.600v3.500M20.600 2.900c.2 1.200.6 1.600 1.800 1.800-1.200.2-1.600.6-1.800 1.800-.2-1.200-.6-1.600-1.800-1.800 1.200-.2 1.600-.6 1.800-1.800z"/>',
};

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const { tricks, tin, tray, box, lid, ways, shut, off, dock: strip, caption: line, offer, skip } =
  Object.fromEntries(["tricks", "tin", "tray", "box", "lid", "ways", "shut", "off", "dock", "caption", "offer", "skip"].map((id) => [id, document.getElementById(id)]));
const { body } = document;

const make = (tag, className, more = {}) => Object.assign(document.createElement(tag), { className, ...more });
const draw = (icon) => (icon ? `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon] ?? icon}</svg>` : "");
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

// Takes an element from one state to another. With reduced motion it only fades, and fast.
const SOFT = "cubic-bezier(0.2, 0.9, 0.3, 1)", SPRING = "cubic-bezier(0.2, 1.3, 0.4, 1)";
function ease(element, from, to, { duration = 260, easing = SOFT, ...more } = {}) {
  const still = ({ opacity = 1 }) => ({ opacity });
  return element.animate(calm.matches ? [still(from), still(to)] : [from, to], { duration: calm.matches ? 80 : duration, easing, ...more });
}
const HERE = { opacity: 1, transform: "none" }, BELOW = { opacity: 0, transform: "translateY(0.75rem)" };

// Quiet, and only while the sound is on: the lid, a toy that comes and goes, a tooth of the wheel.
const SOUNDS = { lid: ["pop", { hz: 640, gain: 0.35 }], on: ["chime", { hz: 1568, gain: 0.12 }], off: ["chime", { hz: 1175, gain: 0.07 }], tick: ["pop", { hz: 1500, gain: 0.14 }] };
const sound = (what) => play(...SOUNDS[what]);
onSound((on) => on && prepare("pop", "chime"));

// ---- the tin

const tags = new Map();
const SWING = [{ transform: ["rotate(-6deg)", "rotate(4deg)", "rotate(-2deg)", "none"] }, { duration: 560, easing: "ease-in-out" }];
// How long the tin stays open after a toy was taken out or put away: time enough to see its tag change and to take another one,
// and longer after one was put away while there are others that may go as well.
const LINGER_MS = 600, LONGER_MS = 1600;

// A column for each heading of the register, and a tag in it for each toy.
function fill(toys) {
  for (const old of box.querySelectorAll(".kind")) old.remove();
  tags.clear();
  const kinds = new Map();
  for (const toy of toys) kinds.set(toy.heading ?? "More", [...(kinds.get(toy.heading ?? "More") ?? []), toy]);
  [...kinds].forEach(([heading, some], i) => {
    const kind = make("div", "kind", { role: "group" }), title = make("h3", "", { id: `kind-${i}`, textContent: heading });
    kind.setAttribute("aria-labelledby", title.id);
    kind.style.gridArea = `2 / ${i + 1}`;
    kind.append(title, ...some.map(tagFor));
    ways.before(kind);
  });
  // the ways out lie where the tin has room, under a column that is shorter than the others
  const long = [...kinds.values()].map((some) => some.length), short = Math.min(...long);
  ways.style.gridArea = short < Math.max(...long) ? `2 / ${long.indexOf(short) + 1}` : "3 / 1 / auto / -1";
  box.style.setProperty("--kinds", kinds.size);
}

function tagFor(toy) {
  const tag = make("button", "trick", { innerHTML: `${ICONS[toy.name] ? draw(toy.name) : tricks.innerHTML}<span></span>` });
  tag.lastChild.textContent = toy.label ?? toy.name;
  if (!toy.always) tag.setAttribute("aria-pressed", "false");
  // a click without a finger or a mouse comes from the keyboard
  tag.addEventListener("click", (e) => take(toy, e.detail === 0));
  tags.set(toy.name, tag);
  return tag;
}

// The toys that somebody took out of the tin.
const taken = () => allToys().filter(({ name, always }) => !always && isOn(name));

let leaving = 0, chosen = "";
const closeIn = (ms) => {
  clearTimeout(leaving);
  leaving = setTimeout(closeTin, ms);
};
function take(toy, byKey) {
  const { name, label = name, always } = toy, was = isOn(name);
  if (always && was) return ask(toy);
  // the controls of another toy are in front of its own: they come back first
  const hidden = was && docked.has(name) && docked.get(name) !== seen;
  if (was && !hidden) {
    turnOff(name);
    sound("off");
    return closeIn(taken().length ? LONGER_MS : LINGER_MS);
  }
  sound("on");
  if (!calm.matches) tags.get(name).animate(...SWING);
  chosen = byKey ? name : "";
  closeIn(LINGER_MS);
  if (!hidden) return arrive(toy);
  dock(name, docked.get(name));
  say(`${label}: its controls are back.`);
}

off.addEventListener("click", () => {
  for (const { name } of taken()) turnOff(name);
  sound("off");
  closeTin();
  say("All toys are off.");
});

const missing = ({ name, label = name }) => caption(`${label} did not arrive. Try again, or reload the page.`);

// One that is always on is not turned off by its tag, but shows again what it has.
async function ask(toy) {
  sound("on");
  await closeTin();
  await toy.load().then(({ again }) => again?.(), () => missing(toy));
}

// The beads run round the button until all that is on its way is there.
let coming = 0;
async function arrive(toy) {
  tricks.classList.toggle("busy", ++coming > 0);
  const here = await turnOn(toy.name);
  tricks.classList.toggle("busy", --coming > 0);
  if (here) say(`${toy.label ?? toy.name} is on.`);
  else if (here === false) missing(toy);
}

// A toy came to the register, was turned on or was turned off.
function refresh() {
  const toys = allToys();
  if (toys.length !== tags.size || toys.some(({ name }) => !tags.has(name))) fill(toys);
  for (const { name, always } of toys) if (!always) tags.get(name).setAttribute("aria-pressed", isOn(name));
  tricks.hidden = !toys.length;
  document.getElementById("about-tin").hidden = !toys.length;
  const some = taken().length > 0;
  tricks.classList.toggle("warm", some);
  off.hidden = !some;
}

// It comes up shut, the lid swings open, and the tags in it settle.
const LID = [
  { visibility: "visible", transform: "perspective(70rem) rotateX(0deg)", boxShadow: "0 0 0 rgb(255 196 120 / 0)" },
  { boxShadow: "0 0.5rem 2.5rem rgb(255 196 120 / 0.75)", offset: 0.35 },
  { visibility: "visible", transform: "perspective(70rem) rotateX(100deg)", boxShadow: "0 0.5rem 2.5rem rgb(255 196 120 / 0.75)" },
];
const SETTLE = [{ transform: "translateY(-0.375rem) rotate(-3deg)" }, { transform: "translateY(0.125rem) rotate(1.5deg)", offset: 0.55 }, { transform: "none" }];
function openTin() {
  opened = true;
  tin.showModal();
  body.classList.add("open");
  sound("lid");
  ease(tray, { opacity: 0, transform: "translateY(2.5rem)" }, HERE, { duration: 240 });
  if (calm.matches) return;
  lid.animate(LID, { duration: 380, delay: 110, easing: "cubic-bezier(0.45, 0, 0.35, 1)", fill: "backwards" });
  [...tags.values()].forEach((tag, i) => tag.animate(SETTLE, { duration: 460, delay: 190 + 22 * i, easing: "ease-out", fill: "backwards" }));
}

let closing = null;
async function closeTin() {
  if (!tin.open) return;
  clearTimeout(leaving);
  closing ??= ease(tray, HERE, { opacity: 0, transform: "translateY(2rem)" }, { duration: 180, easing: "ease-in", fill: "forwards" });
  await closing.finished.catch(() => {});
  tin.close();
}

tricks.addEventListener("click", openTin);
shut.addEventListener("click", closeTin);
// a tap beside the tin lands on the dialog itself
tin.addEventListener("click", (e) => {
  if (e.target === tin) closeTin();
});
tin.addEventListener("cancel", (e) => {
  e.preventDefault();
  closeTin();
});
tin.addEventListener("close", () => {
  closing?.cancel();
  closing = null;
  body.classList.remove("open");
  handOver();
});
// The arrow keys go to the nearest tag that way.
tin.addEventListener("keydown", (e) => {
  const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!way) return;
  e.preventDefault();
  const from = document.activeElement.getBoundingClientRect();
  const far = (tag) => {
    const { x, y } = tag.getBoundingClientRect(), across = x - from.x, down = y - from.y, along = across * way[0] + down * way[1];
    return along > 8 ? along + 3 * Math.abs(across * way[1] + down * way[0]) : Infinity;
  };
  const next = [...tags.values(), shut, ...(off.hidden ? [] : [off])].sort((a, b) => far(a) - far(b))[0];
  if (far(next) < Infinity) next.focus();
});

// Until it has been opened, the top on its lid wobbles and glows now and then, as if something in there wanted to come out; and
// a little after he was first touched there are words that say what it is. If another offer takes their place before they
// were there for READ_MS, they come back after it.
const RATTLES_MS = [4000, 8000, 15000, 30000], POINTS_MS = 3000, READ_MS = 4000;
const RATTLE = [{ transform: ["none", "rotate(-14deg)", "rotate(11deg)", "rotate(-9deg)", "rotate(6deg)", "rotate(-3deg)", "none"] }, { duration: 1100, easing: "ease-in-out" }];
let opened = false;
async function rattle() {
  while (!body.classList.contains("lit")) await wait(1000);
  for (const ms of RATTLES_MS) {
    await wait(ms);
    if (opened) return;
    if (document.hidden) continue;
    if (!calm.matches) tricks.firstElementChild.animate(...RATTLE);
    tricks.classList.add("warm");
    await wait(RATTLE[1].duration);
    refresh();
  }
}

async function point() {
  while (!body.classList.contains("played")) await wait(500);
  await wait(POINTS_MS);
  for (let read = 0; !opened && read < READ_MS; await wait(500)) {
    if (offered || showing || document.hidden || !seen && !line.hidden) continue;
    const words = chip("Open the tin", openTin, 8, tricks.querySelector("svg").innerHTML);
    for (; offered === words && !opened; read += 500) await wait(500);
  }
}

// ---- the strip for a toy's controls

// The room between the hems of his shorts and the strip, rem; in an upright window two lines of the caption go there.
const docked = new Map(), GAP = 0.5, LINE_GAP = 3.5, upright = matchMedia("(orientation: portrait)");
let seen = null, going = null;

export function dock(name, element) {
  docked.delete(name);
  docked.set(name, element);
  showNewest();
}

export function undock(name) {
  if (docked.delete(name)) showNewest();
}

// He makes way for the strip, or it would be in front of his shorts. Its place without the animation that it comes in with.
function makeWay() {
  let top = 0;
  for (let one = strip; one; one = one.offsetParent) top += one.offsetTop;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  standOver(seen ? innerHeight - top + (upright.matches ? LINE_GAP : GAP) * rem : 0);
}
addEventListener("resize", makeWay);

function showNewest() {
  const [name, element = null] = [...docked].at(-1) ?? [];
  if (element === seen) return;
  if (seen) letGo(seen);
  if (strip.contains(document.activeElement)) tricks.focus({ preventScroll: true });
  seen = element;
  going?.cancel();
  going = null;
  strip.inert = !element;
  if (element) {
    strip.setAttribute("aria-label", allToys().find((toy) => toy.name === name)?.label ?? name);
    glide(() => {
      strip.replaceChildren(element);
      strip.hidden = false;
      body.classList.toggle("docked", !showing);
    });
    ease(strip, BELOW, HERE, { duration: 340 });
    makeWay();
    handOver();
    return;
  }
  makeWay();
  going = ease(strip, HERE, BELOW, { duration: 200, easing: "ease-in", fill: "forwards" });
  going.onfinish = ({ target }) => {
    glide(() => {
      strip.hidden = true;
      strip.replaceChildren();
      body.classList.remove("docked");
    });
    target.cancel();
  };
}

// Who turned a toy on from the keyboard goes straight on to its controls, as soon as tin and strip are ready for that.
function handOver() {
  const [name] = [...docked.keys()].slice(-1);
  if (tin.open || !chosen || chosen !== name) return;
  chosen = "";
  if (document.activeElement !== tricks && document.activeElement !== body) return;
  (strip.querySelector(":checked") ?? strip.querySelector("button, input, [tabindex]"))?.focus({ preventScroll: true });
}

// What happens in the strip stays there: on window, input.js would take hold of him through it and shake him with the arrows.
document.addEventListener("pointerdown", (e) => {
  if (strip.contains(e.target)) e.stopPropagation();
});
document.addEventListener("keydown", (e) => {
  if (e.key.startsWith("Arrow") && e.target.matches?.("#dock :is(input, [role=slider])")) e.stopPropagation();
});

// ---- what is said, and offers

// Does something that shifts the caption, and lets it go to its new place smoothly.
function glide(change) {
  const from = line.getBoundingClientRect();
  change();
  if (line.hidden) return;
  hug();
  const to = line.getBoundingClientRect(), x = from.x - to.x, y = from.y - to.y;
  if ((x || y) && !calm.matches) line.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: 340, easing: SOFT });
}

// Everyone who speaks has a colour of their own, as subtitles on television do.
const VOICES = ["#ffd79a", "#bfe3c6", "#f8c4b4", "#cfd8f5"], voices = new Map();
function voiceOf(who) {
  if (!voices.has(who)) voices.set(who, VOICES[voices.size % VOICES.length]);
  return voices.get(who);
}

// Seconds that it takes to read this at an easy pace.
const reading = (text) => Math.max(2.2, 1.1 + 0.34 * text.split(/\s+/).length);

// Lines that were broken evenly are shorter than the room there was: the box is drawn as wide as they are.
function hug() {
  line.style.width = "";
  const words = document.createRange();
  words.selectNodeContents(line);
  const rows = [...words.getClientRects()];
  line.style.width = `${Math.ceil(Math.max(...rows.map((row) => row.right)) - Math.min(...rows.map((row) => row.left))) + 1}px`;
}
addEventListener("resize", () => line.hidden || hug());

let lines = 0, silence = 0, endless = null;
export function caption(text, { who = "", seconds = reading(`${who} ${text}`) } = {}) {
  const mine = ++lines, first = line.hidden;
  // while no controls are out both stand in the same place
  if (!seen && !showing) offered?.drop();
  line.replaceChildren(...(who ? [make("b", "", { textContent: who }), " "] : []), text);
  if (who) line.style.setProperty("--voice", voiceOf(who));
  line.hidden = false;
  hug();
  ease(line, first ? { opacity: 0, transform: "translateY(0.375rem)" } : { opacity: 0.3 }, HERE, { duration: first ? 260 : 160 });
  say(who ? `${who}: ${text}` : text);
  const drop = () => {
    if (mine !== lines) return;
    clearTimeout(silence);
    ease(line, HERE, { opacity: 0 }, { duration: 220 }).onfinish = () => {
      if (mine === lines) line.hidden = true;
    };
  };
  clearTimeout(silence);
  endless = Number.isFinite(seconds) ? null : drop;
  if (!endless) silence = setTimeout(drop, 1000 * seconds);
  return { drop };
}

let offered = null;
const OUTSIDE = { opacity: 0.4, transform: "translateX(-105%) rotate(-4deg)" };
export function chip(text, onTap = () => {}, seconds = 7, icon = "") {
  offered?.drop();
  const button = make("button", "", { innerHTML: `${draw(icon)}<span></span><i></i>` }), [words, left] = button.querySelectorAll("span, i");
  words.textContent = text;
  offer.append(button);
  ease(button, OUTSIDE, HERE, { duration: 460, easing: SPRING });
  const time = left.animate([{ transform: "none" }, { transform: "scaleX(0)" }], { duration: 1000 * seconds });
  const drop = () => {
    if (offered !== mine) return;
    offered = null;
    time.cancel();
    if (button.contains(document.activeElement)) tricks.focus({ preventScroll: true });
    button.inert = true;
    ease(button, HERE, OUTSIDE, { duration: 260, easing: "ease-in", fill: "forwards" }).onfinish = () => button.remove();
  };
  const mine = offered = { drop };
  time.onfinish = drop;
  // it waits for whoever is about to take it
  for (const near of ["pointerenter", "focus"]) button.addEventListener(near, () => time.pause());
  for (const away of ["pointerleave", "blur"]) button.addEventListener(away, () => offered === mine && time.play());
  button.addEventListener("click", () => {
    drop();
    onTap();
  });
  say(`New button: ${text}`);
  return mine;
}

// ---- only the picture

// A finger that taps twice does not end what its first tap began: so long a show takes no taps.
const TWICE_MS = 800;
let showing = false, since = 0, skipped = null, before = null;

export function stageOnly(on) {
  if (on === showing) return;
  showing = on;
  if (on) {
    closeTin();
    offered?.drop();
    before = document.activeElement;
    since = performance.now();
  } else skipped = null;
  skip.hidden = !on;
  glide(() => {
    body.classList.toggle("show", on);
    body.classList.toggle("docked", Boolean(seen) && !on);
  });
  if (on) return skip.focus({ preventScroll: true });
  // what had it can only have it back once it is to be seen again
  setTimeout(() => {
    if (!showing && [body, skip].includes(document.activeElement)) (before?.isConnected && before !== body ? before : tricks).focus({ preventScroll: true });
  }, 100);
}

export function onSkip(fn) {
  skipped = fn;
}

function endShow() {
  const fn = skipped;
  skipped = null;
  if (!fn) return stageOnly(false);
  try {
    fn();
  } catch (error) {
    console.error("the show could not be skipped:", error);
    stageOnly(false);
  }
}
skip.addEventListener("click", () => {
  if (performance.now() - since > TWICE_MS) endShow();
});
addEventListener("keydown", (e) => {
  if (showing && e.key === "Escape") endShow();
});

// ---- a round button that is held down

const held = new Set();
// Lets go of what is held, everywhere or in one element.
function letGo(element = document) {
  for (const button of [...held]) if (element.contains(button)) button.hold(false);
}
addEventListener("blur", () => letGo());

export function holdButton({ label, icon = "", key = "", onHold = () => {} }) {
  const button = make("button", "hold", { type: "button", innerHTML: `<i>${draw(icon)}</i><span></span>` });
  button.lastChild.textContent = label;
  button.setAttribute("aria-pressed", "false");
  if (key) {
    button.dataset.key = key.toLowerCase();
    button.setAttribute("aria-keyshortcuts", key === " " ? "Space" : key);
  }
  button.hold = (on) => {
    if (on === held.has(button)) return;
    if (on) held.add(button);
    else held.delete(button);
    button.classList.toggle("held", on);
    button.setAttribute("aria-pressed", on);
    onHold(on);
  };
  button.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    button.setPointerCapture(e.pointerId);
    button.hold(true);
  });
  for (const end of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) button.addEventListener(end, () => button.hold(false));
  for (const [type, on] of [["keydown", true], ["keyup", false]]) {
    button.addEventListener(type, (e) => {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      button.hold(on);
    });
  }
  button.addEventListener("contextmenu", (e) => e.preventDefault());
  // a click without finger, mouse or key comes from a screen reader or a switch, which cannot hold: it goes on, or off
  button.addEventListener("click", (e) => {
    if (e.detail === 0) button.hold(!held.has(button));
  });
  let fill = 0;
  Object.defineProperty(button, "fill", {
    get: () => fill,
    set(share) {
      fill = clamp(share, 0, 1);
      button.style.setProperty("--fill", fill.toFixed(3));
    },
  });
  return button;
}

// A key holds its button for as long as the toy is docked, even while another toy's controls are the ones to be seen; but if
// those take letters themselves, which they say with data-letters, all letters are theirs. Space and Enter still press a
// button that Tab went to; one that was only clicked on gives them up.
function keyed(key) {
  const letters = key !== " " && (seen?.matches("[data-letters]") || seen?.querySelector("[data-letters]"));
  const strips = letters ? [seen] : [...docked.values()].reverse();
  return strips.flatMap((element) => [element, ...element.querySelectorAll(".hold")]).find((one) => one.dataset.key === key.toLowerCase());
}
let tabbed = false;
addEventListener("pointerdown", () => { tabbed = false; }, true);
addEventListener("keydown", (e) => { tabbed ||= e.key === "Tab"; }, true);
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || showing || document.querySelector("dialog[open]")) return;
  if (tabbed && (e.key === " " || e.key === "Enter") && e.target.closest?.("button, a, input")) return;
  const button = keyed(e.key);
  if (!button) return;
  e.preventDefault();
  button.hold(true);
});
addEventListener("keyup", (e) => {
  const button = keyed(e.key);
  if (!held.has(button)) return;
  e.preventDefault();
  button.hold(false);
});

// ---- a dial with named stops

// Radians between two stops, how many ridges the wheel has all round, how hard it is drawn to a stop and braked, how far a
// flick carries it, in seconds, how firmly each stop holds it while it is turned by hand, and how far past the middle between
// two stops it has to be turned to change over.
const APART = 0.62, RIDGES = 84, PULL = 190, BRAKE = 15, FLICK = 0.12, CATCH = 0.115, OVER = 0.55, TAP_PX = 6, TICK_MS = 5;
const STEPS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -1, PageUp: 1, Home: -Infinity, End: Infinity };

export function dial({ label, stops, at: first = stops[0], onTurn = () => {} }) {
  const wheel = make("div", "dial", { role: "slider", tabIndex: 0, innerHTML: '<svg viewBox="-100 0 200 100" preserveAspectRatio="none" aria-hidden="true"><path/><path/></svg>' });
  const names = stops.map((textContent) => make("span", "", { textContent })), ridges = wheel.querySelectorAll("path"), last = stops.length - 1;
  wheel.append(...names, make("i", ""));
  wheel.setAttribute("aria-label", label);
  wheel.setAttribute("aria-valuemin", 0);
  wheel.setAttribute("aria-valuemax", last);
  let at = Math.max(0, stops.indexOf(first)), turned = at, speed = 0, frame = 0, hand = null, rolled = 0;

  // names and ridges lie on a drum that is seen from straight ahead
  const paint = () => {
    names.forEach((name, i) => {
      const angle = clamp((i - turned) * APART, -Math.PI / 2, Math.PI / 2), front = Math.cos(angle);
      name.style.left = `${50 + 50 * Math.sin(angle)}%`;
      name.style.transform = `translate(-50%, -50%) scaleX(${front.toFixed(3)})`;
      name.style.opacity = front.toFixed(3);
    });
    let d = "";
    for (let i = 0; i < RIDGES; i++) {
      const angle = i / RIDGES * 2 * Math.PI - turned * APART, x = (100 * Math.sin(angle)).toFixed(2);
      if (Math.cos(angle) > 0.06) d += `M${x} 0V20M${x} 80V100`;
    }
    for (const path of ridges) path.setAttribute("d", d);
  };
  const mark = () => {
    names.forEach((name, i) => name.classList.toggle("chosen", i === at));
    wheel.setAttribute("aria-valuenow", at);
    wheel.setAttribute("aria-valuetext", stops[at]);
  };
  const goTo = (i) => {
    const next = clamp(i, 0, last);
    if (next === at) return;
    at = next;
    mark();
    sound("tick");
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(TICK_MS);
    onTurn(stops[at], at);
  };
  // rolls on by itself to the stop it is at, a little past it and back
  const roll = (then) => {
    frame = requestAnimationFrame((now) => {
      const dt = clamp((now - then) / 1000, 0, 0.03);
      speed += ((at - turned) * PULL - speed * BRAKE) * dt;
      turned += speed * dt;
      const there = calm.matches || Math.abs(at - turned) < 0.002 && Math.abs(speed) < 0.02;
      if (there) turned = at;
      paint();
      if (there) frame = speed = 0;
      else roll(now);
    });
  };
  const settle = () => {
    if (!frame) roll(performance.now());
  };

  wheel.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || hand) return;
    wheel.setPointerCapture(e.pointerId);
    cancelAnimationFrame(frame);
    frame = speed = 0;
    const { x, width } = wheel.getBoundingClientRect();
    hand = { id: e.pointerId, from: e.clientX, x: e.clientX, when: e.timeStamp, half: width / 2, middle: x + width / 2, raw: turned, far: 0 };
    wheel.classList.add("held");
  });
  wheel.addEventListener("pointermove", (e) => {
    if (hand?.id !== e.pointerId) return;
    const moved = (hand.x - e.clientX) / hand.half / APART;
    speed += (moved / Math.max(0.004, (e.timeStamp - hand.when) / 1000) - speed) * 0.4;
    hand.raw += moved;
    hand.x = e.clientX;
    hand.when = e.timeStamp;
    hand.far = Math.max(hand.far, Math.abs(e.clientX - hand.from));
    const inside = clamp(hand.raw, 0, last);
    turned = inside - CATCH * Math.sin(2 * Math.PI * inside) + 0.3 * Math.tanh(hand.raw - inside);
    paint();
    if (Math.abs(turned - at) > OVER) goTo(Math.round(turned));
  });
  const release = (e) => {
    if (hand?.id !== e.pointerId) return;
    const { far, middle, half, when } = hand;
    hand = null;
    wheel.classList.remove("held");
    // a tap on a name turns the wheel to it, a flick carries it on
    if (far < TAP_PX && e.type === "pointerup") goTo(Math.round(turned + Math.asin(clamp((e.clientX - middle) / half, -1, 1)) / APART));
    else if (e.timeStamp - when < 80) goTo(Math.round(turned + clamp(speed * FLICK, -1.4, 1.4)));
    settle();
  };
  for (const end of ["pointerup", "pointercancel", "lostpointercapture"]) wheel.addEventListener(end, release);
  wheel.addEventListener("wheel", (e) => {
    e.preventDefault();
    rolled += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(rolled) < 40) return;
    goTo(at + Math.sign(rolled));
    rolled = 0;
    settle();
  }, { passive: false });
  wheel.addEventListener("keydown", (e) => {
    if (!(e.key in STEPS)) return;
    e.preventDefault();
    goTo(at + STEPS[e.key]);
    settle();
  });
  Object.defineProperty(wheel, "at", {
    get: () => stops[at],
    set(name) {
      at = Math.max(0, stops.indexOf(name));
      mark();
      settle();
    },
  });
  mark();
  paint();
  return wheel;
}

// ---- a slider: a string of little lights

const BULBS = 13, SAG = 0.5, DARK = 0.18;

export function slider({ label, min = 0, max = 1, step = (max - min) / 100, at = min, show = () => "", onSlide = () => {} }) {
  const whole = make("label", "slider", { innerHTML: "<span></span><output></output><div></div>" }), [name, words, string] = whole.children;
  const input = make("input", "", { type: "range", min, max, step, value: at }), knob = make("b", "");
  const bulbs = Array.from({ length: BULBS }, () => make("i", ""));
  name.textContent = label;
  string.append(input, ...bulbs, knob);
  // the string hangs through a little
  const hang = (one, along) => Object.assign(one.style, { left: `${100 * along}%`, top: `${(4 * SAG * along * (1 - along)).toFixed(3)}rem` });
  bulbs.forEach((bulb, i) => hang(bulb, i / (BULBS - 1)));
  const paint = () => {
    const along = (input.value - min) / (max - min);
    bulbs.forEach((bulb, i) => { bulb.style.opacity = clamp(along * (BULBS - 1) - i + 1, DARK, 1); });
    hang(knob, along);
    words.textContent = show(Number(input.value));
    if (words.textContent) input.setAttribute("aria-valuetext", words.textContent);
  };
  const slide = () => {
    paint();
    onSlide(Number(input.value));
  };
  input.addEventListener("input", slide);
  // the native one cannot be tapped or dragged from anywhere on an iPhone
  const follow = (e) => {
    const { x, width } = string.getBoundingClientRect(), was = input.value;
    input.value = min + clamp((e.clientX - x) / width, 0, 1) * (max - min);
    if (input.value !== was) slide();
  };
  whole.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    whole.setPointerCapture(e.pointerId);
    follow(e);
  });
  whole.addEventListener("pointermove", (e) => {
    if (whole.hasPointerCapture(e.pointerId)) follow(e);
  });
  Object.defineProperty(whole, "at", {
    get: () => Number(input.value),
    set(value) {
      input.value = value;
      paint();
    },
  });
  paint();
  return whole;
}

// ---- a row of small choices

let rows = 0;

export function choices({ label, names, at: first = names[0], onChoose = () => {} }) {
  const row = make("div", "choices", { role: "radiogroup" }), name = `choice-${++rows}`;
  row.setAttribute("aria-label", label);
  const inputs = names.map((textContent, i) => {
    const whole = make("label", ""), input = make("input", "", { type: "radio", name, checked: textContent === first });
    input.addEventListener("change", () => onChoose(textContent, i));
    whole.append(input, make("span", "", { textContent }));
    row.append(whole);
    return input;
  });
  Object.defineProperty(row, "at", {
    get: () => names[inputs.findIndex((input) => input.checked)],
    set(one) { inputs.forEach((input, i) => { input.checked = names[i] === one; }); },
  });
  return row;
}

lid.append(tricks.firstElementChild.cloneNode(true));
onToysChanged(refresh);
// however a toy ended, nothing of it stays on the screen for good
onReturn((name) => {
  undock(name);
  stageOnly(false);
  endless?.();
});
refresh();
rattle();
point();
