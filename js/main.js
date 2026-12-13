// DUCKIES page behaviour. The 3D scene lives in scene.js and is optional: the page works without it.
const root = document.documentElement;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

// Fill every empty duck slot from the template.
const tpl = $('#duck-tpl');
for (const slot of $$('.duck')) if (!slot.firstElementChild) slot.appendChild(tpl.content.cloneNode(true));

// Loader
const loader = $('#loader');
const doneLoading = () => loader && loader.classList.add('is-done');
// The words are ready long before the 3D pool is, so the loader only waits for the fonts (1.2 s at most).
// The pool fades in behind the page when it is ready.
const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
Promise.race([fontsReady, new Promise((r) => setTimeout(r, 1200))]).then(() => setTimeout(doneLoading, 350));
// The 3D scene frames the duck around the hero copy, so let it measure again once the real fonts are in.
fontsReady.then(() => window.dispatchEvent(new Event('resize')));

// Scene
let scene = null;
const canvas = $('#scene');
function noWebgl() { root.classList.add('no-webgl'); document.body.classList.add('no-webgl'); doneLoading(); }
function hasWebgl() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}
if (!hasWebgl()) noWebgl();
else {
  canvas.addEventListener('sceneready', () => canvas.classList.add('is-ready'), { once: true });
  import('./scene.js')
    .then((m) => { scene = m.createScene(canvas, { reduced, onSqueak: squeak }); scene.setProgress(progress()); scene.setOutfit(outfit); })
    .catch((err) => { console.error('Scene failed to start', err); noWebgl(); });
}

// Scroll drives the time of day: 3 PM at the top, 4 AM at the bottom.
function progress() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  return max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
}
const clock = $('#clock'), nav = $('#nav');
function onScroll() {
  const p = progress();
  // Past the top, the nav becomes a solid bar so the page never scrolls through the logo and buttons.
  if (nav) nav.classList.toggle('is-stuck', window.scrollY > 60);
  root.style.setProperty('--p', p.toFixed(4));
  if (scene) scene.setProgress(p);
  // A double day: the scroll runs from 3 PM, through the day party, to the club night's 4 AM close.
  const mins = Math.round((15 * 60 + p * 13 * 60) / 5) * 5;
  const h = Math.floor(mins / 60) % 24, m = mins % 60;
  if (clock) clock.textContent = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
let ticking = false;
window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; onScroll(); }); } }, { passive: true });
window.addEventListener('resize', onScroll);
onScroll();

// Reveal on scroll
if ('IntersectionObserver' in window && !reduced) {
  const io = new IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }, { rootMargin: '0px 0px -10% 0px' });
  $$('.rv').forEach((el) => io.observe(el));
} else $$('.rv').forEach((el) => el.classList.add('is-in'));

// Dress the duck: the logo ducks marked data-follow and the 3D duck change together.
let outfit = 'none';
const dressButtons = $$('.dress button');
function setOutfit(name) {
  outfit = name;
  dressButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.outfit === name)));
  $$('.duck[data-follow]').forEach((d) => { d.dataset.outfit = name; });
  if (scene) scene.setOutfit(name);
}
dressButtons.forEach((b) => b.addEventListener('click', () => setOutfit(b.dataset.outfit)));

// Squeak. Audio only ever starts from a click.
let soundOn = true, audio = null;
const soundBtn = $('#sound');
if (soundBtn) soundBtn.addEventListener('click', () => {
  soundOn = !soundOn;
  soundBtn.setAttribute('aria-pressed', String(soundOn));
  const t = $('#sound-text'); if (t) t.textContent = soundOn ? 'Squeaks on' : 'Squeaks off';
});
function squeak(pitch = 1) {
  if (!soundOn) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    audio = audio || new AC(); if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(520 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(1500 * pitch, t + 0.06);
    o.frequency.exponentialRampToValueAtTime(700 * pitch, t + 0.2);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.26);
  } catch (e) { /* sound is a nice-to-have */ }
}

// Poke: a click on empty space goes through to the pool.
const hint = $('#hint');
document.addEventListener('click', (e) => {
  if (!scene || e.target.closest('a, button, input, label, form, .panel, .card, .edition, .nav, .clock, .label')) return;
  const hit = scene.poke(e.clientX, e.clientY);
  if (hit && hint) hint.textContent = hit === 'duck' ? 'Quack. Now try the water.' : 'Splash. Type "quack" for more.';
});

// Easter egg: type "quack".
let typed = '';
window.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input, textarea')) return;
  typed = (typed + e.key.toLowerCase()).slice(-5);
  if (typed === 'quack' && scene) { scene.rain(); squeak(1.3); typed = ''; }
});

// Card tilt
if (!reduced) for (const card of $$('[data-tilt]')) {
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--rx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
    card.style.setProperty('--ry', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
  });
  card.addEventListener('pointerleave', () => { card.style.setProperty('--rx', 0); card.style.setProperty('--ry', 0); });
}

// Sign-up. NOT CONNECTED: nothing is sent or stored. Wire this to a real list before launch.
const form = $('#signup'), note = $('#signup-note');
if (form) form.addEventListener('submit', (e) => {
  e.preventDefault();
  const email = $('#email').value.trim();
  const field = $('#email');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    note.textContent = email ? 'That email looks a bit off. Check it and try again.' : 'Pop your email in first.';
    note.classList.add('is-error'); field.setAttribute('aria-invalid', 'true'); field.focus(); return;
  }
  note.classList.remove('is-error'); field.removeAttribute('aria-invalid');
  note.textContent = 'Quack. This is a preview, so sign-ups are not connected yet and nothing was saved.';
  form.reset();
});
if (form) $('#email').addEventListener('input', () => { if (note.classList.contains('is-error')) { note.textContent = ''; note.classList.remove('is-error'); $('#email').removeAttribute('aria-invalid'); } });
