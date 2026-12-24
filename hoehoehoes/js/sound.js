// Every sound is worked out here, sample by sample: the boink, the jingle bells and the laugh.
import { LAUGH } from "./physics.js";

const TAU = 2 * Math.PI, BOINK_GAP = 0.10, BELL_GAP = 0.045;
const BOINK_HZ = 192, FULL_HIT = 1.1, FULL_STRIKE = 1.4;
// The laugh: a deep voice falling a little on every ho. Pitch in Hz, and the resonances of an "o" in a big chest, as
// centre and width in Hz.
const VOICE_HZ = [132, 96], VOWEL = [[425, 70], [760, 85], [2300, 150], [3050, 210], [3900, 280]];
const HO_SECONDS = 0.27, LAST_HO_SECONDS = 0.52, BREATH_SECONDS = 0.075;
const button = document.getElementById("sound");
let context, spring, bells, laughter, nextBoink, nextBell;

function sample(seconds, wave) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * seconds), rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    data[i] = wave(t) * Math.min(1, t / 0.002, (seconds - t) / 0.012);
  }
  return buffer;
}

function rubber() {
  const step = TAU / context.sampleRate;
  let body = 0, twang = 0;
  return sample(0.54, (t) => {
    const bounce = Math.cos(TAU * (7 * t + 4 * t * t) + 1.25) * Math.exp(-6.1 * t);
    const rise = 1 - Math.exp(-17 * t);
    const hz = BOINK_HZ - 62 * (1 - rise) + 88 * bounce;
    body += step * hz;
    twang += step * (2.28 * hz + 230 * bounce);
    // Bring in the brighter tone on the rebound to keep the contact soft.
    const note = 0.85 * Math.sin(body + 0.35 * Math.sin(body)) + 0.41 * rise * Math.sin(twang);
    return note * (1 - Math.exp(-163 * t)) * Math.exp(-5.2 * t);
  });
}

// A small sleigh bell: a cluster of high, uneven partials that die fast, brightest at the strike.
function sleighBell(hz) {
  const partials = [[1, 1, 11], [1.007, 0.6, 12], [1.48, 0.5, 17], [2.09, 0.62, 21], [2.56, 0.34, 27], [3.21, 0.2, 36]];
  return sample(0.42, (t) => partials.reduce((sum, [ratio, gain, decay]) =>
    sum + gain * Math.sin(TAU * hz * ratio * t) * Math.exp(-decay * t), 0) * 0.4);
}

// A voice as a source and a filter: a pulse train and some breath, sent through the resonances of the vowel.
export function sing(rate) {
  const seconds = LAUGH.at(-1)[0] + LAST_HO_SECONDS + 0.25, data = new Float32Array(Math.ceil(rate * seconds));
  const memory = VOWEL.map(() => [0, 0]), last = LAUGH.length - 1;
  let phase = 0, seed = 7, peak = 0, hush = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    let voice = 0, breath = 0, open = 1;
    LAUGH.forEach(([at, hard], k) => {
      const start = at + BREATH_SECONDS, long = k === last ? LAST_HO_SECONDS : HO_SECONDS, u = (t - start) / long;
      const puff = (t - at) / BREATH_SECONDS;
      if (puff > 0 && puff < 1.6) breath += hard * Math.sin(Math.PI * Math.min(1, puff / 1.6)) ** 2;
      if (u <= 0 || u >= 1) return;
      const loud = hard * Math.min(1, u * long / 0.022) * (1 - u) ** 0.7;
      const hz = (VOICE_HZ[0] - 5 * k + (VOICE_HZ[1] - VOICE_HZ[0]) * u ** 0.7) * (1 + 0.012 * Math.sin(TAU * 6.1 * t));
      phase = (phase + hz / rate) % 1;
      // the folds open slowly and snap shut
      const pulse = phase < 0.62 ? 3 * (phase / 0.62) ** 2 - 2 * (phase / 0.62) ** 3 : phase < 0.78 ? 1 - ((phase - 0.62) / 0.16) ** 2 : 0;
      voice += loud * pulse;
      breath += 0.05 * loud;
      open = 1.08 - 0.16 * u;
    });
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    hush += ((seed / 2147483648) - hush) * 0.55;
    // what leaves the mouth is the change in the flow, not the flow
    let x = voice + 0.10 * breath * hush;
    VOWEL.forEach(([centre, width], k) => {
      const c = -Math.exp(-TAU * width / rate), b = 2 * Math.exp(-Math.PI * width / rate) * Math.cos(TAU * centre * open / rate);
      const y = (1 - b - c) * x + b * memory[k][0] + c * memory[k][1];
      memory[k][1] = memory[k][0];
      x = memory[k][0] = y;
    });
    data[i] = x;
  }
  for (let i = data.length - 1; i > 0; i--) data[i] -= 0.985 * data[i - 1];
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  return data.map((v) => v / peak);
}

function play(buffer, gain, variation, pan = 0) {
  const voice = context.createBufferSource(), level = context.createGain();
  voice.buffer = buffer;
  voice.playbackRate.value = 1 + (Math.random() - 0.5) * variation;
  level.gain.value = gain;
  voice.connect(level).connect(context.destination);
  voice.start();
}

const silent = () => context?.state !== "running" || document.hidden;

export function playBoink(speed) {
  if (silent() || context.currentTime < nextBoink) return;
  nextBoink = context.currentTime + BOINK_GAP;
  play(spring, 0.10 + 0.22 * Math.min(1, speed / FULL_HIT), 0.12);
}

export function ringBell(strike) {
  if (silent() || context.currentTime < nextBell) return;
  nextBell = context.currentTime + BELL_GAP;
  const hard = Math.min(1, strike / FULL_STRIKE);
  play(bells[Math.floor(Math.random() * bells.length)], 0.012 + 0.07 * hard * hard, 0.05);
}

export function playLaugh() {
  if (silent()) return;
  play(laughter, 0.42, 0.05);
}

function mute() {
  context?.close().catch(() => {});
  context = null;
  button.setAttribute("aria-pressed", "false");
  button.title = "Turn sound on";
}

button.hidden = !window.AudioContext;
button.addEventListener("click", () => {
  if (context) return mute();
  try {
    const audio = new AudioContext();
    context = audio;
    audio.resume().catch(() => { if (context === audio) mute(); });
    spring ??= rubber();
    bells ??= [3150, 3480, 3890].map(sleighBell);
    if (!laughter) {
      const data = sing(audio.sampleRate);
      laughter = audio.createBuffer(1, data.length, audio.sampleRate);
      laughter.copyToChannel(data, 0);
    }
    nextBoink = nextBell = 0;
    button.setAttribute("aria-pressed", "true");
    button.title = "Mute sound";
  } catch {
    mute();
    button.hidden = true;
  }
});
