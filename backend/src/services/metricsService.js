const { triggerAlert } = require('./alertService');

const WINDOW_SIZE = 500;
const SAMPLES = [];
const ROUTE_SAMPLES = new Map();
const COUNTS = { total: 0, errors5xx: 0, errors4xx: 0 };
const CIRCUIT_BREAKERS = new Map();

function p95ThresholdMs() {
  return Number(process.env.P95_ALERT_THRESHOLD_MS || 1500);
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

function computeStats(arr) {
  if (!arr.length) return { count: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const sorted = [...arr].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: Math.round(sorted[sorted.length - 1] * 100) / 100,
  };
}

function recordLatency(routeKey, durationMs, statusCode) {
  COUNTS.total += 1;
  if (statusCode >= 500) COUNTS.errors5xx += 1;
  else if (statusCode >= 400) COUNTS.errors4xx += 1;

  SAMPLES.push(durationMs);
  if (SAMPLES.length > WINDOW_SIZE) SAMPLES.shift();

  let list = ROUTE_SAMPLES.get(routeKey);
  if (!list) {
    list = [];
    if (ROUTE_SAMPLES.size > 200) {
      const firstKey = ROUTE_SAMPLES.keys().next().value;
      ROUTE_SAMPLES.delete(firstKey);
    }
    ROUTE_SAMPLES.set(routeKey, list);
  }
  list.push(durationMs);
  if (list.length > 100) list.shift();

  // Check p95 spike once we have enough recent traffic
  if (SAMPLES.length >= 25 && COUNTS.total % 25 === 0) {
    const overall = computeStats(SAMPLES);
    const threshold = p95ThresholdMs();
    if (overall.p95 > threshold) {
      triggerAlert({
        type: 'p95_latency_spike',
        severity: 'critical',
        title: 'API p95 latency spike detected',
        message: `Global p95 latency is ${overall.p95}ms (threshold ${threshold}ms)`,
        details: { p50: overall.p50, p95: overall.p95, p99: overall.p99, threshold },
        dedupeKey: 'p95_latency_spike',
      }).catch(() => {});
    }
  }
}

function registerCircuitBreaker(breaker) {
  if (breaker?.name) CIRCUIT_BREAKERS.set(breaker.name, breaker);
}

function getMetricsSnapshot() {
  const routes = {};
  for (const [k, v] of ROUTE_SAMPLES.entries()) {
    routes[k] = computeStats(v);
  }
  const circuitBreakers = {};
  for (const [name, br] of CIRCUIT_BREAKERS.entries()) {
    circuitBreakers[name] = br.snapshot();
  }
  return {
    uptimeSeconds: Math.round(process.uptime()),
    memoryMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
    requests: { ...COUNTS },
    latencyMs: computeStats(SAMPLES),
    p95ThresholdMs: p95ThresholdMs(),
    routes,
    circuitBreakers,
  };
}

module.exports = { recordLatency, registerCircuitBreaker, getMetricsSnapshot };
