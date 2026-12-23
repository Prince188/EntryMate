const mongoose = require('mongoose');

async function connectDB() {
  // Accept both MONGODB_URI (canonical) and MONGO_URI (alias used in some setups)
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri || uri.includes('USERNAME:PASSWORD') || uri.includes('<')) {
    console.error('\n[EntryMate] MONGODB_URI (or MONGO_URI) is not set (or still the .env.example placeholder).\n' +
      'Create a free MongoDB Atlas cluster (https://cloud.mongodb.com), whitelist your IP (Network Access → 0.0.0.0/0 for dev),\n' +
      'copy its connection string into backend/.env as MONGODB_URI, then restart.\nExample: MONGODB_URI=mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net/entrymate?retryWrites=true&w=majority\n');
    process.exit(1);
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  mongoose.connection.on('error', (e) => console.error('MongoDB error:', e.message));

  // Legacy: VisitorLog used to have a unique visitorInvitationId index which
  // blocks multi-day passes (multiple check-ins across days). Drop it if present.
  try {
    const col = mongoose.connection.db.collection('visitorlogs');
    const indexes = await col.indexes();
    const legacy = indexes.find((idx) => idx.name === 'visitorInvitationId_1' && idx.unique);
    if (legacy) {
      await col.dropIndex('visitorInvitationId_1');
      console.log('[EntryMate] Dropped legacy unique index visitorInvitationId_1 on visitorlogs');
    }
  } catch (e) {
    if (e?.codeName !== 'NamespaceNotFound' && e?.code !== 26) {
      console.warn('[EntryMate] Could not inspect/drop legacy visitorlogs index:', e.message);
    }
  }
}

module.exports = connectDB;
