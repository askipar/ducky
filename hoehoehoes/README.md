# Hoe Hoe Hoes

A browser toy: a big, hairy, made-up French Santa in very short shorts, with a belly, a chest and two sleigh bells that
wobble when you drag, tap or shake him. It lives at https://duckies.party/hoehoehoes/ and is the bigger, beardier cousin of
[Booboink](https://github.com/SlimeCodex/Booboink) by SlimeCodex.

There is no build step. The files in this folder are the page: plain JavaScript modules, three.js r170 in `vendor`, one
model, one file of hair and a handful of pictures. A computer fetches about 11 MB, a phone about 9.

## Try it on your own computer

From the root of the repository:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000/hoehoehoes/. The three counters start at nought there and count only what you do, because the shared
totals need the Worker. With `npx wrangler dev --local-protocol https` you get those as well, with totals of their own.

## Switches in the address

| Switch | What it does |
|---|---|
| `?quality=0` to `?quality=4` | How finely he is drawn, 0 being the best. Left out, the page finds the right step by itself and keeps an eye on it. |
| `?lite` | The lightest version straight away. |
| `?off=hair,life,room` | Leaves parts out, to see what costs what. `life` is what he does of his own accord. |
| `?debug` | Shows the frame rate and what is being drawn. |

## Where things are

| Files | What they do |
|---|---|
| `index.html` | The interface, its styles, the About card. |
| `js/start.js`, `progress.js`, `download.js`, `files.js` | Getting everything here, and saying so when something fails. |
| `js/main.js`, `stage.js`, `pace.js` | The frame loop, the renderer, the film look, the camera, and how finely he is drawn. |
| `js/flesh.js`, `physics.js`, `bells.js`, `poses.js`, `life.js`, `input.js`, `pick.js` | What makes him move: soft masses on springs at 240 steps a second, the piercings, how he stands, your fingers. |
| `js/look.js`, `lamps.js`, `shade.js`, `hair.js`, `comb.js`, `extras.js`, `party.js`, `snow.js` | What he is made of and how light falls on it. |
| `js/sound.js`, `voice.js`, `waves.js`, `echo.js`, `signal.js`, `clock.js` | Every sound, worked out on the spot. There are no sound files. |
| `js/counter.js` | The three counters, which are the totals of everybody who ever played. |
| `js/toys.js`, `js/toys/`, `js/world.js`, `layers.js`, `meter.js`, `recorder.js` | The toys in the tin, and what the page offers them. `TOYS.md` is their guide. |
| `santa.glb`, `hair.bin`, `hair.json`, `studio.json`, `img/` | Him. Made by a separate set of Python and Blender scripts that are not in this repository, so please don't edit these by hand. |

`studio.json` also holds the size of every file, which the loading bar goes by. If a picture is ever replaced, its size there
has to change too.

## Things worth knowing before you change something

- **The site's security headers are strict** (`_headers` in the root): no inline scripts, no `eval`, nothing from other hosts.
- **The totals** live in one Durable Object, `Totals` in `worker.js`. Keep the class and its entry under `exports` in
  `wrangler.jsonc`: a deploy without them fails, and marking the class as deleted throws the totals away for good.
- **Nothing about a visitor is kept.** The page sends how many boinks, jiggles and hoes it has seen, every half minute, under
  a random number that it makes up when it opens and that is forgotten after a day or two.
- **Search engines are asked to stay away** by a `noindex` line in `index.html`. Take it out if you want him to be found.
- **He is invented.** No real person was scanned, traced or copied. The shorts stay on and stay plain. He is cheeky, not
  sexual, and that is on purpose.

## Credits and licence

MIT, see `LICENSE`. What he is made of, and who made that, is in `CREDITS.txt`.
