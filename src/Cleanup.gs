/**
 * „Daten nach der Feier löschen“ (Datenschutz). Erst Vorschau, dann nur mit
 * Bestätigung („DATEN LÖSCHEN“). Behalten wird nur, was für die Abrechnung
 * nötig ist: Bestellcode, Datum, Anzahl, Betrag, Zahlungsart, Status,
 * Zahlungs-/Erstattungsdatum, PayPal-Transaktionsnummern. Alles mit Personenbezug
 * wird gelöscht. Geht erst nach dem Ende der Feier und erst, wenn keine
 * Erstattung mehr offen ist.
 */

var CLEANUP_CONFIRM_ = 'DATEN LÖSCHEN';
var EXPORT_SHEETS_ = ['Export Catering', 'Gästeliste Einlass'];
var ORDER_PII_ = ['name', 'email', 'phone', 'billName', 'billAddress', 'student', 'key', 'note'];

function sheetDataRows_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh || !COLS_[name]) return 0;
  return table_(name).readAll().length;
}

function cleanupPreview_() {
  var s = getSettings_();
  var orders = table_(SHEET_.ORDERS).readAll();
  var real = orders.filter(function (o) { return !isTest_(o); });
  var refundsOpen = orders.filter(function (o) {
    return o.status === STATUS_.CANCELLED && o.paidAt instanceof Date && !(o.refundedAt instanceof Date) && !isTest_(o);
  }).map(function (o) { return o.code + ' (' + money_(o.amount, 'de') + ', ' + o.method + ')'; });
  var blockers = [];
  if (s.event_end instanceof Date && now_() < s.event_end) blockers.push('Die Feier ist noch nicht vorbei (Ende: ' + fd_(s.event_end, 'dd.MM.yyyy HH:mm') + ' Uhr). Vorher werden die Daten noch gebraucht.');
  if (refundsOpen.length) blockers.push('Es sind noch Erstattungen offen: ' + refundsOpen.join(', ') + '. Bitte erst zurückzahlen und „Als erstattet markieren“ – danach fehlen die Kontaktdaten dafür.');
  var exportsThere = EXPORT_SHEETS_.filter(function (n) { return !!ss_().getSheetByName(n); });
  return {
    ok: true,
    allowed: blockers.length === 0,
    blockers: blockers,
    confirmWord: CLEANUP_CONFIRM_,
    remove: [
      real.length + ' echte Bestellungen: Namen, E-Mail, Telefon, Rechnungsadresse, Abiturient/in, Notizen und Bestell-Links werden gelöscht',
      orders.length - real.length + ' Testbestellungen werden ganz gelöscht',
      sheetDataRows_(SHEET_.TICKETS) + ' Tickets (Gastnamen, Essen, Allergien, Einlass-Zeiten) werden ganz gelöscht',
      sheetDataRows_(SHEET_.WAITLIST) + ' Einträge der Warteliste',
      sheetDataRows_(SHEET_.STUDENTS) + ' Namen der Abiturientenliste',
      sheetDataRows_(SHEET_.QUEUE) + ' Einträge der E-Mail-Warteschlange',
      sheetDataRows_(SHEET_.LOG) + ' Einträge im Protokoll',
      exportsThere.length ? 'Export-Blätter: ' + exportsThere.join(', ') : 'keine Export-Blätter vorhanden'
    ],
    keep: [
      'Pro echter Bestellung: Bestellcode, Zeitpunkt, Anzahl, Betrag, Zahlungsart, Status, bezahlt/erstattet am, PayPal-Nummern – für die Abrechnung',
      'Einstellungen (Veranstaltung, Kontodaten, Texte)'
    ],
    after: [
      'Der Shop wird geschlossen, alle Zugangscodes werden neu erzeugt (Einlass-Handys und Manager-Seite sind abgemeldet).',
      'Google Sheets hebt alte Fassungen im Versionsverlauf auf. Danach deshalb: Datei → Kopie erstellen (die Kopie hat keinen Verlauf) und das Original löschen – oder die Abrechnung herunterladen und die ganze Tabelle löschen. Siehe Anleitung.',
      'Gesendete Mails liegen noch im Gmail-Ordner „Gesendet“ des Kontos, unter dem der Shop läuft.'
    ]
  };
}

function cleanupRun_(confirm, by) {
  if (String(confirm || '').trim().toUpperCase() !== CLEANUP_CONFIRM_) return { ok: false, error: 'Zur Bestätigung bitte genau „' + CLEANUP_CONFIRM_ + '“ eintippen.' };
  var pre = cleanupPreview_();
  if (!pre.allowed) return { ok: false, error: pre.blockers.join(' ') };
  saveSettings_({ shop_open: 'nein' }, by);
  var res = withLock_(function () {
    var ot = table_(SHEET_.ORDERS);
    var orders = ot.readAll();
    var tests = orders.filter(isTest_);
    var real = orders.filter(function (o) { return !isTest_(o); });
    real.forEach(function (o) {
      var upd = {};
      ORDER_PII_.forEach(function (k) { upd[k] = ''; });
      ot.update(o._row, upd);
    });
    ot.deleteRows(tests.map(function (o) { return o._row; }));
    [SHEET_.TICKETS, SHEET_.WAITLIST, SHEET_.STUDENTS, SHEET_.QUEUE, SHEET_.LOG].forEach(clearDataRows_);
    EXPORT_SHEETS_.forEach(function (n) { var sh = ss_().getSheetByName(n); if (sh) ss_().deleteSheet(sh); });
    SpreadsheetApp.flush();
    return { ok: true, anonymized: real.length, testsDeleted: tests.length };
  });
  if (!res.ok) return res;
  ensureAccessCodes_(true);
  log_('Daten nach der Feier gelöscht', '', res.anonymized + ' Bestellungen anonymisiert, ' + res.testsDeleted + ' Testbestellungen gelöscht', by);
  res.after = pre.after;
  return res;
}

function clearDataRows_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) return;
  var last = sh.getLastRow();
  if (last < 2) return;
  sh.getRange(2, 1, last - 1, Math.max(sh.getLastColumn(), 1)).clearContent();
}

/* ------------------------------ Menü ------------------------------ */

function menuCleanup() {
  var ui = sheetUi_();
  var p = cleanupPreview_();
  var text = 'Gelöscht wird:\n• ' + p.remove.join('\n• ') + '\n\nBehalten wird:\n• ' + p.keep.join('\n• ') + '\n\nDanach:\n• ' + p.after.join('\n• ');
  if (!p.allowed) { ui.alert('Daten löschen – noch nicht möglich', p.blockers.join('\n\n') + '\n\n' + text, ui.ButtonSet.OK); return; }
  var r = ui.prompt('Daten nach der Feier löschen', text + '\n\nDas lässt sich NICHT rückgängig machen. Zum Bestätigen ' + CLEANUP_CONFIRM_ + ' eintippen:', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var res = cleanupRun_(r.getResponseText(), currentUser_());
  ui.alert(res.ok ? 'Erledigt: ' + res.anonymized + ' Bestellungen anonymisiert, ' + res.testsDeleted + ' Testbestellungen gelöscht.\n\nBitte jetzt noch: ' + res.after.slice(1).join(' ') : res.error);
}
