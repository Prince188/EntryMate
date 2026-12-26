const mongoose = require('mongoose');

const deadLetterJobSchema = new mongoose.Schema(
  {
    queueName: { type: String, required: true, index: true },
    jobName: { type: String, required: true },
    jobId: { type: String, default: '' },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    attemptsMade: { type: Number, default: 0 },
    errorMessage: { type: String, default: '' },
    errorStack: { type: String, default: '' },
    traceId: { type: String, default: '' },
    status: { type: String, enum: ['failed', 'replayed', 'resolved'], default: 'failed', index: true },
    replayedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

deadLetterJobSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('DeadLetterJob', deadLetterJobSchema);
