// What is heard of the hall round a replay: a good many people, far off. broadcast.js plays both of these.
//
//   replay_hall       they talk low among themselves; goes round until it is stopped
//   replay_applause   it breaks out all at once and dies away one by one, in about three seconds
import { band, dice, dull, ease, fill, level, wander } from "../../signal.js";
import { addSound } from "../../sound.js";

// The end of the round, so many seconds of it, goes over into its beginning.
const ROUND_S = 6, OVER_S = 0.5, TALKERS = 11;

addSound("replay_hall", {
  round: true,
  *make(rate) {
    const long = ROUND_S + OVER_S, all = new Float32Array(Math.ceil(rate * long)), random = dice(17), wall = dull(rate, 620), far = dull(rate, 900);
    for (let one = 0; one < TALKERS; one++) {
      const own = 88 + 130 * random.even(), loud = 0.4 + 0.6 * random.even(), tune = wander(random, 2.2, long), words = wander(random, 4.6 + 1.6 * random.even(), long), turns = wander(random, 0.45, long), vowel = wander(random, 5, long);
      const mouth = band(rate, 500, 180);
      let phase = random.even(), step = 0, wanted = 0, open = 0;
      for (let i = 0; i < all.length; i++) {
        if (i % 96 === 0) {
          const t = i / rate;
          mouth.tune(520 + 260 * vowel(t), 190);
          step = own * (1 + 0.16 * tune(t)) / rate;
          wanted = loud * Math.max(0, 0.25 + words(t)) * ease(0.5 + 1.6 * turns(t));
        }
        phase += step;
        open += 0.01 * (wanted - open);
        all[i] += open * mouth(2 * (phase % 1) - 1);
        if (i % 3072 === 3071) yield;
      }
    }
    // the room they are in, and all those who cannot be told apart
    for (let i = 0; i < all.length; i++) all[i] = far(all[i] + 0.5 * wall(random.bell()));
    const count = Math.round(rate * ROUND_S), out = all.slice(0, count), over = all.length - count;
    for (let i = 0; i < over; i++) out[i] = all[i] * Math.sqrt(i / over) + all[count + i] * Math.sqrt(1 - i / over);
    return level(out, 0.6, false);
  },
});

addSound("replay_applause", {
  *make(rate) {
    const out = new Float32Array(Math.ceil(rate * 3.2)), random = dice(41), far = dull(rate, 4800), clap = Math.round(0.045 * rate);
    for (let person = 0; person < 52; person++) {
      const hands = band(rate, 800 + 1300 * random.even(), 800), loud = 0.25 + 0.75 * random.even() ** 2, quick = 110 + 110 * random.even(), gap = 0.17 + 0.11 * random.even(), until = 1.1 + 1.9 * random.even();
      for (let at = 0.004 + 0.24 * random.even() ** 2; at < until; at += gap * (1 + 0.1 * random.bell())) {
        const first = Math.floor(at * rate), tired = 1 - 0.6 * ease(2.5 * at / until - 1.5);
        for (let k = 0; k < clap && first + k < out.length; k++) out[first + k] += loud * tired * hands(random.bell()) * Math.exp(-k / rate * quick);
      }
      yield;
    }
    yield* fill(out, rate, (t, i) => far(out[i]));
    return level(out, 0.85);
  },
});
