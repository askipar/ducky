// What stands on the picture during a replay: the word Replay in a corner, the strap with who and what, and at the end the final
// mark. It is only to be seen: whoever listens hears all of it from the commentators. It has a say in where the captions go, too,
// because nothing here may stand across his shorts.
//
//   const strap = new Strap()  as long as it is there the captions are out of the way: beside him in a wide window, and in an
//                              upright one under the numbers, because the film ends at his belt
//   strap.below()              all of him is in the picture: in an upright window the captions are under the hem from now on
//   new Strap("idle")          only moves the captions, for a page without a show: they are under the title
//   strap.name(event, round)   comes in from the left, over his shorts in an upright window
//   strap.tab()                only the word Replay stays, and for a few seconds beside it that a tap skips the rest
//   strap.mark(final, note)    the final mark, at the top of an upright window
//   strap.leave()              nothing stays; strap.gone() takes it off the page as well, after a short fade
import { metresPerPixel, view } from "../../stage.js";

// Where the red of his shorts begins under the belt, metres.
const SHORTS = -0.5;
const STYLE = `
#air { position: fixed; inset: 0; overflow: hidden; pointer-events: none; font: var(--sans); color: var(--type); }
#air div { position: absolute; left: var(--left); bottom: max(var(--bottom) + 8rem, var(--shorts) + 0.5rem); width: min(15rem, 62vw); }
#air p { margin: 0; }
#air .tab { display: flex; align-items: center; gap: 0.3125rem; box-sizing: border-box; width: max-content; height: 1.625rem; padding: 0 0.625rem 0.0625rem 0.375rem; border-radius: 0.375rem;
            background: rgb(16 9 5 / 0.82); color: var(--lamp); font: italic var(--serif); font-size: 1rem; }
#air .tab svg { width: 1.125rem; height: 1.125rem; stroke-width: 2; }
#air .tab small { overflow: hidden; color: var(--soft); font: var(--sans); white-space: nowrap; }
#air .bar2 { filter: drop-shadow(0 0.1875rem 0.625rem rgb(12 7 4 / 0.55)); }
#air .top { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 0.5rem; height: 2.125rem; padding: 0 0.625rem 0 1.0625rem; border-radius: 0.375rem 0.375rem 0 0; color: var(--ink);
            background: linear-gradient(90deg, #26418f 0 0.1875rem, #fbf6ea 0 0.375rem, #b3202a 0 0.5625rem, transparent 0), var(--paper); }
#air .top b { font: var(--serif); font-size: 1.375rem; }
#air .top i { font: var(--sans); font-weight: 700; letter-spacing: 0.06em; }
#air .low { padding: 0.3125rem 0.625rem 0.4375rem 1.0625rem; border-radius: 0 0 0.375rem 0.375rem; background: rgb(16 9 5 / 0.82); font-size: 0.9375rem; }
#air .low small { display: block; color: var(--soft); font-size: 0.8125rem; }
#air .final { display: grid; grid-template-columns: auto 1fr; }
#air .final > b { grid-row: 1 / 3; display: grid; place-items: center; min-width: 4.5rem; padding: 0 0.5rem 0.125rem; border-radius: 0.375rem 0 0 0.375rem; background: rgb(16 9 5 / 0.88); color: var(--type);
                  font: var(--serif); font-size: 2rem; font-variant-numeric: lining-nums tabular-nums; }
#air .final .top { border-radius: 0 0.375rem 0 0; }
#air .final .low { border-radius: 0 0 0.375rem 0; }
/* the strap is flat, because over it is what the film is about, and the mark comes where the numbers were */
@media (orientation: portrait) {
  #air .low small { position: absolute; top: 0; right: 0.625rem; color: var(--ink); line-height: 2.125rem; }
  #air .final { top: var(--top); bottom: auto; }
}
/* beside him, where there is less room */
@media (orientation: landscape) {
  #air div { bottom: var(--bottom); width: calc(var(--lead) - var(--left) - 0.5rem); }
  #air .final > b { min-width: 3.5rem; padding: 0 0.25rem 0.125rem; font-size: 1.625rem; }
}
/* where the captions are, which the page has over its buttons; the idle ones stay clear of his head */
#air.idle ~ #ui #caption { position: fixed; inset: calc(var(--top) + 3rem) auto auto var(--left); max-width: max(12rem, min(22rem, 50vw - 34vh - var(--left))); text-align: left; }
@media (orientation: portrait) {
  #air.film ~ #ui #caption { position: fixed; inset: calc(var(--top) + 5.25rem) var(--right) auto var(--left); width: fit-content; margin: 0 auto; translate: none; }
  #air.finale ~ #ui #caption { position: relative; top: 0.375rem; }
}
@media (orientation: landscape) { #air:not(.idle) ~ #ui #caption { position: fixed; inset: var(--top) auto auto var(--left); max-width: calc(50vw - 16rem - var(--left)); text-align: left; } }
@media (orientation: landscape) and (max-width: 56em) { #air:not(.idle) ~ #ui #caption { top: calc(var(--top) + 5.25rem); max-width: 12rem; } }
@media (forced-colors: active) { #air .tab, #air .low, #air .top, #air .final > b { border: 1px solid; background: Canvas; color: CanvasText; } }`;
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.600 4.600v3.800h3.800M4.800 8.200a8 8 0 1 1-.7 5.400"/></svg>';
const SANTA = '<p class="top"><b>Santa</b><i>FRA</i></p><p class="low"></p>';

// What to do to skip it, and how long that is there.
const SKIP = `· ${matchMedia("(pointer: fine)").matches ? "click" : "tap"} to skip`, SKIP_MS = 4500;

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const SHUT = { clipPath: "inset(-1rem 100% -1rem 0)", opacity: 1 }, OPEN = { clipPath: "inset(-1rem -1rem -1rem -1rem)", opacity: 1 };

export class Strap {
  constructor(captions = "film") {
    this.air = Object.assign(document.createElement("section"), { id: "air", className: captions, innerHTML: `<style>${STYLE}</style>` });
    this.air.setAttribute("aria-hidden", "true");
    document.getElementById("ui").before(this.air);
    this.here = null;
  }

  // Puts something new in the place of what is there.
  put(className, inside, delay = 0) {
    this.leave();
    const box = Object.assign(document.createElement("div"), { className, innerHTML: inside });
    // the camera only comes nearer from now on, so they do not get higher in the window than this
    box.style.setProperty("--shorts", `${innerHeight / 2 - (view.value.w - SHORTS) / metresPerPixel}px`);
    this.air.append(box);
    move(box, calm.matches ? [{ opacity: 0 }, { opacity: 1 }] : [SHUT, OPEN], { duration: 480, delay, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)", fill: "backwards" });
    this.here = box;
    return box;
  }

  name(event, round) {
    const [low] = this.put("bar2", SANTA).querySelectorAll(".low");
    low.append(event, Object.assign(document.createElement("small"), { textContent: round }));
  }
  tab() {
    const how = this.put("tab", `${ARROW}Replay<small>${SKIP}</small>`, 200).lastChild, wide = `${how.offsetWidth}px`;
    move(how, [{ width: wide, opacity: 1 }, { width: calm.matches ? wide : 0, opacity: 0 }], { duration: 300, delay: SKIP_MS, easing: "ease-in-out", fill: "forwards" }).onfinish = () => how.remove();
  }
  mark(final, note) {
    const box = this.put("bar2 final", `<b></b>${SANTA}`);
    box.firstChild.textContent = final;
    box.lastChild.textContent = note;
  }

  below() {
    this.air.className = "finale";
  }

  leave() {
    const old = this.here;
    this.here = null;
    if (old) move(old, calm.matches ? [{ opacity: 1 }, { opacity: 0 }] : [OPEN, SHUT], { duration: 260, easing: "ease-in", fill: "forwards" }).onfinish = () => old.remove();
  }
  gone() {
    move(this.air, [{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "forwards" }).onfinish = () => this.air.remove();
  }
}

const move = (element, steps, how) => element.animate(steps, how);
