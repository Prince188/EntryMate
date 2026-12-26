require('dotenv').config();
const http = require('http');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const app = require('./app');
const { seedIfEmpty } = require('./seed/seed');
const { initRealtime, closeRealtime } = require('./services/realtimeService');
const { retryFailedEmails } = require('./services/notificationService');
const { closeCache } = require('./services/cacheService');
const { closeQueue } = require('./services/queueService');
const { initErrorReporter, captureException } = require('./utils/errorReporter');
const logger = require('./utils/logger');

async function start() {
  if (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET) {
    console.error('[EntryMate] JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set in backend/.env (see .env.example)');
    process.exit(1);
  }
  initErrorReporter();
  await connectDB();
  await seedIfEmpty();
  const port = process.env.PORT || 5000;
  const server = http.createServer(app);
  initRealtime(server);

  if (process.env.RESEND_API_KEY) {
    const timer = setInterval(() => {
      retryFailedEmails({ limit: 20, maxRetries: 3 }).catch((e) => {
        logger.error('email.retry_tick_failed', { error: e.message });
      });
    }, 5 * 60 * 1000);
    if (typeof timer.unref === 'function') timer.unref();
  }

  server.listen(port, () => {
    logger.info('server.listening', { port: Number(port), url: `http://localhost:${port}/api/v1` });
  });

  const shutdown = async (signal) => {
    logger.info('server.shutdown_started', { signal });
    closeRealtime();
    await Promise.allSettled([closeQueue(), closeCache()]);
    server.close(async () => {
      await mongoose.connection.close().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

process.on('unhandledRejection', (err) => {
  logger.error('process.unhandled_rejection', { error: err });
  captureException(err);
});

start().catch((e) => {
  logger.error('server.boot_failed', { error: e });
  captureException(e);
  process.exit(1);
});
