/** Einstellungen lesen und schreiben (Blatt „Einstellungen“). */

var SETTINGS_CACHE_ = null;

function settingsDef_(key) {
  for (var i = 0; i < SETTINGS_DEF_.length; i++) if (SETTINGS_DEF_[i][0] === key) return SETTINGS_DEF_[i];
  return null;
}

/** Rohwerte (Text) aus dem Sheet: {key: string|Date}. */
function readRawSettings_() {
  var sh = ss_().getSheetByName(SHEET_.SETTINGS);
  var raw = {};
  SETTINGS_DEF_.forEach(function (d) { raw[d[0]] = d[2]; });
  if (!sh || sh.getLastRow() < 2) return raw;
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
  vals.forEach(function (r) {
    var key = String(r[3] || '').trim();
    if (key && settingsDef_(key)) raw[key] = (typeof r[1] === 'string') ? r[1].trim() : r[1];
  });
  return raw;
}

function typedSetting_(type, v) {
  if (type === 'int') return parseIntSafe_(v, 0);
  if (type === 'money') return parseMoney_(v);
  if (type === 'bool') return parseBool_(v);
  if (type === 'datetime') return parseDateTime_(v);
  if (type === 'iban') return String(v || '').replace(/\s/g, '').toUpperCase();
  if (type === 'email') return String(v || '').trim();
  return v instanceof Date ? fd_(v, 'dd.MM.yyyy HH:mm') : String(v === null || v === undefined ? '' : v);
}

/** Typisierte Einstellungen (pro Ausführung zwischengespeichert). */
function getSettings_() {
  if (SETTINGS_CACHE_) return SETTINGS_CACHE_;
  var raw = readRawSettings_();
  var s = {};
  SETTINGS_DEF_.forEach(function (d) { s[d[0]] = typedSetting_(d[3], raw[d[0]]); });
  s._raw = raw;
  SETTINGS_CACHE_ = s;
  return s;
}

function clearSettingsCache_() { SETTINGS_CACHE_ = null; }

/** Wert für die Anzeige auf der Manager-Seite (immer Text). */
function settingDisplay_(type, v) {
  if (v instanceof Date) return fd_(v, type === 'datetime' ? 'dd.MM.yyyy HH:mm' : 'dd.MM.yyyy');
  return String(v === null || v === undefined ? '' : v);
}

/** Prüft einen Einstellungswert; gibt Fehlermeldung oder null zurück. */
function validateSetting_(def, value) {
  var type = def[3];
  var v = String(value === null || value === undefined ? '' : value).trim();
  if (isPlaceholder_(v)) return null; // Platzhalter/leer ist erlaubt
  if (type === 'int' && !/^\d+$/.test(v)) return 'Bitte eine ganze Zahl eingeben.';
  if (type === 'money' && !(parseMoney_(v) > 0)) return 'Bitte einen Betrag wie 100,00 eingeben.';
  if (type === 'bool' && !/^(ja|nein)$/i.test(v)) return 'Bitte „ja“ oder „nein“.';
  if (type === 'datetime' && !parseDateTime_(v)) return 'Format: TT.MM.JJJJ HH:MM, z. B. 25.06.2027 19:00';
  if (type === 'email' && !isEmail_(v)) return 'Bitte eine gültige E-Mail-Adresse.';
  if (type === 'iban' && !isValidIban_(v)) return 'Diese IBAN ist ungültig (Prüfsumme stimmt nicht).';
  if (type.indexOf('choice:') === 0 && type.slice(7).split('|').indexOf(v) < 0) return 'Erlaubt: ' + type.slice(7).split('|').join(', ');
  if (v.length > 2000) return 'Zu lang.';
  return null;
}

/** Speichert geänderte Einstellungen ins Sheet. changes: {key: value}. */
function saveSettings_(changes, by) {
  var sh = ss_().getSheetByName(SHEET_.SETTINGS);
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
  var rowOf = {};
  vals.forEach(function (r, i) { rowOf[String(r[3]).trim()] = i + 2; });
  var errors = {};
  Object.keys(changes).forEach(function (k) {
    var def = settingsDef_(k);
    if (!def) return;
    var err = validateSetting_(def, changes[k]);
    if (err) errors[k] = err;
  });
  if (Object.keys(errors).length) return { ok: false, errors: errors };
  var changed = [];
  Object.keys(changes).forEach(function (k) {
    if (!settingsDef_(k) || !rowOf[k]) return;
    var v = String(changes[k] === null || changes[k] === undefined ? '' : changes[k]).trim();
    if (settingsDef_(k)[3] === 'iban' && !isPlaceholder_(v)) v = formatIban_(v);
    if (settingsDef_(k)[3] === 'bool') v = v.toLowerCase();
    sh.getRange(rowOf[k], 2).setValue(cellValue_(v));
    changed.push(k);
  });
  clearSettingsCache_();
  if (changed.length) log_('Einstellungen geändert', '', changed.join(', '), by);
  return { ok: true, changed: changed };
}

/** Link der Web-App (aus Einstellungen oder automatisch ermittelt). */
function shopUrl_() {
  var s = getSettings_();
  var u = String(s.shop_url || '').trim();
  if (/^https:\/\//.test(u)) return u.replace(/\?.*$/, '');
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

function orderUrl_(code, key, lang) {
  return shopUrl_() + '?v=order&code=' + encodeURIComponent(code) + '&key=' + encodeURIComponent(key) + (lang === 'en' ? '&lang=en' : '');
}

/** Ist der Shop gerade für Bestellungen offen? → {open:bool, reason:'closed'|'notyet'|'ended'} */
function saleState_(s) {
  s = s || getSettings_();
  var t = now_();
  if (!s.shop_open) return { open: false, reason: 'closed' };
  if (s.sale_start && t < s.sale_start) return { open: false, reason: 'notyet' };
  if (s.sale_end && t > s.sale_end) return { open: false, reason: 'ended' };
  return { open: true, reason: '' };
}

function paymentMethods_(s) {
  s = s || getSettings_();
  var m = ['bank'];
  if (s.paypal_mode === 'paypalme' && !isPlaceholder_(s.paypalme_name)) m.push('paypal');
  if (s.paypal_mode === 'automatisch' && paypalConfigured_()) m.push('paypal');
  return m;
}

function paypalConfigured_() {
  var p = PropertiesService.getScriptProperties();
  return !!(p.getProperty(PROP_.PAYPAL_CLIENT_ID) && p.getProperty(PROP_.PAYPAL_SECRET));
}
