/** Verifies the configured Atlas connection: seeds if needed, checks health + demo logins. */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const connectDB = require('../src/config/db');
const { seedIfEmpty } = require('../src/seed/seed');
const app = require('../src/app');

(async () => {
  await connectDB();
  await seedIfEmpty();
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const health = await (await fetch(`${base}/health`)).json();
  console.log('health:', health.status);
  for (const [email, pw, label] of [
    ['super@entrymate.in', 'Admin@123', 'Super Admin'],
    ['admin@abctech.in', 'Demo@123', 'Company Admin'],
    ['guard1@abctech.in', 'Demo@123', 'Guard'],
  ]) {
    const r = await fetch(`${base}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: pw }),
    });
    const j = await r.json();
    console.log(`${label} login (${email}):`, r.status, j.data?.user?.role || j.message);
  }
  const Company = require('../src/models/Company'); const User = require('../src/models/User');
  const { SubscriptionPlan } = require('../src/models/Subscription');
  console.log('DB counts -> companies:', await Company.countDocuments(), '| users:', await User.countDocuments(), '| plans:', await SubscriptionPlan.countDocuments());
  server.close();
  process.exit(0);
})().catch((e) => { console.error('Verify failed:', e.message); process.exit(1); });
