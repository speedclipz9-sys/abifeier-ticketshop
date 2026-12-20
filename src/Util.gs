/** Kleine Hilfsfunktionen. Alle privat (enden auf "_"). */

/** Aktuelle Zeit. In Tests austauschbar über NOW_FN_. */
var NOW_FN_ = null;
function now_() { return NOW_FN_ ? NOW_FN_() : new Date(); }

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function isPlaceholder_(v) {
  return v === null || v === undefined || String(v).trim() === '' || String(v).indexOf('BITTE EINTRAGEN') >= 0;
}

/** HTML-Escaping für alles, was aus Eingaben stammt. */
function esc_(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Ersetzt {name} in Texten; Werte werden escaped, außer der Name beginnt mit "!" ({!html}). */
function fmt_(tpl, vars) {
  return String(tpl).replace(/\{(!?)([a-zA-Z0-9_]+)\}/g, function (m, raw, k) {
    if (!vars || !(k in vars)) return m;
    return raw ? String(vars[k]) : esc_(vars[k]);
  });
}

/** Zufallszeichen aus Google-UUIDs (kryptografisch zufällig), ohne Verzerrung. */
function randomString_(len, alphabet) {
  var out = '';
  var pool = [];
  var limit = Math.floor(256 / alphabet.length) * alphabet.length;
  while (out.length < len) {
    if (!pool.length) {
      var hex = Utilities.getUuid().replace(/-/g, '');
      // Version- und Variant-Nibble (Position 12 und 16) auslassen
      hex = hex.slice(0, 12) + hex.slice(13, 16) + hex.slice(17);
      for (var i = 0; i + 1 < hex.length; i += 2) pool.push(parseInt(hex.substr(i, 2), 16));
    }
    var b = pool.pop();
    if (b < limit) out += alphabet.charAt(b % alphabet.length);
  }
  return out;
}

/** Ohne verwechselbare Zeichen 0/O, 1/I/L. */
var CODE_ALPHABET_ = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
var KEY_ALPHABET_ = 'abcdefghijkmnpqrstuvwxyz23456789';

function safeEquals_(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Text säubern: trimmen, Steuerzeichen raus, Länge begrenzen. */
function cleanText_(v, maxLen) {
  var s = String(v === null || v === undefined ? '' : v)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n').trim();
  if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
  return s;
}
function cleanLine_(v, maxLen) {
  return cleanText_(v, maxLen).replace(/\s+/g, ' ');
}

/** Name vergleichbar machen: klein, Umlaute aufgelöst, Akzente weg, Wortreihenfolge egal. */
function normName_(s) {
  var t = String(s || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
  if (t.normalize) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  var parts = t.replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(String);
  parts.sort();
  return parts.join(' ');
}

function isEmail_(s) {
  return /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i.test(String(s || '')) && String(s).length <= 254;
}

function parseMoney_(v) {
  if (typeof v === 'number') return v;
  var s = String(v || '').replace(/[€\s]/g, '').replace(/EUR/i, '');
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  var n = parseFloat(s);
  return isNaN(n) ? 0 : Math.round(n * 100) / 100;
}

function parseIntSafe_(v, dflt) {
  var n = parseInt(String(v).replace(/\s/g, ''), 10);
  return isNaN(n) ? dflt : n;
}

function parseBool_(v) {
  if (v === true) return true;
  return /^(ja|yes|true|wahr|1|x|an|on)$/i.test(String(v || '').trim());
}

/** "25.06.2027 19:00" (Berliner Zeit) oder Date → Date. Leer → null. */
function parseDateTime_(v) {
  if (v instanceof Date) return v;
  var s = String(v || '').trim();
  if (!s || isPlaceholder_(s)) return null;
  var m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ ,]+(\d{1,2}):(\d{2}))?$/);
  if (!m) return null;
  var str = pad2_(m[1]) + '.' + pad2_(m[2]) + '.' + m[3] + ' ' + pad2_(m[4] || '0') + ':' + (m[5] || '00');
  var d;
  try { d = Utilities.parseDate(str, TZ_, 'dd.MM.yyyy HH:mm'); } catch (e) { return null; }
  // Gegenprobe: 31.31.2027 o. Ä. wird von parseDate stillschweigend "umgerechnet" – das lehnen wir ab
  return fd_(d, 'dd.MM.yyyy HH:mm') === str ? d : null;
}

function pad2_(n) { n = String(n); return n.length < 2 ? '0' + n : n; }

function formatIban_(iban) {
  return String(iban || '').replace(/\s/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim();
}

/** IBAN-Prüfsumme (Modulo 97). */
function isValidIban_(iban) {
  var s = String(iban || '').replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  var r = s.slice(4) + s.slice(0, 4);
  var rem = 0;
  for (var i = 0; i < r.length; i++) {
    var c = r.charAt(i);
    var d = /[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c;
    for (var j = 0; j < d.length; j++) rem = (rem * 10 + Number(d.charAt(j))) % 97;
  }
  return rem === 1;
}

/** Geldbetrag anzeigen: de "100,00 €", en "€100.00". */
function money_(n, lang) {
  var v = (Math.round(Number(n) * 100) / 100).toFixed(2);
  var parts = v.split('.');
  var sep = lang === 'en' ? ',' : '.';
  var int = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return lang === 'en' ? '€' + int + '.' + parts[1] : int + ',' + parts[1] + ' €';
}

var WEEKDAYS_ = {
  de: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
};
var MONTHS_ = {
  de: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
};

function fd_(d, pattern) { return Utilities.formatDate(d, TZ_, pattern); }

/** "Freitag, 25. Juni 2027" / "Friday, 25 June 2027" */
function longDate_(d, lang) {
  if (!d) return '';
  lang = lang === 'en' ? 'en' : 'de';
  var wd = WEEKDAYS_[lang][Number(fd_(d, 'u')) - 1];
  var day = Number(fd_(d, 'd'));
  var mon = MONTHS_[lang][Number(fd_(d, 'M')) - 1];
  return lang === 'en' ? wd + ', ' + day + ' ' + mon + ' ' + fd_(d, 'yyyy')
    : wd + ', ' + day + '. ' + mon + ' ' + fd_(d, 'yyyy');
}

/** "19:00 Uhr" / "7:00 pm" */
function time_(d, lang) {
  if (!d) return '';
  if (lang === 'en') {
    var h = Number(fd_(d, 'H'));
    var suffix = h >= 12 ? 'pm' : 'am';
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + fd_(d, 'mm') + ' ' + suffix;
  }
  return fd_(d, 'HH:mm') + ' Uhr';
}

/** "25.06.2027" / "25 June 2027" */
function shortDate_(d, lang) {
  if (!d) return '';
  if (lang === 'en') return Number(fd_(d, 'd')) + ' ' + MONTHS_.en[Number(fd_(d, 'M')) - 1] + ' ' + fd_(d, 'yyyy');
  return fd_(d, 'dd.MM.yyyy');
}

function dateTime_(d, lang) {
  if (!d) return '';
  return shortDate_(d, lang) + (lang === 'en' ? ', ' : ', ') + time_(d, lang);
}

/** Tage addieren und auf 23:59 Uhr Berliner Zeit setzen. */
function endOfDayPlus_(d, days) {
  var t = new Date(d.getTime() + days * 86400000);
  return Utilities.parseDate(fd_(t, 'dd.MM.yyyy') + ' 23:59', TZ_, 'dd.MM.yyyy HH:mm');
}

function lang_(v) { return String(v || '').toLowerCase().indexOf('en') === 0 ? 'en' : 'de'; }

function currentUser_() {
  try { return Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; }
}

/** Fehler, deren Text der Gast sehen darf. key verweist auf TEXTS_[lang].err[key]. */
function userError_(key, field, vars) {
  var e = new Error('USER:' + key);
  e.userKey = key;
  e.field = field || null;
  e.vars = vars || null;
  return e;
}
