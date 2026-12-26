const DeadLetterJob = require('../models/DeadLetterJob');
const logger = require('../utils/logger');
const { triggerAlert } = require('./alertService');

const handlers = new Map();
const memQueueStats = { enqueued: 0, completed: 0, retried: 0, deadLettered: 0, pending: 0 };

let bullQueue = null;
let bullWorker = null;

function registerHandler(jobName, fn) {
  handlers.set(jobName, fn);
}

async function moveToDlq({ queueName, jobName, jobId = '', payload, attemptsMade, error, traceId = '' }) {
  memQueueStats.deadLettered += 1;
  try {
    const doc = await DeadLetterJob.create({
      queueName,
      jobName,
      jobId: String(jobId || ''),
      payload,
      attemptsMade,
      errorMessage: error?.message || String(error || 'Unknown error'),
      errorStack: error?.stack || '',
      traceId,
      status: 'failed',
    });
    logger.error('queue.dead_letter', { jobName, jobId, attemptsMade, dlqId: String(doc._id), error: doc.errorMessage });
    triggerAlert({
      type: 'dlq_job_failed',
      severity: 'warning',
      title: `Background job moved to Dead-Letter Queue (${jobName})`,
      message: doc.errorMessage,
      details: { dlqId: String(doc._id), jobName, attemptsMade },
      dedupeKey: `dlq:${jobName}`,
    }).catch(() => {});
    return doc;
  } catch (e) {
    logger.error('queue.dlq_persist_failed', { jobName, error: e.message });
    return null;
  }
}

function initBullMqIfConfigured() {
  if (bullQueue || !process.env.REDIS_URL || process.env.NODE_ENV === 'test') return bullQueue;
  try {
    const { Queue, Worker } = require('bullmq');
    const connection = { url: process.env.REDIS_URL };
    bullQueue = new Queue('entrymate-jobs', {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 200,
        removeOnFail: 200,
      },
    });
    bullWorker = new Worker(
      'entrymate-jobs',
      async (job) => {
        const fn = handlers.get(job.name);
        if (!fn) throw new Error(`No handler registered for job "${job.name}"`);
        return fn(job.data);
      },
      { connection, concurrency: Number(process.env.QUEUE_CONCURRENCY || 5) }
    );
    bullWorker.on('completed', () => {
      memQueueStats.completed += 1;
    });
    bullWorker.on('failed', async (job, err) => {
      if (!job) return;
      const maxAttempts = job.opts?.attempts || 3;
      if (job.attemptsMade >= maxAttempts) {
        await moveToDlq({
          queueName: 'entrymate-jobs',
          jobName: job.name,
          jobId: job.id,
          payload: job.data,
          attemptsMade: job.attemptsMade,
          error: err,
          traceId: job.data?.traceId || '',
        });
      }
    });
    logger.info('queue.bullmq_initialized');
  } catch (e) {
    logger.warn('queue.bullmq_unavailable_using_memory', { error: e.message });
    bullQueue = null;
  }
  return bullQueue;
}

async function runInProcessWithRetry(jobName, payload, { maxAttempts = 3, baseDelayMs = 500, traceId = '' } = {}, attempt = 1) {
  const fn = handlers.get(jobName);
  if (!fn) {
    await moveToDlq({ queueName: 'in-process', jobName, payload, attemptsMade: attempt, error: new Error(`No handler for ${jobName}`), traceId });
    return;
  }
  try {
    await fn(payload);
    memQueueStats.completed += 1;
    memQueueStats.pending = Math.max(0, memQueueStats.pending - 1);
  } catch (err) {
    if (attempt < maxAttempts) {
      memQueueStats.retried += 1;
      const delay = process.env.NODE_ENV === 'test' ? 10 : baseDelayMs * Math.pow(2, attempt - 1);
      const timer = setTimeout(() => {
        runInProcessWithRetry(jobName, payload, { maxAttempts, baseDelayMs, traceId }, attempt + 1);
      }, delay);
      if (typeof timer.unref === 'function') timer.unref();
    } else {
      memQueueStats.pending = Math.max(0, memQueueStats.pending - 1);
      await moveToDlq({
        queueName: 'in-process',
        jobName,
        payload,
        attemptsMade: attempt,
        error: err,
        traceId,
      });
    }
  }
}

/**
 * Enqueue a background job so HTTP requests return immediately without waiting on
 * slow third-party I/O (emails, reports, webhooks). Uses BullMQ + Redis when
 * REDIS_URL is set, otherwise runs asynchronously in-process with retry + DLQ.
 */
async function enqueue(jobName, payload = {}, opts = {}) {
  memQueueStats.enqueued += 1;
  const ctx = logger.getTraceContext();
  const data = { ...payload, traceId: payload.traceId || ctx.traceId || '' };

  const bq = initBullMqIfConfigured();
  if (bq) {
    try {
      const job = await bq.add(jobName, data, {
        attempts: opts.attempts || 3,
        delay: opts.delayMs || 0,
      });
      return { queued: true, backend: 'bullmq', jobId: String(job.id) };
    } catch (e) {
      logger.warn('queue.bullmq_enqueue_failed_fallback', { jobName, error: e.message });
    }
  }

  memQueueStats.pending += 1;
  const delay = opts.delayMs || 0;
  if (delay > 0) {
    const t = setTimeout(() => {
      runInProcessWithRetry(jobName, data, { maxAttempts: opts.attempts || 3, traceId: data.traceId });
    }, delay);
    if (typeof t.unref === 'function') t.unref();
  } else {
    setImmediate(() => {
      runInProcessWithRetry(jobName, data, { maxAttempts: opts.attempts || 3, traceId: data.traceId });
    });
  }
  return { queued: true, backend: 'memory' };
}

async function replayDeadLetterJob(dlqId) {
  const doc = await DeadLetterJob.findById(dlqId);
  if (!doc) return null;
  const fn = handlers.get(doc.jobName);
  if (!fn) throw new Error(`No handler registered for job "${doc.jobName}"`);
  await fn(doc.payload);
  doc.status = 'replayed';
  doc.replayedAt = new Date();
  await doc.save();
  return doc;
}

async function getQueueStats() {
  const dlqFailed = await DeadLetterJob.countDocuments({ status: 'failed' }).catch(() => 0);
  return {
    backend: bullQueue ? 'bullmq' : 'in-process',
    ...memQueueStats,
    dlqFailed,
  };
}

async function closeQueue() {
  if (bullWorker) {
    try { await bullWorker.close(); } catch {}
    bullWorker = null;
  }
  if (bullQueue) {
    try { await bullQueue.close(); } catch {}
    bullQueue = null;
  }
}

module.exports = {
  registerHandler,
  enqueue,
  moveToDlq,
  replayDeadLetterJob,
  getQueueStats,
  closeQueue,
};
