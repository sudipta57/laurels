/**
 * Laurels embed widget.
 *
 *   <div data-laurels-wall="your-slug"></div>
 *   <script src="https://laurels.dev/widget.js" async></script>
 *
 * The wall arrives already rendered (and escaped) by the server, then goes
 * inside Shadow DOM so the host site's CSS can't break it. Anything inside the
 * div (for example a static export, for SEO) shows until the wall loads.
 */
interface WallResponse {
  html: string;
  css: string;
}

(() => {
  const script = document.currentScript as HTMLScriptElement | null;
  const origin =
    script?.dataset.laurelsOrigin ?? (script?.src ? new URL(script.src).origin : window.location.origin);

  function mount(el: HTMLElement): void {
    const slug = el.dataset.laurelsWall;
    if (!slug || el.dataset.laurelsMounted) return;
    el.dataset.laurelsMounted = "1";

    fetch(`${origin}/api/public/walls/${encodeURIComponent(slug)}`, { credentials: "omit" })
      .then((res) => (res.ok ? (res.json() as Promise<WallResponse>) : Promise.reject(new Error(String(res.status)))))
      .then((data) => {
        const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
        root.innerHTML = `<style>:host{display:block}${data.css}</style>${data.html}`;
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
