require('dotenv').config();
const http = require('http');
const connectDB = require('./config/db');
const app = require('./app');
const { seedIfEmpty } = require('./seed/seed');
const { initRealtime } = require('./services/realtimeService');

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
  server.listen(port, () => console.log(`EntryMate API + Socket.IO listening on http://localhost:${port}/api/v1`));
}
start().catch((e) => { console.error(e); process.exit(1); });
