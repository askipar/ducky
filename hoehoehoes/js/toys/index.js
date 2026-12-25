// The toys of the page, in the order of the tray. Each is a module beside this one that is loaded when it is first turned
// on.
//
// Who goes with whom: Play him, Carols and Boogie take turns, because each of them makes the music. Everything else goes
// with everything. While the replay shows, the others wait: it calls pauseOthers and resumeOthers of toys.js.
import { register } from "../toys.js";
import "./tray.js";

for (const [name, label, heading, more] of [
  ["snowglobe", "Snow globe", "Weather"],
  ["blower", "Leaf blower", "Weather"],
  ["gravity", "Gravity", "Weather"],
  ["replay", "Replay", "Wobble replay", { always: true }],
  ["slowmo", "Slow motion", "Wobble replay"],
  ["instrument", "Play him", "One-man band", { group: "band" }],
  ["carols", "Carols", "One-man band", { group: "band" }],
  ["boogie", "Boogie", "One-man band", { group: "band" }],
]) register({ name, label, heading, ...more, load: () => import(`./${name}.js`) });
