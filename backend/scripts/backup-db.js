/**
 * Automated MongoDB backup script with gzip compression and retention pruning.
 * Prefers `mongodump` when installed on PATH; falls back to JSON collection dump
 * via Mongoose so backups always succeed in any container/CI runner.
 *
 * Usage: node scripts/backup-db.js
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFile } = require('child_process');
const mongoose = require('mongoose');

const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups'));
const RETENTION_DAYS = Number(process.env.BACKUP_RETENTION_DAYS || 14);

function pruneOldBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return 0;
  const cutoff = Date.now() - RETENTION_DAYS * 24 * 3600 * 1000;
  let deleted = 0;
  for (const name of fs.readdirSync(BACKUP_DIR)) {
    const full = path.join(BACKUP_DIR, name);
    const stat = fs.statSync(full);
    if (stat.isFile() && stat.mtimeMs < cutoff && /^entrymate-backup-/.test(name)) {
      fs.unlinkSync(full);
      deleted += 1;
    }
  }
  return deleted;
}

function tryMongodump(uri, outFile) {
  return new Promise((resolve) => {
    execFile('mongodump', [`--uri=${uri}`, `--archive=${outFile}`, '--gzip'], (err) => {
      resolve(!err);
    });
  });
}

async function main() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    console.error('[Backup] MONGODB_URI is not set');
    process.exit(1);
  }
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dumpFile = path.join(BACKUP_DIR, `entrymate-backup-${stamp}.archive.gz`);

  if (await tryMongodump(uri, dumpFile)) {
    const pruned = pruneOldBackups();
    console.log(`[Backup] mongodump archive written: ${dumpFile} (pruned ${pruned} old backup(s))`);
    process.exit(0);
  }

  // Pure Node.js fallback if mongodump binary is unavailable
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const collections = await mongoose.connection.db.listCollections().toArray();
  const payload = { createdAt: new Date().toISOString(), database: mongoose.connection.name, collections: {} };
  for (const col of collections) {
    payload.collections[col.name] = await mongoose.connection.db.collection(col.name).find({}).toArray();
  }
  const jsonFile = path.join(BACKUP_DIR, `entrymate-backup-${stamp}.json.gz`);
  fs.writeFileSync(jsonFile, zlib.gzipSync(Buffer.from(JSON.stringify(payload))));
  await mongoose.connection.close();
  const pruned = pruneOldBackups();
  console.log(`[Backup] JSON gzip backup written: ${jsonFile} (${collections.length} collections, pruned ${pruned} old backup(s))`);
}

main().catch((err) => {
  console.error('[Backup] Failed:', err.message);
  process.exit(1);
});
