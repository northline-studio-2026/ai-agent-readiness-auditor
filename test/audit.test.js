import assert from 'node:assert/strict';
import test from 'node:test';
import {
  auditDomain, botBlocked, buildLlmsDraft, isPrivateIp,
  parseHtml, parseRobots, validateLlmsTxt,
} from '../src/audit.js';

test('private IPs are rejected, public IPs pass', () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '172.16.0.1', '169.254.169.254', '::1', 'fd00::1']) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  assert.equal(isPrivateIp('93.184.216.34'), false);
});

test('robots: specific bot rule beats wildcard, Allow wins ties', () => {
  const robots = parseRobots(`
User-agent: *
Disallow: /

User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Disallow: /

Sitemap: https://example.com/sitemap.xml
`);
  assert.equal(botBlocked(robots, 'GPTBot'), false);
  assert.equal(botBlocked(robots, 'ClaudeBot'), true);
  assert.equal(botBlocked(robots, 'PerplexityBot'), true); // wildcard
  assert.deepEqual(robots.sitemaps, ['https://example.com/sitemap.xml']);
});

test('llms.txt validation catches soft-404 HTML', () => {
  assert.equal(validateLlmsTxt('<html><body>home</body></html>', 'text/html').exists, false);
  const good = validateLlmsTxt('# Acme\n\n> Widgets for teams.\n\n## Docs\n\n- [Guide](https://example.com/guide)\n');
  assert.equal(good.valid, true);
  assert.equal(good.linkCount, 1);
});

test('HTML parsing extracts metadata and JSON-LD types', () => {
  const page = parseHtml(`<html lang="en"><head><title>Acme</title>
    <meta name="description" content="Widgets">
    <link rel="canonical" href="https://example.com/">
    <script type="application/ld+json">{"@type":"Organization","name":"Acme"}</script>
    </head><body><h1>Hi</h1><a href="/pricing">Pricing</a></body></html>`);
  assert.equal(page.title, 'Acme');
  assert.deepEqual(page.jsonLdTypes, ['Organization']);
  assert.equal(page.h1Count, 1);
});

test('llms draft is generated from homepage data', () => {
  const draft = buildLlmsDraft({
    title: 'Acme', description: 'Widgets.', origin: 'https://example.com',
    links: [{ href: '/pricing', label: 'Pricing' }],
  });
  assert.match(draft, /^# Acme/);
  assert.match(draft, /\[Pricing\]\(https:\/\/example\.com\/pricing\)/);
});

function mockFetch(routes) {
  return async (url) => {
    const path = new URL(url).pathname;
    const route = routes[path];
    if (!route) return new Response('not found', { status: 404 });
    return new Response(route.body, { status: route.status || 200, headers: route.headers || {} });
  };
}

test('full audit: good site scores high, charges-ready result', async () => {
  const fetchImpl = mockFetch({
    '/': {
      body: `<html lang="en"><head><title>Acme</title><meta name="description" content="Widgets">
        <link rel="canonical" href="https://good.example/">
        <meta property="og:title" content="Acme"><meta property="og:image" content="https://good.example/og.png">
        <script type="application/ld+json">{"@type":"Organization"}</script></head>
        <body><h1>Acme</h1></body></html>`,
      headers: {
        'strict-transport-security': 'max-age=31536000',
        'content-security-policy': "default-src 'self'",
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
      },
    },
    '/robots.txt': { body: 'User-agent: *\nAllow: /\nSitemap: https://good.example/sitemap.xml\n' },
    '/llms.txt': { body: '# Acme\n\n> Widgets.\n\n## Pages\n\n- [Home](https://good.example/)\n' },
    '/sitemap.xml': { body: '<?xml version="1.0"?><urlset><url><loc>https://good.example/</loc></url></urlset>' },
    '/.well-known/agent-card.json': { body: '{"name":"Acme"}' },
  });
  const result = await auditDomain('good.example', { fetchImpl, skipDnsCheck: true });
  assert.equal(result.ok, true);
  assert.ok(result.overallScore >= 90, `score ${result.overallScore}`);
  assert.deepEqual(result.robotsTxt.blockedAiBots, []);
  assert.equal(result.llmsTxt.valid, true);
  assert.equal(result.llmsTxtDraft, null);
});

test('full audit: blocked bots + missing llms.txt produce issues and a draft', async () => {
  const fetchImpl = mockFetch({
    '/': { body: '<html><head><title>Bad</title></head><body><h1>Bad</h1><a href="/about">About</a></body></html>' },
    '/robots.txt': { body: 'User-agent: GPTBot\nDisallow: /\n' },
  });
  const result = await auditDomain('bad.example', { fetchImpl, skipDnsCheck: true });
  assert.equal(result.ok, true);
  assert.deepEqual(result.robotsTxt.blockedAiBots, ['GPTBot']);
  assert.ok(result.issues.some((i) => i.code === 'missing_llms_txt'));
  assert.match(result.llmsTxtDraft, /# Bad/);
});

test('invalid and unreachable inputs fail cleanly without throwing', async () => {
  assert.equal((await auditDomain('', {})).ok, false);
  const down = await auditDomain('down.example', {
    fetchImpl: async () => { throw new Error('network down'); },
    skipDnsCheck: true,
  });
  assert.equal(down.ok, false);
  assert.match(down.error, /network down/);
});

test('SSRF: localhost target is blocked before any fetch', async () => {
  let fetched = false;
  const result = await auditDomain('http://127.0.0.1/admin', {
    fetchImpl: async () => { fetched = true; return new Response('x'); },
    skipDnsCheck: true,
  });
  assert.equal(result.ok, false);
  assert.equal(fetched, false);
});
