// The globe's measures, in metres of the page's space, for everybody who has to do with it. model/toys/snowglobe.py takes its
// photographs of the table and the base with the same ones.
export const GLOBE = {
  middle: [0, -0.08, 0.1], radius: 0.80,
  // where the glass goes into the base, and where the base stands on the table
  rim: -0.70, table: -1.02,
};

// How high the snow lies: a little higher toward the back, piled up round his legs, uneven.
const LEGS = [0.135, 0.01], HIGH = -0.685;
export function ground(x, z) {
  const leg = ((Math.abs(x) - LEGS[0]) ** 2 + (z - LEGS[1]) ** 2) / 0.022;
  return HIGH + 0.030 * Math.exp(-leg) - 0.055 * (z - 0.1) * Math.abs(z - 0.1)
    + 0.010 * Math.sin(9 * x + 1.3) * Math.sin(7 * z + 0.4) + 0.005 * Math.sin(21 * x + 13 * z);
}
// How much of the light gets there: little right at his legs, which stand in it, and in their shade behind him.
ground.open = (x, z) => {
  const leg = Math.hypot(Math.abs(x) - LEGS[0], 1.1 * (z - LEGS[1])), shade = Math.exp(-(((x - 0.30) / 0.22) ** 2) - (((z + 0.22) / 0.16) ** 2));
  return Math.min(1, Math.max(0, (leg - 0.085) / 0.12)) ** 0.7 * (1 - 0.55 * shade);
};
