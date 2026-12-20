/**
 * Selbstbedienung für Gäste auf der Bestellseite (Code + geheimer Schlüssel):
 * - Bestellung stornieren (offen oder bezahlt; bezahlt → volle Erstattung,
 *   die das Orga-Team selbst auslöst – es bekommt dafür eine Mail)
 * - Ticket auf eine andere Person umschreiben (neuer QR-Code, alter ungültig)
 * Nur bis zum Beginn der Feier und nur, solange kein Ticket eingecheckt ist.
 */

function selfServiceState_(s, o) {
  if (!parseBool_(s.self_service)) return { allowed: false, reason: 'off' };
  if (!isActive_(o)) return { allowed: false, reason: 'status' };
  if (s.event_start instanceof Date && now_() >= s.event_start) return { allowed: false, reason: 'started' };
  return { allowed: true };
}

function api_orderCancel(code, key, lang, confirm) {
  lang = lang_(lang);
  return apiWrap_(lang, function () {
    var s = getSettings_();
    var o = findOrderWithKey_(code, key);
    if (!o) throw userError_('notfound');
    if (confirm !== true) throw userError_('cancel_confirm', 'cancel_confirm');
    if (!selfServiceState_(s, o).allowed) throw userError_('selfservice_closed');
    if (ticketsOf_(o.code).some(function (t) { return t.checkin instanceof Date; })) throw userError_('selfservice_closed');
    var r = cancelOrder_(o.code, { by: 'Gast', source: 'Gast selbst', reason: 'auf der Bestellseite' });
    if (!r.ok) { log_('Storno durch Gast fehlgeschlagen', o.code, r.error, 'Gast'); throw userError_('generic'); }
    if (r.refundDue && isEmail_(s.contact_email)) {
      sendMailSafe_('team_refund', o.code, { to: s.contact_email, lang: 'de' });
    }
    return { ok: true, refund: r.refundDue, order: orderView_(findOrder_(o.code), lang) };
  });
}

function api_orderRename(code, key, lang, nr, name) {
  lang = lang_(lang);
  return apiWrap_(lang, function () {
    var s = getSettings_();
    var o = findOrderWithKey_(code, key);
    if (!o) throw userError_('notfound');
    if (!selfServiceState_(s, o).allowed) throw userError_('selfservice_closed');
    var t = ticketsOf_(o.code).filter(function (x) { return Number(x.nr) === Number(nr); })[0];
    if (!t) throw userError_('notfound');
    if (t.checkin instanceof Date) throw userError_('selfservice_closed');
    var r = renameGuest_(t.id, name, { code: o.code, by: 'Gast' });
    if (!r.ok) {
      if (r.key === 'guest_name') throw userError_('guest_name', 'rename_' + nr);
      if (/unverändert/.test(r.error)) throw userError_('rename_same', 'rename_' + nr);
      log_('Umschreiben durch Gast fehlgeschlagen', o.code, r.error, 'Gast');
      throw userError_('generic');
    }
    return { ok: true, mailed: r.mailed, order: orderView_(findOrder_(o.code), lang) };
  });
}
