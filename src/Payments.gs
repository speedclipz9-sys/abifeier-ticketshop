/**
 * Verwaltung einer Bestellung: bezahlt buchen, stornieren, erstattet,
 * Tickets erneut senden, Gastnamen ändern. Das Tool überweist NIE Geld –
 * Erstattungen löst das Orga-Team selbst bei Bank oder PayPal aus.
 * Alle Funktionen geben {ok, error?, ...} zurück und werfen nur bei technischen Fehlern.
 */

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'Gerade läuft eine andere Buchung. Bitte gleich nochmal versuchen.' };
  try { return fn(); } finally { lock.releaseLock(); }
}

function appendNote_(o, text) {
  var stamp = fd_(now_(), 'dd.MM.yy HH:mm');
  return (o.note ? String(o.note) + '\n' : '') + stamp + ' ' + text;
}

/** Als bezahlt buchen und Tickets verschicken. opts: {by, source, note, paidAt, ppOrderId, ppCaptureId} */
function markPaid_(code, opts) {
  opts = opts || {};
  var res = withLock_(function () {
    var o = findOrder_(code);
    if (!o) return { ok: false, error: 'Bestellung ' + code + ' nicht gefunden.' };
    if (o.status === STATUS_.PAID) {
      return { ok: false, already: true, error: 'Bestellung ' + o.code + ' ist schon bezahlt' + (o.paidAt instanceof Date ? ' (am ' + fd_(o.paidAt, 'dd.MM.yyyy') + ')' : '') + '.' };
    }
    if (o.status === STATUS_.CANCELLED) return { ok: false, error: 'Bestellung ' + o.code + ' ist storniert. Bitte Geld erstatten oder neu bestellen lassen.' };
    if (o.status === STATUS_.EXPIRED) {
      // Abgelaufene Bestellung nur reaktivieren, wenn die Plätze noch frei sind
      var s = getSettings_();
      var av = availability_(s);
      if (isTest_(o) === !!s.test_mode && av.available < Number(o.qty)) {
        return { ok: false, error: 'Bestellung ' + o.code + ' ist abgelaufen und es sind nur noch ' + av.available + ' Plätze frei. Bitte Geld erstatten.' };
      }
    }
    var upd = { status: STATUS_.PAID, paidAt: opts.paidAt || now_() };
    if (opts.ppOrderId) upd.ppOrderId = opts.ppOrderId;
    if (opts.ppCaptureId) upd.ppCaptureId = opts.ppCaptureId;
    if (opts.note || opts.source) upd.note = appendNote_(o, 'bezahlt' + (opts.source ? ' (' + opts.source + ')' : '') + (opts.note ? ': ' + opts.note : ''));
    if (o.status === STATUS_.EXPIRED) upd.note = appendNote_({ note: upd.note || o.note }, 'nach Ablauf reaktiviert');
    table_(SHEET_.ORDERS).update(o._row, upd);
    SpreadsheetApp.flush();
    return { ok: true, code: o.code };
  });
  if (!res.ok) return res;
  log_('Als bezahlt gebucht', res.code, opts.source || '', opts.by);
  res.mailed = sendMailSafe_('paid', res.code);
  return res;
}

function cancelOrder_(code, opts) {
  opts = opts || {};
  var res = withLock_(function () {
    var o = findOrder_(code);
    if (!o) return { ok: false, error: 'Bestellung ' + code + ' nicht gefunden.' };
    if (o.status === STATUS_.CANCELLED) return { ok: false, error: 'Bestellung ' + o.code + ' ist schon storniert.' };
    var wasPaid = o.status === STATUS_.PAID;
    table_(SHEET_.ORDERS).update(o._row, {
      status: STATUS_.CANCELLED,
      note: appendNote_(o, 'storniert' + (opts.source ? ' (' + opts.source + ')' : '') + (opts.reason ? ': ' + cleanLine_(opts.reason, 200) : '') + (wasPaid ? ' – ERSTATTUNG OFFEN' : ''))
    });
    SpreadsheetApp.flush();
    return { ok: true, code: o.code, refundDue: wasPaid, amount: Number(o.amount), method: o.method };
  });
  if (!res.ok) return res;
  log_('Storniert', res.code, (res.refundDue ? 'Erstattung offen: ' + money_(res.amount, 'de') + ' per ' + res.method : 'war nicht bezahlt') + (opts.reason ? ' – ' + opts.reason : ''), opts.by);
  if (opts.mail !== false) res.mailed = sendMailSafe_('cancelled', res.code, { refund: res.refundDue });
  return res;
}

function markRefunded_(code, opts) {
  opts = opts || {};
  var res = withLock_(function () {
    var o = findOrder_(code);
    if (!o) return { ok: false, error: 'Bestellung ' + code + ' nicht gefunden.' };
    if (o.status !== STATUS_.CANCELLED) return { ok: false, error: 'Nur stornierte Bestellungen können als erstattet markiert werden. Bitte zuerst stornieren.' };
    if (!(o.paidAt instanceof Date)) return { ok: false, error: 'Bestellung ' + o.code + ' war nie bezahlt – es gibt nichts zu erstatten.' };
    if (o.refundedAt instanceof Date) return { ok: false, error: 'Schon am ' + fd_(o.refundedAt, 'dd.MM.yyyy') + ' als erstattet markiert.' };
    table_(SHEET_.ORDERS).update(o._row, { refundedAt: now_(), note: appendNote_(o, 'erstattet' + (opts.note ? ': ' + opts.note : '')) });
    return { ok: true, code: o.code };
  });
  if (res.ok) log_('Als erstattet markiert', res.code, '', opts.by);
  return res;
}

function resendTickets_(code, opts) {
  opts = opts || {};
  var o = findOrder_(code);
  if (!o) return { ok: false, error: 'Bestellung ' + code + ' nicht gefunden.' };
  if (o.status !== STATUS_.PAID) return { ok: false, error: 'Tickets gibt es erst nach der Zahlung (Status: ' + o.status + ').' };
  log_('Tickets erneut gesendet', o.code, '', opts.by);
  return { ok: true, code: o.code, mailed: sendMailSafe_('paid', o.code, { resend: true }) };
}

function findTicket_(id) {
  id = String(id || '').trim().toUpperCase();
  if (!id) return null;
  var all = table_(SHEET_.TICKETS).readAll();
  for (var i = 0; i < all.length; i++) if (String(all[i].id).toUpperCase() === id) return all[i];
  return null;
}

/**
 * Gastnamen ändern. Das Ticket bekommt eine NEUE Ticket-ID – der alte QR-Code
 * ist danach ungültig (wichtig bei Weitergabe an eine andere Person).
 */
function renameGuest_(ticketId, newName, opts) {
  opts = opts || {};
  var name = cleanLine_(newName, 80);
  if (name.length < 3 || name.split(' ').length < 2) return { ok: false, error: 'Bitte Vor- und Nachnamen angeben.', key: 'guest_name' };
  var res = withLock_(function () {
    var t = findTicket_(ticketId);
    if (!t) return { ok: false, error: 'Ticket nicht gefunden.' };
    if (opts.code && String(t.code) !== String(opts.code)) return { ok: false, error: 'Ticket gehört nicht zu dieser Bestellung.' };
    var o = findOrder_(t.code);
    if (!o || !isActive_(o)) return { ok: false, error: 'Die Bestellung ist nicht (mehr) gültig.' };
    if (t.checkin instanceof Date) return { ok: false, error: 'Dieses Ticket wurde schon beim Einlass benutzt.' };
    if (t.guest === name) return { ok: false, error: 'Der Name ist unverändert.' };
    var newId = newTicketId_();
    table_(SHEET_.TICKETS).update(t._row, { guest: name, id: newId });
    SpreadsheetApp.flush();
    return { ok: true, code: o.code, oldName: t.guest, newId: newId, paid: o.status === STATUS_.PAID, nr: t.nr };
  });
  if (!res.ok) return res;
  log_('Gast umgeschrieben', res.code, 'Ticket ' + res.nr + ': ' + res.oldName + ' → ' + name + ' (alter QR-Code ungültig)', opts.by);
  if (res.paid && opts.mail !== false) res.mailed = sendMailSafe_('paid', res.code, { resend: true });
  return res;
}

/** Testbestellungen samt Tickets löschen. Gibt Anzahl zurück. */
function deleteTestOrders_(by) {
  return withLock_(function () {
    var ot = table_(SHEET_.ORDERS);
    var tests = ot.readAll().filter(isTest_);
    var codes = {};
    tests.forEach(function (o) { codes[o.code] = true; });
    var tt = table_(SHEET_.TICKETS);
    var trows = tt.readAll().filter(function (t) { return codes[t.code]; }).map(function (t) { return t._row; });
    tt.deleteRows(trows);
    ot.deleteRows(tests.map(function (o) { return o._row; }));
    log_('Testbestellungen gelöscht', '', tests.length + ' Bestellungen, ' + trows.length + ' Tickets', by);
    return { ok: true, orders: tests.length, tickets: trows.length };
  });
}

/* ------------------------- Kontoauszug-Abgleich ------------------------- */

var BANK_LABELS_ = {
  match: 'passt', wrongAmount: 'Betrag falsch', notfound: 'nicht gefunden', duplicate: 'doppelt im Auszug',
  alreadyPaid: 'schon bezahlt – doppelte Zahlung?', cancelled: 'Bestellung storniert', nocode: 'kein Bestellcode'
};

function splitCsvLine_(line, delim) {
  var out = [], cur = '', q = false;
  for (var i = 0; i < line.length; i++) {
    var ch = line.charAt(i);
    if (q) {
      if (ch === '"' && line.charAt(i + 1) === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(function (f) { return f.trim(); });
}

/** "1.234,56" / "-200,00" / "200.00" / "+200" → Zahl; sonst null. intOk: ganze Zahlen erlauben. */
function parseBankAmount_(v, intOk) {
  var s = String(v || '').replace(/["\s€]|EUR/gi, '');
  if (!s) return null;
  if (/^[+-]?\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s) || /^[+-]?\d+,\d{1,2}$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'));
  if (/^[+-]?\d{1,3}(,\d{3})*\.\d{1,2}$/.test(s) || /^[+-]?\d+\.\d{1,2}$/.test(s)) return Number(s.replace(/,/g, ''));
  if (intOk && /^[+-]?\d+$/.test(s)) return Number(s);
  return null;
}

/** Vorschau: sucht Bestellcodes und Beträge im eingefügten Kontoauszug (CSV oder Text). */
function bankPreview_(text) {
  var s = getSettings_();
  var prefix = String(s.code_prefix || 'ABI').toUpperCase().replace(/[^A-Z0-9]/g, '');
  var re = new RegExp(prefix + '[\\s\\-_.:/]{0,3}([' + CODE_ALPHABET_ + ']{5})(?![A-Z0-9])', 'g');
  var byCode = {};
  table_(SHEET_.ORDERS).readAll().forEach(function (o) { byCode[String(o.code).toUpperCase()] = o; });

  var lines = String(text || '').split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 5000);
  var sample = lines.slice(0, 20).join('\n');
  var delim = (sample.match(/;/g) || []).length >= (sample.match(/\t/g) || []).length ? ';' : '\t';
  if (!(sample.match(/[;\t]/g) || []).length) delim = ',';

  var amountCol = -1, startIdx = 0;
  for (var i = 0; i < Math.min(lines.length, 30); i++) {
    var f = splitCsvLine_(lines[i], delim);
    var idx = -1;
    f.forEach(function (x, j) { if (idx < 0 && /^(betrag|amount|umsatz)/i.test(x.replace(/"/g, ''))) idx = j; });
    if (idx >= 0 && f.length >= 3) { amountCol = idx; startIdx = i + 1; break; }
  }

  var items = [], seen = {};
  for (var k = startIdx; k < lines.length; k++) {
    var fields = splitCsvLine_(lines[k], delim);
    var amount = null;
    if (amountCol >= 0 && fields.length > amountCol) amount = parseBankAmount_(fields[amountCol], true);
    if (amount === null) {
      for (var m = 0; m < fields.length && amount === null; m++) amount = parseBankAmount_(fields[m], false);
    }
    if (amount === null) {
      // Freitext: Betrag als Wort im Text suchen, z. B. "… 100,00 EUR"
      var tok = lines[k].match(/(?:^|[\s"';])([+-]?\d{1,3}(?:\.\d{3})*,\d{2}|[+-]?\d+,\d{2}|[+-]?\d+\.\d{2})(?:\s*(?:EUR|€))?(?=[\s"';]|$)/i);
      if (tok) amount = parseBankAmount_(tok[1], false);
    }
    var upper = fields.join(' ').toUpperCase();
    var codes = [], mm;
    re.lastIndex = 0;
    while ((mm = re.exec(upper))) { var c = prefix + '-' + mm[1]; if (codes.indexOf(c) < 0) codes.push(c); }
    var lineText = lines[k].replace(/\s+/g, ' ').slice(0, 160);
    if (!codes.length) {
      if (amount !== null && amount > 0) items.push({ line: k + 1, code: '', amount: amount, status: 'nocode', text: lineText });
      continue;
    }
    if (amount !== null && amount < 0) continue; // Ausgänge (z. B. Erstattungen) ignorieren
    codes.forEach(function (code) {
      var o = byCode[code];
      var it = { line: k + 1, code: code, amount: amount, status: '', text: lineText };
      if (!o) it.status = 'notfound';
      else {
        it.name = o.name; it.expected = Number(o.amount); it.orderStatus = o.status; it.test = isTest_(o);
        if (seen[code]) it.status = 'duplicate';
        else if (o.status === STATUS_.PAID) it.status = 'alreadyPaid';
        else if (o.status === STATUS_.CANCELLED) it.status = 'cancelled';
        else if (codes.length === 1 && amount !== null && Math.abs(amount - Number(o.amount)) < 0.005) it.status = 'match';
        else it.status = 'wrongAmount';
      }
      seen[code] = true;
      items.push(it);
    });
  }
  items.forEach(function (it) { it.label = BANK_LABELS_[it.status]; });
  var counts = {};
  items.forEach(function (it) { counts[it.status] = (counts[it.status] || 0) + 1; });
  return { ok: true, items: items, counts: counts, delimiter: delim === '\t' ? 'Tab' : delim, amountColumn: amountCol };
}

/** Bucht die bestätigten Zeilen. entries: [{code, amount}] – Betrag wird nochmal geprüft. */
function bankBook_(entries, by) {
  var results = [];
  (Array.isArray(entries) ? entries : []).slice(0, 500).forEach(function (e) {
    var code = String(e && e.code || '').toUpperCase();
    var o = findOrder_(code);
    if (!o) { results.push({ code: code, ok: false, error: 'nicht gefunden' }); return; }
    if (Math.abs(Number(e.amount) - Number(o.amount)) >= 0.005) { results.push({ code: code, ok: false, error: 'Betrag passt nicht' }); return; }
    var r = markPaid_(code, { by: by, source: 'Kontoauszug' });
    results.push({ code: code, ok: r.ok, error: r.error || '', mailed: r.mailed });
  });
  return { ok: true, results: results, booked: results.filter(function (r) { return r.ok; }).length };
}
