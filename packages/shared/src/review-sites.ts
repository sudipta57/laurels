/**
 * Review sites people bring testimonials from, and each site's rule for reusing its reviews,
 * in plain words. Checked against each site's own terms (December 2026); none of them is read
 * automatically, because their terms forbid scraping or their APIs need their approval.
 * Your own app's App Store and Google Play reviews come in through the official routes instead.
 */

export interface ReviewSite {
  id: string;
  name: string;
  /** What the site asks of businesses that reuse its reviews. */
  rule: string;
  /** A better way in for this site, when there is one. */
  instead?: "appstore" | "googleplay";
}

const SITES: { hosts: RegExp; site: ReviewSite }[] = [
  {
    hosts: /(^|\.)g2\.com$/,
    site: { id: "g2", name: "G2", rule: "G2 asks you to link to the review on G2. Paste the review's own link, and walls will show it." },
  },
  {
    hosts: /(^|\.)(capterra|getapp|softwareadvice)\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/,
    site: { id: "capterra", name: "Capterra", rule: "Capterra lets you quote reviews about you, word for word, with a link to the review." },
  },
  {
    hosts: /(^|\.)trustpilot\.com$/,
    site: {
      id: "trustpilot",
      name: "Trustpilot",
      rule: "Trustpilot only lets businesses on a paid Trustpilot plan show their reviews elsewhere. Copy the words exactly; walls link back to Trustpilot.",
    },
  },
  {
    hosts: /^apps\.apple\.com$/,
    site: { id: "appstore", name: "App Store", rule: "For your own app, bring every review in at once with an App Store Connect key.", instead: "appstore" },
  },
  {
    hosts: /^play\.google\.com$/,
    site: { id: "googleplay", name: "Google Play", rule: "For your own app, bring reviews in from Play Console's monthly reviews file.", instead: "googleplay" },
  },
  {
    hosts: /(^|\.)(google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})|g\.page|goo\.gl)$/,
    site: { id: "google", name: "Google", rule: "Google only shares reviews with apps it has approved, so paste the review here." },
  },
  {
    hosts: /(^|\.)producthunt\.com$/,
    site: { id: "producthunt", name: "Product Hunt", rule: "Product Hunt's API isn't open to business use, so paste the comment here." },
  },
  { hosts: /(^|\.)linkedin\.com$/, site: { id: "linkedin", name: "LinkedIn", rule: "LinkedIn can't be read automatically, so paste the post here." } },
];

/** The review site a link points to, or null for other links. */
export function reviewSiteFor(raw: string): ReviewSite | null {
  let host = "";
  try {
    host = new URL(raw.trim()).hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
  } catch {
    return null;
  }
  return SITES.find((s) => s.hosts.test(host))?.site ?? null;
}

/** A reminder that fits every site: the words are the reviewer's. */
export const ASK_FIRST = "It's their words: ask before you put them on your site, and keep them as they wrote them.";
