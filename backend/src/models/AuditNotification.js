const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    action: { type: String, required: true },
    description: { type: String, default: '' },
    resourceType: { type: String, default: '' },
    resourceId: { type: String, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    ip: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { timestamps: false }
);
auditLogSchema.index({ companyId: 1, timestamp: -1 });
auditLogSchema.index({ companyId: 1, branchId: 1, timestamp: -1 });

const notificationSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null, index: true },
    recipient: { type: String, required: true },
    channel: { type: String, enum: ['email', 'sms', 'whatsapp', 'in_app'], default: 'email' },
    notificationType: { type: String, required: true },
    subject: { type: String, default: '' },
    body: { type: String, default: '' },
    html: { type: String, default: '' },
    referenceId: { type: String, default: '' },
    deliveryStatus: { type: String, enum: ['sent', 'failed', 'logged', 'pending'], default: 'logged' },
    retryCount: { type: Number, default: 0 },
    error: { type: String, default: '' },
    sentAt: { type: Date, default: null },
    lastRetryAt: { type: Date, default: null },
  },
  { timestamps: true }
);
notificationSchema.index({ companyId: 1, createdAt: -1 });

module.exports = {
  AuditLog: mongoose.model('AuditLog', auditLogSchema),
  Notification: mongoose.model('Notification', notificationSchema),
};
