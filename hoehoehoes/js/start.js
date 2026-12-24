// Fairy lights out of focus, strung in two loops behind him. The same ones every time.
{
  const colours = ["#ffcf7a", "#ff8f6b", "#ffe2a8", "#e8574f", "#ffd98a", "#9fd8a4"], dots = [];
  for (let i = 0; i < 34; i++) {
    const low = i % 2, x = (i + 0.5) / 34 * 104 - 2, sag = Math.sin(x / 100 * Math.PI * (low ? 3 : 2)) ** 2;
    const y = (low ? 26 : 5) + sag * (low ? 9 : 11), r = 0.9 + (i * 7 % 5) * 0.32;
    dots.push(`<circle cx="${x}%" cy="${y}%" r="${r}vmin" fill="${colours[i * 5 % 6]}" opacity="${0.16 + (i * 3 % 4) * 0.07}"/>`);
  }
  document.getElementById("lights").innerHTML = dots.join("");
}
// A phone or tablet shows no console. If one of the page's own files fails before the figure is there, the
// reason goes in the hint line. A file from elsewhere that a blocker stops is not the page failing.
addEventListener("error", (event) => {
  const loading = document.getElementById("loading"), hint = document.getElementById("hint");
  const from = event.filename || event.target?.src || event.target?.href || "";
  if (loading.classList.contains("done") || !from.startsWith(location.origin)) return;
  loading.hidden = true;
  hint.style.opacity = 1;
  hint.textContent = `The page did not start (${event.message || "a file did not load"}). `
    + "Reload it. If that does not help, close the browser fully and open it again.";
}, true);
