/**
 * Manager-Seite (?v=admin): Übersicht, Einstellungen, Abiturientenliste,
 * PayPal-Zugangsdaten. Alle Aktionen laufen über api_admin und prüfen die Anmeldung.
 */

var ADMIN_ACTIONS_ = {
  overview: function () { return adminOverview_(); },
  settings: function () { return adminSettings_(); },
  saveSettings: function (p) { return saveSettings_(p.changes || {}, 'Manager-Seite'); },
  students: function () { return adminStudents_(); },
  saveStudents: function (p) { return adminSaveStudents_(p.text); },
  savePaypal: function (p) { return adminSavePaypal_(p); },
  paypalTest: function () { return adminPaypalTest_(); },
  paypalCheck: function (p) { return adminPaypalCheck_(p.code); },
  orders: function () { return adminOrders_(); },
  testMail: function (p) { return adminTestMail_(p.to); },
  processQueue: function () { return { ok: true, sent: processMailQueue_() }; },
  orderDetail: function (p) { return adminOrderDetail_(p.code); },
  markPaid: function (p) { return markPaid_(p.code, { by: 'Manager-Seite', source: 'von Hand', note: cleanLine_(p.note, 200) }); },
  cancel: function (p) { return cancelOrder_(p.code, { by: 'Manager-Seite', source: 'Orga-Team', reason: p.reason, mail: p.mail !== false }); },
  refunded: function (p) { return markRefunded_(p.code, { by: 'Manager-Seite' }); },
  resend: function (p) { return resendTickets_(p.code, { by: 'Manager-Seite' }); },
  rename: function (p) { return renameGuest_(p.ticketId, p.name, { by: 'Manager-Seite' }); },
  bankPreview: function (p) { return bankPreview_(p.text); },
  checkinInfo: function () { return adminCheckinInfo_(); },
  waitlist: function () { return adminWaitlist_(); },
  waitlistInvite: function (p) { return waitlistInvite_(p.row, 'Manager-Seite'); },
  waitlistRemove: function (p) { return waitlistRemove_(p.row, 'Manager-Seite'); },
  broadcastPreview: function (p) { return adminBroadcastPreview_(p); },
  broadcastTest: function (p) { return adminBroadcastTest_(p); },
  broadcastSend: function (p) { return adminBroadcastSend_(p); },
  cleanupPreview: function () { return cleanupPreview_(); },
  cleanupRun: function (p) { return cleanupRun_(p.confirm, 'Manager-Seite'); },
  runAuto: function () { var r = autoPayments_(); r.lapsed = waitlistSweep_(); r.ok = true; return r; },
  bankBook: function (p) { return bankBook_(p.entries, 'Manager-Seite (Kontoauszug)'); },
  deleteTests: function (p) {
    if (p.confirm !== 'LÖSCHEN') return { ok: false, error: 'Bitte zur Bestätigung LÖSCHEN eingeben.' };
    return deleteTestOrders_('Manager-Seite');
  }
};

function adminOrderDetail_(code) {
  var o = findOrder_(code);
  if (!o) return { ok: false, error: 'Bestellung nicht gefunden.' };
  var d = function (x) { return x instanceof Date ? fd_(x, 'dd.MM.yyyy HH:mm') : ''; };
  return {
    ok: true,
    order: {
      code: o.code, status: o.status, test: isTest_(o), created: d(o.created), due: d(o.due), paidAt: d(o.paidAt),
      refundedAt: d(o.refundedAt), remindedAt: d(o.remindedAt), lang: o.lang, student: o.student, name: o.name, email: o.email,
      phone: o.phone, billName: o.billName, billAddress: o.billAddress, qty: Number(o.qty), amount: money_(o.amount, 'de'),
      amountNum: Number(o.amount), method: o.method, note: o.note, ppOrderId: o.ppOrderId, ppCaptureId: o.ppCaptureId,
      url: orderUrl_(o.code, o.key, lang_(o.lang))
    },
    tickets: ticketsOf_(o.code).map(function (t) {
      return { id: t.id, nr: Number(t.nr), guest: t.guest, food: t.food, allergies: t.allergies, checkin: d(t.checkin) };
    })
  };
}

function statsFor_(orders, tickets, test) {
  var st = { paidQty: 0, openQty: 0, revenue: 0, openAmount: 0, orders: 0, byStatus: {}, foodAll: 0, foodVeg: 0, foodAllPaid: 0, foodVegPaid: 0, allergies: [], refundsDue: 0 };
  var active = {};
  orders.forEach(function (o) {
    if (isTest_(o) !== test) return;
    st.orders++;
    st.byStatus[o.status] = (st.byStatus[o.status] || 0) + 1;
    if (o.status === STATUS_.PAID) { st.paidQty += Number(o.qty) || 0; st.revenue += Number(o.amount) || 0; }
    if (o.status === STATUS_.OPEN) { st.openQty += Number(o.qty) || 0; st.openAmount += Number(o.amount) || 0; }
    if (o.status === STATUS_.CANCELLED && o.paidAt && !o.refundedAt) st.refundsDue++;
    if (isActive_(o)) active[o.code] = o.status;
  });
  tickets.forEach(function (t) {
    var stt = active[t.code];
    if (!stt) return;
    var veg = t.food === FOOD_.VEG;
    if (veg) st.foodVeg++; else st.foodAll++;
    if (stt === STATUS_.PAID) { if (veg) st.foodVegPaid++; else st.foodAllPaid++; }
    if (t.allergies) st.allergies.push({ guest: t.guest, text: t.allergies, paid: stt === STATUS_.PAID });
  });
  return st;
}

function adminOverview_() {
  var s = getSettings_();
  var orders = table_(SHEET_.ORDERS).readAll();
  var tickets = table_(SHEET_.TICKETS).readAll();
  var queue = table_(SHEET_.QUEUE).readAll().filter(function (r) { return r.status === 'wartet'; }).length;
  var warnings = [];
  SETTINGS_DEF_.forEach(function (d) {
    if (String(s._raw[d[0]]).indexOf('BITTE EINTRAGEN') >= 0) warnings.push('Noch offen: ' + d[1]);
  });
  if (!shopUrl_()) warnings.push('Shop-Link fehlt (Einstellungen → Technik).');
  if (!studentList_().length) warnings.push('Die Abiturientenliste ist leer – jeder eingegebene Name wird akzeptiert.');
  if (s.paypal_mode === 'automatisch' && !paypalConfigured_()) warnings.push('PayPal automatisch ist gewählt, aber Client-ID/Secret fehlen.');
  if (s.paypal_mode === 'automatisch' && paypalConfigured_() && s.paypal_env !== 'live' && !s.test_mode) warnings.push('PayPal steht noch auf „sandbox“ (Test). Echte Gäste sehen PayPal deshalb nicht. Für den Verkauf: Live-Zugangsdaten eintragen und PayPal-Umgebung auf „live“ stellen.');
  if (s.paypal_mode === 'automatisch' && s.paypal_env === 'live' && s.test_mode) warnings.push('Achtung: PayPal steht auf „live“ – auch Testbestellungen mit PayPal kosten echtes Geld.');
  var av = availability_(s, orders);
  return {
    ok: true,
    test: !!s.test_mode, shopOpen: saleState_(s), quota: s.quota, available: av.available,
    real: statsFor_(orders, tickets, false), testStats: statsFor_(orders, tickets, true),
    mailQuota: mailQuota_(), queue: queue, warnings: warnings,
    shopUrl: shopUrl_(), version: APP_VERSION_
  };
}

function adminSettings_() {
  var s = getSettings_();
  return {
    ok: true,
    groups: SETTINGS_GROUPS_.map(function (g) {
      return {
        id: g[0], label: g[1],
        fields: SETTINGS_DEF_.filter(function (d) { return d[4] === g[0]; }).map(function (d) {
          var v = settingDisplay_(d[3], s._raw[d[0]]);
          return { key: d[0], label: d[1], type: d[3], hint: d[5], value: isPlaceholder_(v) && v ? '' : v, placeholder: String(v).indexOf('BITTE EINTRAGEN') >= 0 };
        })
      };
    }),
    paypalConfigured: paypalConfigured_(),
    paypalClientIdHint: (function () {
      var id = PropertiesService.getScriptProperties().getProperty(PROP_.PAYPAL_CLIENT_ID) || '';
      return id ? id.slice(0, 6) + '…' + id.slice(-4) : '';
    })()
  };
}

function adminStudents_() {
  var s = getSettings_();
  var list = studentList_();
  var orders = table_(SHEET_.ORDERS).readAll();
  var test = !!s.test_mode;
  return {
    ok: true, max: s.max_per_student,
    students: list.map(function (n) { return { name: n, taken: studentTaken_(n, orders, test) }; }),
    unknown: (function () {
      // Bestellungen mit Namen, die (nicht mehr) in der Liste stehen
      var known = {};
      list.forEach(function (n) { known[normName_(n)] = true; });
      var u = {};
      orders.forEach(function (o) {
        if (isActive_(o) && isTest_(o) === test && !known[normName_(o.student)]) u[o.student] = (u[o.student] || 0) + Number(o.qty);
      });
      return Object.keys(u).map(function (k) { return { name: k, taken: u[k] }; });
    })()
  };
}

function adminSaveStudents_(text) {
  var lines = String(text || '').split(/\r?\n/).map(function (l) { return cleanLine_(l, 80); }).filter(String);
  var seen = {}, unique = [];
  lines.forEach(function (l) { var n = normName_(l); if (n && !seen[n]) { seen[n] = true; unique.push(l); } });
  var sh = ss_().getSheetByName(SHEET_.STUDENTS);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(1, sh.getLastColumn())).clearContent();
  table_(SHEET_.STUDENTS).append(unique.map(function (n) { return { name: n }; }));
  log_('Abiturientenliste gespeichert', '', unique.length + ' Namen', 'Manager-Seite');
  return { ok: true, count: unique.length, duplicates: lines.length - unique.length };
}

/** PayPal-Zugangsdaten landen nur in den Script Properties – nie im Sheet. */
function adminSavePaypal_(p) {
  var props = PropertiesService.getScriptProperties();
  if (p.clear) {
    props.deleteProperty(PROP_.PAYPAL_CLIENT_ID);
    props.deleteProperty(PROP_.PAYPAL_SECRET);
    log_('PayPal-Zugangsdaten gelöscht', '', '', 'Manager-Seite');
    return { ok: true, configured: false };
  }
  var id = cleanLine_(p.clientId, 200), secret = cleanLine_(p.secret, 200);
  if (!/^[A-Za-z0-9_-]{20,}$/.test(id) || !/^[A-Za-z0-9_-]{20,}$/.test(secret)) {
    return { ok: false, error: 'Client-ID und Secret sehen nicht vollständig aus. Bitte genau aus dem PayPal-Entwicklerbereich kopieren.' };
  }
  props.setProperty(PROP_.PAYPAL_CLIENT_ID, id);
  props.setProperty(PROP_.PAYPAL_SECRET, secret);
  log_('PayPal-Zugangsdaten gespeichert', '', '', 'Manager-Seite');
  return { ok: true, configured: true };
}

function adminOrders_() {
  var s = getSettings_();
  var orders = table_(SHEET_.ORDERS).readAll();
  return {
    ok: true, test: !!s.test_mode,
    orders: orders.map(function (o) {
      return {
        code: o.code, created: o.created instanceof Date ? fd_(o.created, 'dd.MM.yy HH:mm') : '',
        student: o.student, name: o.name, email: o.email, qty: Number(o.qty), amount: money_(o.amount, 'de'),
        method: o.method, status: o.status, due: o.due instanceof Date ? fd_(o.due, 'dd.MM.yy') : '',
        test: isTest_(o)
      };
    }).reverse()
  };
}

function adminTestMail_(to) {
  to = cleanLine_(to, 254);
  if (!isEmail_(to)) return { ok: false, error: 'Bitte eine gültige E-Mail-Adresse angeben.' };
  var ok = sendMailSafe_('test', '', { to: to, lang: 'de', text: 'Der E-Mail-Versand des Ticketshops funktioniert.' });
  return { ok: true, sent: ok, quota: mailQuota_() };
}
