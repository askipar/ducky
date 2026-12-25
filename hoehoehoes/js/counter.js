// The three counters at the right edge: the boinks, jiggles and hoes that everybody has made together.
//
// A counter shows what the others have made plus what was made on this page. What is made here shows at once and goes to
// api/totals every half minute; the answer says what the others have made since. api/totals is worker.js in the site's
// repository, which also describes the numbers that are sent. Without a network the counters go on and the rest is sent
// later. Where there are no shared totals they count this page's own from zero.
// To try it with totals, run npx wrangler dev --local-protocol https in that repository.
const TOTALS = "api/totals";
const SEND_MS = 30000, REFRESH_MS = 30000, REST_MS = 120000, TIMEOUT_MS = 10000;
const MAX_NEW = 200; // the most of one kind that worker.js takes at once
const ROLL_MS = 300, FADE_MS = 600, DIGITS_BELOW = 1e7;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const digits = new Intl.NumberFormat("en-AU");
const compact = new Intl.NumberFormat("en-AU", {
  notation: "compact", minimumSignificantDigits: 4, maximumSignificantDigits: 4, roundingMode: "floor",
});

// How a tag moves when its number goes up: it is pushed, it swings from its hole, or it hops once for every ho.
const HOLE = "0.875rem 50%";
const PUSH = [{ transform: ["translateX(-0.625rem)", "translateX(0.1875rem)", "none"] }, { duration: 280, easing: "ease-out" }];
const SWING = [{ transform: ["rotate(-3deg)", "rotate(2deg)", "rotate(-1deg)", "none"], transformOrigin: [HOLE, HOLE] },
  { duration: 420 }];
const HOP = [{ transform: ["none", "translateY(-0.3125rem)", "none"] }, { duration: 350, iterations: 4, easing: "ease-in-out" }];

// own: made on this page. counted: how many of those are in the totals. others: the totals without them.
// rolled: how far the counter has rolled towards others.
const counter = (id, move) => ({ tag: document.getElementById(id), move, own: 0, counted: 0, others: 0, rolled: 0 });
const counters = {
  boinks: counter("boinks", PUSH), jiggles: counter("jiggles", SWING), hoes: counter("laughs", HOP),
};
const all = Object.values(counters);

function show({ tag, own, rolled }) {
  const n = Math.round(rolled) + own;
  tag.firstElementChild.textContent = (n < DIGITS_BELOW ? digits : compact).format(n);
}

// Rolls the counters towards what the others have made: fast from far away, one by one at the end. before and now are
// the times of the last frame and this one.
let rolling = false;
function roll(before, now) {
  const left = calm.matches ? 0 : Math.exp((before - now) / ROLL_MS);
  for (const one of all) {
    one.rolled = one.others + (one.rolled - one.others) * left;
    if (Math.abs(one.rolled - one.others) < 0.5) one.rolled = one.others;
    show(one);
  }
  rolling = all.some((one) => one.rolled !== one.others);
  if (rolling) requestAnimationFrame((next) => roll(now, next));
}

function startRolling() {
  if (!rolling) requestAnimationFrame((now) => roll(now, now));
  rolling = true;
}

// The page fades the counters in once he is ready. The first roll waits until they can be read.
const readable = (async () => {
  while (all[0].tag.checkVisibility?.({ checkOpacity: true }) === false) await new Promise(requestAnimationFrame);
  await new Promise((done) => setTimeout(done, FADE_MS));
})();

// Only the hosted page has shared totals; a copy on this computer, over plain http, does not look for them.
let shared = location.protocol === "https:";
const page = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER);
let timer = 0, due = Infinity, failures = 0, asked = 0, answered = 0, ownAt = 0;

// Plans the next exchange, unless there is one sooner already.
function plan(ms) {
  const at = performance.now() + ms;
  if (!shared || document.hidden || at >= due) return;
  clearTimeout(timer);
  timer = setTimeout(exchange, ms);
  due = at;
}

function unplan() {
  clearTimeout(timer);
  due = Infinity;
}

const unsent = () => all.some((one) => one.own > one.counted);

// Sends what is not in the totals yet, or only asks for them. A request with counts outlives the page, so that the
// last ones arrive when it is closed. An answer that a later one has overtaken is passed over.
async function exchange() {
  unplan();
  const turn = ++asked, upTo = {}, batch = { page };
  for (const [kind, { own, counted }] of Object.entries(counters)) {
    upTo[kind] = Math.min(own, counted + MAX_NEW);
    batch[kind] = [counted, upTo[kind] - counted];
  }
  const sending = unsent() ? { method: "POST", body: JSON.stringify(batch), keepalive: true } : {};
  try {
    const answer = await fetch(TOTALS, { ...sending, signal: AbortSignal.timeout?.(TIMEOUT_MS) });
    if (answer.status === 404) shared = false;
    if (!answer.ok) throw new Error(`${TOTALS}: ${answer.status}`);
    const totals = await answer.json();
    failures = 0;
    if (turn > answered) {
      answered = turn;
      for (const [kind, one] of Object.entries(counters)) {
        one.counted = upTo[kind];
        one.others = totals[kind] - upTo[kind];
      }
      readable.then(startRolling);
    }
  } catch {
    failures++;
  }
  // the longer nobody has touched him here, the less often it asks
  const rest = Math.min(Math.max(REFRESH_MS, (performance.now() - ownAt) / 3), REST_MS);
  plan(failures ? Math.min(SEND_MS * 2 ** (failures - 1), REST_MS) : unsent() ? SEND_MS : rest);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return plan(0);
  unplan();
  if (shared && unsent()) exchange();
});
addEventListener("online", () => plan(0));
plan(0);

function add(one) {
  one.own++;
  ownAt = performance.now();
  show(one);
  if (!calm.matches) one.tag.animate(...one.move);
  if (!failures) plan(SEND_MS);
}

export const addBoink = () => add(counters.boinks);
export const addJiggle = () => add(counters.jiggles);
export const addLaugh = () => add(counters.hoes);
