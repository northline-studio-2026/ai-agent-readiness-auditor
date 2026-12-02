# Launch posts (publish only after the Store listing is live)

Replace `<your-username>` everywhere. One post per platform, spaced days apart. Answer comments with specifics, never copy-paste the same reply.

---

## 1) Dev.to — technical write-up

**Title:** Your site might be invisible to ChatGPT and Claude. Here's the 60-second check.

Classic SEO checks meta tags. AI search checks different things, and most sites fail at least one silently:

1. **`/llms.txt`** — missing entirely, or worse: your SPA returns HTTP 200 with the homepage HTML for it (a soft-404 that looks "fine" in a browser).
2. **robots.txt AI-bot rules** — a legacy wildcard `Disallow: /`, or a CDN template, quietly blocks GPTBot/ClaudeBot/PerplexityBot. Per-bot rules override wildcards, so you have to parse precedence properly.
3. **JSON-LD entity data** — without Organization/Product schema, models guess what you sell.
4. **Agent discovery** — no agent-card, MCP card or OpenAPI spec means agents can't call you even if they find you.

I packaged a deterministic, HTTP-only auditor for exactly this (no headless Chrome, no LLM calls): it returns 0–100 scores, a coded issues array with a concrete fix per issue, and a generated llms.txt draft when yours is missing. Bulk-friendly for agency lead lists, callable from n8n/Make or from Claude/Cursor through Apify's MCP server.

It's on Apify Store at $0.005 per successfully audited domain (failures are free): https://apify.com/<your-username>/ai-agent-readiness-auditor

Happy to run it against your domain in the comments and walk through the output.

---

## 2) Hashnode — builder story

**Title:** I built a pay-per-use AI-readiness auditor instead of another scraper

Most marketplace tools scrape social platforms and break every month. I wanted the opposite: a boring, compliant, HTTP-only utility that solves a recurring workflow problem.

The problem: agencies now sell "AI search visibility" audits, but checking llms.txt, AI-crawler robots rules, sitemaps and JSON-LD across 100 prospect sites by hand is miserable.

The build: one Node.js Actor, zero dependencies beyond the Apify SDK, SSRF-hardened (private/localhost/metadata targets rejected, redirects re-validated, response sizes capped), 256 MB memory, charge only on success via pay-per-event.

The output is designed for machines: scores, coded issues with fixes, and a ready llms.txt draft — so it drops straight into n8n lead-gen workflows or an MCP-connected agent.

Live here: https://apify.com/<your-username>/ai-agent-readiness-auditor — feedback on the scoring weights welcome.

---

## 3) Reddit (r/n8n or r/automation — check self-promo rules first)

**Title:** Free workflow: audit prospect sites for AI-search readiness (llms.txt, GPTBot blocks) before outreach

Sharing a pattern that's working for agency outreach: before emailing a prospect, check whether AI search can even read their site. The usual findings — missing llms.txt, robots.txt blocking GPTBot/ClaudeBot, no sitemap, no JSON-LD — make a concrete, non-generic opener ("your site currently blocks ClaudeBot and has no llms.txt").

Workflow: domain list → HTTP request to an audit Actor on Apify (run-sync endpoint, returns JSON rows) → filter overallScore < 70 → build a summary with the top 3 issues. Importable n8n JSON is in the repo linked from the Actor page.

Actor: https://apify.com/<your-username>/ai-agent-readiness-auditor ($0.005/domain, failed domains free — full disclosure, I built it).

What other pre-outreach checks are you running?
