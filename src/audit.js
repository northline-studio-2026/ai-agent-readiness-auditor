// AI Agent Readiness Auditor — core logic.
// HTTP-only, zero dependencies. Public pages only, SSRF-hardened.
import { lookup } from 'node:dns/promises';
import net from 'node:net';

export const AI_BOTS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot',
  'Claude-User', 'PerplexityBot', 'Google-Extended', 'CCBot', 'Bytespider',
];

const UA = 'AIAgentReadinessAuditor/1.0 (+https://apify.com/store)';

// ---------- SSRF protection ----------
export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 169 && b === 254) // link-local incl. cloud metadata
      || (a === 100 && b >= 64 && b <= 127) // CGNAT
      || a >= 224; // multicast / reserved
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    return v === '::1' || v === '::' || v.startsWith('fe8') || v.startsWith('fe9')
      || v.startsWith('fea') || v.startsWith('feb') || v.startsWith('fc') || v.startsWith('fd')
      || v.startsWith('::ffff:127.') || v.startsWith('::ffff:10.') || v.startsWith('::ffff:192.168.');
  }
  return true; // unparseable -> treat as unsafe
}

export async function assertPublicUrl(url, { skipDnsCheck = false } = {}) {
  const u = new URL(url);
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error(`Blocked non-HTTP URL: ${url}`);
  const host = u.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error(`Blocked local hostname: ${host}`);
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error(`Blocked private IP target: ${host}`);
    return u;
  }
  if (!skipDnsCheck) {
    const records = await lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
      throw new Error(`Blocked host resolving to a private address: ${host}`);
    }
  }
  return u;
}

async function readCapped(res, maxBytes) {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { chunks.push(value.subarray(0, value.byteLength - (total - maxBytes))); break; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function fetchText(url, opts = {}) {
  const {
    timeoutMs = 8000, maxBytes = 512 * 1024, fetchImpl = fetch,
    skipDnsCheck = false, retries = 1,
  } = opts;
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      let current = await assertPublicUrl(url, { skipDnsCheck });
      for (let hop = 0; hop <= 5; hop++) {
        const res = await fetchImpl(current.toString(), {
          redirect: 'manual',
          headers: { 'user-agent': UA, accept: 'text/html,text/plain,application/json,application/xml,*/*' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if ([301, 302, 303, 307, 308].includes(res.status)) {
          const loc = res.headers.get('location');
          if (!loc) return { url: current.toString(), status: res.status, headers: res.headers, text: '' };
          current = await assertPublicUrl(new URL(loc, current).toString(), { skipDnsCheck });
          continue;
        }
        const text = await readCapped(res, maxBytes);
        if (res.status >= 500 && attempt < retries) throw new Error(`HTTP ${res.status}`);
        return { url: current.toString(), status: res.status, headers: res.headers, text };
      }
      throw new Error('Too many redirects');
    } catch (err) {
      lastError = err;
      if (/^Blocked/.test(err.message)) throw err; // never retry a safety block
      if (attempt < retries) await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastError;
}

// ---------- Parsing ----------
const decodeEntities = (s) => (s || '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').trim();

export function parseHtml(html) {
  const get = (re) => { const m = html.match(re); return m ? decodeEntities(m[1]) : null; };
  const meta = (name) => get(new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*content=["']([^"']*)["']`, 'i'))
    || get(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${name}["']`, 'i'));
  const jsonLdTypes = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1].trim());
      const items = Array.isArray(data) ? data : (data['@graph'] || [data]);
      for (const item of items) {
        const t = item && item['@type'];
        if (Array.isArray(t)) jsonLdTypes.push(...t); else if (t) jsonLdTypes.push(t);
      }
    } catch { jsonLdTypes.push('__invalid_json_ld__'); }
  }
  const links = [];
  for (const m of html.matchAll(/<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = decodeEntities(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
    if (label && !m[1].startsWith('mailto:') && !m[1].startsWith('tel:')) links.push({ href: m[1], label });
    if (links.length >= 40) break;
  }
  return {
    title: get(/<title[^>]*>([\s\S]*?)<\/title>/i),
    description: meta('description'),
    canonical: get(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']*)["']/i),
    lang: get(/<html[^>]+lang=["']([^"']*)["']/i),
    viewport: Boolean(meta('viewport')),
    ogTitle: meta('og:title'),
    ogDescription: meta('og:description'),
    ogImage: meta('og:image'),
    twitterCard: meta('twitter:card'),
    h1Count: (html.match(/<h1[\s>]/gi) || []).length,
    jsonLdTypes: [...new Set(jsonLdTypes)],
    links,
  };
}

export function parseRobots(text) {
  const groups = [];
  let current = null;
  const sitemaps = [];
  for (const raw of (text || '').split(/\r?\n/)) {
    const line = raw.split('#')[0].trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'sitemap') sitemaps.push(value);
    else if (key === 'user-agent') {
      if (!current || current.rules.length) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
    } else if ((key === 'allow' || key === 'disallow') && current) {
      current.rules.push({ type: key, path: value });
    }
  }
  return { groups, sitemaps };
}

export function botBlocked(robots, bot) {
  const name = bot.toLowerCase();
  const group = robots.groups.find((g) => g.agents.includes(name))
    || robots.groups.find((g) => g.agents.includes('*'));
  if (!group) return false;
  let best = null;
  for (const rule of group.rules) {
    if (rule.path === '' ) continue;
    if ('/'.startsWith(rule.path) || rule.path === '/') {
      if (!best || rule.path.length > best.path.length
        || (rule.path.length === best.path.length && rule.type === 'allow')) best = rule;
    }
  }
  return best?.type === 'disallow';
}

export function validateLlmsTxt(text, contentType = '') {
  const issues = [];
  if (!text || !text.trim()) return { exists: false, valid: false, issues: ['empty'] };
  if (/^\s*<!doctype html|^\s*<html/i.test(text) || contentType.includes('text/html')) {
    return { exists: false, valid: false, issues: ['soft_404_html'] };
  }
  const hasH1 = /^#\s+\S/m.test(text);
  const hasSummary = /^>\s+\S/m.test(text);
  const linkCount = (text.match(/\[([^\]]+)\]\((https?:[^)]+)\)/g) || []).length;
  if (!hasH1) issues.push('missing_h1');
  if (!hasSummary) issues.push('missing_summary');
  if (linkCount === 0) issues.push('no_links');
  return { exists: true, valid: issues.length === 0, hasH1, hasSummary, linkCount, issues };
}

export function buildLlmsDraft({ title, description, origin, links }) {
  const name = title || new URL(origin).hostname;
  const lines = [`# ${name}`, ''];
  if (description) lines.push(`> ${description}`, '');
  lines.push('## Pages', '');
  const seen = new Set();
  for (const link of links || []) {
    try {
      const abs = new URL(link.href, origin);
      if (abs.origin !== new URL(origin).origin || seen.has(abs.pathname)) continue;
      seen.add(abs.pathname);
      lines.push(`- [${link.label.slice(0, 80)}](${abs.toString()})`);
      if (seen.size >= 15) break;
    } catch { /* skip bad href */ }
  }
  if (seen.size === 0) lines.push(`- [Home](${origin}/)`);
  return lines.join('\n') + '\n';
}

// ---------- Audit ----------
export async function auditDomain(input, opts = {}) {
  const started = Date.now();
  const raw = String(input || '').trim();
  if (!raw) return { input: raw, ok: false, error: 'Empty domain/URL input.' };
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let origin;
  try { origin = new URL(withScheme).origin; } catch {
    return { input: raw, ok: false, error: `Invalid domain/URL: ${raw}` };
  }
  const fetchOpts = { timeoutMs: opts.timeoutMs ?? 8000, fetchImpl: opts.fetchImpl, skipDnsCheck: opts.skipDnsCheck };
  const safe = async (url, extra = {}) => {
    try { return await fetchText(url, { ...fetchOpts, ...extra }); }
    catch (err) { return { url, status: 0, headers: new Headers(), text: '', error: err.message }; }
  };

  const home = await safe(withScheme);
  if (home.status === 0 || home.status >= 400) {
    return {
      input: raw, domain: new URL(origin).hostname, ok: false,
      error: home.error || `Homepage returned HTTP ${home.status}.`,
      httpStatus: home.status, checkedAt: new Date().toISOString(),
    };
  }
  const finalOrigin = new URL(home.url).origin;
  const [robotsRes, llmsRes, agentCard, mcpCard, openApi] = await Promise.all([
    safe(`${finalOrigin}/robots.txt`, { maxBytes: 256 * 1024 }),
    safe(`${finalOrigin}/llms.txt`, { maxBytes: 256 * 1024 }),
    opts.checkAgentDiscovery === false ? Promise.resolve(null) : safe(`${finalOrigin}/.well-known/agent-card.json`, { maxBytes: 64 * 1024, retries: 0 }),
    opts.checkAgentDiscovery === false ? Promise.resolve(null) : safe(`${finalOrigin}/.well-known/mcp/server-card.json`, { maxBytes: 64 * 1024, retries: 0 }),
    opts.checkAgentDiscovery === false ? Promise.resolve(null) : safe(`${finalOrigin}/openapi.json`, { maxBytes: 256 * 1024, retries: 0 }),
  ]);

  const page = parseHtml(home.text);
  const robots = robotsRes.status === 200 ? parseRobots(robotsRes.text) : { groups: [], sitemaps: [] };
  const blockedBots = AI_BOTS.filter((bot) => botBlocked(robots, bot));
  const llms = llmsRes.status === 200
    ? validateLlmsTxt(llmsRes.text, llmsRes.headers.get('content-type') || '')
    : { exists: false, valid: false, issues: ['missing'] };

  const sitemapUrl = robots.sitemaps[0] || `${finalOrigin}/sitemap.xml`;
  const sitemapRes = await safe(sitemapUrl, { maxBytes: 1024 * 1024 });
  const sitemapOk = sitemapRes.status === 200 && /<(urlset|sitemapindex)[\s>]/i.test(sitemapRes.text);
  const sitemapUrlCount = sitemapOk ? (sitemapRes.text.match(/<loc>/gi) || []).length : 0;

  const headers = home.headers;
  const security = {
    https: finalOrigin.startsWith('https://'),
    hsts: Boolean(headers.get('strict-transport-security')),
    csp: Boolean(headers.get('content-security-policy')),
    xContentTypeOptions: (headers.get('x-content-type-options') || '').toLowerCase() === 'nosniff',
    referrerPolicy: Boolean(headers.get('referrer-policy')),
    permissionsPolicy: Boolean(headers.get('permissions-policy')),
  };
  const discovery = {
    agentCard: agentCard?.status === 200 && !/^\s*</.test(agentCard.text),
    mcpServerCard: mcpCard?.status === 200 && !/^\s*</.test(mcpCard.text),
    openApi: openApi?.status === 200 && /"openapi"\s*:/.test(openApi.text),
  };

  const issues = [];
  const add = (code, severity, message, fix) => issues.push({ code, severity, message, fix });
  if (!page.title) add('missing_title', 'high', 'Homepage has no <title>.', 'Add a descriptive title tag.');
  if (!page.description) add('missing_meta_description', 'medium', 'No meta description.', 'Add a 120–160 character meta description.');
  if (!page.canonical) add('missing_canonical', 'medium', 'No canonical link.', 'Add <link rel="canonical"> pointing to the preferred URL.');
  if (page.h1Count !== 1) add('h1_count', 'low', `Homepage has ${page.h1Count} H1 elements.`, 'Use exactly one H1.');
  if (!page.ogTitle || !page.ogImage) add('incomplete_open_graph', 'low', 'Open Graph title/image incomplete.', 'Add og:title, og:description and og:image.');
  if (!llms.exists) add('missing_llms_txt', 'high', 'No valid /llms.txt found.', 'Publish an llms.txt file (a draft is included in this result).');
  else if (!llms.valid) add('invalid_llms_txt', 'medium', `llms.txt issues: ${llms.issues.join(', ')}.`, 'Follow llmstxt.org: H1 name, blockquote summary, markdown link lists.');
  if (blockedBots.length) add('ai_bots_blocked', 'high', `robots.txt blocks: ${blockedBots.join(', ')}.`, 'Allow the AI crawlers you want citing you, or block them deliberately.');
  if (!sitemapOk) add('missing_sitemap', 'medium', 'No valid sitemap found.', 'Publish /sitemap.xml and reference it in robots.txt.');
  if (page.jsonLdTypes.length === 0) add('missing_structured_data', 'medium', 'No JSON-LD structured data.', 'Add Organization/WebSite (and Product/FAQ where relevant) JSON-LD.');
  if (page.jsonLdTypes.includes('__invalid_json_ld__')) add('invalid_json_ld', 'medium', 'A JSON-LD block failed to parse.', 'Validate JSON-LD syntax.');
  if (!security.https) add('not_https', 'high', 'Site is not served over HTTPS.', 'Enable HTTPS and redirect HTTP to it.');
  if (security.https && !security.hsts) add('missing_hsts', 'low', 'No HSTS header.', 'Add Strict-Transport-Security.');
  if (!security.csp) add('missing_csp', 'low', 'No Content-Security-Policy header.', 'Add a CSP header.');
  if (!discovery.agentCard && !discovery.mcpServerCard && !discovery.openApi) {
    add('no_agent_discovery', 'low', 'No agent-card, MCP server card, or OpenAPI discovery endpoint.', 'Publish /.well-known/agent-card.json or an OpenAPI spec if agents should call you.');
  }

  const seoScore = Math.max(0, 100
    - (page.title ? 0 : 30) - (page.description ? 0 : 20) - (page.canonical ? 0 : 15)
    - (page.h1Count === 1 ? 0 : 10) - (page.ogTitle && page.ogImage ? 0 : 10)
    - (sitemapOk ? 0 : 15));
  const aiScore = Math.max(0, 100
    - (llms.valid ? 0 : llms.exists ? 15 : 35)
    - Math.min(40, blockedBots.length * 8)
    - (sitemapOk ? 0 : 10)
    - (discovery.agentCard || discovery.mcpServerCard || discovery.openApi ? 0 : 15));
  const structuredScore = page.jsonLdTypes.filter((t) => t !== '__invalid_json_ld__').length
    ? (page.jsonLdTypes.includes('__invalid_json_ld__') ? 70 : 100) : 0;
  const securityScore = Math.round(
    (security.https ? 40 : 0) + (security.hsts ? 20 : 0) + (security.csp ? 15 : 0)
    + (security.xContentTypeOptions ? 10 : 0) + (security.referrerPolicy ? 10 : 0)
    + (security.permissionsPolicy ? 5 : 0));
  const overallScore = Math.round(seoScore * 0.3 + aiScore * 0.4 + structuredScore * 0.15 + securityScore * 0.15);

  return {
    input: raw,
    domain: new URL(finalOrigin).hostname,
    url: home.url,
    ok: true,
    httpStatus: home.status,
    overallScore,
    scores: { seo: seoScore, aiDiscovery: aiScore, structuredData: structuredScore, security: securityScore },
    title: page.title,
    description: page.description,
    canonical: page.canonical,
    lang: page.lang,
    h1Count: page.h1Count,
    jsonLdTypes: page.jsonLdTypes,
    llmsTxt: { exists: llms.exists, valid: llms.valid, linkCount: llms.linkCount ?? 0, issues: llms.issues },
    robotsTxt: { exists: robotsRes.status === 200, blockedAiBots: blockedBots, sitemaps: robots.sitemaps },
    sitemap: { exists: sitemapOk, url: sitemapOk ? sitemapUrl : null, urlCount: sitemapUrlCount },
    agentDiscovery: discovery,
    security,
    issues,
    llmsTxtDraft: (!llms.exists && opts.includeLlmsDraft !== false)
      ? buildLlmsDraft({ title: page.title, description: page.description, origin: finalOrigin, links: page.links })
      : null,
    durationMs: Date.now() - started,
    checkedAt: new Date().toISOString(),
  };
}
