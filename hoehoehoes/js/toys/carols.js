// Carols: he plays four of them on himself, by heart and in four parts. The tune is on the two halves of his chest in turn, with
// sleigh bells over it, the middle parts are on his shoulders and sides, the bass is on his belly and the fa la las are on his
// cheeks. The words run along beside the songs, on a phone in the caption, and a bell bounces from one syllable to the next.
//
// Who taps him joins in, and whatever he is tapped on fits the chord; so do the letters A to ] of a keyboard. Who drags conducts
// him: every turn of the hand is a beat, a large movement is loud, and when the hand stops he holds the note until it goes on.
// The slider in the strip makes him slower or faster and leaves the pitch alone.
//
// Tunes and words are so old that they belong to everybody. The arrangements were written for him.
import { frame, now } from "../clock.js";
import { say } from "../hud.js";
import { borrowHands, under } from "../input.js";
import { TAU } from "../signal.js";
import { mixer, onSound, play, prepare } from "../sound.js";
import { chaseLights, houseLight, metresPerPixel, onScreen, quality } from "../stage.js";
import { bareHead } from "./barehead.js";
import { AHEAD, asked, busy, calm, CODES, hit, isReady, LADDER, overShorts, Player, readyBand, SPOTS, spotAt, subtitle, tone } from "./instrument.js";
import { chip, choices, dock } from "./tray.js";

const { abs, atan2, cos, exp, floor, hypot, log2, max, min, PI, round, sign, sin } = Math;
const BY = "carols";
const clamp = (x, low, high) => min(high, max(low, x));
// All that belongs to one time of being on: see start().
const state = {};

// ---- the music

// S A T B are the four parts, H is his voice, P his cheeks and R the bells, each alone. A line is notes, each with how many beats
// it lasts if that is not what the one before did; _ is a rest. chords are for who joins in. In words a - parts syllables and a =
// does so too and is seen; / ends a line; there is one for every note of S, or of H or P where S has a rest.
//   up      half tones higher than written          loud    1 is as usual
//   bells   the sleigh bells double the tune: true, or from and to which beat; "broken": they play broken chords instead
//   pops    from and to which beat the tune is on his cheeks                    hums    he hums the tune, an octave lower
//   shake   sleigh bells on every beat              roll    from which beat, how long and on which two notes his chest rolls
//   slow    [beat, how much of the usual speed]     wait    seconds that he keeps everybody waiting before this part
//   acts    [beat, one of ACTS]
// pulse: beats to a turn of the conductor's hand.
export const SONGS = [
  {
    name: "Jingle Bells", beats: 4, bpm: 190, pulse: 2, dance: "bounce", light: { fairy: 1.1 }, says: "Voilà !",
    sections: [
      { S: "_ 4 _ 3 D4 .5 E4", B: "D2 2 A2 D2 A2 1 _", chords: "D 8", bells: true, shake: true },
      {
        S: "F#4 1 F#4 F#4 2 F#4 1 F#4 F#4 2 F#4 1 A4 D4 1.5 E4 .5 F#4 4 G4 1 G4 G4 1.5 G4 .5 G4 1 F#4 F#4 F#4 .5 F#4 F#4 1 E4 E4 F#4 E4 2 A4 " +
           "F#4 1 F#4 F#4 2 F#4 1 F#4 F#4 2 F#4 1 A4 D4 1.5 E4 .5 F#4 4 G4 1 G4 G4 1.5 G4 .5 G4 1 F#4 F#4 F#4 .5 F#4 A4 1 A4 G4 E4 D4 4",
        A: "_ 1 D4 _ D4 _ D4 _ D4 _ D4 _ A3 _ D4 _ C4 _ D4 _ D4 _ D4 _ D4 _ D4 _ D4 _ C#4 _ C#4 " +
           "D4 1 D4 D4 2 D4 1 D4 D4 2 D4 1 D4 B3 1.5 C#4 .5 D4 4 D4 1 D4 D4 1.5 D4 .5 C#4 1 D4 D4 D4 .5 D4 E4 1 E4 C#4 C#4 A3 4",
        T: "_ 1 A3 _ A3 _ A3 _ A3 _ A3 _ F#3 _ A3 _ A3 _ B3 _ B3 _ A3 _ A3 _ G#3 _ G#3 _ G3 _ G3 " +
           "A3 1 A3 A3 2 A3 1 A3 A3 2 A3 1 F#3 F#3 1.5 A3 .5 A3 4 G3 1 G3 B3 1.5 B3 .5 A3 1 A3 A3 A3 .5 A3 C#4 1 C#4 A3 G3 F#3 4",
        B: "D2 2 A2 D2 A2 D2 F#2 D2 1 D3 C3 2 B2 G2 D3 A2 E2 G#2 A2 1 G2 F#2 E2 " +
           "D2 2 A2 D2 A2 D2 F#2 D2 1 D3 C3 2 B2 G2 A2 1 D2 F#2 D2 A2 A2 A2 C#3 D3 A2 D2 2",
        chords: "D 12 D 2 D7 2 G 4 D 4 E7 4 A7 4 D 14 D7 2 G 4 A7 1 D 3 A7 4 D 4",
        words: "Jin-gle bells, jin-gle bells, / jin-gle all the way! / Oh, what fun it is to ride / in a one=horse o-pen sleigh, hey! / " +
               "Jin-gle bells, jin-gle bells, / jin-gle all the way! / Oh, what fun it is to ride / in a one=horse o-pen sleigh.",
        bells: true, shake: true, acts: [[30, "hey"]],
      },
      {
        S: "A3 1 F#4 E4 D4 A3 3 A3 .5 A3 A3 1 F#4 E4 D4 B3 4 B3 1 G4 F#4 E4 C#4 4 A4 1 A4 G4 E4 F#4 1 _ 3",
        A: "_ 1 D4 _ D4 _ D4 _ D4 _ D4 _ D4 _ D4 _ D4 _ B3 _ B3 _ E4 _ E4 _ C#4 _ C#4 D4 1 _ 3",
        T: "_ 1 F#3 _ A3 _ F#3 _ F#3 _ F#3 _ A3 _ G3 _ G3 _ G3 _ G3 _ A3 _ A3 _ G3 _ G3 A3 1 _ 3",
        B: "D2 2 A2 D2 F#2 D2 A2 G2 B2 E2 B2 A2 C#3 A2 E2 D2 1 _ 3",
        H: "_ 29 A3 1 F#3 D3",
        chords: "D 12 G 4 Em 4 A 4 A7 4 D 4",
        words: "/ Dash-ing through the snow / in a one=horse o-pen sleigh, / o’er the fields we go, / laugh-ing all the way. Ho ho ho!",
        loud: 0.8,
      },
      {
        S: "F#4 1 F#4 F#4 2 F#4 1 F#4 F#4 2 F#4 1 A4 D4 1.5 E4 .5 F#4 4 G4 1 G4 G4 1.5 G4 .5 G4 1 F#4 F#4 F#4 .5 F#4 A4 1 A4 G4 E4 D4 3 _ 1",
        A: "D4 1 D4 D4 2 D4 1 D4 D4 2 D4 1 D4 B3 1.5 C#4 .5 D4 4 D4 1 D4 D4 1.5 D4 .5 C#4 1 D4 D4 D4 .5 D4 E4 1 E4 C#4 C#4 A3 3 _ 1",
        T: "A3 1 A3 A3 2 A3 1 A3 A3 2 A3 1 F#3 F#3 1.5 A3 .5 A3 4 G3 1 G3 B3 1.5 B3 .5 A3 1 A3 A3 A3 .5 A3 C#4 1 C#4 A3 G3 F#3 3 _ 1",
        B: "D2 2 A2 D2 A2 D2 F#2 D2 1 D3 C3 2 B2 G2 A2 1 D2 F#2 D2 A2 A2 A2 C#3 D3 A2 D2 _",
        H: "F#3 1 F#3 F#3 2 F#3 1 F#3 F#3 2 F#3 1 A3 D3 2 F#3 4 G3 1 G3 G3 2 G3 1 F#3 F#3 2 A3 1 A3 G3 E3 D3 3 _ 1",
        chords: "D 14 D7 2 G 4 A7 1 D 3 A7 4 D 4",
        words: "/ Jin-gle bells, jin-gle bells, / jin-gle all the way! / Oh, what fun it is to ride / in a one=horse o-pen sleigh!",
        loud: 1.1, bells: true, shake: true, slow: [[25, 1], [28, 0.84], [32, 0.8]], roll: [28, 3, "D4", "F#4"], acts: [[31.2, "sly"]],
      },
      { S: "D4 1 _ 3", A: "A3 1 _ 3", T: "F#3 1 _ 3", B: "D2 1 _ 3", P: "D5 1 _ 3", chords: "D 4", bells: true, loud: 1.15, wait: 0.45, acts: [[0, "last"]] },
    ],
  },
  {
    name: "Deck the Halls", beats: 4, bpm: 156, pulse: 2, dance: "bounce", light: { fairy: 1.15 }, says: "Merci, merci.",
    sections: [
      { S: "_ 8", R: "C6 .5 B5 A5 G5 F5 E5 D5 C5 B5 C6 G5 A5 E5 F5 C5 D5", B: "C3 2 G2 G2 1 A2 B2 _", chords: "C 4 G 4" },
      {
        S: "G4 1.5 F4 .5 E4 1 D4 C4 D4 E4 C4 D4 .5 E4 F4 D4 E4 1.5 D4 .5 C4 1 B3 C4 2 G4 1.5 F4 .5 E4 1 D4 C4 D4 E4 C4 D4 .5 E4 F4 D4 E4 1.5 D4 .5 C4 1 B3 C4 2",
        A: "E4 1 D4 C4 B3 A3 G3 G3 A3 B3 B3 C4 B3 G3 G3 G3 2 E4 1 D4 C4 B3 A3 G3 G3 A3 B3 B3 C4 B3 G3 G3 G3 2",
        T: "C4 1 B3 G3 G3 E3 G3 E3 F3 F3 G3 G3 G3 E3 F3 E3 2 C4 1 B3 G3 G3 E3 G3 E3 F3 F3 G3 G3 G3 E3 F3 E3 2",
        B: "C3 1 G2 C3 G2 A2 B2 C3 A2 G2 G2 C3 G2 G2 G2 C2 2 C3 1 G2 C3 G2 A2 B2 C3 A2 G2 G2 C3 G2 G2 G2 C2 2",
        chords: "C 1 G7 1 C 1 G 1 Am 1 G 1 C 1 F 1 G7 2 C 1 G7 1 C 1 G7 1 C 3 G7 1 C 1 G 1 Am 1 G 1 C 1 F 1 G7 2 C 1 G7 1 C 1 G7 1 C 2",
        words: "Deck the halls with boughs of hol-ly, / fa la la la la, la la la la! / ’Tis the sea-son to be jol-ly, / fa la la la la, la la la la!",
        bells: [[0, 8], [16, 24]], pops: [[8, 16], [24, 32]],
      },
      {
        S: "D4 1.5 E4 .5 F4 1 D4 E4 1.5 F4 .5 G4 1 D4 E4 .5 F#4 G4 1 A4 .5 B4 C5 1 B4 A4 G4 2",
        A: "B3 1 B3 B3 B3 C4 C4 C4 B3 C4 .5 C4 B3 1 C4 .5 D4 E4 1 D4 C4 B3 2",
        T: "G3 1 G3 G3 G3 G3 A3 G3 G3 G3 .5 D3 D3 1 D3 .5 G3 G3 1 G3 F#3 D3 2",
        B: "G2 1 D3 B2 G2 C3 A2 E2 G2 C3 .5 A2 G2 1 F#2 .5 G2 C3 1 D3 D2 G2 2",
        chords: "G7 4 C 1 F 1 C 1 G 1 C .5 D7 .5 G 1 D7 .5 G .5 C 1 G 1 D7 1 G 2",
        words: "/ Don we now our gay ap-par-el, / fa la la, la la la, la la la!",
        loud: 0.85, pops: [[8, 16]], acts: [[0, "parade"], [8, "asYouWere"]],
      },
      {
        S: "G4 1.5 F4 .5 E4 1 D4 C4 D4 E4 C4 A4 .5 A4 A4 A4 G4 1.5 F4 .5 E4 1 D4 C4 2",
        A: "E4 1 D4 C4 B3 A3 G3 G3 A3 C4 C4 C4 B3 C4 B3 G3 2",
        T: "C4 1 B3 G3 G3 E3 G3 E3 F3 F3 F3 G3 G3 G3 F3 E3 2",
        B: "C3 1 G2 C3 G2 A2 B2 C3 C3 F2 F2 E2 D2 G2 G2 C2 2",
        chords: "C 1 G7 1 C 1 G 1 Am 1 G 1 C 1 F 1 F 2 C 1 G7 1 C 1 G7 1 C 2",
        words: "/ Troll the an-cient Yule=tide ca-rol, / fa la la la la, la la la la!",
        bells: [[0, 8]], pops: [[8, 16]],
      },
      {
        S: "_ 8", P: "A4 .5 A4 A4 A4 G4 1.5 F4 .5 E4 1 D4 _ 2", chords: "F 2 C 1 G7 1 C 1 G7 3", words: "/ Fa la la la la, la la la…",
        loud: 0.62, slow: [[0, 0.9], [4, 0.72], [6, 0.5]], acts: [[5.5, "unsure"]],
      },
      { S: "C4 1 _ 3", A: "G3 1 _ 3", T: "E3 1 _ 3", B: "C2 1 _ 3", P: "C5 1 _ 3", chords: "C 4", words: "la!", bells: true, loud: 1.2, wait: 0.4, acts: [[0, "last"]] },
    ],
  },
  {
    name: "We Wish You", beats: 3, bpm: 172, pulse: 3, dance: "waltz", light: { fairy: 1.1 }, says: "Et bonne année !",
    sections: [
      { S: "_ 5 A3 1", A: "_ 1 A3 A3 _ G3 _", T: "_ 1 F#3 F#3 _ E3 _", B: "D2 1 _ 2 A2 1 _ 2", chords: "D 3 A7 3", words: "We", shake: true },
      {
        S: "D4 1 D4 .5 E4 D4 C#4 B3 1 B3 B3 E4 E4 .5 F#4 E4 D4 C#4 1 A3 A3 F#4 F#4 .5 G4 F#4 E4 D4 1 B3 A3 .5 A3 B3 1 E4 C#4 D4 2 A3 1",
        A: "_ 1 A3 A3 _ G3 G3 _ B3 B3 _ G3 G3 _ A#3 A#3 _ F#3 F#3 _ B3 G3 _ A3 _",
        T: "_ 1 F#3 F#3 _ D3 D3 _ G#3 G#3 _ E3 E3 _ E3 E3 _ D3 F#3 _ G3 E3 _ F#3 _",
        B: "D2 1 _ 2 G2 1 _ 2 E2 1 _ 2 A2 1 _ 2 F#2 1 _ 2 B2 1 _ 2 E2 1 _ A2 D2 _ A2",
        chords: "D 3 G 3 E7 3 A7 3 F#7 3 Bm 3 Em 2 A7 1 D 2 A 1",
        words: "wish you a mer-ry Christ-mas, / we wish you a mer-ry Christ-mas, / we wish you a mer-ry Christ-mas / and a hap-py new year! / Good",
        bells: true,
      },
      {
        S: "D4 1 D4 D4 C#4 2 C#4 1 D4 C#4 B3 A3 2 E4 1 F#4 E4 D4 A4 A3 A3 .5 A3 B3 1 E4 C#4 D4 2 B3 1",
        A: "A3 1 A3 A3 A3 2 A3 1 B3 A3 G#3 E3 2 C#4 1 D4 C#4 A3 F#4 F#3 F#3 .5 F#3 G3 1 B3 G3 A3 2 A3 1",
        T: "F#3 1 F#3 F#3 E3 2 E3 1 G#3 E3 D3 C#3 2 A3 1 A3 A3 F#3 D4 D3 F#3 .5 F#3 E3 1 G3 E3 F#3 2 D#3 1",
        B: "D2 3 A2 E2 A2 2 G2 1 F#2 A2 D2 D2 2 D3 1 E2 2 A2 1 D2 2 B2 1",
        chords: "D 3 A 3 E7 1 A 1 E7 1 A 2 A7 1 D 1 A 1 D 1 D 3 Em 2 A7 1 D 2 B7 1",
        words: "ti-dings we bring / to you and your kin, / good ti-dings for Christ-mas / and a hap-py new year! / We",
        loud: 0.8, slow: [[17, 1], [21, 0.85], [23, 0.62], [24, 0.55]], acts: [[23.4, "breathe"]],
      },
      {
        up: 2,
        S: "D4 1 D4 .5 E4 D4 C#4 B3 1 B3 B3 E4 E4 .5 F#4 E4 D4 C#4 1 A3 A3 F#4 F#4 .5 G4 F#4 E4 D4 1 B3 A3 .5 A3 B3 1 E4 C#4 D4 3",
        A: "_ 1 A3 A3 _ G3 G3 _ B3 B3 _ G3 G3 _ A#3 A#3 _ F#3 F#3 G3 B3 G3 A3 3",
        T: "_ 1 F#3 F#3 _ D3 D3 _ G#3 G#3 _ E3 E3 _ E3 E3 _ D3 F#3 E3 G3 E3 F#3 3",
        B: "D2 1 _ 2 G2 1 _ 2 E2 1 _ 2 A2 1 _ 2 F#2 1 _ 2 B2 1 _ 2 E2 2 A2 1 D3 A2 D2",
        H: "_ 1 A3 A3 _ B3 B3 _ G#3 G#3 _ A3 A3 _ A#3 A#3 _ F#3 F#3 _ 6",
        chords: "D 3 G 3 E7 3 A7 3 F#7 3 Bm 3 Em 2 A7 1 D 3",
        words: "wish you a mer-ry Christ-mas, / we wish you a mer-ry Christ-mas, / we wish you a mer-ry Christ-mas / and a hap-py new year!",
        loud: 1.1, bells: true, shake: true, wait: 0.75, slow: [[15, 1], [18, 0.85], [21, 0.66], [24, 0.66]], roll: [21, 2.6, "D4", "F#4"], acts: [[0, "shine"]],
      },
      { up: 2, S: "D4 1 _ 2", A: "A3 1 _ 2", T: "F#3 1 _ 2", B: "D2 1 _ 2", P: "D5 1 _ 2", chords: "D 3", bells: true, loud: 1.15, wait: 0.35, acts: [[0, "last"]] },
    ],
  },
  {
    name: "Mon beau sapin", beats: 3, bpm: 84, pulse: 1, dance: "lullaby", light: { him: 0.78, room: [0.52, 0.42, 0.34], fairy: 1.45 }, says: "Joyeux Noël.",
    sections: [
      { S: "_ 5 G3 1", B: "C2 3 C3 2 _ 1", chords: "C 6", words: "Mon", bells: "broken", hums: true, loud: 0.75 },
      {
        S: "C4 .75 C4 .25 C4 1 D4 E4 .75 E4 .25 E4 1.5 E4 .5 D4 E4 F4 1 B3 D4 C4 _ .5 G4 G4 E4 A4 1.5 G4 .5 G4 F4 F4 1.5 F4 .5 F4 D4 G4 1.5 F4 .5 F4 E4 E4 1 G3 " +
           "C4 .75 C4 .25 C4 1 D4 E4 .75 E4 .25 E4 1.5 E4 .5 D4 E4 F4 1 B3 D4 C4 2",
        A: "G3 2 G3 1 C4 2 C#4 1 A3 A3 G3 B3 G3 2 C4 1 C4 2 A3 1 A3 2 B3 1 B3 2 C4 2 _ 1 G3 2 G3 1 C4 2 C#4 1 A3 A3 G3 B3 G3 2",
        T: "E3 2 D3 1 G3 2 G3 1 F3 D3 F3 F3 E3 2 G3 1 A3 2 F3 1 F3 2 G3 1 F3 2 G3 2 _ 1 E3 2 D3 1 G3 2 G3 1 F3 D3 F3 F3 E3 2",
        B: "C3 2 B2 1 C3 2 A2 1 D3 F2 G2 G2 C2 2 E2 1 F2 2 D3 1 D2 2 G2 1 D3 2 C3 2 _ 1 C3 2 B2 1 C3 2 A2 1 D3 F2 G2 G2 C2 2",
        chords: "C 2 G 1 C 2 A7 1 Dm 2 G7 1 G7 1 C 2 C 1 F 2 Dm 3 G7 3 C 3 C 2 G 1 C 2 A7 1 Dm 2 G7 1 G7 1 C 2",
        words: "beau sa-pin, roi des fo-rêts, / que j’ai-me ta ver-du-re ! / Quand, par l’hi-ver, bois et gué-rets / sont dé-pouil-lés de leurs at-traits, / " +
               "mon beau sa-pin, roi des fo-rêts, / tu gar-des ta pa-ru-re.",
        bells: "broken", hums: true, loud: 0.75, slow: [[9, 1], [11, 0.8], [12, 1], [21, 1], [23, 0.8], [24, 1], [31, 1], [34, 0.76], [36, 0.6]],
      },
      { S: "_ 6", chords: "C 6", acts: [[1.6, "pardon"]] },
    ],
  },
];

const PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, KINDS = { "": [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10] };
const halfTones = ([name, sharp]) => PITCH[name] + (sharp === "#" ? 1 : 0);
const noteOf = (word) => 12 * (Number(word.at(-1)) + 1) + halfTones(word);

// Words and numbers in turn, a number left out being the one before, as [{ at, long, word }].
function readLine(line) {
  const found = [];
  let long = 1, at = 0;
  for (const word of line.split(" ")) {
    if (/^[\d.]/.test(word)) found.at(-1).long = long = Number(word);
    else found.push({ word, long });
  }
  for (const one of found) {
    one.at = at;
    at += one.long;
  }
  return found;
}
const notesOf = (line = "") => (line ? readLine(line) : []).filter(({ word }) => word !== "_").map((one) => ({ ...one, note: noteOf(one.word) }));
const chordsOf = (line) => readLine(line).map(({ at, long, word }) => {
  const [, root, kind] = /^([A-G]#?)(.*)$/.exec(word);
  return { at, long, tones: KINDS[kind].map((up) => (halfTones(root) + up) % 12) };
});
// Lines of syllables, each with whether a space comes after it.
const syllablesOf = (words) => words.split(" / ").map((line) => line.split(" ").reduce((said, word) => {
  // a sign that stands alone, as it does in French, goes with what is before it
  if (/^[!?;:]$/.test(word)) said.at(-1).text += `\u00a0${word}`;
  else word.split(/(?<=[-=])/).forEach((text, k, all) => said.push({ text: text.replace("-", "").replace("=", "-"), space: k === all.length - 1 }));
  return said;
}, []));

// Who plays each part: the sound, how loud and how hard at full strength, and the spots that take turns.
const PECS = [["pec_R"], ["pec_L"]], RINGERS = [["bell_R"], ["bell_L"]];
const PARTS = {
  S: { voice: "chest", gain: 0.52, hard: 1.5, spots: PECS },
  A: { voice: "side", gain: 0.30, hard: 1.3, spots: [["shoulder_R", "shoulder_L"]] },
  T: { voice: "side", gain: 0.30, hard: 1.3, spots: [["flank_R", "flank_L"]] },
  B: { voice: "belly", gain: 0.62, hard: 1.55, spots: [["belly_low"], ["belly_high"]] },
  H: { voice: "ho", gain: 0.62, hard: 1.3, spots: [["beard", "belly_low"]] },
  P: { voice: "cheek", gain: 0.44, hard: 1.9, spots: [["cheek_R"], ["cheek_L"]] },
  R: { voice: "bell", gain: 0.26, hard: 1, spots: RINGERS },
  bells: { voice: "bell", gain: 0.17, hard: 0.9, spots: RINGERS },
  broken: { voice: "bell", gain: 0.17, hard: 0.9, spots: RINGERS },
  hums: { voice: "oo", gain: 0.42, hard: 0.35, spots: [["beard"]] },
  roll: { voice: "chest", gain: 0.36, hard: 0.8, spots: PECS },
};
const sideOf = (spot) => (spot.endsWith("_R") ? -1 : spot.endsWith("_L") ? 1 : 0);

// The n-th note of a part, as something to do a little before `at`, for so many seconds.
const strikeNote = (part, note, loud, n) => (at, seconds) => {
  const { voice, gain, hard, spots } = PARTS[part], where = spots[n % spots.length], side = where.length > 1 ? 0 : sideOf(where[0]), force = loud * state.force;
  const sounds = tone(BY, voice, note, { at, gain: gain * force ** 1.3, pan: 0.32 * side });
  for (const spot of where) hit(BY, spot, hard * force, at);
  if (part === "S") {
    state.sounding = note;
    state.him.later(at, () => state.him.push(side, 0.45 * force));
  }
  if (part === "bells") {
    // a shaken bell rings for long, and would be out of tune with the next one
    const { ringing } = state;
    if (ringing.note !== note) {
      state.him.later(at, () => ringing.sounds.forEach((one) => one?.stop(0.08)));
      state.ringing = { note, sounds: [] };
    }
    state.ringing.sounds.push(sounds);
  }
  if (part === "H") state.him.later(at, () => state.him.push(0, -0.9 * force));
  if (part === "hums") state.him.later(at + seconds - 0.04, () => sounds?.stop(0.12));
};

const GRAIN = 24, ROLL = 0.25, SHAKEN = 0.5, EARLIEST_S = 1.6, FIRST_S = 0.8, LINGERS_S = 0.35;
// The speed at a beat, between the [beat, speed] pairs.
function speedAt(slow, beat) {
  const i = slow.findIndex(([at]) => at > beat);
  if (i < 0) return slow.at(-1)?.[1] ?? 1;
  if (i === 0) return 1;
  const [[a, from], [b, to]] = [slow[i - 1], slow[i]];
  return from + (to - from) * (beat - a) / (b - a);
}
const within = (ranges, beat) => ranges === true || Array.isArray(ranges) && ranges.some(([from, to]) => beat >= from && beat < to);
// The first beat of a bar is the strongest, and what falls between two beats the weakest.
const stress = (beat, beats) => (beat % 1 ? 0.78 : beat % beats === 0 ? 1 : beats === 4 && beat % 4 === 2 ? 0.92 : 0.85);
const BROKEN = [0, 1, 2, 3, 2, 1];

// Gets a song by heart: all that happens in it, soonest first, as { s, seconds, act }, s in seconds from its start at the usual
// speed; its lines of words; its chords; the beats of the conductor; and which second a beat falls on, and the other way about.
export function learn({ beats, bpm, pulse, sections }) {
  const events = [], chords = [], seconds = [0], words = [], sung = [];
  let from = 0;
  for (const { S, H, P, chords: harmony, words: text, up = 0, loud = 1, bells, pops, hums, shake, slow = [], wait = 0, roll, acts = [], ...parts } of sections) {
    const add = (at, act, long = 0) => events.push({ beat: from + at, long, act });
    const tune = notesOf(S), known = chordsOf(harmony), length = known.at(-1).at + known.at(-1).long;
    seconds[seconds.length - 1] += wait;
    for (let k = 1; k <= length * GRAIN; k++) seconds.push(seconds.at(-1) + 60 / (bpm * GRAIN * speedAt(slow, (k - 0.5) / GRAIN)));
    for (const { at, long, tones } of known) chords.push({ at: from + at, to: from + at + long, tones: tones.map((one) => (one + up) % 12) });

    tune.forEach(({ at, long, note }, n) => {
      const force = loud * stress(at, beats), popping = within(pops, at);
      add(at, strikeNote("S", note + up, popping ? 0.55 * force : force, n));
      if (popping) add(at, strikeNote("P", note + up + 12, force, n));
      if (hums) add(at, strikeNote("hums", note + up - 12, force, n), long);
      if (!within(bells, at)) return;
      // a bell cannot hold a long note, so it is shaken
      for (let more = 0; more === 0 || more < long - SHAKEN / 2; more += SHAKEN) add(at + more, strikeNote("bells", note + up + 24, more ? 0.45 * force : force, n + more / SHAKEN));
    });
    if (bells === "broken") {
      for (let k = 0; k < 2 * length; k++) {
        const { tones } = known.find(({ at, long }) => k / 2 < at + long), scale = tones.map((one) => 84 + (one + up) % 12).sort((a, b) => a - b);
        add(k / 2, strikeNote("broken", scale[BROKEN[k % 6]] ?? scale[0] + 12, k % 6 ? 0.6 * loud : loud, k));
      }
    }
    for (const [part, line] of Object.entries({ H, P, ...parts })) {
      notesOf(line).forEach(({ at, long, note }, n) => add(at, strikeNote(part, note + up, loud * stress(at, beats), n), long));
    }
    for (let k = 0; shake && k < length; k++) add(k, (at) => play("shake", { by: BY, at, gain: (k % beats ? 0.14 : 0.22) * state.force }));
    if (roll) {
      const [start, long, ...two] = roll;
      for (let k = 2; k * ROLL < long; k++) add(start + k * ROLL, strikeNote("roll", noteOf(two[k % 2]) + up, 0.35 + 0.65 * k * ROLL / long, k));
    }
    for (const [at, name] of acts) add(at, ACTS[name]);

    if (text) {
      const alone = [...notesOf(H), ...notesOf(P)].filter((one) => !tune.some(({ at, long }) => one.at >= at && one.at < at + long));
      words.push(text);
      sung.push(...[...tune, ...alone].map(({ at }) => from + at).sort((a, b) => a - b));
    }
    from += length;
  }
  const when = (beat) => {
    const x = clamp(beat * GRAIN, 0, seconds.length - 1), i = floor(x);
    return seconds[i] + (x - i) * ((seconds[i + 1] ?? seconds[i]) - seconds[i]);
  };
  const beatAt = (s) => {
    let low = 0, high = seconds.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (seconds[middle] <= s) low = middle;
      else high = middle;
    }
    return (low + clamp((s - seconds[low]) / (seconds[high] - seconds[low]), 0, 1)) / GRAIN;
  };
  for (const one of events) Object.assign(one, { s: when(one.beat), seconds: when(one.beat + one.long) - when(one.beat) });
  events.sort((a, b) => a.s - b.s);

  let n = 0, ended = null;
  const lines = syllablesOf(words.join(" ")).map((line) => {
    const syllables = line.map((one) => ({ ...one, s: when(sung[n++]) })), first = syllables[0].s;
    // it is there in time to be read, but not before the one before it has been sung, and the first leaves room for the hint
    const shown = ended === null ? first - FIRST_S : max(first - EARLIEST_S, ended + min(LINGERS_S, 0.45 * (first - ended)));
    ended = syllables.at(-1).s;
    return { from: shown, syllables };
  });
  const pulses = Array.from({ length: floor(from / pulse) }, (_, k) => when(k * pulse));
  return { events, lines, pulses, when, beatAt, end: when(from), beatSeconds: 60 / bpm, chordAt: (beat) => (chords.find(({ to }) => beat < to) ?? chords.at(-1)).tones };
}

// ---- time

// The song has seconds of its own, and state.anchors say which of them is heard when. Each holds from its `at` until the next
// one's: s goes by at `pace` times the usual speed, but not past `limit`, a beat that the conductor's hand has yet to give.
function secondAt(t) {
  const one = state.anchors.findLast(({ at }) => at <= t) ?? state.anchors[0];
  return min(one.limit, one.s + (t - one.at) * one.pace);
}
function goOn(pace, { at = now(), s = secondAt(at), limit = Infinity } = {}) {
  state.anchors = [...state.anchors.filter((one) => one.at < at).slice(-3), { at, s, pace, limit }];
}
const beatNow = (t = now()) => state.known.beatAt(secondAt(t));

// A conductor cannot be known far ahead.
const SOON = 0.07;
// Hands to the clock what is due next.
function handOut(at) {
  const { at: from, s, pace, limit } = state.anchors.at(-1), { events } = state.known, until = at + (state.hand.leads ? SOON : AHEAD);
  for (let one; (one = events[state.next]) && one.s < limit - 1e-6; state.next++) {
    const due = from + (one.s - s) / pace;
    if (due > until) return;
    one.act(max(due, at), one.seconds / pace);
  }
}

// ---- how he takes it

const later = (at, act) => state.him.later(at, act);
// How he stands while he plays, and what he does on top of that.
const hold = (more = {}) => state.him.hold({ ...STANDS[state.song.dance], ...more });
const STANDS = { bounce: { nod: -0.04 }, waltz: { nod: -0.05 }, lullaby: { nod: -0.10, cock: 0.05 } };
// They go by the beat, so that they are in time at any speed and stand still when he waits.
const DANCES = {
  bounce(b, to) {
    to.sway += 0.030 * sin(PI * b / 2);
    to.cock -= 0.07 * sin(PI * b / 2);
    to.rise -= 0.010 * cos(PI * b);
    to.look += 0.10 * sin(PI * b / 16);
  },
  waltz(b, to) {
    to.sway += 0.036 * sin(PI * b / 3);
    to.lean += 0.018 * sin(PI * b / 3);
    to.cock -= 0.09 * sin(PI * b / 3);
    to.rise -= 0.010 * cos(TAU * b / 3);
  },
  lullaby(b, to) {
    to.sway += 0.028 * sin(PI * b / 3);
    to.lean += 0.022 * sin(PI * b / 3);
    to.cock += 0.08 * sin(PI * b / 3);
  },
};
function dance(t, to) {
  const { song, hand, parade, started, over } = state;
  if (started && !over) {
    const b = beatNow(t), moves = Object.assign(state.moves, { sway: 0, lean: 0, cock: 0, rise: 0, look: 0, nod: 0, shimmy: 0, tilt: 0 });
    DANCES[song.dance](b, moves);
    if (parade) moves.shimmy += 0.16 * sin(PI * b);
    // he watches the hand that leads him, and shakes all over while he holds a note for it
    if (hand.leads) {
      moves.look = 0.5 * clamp(hand.tip.x / innerWidth * 2 - 1, -1, 1);
      moves.nod = 0.28 * clamp(hand.tip.y / innerHeight * 2 - 0.7, -0.6, 1);
      moves.tilt = 0.05 * hand.strain * sin(TAU * 9 * t);
    }
    for (const name of Object.keys(moves)) to[name] += moves[name];
  }
}

// What happens at one place of a song, a little before `at`.
const COLOURS = [[1.5, 0.35, 0.75], [1.5, 0.9, 0.25], [0.3, 1.3, 0.55], [0.4, 0.6, 1.6]];
const ACTS = {
  // hey! and the hat goes up
  hey(at) {
    play("hey", { by: BY, at: at - 0.03, gain: 0.8 });
    for (const [spot, hard] of [["belly_high", 1.8], ["shoulder_R", 1.7], ["shoulder_L", 1.7]]) hit(BY, spot, hard, at);
    later(at - 0.05, () => hold({ rise: 0.04, nod: -0.2, hatRise: 0.075 }));
    later(at + 0.27, () => hold({ rise: -0.012, nod: 0.06 }));
    later(at + 0.55, () => hold());
  },
  // his gay apparel: the hat to one side, the shoulders, and all the colours there are
  parade(at) {
    const beat = state.known.beatSeconds;
    later(at, () => {
      state.parade = true;
      hold({ hatTilt: 0.32, cock: 0.10, nod: -0.16, bow: -0.05 });
    });
    COLOURS.forEach((room, k) => later(at + 2 * k * beat, () => houseLight(BY, { ...state.song.light, room }, 0.45)));
  },
  asYouWere(at) {
    later(at, () => {
      state.parade = false;
      hold();
      houseLight(BY, state.song.light, 0.8);
    });
  },
  // is there not something missing? He looks round for help, and nobody dares to breathe
  unsure(at) {
    state.sounding = null;
    later(at, () => hold({ cock: 0.24, look: 0.12, nod: 0.03 }));
    later(at + 0.75, () => hold({ cock: -0.2, look: -0.12, nod: 0.03, rise: 0.012 }));
  },
  sly(at) {
    state.sounding = null;
    later(at, () => hold({ cock: 0.16, look: 0.14, nod: 0.10 }));
  },
  // he fills himself up with air before it goes on a tone higher
  breathe(at) {
    later(at, () => hold({ rise: 0.045, bow: -0.15, nod: -0.24, tilt: 0 }));
  },
  shine(at) {
    later(at, () => {
      hold({ rise: 0.02, hatRise: 0.06, nod: -0.08 });
      houseLight(BY, { him: 1.12, room: [1.25, 1.12, 0.95], fairy: 1.4 }, 0.25);
    });
    later(at + 0.4, () => hold());
  },
  // the very last note
  last(at) {
    for (const spot of ["shoulder_R", "shoulder_L", "belly_high", "bobble"]) hit(BY, spot, 1.4, at);
    later(at - 0.02, () => hold({ rise: 0.045, nod: -0.24, hatRise: 0.06, look: 0 }));
    later(at + 0.32, () => hold({ rise: -0.01, nod: -0.1 }));
  },
  // It was so quiet and solemn. Then his belly says something. He looks down at it, and up again
  pardon(at) {
    state.line?.drop();
    later(at - 0.3, () => hold({ nod: -0.1 }));
    tone(BY, "belly", 48, { at, gain: 0.5 });
    hit(BY, "belly_low", 1.5, at);
    later(at + 0.55, () => hold({ nod: 0.34, bow: 0.05 }));
    later(at + 1.6, () => hold({ nod: -0.02, cock: 0.08 }));
    later(at + 1.75, () => { state.line = tell("Pardon.", 1.7); });
  },
};

// The proud nod: he waits for the applause with his chin up, and then agrees with it.
const NEXT_S = 4.4, REST_S = 0.7;
function finish(at) {
  const { song, played } = state;
  Object.assign(state, { over: true, parade: false });
  played.add(song.name);
  const last = played.size === SONGS.length;
  hold({ nod: -0.2, bow: -0.1, rise: 0.012, cock: 0 });
  later(at + 0.85, () => {
    play("mmm", { by: BY, gain: 0.5 });
    hold({ nod: 0.3, bow: 0.05, cock: 0 });
  });
  later(at + 1.4, () => hold({ nod: -0.12, bow: -0.04, cock: 0 }));
  later(at + 1.5, () => { state.line = tell(song.says, 2.2); });
  if (last) return later(at + 2.6, applaud);
  later(at + 2.9, () => hold());
  later(at + NEXT_S, () => begin(SONGS[(SONGS.indexOf(song) + 1) % SONGS.length].name));
}

// After all four of them somebody has to clap, so he does it himself: the two halves of his chest are as good as hands.
const CLAPS = 17;
function applaud() {
  const from = now() + 0.1;
  state.played.clear();
  hold({ nod: -0.08, bow: -0.03, rise: 0.012 });
  // with thanks to both sides of the house
  later(from + 0.6, () => hold({ look: 0.28, nod: -0.02, tilt: 0.03 }));
  later(from + 1.6, () => hold({ look: -0.28, nod: -0.02, tilt: -0.03 }));
  for (let k = 0, at = from; k < CLAPS; k++, at += 0.135 + 0.02 * sin(9 * k) + 0.003 * k) {
    const loud = min(1, 0.45 + 0.08 * k) * (1 - 0.6 * max(0, k / CLAPS - 0.6)), when = at;
    later(when - 0.1, () => {
      play("slap", { by: BY, at: when, gain: 0.3 * loud, rate: 1.5 + 0.12 * sin(5 * k), pan: k % 2 ? 0.3 : -0.3 });
      hit(BY, k % 2 ? "pec_L" : "pec_R", 2 * loud, when);
      if (k % 4 === 2) hit(BY, "belly_low", 0.45 * loud, when);
    });
  }
  later(from + 2.9, () => hold({ bow: 0.17, nod: 0.3 }));
  later(from + 4.1, () => {
    // he is his own man again until somebody asks for more
    state.him.hold({});
    state.him.dances(null);
    houseLight(BY, {}, 2);
    state.offer = chip("Encore!", () => begin(SONGS[0].name), 20, "carols");
  });
}

// ---- the words, and the bell that bounces along

// Where there is room the words stand in the strip, beside the songs; else they are the page's caption. The bell hops this high
// over them.
const LEAP_PX = 36;
const ROOMY = "(orientation: landscape) and (min-width: 64em) and (min-height: 30em), (orientation: portrait) and (min-width: 35em)", roomy = matchMedia(ROOMY);
function tell(text, seconds) {
  const { line, strip: { sheet } } = state, inStrip = roomy.matches;
  if (line?.inStrip !== inStrip) line?.drop();
  if (!inStrip) {
    // where the page has its captions in front of the shorts he sings without words, and where the bell would hop across them,
    // without the bell
    const { drop, box } = subtitle(text, seconds);
    return { drop, inStrip, hops: !overShorts(box, LEAP_PX) };
  }
  const words = document.createElement("span"), drop = () => words.remove();
  words.append(text);
  sheet.replaceChildren(words);
  words.animate({ opacity: [0.3, 1] }, 160);
  if (seconds < Infinity) later(now() + seconds, drop);
  return { drop, inStrip, hops: true };
}

function showLine(k) {
  const { syllables } = state.known.lines[k], text = document.createElement("span"), hop = Object.assign(document.createElement("i"), { className: "hop", innerHTML: "<i></i>" });
  const spans = syllables.map((one) => Object.assign(document.createElement("span"), { textContent: one.text }));
  text.className = "sung";
  text.append(hop, ...syllables.flatMap(({ space }, i) => (space ? [spans[i], " "] : [spans[i]])));
  // what a screen reader is given
  const plain = text.textContent.trim();
  text.toString = () => plain;
  state.line = { ...tell(text, Infinity), k, spans, hop, places: null, lit: -1 };
  hop.hidden = !state.line.hops;
}

function sing(s) {
  const { lines, beatSeconds } = state.known, k = lines.findLastIndex(({ from }) => from <= s);
  if (k >= 0 && state.shown !== k) showLine(state.shown = k);
  const { line } = state, all = lines[line?.k]?.syllables;
  if (!all) return;
  const i = all.findLastIndex((one) => one.s <= s + 0.02);
  if (i !== line.lit) {
    line.spans.forEach((span, j) => { span.className = j < i ? "said" : j === i ? "now" : ""; });
    line.lit = i;
  }
  if (calm.matches || line.hop.hidden || !line.hop.isConnected) return;
  if (!line.places) {
    const from = line.hop.getBoundingClientRect();
    line.places = line.spans.map((span) => {
      const { left, width, top } = span.getBoundingClientRect();
      return [left + width / 2 - from.left, top - from.top];
    });
  }
  // from one syllable to the next in one leap, or bouncing on the spot first if there is time; the first drops from above
  const [x, y] = line.places[max(0, i)], next = all[i + 1], [toX, toY] = line.places[i + 1] ?? [x, y];
  let height, across = 0, down = 0;
  if (i < 0) height = 2.6 * clamp((next.s - s) / 0.42, 0, 1) ** 2;
  else {
    const gap = next ? next.s - all[i].s : beatSeconds, leaps = max(1, round(gap / (1.25 * beatSeconds))), at = (s - all[i].s) / gap * leaps, u = at % 1;
    height = min(1.5, 0.75 + 0.9 * gap / leaps) * 4 * u * (1 - u);
    if (!next) height *= exp(-1.1 * at);
    else if (at >= leaps - 1) [across, down] = [(toX - x) * u, (toY - y) * u];
  }
  // the strip is low
  if (line.inStrip) height *= 0.7;
  line.hop.firstChild.style.transform = `translate(${(x + across).toFixed(1)}px, calc(${(y + down).toFixed(1)}px - ${height.toFixed(2)}rem)) rotate(${(9 * sin(5 * s)).toFixed(1)}deg)`;
}

// ---- who joins in

// The nearest tone of the chord of this moment.
const NEAR = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6];
const fits = (note) => {
  const tones = state.known.chordAt(beatNow());
  return NEAR.map((step) => note + step).find((one) => tones.includes(one % 12));
};
// How near to a beat is in time, seconds, and after how many of those he is pleased.
const IN_TIME_S = 0.09, PLEASED = 8;

function join(spot, more = {}) {
  const { him, known, started, over } = state;
  him.note(spot, { ...more, note: fits(more.note ?? SPOTS[spot].note) });
  if (!started || over) return;
  const b = 2 * beatNow(), pace = state.anchors.at(-1).pace || 1;
  state.good = abs(b - round(b)) * known.beatSeconds / 2 / pace < IN_TIME_S ? state.good + 1 : 0;
  if (state.good < PLEASED) return;
  state.good = -2 * PLEASED;
  play("ooh", { by: BY, gain: 0.5 });
  hold({ nod: 0.12, hatRise: 0.05 });
  later(now() + 0.35, () => hold());
}

function keyDown(e) {
  const k = CODES.indexOf(e.code);
  if (k < 0 || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || busy()) return;
  e.preventDefault();
  // the tones of the chord from the C below the middle one up, a key each
  const tones = state.known.chordAt(beatNow()), scale = Array.from({ length: 36 }, (_, i) => 48 + i).filter((note) => tones.includes(note % 12));
  join(LADDER[round(k / (CODES.length - 1) * (LADDER.length - 1))], { note: scale[min(k, scale.length - 1)], voice: "chest", loud: e.shiftKey ? 1.2 : 0.85 });
}

// ---- who conducts

// A drag conducts once it is this long. A turn of the hand is one when it goes back by BACK_PX, and is a beat if it was a good
// movement; two beats are at least GAP_S apart. He can go this much slower and faster than usual, and hold a note this long.
const START_PX = 14, BACK_PX = 9, LEAST_PX = 24, GAP_S = 0.17, SLOWEST = 0.3, FASTEST = 2.6, BREATH_S = 4;

// Follows one coordinate, and the other one with it. When it goes back the way it came it tells how far it had come since it last
// did, with its sign, and how far the other had gone to and fro meanwhile.
function turning() {
  let way = 0, last = null, edge = null, low = Infinity, high = -Infinity;
  return (v, other) => {
    last ??= edge = v;
    [low, high] = [min(low, other), max(high, other)];
    if (!way) {
      if (abs(v - last) > BACK_PX) [way, edge] = [sign(v - last), v];
      return null;
    }
    if ((v - edge) * way > 0) edge = v;
    if ((edge - v) * way < BACK_PX) return null;
    const turn = { came: edge - last, beside: high - low };
    [last, edge, way, low, high] = [edge, v, -way, other, other];
    return turn;
  };
}

function hands(what, e) {
  const { hand } = state;
  if (what === "down") {
    const at = under(e.clientX, e.clientY), spot = at && spotAt(at);
    if (spot) join(spot, { loud: 0.95, touched: at });
    if (hand.id === null) Object.assign(hand, { id: e.pointerId, fromX: e.clientX, fromY: e.clientY, x: e.clientX, y: e.clientY, across: turning(), downward: turning() });
    return true;
  }
  if (e.pointerId !== hand.id) return false;
  // up, or let go where the page could not see it
  if (what === "up" || e.buttons === 0) {
    hand.id = null;
    if (hand.leads) letGo();
    return false;
  }
  Object.assign(hand, { x: e.clientX, y: e.clientY });
  if (!hand.leads) {
    if (hypot(hand.x - hand.fromX, hand.y - hand.fromY) < START_PX) return false;
    Object.assign(hand, { leads: true, gave: -Infinity, every: null, next: null, stuck: null, strain: 0, trail: [], tip: { x: hand.x, y: heldAt(hand).y - STICK_PX, vx: 0, vy: 0 } });
  }
  const across = hand.across(hand.x, hand.y), downward = hand.downward(hand.y, hand.x);
  // the lowest point of a movement up and down or round and round, and both ends of one from side to side
  if (downward && downward.came >= LEAST_PX && downward.came > 0.6 * downward.beside) give(downward.came);
  else if (across && abs(across.came) >= LEAST_PX && abs(across.came) > 1.5 * across.beside) give(abs(across.came));
  return false;
}

// A beat of the hand, and how large it was, in pixels.
function give(size) {
  const at = now(), { hand, known, started, over } = state, since = at - hand.gave;
  if (since < GAP_S) return;
  hand.gave = at;
  // some fly far and some hardly at all, or they are a ring of dots
  state.sparks = calm.matches ? [] : Array.from({ length: 9 }, (_, k) => {
    const way = 2.4 * k + at, fast = 40 + 130 * ((0.38 * k + at) % 1);
    return { x: hand.tip.x, y: hand.tip.y, vx: fast * cos(way), vy: fast * sin(way) - 50, left: 1 - 0.3 * ((0.62 * k) % 1) };
  });
  state.force += 0.7 * (clamp(0.5 + 0.9 * size / min(innerWidth, innerHeight, 640), 0.55, 1.25) - state.force);
  state.him.push(0, 0.5);
  if (!started || over) return;
  const { pulses, end } = known, s = secondAt(at), pace = state.anchors.at(-1).pace;
  if (since < 2.5) hand.every = hand.every ? hand.every + 0.55 * (since - hand.every) : since;
  // which beat of the song it is: the one that he waits for, or, to begin with, the nearest
  let k = hand.next ?? pulses.reduce((best, one, i) => (abs(one - s) < abs(pulses[best] - s) ? i : best), 0);
  if (k >= pulses.length) return;
  // a hand that is much too fast for him gives a beat that he is not at yet
  if (s < pulses[k] - 0.6 * (pulses[k] - (pulses[k - 1] ?? 0))) return goOn(min(FASTEST, 1.25 * pace), { at, limit: pulses[k] });
  const to = pulses[k + 1] ?? end;
  hand.next = k + 1;
  hand.stuck = null;
  hand.strain = 0;
  goOn(clamp((to - pulses[k]) / (hand.every ?? (to - pulses[k]) / (pace || 1)), SLOWEST, FASTEST), { at: at + 0.02, s: pulses[k], limit: pulses[k + 1] ?? Infinity });
}

// The hand is gone, or he cannot wait any longer: he goes on alone, as fast as it was, and comes back to the speed of the slider.
function letGo() {
  const { hand } = state, { pace, limit } = state.anchors.at(-1), at = now();
  Object.assign(hand, { leads: false, next: null, stuck: null, strain: 0, left: at });
  if (limit < Infinity) goOn(pace, { at: at + 0.02 });
}

// The hand has stopped. He rolls the last note of the tune on his chest and grows louder, until he is out of breath.
const ROLLS_S = 0.085;
function wait(at) {
  const { hand, sounding } = state;
  if (hand.stuck === null) Object.assign(hand, { stuck: at, roll: at + 0.16, rolled: 0 });
  const long = at - hand.stuck;
  hand.strain = sounding ? min(1, long / BREATH_S) ** 1.5 : 0;
  for (; sounding && hand.roll < at + SOON; hand.roll += ROLLS_S) strikeNote("roll", sounding, 0.4 + 0.75 * hand.strain, hand.rolled++)(hand.roll);
  if (long < BREATH_S) return;
  const { pace, limit } = state.anchors.at(-1);
  Object.assign(hand, { next: null, stuck: null, strain: 0 });
  play("phew", { by: BY, gain: 0.8 });
  hold({ bow: 0.13, nod: 0.26, rise: -0.025 });
  later(at + 1.1, () => hold());
  goOn(max(0.7, pace), { at: at + 1.15, s: limit });
}

// ---- the baton

// Where it is held: at the hand, but over the middle of him never lower than his belt, or it would stand up in front of his shorts.
const BELT = { x: 0, y: -0.31, z: 0.3 }, HIPS = 0.25, belt = { set(x, y) { Object.assign(this, { x, y }); return this; } };
function heldAt({ x, y }) {
  onScreen(BELT, belt);
  return { x, y: min(y, belt.y + 4 * max(0, abs(x - belt.x) - HIPS / metresPerPixel)) };
}

const STICK_PX = 104, WHIP = 34, TRAIL_S = 0.42, SPARKS_S = 0.45;
// The trail is a ribbon of light with a bright middle: how far each of the two goes to either side, pixels, and how bright it is.
// Its pieces fade from one to the next.
const RIBBONS = [[5, 0.10], [1.7, 0.42]], PIECES = 8;
// From the side of the stick and of its cork that has the light, the left one, to the other.
const WHITE = ["#fffaf0", "#f3e7d0", "#b9a17c", "#8a7253", "#b3966e"], CORK = ["#cf9760", "#e6b47c", "#a86d3c", "#673a1b", "#8f5a30"];

function drawTrail(pen, trail) {
  const last = trail.length - 1, way = trail.map((_, i) => {
    const a = trail[max(0, i - 1)], b = trail[min(last, i + 1)], long = hypot(b.x - a.x, b.y - a.y) || 1;
    return [(a.y - b.y) / long, (b.x - a.x) / long];
  });
  for (const [far, bright] of RIBBONS) {
    // it leaves the tip as thin as that is, and gets thinner again toward its end
    const rim = trail.map(({ x, y, left }, i) => {
      const wide = far * left * min(1, 0.3 + 5 * (1 - left));
      return [x + wide * way[i][0], y + wide * way[i][1], x - wide * way[i][0], y - wide * way[i][1]];
    });
    for (let piece = 0; piece < PIECES; piece++) {
      const from = round(piece / PIECES * last), to = round((piece + 1) / PIECES * last);
      if (from === to) continue;
      const light = pen.createLinearGradient(trail[from].x, trail[from].y, trail[to].x, trail[to].y);
      [from, to].forEach((i, end) => light.addColorStop(end, `rgb(255 200 118 / ${(bright * trail[i].left ** 1.7).toFixed(3)})`));
      pen.fillStyle = light;
      pen.beginPath();
      for (let i = from; i <= to; i++) pen.lineTo(rim[i][0], rim[i][1]);
      for (let i = to; i >= from; i--) pen.lineTo(rim[i][2], rim[i][3]);
      pen.fill();
    }
  }
}

// Soft glints that a beat throws off, and that fall.
function drawSparks(pen, sparks, dt) {
  for (const one of sparks) {
    one.left = max(0, one.left - dt / SPARKS_S);
    one.vy += 320 * dt;
    one.x += one.vx * dt;
    one.y += one.vy * dt;
    const r = 1.2 + 3.2 * one.left, glint = pen.createRadialGradient(one.x, one.y, 0, one.x, one.y, r);
    glint.addColorStop(0, `rgb(255 240 208 / ${one.left.toFixed(3)})`);
    glint.addColorStop(0.35, `rgb(255 206 128 / ${(0.55 * one.left).toFixed(3)})`);
    glint.addColorStop(1, "rgb(255 180 90 / 0)");
    pen.fillStyle = glint;
    pen.beginPath();
    pen.arc(one.x, one.y, r, 0, TAU);
    pen.fill();
  }
}

// The stick, white and thin, and a pear of cork to hold it by. Both throw their shadow on him.
function drawStick(pen, { x, y }, turned, dots) {
  const lit = (far, colours) => {
    const light = pen.createLinearGradient(0, -far, 0, far);
    colours.forEach((colour, k) => light.addColorStop(k / (colours.length - 1), colour));
    return light;
  };
  Object.assign(pen, { shadowColor: "rgb(20 9 4 / 0.38)", shadowBlur: 12 * dots, shadowOffsetX: 9 * dots, shadowOffsetY: 12 * dots });
  pen.translate(x, y);
  pen.rotate(turned);
  pen.fillStyle = lit(1.8, WHITE);
  pen.beginPath();
  pen.moveTo(0, -1.7);
  pen.lineTo(STICK_PX, -0.6);
  pen.lineTo(STICK_PX, 0.6);
  pen.lineTo(0, 1.7);
  pen.fill();
  pen.fillStyle = lit(4.6, CORK);
  pen.beginPath();
  pen.moveTo(6, -1.8);
  pen.bezierCurveTo(0, -3, -7, -5.4, -12, -4.2);
  pen.bezierCurveTo(-16, -3, -16, 3, -12, 4.2);
  pen.bezierCurveTo(-7, 5.4, 0, 3, 6, 1.8);
  pen.fill();
  pen.shadowColor = "transparent";
}

function drawBaton(dt) {
  const { hand, canvas, sparks } = state;
  state.baton = clamp(state.baton + (hand.leads ? dt / 0.12 : -dt / 0.35), 0, 1);
  if (!state.baton && !sparks.length) {
    canvas.hidden = true;
    return;
  }
  const dots = min(2, devicePixelRatio), pen = canvas.getContext("2d"), { tip, trail } = hand, held = heldAt(hand);
  canvas.hidden = false;
  if (canvas.width !== round(innerWidth * dots) || canvas.height !== round(innerHeight * dots)) Object.assign(canvas, { width: round(innerWidth * dots), height: round(innerHeight * dots) });
  pen.setTransform(dots, 0, 0, dots, 0, 0);
  pen.clearRect(0, 0, innerWidth, innerHeight);

  // it points up and toward him, and its tip lags behind the hand like a whip
  const aim = clamp(atan2(innerWidth / 2 - held.x, held.y - 0.2 * innerHeight), -0.8, 0.8), goalX = held.x + STICK_PX * sin(aim), goalY = held.y - STICK_PX * cos(aim);
  for (let steps = max(1, round(dt * 240)), k = 0; k < steps; k++) {
    const h = dt / steps;
    tip.vx += (WHIP * WHIP * (goalX - tip.x) - 1.3 * WHIP * tip.vx) * h;
    tip.vy += (WHIP * WHIP * (goalY - tip.y) - 1.3 * WHIP * tip.vy) * h;
    tip.x += tip.vx * h;
    tip.y += tip.vy * h;
  }
  const turned = atan2(tip.y - held.y, tip.x - held.x);

  for (const one of trail) one.left -= dt / TRAIL_S;
  while (trail[0]?.left <= 0) trail.shift();
  if (hand.leads) trail.push({ x: held.x + STICK_PX * cos(turned), y: held.y + STICK_PX * sin(turned), left: 1 });
  pen.globalCompositeOperation = "lighter";
  if (quality < 3 && !calm.matches) drawTrail(pen, trail);
  drawSparks(pen, sparks, dt);
  state.sparks = sparks.filter(({ left }) => left > 0);
  pen.globalCompositeOperation = "source-over";
  pen.globalAlpha = state.baton;
  drawStick(pen, held, turned, dots);
  pen.globalAlpha = 1;
}

// ---- the strip

const STYLE = `
.carols { display: grid; gap: 0.25rem; width: 28rem; max-width: 100%; }
.carols .speed { display: grid; grid-template-columns: auto 1fr 6.5rem; align-items: center; gap: 0.5rem; height: 1.75rem; padding: 0 0.375rem 0 0.25rem; }
.carols .speed :is(span, output) { font: italic var(--serif); line-height: 1; white-space: nowrap; }
.carols output { color: var(--lamp); text-align: right; }
.carols input[type="range"] { appearance: none; -webkit-appearance: none; box-sizing: border-box; width: 100%; height: 1.75rem; margin: 0; border-radius: 1rem; background: none; cursor: pointer; touch-action: none; }
.carols input[type="range"]::-webkit-slider-runnable-track { height: 0.3125rem; border-radius: 1rem; background: linear-gradient(90deg, rgb(255 236 210 / 0.12), #ffc46e); }
.carols input[type="range"]::-moz-range-track { height: 0.3125rem; border-radius: 1rem; background: linear-gradient(90deg, rgb(255 236 210 / 0.12), #ffc46e); }
.carols input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 1.375rem; height: 1.375rem; margin-top: -0.53125rem; border: 0; border-radius: 50%; background: radial-gradient(circle at 40% 30%, #fff9ec, #f7cf97 75%); box-shadow: 0 0 0.75rem 0.125rem var(--glow), 0 0.125rem 0.375rem rgb(12 7 4 / 0.6); }
.carols input[type="range"]::-moz-range-thumb { width: 1.375rem; height: 1.375rem; border: 0; border-radius: 50%; background: radial-gradient(circle at 40% 30%, #fff9ec, #f7cf97 75%); box-shadow: 0 0 0.75rem 0.125rem var(--glow), 0 0.125rem 0.375rem rgb(12 7 4 / 0.6); }
.carols input[type="range"]:focus-visible { outline: 0.125rem solid var(--lamp); }
.carols .sheet { display: none; }
@media ${ROOMY} {
  .carols { grid-template-columns: minmax(19rem, 26rem) minmax(9.5rem, 1fr); column-gap: 1rem; width: 44rem; }
  .carols .sheet { display: grid; grid-area: 1 / 2 / 3; align-content: end; margin: 0; padding: 0 0 0.375rem 1rem; border-left: 1px solid var(--line); font-size: clamp(0.875rem, 1.2vw, 1rem); line-height: 1.3; text-align: center; text-wrap: balance; }
}
.sung { color: #cbb294; }
.sung span { transition: color 0.12s; }
.sung .said { color: #fff3dc; }
.sung .now { color: #ffcf7d; text-shadow: 0 0 0.75rem rgb(255 178 92 / 0.9); }
.hop { position: relative; display: inline-block; width: 0; height: 0; }
.hop[hidden] { display: none; }
.hop i { position: absolute; left: -0.46875rem; top: -0.8125rem; width: 0.9375rem; height: 0.9375rem; border-radius: 50%; background: radial-gradient(circle at 36% 28%, #fff7dc, #ecb653 42%, #8d5413 96%); box-shadow: 0 0.0625rem 0.25rem rgb(12 7 4 / 0.7); will-change: transform; }
.hop i::after { content: ""; position: absolute; left: 18%; right: 18%; top: 58%; height: 0.125rem; border-radius: 1rem; background: #4a2706; }
@media (prefers-reduced-motion: reduce) { .hop { display: none; } }
@media (forced-colors: active) { .sung .now { color: Highlight; } .carols input[type="range"] { appearance: auto; } }
`;
// The names of the speeds, each up to which power of two times the usual one.
const SPEEDS = [[-0.72, "Largo"], [-0.42, "Adagio"], [-0.12, "Andante"], [0.12, "Comme il faut"], [0.42, "Allegro"], [0.72, "Presto"], [Infinity, "Vite, vite !"]];

function controls() {
  const whole = Object.assign(document.createElement("div"), { className: "carols" });
  const menu = choices({ label: "Which carol", names: SONGS.map(({ name }) => name), at: SONGS[0].name, onChoose: (name) => {
    state.played.clear();
    begin(name);
    offerSound();
  } });
  // the one that is lit already starts again; for any other the menu has said so
  menu.addEventListener("click", (e) => {
    if (e.target.matches("input") && e.target.closest("label").textContent === state.song.name) begin(state.song.name);
  });
  const sheet = Object.assign(document.createElement("p"), { className: "sheet", role: "status" });
  const speed = Object.assign(document.createElement("label"), { className: "speed", innerHTML: '<span>Speed</span><input type="range" min="-1" max="1" step="0.05" value="0" aria-label="Speed"><output></output>' }), [, input, output] = speed.children;
  const show = (power) => {
    const [, name] = SPEEDS.find(([to]) => power <= to);
    if (output.textContent === name) return;
    output.textContent = name;
    input.setAttribute("aria-valuetext", name);
  };
  // the usual speed is easy to find again
  const read = () => (abs(input.value) < 0.09 ? 0 : Number(input.value));
  input.addEventListener("input", () => {
    show(read());
    state.speed = 2 ** read();
    if (state.started && !state.hand.leads) goOn(state.speed, { at: now() + AHEAD });
  });
  show(0);
  // for tray.js: the letters are this strip's own while it is the one to be seen
  whole.dataset.letters = "";
  whole.append(menu, speed, sheet);
  return Object.assign(whole, {
    sheet,
    choose: (name) => { menu.at = name; },
    // while somebody conducts it shows how fast that is
    follow(pace) {
      const power = clamp(log2(pace), -1, 1);
      if (abs(power - input.value) > 0.04) input.value = power;
      show(power);
    },
  });
}

// ---- the toy

let endSound = null;
const LEAD_S = 0.75, LONGEST_WAIT_S = 4, HINT = "Tap him to join in, or drag to conduct.";
// How loud the band is while he laughs.
const UNDER_LAUGH = 0.5;

// Gets ready for a song. It starts once he has taken a breath, and has the sounds that he needs.
function begin(name) {
  const song = SONGS.find((one) => one.name === name), at = now(), { him, hand, strip } = state;
  him.plan.length = 0;
  state.line?.drop();
  state.offer?.drop();
  Object.assign(state, { song, known: learn(song), anchors: [{ at, s: -1, pace: 0, limit: Infinity }], next: 0, shown: -1, line: null, offer: null, since: at + REST_S, tried: 0, started: false, over: false, parade: false, sounding: null, ringing: { note: null, sounds: [] }, good: 0 });
  Object.assign(hand, { next: null, stuck: null, strain: 0, every: null });
  strip.choose(name);
  him.dances(dance);
  hold();
  houseLight(BY, song.light, 1.5);
}

function tryToStart(at) {
  if (at < state.since || at < state.tried + 0.25) return;
  state.tried = at;
  if (mixer(BY) && at < state.since + LONGEST_WAIT_S && !isReady(BY, "belly", "chest")) return;
  const from = at + LEAD_S;
  state.started = true;
  goOn(state.speed, { at: from, s: 0 });
  // he takes a breath
  hold({ nod: -0.17, bow: -0.08, rise: 0.014 });
  later(from, () => hold());
}

export function start(stage) {
  const layer = Object.assign(document.createElement("div"), { innerHTML: `<style>${STYLE}</style><canvas hidden></canvas>` }), canvas = layer.lastChild;
  layer.style.cssText = "position: fixed; inset: 0; pointer-events: none;";
  canvas.style.cssText = "position: absolute; inset: 0; width: 100%; height: 100%;";
  document.getElementById("ui").before(layer);
  const hand = { id: null, leads: false, x: 0, y: 0, tip: { x: 0, y: 0, vx: 0, vy: 0 }, trail: [], strain: 0, stuck: null, next: null, left: -Infinity };
  Object.assign(state, { him: new Player(BY, UNDER_LAUGH), layer, canvas, hand, strip: controls(), played: new Set(), moves: {}, sparks: [], baton: 0, force: 1, speed: 1, eased: 0, line: null, offer: null });
  dock(BY, state.strip);
  bareHead(BY, stage);
  borrowHands(BY, hands);
  addEventListener("keydown", keyDown);
  addEventListener("resize", measureAgain);
  begin(asked.song || SONGS[0].name);
  asked.song = "";
  state.line = tell(HINT, 4);
  // the strip is read out only while the tin is closed, and it is still open
  if (state.line.inStrip) say(HINT);
  endSound = onSound((on) => {
    if (!on) return;
    readyBand("belly", "chest", "side", "bell", "cheek", "ho", "oo");
    prepare("shake", "hey", "mmm", "ooh", "phew");
    // who turns it on while he plays has missed the beginning
    if (state.started) begin(state.song.name);
  });
  offerSound();
}

function offerSound() {
  if (!mixer(BY)) state.offer = chip("Turn the sound on", () => document.getElementById("sound").click(), 9);
}
function measureAgain() {
  const { line, shown } = state;
  if (!line?.spans) return;
  if (line.inStrip === roomy.matches) line.places = null;
  else showLine(shown);
}

export function update(dt) {
  const { him, hand, song, known, strip } = state, at = now();
  him.step();
  drawBaton(dt);
  if (!state.started) return tryToStart(at);
  if (state.over) return;
  handOut(at);
  const { pace, limit } = state.anchors.at(-1);
  if (hand.leads) {
    strip.follow(pace);
    if (secondAt(at) >= limit) wait(at);
  } else {
    state.force += (1 - state.force) * (1 - exp(-dt / 2));
    // back to the speed of the slider, little by little
    if (at > hand.left + 2 && at > state.eased + 0.5 && abs(pace / state.speed - 1) > 0.01) {
      state.eased = at;
      const next = pace + 0.22 * (state.speed - pace);
      goOn(abs(next / state.speed - 1) < 0.03 ? state.speed : next, { at: at + AHEAD });
      strip.follow(state.anchors.at(-1).pace);
    }
  }
  const s = secondAt(frame.to), turns = known.beatAt(s) / song.pulse, quick = pace * song.bpm / 60 / song.pulse > 2.6 ? 2 : 1;
  sing(s);
  if (!calm.matches) chaseLights(BY, song.dance === "lullaby" ? 0.25 : 0.5, turns / quick);
  if (secondAt(at) >= known.end) finish(at);
}

export function laugh() {
  state.him.laugh();
}

// The replay has the stage: the song waits until it is over.
export function pause() {
  state.paused = now();
  if (state.hand.leads) letGo();
  state.hand.id = null;
}
export function resume() {
  const gone = now() - state.paused;
  state.him.wait(gone);
  state.since += gone;
  for (const one of state.anchors) one.at += gone;
}

export function stop() {
  endSound?.();
  removeEventListener("keydown", keyDown);
  removeEventListener("resize", measureAgain);
  state.line?.drop();
  state.offer?.drop();
  state.layer.remove();
  for (const name of Object.keys(state)) delete state[name];
}
