import { auditDomain } from './audit.js';

const DEFAULT_INPUT = {
  domains: ['example.com'],
  includeLlmsDraft: true,
  checkAgentDiscovery: true,
  timeoutSeconds: 8,
};

async function run(input, { pushData, charge, log }) {
  const domains = Array.isArray(input.domains) && input.domains.length
    ? input.domains.slice(0, 100)
    : DEFAULT_INPUT.domains;
  const opts = {
    includeLlmsDraft: input.includeLlmsDraft !== false,
    checkAgentDiscovery: input.checkAgentDiscovery !== false,
    timeoutMs: Math.min(30, Math.max(3, Number(input.timeoutSeconds) || 8)) * 1000,
  };
  let audited = 0;
  // Small concurrency: polite to target sites, still fast in bulk.
  const queue = [...domains];
  async function worker() {
    while (queue.length) {
      const domain = queue.shift();
      const result = await auditDomain(domain, opts);
      await pushData(result);
      if (result.ok) {
        audited++;
        const chargeResult = await charge({ eventName: 'domain-audited', count: 1 });
        if (chargeResult?.eventChargeLimitReached) {
          log.warning('Charge limit reached; stopping.');
          queue.length = 0;
          return;
        }
      } else {
        log.warning(`Not charged (audit failed): ${domain} — ${result.error}`);
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  log.info(`Done. Audited ${audited}/${domains.length} domains.`);
}

let Actor = null;
try {
  ({ Actor } = await import('apify'));
} catch { /* local mode without the SDK installed */ }

if (Actor) {
  await Actor.init();
  try {
    const input = { ...DEFAULT_INPUT, ...(await Actor.getInput() || {}) };
    await run(input, {
      pushData: (item) => Actor.pushData(item),
      charge: (event) => Actor.charge(event),
      log: Actor.log,
    });
  } finally {
    await Actor.exit();
  }
} else {
  // Local smoke mode: INPUT_JSON='{"domains":["example.com"]}' node src/main.js
  const input = { ...DEFAULT_INPUT, ...JSON.parse(process.env.INPUT_JSON || '{}') };
  const rows = [];
  await run(input, {
    pushData: async (item) => rows.push(item),
    charge: async () => ({}),
    log: console,
  });
  console.log(JSON.stringify(rows, null, 2));
}
