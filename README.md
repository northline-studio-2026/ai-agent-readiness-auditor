# AI Agent Readiness Auditor — llms.txt, AI Bots, Sitemap & JSON-LD

**Find out in seconds whether ChatGPT, Claude, Perplexity and AI agents can actually read, cite and call your website — and get the exact fix list when they can't.**

Built for SEO agencies, growth teams, SaaS marketers and automation builders who audit client or prospect sites in bulk from n8n, Make, or an AI agent (Claude/Cursor via MCP). One lightweight HTTP pass per domain — no browser, no proxies, no waiting.

## What it checks

- **`/llms.txt`** — exists, is valid Markdown (not an HTML soft-404), has an H1, summary and links. If it's missing, you get a **ready-to-publish draft** generated from the homepage.
- **AI-crawler robots.txt matrix** — per-bot verdict for GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-User, PerplexityBot, Google-Extended, CCBot and Bytespider, with correct specific-rule-over-wildcard precedence.
- **Sitemap** — discovered from robots.txt or `/sitemap.xml`, validated, URL count reported.
- **Structured data** — every JSON-LD `@type` on the homepage (Organization, Product, FAQPage, …), invalid blocks flagged.
- **Agent discovery** — `/.well-known/agent-card.json`, MCP server card, and `/openapi.json`.
- **SEO basics + security headers** — title, meta description, canonical, H1, Open Graph, HTTPS/HSTS/CSP and friends.

Every domain returns **0–100 scores** (overall, SEO, AI discovery, structured data, security) plus a coded `issues[]` array with severity and a concrete fix for each issue — ready to drop into a client report, a CRM field, or an LLM prompt.

## Input

Click **Start** to run the pre-filled test (`example.com`), or pass up to 100 domains per run:

```json
{
  "domains": ["example.com", "https://www.wikipedia.org"],
  "includeLlmsDraft": true,
  "checkAgentDiscovery": true,
  "timeoutSeconds": 8
}
```

| Field | Type | Default | Notes |
|---|---|---|---|
| `domains` | array | `["example.com"]` | Bare domains or full URLs, max 100 |
| `includeLlmsDraft` | boolean | `true` | Generate an llms.txt draft when missing |
| `checkAgentDiscovery` | boolean | `true` | Probe agent-card / MCP card / OpenAPI |
| `timeoutSeconds` | integer | `8` | Per-request timeout (3–30) |

## Output (one row per domain)

```json
{
  "domain": "example.com",
  "ok": true,
  "overallScore": 42,
  "scores": { "seo": 55, "aiDiscovery": 25, "structuredData": 0, "security": 60 },
  "llmsTxt": { "exists": false, "valid": false, "linkCount": 0, "issues": ["missing"] },
  "robotsTxt": { "exists": true, "blockedAiBots": ["GPTBot", "ClaudeBot"], "sitemaps": [] },
  "sitemap": { "exists": false, "url": null, "urlCount": 0 },
  "jsonLdTypes": [],
  "issues": [
    { "code": "missing_llms_txt", "severity": "high",
      "message": "No valid /llms.txt found.",
      "fix": "Publish an llms.txt file (a draft is included in this result)." }
  ],
  "llmsTxtDraft": "# Example Domain\n\n> …\n\n## Pages\n\n- [Home](https://example.com/)\n"
}
```

Unreachable or invalid domains return `ok: false` with a human-readable `error` — and are **never charged**.

## Pricing

Pay per event. No subscription, no rental.

| Event | Price | When |
|---|---|---|
| `domain-audited` | **$0.005** | Once per successfully audited domain |

Cost examples: 10 domains = $0.05 · 100 domains = $0.50 · 1,000 domains = $5. Failed domains are free. Apify's standard Actor-start event (about $0.05 per 1,000 starts) also applies per run, not per domain. Apify's free monthly credit covers hundreds of test audits.

## Use it from an AI agent (MCP)

This Actor is callable through Apify's hosted MCP server. Add it to Claude Desktop, Cursor, or any MCP client:

```json
{
  "mcpServers": {
    "apify": {
      "url": "https://mcp.apify.com?tools=<your-username>/ai-agent-readiness-auditor"
    }
  }
}
```

Then ask: *"Audit example.com and wikipedia.org for AI agent readiness and summarize the fixes."* The agent reads the input schema, runs the Actor, and gets the structured scores back. (Replace `<your-username>` with the Actor owner's username from the Store URL. OAuth sign-in is handled by the MCP client; never paste tokens into prompts.)

## Use it from n8n / Make

**n8n:** HTTP Request node → `POST https://api.apify.com/v2/acts/<your-username>~ai-agent-readiness-auditor/run-sync-get-dataset-items`, header `Authorization: Bearer <YOUR_APIFY_TOKEN>`, JSON body = the input above. The response is the dataset rows directly. A ready-to-import example workflow is in `distribution/n8n-workflow.json` in the source repo.

**Make:** HTTP module with the same URL, method, header and JSON body; parse the JSON response into your scenario.

Agency pattern: lead list → audit each domain → filter `overallScore < 70` → send the prospect their top 3 issues as a free AI-search audit.

## FAQ

**Does it crawl the whole site?** No. It fetches the homepage plus a handful of well-known public files (robots.txt, llms.txt, sitemap, discovery endpoints). Fast, polite, and cheap.

**Does it bypass logins or paywalls?** Never. Public pages only. Private/localhost/metadata targets are rejected (SSRF protection), responses are size-capped, and redirects to private addresses are blocked.

**Why is a domain `ok: false`?** It was unreachable, returned an error status, or pointed at a non-public address. You are not charged for it.

**Is the llms.txt draft safe to publish as-is?** It's a starting point built from your real title, description and navigation links. Review the links, then publish it at `/llms.txt`.

**Can I audit competitors or prospects?** Yes — everything checked is publicly accessible. Only audit sites in line with your own legal obligations.

## Support

Found a wrong verdict? Open an issue in the source repository with the domain and the row you received. Fixes ship as new Actor builds; input/output schemas stay backward compatible.
