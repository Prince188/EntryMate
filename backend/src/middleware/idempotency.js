const crypto = require('crypto');
const IdempotencyRecord = require('../models/IdempotencyRecord');
const cache = require('../services/cacheService');
const { ApiError } = require('../utils/helpers');

const TTL_SECONDS = 24 * 3600;

/**
 * Middleware enforcing Idempotency-Key deduplication on POST/PATCH/PUT mutations.
 * - Optional unless `required: true` is passed.
 * - Uses Redis when available, falling back to MongoDB IdempotencyRecord (shared across instances).
 */
function idempotencyMiddleware({ required = false } = {}) {
  return async (req, res, next) => {
    const rawKey = String(req.headers['idempotency-key'] || '').trim();
    if (!rawKey) {
      if (required) {
        return next(new ApiError(400, 'Idempotency-Key header is required', 'IDEMPOTENCY_KEY_REQUIRED'));
      }
      return next();
    }
    if (rawKey.length > 128) {
      return next(new ApiError(400, 'Idempotency-Key is too long (max 128 chars)', 'INVALID_IDEMPOTENCY_KEY'));
    }

    const userScope = req.user?._id ? String(req.user._id) : req.ip;
    const compositeKey = crypto
      .createHash('sha256')
      .update(`${req.method}:${req.baseUrl}${req.path}:${userScope}:${rawKey}`)
      .digest('hex');
    const cacheKey = `idem:${compositeKey}`;

    // 1. Check fast cache (Redis or memory)
    const cached = await cache.getJson(cacheKey);
    if (cached) {
      if (cached.status === 'processing') {
        return next(new ApiError(409, 'A request with this Idempotency-Key is already in progress', 'IDEMPOTENCY_IN_PROGRESS'));
      }
      res.setHeader('X-Idempotent-Replay', 'true');
      return res.status(cached.statusCode || 200).json(cached.responseBody);
    }

    // 2. Check / claim in MongoDB (cross-instance safe)
    const expiresAt = new Date(Date.now() + TTL_SECONDS * 1000);
    let record;
    try {
      record = await IdempotencyRecord.create({
        key: compositeKey,
        method: req.method,
        path: `${req.baseUrl}${req.path}`,
        userId: String(userScope || ''),
        status: 'processing',
        expiresAt,
      });
    } catch (err) {
      if (err?.code === 11000) {
        const existing = await IdempotencyRecord.findOne({ key: compositeKey }).lean();
        if (existing?.status === 'completed') {
          await cache.setJson(cacheKey, {
            status: 'completed',
            statusCode: existing.statusCode,
            responseBody: existing.responseBody,
          }, TTL_SECONDS);
          res.setHeader('X-Idempotent-Replay', 'true');
          return res.status(existing.statusCode || 200).json(existing.responseBody);
        }
        return next(new ApiError(409, 'A request with this Idempotency-Key is already in progress', 'IDEMPOTENCY_IN_PROGRESS'));
      }
      return next(err);
    }

    await cache.setJson(cacheKey, { status: 'processing' }, 60);

    const origJson = res.json.bind(res);
    let captured = false;
    res.json = (body) => {
      if (!captured) {
        captured = true;
        const statusCode = res.statusCode || 200;
        if (statusCode < 500) {
          IdempotencyRecord.updateOne(
            { _id: record._id },
            { $set: { status: 'completed', statusCode, responseBody: body } }
          ).catch(() => {});
          cache.setJson(cacheKey, { status: 'completed', statusCode, responseBody: body }, TTL_SECONDS).catch(() => {});
        } else {
          IdempotencyRecord.deleteOne({ _id: record._id }).catch(() => {});
          cache.del(cacheKey).catch(() => {});
        }
      }
      return origJson(body);
    };

    res.on('close', () => {
      if (!captured && !res.writableEnded) {
        IdempotencyRecord.deleteOne({ _id: record._id, status: 'processing' }).catch(() => {});
        cache.del(cacheKey).catch(() => {});
      }
    });

    return next();
  };
}

module.exports = { idempotencyMiddleware };
