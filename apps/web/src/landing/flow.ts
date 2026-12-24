/**
 * The hero's picture: kind words fly in from emails, posts, reviews and videos along dashed paths
 * and land on one wall. Plain SVG drawn over the page's own markup, so without the script the
 * sources and the wall still show. Runs only while the hero is on screen.
 */

const NS = "http://www.w3.org/2000/svg";

export function startFlow(root: HTMLElement, still: boolean) {
  const chips = [...root.querySelectorAll<HTMLElement>(".chip")];
  const wall = root.querySelector<HTMLElement>(".flow-wall")!;
  const slots = [...root.querySelectorAll<HTMLElement>(".slot")];
  const counter = root.querySelector<HTMLElement>(".flow-count")!;
  if (!chips.length || !slots.length) return;

  if (still) {
    slots.forEach((s, i) => s.classList.add("on", ...(i % 4 === 1 ? ["hot"] : [])));
    return;
  }

  const svg = document.createElementNS(NS, "svg");
  svg.classList.add("lines");
  svg.setAttribute("aria-hidden", "true");
  root.prepend(svg);
  let paths: SVGPathElement[] = [];

  /** One curve from each source to the wall, on whichever side faces it. */
  function layout() {
    const box = root.getBoundingClientRect();
    const w = wall.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    svg.replaceChildren();
    paths = chips.map((chip, i) => {
      const c = chip.getBoundingClientRect();
      const side = w.left >= c.right; // the wall is to the right (wide screens) or below (phones)
      const x1 = (side ? c.right : c.left + c.width / 2) - box.left;
      const y1 = (side ? c.top + c.height / 2 : c.bottom) - box.top;
      const spread = (i + 1) / (chips.length + 1);
      const x2 = (side ? w.left : w.left + w.width * spread) - box.left;
      const y2 = (side ? w.top + w.height * spread : w.top) - box.top;
      const d = side
        ? `M${x1} ${y1} C ${x1 + (x2 - x1) * 0.55} ${y1}, ${x1 + (x2 - x1) * 0.45} ${y2}, ${x2} ${y2}`
        : `M${x1} ${y1} C ${x1} ${y1 + (y2 - y1) * 0.6}, ${x2} ${y1 + (y2 - y1) * 0.4}, ${x2} ${y2}`;
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
      return p;
    });
  }
  layout();
  new ResizeObserver(layout).observe(root);

  let landed = 0;
  let total = 0;
  let visible = false;
  let timer = 0;

  function land() {
    const slot = slots[landed % slots.length]!;
    slot.classList.add("on");
    slot.classList.toggle("hot", landed % 4 === 1);
    total++;
    counter.textContent = `${total} kind word${total === 1 ? "" : "s"}`;
    landed++;
    // A full wall clears after a moment, and fills again.
    if (landed % slots.length === 0) setTimeout(() => slots.forEach((s) => s.classList.remove("on", "hot")), 1400);
  }

  function fly() {
    const i = Math.floor(Math.random() * paths.length);
    const path = paths[i];
    if (!path) return;
    const chip = chips[i]!;
    chip.classList.add("ping");
    setTimeout(() => chip.classList.remove("ping"), 400);
    const dot = document.createElementNS(NS, "circle");
    dot.setAttribute("r", "4.5");
    svg.appendChild(dot);
    const length = path.getTotalLength();
    const start = performance.now();
    const ms = 1200;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const pt = path.getPointAtLength(e * length);
      dot.setAttribute("cx", String(pt.x));
      dot.setAttribute("cy", String(pt.y));
      if (t < 1) requestAnimationFrame(step);
      else {
        dot.remove();
        land();
      }
    };
    requestAnimationFrame(step);
  }

  const tick = () => {
    if (!visible || document.hidden) return;
    fly();
    timer = window.setTimeout(tick, 650 + Math.random() * 350);
  };
  new IntersectionObserver(([e]) => {
    const was = visible;
    visible = Boolean(e?.isIntersecting);
    if (visible && !was) {
      clearTimeout(timer);
      timer = window.setTimeout(tick, 900);
    }
  }).observe(root);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && visible) {
      clearTimeout(timer);
      tick();
    }
  });
}

/** The "paste it once" demo: the snippet types itself, then the page beside it fills with a wall. Loops while on screen. */
export function startEmbedDemo(root: HTMLElement, still: boolean) {
  const typedEl = root.querySelector<HTMLElement>(".typed");
  const wallEl = root.querySelector<HTMLElement>(".mini-wall");
  const snippet = typedEl?.dataset.text;
  if (!typedEl || !wallEl || !snippet) return;
  const typed: HTMLElement = typedEl;
  const wall: HTMLElement = wallEl;
  const text: string = snippet;
  if (still) {
    wall.classList.add("on");
    return;
  }
  root.setAttribute("data-live", "");
  let visible = false;
  let running = false;

  const render = (n: number) => {
    const lines = text.slice(0, n).split("\n");
    typed.replaceChildren(...lines.flatMap((l, i) => (i ? [document.createElement("br"), document.createTextNode(l)] : [document.createTextNode(l)])));
  };
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function loop() {
    if (running) return;
    running = true;
    while (visible) {
      wall.classList.remove("on");
      for (let n = 0; n <= text.length && visible; n++) {
        render(n);
        await wait(text[n - 1] === "\n" ? 260 : 28);
      }
      render(text.length);
      await wait(350);
      wall.classList.add("on");
      await wait(4200);
    }
    running = false;
  }

  new IntersectionObserver(([e]) => {
    visible = Boolean(e?.isIntersecting);
    if (visible) void loop();
  }, { threshold: 0.3 }).observe(root);
}
