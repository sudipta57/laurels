import { PROJECT_LIMITS, BRAND, NIGHT, iconSvg, type IconName } from "@laurels/shared";
import { raw } from "hono/html";
import { Brand, Layout } from "./layout.tsx";

export const REPO_URL = "https://github.com/sudipta57/laurels";

const FIVE_STARS = iconSvg("star", { filled: true, strokeWidth: 1.5 }).repeat(5);

/** Example cards for the deck. Shown with an "Example" label, never as real reviews. */
const EXAMPLES = [
  { quote: "Set up our wall in five minutes. The embed just works on our site.", name: "Your customer", role: "Founder, their company", initials: "YC", tint: BRAND.navy },
  { quote: "Recorded a short video straight from the link. No app, no sign-in.", name: "A happy user", role: "Designer", initials: "HU", tint: BRAND.coralText },
  { quote: "This is where your best quote goes, with stars, a photo and a link to the original post.", name: "Someone you helped", role: "Indie maker", initials: "SH", tint: BRAND.navyDark },
  { quote: "Imported from X, LinkedIn or a spreadsheet, then approved in one click.", name: "Your next fan", role: "CTO", initials: "NF", tint: BRAND.navy },
  { quote: "Saved a nice comment from a forum with the Chrome extension. Took two seconds.", name: "A loyal reader", role: "Newsletter writer", initials: "LR", tint: BRAND.coralText },
  { quote: "Customers get a friendly email a few days after they buy. Half of them reply.", name: "Your first buyer", role: "Shop owner", initials: "FB", tint: BRAND.navyDark },
  { quote: "Our wall shows up with stars in Google results now.", name: "A happy client", role: "Agency lead", initials: "HC", tint: BRAND.navy },
  { quote: "Asked Claude to approve the new ones and post the best to our site.", name: "Someone busy", role: "Solo founder", initials: "SB", tint: BRAND.coralText },
  { quote: "It's open source, so the data is ours. We run it on our own server.", name: "A careful team", role: "Engineering", initials: "CT", tint: BRAND.navyDark },
];

const FEATURES: { icon: IconName; title: string; text: string; wide?: boolean }[] = [
  { icon: "link", title: "One link to ask", text: "A friendly step-by-step form, with stars, a photo and a consent tick. Share it anywhere.", wide: true },
  { icon: "video", title: "Video in the browser", text: "Customers record up to 90 seconds right on the page. No app, no account." },
  { icon: "download", title: "Bring what you have", text: "Import from X, LinkedIn, Product Hunt, app stores or a CSV from your old tool." },
  { icon: "puzzle", title: "Save from any page", text: "Select kind words anywhere, right-click, and they're in your inbox." },
  { icon: "mail", title: "Asks after a sale", text: "A Stripe sale sends a polite request a few days later, with one reminder at most." },
  { icon: "code", title: "One line to embed", text: "Walls, carousels and single quotes for Wix, Webflow, Framer, Shopify, WordPress and plain HTML.", wide: true },
  { icon: "search", title: "Stars in Google", text: "Walls carry review data search engines read, and load fast." },
  { icon: "bot", title: "Works with your AI", text: "Connect Claude or ChatGPT to read, approve and tag testimonials for you." },
  { icon: "webhook", title: "Plays with your stack", text: "Slack and Discord pings, webhooks for Zapier and Make, and an API.", wide: true },
];

const HOME_CSS = `
:root{--night:${NIGHT.ground};--night-raised:${NIGHT.raised};--night-card:${NIGHT.card};--night-glow:${NIGHT.glow};--night-line:${NIGHT.line};
--night-text:${NIGHT.text};--night-body:${NIGHT.body};--night-soft:${NIGHT.soft};--night-muted:${NIGHT.muted};--night-faint:${NIGHT.faint};
--peach:${NIGHT.peach};--gold:${NIGHT.gold};--sand:${BRAND.sand};--ok:${BRAND.ok}}
html{scroll-behavior:smooth}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
body{background:var(--bg)}
.dark{background:var(--night);color:var(--night-text)}
/* The usual navy focus ring can't be seen on the dark parts. */
.nav,.dark,.final,.footer{--focus:var(--bg)}
.dark .muted,.dark .small{color:var(--night-muted)}

/* Floating navigation pill */
.nav{position:fixed;z-index:20;top:14px;left:50%;transform:translateX(-50%);width:min(1100px,calc(100% - 24px));display:flex;gap:16px;align-items:center;justify-content:space-between;padding:10px 12px 10px 20px;border-radius:999px;background:color-mix(in srgb,var(--night) 82%,transparent);backdrop-filter:blur(14px) saturate(1.3);-webkit-backdrop-filter:blur(14px) saturate(1.3);border:1px solid rgba(255,255,255,.08);box-shadow:0 10px 40px rgba(0,0,0,.25)}
.nav .brand{color:var(--bg);font-size:1.25rem}
.nav nav{display:flex;gap:22px;align-items:center;font-weight:500;font-size:.95rem}
.nav nav a.plain{color:var(--night-body);text-decoration:none}
.nav nav a.plain:hover{color:#fff}
.nav .btn{min-height:40px;padding:0 18px;font-size:.95rem}
.btn.light{background:var(--bg);color:var(--text)}
.btn.light:hover{color:var(--text)}
.btn.ghost-light{background:transparent;color:var(--night-text);border-color:rgba(255,255,255,.22)}
.btn.ghost-light:hover{background:rgba(255,255,255,.06);color:#fff}
@media (max-width:820px){.nav nav a.plain{display:none}.nav .btn{min-height:44px}}
.nav .btn{white-space:nowrap}
@media (max-width:520px){.nav .btn.ghost-light{display:none}.nav{padding-left:14px}}

/* Hero */
.hero{position:relative;min-height:100svh;display:grid;place-items:center;overflow:hidden;isolation:isolate;
  background:radial-gradient(60% 50% at 50% 62%,color-mix(in srgb,var(--coral) 16%,transparent),transparent 70%),radial-gradient(80% 70% at 50% 0%,var(--night-glow) 0%,var(--night) 62%)}
.hero::before{content:"";position:absolute;inset:0;z-index:-2;background-image:radial-gradient(rgba(255,255,255,.09) 1px,transparent 1px);background-size:22px 22px;
  -webkit-mask-image:radial-gradient(70% 60% at 50% 55%,#000 30%,transparent 75%);mask-image:radial-gradient(70% 60% at 50% 55%,#000 30%,transparent 75%)}
/* Kind words fly in from everywhere and land on one wall. The script draws the paths and the flying dots. */
.flow{position:relative;width:min(760px,100%);margin-top:18px;display:grid;grid-template-columns:150px 1fr 250px;align-items:center;min-height:212px}
.flow-src{display:flex;flex-direction:column;gap:12px;position:relative;z-index:1}
.chip{display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;background:color-mix(in srgb,var(--night-raised) 90%,transparent);border:1px solid var(--night-line);color:var(--night-text);font-size:.9rem;font-weight:500;white-space:nowrap;transition:border-color .3s,box-shadow .3s}
.chip svg{color:var(--gold);flex:none}
.chip.ping{border-color:var(--coral);box-shadow:0 0 0 4px color-mix(in srgb,var(--coral) 14%,transparent)}
.flow-wall{grid-column:3;position:relative;z-index:1;background:color-mix(in srgb,var(--night-raised) 92%,transparent);border:1px solid var(--gold);border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:10px}
.flow-wall-head{display:flex;justify-content:space-between;align-items:baseline;color:var(--gold);font-size:.85rem;font-weight:600}
.flow-count{color:var(--night-body);font-weight:500;font-variant-numeric:tabular-nums}
.slots{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}
.slot{height:38px;border-radius:8px;background:var(--night);display:flex;flex-direction:column;justify-content:center;gap:5px;padding:0 8px;transition:background-color .35s,transform .35s cubic-bezier(.2,.8,.2,1)}
.slot i{display:block;height:4px;border-radius:2px;background:transparent;transition:background-color .35s}
.slot i+i{width:60%}
.slot.on{background:var(--night-card);transform:scale(1.04)}
.slot.on i{background:var(--gold)}
.slot.on.hot i{background:var(--coral)}
.flow svg.lines{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
.flow .lines path{fill:none;stroke:var(--night-line);stroke-width:1.2;stroke-dasharray:3 5}
.flow .lines circle{fill:var(--coral)}
@media (max-width:640px){
  .flow{grid-template-columns:1fr;gap:56px;min-height:0;margin-top:8px}
  .flow-src{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .chip{justify-content:center;padding:7px 10px;font-size:.85rem}
  .flow-wall{grid-column:1;width:min(300px,100%);justify-self:center}
}
.hero-in{position:relative;max-width:760px;padding:120px 24px 80px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:22px;
  transform:translateY(calc(var(--hero-out,0) * -60px));opacity:calc(1 - var(--hero-out,0) * 1.4)}
.pill.glass{background:rgba(255,255,255,.07);color:var(--navy-soft);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(6px)}
.pill .dot{width:7px;height:7px;border-radius:50%;background:var(--coral);box-shadow:0 0 10px var(--coral);animation:pulse 2s ease-in-out infinite}
@keyframes pulse{50%{opacity:.35}}
.hero h1{font-size:clamp(3.2rem,9vw,7rem);line-height:.92;letter-spacing:-.045em;margin:0;color:var(--bg);text-shadow:0 4px 40px color-mix(in srgb,var(--night) 65%,transparent)}
.hero h1 .quote{color:var(--peach);letter-spacing:-.01em}
.hero .lead{margin:0;font-size:1.2rem;color:var(--night-body);max-width:560px;text-shadow:0 2px 20px color-mix(in srgb,var(--night) 80%,transparent)}
.word{display:inline-block;opacity:0;transform:translateY(.4em) rotate(4deg);filter:blur(8px);animation:word .9s cubic-bezier(.2,.7,.2,1) forwards}
@keyframes word{to{opacity:1;transform:none;filter:none}}
.scroll-cue{position:absolute;bottom:22px;left:50%;transform:translateX(-50%);font-size:.8rem;letter-spacing:.14em;text-transform:uppercase;color:var(--night-faint);display:flex;flex-direction:column;align-items:center;gap:8px}
.scroll-cue::after{content:"";width:1px;height:36px;background:linear-gradient(var(--night-faint),transparent);animation:cue 2s ease-in-out infinite}
@keyframes cue{0%{transform:scaleY(0);transform-origin:top}50%{transform:scaleY(1);transform-origin:top}51%{transform-origin:bottom}100%{transform:scaleY(0);transform-origin:bottom}}

/* Waitlist form */
.wl{width:100%;max-width:520px;display:flex;flex-direction:column;gap:8px}
.wl-row{display:flex;gap:6px;padding:6px;border-radius:999px;background:color-mix(in srgb,var(--night-raised) 72%,transparent);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(10px);box-shadow:0 20px 60px rgba(0,0,0,.35)}
.wl-row:focus-within{border-color:color-mix(in srgb,var(--peach) 70%,transparent);box-shadow:0 0 0 4px color-mix(in srgb,var(--coral) 18%,transparent),0 20px 60px rgba(0,0,0,.35)}
.wl input[type=email]{flex:1;min-width:0;border:0;background:transparent;color:#fff;font:inherit;font-size:1.05rem;padding:0 16px;outline:none;box-shadow:none}
.wl input[type=email]::placeholder{color:var(--night-muted)}
.wl .btn{min-height:50px;white-space:nowrap}
.wl-msg{min-height:1.4em;margin:0;font-size:.9rem;color:var(--night-muted)}
.wl.error .wl-msg{color:var(--peach)}
.wl-done{display:flex;align-items:center;gap:12px;max-width:520px;padding:14px 20px;border-radius:20px;background:color-mix(in srgb,var(--night-raised) 85%,transparent);backdrop-filter:blur(10px);border:1px solid color-mix(in srgb,var(--peach) 40%,transparent);color:var(--night-text);text-align:left;animation:word .6s ease forwards}
.wl-tick{flex:none;width:30px;height:30px;border-radius:50%;background:var(--coral) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23101614' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6 9 17l-5-5'/%3E%3C/svg%3E") center/16px no-repeat;box-shadow:0 0 20px color-mix(in srgb,var(--coral) 60%,transparent)}
@media (max-width:520px){.wl-row{flex-direction:column;border-radius:24px}.wl input[type=email]{min-height:48px}}
.note{font-family:var(--quote);font-style:italic;font-size:1.3rem;color:var(--night-soft);display:flex;align-items:center;gap:10px}
.note svg{width:70px;height:40px}
.note path{stroke:var(--night-soft);stroke-dasharray:120;stroke-dashoffset:120;animation:draw 1.4s 1.6s ease forwards}
@keyframes draw{to{stroke-dashoffset:0}}

/* The deck that becomes a wall */
.deck{position:relative;height:300vh;background:linear-gradient(var(--night),var(--night-raised) 70%,var(--night))}
.deck-sticky{position:sticky;top:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;perspective:1400px;padding:90px 24px 24px}
.deck-head{position:relative;height:clamp(5.5rem,12vw,8rem);width:100%;text-align:center;margin-bottom:18px}
.deck-line{position:absolute;inset:0;margin:0;font-size:clamp(2rem,5vw,3.8rem);color:var(--bg);transition:opacity .2s linear}
.deck-line .quote{color:var(--peach)}
.deck-line + .deck-line{opacity:0}
.deck-label{font-size:.75rem;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--night-faint);margin:0 0 14px}
.deck-stage{transform-style:preserve-3d;transform-origin:50% 40%;will-change:transform}
.deck-grid{position:relative;display:grid;grid-template-columns:repeat(3,minmax(0,300px));gap:16px;transform-style:preserve-3d}
.ex{margin:0;background:var(--paper);color:var(--text);border:1px solid var(--line);border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:10px;box-shadow:0 30px 60px rgba(0,0,0,.35);will-change:transform;backface-visibility:hidden}
.ex .stars-row{display:flex;gap:2px;color:var(--star);font-size:.9rem}
.ex blockquote{margin:0;font-size:.95rem}
.ex figcaption{display:flex;align-items:center;gap:10px;font-size:.85rem}
.ex .av{width:32px;height:32px;border-radius:50%;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:.75rem;flex:none}
.ex b{display:block}
/* The cards are light, inside a dark section. */
.ex .muted{color:var(--muted)}
@media (max-width:599px){.deck{height:auto}.deck-sticky{position:static;height:auto;padding:80px 20px}.deck-grid{grid-template-columns:1fr}.deck-line{position:static}.deck-line + .deck-line{display:none}.deck-head{height:auto}}

/* Sections on ivory */
.section{max-width:1160px;margin:0 auto;padding:110px 24px}
.eyebrow{font-size:.8rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--coral-text);margin:0 0 12px}
.section-head{max-width:720px;margin-bottom:48px}
.section-head h2{font-size:clamp(2.2rem,4.6vw,3.6rem);letter-spacing:-.035em}
.bento{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
.tile{position:relative;background:var(--paper);border:1px solid var(--line);border-radius:24px;padding:26px;display:flex;flex-direction:column;gap:10px;overflow:hidden;transition:transform .35s cubic-bezier(.2,.7,.2,1),box-shadow .35s,border-color .35s}
.tile.wide{grid-column:span 2}
.tile:hover{transform:translateY(-4px);box-shadow:0 24px 50px color-mix(in srgb,var(--text) 10%,transparent);border-color:var(--line-strong)}
.tile::after{content:"";position:absolute;inset:auto -30% -60% auto;width:220px;height:220px;border-radius:50%;background:radial-gradient(color-mix(in srgb,var(--coral) 18%,transparent),transparent 70%);opacity:0;transition:opacity .4s}
.tile:hover::after{opacity:1}
.tile .ic{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;background:var(--navy);color:var(--bg);font-size:22px}
.tile h3{margin:6px 0 0;font-size:1.2rem}
.tile p{margin:0;color:var(--body)}
@media (max-width:960px){.bento{grid-template-columns:repeat(2,1fr)}}
@media (max-width:560px){.bento{grid-template-columns:1fr}.tile.wide{grid-column:auto}}

[data-reveal]{opacity:1}
.js [data-reveal]{opacity:0;transform:translateY(28px);transition:opacity .8s cubic-bezier(.2,.7,.2,1),transform .8s cubic-bezier(.2,.7,.2,1);transition-delay:calc(var(--i,0) * 70ms)}
.js [data-reveal].in{opacity:1;transform:none}

.split{max-width:1160px;margin:0 auto;padding:110px 24px;display:flex;flex-wrap:wrap;gap:48px;align-items:center}
.split > div{flex:1 1 380px;display:flex;flex-direction:column;gap:16px}
.split p{margin:0;color:var(--body);font-size:1.05rem}
.arrow-link{display:inline-flex;align-items:center;gap:6px;align-self:flex-start}
pre.term{flex:1 1 440px;margin:0;background:var(--night);color:var(--navy-soft);border-radius:20px;padding:28px;font:15px/1.7 ui-monospace,SFMono-Regular,Menlo,monospace;overflow-x:auto;box-shadow:0 30px 60px color-mix(in srgb,var(--night) 25%,transparent)}
pre.term .c{color:var(--night-faint)}
/* "Paste it once": the snippet types itself, then the page beside it fills with a wall. */
.split > .embed-demo{flex:1 1 520px;display:grid;flex-direction:row;grid-template-columns:1fr 1fr;gap:18px;align-items:center}
.embed-code{background:var(--night);color:var(--navy-soft);border-radius:18px;padding:20px;font:13px/1.7 ui-monospace,SFMono-Regular,Menlo,monospace;min-height:170px;word-break:break-all;box-shadow:0 30px 60px color-mix(in srgb,var(--night) 25%,transparent)}
.embed-code .c{color:var(--night-faint)}
.embed-code .caret{display:inline-block;width:8px;height:15px;background:var(--gold);vertical-align:-3px;animation:blink 1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}
.browser{background:#fff;border:1px solid var(--line);border-radius:16px;overflow:hidden;box-shadow:0 20px 50px color-mix(in srgb,var(--text) 10%,transparent)}
.browser-bar{height:26px;background:var(--sand);display:flex;gap:6px;align-items:center;padding:0 12px}
.browser-bar i{width:9px;height:9px;border-radius:50%;background:var(--line-strong)}
.browser-bar i:first-child{background:var(--coral)}
.browser-body{padding:16px;display:flex;flex-direction:column;gap:8px}
.browser-body .ln{height:10px;border-radius:4px;background:var(--sand)}
.browser-body .ln.short{width:55%;background:var(--line-strong)}
.mini-wall{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:8px;min-height:96px;align-items:start}
.mini-wall b{display:block;border-radius:7px;background:var(--navy);height:34px;transition:opacity .4s,transform .4s cubic-bezier(.2,.8,.2,1)}
.mini-wall b:nth-child(3n+2){height:46px}
.mini-wall b:nth-child(4n+2){background:var(--coral)}
.js .embed-demo[data-live] .mini-wall b{opacity:0;transform:translateY(8px) scale(.92)}
.js .embed-demo[data-live] .mini-wall.on b{opacity:1;transform:none}
@media (max-width:640px){.split > .embed-demo{grid-template-columns:1fr}}

/* Final call */
.final{position:relative;overflow:hidden;background:radial-gradient(50% 60% at 50% 100%,color-mix(in srgb,var(--coral) 22%,transparent),transparent 70%),var(--night)}
.final::before{content:"";position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1px);background-size:22px 22px;-webkit-mask-image:linear-gradient(transparent,#000);mask-image:linear-gradient(transparent,#000)}
.final-in{position:relative;max-width:1160px;margin:0 auto;padding:130px 24px;display:flex;flex-direction:column;align-items:center;gap:26px;text-align:center}
.final h2{font-size:clamp(2.4rem,6vw,4.6rem);margin:0;color:var(--bg);letter-spacing:-.04em}
.final h2 .quote{color:var(--peach)}
.footer{background:var(--night);color:var(--night-faint);border-top:1px solid rgba(255,255,255,.06)}
.footer-in{max-width:1160px;margin:0 auto;padding:28px 24px;display:flex;flex-wrap:wrap;gap:16px;justify-content:space-between;font-size:.9rem}
.footer a{color:var(--night-soft)}
.footer nav{display:flex;gap:20px}
/* Laurels vs Senja */
.vs{background:var(--paper);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.vs-in{max-width:1160px;margin:0 auto;padding:110px 24px}
.vs-prices{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-bottom:28px}
.vs-price{display:flex;flex-direction:column;gap:4px;padding:24px;border-radius:22px;background:#fff;border:1px solid var(--line)}
.vs-price.us{background:var(--night);border-color:var(--night);color:var(--bg)}
.vs-plan{font-weight:600;font-size:.95rem;color:var(--muted)}
.vs-price.us .vs-plan{color:var(--gold)}
.vs-amount{font-family:var(--display);font-size:3rem;font-weight:700;letter-spacing:-.04em;line-height:1.1}
.vs-amount small{font-size:1rem;font-weight:500;letter-spacing:0;color:var(--muted);margin-left:4px}
.vs-per{font-size:.9rem;color:var(--muted)}
.vs-price.us .vs-per{color:var(--night-body)}
.vs-table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:22px;background:#fff;-webkit-overflow-scrolling:touch}
.vs-table{width:100%;border-collapse:separate;border-spacing:0;min-width:860px;font-size:.95rem}
.vs-table th,.vs-table td{padding:14px 16px;text-align:left;vertical-align:top;border-bottom:1px solid var(--sand)}
.vs-table thead th{font-weight:700;font-size:1rem;color:var(--text);padding-top:20px;padding-bottom:16px;vertical-align:bottom}
.vs-table thead th small{display:block;font-weight:500;font-size:.8rem;color:var(--muted);margin-top:2px}
.vs-table thead th.us{color:var(--navy)}
.vs-table tbody th[scope=row]{font-weight:600;color:var(--text);width:24%}
.vs-table tbody th small{display:block;font-weight:400;font-size:.8rem;color:var(--muted);margin-top:3px;line-height:1.4}
.vs-table td{position:relative;color:var(--body);width:19%}
.vs-table td svg{vertical-align:-3px;margin-right:6px;flex:none}
.vs-table td.yes svg{color:var(--ok)}
.vs-table td.no{color:var(--muted)}
.vs-table td.no svg{color:var(--line-control)}
.vs-table td.us{background:color-mix(in srgb,var(--navy) 4.5%,transparent);font-weight:600;color:var(--text)}
.vs-table td.us.yes svg{color:var(--star)}
.vs-group th{background:var(--bg);font-size:.75rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--coral-text);padding:10px 16px}
.vs-table tbody:last-child tr:last-child > *{border-bottom:0}
.vs-table th[scope=row],.vs-table thead th:first-child{position:sticky;left:0;background:#fff;z-index:1}
.vs-group th{position:static}
.vs-note{margin:16px 4px 0;font-size:.85rem;color:var(--muted)}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (max-width:760px){.vs-prices{grid-template-columns:1fr}.vs-in{padding:80px 16px}.vs-table th[scope=row]{min-width:170px}}
/* Wide screens: words on the left, the picture on the right, both above the fold. */
@media (min-width:1080px){
  .hero-in{max-width:1200px;display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);column-gap:56px;row-gap:22px;text-align:left;justify-items:start;align-content:center}
  .hero-in > *{grid-column:1}
  .hero h1{font-size:clamp(4rem,6.4vw,6.2rem)}
  .hero .lead{max-width:520px}
  .hero-in > .flow{grid-column:2;grid-row:1 / span 6;align-self:center;margin-top:0;width:100%;grid-template-columns:165px 1fr 290px}
  .flow .chip{padding:10px 16px;font-size:1rem}
  .flow-src{gap:16px}
  .flow-wall{padding:18px;border-radius:22px}
  .slot{height:48px}
}
@media (prefers-reduced-motion:reduce){.word,.wl-done{opacity:1;transform:none;filter:none}.note path{stroke-dashoffset:0}.js [data-reveal]{opacity:1;transform:none}.embed-code .caret{animation:none}}
`;

type Cell = { t: string; y?: boolean };
const yes = (t = ""): Cell => ({ t, y: true });
const no = (t = ""): Cell => ({ t, y: false });

/**
 * Laurels next to Senja's three plans. Senja's side comes from senja.io/pricing (checked 1 January 2027);
 * Laurels' video allowance comes from this server's own settings, so the page never overstates it.
 */
function compareGroups(videoCap: number): { title: string; rows: { label: string; hint?: string; cells: Cell[] }[] }[] {
  const video = videoCap > 0 ? `${videoCap} on us, then connect your own storage and keep going free, no limit` : "Free, no limit";
  return [
    {
      title: "Collecting",
      rows: [
        { label: "Testimonials", cells: [yes("Unlimited"), no("15 in total, then new ones are hidden"), yes("Unlimited"), yes("Unlimited")] },
        { label: "Collection forms", cells: [yes(`${PROJECT_LIMITS.extraForms + 1} per project`), { t: "1" }, { t: "3" }, yes("Unlimited")] },
        {
          label: "Video testimonials",
          hint: "Your own storage: Cloudflare R2, Amazon S3, Backblaze B2 or any S3-compatible bucket",
          cells: [yes(video), { t: "Count toward the 15; SD downloads" }, yes("HD downloads"), yes("HD downloads")],
        },
        { label: "Import from other sites", cells: [{ t: "X and app store links read for you; others pasted in" }, yes("18+ sites"), yes("18+ sites, kept in sync"), yes("18+ sites, kept in sync")] },
      ],
    },
    {
      title: "Showing",
      rows: [
        { label: "Walls and widgets", cells: [yes(`A wall and ${PROJECT_LIMITS.widgets} widgets per project`), yes("Unlimited, with Senja's branding"), yes("Unlimited"), yes("Unlimited")] },
        { label: "Remove the \u201cmade with\u201d badge", cells: [yes("Free on your own server"), no(), yes(), yes()] },
        { label: "Star ratings in Google results", hint: "Rich snippets", cells: [yes("Free"), no(), no(), yes()] },
        { label: "Translation", cells: [no(), no(), no(), yes("20 languages")] },
      ],
    },
    {
      title: "Team and tools",
      rows: [
        { label: "Projects", cells: [yes("Unlimited"), { t: "1" }, { t: "1" }, { t: "5, then $10/month each" }] },
        { label: "Team members", cells: [yes(`${PROJECT_LIMITS.members} per project`), { t: "1" }, { t: "2" }, { t: "5, then $5/month each" }] },
        { label: "Webhooks and API", cells: [yes("Free"), { t: "API only" }, yes("Plus Zapier"), yes("Plus Zapier")] },
        { label: "AI case studies and reels", cells: [no(), yes(), yes(), yes()] },
      ],
    },
    {
      title: "Your data",
      rows: [
        { label: "Source code", cells: [yes("Open (AGPL-3.0)"), no("Closed"), no("Closed"), no("Closed")] },
        { label: "Run it on your own server", cells: [yes("Docker or Cloudflare's free tier"), no(), no(), no()] },
        { label: "If you stop paying", cells: [yes("Nothing to stop paying"), { t: "—" }, no("Anything over 15 is hidden"), no("Anything over 15 is hidden")] },
      ],
    },
  ];
}

/** Where kind words come from, in the hero's animation. */
const FLOW_SOURCES: { label: string; icon: IconName }[] = [
  { label: "Emails", icon: "mail" },
  { label: "Social posts", icon: "link" },
  { label: "Reviews", icon: "star" },
  { label: "Videos", icon: "video" },
];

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

/** The email box. Posts as a plain form without the page's script; with it, answers in place. */
function WaitlistForm(props: { id: string; joined?: string | null; cta?: string }) {
  const n = Number(props.joined);
  if (props.joined && Number.isInteger(n) && n > 0) {
    return (
      <div class="wl-done" role="status">
        <span class="wl-tick" aria-hidden="true"></span>
        <span><b>You're on the list, number {n}.</b> We'll email you when it's your turn.</span>
      </div>
    );
  }
  return (
    <form class={`wl${props.joined === "invalid" ? " error" : ""}`} action="/waitlist" method="post" data-waitlist="">
      <div class="wl-row">
        <label class="sr" for={props.id}>Your email</label>
        <input id={props.id} type="email" name="email" required maxlength={200} placeholder="you@company.com" autocomplete="email" />
        <input class="hp" type="text" name="website" tabindex={-1} autocomplete="off" aria-hidden="true" />
        <input type="hidden" name="source" value="" />
        <button class="btn coral" type="submit">{props.cta ?? "Join the waitlist"}</button>
      </div>
      <p class="wl-msg" role="status" aria-live="polite">{props.joined === "invalid" ? "Enter a valid email address." : ""}</p>
    </form>
  );
}

/** Splits a line into words that rise in one after another. */
function Words(props: { text: string; start: number; class?: string }) {
  return (
    <>
      {props.text.split(" ").map((w, i) => (
        <>
          <span class={`word${props.class ? ` ${props.class}` : ""}`} style={`animation-delay:${props.start + i * 0.09}s`}>{w}</span>{" "}
        </>
      ))}
    </>
  );
}

export function HomePage(props: { waitlist?: boolean; joined?: string | null; publicUrl?: string; videoUploadCap?: number; legal?: boolean } = {}) {
  const waitlist = props.waitlist ?? false;
  const host = (props.publicUrl ?? "https://your-laurels.example").replace(/^https?:\/\//, "");
  return (
    <Layout
      title="Laurels: open-source testimonial wall"
      description="Collect testimonials with one link and show them on your site with one line of code. Open source, free forever, unlimited testimonials, your data."
      extraCss={HOME_CSS}
      url={props.publicUrl && `${props.publicUrl}/`}
      image={props.publicUrl && `${props.publicUrl}/assets/share.png`}
      imageAlt="Laurels: show off your laurels. An open-source testimonial wall."
    >
      <header class="nav">
        <Brand />
        <nav aria-label="Main">
          <a class="plain" href="#features">Features</a>
          <a class="plain" href="#compare">Compare</a>
          <a class="plain" href="#selfhost">Open source</a>
          <a class="btn ghost-light" href={REPO_URL} rel="noopener">{raw(iconSvg("star", { size: "16px" }))}Star</a>
          {waitlist ? <a class="btn light" href="#waitlist">Join the waitlist</a> : <a class="btn light" href="/app/">Sign in</a>}
        </nav>
      </header>

      <main>
        <section class="hero dark" id="waitlist" aria-labelledby="hero-title">
          <div class="hero-in">
            <span class="pill glass">
              <span class="dot" aria-hidden="true"></span>
              {waitlist ? "Opening soon · open source · free forever" : "Open source · free forever · unlimited testimonials"}
            </span>
            <h1 id="hero-title">
              <Words text="Show off" start={0.2} />
              <br />
              <Words text="your" start={0.38} />
              <span class="word quote" style="animation-delay:.5s">laurels.</span>
            </h1>
            <p class="lead">Collect testimonials with one link, keep the best, and put them on your site with one line of code. Your customers' words, never behind a paywall.</p>
            {waitlist ? (
              <>
                <WaitlistForm id="email-top" joined={props.joined} />
                <span class="note">
                  {raw(`<svg viewBox="0 0 70 40" aria-hidden="true"><path d="M66 6C50 2 30 6 22 18 16 27 14 31 8 33m0 0 9 3m-9-3 3-9" fill="none" stroke-width="1.6" stroke-linecap="round"/></svg>`)}
                  one email when it's your turn, that's all
                </span>
              </>
            ) : (
              <div class="ctas">
                <a class="btn big coral" href="/app/?signup">Create your free wall</a>
              </div>
            )}
            <div class="flow" data-flow="" role="img" aria-label="Kind words from emails, social posts, reviews and videos all landing on one wall">
              <div class="flow-src">
                {FLOW_SOURCES.map((f) => (
                  <span class="chip">{raw(iconSvg(f.icon, { size: "16px" }))}{f.label}</span>
                ))}
              </div>
              <div class="flow-wall">
                <div class="flow-wall-head"><span>Your wall</span><span class="flow-count" aria-hidden="true"></span></div>
                <div class="slots">
                  {Array.from({ length: 9 }, () => (
                    <span class="slot"><i></i><i></i></span>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <span class="scroll-cue" aria-hidden="true">Scroll</span>
        </section>

        <section class="deck dark" aria-labelledby="deck-title">
          <div class="deck-sticky">
            <div class="deck-head">
              <h2 class="deck-line" id="deck-title">Kind words get <span class="quote">lost</span> everywhere.</h2>
              <h2 class="deck-line" aria-hidden="true">Laurels puts them on <span class="quote">one wall.</span></h2>
            </div>
            <p class="deck-label">Example wall · your customers' words go here</p>
            <div class="deck-stage">
              <div class="deck-grid">
                {EXAMPLES.map((c) => (
                  <ExampleCard {...c} />
                ))}
              </div>
            </div>
          </div>
        </section>

        <section class="split" id="embed">
          <div data-reveal="">
            <p class="eyebrow">One snippet</p>
            <h2>Paste it once. It keeps itself up to date.</h2>
            <p>Copy the snippet into Webflow, WordPress, Framer, Shopify or plain HTML. Every testimonial you approve shows up on your site, with no redeploy.</p>
          </div>
          <div class="embed-demo" data-embed="" data-reveal="">
            <div class="embed-code" aria-label="The embed snippet">
              <span class="c">&lt;!-- your site --&gt;</span>
              <br />
              <span class="typed" data-text={`<div data-laurels-wall="acme"></div>\n<script src="https://${host}/widget.js" async></script>`}>
                {`<div data-laurels-wall="acme"></div>`}
                <br />
                {`<script src="https://${host}/widget.js" async></script>`}
              </span>
              <span class="caret" aria-hidden="true"></span>
            </div>
            <div class="browser" aria-hidden="true">
              <div class="browser-bar"><i></i><i></i><i></i></div>
              <div class="browser-body">
                <span class="ln short"></span>
                <span class="ln"></span>
                <div class="mini-wall">
                  {Array.from({ length: 6 }, () => (
                    <b></b>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="section" id="features">
          <div class="section-head" data-reveal="">
            <p class="eyebrow">Everything included</p>
            <h2>Everything between “they loved it” and your homepage.</h2>
          </div>
          <div class="bento">
            {FEATURES.map((f, i) => (
              <div class={`tile${f.wide ? " wide" : ""}`} data-reveal="" style={`--i:${i % 4}`}>
                <span class="ic">{raw(iconSvg(f.icon))}</span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section class="vs" id="compare" aria-labelledby="compare-title">
          <div class="vs-in">
            <div class="section-head" data-reveal="">
              <p class="eyebrow">Laurels vs Senja</p>
              <h2 id="compare-title">Everything Senja charges for, free.</h2>
              <p class="lead">Senja is a good product with a paywall in front of most of it. Here's the honest side by side, including where Senja is ahead.</p>
            </div>
            <div class="vs-prices" data-reveal="">
              <div class="vs-price us">
                <span class="vs-plan">Laurels</span>
                <span class="vs-amount">$0</span>
                <span class="vs-per">forever, every feature</span>
              </div>
              <div class="vs-price">
                <span class="vs-plan">Senja Starter</span>
                <span class="vs-amount">$29<small>/month</small></span>
                <span class="vs-per">$348 a year · 3 forms, 1 project</span>
              </div>
              <div class="vs-price">
                <span class="vs-plan">Senja Pro</span>
                <span class="vs-amount">$59<small>/month</small></span>
                <span class="vs-per">$708 a year · 5 projects, 5 seats</span>
              </div>
            </div>
            <div class="vs-table-wrap" data-reveal="" tabindex={0} role="region" aria-label="Laurels and Senja, feature by feature">
              <table class="vs-table">
                <caption class="sr-only">Laurels compared with Senja's Free, Starter and Pro plans</caption>
                <thead>
                  <tr>
                    <th scope="col"><span class="sr-only">Feature</span></th>
                    <th scope="col" class="us">Laurels<small>Free</small></th>
                    <th scope="col">Senja Free<small>$0</small></th>
                    <th scope="col">Senja Starter<small>$29/month</small></th>
                    <th scope="col">Senja Pro<small>$59/month</small></th>
                  </tr>
                </thead>
                {compareGroups(props.videoUploadCap ?? 0).map((g) => (
                  <tbody>
                    <tr class="vs-group"><th scope="rowgroup" colspan={5}>{g.title}</th></tr>
                    {g.rows.map((r) => (
                      <tr>
                        <th scope="row">{r.label}{r.hint && <small>{r.hint}</small>}</th>
                        {r.cells.map((c, i) => (
                          <td class={`${i === 0 ? "us " : ""}${c.y === true ? "yes" : c.y === false ? "no" : ""}`}>
                            {c.y === true ? raw(iconSvg("check", { size: "16px" })) : c.y === false ? raw(iconSvg("close", { size: "14px" })) : null}
                            {c.y !== undefined && <span class="sr-only">{c.y ? "Yes" : "No"}{c.t && ": "}</span>}
                            {c.t === "—" ? <><span aria-hidden="true">—</span><span class="sr-only">Doesn't apply</span></> : <span>{c.t}</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
            <p class="vs-note">
              Senja's plans and limits from <a href="https://senja.io/pricing" rel="noopener nofollow">senja.io/pricing</a> and its help pages, checked 1 January 2027. Prices in US dollars. Senja is a trademark of its owner; Laurels isn't affiliated with it.
            </p>
          </div>
        </section>

        <section class="split" id="selfhost">
          <div data-reveal="">
            <p class="eyebrow">Open source</p>
            <h2>Your server. Your wall.</h2>
            <p>Run Laurels on any machine with Docker, or on Cloudflare's free tier. Bring your own storage and email, and pay nobody.</p>
            <a class="arrow-link" href={`${REPO_URL}#readme`} rel="noopener">Read the self-hosting guide{raw(iconSvg("arrowRight", { size: "18px" }))}</a>
          </div>
          <pre class="term" data-type="" tabindex={0} role="region" aria-label="Commands to run Laurels yourself">{raw(`<span class="c"># then open http://localhost:3000</span>
git clone ${REPO_URL}
cd laurels &amp;&amp; docker compose up -d`)}</pre>
        </section>

        <section class="final" aria-labelledby="final-title">
          <div class="final-in" data-reveal="">
            <h2 id="final-title">
              Your customers already said it.
              <br />
              Let the world <span class="quote">hear it.</span>
            </h2>
            {waitlist ? <WaitlistForm id="email-bottom" joined={props.joined} cta="Save my spot" /> : <a class="btn big coral" href="/app/?signup">Create your free wall</a>}
          </div>
        </section>
      </main>

      <footer class="footer">
        <div class="footer-in">
          <span>Laurels · open source under AGPL-3.0</span>
          <nav aria-label="Footer">
            <a href={REPO_URL} rel="noopener">GitHub</a>
            {!waitlist && <a href="/app/">Dashboard</a>}
            {props.legal && <a href="/privacy">Privacy</a>}
            {props.legal && <a href="/terms">Terms</a>}
          </nav>
        </div>
      </footer>
      <script type="module" src="/assets/landing/home.js"></script>
    </Layout>
  );
}
