/**
 * Anmeldung für die Manager-Seite (Admin-Code) und den Einlass (Team-Code).
 * Die Codes liegen nur in den Script Properties. Nach mehreren Fehlversuchen
 * wird die Anmeldung kurz gesperrt. Wer schon angemeldet ist, bleibt es.
 */

function normCode_(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

function newAccessCode_(groups) {
  var parts = [];
  for (var i = 0; i < groups; i++) parts.push(randomString_(4, CODE_ALPHABET_));
  return parts.join('-');
}

/** Legt Admin- und Team-Code an, falls sie fehlen. force = neu erzeugen. */
function ensureAccessCodes_(force) {
  var p = PropertiesService.getScriptProperties();
  if (force || !p.getProperty(PROP_.ADMIN_CODE)) p.setProperty(PROP_.ADMIN_CODE, newAccessCode_(5));
  if (force || !p.getProperty(PROP_.TEAM_CODE)) p.setProperty(PROP_.TEAM_CODE, newAccessCode_(4));
  if (force || !p.getProperty('SESSION_GEN')) p.setProperty('SESSION_GEN', randomString_(6, KEY_ALPHABET_));
}

function login_(kind, code, clientId) {
  var p = PropertiesService.getScriptProperties();
  var expected = p.getProperty(kind === 'admin' ? PROP_.ADMIN_CODE : PROP_.TEAM_CODE);
  var cache = CacheService.getScriptCache();
  var cid = cleanLine_(clientId, 40).replace(/[^a-z0-9]/gi, '') || 'anon';
  var kc = 'fail:' + kind + ':' + cid;
  var kg = 'fail:' + kind + ':*';
  var fc = Number(cache.get(kc) || 0);
  var fg = Number(cache.get(kg) || 0);
  if (fc >= 5 || fg >= 30) throw userError_('locked');
  // Admin-Code öffnet auch den Einlass
  var ok = expected && safeEquals_(normCode_(code), normCode_(expected));
  if (!ok && kind === 'team') ok = safeEquals_(normCode_(code), normCode_(p.getProperty(PROP_.ADMIN_CODE)));
  if (!ok) {
    cache.put(kc, String(fc + 1), 300);
    cache.put(kg, String(fg + 1), 120);
    Utilities.sleep(700);
    log_('Anmeldung fehlgeschlagen', '', kind === 'admin' ? 'Manager-Seite' : 'Einlass', 'Gast');
    throw userError_('bad_code');
  }
  var token = randomString_(32, KEY_ALPHABET_);
  cache.put('sess:' + token, kind + ':' + (p.getProperty('SESSION_GEN') || ''), 21600);
  return token;
}

/** Prüft die Anmeldung; verlängert sie bei jeder Nutzung (max. 6 Std. Pause). */
function requireSession_(token, kind) {
  var cache = CacheService.getScriptCache();
  var t = String(token || '').replace(/[^a-z0-9]/g, '');
  var v = t ? cache.get('sess:' + t) : null;
  var gen = PropertiesService.getScriptProperties().getProperty('SESSION_GEN') || '';
  if (!v) throw userError_('session');
  var parts = v.split(':');
  if (parts[1] !== gen) throw userError_('session');
  if (parts[0] !== kind && !(kind === 'team' && parts[0] === 'admin')) throw userError_('session');
  cache.put('sess:' + t, v, 21600);
  return parts[0];
}
