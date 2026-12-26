const mongoose = require('mongoose');
const logger = require('../utils/logger');

let readConnection = null;

function poolOptions() {
  return {
    maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE || 50),
    minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE || 5),
    serverSelectionTimeoutMS: Number(process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS || 15000),
    socketTimeoutMS: Number(process.env.MONGO_SOCKET_TIMEOUT_MS || 45000),
    connectTimeoutMS: Number(process.env.MONGO_CONNECT_TIMEOUT_MS || 10000),
    maxIdleTimeMS: Number(process.env.MONGO_MAX_IDLE_TIME_MS || 60000),
    heartbeatFrequencyMS: Number(process.env.MONGO_HEARTBEAT_MS || 10000),
    retryWrites: true,
    w: 'majority',
  };
}

/**
 * Returns read preference for heavy analytics / reporting queries.
 * When DB_READ_PREFERENCE=secondaryPreferred (Atlas replica set), analytics offload to secondaries.
 */
function analyticsReadPreference() {
  const pref = process.env.DB_READ_PREFERENCE;
  if (pref && ['primary', 'primaryPreferred', 'secondary', 'secondaryPreferred', 'nearest'].includes(pref)) {
    return pref;
  }
  return process.env.NODE_ENV === 'production' ? 'secondaryPreferred' : 'primaryPreferred';
}

async function connectDB() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri || uri.includes('USERNAME:PASSWORD') || uri.includes('<')) {
    console.error('\n[EntryMate] MONGODB_URI (or MONGO_URI) is not set (or still the .env.example placeholder).\n' +
      'Create a free MongoDB Atlas cluster (https://cloud.mongodb.com), whitelist your IP (Network Access → 0.0.0.0/0 for dev),\n' +
      'copy its connection string into backend/.env as MONGODB_URI, then restart.\nExample: MONGODB_URI=mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net/entrymate?retryWrites=true&w=majority\n');
    process.exit(1);
  }
  mongoose.set('strictQuery', true);
  const opts = poolOptions();
  await mongoose.connect(uri, opts);
  logger.info('db.connected', {
    host: mongoose.connection.host,
    name: mongoose.connection.name,
    maxPoolSize: opts.maxPoolSize,
    minPoolSize: opts.minPoolSize,
    analyticsReadPreference: analyticsReadPreference(),
  });
  mongoose.connection.on('error', (e) => logger.error('db.error', { error: e.message }));

  // Optional dedicated read-replica URI for heavy analytics
  if (process.env.MONGODB_READ_URI) {
    try {
      readConnection = mongoose.createConnection(process.env.MONGODB_READ_URI, {
        ...opts,
        readPreference: 'secondaryPreferred',
      });
      await readConnection.asPromise();
      logger.info('db.read_replica_connected', { host: readConnection.host });
    } catch (e) {
      logger.warn('db.read_replica_failed_using_primary', { error: e.message });
      readConnection = null;
    }
  }

  // Legacy: VisitorLog used to have a unique visitorInvitationId index which
  // blocks multi-day passes (multiple check-ins across days). Drop it if present.
  try {
    const col = mongoose.connection.db.collection('visitorlogs');
    const indexes = await col.indexes();
    const legacy = indexes.find((idx) => idx.name === 'visitorInvitationId_1' && idx.unique);
    if (legacy) {
      await col.dropIndex('visitorInvitationId_1');
      logger.info('db.dropped_legacy_index', { index: 'visitorInvitationId_1' });
    }
  } catch (e) {
    if (e?.codeName !== 'NamespaceNotFound' && e?.code !== 26) {
      logger.warn('db.legacy_index_check_skipped', { error: e.message });
    }
  }
}

function getAnalyticsModel(modelName) {
  if (readConnection && readConnection.readyState === 1 && readConnection.models[modelName]) {
    return readConnection.models[modelName];
  }
  return mongoose.model(modelName);
}

module.exports = connectDB;
module.exports.poolOptions = poolOptions;
module.exports.analyticsReadPreference = analyticsReadPreference;
module.exports.getAnalyticsModel = getAnalyticsModel;
