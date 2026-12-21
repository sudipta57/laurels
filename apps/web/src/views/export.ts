import { escapeHtml } from "@laurels/shared";

/** A self-contained HTML file: paste the wall into any site, no script needed. */
export function standaloneWallDocument(name: string, wallHtml: string, css: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>What people say about ${escapeHtml(name)}</title>
<style>body{margin:0;padding:24px;background:#faf8f4}${css}</style>
</head>
<body>
<!-- Laurels wall: copy everything inside <body> and the <style> block into your site. -->
${wallHtml}
</body>
</html>
`;
}
