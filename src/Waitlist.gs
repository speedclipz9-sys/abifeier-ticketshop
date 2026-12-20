/**
 * Warteliste. Bei „ausverkauft“ tragen sich Interessierte ein (Name, E-Mail,
 * Anzahl). Werden Plätze frei, lädt das Orga-Team auf der Manager-Seite eine
 * Person ein: Ihre Plätze sind dann für ein paar Stunden RESERVIERT (zählen
 * für alle anderen als belegt), und sie bekommt einen persönlichen Link.
 */

function waitlistRows_() {
  if (!ss_().getSheetByName(SHEET_.WAITLIST)) return [];
  return table_(SHEET_.WAITLIST).readAll();
}

/** Gültige Reservierungen im aktuellen Modus. */
function activeInvites_(s, rows) {
  var now = now_().getTime();
  var test = !!s.test_mode;
  return (rows || waitlistRows_()).filter(function (w) {
    return w.status === WL_.INVITED && w.invite && w.inviteUntil instanceof Date && w.inviteUntil.getTime() > now && parseBool_(w.test) === test;
  });
}

function findInvite_(s, key, rows) {
  key = String(key || '').replace(/[^a-z0-9]/gi, '');
  if (key.length < 16) return null;
  var hits = activeInvites_(s, rows).filter(function (w) { return safeEquals_(String(w.invite), key); });
  return hits[0] || null;
}

/** Gast trägt sich ein. Nur wenn wirklich ausverkauft. Gleiche E-Mail = Eintrag wird aktualisiert. */
function api_waitlistJoin(input) {
  input = (input && typeof input === 'object') ? input : {};
  var lang = lang_(input.lang);
  return apiWrap_(lang, function () {
    var s = getSettings_();
    if (input.website) { log_('Spam abgewehrt', '', 'Warteliste: verstecktes Feld', 'Gast'); throw userError_('spam'); }
    var st = saleState_(s);
    if (!st.open) throw userError_('shop_' + st.reason);
    var name = cleanLine_(input.name, 80);
    if (name.length < 2) throw userError_('name', 'wl_name');
    var email = cleanLine_(input.email, 254).toLowerCase();
    if (!isEmail_(email)) throw userError_('email', 'wl_email');
    var qty = Number(input.qty);
    if (!(qty === Math.floor(qty)) || qty < 1 || qty > s.max_per_order) throw userError_('qty_range', 'wl_qty', { min: 1, max: s.max_per_order });
    var student = cleanLine_(input.student, 80);
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) throw userError_('busy');
    var updated = false, position;
    try {
      if (availability_(s).available > 0) return { ok: false, code: 'not_soldout', error: errText_(lang, 'not_soldout') };
      var t = table_(SHEET_.WAITLIST);
      var rows = t.readAll();
      var test = !!s.test_mode;
      var mine = rows.filter(function (w) {
        return String(w.email).toLowerCase() === email && parseBool_(w.test) === test && (w.status === WL_.WAITING || w.status === WL_.INVITED);
      })[0];
      if (mine) {
        t.update(mine._row, { name: name, qty: qty, student: student, lang: lang });
        updated = true;
      } else {
        if (rows.filter(function (w) { return w.status === WL_.WAITING; }).length >= 500) throw userError_('busy');
        t.append([{ created: now_(), name: name, email: email, qty: qty, student: student, lang: lang, status: WL_.WAITING, test: test ? 'ja' : 'nein' }]);
      }
      SpreadsheetApp.flush();
      var waiting = t.readAll().filter(function (w) { return w.status === WL_.WAITING && parseBool_(w.test) === test; });
      position = waiting.map(function (w) { return String(w.email).toLowerCase(); }).indexOf(email) + 1;
    } finally {
      lock.releaseLock();
    }
    log_(updated ? 'Warteliste aktualisiert' : 'Warteliste eingetragen', '', qty + ' Ticket(s)', 'Gast');
    return { ok: true, updated: updated, position: position || null };
  });
}

/** Manager-Seite: Liste der Warteliste (aktueller Modus) mit freien Plätzen. */
function adminWaitlist_() {
  var s = getSettings_();
  var test = !!s.test_mode;
  var now = now_().getTime();
  var av = availability_(s);
  var rows = waitlistRows_().filter(function (w) { return parseBool_(w.test) === test; }).map(function (w) {
    var status = w.status;
    if (status === WL_.INVITED && !(w.inviteUntil instanceof Date && w.inviteUntil.getTime() > now)) status = WL_.LAPSED;
    return {
      row: w._row, created: w.created instanceof Date ? fd_(w.created, 'dd.MM. HH:mm') : '', name: w.name, email: w.email,
      qty: Number(w.qty), student: w.student, status: status,
      until: w.inviteUntil instanceof Date ? fd_(w.inviteUntil, 'dd.MM. HH:mm') : '', note: w.note
    };
  });
  return { ok: true, test: test, available: av.available, reserved: av.reserved, inviteHours: s.invite_hours, entries: rows };
}

/** Lädt eine Person ein und reserviert ihre Plätze. */
function waitlistInvite_(row, by) {
  var s = getSettings_();
  var res = withLock_(function () {
    var t = table_(SHEET_.WAITLIST);
    var w = t.readAll().filter(function (x) { return x._row === Number(row); })[0];
    if (!w) return { ok: false, error: 'Eintrag nicht gefunden – bitte Liste neu laden.' };
    if (w.status !== WL_.WAITING && w.status !== WL_.INVITED && w.status !== WL_.LAPSED) return { ok: false, error: 'Dieser Eintrag ist schon erledigt (' + w.status + ').' };
    if (parseBool_(w.test) !== !!s.test_mode) return { ok: false, error: 'Eintrag gehört zum anderen Modus (Test/echt).' };
    var stillValid = w.status === WL_.INVITED && w.inviteUntil instanceof Date && w.inviteUntil > now_();
    var av = availability_(s);
    var need = Number(w.qty) - (stillValid ? Number(w.qty) : 0);
    if (av.available < need) return { ok: false, error: 'Dafür sind nicht genug Plätze frei (frei: ' + av.available + ', gewünscht: ' + w.qty + '). Erst wenn jemand storniert oder eine Bestellung abläuft.' };
    var key = stillValid ? String(w.invite) : randomString_(24, KEY_ALPHABET_);
    var until = new Date(now_().getTime() + Math.max(1, s.invite_hours) * 3600000);
    t.update(w._row, { status: WL_.INVITED, invite: key, inviteUntil: until, note: appendNote_(w, 'eingeladen bis ' + fd_(until, 'dd.MM. HH:mm')) });
    SpreadsheetApp.flush();
    return { ok: true, email: w.email, name: w.name, qty: Number(w.qty), lang: lang_(w.lang), key: key, until: until };
  });
  if (!res.ok) return res;
  log_('Warteliste eingeladen', '', res.qty + ' Ticket(s) reserviert bis ' + fd_(res.until, 'dd.MM. HH:mm'), by);
  res.mailed = sendMailSafe_('waitlist_invite', '', {
    to: res.email, lang: res.lang, name: res.name, qty: res.qty,
    until: dateTime_(res.until, res.lang), url: inviteUrl_(res.key, res.lang)
  });
  return { ok: true, mailed: res.mailed, until: fd_(res.until, 'dd.MM. HH:mm') };
}

function inviteUrl_(key, lang) {
  return shopUrl_() + '?invite=' + encodeURIComponent(key) + (lang === 'en' ? '&lang=en' : '');
}

function waitlistRemove_(row, by) {
  var res = withLock_(function () {
    var t = table_(SHEET_.WAITLIST);
    var w = t.readAll().filter(function (x) { return x._row === Number(row); })[0];
    if (!w) return { ok: false, error: 'Eintrag nicht gefunden.' };
    t.update(w._row, { status: WL_.REMOVED, invite: '', note: appendNote_(w, 'entfernt') });
    return { ok: true };
  });
  if (res.ok) log_('Warteliste entfernt', '', '', by);
  return res;
}

/** Nach einer Bestellung über eine Einladung: Eintrag erledigt. (Läuft innerhalb der Bestell-Sperre.) */
function waitlistMarkOrdered_(w, code) {
  table_(SHEET_.WAITLIST).update(w._row, { status: WL_.ORDERED, invite: '', note: appendNote_(w, 'bestellt: ' + code) });
}

/** Stündlich: abgelaufene Einladungen markieren (die Plätze sind dann automatisch wieder frei). */
function waitlistSweep_() {
  if (!ss_().getSheetByName(SHEET_.WAITLIST)) return 0;
  var now = now_().getTime();
  var t = table_(SHEET_.WAITLIST);
  var n = 0;
  t.readAll().forEach(function (w) {
    if (w.status === WL_.INVITED && !(w.inviteUntil instanceof Date && w.inviteUntil.getTime() > now)) {
      t.update(w._row, { status: WL_.LAPSED, invite: '', note: appendNote_(w, 'Einladung verfallen') });
      n++;
    }
  });
  if (n) log_('Warteliste: Einladungen verfallen', '', String(n), 'Automatik');
  return n;
}
