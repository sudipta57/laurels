import type { RatingSummary } from "./render.ts";
import type { RichResultsSettings } from "./schemas.ts";

/**
 * Testimonials that count toward star ratings in Google: only those people left
 * through a Laurels form. Google doesn't allow ratings gathered from other websites,
 * so imports (X posts, CSV files, the browser extension) are left out.
 */
export function countsForRichResults(t: { source: string }): boolean {
  return t.source === "form";
}

/**
 * JSON-LD for the wall page, describing the product or app the testimonials are about
 * with its average rating. Null when it's turned off or nothing is rated yet.
 *
 * The page must show the same rating where people can see it (Google's rule), so the
 * wall page shows `summary` whenever this returns something.
 */
export function richResultsData(settings: RichResultsSettings, projectName: string, summary: RatingSummary): Record<string, unknown> | null {
  if (settings.type === "off" || summary.average === null || summary.rated === 0) return null;
  const name = settings.name || projectName;
  const aggregateRating = {
    "@type": "AggregateRating",
    ratingValue: summary.average,
    ratingCount: summary.rated,
    bestRating: 5,
    worstRating: 1,
  };
  if (settings.type === "product") {
    return { "@context": "https://schema.org", "@type": "Product", name, aggregateRating };
  }
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name,
    applicationCategory: settings.category,
    operatingSystem: settings.os || "Web",
    offers: { "@type": "Offer", price: settings.price, priceCurrency: settings.currency },
    aggregateRating,
  };
}

/** JSON for inside a <script> tag: nothing in it can close the tag or start a comment. */
export function jsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
