/**
 * Menü „🎟️ Ticketshop“ im Google Sheet: Aktionen für die markierte Zeile,
 * Kontoauszug-Abgleich, Übersicht, Exporte, Schalter.
 * Menüfunktionen laufen nur im Sheet (getUi wirft in der Web-App einen Fehler).
 * Die Dialog-Funktionen (menuBank*) prüfen zusätzlich, dass ein Bearbeiter des Sheets aufruft.
 */

function buildMenu_(ui) {
  return ui.createMenu('🎟️ Ticketshop')
    .addItem('Manager-Seite öffnen', 'menuOpenManager')
    .addItem('Übersicht', 'menuOverview')
    .addSeparator()
    .addSubMenu(ui.createMenu('Markierte Bestellung')
      .addItem('Als bezahlt buchen (verschickt Tickets)', 'menuMarkPaid')
      .addItem('Stornieren', 'menuCancel')
      .addItem('Als erstattet markieren', 'menuRefunded')
      .addItem('Tickets erneut senden', 'menuResend'))
    .addItem('Markiertes Ticket: Gastnamen ändern', 'menuRename')
    .addItem('Kontoauszug abgleichen …', 'menuBankDialog')
    .addSeparator()
    .addSubMenu(ui.createMenu('Exporte')
      .addItem('Catering (ohne Kontaktdaten)', 'menuExportCatering')
      .addItem('Gästeliste für den Einlass', 'menuExportGuestlist'))
    .addSubMenu(ui.createMenu('Schalter')
      .addItem('Shop öffnen / schließen', 'menuToggleShop')
      .addItem('Testmodus an / aus', 'menuToggleTest')
      .addItem('Testbestellungen löschen …', 'menuDeleteTests')
      .addSeparator()
      .addItem('Daten nach der Feier löschen …', 'menuCleanup'))
    .addSeparator()
    .addItem('Zugangscodes anzeigen', 'menuShowCodes')
    .addItem('Zugangscodes neu erzeugen', 'menuRegenerateCodes')
    .addItem('E-Mail-Warteschlange jetzt senden', 'menuProcessQueue')
    .addItem('Einrichten / reparieren', 'menuSetup');
}

/** Bestellcode aus der markierten Zeile (Blatt Bestellungen oder Tickets). */
function selectedCode_(ui) {
  var sh = ss_().getActiveSheet();
  var name = sh.getName();
  if (name !== SHEET_.ORDERS && name !== SHEET_.TICKETS) {
    ui.alert('Bitte im Blatt „' + SHEET_.ORDERS + '“ eine Zeile markieren (irgendeine Zelle der Bestellung anklicken).');
    return null;
  }
  var row = ss_().getActiveRange().getRow();
  if (row < 2) { ui.alert('Bitte eine Zeile mit einer Bestellung markieren, nicht die Überschrift.'); return null; }
  var rec = table_(name).readAll().filter(function (r) { return r._row === row; })[0];
  if (!rec || !rec.code) { ui.alert('In der markierten Zeile steht keine Bestellung.'); return null; }
  return { code: String(rec.code), record: rec, sheet: name };
}

function confirm_(ui, title, text) {
  return ui.alert(title, text, ui.ButtonSet.YES_NO) === ui.Button.YES;
}

function orderSummary_(o) {
  return o.code + ' · ' + o.name + ' · ' + o.qty + ' Ticket(s) · ' + money_(o.amount, 'de') + ' · ' + o.method + ' · Status: ' + o.status + (isTest_(o) ? ' · TEST' : '');
}

function showResult_(ui, res, okText) {
  if (!res.ok) { ui.alert('Nicht möglich', res.error, ui.ButtonSet.OK); return; }
  var mail = res.mailed === undefined ? '' : res.mailed ? '\n\nE-Mail wurde verschickt.' : '\n\nE-Mail liegt in der Warteschlange (Tageslimit) und geht später raus.';
  ui.alert('Erledigt', okText + mail, ui.ButtonSet.OK);
}

function menuMarkPaid() {
  var ui = sheetUi_();
  var sel = selectedCode_(ui); if (!sel) return;
  var o = findOrder_(sel.code);
  if (!confirm_(ui, 'Als bezahlt buchen?', orderSummary_(o) + '\n\nDer Gast bekommt danach automatisch die Tickets per E-Mail.')) return;
  showResult_(ui, markPaid_(sel.code, { by: currentUser_(), source: 'von Hand' }), o.code + ' ist jetzt bezahlt.');
}

function menuCancel() {
  var ui = sheetUi_();
  var sel = selectedCode_(ui); if (!sel) return;
  var o = findOrder_(sel.code);
  var r = ui.prompt('Stornieren?', orderSummary_(o) + '\n\nGrund (optional, nur intern):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var res = cancelOrder_(sel.code, { by: currentUser_(), source: 'Orga-Team', reason: r.getResponseText() });
  showResult_(ui, res, o.code + ' ist storniert. Die Tickets sind wieder frei.' + (res.refundDue ? '\n\nACHTUNG: Die Bestellung war bezahlt. Bitte ' + money_(o.amount, 'de') + ' per ' + o.method + ' erstatten und danach „Als erstattet markieren“.' : ''));
}

function menuRefunded() {
  var ui = sheetUi_();
  var sel = selectedCode_(ui); if (!sel) return;
  var o = findOrder_(sel.code);
  if (!confirm_(ui, 'Als erstattet markieren?', orderSummary_(o) + '\n\nNur bestätigen, wenn du das Geld schon zurücküberwiesen hast. Das Tool überweist selbst nichts.')) return;
  showResult_(ui, markRefunded_(sel.code, { by: currentUser_() }), o.code + ' ist als erstattet markiert.');
}

function menuResend() {
  var ui = sheetUi_();
  var sel = selectedCode_(ui); if (!sel) return;
  var o = findOrder_(sel.code);
  if (!confirm_(ui, 'Tickets erneut senden?', orderSummary_(o) + '\n\nAn: ' + o.email)) return;
  showResult_(ui, resendTickets_(sel.code, { by: currentUser_() }), 'Tickets für ' + o.code + ' werden erneut gesendet.');
}

function menuRename() {
  var ui = sheetUi_();
  var sh = ss_().getActiveSheet();
  if (sh.getName() !== SHEET_.TICKETS) { ui.alert('Bitte im Blatt „' + SHEET_.TICKETS + '“ die Zeile des Tickets markieren.'); return; }
  var row = ss_().getActiveRange().getRow();
  var t = table_(SHEET_.TICKETS).readAll().filter(function (r) { return r._row === row; })[0];
  if (!t) { ui.alert('In der markierten Zeile steht kein Ticket.'); return; }
  var r = ui.prompt('Gastnamen ändern', 'Ticket ' + t.nr + ' der Bestellung ' + t.code + '\nBisher: ' + t.guest + '\n\nNeuer Vor- und Nachname:', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  showResult_(ui, renameGuest_(t.id, r.getResponseText(), { by: currentUser_() }), 'Name geändert. Das Ticket hat einen neuen QR-Code, der alte ist ungültig.');
}

function menuOverview() {
  var ui = sheetUi_();
  var ov = adminOverview_();
  var st = ov.test ? ov.testStats : ov.real;
  var lines = [
    (ov.test ? 'TESTMODUS (Zahlen = Testbestellungen)' : 'Echtbetrieb') + ' · Shop ' + (ov.shopOpen.open ? 'offen' : 'geschlossen'),
    '',
    'Bezahlt: ' + st.paidQty + ' Tickets · Offen: ' + st.openQty + ' · Frei: ' + ov.available + ' von ' + ov.quota,
    'Einnahmen: ' + money_(st.revenue, 'de') + ' · noch offen: ' + money_(st.openAmount, 'de'),
    'Erstattungen offen: ' + st.refundsDue,
    '',
    'Essen (bezahlt + offen): alles ' + st.foodAll + ' · vegetarisch/vegan ' + st.foodVeg,
    'Allergien: ' + (st.allergies.length ? st.allergies.map(function (a) { return a.guest + ': ' + a.text; }).join('; ') : 'keine'),
    '',
    'E-Mails in Warteschlange: ' + ov.queue + ' · heute noch möglich: ' + ov.mailQuota
  ];
  if (ov.warnings.length) lines.push('', 'Hinweise:', '• ' + ov.warnings.join('\n• '));
  ui.alert('Übersicht', lines.join('\n'), ui.ButtonSet.OK);
}

/** Schreibt ein Export-Blatt neu (ersetzt ein vorhandenes gleichen Namens). */
function writeExportSheet_(name, title, header, rows) {
  var ss = ss_();
  var sh = ss.getSheetByName(name);
  if (sh) sh.clear(); else sh = ss.insertSheet(name);
  sh.getRange(1, 1).setValue(title);
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(14);
  sh.getRange(2, 1).setValue('Stand: ' + fd_(now_(), 'dd.MM.yyyy HH:mm'));
  sh.getRange(4, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#1a161b').setFontColor('#ffffff');
  if (rows.length) sh.getRange(5, 1, rows.length, header.length).setValues(rows.map(function (r) { return r.map(cellValue_); }));
  sh.setFrozenRows(4);
  return sh;
}

function paidTicketsForExport_() {
  var test = !!getSettings_().test_mode;
  var paid = {};
  table_(SHEET_.ORDERS).readAll().forEach(function (o) { if (o.status === STATUS_.PAID && isTest_(o) === test) paid[o.code] = o; });
  return table_(SHEET_.TICKETS).readAll().filter(function (t) { return paid[t.code]; }).map(function (t) { t._order = paid[t.code]; return t; });
}

function lastNameKey_(name) {
  var p = String(name || '').trim().split(/\s+/);
  return (p[p.length - 1] + ' ' + p.slice(0, -1).join(' ')).toLowerCase();
}

function exportCatering_() {
  var tickets = paidTicketsForExport_();
  var all = tickets.filter(function (t) { return t.food !== FOOD_.VEG; }).length;
  var rows = tickets.map(function (t) { return [t.guest, t.food, t.allergies || '']; })
    .sort(function (a, b) { return (b[2] ? 1 : 0) - (a[2] ? 1 : 0) || lastNameKey_(a[0]).localeCompare(lastNameKey_(b[0])); });
  var sh = writeExportSheet_('Export Catering', 'Catering – ' + getSettings_().event_name_de + ' · ' + tickets.length + ' Gäste: ' + all + ' × alles, ' + (tickets.length - all) + ' × vegetarisch/vegan', ['Gast', 'Essen', 'Allergien / Unverträglichkeiten'], rows);
  log_('Export Catering', '', tickets.length + ' Gäste');
  return { sheet: sh, count: tickets.length };
}

function exportGuestlist_() {
  var tickets = paidTicketsForExport_();
  var rows = tickets.map(function (t) {
    return [t.guest, t._order.student, t.code, String(t.nr), String(t.id).slice(-6), t.checkin instanceof Date ? fd_(t.checkin, 'HH:mm') : '☐'];
  }).sort(function (a, b) { return lastNameKey_(a[0]).localeCompare(lastNameKey_(b[0])); });
  var sh = writeExportSheet_('Gästeliste Einlass', 'Gästeliste Einlass – ' + getSettings_().event_name_de + ' · ' + tickets.length + ' Gäste (nach Nachname)', ['Gast', 'Abiturient/in', 'Bestellcode', 'Ticket', 'Ticket-Kürzel', 'Da'], rows);
  log_('Export Gästeliste', '', tickets.length + ' Gäste');
  return { sheet: sh, count: tickets.length };
}

function menuExportCatering() {
  var ui = sheetUi_();
  var r = exportCatering_();
  ss_().setActiveSheet(r.sheet);
  ui.alert('Export Catering', 'Blatt „Export Catering“ mit ' + r.count + ' bezahlten Gästen erstellt (ohne Kontaktdaten).\n\nZum Weitergeben: Datei → Herunterladen → PDF oder Excel.', ui.ButtonSet.OK);
}

function menuExportGuestlist() {
  var ui = sheetUi_();
  var r = exportGuestlist_();
  ss_().setActiveSheet(r.sheet);
  ui.alert('Gästeliste', 'Blatt „Gästeliste Einlass“ mit ' + r.count + ' bezahlten Gästen erstellt, sortiert nach Nachnamen.\n\nNotfallplan ohne Internet: am Abend vorher ausdrucken (Datei → Drucken).', ui.ButtonSet.OK);
}

function toggleSetting_(ui, key, label) {
  var cur = getSettings_()[key];
  var next = cur ? 'nein' : 'ja';
  if (!confirm_(ui, label, label + ' ist jetzt „' + (cur ? 'ja' : 'nein') + '“. Auf „' + next + '“ umstellen?')) return;
  var ch = {};
  ch[key] = next;
  var r = saveSettings_(ch, currentUser_());
  ui.alert(r.ok ? label + ': ' + next : 'Fehler');
}

function menuToggleShop() { toggleSetting_(sheetUi_(), 'shop_open', 'Shop offen'); }

function menuToggleTest() {
  var ui = sheetUi_();
  if (getSettings_().test_mode) {
    ui.alert('Vor dem Ausschalten', 'Ab jetzt zählen Bestellungen als echt. Testbestellungen bleiben sichtbar, bis du sie löschst (Schalter → Testbestellungen löschen).', ui.ButtonSet.OK);
  }
  toggleSetting_(ui, 'test_mode', 'Testmodus');
}

function menuDeleteTests() {
  var ui = sheetUi_();
  var n = table_(SHEET_.ORDERS).readAll().filter(isTest_).length;
  if (!n) { ui.alert('Es gibt keine Testbestellungen.'); return; }
  var r = ui.prompt('Testbestellungen löschen', n + ' Bestellungen sind als Test markiert. Nur diese werden gelöscht (mit ihren Tickets).\n\nZum Bestätigen LÖSCHEN eintippen:', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || r.getResponseText().trim().toUpperCase() !== 'LÖSCHEN') return;
  var res = deleteTestOrders_(currentUser_());
  ui.alert('Gelöscht: ' + res.orders + ' Testbestellungen, ' + res.tickets + ' Tickets.');
}

/* ------------------------- Kontoauszug-Dialog ------------------------- */

function menuBankDialog() {
  var ui = sheetUi_();
  ui.showModalDialog(HtmlService.createHtmlOutputFromFile('BankDialog').setWidth(900).setHeight(620), 'Kontoauszug abgleichen');
}

/** Nur Bearbeiter des Sheets (nicht anonym über die Web-App). */
function requireEditor_() {
  var email = currentUser_().toLowerCase();
  if (!email) throw new Error('Nicht erlaubt.');
  var ok = ss_().getEditors().some(function (u) { return String(u.getEmail()).toLowerCase() === email; });
  if (!ok) throw new Error('Nicht erlaubt.');
  return email;
}

function menuBankPreview(text) { requireEditor_(); return bankPreview_(text); }
function menuBankBook(entries) { var by = requireEditor_(); return bankBook_(entries, by + ' (Kontoauszug)'); }
