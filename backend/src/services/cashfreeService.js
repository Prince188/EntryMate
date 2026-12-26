const crypto = require('crypto');
const { ApiError } = require('../utils/helpers');
const { CircuitBreaker } = require('../utils/circuitBreaker');
const { registerCircuitBreaker } = require('./metricsService');
const { triggerAlert } = require('./alertService');

/**
 * Cashfree Payment Gateway v3 REST wrapper (API version 2023-08-01).
 * Protected with AbortSignal timeouts and a CircuitBreaker with automated alerts.
 */
const API_VERSION = '2023-08-01';

const cashfreeBreaker = new CircuitBreaker('cashfree', {
  failureThreshold: 5,
  resetTimeoutMs: 30000,
  callTimeoutMs: Number(process.env.CASHFREE_TIMEOUT_MS || 10000),
  onStateChange: ({ breaker, to, reason }) => {
    if (to === 'OPEN') {
      triggerAlert({
        type: 'circuit_open',
        severity: 'critical',
        title: `Circuit breaker opened: ${breaker}`,
        message: `Cashfree payment gateway calls are failing (${reason})`,
        details: { breaker, reason },
        dedupeKey: `circuit:${breaker}`,
      }).catch(() => {});
    }
  },
});
registerCircuitBreaker(cashfreeBreaker);

function isCashfreeConfigured() {
  return Boolean(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY);
}

function cashfreeEnv() {
  return process.env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox';
}

function getBaseUrl() {
  return cashfreeEnv() === 'production'
    ? 'https://api.cashfree.com/pg'
    : 'https://sandbox.cashfree.com/pg';
}

function requestHeaders() {
  return {
    'x-client-id': process.env.CASHFREE_APP_ID || '',
    'x-client-secret': process.env.CASHFREE_SECRET_KEY || '',
    'x-api-version': API_VERSION,
    'Content-Type': 'application/json',
  };
}

async function cashfreeRequest(path, options = {}) {
  if (!isCashfreeConfigured()) {
    throw new ApiError(503, 'Cashfree payment gateway is not configured', 'CASHFREE_NOT_CONFIGURED');
  }
  const timeoutMs = Number(process.env.CASHFREE_TIMEOUT_MS || 10000);
  try {
    return await cashfreeBreaker.exec(async () => {
      const res = await fetch(`${getBaseUrl()}${path}`, {
        ...options,
        signal: AbortSignal.timeout(timeoutMs),
        headers: { ...requestHeaders(), ...(options.headers || {}) },
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
      if (!res.ok) {
        const message = data?.message || data?.error_description || `Cashfree request failed (${res.status})`;
        const err = new ApiError(res.status >= 500 ? 502 : 400, message, 'CASHFREE_ERROR');
        err.upstreamStatus = res.status;
        throw err;
      }
      return data;
    }, {
      timeoutMs,
      // Do not trip circuit breaker on 4xx client/validation responses
      isFailure: (err) => !(err instanceof ApiError && err.upstreamStatus && err.upstreamStatus < 500),
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err?.code === 'CIRCUIT_OPEN') {
      throw new ApiError(503, 'Payment gateway is temporarily unavailable. Please retry in a moment.', 'CASHFREE_UNAVAILABLE');
    }
    if (err?.code === 'UPSTREAM_TIMEOUT' || err?.name === 'TimeoutError') {
      throw new ApiError(504, 'Payment gateway request timed out. Please retry.', 'CASHFREE_TIMEOUT');
    }
    throw new ApiError(502, `Cashfree request failed: ${err.message}`, 'CASHFREE_ERROR');
  }
}

async function createOrder({ orderId, orderAmount, customerDetails, orderMeta, orderNote }) {
  const body = {
    order_id: orderId,
    order_amount: Number(orderAmount),
    order_currency: 'INR',
    customer_details: customerDetails,
    ...(orderMeta ? { order_meta: orderMeta } : {}),
    ...(orderNote ? { order_note: orderNote } : {}),
  };
  const data = await cashfreeRequest('/orders', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return {
    cfOrderId: data?.cf_order_id != null ? String(data.cf_order_id) : '',
    paymentSessionId: data?.payment_session_id || '',
    orderStatus: data?.order_status || '',
  };
}

async function fetchOrderStatus(orderId) {
  const encoded = encodeURIComponent(orderId);
  const [order, payments] = await Promise.all([
    cashfreeRequest(`/orders/${encoded}`, { method: 'GET' }),
    cashfreeRequest(`/orders/${encoded}/payments`, { method: 'GET' }).catch(() => []),
  ]);
  const list = Array.isArray(payments) ? payments : [];
  const success = list.find((p) => String(p?.payment_status || '').toUpperCase() === 'SUCCESS');
  const latest = success || list[0] || null;
  return {
    orderStatus: order?.order_status || '',
    orderAmount: Number(order?.order_amount ?? 0),
    cfPaymentId: latest?.cf_payment_id != null ? String(latest.cf_payment_id) : '',
    paymentStatus: latest?.payment_status || '',
    paymentMessage: latest?.payment_message || '',
  };
}

function verifyWebhookSignature(rawBodyBuffer, timestamp, signatureHeader) {
  const secret = process.env.CASHFREE_WEBHOOK_SECRET || process.env.CASHFREE_SECRET_KEY;
  if (!secret || !timestamp || !signatureHeader || !rawBodyBuffer) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(String(timestamp) + Buffer.from(rawBodyBuffer).toString('utf8'))
    .digest('base64');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(String(signatureHeader), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

module.exports = {
  isCashfreeConfigured,
  cashfreeEnv,
  getBaseUrl,
  createOrder,
  fetchOrderStatus,
  verifyWebhookSignature,
  cashfreeBreaker,
};
