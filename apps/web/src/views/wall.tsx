import { REWARD_NOTE, iconSvg, type RatingSummary } from "@laurels/shared";
import { raw } from "hono/html";
import { Layout } from "./layout.tsx";

const WALL_PAGE_CSS = `
.lw-wall{--lw-font:var(--sans);--lw-quote-font:var(--quote);--lw-display-font:var(--display)}
.wall-head{display:flex;flex-wrap:wrap;gap:24px;align-items:flex-end;justify-content:space-between;margin-bottom:40px}
.wall-head h1{font-size:clamp(2.2rem,5vw,3.6rem);margin:0 0 12px;max-width:760px}
.wall-head h1 .quote{color:var(--accent)}
.summary{display:inline-flex;align-items:center;gap:12px;padding:10px 16px 10px 12px;border-radius:16px;background:var(--paper);border:1px solid var(--line)}
.summary b{font-family:var(--display);font-size:1.8rem;line-height:1}
.summary .s{display:flex;gap:2px;color:var(--star);line-height:1}
.summary .s .off{color:var(--line-strong)}
.summary .n{font-size:.85rem;color:var(--muted)}
.reward-note{margin:8px 0 0;font-size:.85rem;color:var(--muted)}
`;

/** The rating shown under the title. With star ratings for Google on, it's the same rating Google gets. */
function Summary(props: { summary: RatingSummary; ratings?: boolean }) {
  const { average, rated } = props.summary;
  const count = props.ratings ? rated : props.summary.count;
  const unit = props.ratings ? "rating" : "testimonial";
  if (!count) return null;
  return (
    <div class="summary">
      {average !== null && <b>{average.toFixed(1)}</b>}
      <span>
        {average !== null && (
          <span class="s" role="img" aria-label={`${average.toFixed(1)} out of 5 stars`}>
            {[1, 2, 3, 4, 5].map((n) => raw(iconSvg("star", { filled: true, strokeWidth: 1.5, className: n <= Math.round(average) ? undefined : "off" })))}
          </span>
        )}
        <span class="n" style="display:block">
          from {count} {unit}{count === 1 ? "" : "s"}
        </span>
      </span>
    </div>
  );
}

export function WallPage(props: {
  name: string;
  slug: string;
  url: string;
  description: string;
  html: string;
  css: string;
  accent: string;
  summary: RatingSummary;
  /** Star ratings for Google: the JSON-LD, and the rating it describes (shown instead of the wall's own). */
  richResults?: { jsonLd: string; summary: RatingSummary } | null;
  /** The rating shown counts testimonials given for a reward. */
  rewardNote?: boolean;
}) {
  const rich = props.richResults;
  return (
    <Layout
      title={`What people say about ${props.name}`}
      description={props.description}
      url={props.url}
      accent={props.accent}
      extraCss={props.css + WALL_PAGE_CSS}
      jsonLd={rich?.jsonLd}
    >
      <main class="page">
        <div class="wall-head">
          <div>
            <h1>
              What people say about <span class="quote">{props.name}</span>
            </h1>
            {rich ? <Summary summary={rich.summary} ratings /> : <Summary summary={props.summary} />}
            {props.rewardNote && <p class="reward-note">{REWARD_NOTE}</p>}
          </div>
          <a class="btn big" href={`/c/${props.slug}`}>Leave a testimonial</a>
        </div>
        {raw(props.html)}
      </main>
    </Layout>
  );
}

const TESTIMONIAL_PAGE_CSS = `
.one{max-width:760px;margin:0 auto}
.one-top{margin:0 0 20px;font-size:.95rem}
.one-top a{display:inline-flex;align-items:center;gap:6px;color:var(--muted);text-decoration:none}
.one-top a:hover{color:var(--text);text-decoration:underline}
.one-actions{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;margin-top:28px}
`;

/** One testimonial on its own page, to link to from a post or an email. */
export function TestimonialPage(props: {
  name: string;
  slug: string;
  url: string;
  authorName: string;
  description: string;
  html: string;
  css: string;
  accent: string;
}) {
  return (
    <Layout
      title={`${props.authorName} on ${props.name}`}
      description={props.description}
      url={props.url}
      accent={props.accent}
      extraCss={props.css + WALL_PAGE_CSS + TESTIMONIAL_PAGE_CSS}
    >
      <main class="page one">
        <p class="one-top">
          <a href={`/w/${props.slug}`}>{raw(iconSvg("arrowLeft", { size: "16px" }))}What people say about {props.name}</a>
        </p>
        {raw(props.html)}
        <div class="one-actions">
          <a class="btn" href={`/w/${props.slug}`}>See all testimonials</a>
          <a class="btn secondary" href={`/c/${props.slug}`}>Leave a testimonial</a>
        </div>
      </main>
    </Layout>
  );
}

/** Bare wall for iframes (Notion and other tools that can't run scripts). */
export function EmbedPage(props: { name: string; html: string; css: string }) {
  return (
    <Layout title={`Testimonials · ${props.name}`} extraCss={props.css + WALL_PAGE_CSS} bodyStyle="background:transparent;padding:8px" noindex>
      {raw(props.html)}
    </Layout>
  );
}
