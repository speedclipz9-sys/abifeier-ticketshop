'use strict';
/**
 * Nachgebautes PayPal (Orders API v2) für Tests und die lokale Vorschau.
 * Bildet nur das ab, was der Shop benutzt – inklusive Idempotenz über
 * PayPal-Request-Id und den typischen Fehlern.
 */
function createFakePaypal(opts) {
  opts = opts || {};
  const st = {
    clientId: opts.clientId || 'AFakeClientId_0123456789abcdefghijklmnopqrstuvwxyz',
    secret: opts.secret || 'EFakeSecret_0123456789abcdefghijklmnopqrstuvwxyz',
    approveBase: opts.approveBase || 'https://www.sandbox.paypal.com/checkoutnow',
    orders: {}, byRequest: {}, tokens: new Set(), n: 0,
    calls: [], declineNext: false, captureStatus: 'COMPLETED', captureAmount: null, failCreate: false, down: false
  };
  const json = (code, body) => ({ code, body });
  const err = (code, name, issue) => json(code, { name, details: issue ? [{ issue }] : [], message: name });

  function handler(url, o) {
    const u = new URL(url);
    const method = String(o.method || 'get').toUpperCase();
    const h = o.headers || {};
    st.calls.push({ method, path: u.pathname, host: u.host, requestId: h['PayPal-Request-Id'] });
    if (st.down) return json(503, { name: 'SERVICE_UNAVAILABLE' });
    if (u.pathname === '/v1/oauth2/token') {
      const expect = 'Basic ' + Buffer.from(st.clientId + ':' + st.secret).toString('base64');
      if (h.Authorization !== expect) return json(401, { error: 'invalid_client' });
      const t = 'A21AA' + (++st.n) + 'tok';
      st.tokens.add(t);
      return json(200, { access_token: t, token_type: 'Bearer', expires_in: 32400 });
    }
    const bearer = String(h.Authorization || '').replace(/^Bearer /, '');
    if (!st.tokens.has(bearer)) return json(401, { name: 'AUTHENTICATION_FAILURE' });
    const rid = h['PayPal-Request-Id'];
    if (rid && st.byRequest[rid]) return st.byRequest[rid];
    let res;
    let m;
    if (method === 'POST' && u.pathname === '/v2/checkout/orders') {
      if (st.failCreate) return err(500, 'INTERNAL_SERVER_ERROR');
      const b = JSON.parse(o.payload);
      const id = 'PP' + String(1000000 + (++st.n)) + 'X';
      const order = {
        id, status: 'PAYER_ACTION_REQUIRED', intent: b.intent,
        purchase_units: b.purchase_units.map((p) => ({ reference_id: p.reference_id, custom_id: p.custom_id, amount: p.amount, description: p.description })),
        _ctx: b.payment_source.paypal.experience_context,
        links: [{ rel: 'self', href: 'https://api/' + id }, { rel: 'payer-action', href: st.approveBase + '?token=' + id }]
      };
      st.orders[id] = order;
      res = json(200, pub(order));
    } else if ((m = /^\/v2\/checkout\/orders\/([^/]+)$/.exec(u.pathname)) && method === 'GET') {
      const order = st.orders[decodeURIComponent(m[1])];
      res = order ? json(200, pub(order)) : err(404, 'RESOURCE_NOT_FOUND', 'INVALID_RESOURCE_ID');
    } else if ((m = /^\/v2\/checkout\/orders\/([^/]+)\/capture$/.exec(u.pathname)) && method === 'POST') {
      const order = st.orders[decodeURIComponent(m[1])];
      if (!order) res = err(404, 'RESOURCE_NOT_FOUND', 'INVALID_RESOURCE_ID');
      else if (order.status === 'COMPLETED') res = err(422, 'UNPROCESSABLE_ENTITY', 'ORDER_ALREADY_CAPTURED');
      else if (order.status !== 'APPROVED') res = err(422, 'UNPROCESSABLE_ENTITY', 'ORDER_NOT_APPROVED');
      else if (st.declineNext) { st.declineNext = false; res = err(422, 'UNPROCESSABLE_ENTITY', 'INSTRUMENT_DECLINED'); }
      else {
        order.status = 'COMPLETED';
        const pu = order.purchase_units[0];
        pu.payments = { captures: [{ id: 'CAP' + (++st.n), status: st.captureStatus, custom_id: pu.custom_id,
          amount: st.captureAmount ? { currency_code: 'EUR', value: st.captureAmount } : { currency_code: pu.amount.currency_code, value: pu.amount.value } }] };
        res = json(201, pub(order));
      }
    } else {
      res = err(404, 'NOT_FOUND');
    }
    if (rid && res.code < 500) st.byRequest[rid] = res;
    return res;
  }
  function pub(order) { const c = JSON.parse(JSON.stringify(order)); delete c._ctx; return c; }

  return {
    st, handler,
    /** Gast bestätigt bei PayPal; gibt die Rücksprung-Adresse zurück. */
    approve(id) {
      const order = st.orders[id];
      if (order.status === 'PAYER_ACTION_REQUIRED') order.status = 'APPROVED';
      return order._ctx.return_url + '&token=' + id + '&PayerID=FAKEPAYER';
    },
    cancelUrl(id) { return st.orders[id]._ctx.cancel_url + '&token=' + id; },
    lastOrder() { const ids = Object.keys(st.orders); return st.orders[ids[ids.length - 1]]; }
  };
}

module.exports = { createFakePaypal };
