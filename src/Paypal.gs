/**
 * PayPal Variante A: Orders API v2 („automatisch“).
 *
 * Ablauf: Gast tippt auf der Bestellseite „Weiter zu PayPal“ → der Server legt
 * bei PayPal eine Order über den Betrag AUS DEM SHEET an (der Browser schickt
 * keinen Betrag) → Gast bestätigt bei PayPal → PayPal schickt ihn zurück auf
 * die Bestellseite (…&pp=return) → der Server zieht die Zahlung ein (capture),
 * prüft Betrag, Währung und Bestellcode und bucht „bezahlt“.
 *
 * - Keine Webhooks (doPost sieht keine Header). Wer den Browser nach der
 *   Bestätigung schließt, wird vom stündlichen Lauf erfasst (paypalSweep_).
 * - Doppelte Aufrufe sind harmlos: PayPal-Request-Id macht Anlegen und
 *   Einziehen idempotent, ORDER_ALREADY_CAPTURED wird erkannt, markPaid_
 *   bucht nur einmal.
 * - Client-ID und Secret liegen NUR in den Script Properties.
 * - Das Tool erstattet nie Geld. Erstattungen macht das Orga-Team in PayPal.
 */

function paypalBase_(s) {
  return (s || getSettings_()).paypal_env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

/** PayPal „automatisch“ ist für diese Bestellung nutzbar? Sandbox nur für Testbestellungen. */
function paypalApiUsable_(s, o) {
  if (s.paypal_mode !== 'automatisch' || !paypalConfigured_()) return false;
  if (s.paypal_env === 'live') return true;
  return o ? isTest_(o) : !!s.test_mode;
}

function paypalToken_(s, fresh) {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty(PROP_.PAYPAL_CLIENT_ID), secret = p.getProperty(PROP_.PAYPAL_SECRET);
  if (!id || !secret) throw new Error('PayPal: Client-ID/Secret fehlen');
  var cache = CacheService.getScriptCache();
  // Schlüssel hängt von Umgebung + Zugangsdaten ab: neue Zugangsdaten → neues Token
  var ck = 'pptok:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s.paypal_env + '|' + id + '|' + secret)).slice(0, 24);
  if (!fresh) { var c = cache.get(ck); if (c) return c; }
  var r = UrlFetchApp.fetch(paypalBase_(s) + '/v1/oauth2/token', {
    method: 'post', muteHttpExceptions: true,
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(id + ':' + secret), Accept: 'application/json' },
    payload: { grant_type: 'client_credentials' }
  });
  var code = r.getResponseCode();
  var body = safeJson_(r.getContentText());
  if (code !== 200 || !body.access_token) {
    throw new Error('PayPal-Anmeldung fehlgeschlagen (HTTP ' + code + ', ' + (body.error || '') + '). Client-ID/Secret und Umgebung (sandbox/live) prüfen.');
  }
  var ttl = Math.max(60, Math.min(21600, Number(body.expires_in || 3600) - 300));
  cache.put(ck, body.access_token, ttl);
  return body.access_token;
}

function safeJson_(t) { try { return JSON.parse(t) || {}; } catch (e) { return {}; } }

/** Aufruf der PayPal-API. Gibt {code, body} zurück; wirft nur bei Netzwerkfehlern. */
function paypalFetch_(s, method, path, payload, requestId) {
  function go(fresh) {
    var headers = { Authorization: 'Bearer ' + paypalToken_(s, fresh), Accept: 'application/json', Prefer: 'return=representation' };
    if (requestId) headers['PayPal-Request-Id'] = requestId;
    var opts = { method: method, muteHttpExceptions: true, headers: headers, contentType: 'application/json' };
    if (payload !== undefined) opts.payload = JSON.stringify(payload);
    var r = UrlFetchApp.fetch(paypalBase_(s) + path, opts);
    return { code: r.getResponseCode(), body: safeJson_(r.getContentText()) };
  }
  var res = go(false);
  if (res.code === 401) res = go(true);
  return res;
}

function paypalIssue_(res) {
  var d = res.body && res.body.details;
  return (d && d[0] && d[0].issue) || res.body.name || ('HTTP_' + res.code);
}

function cents_(v) { return Math.round(Number(v) * 100); }

/** Gast startet die Zahlung. Gibt die PayPal-Adresse zurück, die der Browser öffnet. */
function api_paypalStart(code, key, lang) {
  lang = lang_(lang);
  return apiWrap_(lang, function () {
    var s = getSettings_();
    var o = findOrderWithKey_(code, key);
    if (!o) throw userError_('notfound');
    if (o.status === STATUS_.PAID) return { ok: true, paid: true };
    if (o.status !== STATUS_.OPEN) throw userError_('paypal_closed');
    if (!paypalApiUsable_(s, o)) throw userError_('paypal_unavailable');
    var res = withLock_(function () {
      try { return paypalStartLocked_(s, o.code, lang); } catch (e) { return { error: String(e && e.message || e) }; }
    });
    if (res.error) { log_('PayPal Fehler', o.code, res.error, 'PayPal'); throw userError_('paypal_failed'); }
    return res;
  });
}

function paypalStartLocked_(s, code, lang) {
  var o = findOrder_(code);
  if (o.status === STATUS_.PAID) return { ok: true, paid: true };
  // Schon eine PayPal-Order vorhanden? Wiederverwenden, solange sie offen ist und der Betrag stimmt.
  if (o.ppOrderId) {
    var g = paypalFetch_(s, 'get', '/v2/checkout/orders/' + encodeURIComponent(o.ppOrderId));
    if (g.code === 200) {
      var st = g.body.status;
      var pu = (g.body.purchase_units || [])[0] || {};
      var sameAmount = pu.amount && cents_(pu.amount.value) === cents_(o.amount);
      if (st === 'COMPLETED' || st === 'APPROVED') return { ok: true, capture: true };
      if (sameAmount && (st === 'CREATED' || st === 'PAYER_ACTION_REQUIRED')) {
        var link0 = approveLink_(g.body);
        if (link0) return { ok: true, approveUrl: link0 };
      }
    }
  }
  var attempt = Number(CacheService.getScriptCache().get('ppatt:' + o.code) || 0) + 1;
  CacheService.getScriptCache().put('ppatt:' + o.code, String(attempt), 21600);
  var c = paypalFetch_(s, 'post', '/v2/checkout/orders', paypalOrderBody_(s, o, lang), 'create-' + o.code + '-' + o.key.slice(0, 6) + '-' + attempt);
  if (c.code !== 200 && c.code !== 201) return { error: 'Anlegen fehlgeschlagen: ' + paypalIssue_(c) };
  var link = approveLink_(c.body);
  if (!c.body.id || !link) return { error: 'Antwort ohne Freigabe-Link' };
  table_(SHEET_.ORDERS).update(o._row, { ppOrderId: c.body.id });
  SpreadsheetApp.flush();
  log_('PayPal-Zahlung gestartet', o.code, c.body.id, 'Gast');
  return { ok: true, approveUrl: link };
}

function approveLink_(body) {
  var links = body.links || [];
  for (var i = 0; i < links.length; i++) if (links[i].rel === 'payer-action' || links[i].rel === 'approve') return links[i].href;
  return null;
}

function paypalOrderBody_(s, o, lang) {
  var value = (cents_(o.amount) / 100).toFixed(2);
  var unit = (cents_(o.amount) / Number(o.qty) / 100).toFixed(2);
  var product = lang === 'en' ? s.product_name_en : s.product_name_de;
  var event = lang === 'en' ? s.event_name_en : s.event_name_de;
  var url = orderUrl_(o.code, o.key, lang);
  var item = { name: String(event + ' – ' + product).slice(0, 127), quantity: String(Number(o.qty)), unit_amount: { currency_code: 'EUR', value: unit }, category: 'DIGITAL_GOODS' };
  var sameSum = cents_(unit) * Number(o.qty) === cents_(o.amount);
  return {
    intent: 'CAPTURE',
    purchase_units: [{
      reference_id: o.code,
      custom_id: o.code,
      description: String(event + ' · ' + o.code).slice(0, 127),
      soft_descriptor: 'ABIFEIER',
      amount: sameSum ? { currency_code: 'EUR', value: value, breakdown: { item_total: { currency_code: 'EUR', value: value } } } : { currency_code: 'EUR', value: value },
      items: sameSum ? [item] : undefined
    }],
    payment_source: {
      paypal: {
        experience_context: {
          brand_name: String(s.org_name || 'Abifeier').slice(0, 127),
          locale: lang === 'en' ? 'en-DE' : 'de-DE',
          landing_page: 'LOGIN',
          shipping_preference: 'NO_SHIPPING',
          user_action: 'PAY_NOW',
          return_url: url + '&pp=return',
          cancel_url: url + '&pp=cancel'
        }
      }
    }
  };
}

/** Nach der Rückkehr von PayPal: Zahlung einziehen und buchen. */
function api_paypalCapture(code, key, lang) {
  lang = lang_(lang);
  return apiWrap_(lang, function () {
    var s = getSettings_();
    var o = findOrderWithKey_(code, key);
    if (!o) throw userError_('notfound');
    if (o.status === STATUS_.PAID) return { ok: true, state: 'paid', order: orderView_(findOrder_(o.code), lang) };
    if (!o.ppOrderId) return { ok: true, state: 'none' };
    if (!paypalConfigured_()) throw userError_('paypal_unavailable');
    var r;
    try { r = paypalSettle_(s, o, 'Gast'); } catch (e) { log_('PayPal Fehler', o.code, String(e && e.message || e), 'Gast'); r = { state: 'error' }; }
    if (r.state === 'error') throw userError_('paypal_failed');
    var out = { ok: true, state: r.state };
    if (r.state === 'paid') out.order = orderView_(findOrder_(o.code), lang);
    return out;
  });
}

/**
 * Prüft eine PayPal-Order und bucht sie, wenn das Geld da ist.
 * state: paid | pending | notApproved | declined | voided | mismatch | none | error
 */
function paypalSettle_(s, o, by) {
  var id = String(o.ppOrderId);
  var path = '/v2/checkout/orders/' + encodeURIComponent(id);
  var g = paypalFetch_(s, 'get', path);
  if (g.code === 404) return { state: 'none' };
  if (g.code !== 200) { log_('PayPal Fehler', o.code, 'Abruf: ' + paypalIssue_(g), by); return { state: 'error' }; }
  var order = g.body;
  var cur = findOrder_(o.code);
  if (order.status === 'APPROVED' && cur && cur.status === STATUS_.CANCELLED) {
    // Storniert: Geld gar nicht erst einziehen
    return { state: 'voided' };
  }
  if (order.status === 'APPROVED') {
    var c = paypalFetch_(s, 'post', path + '/capture', {}, 'capture-' + id);
    if (c.code === 200 || c.code === 201) order = c.body;
    else {
      var issue = paypalIssue_(c);
      if (issue === 'ORDER_ALREADY_CAPTURED') {
        var g2 = paypalFetch_(s, 'get', path);
        if (g2.code !== 200) return { state: 'error' };
        order = g2.body;
      } else if (issue === 'INSTRUMENT_DECLINED' || issue === 'PAYER_ACTION_REQUIRED') {
        log_('PayPal abgelehnt', o.code, issue, by);
        // Beim nächsten Versuch eine neue PayPal-Order anlegen
        withLock_(function () { var cur = findOrder_(o.code); if (cur && cur.ppOrderId === id && cur.status === STATUS_.OPEN) table_(SHEET_.ORDERS).update(cur._row, { ppOrderId: '' }); return {}; });
        return { state: 'declined' };
      } else if (issue === 'ORDER_NOT_APPROVED') {
        return { state: 'notApproved' };
      } else {
        log_('PayPal Fehler', o.code, 'Einziehen: ' + issue, by);
        return { state: 'error' };
      }
    }
  }
  if (order.status === 'CREATED' || order.status === 'PAYER_ACTION_REQUIRED' || order.status === 'SAVED') return { state: 'notApproved' };
  if (order.status === 'VOIDED') return { state: 'voided' };
  if (order.status !== 'COMPLETED') return { state: 'pending' };

  var pu = (order.purchase_units || [])[0] || {};
  var cap = ((pu.payments || {}).captures || [])[0];
  if (!cap) return { state: 'pending' };
  var ownCode = (pu.custom_id || cap.custom_id || pu.reference_id) === o.code;
  var amountOk = cap.amount && cap.amount.currency_code === 'EUR' && cents_(cap.amount.value) === cents_(o.amount);
  if (!ownCode || !amountOk) {
    var msg = 'PayPal-Zahlung passt nicht: ' + (cap.amount ? cap.amount.value + ' ' + cap.amount.currency_code : '?') + ' statt ' + money_(o.amount, 'de') + (ownCode ? '' : ', anderer Bestellcode');
    log_('PayPal prüfen', o.code, msg + ' · Capture ' + cap.id, by);
    noteOnce_(o.code, msg + ' (Capture ' + cap.id + ') – bitte von Hand prüfen');
    return { state: 'mismatch' };
  }
  if (cap.status === 'PENDING') {
    noteOnce_(o.code, 'PayPal-Zahlung in Prüfung bei PayPal (Capture ' + cap.id + ')');
    return { state: 'pending' };
  }
  if (cap.status !== 'COMPLETED') { log_('PayPal prüfen', o.code, 'Capture-Status ' + cap.status, by); return { state: cap.status === 'DECLINED' ? 'declined' : 'pending' }; }

  var res = markPaid_(o.code, { by: 'PayPal', source: 'PayPal', ppOrderId: id, ppCaptureId: cap.id });
  if (res.ok || res.already) {
    if (res.ok) table_(SHEET_.ORDERS).update(findOrder_(o.code)._row, { method: METHOD_.PAYPAL });
    return { state: 'paid' };
  }
  // Bezahlt, aber storniert/abgelaufen ohne freie Plätze: nicht verlieren, sondern melden
  log_('PayPal prüfen', o.code, 'Geld da, aber nicht buchbar: ' + res.error, by);
  noteOnce_(o.code, 'PayPal-Zahlung eingegangen (Capture ' + cap.id + '), aber nicht buchbar: ' + res.error + ' → bitte in PayPal erstatten');
  return { state: 'mismatch' };
}

function noteOnce_(code, text) {
  withLock_(function () {
    var o = findOrder_(code);
    if (o && String(o.note || '').indexOf(text) < 0) table_(SHEET_.ORDERS).update(o._row, { note: appendNote_(o, text) });
    return {};
  });
}

/** Stündlich: offene Bestellungen mit PayPal-Order nachprüfen (Browser zu früh geschlossen). */
function paypalSweep_() {
  var s = getSettings_();
  if (s.paypal_mode !== 'automatisch' || !paypalConfigured_()) return 0;
  var n = 0;
  var open = table_(SHEET_.ORDERS).readAll().filter(function (o) { return o.status === STATUS_.OPEN && o.ppOrderId; });
  for (var i = 0; i < open.length && i < 25; i++) {
    try { if (paypalSettle_(s, open[i], 'Automatik').state === 'paid') n++; }
    catch (e) { log_('PayPal Fehler', open[i].code, String(e), 'Automatik'); }
  }
  return n;
}

/** Manager-Seite: Verbindung testen (holt nur ein Zugangstoken). */
function adminPaypalTest_() {
  var s = getSettings_();
  if (!paypalConfigured_()) return { ok: false, error: 'Noch keine Client-ID/Secret hinterlegt.' };
  try {
    paypalToken_(s, true);
    return { ok: true, env: s.paypal_env, message: 'Verbindung zu PayPal (' + (s.paypal_env === 'live' ? 'LIVE – echtes Geld' : 'Sandbox – Test') + ') klappt.' };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

/** Manager-Seite: eine Bestellung bei PayPal nachprüfen. */
function adminPaypalCheck_(code) {
  var o = findOrder_(code);
  if (!o) return { ok: false, error: 'Bestellung nicht gefunden.' };
  if (!o.ppOrderId) return { ok: false, error: 'Zu dieser Bestellung gibt es keine PayPal-Zahlung.' };
  if (!paypalConfigured_()) return { ok: false, error: 'Keine PayPal-Zugangsdaten hinterlegt.' };
  var r;
  try { r = paypalSettle_(getSettings_(), o, 'Manager-Seite'); } catch (e) { return { ok: false, error: String(e.message || e) }; }
  var txt = { paid: 'Bezahlt – gebucht.', pending: 'Zahlung noch in Prüfung bei PayPal.', notApproved: 'Gast hat bei PayPal noch nicht bestätigt.',
    declined: 'Zahlung wurde abgelehnt.', voided: 'PayPal-Vorgang verfallen.', mismatch: 'Zahlung passt nicht – siehe Notiz/Protokoll.', none: 'PayPal kennt diese Order nicht (andere Umgebung?).', error: 'PayPal-Abfrage fehlgeschlagen – siehe Protokoll.' }[r.state];
  return { ok: true, state: r.state, message: txt };
}
