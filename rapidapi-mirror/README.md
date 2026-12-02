# RapidAPI mirror (optional, phase 2)

Same audit logic, exposed as a single HTTP endpoint on a free Cloudflare Worker, listed on RapidAPI for dual income. Build only after the Apify listing is live and stable.

## Endpoint spec

```
POST /v1/audit
Content-Type: application/json

{ "domains": ["example.com"], "includeLlmsDraft": true }
```

Response: `{ "results": [ <same row shape as the Actor dataset> ] }`
Errors: `400` invalid input, `429` rate limited, `502` upstream fetch failure for every domain.

## Porting notes

- `src/audit.js` is dependency-free; the only Node-specific parts are `node:dns`/`node:net` SSRF checks. On Workers, keep the hostname/IP-literal blocks and rely on Cloudflare's fetch protections for DNS-level checks; re-validate every redirect target the same way.
- Cap domains per request at 20 on the free tier to stay inside Worker CPU limits.
- RapidAPI plans (free tier is mandatory for discovery): Free 50 req/month · Basic $5 / 1,000 · Pro $15 / 10,000. Verify current RapidAPI provider terms/fees in the dashboard before listing.
- Never accept API keys, passwords or personal data in the request body — domains only.
