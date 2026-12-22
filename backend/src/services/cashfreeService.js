const crypto = require('crypto');
const { ApiError } = require('../utils/helpers');

/**
 * Cashfree Payment Gateway v3 REST wrapper (API version 2023-08-01).
 * All network calls are encapsulated here so controllers/tests can mock them.
 */
const API_VERSION = '2023-08-01';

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
  let res;
  try {
    res = await fetch(`${getBaseUrl()}${path}`, {
      ...options,
      headers: { ...requestHeaders(), ...(options.headers || {}) },
    });
  } catch (e) {
    throw new ApiError(502, `Cashfree request failed: ${e.message}`, 'CASHFREE_ERROR');
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    const message = data?.message || data?.error_description || `Cashfree request failed (${res.status})`;
    throw new ApiError(502, message, 'CASHFREE_ERROR');
  }
  return data;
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
};
