import { iconSvg } from "@laurels/shared";
import { raw } from "hono/html";
import { Brand, Layout } from "./layout.tsx";

export const REPO_URL = "https://github.com/sudipta57/laurels";

const FIVE_STARS = iconSvg("star", { filled: true, strokeWidth: 1.5 }).repeat(5);

/** Example cards for the demo strip. Shown with an "Example" label, never as real reviews. */
const EXAMPLES = [
  { quote: "Set up our wall in five minutes. The embed just works on our site.", name: "Your customer", role: "Founder, their company", initials: "YC", tint: "#1D2B4F" },
  { quote: "Recorded a short video straight from the link. No app, no sign-in.", name: "A happy user", role: "Designer", initials: "HU", tint: "#121C36" },
  { quote: "This is where your best quote goes, with stars, a photo and a link to the original post.", name: "Someone you helped", role: "Indie maker", initials: "SH", tint: "#B8432A" },
  { quote: "Imported from X, LinkedIn or a spreadsheet, then approved in one click.", name: "Your next fan", role: "CTO", initials: "NF", tint: "#1D2B4F" },
];

const HOME_CSS = `
.nav{max-width:1200px;margin:0 auto;padding:20px 24px;display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between}
.nav nav{display:flex;flex-wrap:wrap;gap:24px;align-items:center;font-weight:500}
.nav nav a.plain{color:var(--body);text-decoration:none}
.nav nav a.plain:hover{color:var(--text)}
.nav .btn{min-height:42px;padding:0 18px}
.hero{max-width:1200px;margin:0 auto;padding:72px 24px 32px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:24px}
.hero h1{font-size:clamp(3rem,8vw,6rem);line-height:.95;letter-spacing:-.04em;max-width:960px;margin:0}
.hero h1 .quote{color:var(--navy);letter-spacing:-.01em}
.hero p{margin:0;font-size:1.25rem;color:var(--body);max-width:640px}
.ctas{display:flex;flex-wrap:wrap;gap:12px;justify-content:center}
.small{font-size:.9rem;color:var(--muted)}
.strip{overflow:hidden;padding:28px 0 88px;position:relative}
.strip-label{max-width:1200px;margin:0 auto 14px;padding:0 24px;font-size:.8rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.track{display:flex;gap:20px;width:max-content;animation:slide 50s linear infinite;padding-left:20px}
.strip:hover .track{animation-play-state:paused}
@keyframes slide{to{transform:translateX(-50%)}}
.ex{margin:0;width:340px;flex:none;background:var(--paper);border:1px solid var(--line);border-radius:20px;padding:22px;display:flex;flex-direction:column;gap:12px;box-shadow:var(--shadow)}
.ex .stars-row{display:flex;gap:2px;color:var(--star)}
.ex blockquote{margin:0}
.ex figcaption{display:flex;align-items:center;gap:10px;font-size:.9rem}
.ex .av{width:36px;height:36px;border-radius:50%;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:.8rem}
.ex b{display:block}
.section{max-width:1200px;margin:0 auto;padding:40px 24px 96px}
.section > h2{max-width:760px;margin-bottom:40px}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px}
.feat{background:var(--paper);border:1px solid var(--line);border-radius:24px;padding:32px;display:flex;flex-direction:column;gap:12px}
.feat .k{font-size:.8rem;font-weight:700;color:var(--navy);letter-spacing:.08em}
.feat h3{margin:0}
.feat p{margin:0;color:var(--body)}
.feat.dark{background:var(--navy-dark);border-color:var(--navy-dark);color:var(--bg)}
.feat.dark .k{color:#FF9A80}
.feat.dark p{color:#CDD5E4}
.band{background:var(--paper);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.band-in{max-width:960px;margin:0 auto;padding:88px 24px}
.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:20px;background:#fff}
table{width:100%;border-collapse:collapse;min-width:560px}
th,td{padding:16px 20px;text-align:left}
thead tr{background:var(--bg)}
tbody tr{border-top:1px solid #EDE7DF}
td.us{font-weight:600}
td.them{color:var(--muted)}
th.us{color:var(--navy)}
.split{max-width:1200px;margin:0 auto;padding:96px 24px;display:flex;flex-wrap:wrap;gap:48px;align-items:center}
.split > div{flex:1 1 380px;display:flex;flex-direction:column;gap:16px}
.split p{margin:0;color:var(--body);font-size:1.05rem}
.arrow-link{display:inline-flex;align-items:center;gap:6px;align-self:flex-start}
pre.term{flex:1 1 440px;margin:0;background:var(--text);color:var(--navy-soft);border-radius:20px;padding:28px;font:15px/1.7 ui-monospace,SFMono-Regular,Menlo,monospace;overflow-x:auto}
pre.term .c{color:#7E8A86}
.final{background:var(--navy);color:var(--bg)}
.final-in{max-width:1200px;margin:0 auto;padding:88px 24px;display:flex;flex-direction:column;align-items:center;gap:24px;text-align:center}
.final h2{font-size:clamp(2.2rem,5vw,3.8rem);margin:0}
.footer{max-width:1200px;margin:0 auto;padding:32px 24px;display:flex;flex-wrap:wrap;gap:16px;justify-content:space-between;font-size:.9rem;color:var(--muted)}
.footer nav{display:flex;gap:20px}
`;

function ExampleCard(props: (typeof EXAMPLES)[number]) {
  return (
    <figure class="ex">
      <div class="stars-row" role="img" aria-label="5 out of 5 stars">{raw(FIVE_STARS)}</div>
      <blockquote>{props.quote}</blockquote>
      <figcaption>
        <span class="av" style={`background:${props.tint}`} aria-hidden="true">{props.initials}</span>
        <span><b>{props.name}</b><span class="muted">{props.role}</span></span>
      </figcaption>
    </figure>
  );
}

export function HomePage() {
  const cards = [...EXAMPLES, ...EXAMPLES];
  return (
    <Layout
      title="Laurels: open-source testimonial wall"
      description="Collect testimonials with one link and show them on your site with one line of code. Open source, free forever, no caps, your data."
      extraCss={HOME_CSS}
    >
      <header class="nav">
        <Brand />
        <nav aria-label="Main">
          <a class="plain" href="#features">Features</a>
          <a class="plain" href="#compare">Compare</a>
          <a class="plain" href="#selfhost">Self-host</a>
          <a class="btn outline" href={REPO_URL} rel="noopener">{raw(iconSvg("star", { size: "16px" }))}Star on GitHub</a>
          <a class="btn" href="/app/">Sign in</a>
        </nav>
      </header>

      <main>
        <section class="hero">
          <span class="pill">Open source · free forever · no caps</span>
          <h1>
            Show off your <span class="quote">laurels.</span>
          </h1>
          <p>Collect testimonials with one link, approve the best, and put them on your site with one line of code. No paywall on your own customers' words, and your data stays yours.</p>
          <div class="ctas">
            <a class="btn big" href="/app/?signup">Create your free wall</a>
            <a class="btn big outline" href="#selfhost">Self-host in one command</a>
          </div>
          <p class="small">No credit card. Works on Wix, Squarespace, Shopify, Webflow, Framer, WordPress, Notion and any HTML page.</p>
        </section>

        <section class="strip" aria-labelledby="example-label">
          <div class="strip-label" id="example-label">Example wall · your customers' words go here</div>
          <div class="track">
            {cards.map((c) => (
              <ExampleCard {...c} />
            ))}
          </div>
        </section>

        <section class="section" id="features">
          <h2>Everything between “they loved it” and your homepage.</h2>
          <div class="cols">
            <div class="feat">
              <span class="k">01 · COLLECT</span>
              <h3>Ask once, get stories</h3>
              <p>A friendly step-by-step form, with video recorded right in the browser. Import from X, LinkedIn and CSV, or save praise from any page with the Chrome extension.</p>
            </div>
            <div class="feat">
              <span class="k">02 · CURATE</span>
              <h3>Keep the best</h3>
              <p>Approve, tag and favourite in one click. Get a Slack or Discord ping for every new one, and ask for a testimonial automatically after a Stripe sale.</p>
            </div>
            <div class="feat dark">
              <span class="k">03 · SHOW</span>
              <h3>Put them everywhere</h3>
              <p>Walls, carousels and single quotes that load fast and that search engines can read. Plus a README image for GitHub and share cards for social posts.</p>
            </div>
          </div>
        </section>

        <section class="band" id="compare">
          <div class="band-in">
            <h2>The honest comparison</h2>
            <p class="lead">Typical prices from paid testimonial tools' public pricing pages, December 2026.</p>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr><th scope="col">What you get</th><th scope="col" class="us">Laurels</th><th scope="col">Typical paid tool</th></tr>
                </thead>
                <tbody>
                  <tr><td>Testimonials on the free plan</td><td class="us">Unlimited</td><td class="them">Capped, often at 10–15</td></tr>
                  <tr><td>Remove the “made with” badge</td><td class="us">Free</td><td class="them">From $29 a month</td></tr>
                  <tr><td>Export or self-host your data</td><td class="us">Yes, one command</td><td class="them">No</td></tr>
                  <tr><td>Source code</td><td class="us">Open (AGPL-3.0)</td><td class="them">Closed</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section class="split" id="selfhost">
          <div>
            <h2>Your server. Your wall.</h2>
            <p>Run Laurels on any machine with Docker, or on Cloudflare's free tier. Bring your own storage and email, and pay nobody.</p>
            <a class="arrow-link" href={`${REPO_URL}#readme`} rel="noopener">Read the self-hosting guide{raw(iconSvg("arrowRight", { size: "18px" }))}</a>
          </div>
          <pre class="term">{raw(`<span class="c"># then open http://localhost:3000</span>
git clone ${REPO_URL}
cd laurels &amp;&amp; docker compose up -d`)}</pre>
        </section>

        <section class="final">
          <div class="final-in">
            <h2>
              Your customers already said it.
              <br />
              Let the world <span class="quote">hear it.</span>
            </h2>
            <a class="btn big coral" href="/app/?signup">Create your free wall</a>
          </div>
        </section>
      </main>

      <footer class="footer">
        <span>Laurels · open source under AGPL-3.0</span>
        <nav aria-label="Footer">
          <a href={REPO_URL} rel="noopener">GitHub</a>
          <a href="/app/">Dashboard</a>
        </nav>
      </footer>
    </Layout>
  );
}
