/**
 * Einlass (?v=checkin&ticket=…): nur mit Team-Code. Ohne Anmeldung gibt der
 * Server zu einem Ticket KEINE Daten heraus – wer als Gast den eigenen QR-Code
 * scannt, sieht nur die Code-Abfrage.
 */

var TEAM_ACTIONS_ = {
  lookup: function (p) { return { ok: true, ticket: teamLookup_(p.ticket) }; },
  checkin: function (p, who) { return teamCheckin_(p.ticket, who); },
  undo: function (p, who) { return teamUndo_(p.ticket, who); },
  search: function (p) { return teamSearch_(p.q); },
  stats: function () { return { ok: true, stats: teamStats_() }; }
};

function api_teamLogin(code, clientId) {
  return apiWrap_('de', function () { return { ok: true, token: login_('team', code, clientId) }; });
}

function api_team(token, action, payload, who) {
  return apiWrap_('de', function () {
    requireSession_(token, 'team');
    var fn = Object.prototype.hasOwnProperty.call(TEAM_ACTIONS_, String(action)) ? TEAM_ACTIONS_[String(action)] : null;
    if (!fn) throw new Error('Unbekannte Aktion: ' + action);
    var by = 'Einlass' + (cleanLine_(who, 30) ? ': ' + cleanLine_(who, 30) : '');
    var res = fn((payload && typeof payload === 'object') ? payload : {}, by);
    res.stats = res.stats || teamStats_();
    return res;
  });
}

function cleanTicketId_(id) { return String(id || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24); }

/** Status eines Tickets für die Einlass-Anzeige. */
function ticketStatus_(t, o, s) {
  var base = {
    ticketId: t.id, shortId: String(t.id).slice(-6), guest: t.guest, nr: Number(t.nr),
    code: t.code, test: o ? isTest_(o) : false
  };
  if (o) { base.student = o.student; base.qty = Number(o.qty); base.food = t.food; }
  if (!o) return merge_(base, { state: 'invalid', reason: 'Keine Bestellung zu diesem Ticket.' });
  if (isTest_(o) && !s.test_mode) return merge_(base, { state: 'invalid', reason: 'Testticket – gilt nicht.' });
  if (o.status === STATUS_.CANCELLED) return merge_(base, { state: 'invalid', reason: 'Bestellung storniert.' });
  if (o.status === STATUS_.EXPIRED) return merge_(base, { state: 'invalid', reason: 'Bestellung abgelaufen (nie bezahlt).' });
  if (o.status === STATUS_.OPEN) return merge_(base, { state: 'unpaid', reason: 'Noch nicht bezahlt – offen: ' + money_(o.amount, 'de') + ' für ' + o.qty + ' Ticket(s).' });
  if (t.checkin instanceof Date) {
    return merge_(base, { state: 'already', checkin: fd_(t.checkin, 'HH:mm'), checkinDate: fd_(t.checkin, 'dd.MM.'), checkinBy: t.checkinBy || '' });
  }
  return merge_(base, { state: 'valid' });
}

function merge_(a, b) { for (var k in b) a[k] = b[k]; return a; }

function teamLookup_(id) {
  id = cleanTicketId_(id);
  var s = getSettings_();
  var t = id ? findTicket_(id) : null;
  if (!t && id.length === 6) {
    // Ticket-Kürzel (letzte 6 Zeichen) von Ticket oder Gästeliste
    var hits = table_(SHEET_.TICKETS).readAll().filter(function (x) { return String(x.id).slice(-6) === id; });
    if (hits.length === 1) t = hits[0];
  }
  if (!t) return { state: 'invalid', reason: 'Ticket unbekannt. Vielleicht wurde es auf eine andere Person umgeschrieben – dann gilt nur das neue Ticket. Bitte per Namenssuche prüfen.', ticketId: id };
  return ticketStatus_(t, findOrder_(t.code), s);
}

function teamCheckin_(id, by) {
  id = cleanTicketId_(id);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Gerade beschäftigt – bitte nochmal tippen.' };
  var st;
  try {
    var t = findTicket_(id);
    if (!t) return { ok: false, error: 'Ticket unbekannt.' };
    st = ticketStatus_(t, findOrder_(t.code), getSettings_());
    if (st.state !== 'valid') return { ok: false, ticket: st, error: st.state === 'already' ? 'Schon eingecheckt um ' + st.checkin + ' Uhr.' : st.reason };
    var when = now_();
    table_(SHEET_.TICKETS).update(t._row, { checkin: when, checkinBy: by || 'Einlass' });
    SpreadsheetApp.flush();
    st.state = 'checkedin';
    st.checkin = fd_(when, 'HH:mm');
  } finally {
    lock.releaseLock();
  }
  log_('Eingecheckt', st.code, 'Ticket ' + st.nr + ' (' + st.shortId + ')', by);
  return { ok: true, ticket: st };
}

function teamUndo_(id, by) {
  id = cleanTicketId_(id);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Gerade beschäftigt – bitte nochmal tippen.' };
  var st;
  try {
    var t = findTicket_(id);
    if (!t) return { ok: false, error: 'Ticket unbekannt.' };
    if (!(t.checkin instanceof Date)) return { ok: false, error: 'Dieses Ticket ist nicht eingecheckt.' };
    table_(SHEET_.TICKETS).update(t._row, { checkin: '', checkinBy: '' });
    SpreadsheetApp.flush();
    t.checkin = '';
    st = ticketStatus_(t, findOrder_(t.code), getSettings_());
  } finally {
    lock.releaseLock();
  }
  log_('Einchecken rückgängig', st.code, 'Ticket ' + st.nr + ' (' + st.shortId + ')', by);
  return { ok: true, ticket: st };
}

/** Suche nach Gastname, Besteller/in, Abiturient/in, Bestellcode oder Ticket-Kürzel. */
function teamSearch_(q) {
  var query = normName_(q);
  var raw = String(q || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (query.length < 2 && raw.length < 2) return { ok: true, results: [], tooShort: true };
  var s = getSettings_();
  var orders = {};
  table_(SHEET_.ORDERS).readAll().forEach(function (o) { orders[o.code] = o; });
  var words = query.split(' ').filter(String);
  var results = [];
  table_(SHEET_.TICKETS).readAll().forEach(function (t) {
    var o = orders[t.code];
    if (!o || (isTest_(o) && !s.test_mode)) return;
    var hay = ' ' + normName_(t.guest + ' ' + o.name + ' ' + o.student) + ' ';
    var hit = words.length && words.every(function (w) { return hay.indexOf(w) >= 0; });
    if (!hit && raw.length >= 5) hit = String(t.id).slice(-6) === raw || String(t.code).replace('-', '') === raw || String(t.code).replace('-', '').slice(-5) === raw;
    if (hit) results.push(ticketStatus_(t, o, s));
  });
  var rank = { valid: 0, already: 1, unpaid: 2, invalid: 3 };
  results.sort(function (a, b) { return rank[a.state] - rank[b.state] || String(a.guest).localeCompare(String(b.guest)); });
  return { ok: true, results: results.slice(0, 25), more: results.length > 25 };
}

function teamStats_() {
  var s = getSettings_();
  var paid = {};
  table_(SHEET_.ORDERS).readAll().forEach(function (o) {
    if (o.status === STATUS_.PAID && isTest_(o) === !!s.test_mode) paid[o.code] = true;
  });
  var total = 0, inside = 0;
  table_(SHEET_.TICKETS).readAll().forEach(function (t) {
    if (!paid[t.code]) return;
    total++;
    if (t.checkin instanceof Date) inside++;
  });
  return { inside: inside, total: total, test: !!s.test_mode };
}

/** Für die Manager-Seite: Team-Code, Einrichtungs-Link und letzte Check-ins. */
function adminCheckinInfo_() {
  ensureAccessCodes_(false);
  var code = PropertiesService.getScriptProperties().getProperty(PROP_.TEAM_CODE);
  var url = shopUrl_() + '?v=checkin#team=' + encodeURIComponent(code);
  var recent = table_(SHEET_.TICKETS).readAll().filter(function (t) { return t.checkin instanceof Date; })
    .sort(function (a, b) { return b.checkin - a.checkin; }).slice(0, 15)
    .map(function (t) { return { guest: t.guest, time: fd_(t.checkin, 'HH:mm'), by: t.checkinBy, code: t.code }; });
  return {
    ok: true, teamCode: code, setupUrl: url, setupQrSvg: qrSvg_(url, 'M', 2),
    checkinUrl: shopUrl_() + '?v=checkin', shopUrlMissing: !shopUrl_(), stats: teamStats_(), recent: recent
  };
}
