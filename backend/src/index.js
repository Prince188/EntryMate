require('dotenv').config();
const http = require('http');
const connectDB = require('./config/db');
const app = require('./app');
const { seedIfEmpty } = require('./seed/seed');
const { initRealtime } = require('./services/realtimeService');
const { retryFailedEmails } = require('./services/notificationService');

async function start() {
  if (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET) {
    console.error('[EntryMate] JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set in backend/.env (see .env.example)');
    process.exit(1);
  }
  await connectDB();
  await seedIfEmpty();
  const port = process.env.PORT || 5000;
  const server = http.createServer(app);
  initRealtime(server);

  // Periodic retry for failed emails (only meaningful when Resend is configured).
  // Unref so it never keeps tests or graceful shutdown hanging.
  if (process.env.RESEND_API_KEY) {
    const timer = setInterval(() => {
      retryFailedEmails({ limit: 20, maxRetries: 3 }).catch((e) => {
        console.error('[EntryMate] Failed email retry tick error:', e.message);
      });
    }, 5 * 60 * 1000);
    if (typeof timer.unref === 'function') timer.unref();
  }

  server.listen(port, () => console.log(`EntryMate API + Socket.IO listening on http://localhost:${port}/api/v1`));
}
start().catch((e) => { console.error(e); process.exit(1); });
