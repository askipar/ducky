// The register of optional looks and toys. A toy calls register() once, at the top level of a module:
//
//   register({ name: "rain", label: "Duck rain", start(stage) {}, stop() {}, update(dt, his) {}, laugh() {} });
//
// Only name is needed. start is called when the toy is turned on, stop when it is turned off, update once a frame in
// between, with the seconds since the last one and how many of them went by for him, which are fewer in slow motion; and
// boink(hard, speed), slap(speed), jiggle() and laugh() when he does those. leave is for a toy that does not go from one
// picture to the next: stop waits for what it promises, a second and a half at most. heading says under which heading of the tray it
// stands. group makes toys take turns: turning one on turns the others of its group off. always starts it with the page.
// stage is what main.js hands to every toy: scene, camera, renderer, model, parts, pictures, studio, and prepare(object), a
// promise that an object of the toy's own can then be shown without a hitch. A toy that throws is turned off and the rest of
// the page goes on.
//
// A big toy can wait in a module of its own until it is first turned on; the module exports start, stop and the others:
//
//   register({ name: "rain", label: "Duck rain", load: () => import("./toys/rain.js") });
//
// Whatever a toy borrows from the page, such as gravity, wind or the camera, it takes in its own name. When it is turned
// off all that is given back for it, whether its stop thought of it or not.
const toys = new Map(), running = new Set(), started = new Set(), waiting = new Set(), leaving = new Map(), broken = new Set(), listeners = [], returns = [], hearers = [];
const LEAVE_MS = 1500;
let stage = null, alone = null;

const changed = () => listeners.forEach((fn) => fn());

export function register(toy) {
  if (toys.has(toy.name)) throw new Error(`there is a toy named ${toy.name} already`);
  toys.set(toy.name, toy);
  if (stage && toy.always) turnOn(toy.name);
  changed();
}

export const allToys = () => [...toys.values()];
export const isOn = (name) => running.has(toys.get(name));
// True while one is on that somebody turned on.
export const isPlaying = () => [...started].some((toy) => !toy.always);

// fn() is called whenever a toy is added, turned on or turned off.
export function onToysChanged(fn) {
  listeners.push(fn);
}

// For what the page lends: fn(name) is called when that toy has been turned off and takes back all it had.
export function onReturn(fn) {
  returns.push(fn);
}

// For what listens in on all that toys are told: fn(what, ...rest).
export function onTell(fn) {
  hearers.push(fn);
}

function putAway(toy) {
  waiting.delete(toy);
  leaving.delete(toy);
  if (alone === toy) resumeOthers(toy.name);
  if (started.delete(toy)) call(toy, "stop");
  for (const fn of returns) fn(toy.name);
}

function giveUp(toy, error) {
  console.error(`${toy.name} was turned off:`, error);
  broken.add(toy);
  running.delete(toy);
  putAway(toy);
  changed();
}

// Calls one of a toy's functions, if it has it. What it promises may fail later on.
function call(toy, what, ...rest) {
  try {
    return toy[what]?.(...rest)?.catch?.((error) => giveUp(toy, error));
  } catch (error) {
    return giveUp(toy, error);
  }
}

// A function of a toy's that the page calls in the middle of a picture. If it throws, that toy is turned off and the page
// goes on.
export function guard(by, fn) {
  let broken = false;
  return (a, b, c, d, e) => {
    if (broken) return undefined;
    try {
      return fn(a, b, c, d, e);
    } catch (error) {
      broken = true;
      if (!toys.has(by)) throw error;
      return void giveUp(toys.get(by), error);
    }
  };
}

// Promises true once the toy is there, false if it could not come, and nothing if it was turned off meanwhile.
export async function turnOn(name) {
  const toy = toys.get(name);
  if (!toy || !stage || running.has(toy)) return undefined;
  if (leaving.has(toy)) putAway(toy);
  broken.delete(toy);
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
    if (!running.has(toy) || started.has(toy)) return !broken.has(toy) && undefined;
  }
  started.add(toy);
  const ready = call(toy, "start", stage);
  if (alone && alone !== toy && started.has(toy)) wait(toy);
  await ready;
  return !broken.has(toy) && (running.has(toy) || undefined);
}

export function turnOff(name) {
  const toy = toys.get(name);
  if (!running.delete(toy)) return;
  if (toy.leave && started.has(toy) && !waiting.has(toy)) letLeave(toy);
  else putAway(toy);
  changed();
}

// It is told everything until it is gone.
async function letLeave(toy) {
  const mine = Symbol(toy.name);
  leaving.set(toy, mine);
  await Promise.race([call(toy, "leave"), new Promise((done) => setTimeout(done, LEAVE_MS))]);
  if (leaving.get(toy) === mine) putAway(toy);
}

export function toggle(name) {
  if (isOn(name)) turnOff(name);
  else turnOn(name);
}

function wait(toy) {
  waiting.add(toy);
  call(toy, "pause");
}

// While one toy has the stage to itself, as the replay does while it shows, the others get pause() once and then nothing at
// all until resume(). Both are optional.
export function pauseOthers(name) {
  alone = toys.get(name) ?? null;
  for (const toy of [...leaving.keys()]) putAway(toy);
  for (const toy of [...started]) if (alone && toy !== alone && !waiting.has(toy)) wait(toy);
}

export function resumeOthers(name) {
  if (alone !== toys.get(name)) return;
  alone = null;
  for (const toy of [...waiting]) {
    waiting.delete(toy);
    call(toy, "resume");
  }
}

// Main.js: he is ready, so toys can start.
export function openToys(theStage) {
  stage = theStage;
  for (const toy of toys.values()) if (toy.always) turnOn(toy.name);
}

// Main.js: tells every toy that is on, such as tell("update", dt).
export function tell(what, ...rest) {
  for (const fn of hearers) fn(what, ...rest);
  for (const toy of [...started]) if (!waiting.has(toy)) call(toy, what, ...rest);
}
