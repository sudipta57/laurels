import { useEffect, useRef } from "react";
import { renderWall, selectForWall, type PublicTestimonial, type SelectableTestimonial, type WallSettings } from "@laurels/shared";

/**
 * Renders exactly what the public wall will show, isolated in Shadow DOM. A floating
 * toast stays inside the preview box, which stands in for the customer's page.
 */
export function WallPreview({
  items,
  settings,
  badge,
  wallUrl,
  float = false,
}: {
  items: (PublicTestimonial & SelectableTestimonial)[];
  settings: WallSettings;
  badge: boolean;
  wallUrl?: string;
  float?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    const { html, css } = renderWall(selectForWall(items, settings), settings, {
      badge,
      wallUrl,
      float,
      emptyText: "Approve a testimonial in the Inbox to see it here.",
    });
    root.innerHTML = `<style>:host{display:block}${css}</style>${html || `<p style="color:#545B58;font-size:14px">Nothing to pop up yet: approve a testimonial that fits.</p>`}`;
  }, [items, settings, badge, wallUrl, float]);
  return <div ref={ref} className={`preview ${settings.theme === "dark" ? "dark" : ""} ${float ? "toast-stage" : ""}`} />;
}
