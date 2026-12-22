/**
 * Site builders the dashboard has short steps for, each with a full guide in docs/embed/.
 * "script" is the snippet (a div and widget.js), "iframe" is iframe code around the embed link,
 * and "link" is the embed link itself, for builders that take a web address.
 */
export type EmbedCodeKind = "script" | "iframe" | "link";

export interface SiteBuilder {
  id: string;
  name: string;
  code: EmbedCodeKind;
  /** Where the code goes, in a few short steps. */
  steps: string[];
  /** The plan needed, when there is one. */
  plan?: string;
  /** Also offer the iframe code, for builders where scripts may not run. */
  iframeFallback?: boolean;
  /** The full guide's file name in docs/embed/. */
  guide: string;
}

/** Where the full guides live. */
export const GUIDES_URL = "https://github.com/sudipta57/laurels/blob/main/docs/embed/";

export const SITE_BUILDERS: SiteBuilder[] = [
  { id: "html", name: "Any website (HTML)", code: "script", guide: "html.md", steps: ["Paste the code where the wall should appear."] },
  {
    id: "wix",
    name: "Wix",
    code: "link",
    guide: "wix.md",
    steps: ["Add Elements → Embed Code → Embed a site, and paste the link.", "Drag the box taller, and again in the mobile view.", "Publish."],
  },
  {
    id: "squarespace",
    name: "Squarespace",
    code: "script",
    plan: "the Core plan or higher",
    guide: "squarespace.md",
    steps: ["Edit the page → Add block → Code.", "Set Mode to HTML, paste, and leave Display Source off.", "Scripts don't run while you edit: check the live page in a private window."],
  },
  {
    id: "shopify",
    name: "Shopify",
    code: "script",
    guide: "shopify.md",
    steps: ["Online Store → Themes → Customize.", "Add section → Custom Liquid (or Add block → Custom liquid), and paste.", "Save."],
  },
  {
    id: "webflow",
    name: "Webflow",
    code: "script",
    guide: "webflow.md",
    steps: ["Add panel → Code Embed, paste, and Save & Close.", "Publish: the Designer shows a placeholder."],
  },
  {
    id: "framer",
    name: "Framer",
    code: "script",
    guide: "framer.md",
    steps: ["Insert → Embed, switch it to HTML, and paste.", "Width Fill, height Fit content, then publish."],
  },
  {
    id: "wordpress",
    name: "WordPress",
    code: "script",
    guide: "wordpress.md",
    steps: ["Add a Custom HTML block and paste.", "Or, with the Laurels plugin, use the shortcode instead."],
  },
  {
    id: "elementor",
    name: "Elementor",
    code: "script",
    guide: "elementor.md",
    steps: ["Drag the HTML widget onto the page and paste.", "Publish, then check with Preview."],
  },
  {
    id: "carrd",
    name: "Carrd",
    code: "script",
    plan: "Pro Standard or higher",
    guide: "carrd.md",
    steps: ["Add Element → Embed.", "Type: Code, Style: Inline, and paste.", "Publish: the builder shows nothing."],
  },
  {
    id: "bubble",
    name: "Bubble",
    code: "script",
    guide: "bubble.md",
    steps: ["Add an HTML element and paste.", "Leave Display as iframe off; let the height fit its content.", "Check in Preview: scripts don't run in the editor."],
  },
  {
    id: "kajabi",
    name: "Kajabi",
    code: "script",
    guide: "kajabi.md",
    steps: ["In the page editor, open a section → Add block → Custom Code.", "Paste into Code, save and publish."],
  },
  {
    id: "ghost",
    name: "Ghost",
    code: "script",
    guide: "ghost.md",
    steps: ["Type /html on a new line and paste into the HTML card.", "Keep the card out of emails: newsletters can't run scripts."],
  },
  {
    id: "notion",
    name: "Notion",
    code: "link",
    guide: "notion.md",
    steps: ["Type /embed, choose Embed, and paste the link.", "Drag the bottom edge to give it room."],
  },
  {
    id: "google-sites",
    name: "Google Sites",
    code: "script",
    guide: "google-sites.md",
    steps: ["Insert → Embed → Embed code, paste, Next, Insert.", "Drag the box taller, then publish."],
  },
  {
    id: "hostinger",
    name: "Hostinger",
    code: "script",
    guide: "hostinger.md",
    steps: ["Add elements → Embed code, then Enter code and paste.", "Resize it, then Update website."],
  },
  {
    id: "godaddy",
    name: "GoDaddy",
    code: "script",
    guide: "godaddy.md",
    steps: ["Add section → HTML, and paste into Custom Code.", "Set a height in pixels, then publish."],
  },
  {
    id: "systeme-io",
    name: "systeme.io",
    code: "script",
    guide: "systeme-io.md",
    steps: ["Drag the Raw HTML element onto the page.", "Edit code, paste, Save; check the live page (not Preview)."],
  },
  {
    id: "hubspot",
    name: "HubSpot",
    code: "iframe",
    guide: "hubspot.md",
    steps: ["Click a rich text module → Insert → Embed, and paste.", "Set the height, then publish."],
  },
  {
    id: "teachable",
    name: "Teachable",
    code: "script",
    iframeFallback: true,
    guide: "teachable.md",
    steps: ["Add a Custom HTML block (new schools ask Teachable Support to turn it on) and paste.", "Update, then Preview."],
  },
];

/** The embed link in an iframe, for builders that take iframe code but not scripts. */
export function iframeCode(src: string, height = 600): string {
  return `<iframe src="${src}" title="Testimonials" loading="lazy" style="width:100%;height:${height}px;border:0"></iframe>`;
}
