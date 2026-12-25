// The loading screen: the name and a string of little lights that come on one after another. It needs no other module, so
// it moves from the first byte on.
const BULBS = 13, SAG = 0.75, DARK = 0.15;
const loading = document.getElementById("loading"), string = document.getElementById("progress");
const bulbs = Array.from({ length: BULBS }, (_, i) => {
  const bulb = string.appendChild(document.createElement("i")), along = i / (BULBS - 1);
  bulb.style.transform = `translateY(${4 * SAG * along * (1 - along)}rem)`;
  return bulb;
});

// How far the page has come, from 0 to 1. At 1 the loading screen goes.
export function showLoading(share) {
  const part = Math.min(1, share);
  string.setAttribute("aria-valuenow", Math.round(part * 100));
  bulbs.forEach((bulb, i) => { bulb.style.opacity = Math.max(DARK, Math.min(1, part * BULBS - i)); });
  if (part === 1) loading.classList.add("done");
}
