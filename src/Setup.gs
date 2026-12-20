/**
 * Einrichtung, Menü im Google Sheet und Automatik.
 *
 * setup() legt alle Tabellenblätter an, ergänzt fehlende Spalten und
 * Einstellungen, erzeugt die Zugangscodes und den stündlichen Automatik-Lauf.
 * Es löscht nie Daten und darf beliebig oft ausgeführt werden.
 */

function setup() {
  var ss = ss_();
  try { ss.setSpreadsheetTimeZone(TZ_); } catch (e) { /* egal */ }

  [SHEET_.SETTINGS, SHEET_.ORDERS, SHEET_.TICKETS, SHEET_.STUDENTS, SHEET_.WAITLIST, SHEET_.QUEUE, SHEET_.LOG]
    .forEach(function (name) { ensureSheet_(ss, name); });
  ensureSettingsRows_(ss);

  // leeres Standardblatt entfernen
  ['Tabellenblatt1', 'Sheet1'].forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });

  ensureAccessCodes_(false);
  ensureTriggers_();
  clearSettingsCache_();
  log_('Einrichtung ausgeführt', '', 'Version ' + APP_VERSION_);

  var msg = 'Fertig eingerichtet.\n\nZugangscodes findest du im Menü „Ticketshop → Zugangscodes anzeigen“.';
  try {
    SpreadsheetApp.getUi().alert('Ticketshop', msg, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) {
    console.log(msg);
  }
}

function sheetColor_(name) {
  var c = {};
  c[SHEET_.SETTINGS] = '#c9a45c'; c[SHEET_.ORDERS] = '#ee001f'; c[SHEET_.TICKETS] = '#ab0b18'; c[SHEET_.STUDENTS] = '#1a161b';
  return c[name] || null;
}

function ensureSheet_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (name === SHEET_.SETTINGS) {
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, 4).setValues([['Einstellung', 'Wert', 'Hinweis', 'Schlüssel']]);
    }
    styleHeader_(sh, 4);
    sh.setColumnWidth(1, 300); sh.setColumnWidth(2, 320); sh.setColumnWidth(3, 360); sh.setColumnWidth(4, 140);
    sh.getRange('B:B').setNumberFormat('@');
    if (sheetColor_(name)) sh.setTabColor(sheetColor_(name));
    return sh;
  }
  var cols = COLS_[name];
  var lastCol = sh.getLastColumn();
  var header = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  cols.forEach(function (c) {
    if (header.indexOf(c[1]) < 0) {
      header.push(c[1]);
      sh.getRange(1, header.length).setValue(c[1]);
    }
  });
  styleHeader_(sh, header.length);
  // Textspalten als Text formatieren (Telefonnummern, Codes bleiben unverändert)
  ['code', 'key', 'phone', 'id', 'name', 'guest', 'email', 'student'].forEach(function (k) {
    var c = cols.filter(function (x) { return x[0] === k; })[0];
    if (c) sh.getRange(1, header.indexOf(c[1]) + 1, Math.max(sh.getMaxRows(), 2), 1).setNumberFormat('@');
  });
  ['created', 'due', 'paidAt', 'remindedAt', 'refundedAt', 'checkin', 'ts', 'sentAt'].forEach(function (k) {
    var c = cols.filter(function (x) { return x[0] === k; })[0];
    if (c) sh.getRange(2, header.indexOf(c[1]) + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('dd.MM.yyyy HH:mm');
  });
  var amount = cols.filter(function (x) { return x[0] === 'amount'; })[0];
  if (amount) sh.getRange(2, header.indexOf(amount[1]) + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('#,##0.00 €');
  if (sheetColor_(name)) sh.setTabColor(sheetColor_(name));
  return sh;
}

function styleHeader_(sh, width) {
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, Math.max(width, 1))
    .setFontWeight('bold').setBackground('#1a161b').setFontColor('#ffffff');
}

/** Fehlende Einstellungen ergänzen (vorhandene Werte bleiben unangetastet). */
function ensureSettingsRows_(ss) {
  var sh = ss.getSheetByName(SHEET_.SETTINGS);
  var last = sh.getLastRow();
  var existing = {};
  if (last > 1) sh.getRange(2, 4, last - 1, 1).getValues().forEach(function (r) { existing[String(r[0]).trim()] = true; });
  var rows = [];
  var groupLabel = {};
  SETTINGS_GROUPS_.forEach(function (g) { groupLabel[g[0]] = g[1]; });
  var lastGroup = null;
  SETTINGS_DEF_.forEach(function (d) {
    if (existing[d[0]]) return;
    if (last <= 1 && d[4] !== lastGroup) {
      rows.push(['— ' + groupLabel[d[4]] + ' —', '', '', '']);
      lastGroup = d[4];
    }
    rows.push([d[1], cellValue_(d[2]), d[5] || '', d[0]]);
  });
  if (!rows.length) return;
  var start = sh.getLastRow() + 1;
  sh.getRange(start, 1, rows.length, 4).setValues(rows);
  for (var i = 0; i < rows.length; i++) {
    var key = rows[i][3];
    var r = start + i;
    if (!key) { sh.getRange(r, 1, 1, 4).setFontWeight('bold').setBackground('#f3efe9'); continue; }
    var def = settingsDef_(key);
    if (def[3] === 'bool') {
      sh.getRange(r, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['ja', 'nein'], true).build());
    } else if (def[3].indexOf('choice:') === 0) {
      sh.getRange(r, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(def[3].slice(7).split('|'), true).build());
    }
    if (String(def[2]).indexOf('BITTE EINTRAGEN') >= 0) sh.getRange(r, 2).setBackground('#fff3c4');
  }
  sh.getRange(2, 4, Math.max(sh.getLastRow() - 1, 1), 1).setFontColor('#999999');
}

function ensureTriggers_() {
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'cronHourly'; });
  if (!has) ScriptApp.newTrigger('cronHourly').timeBased().everyHours(1).create();
}

/** Stündlicher Automatik-Lauf: Mail-Warteschlange (später auch Erinnerungen/Ablauf). */
function cronHourly() {
  try { processMailQueue_(); } catch (e) { log_('Fehler Automatik', '', String(e), 'System'); }
  if (typeof cronMore_ === 'function') {
    try { cronMore_(); } catch (e2) { log_('Fehler Automatik', '', String(e2), 'System'); }
  }
}

/* ------------------------------ Menü ------------------------------ */

function onOpen() {
  var ui = SpreadsheetApp.getUi();
  var m = ui.createMenu('🎟️ Ticketshop')
    .addItem('Manager-Seite öffnen', 'menuOpenManager')
    .addItem('Zugangscodes anzeigen', 'menuShowCodes')
    .addSeparator();
  if (typeof addMenuItemsMore_ === 'function') m = addMenuItemsMore_(m, ui);
  m.addSeparator()
    .addItem('E-Mail-Warteschlange jetzt senden', 'menuProcessQueue')
    .addItem('Zugangscodes neu erzeugen', 'menuRegenerateCodes')
    .addItem('Einrichten / reparieren', 'setup')
    .addToUi();
}

/** Menüfunktionen funktionieren nur im Google Sheet (nicht über die Web-App). */
function sheetUi_() { return SpreadsheetApp.getUi(); }

function menuOpenManager() {
  var ui = sheetUi_();
  var url = shopUrl_();
  if (!url) { ui.alert('Der Shop-Link fehlt noch. Bitte zuerst bereitstellen (siehe Anleitung) und den Link in „Einstellungen → Shop-Link“ eintragen.'); return; }
  var html = HtmlService.createHtmlOutput(
    '<div style="font-family:Arial;padding:8px"><p><a href="' + esc_(url + '?v=admin') + '" target="_blank" style="font-size:16px">Manager-Seite öffnen</a></p>' +
    '<p style="color:#666;font-size:13px">Shop-Link für Gäste:<br><a href="' + esc_(url) + '" target="_blank">' + esc_(url) + '</a></p></div>'
  ).setWidth(420).setHeight(150);
  ui.showModalDialog(html, 'Ticketshop');
}

function menuShowCodes() {
  var ui = sheetUi_();
  ensureAccessCodes_(false);
  var p = PropertiesService.getScriptProperties();
  ui.alert('Zugangscodes',
    'Manager-Seite (Admin-Code):\n' + p.getProperty(PROP_.ADMIN_CODE) +
    '\n\nEinlass (Team-Code):\n' + p.getProperty(PROP_.TEAM_CODE) +
    '\n\nNicht weitergeben außer ans Orga- bzw. Einlass-Team. Bei Verdacht: „Zugangscodes neu erzeugen“.',
    ui.ButtonSet.OK);
}

function menuRegenerateCodes() {
  var ui = sheetUi_();
  var r = ui.alert('Zugangscodes neu erzeugen?', 'Alle angemeldeten Geräte (Manager-Seite und Einlass) werden abgemeldet.', ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  ensureAccessCodes_(true);
  log_('Zugangscodes neu erzeugt', '', '');
  menuShowCodes();
}

function menuProcessQueue() {
  var ui = sheetUi_();
  var n = processMailQueue_();
  ui.alert('E-Mail-Warteschlange', n + ' E-Mail(s) verschickt. Restkontingent heute: ' + mailQuota_(), ui.ButtonSet.OK);
}
