import { useEffect, useRef } from "react";
import { renderWall, selectForWall, type PublicTestimonial, type SelectableTestimonial, type WallSettings } from "@laurels/shared";

/** Renders exactly what the public wall will show, isolated in Shadow DOM. */
export function WallPreview({ items, settings, badge }: { items: (PublicTestimonial & SelectableTestimonial)[]; settings: WallSettings; badge: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    const { html, css } = renderWall(selectForWall(items, settings), settings, {
      badge,
      emptyText: "Approve a testimonial in the Inbox to see it here.",
    });
    root.innerHTML = `<style>:host{display:block}${css}</style>${html}`;
  }, [items, settings, badge]);
  return <div ref={ref} className={`preview ${settings.theme === "dark" ? "dark" : ""}`} />;
}
