# Use Laurels from your AI app (MCP)

Laurels has an [MCP](https://modelcontextprotocol.io) server, so Claude, ChatGPT, Cursor and other AI apps can work with your testimonials. For example:

- "Find three short quotes about setup speed for the pricing page."
- "What's waiting for review in Acme? Approve the five-star ones and tag them launch."
- "Add this email from Lena as a testimonial." (paste the email)
- "How many people opened the form this month, and how many answered?"

It runs on your AI app's own plan, so it costs Laurels nothing and has no usage limits from us.

## Connect

The server address is your Laurels address plus `/mcp`, for example `https://laurels.dev/mcp`. Sign in with a personal API key: make one in the dashboard under **Account → API keys**. The same page shows these snippets with your address and new key filled in.

**Claude Code**

```bash
claude mcp add --transport http laurels https://laurels.dev/mcp --header "Authorization: Bearer YOUR_API_KEY"
```

**Cursor, Windsurf and most other apps** (their MCP settings file):

```json
{
  "mcpServers": {
    "laurels": {
      "url": "https://laurels.dev/mcp",
      "headers": { "Authorization": "Bearer YOUR_API_KEY" }
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`):

```json
{
  "servers": {
    "laurels": {
      "type": "http",
      "url": "https://laurels.dev/mcp",
      "headers": { "Authorization": "Bearer YOUR_API_KEY" }
    }
  }
}
```

## Tools

| Tool | What it does | Needs |
|---|---|---|
| `list_projects` | Your projects, your role in each, counts and public links | any role |
| `list_testimonials` | Testimonials in a project, with filters: status, search, tag, lowest rating | any role |
| `get_testimonial` | One testimonial in full, with its own page and embed code once approved | any role |
| `update_testimonial` | Approve or hide, favourite, tags, highlighted words | editor |
| `add_testimonial` | Add praise from elsewhere to the inbox (waits for review unless you say approve) | editor |
| `get_numbers` | Form visits, responses, response rate and views, for 7, 30 or 90 days | any role |

There's no delete tool: deleting stays in the dashboard.

## Privacy and rules

- **Email addresses are never sent to your AI app.**
- It can only do what your role allows in each project ([team roles](../../README.md)), the same as the dashboard.
- The server tells your AI app to keep anonymous testimonials anonymous, to say "Got a thank-you reward" next to rewarded ones, and never to quote private feedback publicly. Check what it writes before you publish it.
- Testimonials added through MCP show as "via an AI app" in the inbox. Only add words people actually wrote, with their permission.
- A key can do everything you can, so keep it private. Revoke it under **Account → API keys** and the AI app loses access right away.

## For developers

The endpoint speaks the MCP 2026-07-28 protocol (stateless Streamable HTTP, `POST /mcp`) and still answers 2025-era clients. It's built with the official TypeScript SDK and each tool calls the same REST API the dashboard uses. Code: [`apps/web/src/mcp.ts`](../../apps/web/src/mcp.ts).
