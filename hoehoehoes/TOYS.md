# What the page offers to toys

A toy is one module, `js/toys/<name>.js`, with an entry in `js/toys/index.js`. It is loaded when it is first turned
on. The head of each module of the page says more than this page does. `by` is always the toy's own name, as in `index.js`.

```js
import { gravity } from "../world.js";
export function start(stage) { gravity("moon", 0.166); }   // stage: scene, camera, renderer, model, parts, pictures, studio, prepare(object)
export function update(dt, his) {}                         // once a picture: seconds since the last one, 0.12 at most, and how many went by for him
export function stop() {}
// also, all optional: leave(), pause(), resume(), again(), boink(hard, speed, counts), slap(speed), jiggle(), laugh(counts), ring(speed, side)
```

- **Whatever is borrowed in the toy's name goes back by itself when it is turned off**: gravity, wind, poses, pace, camera,
  lights, snow, sounds, things on the stage, hands, records. `stop` only has to see to what is the toy's own: listeners, timers,
  textures. A toy that throws is turned off the same way, and the page goes on.
- A toy may be turned on and off many times: set its state up in `start`, not at the top. Do not export `name`, `label`,
  `heading`, `group`, `always` or `load`.
- `leave()` is for a toy that does not go from one picture to the next: it gives back a promise, and `stop()` comes when that is kept, after
  a second and a half at most. It comes at once when a show begins, or if the toy is turned on again meanwhile.
- `again()` is for a toy that is always on: its tag in the tin does not turn it off, but calls this, to show once more what it has.
- Play him, Carols and Boogie take turns (`group: "band"`). All others go together: poses, winds, strikes, house lights and
  sounds add up, the slowest pace counts, the last toy to ask has gravity, the first to ask has the camera.
- What a toy does to him is seen and heard but never counted. `counts` is true if a visitor did it.
- `pauseOthers(by)` and `resumeOthers(by)` of `toys.js`: the others get `pause()`, then nothing at all, then `resume()`.
- What toys may put on the screen, and controls to build with, are in the head of `toys/tray.js`.

**The page's space** is in metres: x to his left, y up, z to the camera, 4.6 m away. Eyes at y 0.37, shoulders 0.13, navel -0.26,
belt -0.40, top of the hat 0.61, front of the belly z 0.36. What is nearer than z 0.85 or behind -0.65 is cut off. "At rest" means a
place on him as he stands still, `[x, y, z]`; it goes with him.

## Time: `clock.js`

```js
strike("drum", "pec_L", 0.8, { at: beat - 0.05 }); play("boink", { by: "drum", at: beat });   // beat by now(), a tenth of a second ahead or more
light.power = pulse(frame.to);       // the time that the picture being made will be seen at: for all that is drawn in time
pace("slowmo", 0.1, 0.6);            // 1 as usual to 0.05, in so many real seconds; null gives it back
const end = onPace((speed) => {});   // end() stops it; speed() is how fast time goes now
```

One clock for everything: `at`, `t`, `from` and `to` are all its seconds. It runs with the sound card, so nothing drifts, and a
blow is exact to the step (1/240 s) and a note to the sample, however slowly the pictures come. In slow motion it slows down, too, with
him, the bells, the hair, the winds and all that sounds. `inRealTime(at)` is that time on the sound card's own clock.

## Gravity and wind: `world.js`

```js
gravity("dial", 0.378, 2);           // times Earth's, 0 to 3, or a way to fall as [x, y, z]; comes on top of the phone's own tilt
wind("blower", (x, y, z, push, t) => { push.x += 150 * Math.exp(-((y - at.y) ** 2) / 0.02); });
```

Space 0, Moon 0.166, Mars 0.378, Earth 1, Jupiter 2.53. Wind is in m/s² as hair feels it: 20 is a breeze, 150 lays the fur flat, 500
is a machine. It is asked for thousands of places a picture, so keep it short. Flesh, cheeks, beard, bobble, trims and bells feel it, too.

## Playing him: `physics.js`

```js
strike("drum", "belly_low", 1);                                        // one of SPOTS, now; 1 is a hearty slap, 0.3 a tap, 1.5 a lot
strike("drum", [0.1, -0.2, 0.3], 0.7, { at, way: [0, 0.5, -0.6], over: 0.08, seconds: 0.06 });   // or a place on him at rest
whereIs("belly_high", mesh.position);                                  // where a spot, or a place at rest, is at this moment
laugh("carols"); twitch(1, "carols"); bat("carols");                   // ho ho ho; one side of the chest, 1 his left; the bobble
```

SPOTS: `belly_high belly_low head beard bobble`, and `pec_ shoulder_ flank_ thigh_ cheek_ bell_` with `L` (his left) or `R`. After `at` a spot
is fastest at 0.05 s and farthest at 0.11 s. `drive` is what a shaken or tilted phone does to all of him, m/s²: read it, never write it.
A toy that softens the springs of `flesh`, as gravity does, also lowers `feeling.much`: how much of wind and of being moved about he feels.
Otherwise two toys together crumple him.

## How he holds himself: `poses.js`

```js
pose("dance", { lean: 0.04, cock: 0.1 }, 0.4);                         // held, there in so many seconds; null lets go
pose("dance", (t, to) => { to.sway = 0.05 * Math.sin(Math.PI * t * bpm / 60); to.nod = 0.1; });   // for every step
```

The most of each, metres or radians, left is his own: `lean` 0.10, `sway` 0.07 (weight on one foot), `rise` 0.05 (toes; knees if negative), `turn` 0.22,
`shimmy` 0.22 (shoulders), `tilt` 0.14 (one shoulder up), `bow` 0.20, `nod` 0.40, `look` 0.60, `cock` 0.35 (ear to shoulder); the hat alone:
`hatRise` 0.08, `hatTilt` 0.55, `hatTip` 0.45 (over his eyes). Soft parts lag behind by themselves. Hips do not go back and forth.

`bareHead("dance", stage)` of `toys/barehead.js`, called as a toy starts, has a head ready for under the hat. Every toy that lifts the hat needs it.

## How hard he moves: `meter.js`

```js
onBig("replay", (e) => describe(e));   // once something big is over: { kind, region, side, place, g, speed, stretch, ripples, seconds, from, peak, to, yours, boinks, slaps, rings }
const live = moves("replay");          // the largest since the last picture: { g, speed, stretch, region, side, regions: { chest_L: { g, speed, stretch } } }
```

`kind` is drop, boink, slap, laugh, shake or hit; `region` chest, shoulder, belly_high, belly_low, flank, thigh, beard or bobble; `yours` true if a
visitor did it. g in times Earth's pull (a drop has 1 to 2, a good slap 7, a shaken phone 14), m/s, metres. `place` is at rest.

## The last six seconds again: `recorder.js`

```js
record("replay");                                  // from now on, about 9 MB
const piece = clip(e.from - 0.3, e.to);            // a copy: { from, seconds, events: [{ at, what, speed, side, hard }] }, or null
pauseOthers("replay"); const film = show("replay", piece);
film.at(seconds);                                  // once a picture, any order, any speed, backwards too
film.end(0.35); resumeOthers("replay");            // he goes on from where he was, without a jump
```

Bones, bells, beard and fur at 240 steps a second, smooth in between. `whereIs` works while it shows, for paths and arrows. Nothing is heard by itself:
play the `events`. Nobody can take hold of him meanwhile.

## Snow: `snow.js`

```js
const snow = snowOn("globe");
snow.lay([x, y, 0.03], 0.1);                       // where: a round spot at rest, a name, or undefined for all of him; 0.1 is a dusting, 1 thick
const litres = snow.take("shoulder_L", 0.5);       // brushed or shaken off, to throw about
snow.melt("beard", 0.02); snow.dry(0.01);          // melting leaves him wet: dark, shiny, the hair in strands. soak(where, amount) wets without snow
snow.amount("belly"); snow.wetness("belly"); snow.thickest("belly");   // 0 to 1.5; 0 to 1; a place at rest with much of it, or null, for whereIs
```

A toy that has something to do with the snow that is there, but brings none, asks `snowNow()`: the same, or null while nobody has any.

Names: `hat beard belly`, and `shoulder_ chest_ arm_` with `L` or `R`. It settles where he faces up, goes with him as he wobbles, and never lies under the belt.

## Light: `party.js` and `stage.js`

```js
const spot = partyLight("boogie");                 // three at the most, or null
spot.at.set(-1.6, 1.3, 2); spot.to.set(0, 0.1, 0.1); spot.color.set(0xff3377); spot.power = 0.8; spot.wide = 0.35;
spot.dots = 10; spot.turn += 0.2 * dt;             // the spots of a mirror ball instead; spot.off() fades it out
houseLight("boogie", { him: 0.4, room: [0.3, 0.3, 0.6], fairy: 1.5 }, 1);   // times the usual, 0 to 2, numbers or colours; null gives it back
chaseLights("boogie", 1, beats);                   // the fairy lights take turns: a quarter of them flares up at each whole number
```

Take the lights once at the start and move only `power`: the first light, like the first snow, takes a second or so until its shaders are ready, and is
faded in then. Never more than three flashes a second.

## The camera: `stage.js`

```js
const shot = borrowCamera("replay");               // null while another toy has it
shot?.look({ x: 0.1, y: 0.05, zoom: 2.4, side: 0.2 }, 0.8);   // the middle of the picture; 0.55 wide to 5 close; round to his left, up to 0.25
shot?.give(0.9);                                   // back to where the visitor had it
onScreen(mesh.position, point);                    // where a place is in the window, pixels; metresPerPixel says how large a pixel is there
```

It stays in front of him, looks no lower than the belly when it is near, and cuts instead of gliding for those who asked for less motion.

## Things of your own: `layers.js`, `look.js`, `shade.js`

```js
toyMaterial(card, "glossy", { map, tint: [1, 1, 1], rough: 0.6 });   // or "metal", "velvet", "fluff": lit like him by the lamps, the room and the party lights
addFront("score", card);                           // or addBehind, or addOver: over the finish and the fade of his legs too, for glass and what stands in front
throwsShade(card);                                 // it casts the key light's soft shade on him
const seen = seeThrough("globe", glass);           // { value: texture } for a uniform of the glass: all that was drawn before it, as on the canvas
await stage.prepare(card);                         // its shaders are ready: no hitch when it first shows
```

There are no lights in the scene, so three's own lit materials stay black. A ShaderMaterial of your own that ends with `<tonemapping_fragment>` and
`<colorspace_fragment>` is on the same film, and dims with the house if `...house` of `stage.js` is among its uniforms; `lamps.js` has the studio's lamps as
shader code. Geometry and materials are disposed of for you, textures are not. `addFront` and the others return a function that takes the thing away earlier.

## Hands: `input.js`

```js
borrowHands("blower", (what, event) => what === "down");   // "down", "move" (also with no button pressed), "up"; true for "down" keeps that finger from taking hold of him
const place = under(event.clientX, event.clientY);          // [x, y, z] at rest of what is there, or null beside him
```

## Sound: `sound.js`

```js
play("chime", { by: "carols", hz: 659.3, gain: 0.4, pan: -0.2, at: beat });   // null while the sound is off, else { set({ gain, rate, pan }, seconds), stop(seconds) }
prepare("ho", "boink");                            // have them ready before the first is due
channel("carols", 0.6, 0.5);                       // how loud the whole toy is
duck("carols", 0.3);                               // how loud the page's own boinks, slaps, bells and laughs are meanwhile; null gives it back
addSound("honk", { hz: 440, make: function* (rate) { yield; return samples; } });   // once, at the top of the module; signal.js, voice.js and waves.js help
const own = mixer("carols");                       // { context, input } for nodes of your own, times by inRealTime(at); null while the sound is off
const end = onSound((on) => {});                   // end() stops it
```

`boink` (110 Hz), `chime` (1046.5), `ho` (110), `pop` (420) take `hz`; `thump`, `shake`; `oof ooh hey mmm brr phew`; `whoosh shutter snow thunder`; `wind` and `rain` go round until
stopped; `laugh chest belly slap bell_left bell_right` are the page's own. Everything comes 9 ms after its `at`, all alike, because of the limiter. In slow motion all of it
is slower and deeper; nodes of your own are yours to slow (`onPace`).

## Doing less

`quality` of `stage.js` is 0 at best and 4 on the slowest devices. It goes up when a device cannot keep up, also while a toy is on, and comes back down once no toy is on. So read it when you need it. A toy that is still too slow at 4 is turned off (`js/pace.js`). A toy that is off costs nothing: no loops, no timers, no listeners.
