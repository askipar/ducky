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
