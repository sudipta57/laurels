/**
 * Laurels embed widget.
 *
 *   <div data-laurels-wall="your-slug"></div>
 *   <div data-laurels-wall="your-slug" data-laurels-widget="widget-id"></div>
 *   <div data-laurels-wall="your-slug" data-laurels-testimonial="testimonial-id"></div>
 *   <script src="https://laurels.dev/widget.js" async></script>
 *
 * The wall arrives already rendered (and escaped) by the server, then goes
 * inside Shadow DOM so the host site's CSS can't break it. Anything inside the
 * div (for example a static export, for SEO) shows until the wall loads.
 */
interface WallResponse {
  html: string;
  css: string;
  /** @font-face rules for templates that use the Laurels fonts. */
  fonts?: string;
}

(() => {
  const script = document.currentScript as HTMLScriptElement | null;
  const origin =
    script?.dataset.laurelsOrigin ?? (script?.src ? new URL(script.src).origin : window.location.origin);

  // Session storage can throw (blocked cookies, sandboxed frames): then closing lasts until reload.
  const store = (key: string, value?: string): string | null => {
    try {
      if (value) sessionStorage.setItem(key, value);
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  };

  function mount(el: HTMLElement): void {
    const slug = el.dataset.laurelsWall;
    const widget = el.dataset.laurelsWidget;
    const one = el.dataset.laurelsTestimonial;
    const closed = `laurels-closed:${slug}:${widget ?? ""}`;
    if (!slug || el.dataset.laurelsMounted || store(closed)) return;
    el.dataset.laurelsMounted = "1";

    const query = `?float=1${widget ? `&widget=${encodeURIComponent(widget)}` : ""}${one ? `&testimonial=${encodeURIComponent(one)}` : ""}`;
    fetch(`${origin}/api/public/walls/${encodeURIComponent(slug)}${query}`, { credentials: "omit" })
      .then((res) => (res.ok ? (res.json() as Promise<WallResponse>) : Promise.reject(new Error(String(res.status)))))
      .then((data) => {
        // Fonts can't load from inside Shadow DOM, so their rules go on the page (once).
        if (data.fonts && !document.getElementById("laurels-fonts")) {
          const style = document.createElement("style");
          style.id = "laurels-fonts";
          style.textContent = data.fonts;
          document.head.appendChild(style);
        }
        const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
        root.innerHTML = `<style>:host{display:block}${data.css}</style>${data.html}`;
        // The toast's close button hides it for the rest of the visit.
        root.addEventListener("click", (e) => {
          if (!(e.target as Element).closest?.("[data-lw-close]")) return;
          el.style.display = "none";
          store(closed, "1");
        });
      })
      .catch((err: unknown) => {
        delete el.dataset.laurelsMounted;
        console.warn(`[laurels] could not load wall "${slug}"`, err);
      });
  }

  function scan(): void {
    document.querySelectorAll<HTMLElement>("[data-laurels-wall]").forEach(mount);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan);
  else scan();

  (window as unknown as { Laurels: { mount: () => void } }).Laurels = { mount: scan };
})();
