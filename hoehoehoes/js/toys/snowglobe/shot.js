// The camera's shot of the whole globe, as large as the page's buttons let it be, nearer to his face when something happens there,
// and the visitor's zoom while the globe has the camera.
//
//   const shot = new Shot(by)     asks for the camera at once, and again in update() while another toy has it
//   shot.near(share, seconds)     0 all of the globe, 1 his face; not while the visitor has zoomed
//   shot.take(), shot.give()      lets others have it meanwhile
//   shot.update(dt)               once a picture
//   shot.close()
import { borrowCamera, renderer } from "../../stage.js";
import { GLOBE } from "./globe.js";

// What has to fit in: so far to each side, and from the foot of the base to the top of the glass, metres.
const WIDE = 0.86, LOW = -1.20, HIGH = GLOBE.middle[1] + 0.835;
// What the camera shows at zoom 1, metres; see fit of stage.js.
const FIT = [1.0, 1.46], FACE = 0.25, NEARER = 2.15, STEP = 1.3, MOST = 5, MARGIN = 6, RETRY = 0.7;

export class Shot {
  constructor(by) {
    Object.assign(this, { by, camera: null, close_: 0, factor: 1, middle: [0, 0], wait: 0, ends: [] });
    const listen = (thing, what, fn) => {
      thing.addEventListener(what, fn);
      this.ends.push(() => thing.removeEventListener(what, fn));
    };
    listen(window, "resize", () => this.frame(0.5));
    listen(document.getElementById("in"), "click", () => this.zoom(STEP));
    listen(document.getElementById("out"), "click", () => this.zoom(1 / STEP));
    listen(renderer.domElement, "wheel", (e) => this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.001)), e.clientX, e.clientY, 0.12));
    this.take(2.2);
  }

  take(seconds = 1.2) {
    this.camera = borrowCamera(this.by);
    this.frame(seconds);
  }

  give() {
    this.camera?.give(0.9);
    this.camera = null;
    this.wait = Infinity;
  }

  close() {
    for (const end of this.ends) end();
    this.camera = null;
  }

  near(share, seconds = share ? 2.4 : 1.1) {
    if (this.close_ === share) return;
    this.close_ = share;
    if (this.factor === 1) this.frame(seconds);
  }

  // Pixels to a metre, and what is in the middle of the window, when all of the globe is in the free part of it.
  whole() {
    const w = innerWidth, h = innerHeight, tall = h > w;
    const above = (id) => { const { top, height } = document.getElementById(id).getBoundingClientRect(); return height ? top : h; };
    const top = tall ? 0.085 * h : MARGIN, bottom = Math.min(above("zoom"), tall ? above("dock") : h) - MARGIN;
    const fine = Math.min(w / (2 * WIDE), (bottom - top) / (HIGH - LOW)), least = 0.55 * Math.min(w / FIT[0], h / FIT[1]);
    const scale = Math.max(fine, least);
    return { scale, y: (LOW + HIGH) / 2 - (h - top - bottom) / 2 / scale };
  }

  frame(seconds) {
    if (!this.camera) return;
    const { scale, y } = this.whole(), one = Math.min(innerWidth / FIT[0], innerHeight / FIT[1]), zoom = scale / one;
    if (this.factor > 1) this.camera.look({ x: this.middle[0], y: this.middle[1], zoom: zoom * this.factor }, seconds);
    else if (this.close_) this.camera.look({ x: 0, y: y + (FACE - y) * this.close_, zoom: zoom * NEARER ** this.close_ }, seconds);
    else this.camera.look({ x: 0, y, zoom }, seconds);
  }

  // The place under the pointer stays where it is.
  zoom(by, px = innerWidth / 2, py = null, seconds = 0.35) {
    if (!this.camera) return;
    const { scale, y } = this.whole(), was = this.factor, [mx, my] = was > 1 ? this.middle : [0, y];
    const to = Math.min(MOST * Math.min(innerWidth / FIT[0], innerHeight / FIT[1]) / scale, Math.max(1, was * by));
    // from the buttons it goes to his chest
    const x = mx + (px - innerWidth / 2) / (scale * was), up = py === null ? 0.10 : my + (innerHeight / 2 - py) / (scale * was);
    this.middle = [x + (mx - x) * was / to, up + (my - up) * was / to];
    this.factor = to < 1.02 ? 1 : to;
    this.close_ = 0;
    this.frame(seconds);
  }

  update(dt) {
    if (this.camera || (this.wait += dt) < RETRY) return;
    this.wait = 0;
    this.take();
  }
}
