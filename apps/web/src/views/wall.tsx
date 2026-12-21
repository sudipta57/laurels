import { raw } from "hono/html";
import { Layout } from "./layout.tsx";

export function WallPage(props: {
  name: string;
  slug: string;
  url: string;
  description: string;
  html: string;
  css: string;
  accent: string;
}) {
  return (
    <Layout title={`What people say about ${props.name}`} description={props.description} url={props.url} accent={props.accent} extraCss={props.css}>
      <main class="page">
        <div class="top">
          <div>
            <h1>What people say about {props.name}</h1>
            <p class="lead" style="margin:0">Real words from real customers.</p>
          </div>
          <a class="btn" href={`/c/${props.slug}`}>Leave a testimonial</a>
        </div>
        {raw(props.html)}
      </main>
    </Layout>
  );
}

/** Bare wall for iframes (Notion and other tools that can't run scripts). */
export function EmbedPage(props: { name: string; html: string; css: string }) {
  return (
    <Layout title={`Testimonials · ${props.name}`} extraCss={props.css} bodyStyle="background:transparent;padding:8px" noindex>
      {raw(props.html)}
    </Layout>
  );
}
