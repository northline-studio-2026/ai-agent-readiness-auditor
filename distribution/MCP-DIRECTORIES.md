# MCP & developer directory submissions

Replace `<your-username>` and the Store URL after publishing. Submit only where the directory accepts hosted/remote MCP endpoints or Apify Actors; follow each directory's current contribution rules.

## One-line listing

AI Agent Readiness Auditor — audit any public website for llms.txt validity, AI-crawler robots.txt rules (GPTBot, ClaudeBot, PerplexityBot…), sitemap, JSON-LD and agent discovery endpoints. Returns 0–100 scores, a coded fix list and a generated llms.txt draft. Pay per audited domain ($0.005), failed domains free.

## MCP endpoint

```
https://mcp.apify.com?tools=<your-username>/ai-agent-readiness-auditor
```

Client config:

```json
{
  "mcpServers": {
    "apify": {
      "url": "https://mcp.apify.com?tools=<your-username>/ai-agent-readiness-auditor"
    }
  }
}
```

## Glama / Smithery submission copy

- **Name:** AI Agent Readiness Auditor
- **Category:** SEO / Web audit / Developer tools
- **Description:** Checks whether AI search engines and AI agents can read, cite and call a website: /llms.txt validity (incl. soft-404 detection), per-bot robots.txt rules for 9 AI crawlers, sitemap, JSON-LD types, agent-card/MCP/OpenAPI discovery, security headers. Structured JSON scores + issues with fixes. Bulk: up to 100 domains per run.
- **Transport:** Streamable HTTP via Apify's hosted MCP server (OAuth).
- **Pricing:** Pay per event, $0.005 per successfully audited domain; failures free.

## Awesome-MCP list PR entry (adapt to the list's format)

```markdown
- [AI Agent Readiness Auditor](https://apify.com/<your-username>/ai-agent-readiness-auditor) — Audit websites for llms.txt, AI-crawler robots rules, sitemap, JSON-LD and agent discovery via Apify MCP. Scores + fix list as structured JSON.
```

PR description: "Adds a hosted MCP-callable website audit tool (Apify Actor). Public pages only, SSRF-hardened, pay-per-use with free failures. No local install; connects through Apify's hosted MCP endpoint."
