// The show around a replay, as on the telly: a wipe across the window, a strap with who and what, two people in a commentary
// box who talk about it in the captions, and at the end five judges who hold up their marks in knitted mittens. replay.js runs
// the film and the camera, and its head says when it calls these and what facts and timeline are.
//
//   ready(stage)           fetches the judges and makes the wipe. Call it when a replay is offered; a promise that never fails
//   show(facts, timeline)  returns { seconds, update(dt, now), end(skipped) }
//
// The wipe covers all of the window from 0.12 s before `cut` until 0.12 s after it and comes in for half a second before that;
// whoever asked for less motion gets the cut without it.
// From `cards` on he looks at the judges and answers them with poses, so by then the film has to be over and the camera on its
// way back to all of him. Nothing here stands across his shorts. In a wide window everything is beside him. In an upright one the
// captions are under the numbers during the film and under the hem in the finale, the strap is over his belt and leaves at `hit`,
// the judges are on either side of him, and the final mark is where the numbers were.
//
// What is said is in broadcast/lines.js, the judges are in broadcast/judges.js, the wipe is broadcast/ribbon.js, the strap
// broadcast/strap.js, and what is heard of the hall broadcast/hall.js.
import { handsOff, strike } from "../physics.js";
import { pose } from "../poses.js";
import { play, prepare } from "../sound.js";
import { isPlaying, onReturn } from "../toys.js";
import { bareHead } from "./barehead.js";
import "./broadcast/hall.js";
import { Panel, closeJudges, openJudges } from "./broadcast/judges.js";
import * as LINES from "./broadcast/lines.js";
import { Ribbon } from "./broadcast/ribbon.js";
import { Strap } from "./broadcast/strap.js";
import { caption } from "./tray.js";

const BY = "replay", FIVE = 4;

// ---- what happened, in the words that lines.js asks for

// What was so on this visit: how many replays there were, how often the judges were seen to the end, what the last ones were, what
// was said, and which words have become true with it.
let round = 0, sittings = 0, revealed = false, tenth = 0, ten = 0;
const before = [], heard = new Set(), known = new Set();

// Farther than this beyond the line replay.js calls it out, metres.
const OUT_M = 0.02;
const within = (x, low, high) => x >= low && x < high;

function tagsOf({ region, side, kind, g, speed, ripples, seconds, past, boinks = 0, slaps = 0, rings = 0, record, best = null }) {
  const today = new Date(), month = today.getMonth(), day = today.getDate();
  // a shake and a laugh are of all of him, whatever moved the most
  const at = kind === "shake" || kind === "laugh" ? "" : region, last = (n, was) => before.length >= n && before.slice(-n).every(was);
  const truths = {
    [kind]: true, slap: kind === "slap" || slaps > 0, left: at && side === "L", right: at && side === "R",
    [at]: at, high: at === "belly_high", low: at === "belly_low", belly: at.startsWith("belly"), out: past > OUT_M, in: past <= OUT_M,
    small: g < 2.4 && speed < 0.9, big: g >= 4.5 || speed >= 1.15, huge: g >= 8 || speed >= 1.45,
    sneeze: within(g, 2.6, 3.25), cough: within(g, 3.25, 3.8), pat: within(g, 3.8, 4.7), rocket: within(g, 2.7, 3.4), step: within(g, 7.4, 8.9), chair: within(g, 9.3, 11), pilot: g >= 8,
    [`r${ripples}`]: true, few: ripples < 2, some: within(ripples, 2, 13), many: within(ripples, 6, 13),
    quick: seconds < 0.85, fair: within(seconds, 0.85, 2), long: seconds >= 2, rings: rings > 5, quiet: !rings && !boinks && !slaps,
    first: round === 1, [`round${round}`]: true, record: record && best !== null, poor: best !== null && g < 0.5 * best,
    again: at && last(1, (one) => one.region === region), same3: at && last(2, (one) => one.region === region), slaps3: slaps > 0 && last(2, (one) => one.slaps > 0),
    eve: month === 11 && day === 24, christmas: month === 11 && day === 25, boxing: month === 11 && day === 26, newyear: month === 0 && day === 1,
    off: within(month, 1, 11), night: today.getHours() < 5,
  };
  return new Set([...Object.keys(truths).filter((word) => word && truths[word]), ...known]);
}

const COUNTS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen"];
const AREAS = { chest: "chest", belly_high: "upper belly", belly_low: "low belly", flank: "side" };

// The true numbers, for the {names} in a line.
function wordsOf({ region, g, speed, past = 0, ripples, seconds, rings, best }, marks) {
  const count = COUNTS[ripples] ?? String(ripples);
  return {
    g: g.toFixed(1), best: best?.toFixed(1), kmh: (3.6 * speed).toFixed(1), past: (100 * past).toFixed(1), seconds: seconds.toFixed(1), rings, area: AREAS[region],
    ripples: count, Ripples: count[0].toUpperCase() + count.slice(1), less: COUNTS[ripples - 1], more: COUNTS[ripples + 1],
    month: new Date().toLocaleString("en-AU", { month: "long" }), marks: marks.map(written).join(", "),
  };
}

// ---- the marks

const part = (x, low, high) => Math.min(1, Math.max(0, (x - low) / (high - low)));
const written = (mark) => (mark === 10 ? "10" : mark.toFixed(1));

// Four judges go by the true numbers: how fast, how hard, how long it went on, and the fourth by whatever was best about it. A
// great one gets 9.8, 10, 9.9 and 10. They remember what they have seen from him, too.
function marksOf({ kind, g, speed, ripples, seconds, best = null }) {
  const fast = part(speed, 0.3, 1.2) ** 0.7, hard = part(Math.log(g), 0, Math.log(7)), long = part(0.7 * ripples / 5 + 0.3 * part(seconds, 0.5, 2), 0, 1) ** 0.6;
  const most = Math.max(fast, hard, long), mean = (fast + hard + long) / 3, spoilt = best === null || kind === "laugh" ? 1 : 0.45 + 0.55 * part(g / best, 0, 0.55);
  const mark = (x, top, from = 3) => Math.round(10 * spoilt * (from + (top - from) * (0.7 * x + 0.3 * mean))) / 10;
  return [mark(fast, 9.8), mark(hard, 10), mark(long, 9.9), mark(most, 10, 4.5)];
}

// What counts is the mean without the lowest, which is nearly always the one of Judge Five.
function finalOf(marks, five) {
  const kept = [...marks, five].sort((a, b) => a - b).slice(1);
  // in whole hundredths, so that a half is rounded up
  return (Math.round(kept.reduce((sum, mark) => sum + Math.round(100 * mark), 0) / kept.length) / 100).toFixed(2);
}

// ---- what is said

// Seconds to read a line in, the name with it, and for an exchange.
const reading = (line) => Math.max(1.25, 0.5 + 0.058 * (line.length + 2)), lasts = ([, ...lines]) => lines.reduce((sum, line) => sum + reading(line), 0);
// How much a word says about what happened. The others count for 1.
const HEAVY = { record: 2.5, poor: 2.5, slaps3: 4, same3: 3, first: 2, eve: 1.6, christmas: 1.6, boxing: 1.6, off: 1.4, fair: 0.5, some: 0.6, belly: 0.7, big: 0.8, out: 0.5 };
function speak(who, text) {
  heard.add(text);
  return caption(text, { who: who === "b" ? "Bev" : "Col", seconds: Infinity });
}

// A show is worked out before it begins, because replay.js has to know how long it takes: { at, run, needs } in the order of time.
class Script {
  constructor(facts, words) {
    Object.assign(this, { cues: [], tags: tagsOf(facts), words, taken: new Set() });
  }

  // needs: "judges" is done only if they are there, "lost" only if they are not
  add(at, run, needs = "") {
    this.cues.push({ at, run, needs });
  }

  // A line as it is said, with the numbers in it.
  text(line) {
    return line.slice(2).replace(/\{(\w+)\}/g, (_, name) => this.words[name]);
  }

  // Of a bank, what fits in so many seconds and has no line that was heard before: of that, what says most about what happened,
  // with some luck.
  pick(bank, room = Infinity) {
    let found = null, most = -1;
    for (const entry of bank) {
      const words = entry[0].split(" ").filter((word) => word && word[0] !== "+");
      if (this.taken.has(entry) || lasts(entry) > room || !words.every((word) => this.tags.has(word))) continue;
      if (entry.slice(1).some((line) => heard.has(this.text(line)))) continue;
      const score = words.reduce((sum, word) => sum + (HEAVY[word] ?? 1), 0) + 1.7 * Math.random();
      if (score > most) [found, most] = [entry, score];
    }
    this.taken.add(found);
    return found;
  }

  // Has an exchange said from a moment on, and returns when it is over.
  say(entry, at, needs) {
    if (!entry) return at;
    this.add(at, () => {
      for (const word of entry[0].split(" ")) if (word[0] === "+") known.add(word.slice(1));
    }, needs);
    for (const line of entry.slice(1)) {
      const text = this.text(line);
      this.add(at, (show) => { show.line = speak(line[0], text); }, needs);
      at += reading(text);
    }
    this.add(at, (show) => show.line?.drop(), needs);
    return at;
  }

  // The same for the best of a bank that fits before a moment.
  fill(bank, at, until, needs) {
    return this.say(this.pick(bank, until - at), at, needs);
  }
}

// ---- a show

// How loud the hall is as they talk, and as they hold their breath.
const MURMUR = 0.09, HUSH = 0.012;

function scriptOf(facts, { cut, hit, peak, freeze, thaw, cards }) {
  const marks = marksOf(facts), script = new Script(facts, wordsOf(facts, marks)), act = actOf(script.tags, marks);
  const final = script.words.final = finalOf(marks, { ten: 10, tenth: 3.3 }[act.name] ?? 3.2);
  // in an upright window the sleeve of an early card would come up in front of him
  act.early &&= innerWidth > innerHeight;
  script.add(cut - 0.6, () => play("whoosh", { by: BY, gain: 0.5, rate: 0.8 }));
  script.add(cut, (show) => { show.hall = play("replay_hall", { by: BY, gain: MURMUR, fade: 0.8 }); });
  script.add(hit - 0.9, ({ hall }) => hall?.set({ gain: HUSH }, 0.6));
  script.add(peak + 0.6, ({ hall }) => hall?.set({ gain: MURMUR }, 1.2));
  script.add(cut + 0.4, ({ strap }) => strap.name(LINES.EVENTS[facts.kind] ?? LINES.EVENTS[facts.region], LINES.ROUNDS[Math.min(round, LINES.ROUNDS.length) - 1]));
  script.add(hit, ({ strap }) => strap.tab());
  script.fill(LINES.OPEN, 0.2, hit + 0.35);
  script.fill(LINES.HIT, hit + 0.5, freeze);
  let at = thaw + 0.35;
  if (act.early) {
    script.add(freeze + 0.2, ({ panel }) => {
      panel.write(FIVE, "3.2", "old");
      panel.send(FIVE, 1, 1.3, 0.6);
    }, "judges");
    at = script.fill(LINES.EARLY, freeze + 0.6, cards, "judges") + 0.2;
  } else {
    script.fill(LINES.CHALLENGE, freeze + 0.05, thaw + 0.25);
    // the word about the line every other time; the numbers have something to say as well
    if (round % 2) at = script.fill(LINES.VERDICT, at, cards) + 0.2;
  }
  script.fill(LINES.AFTER, at, cards);
  judged(script, act, marks, final, facts, cards);
  script.lifts = LIFTS.has(act.name);
  script.cues.sort((a, b) => a.at - b.at);
  return script;
}

// What Judge Five does this time. It is always a three point two, and there is a story to it, which goes on whenever it was seen.
function actOf(tags, marks) {
  const n = sittings + 1, { FIVE: reasons, MOTHER } = LINES, story = revealed ? MOTHER : reasons;
  if (n === 1) return { name: "stare", bank: reasons.filter(([when]) => when === "five1") };
  if (n === 2) return { name: "plain", bank: reasons.filter(([when]) => when === "+hint"), early: true };
  if (n === 3) return { name: "reveal", bank: LINES.REVEAL };
  if (Math.max(...marks) < 3.2) return { name: "plain", bank: LINES.HIGHEST };
  if (tags.has("record") && tags.has("huge") && !ten) return { name: "ten", bank: LINES.TEN };
  if (ten && n === ten + 1) return { name: "plain", bank: LINES.TEN_GONE };
  if (tenth && n === tenth + 1) return { name: "plain", bank: LINES.TENTH_GONE };
  if (n > 5 && !tenth) return { name: "tenth", bank: LINES.TENTH };
  return [{ name: "upside", bank: LINES.UPSIDE_DOWN }, { name: "stare", bank: story }, { name: "late", bank: LINES.LATE }, { name: "plain", bank: story, early: true }][n % 4];
}

// The marks. Four of them come up with a bounce and are read out; Judge Five takes longer over it, and he looks at that card.
// UPS is when the first of them does, and by then the camera is far enough back for them to be beside him.
const UPS = 1.5, EACH = 0.3, LATE = 1.6;
function judged(script, act, marks, final, facts, from) {
  const him = (at, what, seconds) => script.add(at, () => pose(BY, what, seconds), "judges");
  // the tab goes first: whoever asked for less motion has all of him in the picture at once
  script.add(from - 0.3, ({ strap }) => strap.leave());
  script.add(from, (show) => {
    show.lost = !show.panel.here;
    marks.forEach((mark, i) => show.panel.write(i, written(mark), i === 3 ? "marker" : "stamp"));
    if (!act.early) show.panel.write(FIVE, "3.2", act.name === "upside" ? "upside" : "old");
  });
  script.add(from + UPS - 0.05, ({ strap }) => strap.below());
  script.lost = script.say(script.pick(LINES.LOST), from + UPS, "lost") + 0.4;
  const talk = script.fill(LINES.JUDGES, from + UPS, from + UPS + 4.15, "judges");
  marks.forEach((mark, i) => {
    const up = from + UPS + EACH * i;
    script.add(up, ({ panel }) => {
      panel.send(i, 1, [2.5, 2.2, 2.35, 3.0][i], [0.5, 0.62, 0.55, 0.34][i]);
      play("pop", { by: BY, hz: [420, 500, 470, 630][i], gain: 0.5, pan: [-0.6, -0.4, 0.3, 0.45][i] });
    }, "judges");
    him(up + 0.05, { look: [-0.44, -0.30, 0.22, 0.38][i], nod: [0.13, 0.20, 0.20, 0.13][i], cock: i < 2 ? 0.05 : -0.05 }, 0.28);
  });
  // he is pleased, up to here
  const ups = from + UPS + 4 * EACH;
  him(ups + 0.2, marks[1] > 7 ? { nod: -0.05, rise: 0.03, bow: -0.05 } : { nod: 0.12, cock: 0.08 }, 0.5);
  const five = script.say(["", LINES.MARKS[sittings % LINES.MARKS.length]], Math.max(talk, ups + 0.3), "judges") - 0.4 + (act.name === "late" ? LATE : 0);

  script.add(five, ({ panel }) => {
    sittings++;
    revealed ||= act.name === "reveal";
    if (act.name === "tenth") tenth = sittings;
    if (act.name === "ten") ten = sittings;
    if (act.early) return;
    panel.send(FIVE, 1, 0.8, 0.95);
    play("thump", { by: BY, gain: 0.25, pan: 0.5 });
  }, "judges");
  him(five + 0.5, { look: 0.52, nod: 0.12, cock: 0.02 }, 0.5);
  script.tags.add(`five${sittings + 1}`);
  const reasons = script.pick(act.bank) ?? script.pick(revealed ? LINES.MOTHER : LINES.FIVE);
  const last = Math.max(script.say(reasons, five + (act.name === "late" ? 0.4 - LATE : 0.4), "judges"), five + (ACTS[act.name]?.(script, him, five) ?? 0)) + 0.1;

  // the others go, Judge Five last, and what is left is the mark, which the hall claps for
  const best = script.tags.has("record");
  him(last, { nod: 0.02, rise: 0.02 }, 0.7);
  for (let i = 0; i < 5; i++) script.add(last + (i === FIVE ? 0.9 : 0.08 * i), ({ panel }) => panel.send(i, 0, i === FIVE ? 1.1 : 1.6, 1), "judges");
  script.add(last + 0.25, (show) => {
    show.strap.mark(final, best ? "Personal best" : "1st of 1");
    show.applause = play("replay_applause", { by: BY, gain: 0.5 });
  }, "judges");
  if (best) [1174.7, 1568].forEach((hz, i) => script.add(last + 0.45 + 0.16 * i, () => play("chime", { by: BY, hz, gain: 0.2 }), "judges"));
  takes(script, him, facts, last + 0.95);
  const over = Math.max(script.say(script.pick(LINES.LAST, 5.4) ?? ["", "b {final}."], last + 0.2, "judges"), last + 3.5);
  script.add(over, ({ strap }) => strap.leave());
  script.add(over - 0.4, ({ hall }) => hall?.stop(0.7));
  script.end = over + 0.3;
}

// He takes his mark: a look down at what did it, another little go at it, then a look at whoever watches, and a nod. That look
// stays until the page is back.
function takes(script, him, { region, side }, at) {
  const way = side === "R" ? -1 : 1, belly = region.startsWith("belly"), us = { nod: -0.1, bow: -0.04, cock: 0.16 };
  const go = (later, spot, hard, more) => script.add(at + later, () => strike(BY, spot, hard, more), "judges");
  him(at, { nod: 0.34, bow: 0.08, look: belly ? 0 : 0.25 * way }, 0.3);
  if (belly) go(0.5, "belly_low", 0.85);
  else if (region === "flank") go(0.5, way > 0 ? "flank_L" : "flank_R", 1.2);
  else [way, -way, way].forEach((one, i) => go(0.4 + 0.27 * i, one > 0 ? "pec_L" : "pec_R", 0.5, { way: [0, 1, 0.2] }));
  him(at + 1.1, us, 0.3);
  script.add(at + 1.25, () => play("mmm", { by: BY, gain: 0.2 }), "judges");
  him(at + 1.7, { ...us, nod: 0.08, bow: 0.02 }, 0.16);
  him(at + 1.9, us, 0.25);
}

// What goes on while they talk about Judge Five, from the moment that card comes up. Each says how long it takes. LIFTS: those in
// which his hat goes up.
const LIFTS = new Set(["tenth", "ten"]);
const ACTS = {
  // He looks at the card until it goes down, and it comes up again.
  stare(script, him, five) {
    him(five + 1.7, { look: 0.56, nod: 0.20, cock: 0.14, hatTip: 0.05 }, 0.8);
    script.add(five + 2.3, ({ panel }) => panel.send(FIVE, 0.42, 0.42, 1), "judges");
    script.add(five + 3.8, ({ panel }) => {
      panel.send(FIVE, 1.12, 2.4, 0.5);
      play("pop", { by: BY, hz: 210, gain: 0.5, pan: 0.5 });
    }, "judges");
    script.add(five + 4.4, ({ panel }) => panel.send(FIVE, 1, 2, 0.6), "judges");
    him(five + 4.0, { look: 0.45, nod: -0.06, cock: -0.03, rise: -0.015 }, 0.25);
    return 5;
  },
  upside(script, him, five) {
    him(five + 1.0, { look: 0.5, nod: 0.12, cock: 0.32 }, 0.8);
    script.add(five + 2.2, ({ panel }) => panel.send(FIVE, 0, 1.4, 1), "judges");
    script.add(five + 2.9, ({ panel }) => {
      panel.write(FIVE, "3.2", "old");
      panel.send(FIVE, 1, 1.8, 0.7);
      play("pop", { by: BY, hz: 210, gain: 0.5, pan: 0.5 });
    }, "judges");
    him(five + 3.1, { look: 0.5, nod: 0.1, cock: 0 }, 0.4);
    return 4;
  },
  // "Judge Five is his mother": he looks at the card, at us, and stands up straight.
  reveal(script, him, five) {
    him(five + 3.2, { look: 0.05, nod: 0.02, rise: -0.01 }, 0.4);
    him(five + 4.6, { look: 0.1, nod: -0.05, rise: 0.045, bow: -0.05 }, 0.4);
    script.add(five + 4.9, ({ panel }) => panel.knock(FIVE, 2.2), "judges");
    return 6;
  },
  // It goes down, something is done to it, and it comes up again as a three point three.
  tenth(script, him, five) {
    script.add(five + 1.1, ({ panel }) => panel.send(FIVE, 0, 1.1, 1), "judges");
    script.add(five + 2.8, ({ panel }) => {
      panel.write(FIVE, "3.3", "mended");
      panel.send(FIVE, 1, 1.5, 0.6);
      play("chime", { by: BY, hz: 1318.5, gain: 0.2, pan: 0.5 });
    }, "judges");
    him(five + 3.0, { look: 0.5, nod: -0.05, rise: 0.045, hatRise: 0.04 }, 0.25);
    return 5;
  },
  // A ten. He takes his hat off to that.
  ten(script, him, five) {
    script.add(five + 0.9, ({ panel }) => panel.send(FIVE, 0, 1.1, 1), "judges");
    script.add(five + 2.4, ({ panel }) => {
      panel.write(FIVE, "10", "best");
      panel.send(FIVE, 1, 0.8, 0.8);
      for (const hz of [1046.5, 1568]) play("chime", { by: BY, hz, gain: 0.2, pan: 0.5 });
    }, "judges");
    him(five + 2.8, { look: 0.5, nod: -0.05, hatRise: 0.07, rise: 0.04 }, 0.4);
    him(five + 4.4, { look: 0.45, nod: 0.3, bow: 0.18, hatRise: 0.02 }, 0.7);
    return 6;
  },
};

// ribbon: the next one, which is made before it is needed, so that its shaders are there in time
const still = matchMedia("(prefers-reduced-motion: reduce)");
let running = null, ribbon = null, stage = null, bared = false;

export function ready(theStage, bare) {
  stage = theStage;
  if (bare) bareIt();
  prepare("pop", "chime", "thump", "whoosh", "mmm", "replay_hall", "replay_applause");
  if (!still.matches) ribbon ??= new Ribbon(BY);
  return openJudges().then(() => {}, () => {});
}

function bareIt() {
  if (!bared) bareHead(BY, stage);
  bared = true;
}

export function show(facts, { at }) {
  running?.end();
  hush();
  round++;
  // the same one again is not another one in a row
  if (before.at(-1) === facts) before.pop();
  const script = scriptOf(facts, at), { cues } = script;
  before.push(facts);
  if (script.lifts) bareIt();
  let next = 0, time = 0;
  const mine = running = {
    panel: new Panel(BY), strap: new Strap(), ribbon, line: null, hall: null, applause: null, lost: false,
    // without the judges it is over sooner
    get seconds() {
      return (time > at.cards - 0.5 && !mine.panel.here ? script.lost : script.end) - at.cards;
    },
    update(dt, now) {
      time = now;
      for (; next < cues.length && cues[next].at <= now; next++) {
        const { run, needs } = cues[next];
        if (!needs || (needs === "lost") === (mine.lost || !mine.panel.here)) run(mine);
      }
      mine.ribbon?.step(now);
      mine.panel.step(dt);
    },
    end(skipped) {
      if (running !== mine) return;
      running = null;
      // whoever has not met the judges yet has not had this round
      if (skipped && time < at.cards) round--;
      mine.hall?.stop(0.3);
      if (skipped) mine.applause?.stop(0.12);
      mine.line?.drop();
      mine.panel.leave();
      mine.strap.gone();
      mine.ribbon?.leave();
      pose(BY, null, 0.6);
      wait();
    },
  };
  ribbon = null;
  mine.ribbon?.start(at.cut);
  mine.panel.seat().catch(() => {});
  return mine;
}

// ---- when nothing happens

// They stay in their box. If nobody has touched him for so many seconds one of them says something, a few times on a visit.
const PATIENCE = [40, 100, 240], LATER_S = 15;
let timer = 0, spoken = 0, last = null, aside = null;

function hush() {
  clearTimeout(timer);
  last?.drop();
  aside?.gone();
  last = aside = null;
}

function wait(seconds = PATIENCE[spoken]) {
  if (seconds) timer = setTimeout(listen, 1000 * seconds);
}

function listen() {
  const left = PATIENCE[spoken] - handsOff();
  if (left > 0.5) return wait(left);
  if (isPlaying() || document.hidden || document.querySelector("dialog[open]") || !document.getElementById("caption").hidden) return wait(LATER_S);
  const entry = new Script(before.at(-1), {}).pick(LINES.SILENCE);
  spoken++;
  if (entry) chat(entry, 1);
}

// Goes on with the next line, unless he has been touched meanwhile.
function chat(entry, at) {
  if (at === entry.length || handsOff() < 5) {
    hush();
    return wait();
  }
  aside ??= new Strap("idle");
  last = speak(entry[at][0], entry[at].slice(2));
  timer = setTimeout(chat, 1000 * reading(entry[at]), entry, at + 1);
}

onReturn((name) => {
  if (name !== BY) return;
  running?.end();
  hush();
  ribbon?.leave();
  ribbon = null;
  bared = false;
  closeJudges();
});
