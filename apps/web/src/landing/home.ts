/**
 * The landing page's script (bundled to /assets/home.js): the hero's "collected from everywhere" picture, the embed
 * demo, the testimonial deck that becomes a wall as you scroll, reveal-on-scroll, the typing terminal and the
 * waitlist forms.
 * The page works without it: forms post normally and everything is visible.
 */

import { startEmbedDemo, startFlow } from "./flow.ts";

const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const $$ = <T extends Element>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
document.documentElement.classList.add("js");

/* ---------- The hero's picture and the embed demo ---------- */

const flow = document.querySelector<HTMLElement>("[data-flow]");
if (flow) startFlow(flow, still);
const embed = document.querySelector<HTMLElement>("[data-embed]");
if (embed) startEmbedDemo(embed, still);

/* ---------- Waitlist forms ---------- */

// Where they came from (?ref= or utm_source), kept with their sign-up.
const params = new URLSearchParams(location.search);
const source = params.get("ref") ?? params.get("utm_source") ?? (document.referrer ? new URL(document.referrer).hostname : "");

for (const form of $$<HTMLFormElement>("form[data-waitlist]")) {
  const msg = form.querySelector<HTMLElement>(".wl-msg")!;
  const button = form.querySelector<HTMLButtonElement>("button")!;
  const hidden = form.querySelector<HTMLInputElement>("input[name=source]");
  if (hidden && source) hidden.value = source.slice(0, 60);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.textContent = "";
    form.classList.remove("error");
    button.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    try {
      const res = await fetch("/waitlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const body = (await res.json().catch(() => ({}))) as { position?: number | null; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Something went wrong. Please try again.");
      joined(body.position ?? null);
    } catch (err) {
      form.classList.add("error");
      msg.textContent = (err as Error).message;
      button.disabled = false;
    }
  });
}

/** Every form on the page turns into the "you're in" note. */
function joined(position: number | null) {
  for (const form of $$<HTMLFormElement>("form[data-waitlist]")) {
    const done = document.createElement("div");
    done.className = "wl-done";
    done.setAttribute("role", "status");
    done.innerHTML = `<span class="wl-tick" aria-hidden="true"></span><span><b>You're on the list${position ? `, number ${position}` : ""}.</b> We'll email you when it's your turn.</span>`;
    form.replaceWith(done);
  }
}

/* ---------- Reveal on scroll ---------- */

const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("in");
      io.unobserve(e.target);
    }
  },
  { rootMargin: "0px 0px -12% 0px" },
);
for (const el of $$("[data-reveal]")) io.observe(el);

/* ---------- The deck that becomes a wall ---------- */

const deck = document.querySelector<HTMLElement>(".deck");
const cards = deck ? $$<HTMLElement>(".deck .ex") : [];
const lines = deck ? $$<HTMLElement>(".deck-line") : [];

/** Each card's place in the stack: in a pile, deep in the screen, tilted. */
const stacked = cards.map((_, i) => ({
  z: -380 - i * 70,
  x: (i % 2 ? 1 : -1) * (8 + i * 3),
  y: -150 - i * 6,
  r: (i % 3) * 5 - 5,
}));

/** Where the deck is drawn, easing toward where the scroll says it should be, so wheel steps glide. */
const shown = { enter: 0, p: 0, ready: false };

/** Where the scroll puts the deck: `enter` as it comes up the screen, `p` through the pinned part. */
function deckTarget() {
  const rect = deck!.getBoundingClientRect();
  const total = deck!.offsetHeight - window.innerHeight;
  return { enter: clamp(1 - rect.top / window.innerHeight), p: clamp(-rect.top / Math.max(total, 1)) };
}

/** Each card's centre in the flat grid, relative to the grid's centre: measured once, and on resize. */
let places: { x: number; y: number }[] = [];
function measureDeck() {
  const grid = deck?.querySelector<HTMLElement>(".deck-grid");
  if (!grid) return;
  places = cards.map((c) => ({ x: c.offsetLeft + c.offsetWidth / 2 - grid.offsetWidth / 2, y: c.offsetTop + c.offsetHeight / 2 - grid.offsetHeight / 2 }));
}

function drawDeck(enter: number, p: number) {
  // 0 to 0.45: the pile fans out on a tilted plane; 0.45 to 0.85: the plane lies flat as a wall.
  const fan = ease(clamp(p / 0.45));
  const flat = ease(clamp((p - 0.45) / 0.4));
  const rise = ease(enter);
  const stage = deck!.querySelector<HTMLElement>(".deck-stage")!;
  stage.style.transform = `rotateX(${(1 - flat) * 52}deg) rotateZ(${(1 - flat) * -18}deg) scale(${0.86 + flat * 0.14})`;
  if (places.length !== cards.length) measureDeck();
  cards.forEach((card, i) => {
    const s = stacked[i]!;
    const { x: cx, y: cy } = places[i]!;
    // Cards leave the pile one after another, and all have landed when the fan is done.
    const k = clamp(fan * (1 + cards.length * 0.03) - i * 0.03);
    // Before that, the pile rises out of the dark as the section comes up: the top card first.
    const up = clamp(rise * 1.6 - (cards.length - 1 - i) * 0.06);
    const x = (s.x - cx) * (1 - k);
    const y = (s.y - cy) * (1 - k) + (1 - up) * 260;
    const z = s.z * (1 - k) + Math.sin(i * 1.7) * 60 * k * (1 - flat) - (1 - up) * 500;
    card.style.transform = `translate3d(${x}px, ${y}px, ${z}px) rotate(${s.r * (1 - k)}deg)`;
    card.style.opacity = String(up);
  });
  // The heading changes its mind halfway.
  lines[0]?.style.setProperty("opacity", String(1 - clamp((p - 0.3) / 0.15)));
  lines[1]?.style.setProperty("opacity", String(clamp((p - 0.5) / 0.15)));
}

let deckRaf = 0;
function layoutDeck() {
  if (!deck) return;
  if (still || window.innerWidth < 600) {
    // Small screens and "reduce motion" get a plain list (cards rise in one by one on small screens).
    for (const c of cards) (c.style.transform = ""), (c.style.opacity = "");
    shown.ready = false;
    return;
  }
  const target = deckTarget();
  if (!shown.ready) Object.assign(shown, target, { ready: true });
  cancelAnimationFrame(deckRaf);
  let last = performance.now();
  const step = (now = performance.now()) => {
    // Follow the scroll with a little lag, the same at any frame rate: wheel steps glide instead of snapping.
    const k = 1 - Math.exp(-Math.min(now - last, 64) / 110);
    last = now;
    shown.enter += (target.enter - shown.enter) * k;
    shown.p += (target.p - shown.p) * k;
    const done = Math.abs(target.enter - shown.enter) < 0.0005 && Math.abs(target.p - shown.p) < 0.0005;
    if (done) Object.assign(shown, target);
    drawDeck(shown.enter, shown.p);
    if (!done) deckRaf = requestAnimationFrame(step);
  };
  step();
}

// On small screens the cards are a list that rises in as you reach it.
if (window.innerWidth < 600) for (const c of cards) (c.setAttribute("data-reveal", ""), io.observe(c));

/* ---------- The terminal types itself ---------- */

const term = document.querySelector<HTMLElement>("pre.term[data-type]");
if (term && !still) {
  const full = term.innerHTML;
  const text = term.textContent ?? "";
  term.style.minHeight = `${term.offsetHeight}px`;
  term.textContent = "";
  const t = new IntersectionObserver(([e]) => {
    if (!e?.isIntersecting) return;
    t.disconnect();
    let n = 0;
    const tick = () => {
      n += 2;
      term.textContent = text.slice(0, n);
      if (n < text.length) setTimeout(tick, 18);
      else term.innerHTML = full;
    };
    tick();
  });
  t.observe(term);
}

/* ---------- Scroll ---------- */

let queued = false;
function onScroll() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    layoutDeck();
    document.documentElement.style.setProperty("--hero-out", String(clamp(window.scrollY / window.innerHeight)));
  });
}
window.addEventListener("scroll", onScroll, { passive: true });
window.addEventListener("resize", () => {
  places = [];
  onScroll();
});
onScroll();
