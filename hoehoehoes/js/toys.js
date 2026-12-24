// The register of optional looks and toys. A toy calls register() once, at the top level of a module:
//
//   register({ name: "rain", label: "Duck rain", start(stage) {}, stop() {}, update(dt) {}, laugh() {} });
//
// Only name is needed. start is called when the toy is turned on, stop when it is turned off, update once a frame in
// between, and boink(hard, speed), slap(speed), jiggle() and laugh() when he does those. group makes toys take turns:
// turning one on turns the others of its group off. always starts it with the page. stage is what main.js hands to every
// toy: scene, camera, renderer, model, parts, pictures, studio, and prepare(object), a promise that an object of the toy's
// own can then be shown without a hitch. A toy that throws is turned off and the rest of the page goes on.
//
// A big toy can wait in a module of its own until it is first turned on; the module exports start, stop and the others:
//
//   register({ name: "rain", label: "Duck rain", load: () => import("./toys/rain.js") });
const toys = new Map(), running = new Set(), started = new Set();
let stage = null, changed = () => {};

export function register(toy) {
  if (toys.has(toy.name)) throw new Error(`there is a toy named ${toy.name} already`);
  toys.set(toy.name, toy);
  if (stage && toy.always) turnOn(toy.name);
  changed();
}

export const allToys = () => [...toys.values()];
export const isOn = (name) => running.has(toys.get(name));

// fn() is called whenever a toy is added, turned on or turned off.
export function onToysChanged(fn) {
  changed = fn;
}

function giveUp(toy, error) {
  console.error(`${toy.name} was turned off:`, error);
  running.delete(toy);
  if (started.delete(toy)) call(toy, "stop");
  changed();
}

// Calls one of a toy's functions, if it has it. What it promises may fail later on.
function call(toy, what, ...rest) {
  try {
    toy[what]?.(...rest)?.catch?.((error) => giveUp(toy, error));
  } catch (error) {
    giveUp(toy, error);
  }
}

export async function turnOn(name) {
  const toy = toys.get(name);
  if (!toy || !stage || running.has(toy)) return;
  if (toy.group) for (const other of [...running]) if (other.group === toy.group) turnOff(other.name);
  running.add(toy);
  changed();
  if (toy.load && !toy.start) {
    try {
      Object.assign(toy, await toy.load());
    } catch (error) {
      giveUp(toy, error);
    }
    // it may have been turned off while it was on its way, and on again
    if (!running.has(toy) || started.has(toy)) return;
  }
  started.add(toy);
  call(toy, "start", stage);
}

export function turnOff(name) {
  const toy = toys.get(name);
  if (!running.delete(toy)) return;
  if (started.delete(toy)) call(toy, "stop");
  changed();
}

export function toggle(name) {
  if (isOn(name)) turnOff(name);
  else turnOn(name);
}

// Main.js: he is ready, so toys can start.
export function openToys(theStage) {
  stage = theStage;
  for (const toy of toys.values()) if (toy.always) turnOn(toy.name);
}

// Main.js: tells every toy that is on, such as tell("update", dt).
export function tell(what, ...rest) {
  for (const toy of [...started]) call(toy, what, ...rest);
}
