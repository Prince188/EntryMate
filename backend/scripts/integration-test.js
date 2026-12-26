/**
 * Backend Integration Test Suite — verifies security, caching, queues/DLQ,
 * circuit breakers, idempotency, cursor pagination, compression, and observability.
 *   node scripts/integration-test.js
 */
process.env.JWT_ACCESS_SECRET = 'integration-access-secret-long-enough';
process.env.JWT_REFRESH_SECRET = 'integration-refresh-secret-long-enough';
process.env.OTP_PEPPER = 'integration-pepper';
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.FRONTEND_URL = 'http://localhost:5173';

const zlib = require('zlib');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name} ${extra}`);
  }
}

async function main() {
  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri('entrymate_integration');
  const connectDB = require('../src/config/db');
  await connectDB();
  const { seedIfEmpty } = require('../src/seed/seed');
  await seedIfEmpty();

  const User = require('../src/models/User');
  const DeadLetterJob = require('../src/models/DeadLetterJob');
  const cache = require('../src/services/cacheService');
  const { CircuitBreaker } = require('../src/utils/circuitBreaker');
  const { registerHandler, enqueue } = require('../src/services/queueService');
  const { getRecentAlerts } = require('../src/services/alertService');
  const app = require('../src/app');
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  async function call(method, path, { token, body, cookie, headers = {} } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: res.status, json, headers: res.headers, cookie: res.headers.get('set-cookie') };
  }

  // 1. Argon2id hashing + transparent legacy bcrypt migration
  const argonHash = await User.hashPassword('Secret@123');
  check('User.hashPassword uses Argon2id', argonHash.startsWith('$argon2id$'), argonHash.slice(0, 24));

  const legacyBcrypt = await bcrypt.hash('Demo@123', 8);
  await User.updateOne({ email: 'rohan@abctech.in' }, { $set: { passwordHash: legacyBcrypt } });
  const legacyLogin = await call('POST', '/auth/login', { body: { email: 'rohan@abctech.in', password: 'Demo@123' } });
  const rohanAfter = await User.findOne({ email: 'rohan@abctech.in' }).lean();
  check('legacy bcrypt login succeeds and auto-migrates hash to Argon2id', legacyLogin.status === 200 && rohanAfter.passwordHash.startsWith('$argon2id$'));

  // 2. Refresh token reuse detection & family revocation
  const adminLogin = await call('POST', '/auth/login', { body: { email: 'admin@abctech.in', password: 'Demo@123' } });
  const adminToken = adminLogin.json.data?.accessToken;
  const cookie1 = (adminLogin.cookie || '').split(';')[0];
  const r1 = await call('POST', '/auth/refresh', { cookie: cookie1 });
  const cookie2 = (r1.cookie || '').split(';')[0];
  check('first refresh rotation succeeds', r1.status === 200 && !!cookie2);

  // Replay stolen cookie1 -> must trigger reuse detection and revoke family (blocking cookie2 too!)
  const replay = await call('POST', '/auth/refresh', { cookie: cookie1 });
  check('replayed refresh token triggers reuse detection (401 REFRESH_TOKEN_REUSED)', replay.status === 401 && replay.json.code === 'REFRESH_TOKEN_REUSED', JSON.stringify(replay.json));
  const revokedFollowup = await call('POST', '/auth/refresh', { cookie: cookie2 });
  check('revoked token family rejects subsequent refresh with cookie2 (401)', revokedFollowup.status === 401);

  // Re-login to get clean admin token
  const adminLogin2 = await call('POST', '/auth/login', { body: { email: 'admin@abctech.in', password: 'Demo@123' } });
  const AT = adminLogin2.json.data?.accessToken;
  const freshCookie = (adminLogin2.cookie || '').split(';')[0];

  // 3. Strict Origin / CSRF check on cookie mutations
  const csrfFail = await call('POST', '/auth/refresh', {
    cookie: freshCookie,
    headers: { Origin: 'https://evil-attacker.example.com' },
  });
  check('CSRF origin check blocks cross-origin cookie mutation (403)', csrfFail.status === 403 && csrfFail.json.code === 'CSRF_ORIGIN_REJECTED');

  // 4. Trace ID (x-request-id) propagation
  const traced = await call('GET', '/health', { headers: { 'x-request-id': 'trace-test-12345' } });
  check('x-request-id propagated on response header', traced.headers.get('x-request-id') === 'trace-test-12345');

  // 5. NoSQL injection sanitizer
  const injected = await call('POST', '/auth/login', {
    body: { email: { $ne: '' }, password: { $gt: '' } },
  });
  check('NoSQL operator injection stripped before controller/Zod', injected.status === 400);

  // 6. Brotli compression on large JSON responses
  const rawHttp = await new Promise((resolve, reject) => {
    const http = require('http');
    const url = new URL(`${base}/visitors?limit=50`);
    const req = http.request(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${AT}`, 'Accept-Encoding': 'br' },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, buf: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
  const decompressed = rawHttp.headers['content-encoding'] === 'br'
    ? zlib.brotliDecompressSync(rawHttp.buf).toString('utf8')
    : rawHttp.buf.toString('utf8');
  check('Brotli compression returns valid JSON (or skips under 1KB threshold)', rawHttp.status === 200 && JSON.parse(decompressed).success === true);

  // 7. Idempotency-Key deduplication on POST /visitors/invitations
  const supLogin = await call('POST', '/auth/login', { body: { email: 'super@entrymate.in', password: 'Admin@123' } });
  const ST = supLogin.json.data?.accessToken;
  const gatesRes = await call('GET', '/gates', { token: AT });
  const usersRes = await call('GET', '/users', { token: AT });
  const gateId = (gatesRes.json.data || []).find((g) => g.status === 'active')?._id;
  const hostId = usersRes.json.data?.find((u) => u.email === 'rohan@abctech.in')?._id;
  const today = new Date().toISOString().slice(0, 10);
  const idemKey = `idem-test-${Date.now()}`;
  const invPayload = {
    visitorName: 'Idempotent Guest',
    visitorPhone: '9876543211',
    visitorEmail: 'idem@example.com',
    hostUserId: hostId,
    gateId,
    visitDate: today,
    purpose: 'Idempotency check',
  };
  const firstInv = await call('POST', '/visitors/invitations', { token: AT, body: invPayload, headers: { 'Idempotency-Key': idemKey } });
  const replayInv = await call('POST', '/visitors/invitations', { token: AT, body: invPayload, headers: { 'Idempotency-Key': idemKey } });
  check('Idempotency-Key replays exact response without duplicate record',
    firstInv.status === 201 &&
    replayInv.status === 201 &&
    replayInv.headers.get('x-idempotent-replay') === 'true' &&
    firstInv.json.data?.invitation?._id === replayInv.json.data?.invitation?._id,
    JSON.stringify({ s1: firstInv.status, b1: firstInv.json, s2: replayInv.status, hdr: replayInv.headers.get('x-idempotent-replay') })
  );

  // 8. Cursor pagination on /visitors and /companies/audit-logs
  const cPage1 = await call('GET', '/companies/audit-logs?cursor=&limit=2', { token: AT });
  const nextCursor = cPage1.json.meta?.nextCursor;
  const cPage2 = nextCursor ? await call('GET', `/companies/audit-logs?cursor=${encodeURIComponent(nextCursor)}&limit=2`, { token: AT }) : null;
  check('cursor pagination returns nextCursor and non-overlapping page 2',
    cPage1.status === 200 &&
    Array.isArray(cPage1.json.data) &&
    cPage1.json.data.length === 2 &&
    !!nextCursor &&
    cPage2?.status === 200 &&
    cPage2.json.data[0]?._id !== cPage1.json.data[0]?._id
  );

  // 9. CircuitBreaker state transitions + automated alert
  let alerted = false;
  const cb = new CircuitBreaker('test_service', {
    failureThreshold: 2,
    resetTimeoutMs: 50,
    callTimeoutMs: 200,
    onStateChange: ({ to }) => { if (to === 'OPEN') alerted = true; },
  });
  for (let i = 0; i < 2; i += 1) {
    try { await cb.exec(async () => { throw new Error('upstream down'); }); } catch {}
  }
  let openBlocked = false;
  try { await cb.exec(async () => 'ok'); } catch (e) { openBlocked = e.code === 'CIRCUIT_OPEN'; }
  await new Promise((r) => setTimeout(r, 60));
  const recovered = await cb.exec(async () => 'recovered');
  check('CircuitBreaker opens after threshold, blocks fast, and recovers in HALF_OPEN',
    alerted && openBlocked && recovered === 'recovered' && cb.state === 'CLOSED'
  );

  // 10. Queue failure -> Dead-Letter Queue + Super Admin replay
  let shouldFail = true;
  registerHandler('test.flaky_job', async (payload) => {
    if (shouldFail) throw new Error('Simulated downstream outage');
    return { ok: true, id: payload.id };
  });
  await enqueue('test.flaky_job', { id: 'job-42' }, { attempts: 2 });
  await new Promise((r) => setTimeout(r, 150));
  const dlqList = await call('GET', '/admin/dlq?status=failed', { token: ST });
  const dlqJob = (dlqList.json.data || []).find((j) => j.jobName === 'test.flaky_job');
  shouldFail = false;
  const replayRes = dlqJob ? await call('POST', `/admin/dlq/${dlqJob._id}/replay`, { token: ST }) : null;
  const dlqAfter = dlqJob ? await DeadLetterJob.findById(dlqJob._id).lean() : null;
  check('exhausted background job lands in DLQ and replays via /admin/dlq/:id/replay',
    !!dlqJob && replayRes?.status === 200 && dlqAfter?.status === 'replayed'
  );

  // 11. Cache hit & metrics endpoint (p95 latency + alerts)
  await call('GET', '/public/plans');
  await call('GET', '/public/plans');
  const metricsRes = await call('GET', '/admin/metrics', { token: ST });
  check('/admin/metrics returns p95 latency, cache stats, queue stats, and alerts',
    metricsRes.status === 200 &&
    typeof metricsRes.json.data?.latencyMs?.p95 === 'number' &&
    metricsRes.json.data?.cache?.hits >= 1 &&
    Array.isArray(getRecentAlerts())
  );

  await cache.closeCache();
  console.log(`\n==== Integration: ${passed} passed, ${failed} failed ====`);
  server.close();
  await mongod.stop();
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('Integration test error:', e);
  process.exit(1);
});
