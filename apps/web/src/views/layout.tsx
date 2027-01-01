import { BRAND, FONT_STACKS, faviconDataUrl, fontFaceCss, logoSvg, readableOn } from "@laurels/shared";
import { raw } from "hono/html";
import type { Child } from "hono/jsx";

const B = BRAND;

export const BASE_CSS = `${fontFaceCss()}
:root{--accent:${B.navy};--accent-ink:#fff;--bg:${B.ivory};--paper:${B.paper};--card:${B.paper};--line:${B.line};--line-strong:${B.lineStrong};--line-control:${B.lineControl};
--text:${B.ink};--body:${B.body};--muted:${B.muted};--coral:${B.coral};--star:${B.star};--coral-text:${B.coralText};--coral-soft:${B.coralSoft};--coral-ink:${B.coralInk};
--navy:${B.navy};--navy-dark:${B.navyDark};--navy-soft:${B.navySoft};--danger:${B.danger};
--sans:${FONT_STACKS.sans};--display:${FONT_STACKS.display};--quote:${FONT_STACKS.quote};
--shadow:0 1px 2px rgba(16,22,20,.04),0 8px 24px rgba(16,22,20,.06)}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font-family:var(--sans);background:var(--bg);color:var(--text);line-height:1.55;-webkit-font-smoothing:antialiased}
a{color:var(--accent)}
a:hover{color:var(--navy-dark)}
img,svg,video{max-width:100%}
:focus-visible{outline:2px solid var(--focus,var(--accent));outline-offset:2px}
.page{max-width:1160px;margin:0 auto;padding:40px 20px 64px}
.narrow{max-width:560px}
h1,h2,h3{font-family:var(--display);letter-spacing:-.02em;line-height:1.08;margin:0 0 10px}
h1{font-size:clamp(2rem,4.5vw,3rem);font-weight:800}
h2{font-size:clamp(1.6rem,3.5vw,2.6rem);font-weight:800}
h3{font-size:1.4rem;font-weight:700}
.lead{color:var(--body);font-size:1.1rem;margin:0 0 28px}
.muted{color:var(--muted)}
.card{background:var(--paper);border:1px solid var(--line);border-radius:20px;padding:24px;box-shadow:var(--shadow)}
.pill{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;background:var(--navy-soft);color:var(--navy-dark);font-size:.85rem;font-weight:600}
label{display:block;font-weight:600;margin:0 0 6px}
.hint{font-weight:400;color:var(--muted);font-size:.875rem}
.field{margin:0 0 18px}
input[type=text],input[type=email],input[type=url],textarea{width:100%;font:inherit;padding:12px 14px;border:1.5px solid var(--line-control);border-radius:14px;background:#fff;color:var(--text);transition:border-color .15s}
input:focus,textarea:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 18%,transparent)}
textarea{min-height:150px;resize:vertical}
.row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media (max-width:520px){.row{grid-template-columns:1fr}}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;font:inherit;font-weight:600;padding:0 24px;border-radius:999px;border:1.5px solid transparent;background:var(--accent);color:var(--accent-ink);cursor:pointer;text-decoration:none;transition:filter .15s,transform .15s}
.btn:hover{filter:brightness(1.08);color:var(--accent-ink)}
.btn:active{transform:translateY(1px)}
.btn.big{min-height:56px;padding:0 28px;font-size:1.05rem}
.btn.wide{width:100%}
.btn.secondary,.btn.outline{background:transparent;color:var(--text);border-color:var(--text)}
.btn.secondary:hover,.btn.outline:hover{background:rgba(16,22,20,.05);color:var(--text)}
.btn.coral{background:var(--coral);color:var(--text)}
.btn.coral:hover{color:var(--text)}
.btn:disabled{opacity:.55;cursor:default}
.error{color:var(--danger);font-size:.875rem;margin-top:6px}
.alert{background:#fef3f2;border:1px solid #fecdca;color:var(--danger);padding:12px 16px;border-radius:14px;margin:0 0 18px}
.stars{display:inline-flex;flex-direction:row-reverse;gap:8px}
.stars input{position:absolute;opacity:0;pointer-events:none}
.stars label{width:56px;height:56px;display:inline-flex;align-items:center;justify-content:center;border-radius:16px;background:var(--coral-soft);font-size:28px;color:${B.starIdle};cursor:pointer;margin:0;font-weight:400;transition:background .15s,color .15s,transform .15s}
.stars input:checked~label,.stars label:hover,.stars label:hover~label{background:${B.starTile};color:#fff}
.stars label:hover{transform:translateY(-2px)}
.stars input:focus-visible+label{outline:2px solid var(--accent);outline-offset:2px}
@media (max-width:400px){.stars{gap:5px}.stars label{width:48px;height:48px;font-size:24px}}
.check{display:flex;gap:10px;align-items:flex-start;font-weight:400;color:var(--body)}
.check input{margin-top:5px;width:18px;height:18px;accent-color:var(--accent)}
.hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
[hidden]{display:none!important}
.top{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:32px}
.foot{margin-top:40px;color:var(--muted);font-size:.85rem;text-align:center}
.foot a{color:inherit}
.brand{display:inline-flex;align-items:center;gap:10px;color:var(--text);text-decoration:none;font-family:var(--display);font-weight:800;font-size:1.4rem;letter-spacing:-.02em}
.brand:hover{color:var(--text)}
.quote{font-family:var(--quote);font-style:italic;font-weight:400;letter-spacing:0}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important}}
`;

/** The Laurels wordmark with its laurel tile. */
export function Brand(props: { href?: string; size?: number }) {
  return (
    <a class="brand" href={props.href ?? "/"}>
      {raw(logoSvg({ size: props.size ?? 34 }))}
      <span>laurels</span>
    </a>
  );
}

export function Layout(props: {
  title: string;
  description?: string;
  url?: string;
  accent?: string;
  extraCss?: string;
  bodyStyle?: string;
  bodyClass?: string;
  noindex?: boolean;
  /** Full address of a 1200×630 picture shown when the page is shared. */
  image?: string;
  imageAlt?: string;
  /** Structured data for search engines, already escaped with jsonForScript(). */
  jsonLd?: string;
  children: Child;
}) {
  const accent = props.accent && /^#[0-9a-fA-F]{6}$/.test(props.accent) ? props.accent : undefined;
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content={B.ivory} />
        <title>{props.title}</title>
        <link rel="icon" href={faviconDataUrl()} />
        <link rel="preload" href="/assets/fonts/inter.woff2" as="font" type="font/woff2" crossorigin="" />
        {props.description && <meta name="description" content={props.description} />}
        {props.noindex && <meta name="robots" content="noindex" />}
        <meta property="og:title" content={props.title} />
        {props.description && <meta property="og:description" content={props.description} />}
        <meta property="og:type" content="website" />
        {props.image && (
          <>
            <meta property="og:image" content={props.image} />
            <meta property="og:image:width" content="1200" />
            <meta property="og:image:height" content="630" />
            {props.imageAlt && <meta property="og:image:alt" content={props.imageAlt} />}
            <meta name="twitter:card" content="summary_large_image" />
          </>
        )}
        {props.url && <meta property="og:url" content={props.url} />}
        {props.url && <link rel="canonical" href={props.url} />}
        <style>{raw(BASE_CSS + (accent ? `:root{--accent:${accent};--accent-ink:${readableOn(accent)}}` : "") + (props.extraCss ?? ""))}</style>
        {props.jsonLd && <script type="application/ld+json">{raw(props.jsonLd)}</script>}
      </head>
      <body class={props.bodyClass} style={props.bodyStyle}>
        {props.children}
      </body>
    </html>
  );
}
