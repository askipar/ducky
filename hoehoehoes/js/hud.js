// The interface over the picture: buttons, wheel, the About card, the hint, and the light that comes up at the start.
import { laugh } from "./physics.js";
import { renderer, zoomBy } from "./stage.js";

const ZOOM_STEP = 1.3, WHEEL_GAIN = 0.001, PINCH_GAIN = 0.01, SAID_MS = 3000;
const SQUASH = [{ transform: "scale(1.06, 0.9)" }, { transform: "scale(0.96, 1.07)" }, { transform: "scale(1.02, 0.97)" }, { transform: "none" }];
const GLOW = [{ background: "rgb(255 215 154 / 0.55)", boxShadow: "0 0 1.25rem 0.25rem rgb(255 178 92 / 0.6)" }, {}];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const { ui, note, said, ho, sound, full, rotate, about, card, in: closer, out: farther } =
  Object.fromEntries(["ui", "note", "said", "ho", "sound", "full", "rotate", "about", "card", "in", "out"].map((id) => [id, document.getElementById(id)]));
const picture = renderer.domElement;
picture.setAttribute("role", "img");
picture.setAttribute("aria-label", "A big, bearded, very hairy Santa in a hat, red shorts and a belt, in a Christmas photo studio.");

// He is ready: the studio light comes up, and the interface after it.
export function lightsUp() {
  ui.inert = false;
  document.body.classList.add("lit");
  say("Here he is.");
}

// Something went wrong: says what, and what to do about it, in the middle of the picture.
export function tellUser(text) {
  document.getElementById("loading").classList.add("done");
  document.querySelector("dialog[open]")?.close();
  note.textContent = text;
}

// Says something to people who listen to the page instead of looking at it. What is said in quick succession is all heard, and
// what is said behind an open dialog, which nobody hears, waits until that is closed.
export function say(text) {
  const open = document.querySelector("dialog[open]");
  if (open) return void open.addEventListener("close", () => say(text), { once: true });
  const words = said.appendChild(document.createElement("p"));
  words.textContent = text;
  setTimeout(() => words.remove(), SAID_MS);
}

// The first time that something was to be heard and the sound is off, its button glows.
let offered = false;
export function offerSound() {
  if (offered) return;
  offered = true;
  if (sound.getAttribute("aria-pressed") === "false") sound.animate(GLOW, { duration: 1100, iterations: 3, easing: "ease-out" });
}

ho.addEventListener("click", () => {
  laugh();
  if (!calm.matches) ho.animate(SQUASH, { duration: 420, easing: "ease-out" });
});

// Zoom is on buttons, the wheel and a trackpad's pinch. On a touch screen a pinch would fight with two fingers that hold
// the two sides of him.
closer.addEventListener("click", () => zoomBy(ZOOM_STEP));
farther.addEventListener("click", () => zoomBy(1 / ZOOM_STEP));
picture.addEventListener("wheel", (e) => {
  e.preventDefault();
  // a trackpad's pinch comes as a wheel with Ctrl held, in small steps
  zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? PINCH_GAIN : WHEEL_GAIN)), e.clientX, e.clientY);
}, { passive: false });
picture.addEventListener("pointerdown", () => document.body.classList.add("played"), { once: true });

full.hidden = !document.fullscreenEnabled;
full.addEventListener("click", () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => { full.hidden = true; });
});
document.addEventListener("fullscreenchange", () => {
  full.title = document.fullscreenElement ? "Leave full screen" : "Full screen";
  full.setAttribute("aria-label", full.title);
});

// Turns the page on its side, or back, whatever the phone's own setting says. Only Android browsers do this, and only in
// full screen; leaving that undoes it.
rotate.hidden = !screen.orientation?.lock || !matchMedia("(pointer: coarse)").matches;
rotate.addEventListener("click", () => {
  const turned = screen.orientation.type.startsWith("landscape");
  screen.orientation.lock(turned ? "portrait" : "landscape").catch(() => { rotate.hidden = true; });
});

about.addEventListener("click", () => card.showModal());
// a tap beside the card lands on the dialog itself; words marked in the card may be let go of out there
let beside = false;
card.addEventListener("pointerdown", (e) => { beside = e.target === card; });
card.addEventListener("click", (e) => {
  if (beside && e.target === card) card.close();
});
