// A phone or tablet shows no console. If one of the page's own files fails before the figure is there, this says why.
// A file from elsewhere that a blocker stops is not the page failing. The script comes first and stands alone, so that it
// works when nothing else does.
addEventListener("error", (event) => {
  const loading = document.getElementById("loading"), from = event.filename || event.target?.src || event.target?.href || "";
  if (loading.classList.contains("done") || !from.startsWith(location.origin)) return;
  loading.classList.add("done");
  document.getElementById("note").textContent = `The page did not start (${event.message || "a file did not load"}). `
    + "Reload it. If that does not help, close the browser fully and open it again.";
}, true);
