require('dotenv').config();
const connectDB = require('./config/db');
const app = require('./app');
const { seedIfEmpty } = require('./seed/seed');

async function start() {
  if (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET) {
    console.error('[EntryMate] JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set in backend/.env (see .env.example)');
    process.exit(1);
  }
  await connectDB();
  await seedIfEmpty();
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`EntryMate API listening on http://localhost:${port}/api/v1`));
}
start().catch((e) => { console.error(e); process.exit(1); });
