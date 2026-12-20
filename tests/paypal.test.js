'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./gasmock');
const { createFakePaypal } = require('./fakepaypal');

let n = 0;
function env0(extra) {
  const env = createEnv();
  env.run('setup');
  const pp = createFakePaypal();
  env.state.fetchHandler = pp.handler;
  env.ctx.saveSettings_(Object.assign({ bank_holder: 'Abi-Komitee Test', bank_iban: 'DE89 3704 0044 0532 0130 00', paypal_mode: 'automatisch' }, extra || {}), 'Test');
  env.ctx.clearSettingsCache_();
  assert.equal(env.ctx.adminSavePaypal_({ clientId: pp.st.clientId, secret: pp.st.secret }).ok, true);
  return { env, pp };
}
function place(env, qty, method) {
  n++;
  const r = env.run('api_placeOrder', {
    lang: 'de', student: 'Schüler Paypal' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[n % 26] + n, qty,
    tickets: Array.from({ length: qty }, (_, i) => ({ guest: 'Gast Person' + i, food: 'all', allergies: '', consent: false })),
    name: 'Eltern Teil', email: 'p' + n + '@example.com', email2: 'p' + n + '@example.com', method: method || 'paypal', submitId: 'pp' + n + Math.random()
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}
const status = (env, code) => env.ctx.findOrder_(code).status;
/** Parameter aus der Rücksprung-Adresse, wie doGet sie bekommt. */
const params = (url) => Object.fromEntries(new URL(url).searchParams.entries());

test('Ganzer Ablauf: Start → PayPal bestätigt → Rückkehr → bezahlt, Tickets per Mail', () => {
  const { env, pp } = env0();
  assert.ok(env.ctx.publicInfo_('de').methods.includes('paypal'));
  const r = place(env, 2);
  assert.equal(env.run('api_getOrder', r.code, r.key, 'de').order.paypalApi, true);

  const s = env.run('api_paypalStart', r.code, r.key, 'de');
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.match(s.approveUrl, /sandbox\.paypal\.com\/checkoutnow\?token=PP/);
  const ppOrder = pp.lastOrder();
  // Betrag kommt aus dem Sheet, nicht aus dem Browser; keine Gebühr
  assert.equal(ppOrder.purchase_units[0].amount.value, '200.00');
  assert.equal(ppOrder.purchase_units[0].custom_id, r.code);
  assert.equal(ppOrder._ctx.shipping_preference, 'NO_SHIPPING');
  assert.ok(pp.st.calls.every((c) => c.host === 'api-m.sandbox.paypal.com'));
  assert.equal(env.ctx.findOrder_(r.code).ppOrderId, ppOrder.id);

  // Gast bestätigt bei PayPal und kommt zurück auf die Bestellseite
  const back = params(pp.approve(ppOrder.id));
  assert.equal(back.v, 'order'); assert.equal(back.code, r.code); assert.equal(back.pp, 'return');
  const html = env.ctx.doGet({ parameter: back }).getContent();
  assert.match(html, /"pp":"return"/);
  const mailsBefore = env.state.mails.length;
  const c = env.run('api_paypalCapture', back.code, back.key, 'de');
  assert.equal(c.state, 'paid', JSON.stringify(c));
  assert.equal(c.order.status, 'paid');
  assert.equal(c.order.tickets.length, 2);
  const o = env.ctx.findOrder_(r.code);
  assert.equal(o.status, 'bezahlt');
  assert.match(o.ppCaptureId, /^CAP/);
  assert.equal(env.state.mails.length, mailsBefore + 1, 'Tickets per Mail');

  // Doppelt aufgerufen (Doppelklick, Seite neu geladen): bleibt EINE Buchung
  assert.equal(env.run('api_paypalCapture', r.code, r.key, 'de').state, 'paid');
  assert.equal(env.state.mails.length, mailsBefore + 1);
  assert.equal(env.rows('Protokoll').filter((x) => x.Aktion === 'Als bezahlt gebucht').length, 1);
  assert.equal(pp.st.calls.filter((x) => x.path.endsWith('/capture')).length, 1);
});

test('Browser vor der Rückkehr geschlossen: der stündliche Lauf bucht nach', () => {
  const { env, pp } = env0();
  const r = place(env, 1);
  env.run('api_paypalStart', r.code, r.key, 'de');
  pp.approve(pp.lastOrder().id);
  assert.equal(status(env, r.code), 'offen');
  env.run('cronHourly');
  assert.equal(status(env, r.code), 'bezahlt');
  env.run('cronHourly');
  assert.equal(env.rows('Protokoll').filter((x) => x.Aktion === 'Als bezahlt gebucht').length, 1);
});

test('ORDER_ALREADY_CAPTURED (z. B. zweiter Tab) wird als bezahlt erkannt', () => {
  const { env, pp } = env0();
  const r = place(env, 1);
  env.run('api_paypalStart', r.code, r.key, 'de');
  const id = pp.lastOrder().id;
  pp.approve(id);
  // Ein anderer Vorgang hat schon eingezogen, ohne dass wir buchen konnten
  const tok = [...pp.st.tokens][0];
  pp.handler('https://api-m.sandbox.paypal.com/v2/checkout/orders/' + id + '/capture', { method: 'post', headers: { Authorization: 'Bearer ' + tok, 'PayPal-Request-Id': 'fremd' } });
  pp.st.orders[id].status = 'APPROVED'; // GET liefert noch APPROVED (Wettlauf) …
  const realGet = pp.handler;
  let first = true;
  env.state.fetchHandler = (url, o) => {
    if (/\/capture$/.test(url) && first) { first = false; pp.st.orders[id].status = 'COMPLETED'; }
    return realGet(url, o);
  };
  const c = env.run('api_paypalCapture', r.code, r.key, 'de');
  assert.equal(c.state, 'paid', JSON.stringify(c));
  assert.equal(status(env, r.code), 'bezahlt');
});

test('Abbruch, Ablehnung und noch nicht bestätigt', () => {
  const { env, pp } = env0();
  const r = place(env, 1);
  const s1 = env.run('api_paypalStart', r.code, r.key, 'de');
  const id1 = pp.lastOrder().id;
  // Abbruch: Rückkehr mit pp=cancel → nichts gebucht, gleiche PayPal-Order wird wiederverwendet
  assert.equal(params(pp.cancelUrl(id1)).pp, 'cancel');
  assert.equal(env.run('api_paypalCapture', r.code, r.key, 'de').state, 'notApproved');
  const s2 = env.run('api_paypalStart', r.code, r.key, 'de');
  assert.equal(s2.approveUrl, s1.approveUrl);
  assert.equal(Object.keys(pp.st.orders).length, 1);
  // Ablehnung → nächster Start legt eine neue PayPal-Order an
  pp.approve(id1);
  pp.st.declineNext = true;
  assert.equal(env.run('api_paypalCapture', r.code, r.key, 'de').state, 'declined');
  assert.equal(env.ctx.findOrder_(r.code).ppOrderId, '');
  const s3 = env.run('api_paypalStart', r.code, r.key, 'de');
  assert.notEqual(s3.approveUrl, s1.approveUrl);
  pp.approve(pp.lastOrder().id);
  assert.equal(env.run('api_paypalCapture', r.code, r.key, 'de').state, 'paid');
});

test('Falscher Betrag oder Zahlung in Prüfung: nichts gebucht, Notiz für das Team', () => {
  const { env, pp } = env0();
  const r = place(env, 2);
  env.run('api_paypalStart', r.code, r.key, 'de');
  pp.approve(pp.lastOrder().id);
  pp.st.captureAmount = '1.00';
  assert.equal(env.run('api_paypalCapture', r.code, r.key, 'de').state, 'mismatch');
  assert.equal(status(env, r.code), 'offen');
  assert.match(env.ctx.findOrder_(r.code).note, /passt nicht.*1\.00 EUR/);
  // Notiz nicht bei jedem Lauf erneut
  env.run('cronHourly');
  assert.equal(env.ctx.findOrder_(r.code).note.match(/passt nicht/g).length, 1);

  const r2 = place(env, 1);
  pp.st.captureAmount = null; pp.st.captureStatus = 'PENDING';
  env.run('api_paypalStart', r2.code, r2.key, 'de');
  pp.approve(pp.lastOrder().id);
  assert.equal(env.run('api_paypalCapture', r2.code, r2.key, 'de').state, 'pending');
  assert.equal(status(env, r2.code), 'offen');
});

test('Sicherheit: Schlüssel nötig, kein Betrag vom Browser, Secret nie in Sheet/Antworten', () => {
  const { env, pp } = env0();
  const r = place(env, 1);
  assert.equal(env.run('api_paypalStart', r.code, 'falsch', 'de').code, 'notfound');
  assert.equal(env.run('api_paypalCapture', r.code, 'falsch', 'de').code, 'notfound');
  const s = env.run('api_paypalStart', r.code, r.key, 'de', { amount: 0.01 });
  assert.equal(s.ok, true);
  assert.equal(pp.lastOrder().purchase_units[0].amount.value, '100.00');
  const dump = JSON.stringify(env.state.sheets.map((sh) => sh._data)) + JSON.stringify(env.run('api_admin', env.run('api_adminLogin', env.state.props.ADMIN_CODE, 'x').token, 'settings', {}));
  assert.ok(!dump.includes(pp.st.secret), 'Secret taucht nirgends auf');
  assert.ok(!dump.includes(pp.st.clientId), 'Client-ID taucht nicht vollständig auf');
  // Stornierte Bestellung kann nicht mehr bezahlt werden
  env.ctx.cancelOrder_(r.code, { mail: false });
  assert.equal(env.run('api_paypalStart', r.code, r.key, 'de').code, 'paypal_closed');
});

test('Sandbox nur für Testbestellungen; falsche Zugangsdaten melden sich verständlich', () => {
  const { env, pp } = env0();
  env.setSetting('test_mode', 'nein');
  assert.ok(!env.ctx.publicInfo_('de').methods.includes('paypal'), 'echte Gäste sehen Sandbox-PayPal nicht');
  const adm = env.run('api_adminLogin', env.state.props.ADMIN_CODE, 'x').token;
  assert.ok(env.run('api_admin', adm, 'overview', {}).warnings.some((w) => /sandbox/.test(w)));
  env.setSetting('paypal_env', 'live');
  assert.ok(env.ctx.publicInfo_('de').methods.includes('paypal'));
  const r = place(env, 1);
  env.run('api_paypalStart', r.code, r.key, 'de');
  assert.equal(pp.st.calls.at(-1).host, 'api-m.paypal.com', 'live-Adresse');

  assert.equal(env.run('api_admin', adm, 'paypalTest', {}).ok, true);
  env.ctx.adminSavePaypal_({ clientId: pp.st.clientId, secret: 'FalschesSecret_0123456789abcdef' });
  const t = env.run('api_admin', adm, 'paypalTest', {});
  assert.equal(t.ok, false);
  assert.match(t.error, /Client-ID\/Secret und Umgebung/);
  const r2 = place(env, 1);
  const g = env.run('api_paypalStart', r2.code, r2.key, 'de');
  assert.equal(g.code, 'paypal_failed');
  assert.ok(!JSON.stringify(g).includes('HTTP'), 'Gast sieht keine technischen Details');
});

test('PayPal nicht erreichbar: verständliche Meldung, Bestellung bleibt offen; Team kann einzeln prüfen', () => {
  const { env, pp } = env0();
  const r = place(env, 1);
  env.run('api_paypalStart', r.code, r.key, 'de');
  pp.approve(pp.lastOrder().id);
  pp.st.down = true;
  const c = env.run('api_paypalCapture', r.code, r.key, 'de');
  assert.equal(c.ok, false);
  assert.match(c.error, /nicht doppelt zahlen/);
  env.run('cronHourly'); // darf nicht abstürzen
  pp.st.down = false;
  const adm = env.run('api_adminLogin', env.state.props.ADMIN_CODE, 'x').token;
  const chk = env.run('api_admin', adm, 'paypalCheck', { code: r.code });
  assert.equal(chk.state, 'paid');
  assert.equal(status(env, r.code), 'bezahlt');
});
