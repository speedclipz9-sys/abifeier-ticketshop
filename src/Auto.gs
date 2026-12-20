/**
 * Automatik (läuft stündlich über cronHourly):
 * - Zahlungserinnerung nach „Erinnerung nach (Tagen)“, einmal pro Bestellung
 * - Ablauf: „Ablauf nach Fristende (Tage)“ nach der Zahlungsfrist wird eine
 *   offene Bestellung „abgelaufen“, die Plätze werden frei, der Gast bekommt
 *   eine Mail. Kommt das Geld doch noch, lässt sie sich wieder als bezahlt
 *   buchen, solange Plätze frei sind.
 * - Abgelaufene Wartelisten-Einladungen
 */

function cronMore_() {
  autoPayments_();
  waitlistSweep_();
}

function autoPayments_() {
  var s = getSettings_();
  var now = now_();
  var res = { reminded: 0, expired: 0 };
  var orders = table_(SHEET_.ORDERS).readAll().filter(function (o) { return o.status === STATUS_.OPEN && o.due instanceof Date; });
  orders.forEach(function (o) {
    try {
      var expireAt = new Date(o.due.getTime() + Math.max(0, s.expire_grace_days) * 86400000);
      if (now > expireAt) {
        if (expireOrder_(o.code, s)) res.expired++;
        return;
      }
      if (s.reminder_days > 0 && !(o.remindedAt instanceof Date) && o.created instanceof Date &&
          now.getTime() >= o.created.getTime() + s.reminder_days * 86400000 && now < o.due) {
        if (remindOrder_(o.code)) res.reminded++;
      }
    } catch (e) {
      log_('Fehler Automatik', o.code, String(e), 'Automatik');
    }
  });
  return res;
}

function remindOrder_(code) {
  var ok = withLock_(function () {
    var o = findOrder_(code);
    if (!o || o.status !== STATUS_.OPEN || o.remindedAt instanceof Date) return { ok: false };
    table_(SHEET_.ORDERS).update(o._row, { remindedAt: now_() });
    SpreadsheetApp.flush();
    return { ok: true };
  }).ok;
  if (!ok) return false;
  log_('Zahlungserinnerung', code, '', 'Automatik');
  sendMailSafe_('reminder', code);
  return true;
}

function expireOrder_(code, s) {
  var o0 = findOrder_(code);
  // PayPal: vorher nachsehen, ob doch bezahlt wurde
  if (o0 && o0.ppOrderId && paypalConfigured_()) {
    try { if (paypalSettle_(s, o0, 'Automatik').state === 'paid') return false; } catch (e) { /* weiter */ }
  }
  var res = withLock_(function () {
    var o = findOrder_(code);
    if (!o || o.status !== STATUS_.OPEN) return { ok: false };
    table_(SHEET_.ORDERS).update(o._row, { status: STATUS_.EXPIRED, note: appendNote_(o, 'abgelaufen (nicht bezahlt)') });
    SpreadsheetApp.flush();
    return { ok: true };
  });
  if (!res.ok) return false;
  log_('Abgelaufen', code, 'Zahlungsfrist verpasst, Plätze wieder frei', 'Automatik');
  sendMailSafe_('expired', code);
  return true;
}
