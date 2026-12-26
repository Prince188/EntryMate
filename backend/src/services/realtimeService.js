const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { COMPANY_STAFF_ROLES } = require('../models/User');
const Company = require('../models/Company');
const { socketCorsOriginCheck } = require('../config/cors');
const logger = require('../utils/logger');

let io = null;
let pubClient = null;
let subClient = null;

function strId(v) {
  if (!v) return '';
  if (typeof v === 'object' && v._id) return String(v._id);
  return String(v);
}

/**
 * Attach Socket.IO to an HTTP server with JWT authentication, strict origin allowlist,
 * optional Redis pub/sub adapter for horizontal scaling, and tenant/role/gate room isolation.
 */
function initRealtime(httpServer) {
  if (io) return io;
  io = new Server(httpServer, {
    cors: {
      origin: socketCorsOriginCheck,
      credentials: true,
    },
  });

  if (process.env.REDIS_URL && process.env.NODE_ENV !== 'test') {
    try {
      const Redis = require('ioredis');
      const { createAdapter } = require('@socket.io/redis-adapter');
      pubClient = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: true });
      subClient = pubClient.duplicate();
      Promise.all([pubClient.connect(), subClient.connect()])
        .then(() => {
          if (io) {
            io.adapter(createAdapter(pubClient, subClient));
            logger.info('realtime.redis_adapter_attached');
          }
        })
        .catch((err) => {
          logger.warn('realtime.redis_adapter_failed', { error: err.message });
        });
    } catch (e) {
      logger.warn('realtime.redis_adapter_unavailable', { error: e.message });
    }
  }

  io.use(async (socket, next) => {
    try {
      const header = socket.handshake.headers?.authorization || '';
      const rawToken = socket.handshake.auth?.token || (header.startsWith('Bearer ') ? header.slice(7) : null);
      if (!rawToken) return next(new Error('UNAUTHORIZED'));

      let payload;
      try {
        payload = jwt.verify(rawToken, process.env.JWT_ACCESS_SECRET);
      } catch {
        return next(new Error('UNAUTHORIZED'));
      }

      const user = await User.findById(payload.sub)
        .select('_id fullName role companyId status assignedGates')
        .lean();
      if (!user || user.status === 'suspended' || user.status === 'invited') {
        return next(new Error('UNAUTHORIZED'));
      }

      if (user.companyId) {
        const company = await Company.findById(user.companyId).select('status').lean();
        if (!company || company.status === 'suspended') {
          return next(new Error('COMPANY_SUSPENDED'));
        }
      }

      socket.data.user = user;
      socket.data.companyId = user.companyId ? strId(user.companyId) : null;
      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    const companyId = socket.data.companyId;
    if (!user) return;

    if (user.role === 'super_admin') {
      socket.join('super_admin');
    }

    if (companyId) {
      socket.join(`user:${companyId}:${strId(user._id)}`);

      if (user.role === 'company_admin') {
        socket.join(`company:${companyId}:admins`);
      }
      if (COMPANY_STAFF_ROLES.includes(user.role)) {
        socket.join(`company:${companyId}:staff`);
      }
      if (['security_guard', 'security_supervisor'].includes(user.role)) {
        socket.join(`company:${companyId}:guards`);
        const assigned = (user.assignedGates || []).map(strId).filter(Boolean);
        assigned.forEach((gateId) => socket.join(`gate:${companyId}:${gateId}`));
        if (user.role === 'security_supervisor' && assigned.length === 0) {
          socket.join(`company:${companyId}:supervisors`);
        }
      }
    }
  });

  return io;
}

function getIO() {
  return io;
}

function closeRealtime() {
  if (io) {
    io.close();
    io = null;
  }
  if (pubClient) {
    pubClient.quit().catch(() => {});
    pubClient = null;
  }
  if (subClient) {
    subClient.quit().catch(() => {});
    subClient = null;
  }
}

function emitToRooms(rooms, events, payload = {}) {
  if (!io) return;
  const uniqueRooms = [...new Set((rooms || []).filter(Boolean))];
  if (!uniqueRooms.length) return;
  const eventList = Array.isArray(events) ? events : [events];
  const data = { ...payload, at: payload.at || new Date().toISOString() };
  const target = io.to(uniqueRooms);
  eventList.forEach((ev) => target.emit(ev, data));
}

function emitScopedVisitorEvents({
  companyId,
  hostUserId,
  createdBy,
  approverId,
  gateIds = [],
  includeGates = false,
  staffEvents = ['visitor:updated'],
  gateEvents = [],
  payload = {},
}) {
  const cid = strId(companyId);
  if (!cid || !io) return;

  const staffRooms = [
    `company:${cid}:admins`,
    hostUserId ? `user:${cid}:${strId(hostUserId)}` : '',
    createdBy ? `user:${cid}:${strId(createdBy)}` : '',
    approverId ? `user:${cid}:${strId(approverId)}` : '',
  ];
  if (staffEvents.length) {
    emitToRooms(staffRooms, staffEvents, payload);
  }

  if (includeGates && gateEvents.length) {
    const gateRooms = [
      `company:${cid}:supervisors`,
      ...gateIds.map((g) => (g ? `gate:${cid}:${strId(g)}` : '')),
    ];
    emitToRooms(gateRooms, gateEvents, payload);
  }
}

function emitCompanyAdmins(companyId, event, payload = {}) {
  const cid = strId(companyId);
  if (!cid) return;
  emitToRooms([`company:${cid}:admins`], event, payload);
}

function emitSuperAdmin(event, payload = {}) {
  emitToRooms(['super_admin'], event, payload);
}

module.exports = {
  initRealtime,
  getIO,
  closeRealtime,
  emitToRooms,
  emitScopedVisitorEvents,
  emitCompanyAdmins,
  emitSuperAdmin,
};
