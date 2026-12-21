import { raw } from "hono/html";
import type { Child } from "hono/jsx";

export const BASE_CSS = `
:root{--accent:#b7791f;--bg:#faf8f4;--card:#fff;--text:#1f2328;--muted:#656d76;--border:#e6e3dc;--danger:#b42318}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text);line-height:1.5}
a{color:var(--accent)}
.page{max-width:1100px;margin:0 auto;padding:40px 20px 64px}
.narrow{max-width:560px}
h1{font-size:clamp(1.6rem,3vw,2.2rem);line-height:1.2;margin:0 0 8px}
.lead{color:var(--muted);margin:0 0 28px}
.card{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:24px}
label{display:block;font-weight:600;margin:0 0 6px}
.hint{font-weight:400;color:var(--muted);font-size:.875rem}
.field{margin:0 0 18px}
input[type=text],input[type=email],input[type=url],textarea{width:100%;font:inherit;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:#fff;color:var(--text)}
input:focus,textarea:focus{outline:2px solid var(--accent);outline-offset:1px;border-color:transparent}
textarea{min-height:140px;resize:vertical}
.row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media (max-width:520px){.row{grid-template-columns:1fr}}
.btn{display:inline-block;font:inherit;font-weight:600;padding:11px 20px;border-radius:10px;border:0;background:var(--accent);color:#fff;cursor:pointer;text-decoration:none}
.btn:hover{filter:brightness(1.05)}
.error{color:var(--danger);font-size:.875rem;margin-top:4px}
.alert{background:#fef3f2;border:1px solid #fecdca;color:var(--danger);padding:10px 14px;border-radius:10px;margin:0 0 18px}
.stars{display:inline-flex;flex-direction:row-reverse;gap:4px}
.stars input{position:absolute;opacity:0;pointer-events:none}
.stars label{font-size:28px;color:var(--border);cursor:pointer;margin:0;font-weight:400}
.stars input:checked~label,.stars label:hover,.stars label:hover~label{color:var(--accent)}
.stars input:focus-visible+label{outline:2px solid var(--accent);border-radius:4px}
.check{display:flex;gap:10px;align-items:flex-start;font-weight:400}
.check input{margin-top:4px}
.hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
[hidden]{display:none!important}
.recorder video{width:100%;aspect-ratio:16/9;background:#000;border-radius:10px;margin-bottom:8px}
.rec-controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.btn.secondary{background:#fff;color:var(--text);border:1px solid var(--border)}
.btn:disabled{opacity:.6;cursor:default}
.rec-live{color:var(--danger);font-weight:600}
.top{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:28px}
.foot{margin-top:40px;color:var(--muted);font-size:.85rem;text-align:center}
.foot a{color:inherit}
`;

export function Layout(props: {
  title: string;
  description?: string;
  url?: string;
  accent?: string;
  extraCss?: string;
  bodyStyle?: string;
  noindex?: boolean;
  children: Child;
}) {
  const accent = props.accent && /^#[0-9a-fA-F]{6}$/.test(props.accent) ? props.accent : undefined;
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title}</title>
        <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E🌿%3C/text%3E%3C/svg%3E" />
        {props.description && <meta name="description" content={props.description} />}
        {props.noindex && <meta name="robots" content="noindex" />}
        <meta property="og:title" content={props.title} />
        {props.description && <meta property="og:description" content={props.description} />}
        {props.url && <meta property="og:url" content={props.url} />}
        {props.url && <link rel="canonical" href={props.url} />}
        <style>{raw(BASE_CSS + (accent ? `:root{--accent:${accent}}` : "") + (props.extraCss ?? ""))}</style>
      </head>
      <body style={props.bodyStyle}>{props.children}</body>
    </html>
  );
}
