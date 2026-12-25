// A phone or tablet shows no console. If one of the page's own files fails before the figure is there, this says why.
// A file from elsewhere that a blocker stops is not the page failing, nor is a preload: he can do without the font, and
// download.js asks for its file itself. The script comes first, stands alone and keeps to what old browsers know (no ?.),
// so that it works when nothing else does.

// Over plain http the security headers ask for every module by https, which is another origin: none would load.
if (location.protocol === "http:" && location.hostname.endsWith("duckies.party")) location.protocol = "https:";

addEventListener("error", (event) => {
  const loading = document.getElementById("loading"), from = event.filename || event.target.src || "";
  if (loading.classList.contains("done") || !from.startsWith(location.origin)) return;
  loading.classList.add("done");
  document.getElementById("note").textContent = `The page did not start (${event.message || "a file did not load"}). `
    + "Reload it. If that does not help, close the browser fully and open it again, or try a newer one.";
}, true);
