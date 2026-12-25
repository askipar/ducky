// The toys of the page, in the order of the tray. Each is a module beside this one that is loaded when it is first turned
// on, and everything goes with everything. More are on their way.
import { register } from "../toys.js";
import "./tray.js";

register({ name: "snowglobe", label: "Snow globe", heading: "Weather", load: () => import("./snowglobe.js") });
register({ name: "blower", label: "Leaf blower", heading: "Weather", load: () => import("./blower.js") });
register({ name: "gravity", label: "Gravity", heading: "Weather", load: () => import("./gravity.js") });
