// Icons come from Lucide (lucide.dev, ISC licence) through lucide-react; the public pages use the
// same set through iconSvg() in @laurels/shared. These are the few shared shapes.
import { ArrowUpRight, Star } from "lucide-react";

/** After the words of a link that opens in a new tab. */
export function External() {
  return (
    <>
      <ArrowUpRight className="icon-inline icon-after" size={14} strokeWidth={2.2} aria-hidden="true" />
      <span className="sr-only"> (opens in a new tab)</span>
    </>
  );
}

/** A star rating out of five: filled stars for the rating, faint ones for the rest. */
export function Stars({ rating, size = 15 }: { rating: number; size?: number }) {
  return (
    <span className="stars" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} strokeWidth={1.5} fill="currentColor" className={n <= rating ? undefined : "off"} aria-hidden="true" />
      ))}
    </span>
  );
}
