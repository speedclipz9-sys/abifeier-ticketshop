/**
 * Web-App: Einstieg (doGet) und die öffentlichen Serverfunktionen (api_*),
 * die die Webseite aufruft. Jede api_-Funktion prüft alles selbst und gibt
 * Gästen nur verständliche Meldungen zurück; technische Details landen im Protokoll.
 *
 * URL-Parameter (c und sid sind bei Apps Script reserviert):
 *   v=shop|order|admin|checkin|imprint|privacy   code, key, ticket, lang
 */

var VIEWS_ = ['shop', 'order', 'admin', 'checkin', 'imprint', 'privacy', 'terms'];

function doGet(e) {
  var p = (e && e.parameter) || {};
  var view = VIEWS_.indexOf(p.v) >= 0 ? p.v : 'shop';
  var lang = lang_(p.lang);
  var boot;
  try {
    boot = buildBoot_(view, lang, p);
  } catch (err) {
    log_('Fehler Seite', p.code || '', String(err && err.stack || err), 'Gast');
    boot = { view: 'error', lang: lang, t: TEXTS_[lang].ui, error: errText_(lang, 'generic') };
  }
  var tpl = HtmlService.createTemplateFromFile('Index');
  tpl.bootJson = jsonForHtml_(boot);
  tpl.lang = lang;
  var s = getSettings_();
  tpl.title = lang === 'en' ? s.event_name_en : s.event_name_de;
  return tpl.evaluate()
    .setTitle(lang === 'en' ? s.event_name_en : s.event_name_de)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/** Für <?!= include_('Datei') ?> in den HTML-Vorlagen. */
function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** JSON sicher in ein <script> einbetten. */
function jsonForHtml_(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function buildBoot_(view, lang, p) {
  var s = getSettings_();
  var boot = {
    view: view, lang: lang, baseUrl: shopUrl_(), test: !!s.test_mode,
    t: TEXTS_[lang].ui,
    logo: 'data:image/png;base64,' + LOGO_PNG_B64_,
    logoLight: 'data:image/png;base64,' + LOGO_LIGHT_PNG_B64_,
    info: publicInfo_(lang, view === 'shop' ? p.invite : null)
  };
  if (view === 'shop' && p.invite) boot.params = { invite: String(p.invite).replace(/[^a-z0-9]/gi, '').slice(0, 40) };
  if (view === 'order') {
    var o = findOrderWithKey_(p.code, p.key);
    boot.order = o ? orderView_(o, lang) : null;
    boot.params = { code: String(p.code || '').slice(0, 20), key: String(p.key || '').slice(0, 40), pp: p.pp === 'return' || p.pp === 'cancel' ? p.pp : '' };
  }
  if (view === 'imprint' || view === 'privacy' || view === 'terms') boot.legalHtml = legalHtml_(view, lang);
  if (view === 'checkin') boot.params = { ticket: String(p.ticket || '').replace(/[^A-Z0-9]/gi, '').slice(0, 24) };
  return boot;
}

/** Fehler abfangen: Gäste sehen einen verständlichen Text, Details gehen ins Protokoll. */
function apiWrap_(lang, fn) {
  lang = lang_(lang);
  try {
    return fn();
  } catch (e) {
    if (e && e.userKey) {
      var vars = e.vars || {};
      if (e.userKey === 'qty_range' && !vars.min) { var s = getSettings_(); vars = { min: s.min_per_order, max: s.max_per_order }; }
      return { ok: false, error: errText_(lang, e.userKey, vars), field: e.field, code: e.userKey };
    }
    log_('Fehler', '', String(e && e.stack || e), 'System');
    return { ok: false, error: errText_(lang, 'generic'), code: 'generic' };
  }
}

/* ------------------------- öffentliche API ------------------------- */

function api_info(lang, invite) {
  return apiWrap_(lang, function () { return { ok: true, info: publicInfo_(lang_(lang), invite) }; });
}

function api_checkStudent(name, lang) {
  return apiWrap_(lang, function () {
    var s = getSettings_();
    var student = resolveStudent_(name);
    var taken = studentTaken_(student, table_(SHEET_.ORDERS).readAll(), !!s.test_mode);
    return { ok: true, remaining: Math.max(0, s.max_per_student - taken) };
  });
}

function api_studentSuggest(q, lang) {
  return apiWrap_(lang, function () {
    var r = suggestStudents_(q);
    return { ok: true, names: r.names, more: r.more };
  });
}

function api_placeOrder(input) {
  input = (input && typeof input === 'object') ? input : {};
  return apiWrap_(input.lang, function () { return placeOrder_(input); });
}

function api_getOrder(code, key, lang) {
  return apiWrap_(lang, function () {
    var o = findOrderWithKey_(code, key);
    if (!o) throw userError_('notfound');
    return { ok: true, order: orderView_(o, lang_(lang)) };
  });
}

function api_adminLogin(code, clientId) {
  return apiWrap_('de', function () { return { ok: true, token: login_('admin', code, clientId) }; });
}

function api_admin(token, action, payload) {
  return apiWrap_('de', function () {
    requireSession_(token, 'admin');
    var fn = ADMIN_ACTIONS_[String(action)];
    if (!fn || !Object.prototype.hasOwnProperty.call(ADMIN_ACTIONS_, String(action))) throw new Error('Unbekannte Aktion: ' + action);
    clearSettingsCache_();
    return fn((payload && typeof payload === 'object') ? payload : {});
  });
}

/* ---------------------- Impressum & Datenschutz --------------------- */

function legalInfo_(lang) {
  var s = getSettings_();
  return {
    name: s.imprint_name, person: isPlaceholder_(s.imprint_person) ? '' : s.imprint_person,
    address: s.imprint_address, email: s.imprint_email || s.contact_email,
    event: lang === 'en' ? s.event_name_en : s.event_name_de,
    cancelPolicy: lang === 'en' ? s.cancel_policy_en : s.cancel_policy_de,
    paypal: s.paypal_mode !== 'aus'
  };
}
